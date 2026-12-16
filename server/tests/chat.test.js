const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Op } = require('sequelize');

// Relative requires (sibling ws modules) load in their own context with the
// same fake timers, Date and console, so they reach every module under test.
function load(file, dependencies, logs = [], timers = {}, cache = new Map()) {
  const filename = path.resolve(__dirname, file);
  if (cache.has(filename)) {
    return cache.get(filename);
  }
  const sandbox = {
    setInterval: timers.setInterval ?? (() => ({ unref() {} })),
    clearInterval: timers.clearInterval ?? (() => {}),
    setTimeout: timers.setTimeout ?? (() => ({ unref() {} })),
    ...(timers.Date ? { Date: timers.Date } : {}),
    module: { exports: {} },
    require(name) {
      if (name.startsWith('./')) {
        const sibling = path.join(path.dirname(filename), `${name}.js`);
        return load(sibling, dependencies, logs, timers, cache);
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  cache.set(filename, sandbox.module.exports);
  return sandbox.module.exports;
}

const exported = load('../build/src/service/chatService.js', {
  sequelize: { Op },
});

// Session revocations are subscribed by the composition root; tests call
// closeUserConnections directly.
function loadConnections({
  chatService = {},
  ownUserService = { isEmailVerified: async () => true },
} = {}, logs = [], timers = {}) {
  const createChatConnections = load('../build/src/ws/connection.js', {}, logs, timers);
  return createChatConnections({ chatService, ownUserService });
}

function createService(chat = {}, user = { findByPk: async () => ({ id: 2 }) }) {
  return new exported(chat, user, {});
}

function checkParticipants(options, service) {
  assert.deepEqual(Array.from(options.include, (include) => include.as), ['sender', 'receiver']);
  for (const include of options.include) {
    assert.equal(include.model, service.user);
    assert.deepEqual(Array.from(include.attributes), ['id', 'name']);
    assert.equal(include.include[0].model, service.userProfile);
    assert.deepEqual(Array.from(include.include[0].attributes), ['photo']);
  }
}

test('chat service rejects invalid, self and missing receivers before reading or writing messages', async () => {
  const service = createService({}, { findByPk: async () => null });
  for (const receiverId of [0, -1, 1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1, '2']) {
    await assert.rejects(service.getMessages(1, receiverId), /Invalid receiver/);
    await assert.rejects(service.sendMessage(1, receiverId, 'Hello'), /Invalid receiver/);
  }
  await assert.rejects(service.getMessages(1, 2), /User not found/);
  await assert.rejects(service.sendMessage(1, 2, 'Hello'), /User not found/);
});

test('chat history is scoped to both directions of one conversation and selects safe participant fields', async () => {
  const messages = [{ id: 4, senderId: 1, receiverId: 2, message: 'Hello' }];
  const service = createService({
    findAll: async (options) => {
      assert.equal(JSON.stringify(options.where[Op.or]), JSON.stringify([
        { senderId: 1, receiverId: 2 },
        { senderId: 2, receiverId: 1 },
      ]));
      assert.equal(JSON.stringify(options.order), JSON.stringify([['id', 'ASC']]));
      checkParticipants(options, service);
      return messages;
    },
  });
  assert.equal(await service.getMessages(1, 2), messages);
});

test('history pages apply strict conversation and cursor predicates and return ascending IDs', async () => {
  const rows = Array.from({ length: 106 }, (_, index) => ({ id: 2 * index + 2 }));
  const cases = [
    { input: {}, ids: rows.slice(-50), nextCursor: 114, queryLimit: 51 },
    { input: { limit: 100 }, ids: rows.slice(-100), nextCursor: 14, queryLimit: 101 },
    { input: { beforeId: 10, limit: 2 }, ids: [{ id: 6 }, { id: 8 }], nextCursor: 6, queryLimit: 3 },
    { input: { beforeId: 6, limit: 2 }, ids: [{ id: 2 }, { id: 4 }], nextCursor: null, queryLimit: 3 },
    { input: { beforeId: 2 }, ids: [], nextCursor: null, queryLimit: 51 },
    { input: { afterId: 204, limit: 2 }, ids: [{ id: 206 }, { id: 208 }], nextCursor: 208, queryLimit: 3 },
    { input: { afterId: 210, limit: 2 }, ids: [{ id: 212 }], nextCursor: null, queryLimit: 3 },
    { input: { afterId: 212 }, ids: [], nextCursor: null, queryLimit: 51 },
    { input: { afterId: 0, limit: 1 }, ids: [{ id: 2 }], nextCursor: 2, queryLimit: 2 },
  ];

  for (const { input, ids, nextCursor, queryLimit } of cases) {
    const { beforeId, afterId } = input;
    const service = createService({
      findAll: async (options) => {
        assert.deepEqual(Reflect.ownKeys(options.where), [
          ...(beforeId === undefined && afterId === undefined ? [] : ['id']),
          Op.or,
        ]);
        assert.equal(JSON.stringify(options.where[Op.or]), JSON.stringify([
          { senderId: 1, receiverId: 2 },
          { senderId: 2, receiverId: 1 },
        ]));
        assert.equal(options.limit, queryLimit);
        assert.equal(options.order[0][0], 'id');
        assert.equal(options.order[0][1], afterId === undefined ? 'DESC' : 'ASC');
        assert.deepEqual(Array.from(options.attributes), [
          'id', 'senderId', 'receiverId', 'message', 'createdAt', 'updatedAt',
        ]);
        checkParticipants(options, service);

        if (beforeId !== undefined) {
          assert.deepEqual(Reflect.ownKeys(options.where.id), [Op.lt]);
          assert.equal(options.where.id[Op.lt], beforeId);
          return rows.filter(({ id }) => id < beforeId).reverse().slice(0, options.limit);
        }
        if (afterId !== undefined) {
          assert.deepEqual(Reflect.ownKeys(options.where.id), [Op.gt]);
          assert.equal(options.where.id[Op.gt], afterId);
          return rows.filter(({ id }) => id > afterId).slice(0, options.limit);
        }
        return [...rows].reverse().slice(0, options.limit);
      },
    });
    const result = await service.getHistoryPage(1, 2, input);
    assert.deepEqual(Array.from(result.messages), ids);
    assert.equal(result.hasMore, nextCursor !== null);
    assert.equal(result.nextCursor, nextCursor);
  }
});

test('history pages reject invalid options before lookup and invalid receivers before reading history', async () => {
  const lookups = [];
  const service = createService({}, {
    findByPk: async (id) => {
      lookups.push(id);
      return null;
    },
  });
  for (const field of ['beforeId', 'afterId', 'limit']) {
    for (const value of [null, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1, '2', [], true]) {
      await assert.rejects(service.getHistoryPage(1, 2, { [field]: value }), /Invalid history page/);
    }
  }
  for (const input of [{ beforeId: 0 }, { limit: 0 }, { limit: 101 }, { beforeId: 5, afterId: 0 }]) {
    await assert.rejects(service.getHistoryPage(1, 2, input), /Invalid history page/);
  }
  for (const receiverId of [null, 0, -1, 1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1, '2']) {
    await assert.rejects(service.getHistoryPage(1, receiverId, {}), /Invalid receiver/);
  }
  assert.deepEqual(lookups, []);
  await assert.rejects(service.getHistoryPage(1, 2, {}), /User not found/);
  assert.deepEqual(lookups, [2]);
});

test('chat service validates text before creating a message', async () => {
  const service = createService();
  for (const text of [undefined, null, 42, '', '   ', 'a'.repeat(10001)]) {
    await assert.rejects(service.sendMessage(1, 2, text), /Invalid message/);
  }
});

test('chat service saves a trimmed message and returns it with safe participant fields', async () => {
  const message = { id: 5, senderId: 1, receiverId: 2, message: 'Hello' };
  const writes = [];
  const service = createService({
    create: async (values) => {
      writes.push({ ...values });
      return { id: message.id };
    },
    findByPk: async (id, options) => {
      assert.equal(id, message.id);
      checkParticipants(options, service);
      return message;
    },
  });
  assert.equal(await service.sendMessage(1, 2, ' Hello '), message);
  assert.deepEqual(writes, [{ senderId: 1, receiverId: 2, message: 'Hello' }]);
});

test('chat service preserves database errors from recipient lookup, history, creation and reread', async () => {
  const failure = new Error('database unavailable');
  const reject = async () => { throw failure; };
  const services = [
    createService({}, { findByPk: reject }),
    createService({ findAll: reject }),
    createService({ create: reject }),
    createService({ create: async () => ({ id: 5 }), findByPk: reject }),
  ];
  await assert.rejects(services[0].getMessages(1, 2), (error) => error === failure);
  await assert.rejects(services[1].getMessages(1, 2), (error) => error === failure);
  await assert.rejects(services[2].sendMessage(1, 2, 'Hello'), (error) => error === failure);
  await assert.rejects(services[3].sendMessage(1, 2, 'Hello'), (error) => error === failure);
});

class FakeSocket {
  constructor() {
    this.readyState = 1;
    this.events = [];
    this.handlers = new Map();
  }

  send(value) {
    this.events.push(JSON.parse(value));
  }

  on(name, handler) {
    this.handlers.set(name, handler);
  }

  async receive(action) {
    await this.handlers.get('message')(Buffer.from(JSON.stringify(action)));
  }

  close() {
    this.readyState = 3;
    this.handlers.get('close')();
  }
}

test('WebSocket history passes authenticated user ID and returns SET_MESSAGES only to the requesting tab', async () => {
  const messages = [{ id: 5, senderId: 1, receiverId: 2, message: 'Hello' }];
  const calls = [];
  const { connect } = loadConnections({
    chatService: { getMessages: async (...args) => {
      calls.push(args);
      return messages;
    } },
  });
  const sender = new FakeSocket();
  const receiver = new FakeSocket();
  connect(sender, {}, { id: 1, name: 'Anna' });
  connect(receiver, {}, { id: 2, name: 'Boris' });
  sender.events.length = 0;
  receiver.events.length = 0;
  await sender.receive({ type: 'INITIALIZE', payload: { receiverId: '2', senderId: 999 } });
  assert.deepEqual(calls, [[1, 2]]);
  assert.deepEqual(sender.events, [{ type: 'SET_MESSAGES', receiverId: 2, payload: messages }]);
  assert.deepEqual(receiver.events, []);
});

test('WebSocket pages use the authenticated user and correlate each response to the requesting tab', async () => {
  const messages = [{ id: 5, senderId: 1, receiverId: 2, message: 'Hello' }];
  const calls = [];
  const { connect } = loadConnections({
    chatService: {
      getHistoryPage: async (userId, receiverId, options) => {
        calls.push([userId, receiverId, { ...options }]);
        return { messages, hasMore: true, nextCursor: 5 };
      },
    },
  });
  const sockets = [1, 1, 2, 3].map((id) => {
    const socket = new FakeSocket();
    connect(socket, {}, { id, name: `User ${id}` });
    return socket;
  });
  sockets.forEach((socket) => { socket.events.length = 0; });

  await sockets[0].receive({
    type: 'GET_HISTORY_PAGE',
    payload: { requestId: 'history-1', receiverId: 2, senderId: 999, afterId: 0, limit: 1 },
  });
  assert.deepEqual(calls, [[1, 2, { afterId: 0, beforeId: undefined, limit: 1 }]]);
  assert.deepEqual(sockets[0].events, [{
    type: 'HISTORY_PAGE', requestId: 'history-1', receiverId: 2, payload: messages, hasMore: true, nextCursor: 5,
  }]);
  for (const socket of sockets.slice(1)) {
    assert.deepEqual(socket.events, []);
  }
});

test('WebSocket pages correlate service errors and reject invalid identifiers without querying history', async () => {
  const failure = new Error('private database diagnostic');
  const logs = [];
  const calls = [];
  const { connect } = loadConnections({
    chatService: {
      getHistoryPage: async (...args) => {
        calls.push(args);
        throw failure;
      },
    },
  }, logs);
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  socket.events.length = 0;
  for (const requestId of [undefined, '', '  ', 12]) {
    await socket.receive({ type: 'GET_HISTORY_PAGE', payload: { requestId, receiverId: 2 } });
    assert.deepEqual(socket.events.at(-1), {
      type: 'CHAT_ERROR', receiverId: 2, payload: 'Не удалось выполнить запрос чата.',
    });
  }
  for (const receiverId of ['2', 0, -2, 2.5, Number.MAX_SAFE_INTEGER + 1]) {
    await socket.receive({ type: 'GET_HISTORY_PAGE', payload: { requestId: 'history-1', receiverId } });
    assert.deepEqual(socket.events.at(-1), {
      type: 'CHAT_ERROR', receiverId: 0, payload: 'Не удалось выполнить запрос чата.',
    });
  }
  assert.equal(calls.length, 0);

  await socket.receive({ type: 'GET_HISTORY_PAGE', payload: { requestId: 'history-2', receiverId: 2 } });
  assert.deepEqual(socket.events.at(-1), {
    type: 'CHAT_ERROR', requestId: 'history-2', receiverId: 2, payload: 'Не удалось выполнить запрос чата.',
  });
  assert.equal(calls.length, 1);
  assert.equal(logs.at(-1)[1], failure);
});

test('WebSocket messages reach all participant tabs, support an offline receiver and preserve reconnect history', async () => {
  const messages = [];
  const { connect } = loadConnections({
    chatService: {
      sendMessage: async (senderId, receiverId, text) => {
        const message = { id: messages.length + 1, senderId, receiverId, message: text };
        messages.push(message);
        return message;
      },
      getMessages: async () => messages,
    },
  });
  const sockets = [1, 1, 2, 2, 3].map((id) => {
    const socket = new FakeSocket();
    connect(socket, {}, { id, name: `User ${id}` });
    return socket;
  });
  sockets.forEach((socket) => { socket.events.length = 0; });
  await sockets[0].receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hello', senderId: 999 } });
  for (const socket of sockets.slice(0, 4)) {
    assert.deepEqual(socket.events, [{ type: 'ADD_MESSAGE', payload: messages[0] }]);
  }
  assert.deepEqual(sockets[4].events, []);
  assert.equal(messages[0].senderId, 1);
  sockets[2].close();
  sockets[3].close();
  sockets.forEach((socket) => { socket.events.length = 0; });
  await sockets[0].receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Offline' } });
  assert.equal(messages.length, 2);
  for (const socket of sockets.slice(0, 2)) {
    assert.deepEqual(socket.events, [{ type: 'ADD_MESSAGE', payload: messages[1] }]);
  }
  assert.deepEqual(sockets[4].events, []);
  const reconnected = new FakeSocket();
  connect(reconnected, {}, { id: 2, name: 'Boris' });
  reconnected.events.length = 0;
  await reconnected.receive({ type: 'INITIALIZE', payload: { receiverId: 1 } });
  assert.deepEqual(reconnected.events, [{ type: 'SET_MESSAGES', receiverId: 1, payload: messages }]);
});

test('WebSocket service failures retain safe CHAT_ERROR responses and original server diagnostics', async () => {
  const failure = new Error('private database diagnostic');
  const logs = [];
  const reject = async () => { throw failure; };
  const { connect } = loadConnections({
    chatService: { getMessages: reject, sendMessage: reject },
  }, logs);
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  socket.events.length = 0;
  for (const type of ['INITIALIZE', 'ADD_MESSAGE']) {
    await socket.receive({ type, payload: { receiverId: 2, text: 'Hello' } });
    assert.deepEqual(socket.events.at(-1), {
      type: 'CHAT_ERROR', receiverId: 2, payload: 'Не удалось выполнить запрос чата.',
    });
    assert.equal(logs.at(-1)[0], 'Cannot process chat request:');
    assert.equal(logs.at(-1)[1], failure);
  }
  assert.equal(logs.length, 2);
  assert.ok(!JSON.stringify(socket.events).includes(failure.message));
});


test('WebSocket heartbeat pings live sockets, terminates dead ones and stops on close', () => {
  const callbacks = [];
  const cleared = [];
  const { connect } = loadConnections({ chatService: {} }, [], {
    setInterval: (callback, ms) => {
      assert.equal(ms, 30000);
      callbacks.push(callback);
      return callbacks.length;
    },
    clearInterval: (id) => cleared.push(id),
  });
  const socket = new FakeSocket();
  socket.pings = 0;
  socket.ping = () => { socket.pings += 1; };
  socket.terminate = () => { socket.terminated = true; };
  connect(socket, {}, { id: 1, name: 'Anna' });

  callbacks[0]();
  assert.equal(socket.pings, 1);
  socket.handlers.get('pong')();
  callbacks[0]();
  assert.equal(socket.pings, 2);
  assert.equal(socket.terminated, undefined);
  callbacks[0]();
  assert.equal(socket.terminated, true);
  assert.equal(socket.pings, 2);

  socket.close();
  assert.deepEqual(cleared, [1]);
});

test('WebSocket rate limit rejects more than 20 ADD_MESSAGE in 10 seconds and ignores history and initialize', async () => {
  const sent = [];
  const { connect } = loadConnections({
    chatService: {
      getMessages: async () => [],
      getHistoryPage: async () => ({ messages: [], hasMore: false, nextCursor: null }),
      sendMessage: async (...args) => { sent.push(args); return { id: sent.length }; },
    },
  });
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  for (let index = 0; index < 30; index += 1) {
    await socket.receive({ type: 'INITIALIZE', payload: { receiverId: 2 } });
    await socket.receive({ type: 'GET_HISTORY_PAGE', payload: { receiverId: 2, requestId: `h-${index}` } });
  }
  assert.ok(!socket.events.some((event) => event.code === 'TOO_MANY_REQUESTS'));
  for (let index = 0; index < 20; index += 1) {
    await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hi' } });
  }
  assert.equal(sent.length, 20);
  socket.events.length = 0;
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hi' } });
  assert.equal(sent.length, 20);
  assert.equal(socket.events.length, 1);
  assert.equal(socket.events[0].type, 'CHAT_ERROR');
  assert.equal(socket.events[0].code, 'TOO_MANY_REQUESTS');
  socket.events.length = 0;
  await socket.receive({ type: 'GET_HISTORY_PAGE', payload: { receiverId: 2, requestId: 'h-after' } });
  assert.equal(socket.events[0].type, 'HISTORY_PAGE');
});

test('ADD_MESSAGE from an unverified user returns EMAIL_NOT_VERIFIED with the original identifiers and saves nothing', async () => {
  const sent = [];
  const checked = [];
  const { connect } = loadConnections({
    chatService: { sendMessage: async (...args) => { sent.push(args); return {}; } },
    ownUserService: { isEmailVerified: async (id) => { checked.push(id); return false; } },
  });
  const socket = new FakeSocket();
  const receiver = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  connect(receiver, {}, { id: 2, name: 'Boris' });
  socket.events.length = 0;
  receiver.events.length = 0;
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, requestId: 'send-1', text: 'Hello' } });
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hello' } });
  assert.deepEqual(socket.events, [
    {
      type: 'CHAT_ERROR', code: 'EMAIL_NOT_VERIFIED', requestId: 'send-1', receiverId: 2,
      payload: 'Подтвердите email, чтобы отправлять сообщения.',
    },
    {
      type: 'CHAT_ERROR', code: 'EMAIL_NOT_VERIFIED', receiverId: 2,
      payload: 'Подтвердите email, чтобы отправлять сообщения.',
    },
  ]);
  assert.deepEqual(receiver.events, []);
  assert.deepEqual(sent, []);
  assert.deepEqual(checked, [1, 1]);
});

