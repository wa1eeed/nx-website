'use strict';
/* Owner 6.28 (D-22): the main site's own pages under /admin and MCP. The home page is imported
 * from the static file with the same markup, edited as a draft, previewed, published, restored. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

let pool, server, base, aiToken, editorCookie;
async function mcp(method, params = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return r.json();
}
async function call(name, args = {}) {
  const res = (await mcp('tools/call', { name, arguments: args })).result;
  return { isError: !!res.isError, data: res.structuredContent || (() => { try { return JSON.parse(res.content[0].text); } catch (_) { return res.content[0].text; } })() };
}
const get = (p) => fetch(base + p).then(async r => ({ status: r.status, text: await r.text(), headers: r.headers }));
async function editor(method, p, body) {
  const r = await fetch(base + '/api/hub' + p, { method, headers: { 'content-type': 'application/json', cookie: editorCookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}

test.before(async () => {
  await H.createDb();
  const { migrate } = require('../src/db/migrate');
  ({ pool } = require('../src/db/pool'));
  await migrate(pool, { log: () => {} });
  server = require('../src/app').listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const users = require('../src/core/users');
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true });
  aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
  await users.createUser({ email: 'editor@nx.test', full_name: 'Editor', password: 'Maple-grove-6612', roles: ['marketing_editor'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'editor@nx.test', password: 'Maple-grove-6612' }) });
  editorCookie = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); await pool.end(); await H.dropDb(); });

test('the site map lists every static page by section; nothing is served by the Hub before publishing', async () => {
  const l = await call('list_site_pages');
  assert.equal(l.isError, false);
  assert.deepEqual(l.data.sections.map(s => s.key), ['home', 'services', 'solutions', 'sectors', 'work', 'contact', 'legal']);
  assert.ok(l.data.pages.length >= 80);
  assert.equal(l.data.pages.find(p => p.path === '/ar/').status, 'not_imported');
  assert.equal((await get('/ar/')).status, 404, 'unpublished paths fall through (nginx keeps the static file)');
});

test('the home page imports with its own markup: same sections, head fields, scripts, no inline handlers', async () => {
  const r = await call('import_site_page', { path: '/ar/' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  const ids = r.data.doc.blocks.map(b => b.id);
  assert.deepEqual(ids, ['hero', 'trust', 'services', 'why', 'sectors', 'work', 'band', 'proc', 'faq', 'contact']);
  assert.equal(r.data.doc.body_class, 'p-home');
  assert.match(r.data.doc.head.title, /NX Solutions/);
  assert.ok(r.data.doc.head.jsonld.length >= 2);
  assert.deepEqual(r.data.doc.scripts.map(s => s.split('?')[0]), ['/assets/js/nx-form.js', '/assets/js/nx-analytics.js']);
  const html = r.data.doc.blocks.map(b => b.html).join('');
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  assert.match(html, /data-hide-on-error/);
  // every section of the static page is kept, word for word apart from the handler
  const st = fs.readFileSync(path.join(__dirname, '..', '..', 'ar', 'index.html'), 'utf8');
  for (const b of r.data.doc.blocks) assert.ok(st.replace(/\sonerror="this\.style\.display='none'"/g, ' data-hide-on-error').includes(b.html), `block ${b.id} identical`);
  assert.equal((await call('import_site_page', { path: '/ar/' })).isError, true, 'second import needs replace:true');
});

test('drafts are validated: no scripts, handlers, frames or script URLs; edits are atomic', async () => {
  const bad = [
    [{ op: 'update_block', id: 'band', html: '<section><script>alert(1)</script></section>' }, /<script> is not allowed/],
    [{ op: 'update_block', id: 'band', html: '<section><img src="x" onerror="alert(1)"></section>' }, /inline handler/],
    [{ op: 'update_block', id: 'band', html: '<section><a href="javascript:alert(1)">x</a></section>' }, /unsafe URL/],
    [{ op: 'update_block', id: 'band', html: '<section><a href="&#106;avascript:alert(1)">x</a></section>' }, /unsafe URL/],
    [{ op: 'update_block', id: 'band', html: '<section><iframe src="https://e.example"></iframe></section>' }, /<iframe> is not allowed/],
    [{ op: 'update_block', id: 'band', html: '<section><div></section>' }, /does not close|unclosed/],
    [{ op: 'add_block', block: { id: 'x', label: 'x', html: '<div style="background:url(javascript:alert(1))"></div>' } }, /unsafe style/],
  ];
  for (const [op, re] of bad) {
    const r = await call('update_site_page', { page: '/ar/', operations: [op] });
    assert.equal(r.isError, true, JSON.stringify(op)); assert.match(JSON.stringify(r.data), re);
  }
  const s = await call('update_site_page', { page: '/ar/', scripts: ['https://evil.example/x.js'] });
  assert.equal(s.isError, true);
  const v = (await call('get_site_page', { page: '/ar/' })).data.version;
  const ok = await call('update_site_page', { page: '/ar/', expected_version: v, head: { title: 'NX Solutions، الشريك التقني للتحول الرقمي (تجربة)' },
    operations: [{ op: 'replace_text', id: 'faq', find: 'أسئلة تهمّك', replace: 'أسئلة يطرحها عملاؤنا' }, { op: 'move_block', id: 'band', after: 'hero' }] });
  assert.equal(ok.isError, false, JSON.stringify(ok.data));
  assert.equal(ok.data.version, v + 1);
  assert.deepEqual(ok.data.doc.blocks.map(b => b.id).slice(0, 3), ['hero', 'band', 'trust']);
  assert.match(ok.data.doc.blocks.find(b => b.id === 'faq').html, /أسئلة يطرحها عملاؤنا/);
  const stale = await call('update_site_page', { page: '/ar/', expected_version: v, head: { keywords: 'x' } });
  assert.equal(stale.isError, true); assert.match(JSON.stringify(stale.data), /version_conflict/);
});

test('preview is private; publishing serves the page from the Hub with the site chrome; restore and discard work', async () => {
  const pv = await call('preview_site_page', { page: '/ar/' });
  const html = (await get(new URL(pv.data.preview_url).pathname)).text;
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /أسئلة يطرحها عملاؤنا/);
  assert.equal((await get('/site/_preview/not-a-token')).status, 404);
  // a marketing editor may edit but not publish
  const id = (await call('get_site_page', { page: '/ar/' })).data.id;
  assert.equal((await editor('POST', `/site/pages/${id}/publish`, {})).status, 403);
  assert.equal((await editor('GET', `/site/pages/${id}`)).status, 200);
  const pub = await call('publish_site_page', { page: '/ar/', note: 'test' });
  assert.equal(pub.isError, false, JSON.stringify(pub.data));
  assert.equal(pub.data.status, 'published');
  const live = await get('/ar/');
  assert.equal(live.status, 200);
  assert.equal(live.headers.get('x-nx-site-page'), 'hub');
  assert.match(live.text, /<nav class="bar" id="bar">/);
  assert.match(live.text, /<footer>/);
  assert.match(live.text, /<link rel="canonical" href="https:\/\/nx\.sa\/ar\/">/);
  assert.match(live.text, /hreflang="en" href="https:\/\/nx\.sa\/en\/"/);
  assert.match(live.text, /<body class="p-home">/);
  assert.match(live.text, /href="#services"/, 'home anchors stay in-page');
  assert.doesNotMatch(live.text, /onclick=|onerror=/);
  assert.match(live.text, /application\/ld\+json/);
  // restore the imported version into the draft, then discard back to the live one
  const revs = (await call('list_site_page_revisions', { page: '/ar/' })).data.revisions;
  assert.deepEqual(revs.map(r => r.kind).slice(0, 3), ['publish', 'save', 'import']);
  const imp = revs.find(r => r.kind === 'import');
  const rs = await call('restore_site_page_revision', { page: '/ar/', revision_id: imp.id });
  assert.equal(rs.isError, false); assert.equal(rs.data.status, 'changed');
  assert.match((await get('/ar/')).text, /أسئلة يطرحها عملاؤنا/, 'live page unchanged until publish');
  const dd = await call('discard_site_page_draft', { page: '/ar/' });
  assert.equal(dd.data.status, 'published');
  await assert.rejects(pool.query('DELETE FROM site_page_revisions'), /append-only/);
  const audit = (await pool.query(`SELECT action FROM audit_logs WHERE action LIKE 'site.%' ORDER BY id`)).rows.map(r => r.action);
  for (const a of ['site.page_import', 'site.page_update', 'site.page_publish', 'site.page_restore', 'site.page_discard_draft']) assert.ok(audit.includes(a), a);
});

test('the English home page imports too', async () => {
  const r = await call('import_site_page', { path: '/en/' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.equal(r.data.doc.blocks.length, 10);
  assert.equal(r.data.lang, 'en');
});

test('a redesign can add allow-listed stylesheets (/assets/css only) and a body class', async () => {
  for (const bad of [['https://evil.example/x.css'], ['/assets/css/nx.css'], ['/assets/css/../x.css'], ['/x.css']]) {
    const st = await call('update_site_page', { page: '/ar/', styles: bad });
    assert.equal(st.isError, true, JSON.stringify(bad)); assert.match(JSON.stringify(st.data), /stylesheet not allowed/);
  }
  const sty = await call('update_site_page', { page: '/ar/', styles: ['/assets/css/home-v2.css?v=1'], body_class: 'p-home hv2' });
  assert.equal(sty.isError, false, JSON.stringify(sty.data));
  assert.deepEqual(sty.data.doc.styles, ['/assets/css/home-v2.css?v=1']);
  const spv = await call('preview_site_page', { page: '/ar/' });
  const shtml = (await get(new URL(spv.data.preview_url).pathname)).text;
  assert.match(shtml, /<link rel="stylesheet" href="\/assets\/css\/home-v2\.css\?v=1">/);
  assert.match(shtml, /<body class="p-home hv2">/);
  const unsty = await call('update_site_page', { page: '/ar/', styles: [], body_class: 'p-home' });
  assert.equal(unsty.data.doc.styles, undefined);
});

test('a page with its own stylesheet imports with it; inline <style> or <script> must move to files first (owner 6.36)', async () => {
  const r = await call('import_site_page', { path: '/ar/solutions/plate-market/' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.deepEqual(r.data.doc.styles.map(s => s.split('?')[0]), ['/assets/css/nx-request.css', '/assets/css/plate-market-ar.css']);
  assert.ok(r.data.doc.scripts.some(s => s.startsWith('/assets/js/plate-market-ar.js')));
  const D = require('../src/modules/site/doc');
  const page = fs.readFileSync(path.join(__dirname, '../../ar/solutions/plate-market/index.html'), 'utf8');
  const withStyle = page.replace('</head>', '<style>.x{color:red}</style>\n</head>');
  assert.throws(() => D.fromStatic(withStyle), /inline <style> block\(s\) in the page head: move them into \/assets\/css first/);
});

test('tracking ids from /admin reach published site pages under consent; verification tokens become meta tags (owner 6.38)', async () => {
  const before = await get('/ar/');
  assert.equal(before.status, 200);
  assert.match(before.text, /googletagmanager\.com\/gtm\.js/, 'no ids set: the shell keeps the site GTM snippet');
  assert.doesNotMatch(before.text, /nx-consent\.js|google-site-verification/);
  const set = await call('update_tracking_pixels', { ga4: 'G-ABC12345', meta: '1234567890123', google_verification: '<meta name="google-site-verification" content="Abc_def-1234567890xyzQ" />', bing_verification: 'not-hex' });
  assert.equal(set.isError, true, 'bad bing token is refused');
  const ok = await call('update_tracking_pixels', { ga4: 'G-ABC12345', meta: '1234567890123', google_verification: '<meta name="google-site-verification" content="Abc_def-1234567890xyzQ" />' });
  assert.equal(ok.isError, false, JSON.stringify(ok.data));
  assert.equal(ok.data.google_verification, 'Abc_def-1234567890xyzQ', 'a pasted meta tag keeps only its content');
  const live = (await get('/ar/')).text;
  assert.match(live, /<meta name="google-site-verification" content="Abc_def-1234567890xyzQ">/);
  assert.match(live, /<script src="\/assets\/js\/nx-consent\.js\?v=1" defer><\/script>/);
  const px = JSON.parse(/data-nx-px="([^"]+)"/.exec(live)[1].replace(/&quot;/g, '"'));
  assert.equal(px.ga4, 'G-ABC12345'); assert.equal(px.meta, '1234567890123');
  assert.match(px.gtm || '', /^GTM-/, 'the site GTM container moves under the consent layer');
  assert.equal(px.google_verification, undefined);
  assert.doesNotMatch(live, /googletagmanager\.com\/gtm\.js/, 'no second, consent-less GTM snippet');
  const pv = await call('preview_site_page', { page: '/ar/' });
  const ph = (await get(new URL(pv.data.preview_url).pathname)).text;
  assert.doesNotMatch(ph, /nx-consent\.js|data-nx-px|google-site-verification/, 'previews never track');
  await call('update_tracking_pixels', {});
  const after = (await get('/ar/')).text;
  assert.doesNotMatch(after, /nx-consent\.js|google-site-verification/);
  assert.match(after, /googletagmanager\.com\/gtm\.js/);
});

test('a prepared page document shipped with the Hub loads into the draft in one call (owner 6.41)', async () => {
  const miss = await call('load_site_page_draft', { path: '/ar/sectors/no-such-page/' });
  assert.equal(miss.isError, true);
  assert.match(JSON.stringify(miss.data), /services\/grow/, 'the error lists the prepared pages');
  const r = await call('load_site_page_draft', { path: '/ar/services/grow/' });
  assert.equal(r.isError, false, JSON.stringify(r.data));
  assert.equal(r.data.status, 'draft');
  assert.ok(r.data.blocks.some(b => b.id === 'areas'));
  const page = (await call('get_site_page', { page: '/ar/services/grow/' })).data;
  assert.equal(page.doc.body_class, 'p-svc hv2 mo');
  assert.equal((await get('/ar/services/grow/')).status, 404, 'nothing goes live before publish');
  const again = await call('load_site_page_draft', { path: '/ar/services/grow/' });
  assert.equal(again.data.unchanged, true);
  const audit = (await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action='site.page_load'`)).rows[0].n;
  assert.equal(audit, 1);
});
