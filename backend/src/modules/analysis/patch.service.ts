// Patch storage, review and approval. The agent in agent.graph.ts writes them.
import { createTwoFilesPatch } from 'diff'

import { prisma } from '../../config/prisma.js'
import { runAgent } from './agent.service.js'
import { currentBase } from './delivery.service.js'
import type { TestResult } from './sandbox.service.js'
import {
  findOwnedRepository,
  loadProblem,
  type InvestigationInput,
} from './issue-investigation.service.js'

export interface SourceFile {
  path: string
  sha: string
  content: string
}

export interface PatchFile {
  path: string
  baseSha: string
  diff: string
  newContent: string
  reasons: string[]
}

export interface PatchOutput {
  explanation: string
  files: PatchFile[]
  metrics?: {
    durationMs: number
    attempts: number
    modelCalls: number
    inputTokens: number
    outputTokens: number
  }
}

type Edit = { path: string; search: string; replace: string; reason: string }

// A new file may not leave the repository or touch hidden files such as
// .env or .github workflows.
const SAFE_NEW_PATH = /^(?!.*(^|\/)\.)[\w-]+(\/[\w-]+)*(\.[\w-]+)?$/

// Every edit must hit exactly one place in a file the model was shown, or
// create a new file with an empty `search`; anything else is rejected.
export function applyEdits(files: SourceFile[], edits: Edit[]): PatchFile[] {
  if (edits.length === 0) {
    throw new Error('No edits were proposed.')
  }

  const lf = (text: string) => text.replace(/\r\n/g, '\n')
  const changed = new Map<string, { file: SourceFile | null; content: string; reasons: string[] }>()

  for (const edit of edits) {
    const file = files.find((item) => item.path === edit.path) ?? null
    let state = changed.get(edit.path)

    if (!state && !file) {
      if (edit.search !== '' || !SAFE_NEW_PATH.test(edit.path)) {
        throw new Error(`"${edit.path}" is not one of the supplied files.`)
      }

      state = { file: null, content: '', reasons: [] }
    }

    state ??= { file, content: lf(file!.content), reasons: [] }

    if (state.file === null && edit.search === '') {
      state.content = lf(edit.replace)
    } else {
      const search = lf(edit.search)

      if (!search || state.content.split(search).length !== 2) {
        throw new Error(`The search text for ${edit.path} must match exactly once.`)
      }

      // A function replacement keeps "$" sequences in code literal.
      state.content = state.content.replace(search, () => lf(edit.replace))
    }

    state.reasons.push(edit.reason)
    changed.set(edit.path, state)
  }

  const patched = [...changed].flatMap(([path, { file, content, reasons }]) => {
    const before = file ? lf(file.content) : ''

    if (content === before) return []

    return [{
      path,
      // Empty for a new file.
      baseSha: file?.sha ?? '',
      diff: createTwoFilesPatch(file ? `a/${path}` : '/dev/null', `b/${path}`, before, content),
      // Restore the file's own line endings for a later commit.
      newContent: file?.content.includes('\r\n') ? content.replace(/\n/g, '\r\n') : content,
      reasons,
    }]
  })

  if (patched.length === 0) {
    throw new Error('The edits do not change anything.')
  }

  return patched
}

// Creates the task and lets the agent work in the background.
export async function generatePatch(
  userId: string,
  repositoryId: string,
  input: InvestigationInput,
  analysis: string,
  feedback: string
) {
  const repository = await findOwnedRepository(userId, repositoryId)

  if (!repository) return { status: 'not_found' as const }

  const loaded = await loadProblem(repository, input)

  if (!loaded) return { status: 'pull_request' as const }

  if ((await prisma.codeChunk.count({ where: { repositoryId: repository.id } })) === 0) {
    return { status: 'not_indexed' as const }
  }

  // One run at a time: a local model serves one request at a time anyway.
  if (await prisma.agentTask.findFirst({ where: { userId, status: 'PLANNING' }, select: { id: true } })) {
    return { status: 'busy' as const }
  }

  const { problem } = loaded
  const task = await prisma.agentTask.create({
    data: {
      title: problem.title.slice(0, 200),
      description: problem.report,
      taskType: 'CODE_FIX',
      status: 'PLANNING',
      githubIssueNumber: input.mode === 'github_issue' ? input.issueNumber : null,
      userId,
      repositoryId: repository.id,
      executions: { create: { attempt: 1 } },
    },
    select: { id: true, executions: { select: { id: true } } },
  })
  const request = [
    problem.report.slice(0, 6_000),
    analysis && `Earlier analysis:\n${analysis.slice(0, 3_000)}`,
    feedback && `Additional instructions from the user:\n${feedback}`,
  ]
    .filter(Boolean)
    .join('\n\n')

  void runAgent(repository, task.id, task.executions[0]!.id, request).catch((error) =>
    console.error('Could not save the agent run:', error)
  )

  return { status: 'ok' as const, taskId: task.id }
}

export const ownedPatches = (userId: string) => ({
  userId,
  taskType: 'CODE_FIX' as const,
  repository: { is: { installation: { is: { userId } } } },
})

export async function listPatches(userId: string, repositoryId: string) {
  const tasks = await prisma.agentTask.findMany({
    where: { ...ownedPatches(userId), repositoryId },
    orderBy: { createdAt: 'desc' },
    take: 10,
    include: {
      executions: { orderBy: { attempt: 'asc' }, include: { steps: { orderBy: { position: 'asc' } } } },
      pullRequest: true,
    },
  })

  return tasks.map((task) => {
    const output = task.executions[0]?.output as unknown as PatchOutput | undefined

    return {
      id: task.id,
      title: task.title,
      status: task.status,
      createdAt: task.createdAt,
      explanation: output?.explanation ?? '',
      metrics: output?.metrics ?? null,
      steps: (task.executions[0]?.steps ?? []).map((step) => ({
        name: step.name,
        detail: (step.output as { detail?: string } | null)?.detail ?? '',
      })),
      // Attempt 1 is the patch itself; later attempts are test runs.
      test:
        task.executions.length > 1
          ? (task.executions.at(-1)?.output as unknown as TestResult | null)
          : null,
      pullRequest: task.pullRequest
        ? { url: task.pullRequest.url, status: task.pullRequest.status }
        : null,
      files: (output?.files ?? []).map(({ path, diff, reasons }) => ({
        path,
        diff,
        reasons,
      })),
    }
  })
}

export async function decidePatch(
  userId: string,
  taskId: string,
  decision: 'approve' | 'reject'
) {
  const task = await prisma.agentTask.findFirst({
    where: { ...ownedPatches(userId), id: taskId },
    include: { executions: { orderBy: { attempt: 'asc' } } },
  })

  if (!task) return 'not_found' as const

  // Approval is only valid for the file versions the patch was built on.
  if (decision === 'approve') {
    const repository = await findOwnedRepository(userId, task.repositoryId)
    const patch = task.executions[0]?.output as unknown as PatchOutput | undefined

    if (!repository || !patch) return 'not_found' as const

    if ((await currentBase({ repository, patch })).stale) return 'stale' as const
  }

  // The status filter makes a second or concurrent decision a no-op.
  const { count } = await prisma.agentTask.updateMany({
    where: { id: task.id, status: 'WAITING_FOR_APPROVAL' },
    data: { status: decision === 'approve' ? 'APPROVED' : 'CANCELLED' },
  })

  return count === 1 ? ('ok' as const) : ('already_decided' as const)
}