test('unverified users can still read history and verification check failures return a generic CHAT_ERROR', async () => {
  const failure = new Error('private database diagnostic');
  const logs = [];
  let isVerifiedResult = false;
  const { connect } = loadConnections({
    chatService: { getMessages: async () => [] },
    ownUserService: {
      isEmailVerified: async () => {
        if (isVerifiedResult === null) {
          throw failure;
        }
        return isVerifiedResult;
      },
    },
  }, logs);
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  socket.events.length = 0;
  await socket.receive({ type: 'INITIALIZE', payload: { receiverId: 2 } });
  assert.deepEqual(socket.events, [{ type: 'SET_MESSAGES', receiverId: 2, payload: [] }]);
  isVerifiedResult = null;
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hello' } });
  assert.deepEqual(socket.events.at(-1), {
    type: 'CHAT_ERROR', receiverId: 2, payload: 'Не удалось выполнить запрос чата.',
  });
  assert.equal(logs.at(-1)[1], failure);
});

test('rate-limited CHAT_ERROR echoes the receiverId and requestId of the rejected message', async () => {
  const { connect } = loadConnections({
    chatService: { sendMessage: async () => ({ id: 1 }) },
  });
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  for (let index = 0; index < 20; index += 1) {
    await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 2, text: 'Hi' } });
  }
  socket.events.length = 0;
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 5, requestId: 'send-9', text: 'Hi' } });
  await socket.receive({ type: 'ADD_MESSAGE', payload: { receiverId: 'bad', requestId: '  ' } });
  const payload = 'Слишком много запросов. Подождите немного.';
  assert.deepEqual(socket.events, [
    { type: 'CHAT_ERROR', code: 'TOO_MANY_REQUESTS', requestId: 'send-9', receiverId: 5, payload },
    { type: 'CHAT_ERROR', code: 'TOO_MANY_REQUESTS', receiverId: 0, payload },
  ]);
});

