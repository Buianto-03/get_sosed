const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Sequelize = require('sequelize');
const ListingRepository = require('../build/src/repositories/listingRepository');

function load() {
  const filename = path.resolve(__dirname, '../build/src/service/listingService.js');
  const sandbox = {
    module: { exports: {} },
    require: (name) => {
      assert.ok(!name.includes('db/models'), name);
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      if (name === '../validation/pagination') {
        return require('../build/src/validation/pagination');
      }
      if (name === './listingFilters') {
        return require('../build/src/service/listingFilters');
      }
      if (name === '../repositories/listingRepository') {
        return ListingRepository;
      }
      return require(name);
    },
    console,
    Buffer,
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function createService(models) {
  const ListingService = load();
  return new ListingService(new ListingRepository(
    models.Listing, models.Location, models.Tags, models.User, models.Like,
    models.ListingPhoto,
  ));
}

function buildModels(sequelize) {
  const models = {};
  const directory = path.resolve(__dirname, '../build/db/models');
  for (const file of fs.readdirSync(directory)) {
    if (!file.endsWith('.js') || file === 'index.js') {
      continue;
    }
    const model = require(path.join(directory, file))(sequelize, Sequelize.DataTypes);
    models[model.name] = model;
  }
  for (const model of Object.values(models)) {
    model.associate?.(models);
  }
  return models;
}

function cursorOf(payload) {
  return Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload)).toString('base64url');
}

// Fake own-listings table evaluated with the same keyset rule the SQL expresses.
async function withOwnListings(rowsData, run) {
  const sequelize = new Sequelize('test', 'test', 'test', { dialect: 'postgres', logging: false });
  try {
    const models = buildModels(sequelize);
    const service = createService(models);
    const queries = [];
    sequelize.query = async (sql, options) => {
      queries.push(sql);
      if (options.plain) {return { count: rowsData.filter((row) => row.userId === 7).length };}
      if (options.model === models.Listing) {
        const limit = Number(/LIMIT (\d+)/.exec(sql)[1]);
        const cursor = /date_trunc\('milliseconds', "Listing"\."createdAt"\) < '([^']+)'/.exec(sql);
        const tie = /date_trunc\('milliseconds', "Listing"\."createdAt"\) = '([^']+)' AND "Listing"\."id" < (\d+)/.exec(sql);
        const sorted = rowsData
          .filter((row) => row.userId === 7)
          .filter((row) => !cursor || row.createdAt < new Date(cursor[1].replace(' +00:00', 'Z').replace(' ', 'T'))
            || (row.createdAt.getTime() === new Date(tie[1].replace(' +00:00', 'Z').replace(' ', 'T')).getTime() && row.id < Number(tie[2])))
          .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
          .slice(0, limit);
        return sorted.map((row) => models.Listing.build(row, { isNewRecord: false, raw: true, include: options.include }));
      }
      return [];
    };
    return await run(service, queries);
  } finally {
    await sequelize.close();
  }
}

const T = (n) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, n));
const table = [
  { id: 1, userId: 7, createdAt: T(1) },
  { id: 2, userId: 7, createdAt: T(2) },
  { id: 3, userId: 7, createdAt: T(2) },
  { id: 4, userId: 7, createdAt: T(2) },
  { id: 5, userId: 7, createdAt: T(5) },
  { id: 6, userId: 8, createdAt: T(9) },
];

test('own listings first page is scoped to the owner, ordered by truncated createdAt and id, and exposes nextCursor', async () => {
  await withOwnListings(table, async (service, queries) => {
    const result = await service.getMine(7, { limit: '2' });
    assert.deepEqual(result.items.map((item) => item.id), [5, 4]);
    assert.equal(result.total, 5);
    assert.equal(result.limit, 2);
    assert.equal('page' in result, false);
    assert.deepEqual(JSON.parse(Buffer.from(result.nextCursor, 'base64url').toString()), {
      c: '2026-01-01T00:00:00.002Z', i: 4,
    });
    const count = queries.find((sql) => /count\(/i.test(sql));
    const rows = queries.find((sql) => /LIMIT 3/.test(sql));
    assert.match(count, /"Listing"\."userId" = 7/);
    assert.match(rows, /"Listing"\."userId" = 7/);
    assert.doesNotMatch(rows, /OFFSET/);
    assert.match(rows, /LIMIT 3\) AS "Listing"/);
    assert.match(
      rows,
      /ORDER BY date_trunc\('milliseconds', "Listing"\."createdAt"\) DESC, "Listing"\."id" DESC/,
    );
    assert.doesNotMatch(rows, /hashpass/);
  });
});

