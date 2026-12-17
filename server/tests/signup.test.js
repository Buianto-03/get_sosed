const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const sequelize = require('sequelize');
const { loadFileChangeSet, PhotoStorage, ImageProcessor } = require('./fileUtils.cjs');
const { UniqueConstraintError } = sequelize;

function loadService(name, dependencies) {
  const sandbox = {
    Buffer,
    module: { exports: {} },
    require: (dependency) => {
      assert.ok(dependency in dependencies, dependency);
      return dependencies[dependency];
    },
  };
  const filename = path.resolve(__dirname, `../build/src/service/${name}.js`);
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  return sandbox.module.exports;
}

function setup(options = {}) {
  const rows = [];
  const files = new Set();
  const events = [];
  const logs = [];
  const hashInputs = [];
  const checkedEmails = [];
  const transaction = { id: 'transaction' };
  const verifications = [];
  let profile;
  let sharpCalls = 0;
  let mkdirCalls = 0;
  const dependencies = {
    sequelize,
    bcrypt: {
      hash: async (password, rounds) => {
        events.push('hash');
        hashInputs.push({ password, rounds });
        return 'secret-hash';
      },
    },
    'fs/promises': {
      mkdir: async (directory, args) => {
        events.push('mkdir');
        assert.equal(directory, './public/images/users/user-8');
        assert.equal(args.recursive, true);
        mkdirCalls += 1;
        if (options.mkdirError) {
          throw options.mkdirError;
        }
      },
      writeFile: async (name, image) => {
        events.push('write');
        assert.equal(image.toString(), 'photo');
        files.add(name);
        if (options.writeError) {
          throw options.writeError;
        }
      },
      rm: async (name, args) => {
        events.push('remove');
        assert.equal(name, './public/images/users/user-8/user-8.webp');
        assert.equal(args.force, true);
        assert.equal(args.recursive, false);
        if (options.cleanupError) {
          throw options.cleanupError;
        }
        files.delete(name);
      },
    },
    sharp: () => {
      events.push('decode');
      sharpCalls += 1;
      return {
        webp: () => ({
          toBuffer: async () => {
            if (options.invalidPhoto) {
              throw new Error('invalid');
            }
            return Buffer.from('photo');
          },
        }),
      };
    },
    '../../db/models': {
      sequelize: {
        transaction: async (callback) => {
          events.push('transaction');
          try {
            const result = await callback(transaction);
            events.push('commit');
            return result;
          } catch (error) {
            rows.length = 0;
            profile = undefined;
            events.push('rollback');
            throw error;
          }
        },
      },
      User: {
        findOne: async ({ where }) => {
          events.push('email');
          checkedEmails.push(where.email);
          return options.duplicate ? { id: 1 } : null;
        },
        create: async (values, query) => {
          assert.equal(query.transaction, transaction);
          events.push('createUser');
          if (options.race) {
            throw new UniqueConstraintError({ message: 'unique' });
          }
          rows.push({ ...values, id: 8, roleId: 2, internalFlag: true });
          return rows[0];
        },
        findByPk: async (id, query) => {
          const { attributes, include } = query;
          assert.equal(id, 8);
          assert.equal(query.transaction, transaction);
          events.push('readUser');
          if (options.readError) {
            throw options.readError;
          }
          assert.ok(Array.isArray(attributes));
          assert.ok(Array.isArray(include[0].attributes));
          assert.equal(include[0].model, models.UserProfile);
          assert.equal(include[1].model, models.Role);
          return {
            get: (args) => {
              assert.equal(args.plain, true);
              return {
                ...Object.fromEntries(attributes.map((field) => [field, rows[0][field]])),
                UserProfile: Object.fromEntries(include[0].attributes.map((field) => [field, profile[field]])),
                Role: { name: 'User' },
              };
            },
          };
        },
      },
      UserProfile: {
        create: async (values, query) => {
          assert.equal(query.transaction, transaction);
          events.push('createProfile');
          if (options.profileError) {
            throw options.profileError;
          }
          profile = { ...values, internalFlag: true };
        },
      },
      Role: {},
    },
  };
  // Models are injected through the constructor, never required.
  const models = dependencies['../../db/models'];
  delete dependencies['../../db/models'];
  const sandbox = {
    Buffer,
    module: { exports: {} },
    require: (name) => {
      if (name === '../utils/appError') {
        return require('../build/src/utils/appError');
      }
      if (name === './fileChangeSet') {
        return loadFileChangeSet(sandbox.console);
      }
      assert.ok(name in dependencies, name);
      return dependencies[name];
    },
    console: { error: (...args) => logs.push(args) },
  };
  const filename = path.resolve(__dirname, '../build/src/service/signupService.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename });
  const ownUserService = new (loadService('ownUserService', {}))(
    models.User, models.UserProfile, models.Role,
  );
  const passwordService = new (loadService('passwordService', {}))(models.User, dependencies.bcrypt, {});
  const emailAuthService = {
    sendVerification: async (user) => {
      events.push('sendVerification');
      verifications.push(user);
      if (options.verificationError) {
        throw options.verificationError;
      }
    },
  };
  const service = new sandbox.module.exports(
    models.sequelize, models.User, models.UserProfile, ownUserService, passwordService, emailAuthService,
    new ImageProcessor(dependencies.sharp), new PhotoStorage(dependencies['fs/promises']),
  );
  return {
    verifications,
    service,
    rows,
    files,
    events,
    logs,
    hashInputs,
    checkedEmails,
    sharpCalls: () => sharpCalls,
    mkdirCalls: () => mkdirCalls,
  };
}
const body = { name: ' Анна ', email: ' anna@example.com ', password: 'password1', consent: 'true' };

test('signup without file/gender creates nullable profile and selects only public response fields', async () => {
  const env = setup();
  const user = await env.service.signup(body);
  assert.equal(user.name, 'Анна');
  assert.equal(user.email, 'anna@example.com');
  assert.equal(user.UserProfile.photo, null);
  assert.equal(user.UserProfile.gender, null);
  assert.equal(user.hashpass, undefined);
  assert.equal(user.internalFlag, undefined);
  assert.equal(user.UserProfile.internalFlag, undefined);
  assert.equal(env.rows[0].hashpass, 'secret-hash');
  assert.equal(user.roleId, 2);
  assert.equal(user.role, 'User');
  assert.equal(user.emailVerifiedAt, null);
  assert.equal(Object.prototype.toString.call(env.rows[0].consentAt), '[object Date]');
  assert.equal(env.sharpCalls(), 0);
  assert.equal(env.mkdirCalls(), 0);
});

test('validates required fields and password digit/length before inserting', async () => {
  for (const invalid of [{ name: '' }, { name: [] }, { email: 'bad' }, { password: undefined },
    { password: 'short1' }, { password: 'no-digits' },
    { gender: 'unexpected' }]) {
    const env = setup();
    await assert.rejects(env.service.signup({ ...body, ...invalid }), (error) =>
      error.status === 400 && error.code === 'INVALID_SIGNUP_DATA' && error.message === 'Invalid signup data');
    assert.equal(env.rows.length, 0);
    assert.deepEqual(env.events, []);
  }
});

test('rejects passwords over 72 bytes even when they are under 72 characters', async () => {
  const password = `${'я'.repeat(40)}1`;
  assert.ok(password.length < 72 && Buffer.byteLength(password) > 72);
  const env = setup();
  for (const tooLong of [password, `${'a'.repeat(72)}1`]) {
    await assert.rejects(env.service.signup({ ...body, password: tooLong }), (error) =>
      error.status === 400 && error.code === 'INVALID_SIGNUP_DATA' && /too long/.test(error.message));
  }
  assert.equal(env.rows.length, 0);
  const ok = `${'я'.repeat(35)}1`;
  assert.ok(Buffer.byteLength(ok) <= 72);
  await env.service.signup({ ...body, password: ok });
});

test('duplicate email and concurrent unique conflict return 409', async () => {
  for (const options of [{ duplicate: true }, { race: true }]) {
    const env = setup(options);
    await assert.rejects(env.service.signup(body), (error) =>
      error.status === 409 && error.code === 'EMAIL_ALREADY_EXISTS' && error.message === 'Email already exists');
    assert.equal(env.rows.length, 0);
  }
});

test('keeps compatibility with multipart photo/gender', async () => {
  const env = setup();
  const user = await env.service.signup({ ...body, gender: 'female' }, { buffer: Buffer.from('photo') });
  assert.equal(user.UserProfile.gender, 'female');
  assert.equal(user.UserProfile.photo, '/images/users/user-8/user-8.webp');
  assert.equal(env.files.size, 1);
});

test('photo, directory, disk, profile and final-read failures never leave a partial account or file', async () => {
  for (const options of [
    { invalidPhoto: true },
    { mkdirError: new Error('mkdir') },
    { writeError: new Error('disk') },
    { profileError: new Error('profile') },
    { readError: new Error('read') },
  ]) {
    const env = setup(options);
    await assert.rejects(env.service.signup(body, { buffer: Buffer.from('photo') }), (error) => {
      if (options.invalidPhoto) {
        return error.status === 400 && error.code === 'INVALID_PHOTO' && error.message === 'Invalid photo';
      }
      return error === (
        options.mkdirError || options.writeError || options.profileError || options.readError
      );
    });
    assert.equal(env.rows.length, 0);
    assert.equal(env.files.size, 0);
  }
});

test('signup normalizes only name and email and keeps preparation before one transaction', async () => {
  const env = setup();
  const password = ' password1 ';
  const user = await env.service.signup(
    { ...body, email: ' Anna@Example.com ', password, gender: '' },
    { buffer: Buffer.from('photo') },
  );
  assert.equal(user.name, 'Анна');
  assert.equal(user.email, 'anna@example.com');
  assert.equal(user.UserProfile.gender, null);
  assert.equal(user.get, undefined);
  assert.deepEqual(env.checkedEmails, ['anna@example.com']);
  assert.deepEqual(env.hashInputs, [{ password, rounds: 10 }]);
  assert.deepEqual(env.events, [
    'email', 'decode', 'hash', 'transaction', 'createUser',
    'mkdir', 'write', 'createProfile', 'readUser', 'commit', 'sendVerification',
  ]);
});

test('duplicate email is rejected before decoding a photo or hashing a password', async () => {
  const env = setup({ duplicate: true, invalidPhoto: true });
  await assert.rejects(
    env.service.signup(body, { buffer: Buffer.from('photo') }),
    (error) => error.status === 409 && error.code === 'EMAIL_ALREADY_EXISTS',
  );
  assert.deepEqual(env.events, ['email']);
});

test('signup removes only its new photo after rollback and preserves other user files', async () => {
  const failure = new Error('profile failed');
  const env = setup({ profileError: failure });
  const otherPhoto = './public/images/users/user-8/other.webp';
  env.files.add(otherPhoto);
  await assert.rejects(
    env.service.signup(body, { buffer: Buffer.from('photo') }),
    (error) => error === failure,
  );
  assert.deepEqual([...env.files], [otherPhoto]);
  assert.deepEqual(env.events.slice(-2), ['rollback', 'remove']);
  assert.deepEqual(env.logs, []);
});

test('signup logs cleanup failures and preserves the original error or unique-conflict response', async () => {
  const failures = [
    new Error('profile failed'),
    new UniqueConstraintError({ message: 'unique' }),
    Object.assign(new Error('fake unique'), { name: 'SequelizeUniqueConstraintError' }),
  ];
  for (const failure of failures) {
    const cleanupError = new Error('cannot remove photo');
    const env = setup({ profileError: failure, cleanupError });
    await assert.rejects(
      env.service.signup(body, { buffer: Buffer.from('photo') }),
      (error) => failure instanceof UniqueConstraintError
        ? error.status === 409 && error.code === 'EMAIL_ALREADY_EXISTS'
        : error === failure,
    );
    assert.deepEqual(env.rows, []);
    assert.deepEqual(env.events.slice(-2), ['rollback', 'remove']);
    assert.deepEqual([...env.files], ['./public/images/users/user-8/user-8.webp']);
    assert.deepEqual(env.logs, [
      ['Cannot remove signup photo after rollback:', cleanupError],
    ]);
  }
});

test('signup requires consent before any validation or database work', async () => {
  for (const consent of [undefined, 'false', true, 'TRUE', ['true']]) {
    const env = setup();
    await assert.rejects(env.service.signup({ ...body, consent }), (error) =>
      error.status === 400 && error.code === 'CONSENT_REQUIRED');
    assert.deepEqual(env.events, []);
    assert.deepEqual(env.verifications, []);
  }
});

test('signup sends the verification letter only after commit and only for new accounts', async () => {
  const env = setup();
  const user = await env.service.signup(body);
  assert.equal(env.verifications.length, 1);
  assert.equal(env.verifications[0], user);
  for (const options of [{ duplicate: true }, { race: true }, { profileError: new Error('profile') }]) {
    const failed = setup(options);
    await assert.rejects(failed.service.signup(body));
    assert.deepEqual(failed.verifications, []);
  }
});

test('verification token or mail failures do not fail signup and are logged', async () => {
  const failure = new Error('smtp unavailable');
  const env = setup({ verificationError: failure });
  const user = await env.service.signup(body);
  assert.equal(user.id, 8);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(env.logs, [['Cannot issue email verification token:', failure]]);
});
