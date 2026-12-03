import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
const client = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(process.argv[2] ?? resolve(client, '../server/dist'));
const baselinePath = resolve(client, 'scripts/bundle-budget.json');
const manifest = JSON.parse(readFileSync(resolve(dist, '.vite/manifest.json'), 'utf8'));
const entries = Object.keys(manifest).filter((key) => manifest[key].isEntry);
if (entries.length !== 1) {
  throw new Error('Expected one application entry');
}
function dependencies(key, seen = new Set()) {
  if (seen.has(key)) {
    return seen;
  }
  if (!manifest[key]) {
    throw new Error(`Missing dependency: ${key}`);
  }
  seen.add(key);
  for (const child of manifest[key].imports ?? []) {
    dependencies(child, seen);
  }
  return seen;
}
function measure(keys) {
  const files = [...new Set([...keys].map((key) => manifest[key].file))].filter((file) => file.endsWith('.js'));
  const buffers = files.map((file) => readFileSync(resolve(dist, file)));
  return { bytes: buffers.reduce((sum, data) => sum + data.length, 0), gzip: buffers.reduce((sum, data) => sum + gzipSync(data, { level: 6 }).length, 0), files };
}
const initial = dependencies(entries[0]);
const routes = Object.keys(manifest).filter((key) => manifest[key].isDynamicEntry).sort();
if (!routes.length) {
  throw new Error('No lazy routes');
}
const report = { initial: measure(initial), routes: Object.fromEntries(routes.map((key) => [key, measure(new Set([...initial, ...dependencies(key)]))])) };
writeFileSync(resolve(dist, 'bundle-report.json'), `${JSON.stringify(report, null, 2)}\n`);
if (process.argv.includes('--record')) {
  writeFileSync(baselinePath, `${JSON.stringify({ growth: 0.05, initial: report.initial.gzip, routes: Object.fromEntries(routes.map((key) => [key, report.routes[key].gzip])) }, null, 2)}\n`);
}
const budget = JSON.parse(readFileSync(baselinePath, 'utf8'));
let failed = false;
for (const [name, size, base] of [['initial', report.initial, budget.initial], ...routes.map((key) => [key, report.routes[key], budget.routes[key]])]) {
  const limit = Math.ceil(base * (1 + budget.growth));
  console.log(`${name}: ${size.bytes} bytes; gzip ${size.gzip}; budget ${limit}`);
  if (!Number.isFinite(limit) || size.gzip > limit) {
    failed = true;
  }
}
for (const key of Object.keys(budget.routes)) {
  if (!report.routes[key]) {
    failed = true;
  }
}
if (failed) {
  throw new Error('Bundle budget exceeded or lazy route set changed; review bundle-report.json before updating budgets');
}
