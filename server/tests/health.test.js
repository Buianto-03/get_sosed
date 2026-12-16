const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(file, dependencies) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    console,
    module: { exports: {} },
    require: (name) => {
      assert.ok(name in dependencies, `Unexpected require: ${name}`);
      return dependencies[name];
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function loadService(sequelize) {
  const HealthService = load('../build/src/service/healthService.js', {});
  return new HealthService(sequelize);
}

function loadController(healthService) {
  const HealthController = load('../build/src/controllers/healthController.js', {
    '../utils/errorDetails': require('../build/src/utils/errorDetails'),
  });
  return new HealthController(healthService);
}

function respond(controller) {
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; },
  };
  return controller.getHealth({}, res).then(() => res);
}

test('health service runs SELECT 1 and rethrows database errors', async () => {
  const queries = [];
  await loadService({ query: async (sql) => { queries.push(sql); } }).checkDatabase();
  assert.deepEqual(queries, ['SELECT 1']);

  const failing = loadService({ query: async () => { throw new Error('down'); } });
  await assert.rejects(failing.checkDatabase(), /down/);
});

test('health returns 200 ok when the database check passes', async () => {
  const res = await respond(loadController({ checkDatabase: async () => {} }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('health returns 503 unavailable and logs when the database check fails', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const controller = loadController({
    checkDatabase: async () => { throw new Error('connection refused'); },
  });
  const res = await respond(controller);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { status: 'unavailable' });
  assert.equal(logged.mock.callCount(), 1);
  assert.deepEqual([...logged.mock.calls[0].arguments], ['Health check failed:', 'connection refused']);
});
