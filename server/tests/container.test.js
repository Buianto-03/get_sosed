const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const serviceNames = [
  'ownUserService', 'sessionService', 'passwordService', 'emailTokenService',
  'mailService', 'emailAuthService', 'imageProcessor', 'photoStorage',
  'listingPhotoService', 'signupService', 'loginService',
  'accountService', 'profileService', 'userService', 'likeService',
  'listingRepository', 'listingService', 'publishListingService', 'roleService', 'listingAccessPolicy',
  'listingManagementService',
  'chatService', 'healthService',
];
const controllerNames = [
  'accountController', 'authController', 'healthController', 'likeController',
  'listingController', 'sessionController', 'userController',
];
const routerNames = [
  'healthRouter', 'listingRouter', 'userRouter', 'tokensRouter', 'authRouter',
  'likeRouter',
];

function loadContainer() {
  const created = [];
  const calls = {};
  const record = (name, value) => (...args) => {
    (calls[name] ??= []).push(args);
    return value ?? { name, args };
  };
  const fakeClass = (name) => class {
    constructor(...args) {
      this.name = name;
      this.args = args;
      this.revocationListeners = [];
      created.push(this);
    }

    onSessionsRevoked(listener) {
      this.revocationListeners.push(listener);
    }
  };
  const models = Object.fromEntries([
    'User', 'UserProfile', 'UserPhoto', 'Role', 'EmailToken', 'Listing',
    'ListingPhoto', 'ListingTags', 'Location', 'Tags', 'Like', 'Chat',
  ].map((name) => [name, { model: name }]));
  const db = { sequelize: { model: 'sequelize' }, ...models };
  const modules = {
    bcrypt: { module: 'bcrypt' },
    crypto: { module: 'crypto' },
    'fs/promises': { module: 'fs/promises' },
    sharp: { module: 'sharp' },
    nodemailer: { createTransport: record('createTransport', 'transport') },
    '../db/models': db,
    './utils/generateTokens': record('createTokenGenerator', 'tokenGenerator'),
    './middlewares/verifyAccessToken': record('createVerifyAccessToken', 'verifyAccessToken'),
    './middlewares/verifyRefreshToken': record('createVerifyRefreshToken', 'verifyRefreshToken'),
    './middlewares/requireVerifiedEmail': record('createRequireVerifiedEmail', 'requireVerifiedEmail'),
    './middlewares/rateLimit': record('createRateLimiters', { limiters: true }),
    './ws/wsServer': record('createWsServer', { ws: 'server' }),
    './ws/connection': record('createChatConnections', {
      connect: () => {},
      closeAll: () => {},
      closeUserConnections: () => {},
    }),
    './ws/upgrade': record('createUpgradeHandler', 'upgrade'),
    './app': record('createApp', { http: 'server' }),
  };
  for (const name of serviceNames) {
    const directory = name === 'listingRepository' ? 'repositories' : 'service';
    modules[`./${directory}/${name}`] = fakeClass(name);
  }
  for (const name of controllerNames) {
    modules[`./controllers/${name}`] = fakeClass(name);
  }
  for (const name of routerNames) {
    modules[`./router/${name}`] = record(name, `${name}Instance`);
  }
  const env = { SMTP_HOST: 'smtp' };
  // Compiled in this realm so plain objects compare with deepStrictEqual.
  const filename = path.resolve(__dirname, '../build/src/container.js');
  const wrapper = vm.runInThisContext(
    `(function (exports, require, module, process) {${fs.readFileSync(filename, 'utf8')}\n})`,
    { filename },
  );
  const module = { exports: {} };
  const fakeRequire = (name) => {
    assert.ok(name in modules, name);
    return modules[name];
  };
  wrapper(module.exports, fakeRequire, module, { env });
  return { createContainer: module.exports, created, calls, db, env };
}

const config = {
  accessTokenSecret: 'access-secret',
  refreshTokenSecret: 'refresh-secret',
  publicUrl: 'https://sosed.example',
  trustProxyHops: 1,
  isProduction: true,
  port: 3000,
};

