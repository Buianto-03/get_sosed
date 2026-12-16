const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseResourceId } = require('../build/src/validation/ids');

test('parseResourceId accepts decimal ids within the PostgreSQL integer range', () => {
  assert.equal(parseResourceId('1'), 1);
  assert.equal(parseResourceId('2147483647'), 2147483647);
});

test('parseResourceId returns null for anything else', () => {
  for (const value of ['0', '-1', '01', '1.0', '1e3', '0x1', ' 1', '2147483648', '', 'abc', 1, ['1'], undefined, null]) {
    assert.equal(parseResourceId(value), null, String(value));
  }
});