test('own listings follow the cursor without gaps or duplicates and end with a null cursor', async () => {
  await withOwnListings(table, async (service, queries) => {
    const seen = [];
    let cursor;
    let pages = 0;
    do {
      const page = await service.getMine(7, { limit: 2, ...(cursor ? { cursor } : {}) });
      assert.equal('nextCursor' in page, true);
      seen.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);
    assert.deepEqual(seen, [5, 4, 3, 2, 1]);
    assert.equal(pages, 3);
    const cursored = queries.filter((sql) => /< '2026-01-01/.test(sql));
    assert.equal(cursored.length, 2);
    for (const sql of cursored) {
      assert.match(sql, /"Listing"\."userId" = 7/);
      assert.match(
        sql,
        /date_trunc\('milliseconds', "Listing"\."createdAt"\) < '[^']+' OR \(date_trunc\('milliseconds', "Listing"\."createdAt"\) = '[^']+' AND "Listing"\."id" < \d+\)/,
      );
    }
  });
});

test('equal createdAt across the page boundary is resolved by id', async () => {
  await withOwnListings(table, async (service) => {
    const first = await service.getMine(7, { limit: 3 });
    assert.deepEqual(first.items.map((item) => item.id), [5, 4, 3]);
    const second = await service.getMine(7, { limit: 3, cursor: first.nextCursor });
    assert.deepEqual(second.items.map((item) => item.id), [2, 1]);
    assert.equal(second.nextCursor, null);
  });
});

test('deleting the cursor listing between requests keeps the next page correct', async () => {
  const rows = table.map((row) => ({ ...row }));
  await withOwnListings(rows, async (service) => {
    const first = await service.getMine(7, { limit: 2 });
    assert.deepEqual(first.items.map((item) => item.id), [5, 4]);
    rows.splice(rows.findIndex((row) => row.id === 4), 1);
    const second = await service.getMine(7, { limit: 2, cursor: first.nextCursor });
    assert.deepEqual(second.items.map((item) => item.id), [3, 2]);
    assert.equal(second.total, 4);
  });
});

test('a cursor past the end returns no items and a null cursor', async () => {
  await withOwnListings(table, async (service) => {
    const result = await service.getMine(7, {
      limit: 2, cursor: cursorOf({ c: '2026-01-01T00:00:00.001Z', i: 1 }),
    });
    assert.deepEqual(result.items, []);
    assert.equal(result.nextCursor, null);
    assert.equal(result.total, 5);
  });
});

test('a forged cursor cannot expose another owner and page is ignored', async () => {
  await withOwnListings(table, async (service, queries) => {
    const result = await service.getMine(7, {
      page: '9', limit: 50, cursor: cursorOf({ c: '2027-01-01T00:00:00.000Z', i: 6 }),
    });
    assert.deepEqual(result.items.map((item) => item.id), [5, 4, 3, 2, 1]);
    assert.equal(result.nextCursor, null);
    assert.match(queries.find((sql) => /LIMIT 51/.test(sql)), /"Listing"\."userId" = 7/);
  });
});

test('pagination defaults to 12 rows, accepts the maximum 50 and ignores page', async () => {
  const exported = load();
  const calls = [];
  const service = new exported(new ListingRepository({
    count: async () => 0,
    findAll: async (options) => {
      calls.push(options);
      return [];
    },
  }));
  const defaults = await service.getMine(7, { page: '3' });
  assert.equal(JSON.stringify(defaults), JSON.stringify({ items: [], total: 0, limit: 12, nextCursor: null }));
  assert.equal(calls[0].limit, 13);
  assert.equal(calls[0].offset, undefined);
  await service.getMine(7, { limit: '50' });
  assert.equal(calls[1].limit, 51);
});

