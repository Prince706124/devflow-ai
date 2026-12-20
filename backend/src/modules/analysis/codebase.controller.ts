import type {
  Request,
  Response,
  NextFunction,
} from 'express'

import { z } from 'zod'
import { askRepositoryQuestion } from './codebase.service.js'

const questionSchema = z.object({
  question: z.string().trim().min(3).max(2000),
})

export async function askRepositoryQuestionController(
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

    const validation = questionSchema.safeParse(req.body)

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: 'Enter a question between 3 and 2000 characters.',
      })
    }

    const user = res.locals.user

    const result = await askRepositoryQuestion(
      user.id,
      repositoryId,
      validation.data.question
    )

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Repository not found',
      })
    }

    if (!result.indexed) {
  return res.status(409).json({
    success: false,
    message: 'Repository has not been indexed yet. Please index it first.',
  })
}

    return res.status(200).json({
      success: true,
      data: result,
    })
  } catch (error) {
    next(error)
  }
}