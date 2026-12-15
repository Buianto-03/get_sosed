const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sequelize = require('sequelize');

const { Op } = sequelize;

function load(file, dependencies) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: () => {} },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function matches(row, where) {
  return Object.entries(where).every(([field, condition]) => {
    if (condition !== null && typeof condition === 'object' && Op.gt in condition) {
      return row[field] > condition[Op.gt];
    }
    return row[field] === condition;
  });
}

// In-memory EmailTokens table whose conditional UPDATE reports affected rows
// like PostgreSQL: each statement runs to completion before the next one.
function createTable() {
  const rows = [];
  return {
    rows,
    model: {
      update: async (values, { where, returning }) => {
        await Promise.resolve();
        const affected = rows.filter((row) => matches(row, where));
        for (const row of affected) {
          Object.assign(row, values);
        }
        return returning ? [affected.length, affected.map((row) => ({ ...row }))] : [affected.length];
      },
      create: async (values) => {
        const row = { id: rows.length + 1, usedAt: null, ...values };
        rows.push(row);
        return row;
      },
    },
  };
}

function createService(now = { value: new Date('2026-12-10T10:00:00.000Z') }) {
  const table = createTable();
  const exported = load('../build/src/service/emailTokenService.js', {
    sequelize,
    crypto,
    '../../db/models': {},
  });
  const service = new exported.constructor(table.model, crypto, () => new Date(now.value));
  return { service, table, now };
}

const transaction = { id: 'transaction' };

test('issued tokens are 32 random base64url bytes and only their SHA-256 hash is stored', async () => {
  const { service, table } = createService();
  const token = await service.issue(7, 'verify', transaction);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(token, 'base64url').length, 32);
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0].tokenHash, crypto.createHash('sha256').update(token).digest('hex'));
  assert.ok(!JSON.stringify(table.rows).includes(token));
});

test('verify tokens live 24 hours and reset tokens 1 hour', async () => {
  const { service, table, now } = createService();
  await service.issue(7, 'verify', transaction);
  await service.issue(7, 'reset', transaction);
  assert.equal(table.rows[0].expiresAt - now.value, 24 * 60 * 60 * 1000);
  assert.equal(table.rows[1].expiresAt - now.value, 60 * 60 * 1000);
});

test('issuing a token invalidates unused tokens of the same user and purpose only', async () => {
  const { service } = createService();
  const firstVerify = await service.issue(7, 'verify', transaction);
  const reset = await service.issue(7, 'reset', transaction);
  const otherUser = await service.issue(8, 'verify', transaction);
  const secondVerify = await service.issue(7, 'verify', transaction);
  assert.equal(await service.consume(firstVerify, 'verify', transaction), null);
  assert.equal(await service.consume(secondVerify, 'verify', transaction), 7);
  assert.equal(await service.consume(reset, 'reset', transaction), 7);
  assert.equal(await service.consume(otherUser, 'verify', transaction), 8);
});

test('a token is consumed once, rejects reuse, the other purpose and malformed input', async () => {
  const { service } = createService();
  const token = await service.issue(7, 'verify', transaction);
  assert.equal(await service.consume(token, 'reset', transaction), null);
  assert.equal(await service.consume(token, 'verify', transaction), 7);
  assert.equal(await service.consume(token, 'verify', transaction), null);
  for (const malformed of [undefined, null, 42, '', 'short', `${token}x`, { token }]) {
    assert.equal(await service.consume(malformed, 'verify', transaction), null);
  }
});

test('expired tokens are rejected', async () => {
  const { service, now } = createService();
  const token = await service.issue(7, 'reset', transaction);
  now.value = new Date(now.value.getTime() + 60 * 60 * 1000);
  assert.equal(await service.consume(token, 'reset', transaction), null);
});

test('concurrent consumption of one token succeeds exactly once', async () => {
  const { service } = createService();
  const token = await service.issue(7, 'reset', transaction);
  const results = await Promise.all(
    Array.from({ length: 5 }, () => service.consume(token, 'reset', transaction)),
  );
  assert.deepEqual(results.filter((userId) => userId === 7).length, 1);
  assert.deepEqual(results.filter((userId) => userId === null).length, 4);
});

test('consume uses one conditional UPDATE and trusts the affected row count', async () => {
  const calls = [];
  const exported = load('../build/src/service/emailTokenService.js', {
    sequelize,
    crypto,
    '../../db/models': {},
  });
  const model = {
    update: async (values, options) => {
      calls.push(options);
      return [0, []];
    },
  };
  const service = new exported.constructor(model, crypto);
  const token = crypto.randomBytes(32).toString('base64url');
  assert.equal(await service.consume(token, 'verify', transaction), null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].transaction, transaction);
  assert.equal(calls[0].returning, true);
  assert.equal(calls[0].where.usedAt, null);
  assert.equal(calls[0].where.purpose, 'verify');
  assert.ok(Op.gt in calls[0].where.expiresAt);
});
