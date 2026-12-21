import assert from 'node:assert/strict'
import { test } from 'node:test'

import { detectIntent, isFollowUp, issueNumber, toProblem } from '../src/features/repositories/intent.ts'

test('routes messages', () => {
  assert.equal(detectIntent('Login returns 500 after I refresh'), 'investigate')
  assert.equal(detectIntent('How does authentication work?'), 'ask')
  assert.equal(detectIntent('can you fix the login error'), 'edit')
  assert.equal(detectIntent('Make the changes'), 'edit')
})

test('recognises follow-ups and issue numbers', () => {
  assert.ok(isFollowUp('ok, make the changes'))
  assert.ok(isFollowUp('fix it but keep the log'))
  assert.ok(!isFollowUp('fix the login page'))
  assert.equal(issueNumber('investigate issue #12'), 12)
  assert.equal(issueNumber('#7'), 7)
  assert.equal(issueNumber('it fails 3 times'), null)
  assert.equal(toProblem('Crash\ndetails').mode, 'custom')
})