test('container creates every service once in dependency order with the original constructor arguments', () => {
  const { createContainer, created, calls, db, env } = loadContainer();
  createContainer(config);
  const instance = (name) => created.find((item) => item.name === name);
  assert.deepEqual(
    created.slice(0, serviceNames.length).map(({ name }) => name),
    serviceNames,
  );
  // One instance per service and controller: duplicates would split state.
  assert.equal(created.length, serviceNames.length + controllerNames.length);
  assert.deepEqual(
    created.slice(serviceNames.length).map(({ name }) => name).sort(),
    [...controllerNames].sort(),
  );
  assert.deepEqual(calls.createTokenGenerator, [[{
    accessTokenSecret: 'access-secret', refreshTokenSecret: 'refresh-secret',
  }]]);
  const args = (name) => instance(name).args;
  assert.deepEqual(args('ownUserService'), [db.User, db.UserProfile, db.Role]);
  assert.deepEqual(args('sessionService'), [db.User, instance('ownUserService'), 'tokenGenerator']);
  assert.deepEqual(args('passwordService'), [db.User, { module: 'bcrypt' }, instance('sessionService')]);
  assert.deepEqual(args('emailTokenService'), [db.EmailToken, { module: 'crypto' }]);
  assert.equal(args('mailService')[1], env);
  assert.equal(args('mailService')[0]({ host: 'smtp' }), 'transport');
  assert.deepEqual(calls.createTransport, [[{ host: 'smtp' }]]);
  assert.deepEqual(args('emailAuthService'), [
    db.sequelize, db.User, instance('emailTokenService'), instance('mailService'),
    instance('passwordService'),
  ]);
  assert.deepEqual(args('imageProcessor'), [{ module: 'sharp' }]);
  assert.deepEqual(args('photoStorage'), [{ module: 'fs/promises' }]);
  assert.deepEqual(args('listingPhotoService'), [
    db.ListingPhoto, instance('photoStorage'), instance('imageProcessor'),
  ]);
  assert.deepEqual(args('signupService'), [
    db.sequelize, db.User, db.UserProfile, instance('ownUserService'),
    instance('passwordService'), instance('emailAuthService'), instance('imageProcessor'),
    instance('photoStorage'),
  ]);
  assert.deepEqual(args('loginService'), [db.User, instance('ownUserService')]);
  assert.deepEqual(args('accountService'), [
    db.sequelize, db.User, db.UserProfile, db.UserPhoto, db.Listing, db.ListingPhoto,
    db.ListingTags, db.Location, db.Like, db.Chat, db.EmailToken,
    instance('ownUserService'), instance('passwordService'), instance('sessionService'),
    instance('photoStorage'),
  ]);
  assert.deepEqual(args('profileService'), [
    db.sequelize, db.User, db.UserProfile, instance('ownUserService'),
    instance('imageProcessor'), instance('photoStorage'),
  ]);
  assert.deepEqual(args('userService'), [db.User, db.UserProfile, db.Chat]);
  assert.deepEqual(args('likeService'), [db.Like, db.User, db.UserProfile, db.Listing]);
  assert.deepEqual(args('listingRepository'), [
    db.Listing, db.Location, db.Tags, db.User, db.Like, db.ListingPhoto,
  ]);
  assert.deepEqual(args('listingService'), [instance('listingRepository')]);
  assert.deepEqual(args('publishListingService'), [
    db.sequelize, db.Listing, db.Location, db.Tags, db.ListingTags,
    instance('listingPhotoService'), instance('photoStorage'), instance('listingRepository'),
  ]);
  assert.deepEqual(args('listingManagementService'), [
    db.sequelize, db.Listing, db.Location, db.ListingTags, db.ListingPhoto, db.Like,
    instance('publishListingService'), instance('listingPhotoService'),
    instance('photoStorage'), instance('listingAccessPolicy'),
  ]);
  assert.deepEqual(args('roleService'), [db.User, db.Role]);
  assert.deepEqual(args('listingAccessPolicy'), [
    instance('roleService'), instance('ownUserService'),
  ]);
  assert.deepEqual(args('chatService'), [db.Chat, db.User, db.UserProfile]);
  assert.deepEqual(args('healthService'), [db.sequelize]);

  assert.deepEqual(args('accountController'), [instance('accountService'), instance('sessionService')]);
  assert.deepEqual(args('authController'), [
    instance('signupService'), instance('loginService'), instance('emailAuthService'),
    instance('sessionService'),
  ]);
  assert.deepEqual(args('healthController'), [instance('healthService')]);
  assert.deepEqual(args('likeController'), [instance('likeService')]);
  assert.deepEqual(args('listingController'), [
    instance('listingService'), instance('publishListingService'),
    instance('listingManagementService'),
  ]);
  assert.deepEqual(args('sessionController'), [instance('sessionService')]);
  assert.deepEqual(args('userController'), [instance('userService'), instance('profileService')]);
});

