const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadErrorUtil } = require('./errorUtils.cjs');
const { Op } = require('sequelize');
const { loadFileChangeSet, PhotoStorage } = require('./fileUtils.cjs');
const AppError = require('../build/src/utils/appError');

function load(file, dependencies, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    Buffer,
    module: { exports: {} },
    require(name) {
      if (name === '../utils/asyncHandler') {
        return loadErrorUtil('asyncHandler', sandbox.console);
      }
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      if (name === './fileChangeSet') {
        return loadFileChangeSet(sandbox.console);
      }
      if (name === '../validation/ids') {
        return require('../build/src/validation/ids');
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { log: () => {}, error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

const ownUser = {
  id: 7, name: 'Anna', email: 'anna@example.com', roleId: 2, role: 'User',
  emailVerifiedAt: null, UserProfile: null,
};

// In-memory tables keyed by model; `destroy` records the where clause and
// removes matching rows only when the transaction commits.
function createEnv({ password = 'oldpassword1', failAt, listings = [{ id: 11 }, { id: 12 }] } = {}) {
  const events = [];
  const logs = [];
  const revocations = [];
  const removed = [];
  const userRow = { id: 7, hashpass: `hash:${password}`, tokenVersion: 0, emailVerifiedAt: null };
  const committedRows = { users: [userRow] };
  const transaction = {
    LOCK: { UPDATE: 'UPDATE' },
    afterCommit: (hook) => transaction.hooks.push(hook),
    hooks: [],
  };
  const sequelize = {
    transaction: async (callback) => {
      transaction.hooks = [];
      events.push('begin');
      try {
        const result = await callback(transaction);
        events.push('commit');
        transaction.hooks.forEach((hook) => hook());
        return result;
      } catch (error) {
        events.push('rollback');
        throw error;
      }
    },
  };
  const model = (name) => ({
    destroy: async (options) => {
      assert.equal(options.transaction, transaction);
      events.push(`destroy:${name}`);
      if (failAt === name) {
        throw new Error(`cannot delete ${name}`);
      }
      return 1;
    },
  });
  const user = {
    ...model('User'),
    findByPk: async (id, options) => {
      assert.equal(options.transaction, transaction);
      assert.equal(options.lock, transaction.LOCK.UPDATE);
      const row = committedRows.users.find((candidate) => candidate.id === id);
      return row ? { ...row, update: async (values) => {
        events.push('update:User');
        Object.assign(row, values);
      } } : null;
    },
  };
  const listing = {
    ...model('Listing'),
    findAll: async (options) => {
      assert.equal(options.transaction, transaction);
      assert.deepEqual({ ...options.where }, { userId: 7 });
      return listings;
    },
  };
  const models = {
    user,
    userProfile: model('UserProfile'),
    userPhoto: model('UserPhoto'),
    listing,
    listingPhoto: model('ListingPhoto'),
    listingTags: model('ListingTags'),
    location: model('Location'),
    like: model('Like'),
    chat: model('Chat'),
    emailToken: model('EmailToken'),
  };
  const sessionService = { notifySessionsRevoked: (...args) => revocations.push(args) };
  const passwordService = new (load('../build/src/service/passwordService.js', {}))(
    user,
    {
      hash: async (value) => `hash:${value}`,
      compare: async (value, hash) => `hash:${value}` === hash,
    },
    sessionService,
  );
  const ownUserService = {
    findOwnUser: async (id, ownTransaction) => {
      assert.equal(ownTransaction, transaction);
      return committedRows.users.some((row) => row.id === id) ? ownUser : null;
    },
  };
  const fileSystem = {
    rm: async (directory, options) => {
      assert.deepEqual({ ...options }, { recursive: true, force: true });
      events.push(`rm:${directory}`);
      removed.push(directory);
    },
  };
  const exported = load('../build/src/service/accountService.js', {
    sequelize: { Op },
  }, logs);
  const service = new exported(
    sequelize, models.user, models.userProfile, models.userPhoto, models.listing,
    models.listingPhoto, models.listingTags, models.location, models.like, models.chat,
    models.emailToken, ownUserService, passwordService, sessionService, new PhotoStorage(fileSystem),
  );
  return { service, events, logs, revocations, removed, userRow, transaction, fileSystem };
}

async function rejectsWith(promise, status, code) {
  await assert.rejects(promise, (error) => error.status === status && error.code === code);
}

test('password change verifies the current password, stores the new hash and bumps the session version', async () => {
  const env = createEnv();
  const result = await env.service.changePassword(7, 'oldpassword1', 'newpassword2');
  assert.equal(result.user, ownUser);
  assert.equal(result.tokenVersion, 1);
  assert.equal(env.userRow.hashpass, 'hash:newpassword2');
  assert.equal(env.userRow.tokenVersion, 1);
  // The controller ends open sessions after its response; the service must not.
  assert.deepEqual(env.revocations, []);
  assert.deepEqual(env.events, ['begin', 'update:User', 'commit']);
  // Every later change bumps the version again.
  await env.service.changePassword(7, 'newpassword2', 'thirdpassword3');
  assert.equal(env.userRow.tokenVersion, 2);
});

test('password change rejects invalid new passwords with 400 and wrong current passwords with 403', async () => {
  const env = createEnv();
  for (const newPassword of [undefined, 'short1', 'nodigitshere', `${'a'.repeat(72)}1`, 'я'.repeat(40) + '1', 123456789]) {
    await rejectsWith(env.service.changePassword(7, 'oldpassword1', newPassword), 400, 'INVALID_PASSWORD');
  }
  for (const currentPassword of [undefined, '', 42, 'wrongpassword1']) {
    await rejectsWith(env.service.changePassword(7, currentPassword, 'newpassword2'), 403, 'WRONG_PASSWORD');
  }
  assert.equal(env.userRow.hashpass, 'hash:oldpassword1');
  assert.equal(env.userRow.tokenVersion, 0);
  assert.deepEqual(env.revocations, []);
});

test('account deletion removes all related rows in one transaction, then files and sessions after commit', async () => {
  const env = createEnv();
  await env.service.deleteAccount(7, 'oldpassword1');
  assert.deepEqual(env.events, [
    'begin',
    'destroy:Like', 'destroy:ListingTags', 'destroy:ListingPhoto', 'destroy:Location',
    'destroy:Listing', 'destroy:Chat', 'destroy:UserPhoto', 'destroy:UserProfile',
    'destroy:EmailToken', 'destroy:User',
    'commit',
    'rm:./public/images/users/user-7',
    'rm:./public/images/listings/listing-11',
    'rm:./public/images/listings/listing-12',
  ]);
  assert.deepEqual(env.revocations, [[7, null]]);
});

test('account deletion queries cover likes on own listings and messages in both directions', async () => {
  const wheres = {};
  const env = createEnv();
  for (const key of ['like', 'chat', 'listingTags', 'user']) {
    const target = env.service[key];
    const original = target.destroy;
    target.destroy = async (options) => {
      wheres[key] = options.where;
      return original(options);
    };
  }
  await env.service.deleteAccount(7, 'oldpassword1');
  assert.deepEqual(Array.from(wheres.like[Op.or], (where) => ({ ...where })), [
    { userId: 7 }, { listingId: [11, 12] },
  ]);
  assert.deepEqual(Array.from(wheres.chat[Op.or], (where) => ({ ...where })), [
    { senderId: 7 }, { receiverId: 7 },
  ]);
  assert.deepEqual(Array.from(wheres.listingTags.listingId), [11, 12]);
  assert.deepEqual({ ...wheres.user }, { id: 7 });
});

test('account deletion keeps files and sessions when the transaction rolls back or the password is wrong', async () => {
  const failing = createEnv({ failAt: 'Chat' });
  await assert.rejects(failing.service.deleteAccount(7, 'oldpassword1'), /cannot delete Chat/);
  assert.equal(failing.events.at(-1), 'rollback');
  assert.deepEqual(failing.removed, []);
  assert.deepEqual(failing.revocations, []);

  for (const password of [undefined, '', 'wrongpassword1']) {
    const env = createEnv();
    await rejectsWith(env.service.deleteAccount(7, password), 403, 'WRONG_PASSWORD');
    assert.ok(!env.events.some((event) => event.startsWith('destroy:')));
    assert.deepEqual(env.removed, []);
    assert.deepEqual(env.revocations, []);
  }
});

test('file removal failures after commit are logged and do not fail the deletion', async () => {
  const env = createEnv({ listings: [] });
  const failure = new Error('EACCES');
  env.fileSystem.rm = async () => { throw failure; };
  await env.service.deleteAccount(7, 'oldpassword1');
  assert.deepEqual(env.logs, [['Cannot remove account files:', failure]]);
  assert.deepEqual(env.revocations, [[7, null]]);
});

function createController(accountService, sessionService = {}) {
  const logs = [];
  const cookiesConfig = { httpOnly: true, maxAge: 1000 };
  const exported = load('../build/src/controllers/accountController.js', {
    '../configs/cookiesConfig': cookiesConfig,
  }, logs);
  return { controller: new exported(accountService, sessionService), logs, cookiesConfig };
}

function response() {
  return {
    statusCode: 200,
    locals: { user: { id: 7 } },
    cookies: [],
    status(code) { this.statusCode = code; return this; },
    cookie(...args) { this.cookies.push(args); return this; },
    clearCookie(name) { this.clearedCookie = name; return this; },
    sendStatus(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    closeHandlers: [],
    once(event, handler) { assert.equal(event, 'close'); this.closeHandlers.push(handler); return this; },
    emitClose() { this.closeHandlers.splice(0).forEach((handler) => handler()); },
  };
}

test('PATCH /users/me/password returns new tokens with the new version and sets the refresh cookie', async () => {
  const calls = [];
  const revocations = [];
  const { controller, cookiesConfig, logs } = createController(
    { changePassword: async (...args) => { calls.push(args); return { user: ownUser, tokenVersion: 4 }; } },
    {
      createSession: (user, tokenVersion) => {
        assert.equal(user, ownUser);
        assert.equal(tokenVersion, 4);
        return { accessToken: 'access-4', refreshToken: 'refresh-4' };
      },
      notifySessionsRevoked: (...args) => revocations.push(args),
    },
  );
  const res = response();
  const { changePassword } = controller;
  await changePassword({ body: { currentPassword: 'old', newPassword: 'new', userId: 99 } }, res);
  assert.deepEqual(calls, [[7, 'old', 'new']]);
  assert.equal(res.statusCode, 200);
  assert.deepEqual({ ...res.body }, { accessToken: 'access-4', user: ownUser });
  assert.deepEqual(res.cookies, [['refreshToken', 'refresh-4', cookiesConfig]]);
  assert.deepEqual(logs, []);
  // Sockets close only after the response with the new cookie has gone out,
  // so this tab's socket recovery refreshes with that cookie.
  assert.deepEqual(revocations, []);
  res.emitClose();
  assert.deepEqual(revocations, [[7, 4]]);
});

test('account controller maps expected errors and hides unexpected ones', async () => {
  for (const [method, failure, status, code] of [
    ['changePassword', new AppError(400, 'INVALID_PASSWORD', 'Invalid password'), 400, 'INVALID_PASSWORD'],
    ['changePassword', new AppError(403, 'WRONG_PASSWORD', 'Wrong password'), 403, 'WRONG_PASSWORD'],
    ['changePassword', new AppError(404, 'USER_NOT_FOUND', 'User not found'), 404, 'USER_NOT_FOUND'],
    ['changePassword', new Error('private database diagnostic'), 500, 'PASSWORD_CHANGE_FAILED'],
    ['deleteAccount', new AppError(403, 'WRONG_PASSWORD', 'Wrong password'), 403, 'WRONG_PASSWORD'],
    ['deleteAccount', new AppError(404, 'USER_NOT_FOUND', 'User not found'), 404, 'USER_NOT_FOUND'],
    ['deleteAccount', new Error('private database diagnostic'), 500, 'ACCOUNT_DELETE_FAILED'],
  ]) {
    const { controller, logs } = createController({ [method]: async () => { throw failure; } });
    const res = response();
    await controller[method]({ body: {} }, res);
    assert.equal(res.statusCode, status);
    assert.equal(res.body.code, code);
    assert.ok(!JSON.stringify(res.body).includes('private'));
    assert.deepEqual(res.cookies, []);
    assert.equal(res.clearedCookie, undefined);
    assert.equal(logs.length, status === 500 ? 1 : 0);
  }
});

test('account controller sends any AppError 4xx as is', async () => {
  const { controller, logs } = createController({
    changePassword: async () => { throw new AppError(400, 'UNKNOWN', 'public message'); },
  });
  const res = response();
  await controller.changePassword({ body: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { code: 'UNKNOWN', message: 'public message' });
  assert.deepEqual(logs, []);
});

test('DELETE /users/me returns 204 and clears the refresh cookie', async () => {
  const calls = [];
  const { controller } = createController({ deleteAccount: async (...args) => { calls.push(args); } });
  const res = response();
  await controller.deleteAccount({ body: { password: 'secret1234' } }, res);
  assert.deepEqual(calls, [[7, 'secret1234']]);
  assert.equal(res.statusCode, 204);
  assert.equal(res.clearedCookie, 'refreshToken');
});

test('user routes register /me before /:userId and require an access token', () => {
  const routes = [];
  const router = {
    get: (...args) => routes.push(['GET', ...args]),
    patch: (...args) => routes.push(['PATCH', ...args]),
    delete: (...args) => routes.push(['DELETE', ...args]),
  };
  const verifyAccessToken = () => {};
  const upload = () => {};
  const userController = { getSummary() {}, getReceiverUsers() {}, patchUser() {} };
  const accountController = { changePassword() {}, deleteAccount() {} };
  const accountSettings = () => {};
  const createUserRouter = load('../build/src/router/userRouter.js', {
    express: { Router: () => router },
    '../middlewares/handleUpload': () => upload,
  });
  assert.equal(
    createUserRouter({
      userController,
      accountController,
      verifyAccessToken,
      rateLimiters: { accountSettings },
    }),
    router,
  );
  assert.deepEqual(routes, [
    ['PATCH', '/me/password', verifyAccessToken, accountSettings, accountController.changePassword],
    ['DELETE', '/me', verifyAccessToken, accountSettings, accountController.deleteAccount],
    ['GET', '/:userId/summary', verifyAccessToken, userController.getSummary],
    ['GET', '/:userId', verifyAccessToken, userController.getReceiverUsers],
    ['PATCH', '/:userId', verifyAccessToken, upload, userController.patchUser],
  ]);
});

test('PATCH /users/:userId returns the own DTO with role and emailVerifiedAt', async () => {
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  const userProfile = {
    findOrCreate: async () => [{ photo: null, update: async () => {} }],
  };
  const role = {};
  const stored = {
    id: 7, name: 'Anna', email: 'anna@example.com', roleId: 1, hashpass: 'private-hash',
    emailVerifiedAt: new Date('2026-12-01T10:00:00.000Z'), tokenVersion: 3,
    Role: { name: 'Admin' }, UserProfile: { city: 'Казань', phoneNumber: '+7 900' },
  };
  const user = {
    findByPk: async (id, options) => {
      if (options.lock) {
        return { update: async () => {} };
      }
      assert.equal(options.transaction, transaction);
      assert.ok(!options.attributes.includes('hashpass'));
      return { get: () => stored };
    },
  };
  const ownUserService = new (load('../build/src/service/ownUserService.js', {}))(user, userProfile, role);
  const profileService = new (load('../build/src/service/profileService.js', {
  }))({ transaction: async (callback) => callback(transaction) }, user, userProfile, ownUserService);
  const exported = load('../build/src/controllers/userController.js', {});
  const controller = new exported({}, profileService);
  const res = response();
  await controller.patchUser({ params: { userId: '7' }, body: { city: 'Казань' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.role, 'Admin');
  assert.equal(res.body.emailVerifiedAt, '2026-12-01T10:00:00.000Z');
  assert.equal(res.body.email, 'anna@example.com');
  assert.equal(res.body.UserProfile.phoneNumber, '+7 900');
  assert.equal(res.body.hashpass, undefined);
  assert.equal(res.body.tokenVersion, undefined);
});
