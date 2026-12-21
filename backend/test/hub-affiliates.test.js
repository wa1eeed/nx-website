'use strict';
/* M5: affiliate program — public page, registration, verification, approval, codes,
 * portal (own data only, masked customers), admin management (Spec §33–§38, §42, §52, §61). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, L, adminCookie, actorMgr;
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
  return { jar, get: (p, h) => call('GET', p, null, h), post: (p, b, h) => call('POST', p, b || {}, h), patch: (p, b) => call('PATCH', p, b) };
}
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: adminCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const linkFrom = (m) => /https?:\/\/\S+\/affiliate\/(verify|reset)\?token=[\w-]+/.exec(m.text)[0].replace(/^https?:\/\/[^/]+/, '');
const REG = { full_name: 'نورة القحطاني', email: 'noura@example.com', phone: '0551112222', phone_country: 'SA', password: 'Blue-heron-7731', account_type: 'individual', country: 'SA', city: 'الرياض',
  channels: ['social_media', 'community'], social_profiles: ['https://x.com/noura'], accept_terms: true, accept_privacy: true, lang: 'ar' };

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  const mailer = require('../src/services/mailer');
  mailer.send = async (m) => { sent.push(m); return { ok: true }; };
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const { systemActor } = require('../src/core/actor');
  actorMgr = systemActor('test');
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  const doc = (slug, enabled = true) => ({ summary: 'صفحة اختبار لبرنامج المسوقين تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
    seo: { title: `صفحة ${slug} | NX`, description: 'صفحة اختبار لبرنامج المسوقين في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: `اختبار ${slug}` },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'نظام متكامل لإدارة شركات الشحن والطرود في السعودية.' }, affiliate: { enabled, marketing_notes: 'ركّز على شركات الشحن المتوسطة.' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: `عنوان صفحة ${slug} للاختبار`, subheadline: 'وصف.', primary_cta: { label: 'اطلب عرضا توضيحيا للمنصة', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'اطلب عرضا توضيحيا', form_key: 'demo', privacy_note: H.PRIVACY } }] });
  await admin('POST', '/forms', H.standardForm('demo'));
  for (const [slug, en] of [['shipping', true], ['internal-only', false]]) {
    const p = await L.createPage(actorMgr, { slug, lang: 'ar', page_type: 'saas', internal_name: slug, doc: H.compliantLanding(doc(slug, en)) });
    await L.submitQualityReview(actorMgr, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
    await L.publishPage(actorMgr, p.id, { pair_override_reason: 'test fixture: single-language page' });
  }
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('S61 Affiliate: /affiliate public page (ar/en) explains the program from live rules; no invented commission figures', async () => {
  const c = client();
  const ar = await c.get('/affiliate/');
  assert.equal(ar.status, 200);
  assert.match(ar.text, /<link rel="canonical" href="https:\/\/nx.sa\/affiliate\/">/);
  assert.match(ar.text, /hreflang="en" href="https:\/\/nx.sa\/affiliate\/en\/"/);
  assert.match(ar.text, /90 يوما/, 'window from the current attribution policy');
  assert.match(ar.text, /"@type":"FAQPage"/);
  assert.match(ar.text, /href="\/affiliate\/register"/);
  assert.match(ar.text, /1 صفحة هبوط متاحة للتسويق/, 'live count of open campaigns (affiliate-disabled page excluded)');
  assert.doesNotMatch(ar.text, /\d+\s*(%|٪)|ريال|SAR/, 'no commission rates or amounts');
  const en = await c.get('/affiliate/en/');
  assert.match(en.text, /<html lang="en" dir="ltr">/);
  assert.equal((await c.get('/affiliate')).status, 301);
  const terms = await c.get('/affiliate/terms/');
  assert.match(terms.text, /v2/); assert.match(terms.text, /lpx-term-toc/);
  assert.match(terms.text, /90 يوما/);
  // the admin sets the approved commission text; it then appears
  const up = await admin('PUT', '/affiliate-program', { page: { ar: { commission_text: 'العمولة المعتمدة تظهر لكل منتج في لوحة المسوق وفق القواعد المعلنة.' } } });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.match((await c.get('/affiliate/')).text, /وفق القواعد المعلنة/);
});

test('S61 Affiliate: register → verify email → pending approval → admin approves → code; scoped sessions', async () => {
  const c = client();
  const bad = await c.post('/api/aff/register', { ...REG, email: 'x', password: 'short', accept_terms: false, channels: [] });
  assert.equal(bad.status, 422);
  for (const k of ['email', 'password', 'accept_terms', 'channels']) assert.ok(bad.json.details.fields[k], k);
  // owner 6.26: country and city required; the mobile number is checked against the chosen dialling code
  const geo = await c.post('/api/aff/register', { ...REG, country: '', city: '', phone_country: 'BH', phone: '0551112222' });
  for (const k of ['country', 'city', 'phone']) assert.ok(geo.json.details.fields[k], k);
  const opt = await c.get('/api/aff/options');
  assert.ok(opt.json.countries.length > 200 && opt.json.countries.some(x => x.iso === 'SA' && x.dial === '966'), 'dialling codes for every country');
  assert.equal(opt.json.geo, null, 'no IP lookup for local addresses');
  const ok = await c.post('/api/aff/register', REG);
  assert.equal(ok.status, 200, ok.text);
  const u = (await pool.query(`SELECT u.*, p.status AS pstatus, p.terms_version FROM users u JOIN affiliate_profiles p ON p.user_id=u.id WHERE u.email='noura@example.com'`)).rows[0];
  assert.equal(u.status, 'pending_verification');
  assert.equal(u.terms_version, '2', 'accepted terms version stored');
  assert.equal(u.phone, '+966551112222');
  const prof = (await pool.query(`SELECT country, city FROM affiliate_profiles WHERE user_id=$1`, [u.id])).rows[0];
  assert.deepEqual(prof, { country: 'SA', city: 'الرياض' });
  // same email again: same answer, no second account
  assert.equal((await c.post('/api/aff/register', REG)).status, 200);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM users WHERE email='noura@example.com'`)).rows[0].n, 1);
  const early = await c.post('/api/aff/login', { email: REG.email, password: REG.password });
  assert.equal(early.json.code, 'email_unverified');

  // resend: same answer for unknown addresses, a fresh link for the unverified applicant
  const before = sent.length;
  assert.equal((await c.post('/api/aff/resend', { email: 'nobody@example.com' })).status, 200);
  assert.equal(sent.length, before, 'no mail for unknown addresses');
  assert.equal((await c.post('/api/aff/resend', { email: REG.email, lang: 'ar' })).status, 200);
  assert.equal(sent.length, before + 1);

  // owner 6.24: the confirmation link signs the applicant in and opens the dashboard
  const mail = sent.filter(m => m.to === REG.email).pop();
  const fresh = client();
  const v = await fresh.get(linkFrom(mail));
  assert.equal(v.status, 303);
  assert.equal(v.headers.get('location'), '/affiliate/dashboard?welcome=1');
  assert.ok(fresh.jar.nx_aff, 'session cookie set by the confirmation link');
  assert.equal((await fresh.get('/api/aff/me')).json.status, 'pending_approval', 'dashboard opens without a separate sign-in');
  const again = await c.get(linkFrom(mail));
  assert.equal(again.status, 400, 'one-time link');
  assert.match(again.text, /data-view="verify"/);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action='auth.login' AND meta->>'via'='email_verification_link'`)).rows[0].n, 1, 'sign-in by link is audited');
  const login = await c.post('/api/aff/login', { email: REG.email, password: REG.password });
  assert.equal(login.status, 200);
  const me = await c.get('/api/aff/me');
  assert.equal(me.json.status, 'pending_approval');
  assert.equal(me.json.code, null);
  const lib = await c.get('/api/aff/library');
  assert.equal(lib.json.items.length, 1, 'only affiliate-enabled published pages');
  assert.equal(lib.json.items[0].affiliate_link, null, 'no link before approval');

  // staff and affiliate sessions are separate
  assert.equal((await c.get('/api/hub/overview')).status, 401, 'affiliate cookie cannot open /admin API');
  const asAdmin = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: REG.email, password: REG.password }) });
  assert.equal(asAdmin.status, 401, 'affiliate credentials do not log into /admin');
  const staffOnPortal = await fetch(`${base}/api/aff/me`, { headers: { cookie: adminCookie } });
  assert.equal(staffOnPortal.status, 401);

  const list = await admin('GET', '/affiliates?status=pending_approval');
  const id = list.json.items[0].id;
  const bad2 = await admin('POST', `/affiliates/${id}/status`, { status: 'suspended', reason: 'x' });
  assert.equal(bad2.status, 409, 'pending → suspended is not a valid transition');
  const ap = await admin('POST', `/affiliates/${id}/status`, { status: 'active' });
  assert.equal(ap.status, 200);
  assert.match(ap.json.code, /^NX-A\d{4,6}$/);
  assert.ok(sent.some(m => m.to === REG.email && m.text.includes(ap.json.code)), 'approval email with the code');
  assert.deepEqual(ap.json.history.map(h => h.to_status), ['pending_verification', 'pending_approval', 'active']);
  const lib2 = await c.get('/api/aff/library');
  assert.equal(lib2.json.items[0].affiliate_link, `https://nx.sa/landing/shipping/?ref=${encodeURIComponent(ap.json.code)}`);
  assert.equal(lib2.json.items[0].marketing_notes, 'ركّز على شركات الشحن المتوسطة.');
  assert.equal(lib2.json.items[0].audience, 'شركات', 'offer card shows who it is for (strategy.icp fallback)');
});

test('S61 Affiliate: link visit → lead → referral visible in the portal with the customer masked; admin reviews', async () => {
  const code = (await pool.query(`SELECT code FROM affiliate_codes WHERE status='active'`)).rows[0].code;
  const v = client();
  await v.get(`/landing/shipping/?ref=${code}`);
  const sub = await v.post('/landing/_form/demo', { name: 'خالد العمري', phone: '0551000102', email: 'khalid@corp.example', _page: String((await pool.query(`SELECT id FROM landing_pages WHERE slug='shipping'`)).rows[0].id) }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const c = client();
  await c.post('/api/aff/login', { email: REG.email, password: REG.password });
  const ov = await c.get('/api/aff/overview?days=30');
  assert.equal(ov.json.stats.clicks, 1);
  assert.equal(ov.json.stats.unique_visitors, 1);
  assert.equal(ov.json.stats.interested_leads, 1);
  assert.equal(ov.json.stats.conversion_rate, 100);
  assert.deepEqual(ov.json.stats.commissions, [], 'no ledger entries yet: no balances, nothing faked');
  assert.equal(ov.json.pages[0].slug, 'shipping');
  const refs = await c.get('/api/aff/referrals');
  assert.equal(refs.json.items.length, 1);
  const r0 = refs.json.items[0];
  assert.equal(r0.status, 'interested_lead');
  assert.equal(r0.customer, 'خ••• ا•••');
  assert.doesNotMatch(refs.text, /khalid@|corp\.example|العمري/, 'no customer personal data');

  const all = await admin('GET', '/referrals');
  const rid = all.json.items[0].id;
  assert.equal((await admin('POST', `/referrals/${rid}/review`, { status: 'successful', reason: 'x' })).status, 400, 'success needs a payment (M6)');
  assert.equal((await admin('POST', `/referrals/${rid}/review`, { status: 'qualified' })).status, 400, 'reason required');
  const rv = await admin('POST', `/referrals/${rid}/review`, { status: 'qualified', reason: 'تأكدنا من جدية العميل' });
  assert.equal(rv.json.status, 'qualified');
});

test('S61 Affiliate: code change keeps the old code as an alias; retired codes and suspended affiliates stop attributing', async () => {
  const p = (await admin('GET', '/affiliates?status=active')).json.items[0];
  const old = p.code;
  assert.equal((await admin('POST', `/affiliates/${p.id}/code`, { code: old })).status, 409, 'codes are never reused');
  const ch = await admin('POST', `/affiliates/${p.id}/code`, { code: 'NX-NOURA' });
  assert.equal(ch.json.code, 'NX-NOURA');
  assert.deepEqual(ch.json.codes.map(c => c.status), ['alias', 'active']);
  const v1 = client(); await v1.get(`/landing/shipping/?ref=${old}`);
  assert.equal((await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE visitor_id=$1`, [v1.jar.nx_vid])).rows[0].outcome, 'attributed', 'old published links keep working');
  await admin('POST', `/affiliates/${p.id}/retire-code`, { code: old });
  const v2 = client(); await v2.get(`/landing/shipping/?ref=${old}`);
  assert.equal((await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE visitor_id=$1`, [v2.jar.nx_vid])).rows[0].outcome, 'invalid');

  assert.equal((await admin('POST', `/affiliates/${p.id}/status`, { status: 'suspended' })).status, 400, 'suspension needs a reason');
  const s = await admin('POST', `/affiliates/${p.id}/status`, { status: 'suspended', reason: 'مراجعة نقرات مشبوهة' });
  assert.equal(s.json.status, 'suspended');
  const v3 = client(); await v3.get('/landing/shipping/?ref=NX-NOURA');
  assert.equal((await pool.query(`SELECT reason FROM attribution_touchpoints WHERE visitor_id=$1`, [v3.jar.nx_vid])).rows[0].reason, 'affiliate is suspended');
  const c = client();
  assert.equal((await c.post('/api/aff/login', { email: REG.email, password: REG.password })).status, 200, 'suspended affiliates still see their history');
  assert.equal((await c.get('/api/aff/me')).json.status, 'suspended');
  assert.equal((await c.get('/api/aff/referrals')).json.items.length, 1);
  const re = await admin('POST', `/affiliates/${p.id}/status`, { status: 'active', reason: 'انتهت المراجعة' });
  assert.equal(re.json.code, 'NX-NOURA', 'reactivation keeps the code');
});

test('Affiliate self-service short links: own eligible pages only, carry the code, attribute through /go, pausable, capped (§40)', async () => {
  const c = client();
  assert.equal((await c.post('/api/aff/login', { email: REG.email, password: REG.password })).status, 200);
  const lib = (await c.get('/api/aff/library')).json;
  const shipping = lib.items.find(x => x.slug === 'shipping');
  assert.ok(!lib.items.some(x => x.slug === 'internal-only'), 'pages with affiliate marketing off are not listed');
  const internal = (await pool.query(`SELECT id FROM landing_pages WHERE slug='internal-only'`)).rows[0].id;
  assert.equal((await c.post('/api/aff/links', { page_id: Number(internal) })).status, 422, 'no links for pages closed to affiliates');
  const mk = await c.post('/api/aff/links', { page_id: shipping.page_id, channel: 'youtube' });
  assert.equal(mk.status, 200, mk.text);
  assert.equal(mk.json.affiliate_code, lib.code);
  assert.equal(mk.json.params.utm_medium, 'youtube');
  assert.match(mk.json.short_url, /\/go\/[A-Za-z0-9]+$/);
  const v = client();
  const go = await v.get(`/go/${mk.json.code}`);
  assert.equal(go.status, 302);
  await v.get(go.headers.get('location'));
  const t = (await pool.query(`SELECT outcome, code_raw FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY id`, [v.jar.nx_vid])).rows;
  assert.ok(t.some(x => x.code_raw === lib.code), 'the short link carries the affiliate code');
  const mine = (await c.get('/api/aff/links')).json.items;
  assert.equal(mine.length, 1); assert.equal(mine[0].human_clicks, 1);
  assert.equal(mine[0].created_by, undefined);
  // another affiliate cannot touch it
  const other = await users.createUser({ email: 'other-aff@nx.test', full_name: 'Other', password: 'other-pass-123', roles: ['affiliate'] });
  await pool.query(`UPDATE users SET status='active', email_verified_at=now() WHERE id=$1`, [other.id]);
  await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ('Other','active',$1)`, [other.id]);
  const o = client(); await o.post('/api/aff/login', { email: 'other-aff@nx.test', password: 'other-pass-123' });
  assert.equal((await o.patch(`/api/aff/links/${mk.json.id}`, { status: 'paused' })).status, 404);
  assert.equal((await o.get('/api/aff/links')).json.items.length, 0);
  const pz = await c.patch(`/api/aff/links/${mk.json.id}`, { status: 'paused' });
  assert.equal(pz.json.status, 'paused');
  await admin('PUT', '/affiliate-program', { max_links_per_affiliate: 1 });
  await c.post('/api/aff/links', { page_id: shipping.page_id });
  assert.equal((await c.post('/api/aff/links', { page_id: shipping.page_id })).status, 422, 'admin cap on active links');
  await admin('PUT', '/affiliate-program', { max_links_per_affiliate: 100 });
});

test('Affiliate: password reset, auto-approval setting, terms versions, MCP tools and the public portal pages', async () => {
  const c = client();
  await c.post('/api/aff/forgot', { email: REG.email });
  assert.equal((await c.post('/api/aff/forgot', { email: 'nobody@example.com' })).status, 200, 'same answer for unknown addresses');
  const m = sent.filter(x => x.to === REG.email && /reset\?token/.test(x.text)).pop();
  const token = /token=([\w-]+)/.exec(m.text)[1];
  assert.equal((await c.post('/api/aff/reset', { token, password: 'short' })).status, 422);
  assert.equal((await c.post('/api/aff/reset', { token, password: 'Desert-rose-5590' })).status, 200);
  assert.equal((await c.post('/api/aff/login', { email: REG.email, password: 'Desert-rose-5590' })).status, 200);

  await admin('PUT', '/affiliate-program', { approval_mode: 'auto' });
  const c2 = client();
  await c2.post('/api/aff/register', { ...REG, email: 'co@example.com', account_type: 'company', company_name: 'وكالة تسويق' });
  const v = await c2.get(linkFrom(sent.filter(x => x.to === 'co@example.com').pop()));
  assert.equal(v.status, 303, 'auto-approved applicant goes straight to the dashboard');
  assert.match((await c2.get('/api/aff/me')).json.code || '', /^NX-A\d{4,6}$/, 'auto-approved with a code');
  const prof = (await admin('GET', '/affiliates?q=co@example.com')).json.items[0];
  assert.equal(prof.display_name, 'وكالة تسويق');
  assert.equal(prof.status, 'active');

  const t2 = await admin('POST', '/affiliate-program/terms', { version: '3', lang_ar: 'نص الشروط العربي للإصدار الثالث من برنامج التسويق بالعمولة لدى NX Solutions.\n\nبند ثانٍ يبقى منظمًا بعد الحفظ.', lang_en: 'English text of version three of the NX Solutions affiliate program terms and rules.\n\nA second clause stays structured after saving.',
    contract_ar: 'التمهيد والاتفاق\nعقد اتفاقية تسويق بالعمولة مخصص للإصدار الثالث بين الطرف الأول شركة ان اكس سوليوشنز والطرف الثاني المسوّق {{marketer_name}} برقم هوية {{id_number}}.', contract_en: 'Preamble and agreement\nCustom version-three affiliate marketing agreement between NX Solutions as first party and marketer {{marketer_name}}, ID {{id_number}}.' });
  assert.equal(t2.status, 200);
  assert.equal((await admin('POST', '/affiliate-program/terms', { version: '3', lang_ar: 'x'.repeat(60), lang_en: 'y'.repeat(60) })).status, 409, 'versions are immutable');
  const me = await c.get('/api/aff/me');
  assert.equal(me.json.needs_terms, true, 'affiliate asked to accept the new version');
  await c.patch('/api/aff/profile', { accept_terms: true });
  assert.equal((await c.get('/api/aff/me')).json.terms_version, '3');

  for (const pth of ['/affiliate/register', '/affiliate/login', '/affiliate/dashboard', '/affiliate/forgot']) {
    const r = await c.get(pth);
    assert.equal(r.status, 200, pth);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.doesNotMatch(r.text, /<script>|\son[a-z]+="/, 'no inline script');
  }
  // electronic contract (owner 6.113, refined 6.119): full own ID, max ten
  // characters, editable agreement snapshot, re-sign on new version
  const ct = await c.get('/api/aff/contract');
  assert.equal(ct.json.needs_signing, true); assert.equal(ct.json.terms.version, '3');
  assert.ok(ct.json.contract_text.ar.includes('عقد اتفاقية تسويق بالعمولة مخصص'), 'admin-edited contract text served');
  assert.ok(ct.json.terms.ar.includes('\n\nبند ثانٍ'), 'legal paragraph structure preserved');
  assert.equal((await c.post('/api/aff/contract/sign', { nationality: 'SA', id_type: 'national_id', id_number: '123' })).status, 422, 'bad id refused');
  assert.equal((await c.post('/api/aff/contract/sign', { nationality: 'SA', id_type: 'passport', id_number: 'A1234567890' })).status, 422, 'id over ten characters refused');
  const signed = await c.post('/api/aff/contract/sign', { nationality: 'SA', id_type: 'national_id', id_number: '1045678901' });
  assert.equal(signed.status, 200); assert.equal(signed.json.contract.id_number, '1045678901', 'own full id shown in contract');
  assert.equal(signed.json.contract.id_masked, '••••••8901', 'masked form retained for audit contexts');
  assert.ok(signed.json.contract.snapshot.contract_ar.includes('مخصص للإصدار الثالث'), 'agreement snapshot frozen');
  assert.ok(signed.json.contract.snapshot.terms_ar.includes('الثالث'), 'annexed terms snapshot frozen');
  assert.equal(signed.json.contract.snapshot.signed_at, signed.json.contract.signed_at, 'automatic signing date in snapshot');
  assert.doesNotMatch(JSON.stringify(signed.json.contract.snapshot), /1045678901/, 'full id not duplicated in snapshot JSON');
  const again = await c.post('/api/aff/contract/sign', { nationality: 'SA', id_type: 'national_id', id_number: '1045678901' });
  assert.equal(again.json.already_signed, true);
  assert.equal((await c.get('/api/aff/me')).json.contract_signed, true);
  await admin('POST', '/affiliate-program/terms', { version: '4', lang_ar: 'نص الشروط العربي للإصدار الرابع من برنامج التسويق بالعمولة لدى NX Solutions.', lang_en: 'English text of version four of the NX Solutions affiliate program terms and rules.',
    contract_ar: 'التمهيد والاتفاق\nنص عقد الإصدار الرابع الجديد بين الطرف الأول والطرف الثاني المسوّق، ولا يمس العقود الموقعة سابقًا بأي حال.', contract_en: 'Preamble and agreement\nNew version-four contract text between the first and second parties; it never touches previously signed contracts.' });
  const ct2 = await c.get('/api/aff/contract');
  assert.equal(ct2.json.needs_signing, true, 'new terms version requires re-signing');
  assert.ok(ct2.json.contract_text.ar.includes('الإصدار الرابع'), 'new contract text for new signings');
  assert.equal(ct2.json.previous_contracts[0].terms_version, '3', 'signed snapshot kept');
  assert.equal(ct2.json.previous_contracts[0].id_number, '1045678901', 'previous own contract still shows full id');
  assert.ok(ct2.json.previous_contracts[0].snapshot.contract_ar.includes('مخصص للإصدار الثالث'), 'signed agreement immutable');
  assert.ok(ct2.json.previous_contracts[0].snapshot.terms_ar.includes('الثالث'), 'old snapshot unchanged');
  assert.equal((await c.post('/api/aff/login', { email: REG.email, password: 'x' }, { 'sec-fetch-site': 'cross-site' })).status, 403, 'cross-site POST refused');
});

test('Affiliate email (owner 6.122): admin notice on registration; forgot/reset/change hardening', async () => {
  const drain = async () => { const ev = require('../src/core/events'); while (await ev.runOnce(pool)) { /* until empty */ } };
  await drain(); // flush earlier events so counts below are this test's only
  // the email rule is seeded (migration 052) and recipients are configurable
  const rules = await admin('GET', '/notification-rules');
  const seeded = rules.json.rules.find(r => r.event_type === 'affiliate.registered' && r.channel === 'email');
  assert.ok(seeded && seeded.active, 'affiliate.registered email rule seeded active');
  assert.deepEqual(seeded.roles, ['super_admin', 'marketing_manager']);
  await admin('PUT', '/notification-rules', { event_type: 'affiliate.registered', channel: 'email', active: true,
    roles: ['super_admin', 'marketing_manager'], emails: ['alerts@nx.test'], to_assigned: false });

  const NEW = { ...REG, full_name: 'سارة العتيبي', email: 'sara@example.com', phone: '0553334444',
    password: 'Cedar-bridge-8812', channels: ['youtube', 'whatsapp'], website: 'https://sara.example',
    social_profiles: ['https://x.com/sara'], experience: 'ثلاث سنوات في تسويق الخدمات للشركات.' };
  const c = client();
  const sentBefore = sent.length;
  assert.equal((await c.post('/api/aff/register', NEW)).status, 200);
  const verifyMail = sent.slice(sentBefore).find(m => m.to === NEW.email);
  assert.ok(verifyMail, 'verification email sent to the marketer');
  assert.match(verifyMail.html, /assets\/images\/logo\.png/, 'marketer email uses the branded frame');
  assert.match(verifyMail.html, /#0B2545/, 'branded title card');
  const prof = (await pool.query(`SELECT p.id FROM affiliate_profiles p JOIN users u ON u.id=p.user_id WHERE u.email=$1`, [NEW.email])).rows[0];

  await drain();
  const adminMails = sent.slice(sentBefore).filter(m => /طلب انضمام مسوق جديد/.test(m.subject || ''));
  assert.deepEqual(adminMails.map(m => m.to).sort(), ['alerts@nx.test', 'owner@nx.test'],
    'admin email to the configured role holder and the extra address');
  const am = adminMails[0];
  assert.match(am.html, /#0B2545/, 'same beautiful notice template as new-request email');
  for (const needle of ['سارة العتيبي', NEW.email, '+966553334444', 'YouTube', 'واتساب', 'ثلاث سنوات',
    `https://nx.sa/admin/#/affiliates/${prof.id}`, 'مراجعة طلب المسوق', 'بانتظار تأكيد البريد'])
    assert.ok(am.html.includes(needle) || am.text.includes(needle), `admin email carries ${needle}`);
  const adminTotal = sent.filter(m => /طلب انضمام مسوق جديد/.test(m.subject || '')).length;
  await drain();
  assert.equal(sent.filter(m => /طلب انضمام مسوق جديد/.test(m.subject || '')).length, adminTotal,
    'outbox replay does not re-email the team');
  // duplicate registration: same answer, no second application, no second admin email
  assert.equal((await c.post('/api/aff/register', NEW)).status, 200);
  await drain();
  assert.equal(sent.filter(m => /طلب انضمام مسوق جديد/.test(m.subject || '')).length, adminTotal,
    'duplicate registration sends no second admin email');

  // forgot before email confirmation and for unknown addresses: identical
  // answer, no reset link either way (no account discovery)
  const resetMails = () => sent.filter(m => m.to === NEW.email && /reset\?token/.test(m.text));
  const f1 = await c.post('/api/aff/forgot', { email: NEW.email });
  const f2 = await c.post('/api/aff/forgot', { email: 'ghost@example.com' });
  assert.equal(f1.status, 200); assert.deepEqual(f1.json, f2.json);
  assert.equal(resetMails().length, 0, 'no reset link for an unverified applicant');

  // confirm (auto-approval is on from the previous test) and open two sessions
  const vClient = client();
  const v = await vClient.get(linkFrom(sent.filter(m => m.to === NEW.email && /verify\?token/.test(m.text)).pop()));
  assert.equal(v.status, 303);
  const aClient = client();
  assert.equal((await aClient.post('/api/aff/login', { email: NEW.email, password: NEW.password })).status, 200);

  // forgot: branded email, correct URL, stated lifetime
  assert.equal((await c.post('/api/aff/forgot', { email: NEW.email, lang: 'ar' })).status, 200);
  assert.equal(resetMails().length, 1, 'recovery email arrives');
  const rm = resetMails()[0];
  assert.equal(rm.subject, 'إعادة تعيين كلمة المرور — NX Solutions');
  assert.match(rm.html, /assets\/images\/logo\.png/);
  assert.match(rm.text, /60 دقيقة/);
  const token = /token=([\w-]+)/.exec(rm.text)[1];
  assert.ok(rm.html.includes(`https://nx.sa/affiliate/reset?token=${token}`), 'CTA carries the reset URL');
  const row = (await pool.query(`SELECT * FROM user_tokens WHERE purpose='reset_password' ORDER BY created_at DESC LIMIT 1`)).rows[0];
  assert.notEqual(row.token_hash, token, 'only the token hash is stored');
  assert.ok(new Date(row.expires_at) - Date.now() > 55 * 60e3 && new Date(row.expires_at) - Date.now() <= 60 * 60e3, 'one-hour expiry');

  // immediate repeat is throttled per account: same answer, no second mail,
  // and the first link stays alive
  assert.equal((await c.post('/api/aff/forgot', { email: NEW.email })).status, 200);
  assert.equal(resetMails().length, 1, 'per-account throttle stops inbox flooding');

  // weak (contains the email name) and reused passwords are refused without
  // burning the link; then the reset succeeds exactly once
  assert.equal((await c.post('/api/aff/reset', { token, password: 'sara-1234567', lang: 'ar' })).status, 422);
  assert.equal((await c.post('/api/aff/reset', { token, password: NEW.password, lang: 'ar' })).status, 422, 'reuse refused');
  assert.equal((await c.post('/api/aff/reset', { token, password: 'Falcon-dune-3310', lang: 'ar' })).status, 200);
  assert.equal((await c.post('/api/aff/reset', { token, password: 'Other-pass-9911', lang: 'ar' })).status, 400, 'single use');
  assert.equal((await vClient.get('/api/aff/me')).status, 401, 'reset ends the verification session');
  assert.equal((await aClient.get('/api/aff/me')).status, 401, 'reset ends every session');
  const eClient = client();
  assert.equal((await eClient.post('/api/aff/login', { email: NEW.email, password: 'Falcon-dune-3310' })).status, 200, 'new password signs in');
  for (const action of ['auth.password_reset_requested', 'auth.password_reset'])
    assert.ok((await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action=$1`, [action])).rows[0].n >= 1, `${action} audited`);

  // an expired link is refused (backdate past the per-minute throttle first)
  await pool.query(`UPDATE user_tokens SET created_at = now() - interval '2 minutes' WHERE purpose='reset_password'`);
  await c.post('/api/aff/forgot', { email: NEW.email });
  assert.equal(resetMails().length, 2);
  const token2 = /token=([\w-]+)/.exec(resetMails()[1].text)[1];
  await pool.query(`UPDATE user_tokens SET expires_at = now() - interval '1 minute'
    WHERE purpose='reset_password' AND used_at IS NULL`);
  const expired = await c.post('/api/aff/reset', { token: token2, password: 'Harbor-light-2210', lang: 'en' });
  assert.equal(expired.status, 400); assert.equal(expired.json.code, 'invalid_token');
  assert.match(expired.json.error, /invalid or has expired/, 'error follows the page language');

  // signed-in change: other sessions end, the current one stays, an
  // outstanding reset link dies, reuse is refused
  await pool.query(`UPDATE user_tokens SET created_at = now() - interval '2 minutes' WHERE purpose='reset_password'`);
  await c.post('/api/aff/forgot', { email: NEW.email });
  const token3 = /token=([\w-]+)/.exec(resetMails()[2].text)[1];
  const dClient = client();
  assert.equal((await dClient.post('/api/aff/login', { email: NEW.email, password: 'Falcon-dune-3310' })).status, 200);
  assert.equal((await eClient.post('/api/aff/password', { current: 'wrong-pass-123', password: 'Oasis-palm-7788' })).status, 403);
  assert.equal((await eClient.post('/api/aff/password', { current: 'Falcon-dune-3310', password: 'Falcon-dune-3310' })).status, 422, 'reuse refused');
  const changed = await eClient.post('/api/aff/password', { current: 'Falcon-dune-3310', password: 'Oasis-palm-7788' });
  assert.equal(changed.status, 200, changed.text);
  assert.ok(changed.json.other_sessions_ended >= 1);
  assert.equal((await dClient.get('/api/aff/me')).status, 401, 'other session ended by the change');
  assert.equal((await eClient.get('/api/aff/me')).status, 200, 'current session stays signed in');
  assert.equal((await c.post('/api/aff/reset', { token: token3, password: 'Harbor-light-2210' })).status, 400,
    'password change kills outstanding reset links');
  assert.equal((await client().post('/api/aff/login', { email: NEW.email, password: 'Falcon-dune-3310' })).status, 401, 'old password dead');
  assert.equal((await client().post('/api/aff/login', { email: NEW.email, password: 'Oasis-palm-7788' })).status, 200, 'changed password signs in');

  // English recovery mail: subject, language in the URL is added by the
  // service for English marketers; the template itself is branded
  const mailer = require('../src/services/mailer');
  const en = mailer.passwordResetMail({ lang: 'en', name: 'Sara', minutes: 60,
    url: 'https://nx.sa/affiliate/reset?token=abc&lang=en', logo: 'https://nx.sa/assets/images/logo.png' });
  assert.equal(en.subject, 'Reset your password — NX Solutions');
  assert.ok(en.html.includes('lang=en') && en.text.includes('60 minutes'));
  assert.equal(require('../src/modules/affiliates/service').resetTokenMinutes(), 60);
});

test('Affiliate portal language (owner 6.122): header switch only, offers convert with the portal', async () => {
  // publish the English pair of the Arabic fixture offer
  const doc = { summary: 'A test affiliate program page explaining the service, who it is for, and the value it gives a Saudi business clearly.',
    conversion: { primary_goal: 'book_demo' },
    seo: { title: 'Shipping page test | NX', description: 'A test page for the NX affiliate program explaining the service and who it is for, with a clear invitation to book a demo.',
      primary_keyword: 'shipping test' },
    strategy: { objective: 'book demos', icp: 'companies', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo',
      traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    card: { summary: 'An integrated system for shipping and parcel companies in Saudi Arabia.' },
    affiliate: { enabled: true, marketing_notes: 'Focus on mid-size shipping companies.' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'Shipping page headline for the test', subheadline: 'Description.', primary_cta: { label: 'Book a platform demo', action: 'form', href: 'demo', goal: 'book_demo' } } },
      { id: 'demo', type: 'lead_form', purpose: 'conversion', props: { heading: 'Book a demo', form_key: 'demo', privacy_note: H.PRIVACY } }] };
  const p = await L.createPage(actorMgr, { slug: 'shipping-en', lang: 'en', page_type: 'saas', internal_name: 'shipping-en', doc: H.compliantLanding(doc) });
  await L.submitQualityReview(actorMgr, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(actorMgr, p.id, {});

  const c = client();
  assert.equal((await c.post('/api/aff/login', { email: 'sara@example.com', password: 'Oasis-palm-7788' })).status, 200);
  const en = (await c.get('/api/aff/library?lang=en')).json;
  assert.ok(en.items.length >= 1 && en.items.every(x => x.lang === 'en'), 'English portal gets English offers only');
  assert.ok(en.items.some(x => x.slug === 'shipping-en'));
  assert.ok(!en.items.some(x => x.slug === 'shipping'), 'no Arabic offer mixed into the English portal');
  assert.equal(en.pairs.shipping, 'shipping-en', 'Arabic deep link converts to its English pair');
  const arPageId = (await pool.query(`SELECT id FROM landing_pages WHERE slug='shipping'`)).rows[0].id;
  assert.equal(en.pairs[String(arPageId)], 'shipping-en');
  const ar = (await c.get('/api/aff/library?lang=ar')).json;
  assert.ok(ar.items.every(x => x.lang === 'ar') && ar.items.some(x => x.slug === 'shipping'));
  assert.equal(ar.pairs['shipping-en'], 'shipping', 'English deep link converts back to Arabic');
  const all = (await c.get('/api/aff/library')).json;
  assert.ok(all.items.some(x => x.slug === 'shipping') && all.items.some(x => x.slug === 'shipping-en'),
    'internal unfiltered library still sees both (short-link creation)');

  // the shipped portal script: header pill is the only language switch
  const js = (await c.get('/affiliate/_a/affiliate.js')).text;
  assert.match(js, /aff-lang-pill/, 'header language switch remains');
  assert.match(js, /\/library\?lang=' \+ L/, 'offers fetched in the portal language');
  assert.doesNotMatch(js, /aff-lang-toggle|English version|النسخة العربية/, 'no offers toggle, no per-offer version button');
  assert.match(js, /removeItem\('nx-aff-offer-lang'\)/, 'legacy stored offer language dropped');
});
