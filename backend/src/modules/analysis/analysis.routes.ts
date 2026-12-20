import { Router } from 'express'

import { requireAuth } from '../../middleware/auth.middleware.js'
import {
  analyzeRepositoryController,
} from './analysis.controller.js'
import {
  askRepositoryQuestionController,
} from './codebase.controller.js'
import {
  indexRepositoryController,
} from './indexing.controller.js'

import {
  investigateController,
  listIssuesController,
} from './issue-investigation.controller.js'

const router = Router()

router.get(
  '/repositories/:repositoryId',
  requireAuth,
  analyzeRepositoryController
)
router.post(
  '/repositories/:repositoryId/ask',
  requireAuth,
  askRepositoryQuestionController
)

router.post(
  '/repositories/:repositoryId/index',
  requireAuth,
  indexRepositoryController
)

router.get(
  '/repositories/:repositoryId/issues',
  requireAuth,
  listIssuesController
)

router.post(
  '/repositories/:repositoryId/investigate',
  requireAuth,
  investigateController
)


export default router