test('container wires middlewares, routers, WebSocket and session revocation once', () => {
  const { createContainer, created, calls, db } = loadContainer();
  const result = createContainer(config);
  const instance = (name) => created.find((item) => item.name === name);
  assert.deepEqual(calls.createVerifyAccessToken, [['access-secret']]);
  assert.deepEqual(calls.createVerifyRefreshToken, [['refresh-secret']]);
  assert.deepEqual(calls.createRequireVerifiedEmail, [[instance('ownUserService')]]);
  assert.equal(calls.createRateLimiters.length, 1);
  const rateLimiters = { limiters: true };
  assert.deepEqual(calls.healthRouter, [[{ healthController: instance('healthController') }]]);
  assert.deepEqual(calls.listingRouter, [[{
    listingController: instance('listingController'),
    verifyAccessToken: 'verifyAccessToken',
    requireVerifiedEmail: 'requireVerifiedEmail',
  }]]);
  assert.deepEqual(calls.userRouter, [[{
    userController: instance('userController'),
    accountController: instance('accountController'),
    verifyAccessToken: 'verifyAccessToken',
    rateLimiters,
  }]]);
  assert.deepEqual(calls.tokensRouter, [[{
    sessionController: instance('sessionController'),
    verifyRefreshToken: 'verifyRefreshToken',
    rateLimiters,
  }]]);
  assert.deepEqual(calls.authRouter, [[{
    authController: instance('authController'),
    verifyAccessToken: 'verifyAccessToken',
    rateLimiters,
  }]]);
  assert.deepEqual(calls.likeRouter, [[{
    likeController: instance('likeController'),
    verifyAccessToken: 'verifyAccessToken',
  }]]);
  // Every router shares the single rate limiter set.
  const [[{ rateLimiters: userLimiters }]] = calls.userRouter;
  const [[{ rateLimiters: tokenLimiters }]] = calls.tokensRouter;
  const [[{ rateLimiters: authLimiters }]] = calls.authRouter;
  assert.equal(userLimiters, tokenLimiters);
  assert.equal(userLimiters, authLimiters);

  assert.equal(calls.createWsServer.length, 1);
  const [[chatDeps]] = calls.createChatConnections;
  assert.deepEqual(chatDeps, {
    chatService: instance('chatService'),
    ownUserService: instance('ownUserService'),
  });
  const [[upgradeDeps]] = calls.createUpgradeHandler;
  assert.equal(upgradeDeps.wsServer, result.wsServer);
  assert.equal(upgradeDeps.sessionService, instance('sessionService'));
  assert.equal(upgradeDeps.refreshTokenSecret, 'refresh-secret');
  assert.equal(upgradeDeps.publicUrl, 'https://sosed.example');
  assert.deepEqual(instance('sessionService').revocationListeners, [
    result.chatConnections.closeUserConnections,
  ]);

  const [[appDeps]] = calls.createApp;
  assert.equal(appDeps.config, config);
  assert.deepEqual(appDeps.routers, {
    health: 'healthRouterInstance',
    listings: 'listingRouterInstance',
    users: 'userRouterInstance',
    tokens: 'tokensRouterInstance',
    auth: 'authRouterInstance',
    likes: 'likeRouterInstance',
  });
  assert.equal(appDeps.upgrade, 'upgrade');
  assert.equal(appDeps.wsServer, result.wsServer);
  assert.equal(appDeps.chatConnections, result.chatConnections);
  assert.deepEqual(Object.keys(result), ['server', 'wsServer', 'chatConnections', 'sequelize']);
  assert.deepEqual(result.server, { http: 'server' });
  assert.equal(result.sequelize, db.sequelize);
});