test('revoked sessions close only the user sockets opened with an older version and closeUserConnections is exposed', () => {
  const timers = [];
  const chatConnections = loadConnections({}, [], {
    setTimeout: (callback, ms) => { timers.push([callback, ms]); return { unref() {} }; },
  });
  const { connect } = chatConnections;
  const revoke = chatConnections.closeUserConnections;
  const open = (userId, tokenVersion) => {
    const socket = new FakeSocket();
    socket.close = (code, reason) => { socket.closed = [code, reason]; };
    socket.terminate = () => { socket.terminated = true; };
    connect(socket, {}, { id: userId, name: `User ${userId}` }, tokenVersion);
    return socket;
  };
  const stale = open(1, 0);
  const legacy = open(1, undefined);
  const fresh = open(1, 1);
  const other = open(2, 0);
  revoke(1, 1);
  assert.deepEqual(stale.closed, [4001, 'Session revoked']);
  assert.deepEqual(legacy.closed, [4001, 'Session revoked']);
  assert.equal(fresh.closed, undefined);
  assert.equal(other.closed, undefined);
  assert.equal(timers.length, 2);
  assert.equal(timers[0][1], 2000);
  timers[0][0]();
  assert.equal(stale.terminated, true);

  // Account deletion (null version) closes every socket of the user.
  chatConnections.closeUserConnections(1, null);
  assert.deepEqual(fresh.closed, [4001, 'Session revoked']);
  assert.equal(other.closed, undefined);
  assert.equal(typeof chatConnections.closeAll, 'function');
});

