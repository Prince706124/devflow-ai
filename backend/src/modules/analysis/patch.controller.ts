import type { Request, Response, NextFunction } from 'express'
import { z } from 'zod'

import { handleError, investigationSchema } from './issue-investigation.controller.js'
import { createPullRequest, runInTerminal, startTestRun } from './delivery.service.js'
import { decidePatch, generatePatch, listPatches } from './patch.service.js'

const generateSchema = z.object({
  input: investigationSchema,
  analysis: z.string().max(20_000).default(''),
  feedback: z.string().trim().max(1000).default(''),
})

const decisionSchema = z.object({ decision: z.enum(['approve', 'reject']) })

const fail = (res: Response, status: number, message: string) =>
  res.status(status).json({ success: false, message })

export async function generatePatchController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { repositoryId } = req.params
    const body = generateSchema.safeParse(req.body)

    if (typeof repositoryId !== 'string' || !body.success) {
      return fail(res, 400, 'Invalid patch request')
    }

    const result = await generatePatch(
      res.locals.user.id,
      repositoryId,
      body.data.input,
      body.data.analysis,
      body.data.feedback
    )

    if (result.status === 'not_found') return fail(res, 404, 'Repository not found')
    if (result.status === 'pull_request') {
      return fail(res, 422, 'That number is a pull request, not an issue.')
    }
    if (result.status === 'not_indexed') {
      return fail(res, 409, 'Index this repository before generating a patch.')
    }
    if (result.status === 'busy') {
      return fail(res, 409, 'The agent is still working on your previous request.')
    }

    return res.status(202).json({ success: true, data: { taskId: result.taskId } })
  } catch (error) {
    return handleError(error, res, next)
  }
}

export async function listPatchesController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { repositoryId } = req.params

    if (typeof repositoryId !== 'string') return fail(res, 400, 'Invalid repository ID')

    return res.status(200).json({
      success: true,
      data: await listPatches(res.locals.user.id, repositoryId),
    })
  } catch (error) {
    return next(error)
  }
}

export async function decidePatchController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { taskId } = req.params
    const body = decisionSchema.safeParse(req.body)

    if (typeof taskId !== 'string' || !body.success) {
      return fail(res, 400, 'Invalid decision')
    }

    const result = await decidePatch(res.locals.user.id, taskId, body.data.decision)

    if (result === 'not_found') return fail(res, 404, 'Patch not found')
    if (result === 'already_decided') return fail(res, 409, 'This patch was already decided.')
    if (result === 'stale') {
      return fail(res, 409, 'The files changed on GitHub. Re-index and generate a new patch.')
    }

    return res.status(200).json({ success: true })
  } catch (error) {
    return handleError(error, res, next)
  }
}

export async function testPatchController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = req.params

    if (typeof taskId !== 'string') return fail(res, 400, 'Invalid patch ID')

    const result = await startTestRun(res.locals.user.id, taskId)

    if (result === 'not_found') return fail(res, 404, 'Patch not found')
    if (result === 'not_approved') {
      return fail(res, 409, 'Only an approved patch can be tested, one run at a time.')
    }

    return res.status(202).json({ success: true })
  } catch (error) {
    return handleError(error, res, next)
  }
}

export async function pullRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = req.params

    if (typeof taskId !== 'string') return fail(res, 400, 'Invalid patch ID')

    const result = await createPullRequest(res.locals.user.id, taskId)

    if (result.status === 'not_found') return fail(res, 404, 'Patch not found')
    if (result.status === 'not_tested') return fail(res, 409, 'Tests must pass first.')
    if (result.status === 'not_approved') return fail(res, 409, 'This patch is not ready.')
    if (result.status === 'stale') {
      return fail(res, 409, 'The files changed on GitHub. Generate a new patch.')
    }

    return res.status(201).json({ success: true, data: { url: result.url } })
  } catch (error) {
    if ((error as { status?: number }).status === 403) {
      return fail(res, 502, 'Give the GitHub App write access to Contents and Pull requests, then accept it on GitHub.')
    }

    return handleError(error, res, next)
  }
}

const terminalSchema = z.object({
  command: z.string().trim().min(1).max(1000),
  taskId: z.string().max(50).optional(),
})

// One sandbox command at a time per user.
const running = new Set<string>()

export async function terminalController(req: Request, res: Response, next: NextFunction) {
  const userId: string = res.locals.user.id
  const { repositoryId } = req.params
  const body = terminalSchema.safeParse(req.body)

  if (typeof repositoryId !== 'string' || !body.success) return fail(res, 400, 'Invalid command')
  if (running.has(userId)) return fail(res, 409, 'A command is already running.')

  running.add(userId)

  try {
    const result = await runInTerminal(userId, repositoryId, body.data.command, body.data.taskId)

    if (result.status === 'not_found') return fail(res, 404, 'Repository or change not found')
    if (result.status === 'stale') {
      return fail(res, 409, 'The files changed on GitHub since this change was made.')
    }

    const { cwd, exitCode, output } = result

    return res.status(200).json({ success: true, data: { cwd, exitCode, output } })
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('Sandbox setup failed') || error.message.includes('ENOENT'))
    ) {
      return fail(res, 503, 'The sandbox is not available. Is Docker installed and running?')
    }

    return handleError(error, res, next)
  } finally {
    running.delete(userId)
  }
}
