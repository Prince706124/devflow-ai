// The sandbox test needs Docker running and the SANDBOX_IMAGE pulled.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { findPackageDir, runCommand, runTests, terminalDir } from './sandbox.service.js'

let hasDocker = true
try {
  execFileSync('docker', ['image', 'inspect', process.env.SANDBOX_IMAGE ?? 'node:22-alpine'], {
    stdio: 'ignore',
  })
} catch {
  hasDocker = false
}

test('picks the nearest package.json', () => {
  assert.equal(findPackageDir(['api/package.json', 'package.json'], 'api/src/a.js'), 'api')
  assert.equal(findPackageDir(['package.json'], 'src/a.js'), '.')
  assert.equal(terminalDir(['web/app/package.json', 'api/package.json']), 'api')
})

test('runs tests against the patched file without network', { skip: !hasDocker }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'devflow-'))

  try {
    // GitHub tarballs have one top-level folder.
    mkdirSync(join(dir, 'repo'))
    writeFileSync(join(dir, 'repo', 'a.js'), 'module.exports = 1\n')
    writeFileSync(
      join(dir, 'repo', 'a.test.js'),
      `const { test } = require('node:test'); const assert = require('node:assert')
test('value', () => assert.equal(require('./a.js'), 2))
test('offline', async () => assert.rejects(fetch('http://1.1.1.1')))
`
    )
    execFileSync('tar', ['-czf', 'repo.tgz', 'repo'], { cwd: dir })
    const tarball = readFileSync(join(dir, 'repo.tgz'))

    const fixed = await runTests(tarball, [{ path: 'a.js', newContent: 'module.exports = 2\n' }], [])
    assert.ok(fixed.passed, fixed.log)

    const broken = await runTests(tarball, [{ path: 'a.js', newContent: 'module.exports = 3\n' }], [])
    assert.equal(broken.passed, false)

    const ran = await runCommand(tarball, [], [], 'cat a.js; exit 3')
    assert.equal(ran.exitCode, 3)
    assert.match(ran.output, /module.exports = 1/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
