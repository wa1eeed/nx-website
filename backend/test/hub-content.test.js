'use strict';
/* Content engine (owner 6.74): real database and HTTP; Claude, the blog and Buffer are a local stand-in. */
const H = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');

const R2 = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev';
let pool, server, base, out, aiToken, admin, S, E, C;
const W = { fires: [], fireStatus: 200, blog: new Map(), buffer: new Map(), uploads: 0, lose: false, calls: [], bufferCalls: 0, bufferLimit: false, uploadStatus: 200 };
let n = 0; const oid = () => (++n).toString(16).padStart(24, '0');

function png(w, h) { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504E47, 0); b.writeUInt32BE(0x0D0A1A0A, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }
function mp4(w, h) { const t = Buffer.alloc(92); t.writeUInt32BE(92, 0); t.write('tkhd', 4, 'latin1'); t.writeUInt32BE(w * 65536, 84); t.writeUInt32BE(h * 65536, 88); const f = Buffer.alloc(16); f.writeUInt32BE(16, 0); f.write('ftyp', 4, 'latin1'); return Buffer.concat([f, t]); }
const article = (lang, extra = {}) => { const L = `/${lang}/`; const word = lang === 'ar' ? 'كلمة ' : 'word ';
  return { slug: 'bnpl-saudi', lang, title: lang === 'ar' ? 'اشتر الآن وادفع لاحقاً' : 'Buy now pay later', status: 'draft', live: false, date: null, category: 'fintech', url: `https://nx.sa${L}blog/bnpl-saudi/`, previewUrl: `https://nx.sa${L}blog/_preview/x/bnpl-saudi/`,
    fields: { title: 'T', description: 'D', summary: 'S', category: 'fintech', cover: `${R2}/c.png`, coverAlt: 'a', takeaways: ['1', '2', '3'], faq: [{ q: 'q', a: 'a' }, { q: 'q', a: 'a' }, { q: 'q', a: 'a' }] },
    body: `${word.repeat(720)}\n![a](${R2}/1.png "c") ![b](${R2}/2.png "c")\n[s](https://sama.gov.sa/a) [z](https://zatca.gov.sa/b) [x](${L}services/connect/) [y](${L}sectors/fintech/)`, ...extra }; };

