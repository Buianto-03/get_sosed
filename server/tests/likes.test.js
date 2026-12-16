const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadErrorUtil } = require('./errorUtils.cjs');

function load(file, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = { module: { exports: {} }, console: { error: (...args) => logs.push(args) }, require: (name) => {
    if (name === '../utils/asyncHandler') {
      return loadErrorUtil('asyncHandler', sandbox.console);
    }
    if (name === '../utils/appError') {
      return require('../build/src/utils/appError');
    }
    if (name === '../validation/ids') {
      return require('../build/src/validation/ids');
    }
    assert.fail(`Unexpected require: ${name}`);
  } };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createService({ Like, User, UserProfile, Listing }) {
  const LikeService = load('../build/src/service/likeService.js');
  return new LikeService(Like, User, UserProfile, Listing);
}

function createController(likeService) {
  const LikeController = load('../build/src/controllers/likeController.js');
  return new LikeController(likeService);
}
function response() {
  return { locals: { user: { id: 2 } }, status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; } };
}

test('like reads exclude password hashes in the query and preserve the returned rows', async () => {
  const exported = load('../build/src/service/likeService.js');
  const user = {};
  const userProfile = {};
  const row = {
    id: 9,
    userId: 2,
    listingId: 7,
    User: {
      id: 2,
      name: 'Анна',
      UserProfile: { photo: '/images/users/user-2/photo.webp' },
    },
  };
  let rows = [row];
  const like = {
    findAll: async (query) => {
      assert.equal(query.where.listingId, 7);
      assert.equal(query.include.model, user);
      assert.deepEqual(Array.from(query.include.attributes), ['id', 'name']);
      assert.equal(query.include.include[0].model, userProfile);
      assert.deepEqual(Array.from(query.include.include[0].attributes), ['photo', 'about', 'age']);
      return rows;
    },
  };
  const service = new exported(like, user, userProfile);
  const result = await service.getLikesByListingId(7);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), [{
    id: 9,
    userId: 2,
    listingId: 7,
    User: {
      id: 2,
      name: 'Анна',
      UserProfile: { photo: '/images/users/user-2/photo.webp' },
    },
  }]);
  assert.equal(result, rows);
  rows = [];
  assert.equal((await service.getLikesByListingId(7)).length, 0);
});

test('Sequelize like reads generate SQL without private user columns', async (t) => {
  const db = require('../build/db/models');
  const LikeService = require('../build/src/service/likeService');
  const service = new LikeService(db.Like, db.User, db.UserProfile, db.Listing);
  const queries = [];
  t.mock.method(db.sequelize, 'query', async (sql) => {
    queries.push(sql);
    return [];
  });
  assert.deepEqual(await service.getLikesByListingId(7), []);
  assert.equal(queries.length, 1);
  assert.doesNotMatch(queries[0], /hashpass|email|phoneNumber|roleId/);
  assert.match(queries[0], /"User"\."name"/);
  assert.match(queries[0], /User->UserProfile/);
});

test('POST returns the same like with 201 then 200, without exposing credentials', async () => {
  const row = { id: 9, userId: 2, listingId: 7 };
  let exists = false;
  const Like = {
    async findOrCreate({ where }) {
      assert.equal(where.listingId, 7);
      assert.equal(where.userId, 2);
      const created = !exists;
      exists = true;
      return [{ get: () => row }, created];
    },
    async findByPk(id, options) {
      assert.equal(id, 9);
      assert.deepEqual(Array.from(options.include.attributes), ['id', 'name']);
      assert.deepEqual(Array.from(options.include.include[0].attributes), ['photo', 'about', 'age']);
      return row;
    },
  };
  const Listing = { async findByPk(id) { return { id: Number(id) }; } };
  const service = createService({ Like, User: {}, UserProfile: {}, Listing });
  const controller = createController(service);
  for (const code of [201, 200]) {
    const res = response();
    await controller.setLike({ params: { listingId: '7' } }, res);
    assert.equal(res.code, code);
    assert.deepEqual(res.body, row);
  }
});

test('DELETE scopes to current user and consistently returns listingId/deleted', async () => {
  let exists = true;
  const Like = { async destroy({ where }) {
    assert.equal(where.listingId, 7);
    assert.equal(where.userId, 2);
    const count = exists ? 1 : 0;
    exists = false;
    return count;
  } };
  const service = createService({ Like });
  const controller = createController(service);
  for (const deleted of [true, false]) {
    const res = response();
    await controller.deleteLike({ params: { listingId: '7' } }, res);
    assert.equal(res.code, 200);
    assert.equal(JSON.stringify(res.body), JSON.stringify({ listingId: 7, deleted }));
  }
});

test('failed mutations return 500, never a successful deletion', async () => {
  const controller = createController({
    postLike: async () => { throw new Error('offline'); },
    deleteLike: async () => { throw new Error('offline'); },
  });
  for (const method of ['setLike', 'deleteLike']) {
    const res = response();
    await controller[method]({ params: { listingId: '7' } }, res);
    assert.equal(res.code, 500);
  }
});

test('like failures return route codes, log the original error and never leak error.message', async () => {
  const failure = new Error('secret sql');
  const logs = [];
  const LikeController = load('../build/src/controllers/likeController.js', logs);
  const controller = new LikeController({
    getLikesByListingId: async () => { throw failure; },
    postLike: async () => { throw failure; },
    deleteLike: async () => { throw failure; },
  });
  for (const [method, code, message] of [
    ['getLikes', 'LIKES_LOAD_FAILED', 'Cannot load likes'],
    ['setLike', 'LIKE_CREATE_FAILED', 'Cannot like listing'],
    ['deleteLike', 'LIKE_DELETE_FAILED', 'Cannot remove like'],
  ]) {
    const res = response();
    await controller[method]({ params: { listingId: '7' } }, res);
    assert.equal(res.code, 500);
    assert.equal(JSON.stringify(res.body), JSON.stringify({ code, message }));
    assert.ok(!JSON.stringify(res.body).includes('secret'));
    assert.deepEqual(logs.at(-1), [`${message}:`, failure]);
  }
  assert.equal(logs.length, 3);
});

test('POST like for a missing listing returns 404 LISTING_NOT_FOUND without creating a like', async () => {
  const Like = { async findOrCreate() { assert.fail('Unexpected like creation'); } };
  const Listing = { async findByPk() { return null; } };
  const service = createService({ Like, User: {}, UserProfile: {}, Listing });
  const controller = createController(service);
  const res = response();
  await controller.setLike({ params: { listingId: '99' } }, res);
  assert.equal(res.code, 404);
  assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' }));
});

test('likes with an invalid listing id return 404 LISTING_NOT_FOUND without calling the service', async () => {
  const unexpected = async () => { assert.fail('Unexpected service call'); };
  const logs = [];
  const LikeController = load('../build/src/controllers/likeController.js', logs);
  const controller = new LikeController({
    getLikesByListingId: unexpected,
    postLike: unexpected,
    deleteLike: unexpected,
  });
  for (const method of ['getLikes', 'setLike', 'deleteLike']) {
    for (const listingId of ['abc', '0', '-1', '01', '1.0', '1e3', '0x1', '2147483648']) {
      const res = response();
      await controller[method]({ params: { listingId } }, res);
      assert.equal(res.code, 404, `${method} ${listingId}`);
      assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' }));
    }
  }
  assert.deepEqual(logs, []);
});
