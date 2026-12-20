
import { Router } from 'express'

import {
  startGithubLogin,
  githubCallback,
  getCurrentUser,
  logout,
} from './auth.controller.js'

const router = Router()

router.get('/github', startGithubLogin)

router.get('/github/callback', githubCallback)

router.get('/me', getCurrentUser)

router.post('/logout', logout)

export default router