function outside(req, res) {
  let b = []; req.on('data', c => b.push(c)); req.on('end', () => {
    b = Buffer.concat(b).toString(); const J = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.startsWith('/instant/')) { W.fires.push({ instant: req.url, text: JSON.parse(b).text, auth: req.headers.authorization }); return J(200, { session_url: 'https://provider.example/s1' }); }
    if (req.url.startsWith('/claude/')) { W.fires.push({ text: JSON.parse(b).text, auth: req.headers.authorization }); return W.fireStatus === 200 ? J(200, { claude_code_session_url: 'https://claude.ai/code/session_1' }) : J(W.fireStatus, { error: { message: 'no' } }); }
    if (req.url.startsWith('/media/')) { const m = /(\d+)x(\d+)\.(png|mp4)/.exec(req.url); if (!m) { res.writeHead(404); return res.end(); } res.writeHead(206); return res.end((m[3] === 'png' ? png : mp4)(+m[1], +m[2])); }
    if (req.url === '/buffer-upload') { W.bufferCalls++; if (W.bufferLimit) return J(429, {}); if (W.uploadStatus !== 200) return J(W.uploadStatus, {}); W.uploads++; return J(200, { id: `asset${W.uploads}`, status: 'ready' }); }
    if (req.url.startsWith('/blog/')) {
      if (req.url !== '/blog/blog-secret-key-1') return J(403, {});
      const { name, arguments: a } = JSON.parse(b).params; W.calls.push(name); const ok = (o) => J(200, { result: { content: [{ type: 'text', text: JSON.stringify(o) }] } });
      const k = `${a.slug}/${a.lang}`; const p = W.blog.get(k);
      if (name === 'list_posts') return ok({ posts: [...W.blog.values()] });
      const F = ['title', 'description', 'summary', 'takeaways', 'category', 'tags', 'cover', 'coverAlt', 'faq', 'cta']; const take = (o) => { for (const f of F) if (a[f] !== undefined) o.fields[f] = a[f]; if (a.body !== undefined) o.body = a.body; return o; };
      if (name === 'create_post') { if (p) return J(200, { result: { isError: true, content: [{ type: 'text', text: 'Error: already exists' }] } }); W.blog.set(k, take({ slug: a.slug, lang: a.lang, status: 'draft', live: false, date: null, url: `https://nx.sa/${a.lang}/blog/${a.slug}/`, previewUrl: 'https://nx.sa/p/', fields: {}, body: '', old: [] })); return ok({ ok: true }); }
      if (name === 'preview_post') return ok({ ok: true, previewUrl: `https://nx.sa/${a.lang}/blog/_preview/abc/${a.slug}/` });
      if (p && name === 'update_post') { (p.old = p.old || []).push({ fields: { ...p.fields }, body: p.body }); take(p); return ok({ ok: true }); }
      if (p && name === 'list_versions') return ok({ versions: (p.old || []).map((_, i) => ({ version: `2026-12-16T0${i}`, savedAt: 'x' })) });
      if (p && name === 'get_version') return ok({ ...p.old[Number(a.version.slice(-1))] });
      if (!p) return J(200, { result: { isError: true, content: [{ type: 'text', text: 'Error: No article' }] } });
      if (name === 'get_post') return ok(p);
      if (name === 'publish_post') { p.status = 'published'; p.date = a.publishAt || new Date().toISOString(); p.live = new Date(p.date) <= new Date(); return ok({ ok: true }); }
      if (name === 'unpublish_post') { p.status = 'draft'; p.live = false; return ok({ ok: true }); }
    }
    if (req.url === '/buffer') {
      W.bufferCalls++; if (W.bufferLimit) return J(429, {});
      if (req.headers.authorization !== 'Bearer buffer-key-123456789') return J(401, {});
      const { query: q, variables: v } = JSON.parse(b); const D = (data) => J(200, { data });
      if (q.includes('account{')) return D({ account: { organizations: [{ id: 'org1', name: 'NX' }] } });
      if (q.includes('channels(')) return D({ channels: [['tw', 'twitter'], ['ig', 'instagram'], ['tt', 'tiktok'], ['gb', 'googlebusiness']].map(([id, service]) => ({ id, name: id, displayName: null, service, isDisconnected: false })) });
      if (q.includes('posts(')) { const want = v.input.filter.status; return D({ posts: { edges: [...W.buffer.values()].filter(p => want.includes(p.status)).map(node => ({ node })), pageInfo: { hasNextPage: false } } }); }
      if (q.includes('createPost(')) { const p = { id: oid(), text: v.input.text, channelId: v.input.channelId, status: v.input.mode === 'shareNow' ? 'sent' : 'scheduled', dueAt: v.input.dueAt || new Date().toISOString(), input: v.input }; W.buffer.set(p.id, p); if (W.lose) return req.socket.destroy(); return D({ createPost: { post: p } }); }
      if (q.includes('editPost(')) { const p = W.buffer.get(v.input.id); Object.assign(p, { text: v.input.text, dueAt: v.input.dueAt || p.dueAt }); return D({ editPost: { post: p } }); }
      if (q.includes('deletePost(')) { W.buffer.delete(v.input.id); return D({ deletePost: { id: v.input.id } }); }
    }
    J(404, {});
  });
}
async function call(name, args = {}) {
  const r = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const res = (await r.json()).result; return { isError: !!res.isError, data: res.structuredContent || JSON.parse(res.content[0].text) };
}
async function ui(method, path, body) {
  const r = await fetch(`${base}/api/hub/content${path}`, { method, headers: { 'content-type': 'application/json', cookie: admin }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json() };
}
const ok = (r) => { assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; };
const good = (r) => { assert.equal(r.isError, false, JSON.stringify(r.data)); return r.data; };
const q1 = async (sql, a) => (await pool.query(sql, a)).rows[0];
async function readAll(run) { for (const g of run.guides) for (let i = 1; i <= g.parts; i++) good(await call('get_content_instructions', { key: g.key, part: i, run_id: run.run_id, claim: run.claim })); }

test.before(async () => {
  await H.createDb();
  out = http.createServer(outside).listen(0); await new Promise(r => out.once('listening', r));
  process.env.CONTENT_TEST_ORIGIN = `http://127.0.0.1:${out.address().port}`;
  const { migrate } = require('../src/db/migrate'); ({ pool } = require('../src/db/pool')); await migrate(pool, { log: () => {} });
  const users = require('../src/core/users'); S = require('../src/modules/content/service'); E = require('../src/modules/content/engine'); C = require('../src/modules/content/connections');
  server = require('../src/app').listen(0); base = `http://127.0.0.1:${server.address().port}`;
  const ai = await users.createUser({ email: 'ai@nx.test', full_name: 'AI', roles: ['ai_agent'], is_system: true }); aiToken = (await users.createToken({ userId: ai.id, name: 'claude' })).token;
  await users.createUser({ email: 'owner@nx.test', full_name: 'Owner', password: 'Maple-grove-6612', roles: ['super_admin'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@nx.test', password: 'Maple-grove-6612' }) }); admin = r.headers.get('set-cookie').split(';')[0];
});
test.after(async () => { server.close(); out.close(); out.closeAllConnections(); require('../src/core/events').stopWorker(); await pool.end(); await H.dropDb(); });

test('everything starts off; a section cannot be switched on before its setup is complete', async () => {
  const o = ok(await ui('GET', '/overview')); assert.equal(o.streams.length, 3); assert.ok(o.streams.every(s => !s.enabled && s.next_run_at === null && s.setup.length));
  const r = await ui('PUT', '/streams/blog', { enabled: true }); assert.equal(r.status, 400); assert.equal(r.json.code, 'setup_incomplete');
  await E.schedule(S.at('2026-12-17', '05:38')); assert.equal((await q1('SELECT count(*)::int n FROM content_runs')).n, 0);
});

test('connections: secrets are sealed and never returned, hosts are fixed, Google Business is never offered', async () => {
  assert.equal((await ui('PUT', '/connections', { claude: { url: 'https://evil.example/v1/claude_code/routines/trig_0123456789ab/fire' } })).status, 400);
  assert.equal((await ui('PUT', '/connections', { buffer: { api_key: 'wrong-key-000000000000' } })).status, 400);
  const c = ok(await ui('PUT', '/connections', { claude: { url: 'https://api.anthropic.com/v1/claude_code/routines/trig_0123456789ab/fire', token: 'sk-ant-oat01-abcdefghijklmnop' },
    blog: { token: 'https://blog.nx.sa/mcp/blog-secret-key-1' }, buffer: { api_key: 'buffer-key-123456789' } }));
  assert.deepEqual(c.buffer.channels.map(x => [x.service, x.enabled]), [['twitter', true], ['instagram', true], ['tiktok', true]]);
  const raw = JSON.stringify([c, (await q1(`SELECT value FROM settings WHERE key='content_connections'`)).value, (await pool.query('SELECT * FROM audit_logs')).rows]);
  for (const s of ['sk-ant-oat01', 'blog-secret-key', 'buffer-key']) assert.ok(!raw.includes(s), s);
  assert.equal(ok(await ui('POST', '/connections/buffer/test')).ok, true);
  const t = await call('get_content_overview'); assert.ok(!JSON.stringify(t.data).includes('token'));
});

test('instructions: a proposal from chat is kept word for word and goes live only when a person approves it', async () => {
  const text = 'قواعد الكتابة\r\n  سطر بمسافات   \n' + 'س'.repeat(30000) + '\n—نص أصلي—';
  const p = good(await call('propose_content_instructions', { key: 'blog-guide', body: text, note: 'النقل الحرفي' }));
  let g = ok(await ui('GET', '/guides')).items.find(x => x.key === 'blog-guide'); assert.equal(g.version, 0); assert.equal(g.draft.body, text.replace('\r\n', '\n')); assert.equal(g.draft.sha256, p.sha256);
  assert.equal((await ui('POST', '/guides/blog-guide/decide', { accept: true, expected_sha256: 'x' })).status, 409);
  g = ok(await ui('POST', '/guides/blog-guide/decide', { accept: true, expected_sha256: p.sha256 })).items.find(x => x.key === 'blog-guide'); assert.equal(g.version, 1); assert.equal(g.sha256, p.sha256); assert.equal(g.draft, null);
  for (const k of ['blog-run', 'blog-social-run', 'social-playbook', 'social-run']) ok(await ui('PUT', `/guides/${k}`, { body: `تعليمات ${k}` }));
  ok(await ui('PUT', '/guides/blog-run', { body: 'نسخة ثانية' })); ok(await ui('POST', '/guides/blog-run/restore', { version: 1 }));
  const v = ok(await ui('GET', '/guides/blog-run/versions')).items; assert.deepEqual(v.map(x => x.version), [3, 2, 1]); assert.equal(v[0].body, v[2].body);
  const one = good(await call('get_content_instructions', { key: 'blog-guide' })); const two = good(await call('get_content_instructions', { key: 'blog-guide', part: 2 })); assert.equal(one.parts, 2); assert.equal(one.text + two.text, text.replace('\r\n', '\n'));
  const pub = (t) => fetch(`${base}/api/hub/content/blog-guide`, { headers: t ? { authorization: `Bearer ${t}` } : {} });
  assert.equal((await pub()).status, 403); assert.equal((await pub('nope')).status, 403); assert.equal((await (await pub('blog-secret-key-1')).json()).guide, text.replace('\r\n', '\n'));
});

test('without a start link Claude comes by itself: the run waits, nothing is reported early, any chat can take it', async () => {
  const raw = (await q1(`SELECT value FROM settings WHERE key='content_connections'`)).value; const { claude, ...rest } = raw; await pool.query(`UPDATE settings SET value=$1 WHERE key='content_connections'`, [rest]);
  assert.ok(!(await S.setupGaps('blog')).some(g => g.key === 'claude')); const at = (h, m) => S.at('2030-02-05', `${h}:${m}`);
  assert.equal(+await S.alertAt(at('05', '37'), 150), +at('08', '28'), 'counted from the 05:58 pass'); assert.equal(+await S.alertAt(at('12', '00'), 60), +at('19', '58')); assert.equal(+S.nextPass(C.POLL_TIMES, at('23', '59')), +S.at('2030-02-06', '05:58'));
  const before = W.fires.length; const r = good(await call('run_content_now', { stream: 'blog' })); assert.equal(r.status, 'queued'); assert.ok(r.starts); await E.fireWaiting(); await E.watch(); assert.equal(W.fires.length, before); assert.equal((await q1('SELECT status FROM content_runs WHERE id=$1', [r.id])).status, 'queued');
  const w = good(await call('claim_content_run', {})); assert.equal(w.run_id, r.id); const d = good(await call('complete_content_run', { run_id: w.run_id, claim: w.claim, status: 'failed', report: 'تجربة' })); assert.match(d.next, /once more/); await pool.query('DELETE FROM content_runs'); await pool.query('DELETE FROM content_items');
  await pool.query(`UPDATE settings SET value=$1 WHERE key='content_connections'`, [raw]);
});

test('timing: changed from the panel or from chat, starts once per slot, at Riyadh time', async () => {
  ok(await ui('PUT', '/streams/blog', { enabled: true }));
  const c = good(await call('update_content_schedule', { stream: 'blog', settings: { run_times: ['09:00'], publish_time: '10:30' } })); assert.deepEqual(c.streams[0].settings.run_times, ['09:00']);
  assert.ok((await call('update_content_schedule', { stream: 'blog', settings: { review: 'auto' } })).isError, 'the AI cannot switch off its own review'); assert.ok((await call('update_content_schedule', { stream: 'blog', settings: { run_times: ['25:00'] } })).isError);
  assert.equal(S.nextRun(await S.stream('blog'), S.at('2030-01-03', '08:00')).toISOString(), '2030-01-03T06:00:00.000Z');
  await E.schedule(S.at('2030-01-03', '08:59')); assert.equal((await q1('SELECT count(*)::int n FROM content_runs')).n, 0);
  await E.schedule(S.at('2030-01-03', '09:01')); await E.schedule(S.at('2030-01-03', '09:02')); const r = await q1('SELECT * FROM content_runs'); assert.equal(r.slot_key, '2030-01-03T09:00'); assert.equal((await q1('SELECT count(*)::int n FROM content_runs')).n, 1);
  ok(await ui('POST', `/runs/${r.id}/stop`)); await E.schedule(S.at('2030-01-03', '09:03')); assert.equal((await q1('SELECT count(*)::int n FROM content_runs')).n, 1, 'a stopped slot does not start again');
  await E.schedule(S.at('2030-01-04', '11:00')); assert.equal((await q1('SELECT count(*)::int n FROM content_runs')).n, 1, 'too late to catch up');
});

test('an article goes from the plan to the blog: one claim, instructions read, checks, scheduled', async () => {
  good(await call('add_article_topics', { items: [{ title: 'موضوع لاحق', planned_for: '2026-12-20' }, { title: 'اشتر الآن وادفع لاحقاً', planned_for: '2026-12-15', keyword: 'ادفع لاحقاً' }] }));
  const run = ok(await ui('POST', '/streams/blog/run')); assert.equal(run.status, 'fired'); assert.equal(W.fires.at(-1).text, `NX content run ${run.id} (blog)`); assert.equal(W.fires.at(-1).auth, 'Bearer sk-ant-oat01-abcdefghijklmnop');
  assert.equal((await ui('POST', '/streams/blog/run')).status, 409);
  const [a, b] = await Promise.all([call('claim_content_run', { run_id: run.id }), call('claim_content_run', { run_id: run.id })]); const win = [a, b].filter(x => x.data.claimed); assert.equal(win.length, 1, 'two sessions, one worker');
  const w = win[0].data; assert.equal(w.work.topic.title, 'اشتر الآن وادفع لاحقاً', 'earliest date first'); const me = { run_id: w.run_id, claim: w.claim };
  W.blog.set('bnpl-saudi/ar', article('ar')); W.blog.set('bnpl-saudi/en', article('en', { body: 'short — text' }));
  assert.equal((await call('submit_blog_article', { ...me, slug: 'bnpl-saudi' })).data.code, 'guide_not_read');
  await readAll(w); assert.equal((await call('submit_blog_article', { run_id: w.run_id, claim: 'x', slug: 'bnpl-saudi' })).data.code, 'not_yours');
  const bad = await call('submit_blog_article', { ...me, slug: 'bnpl-saudi' }); assert.equal(bad.data.code, 'checks_failed'); assert.ok(bad.data.details.every(d => d.startsWith('English'))); assert.ok(bad.data.details.some(d => /dash/.test(d))); assert.equal(W.blog.get('bnpl-saudi/ar').status, 'draft');
  assert.equal((await call('complete_content_run', { ...me, status: 'done', report: 'x' })).data.code, 'nothing_submitted');
  const at = new Date(Date.now() + 3 * 3600e3).toISOString(); await pool.query('UPDATE content_items SET publish_at=$1 WHERE id=$2', [at, w.work.item_id]);
  W.blog.set('bnpl-saudi/en', article('en')); const r = good(await call('submit_blog_article', { ...me, slug: 'bnpl-saudi' })); assert.equal(r.status, 'scheduled'); assert.equal(W.blog.get('bnpl-saudi/en').date, at);
  good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' })); assert.equal((await q1('SELECT status FROM content_runs WHERE id=$1', [run.id])).status, 'done');
  const later = new Date(Date.now() + 5 * 3600e3).toISOString(); ok(await ui('PATCH', `/items/${w.work.item_id}`, { publish_at: later })); assert.equal(W.blog.get('bnpl-saudi/ar').date, later, 'a new time in the panel moves the article in the blog');
});

test('review: an article waits for the owner; the AI cannot approve it unless allowed, and never its own open run', async () => {
  ok(await ui('PUT', '/streams/blog', { settings: { review_categories: ['fintech'] } }));
  const run = ok(await ui('POST', '/streams/blog/run')); const w = good(await call('claim_content_run', {})); await readAll(w); const me = { run_id: w.run_id, claim: w.claim };
  W.blog.set('second/ar', article('ar', { slug: 'second' })); W.blog.set('second/en', article('en', { slug: 'second' }));
  const r = good(await call('submit_blog_article', { ...me, slug: 'second' })); assert.equal(r.status, 'review'); assert.equal(W.blog.get('second/ar').status, 'draft'); const id = w.work.item_id;
  assert.ok((await call('approve_content_item', { item: id })).isError); ok(await ui('PUT', '/streams/blog', { settings: { chat_approval: true } }));
  assert.match((await call('approve_content_item', { item: id })).data.error, /own content/); good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' }));
  ok(await ui('POST', `/items/${id}/return`, { note: 'غيّر المقدمة' })); ok(await ui('POST', '/streams/blog/run')); const w2 = good(await call('claim_content_run', {})); assert.equal(w2.work.item_id, id); assert.equal(w2.work.reviewer_note, 'غيّر المقدمة'); assert.equal(w2.work.slug, 'second');
  await readAll(w2); good(await call('submit_blog_article', { run_id: w2.run_id, claim: w2.claim, slug: 'second' })); good(await call('complete_content_run', { run_id: w2.run_id, claim: w2.claim, status: 'done', report: 'تم' }));
  await pool.query(`UPDATE content_items SET publish_at=now() - interval '1 hour' WHERE id=$1`, [id]); assert.equal(good(await call('approve_content_item', { item: id })).status, 'published'); assert.equal(W.blog.get('second/en').live, true);
  assert.ok(run.id);
});

test('AR/EN pair: submitting an article with only one language is refused, naming the missing one', async () => {
  ok(await ui('POST', '/streams/blog/run')); const w = good(await call('claim_content_run', {})); await readAll(w);
  const me = { run_id: w.run_id, claim: w.claim };
  W.blog.set('only-arabic/ar', article('ar', { slug: 'only-arabic' }));
  const bad = await call('submit_blog_article', { ...me, slug: 'only-arabic' });
  assert.equal(bad.isError, true); assert.equal(bad.data.code, 'checks_failed');
  assert.ok(bad.data.details.some(d => /English: no en article with slug "only-arabic"/.test(d)), JSON.stringify(bad.data.details));
  assert.equal(W.blog.get('only-arabic/ar').status, 'draft', 'nothing was published');
  // create the missing English draft under the same slug and the same run submits fine
  W.blog.set('only-arabic/en', article('en', { slug: 'only-arabic' }));
  const r = good(await call('submit_blog_article', { ...me, slug: 'only-arabic' })); assert.equal(r.status, 'review');
  good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' }));
});

test('social: free slots, real file sizes, Buffer queue limit, edits and cancels reach Buffer', async () => {
  ok(await ui('PUT', '/streams/social', { enabled: true })); ok(await ui('PUT', '/connections', { buffer: { queue_limit: 1 } }));
  ok(await ui('POST', '/streams/social/run')); const w = good(await call('claim_content_run', { stream: 'social' })); await readAll(w); const me = { run_id: w.run_id, claim: w.claim };
  const tw = w.work.free_slots.filter(s => s.channel === 'twitter'); const ig = w.work.free_slots.filter(s => s.channel === 'instagram'); assert.ok(tw.length >= 8);
  const img = (s) => ({ url: `${R2}/blog/2026/${s}.png`, alt: 'وصف' });
  const bad = await call('submit_social_posts', { ...me, posts: [{ channel: 'instagram', publish_at: ig[0].publish_at, text: 'نص', media: [img('1200x630')] }, { channel: 'twitter', publish_at: '2031-01-01T10:00:00+03:00', text: 'س'.repeat(300) },
    { channel: 'googlebusiness', text: 'x' }, { channel: 'twitter', publish_at: tw[0].publish_at, text: 'ok', media: [{ url: 'http://169.254.169.254/latest/1080x1350.png', alt: 'x' }] }] });
  assert.equal(bad.data.code, 'checks_failed'); const d = bad.data.details.join('\n'); for (const re of [/must be 1080x1350, this one is 1200x630/, /X limit is 280/, /one of the free slots/, /channel must be one of/, /NX media storage first/]) assert.match(d, re); assert.equal((await q1(`SELECT count(*)::int n FROM content_items WHERE kind='post'`)).n, 0);
  const r = good(await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', publish_at: tw[0].publish_at, text: 'الأول', media: [img('1080x1350')] }, { channel: 'twitter', publish_at: tw[1].publish_at, text: 'الثاني' },
    { channel: 'instagram', publish_at: ig[0].publish_at, text: 'ريل', concept: 'خريطة', media: [{ url: `${R2}/blog/2026/1080x1920.mp4`, thumbnail_ms: 1000 }] }] })); assert.equal(r.saved.length, 3);
  assert.equal((await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', publish_at: tw[0].publish_at, text: 'نفس الوقت' }] })).data.code, 'checks_failed'); good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' }));
  await E.deliver(); await E.deliver(); const st = (await pool.query(`SELECT text, status, buffer_id, id FROM content_items WHERE kind='post' ORDER BY id`)).rows; assert.deepEqual(st.map(x => x.status), ['scheduled', 'approved', 'scheduled'], 'the second X post waits for room');
  const reel = W.buffer.get(st[2].buffer_id); assert.equal(reel.input.metadata.instagram.type, 'reel'); assert.equal(reel.input.assets[0].video.metadata.thumbnailOffset, 1000);
  const listed = good(await call('list_content_items', { stream: 'social' })).items; const withMedia = listed.find(x => x.id === Number(st[0].id));
  assert.equal(withMedia.media[0].type, 'image'); assert.match(withMedia.media[0].url, /1080x1350\.png$/); assert.equal(withMedia.media[0].alt, 'وصف', 'submitted media persisted and listed');
  ok(await ui('PATCH', `/items/${st[0].id}`, { text: 'نص معدل' })); assert.equal(W.buffer.get(st[0].buffer_id).text, 'نص معدل'); ok(await ui('POST', `/items/${st[0].id}/cancel`)); assert.ok(!W.buffer.has(st[0].buffer_id));
  await E.deliver(); assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [st[1].id])).status, 'scheduled', 'room again');
  ok(await ui('PUT', '/connections', { buffer: { queue_limit: 10 } }));
});

