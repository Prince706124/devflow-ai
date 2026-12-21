
import app from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'

const server = app.listen(env.PORT, () => {
  console.log(
    `DevFlow AI backend running at http://localhost:${env.PORT}`
  )

  console.log(`Environment: ${env.NODE_ENV}`)
})

// Agent runs live in this process, so any still marked running were lost.
void prisma.agentTask
  .updateMany({ where: { status: 'PLANNING' }, data: { status: 'FAILED' } })
  .catch((error) => console.error('Could not reset agent runs:', error))

// Graceful shutdown
function shutdown() {
  console.log('Shutting down DevFlow AI backend...')

  server.close(() => {
    console.log('HTTP server closed successfully')
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
