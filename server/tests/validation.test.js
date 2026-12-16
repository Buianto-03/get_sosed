const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseResourceId } = require('../build/src/validation/ids');
const {
  parsePageValue,
  encodeCursor,
  decodeCursor,
} = require('../build/src/validation/pagination');
const {
  parseListingInput,
  parseRemovePhotoIds,
} = require('../build/src/validation/listingInput');

test('parseResourceId accepts decimal ids within the PostgreSQL integer range', () => {
  assert.equal(parseResourceId('1'), 1);
  assert.equal(parseResourceId('2147483647'), 2147483647);
});

test('parseResourceId returns null for anything else', () => {
  for (const value of [
    '0',
    '-1',
    '01',
    '1.0',
    '1e3',
    '0x1',
    ' 1',
    '2147483648',
    '',
    'abc',
    1,
    ['1'],
    undefined,
    null,
  ]) {
    assert.equal(parseResourceId(value), null, String(value));
  }
});

const invalidPagination = { status: 400, code: 'INVALID_PAGINATION' };

test('parsePageValue accepts positive integers and rejects everything else', () => {
  assert.equal(parsePageValue('8'), 8);
  assert.equal(parsePageValue(1), 1);
  for (const value of [
    '0',
    '01',
    '1.5',
    '-1',
    ['1'],
    null,
    undefined,
    '9007199254740992',
  ]) {
    assert.throws(
      () => parsePageValue(value),
      invalidPagination,
      String(value),
    );
  }
});

test('decodeCursor reads encoded cursors and rejects malformed ones', () => {
  const createdAt = new Date('2026-01-02T03:04:05.006Z');
  assert.deepEqual(decodeCursor(encodeCursor({ id: 5, createdAt })), {
    c: '2026-01-02T03:04:05.006Z',
    i: 5,
  });
  for (const value of [
    '',
    '!',
    Buffer.from('{}').toString('base64url'),
    1,
    undefined,
  ]) {
    assert.throws(() => decodeCursor(value), invalidPagination, String(value));
  }
});

const invalidListing = (message) => ({
  status: 400,
  code: 'INVALID_LISTING_DATA',
  message,
});

test('parseListingInput trims text, converts numbers and deduplicates tags', () => {
  const values = parseListingInput({
    title: ' Room ',
    body: 'Description',
    city: 'City',
    address: 'Street',
    price: '25000',
    square: '18',
    rooms: '2',
    floor: '3',
    tagIds: '[1,1,2]',
  });
  assert.equal(values.title, 'Room');
  assert.equal(values.price, 25000);
  assert.equal(values.district, null);
  assert.equal(values.coordinates, null);
  assert.deepEqual(values.tagIds, [1, 2]);
  assert.throws(() => parseListingInput({}), invalidListing('Invalid title'));
});

test('parseListingInput accepts tagIds only as a JSON array string', () => {
  const fields = {
    title: 'Room',
    body: 'Description',
    city: 'City',
    address: 'Street',
    price: '25000',
    square: '18',
    rooms: '2',
    floor: '3',
  };
  assert.deepEqual(parseListingInput(fields).tagIds, []);
  assert.deepEqual(parseListingInput({ ...fields, tagIds: null }).tagIds, []);
  assert.deepEqual(parseListingInput({ ...fields, tagIds: '[3]' }).tagIds, [3]);
  // Non-string values are rejected even when their string form is a valid
  // array (`String(['[1]'])` is '[1]'), e.g. a repeated or `tagIds[]` field.
  for (const tagIds of [['[1]'], [1], 1, true, {}]) {
    assert.throws(
      () => parseListingInput({ ...fields, tagIds }),
      invalidListing('Invalid tagIds'),
      JSON.stringify(tagIds),
    );
  }
});

test('parseRemovePhotoIds accepts empty values and id arrays and rejects the rest', () => {
  for (const value of [undefined, null, '']) {
    assert.deepEqual(parseRemovePhotoIds(value), []);
  }
  assert.deepEqual(parseRemovePhotoIds('[3,3,4]'), [3, 4]);
  assert.deepEqual(parseRemovePhotoIds([5]), [5]);
  for (const value of ['nope', '["1"]', [0], 7]) {
    assert.throws(
      () => parseRemovePhotoIds(value),
      invalidListing('Invalid removePhotoIds'),
    );
  }
});