test('a lost answer from Buffer never posts twice', async () => {
  const id = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, created_by) VALUES ('social','post','approved','x',now() + interval '2 days','twitter','منشور الرد الضائع','t') RETURNING id`)).id;
  W.lose = true; await E.deliver(); W.lose = false; assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id])).status, 'sending'); await E.deliver();
  assert.equal([...W.buffer.values()].filter(p => p.text === 'منشور الرد الضائع').length, 1); await E.sync(true); const r = await q1('SELECT * FROM content_items WHERE id=$1', [id]); assert.equal(r.status, 'scheduled'); assert.ok(r.buffer_id);
  const ghost = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, sending_at, created_by) VALUES ('social','post','sending','x',now() + interval '2 days','twitter','لم يصل',now() - interval '5 minutes','t') RETURNING id`)).id;
  await E.sync(true); assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [ghost])).status, 'failed', 'reported, not sent again');
});

test('sync: posts added or removed in Buffer by hand show in the calendar; sent posts get their link', async () => {
  const p = { id: oid(), text: 'من جوال وليد', channelId: 'ig', status: 'scheduled', dueAt: new Date(Date.now() + 864e5).toISOString(), assets: [{ id: 'a1', url: 'https://cdn.buffer.example/reel.mp4', mimeType: 'video/mp4', thumbnailUrl: 'https://cdn.buffer.example/reel.jpg', altText: 'ريل' }] }; W.buffer.set(p.id, p); await E.sync(true);
  let r = await q1('SELECT * FROM content_items WHERE buffer_id=$1', [p.id]); assert.equal(r.origin, 'import'); assert.equal(r.channel, 'instagram');
  assert.deepEqual(r.media, [{ type: 'video', url: 'https://cdn.buffer.example/reel.mp4', alt: 'ريل', thumbnail: 'https://cdn.buffer.example/reel.jpg' }], 'imported post keeps its Buffer media');
  await pool.query(`UPDATE content_items SET media='[]' WHERE id=$1`, [r.id]); await E.sync(true);
  assert.equal((await q1('SELECT media FROM content_items WHERE id=$1', [r.id])).media[0].type, 'video', 'empty media backfilled from Buffer on sync'); assert.ok(!(await S.freeSlots()).some(f => f.channel === 'instagram' && Math.abs(new Date(f.publish_at) - new Date(p.dueAt)) < 30 * 60e3));
  Object.assign(p, { status: 'sent', sentAt: new Date().toISOString(), externalLink: 'https://instagram.com/p/1' }); await E.sync(true); r = await q1('SELECT * FROM content_items WHERE buffer_id=$1', [p.id]); assert.equal(r.status, 'published'); assert.equal(r.external_url, 'https://instagram.com/p/1');
});

test('sharing articles: oldest first, excluded ones never, one post per channel with the link, times keep their distance', async () => {
  for (const [s, d] of [['old-one', 5], ['excluded-one', 9]]) for (const lang of ['ar', 'en']) W.blog.set(`${s}/${lang}`, article(lang, { slug: s, title: s, status: 'published', live: true, date: new Date(Date.now() - d * 864e5).toISOString() }));
  ok(await ui('PUT', '/streams/blog_social', { enabled: true, settings: { excluded_slugs: ['excluded-one'] } })); ok(await ui('POST', '/streams/blog_social/run')); const w = good(await call('claim_content_run', {})); assert.equal(w.work.article.slug, 'old-one'); await readAll(w);
  const url = w.work.article.url; const im = (s) => [{ url: `${R2}/blog/${s}.png`, alt: 'وصف' }]; const me = { run_id: w.run_id, claim: w.claim };
  const bad = await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', text: 'بلا رابط' }] }); assert.match(bad.data.details.join(), /must include https:\/\/nx\.sa\/ar\/blog\/old-one\//); assert.match(bad.data.details.join(), /a post for tiktok is missing/);
  good(await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', text: `اقرأ ${url}` }, { channel: 'instagram', text: `اقرأ ${url}`, media: im('1080x1350') }, { channel: 'tiktok', text: `اقرأ ${url}`, media: im('1080x1920') }] })); good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' }));
  assert.equal((await S.nextToShare()).slug, 'second'); const x = (await pool.query(`SELECT channel, publish_at FROM content_items WHERE kind='post' AND status IN ('approved','scheduled','published') ORDER BY channel, publish_at`)).rows; for (let i = 1; i < x.length; i++) if (x[i].channel === x[i - 1].channel) assert.ok(x[i].publish_at - x[i - 1].publish_at >= 30 * 60e3, 'at least 30 minutes apart');
});

test('watchdog: a refused start and a run that never finishes are reported once, to the owner', async () => {
  W.fireStatus = 400; const r = ok(await ui('POST', '/streams/social/run')); assert.equal(r.status, 'queued'); assert.match(r.fire_error, /400/); W.fireStatus = 200;
  await pool.query(`UPDATE content_runs SET alert_at=now() WHERE id=$1`, [r.id]); await E.watch(); await E.watch(); assert.equal((await q1('SELECT status FROM content_runs WHERE id=$1', [r.id])).status, 'missed'); assert.equal((await call('claim_content_run', { run_id: r.id })).data.claimed, false);
  for (let i = 0; i < 6; i++) await require('../src/core/events').runOnce(pool); const n2 = (await pool.query(`SELECT title FROM notifications WHERE type='content.problem' AND title LIKE 'محتوى السوشال%'`)).rows.map(x => x.title); assert.equal(n2.length, 2, n2.join()); assert.ok(n2.some(t => /لم يكتمل في وقته/.test(t)) && n2.some(t => /تعذر البدء الفوري/.test(t)));
});

