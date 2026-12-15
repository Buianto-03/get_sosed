const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getMissingEnv, assertEnv } = require('../build/src/configs/env');

const productionEnv = {
  NODE_ENV: 'production',
  ACCESS_TOKEN_SECRET: 'a',
  REFRESH_TOKEN_SECRET: 'r',
  DB_USER_PROD: 'u',
  DB_PASS_PROD: 'p',
  DB_NAME_PROD: 'n',
  DB_HOST_PROD: 'h',
  PUBLIC_URL: 'https://example.com',
  SMTP_HOST: 'smtp',
  SMTP_FROM: 'noreply@example.com',
};

test('production refuses to start without required variables', () => {
  assert.throws(() => assertEnv({ NODE_ENV: 'production' }), /ACCESS_TOKEN_SECRET.*PUBLIC_URL.*SMTP_FROM/);
  for (const name of Object.keys(productionEnv).filter((key) => key !== 'NODE_ENV')) {
    const env = { ...productionEnv, [name]: '' };
    assert.deepEqual(getMissingEnv(env), [name]);
  }
  assert.doesNotThrow(() => assertEnv(productionEnv));
});

test('development only requires token secrets', () => {
  assert.deepEqual(getMissingEnv({}), ['ACCESS_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET']);
  assert.doesNotThrow(() => assertEnv({ ACCESS_TOKEN_SECRET: 'a', REFRESH_TOKEN_SECRET: 'r' }));
});
