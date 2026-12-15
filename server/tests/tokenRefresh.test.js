const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const jwt = require('jsonwebtoken');

function load(file, dependencies, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      if (name === '../utils/errorDetails') {
        return require('../build/src/utils/errorDetails');
      }
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { log: () => {}, error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createOwnUserService(user, userProfile, role) {
  const exported = load('../build/src/service/ownUserService.js', { '../../db/models': {} });
  return new exported.constructor(user, userProfile, role);
}

// A tiny in-memory Users table with the columns sessionService reads.
function createUsers(rows) {
  const userProfile = {};
  const role = {};
  const queries = [];
  const user = {
    findByPk: async (id, options) => {
      queries.push(options);
      assert.ok(!options.attributes.includes('hashpass'));
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) {
        return null;
      }
      const selected = Object.fromEntries(options.attributes.map((field) => [field, row[field]]));
      if (options.include) {
        assert.equal(options.include[0].model, userProfile);
        assert.equal(options.include[1].model, role);
        selected.UserProfile = row.UserProfile ?? null;
        selected.Role = row.Role ?? null;
      }
      return { ...selected, get: () => selected };
    },
  };
  return { user, userProfile, role, queries };
}

function createSessionService(rows, generateTokens) {
  const users = createUsers(rows);
  const ownUserService = createOwnUserService(users.user, users.userProfile, users.role);
  const logs = [];
  const exported = load('../build/src/service/sessionService.js', {
    '../../db/models': {},
    '../utils/generateTokens': {},
    './ownUserService': {},
  }, logs);
  const signed = [];
  const service = new exported.constructor(users.user, ownUserService, generateTokens ?? ((payload) => {
    signed.push(JSON.parse(JSON.stringify(payload)));
    return { accessToken: `access-${signed.length}`, refreshToken: `refresh-${signed.length}` };
  }));
  return { service, signed, users, logs };
}

function createController(sessionService) {
  const logs = [];
  const cookiesConfig = { httpOnly: true, maxAge: 1000 };
  const exported = load('../build/src/controllers/sessionController.js', {
    '../service/sessionService': {},
    '../configs/cookiesConfig': cookiesConfig,
  }, logs);
  return { controller: new exported.constructor(sessionService), logs, cookiesConfig };
}

function response(locals) {
  return {
    statusCode: 200,
    locals,
    cookie(...args) { this.cookieArgs = args; return this; },
    clearCookie(name) { this.clearedCookie = name; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const storedUser = {
  id: 7,
  name: 'Anna',
  email: 'anna@example.com',
  roleId: 2,
  emailVerifiedAt: null,
  hashpass: 'private-hash',
  tokenVersion: 3,
  Role: { name: 'User' },
  UserProfile: { photo: '/images/photo.webp', habits: ['No smoking'], userId: 7 },
};

const expectedUser = {
  id: 7,
  name: 'Anna',
  email: 'anna@example.com',
  roleId: 2,
  role: 'User',
  emailVerifiedAt: null,
  UserProfile: {
    about: null, city: null, intent: null, habits: ['No smoking'],
    age: null, gender: null, photo: '/images/photo.webp', phoneNumber: null,
  },
};

test('token refresh route is rate limited before the cookie is verified and handled by the session controller', () => {
  let routeArgs;
  const refreshLimiter = () => {};
  const verifyRefreshToken = () => {};
  const controller = { refresh: () => {} };
  load('../build/src/router/tokensRouter.js', {
    express: { Router: () => ({ get(...args) { routeArgs = args; } }) },
    '../middlewares/verifyRefreshToken': verifyRefreshToken,
    '../middlewares/rateLimit': { refresh: refreshLimiter },
    '../controllers/sessionController': controller,
  });
  assert.deepEqual(routeArgs, ['/refresh', refreshLimiter, verifyRefreshToken, controller.refresh]);
});

test('refresh with the current version returns the own DTO and tokens with a minimal versioned payload', async () => {
  const { service, signed } = createSessionService([{ ...storedUser }]);
  const { controller, cookiesConfig, logs } = createController(service);
  const res = response({ user: { id: 7 }, tokenVersion: 3 });
  await controller.refresh({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.accessToken, 'access-1');
  assert.equal(JSON.stringify(res.body.user), JSON.stringify(expectedUser));
  assert.deepEqual(res.cookieArgs, ['refreshToken', 'refresh-1', cookiesConfig]);
  assert.deepEqual(signed, [{ user: { id: 7, name: 'Anna' }, ver: 3 }]);
  assert.deepEqual(logs, []);
});

test('refresh reports verified admins with an ISO date', async () => {
  const { service } = createSessionService([{
    ...storedUser, roleId: 1, emailVerifiedAt: new Date('2026-12-01T10:00:00.000Z'),
    Role: { name: 'Admin' }, UserProfile: null,
  }]);
  const { controller } = createController(service);
  const res = response({ user: { id: 7 }, tokenVersion: 3 });
  await controller.refresh({}, res);
  assert.equal(res.body.user.role, 'Admin');
  assert.equal(res.body.user.emailVerifiedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(res.body.user.UserProfile, null);
});

test('legacy tokens without ver, stale versions and deleted users get 401 and a cleared cookie', async () => {
  const cases = [
    { rows: [{ ...storedUser }], tokenVersion: null },
    { rows: [{ ...storedUser }], tokenVersion: undefined },
    { rows: [{ ...storedUser }], tokenVersion: 2 },
    { rows: [{ ...storedUser }], tokenVersion: 4 },
    { rows: [], tokenVersion: 3 },
  ];
  for (const { rows, tokenVersion } of cases) {
    const { service, signed } = createSessionService(rows);
    const { controller, logs } = createController(service);
    const res = response({ user: { id: 7 }, tokenVersion });
    await controller.refresh({}, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.clearedCookie, 'refreshToken');
    assert.equal(res.body.code, 'SESSION_REVOKED');
    assert.equal(res.cookieArgs, undefined);
    assert.deepEqual(signed, []);
    assert.deepEqual(logs, []);
  }
});

test('refresh database failures return 500 without clearing the cookie or leaking details', async () => {
  const failure = new Error('private database diagnostic');
  const { controller, logs } = createController({ refreshSession: async () => { throw failure; } });
  const res = response({ user: { id: 7 }, tokenVersion: 3 });
  await controller.refresh({}, res);
  assert.equal(res.statusCode, 500);
  assert.deepEqual({ ...res.body }, { code: 'SESSION_REFRESH_FAILED', message: 'Cannot refresh session' });
  assert.equal(res.clearedCookie, undefined);
  assert.deepEqual(logs, [['Cannot refresh session:', failure]]);
});

test('startSession signs the stored version and isSessionCurrent compares it with the database', async () => {
  const { service, signed } = createSessionService([{ ...storedUser }]);
  const session = await service.startSession({ id: 7, name: 'Anna', email: 'anna@example.com' });
  assert.equal(session.accessToken, 'access-1');
  assert.equal(session.user.email, 'anna@example.com');
  assert.deepEqual(signed, [{ user: { id: 7, name: 'Anna' }, ver: 3 }]);
  assert.equal(await service.isSessionCurrent(7, 3), true);
  for (const version of [2, 4, null, undefined, '3', -1]) {
    assert.equal(await service.isSessionCurrent(7, version), false);
  }
  assert.equal(await service.isSessionCurrent(8, 3), false);
  await assert.rejects(service.startSession({ id: 8, name: 'Ghost' }));
});

test('startSession signs the version passed in without a later lookup', async () => {
  const { service, signed } = createSessionService([{ ...storedUser, tokenVersion: 4 }]);
  await service.startSession({ id: 7, name: 'Anna' }, 3);
  assert.deepEqual(signed, [{ user: { id: 7, name: 'Anna' }, ver: 3 }]);
});

test('revocation listeners receive the new version and listener failures are isolated', () => {
  const { service, logs } = createSessionService([]);
  const calls = [];
  const failure = new Error('listener failed');
  service.onSessionsRevoked(() => { throw failure; });
  const unsubscribe = service.onSessionsRevoked((...args) => calls.push(args));
  service.notifySessionsRevoked(7, 4);
  unsubscribe();
  service.notifySessionsRevoked(7, null);
  assert.deepEqual(calls, [[7, 4]]);
  assert.equal(logs.length, 2);
  assert.equal(logs[0][1], failure);
});

test('real tokens carry {user:{id,name}, ver} and an old refresh token stops working after a version bump', async (t) => {
  const previous = { ACCESS_TOKEN_SECRET: process.env.ACCESS_TOKEN_SECRET, REFRESH_TOKEN_SECRET: process.env.REFRESH_TOKEN_SECRET };
  process.env.ACCESS_TOKEN_SECRET = 'session-access-secret';
  process.env.REFRESH_TOKEN_SECRET = 'session-refresh-secret';
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  const generateTokens = require('../build/src/utils/generateTokens');
  const verifyRefreshToken = require('../build/src/middlewares/verifyRefreshToken');
  const row = { ...storedUser, tokenVersion: 0 };
  const { service } = createSessionService([row], generateTokens);
  const { refreshToken, accessToken } = await service.startSession({ id: 7, name: 'Anna', email: 'x' });
  for (const [token, secret] of [[accessToken, process.env.ACCESS_TOKEN_SECRET], [refreshToken, process.env.REFRESH_TOKEN_SECRET]]) {
    const payload = jwt.verify(token, secret);
    assert.deepEqual(payload.user, { id: 7, name: 'Anna' });
    assert.equal(payload.ver, 0);
  }

  const refreshWith = async (token) => {
    const res = response({});
    let isVerified = false;
    verifyRefreshToken({ cookies: { refreshToken: token } }, res, () => { isVerified = true; });
    assert.equal(isVerified, true);
    const { controller } = createController(service);
    await controller.refresh({}, res);
    return res;
  };
  assert.equal((await refreshWith(refreshToken)).statusCode, 200);
  // A password change or reset increments the stored version.
  row.tokenVersion = 1;
  const stale = await refreshWith(refreshToken);
  assert.equal(stale.statusCode, 401);
  assert.equal(stale.clearedCookie, 'refreshToken');
  const legacy = jwt.sign({ user: { id: 7, name: 'Anna' } }, process.env.REFRESH_TOKEN_SECRET);
  assert.equal((await refreshWith(legacy)).statusCode, 401);
});
