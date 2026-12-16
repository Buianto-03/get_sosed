const assert = require('node:assert/strict');
const { test } = require('node:test');
const RevocationCache = require('../build/src/ws/revocationCache');
const MessageRateLimiter = require('../build/src/ws/messageRateLimiter');
const ConnectionRegistry = require('../build/src/ws/connectionRegistry');
const socketUtils = require('../build/src/ws/socketUtils');

test('isRevoked treats null revocations and null or older session versions as revoked', () => {
  const { isRevoked } = RevocationCache;
  assert.equal(isRevoked(5, null), true);
  assert.equal(isRevoked(null, 5), true);
  assert.equal(isRevoked(4, 5), true);
  assert.equal(isRevoked(5, 5), false);
  assert.equal(isRevoked(6, 5), false);
});

test('RevocationCache forgets revocations once the TTL has elapsed', () => {
  let now = 0;
  const cache = new RevocationCache(() => now);
  cache.remember(1, 3);
  assert.equal(cache.isRevokedSession(1, 2), true);
  assert.equal(cache.isRevokedSession(1, 3), false);
  assert.equal(cache.isRevokedSession(2, 0), false);
  now = 59_999;
  assert.equal(cache.isRevokedSession(1, 2), true);
  now = 60_000;
  assert.equal(cache.isRevokedSession(1, 2), false);

  // A later update restarts the TTL and keeps the highest version.
  now = 100_000;
  cache.remember(1, 5);
  now = 130_000;
  cache.remember(1, 4);
  assert.equal(cache.isRevokedSession(1, 4), true);
  now = 189_999;
  assert.equal(cache.isRevokedSession(1, 4), true);
  now = 190_000;
  assert.equal(cache.isRevokedSession(1, 4), false);
});

test('RevocationCache keeps at most 1000 entries and evicts the oldest updates first', () => {
  const now = 0;
  const cache = new RevocationCache(() => now);
  for (let userId = 1; userId <= 1001; userId += 1) {
    cache.remember(userId, 1);
  }
  assert.equal(cache.isRevokedSession(1, 0), false);
  assert.equal(cache.isRevokedSession(2, 0), true);
  assert.equal(cache.isRevokedSession(1001, 0), true);

  // Updating an entry moves it to the newest position.
  cache.remember(2, 1);
  cache.remember(1002, 1);
  assert.equal(cache.isRevokedSession(2, 0), true);
  assert.equal(cache.isRevokedSession(3, 0), false);
});

test('RevocationCache null revocations end every session and are never lowered', () => {
  const cache = new RevocationCache(() => 0);
  cache.remember(1, null);
  assert.equal(cache.isRevokedSession(1, 99), true);
  assert.equal(cache.isRevokedSession(1, null), true);
  cache.remember(1, 7);
  assert.equal(cache.isRevokedSession(1, 99), true);

  cache.remember(2, 7);
  cache.remember(2, null);
  assert.equal(cache.isRevokedSession(2, 99), true);
});

test('RevocationCache honours custom TTL and size limits', () => {
  let now = 0;
  const cache = new RevocationCache(() => now, 10, 2);
  cache.remember(1, 1);
  cache.remember(2, 1);
  cache.remember(3, 1);
  assert.equal(cache.isRevokedSession(1, 0), false);
  assert.equal(cache.isRevokedSession(2, 0), true);
  now = 10;
  assert.equal(cache.isRevokedSession(3, 0), false);
});

test('MessageRateLimiter accepts max calls per sliding window and does not count rejections', () => {
  let now = 0;
  const limiter = new MessageRateLimiter(10_000, 3, () => now);
  assert.equal(limiter.tryConsume(), true);
  now = 1_000;
  assert.equal(limiter.tryConsume(), true);
  assert.equal(limiter.tryConsume(), true);
  assert.equal(limiter.tryConsume(), false);
  now = 9_999;
  assert.equal(limiter.tryConsume(), false);
  now = 10_000;
  assert.equal(limiter.tryConsume(), true);
  assert.equal(limiter.tryConsume(), false);
  now = 11_000;
  assert.equal(limiter.tryConsume(), true);
  assert.equal(limiter.tryConsume(), true);
  assert.equal(limiter.tryConsume(), false);
});

