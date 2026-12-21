const { test } = require('node:test')
const assert = require('node:assert')
const { line } = require('../src/invoice')
test('line', () => assert.equal(line({ name: 'Book', cents: 1999 }), 'Book: $19.99'))
