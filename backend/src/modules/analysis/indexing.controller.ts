import type {
  Request,
  Response,
  NextFunction,
} from 'express'

import { indexRepository } from './indexing.service.js'

export async function indexRepositoryController(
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

    const user = res.locals.user

    const result = await indexRepository(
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
      message: 'Repository indexed successfully',
      data: result,
    })
  } catch (error) {
    next(error)
  }
}