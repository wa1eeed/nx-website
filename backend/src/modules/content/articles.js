'use strict';
/* Article editor (owner 6.77): a person reads, writes, previews, publishes and withdraws blog articles from /admin,
 * without any AI. The blog app stays the only store: every call goes through its own tools, which keep the previous
 * version of each save. Two people (or a person and Claude) never overwrite each other: a save names the text it
 * started from. Claude may only PROPOSE an edit (kind `edit` of the Commands); a person accepts it here. */
const crypto = require('crypto');
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');
const MU = require('../../core/media-url');
const C = require('./connections');
const S = require('./service');

const LANGS = ['ar', 'en'];
const CATS = ['digital-transformation', 'fintech', 'government-integration', 'compliance', 'ecommerce', 'automation', 'customer-experience', 'logistics', 'business-growth', 'tech-news'];
const bad = (m, c = 'bad_request', d) => { const e = new HttpError(400, m, c); if (d) e.details = d; return e; };
const person = (a) => { if (a.type !== 'user') throw new HttpError(403, 'articles are edited by a signed-in person in /admin', 'forbidden'); };
const langOf = (l) => { if (!LANGS.includes(l)) throw bad('lang must be ar or en'); return l; };
const slugOf = (s) => { const v = String(s || ''); if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) || v.length > 80) throw bad('the link must be English words joined by hyphens, e.g. payment-gateway-guide', 'bad_slug'); return v; };
async function blog(tool, args) {
  try { return await C.blog(tool, args); } catch (e) {
    if (/Unknown tool/i.test(e.message)) throw new HttpError(409, 'the blog app needs its update first (deploy the blog)', 'blog_outdated');
    throw new HttpError(502, e.message, 'upstream');
  }
}

