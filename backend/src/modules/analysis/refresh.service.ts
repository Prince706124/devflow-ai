// Keeps the search index in step with GitHub without needing webhooks.
import { prisma } from '../../config/prisma.js'
import { findOwnedRepository, getOctokit } from './issue-investigation.service.js'
import { indexRepository, indexVersion } from './indexing.service.js'

// Concurrent requests for one repository share a single refresh.
const running = new Map<string, Promise<void>>()

async function refresh(userId: string, repositoryId: string) {
  const repository = await findOwnedRepository(userId, repositoryId)

  if (!repository) return

  const octokit = await getOctokit(repository)
  const { data } = await octokit.request('GET /repos/{owner}/{repo}/git/trees/{tree_sha}', {
    owner: repository.ownerLogin,
    repo: repository.name,
    tree_sha: repository.defaultBranch,
  })
  const indexed = await prisma.repository.findUnique({
    where: { id: repository.id },
    select: { lastIndexedTreeSha: true },
  })

  if (indexed?.lastIndexedTreeSha !== indexVersion(data.sha)) {
    await indexRepository(userId, repository.id)
  }
}

export function refreshIndex(userId: string, repositoryId: string) {
  const key = `${userId}:${repositoryId}`
  let job = running.get(key)

  if (!job) {
    job = refresh(userId, repositoryId).finally(() => running.delete(key))
    running.set(key, job)
  }

  return job
}
