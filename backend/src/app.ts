
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'

import { env } from './config/env.js'
import healthRoutes from './modules/health/health.routes.js'
import { errorHandler } from './middleware/error.middleware.js'
import cookieParser from 'cookie-parser'
import authRoutes from './modules/auth/auth.routes.js'
import githubRoutes from './modules/github/github.routes.js'
import analysisRoutes from './modules/analysis/analysis.routes.js'
import { githubWebhookController } from './modules/github/github.webhook.js'

const app = express()

app.disable('x-powered-by')

// Behind Render's proxy: the client address comes from the forwarded header.
if (env.NODE_ENV === 'production') app.set('trust proxy', 1)

app.use(helmet())

app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
)

// Signature checks need the exact bytes, so this comes before the JSON parser.
app.post(
  '/api/github/webhooks',
  express.raw({ type: 'application/json', limit: '5mb' }),
  githubWebhookController
)

app.use(express.json({ limit: '1mb' }))

app.use(cookieParser(env.AUTH_COOKIE_SECRET))

// API routes
app.use('/api/auth', authRoutes)
app.use('/api/github', githubRoutes)
app.use('/api/analysis', analysisRoutes)
app.use('/api/health', healthRoutes)

// Handle unknown routes
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  })
})

// Global error handler
app.use(errorHandler)

export default app