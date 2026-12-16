const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseResourceId } = require('../build/src/validation/ids');
const { parsePageValue, encodeCursor, decodeCursor } = require('../build/src/validation/pagination');

test('parseResourceId accepts decimal ids within the PostgreSQL integer range', () => {
  assert.equal(parseResourceId('1'), 1);
  assert.equal(parseResourceId('2147483647'), 2147483647);
});

test('parseResourceId returns null for anything else', () => {
  for (const value of ['0', '-1', '01', '1.0', '1e3', '0x1', ' 1', '2147483648', '', 'abc', 1, ['1'], undefined, null]) {
    assert.equal(parseResourceId(value), null, String(value));
  }
});

const invalidPagination = { status: 400, code: 'INVALID_PAGINATION' };

test('parsePageValue accepts positive integers and rejects everything else', () => {
  assert.equal(parsePageValue('8'), 8);
  assert.equal(parsePageValue(1), 1);
  for (const value of ['0', '01', '1.5', '-1', ['1'], null, undefined, '9007199254740992']) {
    assert.throws(() => parsePageValue(value), invalidPagination, String(value));
  }
});

test('decodeCursor reads encoded cursors and rejects malformed ones', () => {
  const createdAt = new Date('2026-01-02T03:04:05.006Z');
  assert.deepEqual(decodeCursor(encodeCursor({ id: 5, createdAt })), {
    c: '2026-01-02T03:04:05.006Z',
    i: 5,
  });
  for (const value of ['', '!', Buffer.from('{}').toString('base64url'), 1, undefined]) {
    assert.throws(() => decodeCursor(value), invalidPagination, String(value));
  }
});
