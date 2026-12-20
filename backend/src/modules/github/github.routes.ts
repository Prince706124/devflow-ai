
import { Router } from 'express'

import { requireAuth } from '../../middleware/auth.middleware.js'

import {
  startGithubInstallation,
  completeGithubInstallation,
  listGithubRepositories,
    getRepositoryTree,
    getRepositoryFileContent,
} from './github.controller.js'

const router = Router()

// Start GitHub App installation
router.get(
  '/install',
  requireAuth,
  startGithubInstallation
)

// GitHub redirects here after installation
router.get(
  '/installations/callback',
  requireAuth,
  completeGithubInstallation
)

// Retrieve connected repositories
router.get(
  '/repositories',
  requireAuth,
  listGithubRepositories
)

router.get(
  '/repositories/:repositoryId/tree',
  requireAuth,
  getRepositoryTree
)

router.get(
  '/repositories/:repositoryId/files/:fileSha',
  requireAuth,
  getRepositoryFileContent
)

export default router
