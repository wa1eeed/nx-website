'use strict';
/* Schema migrations (D-06).
 *   1. schema.sql  — shared baseline (settings, products), idempotent, applied every run.
 *   2. migrations/NNN_name.sql — Hub migrations, each applied once, in order, in
 *      its own transaction, recorded in schema_migrations with a checksum.
 * `--drop` (refused in production) wipes the public schema first: dev/test only.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = path.join(__dirname, 'migrations');

async function migrate(pool, { drop = false, log = console.log } = {}) {
  if (drop) {
    if (process.env.NODE_ENV === 'production') throw new Error('--drop is refused in production');
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    log('[migrate] dropped schema public');
  }
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

  const done = new Map((await pool.query('SELECT version, checksum FROM schema_migrations')).rows
    .map(r => [r.version, r.checksum]));
  const files = fs.readdirSync(DIR).filter(f => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort();
  const applied = [];
  for (const f of files) {
    const sql = fs.readFileSync(path.join(DIR, f), 'utf8');
    const sum = crypto.createHash('sha256').update(sql).digest('hex');
    const version = f.replace(/\.sql$/, '');
    if (done.has(version)) {
      if (done.get(version) !== sum) log(`[migrate] WARNING ${version} changed after it was applied (not re-run)`);
      continue;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // one migrator at a time across instances
      await client.query('SELECT pg_advisory_xact_lock(7746001)');
      const again = await client.query('SELECT 1 FROM schema_migrations WHERE version=$1', [version]);
      if (!again.rows[0]) {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(version, checksum) VALUES ($1,$2)', [version, sum]);
        applied.push(version);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`migration ${version} failed: ${e.message}`);
    } finally {
      client.release();
    }
  }
  log(`[migrate] baseline ok; applied ${applied.length ? applied.join(', ') : 'nothing new'}`);
  return applied;
}

module.exports = { migrate };

if (require.main === module) {
  const { pool } = require('./pool');
  migrate(pool, { drop: process.argv.includes('--drop') })
    .then(() => pool.end())
    .catch(e => { console.error('[migrate] failed:', e.message); process.exit(1); });
}
