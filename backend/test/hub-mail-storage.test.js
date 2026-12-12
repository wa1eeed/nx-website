'use strict';
/* Email (Resend) and storage (R2) settings managed from /admin: secrets sealed and never
 * returned, the mailer uses the panel key, uploads go to R2 and land in the media library.
 * Also: the riyal symbol in the landing pricing component. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let pool, server, base, users, s3;
const cookies = {}; const puts = []; const resendCalls = [];
const realFetch = globalThis.fetch;
async function owner(method, path, body) {
  const r = await realFetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies.owner }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const RE_KEY = 're_' + 'K'.repeat(30); const R2_SECRET = 'r2secret' + 'z'.repeat(32);

test.before(async () => {
  s3 = http.createServer((req, res) => {
    const chunks = []; req.on('data', d => chunks.push(d)); req.on('end', () => {
      if (!/AWS4-HMAC-SHA256 Credential=AKIDTEST\//.test(req.headers.authorization || '')) { res.writeHead(403); return res.end('<Error/>'); }
      if (req.method === 'PUT') { puts.push({ url: req.url, type: req.headers['content-type'], bytes: Buffer.concat(chunks).length }); res.writeHead(200); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/xml' }); res.end('<ListBucketResult/>');
    });
  }).listen(0);
  process.env.R2_ENDPOINT = `http://127.0.0.1:${s3.address().port}`;
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://api.resend.com/')) { resendCalls.push({ auth: opts.headers.Authorization || opts.headers.authorization, body: JSON.parse(opts.body) }); return new Response('{"id":"em_1"}', { status: 200 }); }
    return realFetch(url, opts);
  };
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  users = require('../src/core/users');
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active'`);
  const r = await realFetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'owner-pass-123' }) });
  cookies.owner = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { globalThis.fetch = realFetch; server.close(); s3.close(); await pool.end(); await H.dropDb(); });

test('email settings: Resend key validated, sealed, never returned; the mailer uses it', async () => {
  let r = await owner('PUT', '/settings/mail', { api_key: 'sk_wrong_key_123456' });
  assert.equal(r.status, 400);
  r = await owner('PUT', '/settings/mail', { from: 'not an address' });
  assert.equal(r.status, 400);
  r = await owner('PUT', '/settings/mail', { api_key: RE_KEY, from: 'NX Solutions <no-reply@nx.sa>', reply_to: 'hello@nx.sa' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.api_key.set, true);
  assert.ok(!JSON.stringify(r.json).includes(RE_KEY), 'key never returned');
  const stored = (await pool.query(`SELECT value FROM settings WHERE key='mail'`)).rows[0].value;
  assert.ok(!JSON.stringify(stored).includes(RE_KEY), 'key sealed at rest');
  r = await owner('POST', '/settings/mail/test');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  const call = resendCalls.at(-1);
  assert.equal(call.auth, `Bearer ${RE_KEY}`);
  assert.equal(call.body.from, 'NX Solutions <no-reply@nx.sa>');
  assert.deepEqual([].concat(call.body.to), ['owner@nx.test']);
  const a = (await pool.query(`SELECT after FROM audit_logs WHERE action='settings.mail' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.ok(a && !JSON.stringify(a.after).includes(RE_KEY), 'audit has no secret');
});

test('storage settings + upload: R2 keys sealed, uploads signed and registered in the library', async () => {
  let r = await realFetch(base + '/api/hub/media/upload?filename=a.png&alt_ar=x', { method: 'POST', headers: { 'content-type': 'image/png', cookie: cookies.owner }, body: Buffer.from('png') });
  assert.equal(r.status, 503, 'not configured yet');
  r = await owner('PUT', '/settings/storage', { public_url: 'https://evil.example' });
  assert.equal(r.status, 400);
  r = await owner('PUT', '/settings/storage', { access_key_id: 'AKIDTEST', secret_access_key: R2_SECRET, bucket: 'nx-media', prefix: 'hub' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.effective.ready, true);
  assert.ok(!JSON.stringify(r.json).includes(R2_SECRET), 'secret never returned');
  const stored = (await pool.query(`SELECT value FROM settings WHERE key='storage'`)).rows[0].value;
  assert.ok(!JSON.stringify(stored).includes(R2_SECRET), 'secret sealed at rest');
  r = await owner('POST', '/settings/storage/test');
  assert.equal(r.json.ok, true);

  const up = (type, body, q) => realFetch(base + '/api/hub/media/upload?' + new URLSearchParams(q), { method: 'POST', headers: { 'content-type': type, cookie: cookies.owner }, body });
  let u = await up('application/x-msdownload', Buffer.from('MZ'), { filename: 'x.exe' });
  assert.equal(u.status, 400, 'type refused');
  u = await up('image/png', Buffer.from('png-bytes'), { filename: 'Hero Image.png' });
  assert.equal(u.status, 400, 'images need alt text');
  u = await up('image/png', Buffer.from('png-bytes'), { filename: 'Hero Image.png', alt_ar: 'لوحة التحكم', width: '1200', height: '630' });
  const j = await u.json();
  assert.equal(u.status, 200, JSON.stringify(j));
  assert.match(j.url, /^https:\/\/media\.nx\.sa\/hub\/\d{4}\/\d{2}\/hero-image-[a-f0-9]{8}\.png$/);
  const put = puts.at(-1);
  assert.match(put.url, /^\/nx-media\/hub\/\d{4}\/\d{2}\/hero-image-[a-f0-9]{8}\.png$/);
  assert.equal(put.type, 'image/png'); assert.equal(put.bytes, 9);
  const row = (await pool.query('SELECT kind, alt_ar, width, height, bytes, source FROM media_assets WHERE url=$1', [j.url])).rows[0];
  assert.deepEqual({ ...row, bytes: Number(row.bytes) }, { kind: 'image', alt_ar: 'لوحة التحكم', width: 1200, height: 630, bytes: 9, source: 'upload' });
});

test('landing pricing shows the official riyal symbol for SAR, the code otherwise', () => {
  const { REGISTRY } = require('../src/modules/landing/components/library');
  const pricing = REGISTRY.get('pricing');
  const knowledge = new Map([['p1', { title: 'Basic', data: { plan: 'أساسي', price: '1,150', currency: 'SAR', period: 'شهرياً' } }], ['p2', { title: 'Intl', data: { price: '300', currency: 'USD' } }]]);
  const ctx = { lang: 'ar', knowledge, siteUrl: 'https://nx.sa' };
  const html = pricing.render({ plans: [{ source: 'p1', cta: { label: 'اطلب', action: 'anchor', href: 'form' } }, { source: 'p2', cta: { label: 'Go', action: 'anchor', href: 'form' } }] }, {}, ctx);
  assert.match(html, /<svg class="lp-sar"[^>]*aria-label="ريال سعودي"/);
  assert.ok(!/\bSAR\b/.test(html), 'no SAR text');
  assert.match(html, /300<\/span> USD/);
});
