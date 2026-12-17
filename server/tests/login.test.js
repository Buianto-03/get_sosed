const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadModule(file, dependencies) {
  const sandbox = { module: { exports: {} }, require: (name) => {
    if (name === '../utils/appError') {
      return require('../build/src/utils/appError');
    }
    assert.ok(name in dependencies, name);
    return dependencies[name];
  } };
  const filename = path.resolve(__dirname, file);
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createOwnUserService(user, userProfile, role) {
  const exported = loadModule('../build/src/service/ownUserService.js', {});
  return new exported(user, userProfile, role);
}

function setup({ found = true, matches = true, failure, roleName = 'User', hashpass = 'secret-hash' } = {}) {
  const calls = [];
  const userProfile = {};
  const role = {};
  const user = { findOne: async (query) => {
    calls.push(['findOne', query]);
    if (failure) {
      throw failure;
    }
    if (!found) {
      return null;
    }
    const values = {
      id: 7, name: 'Anna', email: 'anna@example.invalid', roleId: 1,
      emailVerifiedAt: new Date('2026-12-01T10:00:00.000Z'),
      hashpass, internalFlag: true,
    };
    const profileInclude = query.include.find((item) => item.model === userProfile);
    const roleInclude = query.include.find((item) => item.model === role);
    return {
      hashpass: values.hashpass,
      tokenVersion: 3,
      get: () => ({
        ...Object.fromEntries(query.attributes.map((key) => [key, values[key]])),
        UserProfile: Object.fromEntries(profileInclude.attributes.map((key) => [key, null])),
        Role: Object.fromEntries(roleInclude.attributes.map((key) => [key, roleName])),
      }),
    };
  } };
  const exported = loadModule('../build/src/service/loginService.js', {});
  const PasswordService = loadModule('../build/src/service/passwordService.js', {});
  const bcrypt = { compare: async (...args) => { calls.push(['compare', ...args]); return matches; } };
  const passwordService = new PasswordService(user, bcrypt, {});
  const ownUserService = createOwnUserService(user, userProfile, role);
  return { service: new exported(user, ownUserService, passwordService), calls, userProfile };
}
const body = { email: 'anna@example.invalid', password: 'password1' };

test('login checks password using injected models and returns only public fields', async () => {
  const { service, calls, userProfile } = setup();
  const { user, tokenVersion } = await service.login(body);
  assert.equal(tokenVersion, 3);
  assert.ok(calls[0][1].attributes.includes('tokenVersion'));
  assert.equal(user.tokenVersion, undefined);
  assert.equal(user.id, 7);
  assert.equal(user.hashpass, undefined);
  assert.equal(user.internalFlag, undefined);
  assert.equal(user.UserProfile.userId, undefined);
  assert.equal(calls[0][1].where.email, body.email);
  assert.equal(calls[0][1].include[0].model, userProfile);
  assert.deepEqual(calls[1], ['compare', body.password, 'secret-hash']);
  assert.equal(JSON.stringify(user), JSON.stringify({
    id: 7,
    name: 'Anna',
    email: 'anna@example.invalid',
    roleId: 1,
    role: 'User',
    emailVerifiedAt: '2026-12-01T10:00:00.000Z',
    UserProfile: {
      about: null, city: null, intent: null, habits: null,
      age: null, gender: null, photo: null, phoneNumber: null,
    },
  }));
});

test('login returns the version loaded with the hash even if the database changes later', async () => {
  const { service } = setup();
  const result = await service.login(body);
  assert.equal(result.tokenVersion, 3);
});

test('login looks up the trimmed lowercase email and maps the Admin role name', async () => {
  const { service, calls } = setup({ roleName: 'Admin' });
  const { user } = await service.login({ email: ' Anna@Example.INVALID ', password: 'password1' });
  assert.equal(calls[0][1].where.email, 'anna@example.invalid');
  assert.equal(user.role, 'Admin');
  assert.equal(user.emailVerifiedAt, '2026-12-01T10:00:00.000Z');
});

test('missing user and incorrect password produce the same credential error', async () => {
  for (const options of [{ found: false }, { matches: false }]) {
    const { service } = setup(options);
    await assert.rejects(service.login(body), {
      status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password',
    });
  }
});

test('invalid credential types are rejected before querying the database', async () => {
  for (const input of [undefined, {}, { email: {}, password: 'x' }, { email: 'a', password: [] }, { ...body, password: '' }]) {
    const { service, calls } = setup();
    await assert.rejects(service.login(input), { status: 401, code: 'INVALID_CREDENTIALS' });
    assert.equal(calls.length, 0);
  }
});

test('unexpected database errors preserve the original error for controller logging', async () => {
  const failure = new Error('database unavailable');
  const { service } = setup({ failure });
  await assert.rejects(service.login(body), (error) => error === failure);
});

test('a user without a password hash fails as a server error without checking the password', async () => {
  const { service, calls } = setup({ hashpass: null });
  await assert.rejects(service.login(body), (error) => {
    assert.equal(error.message, 'User password hash is missing');
    assert.equal(error.status, undefined);
    return true;
  });
  assert.equal(calls.some(([name]) => name === 'compare'), false);
});
