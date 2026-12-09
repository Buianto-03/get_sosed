const assert = require('node:assert/strict');
const { test } = require('node:test');
const HealthService = require('../build/src/service/healthService');
const HealthController = require('../build/src/controllers/healthController');

function respond(controller) {
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return controller.getHealth({}, res).then(() => res);
}

test('health returns 200 ok when SELECT 1 succeeds', async () => {
  const queries = [];
  const service = new HealthService({ query: async (sql) => { queries.push(sql); } });
  const res = await respond(new HealthController(service));
  assert.deepEqual(queries, ['SELECT 1']);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('health returns 503 unavailable when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  const service = new HealthService({ query: async () => { throw new Error('down'); } });
  const res = await respond(new HealthController(service));
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { status: 'unavailable' });
});
