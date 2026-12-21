'use strict';
/* M6: payment records, successful referral, commission engine, ledger, payouts
 * (Spec §43, §47–§50, §52, §61 Payment & Commission scenarios PC1–PC10). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, L, F, sys;
const cookies = {};
const sent = [];
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const call = async (method, p, body, h = {}) => {
    const r = take(await fetch(base + p, { method, redirect: 'manual', headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'document', ...h, cookie: cookie() }, body: body ? JSON.stringify(body) : undefined }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text, headers: r.headers };
  };
  return { jar, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b || {}, h) };
}
async function as(who, method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const owner = (m, p, b) => as('owner', m, p, b);
async function login(who, email, pw) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  cookies[who] = r.headers.get('set-cookie').split(';')[0];
}
async function affiliate(email, code) {
  const u = await users.createUser({ email, full_name: email.split('@')[0], password: 'aff-pass-1234', roles: ['affiliate'] });
  await pool.query(`UPDATE users SET status='active', email_verified_at=now() WHERE id=$1`, [u.id]);
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ($1,'active',$2) RETURNING id`, [email.split('@')[0], u.id])).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, code]);
  return Number(p.id);
}
let pageId; let phoneSeq = 1000100;
// visitor clicks an affiliate link, submits the form, sales converts the lead → { customer, opportunity, referral }
async function referredDeal(code, email) {
  const v = client();
  await v.get(`/landing/finance-page/?ref=${code}`);
  const sub = await v.post('/landing/_form/demo', { name: 'عميل تجريبي', phone: `055${++phoneSeq}`, email, _page: String(pageId) }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const lead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email=$1`, [email])).rows[0];
  const cv = await owner('POST', `/leads/${lead.ref_code}/convert`, { title: 'صفقة' });
  assert.equal(cv.status, 200, JSON.stringify(cv.json));
  const o = (await pool.query(`SELECT id, customer_id FROM opportunities WHERE lead_id=$1`, [lead.id])).rows[0];
  const r = (await pool.query(`SELECT id, status FROM referrals WHERE lead_id=$1`, [lead.id])).rows[0];
  assert.ok(r, 'referral locked');
  return { customer: Number(o.customer_id), opportunity: Number(o.id), referral: Number(r.id), lead: Number(lead.id) };
}
const ledgerSum = async (profileId) => (await pool.query(`SELECT sum(pending_delta) AS pending, sum(approved_delta) AS approved, sum(payable_delta) AS payable, sum(paid_delta) AS paid, sum(reversed_delta) AS reversed FROM commission_ledger WHERE profile_id=$1`, [profileId])).rows[0];

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  require('../src/services/mailer').send = async (m) => { sent.push(m); return { ok: true }; };
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  F = require('../src/modules/finance/service');
  sys = require('../src/core/actor').systemActor('test');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await users.createUser({ email: 'fin@nx.test', full_name: 'Finance', password: 'fin-pass-1234', roles: ['finance_manager'] });
  await users.createUser({ email: 'view@nx.test', full_name: 'Viewer', password: 'view-pass-1234', roles: ['finance_viewer'] });
  await users.createUser({ email: 'mkt@nx.test', full_name: 'Marketing', password: 'mkt-pass-1234', roles: ['marketing_manager'] });
  await pool.query(`UPDATE users SET status='active' WHERE email IN ('owner@nx.test','fin@nx.test','view@nx.test','mkt@nx.test')`);
  await login('owner', 'owner@nx.test', 'owner-pass-123'); await login('fin', 'fin@nx.test', 'fin-pass-1234');
  await login('view', 'view@nx.test', 'view-pass-1234'); await login('mkt', 'mkt@nx.test', 'mkt-pass-1234');
  await owner('POST', '/forms', H.standardForm('demo'));
  const doc = { summary: 'صفحة اختبار للمدفوعات والعمولات تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
    seo: { title: 'صفحة المدفوعات | NX', description: 'صفحة اختبار للمدفوعات والعمولات في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: 'اختبار المدفوعات' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'نظام متكامل لإدارة شركات الشحن والطرود في السعودية.' }, affiliate: { enabled: true },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'عنوان صفحة المدفوعات للاختبار', subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo', privacy_note: H.PRIVACY } }] };
  const p = await L.createPage(sys, { slug: 'finance-page', lang: 'ar', page_type: 'saas', internal_name: 'finance', doc: H.compliantLanding(doc) });
  await L.submitQualityReview(sys, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(sys, p.id, { pair_override_reason: 'test fixture: single-language page' });
  pageId = Number(p.id);
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

let A1, deal, pay1, pay2;
test('S61 PC1–PC3: unconfirmed payment never succeeds; confirmation without a rule = successful referral + commission under review (no invented rate)', async () => {
  A1 = await affiliate('aff1@nx.test', 'NX-A5001');
  deal = await referredDeal('NX-A5001', 'buyer1@corp.example');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commission_rules')).rows[0].n, 0, 'no commission rule is seeded');
  const noOpp = await as('fin', 'POST', '/payments', { customer_id: deal.customer, amount: '1150.00', tax_amount: '150', method: 'bank_transfer', paid_at: '2025-01-10', external_reference: 'TRX-1' });
  assert.equal(noOpp.status, 200, JSON.stringify(noOpp.json));
  assert.equal(noOpp.json.status, 'pending');
  assert.equal(noOpp.json.eligible_net_amount, '1000.00', 'net defaults to amount minus VAT');
  assert.equal((await pool.query('SELECT status FROM referrals WHERE id=$1', [deal.referral])).rows[0].status, 'in_progress', 'a pending payment changes nothing');
  assert.equal((await as('fin', 'POST', `/payments/${noOpp.json.id}/confirm`, {})).status, 422, 'must be linked to an opportunity');
  await as('fin', 'PATCH', `/payments/${noOpp.json.id}`, { opportunity_id: deal.opportunity });
  assert.equal((await as('view', 'POST', `/payments/${noOpp.json.id}/confirm`, {})).status, 403, 'finance viewer cannot confirm');
  assert.equal((await as('mkt', 'POST', `/payments/${noOpp.json.id}/confirm`, {})).status, 403, 'marketing cannot confirm');
  const ok = await as('fin', 'POST', `/payments/${noOpp.json.id}/confirm`, {});
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  pay1 = ok.json;
  assert.equal(pay1.status, 'confirmed'); assert.equal(pay1.verification_status, 'verified');
  assert.equal(pay1.referral_status, 'successful');
  assert.equal(pay1.commission.status, 'under_review');
  assert.equal(pay1.commission.amount, null, 'no rule → no amount, never a guessed rate');
  // replay: confirming again does nothing new
  const again = await as('fin', 'POST', `/payments/${pay1.id}/confirm`, {});
  assert.equal(again.json.result.replay, true);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM commission_records')).rows[0].n, 1);
  assert.equal((await as('fin', 'POST', '/payments', { customer_id: deal.customer, opportunity_id: deal.opportunity, amount: '10', paid_at: '2025-01-10', external_reference: 'TRX-1' })).status, 409, 'same external transaction recorded once');
  assert.equal((await as('fin', 'POST', `/commissions/${pay1.commission.id}/approve`, {})).status, 422, 'cannot approve a commission with no amount');
});

let ruleProgram;
test('S61 PC4–PC5: admin rule (draft → active) applies; recalculation; rule snapshot frozen; active terms cannot change', async () => {
  const mk = await as('mkt', 'POST', '/commission-rules', { name: 'x', kind: 'percentage', rate: '10' });
  assert.equal(mk.status, 403, 'only commissions.manage edits rules');
  const r = await as('fin', 'POST', '/commission-rules', { name: 'البرنامج العام', kind: 'percentage', rate: '10', effective_from: '2024-01-01', holding_days: 30 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.status, 'draft');
  assert.equal((await as('fin', 'POST', `/commissions/${pay1.commission.id}/recalculate`)).status, 422, 'a draft rule does not apply');
  ruleProgram = (await as('fin', 'POST', `/commission-rules/${r.json.id}/status`, { status: 'active' })).json;
  assert.equal(ruleProgram.status, 'active');
  const rc = await as('fin', 'POST', `/commissions/${pay1.commission.id}/recalculate`);
  assert.equal(rc.status, 200, JSON.stringify(rc.json));
  assert.equal(rc.json.amount, '100.00', '10% of the 1000.00 net (VAT excluded)');
  assert.equal(rc.json.status, 'pending');
  assert.equal(rc.json.rule_snapshot.rate, '10.0000');
  assert.equal((await as('fin', 'PATCH', `/commission-rules/${ruleProgram.id}`, { rate: '20' })).status, 409, 'active terms are frozen');
  assert.equal((await as('fin', 'PATCH', `/commission-rules/${ruleProgram.id}`, { public_note: 'نسبة من صافي المبلغ المدفوع' })).status, 200);
  assert.deepEqual(await ledgerSum(A1), { pending: '100.00', approved: '0.00', payable: '0.00', paid: '0.00', reversed: '0.00' });

  // installment: second payment on the same deal earns on its own net
  const p2 = await as('fin', 'POST', '/payments', { customer_id: deal.customer, opportunity_id: deal.opportunity, amount: '575.00', tax_amount: '75.00', method: 'card', paid_at: '2025-02-10' });
  pay2 = (await as('fin', 'POST', `/payments/${p2.json.id}/confirm`, {})).json;
  assert.equal(pay2.commission.amount, '50.00');
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM lead_activities WHERE lead_id=$1 AND body LIKE '%ناجحة%'`, [deal.lead])).rows[0].n, 1, 'success recorded once');
});

test('S61 PC6–PC8: partial and full refunds adjust commissions through ledger entries, never edits; no double commission', async () => {
  const part = await as('fin', 'POST', `/payments/${pay2.id}/refund`, { amount: '287.50', reason: 'استرداد جزئي متفق عليه' });
  assert.equal(part.status, 200, JSON.stringify(part.json));
  assert.equal(part.json.status, 'partially_refunded');
  assert.equal(part.json.net_after_refunds, '250.00', 'refund share of the net is proportional');
  assert.equal(part.json.commission.amount, '25.00');
  assert.equal((await as('fin', 'POST', `/payments/${pay2.id}/refund`, { amount: '1000', reason: 'x' })).status, 400, 'cannot refund more than was kept');
  assert.equal((await as('fin', 'POST', `/payments/${pay2.id}/refund`, { amount: '1', reason: '' })).status, 400, 'reason required');
  const full = await as('fin', 'POST', `/payments/${pay1.id}/refund`, { kind: 'reversal', reason: 'رد مبلغ من البنك' });
  assert.equal(full.json.status, 'reversed');
  assert.equal(full.json.commission.status, 'reversed');
  assert.equal(full.json.commission.amount, '0.00');
  assert.equal((await pool.query('SELECT status FROM referrals WHERE id=$1', [deal.referral])).rows[0].status, 'successful', 'another payment still holds money');
  assert.deepEqual(await ledgerSum(A1), { pending: '25.00', approved: '0.00', payable: '0.00', paid: '0.00', reversed: '125.00' });
  await assert.rejects(pool.query('UPDATE commission_ledger SET pending_delta=0'), /append-only/);
  await assert.rejects(pool.query('DELETE FROM refund_records'), /append-only/);
});

test('S61 PC9–PC10: approval, holding period, payable, manual payout recorded; paid commissions are not reversed silently', async () => {
  const c2 = pay2.commission.id;
  assert.equal((await as('view', 'POST', `/commissions/${c2}/approve`, {})).status, 403);
  const ap = await as('fin', 'POST', `/commissions/${c2}/approve`, { note: 'تمت المراجعة' });
  assert.equal(ap.status, 200, JSON.stringify(ap.json));
  assert.equal(ap.json.status, 'payable', 'hold (30 days after 2025-02-10) already passed');
  assert.equal((await as('fin', 'POST', '/payouts', { commission_ids: [c2] })).status, 400, 'transfer reference required');
  const po = await as('fin', 'POST', '/payouts', { commission_ids: [c2], reference: 'BANK-TRX-778', paid_at: '2025-04-01' });
  assert.equal(po.status, 200, JSON.stringify(po.json));
  assert.equal(po.json.amount, '25.00');
  assert.equal((await as('fin', 'POST', '/payouts', { commission_ids: [c2], reference: 'again' })).status, 409, 'no double payout');
  assert.deepEqual(await ledgerSum(A1), { pending: '0.00', approved: '0.00', payable: '0.00', paid: '25.00', reversed: '125.00' });
  assert.equal((await as('fin', 'POST', `/commissions/${c2}/reverse`, { reason: 'x' })).status, 409);
  const adj = await as('fin', 'POST', `/commissions/${c2}/adjust`, { delta: '-5', reason: 'تصحيح بعد مراجعة' });
  assert.equal(adj.json.amount, '20.00');
  await require('../src/core/events').runOnce(pool);
  const mine = sent.filter(m => m.to === 'aff1@nx.test').map(m => m.subject);
  assert.ok(mine.some(x => /ناجحة/.test(x)), 'affiliate told the referral succeeded');
  assert.ok(mine.some(x => /تم صرف 25.00 SAR/.test(x)), 'affiliate told about the payout');
  assert.doesNotMatch(sent.filter(m => m.to === 'aff1@nx.test').map(m => m.text).join(' '), /buyer1|عميل تجريبي/, 'no customer data in affiliate emails');
  const bal = (await as('fin', 'GET', `/affiliates/${A1}/finance`)).json.balances[0];
  assert.equal(bal.payable, '-5.00', 'a correction after payout is owed back, recorded as an entry');
});

test('precedence: affiliate-specific beats program default; first-payment fixed rules; min success threshold; four-eyes; affiliate portal sees only its own', async () => {
  const A2 = await affiliate('aff2@nx.test', 'NX-A5002');
  const special = await as('fin', 'POST', '/commission-rules', { name: 'شريك مميز', kind: 'percentage', rate: '15', profile_id: A2, effective_from: '2024-01-01', holding_days: 0 });
  await as('fin', 'POST', `/commission-rules/${special.json.id}/status`, { status: 'active' });
  const d2 = await referredDeal('NX-A5002', 'buyer2@corp.example');
  const p = await as('fin', 'POST', '/payments', { customer_id: d2.customer, opportunity_id: d2.opportunity, amount: '2000', paid_at: '2025-03-01' });
  const c = (await as('fin', 'POST', `/payments/${p.json.id}/confirm`, {})).json.commission;
  assert.equal(c.amount, '300.00', '15% affiliate rule wins over the 10% program rule');

  // fixed amount, first payment only
  const A3 = await affiliate('aff3@nx.test', 'NX-A5003');
  const fx = await as('fin', 'POST', '/commission-rules', { name: 'مبلغ ثابت', kind: 'fixed', fixed_amount: '250', applies_to: 'first_payment', profile_id: A3, effective_from: '2024-01-01' });
  await as('fin', 'POST', `/commission-rules/${fx.json.id}/status`, { status: 'active' });
  const d3 = await referredDeal('NX-A5003', 'buyer3@corp.example');
  // success threshold: a 50 SAR payment does not make the referral successful when the admin minimum is 100
  await owner('PUT', '/finance/settings', { min_success_payment: '100' });
  const small = await as('fin', 'POST', '/payments', { customer_id: d3.customer, opportunity_id: d3.opportunity, amount: '50', paid_at: '2025-03-02' });
  const sres = (await as('fin', 'POST', `/payments/${small.json.id}/confirm`, {})).json;
  assert.equal(sres.referral_status, 'in_progress'); assert.equal(sres.commission, null);
  await owner('PUT', '/finance/settings', { min_success_payment: '0', four_eyes: true });
  const big = await as('fin', 'POST', '/payments', { customer_id: d3.customer, opportunity_id: d3.opportunity, amount: '5000', paid_at: '2025-03-03' });
  assert.equal((await as('fin', 'POST', `/payments/${big.json.id}/confirm`, {})).status, 403, 'four-eyes: the recorder cannot confirm');
  const bres = (await owner('POST', `/payments/${big.json.id}/confirm`, {})).json;
  assert.equal(bres.commission.amount, '250.00');
  await owner('PUT', '/finance/settings', { four_eyes: false });
  const more = await as('fin', 'POST', '/payments', { customer_id: d3.customer, opportunity_id: d3.opportunity, amount: '5000', paid_at: '2025-03-04' });
  assert.equal((await as('fin', 'POST', `/payments/${more.json.id}/confirm`, {})).json.commission, null, 'first-payment rule pays once');
  // failed payment: no effect
  const bad = await as('fin', 'POST', '/payments', { customer_id: d3.customer, opportunity_id: d3.opportunity, amount: '99', paid_at: '2025-03-05' });
  assert.equal((await as('fin', 'POST', `/payments/${bad.json.id}/fail`, { reason: 'لم يصل المبلغ' })).json.status, 'failed');
  assert.equal((await as('fin', 'POST', `/payments/${bad.json.id}/confirm`, {})).status, 409);

  // portal: own commissions + balances, no customer data, no other affiliate's records
  const ac = client();
  assert.equal((await ac.post('/api/aff/login', { email: 'aff2@nx.test', password: 'aff-pass-1234' })).status, 200);
  const pc = await ac.get('/api/aff/commissions');
  assert.equal(pc.json.items.length, 1);
  assert.equal(pc.json.items[0].amount, '300.00');
  assert.equal(pc.json.items[0].rate, '15.0000');
  assert.doesNotMatch(pc.text, /buyer2|corp\.example|عميل تجريبي|NX-A5001/);
  assert.equal(pc.json.balances[0].pending, '300.00');
  assert.equal((await ac.get('/api/hub/payments')).status, 401, 'affiliate session never opens the admin API');
  const ov = await ac.get('/api/aff/overview');
  assert.equal(ov.json.stats.commissions[0].pending, '300.00');
  // library shows the commission terms that apply to this affiliate on the page
  const lib = await ac.get('/api/aff/library');
  assert.match(lib.json.items[0].commission, /15% من صافي المبلغ المدفوع/);
});

test('§38 restricted pages: only chosen groups attribute and see the page', async () => {
  const A4 = await affiliate('aff4@nx.test', 'NX-A5004');
  const g = await owner('PUT', '/affiliate-groups', { key: 'vip', name: 'شركاء مميزون', members: [A4] });
  assert.equal(g.status, 200, JSON.stringify(g.json));
  const set = await owner('PUT', `/landing/pages/${pageId}/affiliate-audience`, { mode: 'restricted', group_ids: [g.json.id] });
  assert.equal(set.json.mode, 'restricted');
  const v = client(); await v.get('/landing/finance-page/?ref=NX-A5001');
  const t = (await pool.query(`SELECT outcome, reason FROM attribution_touchpoints WHERE visitor_id=$1`, [v.jar.nx_vid])).rows[0];
  assert.equal(t.outcome, 'invalid'); assert.equal(t.reason, 'page is limited to other affiliates');
  const v2 = client(); await v2.get('/landing/finance-page/?ref=NX-A5004');
  assert.equal((await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE visitor_id=$1`, [v2.jar.nx_vid])).rows[0].outcome, 'attributed');
  const a1 = client(); await a1.post('/api/aff/login', { email: 'aff1@nx.test', password: 'aff-pass-1234' });
  assert.equal((await a1.get('/api/aff/library')).json.items.length, 0, 'hidden from affiliates outside the audience');
  await owner('PUT', `/landing/pages/${pageId}/affiliate-audience`, { mode: 'all' });
  assert.equal((await a1.get('/api/aff/library')).json.items.length, 1);
});

test('§48 provider webhook: signed, replay-safe, same business logic as manual confirmation; redirects are not proof', async () => {
  const crypto = require('crypto');
  process.env.PAYMENT_WEBHOOK_SECRET_TESTPAY = 'whsec_test_123';
  const A5 = await affiliate('aff5@nx.test', 'NX-A5005');
  const d = await referredDeal('NX-A5005', 'buyer5@corp.example');
  const p = await as('fin', 'POST', '/payments', { customer_id: d.customer, opportunity_id: d.opportunity, amount: '1000', method: 'payment_gateway', provider: 'testpay', external_reference: 'ch_777', paid_at: '2025-05-01' });
  const send = async (body, { secret = 'whsec_test_123', t = Math.floor(Date.now() / 1000) } = {}) => {
    const raw = JSON.stringify(body);
    const sig = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
    const r = await fetch(`${base}/api/hub/payments/webhooks/testpay`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-nx-signature': `t=${t},v1=${sig}` }, body: raw });
    return { status: r.status, json: await r.json() };
  };
  const ev = { id: 'evt_1', type: 'payment.confirmed', data: { external_reference: 'ch_777' } };
  assert.equal((await send(ev, { secret: 'wrong' })).status, 401, 'bad signature rejected');
  assert.equal((await send(ev, { t: Math.floor(Date.now() / 1000) - 3600 })).status, 401, 'stale signature rejected');
  const unconf = await fetch(`${base}/api/hub/payments/webhooks/otherpay`, { method: 'POST', body: '{}' });
  assert.equal(unconf.status, 404, 'providers without a secret are off');
  assert.equal((await pool.query('SELECT status FROM payment_records WHERE id=$1', [p.json.id])).rows[0].status, 'pending');
  const ok = await send(ev);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const after = (await owner('GET', `/payments/${p.json.id}`)).json;
  assert.equal(after.status, 'confirmed'); assert.equal(after.verified_by, 'webhook:testpay');
  assert.equal(after.referral_status, 'successful');
  assert.equal(after.commission.amount, '100.00', 'same rule engine as manual (program 10%)');
  assert.equal((await send(ev)).json.duplicate, true, 'same event id processed once');
  const ref = await send({ id: 'evt_2', type: 'payment.refunded', data: { external_reference: 'ch_777', amount: '400', refund_reference: 're_1' } });
  assert.equal(ref.status, 200);
  const after2 = (await owner('GET', `/payments/${p.json.id}`)).json;
  assert.equal(after2.status, 'partially_refunded'); assert.equal(after2.commission.amount, '60.00');
  assert.equal((await send({ id: 'evt_3', type: 'payment.refunded', data: { external_reference: 'ch_777', amount: '400', refund_reference: 're_1' } })).status, 200);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM refund_records WHERE payment_id=$1', [p.json.id])).rows[0].n, 1, 'same provider refund recorded once');
  assert.ok(A5);
});

test('§56 MCP finance: AI reads and drafts; it cannot confirm payments or approve commissions', async () => {
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  const token = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  const rpc = async (method, params) => (await (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
  const names = (await rpc('tools/list', {})).result.tools.map(t => t.name);
  for (const n of ['list_payments', 'get_payment', 'list_commissions', 'preview_commission', 'list_commission_rules', 'get_financial_summary']) assert.ok(names.includes(n), n);
  for (const n of ['confirm_payment', 'approve_commission', 'create_payment_record_draft']) assert.ok(!names.includes(n), `${n} hidden from the default AI role`);
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  const pv = await call('preview_commission', { affiliate_id: A1, amount: '1150', tax_amount: '150' });
  assert.equal(pv.structuredContent.commission, '100.00');
  const denied = await call('confirm_payment', { payment: 1 });
  assert.ok(denied.isError, 'calling a hidden tool is refused');
  const sum = await call('get_financial_summary', {});
  assert.ok(sum.structuredContent.payments.confirmed >= 3);
});
