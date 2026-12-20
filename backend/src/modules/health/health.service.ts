import { prisma } from '../../config/prisma.js'

export async function getDatabaseHealth() {
  const [userCount, repositoryCount, taskCount] =
    await prisma.$transaction([
      prisma.user.count(),
      prisma.repository.count(),
      prisma.agentTask.count(),
    ])

  return {
    database: 'connected',
    records: {
      users: userCount,
      repositories: repositoryCount,
      tasks: taskCount,
    },
  }
}