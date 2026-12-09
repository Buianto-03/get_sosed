const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const { createRateLimiters } = require('../build/src/middlewares/rateLimit');

async function withServer(configure, run) {
  const app = express();
  app.use(express.json());
  configure(app);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await run((route, { body, headers } = {}) => fetch(`${base}${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body ?? {}),
    }));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const ok = (req, res) => res.json({ ok: true });

async function expectTooManyRequests(response) {
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), {
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests, please try again later',
  });
  assert.match(response.headers.get('retry-after'), /^\d+$/);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
}

test('login allows 10 requests per IP in 15 minutes and then answers 429 with Retry-After', async () => {
  const limiters = createRateLimiters();
  await withServer((app) => app.post('/login', limiters.login, ok), async (post) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      assert.equal((await post('/login')).status, 200);
    }
    const limited = await post('/login');
    await expectTooManyRequests(limited);
    assert.equal(Number(limited.headers.get('retry-after')) <= 15 * 60, true);
  });
});

test('per-IP limits match the contract table for signup, refresh, verify and reset', async () => {
  const limiters = createRateLimiters();
  const cases = [
    ['signup', 5],
    ['refresh', 60],
    ['verifyEmail', 20],
    ['resetPassword', 20],
  ];
  await withServer((app) => {
    for (const [name] of cases) {
      app.post(`/${name}`, limiters[name], ok);
    }
  }, async (post) => {
    for (const [name, limit] of cases) {
      for (let attempt = 0; attempt < limit; attempt += 1) {
        assert.equal((await post(`/${name}`)).status, 200, `${name} ${attempt}`);
      }
      await expectTooManyRequests(await post(`/${name}`));
    }
  });
});

test('forgot password is limited to 3 per lowercased email and 5 per IP per hour', async () => {
  const limiters = createRateLimiters();
  await withServer((app) => app.post(
    '/forgot', limiters.forgotPasswordByIp, limiters.forgotPasswordByEmail, ok,
  ), async (post) => {
    for (const email of ['anna@example.com', ' ANNA@example.com ', 'Anna@Example.com']) {
      assert.equal((await post('/forgot', { body: { email } })).status, 200);
    }
    await expectTooManyRequests(await post('/forgot', { body: { email: 'anna@example.com' } }));
    assert.equal((await post('/forgot', { body: { email: 'other@example.com' } })).status, 200);
    await expectTooManyRequests(await post('/forgot', { body: { email: 'third@example.com' } }));
  });
});

test('resend is limited per authenticated user to 1 per minute', async () => {
  const limiters = createRateLimiters();
  const authenticate = (req, res, next) => {
    res.locals.user = { id: Number(req.headers['x-user-id']) };
    next();
  };
  await withServer((app) => app.post(
    '/resend',
    authenticate,
    limiters.resendVerificationPerMinute,
    limiters.resendVerificationPerHour,
    ok,
  ), async (post) => {
    assert.equal((await post('/resend', { headers: { 'x-user-id': '7' } })).status, 200);
    await expectTooManyRequests(await post('/resend', { headers: { 'x-user-id': '7' } }));
    assert.equal((await post('/resend', { headers: { 'x-user-id': '8' } })).status, 200);
  });
});

test('account settings are limited per authenticated user to 5 in 15 minutes', async () => {
  const limiters = createRateLimiters();
  const authenticate = (req, res, next) => {
    res.locals.user = { id: Number(req.headers['x-user-id']) };
    next();
  };
  await withServer((app) => app.post(
    '/account',
    authenticate,
    limiters.accountSettings,
    ok,
  ), async (post) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal((await post('/account', { headers: { 'x-user-id': '7' } })).status, 200);
    }
    await expectTooManyRequests(await post('/account', { headers: { 'x-user-id': '7' } }));
    assert.equal((await post('/account', { headers: { 'x-user-id': '8' } })).status, 200);
  });
});

test('limiter instances keep separate counters', async () => {
  const first = createRateLimiters();
  const second = createRateLimiters();
  await withServer((app) => {
    app.post('/first', first.signup, ok);
    app.post('/second', second.signup, ok);
    app.post('/login', first.login, ok);
  }, async (post) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal((await post('/first')).status, 200);
    }
    await expectTooManyRequests(await post('/first'));
    assert.equal((await post('/second')).status, 200);
    assert.equal((await post('/login')).status, 200);
  });
});

function loadRequireVerifiedEmail(logs) {
  const filename = path.resolve(__dirname, '../build/src/middlewares/requireVerifiedEmail.js');
  const sandbox = {
    module: { exports: {} },
    require(name) {
      assert.equal(name, '../service/ownUserService');
      return {};
    },
    console: { error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports.createRequireVerifiedEmail;
}

function response() {
  return {
    locals: { user: { id: 7 } },
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('requireVerifiedEmail reads the database state for the authenticated user', async () => {
  const logs = [];
  const createRequireVerifiedEmail = loadRequireVerifiedEmail(logs);
  const checked = [];
  let verified = false;
  const middleware = createRequireVerifiedEmail({
    isEmailVerified: async (id) => { checked.push(id); return verified; },
  });
  let nextCalls = 0;
  const blocked = response();
  await middleware({}, blocked, () => { nextCalls += 1; });
  assert.equal(blocked.statusCode, 403);
  assert.equal(JSON.stringify(blocked.body), JSON.stringify({
    code: 'EMAIL_NOT_VERIFIED', message: 'Email is not verified',
  }));
  assert.equal(nextCalls, 0);
  verified = true;
  const allowed = response();
  await middleware({}, allowed, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(allowed.body, undefined);
  assert.deepEqual(checked, [7, 7]);
  assert.deepEqual(logs, []);
});

test('requireVerifiedEmail hides database failures behind a safe 500', async () => {
  const logs = [];
  const failure = new Error('private database diagnostic');
  const middleware = loadRequireVerifiedEmail(logs)({
    isEmailVerified: async () => { throw failure; },
  });
  const res = response();
  await middleware({}, res, () => assert.fail('next must not be called'));
  assert.equal(res.statusCode, 500);
  assert.ok(!JSON.stringify(res.body).includes(failure.message));
  assert.deepEqual(logs, [['Cannot check email verification:', failure]]);
});
