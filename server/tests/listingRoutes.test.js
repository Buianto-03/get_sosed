const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { Duplex } = require('node:stream');
const vm = require('node:vm');
const express = require('express');

function load(file, dependencies) {
  const filename = path.resolve(__dirname, file);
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
  return sandbox.module.exports;
}

function request(app, method, url) {
  return new Promise((resolve, reject) => {
    let data = '';
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, callback) { data += chunk.toString(); callback(); },
    });
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {};
    const res = new http.ServerResponse(req);
    res.assignSocket(socket);
    res.on('finish', () => {
      const body = data.slice(data.indexOf('\r\n\r\n') + 4);
      resolve({ status: res.statusCode, body: JSON.parse(body) });
    });
    res.on('error', reject);
    app.handle(req, res);
  });
}

test('listing DELETE reaches the controller while listing GET and like DELETE remain available', async () => {
  const noop = (req, res, next) => next();
  const listingController = {
    createListing: noop,
    getFilteredListingsPage: (req, res) => res.json({ page: Number(req.query.page || 1) }),
    getFreshListings: (req, res) => res.json({ limit: Number(req.query.limit || 3) }),
    likedListingsHandler: noop, getTopListingsByLikes: noop, getTagsBySearch: noop,
    getMine: noop, updateListing: noop, updateListingStatus: noop,
    deleteListing: (req, res) => res.json({ deleted: Number(req.params.listingId) }),
    getListingById: (req, res) => res.json({ listingId: req.params.listingId }),
  };
  const likeController = {
    getLikes: noop, setLike: noop,
    deleteLike: (req, res) => res.json({ listingId: Number(req.params.listingId), deleted: true }),
  };
  const listingRouter = load('../build/src/router/listingRouter.js', {
    express,
    '../middlewares/verifyAccessToken': noop,
    '../middlewares/handleUpload': () => noop,
    '../middlewares/requireVerifiedEmail': noop,
    '../controllers/listingController': listingController,
  });
  const likeRouter = load('../build/src/router/likeRouter.js', {
    express,
    '../middlewares/verifyAccessToken': noop,
    '../controllers/likeController': likeController,
  });
  let app;
  const server = { on() {} };
  load('../build/src/app.js', {
    express,
    morgan: () => noop,
    path,
    http: { createServer: (createdApp) => { app = createdApp; return server; } },
    'cookie-parser': () => noop,
    helmet: { default: () => noop },
    './router/healthRouter': noop,
    './router/tokensRouter': noop,
    './router/authRouter': noop,
    './router/listingRouter': listingRouter,
    './router/userRouter': noop,
    './router/likeRouter': likeRouter,
    './configs/csp': { setCspHeader: noop, cspMiddleware: noop }, './utils/accessLog': {},
    './ws/upgrade': noop,
    './ws/wsServer': { on() {} },
    './ws/connection': noop,
  });

  assert.deepEqual(await request(app, 'DELETE', '/api/listings/42'), {
    status: 200, body: { deleted: 42 },
  });
  const notFound = {
    status: 404,
    body: { code: 'API_ROUTE_NOT_FOUND', message: 'API route not found' },
  };
  assert.deepEqual(await request(app, 'GET', '/api/listings'), notFound);
  assert.deepEqual(await request(app, 'POST', '/api/listings/filters'), notFound);
  assert.deepEqual(await request(app, 'GET', '/api/listings/42'), {
    status: 200, body: { listingId: '42' },
  });
  assert.deepEqual(await request(app, 'POST', '/api/listings/filters/page?page=2'), {
    status: 200, body: { page: 2 },
  });
  assert.deepEqual(await request(app, 'GET', '/api/listings/fresh?limit=2'), {
    status: 200, body: { limit: 2 },
  });
  assert.deepEqual(await request(app, 'DELETE', '/api/likes/42'), {
    status: 200, body: { listingId: 42, deleted: true },
  });
  assert.deepEqual(await request(app, 'GET', '/api/unknown'), {
    status: 404,
    body: { code: 'API_ROUTE_NOT_FOUND', message: 'API route not found' },
  });
});
