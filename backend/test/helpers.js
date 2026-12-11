'use strict';
/* Test harness: a throwaway PostgreSQL database per run (real DB, no mocks). */
const { Client } = require('pg');
const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL || 'postgres://nx:nx@localhost/postgres';
const NAME = `nx_hub_test_${process.pid}_${Date.now()}`;
const base = new URL(ADMIN_URL);
base.pathname = `/${NAME}`;
process.env.DATABASE_URL = base.toString();
process.env.NODE_ENV = 'test';
process.env.SITE_URL = 'https://nx.sa';

async function createDb() {
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`CREATE DATABASE ${NAME}`); await c.end();
}
async function dropDb() {
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`); await c.end();
}
module.exports = { createDb, dropDb, NAME };