test('invalid limit or cursor rejects before accessing the database', async () => {
  const service = createService({});
  const good = { c: '2026-01-01T00:00:00.000Z', i: 3 };
  const invalid = [
    { limit: '0' }, { limit: '51' }, { limit: '1.5' }, { limit: ['12'] }, { limit: '' },
    { limit: '012' }, { limit: '9007199254740992' },
    { cursor: '' }, { cursor: ['abc'] }, { cursor: { c: 1 } }, { cursor: 5 }, { cursor: null },
    { cursor: 'not base64!' }, { cursor: 'a+b/c=' },
    { cursor: cursorOf('not json') }, { cursor: cursorOf('[1,2]') }, { cursor: cursorOf('null') },
    { cursor: cursorOf('"x"') }, { cursor: cursorOf({ c: good.c }) },
    { cursor: cursorOf({ ...good, extra: 1 }) },
    { cursor: cursorOf({ c: 'nope', i: 3 }) }, { cursor: cursorOf({ c: '2026-13-45T00:00:00.000Z', i: 3 }) },
    { cursor: cursorOf({ c: '2026-01-01', i: 3 }) },
    { cursor: cursorOf({ c: '0000-01-01T00:00:00.000Z', i: 1 }) },
    { cursor: cursorOf({ c: '1969-12-31T23:59:59.999Z', i: 1 }) }, { cursor: cursorOf({ c: 1767225600000, i: 3 }) },
    { cursor: cursorOf({ c: good.c, i: 0 }) }, { cursor: cursorOf({ c: good.c, i: -1 }) },
    { cursor: cursorOf({ c: good.c, i: 1.5 }) }, { cursor: cursorOf({ c: good.c, i: '3' }) },
    { cursor: cursorOf({ c: good.c, i: 9007199254740992 }) },
  ];
  for (const params of invalid) {
    await assert.rejects(service.getMine(7, params),
      (error) => error.status === 400 && error.code === 'INVALID_PAGINATION',
      JSON.stringify(params));
  }
});

test('public filtered page applies tag and location matches before its stable row limit', async () => {
  const sequelize = new Sequelize('test', 'test', 'test', { dialect: 'postgres', logging: false });
  try {
    const models = {};
    const directory = path.resolve(__dirname, '../build/db/models');
    for (const file of fs.readdirSync(directory)) {
      if (!file.endsWith('.js') || file === 'index.js') {
        continue;
      }
      const model = require(path.join(directory, file))(sequelize, Sequelize.DataTypes);
      models[model.name] = model;
    }
    for (const model of Object.values(models)) {
      model.associate?.(models);
    }
    const service = createService(models);
    const queries = [];
    sequelize.query = async (sql, options) => {
      queries.push(sql);
      if (options.plain) {
        return { count: 0 };
      }
      return [];
    };
    const result = await service.getFilteredListingsPage({
      tags: [{ id: 4 }, { id: 6 }, { id: 4 }],
      city: 'Belgrade',
    }, { page: '2', limit: '5' });
    assert.equal(JSON.stringify(result), JSON.stringify({ items: [], total: 0, page: 2, limit: 5 }));
    const count = queries.find((sql) => /count\(/i.test(sql));
    const rows = queries.find((sql) => /LIMIT 5 OFFSET 5/.test(sql));
    assert.match(count, /count\(DISTINCT\("Listing"\."id"\)\)/i);
    assert.match(rows, /"createdAt" DESC, "Listing"\."id" DESC/);
    assert.match(rows, /"ListingTags"/);
    assert.match(rows, /HAVING COUNT\(DISTINCT "tagId"\) = 2/);
    assert.match(rows, /FROM "Locations" AS "location"/);
    assert.match(rows, /"location"\."city" = 'Belgrade'/);
    const locationFilterIndex = rows.indexOf('LIMIT 1 ) IS NOT NULL');
    const rowLimitIndex = rows.indexOf('LIMIT 5 OFFSET 5');
    assert.ok(locationFilterIndex >= 0 && locationFilterIndex < rowLimitIndex);
  } finally {
    await sequelize.close();
  }
});

test('fresh listings enforce the three row cap and use one bounded query without a count', async () => {
  const calls = [];
  const exported = load();
  const service = new exported(new ListingRepository({
    findAll: async (options) => { calls.push(options); return []; },
  }));
  assert.deepEqual(await service.getFreshListings(), []);
  assert.equal(calls[0].limit, 3);
  assert.equal(JSON.stringify(calls[0].order), JSON.stringify([['createdAt', 'DESC'], ['id', 'DESC']]));
  await assert.rejects(service.getFreshListings({ limit: 4 }),
    (error) => error.status === 400 && error.code === 'INVALID_PAGINATION');
  await assert.rejects(service.getFreshListings({ limit: ['3'] }),
    (error) => error.status === 400 && error.code === 'INVALID_PAGINATION');
});
