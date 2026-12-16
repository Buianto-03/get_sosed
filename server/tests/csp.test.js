const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const csp = require('../build/src/configs/csp.js');
const accessLog = require('../build/src/utils/accessLog.js');
const snippetPath = path.resolve(__dirname, '../../client/nginx-security-headers.conf');
const referrerPath = path.resolve(__dirname, '../../client/nginx-referrer-policy.conf');
const referrerNonePath = path.resolve(__dirname, '../../client/nginx-referrer-policy-none.conf');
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
  assert.ok(!headers.has('Referrer-Policy'), 'Referrer-Policy lives in its own snippets');
  assert.equal(headers.get('Cross-Origin-Opener-Policy'), 'same-origin');
});

test('nginx includes the snippet in every SPA location and not in proxied ones', () => {
  const conf = fs.readFileSync(nginxPath, 'utf8');
  assert.ok(!/^\s*add_header\s/m.test(conf),'headers must live in the snippet only');
  const blocks = [...conf.matchAll(/location\s+([^{]+?)\s*\{([^}]*)\}/g)];
  const included = blocks
    .filter(([, , body]) => body.includes('/security-headers.conf'))
    .map(([, name]) => name)
    .sort();
  assert.deepEqual(included, ['/', '= /reset-password', '= /verify-email']);
  // Exactly one Referrer-Policy snippet per SPA location.
  for (const [, name, body] of blocks.filter(([, , b]) => b.includes('/security-headers.conf'))) {
    const policies = [...body.matchAll(/include\s+\S*\/(referrer-policy[\w-]*\.conf);/g)].map((m) => m[1]);
    assert.deepEqual(policies, [name === '/' ? 'referrer-policy.conf' : 'referrer-policy-none.conf'], name);
  }
  assert.deepEqual([...readNginxHeaders(referrerPath)], [['Referrer-Policy', 'strict-origin-when-cross-origin']]);
  assert.deepEqual([...readNginxHeaders(referrerNonePath)], [['Referrer-Policy', 'no-referrer']]);
  // The access log must not record the Referer and must redact tokens.
  assert.match(conf, /log_format\s+redacted\b/);
  const format = conf.match(/log_format\s+redacted([^;]*);/)[1];
  assert.ok(!format.includes('$http_referer') && !format.includes('$request '));
  assert.match(conf, /access_log\s+\/var\/log\/nginx\/access\.log\s+redacted;/);
  assert.match(conf, /\[REDACTED\]/);
  const dockerfile = fs.readFileSync(dockerfilePath, 'utf8');
  assert.match(dockerfile, /COPY nginx-referrer-policy\.conf \/etc\/nginx\/snippets\/referrer-policy\.conf/);
  assert.match(dockerfile, /COPY nginx-referrer-policy-none\.conf \/etc\/nginx\/snippets\/referrer-policy-none\.conf/);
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
    './configs/csp': csp, './utils/accessLog': accessLog,
  };
  const filename = path.resolve(__dirname, '../build/src/app.js');
  const sandbox = {
    __dirname: path.dirname(filename), process, module: { exports: {} },
    require(name) { assert.ok(name in dependencies, name); return dependencies[name]; },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  sandbox.module.exports({
    config: { trustProxyHops: 0, isProduction: false },
    routers: {
      health: noop, listings: noop, users: noop, tokens: noop, auth: noop, likes: noop,
    },
    upgrade: noop,
    wsServer: { on: noop },
    chatConnections: { connect: noop },
  });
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
  assert.ok(fallback.includes(csp.cspMiddleware));
  const spaRes = fakeRes();
  csp.cspMiddleware({}, spaRes, () => {});
  assert.equal(spaRes.headers[csp.CSP_HEADER_NAME], csp.CSP_VALUE);
});

test('SPA fallback sends Referrer-Policy: no-referrer only for token pages', () => {
  const { handlers } = loadApp();
  const fallback = handlers.get.find(([route]) => route === '/*');
  const middleware = fallback[1];
  assert.notEqual(middleware, csp.cspMiddleware);
  for (const route of ['/reset-password', '/verify-email']) {
    const res = fakeRes();
    let nextCalled = false;
    middleware({ path: route }, res, () => { nextCalled = true; });
    assert.ok(nextCalled, route);
    assert.deepEqual(res.headers, { 'Referrer-Policy': 'no-referrer' }, route);
  }
  for (const route of ['/', '/listings/1', '/reset-password/x']) {
    const res = fakeRes();
    middleware({ path: route }, res, () => {});
    assert.deepEqual(res.headers, {}, route);
  }
});

test('access log redacts one-time tokens in the URL and the referrer', () => {
  const tokens = {
    'remote-addr': () => '1.2.3.4', 'remote-user': () => undefined,
    method: () => 'GET', 'http-version': () => '1.1', status: () => '200',
    res: () => '10', 'user-agent': () => 'UA', 'response-time': () => '1.5',
    url: (req) => req.url, referrer: (req) => req.referrer,
  };
  const req = {
    url: '/api/tokens/refresh?token=SECRET1&x=1',
    referrer: 'https://a.test/reset-password?x=2&token=SECRET2',
  };
  const line = accessLog.combinedRedacted(tokens, req, {});
  assert.ok(!line.includes('SECRET'), line);
  assert.ok(line.includes('"GET /api/tokens/refresh?token=[REDACTED]&x=1 HTTP/1.1" 200 10'));
  assert.ok(line.includes('"https://a.test/reset-password?x=2&token=[REDACTED]" "UA"'));
  assert.ok(!accessLog.devRedacted(tokens, req, {}).includes('SECRET1'));
  assert.equal(accessLog.redactTokens('/a?mytoken=1&token=2'), '/a?mytoken=1&token=[REDACTED]');
  assert.equal(accessLog.redactTokens(undefined), undefined);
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
