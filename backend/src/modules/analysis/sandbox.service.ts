// Runs a repository's tests in throwaway containers. Repository code never
// runs on the host: no host folders are mounted, files are piped in.
// Containers lower the risk but are not a perfect security boundary.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { posix } from 'node:path'

import { env } from '../../config/env.js'

const TIMEOUT_MS = 3 * 60 * 1000
const MAX_LOG = 20_000
const WORKDIR = '/home/node/repo'

export interface TestResult {
  passed: boolean
  command: string
  log: string
}

function docker(args: string[], stdin?: Buffer | string, container?: string) {
  return new Promise<{ code: number; log: string }>((resolve, reject) => {
    const child = spawn('docker', args, { windowsHide: true })
    let log = ''
    let timedOut = false
    const append = (chunk: Buffer) => {
      log = (log + chunk.toString()).slice(-MAX_LOG)
    }
    // Killing the CLI would leave the container running, so remove it.
    const timer = setTimeout(() => {
      timedOut = true
      if (container) spawn('docker', ['rm', '-f', container], { windowsHide: true })
      else child.kill()
    }, TIMEOUT_MS)

    child.stdout.on('data', append)
    child.stderr.on('data', append)
    child.stdin.on('error', () => {})
    child.on('error', reject)
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({
        code: timedOut ? 124 : (code ?? 1),
        log: timedOut ? `${log}\nTimed out.` : log,
      })
    })
    child.stdin.end(stdin)
  })
}

// The directory of the nearest package.json above the changed file.
export function findPackageDir(treePaths: string[], changedPath: string) {
  const all = new Set(treePaths)

  for (let dir = posix.dirname(changedPath); dir !== '.'; dir = posix.dirname(dir)) {
    if (all.has(`${dir}/package.json`)) return dir
  }

  return '.'
}

type Files = { path: string; newContent: string }[]

type Run = (
  script: string,
  options?: { network?: boolean; stdin?: Buffer | string; arg?: string }
) => Promise<{ code: number; log: string }>

// A fresh copy of the repository with the changed files and dependencies.
async function withRepository<T>(
  tarball: Buffer,
  files: Files,
  packageDir: string,
  use: (run: Run, install: { code: number; log: string }) => Promise<T>
) {
  const volume = `devflow-${randomUUID()}`

  const run: Run = (script, options = {}) => {
    const name = `devflow-${randomUUID()}`

    return docker(
      [
        'run', '--rm', '-i', '--name', name,
        '--user', 'node',
        '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges',
        '--memory', '1g', '--cpus', '1', '--pids-limit', '256',
        ...(options.network ? [] : ['--network', 'none']),
        '-e', 'CI=true',
        '-v', `${volume}:/home/node`,
        env.SANDBOX_IMAGE,
        'sh', '-c', script, 'sh', options.arg ?? '',
      ],
      options.stdin,
      name
    )
  }

  const mustSucceed = async (...args: Parameters<typeof run>) => {
    const result = await run(...args)
    if (result.code !== 0) throw new Error(`Sandbox setup failed:\n${result.log}`)
  }

  try {
    await mustSucceed(`mkdir ${WORKDIR} && tar -xz -C ${WORKDIR} --strip-components=1`, {
      stdin: tarball,
    })

    for (const file of files) {
      if (file.path.startsWith('/') || file.path.split('/').includes('..')) {
        throw new Error('Unsafe file path in patch.')
      }

      await mustSucceed('mkdir -p "$(dirname "$1")" && cat > "$1"', {
        stdin: file.newContent,
        arg: `${WORKDIR}/${file.path}`,
      })
    }

    // Only the install step gets network access, and install scripts are off.
    const install = await run(
      `cd "$1" && if [ -f package.json ]; then npm install --ignore-scripts --no-audit --no-fund; fi`,
      { network: true, arg: `${WORKDIR}/${packageDir}` }
    )

    return await use(run, install)
  } finally {
    await docker(['volume', 'rm', '-f', volume]).catch(() => {})
  }
}

export async function runTests(
  tarball: Buffer,
  files: Files,
  treePaths: string[]
): Promise<TestResult> {
  const packageDir = findPackageDir(treePaths, files[0]?.path ?? '.')

  return withRepository(tarball, files, packageDir, async (run, install) => {
    if (install.code !== 0) {
      return { passed: false, command: 'npm install', log: install.log }
    }

    const test = await run(
      `cd "$1" && if [ -f package.json ] && node -e "process.exit(require('./package.json').scripts?.test ? 0 : 1)"; then echo '> npm test'; npm test; else echo '> node --test'; node --test; fi`,
      { arg: `${WORKDIR}/${packageDir}` }
    )
    const noTests = /^(#|ℹ) tests 0$/m.test(test.log)

    return {
      passed: test.code === 0 && !noTests,
      command: `${packageDir}: ${test.log.match(/^> (npm test|node --test)$/m)?.[1] ?? 'tests'}`,
      log: noTests ? `${test.log}\nNo tests were found.` : test.log,
    }
  })
}

// Where the terminal starts: the changed package, else the outermost one.
export function terminalDir(treePaths: string[], changedPath?: string) {
  if (changedPath) return findPackageDir(treePaths, changedPath)

  const [first] = treePaths
    .filter((path) => /(^|\/)package\.json$/.test(path) && !path.includes('node_modules/'))
    .sort((a, b) => a.split('/').length - b.split('/').length)

  return first ? posix.dirname(first) : '.'
}

// Runs one user command without network access.
// shortcut: a new container per command, so nothing persists between commands;
// keep a container per session if people need that.
export function runCommand(
  tarball: Buffer,
  files: Files,
  treePaths: string[],
  command: string
) {
  const cwd = terminalDir(treePaths, files[0]?.path)

  return withRepository(tarball, files, cwd, async (run, install) => {
    if (install.code !== 0) return { cwd, exitCode: install.code, output: install.log }

    const result = await run('cd "$1" && timeout 60 sh 2>&1', {
      stdin: command,
      arg: `${WORKDIR}/${cwd}`,
    })

    return { cwd, exitCode: result.code, output: result.log }
  })
}