// ---------------- Commands page and connection status (owner 6.75) ----------------
async function cmd(method, path = '', body, cookie = admin) {
  const r = await fetch(`${base}/api/hub/commands${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json() };
}
test('commands: several requests wait together, each is one run; an article request never mixes with the daily plan', async () => {
  ok(await ui('PUT', '/streams/blog', { settings: { review_categories: [] } })); await pool.query(`UPDATE content_items SET status='cancelled' WHERE kind='article' AND status='planned'`);
  assert.equal((await cmd('POST', '', { kind: 'article', text: 'x' })).status, 400); assert.equal((await cmd('POST', '', { kind: 'nope', text: 'كلام كافي' })).status, 400);
  const a = ok(await cmd('POST', '', { kind: 'article', text: 'كيف تختار بوابة دفع لمتجرك\nركز على الرسوم' })); const b = ok(await cmd('POST', '', { kind: 'article', text: 'طلب ثانٍ يُلغى' }));
  ok(await ui('POST', '/streams/blog/run')); const daily = good(await call('claim_content_run', { stream: 'blog' })); assert.equal(daily.work.topic, null, 'the daily run does not take the topic of a request'); good(await call('complete_content_run', { run_id: daily.run_id, claim: daily.claim, status: 'failed', report: 'x' }));
  ok(await cmd('POST', `/${b.id}/cancel`)); assert.equal((await q1('SELECT status FROM content_items WHERE run_id=$1', [b.id])).status, 'cancelled'); assert.equal((await cmd('POST', `/${b.id}/cancel`)).status, 400);
  const w = good(await call('claim_content_run', { run_id: a.id })); assert.equal(w.stream, 'command'); assert.match(w.work.request, /الرسوم/); assert.equal(w.work.topic.title, 'كيف تختار بوابة دفع لمتجرك'); assert.deepEqual(w.guides.map(g => g.key).sort(), ['blog-guide', 'blog-run']);
  for (const l of ['ar', 'en']) W.blog.set(`gateway/${l}`, article(l, { slug: 'gateway' })); const me = { run_id: w.run_id, claim: w.claim };
  assert.equal((await call('submit_blog_article', { ...me, slug: 'gateway' })).data.code, 'guide_not_read'); await readAll(w); assert.equal(good(await call('submit_blog_article', { ...me, slug: 'gateway' })).status, 'published', 'asked for now, so it goes out now');
  good(await call('complete_content_run', { ...me, status: 'done', report: 'نُشر المقال' }));
  const l = ok(await cmd('GET')); const x = l.items.find(i => i.id === a.id); assert.equal(x.status, 'done'); assert.equal(x.results[0].status, 'published'); assert.equal(l.items.find(i => i.id === b.id).status, 'cancelled');
  for (let i = 0; i < 6; i++) await require('../src/core/events').runOnce(pool); assert.equal((await q1(`SELECT count(*)::int n FROM notifications WHERE type='command.done'`)).n, 1);
});
test('commands: a post for the chosen channels goes out with the section off, once, with the media that was asked for', async () => {
  ok(await ui('PUT', '/streams/social', { enabled: false })); assert.equal((await cmd('POST', '', { kind: 'social', text: 'منشور عن الدفع', channels: ['googlebusiness'] })).status, 400);
  const when = new Date(Date.now() + 30 * 3600e3).toISOString(); const c = ok(await cmd('POST', '', { kind: 'social', text: 'فيديو عن الدفع', channels: ['tiktok'], media: 'video', publish_at: when }));
  const w = good(await call('claim_content_run', {})); assert.equal(w.run_id, c.id); assert.deepEqual(w.work.channels, ['tiktok']); await readAll(w); const me = { run_id: w.run_id, claim: w.claim };
  const bad = await call('submit_social_posts', { ...me, posts: [{ channel: 'tiktok', text: 'نص', media: [{ url: `${R2}/blog/1080x1920.png`, alt: 'x' }] }] }); assert.match(bad.data.details.join(), /asks for a video/);
  assert.match((await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', text: 'نص' }] })).data.details.join(), /channel must be one of tiktok/);
  const posts = [{ channel: 'tiktok', text: 'فيديو مطلوب', media: [{ url: `${R2}/blog/1080x1920.mp4` }] }]; const s = good(await call('submit_social_posts', { ...me, posts })); assert.equal(new Date(s.saved[0].publish_at).toISOString(), when);
  assert.ok((await call('submit_social_posts', { ...me, posts })).isError, 'one set of posts per request'); good(await call('complete_content_run', { ...me, status: 'done', report: 'جاهز' }));
  const held = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, created_by) VALUES ('social','post','approved','x',now() + interval '3 days','twitter','من الجدول اليومي','t') RETURNING id`)).id;
  await E.deliver(); assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [s.saved[0].id])).status, 'scheduled'); assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [held])).status, 'approved', 'the daily posts of a section that is off still wait');
});
test('commands: sharing a chosen article again, and a free request that ends with a report', async () => {
  assert.equal((await cmd('POST', '', { kind: 'share', slug: 'not-there' })).status, 400);
  const sh = ok(await cmd('POST', '', { kind: 'share', slug: 'old-one' })); const w = good(await call('claim_content_run', { run_id: sh.id })); assert.equal(w.work.article.slug, 'old-one', 'also when it was shared before'); good(await call('complete_content_run', { run_id: w.run_id, claim: w.claim, status: 'failed', report: 'تجربة' }));
  const f = ok(await cmd('POST', '', { kind: 'free', text: 'اقترح 10 مواضيع للمدونة' })); const g = good(await call('claim_content_run', { run_id: f.id })); assert.equal(g.work.request, 'اقترح 10 مواضيع للمدونة'); assert.deepEqual(g.guides, []);
  assert.ok((await call('submit_social_posts', { run_id: g.run_id, claim: g.claim, posts: [{ channel: 'twitter', text: 'x' }] })).isError); good(await call('complete_content_run', { run_id: g.run_id, claim: g.claim, status: 'done', report: '1. ...' }));
  assert.equal(good(await call('list_content_runs', { stream: 'command' })).items[0].report, '1. ...');
});
test('commands: an editor may ask for content, but a free request needs its own permission; the AI can send none', async () => {
  await require('../src/core/users').createUser({ email: 'ed@nx.test', full_name: 'Editor', password: 'Maple-grove-6612', roles: ['marketing_editor'] });
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ed@nx.test', password: 'Maple-grove-6612' }) }); const ed = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await cmd('POST', '', { kind: 'free', text: 'غيّر إعدادات التتبع' }, ed)).status, 403); const a = ok(await cmd('POST', '', { kind: 'article', text: 'مقال من المحرر' }, ed)); ok(await cmd('POST', `/${a.id}/cancel`, {}, ed)); assert.equal(ok(await cmd('GET', '', undefined, ed)).can_free, false);
  const h = { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${aiToken}` }, body: JSON.stringify({ kind: 'article', text: 'من الآلة نفسها' }) }; assert.ok([401, 403].includes((await fetch(`${base}/api/hub/commands`, h)).status));
});
test('connection status: facts only, no secrets, and it says when Claude did not come', async () => {
  let s = ok(await ui('GET', '/status')); assert.equal(s.blog.state, 'ok'); assert.equal(s.buffer.state, 'ok'); assert.equal(s.guides.state, 'ok'); assert.equal(s.worker.state, 'ok'); assert.equal(s.key.state, 'ok'); assert.ok(s.worker.last_pass_at); assert.ok(!/sk-ant|secret-key|buffer-key/.test(JSON.stringify(s)));
  await pool.query(`UPDATE settings SET value=$1 WHERE key='content_worker'`, [{ last_pass_at: new Date(Date.now() - 3 * 864e5).toISOString() }]); s = ok(await ui('GET', '/status')); assert.equal(s.worker.state, 'warn');
  const L = require('../src/modules/content/status').lastPass; assert.equal(+L(C.POLL_TIMES, S.at('2030-02-05', '06:10')), +S.at('2030-02-04', '23:58'), 'a pass gets 45 minutes to arrive'); assert.equal(+L(C.POLL_TIMES, S.at('2030-02-05', '11:50')), +S.at('2030-02-05', '10:58'));
});
test('notes of older posts: kept as internal notes, read by the next run, all or nothing', async () => {
  const add = async (kind) => (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, origin, created_by) VALUES ('social',$1,'published','x',now() - interval '2 days','tiktok','منشور قديم','import','Buffer') RETURNING id`, [kind])).id;
  const id = Number(await add('post')); const art = Number(await add('article'));
  assert.ok((await call('set_post_notes', { items: [{ item: id, concept: 'مصعد' }, { item: art, concept: 'x' }] })).isError); assert.equal((await q1('SELECT data FROM content_items WHERE id=$1', [id])).data.concept, undefined);
  good(await call('set_post_notes', { items: [{ item: id, concept: 'مصعد', sound: 'seed 7' }] })); const r = await q1('SELECT * FROM content_items WHERE id=$1', [id]); assert.equal(r.data.concept, 'مصعد'); assert.equal(r.text, 'منشور قديم'); assert.equal(r.status, 'published');
  ok(await ui('PUT', '/streams/social', { enabled: true })); ok(await ui('POST', '/streams/social/run')); const w = good(await call('claim_content_run', { stream: 'social' })); assert.ok(w.work.recent.some(x => x.concept === 'مصعد' && x.sound === 'seed 7'));
});
test('calendar: articles, posts, free times and topics without a day in one answer, by Riyadh days', async () => {
  const today = S.day(new Date()); const to = S.addDays(today, 10); assert.equal((await ui('GET', '/calendar?from=2026-01-01&to=2026-12-31')).status, 400); assert.equal((await ui('GET', '/calendar')).status, 400);
  const mk = async (x) => Number((await q1(`INSERT INTO content_items(stream, kind, status, title, planned_for, publish_at, channel, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,'t') RETURNING id`, x)).id);
  const d5 = S.addDays(today, 5); const plan = await mk(['blog', 'article', 'planned', 'في يومه', d5, null, null]); const none = await mk(['blog', 'article', 'planned', 'بلا تاريخ', null, null, null]); const late = await mk(['blog', 'article', 'planned', 'فات تاريخه', S.addDays(today, -3), null, null]);
  const night = await mk(['social', 'post', 'approved', 'آخر الليل', null, S.at(d5, '23:50'), 'twitter']); const gone = await mk(['social', 'post', 'cancelled', 'ملغى', null, S.at(d5, '12:00'), 'twitter']);
  const c = ok(await ui('GET', `/calendar?from=${today}&to=${to}`)); const by = new Map(c.items.map(x => [x.id, x])); assert.equal(by.get(plan).day, d5); assert.ok(by.get(plan).expected_at); assert.equal(by.get(night).day, d5, 'a late post stays on its Riyadh day'); assert.ok(!by.has(gone)); assert.ok(!by.has(late));
  assert.ok([none, late].every(id => c.loose.some(x => x.id === id))); assert.ok(c.free.length && c.free.every(f => f.publish_at.slice(0, 10) <= to)); assert.ok(c.free.some(f => f.publish_at.slice(0, 10) > S.addDays(today, 4)), 'further than the preparation horizon');
  ok(await ui('PATCH', `/items/${plan}`, { planned_for: S.addDays(today, 7) })); assert.equal(ok(await ui('GET', `/calendar?from=${today}&to=${to}`)).items.find(x => x.id === plan).day, S.addDays(today, 7));
});
test('what goes live next: each section and channel, expected times, sections that are off, and the publishing streak', async () => {
  await pool.query(`UPDATE content_items SET status='cancelled' WHERE status IN ('scheduled','approved','sending','planned','changes','review')`); await pool.query(`DELETE FROM content_items WHERE title='نبض'`);
  for (const k of ['blog', 'blog_social', 'social']) ok(await ui('PUT', `/streams/${k}`, { enabled: false })); let n = ok(await ui('GET', '/next')); assert.equal(n.flows.blog.state, 'off'); assert.equal(n.channels.tiktok.state, 'empty');
  const soon = new Date(Date.now() + 2 * 3600e3); await pool.query(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, created_by) VALUES ('social','post','scheduled','بعد ساعتين',$1,'tiktok','t'), ('blog_social','post','scheduled','بعد ثلاث',$2,'twitter','t')`, [soon, new Date(+soon + 3600e3)]);
  await pool.query(`INSERT INTO content_items(stream, kind, status, title, planned_for, created_by) VALUES ('blog','article','planned','التالي في الخطة',current_date,'t')`); ok(await ui('PUT', '/streams/blog', { enabled: true, settings: { run_times: ['05:37'], publish_time: '08:00' } }));
  n = ok(await ui('GET', '/next')); assert.equal(n.flows.social.at, soon.toISOString()); assert.equal(n.channels.tiktok.item.title, 'بعد ساعتين'); assert.equal(n.channels.twitter.item.title, 'بعد ثلاث'); assert.equal(n.flows.blog_social.item.title, 'بعد ثلاث');
  assert.equal(n.flows.blog.state, 'expected'); assert.equal(n.flows.blog.item.title, 'التالي في الخطة'); assert.equal(new Date(n.flows.blog.at).toISOString().slice(11, 16), '05:00', '08:00 in Riyadh'); assert.equal(n.pulse.days.length, 28); assert.ok(n.pulse.streak >= 1);
});

// ---------------- article editor (owner 6.77) ----------------
const ART = (method, path, body, cookie) => fetch(`${base}/api/hub/content/articles${path}`, { method, headers: { 'content-type': 'application/json', cookie: cookie || admin }, body: body ? JSON.stringify(body) : undefined }).then(async r => ({ status: r.status, json: await r.json() }));
test('article editor: write from scratch, save without overwriting others, publish when complete, versions, withdraw', async () => {
  assert.equal((await ART('POST', '', { title: 'x', category: 'fintech', slug: 'Bad Slug' })).json.code, 'bad_slug'); let a = ok(await ART('POST', '', { title: 'مقال أكتبه بنفسي', category: 'fintech', slug: 'my-own' })); assert.equal(a.item.status, 'review'); assert.equal(a.langs.en, null);
  assert.equal((await ART('POST', '', { title: 'x', category: 'fintech', slug: 'my-own' })).json.code, 'slug_used'); const old = a.langs.ar.base;
  a = ok(await ART('PUT', '/my-own/ar', { base: old, fields: { description: 'وصف', summary: 'ملخص', faq: [{ q: 'س', a: 'ج' }, { q: '', a: 'x' }] }, body: 'نص **مهم** [رابط](https://sama.gov.sa/a?b=1&c=2)' })); assert.equal(a.langs.ar.fields.faq.length, 1);
  assert.equal((await ART('PUT', '/my-own/ar', { base: old, body: 'قديم' })).json.code, 'version_conflict'); assert.match(W.blog.get('my-own/ar').body, /مهم/);
  assert.deepEqual((await ART('POST', '/my-own/publish', {})).json.details, ['ar.cover']); a = ok(await ART('PUT', '/my-own/ar', { base: a.langs.ar.base, fields: { cover: `${R2}/hub/c.png`, coverAlt: 'غلاف' } }));
  const when = new Date(Date.now() + 48 * 3600e3).toISOString(); a = ok(await ART('POST', '/my-own/publish', { publish_at: when })); assert.equal(a.item.status, 'scheduled'); assert.equal(W.blog.get('my-own/ar').date, when); a = ok(await ART('POST', '/my-own/publish', {})); assert.equal(a.item.status, 'published');
  a = ok(await ART('PUT', '/my-own/en', { fields: { title: 'My own' }, body: 'text' })); assert.equal(a.langs.en.status, 'draft'); assert.equal(a.item.status, 'published'); assert.equal(a.langs.en.fields.category, 'fintech');
  const v = ok(await ART('GET', '/my-own/ar/versions')).items; assert.ok(v.length >= 2); assert.equal(ok(await ART('GET', `/my-own/ar/versions/${v[1].version}`)).body, W.blog.get('my-own/ar').old[1].body); assert.match(ok(await ART('POST', '/my-own/ar/preview', { fields: { title: 'x' }, body: 'y' })).url, /_preview/);
  a = ok(await ART('POST', '/my-own/withdraw')); assert.equal(a.item.status, 'review'); assert.equal(W.blog.get('my-own/ar').live, false); assert.equal((await ART('GET', '/not-there')).status, 404);
});
test('article editor: no scripts on the site\'s own domain, existing HTML stays, an editor cannot change a live article', async () => {
  let a = ok(await ART('GET', '/my-own')); const put = (body, fields) => ART('PUT', '/my-own/ar', { base: a.langs.ar.base, body, fields });
  for (const t of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<IFRAME src=//x>', '[x](javascript:alert(1))', '[x](JaVa\tscript:alert(1))', '[x](&#106;avascript:alert(1))', '[x](data:text/html,1)', '[x](//evil.example)', '[a]: javascript:alert(1)', '<svg/onload=alert(1)>', '<a href="x">', '<!-- x -->', '<https://x" onmouseover="y>'])
    assert.equal((await put(t)).json.code, 'unsafe', t);
  assert.equal((await put('نص', { faq: [{ q: 'س', a: '<b onclick=x>ج</b>' }] })).json.code, 'unsafe'); assert.equal((await put('نص', { cover: 'https://evil.example/x.png' })).status, 400); assert.equal((await put('نص', { cta: { href: 'javascript:1' } })).status, 400);
  a = ok(await put('5 < 6 و a<br>b <https://nx.sa/x> [ر](/ar/services/) [ب](mailto:a@nx.sa)\n\n| a | b |\n|---|---|\n| 1 | 2 |'));
  W.blog.get('my-own/ar').body = 'قبل <div class="x">صندوق</div> بعد'; a = ok(await ART('GET', '/my-own')); a = ok(await put('معدل <div class="x">صندوق</div> بعد')); assert.equal((await put('<div class="y">z</div>')).json.code, 'unsafe');
  const r = await fetch(`${base}/api/hub/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ed@nx.test', password: 'Maple-grove-6612' }) }); const ed = r.headers.get('set-cookie').split(';')[0];
  ok(await ART('PUT', '/my-own/ar', { base: a.langs.ar.base, body: 'مسودة من المحرر' }, ed)); assert.equal((await ART('POST', '/my-own/publish', {}, ed)).status, 403); W.blog.get('my-own/ar').status = 'published'; a = ok(await ART('GET', '/my-own')); assert.equal((await ART('PUT', '/my-own/ar', { base: a.langs.ar.base, body: 'x' }, ed)).status, 403); W.blog.get('my-own/ar').status = 'draft';
});
test('asking Claude for an edit: it comes back as a proposal and changes nothing until a person saves it', async () => {
  const c = ok(await cmd('POST', '', { kind: 'edit', slug: 'my-own', text: 'قصّر المقدمة', langs: ['ar'] })); assert.equal((await cmd('POST', '', { kind: 'edit', slug: 'my-own', text: 'مرة ثانية' })).status, 409); assert.equal(ok(await ART('GET', '/my-own')).asking, c.id);
  const w = good(await call('claim_content_run', { run_id: c.id })); assert.equal(w.work.slug, 'my-own'); assert.ok(w.work.article.ar.body); assert.deepEqual(w.guides.map(g => g.key), ['blog-guide']); const me = { run_id: w.run_id, claim: w.claim }; const before = W.blog.get('my-own/ar').body;
  assert.equal((await call('submit_article_edit', { ...me, edits: [{ lang: 'ar', body: 'x' }] })).data.code, 'guide_not_read'); await readAll(w); assert.equal((await call('complete_content_run', { ...me, status: 'done', report: 'x' })).data.code, 'nothing_submitted');
  assert.ok((await call('submit_article_edit', { ...me, edits: [{ lang: 'en', body: 'x' }] })).isError); assert.ok((await call('submit_article_edit', { ...me, edits: [{ lang: 'ar', body: '<script>1</script>' }] })).isError);
  good(await call('submit_article_edit', { ...me, edits: [{ lang: 'ar', body: 'مقدمة أقصر', summary: 'قصّرت المقدمة' }] })); good(await call('complete_content_run', { ...me, status: 'done', report: 'تم' }));
  const a = ok(await ART('GET', '/my-own')); assert.equal(a.proposal.edits[0].body, 'مقدمة أقصر'); assert.equal(a.proposal.edits[0].base, a.langs.ar.base); assert.equal(W.blog.get('my-own/ar').body, before, 'the blog is untouched');
  ok(await ART('POST', `/my-own/proposals/${a.proposal.run_id}/decide`, { accept: true })); assert.equal(ok(await ART('GET', '/my-own')).proposal, null); assert.equal((await ART('POST', `/my-own/proposals/${a.proposal.run_id}/decide`, { accept: true })).status, 400);
});

