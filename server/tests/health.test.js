const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(file, dependency, replacement) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    console,
    module: { exports: {} },
    require: (name) => {
      assert.equal(name, dependency);
      return replacement;
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function loadController(healthService) {
  return load('../build/src/controllers/healthController.js', '../service/healthService', healthService);
}

function loadService(sequelize) {
  return load('../build/src/service/healthService.js', '../../db/models', { sequelize });
}

function respond(controller) {
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  return controller.getHealth({}, res).then(() => res);
}

test('health returns 200 ok when SELECT 1 succeeds', async () => {
  const queries = [];
  const service = loadService({ query: async (sql) => { queries.push(sql); } });
  const res = await respond(loadController(service));
  assert.deepEqual(queries, ['SELECT 1']);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { status: 'ok' });
});

test('health returns 503 unavailable when the database fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  const service = loadService({ query: async () => { throw new Error('down'); } });
  const res = await respond(loadController(service));
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { status: 'unavailable' });
});
