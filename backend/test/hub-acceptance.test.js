'use strict';
/* M9 acceptance (§61): end-to-end checks that span modules.
 *  T9  a payment confirmed after day 90 still pays the locked marketer
 *  I8/I9  every internal link on the static site resolves (site file, blog, or a Hub route) */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let pool, server, base, users, T;
const cookies = {};
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const take = (r) => { for (const c of r.headers.getSetCookie()) { const kv = c.split(';')[0]; const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; } return r; };
  const post = async (p, b) => { const r = take(await fetch(base + p, { method: 'POST', headers: { 'user-agent': UA, 'content-type': 'application/json', accept: 'application/json', 'sec-fetch-site': 'same-origin', cookie: cookie() }, body: JSON.stringify(b) }));
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {} return { status: r.status, json, text }; };
  return { jar, post };
}
async function as(who, method, p, body) {
  const r = await fetch(base + '/api/hub' + p, { method, headers: { 'content-type': 'application/json', cookie: cookies[who] }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  require('../src/services/mailer').send = async () => ({ ok: true });
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  users = require('../src/core/users'); T = require('../src/modules/tracking/service');
  await users.createUser({ email: 'fin@nx.test', full_name: 'Finance', password: 'fin-pass-1234', roles: ['super_admin'] });
  await pool.query(`UPDATE users SET status='active'`);
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'fin@nx.test', password: 'fin-pass-1234' }) });
  cookies.fin = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('S61-T9: lead inside the window, payment confirmed on day 110 → the locked marketer gets the successful referral and the commission', async () => {
  const prof = (await pool.query(`INSERT INTO affiliate_profiles(display_name, status) VALUES ('T9','active') RETURNING id`)).rows[0];
  await pool.query(`INSERT INTO affiliate_codes(profile_id, code) VALUES ($1,'NX-T9001')`, [prof.id]);
  const v = client();
  await v.post('/t/e', { type: 'page_view', path: '/ar/', query: 'ref=NX-T9001' });
  const sub = await v.post('/landing/_form/site-request', { name: 'عميل اليوم 70', email: 't9@corp.example', _path: '/ar/contact/', _lang: 'ar' });
  assert.equal(sub.status, 200, sub.text);
  const lead = (await pool.query(`SELECT id, ref_code FROM hub_leads WHERE email='t9@corp.example'`)).rows[0];
  // time passes: touch on day 0, lead on day 70, payment on day 110 (§42 example)
  await pool.query(`UPDATE affiliate_attributions SET touched_at=now()-interval '110 days', expires_at=now()-interval '20 days', locked_at=now()-interval '40 days' WHERE visitor_id=$1`, [v.jar.nx_vid]);
  await T.expireAttributions();
  assert.equal((await as('fin', 'POST', `/leads/${lead.ref_code}/convert`, { title: 'صفقة' })).status, 200);
  const o = (await pool.query('SELECT id, customer_id FROM opportunities WHERE lead_id=$1', [lead.id])).rows[0];
  const p = await as('fin', 'POST', '/payments', { customer_id: Number(o.customer_id), opportunity_id: Number(o.id), amount: '1150.00', tax_amount: '150', method: 'bank_transfer', paid_at: new Date().toISOString().slice(0, 10) });
  assert.equal(p.status, 200, JSON.stringify(p.json));
  const c = await as('fin', 'POST', `/payments/${p.json.id}/confirm`, {});
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const ref = (await pool.query('SELECT status, profile_id FROM referrals WHERE lead_id=$1', [lead.id])).rows[0];
  assert.equal(ref.status, 'successful'); assert.equal(Number(ref.profile_id), Number(prof.id));
  const com = (await pool.query('SELECT profile_id FROM commission_records WHERE payment_id=$1', [p.json.id])).rows[0];
  assert.equal(Number(com.profile_id), Number(prof.id), 'commission belongs to the locked marketer');
});

test('S61-I8/I9: every internal link on the static site resolves (site file, blog proxy or a Hub route); no link to the retired affiliate pages', () => {
  const root = path.join(__dirname, '..', '..');
  const HUB = /^\/(landing|affiliate|admin|go|t)(\/|$)/; const BLOG = /^\/(ar|en)\/blog(\/|$)/;
  const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) files.push(f); } };
  walk(path.join(root, 'ar')); walk(path.join(root, 'en'));
  const legacy = (f) => /[\\/](ar|en)[\\/]affiliate[\\/]/.test(f.slice(root.length));
  const broken = []; const old = [];
  for (const f of files) {
    if (legacy(f)) continue; // retired pages themselves (removed or redirected at cut-over)
    const html = fs.readFileSync(f, 'utf8');
    for (const m of html.matchAll(/\shref="(\/[^"#?]*)/g)) {
      const u = decodeURI(m[1]);
      if (u.startsWith('//')) continue;
      if (/^\/(ar|en)\/affiliate\//.test(u)) { old.push(`${f.slice(root.length)} → ${u}`); continue; }
      if (HUB.test(u) || BLOG.test(u)) continue;
      const p = path.join(root, u);
      const ok = fs.existsSync(p) && (fs.statSync(p).isFile() || fs.existsSync(path.join(p, 'index.html')));
      if (!ok) broken.push(`${f.slice(root.length)} → ${u}`);
    }
  }
  assert.deepEqual(old, [], 'links to old affiliate pages');
  assert.deepEqual(broken.slice(0, 20), [], `${broken.length} broken internal links`);
});

test('R-56-02: tracking tools under their spec names work through MCP with the same permissions', async () => {
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  const token = (await users.createToken({ userId: ai.id, name: 'ai' })).token;
  const rpc = async (method, params) => (await (await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json());
  const names = (await rpc('tools/list', {})).result.tools.map(t => t.name);
  for (const n of ['create_short_link', 'get_tracking_analytics', 'manage_tracking_parameters', 'get_attribution_report', 'create_tracking_link', 'build_tracking_url']) assert.ok(names.includes(n), n);
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  const cfg = await call('manage_tracking_parameters', { action: 'list' });
  assert.ok(!cfg.isError, JSON.stringify(cfg)); assert.equal(cfg.structuredContent.policies[0].window_days, 90);
  const add = await call('manage_tracking_parameters', { action: 'upsert', key: 'ad_set', description: 'Ad set name' });
  assert.ok(!add.isError, JSON.stringify(add));
  const sl = await call('create_short_link', { name: 'LinkedIn post', destination: '/ar/services/launch/', channel: 'linkedin', params: { utm_source: 'linkedin', utm_medium: 'social' } });
  assert.ok(!sl.isError, JSON.stringify(sl)); assert.match(sl.structuredContent.short_url, /\/go\//);
  const rep = await call('get_attribution_report', {});
  assert.ok(!rep.isError, JSON.stringify(rep)); assert.ok(rep.structuredContent.items.some(i => i.label === 'T9'));
  assert.ok(!(await call('get_tracking_analytics', { days: 7 })).isError);
});
