'use strict';
const { Pool } = require('pg');
const config = require('../config');

// Owner 6.145 pool safeguards: bounded size (env-tunable), fast connect
// failure, and a queue watchdog that logs saturation (waiting clients are
// the early sign of the historic MCP/hub hang) without logging any data.
const pool = new Pool({ connectionString: config.databaseUrl,
  max: Math.min(30, Math.max(5, Number(process.env.PG_POOL_MAX) || 10)),
  idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000,
  query_timeout: 30000, statement_timeout: 30000,
  idle_in_transaction_session_timeout: 60000 });
let lastSaturationLog = 0;
pool.on('acquire', () => {
  if (pool.waitingCount > 0 && Date.now() - lastSaturationLog > 30000) {
    lastSaturationLog = Date.now();
    console.log(JSON.stringify({ svc: 'pg-pool', event: 'queueing', total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount }));
  }
});

pool.on('error', err => console.error('[pg] idle client error', err.message));

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  // run a function inside a transaction with a dedicated client
  async tx(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  },
};
