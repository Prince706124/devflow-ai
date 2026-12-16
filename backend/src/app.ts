
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'

const app = express()

// Hide Express identification header
app.disable('x-powered-by')

// Security headers
app.use(helmet())

// Allow requests from our frontend
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  })
)

// Parse incoming JSON request bodies
app.use(express.json({ limit: '1mb' }))

// Health-check endpoint
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'DevFlow AI backend is running',
    timestamp: new Date().toISOString(),
  })
})

app.get('/api/health/db', async (_req, res) => {
  try {
    const userCount = await prisma.user.count()

    res.status(200).json({
  success: true,
  message: 'Database connected successfully',
  userCount,
})
  } catch (error) {
    console.error('Database connection failed:', error)

    res.status(503).json({
      success: false,
      message: 'Database connection failed',
    })
  }
})

// Handle unknown routes
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  })
})

export default app
