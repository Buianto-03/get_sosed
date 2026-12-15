const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sequelize = require('sequelize');

const { Op } = sequelize;

function load(file, dependencies, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    Buffer,
    module: { exports: {} },
    require(name) {
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: (...args) => logs.push(args) },
    // Share the test realm's Error so instanceof checks see test failures.
    Error,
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

function createTable(rows) {
  return {
    rows,
    update: async (values, { where, returning }) => {
      await Promise.resolve();
      const affected = rows.filter((row) => matches(row, where));
      for (const row of affected) {
        Object.assign(row, values);
      }
      return returning ? [affected.length, affected.map((row) => ({ ...row }))] : [affected.length];
    },
  };
}

function setup({ mailError } = {}) {
  const logs = [];
  const letters = [];
  const lookups = [];
  const now = { value: new Date('2026-12-10T10:00:00.000Z') };
  const users = [{
    id: 7, name: 'Anna', email: 'anna@example.com', hashpass: 'old-hash', emailVerifiedAt: null,
    tokenVersion: 0,
  }];
  const revocations = [];
  const tokens = createTable([]);
  tokens.create = async (values) => {
    tokens.rows.push({ id: tokens.rows.length + 1, usedAt: null, ...values });
  };
  const userTable = createTable(users);
  const instance = (row) => row && {
    ...row,
    update: async (values) => { Object.assign(row, values); },
  };
  const user = {
    update: userTable.update,
    findByPk: async (id) => instance(users.find((row) => row.id === id)),
    findOne: async (options) => {
      lookups.push(options);
      return instance(users.find((row) => row.email === options.where.email)) ?? null;
    },
  };
  // Runs afterCommit hooks only when the callback succeeds, like Sequelize.
  const db = {
    transaction: async (callback) => {
      const hooks = [];
      const result = await callback({ LOCK: { UPDATE: 'UPDATE' }, afterCommit: (hook) => hooks.push(hook) });
      hooks.forEach((hook) => hook());
      return result;
    },
  };
  const emailTokenService = new (load('../build/src/service/emailTokenService.js', {
    sequelize, crypto, '../../db/models': {},
  }).constructor)(tokens, crypto, () => new Date(now.value));
  const passwordService = new (load('../build/src/service/passwordService.js', {
    bcrypt: {}, '../../db/models': {}, './sessionService': {},
  }).constructor)(
    user,
    { hash: async (password, rounds) => `hash:${password}:${rounds}` },
    { notifySessionsRevoked: (...args) => revocations.push(args) },
  );
  const mailService = {
    async sendVerificationEmail(to, name, token) {
      letters.push({ kind: 'verify', to, name, token });
      if (mailError) {
        throw mailError;
      }
    },
    async sendPasswordResetEmail(to, name, token) {
      letters.push({ kind: 'reset', to, name, token });
      if (mailError) {
        throw mailError;
      }
    },
  };
  const exported = load('../build/src/service/emailAuthService.js', {
    '../../db/models': {},
    './emailTokenService': {},
    './mailService': {},
    './passwordService': {},
  }, logs);
  const service = new exported.constructor(db, user, emailTokenService, mailService, passwordService);
  return { service, users, tokens, letters, lookups, logs, now, revocations };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (error) => error.status === status && error.code === code);
}

test('verification letter token verifies the email once and reuse returns INVALID_TOKEN', async () => {
  const env = setup();
  await env.service.sendVerification(env.users[0]);
  assert.equal(env.letters.length, 1);
  assert.equal(env.letters[0].to, 'anna@example.com');
  const { token } = env.letters[0];
  const result = await env.service.verifyEmail(token);
  assert.equal(result.verified, true);
  const verifiedAt = env.users[0].emailVerifiedAt;
  assert.ok(verifiedAt);
  await rejectsWith(env.service.verifyEmail(token), 400, 'INVALID_TOKEN');
  assert.equal(env.users[0].emailVerifiedAt, verifiedAt);
});

test('expired, unknown and malformed verification tokens return INVALID_TOKEN', async () => {
  const env = setup();
  await env.service.sendVerification(env.users[0]);
  env.now.value = new Date(env.now.value.getTime() + 24 * 60 * 60 * 1000 + 1);
  await rejectsWith(env.service.verifyEmail(env.letters[0].token), 400, 'INVALID_TOKEN');
  for (const token of [crypto.randomBytes(32).toString('base64url'), undefined, 'abc', {}]) {
    await rejectsWith(env.service.verifyEmail(token), 400, 'INVALID_TOKEN');
  }
  assert.equal(env.users[0].emailVerifiedAt, null);
});

test('verification is idempotent per user and keeps the first verification date', async () => {
  const env = setup();
  const firstDate = new Date('2026-01-01T00:00:00.000Z');
  await env.service.sendVerification(env.users[0]);
  env.users[0].emailVerifiedAt = firstDate;
  assert.equal((await env.service.verifyEmail(env.letters[0].token)).verified, true);
  assert.equal(env.users[0].emailVerifiedAt, firstDate);
});

test('concurrent verification with one token succeeds once', async () => {
  const env = setup();
  await env.service.sendVerification(env.users[0]);
  const results = await Promise.allSettled(
    [1, 2, 3].map(() => env.service.verifyEmail(env.letters[0].token)),
  );
  assert.equal(results.filter(({ status }) => status === 'fulfilled').length, 1);
  for (const { reason } of results.filter(({ status }) => status === 'rejected')) {
    assert.equal(reason.code, 'INVALID_TOKEN');
  }
});

