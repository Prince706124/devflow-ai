
import type {
  Request,
  Response,
  NextFunction,
} from 'express'

import { env } from '../../config/env.js'

import {
  syncGithubInstallation,
  getUserRepositories,
    fetchRepositoryTree,
    fetchRepositoryFileContent,
} from './github.service.js'




interface AuthenticatedUser {
  id: string
  githubUserId: string
}

// Start GitHub App installation
export function startGithubInstallation(
  _req: Request,
  res: Response
) {
  const installationURL = new URL(
    `https://github.com/apps/${env.GITHUB_APP_SLUG}/installations/new`
  )

  res.redirect(installationURL.toString())
}

// Handle GitHub's post-installation redirect
export async function completeGithubInstallation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawInstallationId = req.query.installation_id
    const setupAction = req.query.setup_action

    if (
      typeof rawInstallationId !== 'string' ||
      !/^\d+$/.test(rawInstallationId)
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid installation ID',
      })
      return
    }

    const installationId = Number(rawInstallationId)

    if (
      !Number.isSafeInteger(installationId) ||
      installationId <= 0
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid installation ID',
      })
      return
    }

    if (
      setupAction !== 'install' &&
      setupAction !== 'update'
    ) {
      res.status(400).json({
        success: false,
        message: 'Invalid installation action',
      })
      return
    }

    // The requireAuth middleware puts the authenticated
    // DevFlow user inside response locals.
    const user = res.locals.user as AuthenticatedUser

    const result = await syncGithubInstallation(
      installationId,
      user
    )

    if (!result.success) {
      res.status(result.status).json({
        success: false,
        message: result.message,
      })
      return
    }

    res.redirect(
      `${env.FRONTEND_URL}/repositories?connected=1`
    )
  } catch (error) {
    next(error)
  }
}

// Get repositories connected to the current user
export async function listGithubRepositories(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = res.locals.user as AuthenticatedUser

    const repositories = await getUserRepositories(user.id)

    res.status(200).json({
      success: true,
      count: repositories.length,
      data: repositories,
    })
  } catch (error) {
    next(error)
  }
}

export async function getRepositoryTree(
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

const result = await fetchRepositoryTree(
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

export async function getRepositoryFileContent(
  req: Request,
  res: Response,
  next: NextFunction
) {
    const { repositoryId, fileSha } = req.params
  try {
    const repositoryId = req.params.repositoryId
const fileSha = req.params.fileSha

if (
  typeof repositoryId !== 'string' ||
  typeof fileSha !== 'string'
) {
  return res.status(400).json({
    success: false,
    message: 'Invalid repository ID or file SHA',
  })
}

if (!/^[a-f0-9]{40}$/i.test(fileSha)) {
  return res.status(400).json({
    success: false,
    message: 'Invalid file SHA',
  })
}

    const user = res.locals.user

    const result = await fetchRepositoryFileContent(
      user.id,
      repositoryId,
      fileSha
    )

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Repository or file not found',
      })
    }

    if (result.kind === 'too_large') {
      return res.status(413).json({
        success: false,
        message: 'File is too large to preview.',
        data: {
          size: result.size,
          maxSize: result.maxSize,
        },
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
