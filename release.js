#!/usr/bin/env node
// Sets one version in the root, client and server packages.
// Usage: npm run release 1.2.0
const fs = require('node:fs');
const path = require('node:path');

const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
const PACKAGE_DIRS = ['.', 'client', 'server'];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function withVersion(manifest, version) {
  if ('version' in manifest) {
    return { ...manifest, version };
  }
  // Keep "version" right after "name", where npm puts it.
  const result = {};
  for (const [key, value] of Object.entries(manifest)) {
    result[key] = value;
    if (key === 'name') {
      result.version = version;
    }
  }
  if (!('version' in result)) {
    return { version, ...manifest };
  }
  return result;
}

function updateLock(lock, version) {
  const next = withVersion(lock, version);
  if (next.packages && next.packages['']) {
    next.packages = {
      ...next.packages,
      '': withVersion(next.packages[''], version),
    };
  }
  return next;
}

const [version, ...extra] = process.argv.slice(2);
if (!version || extra.length > 0) {
  fail('Укажите одну версию: npm run release 1.2.0');
}
const normalized = version.replace(/^v/, '');
if (!SEMVER.test(normalized)) {
  fail(`Некорректная версия "${version}". Ожидается формат 1.2.0`);
}

const root = __dirname;
const files = [];
for (const dir of PACKAGE_DIRS) {
  const manifest = path.join(root, dir, 'package.json');
  if (!fs.existsSync(manifest)) {
    fail(`Не найден ${path.relative(root, manifest)}`);
  }
  files.push({ file: manifest, update: withVersion });
  const lock = path.join(root, dir, 'package-lock.json');
  if (fs.existsSync(lock)) {
    files.push({ file: lock, update: updateLock });
  }
}

// Parse everything first so a broken file leaves all files untouched.
const changes = files.map(({ file, update }) => {
  const text = fs.readFileSync(file, 'utf8');
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    fail(`Не удалось прочитать ${path.relative(root, file)}: ${error.message}`);
  }
  const previous = data.version ?? '—';
  const next = `${JSON.stringify(update(data, normalized), null, 2)}\n`;
  return { file, previous, next, changed: next !== text };
});

for (const { file, previous, next, changed } of changes) {
  if (changed) {
    fs.writeFileSync(file, next);
  }
  const status = changed ? `${previous} → ${normalized}` : 'без изменений';
  console.log(`${path.relative(root, file)}: ${status}`);
}
