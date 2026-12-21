import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildAgent, type AgentTools } from './agent.graph.js'

const file = { path: 'a.js', sha: 's', content: 'const x = 1\n' }

function fakes(passOnAttempt: number) {
  const log: string[] = []
  let runs = 0
  let reads = 0
  const tools: AgentTools = {
    retrieve: async () => [file],
    searchCode: async () => [],
    // Each lookup finds a new file, so only the limit can stop it.
    readFile: async () => ({ path: `extra${++reads}.js`, sha: 's', content: 'x' }),
    // Always asks to read more, so the tool-call limit has to stop it.
    decide: async () => ({ action: 'read_file', argument: 'b.js' }),
    propose: async (prompt) => {
      log.push(prompt)
      return { explanation: 'e', edits: [{ path: 'a.js', search: 'x = 1', replace: `x = ${log.length + 1}`, reason: 'r' }] }
    },
    test: async () => ({ passed: ++runs >= passOnAttempt, command: 'npm test', log: 'expected 2' }),
    step: async () => {},
  }

  return { tools, log, reads: () => reads }
}

test('retries with the test output until tests pass', async () => {
  const { tools, log, reads } = fakes(2)
  const state = await buildAgent(tools).invoke({ request: 'fix', paths: ['a.js'] })

  assert.equal(state.test?.passed, true)
  assert.equal(state.attempts, 2)
  assert.match(log[1]!, /tests failed[\s\S]*expected 2/)
  assert.match(state.patch[0]!.newContent, /x = 3/)
  assert.equal(reads(), 2)
})

test('gives up after three failing attempts', async () => {
  const state = await buildAgent(fakes(99).tools).invoke({ request: 'fix', paths: ['a.js'] })

  assert.equal(state.attempts, 3)
  assert.equal(state.test?.passed, false)
})

test('stops exploring when a lookup finds nothing new', async () => {
  const { tools } = fakes(1)
  let lookups = 0
  tools.readFile = async () => (lookups++, null)
  await buildAgent(tools).invoke({ request: 'fix', paths: ['a.js'] })

  assert.equal(lookups, 1)
})

test('keeps the change when tests cannot run', async () => {
  const { tools, log } = fakes(1)
  tools.test = async () => {
    throw new Error('Docker is not running')
  }
  const state = await buildAgent(tools).invoke({ request: 'fix', paths: ['a.js'] })

  assert.equal(log.length, 1)
  assert.equal(state.patch.length, 1)
  assert.equal(state.test?.passed, false)
})
