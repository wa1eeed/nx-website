'use strict';
/* Documentation stays in step with the code (CONTRIBUTING.md, "Documentation is part of the change"):
 *  - the generated references (routes, MCP tools, data model) match the code and a fresh schema
 *  - every environment variable the code reads is documented in CONFIGURATION.md
 *  - every migration and the package version appear in CHANGELOG.md
 * Refresh with: UPDATE_DOCS=1 npm test -- test/docs-sync.test.js   (or npm run docs against a fresh DB) */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pool;
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
});
test.after(async () => { await pool.end(); await H.dropDb(); });

test('generated references match the code and the schema', async () => {
  const { build, OUT } = require('../scripts/gen-docs');
  const files = await build();
  assert.ok(files['DATA_MODEL.md'], 'data model generated');
  for (const [name, body] of Object.entries(files)) {
    const p = path.join(OUT, name);
    if (process.env.UPDATE_DOCS) fs.writeFileSync(p, body);
    assert.equal(fs.existsSync(p) && fs.readFileSync(p, 'utf8') === body, true, `docs/admin/reference/${name} is out of date: run UPDATE_DOCS=1 npm test -- test/docs-sync.test.js`);
  }
});

test('every environment variable the code reads is documented', () => {
  const files = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') && files.push(path.join(d, e.name))));
  walk(path.join(__dirname, '..', 'src'));
  const vars = new Set();
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) vars.add(m[1]);
    for (const m of s.matchAll(/\benv\.([A-Z][A-Z0-9_]+)/g)) vars.add(m[1]);
  }
  const doc = read('docs/admin/CONFIGURATION.md');
  const missing = [...vars].filter(v => !doc.includes('`' + v + '`'));
  assert.deepEqual(missing, [], 'add these to docs/admin/CONFIGURATION.md');
});

test('CHANGELOG covers the package version and every migration', () => {
  const log = read('CHANGELOG.md'); const pkg = require('../package.json');
  assert.ok(log.includes(`[${pkg.version}]`), `CHANGELOG.md has no entry for ${pkg.version}`);
  const migs = fs.readdirSync(path.join(__dirname, '..', 'src', 'db', 'migrations')).filter(f => f.endsWith('.sql'));
  const missing = migs.filter(m => !log.includes(m.replace(/\.sql$/, '')));
  assert.deepEqual(missing, [], 'mention these migrations in CHANGELOG.md');
});
