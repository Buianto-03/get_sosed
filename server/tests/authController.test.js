const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadErrorUtil } = require('./errorUtils.cjs');
const AppError = require('../build/src/utils/appError');

function load(file, dependencies, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      if (name === '../utils/asyncHandler') {
        return loadErrorUtil('asyncHandler', sandbox.console);
      }
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function setup(signupService, generateTokens = () => ({}), loginService = {}, emailAuthService = {}) {
  const logs = [];
  const cookiesConfig = { httpOnly: true, maxAge: 1000 };
  const exported = load('../build/src/controllers/authController.js', {
    '../configs/cookiesConfig': cookiesConfig,
  }, logs);
  // Login and signup issue tokens only through sessionService.startSession.
  const sessionService = {
    startSession: async (user, tokenVersion) => ({ ...generateTokens({ user, tokenVersion }), user }),
  };
  const controller = new exported(
    signupService, loginService, emailAuthService, sessionService,
  );
  return { controller, logs, cookiesConfig };
}

function response() {
  return {
    statusCode: 200,
    cookies: [],
    status(code) { this.statusCode = code; return this; },
    cookie(...args) { this.cookies.push(args); return this; },
    clearCookie(name) { this.clearedCookie = name; return this; },
    sendStatus(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('signup handler uses injected service and preserves tokens, cookie options and success response', async () => {
  const user = { id: 7, name: 'Anna' };
  const calls = [];
  const { controller, logs, cookiesConfig } = setup({
    signup: async (...args) => { calls.push(args); return user; },
  }, (payload) => {
    assert.equal(payload.user, user);
    return { accessToken: 'test-access', refreshToken: 'test-refresh' };
  });
  const body = { name: 'Anna', email: 'anna@example.invalid' };
  const file = { buffer: Buffer.from('photo') };
  const res = response();
  // Express invokes this callback without the controller as its receiver.
  const { signup } = controller;
  await signup({ body, file }, res);
  assert.deepEqual(calls, [[body, file]]);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.cookies, [['refreshToken', 'test-refresh', cookiesConfig]]);
  assert.equal(res.body.accessToken, 'test-access');
  assert.equal(res.body.user, user);
  assert.equal(res.body.refreshToken, undefined);
  assert.deepEqual(logs, []);
});

test('signup expected errors return status, stable code and message without logging or setting a cookie', async () => {
  for (const [status, code, message] of [
    [400, 'CONSENT_REQUIRED', 'Consent is required'],
    [400, 'INVALID_SIGNUP_DATA', 'Invalid signup data'],
    [400, 'INVALID_PHOTO', 'Invalid photo'],
    [409, 'EMAIL_ALREADY_EXISTS', 'Email already exists'],
  ]) {
    const failure = new AppError(status, code, message);
    const { controller, logs } = setup({ signup: async () => { throw failure; } });
    const res = response();
    await controller.signup({ body: {} }, res);
    assert.equal(res.statusCode, status);
    assert.equal(res.body.code, code);
    assert.equal(res.body.message, message);
    assert.deepEqual(res.cookies, []);
    assert.deepEqual(logs, []);
  }
});

test('signup unexpected and 5xx errors keep safe responses and log original errors', async () => {
  for (const status of [undefined, 500, 503]) {
    const failure = status === undefined
      ? new Error('private database diagnostic')
      : new AppError(status, 'EACCES', 'private database diagnostic');
    const { controller, logs } = setup({ signup: async () => { throw failure; } });
    const res = response();
    await controller.signup({ body: {} }, res);
    assert.equal(res.statusCode, status || 500);
    assert.equal(res.body.code, 'SIGNUP_FAILED');
    assert.equal(res.body.message, 'Cannot sign up user');
    assert.ok(!JSON.stringify(res.body).includes(failure.message));
    assert.deepEqual(res.cookies, []);
    assert.deepEqual(logs, [['Cannot sign up user:', failure]]);
  }
});

test('unrecognized signup errors cannot expose internal codes or messages as expected errors', async () => {
  for (const failure of [
    new Error('private internal diagnostic'),
    Object.assign(new Error('private diagnostic'), { status: 400, code: 'INVALID_SIGNUP_DATA' }),
    { status: 400, code: 'INVALID_SIGNUP_DATA', message: 'private diagnostic' },
    Object.assign(new Error('private diagnostic'), { status: 503, code: 'PRIVATE' }),
    null,
    'private internal diagnostic',
    { status: '400', code: 'INVALID_SIGNUP_DATA', message: 'private diagnostic' },
    { status: '503', code: 'PRIVATE', message: 'private diagnostic' },
    { status: 503.5, code: 'PRIVATE', message: 'private diagnostic' },
    { status: 400, code: { value: 'INVALID_SIGNUP_DATA' }, message: 'private diagnostic' },
  ]) {
    const { controller, logs } = setup({ signup: async () => { throw failure; } });
    const res = response();
    await controller.signup({ body: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.code, 'SIGNUP_FAILED');
    assert.equal(res.body.message, 'Cannot sign up user');
    assert.deepEqual(res.cookies, []);
    assert.equal(logs[0][1], failure);
  }
});

test('signup sends any AppError 4xx as is and keeps AppError 5xx behind the fallback', async () => {
  const { controller, logs } = setup({ signup: async () => { throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'Email already exists'); } });
  let res = response();
  await controller.signup({ body: {} }, res);
  assert.equal(res.statusCode, 409);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { code: 'EMAIL_ALREADY_EXISTS', message: 'Email already exists' });
  assert.deepEqual(logs, []);
  const failure = new AppError(503, 'PRIVATE', 'private diagnostic');
  const failed = setup({ signup: async () => { throw failure; } });
  res = response();
  await failed.controller.signup({ body: {} }, res);
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { code: 'SIGNUP_FAILED', message: 'Cannot sign up user' });
  assert.equal(failed.logs[0][1], failure);
});

test('token generation failures are handled before setting a refresh cookie', async () => {
  const failure = new Error('token signing failed');
  const { controller, logs } = setup({ signup: async () => ({ id: 7 }) }, () => { throw failure; });
  const res = response();
  await controller.signup({ body: {} }, res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.code, 'SIGNUP_FAILED');
  assert.equal(res.body.message, 'Cannot sign up user');
  assert.deepEqual(res.cookies, []);
  assert.equal(logs[0][1], failure);
});

test('auth routes apply rate limits, authentication and upload parsing before the controller handlers', () => {
  const routes = [];
  const upload = () => {};
  const verifyAccessToken = () => {};
  const limiterNames = [
    'login', 'signup', 'refresh', 'verifyEmail', 'resetPassword', 'forgotPasswordByIp',
    'forgotPasswordByEmail', 'resendVerificationPerMinute', 'resendVerificationPerHour',
  ];
  const limiters = Object.fromEntries(limiterNames.map((name) => [name, () => name]));
  const handlerNames = [
    'signup', 'login', 'logout', 'verifyEmail', 'resendVerification', 'forgotPassword', 'resetPassword',
  ];
  const controller = Object.fromEntries(handlerNames.map((name) => [name, () => name]));
  const router = {
    post: (...args) => routes.push(['POST', ...args]),
    get: (...args) => routes.push(['GET', ...args]),
  };
  const createAuthRouter = load('../build/src/router/authRouter.js', {
    express: { Router: () => router },
    '../middlewares/handleUpload': (field) => { assert.equal(field, 'file'); return upload; },
  });
  const exported = createAuthRouter({
    authController: controller,
    verifyAccessToken,
    rateLimiters: limiters,
  });
  assert.equal(exported, router);
  assert.deepEqual(routes, [
    ['POST', '/login', limiters.login, controller.login],
    ['POST', '/signup', limiters.signup, upload, controller.signup],
    ['GET', '/logout', controller.logout],
    ['POST', '/email/verify', limiters.verifyEmail, controller.verifyEmail],
    ['POST', '/email/resend', verifyAccessToken, limiters.resendVerificationPerMinute,
      limiters.resendVerificationPerHour, controller.resendVerification],
    ['POST', '/password/forgot', limiters.forgotPasswordByIp, limiters.forgotPasswordByEmail,
      controller.forgotPassword],
    ['POST', '/password/reset', limiters.resetPassword, controller.resetPassword],
  ]);
});

test('login uses injected service and returns tokens with the refresh cookie', async () => {
  const user = { id: 7, name: 'Anna' };
  const body = { email: 'anna@example.invalid', password: 'password1' };
  const { controller, cookiesConfig, logs } = setup({}, (payload) => {
    assert.equal(payload.user, user);
    assert.equal(payload.tokenVersion, 3);
    return { accessToken: 'access', refreshToken: 'refresh' };
  }, { login: async (input) => { assert.equal(input, body); return { user, tokenVersion: 3 }; } });
  const res = response();
  const { login } = controller;
  await login({ body }, res);
  assert.equal(res.body.user, user);
  assert.equal(res.body.accessToken, 'access');
  assert.equal(res.body.refreshToken, undefined);
  assert.deepEqual(res.cookies, [['refreshToken', 'refresh', cookiesConfig]]);
  assert.deepEqual(logs, []);
});

test('login distinguishes invalid credentials from internal failures without leaking diagnostics', async () => {
  for (const expected of [true, false]) {
    const failure = expected
      ? new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password')
      : new Error('private diagnostic');
    const { controller, logs } = setup({}, undefined, { login: async () => { throw failure; } });
    const res = response();
    await controller.login({ body: {} }, res);
    assert.equal(res.statusCode, expected ? 401 : 500);
    assert.deepEqual(JSON.parse(JSON.stringify(res.body)), expected
      ? { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' }
      : { code: 'LOGIN_FAILED', message: 'Cannot log in user' });
    assert.ok(expected || !JSON.stringify(res.body).includes(failure.message));
    assert.deepEqual(res.cookies, []);
    assert.equal(logs.length, expected ? 0 : 1);
    if (!expected) {
      assert.equal(logs[0][1], failure);
    }
  }
});

test('login token generation failure does not set a cookie', async () => {
  const failure = new Error('signing failed');
  const { controller, logs } = setup({}, () => { throw failure; }, { login: async () => ({ user: { id: 7 }, tokenVersion: 0 }) });
  const res = response();
  await controller.login({ body: {} }, res);
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.code, 'LOGIN_FAILED');
  assert.deepEqual(res.cookies, []);
  assert.equal(logs[0][1], failure);
});

test('logout clears the refresh cookie and returns 200 without a service', () => {
  const { controller } = setup({});
  const res = response();
  const { logout } = controller;
  logout({}, res);
  assert.equal(res.clearedCookie, 'refreshToken');
  assert.equal(res.statusCode, 200);
});

function emailSetup(emailAuthService) {
  return setup({}, undefined, {}, emailAuthService);
}

test('email verification returns verified:true or INVALID_TOKEN without logging expected errors', async () => {
  const calls = [];
  const { controller, logs } = emailSetup({
    verifyEmail: async (token) => {
      calls.push(token);
      if (token === 'used') {
        throw new AppError(400, 'INVALID_TOKEN', 'Invalid or expired token');
      }
      return { verified: true };
    },
  });
  const ok = response();
  await controller.verifyEmail({ body: { token: 'fresh' } }, ok);
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.body, { verified: true });
  const used = response();
  await controller.verifyEmail({ body: { token: 'used' } }, used);
  assert.equal(used.statusCode, 400);
  assert.equal(JSON.stringify(used.body), JSON.stringify({ code: 'INVALID_TOKEN', message: 'Invalid or expired token' }));
  const missing = response();
  await controller.verifyEmail({}, missing);
  assert.deepEqual(calls, ['fresh', 'used', undefined]);
  assert.deepEqual(logs, []);
});

