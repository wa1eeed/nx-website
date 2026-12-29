'use strict';
/* Owner decision 2026-12-30 (6.181): commission stays on the first valid
 * touch (90 days) exactly as before; last_touch is an analytics-only
 * reading (آخر مصدر قبل الشراء) in Analytics → Sources & campaigns.
 * Isolated database only; no live data is touched. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let pool, server, base, users, L, sys, pageId, firstId, secondId;
const cookies = {};
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // Riyadh business day, like the Hub
const shift = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const call = async (method, p, body, h = {}) => {
    const r = take(await fetch(base + p, { method, redirect: 'manual', headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'document', ...h, cookie: cookie() }, body: body ? JSON.stringify(body) : undefined }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: r.status, json, text };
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
async function affiliate(name, code) {
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status) VALUES ($1,'active') RETURNING id`, [name])).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, code]);
  return Number(p.id);
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  require('../src/services/mailer').send = async () => ({ ok: true });
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  sys = require('../src/core/actor').systemActor('test');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await users.createUser({ email: 'fin@nx.test', full_name: 'Finance', password: 'fin-pass-1234', roles: ['finance_manager'] });
  await pool.query(`UPDATE users SET status='active'`);
  await login('owner', 'owner@nx.test', 'owner-pass-123'); await login('fin', 'fin@nx.test', 'fin-pass-1234');
  await owner('POST', '/forms', H.standardForm('demo'));
  const doc = { summary: 'صفحة اختبار لقراءة آخر مصدر قبل الشراء تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
    seo: { title: 'صفحة اختبار آخر مصدر | NX', description: 'صفحة اختبار لقراءة آخر مصدر قبل الشراء في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: 'اختبار آخر مصدر' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'نظام متكامل لإدارة شركات الشحن والطرود في السعودية.' }, affiliate: { enabled: true },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'عنوان صفحة اختبار آخر مصدر', subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo', privacy_note: H.PRIVACY } }] };
  const p = await L.createPage(sys, { slug: 'last-touch-page', lang: 'ar', page_type: 'saas', internal_name: 'last-touch', doc: H.compliantLanding(doc) });
  await L.submitQualityReview(sys, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(sys, p.id, { pair_override_reason: 'test fixture: single-language page' });
  pageId = Number(p.id);
  firstId = await affiliate('المسوق الأول (تجريبي)', 'NX-FIRST1');
  secondId = await affiliate('المسوق الثاني (تجريبي)', 'NX-SECOND1');
  const rule = await as('fin', 'POST', '/commission-rules', { name: 'قاعدة تجريبية', kind: 'percentage', rate: '15', effective_from: '2024-01-01', holding_days: 0 });
  assert.equal(rule.status, 200, JSON.stringify(rule.json));
  assert.equal((await as('fin', 'POST', `/commission-rules/${rule.json.id}/status`, { status: 'active' })).status, 200);
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('first referral keeps the commission; the analytics reading shows both sources', async () => {
  const v = client();
  // 1) first valid touch: first marketer, from LinkedIn
  assert.equal((await v.get('/landing/last-touch-page/?ref=NX-FIRST1&utm_source=linkedin&utm_medium=social&utm_campaign=first-push')).status, 200);
  const vid = v.jar.nx_vid; assert.ok(vid);
  const sub = await v.post('/landing/_form/demo', { name: 'عميل تجريبي', phone: '0551000201', email: 'last-touch@corp.example', _page: String(pageId) }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const lead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email='last-touch@corp.example'`)).rows[0];
  assert.equal((await owner('POST', `/leads/${lead.ref_code}/convert`, { title: 'صفقة تجريبية' })).status, 200);
  // 2) the same visitor returns from a second source carrying a second marketer
  assert.equal((await v.get('/landing/last-touch-page/?ref=NX-SECOND1&utm_source=google&utm_medium=cpc&utm_campaign=return-push')).status, 200);
  // noise that must never become the last source: a bot visit, and a visit after the payment date
  await pool.query(`INSERT INTO visits(visitor_id, landing_path, utm_source, utm_medium, utm_campaign, is_bot)
    VALUES ($1,'/landing/last-touch-page/','bot-source','cpc','bot-push',true)`, [vid]);
  await pool.query(`INSERT INTO visits(visitor_id, landing_path, utm_source, utm_medium, utm_campaign, started_at, last_activity_at)
    VALUES ($1,'/landing/last-touch-page/','future-source','cpc','future-push', now() + interval '2 days', now() + interval '2 days')`, [vid]);
  // 3) purchase: confirmed payment
  const o = (await pool.query('SELECT id, customer_id FROM opportunities WHERE lead_id=$1', [lead.id])).rows[0];
  const pay = await as('fin', 'POST', '/payments', { customer_id: Number(o.customer_id), opportunity_id: Number(o.id), amount: '1150.00', tax_amount: '150', method: 'bank_transfer', paid_at: today });
  assert.equal(pay.status, 200, JSON.stringify(pay.json));
  const confirmed = await as('fin', 'POST', `/payments/${pay.json.id}/confirm`, {});
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));

  // commission basis unchanged: first marketer, 90-day window, second touch kept_existing
  const attr = (await pool.query('SELECT * FROM affiliate_attributions WHERE visitor_id=$1', [vid])).rows;
  assert.equal(attr.length, 1, 'still one attribution');
  assert.equal(Number(attr[0].profile_id), firstId);
  assert.equal(attr[0].window_days, 90);
  assert.ok(Math.abs((new Date(attr[0].expires_at) - new Date(attr[0].touched_at)) / 864e5 - 90) < 0.01);
  const outcomes = (await pool.query('SELECT outcome FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY id', [vid])).rows.map(r => r.outcome);
  assert.deepEqual(outcomes, ['attributed', 'kept_existing']);
  const referral = (await pool.query('SELECT * FROM referrals WHERE lead_id=$1', [lead.id])).rows[0];
  assert.equal(Number(referral.profile_id), firstId, 'referral stays with the first marketer');
  const commission = (await pool.query('SELECT * FROM commission_records WHERE payment_id=$1', [pay.json.id])).rows[0];
  assert.equal(Number(commission.profile_id), firstId, 'commission paid to the first marketer, not the last source');
  assert.notEqual(Number(commission.profile_id), secondId);
  assert.equal(commission.amount, '150.00', '15% of the 1000 eligible net, unchanged by the reading');

  // analytics reading: both sources side by side
  const ov = await owner('GET', `/analytics/overview?from=${shift(-1)}&to=${shift(1)}&compare=none`);
  assert.equal(ov.status, 200, JSON.stringify(ov.json));
  const pa = ov.json.purchase_attribution;
  assert.ok(pa && Array.isArray(pa.rows), 'purchase_attribution present');
  const row = pa.rows.find(r => r.first_code === 'NX-FIRST1');
  assert.ok(row, JSON.stringify(pa.rows));
  assert.equal(row.first_affiliate_name, 'المسوق الأول (تجريبي)');
  assert.deepEqual([row.first_source, row.first_medium, row.first_campaign], ['linkedin', 'social', 'first-push']);
  assert.deepEqual([row.last_source, row.last_medium, row.last_campaign], ['google', 'cpc', 'return-push'],
    'last source is the recorded return visit, never the bot or future visit');
  assert.equal(row.purchases, 1); assert.equal(row.collected, '1150.00');
  assert.equal(row.with_referral, 1); assert.equal(row.with_last_visit, 1); assert.equal(row.source_changed, 1);
  assert.deepEqual(pa.totals, { purchases: 1, with_referral: 1, with_last_visit: 1, source_changed: 1 });
  assert.ok(ov.json.notes.some(n => n.includes('آخر مصدر قبل الشراء') && n.includes('لا تغيّر العمولة')), 'Arabic note explains analytics-only');
});

test('selecting last_touch as a policy model changes nothing: analytics-only, first touch stays', async () => {
  const before = (await pool.query('SELECT version, model, window_days FROM attribution_policies WHERE is_current')).rows[0];
  const r = await owner('POST', '/tracking/policy', { window_days: 90, model: 'last_touch', note: 'test' });
  assert.equal(r.status, 400);
  assert.match(r.json.error || r.json.message || '', /analytics-only/);
  assert.match(r.json.error || r.json.message || '', /first_valid_touch/);
  const after = (await pool.query('SELECT version, model, window_days FROM attribution_policies WHERE is_current')).rows[0];
  assert.deepEqual(after, before, 'current policy untouched');
  assert.equal(after.model, 'first_valid_touch'); assert.equal(after.window_days, 90);
});

test('a purchase with no recorded visit reads as unknown, never invented', async () => {
  const customer = (await pool.query(`INSERT INTO customers(name) VALUES ('عميل تجريبي بلا زيارة') RETURNING id`)).rows[0];
  const opp = (await pool.query(`INSERT INTO opportunities(customer_id, title, status) VALUES ($1,'صفقة تجريبية','won') RETURNING id`, [customer.id])).rows[0];
  await pool.query(`INSERT INTO payment_records(ref, customer_id, opportunity_id, amount, tax_amount, eligible_net_amount, method, paid_at, status, recorded_by)
    VALUES ('PAY-LTTEST', $1, $2, '500.00', '0', '500.00', 'bank_transfer', $3, 'confirmed', 'test')`, [customer.id, opp.id, today]);
  const ov = await owner('GET', `/analytics/overview?from=${shift(-1)}&to=${shift(1)}&compare=none`);
  const row = ov.json.purchase_attribution.rows.find(r => r.first_source === '(unknown)');
  assert.ok(row, JSON.stringify(ov.json.purchase_attribution.rows));
  assert.equal(row.first_affiliate_name, null);
  assert.equal(row.last_source, '(unknown)');
  assert.equal(row.purchases, 1); assert.equal(row.with_last_visit, 0); assert.equal(row.source_changed, 0);
  assert.equal(ov.json.purchase_attribution.totals.purchases, 2);
});

test('owner 6.182: highlighted «رحلة الزائر» on every visit card, same dialog', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // one shared visit card renders overview «آخر الزيارات», the live tab and load-more
  assert.match(src, /v\.visitor_id \? h\('button', \{ class: 'btn sm an-v-btn', type: 'button', onclick: \(\) => journeyDialog\(v\.visitor_id\) \}, icon\('route-2'\), 'رحلة الزائر'\)/);
  assert.match(src, /card\('آخر الزيارات', 'route', \[h\('p', \{ class: 'small muted' \}, 'اضغط «رحلة الزائر»/);
  assert.match(src, /await visitsFeed\(qs, d, d\.recent\.slice\(0, 6\)\)/);
  assert.match(src, /await visitsFeed\(qs, d, d\.recent\)/);
  assert.match(src, /r\.items\.forEach\(v => list\.appendChild\(anVisitCard\(qs, v\)\)\)/);
  assert.match(css, /\.an-v-btn\{[^}]*min-height:44px/);
});
