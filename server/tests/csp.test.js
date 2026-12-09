const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const csp = require('../build/src/configs/csp.js');
const snippetPath = path.resolve(__dirname, '../../client/nginx-security-headers.conf');
const nginxPath = path.resolve(__dirname, '../../client/nginx.conf');
const dockerfilePath = path.resolve(__dirname, '../../client/Dockerfile');

function readNginxHeaders(file) {
  const headers = new Map();
  for (const match of fs.readFileSync(file, 'utf8').matchAll(/^\s*add_header\s+(\S+)\s+"(.*)"\s+always;$/gm)) {
    headers.set(match[1], match[2]);
  }
  return headers;
}

test('policy is strict where it matters', () => {
  const value = csp.renderCsp();
  assert.match(value, /^default-src 'self'; /);
  assert.ok(!value.includes("'unsafe-eval'"));
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(value));
  for (const directive of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'"]) {
    assert.ok(value.includes(directive), directive);
  }
  assert.equal(csp.CSP_VALUE, value);
});

test('header name follows CSP_REPORT_ONLY', () => {
  assert.equal(
    csp.CSP_HEADER_NAME,
    csp.CSP_REPORT_ONLY ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy',
  );
});

test('nginx snippet carries the same CSP header name and value as Express', () => {
  const headers = readNginxHeaders(snippetPath);
  const cspHeaders = [...headers.keys()].filter((name) => /^content-security-policy/i.test(name));
  assert.deepEqual(cspHeaders, [csp.CSP_HEADER_NAME]);
  assert.equal(headers.get(csp.CSP_HEADER_NAME), csp.CSP_VALUE);
  assert.equal(headers.get('Strict-Transport-Security'), 'max-age=31536000; includeSubDomains');
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('Cross-Origin-Opener-Policy'), 'same-origin');
});

test('nginx includes the snippet in every SPA location and not in proxied ones', () => {
  const conf = fs.readFileSync(nginxPath, 'utf8');
  assert.ok(!/^\s*add_header\s/m.test(conf),'headers must live in the snippet only');
  const blocks = [...conf.matchAll(/location\s+([^{]+?)\s*\{([^}]*)\}/g)];
  const included = blocks
    .filter(([, , body]) => body.includes('security-headers.conf'))
    .map(([, name]) => name)
    .sort();
  assert.deepEqual(included, ['/', '= /reset-password', '= /verify-email']);
  assert.match(
    fs.readFileSync(dockerfilePath, 'utf8'),
    /COPY nginx-security-headers\.conf \/etc\/nginx\/snippets\/security-headers\.conf/,
  );
});

function loadApp() {
  const noop = () => {};
  const handlers = { use: [], get: [] };
  const staticCalls = [];
  const app = {
    use: (...args) => handlers.use.push(args),
    get: (...args) => handlers.get.push(args),
    set: noop,
  };
  const express = () => app;
  express.static = (dir, options) => {
    staticCalls.push({ dir, options });
    return noop;
  };
  express.urlencoded = express.json = () => noop;
  const dependencies = {
    express, morgan: () => noop, path, http: { createServer: () => ({ on: noop }) },
    'cookie-parser': () => noop, helmet: { default: () => noop },
    './router/tokensRouter': noop, './router/authRouter': noop, './router/listingRouter': noop,
    './router/userRouter': noop, './router/likeRouter': noop, './router/healthRouter': noop,
    './configs/csp': csp,
    './ws/upgrade': noop, './ws/wsServer': { on: noop }, './ws/connection': noop,
  };
  const filename = path.resolve(__dirname, '../build/src/app.js');
  const sandbox = {
    __dirname: path.dirname(filename), process, module: { exports: {} },
    require(name) { assert.ok(name in dependencies, name); return dependencies[name]; },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return { handlers, staticCalls };
}

function fakeRes() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status() { return this; },
    json() { return this; },
    sendStatus() { return this; },
  };
}

test('Express sets the CSP header on dist HTML and the SPA fallback only', () => {
  const { handlers, staticCalls } = loadApp();
  const dist = staticCalls.find(({ dir }) => dir.endsWith(`${path.sep}dist`));
  assert.ok(dist, 'dist static handler');

  const indexRes = fakeRes();
  dist.options.setHeaders(indexRes, '/app/dist/index.html');
  assert.equal(indexRes.headers[csp.CSP_HEADER_NAME], csp.CSP_VALUE);

  const assetRes = fakeRes();
  dist.options.setHeaders(assetRes, '/app/dist/assets/index-abc.js');
  assert.deepEqual(assetRes.headers, {});

  const fallback = handlers.get.find(([route]) => route === '/*');
  assert.ok(fallback, 'SPA fallback');
  const spaRes = fakeRes();
  let nextCalled = false;
  fallback[1]({}, spaRes, () => { nextCalled = true; });
  assert.ok(nextCalled);
  assert.equal(spaRes.headers[csp.CSP_HEADER_NAME], csp.CSP_VALUE);
});

test('API, images and ws routes never get the CSP header', () => {
  const { handlers } = loadApp();
  for (const route of ['/api', '/images', '/ws']) {
    const entries = handlers.use.filter(([r]) => r === route);
    assert.ok(entries.length > 0, route);
    for (const entry of entries) {
      assert.ok(!entry.includes(csp.cspMiddleware), route);
      const res = fakeRes();
      entry[entry.length - 1]({}, res);
      assert.deepEqual(res.headers, {}, route);
    }
  }
  const global = handlers.use.filter((entry) => entry.includes(csp.cspMiddleware));
  assert.equal(global.length, 0, 'CSP middleware must not be global');
});