test('run-now goes to the chosen executor: assignment stored, Claude never fired for Muse, only the assignee claims', async () => {
  const users = require('../src/core/users');
  const ai = (await pool.query(`SELECT id FROM users WHERE email='ai@nx.test'`)).rows[0];
  const muse = await users.createToken({ userId: ai.id, name: 'فارس muse', clientType: 'muse' });
  const museId = (await pool.query(`SELECT id FROM api_tokens WHERE name='فارس muse'`)).rows[0].id;
  ok(await ui('PUT', '/streams/blog', { enabled: true }));
  const before = W.fires.length;
  const r = ok(await ui('POST', '/streams/blog/run', { token_id: museId }));
  assert.equal(r.status, 'queued'); assert.equal(r.assigned_token_id, Number(museId));
  assert.equal(r.executor.name, 'فارس muse'); assert.equal(r.executor.immediate_claude, false);
  assert.equal(W.fires.length, before, 'Claude start link is not fired for a Muse executor');
  await E.fireWaiting(); assert.equal(W.fires.length, before);
  const wrong = good(await call('claim_content_run', { run_id: r.id }));
  assert.equal(wrong.claimed, false, 'another connection cannot claim an assigned run');
  const keep = aiToken; aiToken = muse.token;
  const w = good(await call('claim_content_run', { run_id: r.id })); assert.equal(w.claimed, true);
  good(await call('complete_content_run', { run_id: w.run_id, claim: w.claim, status: 'failed', report: 'تجربة' }));
  aiToken = keep;
  assert.equal((await ui('POST', '/streams/blog/run', { token_id: 999999 })).status, 400);
});

test('executor pre-check: a non-executor pass stops cheaply with a clear message (owner 6.88)', async () => {
  const museId = Number((await pool.query(`SELECT id FROM api_tokens WHERE name='فارس muse'`)).rows[0].id);
  ok(await ui('PUT', '/connections', { worker: { token_id: museId } }));
  const st = good(await call('get_executor_status'));
  assert.equal(st.you_are_executor, false); assert.equal(st.pinned_executor.name, 'فارس muse');
  assert.match(st.message, /لست المنفّذ المثبّت/); assert.match(st.message, /وضع الاحتياط/); assert.equal(st.mode, 'standby'); assert.ok(st.next_standby_check); assert.equal(typeof st.due_runs, 'number');
  assert.ok(Array.isArray(st.next_runs) && st.next_runs.length === 3); assert.ok(st.pass_times.length);
  const rej = good(await call('claim_content_run', {}));
  assert.equal(rej.claimed, false); assert.equal(rej.you_are_executor, false);
  assert.match(rej.message, /لست المنفّذ المثبّت/); assert.match(rej.message, /فارس muse/); assert.match(rej.message, /وضع الاحتياط/); assert.equal(rej.mode, 'standby');
  const keep = aiToken;
  const museTok = (await pool.query(`SELECT id FROM api_tokens WHERE name='فارس muse'`)).rows[0];
  aiToken = (await require('../src/core/users').createToken({ userId: (await pool.query(`SELECT id FROM users WHERE email='ai@nx.test'`)).rows[0].id, name: 'status-check' })).token;
  assert.equal(good(await call('get_executor_status')).you_are_executor, false);
  const statusId = Number((await pool.query(`SELECT id FROM api_tokens WHERE name='status-check'`)).rows[0].id);
  ok(await ui('PUT', '/connections', { worker: { token_id: statusId } }));
  const mine = good(await call('get_executor_status'));
  assert.equal(mine.you_are_executor, true); assert.equal(mine.pinned_executor.connection_id, statusId);
  aiToken = keep; void museTok;
  ok(await ui('PUT', '/connections', { worker: { token_id: null } }));
  const open = good(await call('get_executor_status'));
  assert.equal(open.any_eligible, true); assert.equal(open.you_are_executor, true);
});

