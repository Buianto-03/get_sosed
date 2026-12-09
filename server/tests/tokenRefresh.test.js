const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(file, dependencies) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { log: () => {} },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createOwnUserService(storedUser) {
  const userProfile = {};
  const role = {};
  const user = {
    findByPk: async (id, options) => {
      assert.equal(id, 7);
      assert.equal(options.include[0].model, userProfile);
      assert.equal(options.include[1].model, role);
      assert.ok(!options.attributes.includes('hashpass'));
      return storedUser && { get: () => storedUser };
    },
  };
  const exported = load('../build/src/service/ownUserService.js', { '../../db/models': {} });
  return new exported.constructor(user, userProfile, role);
}

function setup(storedUser, generateTokens) {
  let routeArgs;
  const refreshLimiter = () => {};
  const verifyRefreshToken = () => {};
  const dependencies = {
    express: { Router: () => ({ get(...args) { routeArgs = args; } }) },
    '../service/ownUserService': createOwnUserService(storedUser),
    '../middlewares/verifyRefreshToken': verifyRefreshToken,
    '../middlewares/rateLimit': { refresh: refreshLimiter },
    '../utils/generateTokens': generateTokens,
    '../configs/cookiesConfig': { httpOnly: true, maxAge: 1000 },
  };
  load('../build/src/router/tokensRouter.js', dependencies);
  return { routeArgs, refreshLimiter, verifyRefreshToken, dependencies };
}

function response() {
  return {
    locals: { user: { id: 7 } },
    cookie(...args) { this.cookieArgs = args; return this; },
    json(body) { this.body = body; return this; },
    sendStatus(code) { this.statusCode = code; return this; },
  };
}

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

test('token refresh is rate limited before the refresh cookie is verified', () => {
  const { routeArgs, refreshLimiter, verifyRefreshToken } = setup(null, () => ({}));
  assert.equal(routeArgs[0], '/refresh');
  assert.equal(routeArgs[1], refreshLimiter);
  assert.equal(routeArgs[2], verifyRefreshToken);
  assert.equal(routeArgs.length, 4);
});

test('token refresh returns the own user DTO with role and emailVerifiedAt and no password hash', async () => {
  const storedUser = {
    id: 7,
    name: 'Anna',
    email: 'anna@example.com',
    roleId: 2,
    emailVerifiedAt: null,
    hashpass: 'private-hash',
    Role: { name: 'User' },
    UserProfile: { photo: '/images/photo.webp', habits: ['No smoking'], userId: 7 },
  };
  const { routeArgs, dependencies } = setup(storedUser, ({ user }) => {
    assert.equal(JSON.stringify(user), JSON.stringify(expectedUser));
    return { accessToken: 'access', refreshToken: 'refresh' };
  });
  const res = response();
  await routeArgs[3]({}, res);
  assert.equal(res.body.accessToken, 'access');
  assert.equal(JSON.stringify(res.body.user), JSON.stringify(expectedUser));
  assert.equal(storedUser.hashpass, 'private-hash');
  assert.deepEqual(res.cookieArgs, ['refreshToken', 'refresh', dependencies['../configs/cookiesConfig']]);
});

test('token refresh reports verified admins with an ISO date', async () => {
  const verifiedAt = new Date('2026-12-01T10:00:00.000Z');
  const { routeArgs } = setup({
    id: 7, name: 'Admin', email: 'admin@example.com', roleId: 1,
    emailVerifiedAt: verifiedAt, Role: { name: 'Admin' }, UserProfile: null,
  }, () => ({ accessToken: 'access', refreshToken: 'refresh' }));
  const res = response();
  await routeArgs[3]({}, res);
  assert.equal(res.body.user.role, 'Admin');
  assert.equal(res.body.user.emailVerifiedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(res.body.user.UserProfile, null);
});

test('token refresh for a missing user keeps the previous failure status', async () => {
  const { routeArgs } = setup(null, () => assert.fail('tokens must not be generated'));
  const res = response();
  await routeArgs[3]({}, res);
  assert.equal(res.statusCode, 501);
  assert.equal(res.cookieArgs, undefined);
});