test('a socket whose upgrade check straddled a revocation is closed on connect', () => {
  const { connect, closeUserConnections: revoke } = loadConnections();
  const open = (userId, tokenVersion) => {
    const socket = new FakeSocket();
    socket.close = (code, reason) => { socket.closed = [code, reason]; };
    socket.terminate = () => {};
    connect(socket, {}, { id: userId, name: `User ${userId}` }, tokenVersion);
    return socket;
  };
  revoke(1, 3);
  assert.deepEqual(open(1, 2).closed, [4001, 'Session revoked']);
  assert.deepEqual(open(1, null).closed, [4001, 'Session revoked']);
  assert.equal(open(1, 3).closed, undefined);
  assert.equal(open(2, 0).closed, undefined);
  // A lower later revocation never lowers the remembered version.
  revoke(1, 1);
  assert.deepEqual(open(1, 2).closed, [4001, 'Session revoked']);
  // Deletion wins over any version.
  revoke(1, null);
  assert.deepEqual(open(1, 99).closed, [4001, 'Session revoked']);
});

test('closeAll ends every chat socket with 1001 and terminates it after 2000 ms', () => {
  const timers = [];
  const { connect, closeAll } = loadConnections({}, [], {
    setTimeout: (callback, ms) => { timers.push([callback, ms]); return { unref() {} }; },
  });
  const sockets = [1, 1, 2].map((id) => {
    const socket = new FakeSocket();
    socket.close = (code, reason) => { socket.closed = [code, reason]; };
    socket.terminate = () => { socket.terminated = true; };
    connect(socket, {}, { id, name: `User ${id}` });
    return socket;
  });
  closeAll();
  for (const socket of sockets) {
    assert.deepEqual(socket.closed, [1001, 'Server shutting down']);
  }
  assert.deepEqual(timers.map(([, ms]) => ms), [2000, 2000, 2000]);
  timers.forEach(([callback]) => callback());
  assert.ok(sockets.every((socket) => socket.terminated));
});

