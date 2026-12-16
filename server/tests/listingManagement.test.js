const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadErrorUtil } = require('./errorUtils.cjs');
const AppError = require('../build/src/utils/appError');
const { Op } = require('sequelize');
const { loadFileChangeSet, PhotoStorage, ImageProcessor } = require('./fileUtils.cjs');
const ListingPhotoService = require('../build/src/service/listingPhotoService');
const RoleService = require('../build/src/service/roleService');
const ListingAccessPolicy = require('../build/src/service/listingAccessPolicy');
const ListingRepository = require('../build/src/repositories/listingRepository');

// Values built inside vm contexts have foreign prototypes, so compare as JSON.
const eq = (actual, expected) =>
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual)), expected);

function load(file, dependencies, logs = []) {
  const filename = path.resolve(__dirname, file);
  const sandbox = {
    module: { exports: {} },
    require(name) {
      if (name === '../utils/asyncHandler') {
        return loadErrorUtil('asyncHandler', sandbox.console);
      }
      if (name === '../utils/appError') {
        return AppError;
      }
      if (name === '../utils/errorDetails') {
        return require('../build/src/utils/errorDetails');
      }
      if (name === '../validation/ids') {
        return require('../build/src/validation/ids');
      }
      if (name === '../validation/pagination') {
        return require('../build/src/validation/pagination');
      }
      if (name === '../validation/listingInput') {
        return require('../build/src/validation/listingInput');
      }
      if (name === './listingFilters') {
        return require('../build/src/service/listingFilters');
      }
      if (name === './fileChangeSet') {
        return loadFileChangeSet(sandbox.console);
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: (...args) => logs.push(args) },
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

const fields = {
  title: 'Комната', body: 'Описание', city: 'Казань', address: 'Улица, 1',
  square: '18', rooms: '2', floor: '3', price: '25000', tagIds: '[1]',
};
const file = { mimetype: 'image/png', size: 10, buffer: Buffer.from('p') };
const photoUrl = (n) => `/images/listings/listing-5/p${n}.webp`;

// Owner is user 7, admin is user 1, stranger is user 2.
function setup(options = {}) {
  const events = [];
  const logs = [];
  const removed = [];
  const written = [];
  const committedAtRemove = [];
  const transaction = { LOCK: { UPDATE: 'UPDATE' } };
  const state = {
    listing: options.deleted ? null : { id: 5, userId: 7, status: 'active' },
    photos: (options.photos ?? [1, 2]).map((n) => ({ id: n, photo: photoUrl(n) })),
    tagBatches: [],
    location: { update: async (v) => events.push(['location', v.city]) },
  };
  if (state.listing) {
    state.listing.update = async (v) => {
      Object.assign(state.listing, v);
      events.push(['update', v]);
    };
    state.listing.destroy = async () => events.push(['destroy']);
  }
  const sequelize = {
    transaction: async (cb) => {
      try {
        const result = await cb(transaction);
        events.push('commit');
        return result;
      } catch (error) {
        events.push('rollback');
        throw error;
      }
    },
  };
  const listing = {
    findByPk: async (id, query) => {
      if (query?.lock) {
        assert.equal(query.transaction, transaction);
        assert.equal(query.lock, 'UPDATE');
      }
      return id === 5 ? state.listing : null;
    },
  };
  const roles = { 1: 'Admin', 2: 'User', 7: 'User' };
  const user = { findByPk: async (id) => ({ Role: { name: roles[id] } }) };
  const like = { destroy: async () => events.push(['destroy likes']) };
  const listingPhoto = {
    findAll: async () => state.photos,
    destroy: async (query) => events.push(['photos destroyed', query.where.id]),
    create: async () => {},
  };
  const listingTags = {
    destroy: async () => events.push(['tags cleared']),
    bulkCreate: async (rows) => state.tagBatches.push(rows),
  };
  const location = {
    findOne: async () => state.location,
    destroy: async () => events.push(['destroy location']),
    create: async () => events.push(['location created']),
  };
  const photoStorage = new PhotoStorage(
    {
      mkdir: async () => {},
      writeFile: async (filePath) => {
        written.push(filePath);
        if (options.writeFails && written.length === options.writeFails) {
          throw new Error('disk full');
        }
      },
      rm: async (filePath) => {
        committedAtRemove.push(events.at(-1) === 'commit');
        removed.push(filePath);
      },
    },
    () => `new-${written.length}`,
  );
  const listingPhotoService = new ListingPhotoService(
    listingPhoto,
    photoStorage,
    new ImageProcessor(() => ({ webp: () => ({ toBuffer: async () => Buffer.from('i') }) })),
  );
  // Every requested tag exists unless the test asks for unknown ones.
  const tags = {
    findAll: async (query) => {
      assert.equal(query.transaction, transaction);
      return options.unknownTags ? [] : query.where.id[Op.in].map((id) => ({ id }));
    },
  };
  const listingRepository = new ListingRepository(listing, location, tags, user, like, listingPhoto);
  const exported = load('../build/src/service/listingManagementService.js', {}, logs);
  const verified = { value: options.verified ?? true };
  const roleService = new RoleService(user, {});
  const service = new exported(
    sequelize, listingRepository, location, listingTags, listingPhoto,
    like, listingPhotoService, photoStorage,
    new ListingAccessPolicy(roleService, { isEmailVerified: async () => verified.value }),
  );
  return { service, roleService, listing, events, logs, removed, written, committedAtRemove, state, verified };
}

const rejectsWith = (promise, status, code) =>
  assert.rejects(promise, (e) => e.status === status && e.code === code);

test('a listing not owned by the actor returns 403 for edit, status and delete, even for an admin editing', async () => {
  const env = setup();
  await rejectsWith(env.service.updateListing(5, 2, fields, [file]), 403, 'FORBIDDEN');
  await rejectsWith(env.service.updateListing(5, 1, fields, [file]), 403, 'FORBIDDEN');
  await rejectsWith(env.service.updateStatus(5, 2, 'archived'), 403, 'FORBIDDEN');
  await rejectsWith(env.service.deleteListing(5, 2), 403, 'FORBIDDEN');
  assert.equal(env.state.listing.status, 'active');
  eq(env.removed, []);
});

test('admin role comes from the database and lets an admin archive and delete other listings', async () => {
  const env = setup();
  eq(await env.service.updateStatus(5, 1, 'archived'), { id: 5, status: 'archived' });
  await env.service.deleteListing(5, 1);
  assert.ok(env.events.some((e) => e[0] === 'destroy'));
  eq(env.removed, ['./public/images/listings/listing-5']);
  assert.equal(await env.roleService.isAdmin(7), false);
  assert.equal(await env.roleService.isAdmin(1), true);
});

test('missing listings return 404 and invalid status returns 400', async () => {
  const env = setup({ deleted: true });
  await rejectsWith(env.service.updateListing(5, 7, fields, [file]), 404, 'LISTING_NOT_FOUND');
  await rejectsWith(env.service.updateStatus(5, 7, 'archived'), 404, 'LISTING_NOT_FOUND');
  await rejectsWith(env.service.deleteListing(5, 7), 404, 'LISTING_NOT_FOUND');
  await rejectsWith(env.service.updateStatus(5, 7, 'deleted'), 400, 'INVALID_LISTING_DATA');
  await rejectsWith(env.service.updateStatus(5, 7, undefined), 400, 'INVALID_LISTING_DATA');
});

test('delete winning the row lock makes a concurrent edit return 404 and rolls back', async () => {
  const env = setup();
  const original = env.state.listing;
  let calls = 0;
  // The edit passes the unlocked pre-check, then the row is gone when it takes the lock.
  env.listing.findByPk = async () => {
    calls += 1;
    return calls === 1 ? original : null;
  };
  await rejectsWith(env.service.updateListing(5, 7, fields, [file]), 404, 'LISTING_NOT_FOUND');
  assert.equal(env.events.at(-1), 'rollback');
  eq(env.removed, []);
});

test('owner reactivation needs a verified email while archiving does not', async () => {
  const env = setup({ verified: false });
  eq(await env.service.updateStatus(5, 7, 'archived'), { id: 5, status: 'archived' });
  await rejectsWith(env.service.updateStatus(5, 7, 'active'), 403, 'EMAIL_NOT_VERIFIED');
  assert.equal(env.state.listing.status, 'archived');
  env.verified.value = true;
  eq(await env.service.updateStatus(5, 7, 'active'), { id: 5, status: 'active' });
  env.verified.value = false;
  eq(await env.service.updateStatus(5, 1, 'active'), { id: 5, status: 'active' });
});

test('editing with an unknown tag id returns 400 and writes nothing', async () => {
  const env = setup({ unknownTags: true });
  await rejectsWith(
    env.service.updateListing(5, 7, { ...fields, tagIds: '[1]' }, [file]),
    400,
    'INVALID_LISTING_DATA',
  );
  eq(env.events, ['rollback']);
  eq(env.written, []);
  eq(env.removed, []);
});

test('photo count after removePhotoIds must stay between 1 and 10', async () => {
  let env = setup();
  await rejectsWith(env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[1,2]' }, []), 400, 'INVALID_LISTING_DATA');
  await rejectsWith(env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[99]' }, [file]), 400, 'INVALID_LISTING_DATA');
  await rejectsWith(env.service.updateListing(5, 7, { ...fields, removePhotoIds: 'oops' }, [file]), 400, 'INVALID_LISTING_DATA');
  await rejectsWith(env.service.updateListing(5, 7, fields, Array(11).fill(file)), 400, 'INVALID_LISTING_DATA');
  eq(env.removed, []);
  env = setup({ photos: [1] });
  assert.ok(await env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[1]' }, [file]));
  env = setup({ photos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
  await rejectsWith(env.service.updateListing(5, 7, fields, [file]), 400, 'INVALID_LISTING_DATA');
  assert.ok(await env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[1]' }, [file]));
});

test('removed photo files are deleted only after commit', async () => {
  const env = setup();
  const result = await env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[1]' }, [file]);
  assert.equal(result.id, 5);
  eq(env.committedAtRemove, [true]);
  eq(env.removed, ['./public/images/listings/listing-5/p1.webp']);
  eq(env.state.tagBatches[0].map(({ tagId }) => tagId), [1]);
});

test('a failed edit rolls back, removes new files and leaves old files untouched', async () => {
  const env = setup({ writeFails: 2 });
  await assert.rejects(
    env.service.updateListing(5, 7, { ...fields, removePhotoIds: '[1]' }, [file, file]),
    /disk full/,
  );
  assert.equal(env.events.at(-1), 'rollback');
  assert.equal(env.written.length, 2);
  eq(env.removed, env.written);
  assert.ok(!env.removed.some((p) => p.includes('/p1.webp')));
});

function controllerSetup(management) {
  const logs = [];
  const exported = load('../build/src/controllers/listingController.js', {}, logs);
  return { controller: new exported({}, {}, management), logs };
}

function response() {
  return {
    locals: { user: { id: 7 } }, statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { this.ended = true; return this; },
  };
}

test('management controller maps ids, expected errors and hides internal failures', async () => {
  const { controller, logs } = controllerSetup({
    updateStatus: async () => { throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Email is not verified'); },
    deleteListing: async () => { throw new Error('secret sql'); },
    updateListing: async (id, user) => ({ id, user }),
  });
  let res = response();
  await controller.deleteListing({ params: { listingId: 'abc' } }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.code, 'LISTING_NOT_FOUND');
  res = response();
  await controller.updateListingStatus({ params: { listingId: '5' }, body: { status: 'active' } }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'EMAIL_NOT_VERIFIED');
  res = response();
  await controller.deleteListing({ params: { listingId: '5' } }, res);
  assert.equal(res.statusCode, 500);
  eq(res.body, { code: 'LISTING_DELETE_FAILED', message: 'Cannot delete listing' });
  assert.equal(logs.length, 1);
  res = response();
  await controller.updateListing({ params: { listingId: '5' }, body: {}, files: [] }, res);
  eq(res.body, { id: 5, user: 7 });
});

test('router applies the verified email check to POST and PATCH but not to status or delete', () => {
  const express = require('express');
  const mw = (name) => Object.assign(() => {}, { mwName: name });
  const controller = new Proxy({}, { get: (_, key) => mw(String(key)) });
  const createListingRouter = load('../build/src/router/listingRouter.js', {
    express,
    '../middlewares/handleUpload': () => mw('upload'),
  });
  const router = createListingRouter({
    listingController: controller,
    verifyAccessToken: mw('auth'),
    requireVerifiedEmail: mw('verified'),
  });
  const calls = [];
  for (const layer of router.stack) {
    for (const method of Object.keys(layer.route.methods)) {
      calls.push([method, layer.route.path, layer.route.stack.filter((l) => l.method === method).map((l) => l.handle.mwName)]);
    }
  }
  const find = (method, p) => calls.find((c) => c[0] === method && c[1] === p)[2];
  eq(find('post', '/'), ['auth', 'verified', 'upload', 'createListing']);
  eq(find('patch', '/:listingId'), ['auth', 'verified', 'upload', 'updateListing']);
  eq(find('patch', '/:listingId/status'), ['auth', 'updateListingStatus']);
  eq(find('delete', '/:listingId'), ['auth', 'deleteListing']);
});

test('public reads filter active listings while reading by id, mine and liked have no status filter', async () => {
  const queries = [];
  const model = {
    findAll: async (q) => { queries.push(q); return []; },
    findAndCountAll: async (q) => { queries.push(q); return { rows: [], count: 0 }; },
    count: async () => 0,
    findByPk: async (id, q) => { queries.push(q); return { id }; },
  };
  const like = { findAll: async (q) => { queries.push(q); return []; } };
  const exported = load('../build/src/service/listingService.js', {
    sequelize: require('sequelize'),
  });
  const service = new exported(new ListingRepository(model, {}, {}, {}, like, {}));
  await service.getFilteredListingsPage({}, {});
  await service.getFreshListings({});
  await service.getTopListingsByLikes();
  assert.equal(queries.length, 3);
  for (const q of queries) {
    assert.equal(q.where.status, 'active');
  }
  queries.length = 0;
  assert.equal((await service.getListingById(5)).id, 5);
  await service.getMine(7, {});
  await service.likedListings(7);
  assert.equal(queries[0].where, undefined);
  eq(queries[1].where, { userId: 7 });
  assert.equal(queries[2].where.userId, 7);
});

test('management and filter handlers answer internal failures with their fallback and log the original error', async () => {
  const failure = new Error('secret sql');
  const reject = async () => { throw failure; };
  for (const [method, code, message, log] of [
    ['updateListing', 'LISTING_UPDATE_FAILED', 'Cannot update listing', 'Cannot update listing:'],
    ['updateListingStatus', 'LISTING_STATUS_UPDATE_FAILED', 'Cannot update listing status', 'Cannot update listing status:'],
  ]) {
    const { controller, logs } = controllerSetup({ updateListing: reject, updateStatus: reject });
    const res = response();
    await controller[method]({ params: { listingId: '5' }, body: {}, files: [] }, res);
    assert.equal(res.statusCode, 500);
    eq(res.body, { code, message });
    assert.ok(!JSON.stringify(res.body).includes('secret'));
    assert.deepEqual(logs, [[log, failure]]);
  }
  const logs = [];
  const exported = load('../build/src/controllers/listingController.js', {}, logs);
  const controller = new exported({ getFilteredListingsPage: reject }, {}, {});
  const res = response();
  await controller.getFilteredListingsPage({ body: {}, query: {} }, res);
  assert.equal(res.statusCode, 500);
  eq(res.body, { code: 'FILTERED_LISTINGS_LOAD_FAILED', message: 'Cannot load filtered listings' });
  assert.ok(!JSON.stringify(res.body).includes('secret'));
  assert.deepEqual(logs, [['Cannot load filtered listings:', failure]]);
});