test('resend uses the authenticated user and maps EMAIL_ALREADY_VERIFIED to 409', async () => {
  const calls = [];
  let verified = false;
  const { controller, logs } = emailSetup({
    resendVerification: async (userId) => {
      calls.push(userId);
      if (verified) {
        throw new AppError(409, 'EMAIL_ALREADY_VERIFIED', 'Email is already verified');
      }
      return { sent: true };
    },
  });
  const res = { ...response(), locals: { user: { id: 7 } } };
  await controller.resendVerification({ body: { userId: 99 } }, res);
  assert.equal(res.statusCode, 202);
  assert.deepEqual(res.body, { sent: true });
  verified = true;
  const conflict = { ...response(), locals: { user: { id: 7 } } };
  await controller.resendVerification({}, conflict);
  assert.equal(conflict.statusCode, 409);
  assert.equal(conflict.body.code, 'EMAIL_ALREADY_VERIFIED');
  assert.deepEqual(calls, [7, 7]);
  assert.deepEqual(logs, []);
});

test('forgot password always answers 202 sent:true and hides internal failures', async () => {
  const failure = new Error('private database diagnostic');
  const { controller, logs } = emailSetup({
    forgotPassword: async (email) => {
      if (email === 'broken@example.com') {
        throw failure;
      }
      return { sent: true };
    },
  });
  for (const email of ['known@example.com', 'unknown@example.com', undefined]) {
    const res = response();
    await controller.forgotPassword({ body: { email } }, res);
    assert.equal(res.statusCode, 202);
    assert.deepEqual(res.body, { sent: true });
  }
  const broken = response();
  await controller.forgotPassword({ body: { email: 'broken@example.com' } }, broken);
  assert.equal(broken.statusCode, 500);
  assert.ok(!JSON.stringify(broken.body).includes(failure.message));
  assert.deepEqual(logs, [['Cannot request password reset:', failure]]);
});

