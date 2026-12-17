const assert = require('node:assert/strict');
const { test } = require('node:test');
const FileChangeSet = require('../build/src/service/fileChangeSet');
const PhotoStorage = require('../build/src/service/photoStorage');

function changeSet({ failure } = {}) {
  const removed = [];
  const logs = [];
  const files = new FileChangeSet(
    {
      remove: async (path, recursive) => {
        removed.push([path, recursive]);
        if (failure) {
          throw failure;
        }
      },
    },
    { rollback: 'rollback message', commit: 'commit message' },
    { error: (...args) => logs.push(args) },
  );
  return { files, removed, logs };
}

test('FileChangeSet rollback removes only created files and commit only the deferred ones', async () => {
  for (const [method, expected] of [
    [
      'rollback',
      [
        ['new-a', false],
        ['new-dir', true],
      ],
    ],
    [
      'commit',
      [
        ['old-a', false],
        ['old-dir', true],
      ],
    ],
  ]) {
    const { files, removed, logs } = changeSet();
    files.trackCreated('new-a');
    files.removeAfterCommit('old-a');
    files.trackCreated('new-dir', true);
    files.removeAfterCommit('old-dir', true);
    await files[method]();
    assert.deepEqual(removed, expected);
    assert.deepEqual(logs, []);
  }
});

test('FileChangeSet logs every removal failure and never throws', async () => {
  const failure = new Error('EACCES');
  const { files, removed, logs } = changeSet({ failure });
  files.trackCreated('new-a');
  files.trackCreated('new-b');
  files.removeAfterCommit('old-a');
  await files.rollback();
  await files.commit();
  assert.equal(removed.length, 3);
  assert.deepEqual(logs, [
    ['rollback message', failure],
    ['rollback message', failure],
    ['commit message', failure],
  ]);
});

test('FileChangeSet removes a file inside a tracked directory together with that directory', async () => {
  const { files, removed } = changeSet();
  files.trackCreated('images/listing-1', true);
  files.trackCreated('images/listing-1/a.webp');
  files.trackCreated('images/listing-10/b.webp');
  await files.rollback();
  assert.deepEqual(removed, [
    ['images/listing-1', true],
    ['images/listing-10/b.webp', false],
  ]);
});

test('PhotoStorage resolves only URLs of the given listing', () => {
  const storage = new PhotoStorage({});
  assert.equal(
    storage.listingPhotoFilePath(5, '/images/listings/listing-5/a.webp'),
    './public/images/listings/listing-5/a.webp',
  );
  for (const url of [
    null,
    '',
    '/images/listings/listing-5/../listing-6/a.webp',
    '/images/listings/listing-6/a.webp',
    '/images/users/user-5/a.webp',
    '/images/listings/listing-5/nested/a.webp',
    'https://example.invalid/a.webp',
  ]) {
    assert.equal(storage.listingPhotoFilePath(5, url), null, String(url));
  }
});

test('PhotoStorage resolves only WebP URLs of the given user', () => {
  const storage = new PhotoStorage({});
  assert.equal(
    storage.userPhotoFilePath(7, '/images/users/user-7/a.webp'),
    './public/images/users/user-7/a.webp',
  );
  for (const url of [
    null,
    undefined,
    '/images/users/user-7/../user-8/a.webp',
    '/images/users/user-8/a.webp',
    '/images/listings/listing-7/a.webp',
    '/images/users/user-7/nested/a.webp',
    '/images/users/user-7/a.png',
  ]) {
    assert.equal(storage.userPhotoFilePath(7, url), null, String(url));
  }
});

test('PhotoStorage reports each path before writing and forces removal', async () => {
  const events = [];
  const storage = new PhotoStorage(
    {
      mkdir: async (directory) => events.push(['mkdir', directory]),
      writeFile: async (path) => events.push(['write', path]),
      rm: async (path, options) => events.push(['rm', path, options]),
    },
    () => 'id',
  );
  const track = (path) => events.push(['track', path]);
  const listingDirectory = './public/images/listings/listing-5';
  const userDirectory = './public/images/users/user-7';
  assert.deepEqual(
    await storage.writeListingPhoto(5, Buffer.from('i'), track),
    {
      filePath: `${listingDirectory}/id.webp`,
      url: '/images/listings/listing-5/id.webp',
    },
  );
  assert.deepEqual(
    await storage.writeUserPhoto(7, Buffer.from('i'), 'user-7.webp', track),
    {
      filePath: `${userDirectory}/user-7.webp`,
      url: '/images/users/user-7/user-7.webp',
    },
  );
  await storage.remove('a');
  await storage.remove('b', true);
  assert.deepEqual(events, [
    ['mkdir', listingDirectory],
    ['track', `${listingDirectory}/id.webp`],
    ['write', `${listingDirectory}/id.webp`],
    ['track', `${userDirectory}/user-7.webp`],
    ['mkdir', userDirectory],
    ['write', `${userDirectory}/user-7.webp`],
    ['rm', 'a', { recursive: false, force: true }],
    ['rm', 'b', { recursive: true, force: true }],
  ]);
});
