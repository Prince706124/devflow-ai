import type { ErrorRequestHandler } from 'express'

export const errorHandler: ErrorRequestHandler = (
  error,
  _req,
  res,
  _next
) => {
  // Malformed or oversized request bodies are the client's error.
  if (error.status >= 400 && error.status < 500 && error.expose) {
    res.status(error.status).json({ success: false, message: error.message })
    return
  }

  console.error('API Error:', error)

  res.status(500).json({
    success: false,
    message: 'Internal server error',
  })
}