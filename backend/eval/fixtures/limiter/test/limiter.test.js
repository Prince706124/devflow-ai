const { test } = require('node:test')
const assert = require('node:assert')
const { createLimiter } = require('../src/limiter')
test('limit', () => {
  const limiter = createLimiter(3)
  assert.deepEqual([1, 2, 3, 4].map(() => limiter.allow()), [true, true, true, false])
})
test('reset', () => {
  const limiter = createLimiter(1)
  limiter.allow(); limiter.allow(); limiter.reset()
  assert.equal(limiter.allow(), true)
})
