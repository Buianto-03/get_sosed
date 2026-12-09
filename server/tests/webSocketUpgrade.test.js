const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const jwt = require('jsonwebtoken');
const upgrade = require('../build/src/ws/upgrade');
const wsServer = require('../build/src/ws/wsServer');
const sessionService = require('../build/src/service/sessionService');

const ORIGIN = 'https://sosed.example';

function setEnv(t, values) {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
}

function createSocket() {
  const socket = new EventEmitter();
  socket.write = (data) => { socket.response = data; };
  socket.destroy = () => { socket.destroyed = true; };
  return socket;
}

// Session versions stored per user ID; ver 0 is current unless overridden.
function mockSessions(t, versions = {}) {
  const checks = [];
  t.mock.method(sessionService, 'isSessionCurrent', async (userId, tokenVersion) => {
    checks.push([userId, tokenVersion]);
    return typeof tokenVersion === 'number' && (versions[userId] ?? 0) === tokenVersion;
  });
  return checks;
}

function mockServer(t) {
  const connections = [];
  t.mock.method(wsServer, 'handleUpgrade', (request, socket, head, callback) => {
    callback({});
  });
  t.mock.method(wsServer, 'emit', (event, ws, request, user, tokenVersion) => {
    connections.push({ event, ws, request, user, tokenVersion });
    return true;
  });
  return connections;
}

test('WebSocket upgrades without a token return a valid HTTP 401 response', async (t) => {
  t.mock.method(console, 'log', () => {});
  setEnv(t, { PUBLIC_URL: undefined });
  const socket = createSocket();
  await upgrade({ url: '/ws', headers: {} }, socket, Buffer.alloc(0));
  assert.equal(socket.response, 'HTTP/1.1 401 Unauthorized\r\n\r\n');
  assert.equal(socket.destroyed, true);
});

test('WebSocket authorization validates token users and versions before upgrading', async (t) => {
  t.mock.method(console, 'log', () => {});
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-payload-secret', PUBLIC_URL: ORIGIN });
  const checks = mockSessions(t);
  const connections = mockServer(t);

  for (const user of [undefined, null, {}, { id: '7' }, { id: 0 }, { id: 7, name: [] }]) {
    const token = jwt.sign({ user, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
    const socket = createSocket();
    await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, socket, Buffer.alloc(0));
    assert.equal(socket.response, 'HTTP/1.1 401 Unauthorized\r\n\r\n');
    assert.equal(socket.destroyed, true);
  }
  assert.equal(connections.length, 0);
  assert.equal(checks.length, 0);

  const user = { id: 7, name: 'Anna' };
  const token = jwt.sign({ user, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
  const socket = createSocket();
  socket.write = () => { assert.fail('Unexpected error response'); };
  socket.destroy = () => { assert.fail('Unexpected socket close'); };
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, socket, Buffer.alloc(0));
  assert.deepEqual(connections.map(({ user: connected, tokenVersion }) => [connected, tokenVersion]), [[user, 0]]);
  assert.deepEqual(checks, [[7, 0]]);
  // The temporary error listener is removed once ws takes over the socket.
  assert.equal(socket.listenerCount('error'), 0);
});

test('WebSocket upgrades with a stale or missing session version return 401', async (t) => {
  t.mock.method(console, 'log', () => {});
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-version-secret', PUBLIC_URL: ORIGIN });
  mockSessions(t, { 7: 2 });
  const connections = mockServer(t);
  const user = { id: 7, name: 'Anna' };
  for (const payload of [{ user }, { user, ver: 1 }, { user, ver: 3 }, { user, ver: '2' }]) {
    const token = jwt.sign(payload, process.env.REFRESH_TOKEN_SECRET);
    const socket = createSocket();
    await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, socket, Buffer.alloc(0));
    assert.equal(socket.response, 'HTTP/1.1 401 Unauthorized\r\n\r\n');
    assert.equal(socket.destroyed, true);
  }
  assert.equal(connections.length, 0);
  const token = jwt.sign({ user, ver: 2 }, process.env.REFRESH_TOKEN_SECRET);
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, createSocket(), Buffer.alloc(0));
  assert.equal(connections.length, 1);
  assert.equal(connections[0].tokenVersion, 2);
});

