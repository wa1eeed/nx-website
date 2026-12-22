'use strict';
/* Owner 6.152: site solution/sector/service pages selected as offers —
 * admin selection, ar/en pair rows, offers-hub merge, affiliate public page,
 * marketer portal tracked link, attribution -> referral -> commission rule. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, sys, SO, AF, F, ownerCookie, affUserId, affProfileId;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const IMG = H.SHARE_IMAGE;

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
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: ownerCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} }); await H.ensureShareImage(pool);
  require('../src/services/mailer').send = async () => ({ ok: true });
  const app = require('../src/app');
  users = require('../src/core/users');
  sys = require('../src/core/actor').systemActor('test');
  SO = require('../src/modules/site/offers');
  AF = require('../src/modules/affiliates/service');
  F = require('../src/modules/finance/service');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  ownerCookie = r.headers.get('set-cookie').split(';')[0];
  await admin('POST', '/forms', H.standardForm('demo'));
  const u = await users.createUser({ email: 'marketer@nx.test', full_name: 'Marketer', password: 'aff-pass-1234', roles: ['affiliate'] });
  affUserId = u.id;
  await pool.query(`UPDATE users SET status='active', email_verified_at=now() WHERE id=$1`, [u.id]);
  const p = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status, user_id) VALUES ('Marketer','active',$1) RETURNING id`, [u.id])).rows[0];
  affProfileId = Number(p.id);
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,'NX-A9001')`, [p.id]);
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

let arOffer;
test('admin selects a site solution page: ar row + en pair row + synced commission rule', async () => {
  const list = await admin('GET', '/landing/site-offers');
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.ok(list.json.pages.every(p => ['solutions', 'sectors', 'services'].includes(p.section)), 'only solutions/sectors/services are selectable');
  assert.ok(list.json.pages.some(p => p.path === '/ar/solutions/delivery/'));
  assert.ok(!list.json.pages.some(p => p.path.startsWith('/ar/work/')), 'work pages are not offers');

  await assert.rejects(() => SO.save(sys, { path: '/ar/work/ibp/' }), /solutions, sectors or services/);
  await assert.rejects(() => SO.save(sys, { path: '/ar/solutions/delivery/', image_url: 'http://x.example/a.jpg' }), /https/);
  await assert.rejects(() => SO.save(sys, { path: '/ar/solutions/delivery/', commission_rate: 150 }), /rate/);

  const out = await admin('POST', '/landing/site-offers', { path: '/ar/solutions/delivery/',
    service_name: 'منصة شحن وتوصيل طرود باسمك', summary: 'منصة شحن باسمك مع تتبع لحظي وإدارة مناديب.',
    image_url: IMG, commission_rate: 15, show_in_hub: true, show_in_portal: true, sort_order: 5 });
  assert.equal(out.status, 200, JSON.stringify(out.json));
  arOffer = out.json.offer;
  assert.equal(arOffer.commission_rate, 15);
  assert.ok(out.json.pair, 'en pair row created');
  assert.equal(out.json.pair.path, '/en/solutions/delivery/');
  assert.equal(out.json.pair.lang, 'en');
  assert.equal(out.json.pair.commission_rate, 15, 'pair carries the same rate until edited');
  const rules = (await pool.query(`SELECT * FROM commission_rules WHERE site_offer_id=$1 AND status='active'`, [arOffer.id])).rows;
  assert.equal(rules.length, 1);
  assert.equal(Number(rules[0].rate), 15);
  assert.equal(rules[0].kind, 'percentage');
});

test('offers hub merges site offers (ar + en), card links to the site page; toggles and search apply', async () => {
  const c = client();
  const ar = await c.get('/landing/');
  assert.equal(ar.status, 200);
  assert.match(ar.text, /منصة شحن وتوصيل طرود باسمك/);
  assert.match(ar.text, /href="\/ar\/solutions\/delivery\/"/, 'card links to the site page');
  assert.ok(ar.text.includes(IMG), 'card image');
  assert.match(ar.text, /حلول NX/, 'section label on the card');
  const en = await c.get('/landing/en/');
  assert.match(en.text, /White-Label Parcel Delivery Platform/);
  assert.match(en.text, /href="\/en\/solutions\/delivery\/"/);
  const search = await c.get('/landing/?q=' + encodeURIComponent('شحن'));
  assert.match(search.text, /منصة شحن وتوصيل طرود باسمك/, 'hub search matches the site offer');
  const miss = await c.get('/landing/?q=zzzznope');
  assert.doesNotMatch(miss.text, /منصة شحن وتوصيل طرود باسمك/);

  await SO.save(sys, { path: '/ar/solutions/delivery/', service_name: arOffer.service_name, summary: arOffer.summary,
    image_url: IMG, commission_rate: 15, show_in_hub: false, show_in_portal: true, sort_order: 5 });
  const ar2 = await c.get('/landing/');
  assert.doesNotMatch(ar2.text, /منصة شحن وتوصيل طرود باسمك/, 'hub toggle off hides the ar card');
  const en2 = await c.get('/landing/en/');
  assert.match(en2.text, /White-Label Parcel Delivery Platform/, 'en row is independent');
  await SO.save(sys, { path: '/ar/solutions/delivery/', service_name: arOffer.service_name, summary: arOffer.summary,
    image_url: IMG, commission_rate: 15, show_in_hub: true, show_in_portal: true, sort_order: 5 });
});

test('affiliate public page and marketer portal list the site offer with tracked link, commission and image', async () => {
  const c = client();
  const pub = await c.get('/affiliate/');
  assert.equal(pub.status, 200);
  assert.match(pub.text, /منصة شحن وتوصيل طرود باسمك/, 'public affiliate offers include the site offer');
  assert.match(pub.text, /href="\/ar\/solutions\/delivery\/"/);

  const lib = await AF.portalLibrary(affUserId, 'ar');
  const item = lib.items.find(x => x.site_offer_id === arOffer.id);
  assert.ok(item, 'portal library has the site offer');
  assert.equal(item.slug, `site-${arOffer.id}`);
  assert.equal(item.cover, IMG);
  assert.equal(item.commission_headline, '15%');
  assert.match(item.commission, /15%/);
  assert.equal(item.affiliate_link, 'https://nx.sa/ar/solutions/delivery/?ref=NX-A9001');
  assert.ok(item.share_kit && item.share_kit.whatsapp.includes('ref=NX-A9001'), 'ready texts carry the tracked link');
  const libEn = await AF.portalLibrary(affUserId, 'en');
  assert.ok(libEn.items.some(x => x.lang === 'en' && x.preview_url === 'https://nx.sa/en/solutions/delivery/'), 'en portal shows the en row only');
  assert.ok(!libEn.items.some(x => x.site_offer_id === arOffer.id), 'ar row never leaks into the en portal');

  const link = await AF.portalCreateLink(affUserId, { site_offer_id: arOffer.id, channel: 'whatsapp' });
  assert.equal(link.destination, '/ar/solutions/delivery/');
  assert.equal(link.site_offer_id, arOffer.id);
  const v = client();
  const go = await v.get(`/go/${link.code}`);
  assert.equal(go.status, 302);
  assert.match(go.headers.get('location'), /^\/ar\/solutions\/delivery\/\?/);
  assert.match(go.headers.get('location'), /ref=NX-A9001/);
  const attr = (await pool.query(`SELECT site_offer_id, profile_id FROM affiliate_attributions WHERE profile_id=$1 ORDER BY id DESC LIMIT 1`, [affProfileId])).rows[0];
  assert.equal(Number(attr.site_offer_id), arOffer.id, 'short-link click stamps the site offer on the attribution');
});

test('site-page visit + form locks a referral for the offer and the confirmed payment earns its rate', async () => {
  const v = client();
  const beacon = await v.post('/t/e', { type: 'page_view', path: '/ar/sectors/logistics/', query: 'ref=NX-A9001' });
  assert.equal(beacon.status, 204);
  // the logistics sector page is not an offer yet: generic attribution, no offer stamp
  let attr = (await pool.query(`SELECT site_offer_id FROM affiliate_attributions WHERE profile_id=$1 AND status='active' ORDER BY id DESC LIMIT 1`, [affProfileId])).rows[0];
  assert.equal(attr.site_offer_id, null);

  const v2 = client();
  await v2.post('/t/e', { type: 'page_view', path: '/ar/solutions/delivery/', query: 'ref=NX-A9001' });
  attr = (await pool.query(`SELECT id, site_offer_id FROM affiliate_attributions WHERE profile_id=$1 AND status='active' ORDER BY id DESC LIMIT 1`, [affProfileId])).rows[0];
  assert.equal(Number(attr.site_offer_id), arOffer.id, 'direct ?ref= on the offer page stamps the offer');

  const sub = await v2.post('/landing/_form/demo', { name: 'عميل شحن', phone: '0551234567', email: 'ship@corp.example', business: 'retail', _path: '/ar/solutions/delivery/' }, { accept: 'application/json' });
  assert.equal(sub.status, 200, sub.text);
  const lead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email='ship@corp.example'`)).rows[0];
  const referral = (await pool.query(`SELECT id, site_offer_id, status FROM referrals WHERE lead_id=$1`, [lead.id])).rows[0];
  assert.ok(referral, 'referral locked');
  assert.equal(Number(referral.site_offer_id), arOffer.id);
  assert.notEqual(referral.status, 'under_review', 'a tracked visit referral is clean, not a typed-code review');

  const cv = await admin('POST', `/leads/${lead.ref_code}/convert`, { title: 'منصة شحن' });
  assert.equal(cv.status, 200, JSON.stringify(cv.json));
  const opp = (await pool.query(`SELECT id, customer_id FROM opportunities WHERE lead_id=$1`, [lead.id])).rows[0];
  const pay = await F.createPayment(sys, { customer_id: Number(opp.customer_id), opportunity_id: Number(opp.id),
    amount: '1150.00', tax_amount: '150.00', method: 'bank_transfer', paid_at: new Date().toISOString().slice(0, 10) });
  await F.confirmPayment(sys, pay.id, {});
  const com = (await pool.query(`SELECT amount, status, rule_snapshot FROM commission_records WHERE referral_id=$1`, [referral.id])).rows[0];
  assert.ok(com, 'commission created');
  assert.equal(com.amount, '150.00', '15% of the 1000 net actually collected');
  assert.equal(com.status, 'pending');
  assert.equal(Number(com.rule_snapshot.scope.site_offer_id), arOffer.id, 'rule snapshot names the site offer');
});

test('image and summary auto-fill from the page og:image and meta description; SEO audit is clean', async () => {
  const out = await SO.save(sys, { path: '/ar/sectors/logistics/', commission_rate: 10 });
  assert.equal(out.offer.image_url, 'https://nx.sa/assets/images/og-cover.png', 'auto image = page og:image');
  assert.ok(out.offer.summary && out.offer.summary.length > 50, 'auto summary = meta description');
  assert.equal(out.pair.path, '/en/sectors/logistics/');
  assert.equal(out.pair.image_url, 'https://nx.sa/assets/images/og-cover.png', 'pair takes its own page og:image');
  assert.ok(out.pair.summary && /[A-Za-z]/.test(out.pair.summary), 'pair summary is the English description');
  const list = await SO.listAdmin(sys);
  const page = list.pages.find(x => x.path === '/ar/sectors/logistics/');
  assert.deepEqual(page.seo.issues, [], 'SEO/GEO/AEO audit clean');
  assert.ok(page.seo.faq >= 3 && page.seo.schema.includes('FAQPage'));
  const llms = await client().get('/landing/llms.txt');
  assert.match(llms.text, /Site offers/);
  assert.ok(llms.text.includes('https://nx.sa/ar/sectors/logistics/'), 'hub-enabled site offer in landing llms.txt');
  // a supplied (uploaded) image wins and is never overwritten by the auto one
  const custom = await SO.save(sys, { path: '/ar/sectors/logistics/', image_url: IMG, commission_rate: 10 });
  assert.equal(custom.offer.image_url, IMG);
  await SO.remove(sys, custom.offer.id);
  await SO.remove(sys, out.pair.id);
  // services pages are selectable the same way as solutions/sectors
  const svc = await SO.save(sys, { path: '/ar/services/launch/', commission_rate: 12 });
  assert.equal(svc.offer.section, 'services');
  assert.equal(svc.pair.path, '/en/services/launch/');
  assert.ok(svc.offer.image_url, 'services page auto image from og:image');
  const libSvc = await AF.portalLibrary(affUserId, 'ar');
  assert.ok(libSvc.items.some(x => x.site_offer_id === svc.offer.id), 'services offer in marketer portal');
  await SO.remove(sys, svc.offer.id);
  await SO.remove(sys, svc.pair.id);
});

test('rate change archives the old rule; portal toggle hides it; delete removes the offer only', async () => {
  await SO.save(sys, { path: '/ar/solutions/delivery/', service_name: arOffer.service_name, summary: arOffer.summary,
    image_url: IMG, commission_rate: 20, show_in_hub: true, show_in_portal: false, sort_order: 5 });
  const rules = (await pool.query(`SELECT status, rate FROM commission_rules WHERE site_offer_id=$1 ORDER BY id`, [arOffer.id])).rows;
  assert.deepEqual(rules.map(r => [r.status, Number(r.rate)]), [['archived', 15], ['active', 20]]);
  const lib = await AF.portalLibrary(affUserId, 'ar');
  assert.ok(!lib.items.some(x => x.site_offer_id === arOffer.id), 'portal toggle off hides it from marketers');
  const pub = await client().get('/affiliate/');
  assert.doesNotMatch(pub.text, /منصة شحن وتوصيل طرود باسمك/, 'and from the public affiliate page');
  const hub = await client().get('/landing/');
  assert.match(hub.text, /منصة شحن وتوصيل طرود باسمك/, 'hub toggle still on');

  const del = await admin('DELETE', `/landing/site-offers/${arOffer.id}`);
  assert.equal(del.status, 200, JSON.stringify(del.json));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM site_offers WHERE id=$1', [arOffer.id])).rows[0].n, 0);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM commission_rules WHERE site_offer_id=$1 AND status='active'`, [arOffer.id])).rows[0].n, 0, 'no active rule survives the offer');
  const en = (await pool.query(`SELECT id FROM site_offers WHERE path='/en/solutions/delivery/'`)).rows[0];
  assert.ok(en, 'the en pair row stays until deleted itself');
  const ref = (await pool.query(`SELECT site_offer_id FROM referrals ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(ref.site_offer_id, null, 'referral history stays, unlinked');
});
