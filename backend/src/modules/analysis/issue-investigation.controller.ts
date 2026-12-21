import type {
  Request,
  Response,
  NextFunction,
} from 'express'

import OpenAI from 'openai'
import { z } from 'zod'

import {
  investigate,
  listRepositoryIssues,
} from './issue-investigation.service.js'

const optionalText = (max: number) =>
  z.string().trim().max(max).default('')

export const investigationSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('github_issue'),
    issueNumber: z.number().int().positive(),
  }),
  z.object({
    mode: z.literal('custom'),
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().min(3).max(5000),
    expectedBehavior: optionalText(2000),
    actualBehavior: optionalText(2000),
    stackTrace: optionalText(8000),
  }),
])

// Turns known GitHub and LLM failures into useful responses.
export function handleError(error: unknown, res: Response, next: NextFunction) {
  if (error instanceof OpenAI.APIError) {
    console.error('AI request failed:', error.message)

    return res.status(502).json({
      success: false,
      message: `The AI model request failed: ${error.message}`,
    })
  }

  const status = (error as { status?: number }).status

  if (status === 404 || status === 410) {
    return res.status(404).json({
      success: false,
      message: 'GitHub issue not found, or issues are disabled.',
    })
  }

  if (status === 403 || status === 429) {
    return res.status(502).json({
      success: false,
      message: 'GitHub refused the request. Check permissions and rate limits.',
    })
  }

  return next(error)
}

export async function listIssuesController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const repositoryId = req.params.repositoryId

    if (typeof repositoryId !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Invalid repository ID',
      })
    }

    const result = await listRepositoryIssues(
      res.locals.user.id,
      repositoryId
    )

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Repository not found',
      })
    }

    return res.status(200).json({
      success: true,
      data: result,
    })
  } catch (error) {
    return handleError(error, res, next)
  }
}

export async function investigateController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const repositoryId = req.params.repositoryId
    const validation = investigationSchema.safeParse(req.body)

    if (typeof repositoryId !== 'string' || !validation.success) {
      return res.status(400).json({
        success: false,
        message:
          validation.error?.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; ') ?? 'Invalid repository ID',
      })
    }

    const result = await investigate(
      res.locals.user.id,
      repositoryId,
      validation.data
    )

    if (result.status === 'not_found') {
      return res.status(404).json({
        success: false,
        message: 'Repository not found',
      })
    }

    if (result.status === 'pull_request') {
      return res.status(422).json({
        success: false,
        message: 'That number is a pull request, not an issue.',
      })
    }

    if (result.status === 'not_indexed') {
      return res.status(409).json({
        success: false,
        message: 'Index this repository before investigating bugs.',
      })
    }

    return res.status(200).json({
      success: true,
      data: result.data,
    })
  } catch (error) {
    return handleError(error, res, next)
  }
}
