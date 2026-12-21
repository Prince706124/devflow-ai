import type { NextFunction, Request, Response } from 'express'

import { refreshIndex } from '../modules/analysis/refresh.service.js'

// A failed refresh should not block the answer: the previous index still works.
export async function freshIndex(req: Request, res: Response, next: NextFunction) {
  try {
    const { repositoryId } = req.params

    if (typeof repositoryId === 'string') {
      await refreshIndex(res.locals.user.id, repositoryId)
    }
  } catch (error) {
    console.error('Could not refresh the index:', error)
  }

  next()
}