test('MessageRateLimiter instances keep separate windows', () => {
  const first = new MessageRateLimiter(10_000, 1, () => 0);
  const second = new MessageRateLimiter(10_000, 1, () => 0);
  assert.equal(first.tryConsume(), true);
  assert.equal(first.tryConsume(), false);
  assert.equal(second.tryConsume(), true);
});

function fakeSocket(readyState = 1) {
  return {
    readyState,
    sent: [],
    send(value) { this.sent.push(JSON.parse(value)); },
    close(code, reason) { this.closed = [code, reason]; },
    terminate() { this.terminated = true; },
  };
}

test('ConnectionRegistry.closeRevoked closes only the user sockets older than the version', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const registry = new ConnectionRegistry();
  const open = (userId, tokenVersion) => {
    const ws = fakeSocket();
    registry.add({ ws, user: { id: userId, name: `User ${userId}` }, tokenVersion });
    return ws;
  };
  const stale = open(1, 0);
  const legacy = open(1, null);
  const current = open(1, 1);
  const newer = open(1, 2);
  const other = open(2, 0);

  registry.closeRevoked(1, 1);
  assert.deepEqual(stale.closed, [4001, 'Session revoked']);
  assert.deepEqual(legacy.closed, [4001, 'Session revoked']);
  assert.equal(current.closed, undefined);
  assert.equal(newer.closed, undefined);
  assert.equal(other.closed, undefined);
  t.mock.timers.tick(1_999);
  assert.equal(stale.terminated, undefined);
  t.mock.timers.tick(1);
  assert.equal(stale.terminated, true);
  assert.equal(legacy.terminated, true);
  assert.equal(current.terminated, undefined);

  registry.closeRevoked(1, null);
  assert.deepEqual(current.closed, [4001, 'Session revoked']);
  assert.deepEqual(newer.closed, [4001, 'Session revoked']);
  assert.equal(other.closed, undefined);
});

test('ConnectionRegistry sends to user sockets, broadcasts online users and forgets removed sockets', () => {
  const registry = new ConnectionRegistry();
  const anna = fakeSocket();
  const annaTab = fakeSocket();
  const boris = fakeSocket();
  const closing = fakeSocket(2);
  registry.add({ ws: anna, user: { id: 1, name: 'Anna' }, tokenVersion: 0 });
  registry.add({ ws: annaTab, user: { id: 1, name: 'Anna' }, tokenVersion: 0 });
  registry.add({ ws: boris, user: { id: 2, name: 'Boris' }, tokenVersion: 0 });
  registry.add({ ws: closing, user: { id: 3, name: 'Clara' }, tokenVersion: 0 });

  registry.sendToUsers([1], { type: 'PING' });
  assert.deepEqual([anna.sent, annaTab.sent, boris.sent], [[{ type: 'PING' }], [{ type: 'PING' }], []]);

  registry.remove(annaTab);
  registry.broadcastOnline();
  const online = {
    type: 'SET_USERS',
    payload: [{ id: 1, name: 'Anna' }, { id: 2, name: 'Boris' }, { id: 3, name: 'Clara' }],
  };
  assert.deepEqual(anna.sent.at(-1), online);
  assert.deepEqual(boris.sent.at(-1), online);
  assert.equal(annaTab.sent.length, 1);
  assert.deepEqual(closing.sent, []);
});

test('closeSocket closes with the given code and schedules terminate after 2000 ms', () => {
  const scheduled = [];
  const ws = fakeSocket();
  socketUtils.closeSocket(ws, 1001, 'Server shutting down', (callback, ms) => {
    scheduled.push(ms);
    callback();
    return {};
  });
  assert.deepEqual(ws.closed, [1001, 'Server shutting down']);
  assert.equal(ws.terminated, true);
  assert.deepEqual(scheduled, [2000]);
});

test('ConnectionRegistry.closeAll closes every socket with the given code', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const registry = new ConnectionRegistry();
  const sockets = [fakeSocket(), fakeSocket()];
  sockets.forEach((ws, index) => registry.add({ ws, user: { id: index + 1, name: 'U' }, tokenVersion: 0 }));
  registry.closeAll(1001, 'Server shutting down');
  assert.ok(sockets.every((ws) => ws.closed[0] === 1001 && ws.closed[1] === 'Server shutting down'));
  t.mock.timers.tick(2_000);
  assert.ok(sockets.every((ws) => ws.terminated));
});