test('resend issues a fresh letter, invalidates the previous token and rejects verified users', async () => {
  const env = setup();
  await env.service.sendVerification(env.users[0]);
  const result = await env.service.resendVerification(7);
  assert.equal(result.sent, true);
  assert.equal(env.letters.length, 2);
  await rejectsWith(env.service.verifyEmail(env.letters[0].token), 400, 'INVALID_TOKEN');
  await env.service.verifyEmail(env.letters[1].token);
  await rejectsWith(env.service.resendVerification(7), 409, 'EMAIL_ALREADY_VERIFIED');
  assert.equal(env.letters.length, 2);
});

test('forgot password returns the same result and does the same lookup for known and unknown emails', async () => {
  const env = setup();
  const known = await env.service.forgotPassword(' Anna@Example.COM ');
  const unknown = await env.service.forgotPassword('nobody@example.com');
  const invalid = await env.service.forgotPassword({ email: 'anna@example.com' });
  assert.equal(JSON.stringify(known), JSON.stringify({ sent: true }));
  assert.equal(JSON.stringify(unknown), JSON.stringify(known));
  assert.equal(JSON.stringify(invalid), JSON.stringify(known));
  assert.deepEqual(env.lookups.map(({ where }) => where.email), ['anna@example.com', 'nobody@example.com']);
  assert.equal(JSON.stringify(env.lookups[0].attributes), JSON.stringify(env.lookups[1].attributes));
  await flush();
  assert.deepEqual(env.letters.map(({ kind, to }) => [kind, to]), [['reset', 'anna@example.com']]);
  assert.equal(env.tokens.rows.length, 1);
});

test('forgot password does not wait for token issuance or mail and logs background failures', async () => {
  const failure = new Error('smtp down');
  const env = setup({ mailError: failure });
  const result = await env.service.forgotPassword('anna@example.com');
  assert.equal(result.sent, true);
  assert.equal(env.letters.length, 0);
  await flush();
  assert.equal(env.letters.length, 1);
  assert.deepEqual(env.logs, [['Cannot send email:', 'Error']]);
  assert.ok(!JSON.stringify(env.logs).includes(env.letters[0].token));
});

test('resend answers sent:true even when sending the letter fails', async () => {
  const env = setup({ mailError: new Error('smtp down') });
  const result = await env.service.resendVerification(7);
  assert.equal(result.sent, true);
  await flush();
  assert.equal(env.letters.length, 1);
  assert.deepEqual(env.logs, [['Cannot send email:', 'Error']]);
});

test('password reset sets a new hash, marks the email verified and the token cannot be reused', async () => {
  const env = setup();
  await env.service.forgotPassword('anna@example.com');
  await flush();
  const { token } = env.letters[0];
  await env.service.resetPassword(token, 'newpassword1');
  assert.equal(env.users[0].hashpass, 'hash:newpassword1:10');
  assert.ok(env.users[0].emailVerifiedAt);
  // The version bump revokes every session issued before the reset.
  assert.equal(env.users[0].tokenVersion, 1);
  assert.deepEqual(env.revocations, [[7, 1]]);
  await rejectsWith(env.service.resetPassword(token, 'otherpassword2'), 400, 'INVALID_TOKEN');
  assert.equal(env.users[0].hashpass, 'hash:newpassword1:10');
});

test('password reset rejects invalid passwords without spending the token', async () => {
  const env = setup();
  await env.service.forgotPassword('anna@example.com');
  await flush();
  const { token } = env.letters[0];
  for (const password of [undefined, 'short1', 'nodigitshere', `${'a'.repeat(72)}1`, 'я'.repeat(40) + '1', 12345678901]) {
    await rejectsWith(env.service.resetPassword(token, password), 400, 'INVALID_PASSWORD');
  }
  assert.equal(env.users[0].hashpass, 'old-hash');
  await env.service.resetPassword(token, `${'a'.repeat(71)}1`);
  assert.equal(env.users[0].hashpass, `hash:${'a'.repeat(71)}1:10`);
});

test('expired and verify-purpose tokens cannot reset a password', async () => {
  const env = setup();
  await env.service.sendVerification(env.users[0]);
  await rejectsWith(env.service.resetPassword(env.letters[0].token, 'newpassword1'), 400, 'INVALID_TOKEN');
  await env.service.forgotPassword('anna@example.com');
  await flush();
  env.now.value = new Date(env.now.value.getTime() + 60 * 60 * 1000);
  await rejectsWith(env.service.resetPassword(env.letters[1].token, 'newpassword1'), 400, 'INVALID_TOKEN');
  assert.equal(env.users[0].hashpass, 'old-hash');
});

test('concurrent password resets with one token succeed once', async () => {
  const env = setup();
  await env.service.forgotPassword('anna@example.com');
  await flush();
  const results = await Promise.allSettled([
    env.service.resetPassword(env.letters[0].token, 'firstpassword1'),
    env.service.resetPassword(env.letters[0].token, 'secondpassword2'),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  const rejected = results.find(({ status }) => status === 'rejected');
  assert.equal(rejected.reason.code, 'INVALID_TOKEN');
});
