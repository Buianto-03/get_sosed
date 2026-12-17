const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Sequelize = require('sequelize');
const ListingRepository = require('../build/src/repositories/listingRepository');

function loadModule(file, logger = console) {
  const filename = path.resolve(__dirname, file);
  const localRequire = createRequire(filename);
  const sandbox = {
    module: { exports: {} },
    require: (name) => {
      assert.ok(!name.includes('db/models'), name);
      return localRequire(name);
    },
    console: logger,
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createService(logger = console) {
  const sequelize = new Sequelize('test', 'test', 'test', {
    dialect: 'postgres', logging: false,
  });
  const models = {};
  const modelDirectory = path.resolve(__dirname, '../build/db/models');
  for (const file of fs.readdirSync(modelDirectory)) {
    if (!file.endsWith('.js') || file === 'index.js') {
      continue;
    }
    const model = require(path.join(modelDirectory, file))(sequelize, Sequelize.DataTypes);
    models[model.name] = model;
  }
  for (const model of Object.values(models)) {
    model.associate?.(models);
  }
  const ListingService = loadModule('../build/src/service/listingService.js', logger);
  const service = new ListingService(new ListingRepository(
    models.Listing, models.Location, models.Tags, models.User, models.Like,
    models.ListingPhoto,
  ));
  return { service, sequelize, models, ListingService };
}

test('all listing reads generate SQL with safe author fields and tags, preserving empty results', async () => {
  const { service, sequelize, models } = createService();
  const queries = [];
  // Exercise Sequelize query generation without connecting to a database.
  sequelize.query = async (sql, options) => {
    queries.push(sql);
    return options.plain ? null : [];
  };
  assert.equal(await service.getListingById(1), null);
  assert.equal(models.Listing.associations.photos.as, 'photos');
  assert.equal(models.Like.associations.listing.as, 'listing');
  assert.deepEqual(await service.likedListings(2), []);
  assert.deepEqual(await service.getTopListingsByLikes(), []);
  assert.equal(queries.length, 3);
  assert.match(queries[1], /LEFT OUTER JOIN "Listings" AS "listing"/);
  for (const sql of queries) {
    assert.doesNotMatch(sql, /hashpass/);
    assert.match(sql, /user\.name/);
    assert.doesNotMatch(sql, /user\.email|phoneNumber/);
    assert.match(sql, /tags\.name/);
    assert.match(sql, /LEFT OUTER JOIN "Locations"/);
  }
});

test('top listings use the injected model and preserve the result, fields and ranking query', async () => {
  const { models, ListingService } = createService();
  models.Listing.findAll = async () => {
    assert.fail('The imported listing model must not be queried');
  };
  const rows = [{ id: 42, title: 'Комната', likeCount: '3' }];
  let query;
  const listing = {
    findAll: async (options) => {
      query = options;
      return rows;
    },
  };
  const location = {};
  const tags = {};
  const user = {};
  const listingPhoto = {};
  const isolated = new ListingService(
    new ListingRepository(listing, location, tags, user, {}, listingPhoto),
  );
  assert.equal(await isolated.getTopListingsByLikes(), rows);
  assert.equal(query.limit, 4);
  assert.deepEqual(Array.from(query.attributes.slice(0, -1)), [
    'id', 'title', 'body', 'price', 'floor', 'square', 'rooms',
    'userId', 'status', 'createdAt', 'updatedAt',
  ]);
  const [count, alias] = query.attributes.at(-1);
  assert.equal(alias, 'likeCount');
  assert.match(count.val, /SELECT COUNT\(\*\)/);
  assert.match(count.val, /"Likes"\."listingId" = "Listing"\."id"/);
  assert.equal(query.order[0][0].val, '"likeCount"');
  assert.equal(query.order[0][1], 'DESC');
  assert.deepEqual(Array.from(query.order[1]), ['id', 'DESC']);
  assert.equal(query.include[0].model, user);
  assert.deepEqual(Array.from(query.include[0].attributes), ['id', 'name']);
  assert.equal(query.include[1].model, location);
  assert.equal(query.include[2].model, listingPhoto);
  assert.equal(query.include[2].as, 'photos');
  assert.equal(query.include[3].model, tags);
});

test('photos use one batch query ordered by ID for multiple listings', async () => {
  const { service, sequelize, models } = createService();
  const queries = [];
  sequelize.query = async (sql, options) => {
    queries.push(sql);
    if (options.model === models.Listing) {
      return [1, 2].map((id) => models.Listing.build({ id, user: { id: 7, name: 'Автор' }, location: null }, {
        isNewRecord: false, include: options.include,
      }));
    }
    return [];
  };
  const listings = await service.getFreshListings({ limit: 3 });
  assert.equal(queries.length, 2);
  assert.match(queries[1], /"listingId" IN \(1, 2\)/);
  assert.match(queries[1], /ORDER BY "ListingPhoto"\."id" ASC/);
  assert.deepEqual(listings.map((listing) => listing.toJSON().photos), [[], []]);
  const likedListings = await service.likedListings(2);
  assert.deepEqual(likedListings, []);
  for (const listing of listings) {
    const data = listing.toJSON();
    assert.equal(data.user.name, 'Автор');
    assert.equal(data.location, null);
    assert.equal(Object.hasOwn(data, 'User'), false);
    assert.equal(Object.hasOwn(data, 'Location'), false);
  }
});

test('details return 200, 404 for absent/invalid IDs, and 500 on rejected reads', async () => {
  const service = { getListingById: async (id) => id === 1 ? { id } : null };
  const ListingController = loadModule('../build/src/controllers/listingController.js');
  const controller = new ListingController(service, {}, {});
  const response = () => ({
    code: null, body: null,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  });
  for (const [id, status] of [['1', 200], ['2', 404], ['abc', 404], ['0', 404]]) {
    const res = response();
    await controller.getListingById({ params: { listingId: id } }, res);
    assert.equal(res.code, status);
    if (status === 404) {
      assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'LISTING_NOT_FOUND', message: 'Listing not found' }));
    }
  }
  service.getListingById = async () => { throw new Error('database unavailable'); };
  const res = response();
  const logged = [];
  const originalError = console.error;
  console.error = (...args) => logged.push(args);
  try {
    await controller.getListingById({ params: { listingId: '1' } }, res);
  } finally {
    console.error = originalError;
  }
  assert.equal(res.code, 500);
  assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'LISTING_LOAD_FAILED', message: 'Cannot load listing' }));
  assert.equal(logged.length, 1);
});

