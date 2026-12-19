'use strict';
/* M2b: the control panel at /admin and the admin API it uses (Spec §32, §35, §52). */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

let pool, server, base, users, adminCookie, editorCookie, adminId;

async function req(method, path, { cookie, body, headers = {} } = {}) {
  const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, json, text, headers: r.headers };
}
async function login(email, password) {
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 200, `login ${email}`);
  return r.headers.get('set-cookie').split(';')[0];
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  const app = require('../src/app');
  users = require('../src/core/users');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  adminId = (await users.createUser({ email: 'owner@test', full_name: 'Owner', password: 'owner-pass-123', roles: ['super_admin'] })).id;
  await users.createUser({ email: 'editor@test', full_name: 'Editor', password: 'editor-pass-12', roles: ['marketing_editor'] });
  adminCookie = await login('owner@test', 'owner-pass-123');
  editorCookie = await login('editor@test', 'editor-pass-12');
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('/admin serves the panel with a strict CSP, noindex and no inline script', async () => {
  const r = await req('GET', '/admin/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(r.text, /<script>[^<]|\son[a-z]+="/);
  assert.equal((await req('GET', '/admin')).status, 301);
  const js = await req('GET', '/admin/_a/admin.js');
  assert.equal(js.status, 200);
  assert.doesNotMatch(js.text, /innerHTML|insertAdjacentHTML|document\.write|eval\(/, 'panel never parses data as HTML');
  assert.equal((await req('GET', '/admin/_a/../../app.js')).status !== 200, true);
});

test('overview and component metadata respect permissions', async () => {
  const o = await req('GET', '/api/hub/overview', { cookie: adminCookie });
  assert.equal(o.status, 200);
  assert.ok(Array.isArray(o.json.pages) && Array.isArray(o.json.recent_activity));
  const e = await req('GET', '/api/hub/overview', { cookie: editorCookie });
  assert.equal(e.json.recent_activity, undefined, 'editor has no audit.read');
  const comps = await req('GET', '/api/hub/landing/components', { cookie: editorCookie });
  assert.ok(comps.json.components.length >= 29 && comps.json.page_types.length >= 10);
  const doc = await req('GET', '/api/hub/landing/components/doc', { cookie: editorCookie });
  assert.ok(doc.json.schema.properties.sections);
  assert.equal((await req('GET', '/api/hub/landing/components/nope', { cookie: editorCookie })).status, 404);
});

test('admin panel flow: create, edit sections, review, publish, live page (S29 via UI API)', async () => {
  const p = (await req('POST', '/api/hub/landing/pages', { cookie: adminCookie, body: { internal_name: 'Admin page', slug: 'admin-made-page', lang: 'ar', page_type: 'service' } })).json;
  assert.equal(p.status, 'draft');
  const doc = { ...p.doc, summary: 'صفحة أنشئت من لوحة التحكم لاختبار المسار الكامل من الإنشاء حتى النشر دون أي تعديل في الكود.',
    conversion: { primary_goal: 'book_consultation' },
    seo: { title: 'استشارة تقنية لشركات الخدمات | NX', description: 'احجز استشارة تقنية مع فريق NX لتحديد الحل المناسب لعملياتك، من التحليل حتى خطة التنفيذ، مع متابعة واضحة.', primary_keyword: 'استشارة تقنية' },
    strategy: { objective: 'حجز استشارات', icp: 'شركات الخدمات', awareness_level: 'problem_aware', primary_conversion_goal: 'book_consultation', traffic_source: 'organic_search', copy_framework: 'PAS', pain_points: ['عمليات يدوية'], value_proposition: 'وضوح' },
    sections: [
      { id: 'hero', type: 'hero', variant: 'centered', purpose: 'attention', props: { headline: 'حوّل عملياتك اليدوية إلى نظام واضح', subheadline: 'استشارة تقنية من فريق NX.', primary_cta: { label: 'احجز استشارة مع فريق NX', action: 'anchor', href: 'final', goal: 'book_consultation' } } },
      { id: 'final', type: 'cta_banner', variant: 'primary', purpose: 'conversion', props: { heading: 'جاهز نبدأ؟', primary_cta: { label: 'احجز استشارة مع فريق NX', action: 'link', href: '/ar/contact/', goal: 'book_consultation' } } },
    ] };
  let r = await req('PATCH', `/api/hub/landing/pages/${p.id}`, { cookie: adminCookie, body: { expected_version: p.version, doc } });
  assert.equal(r.status, 200, r.text);
  const stale = await req('PATCH', `/api/hub/landing/pages/${p.id}`, { cookie: adminCookie, body: { expected_version: p.version, doc } });
  assert.equal(stale.status, 409); assert.equal(stale.json.code, 'version_conflict');
  const bad = await req('PATCH', `/api/hub/landing/pages/${p.id}`, { cookie: adminCookie, body: { doc: { ...doc, sections: [{ id: 'x', type: 'hero', props: { headline: '<script>alert(1)</script>' } }] } } });
  assert.equal(bad.status, 422); assert.ok(Array.isArray(bad.json.details), 'validation details reach the editor');
  const prev = await req('POST', `/api/hub/landing/pages/${p.id}/preview`, { cookie: adminCookie, body: { hours: 2 } });
  const path = new URL(prev.json.preview_url).pathname;
  const pv = await req('GET', path);
  assert.equal(pv.status, 200); assert.match(pv.text, /حوّل عملياتك اليدوية/);
  const q = await req('GET', `/api/hub/landing/pages/${p.id}/quality`, { cookie: adminCookie });
  assert.equal(q.json.publishing_readiness, 'needs_editorial_review', JSON.stringify(q.json.critical_issues));
  // an editor can write but cannot publish
  assert.equal((await req('POST', `/api/hub/landing/pages/${p.id}/publish`, { cookie: editorCookie, body: {} })).status, 403);
  await req('POST', `/api/hub/landing/pages/${p.id}/quality-review`, { cookie: adminCookie, body: { scores: { offer: 13, hook: 9, audience: 9, content: 13, design: 9, cta: 14, trust: 8, seo: 9, performance: 5 } } });
  const pub = await req('POST', `/api/hub/landing/pages/${p.id}/publish`, { cookie: adminCookie, body: { pair_override_reason: 'test fixture: single-language page' } });
  assert.equal(pub.status, 200, pub.text);
  const live = await req('GET', '/landing/admin-made-page/');
  assert.equal(live.status, 200); assert.match(live.text, /<link rel="canonical" href="https:\/\/nx.sa\/landing\/admin-made-page\/">/);
  const hub = await req('GET', '/landing/');
  assert.match(hub.text, /admin-made-page/, 'published public page appears as a card on /landing');
});

test('users: create, roles, status, self-protection, audit', async () => {
  assert.equal((await req('GET', '/api/hub/users', { cookie: editorCookie })).status, 403);
  const c = await req('POST', '/api/hub/users', { cookie: adminCookie, body: { email: 'sales@nx.test', full_name: 'Sales', password: 'short', roles: ['sales_agent'] } });
  assert.equal(c.status, 400);
  const ok = await req('POST', '/api/hub/users', { cookie: adminCookie, body: { email: 'sales@nx.test', full_name: 'Sales', password: 'Tiger-lily-4821', roles: ['sales_agent'] } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await req('POST', '/api/hub/users', { cookie: adminCookie, body: { email: 'sales@nx.test', full_name: 'X', password: 'Tiger-lily-4821' } })).status, 409);
  assert.equal((await req('POST', '/api/hub/users', { cookie: adminCookie, body: { email: 'y@test', full_name: 'Y', password: 'Tiger-lily-4821', roles: ['god'] } })).status, 400);
  const salesCookie = await login('sales@nx.test', 'Tiger-lily-4821');
  const up = await req('PATCH', `/api/hub/users/${ok.json.id}`, { cookie: adminCookie, body: { roles: ['marketing_editor'], status: 'suspended' } });
  assert.equal(up.status, 200, up.text); assert.deepEqual(up.json.roles, ['marketing_editor']);
  assert.equal((await req('GET', '/api/hub/auth/me', { cookie: salesCookie })).status, 401, 'suspending a user ends their sessions');
  assert.equal((await req('PATCH', `/api/hub/users/${adminId}`, { cookie: adminCookie, body: { status: 'suspended' } })).status, 400);
  assert.equal((await req('PATCH', `/api/hub/users/${adminId}`, { cookie: adminCookie, body: { roles: ['marketing_editor'] } })).status, 400);
  const roles = await req('GET', '/api/hub/roles', { cookie: adminCookie });
  const ai = roles.json.items.find(r => r.key === 'ai_agent');
  // D-23: Claude manages everything except money, users/tokens and knowledge approval
  assert.ok(ai.permissions.includes('landing.publish') && ai.permissions.includes('settings.manage') && ai.permissions.includes('payments.read'));
  assert.ok(!ai.permissions.some(p => /^(payments\.(record|confirm)|commissions\.(manage|approve|pay)|users\.manage|knowledge\.approve)$/.test(p)));
  const a = (await pool.query(`SELECT * FROM audit_logs WHERE action='user.update' AND entity_id=$1`, [String(ok.json.id)])).rows[0];
  assert.deepEqual(a.before.roles, ['sales_agent']);
});

test('API tokens: create, list (no secrets), revoke stops MCP access', async () => {
  const ai = await users.createUser({ email: 'agent@test', full_name: 'Agent', roles: ['ai_agent'], is_system: true });
  const t = await req('POST', '/api/hub/tokens', { cookie: adminCookie, body: { user_id: ai.id, name: 'claude', scopes: ['landing.read'] } });
  assert.equal(t.status, 200); assert.match(t.json.token, /^nxh_/);
  const mcp = (tok) => fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  const before = await mcp(t.json.token);
  assert.equal(before.status, 200);
  const names = (await before.json()).result.tools.map(x => x.name);
  assert.ok(names.includes('get_landing_page') && !names.includes('create_landing_page'), 'scopes narrow the tool list');
  const list = await req('GET', '/api/hub/api-tokens', { cookie: adminCookie });
  assert.ok(list.json.items.some(x => x.name === 'claude'));
  assert.doesNotMatch(list.text, /nxh_|token_hash/);
  assert.equal((await req('POST', `/api/hub/tokens/${t.json.id}/revoke`, { cookie: adminCookie })).status, 200);
  assert.notEqual((await mcp(t.json.token)).status, 200, 'revoked token is refused');
  assert.equal((await req('POST', `/api/hub/tokens/${t.json.id}/revoke`, { cookie: adminCookie })).status, 404);
});

test('media registry: approved hosts only, alt text required; shared with MCP', async () => {
  const bad = await req('POST', '/api/hub/media', { cookie: editorCookie, body: { url: 'https://evil.example/x.png', kind: 'image', alt_ar: 'x' } });
  assert.equal(bad.status, 400);
  assert.equal((await req('POST', '/api/hub/media', { cookie: editorCookie, body: { url: 'https://media.nx.sa/a.png', kind: 'image' } })).status, 400);
  assert.equal((await req('POST', '/api/hub/media', { cookie: editorCookie, body: { url: 'https://media.nx.sa/a.png', kind: 'image', alt_ar: 'صورة', width: 'abc' } })).status, 400);
  const ok = await req('POST', '/api/hub/media', { cookie: editorCookie, body: { url: 'https://media.nx.sa/a.png', kind: 'image', alt_ar: 'صورة', width: 1200, height: 630 } });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.source, 'admin');
  const list = await req('GET', '/api/hub/media', { cookie: editorCookie });
  assert.ok(list.json.items.some(m => m.url === 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/a.png'));
});

test('settings: approved WhatsApp number validated, audited, and used by CTAs', async () => {
  assert.equal((await req('GET', '/api/hub/settings/hub', { cookie: editorCookie })).status, 403);
  assert.equal((await req('PUT', '/api/hub/settings/hub', { cookie: adminCookie, body: { hub_contact: { whatsapp: '0500' } } })).status, 400);
  assert.equal((await req('PUT', '/api/hub/settings/hub', { cookie: adminCookie, body: { hub_contact: { email: 'not-an-email' } } })).status, 400);
  const ok = await req('PUT', '/api/hub/settings/hub', { cookie: adminCookie, body: { hub_contact: { whatsapp: '+966 50 000 0000', email: 'hello@nx.sa' } } });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.hub_contact.whatsapp, '966500000000');
  const a = (await pool.query(`SELECT * FROM audit_logs WHERE action='settings.hub_contact'`)).rows[0];
  assert.equal(a.after.whatsapp, '966500000000');
  const k = await req('GET', '/api/hub/knowledge-meta', { cookie: editorCookie });
  assert.ok(k.json.kinds.includes('testimonial') && k.json.data_schemas.testimonial);
});

test('cross-site POST is refused (CSRF guard) and large documents fit', async () => {
  const r = await req('POST', '/api/hub/landing/pages', { cookie: adminCookie, headers: { origin: 'https://evil.example' }, body: { internal_name: 'x', slug: 'x-page', lang: 'ar', page_type: 'service' } });
  assert.equal(r.status, 403);
  const p = (await req('POST', '/api/hub/landing/pages', { cookie: adminCookie, body: { internal_name: 'Big', slug: 'big-page', lang: 'ar', page_type: 'service' } })).json;
  const items = Array.from({ length: 12 }, (_, i) => ({ q: `سؤال رقم ${i} ` + 'ن'.repeat(150), a: 'إجابة '.repeat(120) }));
  const sections = Array.from({ length: 8 }, (_, i) => ({ id: `faq-${i}`, type: 'faq', purpose: 'objection_handling', props: { heading: 'أسئلة', items } }));
  const big = await req('PATCH', `/api/hub/landing/pages/${p.id}`, { cookie: adminCookie, body: { doc: { ...p.doc, sections } } });
  assert.ok(JSON.stringify(sections).length > 32 * 1024);
  assert.notEqual(big.status, 413, 'documents above the legacy 32kb limit are accepted');
});

test('ADMIN_EMAIL/ADMIN_PASSWORD bootstrap a Hub super admin (first deploy, no terminal)', async () => {
  process.env.ADMIN_EMAIL = 'boot@nx.test'; process.env.ADMIN_PASSWORD = 'boot-pass-1234';
  const id = await users.ensureHubAdminFromEnv();
  assert.ok(id);
  const c = await login('boot@nx.test', 'boot-pass-1234');
  const me = await req('GET', '/api/hub/auth/me', { cookie: c });
  assert.ok(me.json.user.roles.includes('super_admin'));
  delete process.env.ADMIN_EMAIL; delete process.env.ADMIN_PASSWORD;
});
