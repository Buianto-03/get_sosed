const assert = require('node:assert/strict');
const { test } = require('node:test');
const RoleService = require('../build/src/service/roleService');
const ListingAccessPolicy = require('../build/src/service/listingAccessPolicy');

// Listing owner is user 7, admin is user 1, stranger is user 2.
const listing = { userId: 7 };
const transaction = {};

function setup({ verified = true, roles = { 1: 'Admin' } } = {}) {
  const roleQueries = [];
  const emailQueries = [];
  const role = {};
  const user = {
    findByPk: async (id, options) => {
      assert.deepEqual(options.attributes, ['id']);
      assert.deepEqual(options.include, [
        { model: role, attributes: ['name'] },
      ]);
      roleQueries.push([id, options.transaction]);
      return { Role: { name: roles[id] ?? 'User' } };
    },
  };
  const roleService = new RoleService(user, role);
  const policy = new ListingAccessPolicy(roleService, {
    isEmailVerified: async (id) => {
      emailQueries.push(id);
      return verified;
    },
  });
  return { policy, roleService, roles, roleQueries, emailQueries };
}

const forbidden = (error) =>
  error.status === 403 &&
  error.code === 'FORBIDDEN' &&
  error.message === 'Access denied';

test('only the owner passes assertOwner, not even an admin', () => {
  const { policy, roleQueries } = setup();
  policy.assertOwner(listing, 7);
  for (const actorId of [1, 2]) {
    assert.throws(() => policy.assertOwner(listing, actorId), forbidden);
  }
  assert.throws(() => policy.assertOwner({ userId: null }, 7), forbidden);
  assert.deepEqual(roleQueries, []);
});

test('assertOwnerOrAdmin queries the role only for a non-owner, in the given transaction', async () => {
  const { policy, roleQueries } = setup();
  await policy.assertOwnerOrAdmin(listing, 7, transaction);
  assert.deepEqual(roleQueries, []);
  await policy.assertOwnerOrAdmin(listing, 1, transaction);
  await assert.rejects(
    policy.assertOwnerOrAdmin(listing, 2, transaction),
    forbidden,
  );
  assert.deepEqual(
    roleQueries.map(([id]) => id),
    [1, 2],
  );
  for (const [, used] of roleQueries) {
    assert.equal(used, transaction);
  }
});

test('assertCanSetStatus lets the owner and an admin change status and rejects a stranger', async () => {
  const { policy, emailQueries } = setup();
  for (const status of ['active', 'archived']) {
    await policy.assertCanSetStatus(listing, 7, status, transaction);
    await policy.assertCanSetStatus(listing, 1, status, transaction);
    await assert.rejects(
      policy.assertCanSetStatus(listing, 2, status, transaction),
      forbidden,
    );
  }
  // The email is checked only for an owner who activates.
  assert.deepEqual(emailQueries, [7]);
});

test('an owner without a verified email may archive but not activate', async () => {
  const { policy, roleQueries, emailQueries } = setup({ verified: false });
  await policy.assertCanSetStatus(listing, 7, 'archived', transaction);
  await assert.rejects(
    policy.assertCanSetStatus(listing, 7, 'active', transaction),
    (error) =>
      error.status === 403 &&
      error.code === 'EMAIL_NOT_VERIFIED' &&
      error.message === 'Email is not verified',
  );
  await policy.assertCanSetStatus(listing, 1, 'active', transaction);
  assert.deepEqual(emailQueries, [7]);
  assert.deepEqual(
    roleQueries.map(([id]) => id),
    [1],
  );
});

test('the admin role is read from roleService on every check', async () => {
  const { policy, roleService, roles } = setup();
  assert.equal(await roleService.isAdmin(2), false);
  roles[2] = 'Admin';
  await policy.assertOwnerOrAdmin(listing, 2, transaction);
  delete roles[2];
  await assert.rejects(
    policy.assertOwnerOrAdmin(listing, 2, transaction),
    forbidden,
  );
});