test('password reset returns 204 and maps INVALID_TOKEN and INVALID_PASSWORD to 400', async () => {
  const { controller, logs } = emailSetup({
    resetPassword: async (token, password) => {
      if (token !== 'valid') {
        throw new AppError(400, 'INVALID_TOKEN', 'Invalid or expired token');
      }
      if (password !== 'password12') {
        throw new AppError(400, 'INVALID_PASSWORD', 'Invalid password');
      }
    },
  });
  const ok = response();
  await controller.resetPassword({ body: { token: 'valid', password: 'password12' } }, ok);
  assert.equal(ok.statusCode, 204);
  for (const [body, code] of [
    [{ token: 'used', password: 'password12' }, 'INVALID_TOKEN'],
    [{ token: 'valid', password: 'short' }, 'INVALID_PASSWORD'],
  ]) {
    const res = response();
    await controller.resetPassword({ body }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, code);
  }
  assert.deepEqual(logs, []);
});

test('email and password handlers answer internal failures with their fallback and log the original error', async () => {
  const failure = new Error('secret diagnostic');
  const reject = async () => { throw failure; };
  for (const [method, service, code, message, log] of [
    ['verifyEmail', 'verifyEmail', 'EMAIL_VERIFICATION_FAILED', 'Cannot verify email', 'Cannot verify email:'],
    ['resendVerification', 'resendVerification', 'VERIFICATION_RESEND_FAILED', 'Cannot send verification email', 'Cannot resend verification email:'],
    ['forgotPassword', 'forgotPassword', 'PASSWORD_RESET_REQUEST_FAILED', 'Cannot request password reset', 'Cannot request password reset:'],
    ['resetPassword', 'resetPassword', 'PASSWORD_RESET_FAILED', 'Cannot reset password', 'Cannot reset password:'],
  ]) {
    const { controller, logs } = setup({}, undefined, {}, { [service]: reject });
    const res = response();
    res.locals = { user: { id: 7 } };
    await controller[method]({ body: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(JSON.parse(JSON.stringify(res.body)), { code, message });
    assert.ok(!JSON.stringify(res.body).includes('secret'));
    assert.deepEqual(logs, [[log, failure]]);
  }
});