test('landing create queues a command for the chosen executor', async () => {
  const museId = (await pool.query(`SELECT id FROM api_tokens WHERE name='فارس muse'`)).rows[0].id;
  const before = W.fires.length;
  const r = ok(await cmd('POST', '', { kind: 'landing', text: 'أنشئ مسودة صفحة هبوط لخدمة تجريبية', token_id: museId }));
  assert.equal(r.status, 'queued'); assert.equal(r.assigned_token_id, Number(museId)); assert.equal(r.executor.name, 'فارس muse');
  assert.equal(W.fires.length, before);
  ok(await cmd('POST', `/${r.id}/cancel`));
});

test('generic instant start: per-assistant link fires only its executor, secret sealed, SSRF refused', async () => {
  const museId = Number((await pool.query(`SELECT id FROM api_tokens WHERE name='فارس muse'`)).rows[0].id);
  for (const url of ['http://provider.example/trigger', 'https://127.0.0.1/trigger', 'https://10.0.0.5/trigger', 'https://[::1]/trigger', 'https://localhost/trigger'])
    assert.equal((await ui('POST', `/instant-starts/${museId}`, { url, secret: 'trigger-secret-123' })).status, 400, url);
  const saved = ok(await ui('POST', `/instant-starts/${museId}`, { url: 'https://provider.example/trigger/abc', secret: 'trigger-secret-123' }));
  assert.equal(saved.linked, true); assert.equal(saved.method, 'instant'); assert.equal(saved.secret.set, true);
  assert.ok(!JSON.stringify(saved).includes('trigger-secret-123'), 'secret never returned');
  const list = ok(await ui('GET', '/instant-starts'));
  assert.ok(!JSON.stringify(list).includes('trigger-secret-123'));
  const before = W.fires.length;
  const r = ok(await ui('POST', '/streams/blog/run', { token_id: museId }));
  assert.equal(r.status, 'fired'); assert.equal(r.executor.immediate, true); assert.equal(r.executor.method, 'instant');
  assert.equal(W.fires.length, before + 1);
  assert.equal(W.fires.at(-1).instant, `/instant/${museId}`);
  assert.equal(W.fires.at(-1).auth, 'Bearer trigger-secret-123');
  assert.equal(W.fires.at(-1).text, `NX content run ${r.id} (blog)`);
  ok(await ui('POST', `/runs/${r.id}/stop`));
  const removed = ok(await ui('POST', `/instant-starts/${museId}/remove`));
  assert.equal(removed.linked, false); assert.equal(removed.method, 'pass');
});

test('executor switching: pass registry, standby, STOP/START orders, fire on re-pin, instructions guard (owner 6.89)', async () => {
  const users = require('../src/core/users');
  const ai = (await pool.query(`SELECT id FROM users WHERE email='ai@nx.test'`)).rows[0];
  const claudeId = Number((await pool.query(`SELECT id FROM api_tokens WHERE name='claude'`)).rows[0].id);
  await pool.query(`UPDATE api_tokens SET client_type='claude' WHERE id=$1`, [claudeId]); // the legacy Claude start link serves this connection
  const other = await users.createToken({ userId: ai.id, name: 'standby-check', clientType: 'muse' });
  const otherId = Number((await pool.query(`SELECT id FROM api_tokens WHERE name='standby-check'`)).rows[0].id);
  // Each assistant registers only its own pass.
  const reg = good(await call('register_executor_pass', { method: 'scheduled', pass_times: ['05:58', '10:58'], standby_times: ['06:00', '18:00'] }));
  assert.equal(reg.registered, true); assert.equal(reg.connection_id, claudeId); assert.equal(reg.method, 'scheduled');
  assert.deepEqual(reg.pass_times, ['05:58', '10:58']); assert.equal(reg.mode, 'any_eligible');
  const asClaude = { type: 'api_token', id: String(claudeId), tokenId: claudeId, label: 'claude', channel: 'mcp', permissions: new Set(['content.write']) };
  await assert.rejects(() => C.registerPass(asClaude, { method: 'bogus' }), /method must be/);
  await assert.rejects(() => C.registerPass(asClaude, { method: 'scheduled', pass_times: ['25:00'] }), /pass_times/);
  await assert.rejects(() => C.registerPass({ ...asClaude, type: 'user', tokenId: null }, { method: 'scheduled' }), /own pass/);
  const keep = aiToken; aiToken = other.token;
  const reg2 = good(await call('register_executor_pass', { method: 'standby', standby_times: ['07:00', '19:00'] }));
  assert.equal(reg2.connection_id, otherId); assert.deepEqual(reg2.standby_times, ['07:00', '19:00']);
  aiToken = keep;
  // Dashboard data: registry plus global standby times, editable like pass times.
  let conn = ok(await ui('GET', '/connections'));
  assert.deepEqual(conn.worker.standby_times, ['06:00', '18:00']);
  assert.ok(conn.pass_registry.some(e => e.connection_id === claudeId && e.method === 'scheduled'));
  assert.ok(conn.pass_registry.some(e => e.connection_id === otherId && e.mode === 'any_eligible'));
  assert.deepEqual(ok(await ui('PUT', '/connections', { worker: { standby_times: ['06:30', '18:30'] } })).worker.standby_times, ['06:30', '18:30']);
  assert.equal((await ui('PUT', '/connections', { worker: { standby_times: ['9:99'] } })).status, 400);
  // Pin the other assistant: START order issued, no instant link so no fire.
  let r = ok(await ui('PUT', '/connections', { worker: { token_id: otherId } }));
  assert.equal(r.executor_change.changed, true); assert.equal(r.executor_change.orders.current, 'start');
  assert.equal(r.executor_change.fired, false); assert.match(r.executor_change.resume, /أمر تفعيل/);
  // Claude is on standby: cheap status, no order, instructions guarded.
  const st = good(await call('get_executor_status'));
  assert.equal(st.mode, 'standby'); assert.equal(st.you_are_executor, false); assert.equal(st.command.order, null);
  assert.deepEqual(st.standby_times, ['06:00', '18:00']); assert.ok(st.next_standby_check);
  assert.match(st.instruction, /Standby/); assert.equal(typeof st.due_runs, 'number');
  const guarded = good(await call('get_content_instructions', { key: 'blog-guide' }));
  assert.equal(guarded.guarded, true); assert.equal(guarded.text, ''); assert.equal(guarded.pinned_executor.name, 'standby-check');
  assert.ok((await call('get_content_instructions', { key: 'blog-guide', run_id: 999999, claim: 'x' })).isError, 'a claimed run still verifies its claim');
  assert.ok(ok(await ui('GET', '/guides')).items.find(x => x.key === 'blog-guide').body.length > 100, 'a signed-in person still reads manually');
  conn = ok(await ui('GET', '/connections'));
  assert.ok(conn.pass_registry.find(e => e.connection_id === claudeId).last_checkin_at, 'check-in stamped');
  // Switch back to Claude: STOP to the previous, START to Claude fired through the legacy link.
  const before = W.fires.length;
  r = ok(await ui('PUT', '/connections', { worker: { token_id: claudeId } }));
  assert.deepEqual(r.executor_change.orders, { previous: 'stop', current: 'start' });
  assert.equal(r.executor_change.fired, true); assert.equal(r.executor_change.stop_fired, false);
  assert.match(r.executor_change.resume, /أمر إيقاف/);
  assert.equal(W.fires.length, before + 1); assert.match(W.fires.at(-1).text, /START/); assert.match(W.fires.at(-1).text, /أنت الآن مفعّل/);
  conn = ok(await ui('GET', '/connections'));
  const prev = conn.pass_registry.find(e => e.connection_id === otherId);
  assert.equal(prev.mode, 'standby'); assert.equal(prev.pending_order, 'stop'); assert.equal(prev.order_acknowledged_at, null);
  assert.equal(conn.pass_registry.find(e => e.connection_id === claudeId).pending_order, 'start');
  // START delivered once in the status call, acknowledged on delivery.
  const st2 = good(await call('get_executor_status'));
  assert.equal(st2.mode, 'active'); assert.equal(st2.command.order, 'start'); assert.match(st2.command.message_ar, /أنت الآن مفعّل/);
  assert.match(st2.instruction, /START/);
  assert.equal(good(await call('get_executor_status')).command.order, null, 'order delivered once');
  conn = ok(await ui('GET', '/connections'));
  assert.ok(conn.pass_registry.find(e => e.connection_id === claudeId).order_acknowledged_at, 'acknowledgment stamped');
  // A claim stamps last_claim_at.
  const run = good(await call('run_content_now', { stream: 'blog' }));
  const w = good(await call('claim_content_run', { run_id: run.id })); assert.equal(w.claimed, true);
  good(await call('complete_content_run', { run_id: w.run_id, claim: w.claim, status: 'failed', report: 'تجربة' }));
  conn = ok(await ui('GET', '/connections'));
  assert.ok(conn.pass_registry.find(e => e.connection_id === claudeId).last_claim_at, 'claim stamped');
  // STOP delivered to the previous assistant at its next check-in, once.
  aiToken = other.token;
  const st3 = good(await call('get_executor_status'));
  assert.equal(st3.mode, 'standby'); assert.equal(st3.command.order, 'stop');
  assert.match(st3.command.message_ar, /أنت موقّف، لا تكرر المرور حتى يتم تفعيلك/);
  assert.match(st3.instruction, /STOP/);
  assert.equal(good(await call('get_executor_status')).command.order, null);
  aiToken = keep;
  // Re-pin with an instant link: START fires immediately through its own link.
  ok(await ui('POST', `/instant-starts/${otherId}`, { url: 'https://provider.example/trigger/xyz', secret: 'trigger-secret-456' }));
  const before2 = W.fires.length;
  r = ok(await ui('PUT', '/connections', { worker: { token_id: otherId } }));
  assert.equal(r.executor_change.fired, true); assert.equal(W.fires.length, before2 + 1);
  assert.equal(W.fires.at(-1).instant, `/instant/${otherId}`); assert.match(W.fires.at(-1).text, /START/);
  const st4 = good(await call('get_executor_status'));
  assert.equal(st4.command.order, 'stop', 'Claude receives its STOP at check-in');
  // Cleanup: unpin, remove the link, restore standby times.
  r = ok(await ui('PUT', '/connections', { worker: { token_id: null, standby_times: ['06:00', '18:00'] } }));
  assert.equal(r.executor_change.changed, true); assert.match(r.executor_change.resume, /أُلغي تثبيت المنفّذ/);
  ok(await ui('POST', `/instant-starts/${otherId}/remove`));
  conn = ok(await ui('GET', '/connections'));
  assert.equal(conn.pass_registry.find(e => e.connection_id === otherId).pending_order, null);
  const audit = await q1(`SELECT count(*)::int n FROM audit_logs WHERE action='executor.change'`);
  assert.ok(audit.n >= 3, 'executor changes audited');
  const notices = await q1(`SELECT count(*)::int n FROM domain_events WHERE type='executor.changed'`);
  assert.ok(notices.n >= 3, 'owner notice emitted per change');
});

