'use strict';
/* D-23: Claude manages the whole platform through MCP except money (finance read-only),
 * users/tokens and knowledge approval; /affiliate is editable through a draft → preview → publish flow. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, aiToken, adminCookie;
async function mcp(method, params = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return r.json();
}
async function call(name, args = {}) {
  const res = (await mcp('tools/call', { name, arguments: args })).result;
  return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}
const get = (p) => fetch(base + p, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/126.0' } }).then(async r => ({ status: r.status, text: await r.text(), headers: r.headers }));
async function admin(method, path, body) {
  const r = await fetch(base + '/api/hub' + path, { method, headers: { 'content-type': 'application/json', cookie: adminCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const app = require('../src/app');
  const users = require('../src/core/users');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'Maple-grove-6612' }) });
  adminCookie = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('D-23: the default AI identity gets every non-financial tool; finance writes, users and secrets are absent', async () => {
  const names = (await mcp('tools/list')).result.tools.map(t => t.name);
  for (const n of ['publish_landing_page', 'update_landing_hub', 'update_affiliate_page', 'publish_affiliate_page', 'set_affiliate_status', 'review_referral',
    'update_lead_status', 'convert_lead', 'update_site_contact', 'update_tracking_pixels', 'save_webhook', 'list_audit_log', 'update_notification_rule',
    'list_payments', 'list_commissions', 'get_financial_summary']) assert.ok(names.includes(n), n);
  for (const n of ['create_payment_record_draft', 'confirm_payment', 'approve_commission']) assert.ok(!names.includes(n), `${n} must stay out of reach`);
  assert.ok(!names.some(n => /user|token|secret|mail_settings|storage|tap|claude_api|security/.test(n)), 'no MCP tool touches users, tokens or secret settings');
  const cat = await admin('GET', '/mcp-catalog');
  assert.equal(cat.status, 200);
  const by = Object.fromEntries(cat.json.items.map(p => [p.key, p]));
  assert.equal(by['landing.publish'].ai_agent, true);
  for (const k of ['payments.record', 'payments.confirm', 'commissions.approve', 'commissions.manage', 'commissions.pay', 'users.manage', 'knowledge.approve']) assert.equal(by[k].ai_agent, false, k);
  assert.ok(by['landing.publish'].tools.some(t => t.name === 'publish_affiliate_page'));
});

test('/affiliate: MCP edits a draft, preview is private and noindex, publish makes it live; bad content is refused', async () => {
  const info = await call('get_affiliate_page');
  assert.equal(info.isError, false);
  assert.ok(info.data.defaults.ar.sections.how.steps.length >= 2 && info.data.builtin_sections.includes('faq'));

  // knowledge-backed sections and HTML are refused
  let bad = await call('update_affiliate_page', { ar: { custom_sections: [{ id: 'proof', type: 'testimonials', props: { items: [] } }] } });
  assert.equal(bad.isError, true);
  bad = await call('update_affiliate_page', { ar: { hero_headline: '<b>عنوان</b> طويل بما يكفي' } });
  assert.equal(bad.isError, true);
  bad = await call('update_affiliate_page', { ar: { order: ['nope'] } });
  assert.equal(bad.isError, true);

  const up = await call('update_affiliate_page', { ar: {
    seo_title: 'برنامج المسوقين بالعمولة من NX',
    hero_headline: 'انضم لشركاء NX واكسب من كل عميل يدفع',
    sections: { how: { heading: 'أربع خطوات للبدء', steps: [{ title: 'سجّل', text: 'املأ الطلب.' }, { title: 'ابدأ', text: 'شارك روابطك.' }] }, start: { heading: 'ابدأ اليوم' } },
    hidden: ['portal'],
    custom_sections: [{ id: 'why-nx', type: 'rich_text', variant: 'narrow', props: { heading: 'لماذا تسوّق حلول NX', paragraphs: ['حلول برمجية للشركات في السعودية.'] } }],
    order: ['why-nx', 'how'] } });
  assert.equal(up.isError, false, JSON.stringify(up.data));
  assert.equal(up.data.status, 'draft');

  let live = await get('/affiliate/');
  assert.doesNotMatch(live.text, /انضم لشركاء NX/, 'a draft is not live');

  const pv = await call('preview_affiliate_page');
  const path = new URL(pv.data.preview_url.ar).pathname;
  const p = await get(path);
  assert.equal(p.status, 200);
  assert.match(p.text, /انضم لشركاء NX/);
  assert.match(p.headers.get('x-robots-tag'), /noindex/);
  assert.equal((await get('/affiliate/_preview/' + 'x'.repeat(32) + '/')).status, 404);

  // a second partial update keeps the earlier keys
  const up2 = await call('update_affiliate_page', { ar: { sections: { start: { text: 'قدّم طلبك وابدأ التسويق خلال أيام.' } } } });
  assert.equal(up2.data.draft.ar.hero_headline, 'انضم لشركاء NX واكسب من كل عميل يدفع');
  assert.equal(up2.data.draft.ar.sections.start.heading, 'ابدأ اليوم');

  const pub = await call('publish_affiliate_page');
  assert.equal(pub.isError, false, JSON.stringify(pub.data));
  live = await get('/affiliate/');
  assert.match(live.text, /انضم لشركاء NX/);
  assert.match(live.text, /<title>برنامج المسوقين بالعمولة من NX<\/title>/);
  assert.match(live.text, /أربع خطوات للبدء/);
  assert.match(live.text, /لماذا تسوّق حلول NX/);
  assert.doesNotMatch(live.text, /id="portal"/, 'hidden section is gone');
  assert.ok(live.text.indexOf('id="why-nx"') < live.text.indexOf('id="how"'), 'order is applied');
  assert.match(live.text, /id="rules"/, 'referral rules stay');
  assert.equal((await get(path)).status, 404, 'preview links end when the draft is published');
  const after = (await admin('GET', '/affiliate-page')).json;
  assert.equal(after.draft, null, 'the draft is cleared after publishing');

  // the admin form saves live content and keeps the advanced layout
  const a = await admin('PUT', '/affiliate-program', { page: { ar: { hero_headline: '' } } });
  assert.equal(a.status, 200, JSON.stringify(a.json));
  live = await get('/affiliate/');
  assert.doesNotMatch(live.text, /انضم لشركاء NX/, 'empty value returns to the default');
  assert.match(live.text, /لماذا تسوّق حلول NX/, 'custom sections are kept');

  const audits = (await pool.query(`SELECT action, channel FROM audit_logs WHERE action LIKE 'affiliate.page%' ORDER BY id`)).rows;
  assert.ok(audits.some(x => x.action === 'affiliate.page_publish' && x.channel === 'mcp'));
});

test('MCP manages non-secret settings with audit; finance stays read-only', async () => {
  const c = await call('update_site_contact', { whatsapp: '966570009449', email: 'hello@nx.sa', phone: '' });
  assert.equal(c.isError, false);
  assert.equal(c.data.hub_contact.whatsapp, '966570009449');
  assert.equal((await call('update_site_contact', { whatsapp: '05x' })).isError, true);
  const px = await call('update_tracking_pixels', { ga4: 'G-ABC12345' });
  assert.equal(px.data.ga4, 'G-ABC12345');
  const log = await call('list_audit_log', { entity_type: 'setting' });
  assert.ok(log.data.items.some(x => x.action === 'settings.hub_contact' && x.channel === 'mcp'));
  const denied = await mcp('tools/call', { name: 'confirm_payment', arguments: { payment: 1 } });
  assert.ok(denied.error || denied.result.isError, 'finance write is refused');
});

test('Claude connector keys: created from the panel, shown once with the nx.sa link, hashed, revocable', async () => {
  const k = await admin('POST', '/mcp/connector-keys', { name: 'Claude owner' });
  assert.equal(k.status, 200);
  assert.match(k.json.connector_url, /^https:\/\/nx\.sa\/mcp\/nxh_[\w-]+$/);
  const path = new URL(k.json.connector_url).pathname;
  const list = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }).then(r => r.json());
  assert.ok(list.result.tools.some(t => t.name === 'update_affiliate_page'), 'the link works as a connector URL');
  const keys = await admin('GET', '/mcp/connector-keys');
  assert.equal(keys.json.mcp_url, 'https://nx.sa/mcp');
  assert.ok(keys.json.items.some(x => x.name === 'Claude owner' && x.active));
  assert.doesNotMatch(JSON.stringify(keys.json), /nxh_|token_hash/, 'keys are never listed');
  const rot = await admin('POST', '/mcp/connector-keys', { name: 'rotated', revoke_others: true });
  assert.equal(rot.status, 200);
  const after = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(after.status, 403, 'rotation revokes the previous key');
});

test('third-party MCP connections: named keys, presets, isolated rotation, chosen scheduled worker (owner 6.79)', async () => {
  const rpc = async (token, method, params = {}) => {
    const r = await fetch(`${base}/mcp/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const fares = await admin('POST', '/mcp/connector-keys', { name: 'فارس', client_type: 'muse', permission_preset: 'content', expires_days: 90 });
  assert.equal(fares.status, 200, JSON.stringify(fares.json));
  assert.equal(fares.json.client_type, 'muse');
  assert.ok(fares.json.scopes.includes('content.write') && !fares.json.scopes.includes('landing.publish'));
  assert.ok(new Date(fares.json.expires_at) > new Date());
  const faresTools = await rpc(fares.json.token, 'tools/list');
  assert.equal(faresTools.status, 200, 'a dashboard-created third-party key authenticates by path');
  const faresNames = faresTools.json.result.tools.map(t => t.name);
  assert.ok(faresNames.includes('claim_content_run') && !faresNames.includes('publish_landing_page'), 'the content preset narrows tools');

  const chatgpt = await admin('POST', '/mcp/connector-keys', { name: 'ChatGPT العمل', client_type: 'chatgpt', permission_preset: 'read_only' });
  assert.equal(chatgpt.status, 200);
  const roNames = (await rpc(chatgpt.json.token, 'tools/list')).json.result.tools.map(t => t.name);
  assert.ok(roNames.includes('get_content_overview') && !roNames.includes('claim_content_run'), 'read-only preset has no write tools');

  const badType = await admin('POST', '/mcp/connector-keys', { name: 'x', client_type: 'unknown' });
  assert.equal(badType.status, 400);
  const badScope = await admin('POST', '/mcp/connector-keys', { name: 'x', client_type: 'custom', scopes: ['users.manage'] });
  assert.equal(badScope.status, 400, 'a connection cannot grant itself permissions outside the MCP agent role');

  // Rotating فارس revokes only فارس keys; ChatGPT keeps working.
  const fares2 = await admin('POST', '/mcp/connector-keys', { name: 'فارس', client_type: 'muse', permission_preset: 'content', revoke_others: true });
  assert.equal(fares2.status, 200);
  assert.equal((await rpc(fares.json.token, 'tools/list')).status, 403, 'rotated فارس key is refused');
  assert.equal((await rpc(chatgpt.json.token, 'tools/list')).status, 200, 'another assistant is untouched by rotation');

  // The scheduled worker can be pinned to one connection.
  const claude = await admin('POST', '/mcp/connector-keys', { name: 'Claude owner', client_type: 'claude' });
  assert.equal(claude.status, 200);
  const saved = await admin('PUT', '/content/connections', { worker: { token_id: fares2.json.id, poll_times: ['05:58', '10:58'] } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(saved.json.worker.token_id, fares2.json.id);
  const denied = await rpc(claude.json.token, 'tools/call', { name: 'claim_content_run', arguments: {} });
  assert.match(JSON.stringify(denied.json), /لست المنفّذ المثبّت/, 'unassigned work is claimable only by the pinned executor, told plainly');
  const st = await rpc(claude.json.token, 'tools/call', { name: 'get_executor_status', arguments: {} });
  assert.match(JSON.stringify(st.json), /"you_are_executor":false/);
  const mine = await rpc(fares2.json.token, 'tools/call', { name: 'claim_content_run', arguments: {} });
  assert.equal(mine.status, 200);
  assert.match(JSON.stringify(mine.json), /Nothing is waiting/);
  const ineligible = await admin('PUT', '/content/connections', { worker: { token_id: chatgpt.json.id } });
  assert.equal(ineligible.status, 400, 'a read-only key cannot be the scheduled worker');
  await admin('PUT', '/content/connections', { worker: { token_id: null } });

  const keys = await admin('GET', '/mcp/connector-keys');
  const listed = keys.json.items.find(x => x.id === fares2.json.id);
  assert.equal(listed.client_type, 'muse');
  assert.ok(listed.created_at && listed.last_used_at, 'creation and last use are listed');
  assert.doesNotMatch(JSON.stringify(keys.json), /nxh_|token_hash/);
});

test('MCP connections: unified row actions test and edit name/preset/expiry', async () => {
  const created = await admin('POST', '/mcp/connector-keys', { name: 'قابل للتعديل', client_type: 'muse', permission_preset: 'read_only' });
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const id = created.json.id;

  const t1 = await admin('POST', `/mcp/connector-keys/${id}/test`);
  assert.equal(t1.status, 200);
  assert.equal(t1.json.ok, true); assert.equal(t1.json.status, 'active');
  assert.equal(t1.json.permission_preset, 'read_only');
  assert.equal(t1.json.eligible, false, 'read-only is not eligible for scheduled work');
  assert.ok(!JSON.stringify(t1.json).includes(created.json.token), 'test must not leak the key');
  assert.equal((await admin('POST', '/mcp/connector-keys/999999/test')).status, 404);

  const edited = await admin('POST', `/mcp/connector-keys/${id}`, { name: 'اسم جديد', permission_preset: 'content', expires_days: 30 });
  assert.equal(edited.status, 200, JSON.stringify(edited.json));
  assert.equal(edited.json.name, 'اسم جديد');
  assert.ok(edited.json.scopes.includes('content.write'));
  assert.ok(new Date(edited.json.expires_at) > new Date());
  const t2 = await admin('POST', `/mcp/connector-keys/${id}/test`);
  assert.equal(t2.json.permission_preset, 'content'); assert.equal(t2.json.eligible, true);
  const cleared = await admin('POST', `/mcp/connector-keys/${id}`, { expires_days: null });
  assert.equal(cleared.json.expires_at, null);
  assert.equal((await admin('POST', `/mcp/connector-keys/${id}`, { permission_preset: 'root' })).status, 400);
  assert.equal((await admin('POST', `/mcp/connector-keys/${id}`, { name: ' ' })).status, 400);

  const keys = await admin('GET', '/mcp/connector-keys');
  assert.equal(keys.json.items.find(x => x.id === id).permission_preset, 'content', 'preset derived in list');
  const envRow = keys.json.items.find(x => x.from_env);
  if (envRow) {
    const envTest = await admin('POST', `/mcp/connector-keys/${envRow.id}/test`);
    assert.equal(envTest.status, 200); assert.equal(envTest.json.from_env, true);
    assert.equal(envRow.client_type, 'claude', 'env row type is Claude');
  }

  await admin('POST', `/tokens/${id}/revoke`);
  const t3 = await admin('POST', `/mcp/connector-keys/${id}/test`);
  assert.equal(t3.json.ok, false); assert.equal(t3.json.status, 'revoked'); assert.equal(t3.json.eligible, false);

  const audit = await pool.query(`SELECT action FROM audit_logs WHERE entity_type='api_token' AND action='api_token.update'`);
  assert.ok(audit.rows.length >= 2, 'edits audited');
});

test('MCP connections: Claude env row is type claude, editable and revocable; boot does not resurrect it', async () => {
  const users = require('../src/core/users');
  const CTC = require('../src/modules/content/connections');
  process.env.MCP_TOKEN = 'test-env-claude-token-123456';
  try {
    await users.ensureMcpTokenFromEnv();
    const rpcEnv = async () => {
      const r = await fetch(`${base}/mcp/${encodeURIComponent(process.env.MCP_TOKEN)}`, { method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
      return r.status;
    };
    assert.equal(await rpcEnv(), 200, 'env Claude key authenticates');

    const keys = await admin('GET', '/mcp/connector-keys');
    const envRow = keys.json.items.find(x => x.from_env);
    assert.ok(envRow, 'env row listed');
    assert.equal(envRow.client_type, 'claude', 'env row type is Claude');
    assert.equal(envRow.name, 'Claude');

    // Pinned as scheduled worker, immediate Claude start stays correct.
    const info = await CTC.workerInfo({ claude: { url: 'https://api.anthropic.com/v1/claude_code/routines/trig_abcdefghij/fire', token: 'sealed' },
      worker: { token_id: envRow.id } });
    assert.equal(info.client_type, 'claude');
    assert.equal(info.eligible, true);
    assert.equal(info.immediate_claude, true);

    // Edit name/preset/expiry like any other row; boot keeps the edit.
    const edited = await admin('POST', `/mcp/connector-keys/${envRow.id}`, { name: 'Claude الرئيسي', permission_preset: 'content', expires_days: 90 });
    assert.equal(edited.status, 200, JSON.stringify(edited.json));
    assert.equal(edited.json.from_env, true);
    assert.ok(edited.json.scopes.includes('content.write'));
    await users.ensureMcpTokenFromEnv();
    const afterBoot = (await admin('GET', '/mcp/connector-keys')).json.items.find(x => x.from_env);
    assert.equal(afterBoot.name, 'Claude الرئيسي', 'boot does not rewrite the row');
    assert.equal(afterBoot.permission_preset, 'content', 'boot does not reset scopes');
    assert.ok(afterBoot.expires_at, 'boot does not clear expiry');
    const cleared = await admin('POST', `/mcp/connector-keys/${envRow.id}`, { permission_preset: 'full', expires_days: null });
    assert.equal(cleared.status, 200);

    // Revoke works and is permanent across boot.
    assert.equal((await admin('POST', `/tokens/${envRow.id}/revoke`)).status, 200);
    assert.equal(await rpcEnv(), 403, 'revoked Claude env key is refused');
    await users.ensureMcpTokenFromEnv();
    assert.equal(await rpcEnv(), 403, 'restart does not resurrect a revoked Claude key');
    const t = await admin('POST', `/mcp/connector-keys/${envRow.id}/test`);
    assert.equal(t.json.ok, false); assert.equal(t.json.status, 'revoked'); assert.equal(t.json.client_type, 'claude');
  } finally { delete process.env.MCP_TOKEN; }
});
