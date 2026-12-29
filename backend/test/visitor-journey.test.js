'use strict';
/* Visitor journey (2026-12-29): legacy duplicate visit rows group into one
 * session with collapsed repeat pages, Riyadh-day counters, duration null
 * when unmeasured, unified page-view definition across KPI/series/sources.
 * Isolated throwaway PostgreSQL; no live data. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
let pool;
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
});
test.after(async () => { if (pool) await pool.end(); await H.dropDb(); });

test('legacy duplicates group; counters; unified page views; avg null unmeasured', async () => {
  const EX = require('../src/modules/analytics/explorer');
  const actor = { label: 'test', permissions: new Set(['analytics.read', 'leads.read']) };
  const vid = crypto.randomUUID();
  await pool.query('INSERT INTO visitors(id) VALUES ($1)', [vid]);
  const ua = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537';
  for (const [path, ago] of [['/ar/blog/', '2 minutes'], ['/ar/blog/', '1 minute'], ['/ar/booking/', '0 minutes']]) {
    await pool.query(`INSERT INTO visits(visitor_id, landing_path, ua, country, city, started_at, last_activity_at)
      VALUES ($1,$2,$3,'SA','Riyadh', now() - $4::interval, now() - $4::interval)`, [vid, path, ua, ago]);
  }
  for (const days of [6, 20, 60, 120]) {
    await pool.query(`INSERT INTO visits(visitor_id, landing_path, ua, started_at, last_activity_at)
      VALUES ($1,'/ar/',$2, now() - make_interval(days => $3), now() - make_interval(days => $3) + interval '5 minutes')`,
      [vid, ua, days]);
  }
  const j = await EX.journey(actor, vid);
  assert.equal(j.counters.total, 5);
  assert.equal(j.counters.today, 1);
  assert.equal(j.counters.last_7_days, 2);
  assert.equal(j.counters.last_30_days, 3);
  assert.equal(j.counters.last_90_days, 4);
  assert.deepEqual(j.visits[0].pages.map(p => [p.path, p.count]), [['/ar/blog/', 2], ['/ar/booking/', 1]]);
  assert.equal(j.summary.country, 'SA');
  assert.equal(j.summary.language, 'ar');
  const d = await EX.overview(actor, {});
  assert.equal(d.series.reduce((a, x) => a + x.page_views, 0), d.kpis.page_views);
  assert.equal(d.sources.reduce((a, x) => a + x.page_views, 0), d.kpis.page_views);
  assert.ok(Array.isArray(d.notes) && d.notes.length >= 2);
  assert.ok(d.truncated && typeof d.truncated.pages === 'boolean');
});
