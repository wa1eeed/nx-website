'use strict';
/* Media lifecycle (owner 6.99, migration 045): R2 keeps only displayed or
 * approved files. Unreferenced registered files become orphans, deletion is
 * owner-confirmed with a grace period and a reference re-check, and no test
 * ever touches live R2 (a local fake S3 endpoint stands in). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let pool, ML, server, deletedKeys;
const owner = () => require('../src/core/actor').systemActor('owner-test');
const editor = { type: 'user', id: '9', userId: 9, label: 'editor@nx.test', channel: 'ui', roles: [],
  permissions: new Set(['media.write', 'landing.write']) };
const PUB = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev';

test.before(async () => {
  deletedKeys = [];
  server = http.createServer((req, res) => {
    if (req.method === 'DELETE') { deletedKeys.push(decodeURIComponent(req.url)); res.writeHead(204); return res.end(); }
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>
        <Contents><Key>hub/trial/unregistered-old.mp4</Key><Size>1234</Size><LastModified>2026-12-01T00:00:00.000Z</LastModified></Contents>
        </ListBucketResult>`);
    }
    res.writeHead(200); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.R2_ENDPOINT = `http://127.0.0.1:${server.address().port}`;
  process.env.R2_ACCESS_KEY_ID = 'test-access';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  ML = require('../src/modules/media/lifecycle');
});
test.after(async () => { await pool.end(); await H.dropDb(); server.close(); });

async function asset(url, daysAgo) {
  const { rows } = await pool.query(
    `INSERT INTO media_assets(url, kind, source, created_at) VALUES ($1,'video','test', now() - ($2 || ' days')::interval) RETURNING *`,
    [url, String(daysAgo)]);
  return rows[0];
}

test('refresh orphans unreferenced files and reactivates referenced ones', async () => {
  const used = await asset(`${PUB}/hub/landing/x/used.mp4`, 3);
  const trial = await asset(`${PUB}/hub/landing/x/trial.mp4`, 3);
  await pool.query(`INSERT INTO landing_pages(slug, lang, page_type, internal_name, doc)
    VALUES ('media-lifecycle-test','ar','offer','test', $1)`,
    [JSON.stringify({ sections: [{ props: { video: { src: `${PUB}/hub/landing/x/used.mp4` } } }] })]);
  const s = await ML.refresh({ query: pool.query.bind(pool) }, 'test');
  assert.ok(s.orphaned >= 1);
  const rows = (await pool.query('SELECT id, lifecycle_status FROM media_assets WHERE id = ANY($1)', [[used.id, trial.id]])).rows;
  assert.equal(rows.find(r => r.id === used.id).lifecycle_status, 'active', 'displayed file stays active');
  assert.equal(rows.find(r => r.id === trial.id).lifecycle_status, 'orphaned', 'unapproved trial becomes orphan');
});

test('report lists registered and unregistered orphans with grace state', async () => {
  const fresh = await asset(`${PUB}/hub/landing/x/fresh.mp4`, 0);
  const rep = await ML.report(owner());
  const urls = rep.orphans.map(o => o.url);
  assert.ok(urls.includes(`${PUB}/hub/landing/x/trial.mp4`));
  assert.ok(urls.includes(`${PUB}/hub/trial/unregistered-old.mp4`), 'unregistered R2 object reported');
  assert.ok(!urls.includes(`${PUB}/hub/landing/x/used.mp4`), 'referenced file never reported');
  assert.equal(rep.orphans.find(o => o.id === fresh.id).deletable, false, 'fresh upload inside grace period');
});

test('delete needs owner, confirmation and reason; referenced and fresh files are skipped', async () => {
  const rows = (await pool.query('SELECT id, url FROM media_assets')).rows;
  const idOf = (frag) => rows.find(r => r.url.includes(frag)).id;
  await assert.rejects(ML.deleteOrphans(editor, { confirm: true, reason: 'x', ids: [idOf('trial')] }), /permission|forbidden/i);
  await assert.rejects(ML.deleteOrphans(owner(), { reason: 'x', ids: [idOf('trial')] }), /confirmation/);
  await assert.rejects(ML.deleteOrphans(owner(), { confirm: true, ids: [idOf('trial')] }), /reason/);
  const r = await ML.deleteOrphans(owner(), { confirm: true, reason: 'unapproved trial cleanup',
    ids: [idOf('trial'), idOf('used'), idOf('fresh')], keys: ['hub/trial/unregistered-old.mp4', 'blog/2026/12/keep.mp4'] });
  assert.deepEqual(r.deleted.sort(), [`${PUB}/hub/landing/x/trial.mp4`, `${PUB}/hub/trial/unregistered-old.mp4`].sort());
  assert.ok(r.skipped.some(s => /referenced/.test(s.why)), 'displayed file skipped at delete re-check');
  assert.ok(r.skipped.some(s => /grace/.test(s.why)), 'fresh file skipped inside grace period');
  assert.ok(r.skipped.some(s => /outside the Hub folder/.test(s.why)), 'blog folder never deleted from here');
  assert.equal(deletedKeys.length, 2, 'exactly two R2 objects deleted');
  const trial = (await pool.query('SELECT lifecycle_status, deleted_by FROM media_assets WHERE id=$1', [idOf('trial')])).rows[0];
  assert.equal(trial.lifecycle_status, 'deleted');
  assert.ok(trial.deleted_by);
  const audit = (await pool.query(`SELECT * FROM audit_logs WHERE action='media.delete_orphan'`)).rows;
  assert.equal(audit.length, 2, 'every deletion audited');
});
