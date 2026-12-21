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
import {
  decidePatchController,
  generatePatchController,
  listPatchesController,
  pullRequestController,
  terminalController,
  testPatchController,
} from './patch.controller.js'
import { aiRateLimit, terminalRateLimit } from '../../middleware/rate-limit.middleware.js'
import { freshIndex } from '../../middleware/fresh-index.middleware.js'

const router = Router()

router.get(
  '/repositories/:repositoryId',
  requireAuth,
  analyzeRepositoryController
)
router.post(
  '/repositories/:repositoryId/ask',
  requireAuth,
  aiRateLimit,
  freshIndex,
  askRepositoryQuestionController
)

router.post(
  '/repositories/:repositoryId/index',
  requireAuth,
  aiRateLimit,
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
  aiRateLimit,
  freshIndex,
  investigateController
)


router.get(
  '/repositories/:repositoryId/patches',
  requireAuth,
  listPatchesController
)

router.post(
  '/repositories/:repositoryId/patches',
  requireAuth,
  aiRateLimit,
  freshIndex,
  generatePatchController
)

router.post(
  '/patches/:taskId/decision',
  requireAuth,
  decidePatchController
)

router.post('/patches/:taskId/test', requireAuth, aiRateLimit, testPatchController)

router.post('/patches/:taskId/pull-request', requireAuth, pullRequestController)

router.post(
  '/repositories/:repositoryId/terminal',
  requireAuth,
  terminalRateLimit,
  terminalController
)

export default router