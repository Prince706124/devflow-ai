import type { Request, Response, NextFunction } from 'express'
import { createHmac, timingSafeEqual } from 'node:crypto'

import { env } from '../../config/env.js'
import { prisma } from '../../config/prisma.js'
import { refreshIndex } from '../analysis/refresh.service.js'

export function isValidSignature(body: Buffer, signature: string, secret: string) {
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`)
  const received = Buffer.from(signature)

  return received.length === expected.length && timingSafeEqual(received, expected)
}

interface Payload {
  action?: string
  ref?: string
  repository?: { id: number }
  pull_request?: { number: number; merged: boolean }
}

// Handlers only set state from the event, so redelivery is harmless.
async function handle(event: string, payload: Payload) {
  if (!payload.repository) return

  const repository = await prisma.repository.findUnique({
    where: { githubRepositoryId: String(payload.repository.id) },
    select: {
      id: true,
      defaultBranch: true,
      lastIndexedAt: true,
      installation: { select: { userId: true } },
    },
  })

  if (!repository) return

  if (event === 'pull_request' && payload.pull_request) {
    const { number, merged } = payload.pull_request

    await prisma.pullRequest.updateMany({
      where: { repositoryId: repository.id, githubPrNumber: number },
      data: {
        status: merged ? 'MERGED' : payload.action === 'closed' ? 'CLOSED' : 'OPEN',
      },
    })
  }

  // Keep an existing index fresh.
  if (
    event === 'push' &&
    repository.lastIndexedAt &&
    payload.ref === `refs/heads/${repository.defaultBranch}`
  ) {
    void refreshIndex(repository.installation.userId, repository.id).catch((error) =>
      console.error('Re-index after push failed:', error)
    )
  }
}

export async function githubWebhookController(req: Request, res: Response, next: NextFunction) {
  try {
    if (!env.GITHUB_WEBHOOK_SECRET) {
      return res.status(503).json({ success: false, message: 'Webhooks are not configured' })
    }

    const signature = req.get('x-hub-signature-256') ?? ''

    if (
      !Buffer.isBuffer(req.body) ||
      !isValidSignature(req.body, signature, env.GITHUB_WEBHOOK_SECRET)
    ) {
      return res.status(401).json({ success: false, message: 'Invalid signature' })
    }

    await handle(req.get('x-github-event') ?? '', JSON.parse(req.body.toString('utf8')) as Payload)

    return res.status(202).json({ success: true })
  } catch (error) {
    return next(error)
  }
}
