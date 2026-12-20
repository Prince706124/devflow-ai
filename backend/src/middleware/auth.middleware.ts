
import type { Request, Response, NextFunction } from 'express'

import { findUserBySession } from '../modules/auth/auth.service.js'

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const sessionToken = req.cookies?.devflow_session

    if (typeof sessionToken !== 'string') {
      res.status(401).json({
        success: false,
        message: 'Authentication required',
      })
      return
    }

    const user = await findUserBySession(sessionToken)

    if (!user) {
      res.status(401).json({
        success: false,
        message: 'Session expired or invalid',
      })
      return
    }

    // Make the authenticated user available
    // to subsequent controllers.
    res.locals.user = user

    next()
  } catch (error) {
    next(error)
  }
}
