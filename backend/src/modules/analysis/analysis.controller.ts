import type {
  Request,
  Response,
  NextFunction,
} from 'express'

import { analyzeRepository } from './analysis.service.js'

export async function analyzeRepositoryController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const user = res.locals.user
const repositoryId = req.params.repositoryId

if (typeof repositoryId !== 'string') {
  return res.status(400).json({
    success: false,
    message: 'Invalid repository ID',
  })
}

const result = await analyzeRepository(
  user.id,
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
    next(error)
  }
}