'use strict';
/* Email (Resend) and storage (R2) settings managed from /admin: secrets sealed and never
 * returned, the mailer uses the panel key, uploads go to R2 and land in the media library.
 * Also: the riyal symbol in the landing pricing component. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

let pool, server, base, users, s3, aiToken;
const cookies = {}; const puts = []; const resendCalls = [];
const realFetch = globalThis.fetch;
async function owner(method, path, body) {
  const r = await realFetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: cookies.owner }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const RE_KEY = 're_' + 'K'.repeat(30); const R2_SECRET = 'r2secret' + 'z'.repeat(32);
const ENV_KEY = 're_' + 'E'.repeat(30);
let resendMode = 'ok'; // ok | domain403 | network — stubbed Resend, never live

test.before(async () => {
  s3 = http.createServer((req, res) => {
    const chunks = []; req.on('data', d => chunks.push(d)); req.on('end', () => {
      if (!/AWS4-HMAC-SHA256 Credential=AKIDTEST\//.test(req.headers.authorization || '') && !/[?&]X-Amz-Credential=AKIDTEST%2F/.test(req.url)) { res.writeHead(403); return res.end('<Error/>'); }
      if (req.method === 'PUT') { puts.push({ url: req.url.split('?')[0], type: req.headers['content-type'], bytes: Buffer.concat(chunks).length }); res.writeHead(200); return res.end(); }
      if (req.method === 'HEAD') { const p = puts.find(x => x.url === req.url); res.writeHead(p ? 200 : 404, p ? { 'content-length': String(p.bytes) } : {}); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/xml' }); res.end('<ListBucketResult/>');
    });
  }).listen(0);
  process.env.R2_ENDPOINT = `http://127.0.0.1:${s3.address().port}`;
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://api.resend.com/')) {
      const auth = opts.headers.Authorization || opts.headers.authorization;
      resendCalls.push({ auth, body: JSON.parse(opts.body) });
      if (resendMode === 'network') throw new Error('socket hang up');
      if (resendMode === 'domain403' && auth === `Bearer ${RE_KEY}`) {
        return new Response(JSON.stringify({ name: 'validation_error', message: 'The server.nx.sa domain is not verified. Please, add and verify your domain on https://resend.com/domains' }), { status: 403 });
      }
      return new Response('{"id":"em_1"}', { status: 200 });
    }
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
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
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

test('domain not verified on the settings key (owner 6.180): one retry with the server key, real reason kept', async () => {
  const config = require('../src/config'); const mailer = require('../src/services/mailer');
  resendMode = 'domain403'; config.resendApiKey = ENV_KEY; mailer.invalidate();
  try {
    let before = resendCalls.length;
    let r = await owner('POST', '/settings/mail/test');
    assert.equal(r.json.ok, true, JSON.stringify(r.json));
    assert.equal(r.json.fallback, 'env', 'sent through the server key');
    assert.deepEqual(resendCalls.slice(before).map(c => c.auth), [`Bearer ${RE_KEY}`, `Bearer ${ENV_KEY}`], 'settings key first, one env retry');
    const s = await owner('GET', '/settings/mail');
    assert.equal(s.json.status.lastError.code, 'domain_not_verified', 'warning stays visible in settings');
    assert.equal(s.json.status.lastError.fallback, 'env');
    assert.match(s.json.status.lastError.reason, /server\.nx\.sa domain is not verified/);

    // no server key to fall back to: the failure carries the real reason in Arabic
    config.resendApiKey = ''; mailer.invalidate();
    before = resendCalls.length;
    r = await owner('POST', '/settings/mail/test');
    assert.equal(r.json.ok, false);
    assert.match(r.json.error, /غير موثّق/, 'plain Arabic reason');
    assert.match(r.json.error, /server\.nx\.sa domain is not verified/, 'Resend reason preserved');
    assert.equal(resendCalls.length - before, 1, 'no retry without a different env key');

    // a network failure leaves acceptance unknown: never retried, even with an env key
    config.resendApiKey = ENV_KEY; resendMode = 'network'; mailer.invalidate();
    before = resendCalls.length;
    r = await owner('POST', '/settings/mail/test');
    assert.equal(r.json.ok, false);
    assert.match(r.json.error, /تعذّر الوصول إلى Resend/);
    assert.equal(resendCalls.length - before, 1, 'network failure is not retried');

    // permanent vs transient classification for callers that retry
    assert.equal(mailer.isPermanent({ ok: false, status: 403 }), true);
    assert.equal(mailer.isPermanent({ ok: false, status: 401 }), true);
    assert.equal(mailer.isPermanent({ ok: false, status: 429 }), false);
    assert.equal(mailer.isPermanent({ ok: false, status: 500 }), false);
    assert.equal(mailer.isPermanent({ ok: false, code: 'network' }), false);
  } finally { resendMode = 'ok'; config.resendApiKey = ''; mailer.invalidate(); }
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
  assert.match(j.url, /^https:\/\/pub-c9deab024d154a8e802f9651f954ec00\.r2\.dev\/hub\/\d{4}\/\d{2}\/hero-image-[a-f0-9]{8}\.png$/);
  const put = puts.at(-1);
  assert.match(put.url, /^\/nx-media\/hub\/\d{4}\/\d{2}\/hero-image-[a-f0-9]{8}\.png$/);
  assert.equal(put.type, 'image/png'); assert.equal(put.bytes, 9);
  const row = (await pool.query('SELECT kind, alt_ar, width, height, bytes, source FROM media_assets WHERE url=$1', [j.url])).rows[0];
  assert.deepEqual({ ...row, bytes: Number(row.bytes) }, { kind: 'image', alt_ar: 'لوحة التحكم', width: 1200, height: 630, bytes: 9, source: 'upload' });
});

async function mcp(name, args = {}) {
  const r = await realFetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const res = (await r.json()).result;
  return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}

test('MCP stores files on R2 itself (same public URL as the blog): base64, import, signed upload link; old media.nx.sa links mapped', async () => {
  let r = await mcp('get_media_info');
  assert.equal(r.isError, false); assert.equal(r.data.ready, true); assert.equal(r.data.public_url, 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev', 'same public URL as the blog'); assert.equal(r.data.folder, 'hub');
  assert.ok(!JSON.stringify(r.data).includes(R2_SECRET), 'no secret over MCP');

  const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
  r = await mcp('upload_media_base64', { data: png.toString('base64'), filename: 'hero.png' });
  assert.equal(r.isError, true, 'images need alt text');
  r = await mcp('upload_media_base64', { data: 'data:image/png;base64,' + png.toString('base64'), filename: 'Booking Hero.png', folder: 'landing/booking', alt_ar: 'لوحة الحجوزات' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.match(r.data.url, /^https:\/\/pub-c9deab024d154a8e802f9651f954ec00\.r2\.dev\/hub\/landing\/booking\/\d{4}\/\d{2}\/booking-hero-[a-f0-9]{8}\.png$/);
  assert.equal(Number(r.data.bytes), png.length); assert.equal(r.data.source, 'mcp');
  r = await mcp('upload_media_base64', { data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64'), filename: 'x.svg', alt_en: 'x' });
  assert.equal(r.isError, true, 'active SVG refused');
  r = await mcp('upload_media_base64', { data: 'TVo=', filename: 'x.exe' });
  assert.equal(r.isError, true, 'type refused');

  for (const url of ['https://127.0.0.1/a.png', 'http://files.example.com/a.png', 'https://localhost/a.png', 'https://10.0.0.5/a.png', 'https://[::1]/a.png']) {
    r = await mcp('import_media_from_url', { url, alt_en: 'x' });
    assert.equal(r.isError, true, url + ' must be refused');
  }
  const dns = require('dns').promises; const realLookup = dns.lookup; const realF = globalThis.fetch;
  dns.lookup = async (h) => (h === 'evil.example' ? [{ address: '192.168.1.5', family: 4 }] : [{ address: '93.184.216.34', family: 4 }]);
  globalThis.fetch = async (url, opts) => String(url).startsWith('https://files.example/') ? new Response(Buffer.from('%PDF-1.7 test'), { status: 200, headers: { 'content-type': 'application/pdf' } }) : realF(url, opts);
  try {
    r = await mcp('import_media_from_url', { url: 'https://evil.example/a.pdf' });
    assert.equal(r.isError, true, 'host resolving to a private address refused');
    r = await mcp('import_media_from_url', { url: 'https://files.example/docs/Delivery%20Platform.pdf' });
    assert.equal(r.isError, false, JSON.stringify(r.data));
    assert.match(r.data.url, /^https:\/\/pub-c9deab024d154a8e802f9651f954ec00\.r2\.dev\/hub\/\d{4}\/\d{2}\/delivery-platform-[a-f0-9]{8}\.pdf$/);
    assert.equal(r.data.kind, 'document');
  } finally { dns.lookup = realLookup; globalThis.fetch = realF; }

  r = await mcp('get_media_upload_url', { filename: 'booking-tour.mp4', bytes: 12000000 });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.match(r.data.upload_url, /X-Amz-Signature=/); assert.equal(r.data.content_type, 'video/mp4');
  r = await mcp('upload_campaign_media', { url: r.data.public_url, kind: 'video' });
  assert.equal(r.isError, true, 'not uploaded yet: refused');
  const link = (await mcp('get_media_upload_url', { filename: 'tour.mp4' })).data;
  const put = await realFetch(link.upload_url, { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: Buffer.from('mp4-bytes') });
  assert.equal(put.status, 200);
  r = await mcp('upload_campaign_media', { url: link.public_url, kind: 'video' });
  assert.equal(r.isError, false, JSON.stringify(r.data)); assert.equal(Number(r.data.bytes), 9);
  assert.equal((await mcp('get_media_upload_url', { filename: 'x.svg' })).isError, true, 'SVG only through the screened path');

  puts.push({ url: '/nx-media/blog/2026/12/cover-ab12cd.png', type: 'image/png', bytes: 5 }); // a blog file already on the bucket
  r = await mcp('upload_campaign_media', { url: 'https://media.nx.sa/blog/2026/12/cover-ab12cd.png', kind: 'image', alt_en: 'Cover' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.equal(r.data.url, 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/blog/2026/12/cover-ab12cd.png', 'old media.nx.sa link stored on the blog\'s public URL');
  r = await mcp('upload_campaign_media', { url: 'https://pub-other.r2.dev/a.png', kind: 'image', alt_en: 'x' });
  assert.equal(r.isError, true, 'unknown hosts still refused');
});

test('served pages rewrite old media.nx.sa links to the bucket public URL; migration fixed stored ones', async () => {
  const MU = require('../src/core/media-url');
  const html = '<img src="https://media.nx.sa/blog/a.png"><video src="https://media.nx.sa/hub/v.mp4"></video><a href="https://nx.sa/x">';
  assert.equal(MU.rewrite(html), '<img src="https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/blog/a.png"><video src="https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/v.mp4"></video><a href="https://nx.sa/x">');
  process.env.R2_PUBLIC_URL = 'https://media.nx.sa';
  assert.equal(MU.rewrite('https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/a.png'), 'https://media.nx.sa/a.png', 'a later custom domain is one env change');
  delete process.env.R2_PUBLIC_URL;
  const { FORMATS } = require('../src/core/schema');
  assert.ok(FORMATS.media('https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/a.png'));
  assert.ok(!FORMATS.media('https://pub-other.r2.dev/a.png'));
  let r = await owner('PUT', '/settings/storage', { public_url: 'https://pub-other.example' });
  assert.equal(r.status, 400);
  const left = (await pool.query(`SELECT count(*)::int AS n FROM media_assets WHERE url LIKE 'https://media.nx.sa/%'`)).rows[0].n;
  assert.equal(left, 0, 'no stored link left on media.nx.sa');
});

test('landing pricing shows the official riyal symbol for SAR, never the code (owner 6.71: prices from /admin pricing)', () => {
  const { REGISTRY } = require('../src/modules/landing/components/library');
  const pricing = REGISTRY.get('pricing');
  const svc = new Map([['svc', { name: 'خدمة', currency: 'SAR', plans: [{ key: 'basic', name: 'أساسي', price: '1,150', period: 'شهرياً' }] }]]);
  const html = pricing.render({ service: 'svc', cta: { label: 'اطلب', action: 'anchor', href: 'form' } }, {}, { lang: 'ar', pricing: svc, siteUrl: 'https://nx.sa' });
  assert.match(html, /<svg class="lp-sar"[^>]*aria-label="ريال سعودي"/);
  assert.ok(!/\bSAR\b/.test(html), 'no SAR text');
  assert.match(html, /1,150<\/span>/);
});