test('WebSocket upgrades from a foreign or missing Origin return 403 before reading the session', async (t) => {
  t.mock.method(console, 'log', () => {});
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-origin-secret', PUBLIC_URL: `${ORIGIN}/` });
  const checks = mockSessions(t);
  const connections = mockServer(t);
  const token = jwt.sign({ user: { id: 7, name: 'Anna' }, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
  for (const origin of [undefined, 'https://evil.example', 'http://sosed.example', `${ORIGIN}:8443`, 'null']) {
    const socket = createSocket();
    const headers = { cookie: `refreshToken=${token}`, ...(origin === undefined ? {} : { origin }) };
    await upgrade({ url: '/ws', headers }, socket, Buffer.alloc(0));
    assert.equal(socket.response, 'HTTP/1.1 403 Forbidden\r\n\r\n');
    assert.equal(socket.destroyed, true);
  }
  assert.equal(checks.length, 0);
  assert.equal(connections.length, 0);
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, createSocket(), Buffer.alloc(0));
  assert.equal(connections.length, 1);
});

test('WebSocket Origin is not checked when PUBLIC_URL is unset and invalid PUBLIC_URL refuses upgrades', async (t) => {
  const logs = [];
  t.mock.method(console, 'log', (...args) => logs.push(args));
  t.mock.method(console, 'error', (...args) => logs.push(args));
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-dev-secret', PUBLIC_URL: undefined });
  mockSessions(t);
  const connections = mockServer(t);
  const token = jwt.sign({ user: { id: 7, name: 'Anna' }, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
  await upgrade({ url: '/ws', headers: { origin: 'http://localhost:5173', cookie: `refreshToken=${token}` } }, createSocket(), Buffer.alloc(0));
  await upgrade({ url: '/ws', headers: { cookie: `refreshToken=${token}` } }, createSocket(), Buffer.alloc(0));
  assert.equal(connections.length, 2);

  process.env.PUBLIC_URL = 'not a url';
  const socket = createSocket();
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, socket, Buffer.alloc(0));
  assert.equal(socket.response, 'HTTP/1.1 403 Forbidden\r\n\r\n');
  assert.equal(connections.length, 2);
  assert.ok(!JSON.stringify(logs).includes(token));
});

test('WebSocket session check failures return 500 and a socket closed during the check is not upgraded', async (t) => {
  const errors = [];
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', (...args) => errors.push(args));
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-failure-secret', PUBLIC_URL: ORIGIN });
  const connections = mockServer(t);
  const token = jwt.sign({ user: { id: 7, name: 'Anna' }, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
  const failure = new Error('database unavailable');
  t.mock.method(sessionService, 'isSessionCurrent', async () => { throw failure; });
  const failed = createSocket();
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, failed, Buffer.alloc(0));
  assert.equal(failed.response, 'HTTP/1.1 500 Internal Server Error\r\n\r\n');
  assert.equal(failed.destroyed, true);
  assert.equal(errors[0][1], failure);

  const closed = createSocket();
  sessionService.isSessionCurrent.mock.mockImplementation(async () => {
    closed.destroyed = true;
    return true;
  });
  await upgrade({ url: '/ws', headers: { origin: ORIGIN, cookie: `refreshToken=${token}` } }, closed, Buffer.alloc(0));
  assert.equal(closed.response, undefined);
  assert.equal(connections.length, 0);
});

test('WebSocket cookie formats and failures preserve upgrade authorization', async (t) => {
  t.mock.method(console, 'log', () => {});
  setEnv(t, { REFRESH_TOKEN_SECRET: 'websocket-cookie-test-secret', PUBLIC_URL: ORIGIN });
  mockSessions(t);
  const user = { id: 7, name: 'Anna', extra: 'preserved' };
  const token = jwt.sign({ user, ver: 0 }, process.env.REFRESH_TOKEN_SECRET);
  const expired = jwt.sign({ user, ver: 0, exp: 1 }, process.env.REFRESH_TOKEN_SECRET);
  let upgrades = 0;
  const connections = [];
  const ws = {};
  t.mock.method(wsServer, 'handleUpgrade', (request, socket, head, callback) => {
    upgrades += 1;
    callback(ws);
  });
  t.mock.method(wsServer, 'emit', (event, connectedWs, request, connectedUser, tokenVersion) => {
    connections.push({ event, ws: connectedWs, request, user: connectedUser, tokenVersion });
    return true;
  });
  const cases = [
    { cookie: `refreshToken=${token}`, success: true },
    { cookie: `refreshToken=%${token.charCodeAt(0).toString(16)}${token.slice(1)}`, success: true },
    { cookie: `refreshToken=${encodeURIComponent(`j:${JSON.stringify(token)}`)}`, success: true },
    { cookie: `refreshToken="${token}"`, success: true },
    { cookie: `other=value; refreshToken=${token}; another=ok`, success: true },
    { cookie: `refreshToken=${token}; refreshToken=invalid`, success: true },
    { cookie: `refreshToken=invalid; refreshToken=${token}` },
    { cookie: undefined },
    { cookie: '' },
    { cookie: 'refreshToken=' },
    { cookie: 'refreshToken=invalid' },
    { cookie: `refreshToken=${expired}` },
    { cookie: 'refreshToken=j%3A%7Bbroken' },
    { cookie: 'refreshToken=j%3A%7B%22id%22%3A7%7D' },
    { cookie: 'refreshToken=j%3A%5B1%2C2%5D' },
    { cookie: 'refreshToken=%E0%A4%A' },
    { cookie: `refreshToken=${token}`, url: '/other', status: 404 },
  ];
  for (const { cookie, success, url = '/ws', status = 401 } of cases) {
    const beforeUpgrades = upgrades;
    const beforeConnections = connections.length;
    const socket = createSocket();
    const headers = { origin: ORIGIN, ...(cookie === undefined ? {} : { cookie }) };
    const request = { url, headers };
    await upgrade(request, socket, Buffer.alloc(0));
    if (success) {
      assert.equal(upgrades, beforeUpgrades + 1);
      assert.equal(connections.length, beforeConnections + 1);
      assert.deepEqual(connections.at(-1), { event: 'connection', ws, request, user, tokenVersion: 0 });
      assert.equal(socket.destroyed, undefined);
    } else {
      assert.equal(upgrades, beforeUpgrades);
      assert.equal(connections.length, beforeConnections);
      assert.equal(socket.response, `HTTP/1.1 ${status} ${status === 404 ? 'Not Found' : 'Unauthorized'}\r\n\r\n`);
      assert.equal(socket.destroyed, true);
    }
  }
});
