// Measures the coding agent on small broken projects with failing tests.
// Run: npm run eval -w backend [-- case-name]. Needs Gemini (or another model)
// configured in .env and Docker running. Results go to eval/results.json.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'

import { env } from '../src/config/env.js'
import { buildAgent } from '../src/modules/analysis/agent.graph.js'
import { createMeter, modelSteps } from '../src/modules/analysis/agent.service.js'
import { runTests } from '../src/modules/analysis/sandbox.service.js'

const fixtures = join(import.meta.dirname, 'fixtures')
const descriptions = JSON.parse(readFileSync(join(fixtures, 'cases.json'), 'utf8')) as Record<string, string>
const only = process.argv[2]

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(dir, posix.join(prefix, entry.name))
      : [posix.join(prefix, entry.name)]
  )
}

const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? [])

async function runCase(name: string) {
  const dir = join(fixtures, name)
  const paths = listFiles(dir)
  const files = paths.map((path) => ({ path, sha: 'eval', content: readFileSync(join(dir, path), 'utf8') }))
  const sources = files.filter((file) => file.path.startsWith('src/'))
  const request = descriptions[name]!

  // GitHub tarballs have one top-level folder.
  const work = mkdtempSync(join(tmpdir(), 'devflow-eval-'))
  execFileSync('tar', ['-czf', 'repo.tgz', '-C', fixtures, name], { cwd: work })
  const tarball = readFileSync(join(work, 'repo.tgz'))

  // Simplified retrieval: the best keyword match; the agent reads the rest itself.
  const rank = (query: string) => {
    const wanted = words(query)
    return sources
      .map((file) => ({ file, score: [...words(file.path + file.content)].filter((word) => wanted.has(word)).length }))
      .sort((a, b) => b.score - a.score)
  }

  const meter = createMeter()
  const started = Date.now()
  const agent = buildAgent({
    retrieve: async (query) => rank(query).slice(0, 1).map((item) => item.file),
    searchCode: async (query) => rank(query).filter((item) => item.score > 0).slice(0, 2).map((item) => item.file),
    readFile: async (path) => files.find((file) => file.path === path) ?? null,
    ...modelSteps(`eval/${name}`, meter.callbacks),
    test: (patch) => runTests(tarball, patch, paths),
    step: async () => {},
  })

  try {
    const state = await agent.invoke({ request, paths }, { recursionLimit: 25 })
    // Changing an existing test would be cheating.
    if (process.env.EVAL_DEBUG) console.log(state.patch.map((file) => file.diff).join('\n'), state.explanation)
    const editedTests = state.patch.some((file) => file.path.startsWith('test/') && paths.includes(file.path))

    return {
      name,
      passed: state.test?.passed === true && !editedTests,
      attempts: state.attempts,
      seconds: Math.round((Date.now() - started) / 1000),
      ...meter.usage,
      note: editedTests ? 'edited the tests' : state.test?.passed ? '' : (state.test?.log ?? 'no change').slice(-200),
    }
  } catch (error) {
    return { name, passed: false, attempts: 0, seconds: Math.round((Date.now() - started) / 1000), ...meter.usage, note: String(error).slice(0, 200) }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

const runs = Number(process.env.EVAL_RUNS ?? 1)
// A quota error says nothing about the agent, so it is reported separately.
const quota = (note: string) => /RateLimit|429|quota/i.test(note)
const results = []
let stopped = false

for (let run = 1; run <= runs; run++) {
  for (const name of Object.keys(descriptions).filter((item) => !only || item === only)) {
    const result = { run, ...(await runCase(name)) }
    results.push(result)
    if (quota(result.note)) stopped = true
    console.log(`${result.passed ? 'PASS' : 'FAIL'} #${run} ${name} (${result.attempts} attempts, ${result.seconds}s, ${result.modelCalls} calls) ${result.note}`)
    if (stopped) break
  }
  if (stopped) break
}

const valid = results.filter((result) => !quota(result.note))
const passed = valid.filter((result) => result.passed)
const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0)

const summary = {
  model: env.OPENAI_MODEL,
  runs,
  tasks: valid.length,
  quotaErrors: results.length - valid.length,
  solved: passed.length,
  solvedFirstAttempt: passed.filter((result) => result.attempts === 1).length,
  averageSeconds: average(valid.map((result) => result.seconds)),
  averageModelCalls: average(valid.map((result) => result.modelCalls)),
  averageTokens: average(valid.map((result) => result.inputTokens + result.outputTokens)),
}

console.log(summary)
writeFileSync(join(import.meta.dirname, 'results.json'), JSON.stringify({ summary, results }, null, 2) + '\n')
process.exit(0)