test('social plan: planned topics are added, edited, shown in the calendar, handed to the run first and used up', async () => {
  await pool.query(`UPDATE content_runs SET status='failed', finished_at=now() WHERE stream='social' AND status IN ('queued','fired','claimed')`);
  await pool.query(`UPDATE content_items SET status='cancelled' WHERE stream='social' AND status IN ('review','approved','scheduled','planned')`);
  const today = S.day(new Date()); const tomorrow = S.addDays(today, 1);
  const one = ok(await ui('POST', '/social-topics', { title: 'موضوع سوشال مؤرخ', planned_for: tomorrow, channels: ['twitter', 'instagram'], pillar: 'قيمة عملية', angle: 'مثال من متجر صغير' }));
  const rest = good(await call('add_social_topics', { items: [{ title: 'موضوع سوشال بلا موعد' }, { title: 'موضوع سوشال بعيد', planned_for: S.addDays(today, 30), channels: ['tiktok'] }] }));
  assert.ok((await call('add_social_topics', { items: [{ title: 'موضوع سوشال بلا موعد' }] })).isError, 'no duplicate in the plan');
  assert.ok((await call('add_social_topics', { items: [{ title: 'قناة خاطئة', channels: ['googlebusiness'] }] })).isError);
  const [dated, undated, far] = [one.ids[0], rest.ids[0], rest.ids[1]];
  let row = await q1('SELECT * FROM content_items WHERE id=$1', [dated]);
  assert.deepEqual([row.stream, row.kind, row.status, row.channel, row.publish_at], ['social', 'post', 'planned', null, null]);
  assert.deepEqual(row.data.channels, ['twitter', 'instagram']); assert.equal(row.data.pillar, 'قيمة عملية');
  const edited = ok(await ui('PATCH', `/items/${dated}`, { title: 'موضوع سوشال مؤرخ معدل', channels: ['twitter'], pillar: 'ركيزة جديدة' }));
  assert.equal(edited.title, 'موضوع سوشال مؤرخ معدل'); assert.equal(edited.channel, 'twitter'); assert.deepEqual(edited.data.channels, ['twitter']);
  assert.equal((await ui('PATCH', `/items/${dated}`, { text: 'نص جاهز' })).status, 400, 'a planned topic has no text yet');
  const c = ok(await ui('GET', `/calendar?from=${today}&to=${S.addDays(today, 10)}`));
  const inCal = c.items.find(x => x.id === dated); assert.equal(inCal.day, tomorrow); assert.equal(inCal.expected_at, null, 'no publish time is promised');
  assert.ok(c.loose.some(x => x.id === undated), 'undated social topic is loose'); assert.ok(!c.loose.some(x => x.id === far) && !c.items.some(x => x.id === far));
  ok(await ui('PUT', '/streams/social', { enabled: true })); ok(await ui('POST', '/streams/social/run'));
  const w = good(await call('claim_content_run', { stream: 'social' })); await readAll(w); const me = { run_id: w.run_id, claim: w.claim };
  assert.deepEqual(w.work.planned_topics.map(t => t.id), [dated, undated], 'due topics first, the far one stays out');
  assert.equal(w.work.planned_topics[0].pillar, 'ركيزة جديدة'); assert.match(w.steps.join(' '), /planned_topics/); assert.match(w.steps.join(' '), /topic_id/);
  const slot = w.work.free_slots.find(s2 => s2.channel === 'twitter'); assert.ok(slot);
  const saved = good(await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', publish_at: slot.publish_at, text: 'منشور من الخطة', topic_id: dated }] }));
  row = await q1('SELECT * FROM content_items WHERE id=$1', [dated]);
  assert.equal(row.status, 'cancelled', 'the used topic leaves the plan'); assert.equal(row.data.used_in_run, w.run_id);
  assert.equal((await q1('SELECT data FROM content_items WHERE id=$1', [saved.saved[0].id])).data.topic_id, dated);
  const slot2 = w.work.free_slots.find(s2 => s2.channel === 'twitter' && s2.publish_at !== slot.publish_at);
  assert.equal((await call('submit_social_posts', { ...me, posts: [{ channel: 'twitter', publish_at: slot2.publish_at, text: 'مرة ثانية', topic_id: dated }] })).data.code, 'checks_failed', 'a used topic cannot be used again');
  good(await call('complete_content_run', { ...me, status: 'done', report: 'نُفذ موضوع الخطة' }));
  ok(await ui('POST', `/items/${undated}/cancel`));
  assert.deepEqual(ok(await ui('GET', '/items?stream=social&kind=post&status=planned')).items.map(x => x.id), [far]);
  ok(await ui('POST', `/items/${far}/cancel`));
});

test('buffer sync settings: defaults, validation, and the daily schedule (owner 6.178)', async () => {
  const c = ok(await ui('GET', '/connections'));
  assert.deepEqual(c.buffer.sync.times, ['08:00', '14:00', '19:30', '23:40'], 'four syncs a day by default, not 96');
  assert.equal(c.buffer.sync.enabled, true); assert.equal(c.buffer.sync.monthly_budget, 2400);
  assert.equal(c.buffer.sync.pause_hours, 12); assert.equal(c.buffer.sync.estimated_monthly_calls, 120);
  assert.ok(c.buffer.sync.calls_30d > 0, 'calls the Hub already made are counted');
  for (const sync of [{ times: ['25:00'] }, { times: [] }, { times: Array.from({ length: 13 }, (_, i) => `${String(i).padStart(2, '0')}:00`) },
    { monthly_budget: 50 }, { monthly_budget: 100001 }, { pause_hours: 0 }, { pause_hours: 73 }, { enabled: 'yes' }])
    assert.equal((await ui('PUT', '/connections', { buffer: { sync } })).status, 400, JSON.stringify(sync));
  const saved = ok(await ui('PUT', '/connections', { buffer: { sync: { times: ['19:30', '08:00', '08:00'] } } }));
  assert.deepEqual(saved.buffer.sync.times, ['08:00', '19:30'], 'deduplicated and sorted');
  assert.equal(saved.buffer.sync.estimated_monthly_calls, 60);
  ok(await ui('PUT', '/connections', { buffer: { sync: { enabled: true, times: ['08:00', '14:00', '19:30', '23:40'], monthly_budget: 2400, pause_hours: 12 } } }));
  const times = C.BUFFER_SYNC_DEFAULTS.times;
  assert.equal(E.syncSlotDue(times, null, S.at('2026-12-28', '09:00')), '2026-12-28T08:00');
  assert.equal(E.syncSlotDue(times, '2026-12-28T08:00', S.at('2026-12-28', '09:00')), null, 'a done slot never repeats');
  assert.equal(E.syncSlotDue(times, '2026-12-28T19:30', S.at('2026-12-28', '23:41')), '2026-12-28T23:40');
  assert.equal(E.syncSlotDue(times, '2026-12-28T23:40', S.at('2026-12-29', '07:00')), null);
  assert.equal(E.syncSlotDue(times, '2026-12-20T08:00', S.at('2026-12-28', '15:00')), '2026-12-28T14:00', 'one catch-up only after days away, no burst');
});

test('buffer sync: one combined call, counted, old buckets pruned (owner 6.178)', async () => {
  await pool.query(`DELETE FROM settings WHERE key='buffer_api_usage'`);
  W.bufferCalls = 0; await E.sync(true);
  assert.equal(W.bufferCalls, 1, 'one combined listPosts call per sync, not open+sent');
  let usage = await C.bufferUsage(); assert.equal(usage.calls_30d, 1); assert.ok(usage.last_sync_at);
  const today = C.riyadhDay();
  await pool.query(`UPDATE settings SET value = value || $1::jsonb WHERE key='buffer_api_usage'`,
    [JSON.stringify({ days: { '2020-01-01': 50, [today]: 1 } })]);
  W.bufferCalls = 0; await E.sync(true); assert.equal(W.bufferCalls, 1);
  usage = await C.bufferUsage(); assert.equal(usage.calls_30d, 2, 'the 2020 bucket never counts');
  assert.ok(!('2020-01-01' in usage.days), 'old buckets are pruned');
  const c = ok(await ui('GET', '/connections')); assert.equal(c.buffer.sync.calls_30d, 2); assert.ok(c.buffer.sync.last_sync_at);
});

test('buffer budget guard pauses automatic sync, never publishing (owner 6.178)', async () => {
  ok(await ui('PUT', '/connections', { buffer: { sync: { monthly_budget: 100 } } }));
  const today = C.riyadhDay();
  await pool.query(`INSERT INTO settings(key, value) VALUES ('buffer_api_usage', $1::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = $1::jsonb`,
    [JSON.stringify({ days: { [today]: 150 }, last_slot: null, paused_until: null })]);
  E.state.essentialSyncAt = 0; // no essential sync pending from earlier tests
  W.bufferCalls = 0; await E.sync(false, S.at(today, '23:41'));
  assert.equal(W.bufferCalls, 0, 'over budget: automatic sync makes no Buffer call');
  assert.match(E.state.bufferNote, /حدك الشهري/);
  const id = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, created_by)
    VALUES ('social','post','approved','x',now() + interval '2 days','twitter','منشور فوق حد المزامنة','t') RETURNING id`)).id;
  await E.deliver();
  assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id])).status, 'scheduled', 'publishing still goes out over the sync budget');
  assert.ok(W.bufferCalls >= 1);
  ok(await ui('POST', `/items/${id}/cancel`));
  ok(await ui('PUT', '/connections', { buffer: { sync: { monthly_budget: 2400 } } }));
  await pool.query(`DELETE FROM settings WHERE key='buffer_api_usage'`);
});

test('buffer 429 opens the circuit breaker; manual probe closes it (owner 6.178)', async () => {
  await pool.query(`DELETE FROM settings WHERE key='buffer_api_usage'`);
  W.bufferLimit = true; W.bufferCalls = 0;
  await E.sync(true);
  assert.equal(W.bufferCalls, 1, 'the manual sync probed once and met the limit');
  let usage = await C.bufferUsage(); assert.equal(usage.paused, true); assert.ok(usage.paused_until);
  const hours = (new Date(usage.paused_until) - Date.now()) / 3600e3;
  assert.ok(hours > 11 && hours <= 12, `paused about 12 hours, got ${hours}`);
  const c = ok(await ui('GET', '/connections')); assert.equal(c.buffer.sync.paused, true); assert.ok(c.buffer.sync.paused_until);
  W.bufferCalls = 0; await E.sync(false, new Date(Date.now() + 3600e3));
  assert.equal(W.bufferCalls, 0, 'automatic sync makes no call while paused');
  const id = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, created_by)
    VALUES ('social','post','approved','x',now() + interval '2 days','twitter','منشور ينتظر فك الإيقاف','t') RETURNING id`)).id;
  await E.deliver();
  assert.equal(W.bufferCalls, 0, 'deliver makes no call while paused');
  assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id])).status, 'approved', 'held, not failed');
  W.bufferLimit = false;
  assert.equal(ok(await ui('POST', '/connections/buffer/test')).ok, true, 'the owner test probes through the pause');
  usage = await C.bufferUsage(); assert.equal(usage.paused, false, 'a successful probe closes the breaker');
  await E.deliver();
  assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id])).status, 'scheduled');
  ok(await ui('POST', `/items/${id}/cancel`));
  // A 429 during delivery itself: pause opens, the post stays approved, retries stop.
  const id2 = (await q1(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, created_by)
    VALUES ('social','post','approved','x',now() + interval '2 days','twitter','منشور يصطدم بالحد','t') RETURNING id`)).id;
  W.bufferLimit = true; W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1); assert.equal((await C.bufferUsage()).paused, true);
  assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id2])).status, 'approved');
  W.bufferCalls = 0; await E.deliver(); assert.equal(W.bufferCalls, 0, 'no minute-by-minute retry burning the quota');
  W.bufferLimit = false; await E.sync(true);
  assert.equal((await C.bufferUsage()).paused, false);
  await E.deliver();
  assert.equal((await q1('SELECT status FROM content_items WHERE id=$1', [id2])).status, 'scheduled');
  ok(await ui('POST', `/items/${id2}/cancel`));
});

test('buffer publish probe setting: default 1, validation 0-12, present (owner 6.179)', async () => {
  const c = ok(await ui('GET', '/connections'));
  assert.equal(c.buffer.sync.publish_probe_hours, 1, 'one publish probe an hour by default');
  assert.equal(c.buffer.sync.next_publish_probe_at, null, 'no probe time while not paused');
  for (const publish_probe_hours of [-1, 13, 1.5, 'x', null, true])
    assert.equal((await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours } } })).status, 400, JSON.stringify(publish_probe_hours));
  assert.equal(ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 0 } } })).buffer.sync.publish_probe_hours, 0, 'zero is off, not the default');
  assert.equal(ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 12 } } })).buffer.sync.publish_probe_hours, 12);
  ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 1 } } }));
});

// Publish-probe helpers: the pause state is written straight into the usage settings key
// (isolated test DB) and Buffer is the local stand-in above — never a live call.
const probePause = async (fromAgoMin, untilInH = 11) => {
  const from = new Date(Date.now() - fromAgoMin * 60e3); const until = new Date(Date.now() + untilInH * 3600e3);
  await pool.query(`INSERT INTO settings(key, value) VALUES ('buffer_api_usage', $1::jsonb)
    ON CONFLICT (key) DO UPDATE SET value = $1::jsonb`,
    [JSON.stringify({ days: {}, paused_from: from.toISOString(), paused_until: until.toISOString(), pause_reason: 'limit',
      last_pause: { from: from.toISOString(), until: until.toISOString(), reason: 'limit' },
      last_publish_probe_at: null, publish_probe_failed_ids: [], last_slot: null, last_sync_at: null })]);
  return { from, until };
};
const ageProbe = async (agoMin = 61) => { // the last attempt (and the pause it renewed) was agoMin ago
  const at = new Date(Date.now() - agoMin * 60e3).toISOString();
  await pool.query(`UPDATE settings SET value = value || $1::jsonb WHERE key='buffer_api_usage'`,
    [JSON.stringify({ paused_from: at, last_publish_probe_at: at })]);
};
const waitingPost = async (text, days = 2, media = []) => (await q1(
  `INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, media, created_by)
   VALUES ('social','post','approved','x',now() + make_interval(days => $2),'twitter',$1,$3,'t') RETURNING id`,
  [text, days, JSON.stringify(media)])).id;
const postStatus = async (id) => (await q1('SELECT status FROM content_items WHERE id=$1', [id])).status;

test('buffer publish probe: first probe one interval after the pause, success clears it, calls counted (owner 6.179)', async () => {
  await pool.query(`UPDATE content_items SET status='cancelled' WHERE kind='post' AND status='approved'`);
  ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 1 } } }));
  W.bufferLimit = false; E.state.essentialSyncAt = 0;
  await probePause(30); // pause started half an hour ago: no probe yet, never immediately
  const id = await waitingPost('منشور تجربة النشر');
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 0, 'no probe before the first interval has passed');
  assert.equal(await postStatus(id), 'approved');
  W.bufferCalls = 0; await E.sync(false, S.at(C.riyadhDay(), '23:41'));
  assert.equal(W.bufferCalls, 0, 'automatic sync stays paused for the whole pause');
  const { from } = await probePause(61); // one interval has now passed
  const c = ok(await ui('GET', '/connections'));
  assert.equal(c.buffer.sync.paused, true); assert.ok(c.buffer.sync.paused_until);
  assert.equal(c.buffer.sync.next_publish_probe_at, new Date(from.getTime() + 3600e3).toISOString(), 'card shows the next probe time');
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1, 'exactly one probe call (the post itself, no extra sync)');
  assert.equal(await postStatus(id), 'scheduled');
  const usage = await C.bufferUsage();
  assert.equal(usage.paused, false, 'a successful probe clears the pause');
  assert.equal(usage.calls_30d, 1, 'the probe call is counted');
  ok(await ui('POST', `/items/${id}/cancel`));
  // No waiting post: zero probe calls, and the probe stays due for when one waits.
  await probePause(120);
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 0, 'no waiting post means zero probe calls');
  assert.equal((await C.bufferUsage()).last_publish_probe_at, null, 'no attempt is recorded without a post');
  const id2 = await waitingPost('منشور وصل بعد موعد التجربة');
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1, 'the due probe runs once a post is waiting');
  assert.equal(await postStatus(id2), 'scheduled');
  assert.equal((await C.bufferUsage()).paused, false);
  ok(await ui('POST', `/items/${id2}/cancel`));
});

test('buffer publish probe: repeated 429 re-pauses and spaces probes; sync stays paused (owner 6.179)', async () => {
  const id1 = await waitingPost('منشور تجربة أول', 2);
  const id2 = await waitingPost('منشور تجربة ثانٍ', 3);
  await probePause(120);
  W.bufferLimit = true; E.state.essentialSyncAt = 0;
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1, 'one post attempted per interval, not both');
  assert.equal(await postStatus(id1), 'approved'); assert.equal(await postStatus(id2), 'approved');
  let usage = await C.bufferUsage();
  assert.equal(usage.paused, true, 'another 429 renews the pause');
  const hours = (new Date(usage.paused_until) - Date.now()) / 3600e3;
  assert.ok(hours > 11 && hours <= 12, `sync pause renewed about 12 hours, got ${hours}`);
  assert.ok(usage.last_publish_probe_at, 'the attempt is recorded');
  assert.equal(usage.calls_30d, 1, 'the failed probe call is counted');
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 0, 'no second probe inside the same interval');
  await E.sync(false, S.at(C.riyadhDay(), '23:41'));
  assert.equal(W.bufferCalls, 0, 'automatic sync makes no call while probes run');
  await ageProbe(); // another interval passes
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1, 'the next probe runs after another interval');
  assert.equal((await C.bufferUsage()).calls_30d, 2, 'each probe call is counted');
  assert.equal((await C.bufferUsage()).paused, true);
  W.bufferLimit = false; await ageProbe();
  W.bufferCalls = 0; await E.deliver();
  assert.equal(await postStatus(id1), 'scheduled');
  assert.equal((await C.bufferUsage()).paused, false, 'success clears the pause');
  assert.equal(await postStatus(id2), 'scheduled', 'normal delivery resumes in the same pass');
  ok(await ui('POST', `/items/${id1}/cancel`)); ok(await ui('POST', `/items/${id2}/cancel`));
});

test('buffer publish probe: zero means a full pause with no probe (owner 6.179)', async () => {
  ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 0 } } }));
  await probePause(180);
  const id = await waitingPost('منشور الإيقاف الكامل');
  const c = ok(await ui('GET', '/connections'));
  assert.equal(c.buffer.sync.paused, true);
  assert.equal(c.buffer.sync.next_publish_probe_at, null, 'no probe time when probes are off');
  W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 0, 'probe off: no Buffer call at all, as before');
  assert.equal(await postStatus(id), 'approved', 'held, not failed');
  ok(await ui('PUT', '/connections', { buffer: { sync: { publish_probe_hours: 1 } } }));
  await pool.query(`DELETE FROM settings WHERE key='buffer_api_usage'`);
  await E.deliver();
  assert.equal(await postStatus(id), 'scheduled');
  ok(await ui('POST', `/items/${id}/cancel`));
});

test('buffer publish probe: a non-limit failure is not probe-retried every interval (owner 6.179)', async () => {
  const media = [{ type: 'image', url: 'https://example.com/probe.png' }];
  // Retryable non-limit failure (upload 500, post still in the future): the post stays
  // approved but is skipped by later probes, so another waiting post gets the probe.
  const bad = await waitingPost('منشور ملفه يتعثر', 2, media);
  const goodPost = await waitingPost('منشور سليم منتظر', 3);
  await probePause(120);
  W.uploadStatus = 500; W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1, 'one probe attempt');
  assert.equal(await postStatus(bad), 'approved', 'existing handling keeps it for normal delivery');
  assert.equal(await postStatus(goodPost), 'approved', 'no second post probed in the same interval');
  assert.equal((await C.bufferUsage()).paused, true, 'a non-limit failure does not clear the pause');
  W.uploadStatus = 200; await ageProbe();
  W.bufferCalls = 0; await E.deliver();
  assert.equal(await postStatus(goodPost), 'scheduled', 'the next probe goes to the other waiting post');
  assert.equal(await postStatus(bad), 'approved', 'the failed post was not probe-retried');
  assert.equal((await C.bufferUsage()).paused, false);
  await E.deliver();
  assert.equal(await postStatus(bad), 'scheduled', 'normal delivery handles it once the pause clears');
  ok(await ui('POST', `/items/${bad}/cancel`)); ok(await ui('POST', `/items/${goodPost}/cancel`));
  // Non-retryable non-limit failure (upload 400): existing handling fails the post, and it
  // never consumes another probe.
  const dead = await waitingPost('منشور ملفه مرفوض', 2, media);
  const next = await waitingPost('منشور بعد الفشل', 3);
  await probePause(120);
  W.uploadStatus = 400; W.bufferCalls = 0; await E.deliver();
  assert.equal(W.bufferCalls, 1);
  assert.equal(await postStatus(dead), 'failed', 'existing fail handling applies to a probe');
  assert.equal(await postStatus(next), 'approved');
  W.uploadStatus = 200; await ageProbe();
  await E.deliver();
  assert.equal(await postStatus(next), 'scheduled', 'the next interval probes the waiting post');
  assert.equal(await postStatus(dead), 'failed');
  ok(await ui('POST', `/items/${next}/cancel`));
  await pool.query(`DELETE FROM settings WHERE key='buffer_api_usage'`);
});
