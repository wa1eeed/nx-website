'use strict';
/* Invoices & accounting (owner 6.109): deal value -> invoice -> instalments.
 * Each confirmed instalment earns the affiliate commission on its collected
 * net; the generic signed payment-event intake creates + confirms against an
 * invoice for future paid pages; refunds/void reverse through the journal. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

let pool, server, base, users;
const cookies = {};
process.env.PAYMENT_WEBHOOK_SECRET_GATEWAYX = 'test-webhook-secret';

async function as(who, method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const owner = (m, p, b) => as('owner', m, p, b);
async function login(who, email, pw) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  cookies[who] = r.headers.get('set-cookie').split(';')[0];
}
async function webhook(ev) {
  const raw = JSON.stringify(ev);
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', 'test-webhook-secret').update(`${t}.${raw}`).digest('hex');
  const r = await fetch(`${base}/api/hub/payments/webhooks/gatewayx`, { method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nx-signature': `t=${t},v1=${sig}` }, body: raw });
  return { status: r.status, json: await r.json().catch(() => null) };
}

let deal, invoice, affProfile;
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  require('../src/services/mailer').send = async () => ({ ok: true });
  const app = require('../src/app');
  users = require('../src/core/users');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active' WHERE email='owner@nx.test'`);
  await login('owner', 'owner@nx.test', 'owner-pass-123');

  // affiliate + referral on a converted lead's opportunity
  const u = await users.createUser({ email: 'aff@nx.test', full_name: 'Aff', password: 'aff-pass-1234', roles: ['affiliate'] });
  await pool.query(`UPDATE users SET status='active', email_verified_at=now() WHERE id=$1`, [u.id]);
  const prof = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ('Aff','active',$1) RETURNING id`, [u.id])).rows[0];
  affProfile = Number(prof.id);
  const code = (await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,'NX-INV1') RETURNING id`, [prof.id])).rows[0];
  const vid = crypto.randomUUID();
  await pool.query('INSERT INTO visitors(id) VALUES ($1)', [vid]);
  const pol = (await pool.query('SELECT id, version, window_days FROM attribution_policies WHERE is_current')).rows[0];
  const at = (await pool.query(`INSERT INTO affiliate_attributions(visitor_id, profile_id, code_id, code_used, policy_id, policy_version, window_days, expires_at)
    VALUES ($1,$2,$3,'NX-INV1',$4,$5,$6, now() + interval '30 days') RETURNING id`, [vid, prof.id, code.id, pol.id, pol.version, pol.window_days])).rows[0];
  const lead = (await pool.query(`INSERT INTO hub_leads(ref_code, source, status, name, email) VALUES ('NX-L-INV1','manual','converted','Buyer','buyer@corp.example') RETURNING id`)).rows[0];
  const cust = (await pool.query(`INSERT INTO customers(name, company_name, email) VALUES ('Buyer','Buyer Co','buyer@corp.example') RETURNING id`)).rows[0];
  const opp = (await pool.query(`INSERT INTO opportunities(customer_id, lead_id, title, status) VALUES ($1,$2,'Deal','open') RETURNING id`, [cust.id, lead.id])).rows[0];
  await pool.query(`INSERT INTO referrals(profile_id, attribution_id, lead_id, customer_id, opportunity_id, policy_version, status)
    VALUES ($1,$2,$3,$4,$5,$6,'in_progress')`, [prof.id, at.id, lead.id, cust.id, opp.id, pol.version]);
  deal = { customer: Number(cust.id), opportunity: Number(opp.id), lead: Number(lead.id) };

  // 10% commission rule, active
  const rule = await owner('POST', '/commission-rules', { name: 'Standard 10%', kind: 'percentage', rate: '10', holding_days: 0, approval: 'manual' });
  assert.equal(rule.status, 200, JSON.stringify(rule.json));
  assert.equal((await owner('POST', `/commission-rules/${rule.json.id}/status`, { status: 'active' })).status, 200);
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('invoice: deal value + VAT, journal entry, opportunity value set', async () => {
  const r = await owner('POST', '/invoices', { customer_id: deal.customer, opportunity_id: deal.opportunity, lead_id: deal.lead,
    number: 'INV-2026-001', subtotal: '10000.00', vat_rate: 15, issued_at: '2026-12-19' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  invoice = r.json;
  assert.equal(invoice.total, '11500.00'); assert.equal(invoice.vat_amount, '1500.00');
  assert.equal(invoice.status, 'issued'); assert.equal(invoice.outstanding, '11500.00');
  assert.equal(invoice.affiliate_name, 'Aff');
  const opp = (await pool.query('SELECT value FROM opportunities WHERE id=$1', [deal.opportunity])).rows[0];
  assert.equal(opp.value, '11500.00');
  const entries = (await owner('GET', `/accounting-entries?invoice=${invoice.id}`)).json.items;
  assert.equal(entries.length, 2);   // net revenue + VAT payable split (6.126)
  assert.equal(entries.find(e => e.entry_type === 'invoice_issued').amount, '10000.00');
  assert.equal(entries.find(e => e.entry_type === 'vat_output').amount, '1500.00');
  // duplicate number rejected
  assert.equal((await owner('POST', '/invoices', { customer_id: deal.customer, number: 'INV-2026-001', subtotal: '10' })).status, 409);
});

test('instalment: confirmed collection earns commission on net, invoice partially paid', async () => {
  const r = await owner('POST', `/invoices/${invoice.id}/payments`, { amount: '5750.00', paid_at: '2026-12-19',
    method: 'bank_transfer', external_reference: 'TRX-1', confirm: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.confirmed, true);
  assert.equal(r.json.payment.tax_amount, '750.00'); assert.equal(r.json.payment.eligible_net_amount, '5000.00');
  assert.equal(r.json.invoice.status, 'partially_paid'); assert.equal(r.json.invoice.collected, '5750.00');
  assert.equal(r.json.invoice.commissions.length, 1);
  assert.equal(r.json.invoice.commissions[0].amount, '500.00');
  assert.equal(r.json.invoice.commissions[0].invoice_number, 'INV-2026-001');
  const types = r.json.invoice.accounting_entries.map(e => e.entry_type);
  assert.deepEqual(types, ['invoice_issued', 'vat_output', 'commission_earned', 'payment_received']);   // VAT split out of revenue (6.126)
  const ref = (await pool.query('SELECT status FROM referrals WHERE opportunity_id=$1', [deal.opportunity])).rows[0];
  assert.equal(ref.status, 'successful');
});

test('generic payment event: creates + confirms against invoice, replay-safe, overpayment rejected', async () => {
  const ev = { id: 'evt-1', type: 'payment.confirmed', data: { invoice_ref: 'INV-2026-001', external_reference: 'GW-1', amount: '5750.00', paid_at: '2026-12-19' } };
  const r = await webhook(ev);
  assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.created, true);
  const replay = await webhook(ev);
  assert.equal(replay.json.duplicate, true);
  const inv = (await owner('GET', `/invoices/${invoice.id}`)).json;
  assert.equal(inv.status, 'paid'); assert.equal(inv.collected, '11500.00'); assert.equal(inv.outstanding, '0.00');
  assert.equal(inv.commissions.length, 2);
  assert.equal(inv.commissions.reduce((s, c) => s + Number(c.amount), 0), 1000);
  // nothing left to collect
  assert.equal((await owner('POST', `/invoices/${invoice.id}/payments`, { amount: '1.00', confirm: true })).status, 422);
  // unsigned event refused
  const bad = await fetch(`${base}/api/hub/payments/webhooks/gatewayx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ev) });
  assert.equal(bad.status, 401);
});

test('refund reverses commission and reopens the invoice; statements show invoiced/collected', async () => {
  const inv = (await owner('GET', `/invoices/${invoice.id}`)).json;
  const gw = inv.payments.find(p => p.external_reference === 'GW-1');
  const r = await owner('POST', `/payments/${gw.id}/refund`, { reason: 'customer refund' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const after = (await owner('GET', `/invoices/${invoice.id}`)).json;
  assert.equal(after.status, 'partially_paid'); assert.equal(after.collected, '5750.00');
  const reversed = after.commissions.find(c => c.payment_id === gw.id);
  assert.equal(reversed.status, 'reversed'); assert.equal(reversed.amount, '0.00');
  assert.ok(after.accounting_entries.some(e => e.entry_type === 'refund'));
  // void blocked while money is collected
  assert.equal((await owner('POST', `/invoices/${invoice.id}/void`, { reason: 'x' })).status, 409);
  const st = (await owner('GET', '/affiliate-statements')).json;
  const sar = st.platform.by_currency.find(x => x.currency === 'SAR');
  assert.equal(sar.invoices.invoiced, '11500.00'); assert.equal(sar.invoices.vat, '1500.00');
  assert.equal(sar.invoices.collected_gross, '5750.00'); assert.equal(sar.invoices.outstanding, '5750.00');
});

test('void: fresh invoice voids with reversing entry; portal source is masked', async () => {
  const r = await owner('POST', '/invoices', { customer_id: deal.customer, opportunity_id: deal.opportunity, subtotal: '2000.00', vat_rate: 15 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const v = await owner('POST', `/invoices/${r.json.id}/void`, { reason: 'issued in error' });
  assert.equal(v.status, 200); assert.equal(v.json.status, 'void');
  assert.deepEqual(v.json.accounting_entries.map(e => e.entry_type), ['invoice_issued', 'vat_output', 'invoice_void', 'vat_output']);
  assert.equal((await owner('POST', `/invoices/${r.json.id}/payments`, { amount: '10.00' })).status, 409);

  const F = require('../src/modules/finance/service');
  const portal = await F.portalCommissions(affProfile);
  assert.ok(portal.items.every(c => c.source_invoice === invoice.ref));
  assert.ok(!JSON.stringify(portal).includes('Buyer'), 'customer identity never reaches the marketer');
});
