// Run: npx tsx --test src/modules/analysis/issue-investigation.service.test.ts
// Database, GitHub and the model are stubbed; nothing is called.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AIMessage } from '@langchain/core/messages'

import { githubApp } from '../../config/github-app.js'
import { chatModel, embeddings } from '../../config/llm.js'
import { prisma } from '../../config/prisma.js'
import { investigate, listRepositoryIssues } from './issue-investigation.service.js'
import { investigationSchema } from './issue-investigation.controller.js'
import { retrieveChunks } from './retrieval.service.js'

const stub = (target: object, key: string, value: unknown) =>
  Object.defineProperty(target, key, { value, configurable: true, writable: true })

let githubCalls = 0
let prompt = ''

stub(prisma.repository, 'findFirst', async ({ where }: any) =>
  where.installation.is.userId === 'owner'
    ? { id: 'r', name: 'n', fullName: 'o/n', ownerLogin: 'o', defaultBranch: 'main',
        installation: { githubInstallationId: '1' } }
    : null
)
stub(prisma.codeChunk, 'findMany', async () => [
  { symbolName: 'refreshToken', symbolKind: 'function', startLine: 4, endLine: 5,
    content: 'function refreshToken() {\n}', repositoryFile: { path: 'src/auth.ts' } },
])
stub(prisma, '$queryRaw', async () => [])
stub(embeddings, 'embedDocuments', async (texts: string[]) => texts.map(() => new Array(768).fill(0)))
stub(githubApp, 'getInstallationOctokit', async () => {
  githubCalls++
  return {
    request: async () => ({ data: [
      { number: 1, title: 'a bug', state: 'open', labels: [{ name: 'bug' }], comments: 0 },
      { number: 2, title: 'a PR', state: 'open', labels: [], pull_request: {} },
    ] }),
  }
})
stub(chatModel, 'invoke', async (value: { toString(): string }) => {
  prompt = value.toString()
  return new AIMessage('report')
})

const custom = investigationSchema.parse({
  mode: 'custom',
  title: 'Refresh token logout',
  description: 'Users are logged out after a token refresh.',
})

test('custom mode uses indexed code and never calls GitHub', async () => {
  const result = await investigate('owner', 'r', custom)
  assert.ok(result.status === 'ok')
  assert.equal(result.data.sources[0]?.path, 'src/auth.ts')
  assert.match(prompt, /4: function refreshToken/)
  assert.equal(githubCalls, 0)
})

test('another user gets nothing', async () => {
  assert.equal((await investigate('intruder', 'r', custom)).status, 'not_found')
  assert.equal(await listRepositoryIssues('intruder', 'r'), null)
})

test('issue list excludes pull requests', async () => {
  const result = await listRepositoryIssues('owner', 'r')
  assert.deepEqual(result?.issues.map((issue) => issue.number), [1])
})

test('semantic hits are retrieved without any shared keyword', async () => {
  stub(prisma.codeChunk, 'findMany', async () =>
    ['a', 'b'].map((id) => ({
      id, symbolName: id, symbolKind: 'function', startLine: 1, endLine: 1,
      content: `${id}()`, repositoryFile: { path: `src/${id}.ts` },
    }))
  )
  stub(prisma, '$queryRaw', async () => [{ id: 'b' }])

  const result = await retrieveChunks('r', 'zzz qqq')

  assert.deepEqual(result.chunks.map((chunk) => chunk.id), ['b'])
  assert.equal(result.semantic, true)
  assert.equal(result.keywordMatch, false)
})

test('rejects bad input', () => {
  assert.equal(investigationSchema.safeParse({ mode: 'github_issue', issueNumber: 0 }).success, false)
  assert.equal(investigationSchema.safeParse({ mode: 'custom', title: 'x' }).success, false)
})
