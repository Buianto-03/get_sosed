const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createAppDeps() {
  const noop = () => {};
  return {
    config: { trustProxyHops: 0, isProduction: false },
    routers: {
      health: () => {}, listings: () => {}, users: () => {},
      tokens: () => {}, auth: () => {}, likes: () => {},
    },
    upgrade: () => {},
    wsServer: { on: noop },
    chatConnections: { connect: () => {} },
  };
}

test('unknown API requests return 404 JSON with API_ROUTE_NOT_FOUND', () => {
  const middleware = [];
  const noop = () => {};
  const settings = {};
  const app = {
    use: (...args) => middleware.push(args),
    get: noop,
    set: (key, value) => { settings[key] = value; },
  };
  const serverListeners = [];
  const server = { on: (...args) => serverListeners.push(args) };
  const express = () => app;
  express.static = express.urlencoded = express.json = () => noop;
  const dependencies = {
    express,
    morgan: () => noop,
    path,
    http: { createServer: () => server },
    'cookie-parser': () => noop,
    helmet: { default: () => noop },
    './configs/csp': { setCspHeader: noop, cspMiddleware: noop }, './utils/accessLog': {},
  };
  const filename = path.resolve(__dirname, '../build/src/app.js');
  const sandbox = {
    __dirname: path.dirname(filename),
    process,
    module: { exports: {} },
    require(name) {
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const deps = createAppDeps();
  const wsListeners = [];
  deps.wsServer = { on: (...args) => wsListeners.push(args) };
  assert.equal(sandbox.module.exports(deps), server);
  assert.deepEqual(
    middleware.filter(([route]) => typeof route === 'string' && route.startsWith('/api/')),
    [
      ['/api/health', deps.routers.health],
      ['/api/listings', deps.routers.listings],
      ['/api/users', deps.routers.users],
      ['/api/tokens', deps.routers.tokens],
      ['/api/auth', deps.routers.auth],
      ['/api/likes', deps.routers.likes],
    ],
  );
  assert.deepEqual(serverListeners, [['upgrade', deps.upgrade]]);
  assert.deepEqual(wsListeners, [['connection', deps.chatConnections.connect]]);
  const handler = middleware.find(([route]) => route === '/api')[1];
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  assert.equal(settings['trust proxy'], 0);
  handler({ method: 'GET', url: '/unknown' }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(JSON.stringify(res.body), JSON.stringify({
    code: 'API_ROUTE_NOT_FOUND', message: 'API route not found',
  }));
});

test('global error handler maps body-parser errors and hides internal errors', () => {
  const middleware = [];
  const noop = () => {};
  const app = { use: (...args) => middleware.push(args), get: noop, set: noop };
  const express = () => app;
  express.static = express.urlencoded = express.json = () => noop;
  const dependencies = {
    express, morgan: () => noop, path, http: { createServer: () => ({ on: noop }) },
    'cookie-parser': () => noop, helmet: { default: () => noop },
    './configs/csp': { setCspHeader: noop, cspMiddleware: noop }, './utils/accessLog': {},
  };
  const filename = path.resolve(__dirname, '../build/src/app.js');
  const sandbox = {
    __dirname: path.dirname(filename), process, module: { exports: {} }, console: { error: noop },
    require(name) { assert.ok(name in dependencies, name); return dependencies[name]; },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  sandbox.module.exports(createAppDeps());
  const handler = middleware[middleware.length - 1][0];
  const run = (error) => {
    const res = {
      headersSent: false,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; },
    };
    handler(error, {}, res, noop);
    return res;
  };
  let res = run({ type: 'entity.too.large' });
  assert.equal(res.statusCode, 413);
  assert.equal(res.body.code, 'PAYLOAD_TOO_LARGE');
  res = run({ type: 'entity.parse.failed' });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.code, 'INVALID_JSON');
  res = run(new Error('secret stack detail'));
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
});