// ---------------- text safety ----------------
// The blog turns Markdown into HTML and keeps raw HTML, on the same domain as /admin. So a saved text may hold no HTML of
// its own (only a few plain tags) and links only to web, mail, phone or page addresses. HTML that the article already
// has stays allowed, letter for letter.
const PLAIN = /^<\/?(br|sub|sup|kbd|mark|u|s)\s*\/?>$/i; const AUTOLINK = /^<(https?:\/\/|mailto:)[^\s<>"']+>$/i;
const goodLink = (u) => /^(https?:\/\/[^\s"'<>\\]+|\/(?!\/)[^\s"'<>\\]*|#[^\s"'<>\\]*|mailto:[^\s"'<>\\]+|tel:[+0-9-]+)$/i.test(u) && !/&(#|[a-z]+;)|%0[0-9a-f]/i.test(u.replace(/&amp;|&(?=[\w-]+=)/g, ''));
function unsafe(text, before = '') {
  const t = String(text || '');
  for (const m of t.matchAll(/<[a-zA-Z/!?][^>]*>?/g)) if (!PLAIN.test(m[0]) && !AUTOLINK.test(m[0]) && !(before && m[0].endsWith('>') && before.includes(m[0]))) return `HTML is not allowed in the text: ${m[0].slice(0, 60)}`;
  if (/(java|vb)script\s*:|data\s*:\s*text/i.test(t.replace(/[\u0000- ]+/g, ' ')) && !/(java|vb)script\s*:|data\s*:\s*text/i.test(before)) return 'script links are not allowed';
  for (const m of t.matchAll(/\]\(\s*([^)\s]*)|^\s{0,3}\[[^\]]+\]:\s*(\S+)/gm)) { const u = (m[1] || m[2] || '').replace(/^<|>$/g, ''); if (u && !goodLink(u) && !before.includes(u)) return `this link is not allowed: ${u.slice(0, 80)}`; }
  return null;
}
const TEXT = { title: 200, description: 400, summary: 1200, coverAlt: 400 };
function cleanFields(f = {}, cur = {}) {
  const out = {}; const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  for (const [k, n] of Object.entries(TEXT)) if (f[k] !== undefined) out[k] = str(f[k], n);
  if (f.title !== undefined && !out.title) throw bad('the title is empty');
  if (f.category !== undefined) { if (!CATS.includes(f.category)) throw bad('choose a category'); out.category = f.category; }
  if (f.takeaways !== undefined) out.takeaways = (Array.isArray(f.takeaways) ? f.takeaways : []).map(x => str(x, 400)).filter(Boolean).slice(0, 8);
  if (f.tags !== undefined) out.tags = (Array.isArray(f.tags) ? f.tags : []).map(x => str(x, 60)).filter(Boolean).slice(0, 12);
  if (f.faq !== undefined) out.faq = (Array.isArray(f.faq) ? f.faq : []).map(x => ({ q: str(x && x.q, 300), a: String((x && x.a) || '').trim().slice(0, 2000) })).filter(x => x.q && x.a).slice(0, 12);
  if (f.cta !== undefined) { const c = f.cta || {}; const v = { title: str(c.title, 200), text: str(c.text, 400), label: str(c.label, 60), href: str(c.href, 300) }; if (v.href && !goodLink(v.href)) throw bad('the button link is not allowed'); const o = Object.fromEntries(Object.entries(v).filter(e => e[1])); out.cta = Object.keys(o).length ? o : null; }
  if (f.cover !== undefined) { const u = MU.canonical(f.cover); if (u && u !== cur.cover && !(u.startsWith(MU.publicUrl() + '/') && goodLink(u))) throw bad('choose the cover from the media library'); out.cover = u || null; }
  return out;
}

// ---------------- read ----------------
const KEYS = ['title', 'description', 'summary', 'takeaways', 'category', 'tags', 'cover', 'coverAlt', 'faq', 'cta'];
const hash = (p) => crypto.createHash('sha256').update(JSON.stringify([KEYS.map(k => (p.fields || {})[k] || null), String(p.body || '').trim()])).digest('hex').slice(0, 24);
async function read(slug, lang) {
  let p; try { p = await C.blog('get_post', { slug, lang }); } catch (e) { if (/^No( |$)/i.test(e.message)) return null; throw new HttpError(502, e.message, 'upstream'); }
  return p;
}
const itemOf = async (slug, db = { query }, lock) => (await db.query(`SELECT * FROM content_items WHERE kind='article' AND slug=$1${lock ? ' FOR UPDATE' : ''}`, [slug])).rows[0] || null;
const show = (p) => p && { fields: Object.fromEntries(KEYS.map(k => [k, (p.fields || {})[k] == null ? null : p.fields[k]])), body: String(p.body || ''), base: hash(p), status: p.status, live: !!p.live, date: p.date || null, updated: p.updated || null, url: p.url, preview_url: p.previewUrl };
async function proposalOf(slug) {
  const r = (await query(`SELECT id, request, result, report, finished_at FROM content_runs WHERE stream='command' AND status='done' AND request->>'kind'='edit' AND result->>'slug'=$1 AND result->>'decided' IS NULL AND jsonb_array_length(coalesce(result->'edits','[]'::jsonb)) > 0 ORDER BY id DESC LIMIT 1`, [slug])).rows[0];
  return r ? { run_id: Number(r.id), asked: r.request.text, report: r.report, at: r.finished_at, edits: r.result.edits } : null;
}
async function get(actor, slug) {
  requirePerm(actor, 'content.read'); slugOf(slug);
  const [ar, en, it] = await Promise.all([read(slug, 'ar'), read(slug, 'en'), itemOf(slug)]);
  if (!ar && !en) throw new HttpError(404, 'no article with this link', 'not_found');
  const open = (await query(`SELECT id, status FROM content_runs WHERE stream='command' AND request->>'kind'='edit' AND request->>'slug'=$1 AND status = ANY($2) ORDER BY id DESC LIMIT 1`, [slug, S.OPEN_RUN])).rows[0];
  const s = (await S.stream('blog')).settings;
  return { slug, langs: { ar: show(ar), en: show(en) }, item: it ? { id: Number(it.id), status: it.status, publish_at: it.publish_at, note: it.note } : null, busy: !!(it && it.status === 'in_progress'), proposal: await proposalOf(slug), asking: open ? Number(open.id) : null,
    can_write: can(actor, 'content.write'), can_publish: can(actor, 'content.approve'), can_upload: can(actor, 'media.write'), rules: { min_words: s.min_words, min_sources: s.min_sources, forbidden_words: s.forbidden_words, publish_time: s.publish_time }, media_url: MU.publicUrl() };
}

// ---------------- write ----------------
async function track(db, actor, slug, posts) { // keep the plan in step with the blog
  const main = posts.ar || posts.en; const langs = LANGS.filter(l => posts[l]); const it = await itemOf(slug, db, true); const status = langs.some(l => posts[l].live) ? 'published' : langs.some(l => posts[l].status === 'published') ? 'scheduled' : 'review';
  const data = { langs, category: main.fields.category, cover: main.fields.cover || null, title_en: posts.en ? posts.en.fields.title : undefined, preview: Object.fromEntries(langs.map(l => [l, posts[l].previewUrl])) };
  const at = status === 'review' ? (it && it.status === 'review' ? it.publish_at : null) : main.date || null;
  if (it) return (await db.query(`UPDATE content_items SET status=$2, title=$3, publish_at=$4, data=data || $5, external_url=$6, error=NULL, updated_at=now() WHERE id=$1 RETURNING *`, [it.id, status, main.fields.title, at, data, main.url])).rows[0];
  return (await db.query(`INSERT INTO content_items(stream, kind, status, title, slug, publish_at, data, external_url, created_by) VALUES ('blog','article',$1,$2,$3,$4,$5,$6,$7) RETURNING *`, [status, main.fields.title, slug, at, { ...data, manual: true }, main.url, actor.label])).rows[0];
}
async function after(actor, slug, action, info) {
  const posts = { ar: await read(slug, 'ar'), en: await read(slug, 'en') };
  await tx(async (db) => { const it = await track(db, actor, slug, posts); await audit(db, actor, action, { entityType: 'content_item', entityId: it.id, after: { slug, ...info } }); });
  return get(actor, slug);
}
async function free(slug) { const it = await itemOf(slug); if (it && it.status === 'in_progress') throw new HttpError(409, 'An assistant is writing this article now; try again when it is done', 'busy'); return it; }

async function create(actor, b = {}) {
  person(actor); requirePerm(actor, 'content.write'); const slug = slugOf(b.slug); const lang = langOf(b.lang || 'ar');
  if (await read(slug, 'ar') || await read(slug, 'en') || await itemOf(slug)) throw bad('this link is already used; choose another', 'slug_used');
  const f = cleanFields({ title: b.title, category: b.category }); const u = unsafe(f.title); if (u) throw bad(u, 'unsafe');
  if (!f.title || !f.category) throw bad('write a title and choose a category');
  await blog('create_post', { slug, lang, ...f, description: '', summary: '', body: '' });
  return after(actor, slug, 'content.article_create', { lang });
}
async function save(actor, slug, lang, b = {}) {
  person(actor); requirePerm(actor, 'content.write'); slugOf(slug); langOf(lang); await free(slug);
  const cur = await read(slug, lang);
  if (cur && cur.status === 'published') requirePerm(actor, 'content.approve'); // it changes what visitors see, or will see
  if (cur && b.base !== hash(cur)) throw new HttpError(409, 'the article changed since you opened it', 'version_conflict');
  if (!cur && !(await read(slug, lang === 'ar' ? 'en' : 'ar'))) throw new HttpError(404, 'no article with this link', 'not_found');
  const f = cleanFields(b.fields, cur ? cur.fields : {}); const body = b.body === undefined ? undefined : String(b.body).replace(/\r\n/g, '\n').slice(0, 200000);
  const was = cur ? `${cur.body}\n${JSON.stringify(cur.fields)}` : '';
  const u = unsafe([body || '', ...(f.faq || []).flatMap(x => [x.q, x.a]), ...(f.takeaways || []), f.title, f.description, f.summary].join('\n\n'), was); if (u) throw bad(u, 'unsafe');
  if (cur) await blog('update_post', { slug, lang, ...f, ...(body === undefined ? {} : { body }) });
  else { if (!f.title) throw bad('write a title'); const o = await read(slug, lang === 'ar' ? 'en' : 'ar'); await blog('create_post', { slug, lang, category: o.fields.category, cover: o.fields.cover, description: '', summary: '', ...f, body: body || '' }); }
  return after(actor, slug, 'content.article_save', { lang, live: !!(cur && cur.live) });
}
async function preview(actor, slug, lang, b = {}) {
  person(actor); requirePerm(actor, 'content.write'); slugOf(slug); langOf(lang); const cur = await read(slug, lang); const f = cleanFields(b.fields, cur ? cur.fields : {});
  const u = unsafe([b.body || '', JSON.stringify(f.faq || '').replace(/\\"/g, '"'), f.title, f.description, f.summary, ...(f.takeaways || [])].join('\n\n'), cur ? `${cur.body}\n${JSON.stringify(cur.fields)}` : ''); if (u) throw bad(u, 'unsafe');
  return { url: (await blog('preview_post', { slug, lang, ...f, body: String(b.body || '') })).previewUrl };
}
async function publish(actor, slug, b = {}) {
  person(actor); requirePerm(actor, 'content.approve'); slugOf(slug); await free(slug);
  let when = null; if (b.publish_at) { when = new Date(b.publish_at); if (Number.isNaN(+when) || when < new Date() || when > new Date(Date.now() + 365 * 864e5)) throw bad('choose a time in the coming year'); }
  const posts = { ar: await read(slug, 'ar'), en: await read(slug, 'en') }; const todo = LANGS.filter(l => posts[l] && !posts[l].live); if (!todo.length) throw bad('it is already published');
  for (const l of todo) { const f = posts[l].fields || {}; const no = [!f.description && 'description', !f.summary && 'summary', !f.cover && 'cover', !String(posts[l].body || '').trim() && 'text'].filter(Boolean); if (no.length) throw bad(`${l}: missing ${no.join(', ')}`, 'incomplete', no.map(x => `${l}.${x}`)); }
  for (const l of todo) await blog('publish_post', { slug, lang: l, ...(when ? { publishAt: when.toISOString() } : posts[l].status === 'published' ? { publishAt: new Date().toISOString() } : {}) });
  return after(actor, slug, 'content.article_publish', { langs: todo, publish_at: when });
}
async function withdraw(actor, slug) {
  person(actor); requirePerm(actor, 'content.approve'); slugOf(slug); await free(slug);
  for (const l of LANGS) { const p = await read(slug, l); if (p && p.status === 'published') await blog('unpublish_post', { slug, lang: l }); }
  return after(actor, slug, 'content.article_withdraw', {});
}
async function versions(actor, slug, lang) { requirePerm(actor, 'content.read'); return { items: ((await blog('list_versions', { slug: slugOf(slug), lang: langOf(lang) })).versions || []).slice(0, 60) }; }
async function version(actor, slug, lang, id) {
  requirePerm(actor, 'content.read'); if (!/^[0-9TZ-]+(-deleted)?$/.test(String(id))) throw bad('unknown version');
  const p = await blog('get_version', { slug: slugOf(slug), lang: langOf(lang), version: id }); return { fields: show({ ...p, fields: p.fields }).fields, body: String(p.body || '') };
}

// ---------------- an edit proposed by Claude ----------------
/** What Claude gets to work on, and the state it started from. */
async function workFor(run) {
  const q = run.request; const posts = { ar: await read(q.slug, 'ar'), en: await read(q.slug, 'en') }; if (!posts.ar && !posts.en) throw new Error('the article is gone');
  await query('UPDATE content_runs SET result=$2 WHERE id=$1', [run.id, { slug: q.slug, bases: Object.fromEntries(LANGS.map(l => [l, posts[l] ? hash(posts[l]) : null])), edits: [] }]);
  return { request: q.text, asked_by: q.by, slug: q.slug, langs: q.langs, article: Object.fromEntries(LANGS.filter(l => posts[l]).map(l => [l, { fields: show(posts[l]).fields, body: posts[l].body, live: !!posts[l].live }])) };
}
async function propose(actor, run, edits) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 2) throw bad('send one entry for each language you changed'); const out = [];
  for (const e of edits) {
    const l = langOf(e && e.lang); if (!run.request.langs.includes(l) || out.some(x => x.lang === l)) throw bad(`this request is about: ${run.request.langs.join(', ')}`);
    const cur = await read(run.request.slug, l); const f = cleanFields(e.fields || {}, cur ? cur.fields : {}); const body = e.body === undefined ? (cur ? cur.body : '') : String(e.body).replace(/\r\n/g, '\n').slice(0, 200000);
    const u = unsafe([body, ...(f.faq || []).flatMap(x => [x.q, x.a])].join('\n\n'), cur ? cur.body : ''); if (u) throw bad(u, 'unsafe');
    if (!cur && !(f.title && f.description && f.summary && body.trim())) throw bad(`${l} does not exist yet: send title, description, summary and the full body`);
    out.push({ lang: l, fields: f, body, summary: String(e.summary || '').trim().slice(0, 600), base: (run.result.bases || {})[l] || null });
  }
  await query('UPDATE content_runs SET result=$2 WHERE id=$1', [run.id, { ...run.result, edits: out }]);
  await audit({ query }, actor, 'content.edit_propose', { entityType: 'content_run', entityId: run.id, after: { slug: run.request.slug, langs: out.map(x => x.lang) } });
  return { ok: true, message: 'Saved as a proposal. A person compares and accepts it in /admin. Now complete_content_run.' };
}
async function decide(actor, slug, runId, b = {}) {
  person(actor); requirePerm(actor, 'content.write');
  const r = (await query(`UPDATE content_runs SET result = result || $3 WHERE id=$1 AND result->>'slug'=$2 AND result->>'decided' IS NULL RETURNING id`, [Number(runId) || 0, slugOf(slug), { decided: b.accept ? 'accepted' : 'rejected', decided_by: actor.label }])).rows[0];
  if (!r) throw bad('this proposal is already decided'); await audit({ query }, actor, 'content.edit_decide', { entityType: 'content_run', entityId: r.id, after: { slug, accept: !!b.accept } });
  return { ok: true };
}
module.exports = { LANGS, get, create, save, preview, publish, withdraw, versions, version, workFor, propose, decide, unsafe, cleanFields, hash };
