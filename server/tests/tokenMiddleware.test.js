const assert = require('node:assert/strict');
const { test } = require('node:test');
const jwt = require('jsonwebtoken');
const createVerifyAccessToken = require('../build/src/middlewares/verifyAccessToken');
const createVerifyRefreshToken = require('../build/src/middlewares/verifyRefreshToken');

function response() {
  return {
    locals: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    clearCookie(name) {
      this.clearedCookie = name;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

test('access middleware exposes the verified user and rejects missing or invalid tokens', () => {
  const secret = 'test-access-secret';
  const verifyAccessToken = createVerifyAccessToken(secret);

  const user = { id: 7, name: 'Anna' };
  const token = jwt.sign({ user }, secret);
  const res = response();
  let nextCalls = 0;
  verifyAccessToken(
    { headers: { authorization: `Bearer ${token}` } },
    res,
    () => {
      nextCalls += 1;
    },
  );
  assert.deepEqual(res.locals.user, user);
  assert.equal(nextCalls, 1);

  const foreignToken = jwt.sign({ user }, 'another-secret');
  for (const authorization of [undefined, 'Bearer invalid', `Bearer ${foreignToken}`]) {
    const invalidRes = response();
    verifyAccessToken({ headers: { authorization } }, invalidRes, () => {
      assert.fail('Unexpected next');
    });
    assert.equal(invalidRes.statusCode, 403);
    assert.equal(invalidRes.body, 'Invalid access token');
  }
});

test('refresh middleware exposes the user and clears an invalid cookie', () => {
  const secret = 'test-refresh-secret';
  const verifyRefreshToken = createVerifyRefreshToken(secret);

  const user = { id: 7, name: 'Anna' };
  const token = jwt.sign({ user }, secret);
  const res = response();
  let nextCalls = 0;
  verifyRefreshToken({ cookies: { refreshToken: token } }, res, () => {
    nextCalls += 1;
  });
  assert.deepEqual(res.locals.user, user);
  assert.equal(nextCalls, 1);

  const invalidRes = response();
  verifyRefreshToken(
    { cookies: { refreshToken: 'invalid' } },
    invalidRes,
    () => {
      assert.fail('Unexpected next');
    },
  );
  assert.equal(invalidRes.statusCode, 401);
  assert.equal(invalidRes.clearedCookie, 'refreshToken');
});

test('both token middlewares validate signed payloads and preserve compatible user data', (t) => {
  t.mock.method(console, 'log', () => {});
  const accessSecret = 'payload-access-secret';
  const refreshSecret = 'payload-refresh-secret';
  const verifyAccessToken = createVerifyAccessToken(accessSecret);
  const verifyRefreshToken = createVerifyRefreshToken(refreshSecret);

  const invalidPayloads = [
    {},
    { user: null },
    { user: [] },
    { user: '7' },
    { user: {} },
    { user: { id: '7' } },
    { user: { id: 0 } },
    { user: { id: -1 } },
    { user: { id: 1.5 } },
    { user: { id: Number.MAX_SAFE_INTEGER + 1 } },
    { user: { id: 7, name: 42 } },
  ];
  for (const [middleware, secret, status, request] of [
    [verifyAccessToken, accessSecret, 403,
      (token) => ({ headers: { authorization: `Bearer ${token}` } })],
    [verifyRefreshToken, refreshSecret, 401,
      (token) => ({ cookies: { refreshToken: token } })],
  ]) {
    for (const payload of invalidPayloads) {
      const res = response();
      middleware(request(jwt.sign(payload, secret)), res, () => {
        assert.fail('Malformed token user reached a handler');
      });
      assert.equal(res.statusCode, status);
      if (middleware === verifyRefreshToken) {
        assert.equal(res.ended, true);
      }
      assert.equal(res.locals.user, undefined);
      if (status === 401) {
        assert.equal(res.clearedCookie, 'refreshToken');
      }
    }

    for (const user of [
      { id: 7 },
      { id: 7, name: null },
      { id: 7, name: 'Anna', email: 'anna@example.com', roleId: 2,
        UserProfile: { photo: '/images/photo.webp', habits: ['No smoking'] } },
    ]) {
      const res = response();
      let nextCalls = 0;
      middleware(request(jwt.sign({ user }, secret)), res, () => {
        nextCalls += 1;
      });
      assert.equal(nextCalls, 1);
      assert.deepEqual(res.locals.user, user);
    }
  }
});
