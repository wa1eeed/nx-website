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
// A form that meets the NX request form standard of the landing design guide (owner 6.61).
function standardForm(key, extra = {}) {
  return { key, name: 'Demo', lang: 'ar', fields: [
    { key: 'name', type: 'text', label: 'الاسم', required: true, width: 'half' },
    { key: 'phone', type: 'phone', label: 'رقم الجوال', required: true, width: 'half' },
    { key: 'email', type: 'email', label: 'البريد الإلكتروني', required: true },
    { key: 'business', type: 'select', label: 'نوع النشاط', options: [{ value: 'retail', label: 'تجزئة' }, { value: 'other', label: 'آخر' }] }],
  settings: { submit_label: 'اطلب العرض', success_message: 'وصلنا طلبك. سيتواصل معك مختص خلال يوم عمل.', interest: 'عرض توضيحي' }, ...extra };
}
const PRIVACY = 'بياناتك للتواصل بشأن طلبك فقط. [سياسة الخصوصية](/ar/legal/privacy/)';
module.exports = { createDb, dropDb, NAME, standardForm, PRIVACY };
