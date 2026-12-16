
import app from './app.js'
import { env } from './config/env.js'

const server = app.listen(env.PORT, () => {
  console.log(
    `DevFlow AI backend running at http://localhost:${env.PORT}`
  )

  console.log(`Environment: ${env.NODE_ENV}`)
})

// Graceful shutdown
function shutdown() {
  console.log('Shutting down DevFlow AI backend...')

  server.close(() => {
    console.log('HTTP server closed successfully')
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
