const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

function readCookieConfig(value) {
  const env = { ...process.env };

  if (value === undefined) {
    delete env.COOKIE_SECURE;
  } else {
    env.COOKIE_SECURE = value;
  }

  const output = execFileSync(
    process.execPath,
    [
      '-e',
      "console.log(JSON.stringify(require('./build/src/configs/cookiesConfig')))",
    ],
    { cwd: process.cwd(), env, encoding: 'utf8' },
  );

  return JSON.parse(output);
}

test('cookie защищена по умолчанию', () => {
  const config = readCookieConfig(undefined);

  assert.equal(config.secure, true);
  assert.equal(config.httpOnly, true);
  assert.equal(config.sameSite, 'lax');
});

test('локальное исключение отключает Secure', () => {
  const config = readCookieConfig('false');

  assert.equal(config.secure, false);
});

test('другие значения не отключают Secure', () => {
  const config = readCookieConfig('true');

  assert.equal(config.secure, true);
});

test('maxAge cookie равен сроку жизни refresh-токена', () => {
  const tokenTtl = require('../build/src/configs/tokenTtl');

  assert.equal(tokenTtl.refreshSeconds, 30 * 24 * 60 * 60);
  assert.equal(
    readCookieConfig(undefined).maxAge,
    tokenTtl.refreshSeconds * 1000,
  );
});

test('подписанные токены живут ровно access 15 минут и refresh 30 дней', () => {
  const jwt = require('jsonwebtoken');
  const jwtConfig = require('../build/src/configs/jwtConfig');
  const tokenTtl = require('../build/src/configs/tokenTtl');

  assert.equal(tokenTtl.accessSeconds, 15 * 60);
  for (const [options, seconds] of [
    [jwtConfig.access, tokenTtl.accessSeconds],
    [jwtConfig.refresh, tokenTtl.refreshSeconds],
  ]) {
    const { iat, exp } = jwt.decode(jwt.sign({ user: { id: 1 } }, 'test', options));
    assert.equal(exp - iat, seconds);
  }
});
