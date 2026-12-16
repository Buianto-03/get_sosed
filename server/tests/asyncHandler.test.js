const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadErrorUtil } = require('./errorUtils.cjs');
const AppError = require('../build/src/utils/appError');

const fallback = { code: 'ROUTE_FAILED', message: 'Cannot do route', log: 'Cannot do route:' };

function setup() {
  const logs = [];
  const asyncHandler = loadErrorUtil('asyncHandler', { error: (...args) => logs.push(args) });
  return { asyncHandler, logs };
}

function response(headersSent = false) {
  return {
    headersSent,
    statusCode: undefined,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; },
  };
}

test('asyncHandler passes request and response to the handler and leaves a successful response alone', async () => {
  const { asyncHandler, logs } = setup();
  const req = { params: {} };
  const res = response();
  let received;
  await asyncHandler(async (...args) => { received = args; res.status(201).json({ ok: true }); }, fallback)(req, res);
  assert.deepEqual(received, [req, res]);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { ok: true });
  assert.deepEqual(logs, []);
});

test('asyncHandler sends AppError 4xx as is without logging', async () => {
  const { asyncHandler, logs } = setup();
  const res = response();
  await asyncHandler(async () => { throw new AppError(404, 'LISTING_NOT_FOUND', 'Listing not found'); }, fallback)({}, res);
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.body, { code: 'LISTING_NOT_FOUND', message: 'Listing not found' });
  assert.deepEqual(logs, []);
});

test('asyncHandler treats the 400 and 499 boundaries as public and 500 as internal', async () => {
  for (const [status, isPublic] of [[400, true], [499, true], [500, false]]) {
    const { asyncHandler, logs } = setup();
    const res = response();
    const failure = new AppError(status, 'PRIVATE', 'private diagnostic');
    await asyncHandler(async () => { throw failure; }, fallback)({}, res);
    assert.equal(res.statusCode, status);
    assert.deepEqual(res.body, isPublic
      ? { code: 'PRIVATE', message: 'private diagnostic' }
      : { code: fallback.code, message: fallback.message });
    assert.equal(logs.length, isPublic ? 0 : 1);
  }
});

test('asyncHandler keeps the AppError 5xx status behind the fallback body and logs the error', async () => {
  const { asyncHandler, logs } = setup();
  const res = response();
  const failure = new AppError(503, 'PRIVATE', 'private diagnostic');
  await asyncHandler(async () => { throw failure; }, fallback)({}, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { code: fallback.code, message: fallback.message });
  assert.deepEqual(logs, [[fallback.log, failure]]);
});

test('asyncHandler answers a plain Error with 500 and the fallback, logging but not leaking it', async () => {
  const { asyncHandler, logs } = setup();
  const res = response();
  const failure = new Error('secret');
  await asyncHandler(async () => { throw failure; }, fallback)({}, res);
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { code: fallback.code, message: fallback.message });
  assert.ok(!JSON.stringify(res.body).includes('secret'));
  assert.deepEqual(logs, [[fallback.log, failure]]);
});

test('asyncHandler answers thrown strings, undefined and non-AppError status objects with 500', async () => {
  for (const failure of ['secret', undefined, null, { status: 404, code: 'X', message: 'secret' }]) {
    const { asyncHandler, logs } = setup();
    const res = response();
    await asyncHandler(async () => { throw failure; }, fallback)({}, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { code: fallback.code, message: fallback.message });
    assert.deepEqual(logs, [[fallback.log, failure]]);
  }
});

test('asyncHandler catches errors thrown synchronously by the handler', async () => {
  const { asyncHandler, logs } = setup();
  const res = response();
  await asyncHandler(() => { throw new AppError(400, 'BAD', 'Bad'); }, fallback)({}, res);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { code: 'BAD', message: 'Bad' });
  assert.deepEqual(logs, []);
});

test('asyncHandler only logs when headers are already sent', async () => {
  for (const failure of [new AppError(404, 'NOPE', 'Nope'), new Error('secret')]) {
    const { asyncHandler, logs } = setup();
    const res = response(true);
    await asyncHandler(async () => { throw failure; }, fallback)({}, res);
    assert.equal(res.statusCode, undefined);
    assert.equal(res.body, undefined);
    assert.deepEqual(logs, [[fallback.log, failure]]);
  }
});
