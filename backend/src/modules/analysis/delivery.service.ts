// What happens to an approved patch: test it, then open a pull request.
import { prisma } from '../../config/prisma.js'
import { findOwnedRepository, getOctokit } from './issue-investigation.service.js'
import { ownedPatches, type PatchOutput } from './patch.service.js'
import { runCommand, runTests, type TestResult } from './sandbox.service.js'

const MAX_TARBALL = 30 * 1024 * 1024
// A test run left in TESTING this long was lost to a restart.
const STALE_RUN_MS = 20 * 60 * 1000

async function loadTask(userId: string, taskId: string) {
  const task = await prisma.agentTask.findFirst({
    where: { ...ownedPatches(userId), id: taskId },
    include: { executions: { orderBy: { attempt: 'asc' } } },
  })

  if (!task) return null

  const repository = await findOwnedRepository(userId, task.repositoryId)
  const patch = task.executions[0]?.output as unknown as PatchOutput | undefined

  return repository && patch ? { task, repository, patch } : null
}

type LoadedTask = NonNullable<Awaited<ReturnType<typeof loadTask>>>

// The default branch as it is now; `stale` when a patched file has changed.
export async function currentBase({
  repository,
  patch,
}: Pick<LoadedTask, 'repository' | 'patch'>) {
  const octokit = await getOctokit(repository)
  const repo = { owner: repository.ownerLogin, repo: repository.name }
  const { data: ref } = await octokit.request(
    'GET /repos/{owner}/{repo}/git/ref/{ref}',
    { ...repo, ref: `heads/${repository.defaultBranch}` }
  )
  const { data: tree } = await octokit.request(
    'GET /repos/{owner}/{repo}/git/trees/{tree_sha}',
    { ...repo, tree_sha: ref.object.sha, recursive: '1' }
  )
  const entries = new Map(tree.tree.map((entry) => [entry.path ?? '', entry]))
  // A new file (empty baseSha) is stale if someone created that path meanwhile.
  const stale = patch.files.some((file) =>
    file.baseSha ? entries.get(file.path)?.sha !== file.baseSha : entries.has(file.path)
  )

  return { octokit, repo, commitSha: ref.object.sha, treeSha: tree.sha, entries, stale }
}

async function download(base: Awaited<ReturnType<typeof currentBase>>) {
  const { data } = await base.octokit.request('GET /repos/{owner}/{repo}/tarball/{ref}', {
    ...base.repo,
    ref: base.commitSha,
  })
  const tarball = Buffer.from(data as ArrayBuffer)

  if (tarball.length > MAX_TARBALL) throw new Error('Repository is too large to run.')

  return tarball
}

// Downloads that commit and runs its tests with the changed files.
export async function testAgainst(
  base: Awaited<ReturnType<typeof currentBase>>,
  files: PatchOutput['files']
) {
  return runTests(await download(base), files, [...base.entries.keys()])
}

// Runs a command on the default branch, or on it plus a proposed change.
export async function runInTerminal(
  userId: string,
  repositoryId: string,
  command: string,
  taskId?: string
) {
  const repository = await findOwnedRepository(userId, repositoryId)

  if (!repository) return { status: 'not_found' as const }

  let files: PatchOutput['files'] = []

  if (taskId) {
    const loaded = await loadTask(userId, taskId)

    if (!loaded || loaded.repository.id !== repository.id) return { status: 'not_found' as const }

    files = loaded.patch.files
  }

  const base = await currentBase({ repository, patch: { explanation: '', files } })

  if (base.stale) return { status: 'stale' as const }

  const result = await runCommand(
    await download(base),
    files,
    [...base.entries.keys()],
    command
  )

  return { status: 'ok' as const, ...result }
}

async function execute(loaded: LoadedTask, executionId: string) {
  let result: TestResult

  try {
    const base = await currentBase(loaded)

    if (base.stale) throw new Error('The files changed on GitHub. Generate a new patch.')

    result = await testAgainst(base, loaded.patch.files)
  } catch (error) {
    console.error('Test run failed:', error)
    result = {
      passed: false,
      command: 'setup',
      log: error instanceof Error ? error.message : 'Unknown error',
    }
  }

  await prisma.$transaction([
    prisma.agentExecution.update({
      where: { id: executionId },
      data: {
        status: result.passed ? 'SUCCEEDED' : 'FAILED',
        output: { ...result },
        finishedAt: new Date(),
      },
    }),
    prisma.agentTask.update({
      where: { id: loaded.task.id },
      data: { status: 'APPROVED' },
    }),
  ])
}

