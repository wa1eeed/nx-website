'use strict';
/* M8: the static site's own forms and ?ref= capture go to the Hub (same origin),
 * replacing the legacy api.nx.sa calls (D-14, D-15). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const post = async (p, b) => { const r = take(await fetch(base + p, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/json', accept: 'application/json', 'sec-fetch-site': 'same-origin', cookie: cookie() }, body: JSON.stringify(b) }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {} return { status: r.status, json, text }; };
  return { post };
}
async function affiliate(code) {
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status) VALUES ($1,'active') RETURNING id`, [code])).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,$2)`, [p.id, code]);
  return Number(p.id);
}
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  require('../src/services/mailer').send = async () => ({ ok: true });
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('site form is seeded and records a lead from any site page', async () => {
  const f = (await pool.query(`SELECT key, status FROM forms WHERE key='site-request'`)).rows[0];
  assert.equal(f.status, 'active');
  const r = await client().post('/landing/_form/site-request', { name: 'شركة', email: 'site@corp.example', company: 'Corp', interest: 'launch', message: 'نحتاج متجر', site_form: 'contact', _path: '/ar/contact/', _lang: 'ar' });
  assert.equal(r.status, 200, r.text);
  const l = (await pool.query(`SELECT name, company, interest, affiliate_profile_id FROM hub_leads WHERE email='site@corp.example'`)).rows[0];
  assert.equal(l.company, 'Corp'); assert.equal(l.interest, 'launch'); assert.equal(l.affiliate_profile_id, null, 'no touch, no affiliate');
});

test('?ref= on a static site page is a first valid touch; the site lead is locked to that marketer', async () => {
  const id = await affiliate('NX-S7001');
  const v = client();
  assert.equal((await v.post('/t/e', { type: 'page_view', path: '/ar/services/launch/', query: 'ref=NX-S7001&utm_source=x', referrer: '' })).status, 204);
  const r = await v.post('/landing/_form/site-request', { name: 'عميل محال', phone: '0551234567', site_form: 'product', _path: '/ar/services/launch/', _lang: 'ar' });
  assert.equal(r.status, 200, r.text);
  const l = (await pool.query(`SELECT id, affiliate_profile_id FROM hub_leads WHERE phone LIKE '%551234567'`)).rows[0];
  assert.equal(Number(l.affiliate_profile_id), id);
  assert.ok((await pool.query('SELECT 1 FROM referrals WHERE lead_id=$1 AND profile_id=$2', [l.id, id])).rows[0], 'referral locked');
});

// Owner 6.34: the site request form has a referral code field. A typed code goes through the same
// checks as a link (first valid touch, active code, not self) and opens the referral UNDER REVIEW.
test('a typed referral code with no earlier touch opens a referral under review', async () => {
  const id = await affiliate('NX-S7002');
  const r = await client().post('/landing/_form/site-request', { name: 'كتب كود', email: 'typed@corp.example', referral_code: 'nx-s7002', service: 'launch', sector: 'fintech', stage: 'pre', best_time: 'morning', site_form: 'contact', _path: '/ar/', _lang: 'ar' });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.ref, /^NX-R-/, 'the customer gets the request reference');
  const l = (await pool.query(`SELECT id, affiliate_profile_id, entered_code, entered_code_result FROM hub_leads WHERE email='typed@corp.example'`)).rows[0];
  assert.equal(l.entered_code, 'NX-S7002');
  assert.equal(l.entered_code_result, 'referral_review');
  assert.equal(Number(l.affiliate_profile_id), id);
  const ref = (await pool.query('SELECT status, status_reason FROM referrals WHERE lead_id=$1', [l.id])).rows[0];
  assert.equal(ref.status, 'under_review', 'never an automatic referral');
  assert.match(ref.status_reason, /typed/);
  const sub = (await pool.query(`SELECT data FROM form_submissions WHERE lead_id=$1`, [l.id])).rows[0];
  assert.equal(sub.data.service, 'launch', 'wizard answers are structured fields');
  assert.equal(sub.data.best_time, 'morning');
});

test('a typed code never overrides the first valid touch of another marketer', async () => {
  const first = await affiliate('NX-S7003');
  await affiliate('NX-S7004');
  const v = client();
  assert.equal((await v.post('/t/e', { type: 'page_view', path: '/ar/', query: 'ref=NX-S7003', referrer: '' })).status, 204);
  const r = await v.post('/landing/_form/site-request', { name: 'عميل', email: 'two@corp.example', referral_code: 'NX-S7004', _path: '/ar/', _lang: 'ar' });
  assert.equal(r.status, 200, r.text);
  const l = (await pool.query(`SELECT id, affiliate_profile_id, entered_code_result FROM hub_leads WHERE email='two@corp.example'`)).rows[0];
  assert.equal(l.entered_code_result, 'other_affiliate');
  assert.equal(Number(l.affiliate_profile_id), first, 'the link marketer keeps it');
  assert.equal((await pool.query('SELECT status FROM referrals WHERE lead_id=$1', [l.id])).rows[0].status, 'interested_lead');
});

test('an unknown typed code is kept on the lead and attributes nothing; the live check says so', async () => {
  const r = await client().post('/landing/_form/site-request', { name: 'خطأ', email: 'bad@corp.example', referral_code: 'NOPE-0000', _path: '/ar/', _lang: 'ar' });
  assert.equal(r.status, 200, r.text);
  const l = (await pool.query(`SELECT id, affiliate_profile_id, entered_code_result FROM hub_leads WHERE email='bad@corp.example'`)).rows[0];
  assert.equal(l.entered_code_result, 'invalid');
  assert.equal(l.affiliate_profile_id, null);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM referrals WHERE lead_id=$1', [l.id])).rows[0].n, 0);
  const chk = async (c) => (await (await fetch(base + '/landing/_form/_code?c=' + encodeURIComponent(c))).json()).valid;
  assert.equal(await chk('NOPE-0000'), false);
  assert.equal(await chk('nx-s7003'), true, 'case-insensitive');
  assert.equal(await chk('<script>'), false);
});

test('site requests page: list filtered by form with answers, and headline numbers', async () => {
  const L = require('../src/modules/leads/service');
  const admin = require('../src/core/actor').systemActor('test');
  const list = await L.listLeads(admin, { form: 'site-request' });
  const row = list.items.find(x => x.email === 'typed@corp.example');
  assert.ok(row, 'site request listed');
  assert.equal(row.answers.service, 'launch');
  assert.equal(row.entered_code, 'NX-S7002');
  const withCode = await L.listLeads(admin, { form: 'site-request', code: 'yes' });
  assert.ok(withCode.items.every(x => x.entered_code), 'code filter');
  const st = await L.siteRequestStats(admin, { days: 30 });
  assert.ok(st.total >= 4); assert.ok(st.with_code >= 3);
  assert.ok(st.by_service.some(x => x.value === 'launch'));
  assert.ok(st.code_results.some(x => x.value === 'referral_review'));
});

test('behind the site nginx: nx.sa origin accepted, visitor IP only from a proxy with the secret', async () => {
  const config = require('../src/config');
  const crypto = require('crypto');
  const hash = (ip) => crypto.createHash('sha256').update(config.ipSalt + '|' + ip).digest('hex').slice(0, 32);
  config.proxySecret = 's'.repeat(32);
  const beacon = (headers, q) => fetch(base + '/t/e', { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/json', origin: config.publicOrigin, 'sec-fetch-site': 'same-origin', ...headers },
    body: JSON.stringify({ type: 'page_view', path: '/ar/', query: q, referrer: '' }) });
  try {
    assert.equal((await beacon({ 'x-nx-proxy-secret': config.proxySecret, 'x-nx-client-ip': '203.0.113.9' }, 'utm_source=proxied')).status, 204, 'nx.sa origin passes');
    assert.equal((await beacon({ 'x-nx-proxy-secret': 'x'.repeat(32), 'x-nx-client-ip': '198.51.100.7' }, 'utm_source=spoofed')).status, 204);
    assert.equal((await beacon({ origin: 'https://evil.example' }, 'utm_source=evil')).status, 403, 'foreign origin refused');
    const ip = async (src) => (await pool.query(`SELECT ip_hash FROM visits WHERE utm_source=$1`, [src])).rows[0].ip_hash;
    assert.equal(await ip('proxied'), hash('203.0.113.9'), 'trusted proxy sets the visitor IP');
    assert.notEqual(await ip('spoofed'), hash('198.51.100.7'), 'wrong secret: header ignored');
  } finally { config.proxySecret = null; }
});

test('/landing and /affiliate wear the main site header and footer', async () => {
  // the affiliate dashboard keeps the site chrome
  for (const [path, other] of [['/affiliate/dashboard', '/affiliate/dashboard?lang=en']]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /<nav class="bar" id="bar">/, `${path}: site nav`);
    assert.match(html, /<footer>[\s\S]*<\/footer>/, `${path}: site footer`);
    assert.match(html, /<script src="\/assets\/js\/nx\.js[^"]*" defer><\/script>/, `${path}: site script`);
    assert.ok(html.includes(`<a class="lang" href="${other}">`), `${path}: language switch to ${other}`);
    assert.doesNotMatch(html, /onclick=|class="lp-top"/, `${path}: no inline handlers, no old header`);
  }
  // the public program page and its terms: campaign design system inside the site's own header and footer (owner 6.27)
  for (const [path, other] of [['/affiliate/', '/affiliate/en/'], ['/affiliate/en/terms/', '/affiliate/terms/']]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /\/landing\/_a\/page\.css/, `${path}: campaign design system`);
    assert.match(html, /<body class="[^"]*\blpx-aff\b/, `${path}: affiliate chrome`);
    assert.match(html, /<nav class="bar" id="bar">/, `${path}: site nav`);
    assert.match(html, /<footer>[\s\S]*<\/footer>/, `${path}: site footer`);
    assert.ok(html.includes(`<a class="lang" href="${other}">`), `${path}: language switch to ${other}`);
    assert.doesNotMatch(html, /onclick=|class="lp-top"|class="lpx-foot"/, `${path}: no inline handlers, no own header or footer`);
    // owner 6.106: contextual header CTA, no project button confusion on affiliate pages
    assert.match(html, /data-aff-cta/, `${path}: affiliate header CTA`);
    assert.doesNotMatch(html, /ابدأ مشروعك|Start a project/, `${path}: no project CTA in header`);
    if (path === '/affiliate/') { assert.match(html, /lpx-wallet/, 'wallet journey section'); assert.match(html, /lpx-wallet-head/, 'wallet compact heading (owner 6.120)'); }
    if (path.includes('/terms/')) { assert.match(html, /lpx-term-toc/, 'terms contents'); assert.match(html, /lpx-term-sum/, 'terms summary card (owner 6.111)'); assert.doesNotMatch(html, /lpx-term-chips/, 'terms summary chips replaced by the summary card'); }
  }
  // the campaign hub (owner 6.23) and the account pages (owner 6.24) use the campaign design system
  for (const [path, other] of [['/landing/', '/landing/en/'], ['/landing/en/', '/landing/']]) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /<body class="[^"]*\blpx-hub\b/, `${path}: hub chrome`);
    assert.match(html, /class="lpx-hub-hero"|lpx-hub-hero/, `${path}: hero`);
    assert.match(html, /class="lpx-search"/, `${path}: search`);
    // owner 6.48: the hub wears the main site's own header and footer, like /affiliate
    assert.match(html, /<nav class="bar" id="bar">/, `${path}: site nav`);
    assert.match(html, /<footer>[\s\S]*<\/footer>/, `${path}: site footer`);
    assert.match(html, /<script src="\/assets\/js\/nx\.js[^"]*" defer><\/script>/, `${path}: site script`);
    assert.ok(html.includes(`<a class="lang" href="${other}">`), `${path}: language switch to ${other}`);
    assert.doesNotMatch(html, /class="lp-top"|class="lpx-foot"/, `${path}: no own header or footer`);
    // owner 6.25: the hub is a public offers page for customers, not a recruiting page for marketers
    assert.doesNotMatch(html, /class="lpx-partner"|data-lp-cta="hub_partner"/, `${path}: no partner band`);
    assert.match(html, /class="lpx-hub-end"[\s\S]*\/contact\//, `${path}: closing contact CTA`);
    assert.doesNotMatch(html, /onclick=| style="--/, `${path}: no inline handlers or CSS variables (strict CSP)`);
  }
  for (const path of ['/affiliate/register', '/affiliate/login?lang=en']) {
    const html = await (await fetch(base + path)).text();
    assert.match(html, /<body class="lpx lp-anim lpx-auth">/, `${path}: account layout`);
    assert.match(html, /\/landing\/_a\/page\.css/, `${path}: campaign design system`);
    assert.doesNotMatch(html, /googletagmanager|onclick=/, `${path}: no analytics, no inline handlers`);
  }
  const prog = await (await fetch(base + '/affiliate/')).text();
  assert.match(prog, /class="lpx-ref"/, 'hero referral card');
  assert.match(prog, /data-lpx-sim data-days="90"/, 'simulator uses the live attribution window');
  assert.match(prog, /data-lpx-quiz/, 'fit self-check');
  assert.match(prog, /class="lpx-ticker"/, 'ticker');
  const login = await (await fetch(base + '/affiliate/login')).text();
  assert.doesNotMatch(login, /googletagmanager/, 'no analytics on private portal pages');
});

test('SEO/AEO/GEO: affiliate pages in the sitemap with hreflang, JSON-LD on terms, llms.txt index', async () => {
  const sm = await (await fetch(base + '/landing/sitemap.xml')).text();
  for (const u of ['/affiliate/', '/affiliate/en/', '/affiliate/terms/', '/affiliate/en/terms/']) assert.ok(sm.includes(`<loc>https://nx.sa${u}</loc>`), u);
  const terms = await (await fetch(base + '/affiliate/en/terms/')).text();
  assert.match(terms, /hreflang="x-default"/);
  assert.match(terms, /"@type":"BreadcrumbList"/);
  assert.match(terms, /og:image/);
  const prog = await (await fetch(base + '/affiliate/')).text();
  assert.match(prog, /"@type":"FAQPage"/);
  assert.match(prog, /"@type":"Organization"/);
  const llms = await fetch(base + '/landing/llms.txt');
  assert.equal(llms.status, 200);
  assert.match(llms.headers.get('content-type'), /text\/plain/);
  assert.match(await llms.text(), /affiliate/);
});
