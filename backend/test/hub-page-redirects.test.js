'use strict';
/* Owner 6.155: optional 301 alternative at archive/delete for every page
 * (landing, site solutions/sectors/services, blog), else 410. The registry
 * row outlives permanent deletion; restoring/publishing clears it. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, owner, editor;
const get = (p) => fetch(base + p, { redirect: 'manual' });

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const users = require('../src/core/users');
  owner = await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  owner = { ...owner, label: 'Owner', type: 'user', roles: ['super_admin'], permissions: new Set(['*']) };
  editor = { id: 0, label: 'Editor', type: 'user', roles: ['marketing_editor'], permissions: new Set(['site.publish']) };
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('landing archive with alternative answers 301; delete without answers 410 and persists', async () => {
  const L = require('../src/modules/landing/service');
  const mk = async (slug) => (await pool.query(
    `INSERT INTO landing_pages(slug, lang, status, internal_name, page_type, doc, first_published_at)
     VALUES ($1,'ar','published',$1,'service','{}'::jsonb, now()) RETURNING id`, [slug])).rows[0].id;
  const a = await mk('gone-with-redirect');
  const arch = await L.archivePage(owner, a, { redirect_to: '/landing/' });
  assert.equal(arch.redirect.status, 301);
  let r = await get('/landing/gone-with-redirect/');
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/landing/');
  // restore clears the registry
  await L.restorePage(owner, a, {});
  r = await get('/landing/gone-with-redirect/');
  assert.equal(r.status, 404, 'draft after restore, no redirect left');

  const b = await mk('gone-forever');
  await pool.query(`UPDATE landing_pages SET status='archived' WHERE id=$1`, [b]);
  const del = await L.deletePage(owner, b, { confirm_slug: 'gone-forever', reason: 'owner removed it' });
  assert.equal(del.redirect.status, 410);
  r = await get('/landing/gone-forever/');
  assert.equal(r.status, 410, 'deleted page keeps answering 410, not 404');
  // external / self / chained targets are refused
  const c = await mk('gone-bad-target');
  await assert.rejects(() => L.archivePage(owner, c, { redirect_to: 'https://evil.example/x' }), /itself|internal|gone/);
  await assert.rejects(() => L.archivePage(owner, c, { redirect_to: '/landing/gone-forever/' }), /gone \(410\)/);
});

test('landing delete succeeds when attribution touchpoints reference the page (owner 6.161)', async () => {
  const L = require('../src/modules/landing/service');
  const id = (await pool.query(
    `INSERT INTO landing_pages(slug, lang, status, internal_name, page_type, doc, first_published_at)
     VALUES ('due-diligence-like','ar','draft','DD','service','{}'::jsonb, now()) RETURNING id`)).rows[0].id;
  const tp = (await pool.query(
    `INSERT INTO attribution_touchpoints(outcome, page_id) VALUES ('attributed', $1) RETURNING id`, [id])).rows[0].id;
  const del = await L.deletePage(owner, id, {
    confirm_slug: 'due-diligence-like', reason: 'better version in services scale', redirect_to: '/ar/services/scale/' });
  assert.equal(del.redirect.status, 301);
  assert.equal(del.redirect.to_path, '/ar/services/scale/');
  const kept = (await pool.query('SELECT page_id FROM attribution_touchpoints WHERE id=$1', [tp])).rows[0];
  assert.equal(kept.page_id, null, 'touchpoint history kept, page link nulled');
  // direct mutation of the append-only evidence stays forbidden
  await assert.rejects(() => pool.query(`UPDATE attribution_touchpoints SET outcome='repeat' WHERE id=$1`, [tp]),
    /append-only|forbidden|mutation/i);
});

test('site page archive/delete override the static file; restore brings it back', async () => {
  const SP = require('../src/modules/site/service');
  const arch = await SP.archivePage(owner, { path: '/ar/sectors/fintech/', redirect_to: '/ar/solutions/commerce/' });
  assert.equal(arch.redirect.status, 301);
  let r = await get('/ar/sectors/fintech/');
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/ar/solutions/commerce/');
  const list = await SP.listPages(owner, {});
  assert.equal(list.pages.find(p => p.path === '/ar/sectors/fintech/').status, 'redirected');

  const del = await SP.deletePage(owner, { path: '/ar/sectors/fintech/', confirm_path: '/ar/sectors/fintech/', reason: 'owner removed it' });
  assert.equal(del.redirect.status, 410);
  r = await get('/ar/sectors/fintech/');
  assert.equal(r.status, 410, 'permanently deleted site page answers 410, static file overridden');
  await assert.rejects(() => SP.deletePage(editor, { path: '/ar/', confirm_path: '/ar/', reason: 'x' }), /owner-only/);

  await SP.restorePage(owner, { path: '/ar/sectors/fintech/' });
  r = await get('/ar/sectors/fintech/');
  assert.equal(r.status, 404, 'registry cleared: falls through to the static file again');
});

test('blog registry endpoints require the blog token; lookup answers the fate', async () => {
  const PR = require('../src/core/page-redirects');
  const { tx } = require('../src/db/pool');
  await tx((db) => PR.record(db, { label: 'blog' }, { fromPath: '/ar/blog/old-post/', toPath: '/ar/blog/', kind: 'blog' }));
  assert.deepEqual(await PR.lookup('/ar/blog/old-post/'), { from_path: '/ar/blog/old-post/', to_path: '/ar/blog/', kind: 'blog' });
  const r = await fetch(`${base}/api/hub/redirects/lookup?path=${encodeURIComponent('/ar/blog/old-post/')}`);
  assert.equal(r.status, 403, 'no blog token, no lookup');
});