test('SET_USERS lists every open connection on connect and disconnect', () => {
  const { connect } = loadConnections();
  const first = new FakeSocket();
  const second = new FakeSocket();
  connect(first, {}, { id: 1, name: 'Anna' });
  assert.deepEqual(first.events, [{ type: 'SET_USERS', payload: [{ id: 1, name: 'Anna' }] }]);
  connect(second, {}, { id: 2, name: 'Boris' });
  const both = { type: 'SET_USERS', payload: [{ id: 1, name: 'Anna' }, { id: 2, name: 'Boris' }] };
  assert.deepEqual(first.events.at(-1), both);
  assert.deepEqual(second.events, [both]);
  second.close();
  assert.deepEqual(first.events.at(-1), { type: 'SET_USERS', payload: [{ id: 1, name: 'Anna' }] });
  assert.equal(second.events.length, 1);
});

test('unknown action types get no response and invalid JSON gets a generic CHAT_ERROR', async () => {
  const calls = [];
  const record = (name) => async (...args) => { calls.push([name, ...args]); return []; };
  const { connect } = loadConnections({
    chatService: { getMessages: record('getMessages'), sendMessage: record('sendMessage'), getHistoryPage: record('page') },
    ownUserService: { isEmailVerified: record('isEmailVerified') },
  });
  const socket = new FakeSocket();
  connect(socket, {}, { id: 1, name: 'Anna' });
  socket.events.length = 0;
  for (const type of ['UNKNOWN', 'toString', 'constructor', '__proto__', 'hasOwnProperty', ['ADD_MESSAGE'], ['INITIALIZE'], 5, null, undefined]) {
    await socket.receive({ type, payload: { receiverId: 2, requestId: 'r-1', text: 'Hi' } });
  }
  assert.deepEqual(socket.events, []);
  assert.deepEqual(calls, []);
  await socket.handlers.get('message')(Buffer.from('not json'));
  assert.deepEqual(socket.events, [{ type: 'CHAT_ERROR', receiverId: 0, payload: 'Не удалось выполнить запрос чата.' }]);
});

test('connect remembers revocations for 60 seconds using the current time', () => {
  let now = 1_000_000;
  const { connect, closeUserConnections } = loadConnections({}, [], { Date: { now: () => now } });
  const open = () => {
    const socket = new FakeSocket();
    socket.close = (code, reason) => { socket.closed = [code, reason]; };
    socket.terminate = () => {};
    connect(socket, {}, { id: 1, name: 'Anna' }, 1);
    return socket;
  };
  closeUserConnections(1, 2);
  now += 59_999;
  assert.deepEqual(open().closed, [4001, 'Session revoked']);
  now += 1;
  assert.equal(open().closed, undefined);
});
