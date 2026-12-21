import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { test } from 'node:test'

import { isValidSignature } from './github.webhook.js'

test('accepts only the correct webhook signature', () => {
  const body = Buffer.from('{"a":1}')
  const good = `sha256=${createHmac('sha256', 's3cret').update(body).digest('hex')}`

  assert.equal(isValidSignature(body, good, 's3cret'), true)
  assert.equal(isValidSignature(Buffer.from('{"a":2}'), good, 's3cret'), false)
  assert.equal(isValidSignature(body, good, 'other'), false)
  assert.equal(isValidSignature(body, '', 's3cret'), false)
})
