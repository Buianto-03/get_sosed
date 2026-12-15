const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const token = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE';

function setup(env, { sendError } = {}) {
  const logs = [];
  const sent = [];
  const transports = [];
  const filename = path.resolve(__dirname, '../build/src/service/mailService.js');
  const sandbox = {
    module: { exports: {} },
    require(name) {
      assert.equal(name, 'nodemailer');
      return {};
    },
    console: { error: (...args) => logs.push(args) },
    process: { env: {} },
    Error,
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const service = new sandbox.module.exports.constructor((options) => {
    transports.push(options);
    return {
      sendMail: async (message) => {
        sent.push(message);
        if (sendError) {
          throw sendError;
        }
      },
    };
  }, env);
  return { service, logs, sent, transports };
}

const env = {
  PUBLIC_URL: 'https://sosed.example/',
  SMTP_HOST: 'mailpit',
  SMTP_PORT: '1025',
  SMTP_SECURE: 'false',
  SMTP_FROM: 'Get Sosed <no-reply@sosed.example>',
};

test('verification and reset letters contain Russian text and links built from PUBLIC_URL', async () => {
  const { service, sent, transports, logs } = setup(env);
  await service.sendVerificationEmail('anna@example.com', 'Анна <b>', token);
  await service.sendPasswordResetEmail('anna@example.com', null, token);
  assert.equal(transports.length, 1);
  assert.equal(transports[0].host, 'mailpit');
  assert.equal(transports[0].port, 1025);
  assert.equal(transports[0].secure, false);
  assert.equal(transports[0].auth, undefined);
  const [verify, reset] = sent;
  assert.equal(verify.from, env.SMTP_FROM);
  assert.equal(verify.to, 'anna@example.com');
  assert.equal(verify.subject, 'Подтвердите email');
  assert.ok(verify.text.includes(`https://sosed.example/verify-email?token=${token}`));
  assert.ok(verify.html.includes(`https://sosed.example/verify-email?token=${token}`));
  assert.ok(verify.html.includes('Анна &lt;b&gt;'));
  assert.ok(!verify.html.includes('<b>'));
  assert.equal(reset.subject, 'Сброс пароля');
  assert.ok(reset.text.includes(`https://sosed.example/reset-password?token=${token}`));
  assert.ok(reset.html.includes(`https://sosed.example/reset-password?token=${token}`));
  assert.deepEqual(logs, []);
});

test('SMTP credentials and TLS are taken from the environment when configured', async () => {
  const { service, transports } = setup({
    ...env, SMTP_SECURE: 'true', SMTP_PORT: '465', SMTP_USER: 'user', SMTP_PASS: 'pass',
  });
  await service.sendVerificationEmail('anna@example.com', 'Anna', token);
  assert.equal(transports[0].secure, true);
  assert.equal(transports[0].port, 465);
  assert.equal(JSON.stringify(transports[0].auth), JSON.stringify({ user: 'user', pass: 'pass' }));
});

test('delivery failures resolve and are logged without the token or letter body', async () => {
  const failure = Object.assign(new Error(`rejected ${token}`), { code: 'EENVELOPE', responseCode: 550 });
  const { service, logs } = setup(env, { sendError: failure });
  await service.sendPasswordResetEmail('anna@example.com', 'Anna', token);
  assert.equal(logs.length, 1);
  assert.equal(logs[0][0], 'Cannot send password reset email:');
  assert.ok(!JSON.stringify(logs).includes(token));
  assert.ok(logs[0][1].includes('EENVELOPE'));
});

test('missing mail configuration is logged instead of failing the caller', async () => {
  for (const missing of ['PUBLIC_URL', 'SMTP_HOST', 'SMTP_FROM']) {
    const { service, logs, sent } = setup({ ...env, [missing]: undefined });
    await service.sendVerificationEmail('anna@example.com', 'Anna', token);
    assert.deepEqual(sent, []);
    assert.deepEqual(logs, [[`Cannot send verification email: ${missing} is not configured`]]);
  }
});

test('STARTTLS is required only when credentials are sent without implicit TLS', () => {
  const cases = [
    [{ SMTP_SECURE: 'false' }, false],
    [{ SMTP_SECURE: 'false', SMTP_USER: 'u', SMTP_PASS: 'p' }, true],
    [{ SMTP_SECURE: 'true', SMTP_USER: 'u', SMTP_PASS: 'p' }, false],
  ];
  for (const [extra, requireTLS] of cases) {
    const { service, transports } = setup({ ...env, ...extra });
    service.getTransport();
    assert.equal(transports[0].requireTLS, requireTLS);
  }
});