test('tag catalog returns stable IDs and only id/name; searching preserves all catalog entries', async () => {
  const { service, sequelize, models } = createService();
  const queries = [];
  sequelize.query = async (sql) => {
    queries.push(sql);
    return [models.Tags.build({ id: 73, name: 'Для некурящих' }, { isNewRecord: false })];
  };
  const first = await service.getTagsLikeStr('');
  const second = await service.getTagsLikeStr('');
  assert.equal(first[0].id, second[0].id);
  assert.match(queries[0], /SELECT "id", "name" FROM "Tags"/);
  assert.match(queries[0], /ORDER BY "Tags"\."id" ASC/);
  assert.doesNotMatch(queries[0], /WHERE/);
  await service.getTagsLikeStr('курящ');
  assert.match(queries.at(-1), /ILIKE '%курящ%'/);
});

test('tag endpoint accepts absent query, rejects structured query and handles service failures', async () => {
  let receivedQuery;
  const ListingController = loadModule('../build/src/controllers/listingController.js');
  const controller = new ListingController({
    getTagsLikeStr: async (query) => {
      receivedQuery = query;
      if (query === 'fail') {
        throw new Error('offline');
      }
      return [];
    },
  }, {}, {});
  for (const [query, expectedStatus] of [
    [{}, 200], [{ query: '  курящ  ' }, 200],
    [{ query: ['a', 'b'] }, 400], [{ query: { name: 'a' } }, 400],
    [{ query: 'fail' }, 500],
  ]) {
    const res = {
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    const originalError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args);
    try {
      await controller.getTagsBySearch({ query }, res);
    } finally {
      console.error = originalError;
    }
    assert.equal(res.code, expectedStatus);
    if (expectedStatus === 400) {
      assert.deepEqual(logged, []);
    }
    if (expectedStatus === 500) {
      assert.equal(logged.length, 1);
      assert.equal(logged[0][0], 'Cannot search tags:');
      assert.equal(logged[0][1].message, 'offline');
    }
    if (expectedStatus === 400) {
      assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'INVALID_TAG_QUERY', message: 'Query must be a string' }));
    }
    if (expectedStatus === 500) {
      assert.equal(JSON.stringify(res.body), JSON.stringify({ code: 'TAGS_SEARCH_FAILED', message: 'Cannot search tags' }));
    }
    if (!query.query) {
      assert.equal(receivedQuery, '');
    }
    if (query.query === '  курящ  ') {
      assert.equal(receivedQuery, 'курящ');
    }
  }
});

