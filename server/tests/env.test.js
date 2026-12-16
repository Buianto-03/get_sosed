const assert = require('node:assert/strict');
const { test } = require('node:test');
const { getMissingEnv, assertEnv, loadConfig } = require('../build/src/configs/env');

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

test('loadConfig parses proxy hops, public URL, port and environment', () => {
  const secrets = { ACCESS_TOKEN_SECRET: 'a', REFRESH_TOKEN_SECRET: 'r' };
  const config = loadConfig(secrets);
  assert.equal(config.accessTokenSecret, 'a');
  assert.equal(config.refreshTokenSecret, 'r');
  assert.equal(config.trustProxyHops, 0);
  assert.equal(config.publicUrl, undefined);
  assert.equal(config.port, 3000);
  assert.equal(config.isProduction, false);

  assert.equal(loadConfig({ ...secrets, TRUST_PROXY_HOPS: '2' }).trustProxyHops, 2);
  assert.equal(loadConfig({ ...secrets, TRUST_PROXY_HOPS: 'abc' }).trustProxyHops, 0);
  assert.equal(loadConfig({ ...secrets, PUBLIC_URL: '  ' }).publicUrl, undefined);
  assert.equal(
    loadConfig({ ...secrets, PUBLIC_URL: ' https://example.com ' }).publicUrl,
    'https://example.com',
  );
  assert.equal(loadConfig({ ...secrets, PORT: '8080' }).port, '8080');
  assert.equal(loadConfig({ ...secrets, NODE_ENV: 'production' }).isProduction, true);
});
