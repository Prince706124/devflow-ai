import assert from 'node:assert/strict'
import { test } from 'node:test'

import { applyEdits } from './patch.service.js'

const files = [{ path: 'a.js', sha: 's1', content: 'const x = 1\r\nconst y = 1\r\n' }]
const edit = (search: string, replace: string, path = 'a.js') => ({ path, search, replace, reason: 'r' })

test('applies an exact edit and keeps line endings', () => {
  const [file] = applyEdits(files, [edit('const x = 1\n', "const x = '$&'\n")])
  assert.equal(file?.newContent, "const x = '$&'\r\nconst y = 1\r\n")
  assert.equal(file?.baseSha, 's1')
  assert.match(file!.diff, /^-const x = 1$/m)
})

test('rejects ambiguous, missing, foreign and empty edits', () => {
  assert.throws(() => applyEdits(files, [edit('= 1', '= 2')]), /exactly once/)
  assert.throws(() => applyEdits(files, [edit('nope', 'x')]), /exactly once/)
  assert.throws(() => applyEdits(files, [edit('const', 'x', '.env')]), /supplied files/)
  assert.throws(() => applyEdits(files, []), /No edits/)
  assert.throws(() => applyEdits(files, [edit('const x', 'const x')]), /change anything/)
})

test('creates a new file only at a safe path', () => {
  const [file] = applyEdits(files, [edit('', 'module.exports = 1\n', 'src/new.js')])
  assert.equal(file?.baseSha, '')
  assert.match(file!.diff, /^--- \/dev\/null/m)
  assert.equal(file?.newContent, 'module.exports = 1\n')

  for (const path of ['../x.js', '/etc/x', '.env', '.github/workflows/a.yml', 'a/.hidden/b.js']) {
    assert.throws(() => applyEdits(files, [edit('', 'x', path)]), /supplied files/, path)
  }
})