test('liked and top listing failures return stable codes without internal details', async () => {
  const ListingController = loadModule('../build/src/controllers/listingController.js');
  const controller = new ListingController({
    likedListings: async () => { throw new Error('secret sql'); },
    getTopListingsByLikes: async () => { throw new Error('secret sql'); },
  }, {}, {});
  const originalError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  try {
    for (const [method, code, message] of [
      ['likedListingsHandler', 'LIKED_LISTINGS_LOAD_FAILED', 'Cannot load liked listings'],
      ['getTopListingsByLikes', 'TOP_LISTINGS_LOAD_FAILED', 'Cannot load top listings'],
    ]) {
      const res = {
        locals: { user: { id: 1 } },
        status(status) { this.code = status; return this; },
        json(body) { this.body = body; return this; },
      };
      await controller[method]({}, res);
      assert.equal(res.code, 500);
      assert.equal(JSON.stringify(res.body), JSON.stringify({ code, message }));
      assert.equal(logged.at(-1)[0], `${message}:`);
      assert.equal(logged.at(-1)[1].message, 'secret sql');
    }
    assert.equal(logged.length, 2);
  } finally {
    console.error = originalError;
  }
});

test('tag seeds include all conditions once and preserve demo listing tag IDs', async () => {
  const tagSeed = require('../db/seeders/20240827092605-Tags');
  const listingTagSeed = require('../db/seeders/20240827101623-ListingTags');
  const tables = { Tags: [], ListingTags: [] };
  const queryInterface = {
    bulkInsert: async (table, rows) => {
      for (const row of rows) {
        tables[table].push({ ...row, id: tables[table].length + 1 });
      }
    },
  };
  await tagSeed.up(queryInterface, Sequelize);
  await listingTagSeed.up(queryInterface, Sequelize);
  const names = tables.Tags.map((tag) => tag.name);
  assert.equal(new Set(names).size, names.length);
  for (const name of [
    'Для некурящих', 'Питомцы разрешены', 'Тихие вечера', 'С рабочим местом',
  ]) {
    assert.ok(names.includes(name));
    const tag = tables.Tags.find((entry) => entry.name === name);
    assert.ok(tables.ListingTags.some((link) => link.tagId === tag.id));
  }
  assert.deepEqual(
    tables.ListingTags.filter((link) => link.listingId === 1)
      .map((link) => tables.Tags.find((tag) => tag.id === link.tagId)?.name),
    ['Двухкомнатная', 'С мебелью', 'Для некурящих', 'Тихие вечера'],
  );
  const links = tables.ListingTags.map((link) => `${link.listingId}:${link.tagId}`);
  assert.equal(new Set(links).size, links.length);
  for (const link of tables.ListingTags) {
    assert.ok(tables.Tags.some((tag) => tag.id === link.tagId));
  }
});
