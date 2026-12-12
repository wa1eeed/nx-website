'use strict';
/* Tap Payments: settings (sealed keys, test/live), hosted payment links, verified webhooks,
 * re-read of the charge from Tap, test mode never confirms, live CAPTURED confirms, return page. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');

let pool, server, base, users, tapServer;
const cookies = {};
const charges = new Map(); // fake Tap
let seq = 0;
async function as(who, method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const owner = (m, p, b) => as('owner', m, p, b);
const TEST_SK = 'sk_test_' + 'a'.repeat(24); const LIVE_SK = 'sk_live_' + 'b'.repeat(24);
function hashFor(c, sk) {
  const s = `x_id${c.id}x_amount${Number(c.amount).toFixed(2)}x_currency${c.currency}x_gateway_reference${c.reference.gateway}x_payment_reference${c.reference.payment}x_status${c.status}x_created${c.transaction.created}`;
  return crypto.createHmac('sha256', sk).update(s).digest('hex');
}
async function webhook(c, sk) {
  return fetch(base + '/api/hub/payments/webhooks/tap', { method: 'POST', headers: { 'content-type': 'application/json', hashstring: hashFor(c, sk) }, body: JSON.stringify(c) });
}
async function deal(email, amount = '1150.00') {
  const c = (await pool.query(`INSERT INTO customers(name, email, phone) VALUES ('عميل تاب', $1, '0551234567') RETURNING id`, [email])).rows[0];
  const o = (await pool.query(`INSERT INTO opportunities(customer_id, title) VALUES ($1,'صفقة') RETURNING id`, [c.id])).rows[0];
  const p = await owner('POST', '/payments', { customer_id: Number(c.id), opportunity_id: Number(o.id), amount, tax_amount: '150.00', method: 'payment_gateway' });
  assert.equal(p.status, 200, JSON.stringify(p.json));
  return p.json;
}

test.before(async () => {
  tapServer = http.createServer((req, res) => {
    let raw = ''; req.on('data', d => { raw += d; }); req.on('end', () => {
      const auth = req.headers.authorization || '';
      if (!/^Bearer sk_(test|live)_/.test(auth)) { res.writeHead(401); return res.end('{"errors":[{"code":"1","description":"auth"}]}'); }
      if (req.method === 'POST' && req.url === '/v2/charges') {
        const b = JSON.parse(raw); const id = `chg_TS${String(++seq).padStart(8, '0')}`;
        const c = { id, live_mode: auth.includes('sk_live_'), status: 'INITIATED', amount: b.amount, currency: b.currency, reference: { gateway: '', payment: `P${seq}`, ...b.reference },
          transaction: { created: String(1765500000000 + seq), url: `https://checkout.tap.test/${id}` }, customer: b.customer, redirect: b.redirect, post: b.post };
        charges.set(id, c); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(c));
      }
      const m = /^\/v2\/charges\/(chg_\w+)$/.exec(req.url);
      if (req.method === 'GET' && m && charges.has(m[1])) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(charges.get(m[1]))); }
      res.writeHead(404); res.end('{}');
    });
  }).listen(0);
  process.env.TAP_API_BASE = `http://127.0.0.1:${tapServer.address().port}/v2`;
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  require('../src/services/mailer').send = async () => ({ ok: true });
  users = require('../src/core/users');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active'`);
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  cookies.owner = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); tapServer.close(); await pool.end(); await H.dropDb(); });

test('Tap settings: keys validated, secrets sealed and never returned, enabling needs keys', async () => {
  let r = await owner('PUT', '/settings/tap', { enabled: true, mode: 'test' });
  assert.equal(r.status, 400, 'cannot enable without keys');
  r = await owner('PUT', '/settings/tap', { test: { public_key: 'pk_live_xxxxxxxxxx', secret_key: TEST_SK } });
  assert.equal(r.status, 400, 'a live key in the test slot is refused');
  r = await owner('PUT', '/settings/tap', { enabled: true, mode: 'test', test: { public_key: 'pk_test_' + 'c'.repeat(24), secret_key: TEST_SK } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.test.secret_key, { set: true, last4: 'aaaa' });
  assert.ok(!JSON.stringify(r.json).includes(TEST_SK), 'secret never returned');
  const stored = (await pool.query(`SELECT value FROM settings WHERE key='tap'`)).rows[0].value;
  assert.ok(!JSON.stringify(stored).includes(TEST_SK), 'secret sealed at rest');
  r = await owner('PUT', '/settings/tap', { mode: 'live' });
  assert.equal(r.status, 400, 'cannot switch to live without live keys');
  r = await owner('GET', '/settings/tap');
  assert.equal(r.json.mode, 'test'); assert.equal(r.json.ready.test, true); assert.equal(r.json.ready.live, false);
  assert.match(r.json.webhook_url, /\/api\/hub\/payments\/webhooks\/tap$/);
});

test('test mode: link issued, verified webhook re-reads Tap, payment NOT confirmed', async () => {
  const pay = await deal('tap-test@corp.example');
  const r = await owner('POST', `/payments/${pay.id}/tap-charge`, {});
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mode, 'test'); assert.match(r.json.payment_url, /^https:\/\/checkout\.tap\.test\//);
  const c = charges.get(r.json.charge_id);
  assert.equal(c.amount, 1150); assert.equal(c.currency, 'SAR'); assert.equal(c.customer.phone.number, '551234567');
  c.status = 'CAPTURED';
  assert.equal((await webhook(c, 'sk_test_' + 'x'.repeat(24))).status, 401, 'wrong signature refused');
  const w = await webhook(c, TEST_SK);
  assert.equal(w.status, 200); assert.equal((await w.json()).outcome, 'test_captured');
  const p = (await pool.query('SELECT status FROM payment_records WHERE id=$1', [pay.id])).rows[0];
  assert.equal(p.status, 'pending', 'a test card never confirms a payment');
  const page = await (await fetch(`${base}/pay/return?tap_id=${c.id}`)).text();
  assert.match(page, /تمت عملية تجريبية/); assert.match(page, /<nav class="bar"/);
});

test('live mode: CAPTURED confirms through the normal rules; mismatched amount and forged body do not', async () => {
  let r = await owner('PUT', '/settings/tap', { mode: 'live', live: { public_key: 'pk_live_' + 'd'.repeat(24), secret_key: LIVE_SK } });
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.mode, 'live');
  const pay = await deal('tap-live@corp.example');
  r = await owner('POST', `/payments/${pay.id}/tap-charge`, {}); assert.equal(r.json.mode, 'live');
  const c = charges.get(r.json.charge_id);
  // forged: body says CAPTURED but Tap still says INITIATED → nothing confirmed
  const forged = { ...c, status: 'CAPTURED' };
  assert.equal((await (await webhook(forged, LIVE_SK)).json()).outcome, 'status_initiated');
  assert.equal((await pool.query('SELECT status FROM payment_records WHERE id=$1', [pay.id])).rows[0].status, 'pending');
  c.status = 'CAPTURED';
  const w = await (await webhook(c, LIVE_SK)).json();
  assert.equal(w.outcome, 'confirmed', JSON.stringify(w));
  const p = (await pool.query('SELECT status, provider, external_reference FROM payment_records WHERE id=$1', [pay.id])).rows[0];
  assert.deepEqual(p, { status: 'confirmed', provider: 'tap', external_reference: c.id });
  const again = await (await webhook(c, LIVE_SK)).json();
  assert.ok(again.duplicate, 'same event processed once');
  // amount mismatch
  const pay2 = await deal('tap-mismatch@corp.example', '500.00');
  r = await owner('POST', `/payments/${pay2.id}/tap-charge`, {});
  const c2 = charges.get(r.json.charge_id); c2.amount = 5; c2.status = 'CAPTURED';
  assert.equal((await (await webhook(c2, LIVE_SK)).json()).outcome, 'amount_mismatch');
  assert.equal((await pool.query('SELECT status FROM payment_records WHERE id=$1', [pay2.id])).rows[0].status, 'pending');
  const page = await (await fetch(`${base}/pay/return?tap_id=${c.id}&lang=en`)).text();
  assert.match(page, /Payment received/);
});
