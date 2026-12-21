'use strict';
/* M3: tracking engine, short links, 90-day First Valid Affiliate Touch (Spec §39–§43, §52, §55, §61 Attribution). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, L, T, actorMgr, adminCookie, pageId, aiToken;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

// A tiny browser: keeps cookies, sends a real UA, does not follow redirects.
function browser(extraHeaders = {}) {
  const jar = {};
  const cookieHeader = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => {
    for (const c of r.headers.getSetCookie ? r.headers.getSetCookie() : []) {
      const [kv, ...attrs] = c.split(';'); const i = kv.indexOf('=');
      const k = kv.slice(0, i).trim(); const v = kv.slice(i + 1).trim();
      if (attrs.some(a => /expires=Thu, 01 Jan 1970/i.test(a)) || v === '') delete jar[k]; else jar[k] = v;
    }
    return r;
  };
  return {
    jar,
    get: (p, h = {}) => fetch(base + p, { redirect: 'manual', headers: { 'user-agent': UA, 'sec-fetch-dest': 'document', ...extraHeaders, ...h, cookie: cookieHeader() } }).then(take),
    beacon: (body, h = {}) => fetch(base + '/t/e', { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...extraHeaders, ...h, cookie: cookieHeader() }, body: JSON.stringify(body) }).then(take),
  };
}
async function affiliate(code, status = 'active', userId = null) {
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ($1,$2,$3) RETURNING id`, [code, status, userId])).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, code]);
  return p.id;
}
const attrs = async (vid) => (await pool.query(`SELECT a.*, c.code FROM affiliate_attributions a JOIN affiliate_codes c ON c.id=a.code_id WHERE visitor_id=$1 ORDER BY id`, [vid])).rows;
const touches = async (vid) => (await pool.query(`SELECT outcome, reason, code_raw FROM attribution_touchpoints WHERE visitor_id=$1 ORDER BY id`, [vid])).rows;
async function req(method, path, body, cookie = adminCookie) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  const app = require('../src/app');
  users = require('../src/core/users');
  L = require('../src/modules/landing/service');
  T = require('../src/modules/tracking/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const { systemActor } = require('../src/core/actor');
  actorMgr = systemActor('test');
  actorMgr.permissions = new Set(['landing.read', 'landing.write', 'landing.publish', 'hub.manage', 'tracking.read', 'tracking.write', 'settings.manage', 'referrals.read']);
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  // a real published page to send traffic to
  const doc = { summary: 'صفحة اختبار للتتبع تشرح الخدمة ولمن هي والقيمة التي تقدمها بوضوح للعميل في السعودية.', conversion: { primary_goal: 'book_demo' },
    seo: { title: 'صفحة اختبار التتبع | NX', description: 'صفحة اختبار التتبع والإسناد في منصة NX، تشرح الخدمة ولمن هي والقيمة التي تقدمها، مع دعوة واضحة لحجز عرض توضيحي.', primary_keyword: 'اختبار التتبع' },
    strategy: { objective: 'حجز عروض', icp: 'شركات', awareness_level: 'solution_aware', primary_conversion_goal: 'book_demo', traffic_source: 'affiliate', copy_framework: 'PAS', pain_points: ['x'], value_proposition: 'y' },
    sections: [
      { id: 'hero', type: 'hero', purpose: 'attention', props: { headline: 'عنوان صفحة اختبار التتبع', subheadline: 'وصف.', primary_cta: { label: 'احجز عرضا توضيحيا للمنصة', action: 'link', href: '/ar/contact/', goal: 'book_demo' } } },
      { id: 'final', type: 'cta_banner', purpose: 'conversion', props: { heading: 'ابدأ الآن', primary_cta: { label: 'احجز عرضا توضيحيا للمنصة', action: 'link', href: '/ar/contact/', goal: 'book_demo' } } }] };
  const p = await L.createPage(actorMgr, { slug: 'tracked-page', lang: 'ar', page_type: 'saas', internal_name: 'Tracked', doc: H.compliantLanding(doc) });
  pageId = p.id;
  await L.submitQualityReview(actorMgr, p.id, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
  await L.publishPage(actorMgr, p.id, { pair_override_reason: 'test fixture: single-language page' });
  await affiliate('NX-A1001'); await affiliate('NX-A2002'); await affiliate('NX-S0001', 'suspended');
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('S61 Attribution: valid affiliate link starts a 90-day First Valid Touch window; canonical and HTML unchanged', async () => {
  const b = browser();
  const r = await b.get('/landing/tracked-page/?ref=nx-a1001&utm_source=linkedin&utm_campaign=q1');
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /<link rel="canonical" href="https:\/\/nx.sa\/landing\/tracked-page\/">/);
  assert.doesNotMatch(html, /NX-A1001|utm_source/i, 'no tracking data in the page');
  assert.match(r.headers.get('cache-control'), /private|no-store/, 'a response that sets the visitor cookie is not shared-cached');
  const vid = b.jar.nx_vid; assert.ok(T.isUuid(vid));
  const [a] = await attrs(vid);
  assert.equal(a.status, 'active'); assert.equal(a.code, 'NX-A1001'); assert.equal(a.window_days, 90); assert.equal(a.policy_version, 1);
  const days = (new Date(a.expires_at) - new Date(a.touched_at)) / 864e5;
  assert.ok(Math.abs(days - 90) < 0.01);
  const v = (await pool.query('SELECT * FROM visits WHERE visitor_id=$1', [vid])).rows;
  assert.equal(v.length, 1); assert.equal(v[0].utm_source, 'linkedin');
  // plain request without params is still publicly cacheable
  const plain = await browser().get('/landing/tracked-page/');
  assert.match(plain.headers.get('cache-control'), /public/);
  assert.equal(plain.headers.getSetCookie().length, 0);
});

test('S61 Attribution: direct return, page-to-page, other affiliate within window, repeats never extend', async () => {
  const b = browser();
  await b.get('/landing/tracked-page/?ref=NX-A1001');
  const vid = b.jar.nx_vid;
  const first = (await attrs(vid))[0];
  await b.get('/landing/tracked-page/');                       // direct return
  await b.beacon({ type: 'page_view', page_id: pageId, path: '/landing/', query: '' }); // another page
  await b.get('/landing/tracked-page/?ref=NX-A2002');           // another affiliate
  await b.get('/landing/tracked-page/?ref=NX-A1001&utm_source=x'); // repeat click, new visit
  const all = await attrs(vid);
  assert.equal(all.length, 1, 'still one attribution');
  assert.equal(all[0].code, 'NX-A1001');
  assert.equal(String(all[0].expires_at), String(first.expires_at), 'repeat click did not extend the window');
  const out = (await touches(vid)).map(t => t.outcome);
  assert.deepEqual(out, ['attributed', 'kept_existing', 'repeat']);
});

test('S61 Attribution: expiry after the window without a lead; a new valid touch starts a new window', async () => {
  const b = browser();
  await b.get('/landing/tracked-page/?ref=NX-A1001');
  const vid = b.jar.nx_vid;
  await pool.query(`UPDATE affiliate_attributions SET touched_at=now()-interval '91 days', expires_at=now()-interval '1 day' WHERE visitor_id=$1`, [vid]);
  assert.equal(await T.expireAttributions() >= 1, true);
  assert.equal((await attrs(vid))[0].status, 'expired');
  assert.equal(await T.activeAttribution(pool, vid), null);
  await b.get('/landing/tracked-page/?ref=NX-A2002');
  const all = await attrs(vid);
  assert.deepEqual(all.map(a => [a.code, a.status]), [['NX-A1001', 'expired'], ['NX-A2002', 'active']]);
});

test('S61 Attribution: a locked attribution (lead inside the window) survives the 90 days', async () => {
  const b = browser();
  await b.get('/landing/tracked-page/?ref=NX-A1001');
  const vid = b.jar.nx_vid;
  // M4 sets locked_at when a confirmed lead is recorded inside the window (day 70 in the spec example)
  await pool.query(`UPDATE affiliate_attributions SET touched_at=now()-interval '110 days', expires_at=now()-interval '20 days', locked_at=now()-interval '40 days' WHERE visitor_id=$1`, [vid]);
  await T.expireAttributions();
  const a = await T.activeAttribution(pool, vid);
  assert.ok(a && a.locked_at, 'payment on day 110 still belongs to the affiliate (§42 example)');
  await b.get('/landing/tracked-page/?ref=NX-A2002');
  assert.equal((await attrs(vid)).length, 1, 'locked attribution cannot be taken by another affiliate');
});

test('invalid codes, suspended affiliates, bots, cookie stuffing and self-referral never attribute (§52)', async () => {
  const b = browser();
  await b.get('/landing/tracked-page/?ref=NOPE-0000');
  await b.get('/landing/tracked-page/?ref=NX-S0001');
  const vid = b.jar.nx_vid;
  assert.equal((await attrs(vid)).length, 0);
  assert.deepEqual((await touches(vid)).map(t => t.outcome), ['invalid', 'invalid']);
  await b.get('/landing/tracked-page/?ref=NX-A1001'); // invalid touches did not block the first VALID touch
  assert.equal((await attrs(vid))[0].code, 'NX-A1001');

  const bot = browser({ 'user-agent': 'facebookexternalhit/1.1' });
  await bot.get('/landing/tracked-page/?ref=NX-A1001');
  assert.equal(bot.jar.nx_vid, undefined, 'bots get no visitor id');
  const botTouch = (await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE visitor_id IS NULL ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(botTouch.outcome, 'bot');

  const stuffer = browser();
  await stuffer.get('/landing/tracked-page/?ref=NX-A1001', { 'sec-fetch-dest': 'image' });
  assert.equal((await attrs(stuffer.jar.nx_vid)).length, 0, 'hidden image/iframe loads do not attribute');

  const u = await users.createUser({ email: 'self@nx.test', full_name: 'Self', password: 'self-pass-1234', roles: ['affiliate'] });
  await pool.query(`UPDATE users SET status='active', email_verified_at=now() WHERE id=$1`, [u.id]);
  await affiliate('NX-SELF1', 'active', u.id);
  const { token } = await users.login('self@nx.test', 'self-pass-1234', null, 'affiliate');
  const self = browser();
  self.jar.nx_aff = token;
  await self.get('/landing/tracked-page/?ref=NX-SELF1');
  const t = await touches(self.jar.nx_vid);
  assert.equal(t[0].outcome, 'invalid'); assert.equal(t[0].reason, 'self-referral');
});

test('suspicious click bursts from one network are classified and do not attribute', async () => {
  await pool.query(`UPDATE settings SET value = value || '{"suspicious_clicks_per_hour":3}' WHERE key='hub_tracking'`);
  for (let i = 0; i < 4; i++) await browser().get('/landing/tracked-page/?ref=NX-A2002');
  const last = (await pool.query(`SELECT outcome FROM attribution_touchpoints WHERE code_raw='NX-A2002' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(last.outcome, 'suspicious');
  await pool.query(`UPDATE settings SET value = value || '{"suspicious_clicks_per_hour":20}' WHERE key='hub_tracking'`);
});

test('S61 Attribution: opt-out / GPC and deleted cookies are handled without guessing identity', async () => {
  const o = browser();
  o.jar.nx_track = '0';
  await o.get('/landing/tracked-page/?ref=NX-A1001');
  assert.equal(o.jar.nx_vid, undefined, 'no visitor cookie after opt-out');
  const g = browser({ 'sec-gpc': '1' });
  await g.get('/landing/tracked-page/?ref=NX-A1001');
  assert.equal(g.jar.nx_vid, undefined, 'Global Privacy Control is honoured');
  const n = (await pool.query(`SELECT count(*)::int AS n FROM attribution_touchpoints WHERE outcome='opted_out'`)).rows[0].n;
  assert.ok(n >= 2);
  const c = browser();
  await c.get('/landing/tracked-page/?ref=NX-A1001');
  const first = c.jar.nx_vid;
  delete c.jar.nx_vid;                                         // user clears cookies
  await c.get('/landing/tracked-page/');
  assert.notEqual(c.jar.nx_vid, first, 'a cleared cookie is a new visitor; no fingerprint recovery');
  assert.equal(await T.activeAttribution(pool, c.jar.nx_vid || '00000000-0000-4000-8000-000000000000'), null);
  // consent endpoint
  const r = await fetch(base + '/t/consent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"allow":false}' });
  assert.equal(r.status, 204); assert.match(r.headers.getSetCookie().join(';'), /nx_track=0/);
});

test('short links: /go keeps params + affiliate code, one click = one visit, open redirect blocked, history kept', async () => {
  const bad = await req('POST', '/api/hub/tracking/links', { name: 'x', destination: 'https://evil.example/' });
  assert.equal(bad.status, 400);
  for (const d of ['//evil.example/', '/\\evil.example', 'javascript:alert(1)']) assert.equal((await req('POST', '/api/hub/tracking/links', { name: 'x', destination: d })).status, 400, d);
  assert.equal((await req('POST', '/api/hub/tracking/links', { name: 'x', page: 'tracked-page', params: { ref: 'NX-A1001' } })).status, 400, 'ref only via affiliate_code');
  assert.equal((await req('POST', '/api/hub/tracking/links', { name: 'x', page: 'tracked-page', params: { campaign_owner: 'a' } })).status, 400, 'custom params need the allowlist');
  assert.equal((await req('POST', '/api/hub/tracking/parameters', { action: 'upsert', key: 'campaign_owner', description: 'internal owner' })).status, 200);
  const link = await req('POST', '/api/hub/tracking/links', { name: 'LinkedIn post 1', page: 'tracked-page', channel: 'linkedin', affiliate_code: 'NX-A1001',
    params: { utm_source: 'linkedin', utm_medium: 'social', utm_campaign: 'launch', campaign_owner: 'growth' } });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  assert.match(link.json.short_url, /^https:\/\/nx\.sa\/go\/[A-Za-z0-9]{6}$/);
  const b = browser();
  const r = await b.get(`/go/${link.json.code}?utm_content=video&utm_source=override-attempt`);
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'), base);
  assert.equal(loc.pathname, '/landing/tracked-page/');
  assert.equal(loc.searchParams.get('utm_source'), 'linkedin', 'link params win');
  assert.equal(loc.searchParams.get('utm_content'), 'video', 'incoming utm preserved');
  assert.equal(loc.searchParams.get('campaign_owner'), 'growth');
  assert.equal(loc.searchParams.get('ref'), 'NX-A1001');
  // social preview crawler on the short link gets the destination OG tags
  // (owner 6.148); a human still gets the attributed 302 above
  const prev = await browser({ 'user-agent': 'facebookexternalhit/1.1' }).get(`/go/${link.json.code}`);
  assert.equal(prev.status, 200);
  const prevHtml = await prev.text();
  assert.match(prevHtml, /property="og:image" content="https:\/\/pub-c9deab024d154a8e802f9651f954ec00\.r2\.dev\/hub\/landing\/test-og-1200x630\.jpg"/);
  assert.match(prevHtml, /property="og:image:width" content="1200"/);
  assert.match(prevHtml, /rel="canonical" href="https:\/\/nx\.sa\/landing\/tracked-page\/"/);
  await b.get(loc.pathname + loc.search);                       // the landing page the link opened
  const vid = b.jar.nx_vid;
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM visits WHERE visitor_id=$1', [vid])).rows[0].n, 1, 'short link + landing page = one visit');
  assert.deepEqual((await touches(vid)).map(t => t.outcome), ['attributed']);
  assert.equal((await attrs(vid))[0].link_id, String(link.json.id));
  // destination change keeps history and past clicks
  const up = await req('PATCH', `/api/hub/tracking/links/${link.json.code}`, { destination: '/ar/contact/' });
  assert.equal(up.status, 200);
  const got = await req('GET', `/api/hub/tracking/links/${link.json.id}`);
  assert.equal(got.json.history.length, 1); assert.equal(got.json.history[0].before.destination, '/landing/tracked-page/');
  assert.equal(got.json.clicks, 1); assert.equal(got.json.human_clicks, 1);
  await assert.rejects(pool.query('DELETE FROM tracking_link_history'), /append-only/);
  // paused link still opens the page but does not attribute
  await req('PATCH', `/api/hub/tracking/links/${link.json.id}`, { status: 'paused' });
  const p = browser();
  const pr = await p.get(`/go/${link.json.code}`);
  assert.equal(pr.status, 302); assert.equal(pr.headers.get('location'), '/ar/contact/');
  assert.equal(p.jar.nx_vid, undefined);
  assert.equal((await browser().get('/go/ZZZZZZ')).status, 404);
});

test('link destinations: sections of the site + published landing pages; site page links work end to end (owner 6.57)', async () => {
  const d = await req('GET', '/api/hub/tracking/destinations');
  assert.equal(d.status, 200, JSON.stringify(d.json));
  const keys = d.json.groups.map(g => g.key);
  assert.equal(keys[0], 'landing', 'landing pages first');
  for (const k of ['home', 'services', 'solutions', 'sectors', 'contact', 'hub']) assert.ok(keys.includes(k), k);
  const group = (k) => d.json.groups.find(g => g.key === k);
  assert.deepEqual(group('landing').pages.find(p => p.page === 'tracked-page'), { path: '/landing/tracked-page/', name: group('landing').pages.find(p => p.page === 'tracked-page').name, lang: 'ar', page: 'tracked-page' });
  assert.ok(group('sectors').pages.some(p => p.path === '/ar/sectors/fintech/' && p.lang === 'ar'));
  assert.ok(group('sectors').pages.every(p => /^\/(ar|en)\/sectors\//.test(p.path)));
  const en = await req('GET', '/api/hub/tracking/destinations?lang=en');
  assert.ok(en.json.groups.every(g => g.pages.every(p => p.lang === 'en')), 'lang filter');
  assert.ok(!en.json.groups.some(g => g.key === 'landing'), 'no English landing page published yet');
  // the MCP identity can read the list too
  const rpc = await (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_tracking_destinations', arguments: { lang: 'ar' } } }) })).json();
  assert.ok(!rpc.result.isError, JSON.stringify(rpc));
  assert.ok(JSON.parse(rpc.result.content[0].text).groups.some(g => g.key === 'sectors'));
  // a link to a sector page redirects there with its params
  const link = await req('POST', '/api/hub/tracking/links', { name: 'Fintech sector, LinkedIn', destination: '/ar/sectors/fintech/', channel: 'linkedin', params: { utm_source: 'linkedin', utm_campaign: 'sectors_fintech' } });
  assert.equal(link.status, 200, JSON.stringify(link.json));
  assert.equal(link.json.page_id, null);
  const r = await browser().get(`/go/${link.json.code}`);
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'), base);
  assert.equal(loc.pathname, '/ar/sectors/fintech/'); assert.equal(loc.searchParams.get('utm_campaign'), 'sectors_fintech');
  // a landing URL given as destination is tied to its page (per-page stats)
  const viaPath = await req('POST', '/api/hub/tracking/links', { name: 'by path', destination: '/landing/tracked-page/' });
  assert.equal(viaPath.json.page_id, Number(pageId));
  // root destination '/' is the company home page (owner 6.134): it used to
  // pass validation then fail the DB check as a bare "Server error"
  const root = await req('POST', '/api/hub/tracking/links', { name: 'رابط الشركة في توقيع الإيميل', destination: '/', channel: 'email',
    params: { utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'home' } });
  assert.equal(root.status, 200, JSON.stringify(root.json));
  assert.equal(root.json.destination, '/');
  const rr = await browser().get(`/go/${root.json.code}`);
  assert.equal(rr.status, 302);
  assert.equal(new URL(rr.headers.get('location'), base).pathname, '/');
  // invalid destinations answer in Arabic, never a bare server error
  const badDest = await req('POST', '/api/hub/tracking/links', { name: 'x', destination: 'https://evil.example/' });
  assert.equal(badDest.status, 400);
  assert.match(badDest.json.error, /الوجهة يجب أن تكون مسارًا داخل nx\.sa/);
});

test('beacon: same-origin only, records page views and CTA clicks; WhatsApp click is not a lead', async () => {
  const b = browser();
  assert.equal((await b.beacon({ type: 'page_view', page_id: pageId, path: '/landing/tracked-page/' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await b.beacon({ type: 'evil', page_id: pageId })).status, 400);
  assert.equal((await b.beacon({ type: 'page_view', page_id: pageId, path: '/landing/tracked-page/', query: 'utm_source=google&gclid=abc', referrer: 'https://www.google.com/' })).status, 204);
  assert.equal((await b.beacon({ type: 'cta_click', page_id: pageId, action: 'whatsapp', goal: 'whatsapp_inquiry', cta: 'تواصل' })).status, 204);
  const vid = b.jar.nx_vid;
  const ev = (await pool.query('SELECT type, data FROM tracking_events WHERE visitor_id=$1 ORDER BY id', [vid])).rows;
  assert.deepEqual(ev.map(e => e.type), ['page_view', 'cta_click']);
  assert.equal(ev[1].data.action, 'whatsapp');
  const v = (await pool.query('SELECT * FROM visitors WHERE id=$1', [vid])).rows[0];
  assert.equal(v.first_source.utm_source, 'google'); assert.equal(v.first_source.click_ids.gclid, 'abc'); assert.equal(v.first_source.referrer_host, 'www.google.com');
  assert.equal((await attrs(vid)).length, 0, 'marketing attribution is separate from affiliate attribution');
  // CTA clicks never carry an affiliate touch
  await b.beacon({ type: 'cta_click', page_id: pageId, query: 'ref=NX-A1001' });
  assert.equal((await attrs(vid)).length, 0);
});

test('policy change is a new version and never retroactive (D-13); affiliate-disabled pages do not attribute (§38)', async () => {
  const before = browser();
  await before.get('/landing/tracked-page/?ref=NX-A1001');
  const p = await req('POST', '/api/hub/tracking/policy', { window_days: 60, note: 'test' });
  assert.equal(p.status, 200); assert.equal(p.json.version, 2);
  assert.equal((await req('POST', '/api/hub/tracking/policy', { window_days: 0 })).status, 400);
  const after = browser();
  await after.get('/landing/tracked-page/?ref=NX-A1001');
  assert.equal((await attrs(before.jar.nx_vid))[0].window_days, 90, 'existing attribution keeps its policy');
  assert.equal((await attrs(after.jar.nx_vid))[0].window_days, 60);
  assert.equal((await attrs(after.jar.nx_vid))[0].policy_version, 2);
  await req('POST', '/api/hub/tracking/policy', { window_days: 90, note: 'back to spec default' });

  const page = await L.getPage(actorMgr, pageId);
  await L.updatePage(actorMgr, pageId, { doc: { ...page.doc, affiliate: { enabled: false } } });
  await L.publishPage(actorMgr, pageId, { override_reason: 'test: editorial review is per content version' }).catch(async () => {
    await L.submitQualityReview(actorMgr, pageId, { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } });
    await L.publishPage(actorMgr, pageId, {});
  });
  const d = browser();
  await d.get('/landing/tracked-page/?ref=NX-A1001');
  const t = await touches(d.jar.nx_vid);
  assert.equal(t[0].outcome, 'invalid'); assert.match(t[0].reason, /disabled/);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM affiliate_attributions')).rows[0].n > 0, true, 'disabling marketing keeps historic attributions');
});

test('stats, URL builder, visitor trail and MCP tools use the same service', async () => {
  const s = await req('GET', `/api/hub/tracking/stats?page=tracked-page&days=7`);
  assert.equal(s.status, 200); assert.ok(s.json.visits > 0 && s.json.visitors > 0);
  assert.ok(s.json.affiliate_touches.some(x => x.outcome === 'attributed'));
  const u = await req('POST', '/api/hub/tracking/build-url', { page: 'tracked-page', params: { utm_source: 'newsletter' }, affiliate_code: 'nx-a1001' });
  assert.equal(u.json.url, 'https://nx.sa/landing/tracked-page/?utm_source=newsletter&ref=NX-A1001');
  assert.equal(u.json.canonical, 'https://nx.sa/landing/tracked-page/');
  const vid = (await pool.query(`SELECT visitor_id FROM affiliate_attributions LIMIT 1`)).rows[0].visitor_id;
  const trail = await req('GET', `/api/hub/tracking/visitors/${vid}`);
  assert.ok(trail.json.touchpoints.length >= 1 && trail.json.visits.length >= 1);
  const call = async (name, args) => {
    const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    return (await r.json()).result;
  };
  const created = await call('create_tracking_link', { name: 'Google Ads A', page: 'tracked-page', channel: 'google_ads', params: { utm_source: 'google', utm_medium: 'cpc' } });
  assert.ok(!created.isError, JSON.stringify(created));
  assert.match(created.structuredContent.short_url, /\/go\//);
  const listed = await call('list_tracking_links', { page: 'tracked-page' });
  assert.ok(listed.structuredContent.items.length >= 2);
  const pol = await call('get_tracking_stats', { page: 'tracked-page' });
  assert.ok(!pol.isError);
  const audit = (await pool.query(`SELECT channel FROM audit_logs WHERE action='tracking_link.create' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(audit.channel, 'mcp');
});