export async function startTestRun(userId: string, taskId: string) {
  const loaded = await loadTask(userId, taskId)

  if (!loaded) return 'not_found' as const

  // Claim the task so two clicks can't start two runs.
  const { count } = await prisma.agentTask.updateMany({
    where: {
      id: taskId,
      OR: [
        { status: 'APPROVED' },
        { status: 'TESTING', updatedAt: { lt: new Date(Date.now() - STALE_RUN_MS) } },
      ],
    },
    data: { status: 'TESTING' },
  })

  if (count !== 1) return 'not_approved' as const

  const execution = await prisma.agentExecution.create({
    data: { taskId, attempt: loaded.task.executions.length + 1 },
    select: { id: true },
  })

  // Runs after the response; the UI polls the patch list.
  // shortcut: in-process, move to a BullMQ worker when more than one
  // API instance runs or runs must survive restarts.
  void execute(loaded, execution.id).catch((error) =>
    console.error('Could not save test result:', error)
  )

  return 'started' as const
}

export async function createPullRequest(userId: string, taskId: string) {
  const loaded = await loadTask(userId, taskId)

  if (!loaded) return { status: 'not_found' as const }

  const { task, repository, patch } = loaded
  const lastRun = task.executions.length > 1 ? task.executions.at(-1) : undefined

  if (lastRun?.status !== 'SUCCEEDED') return { status: 'not_tested' as const }

  const { count } = await prisma.agentTask.updateMany({
    where: { id: taskId, status: 'APPROVED' },
    data: { status: 'IN_PROGRESS' },
  })

  if (count !== 1) return { status: 'not_approved' as const }

  const release = () =>
    prisma.agentTask.update({ where: { id: taskId }, data: { status: 'APPROVED' } })

  try {
    const base = await currentBase(loaded)

    if (base.stale) {
      await release()
      return { status: 'stale' as const }
    }

    const { data: tree } = await base.octokit.request('POST /repos/{owner}/{repo}/git/trees', {
      ...base.repo,
      base_tree: base.treeSha,
      tree: patch.files.map((file) => ({
        path: file.path,
        mode: (base.entries.get(file.path)?.mode ?? '100644') as '100644',
        type: 'blob' as const,
        content: file.newContent,
      })),
    })
    const { data: commit } = await base.octokit.request('POST /repos/{owner}/{repo}/git/commits', {
      ...base.repo,
      message: `fix: ${task.title}`,
      tree: tree.sha,
      parents: [base.commitSha],
    })

    // Always a new branch, never the default branch. Nothing is merged.
    const branch = `devflow/patch-${task.id}`
    await base.octokit
      .request('POST /repos/{owner}/{repo}/git/refs', {
        ...base.repo,
        ref: `refs/heads/${branch}`,
        sha: commit.sha,
      })
      .catch((error: { status?: number }) => {
        // Left over from an earlier attempt that failed after this step.
        if (error.status !== 422) throw error
        return base.octokit.request('PATCH /repos/{owner}/{repo}/git/refs/{ref}', {
          ...base.repo,
          ref: `heads/${branch}`,
          sha: commit.sha,
          force: true,
        })
      })

    const { data: pull } = await base.octokit.request('POST /repos/{owner}/{repo}/pulls', {
      ...base.repo,
      title: task.title,
      head: branch,
      base: repository.defaultBranch,
      body: [
        patch.explanation,
        task.githubIssueNumber ? `Related to #${task.githubIssueNumber}` : '',
        '_Generated by DevFlow AI, approved by a human and tested in a sandbox. Review before merging._',
      ].join('\n\n'),
    })

    await prisma.$transaction([
      prisma.pullRequest.create({
        data: {
          githubPrNumber: pull.number,
          title: pull.title,
          url: pull.html_url,
          branchName: branch,
          repositoryId: repository.id,
          taskId,
        },
      }),
      prisma.agentTask.update({ where: { id: taskId }, data: { status: 'COMPLETED' } }),
    ])

    return { status: 'ok' as const, url: pull.html_url }
  } catch (error) {
    await release()
    throw error
  }
}
