'use strict';
/* Commands (owner 6.75): a person asks for one piece of work from /admin. Each request becomes one run in the
 * stream `command`; the chosen MCP worker takes it with claim_content_run like every other run, so checks, approval, the log
 * and the alert are the same. Kinds: article, share (an article on social media), social (one post per chosen
 * channel), edit (a change to an article, returned as a proposal a person accepts) and free (anything the MCP agent may do, answered with a report). */
const { query, tx } = require('../../db/pool');
const { requirePerm, can } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');
const C = require('./connections');
const S = require('./service');

const KINDS = ['article', 'share', 'social', 'edit', 'free', 'landing'];
const FLOW = { article: 'blog', share: 'blog_social', social: 'social', edit: 'edit' };
const MAX_OPEN = 20; const MINUTES = 180;
const bad = (m, c = 'bad_request', d) => { const e = new HttpError(400, m, c); if (d) e.details = d; return e; };
const person = (a) => { if (a.type !== 'user') throw new HttpError(403, 'requests are sent by a signed-in person in /admin', 'forbidden'); };

async function list(actor) {
  requirePerm(actor, 'content.read');
  const runs = (await query(`SELECT * FROM content_runs WHERE stream='command' ORDER BY id DESC LIMIT 50`)).rows;
  const made = runs.length ? (await query(`SELECT id, run_id, kind, status, title, channel, external_url, publish_at, data->'preview'->>'ar' AS preview FROM content_items WHERE run_id = ANY($1) ORDER BY id`, [runs.map(r => r.id)])).rows : [];
  const c = await C.raw(); const executor = await C.workerInfo(c); const gaps = {};
  for (const [k, f] of Object.entries(FLOW)) gaps[k] = await S.setupGaps(f);
  return { items: runs.map(r => ({ ...S.presentRun(r), request: r.request, results: made.filter(m => String(m.run_id) === String(r.id) && m.title).map(m => ({ id: Number(m.id), kind: m.kind, status: m.status, title: m.title, channel: m.channel, url: m.external_url, publish_at: m.publish_at, preview: m.preview })) })),
    channels: (await C.enabledChannels()).map(x => ({ service: x.service, name: x.name })), articles: (await query(`SELECT slug, title FROM content_items WHERE kind='article' AND status='published' AND slug IS NOT NULL ORDER BY publish_at DESC LIMIT 60`)).rows,
    setup: gaps, executors: await C.eligibleExecutors(), can_free: can(actor, 'commands.send'), can_send: can(actor, 'content.write'), starts_now: executor.immediate_claude, executor, next_pass: executor.immediate_claude ? null : S.nextPass(C.pollTimes(c), new Date()) };
}

async function create(actor, b = {}) {
  person(actor);
  const kind = b.kind; if (!KINDS.includes(kind)) throw bad(`kind must be one of ${KINDS.join(', ')}`);
  requirePerm(actor, 'content.write'); if (kind === 'free') requirePerm(actor, 'commands.send'); if (kind === 'landing') requirePerm(actor, 'landing.write');
  const text = String(b.text || '').trim();
  if (text.length > (kind === 'landing' ? 6000 : 4000)) throw bad('the request is too long');
  if (kind !== 'share' && text.length < 5) throw bad('describe what you want in a few words');
  if (FLOW[kind]) { const gaps = await S.setupGaps(FLOW[kind]); if (gaps.length) throw bad(`finish the setup first: ${gaps.map(m => m.text).join('، ')}`, 'setup_incomplete', gaps); }
  const req = { kind, text, by: actor.label };
  const conf = await C.raw(); const executor = await C.resolveExecutor(b.token_id == null ? null : Number(b.token_id), conf);
  if (b.publish_at) { const t = new Date(b.publish_at); if (Number.isNaN(+t) || t < new Date() || t > new Date(Date.now() + 90 * 864e5)) throw bad('publish_at must be in the next 90 days'); if (kind === 'article' || kind === 'social') req.publish_at = t.toISOString(); }
  if (kind === 'article' && b.title) req.title = String(b.title).trim().slice(0, 300);
  if (kind === 'social') {
    const on = (await C.enabledChannels()).map(c => c.service); const ch = [...new Set(Array.isArray(b.channels) ? b.channels.map(String) : [])];
    if (!ch.length || ch.some(c => !on.includes(c))) throw bad(`choose from the enabled channels: ${on.join(', ')}`);
    req.channels = ch; req.media = ['image', 'video'].includes(b.media) ? b.media : 'auto';
  }
  if (kind === 'edit') {
    const a = (await query(`SELECT slug, title FROM content_items WHERE kind='article' AND slug=$1 AND status <> 'in_progress'`, [String(b.slug || '')])).rows[0]; if (!a) throw bad('choose an article');
    req.slug = a.slug; req.title = a.title; req.langs = ['ar', 'en'].filter(l => !Array.isArray(b.langs) || !b.langs.length || b.langs.includes(l)); if (!req.langs.length) throw bad('langs: ar or en');
    if ((await query(`SELECT 1 FROM content_runs WHERE stream='command' AND request->>'kind'='edit' AND request->>'slug'=$1 AND status = ANY($2)`, [a.slug, S.OPEN_RUN])).rows[0]) throw new HttpError(409, 'an edit of this article is already waiting', 'already_running');
  }
  if (kind === 'share') {
    const a = (await query(`SELECT slug, title FROM content_items WHERE kind='article' AND status='published' AND slug=$1`, [String(b.slug || '')])).rows[0];
    if (!a) throw bad('choose a published article'); req.slug = a.slug; req.title = a.title;
  }
  const run = await tx(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(7746075)');
    const n = Number((await db.query(`SELECT count(*) FROM content_runs WHERE stream='command' AND status = ANY($1)`, [S.OPEN_RUN])).rows[0].count);
    if (n >= MAX_OPEN) throw new HttpError(409, `${MAX_OPEN} requests are already waiting`, 'too_many');
    const r = (await db.query(`INSERT INTO content_runs(stream, origin, alert_at, request, created_by, assigned_token_id) VALUES ('command','manual',$1,$2,$3,$4) RETURNING *`, [await S.alertAt(new Date(), MINUTES, db), req, actor.label, executor.connection_id])).rows[0];
    // The topic belongs to this request from the start, so the daily run can never take it.
    if (kind === 'article') await db.query(`INSERT INTO content_items(stream, kind, status, title, publish_at, data, run_id, created_by) VALUES ('blog','article','in_progress',$1,$2,$3,$4,$5)`,
      [req.title || text.split('\n')[0].slice(0, 300), req.publish_at || null, { angle: text.slice(0, 600), command: true }, r.id, actor.label]);
    await audit(db, actor, 'command.send', { entityType: 'content_run', entityId: r.id, after: { kind, text: text.slice(0, 300), assigned_token_id: executor.connection_id, executor: executor.name } });
    return r;
  });
  if (executor.immediate_claude) return { ...S.presentRun(await require('./engine').fire(run)), request: req, starts: 'now', executor };
  return { ...S.presentRun(run), request: req, starts: S.nextPass(C.pollTimes(conf), new Date()), executor };
}

async function cancel(actor, id) {
  requirePerm(actor, 'content.write');
  return tx(async (db) => {
    const r = (await db.query(`UPDATE content_runs SET status='cancelled', error=$2, finished_at=now() WHERE id=$1 AND stream='command' AND status = ANY($3) RETURNING *`, [Number(id) || 0, `cancelled by ${actor.label}`, S.OPEN_RUN])).rows[0];
    if (!r) throw bad('this request is not open');
    await db.query(`UPDATE content_items SET status='cancelled', updated_at=now() WHERE run_id=$1 AND status='in_progress'`, [r.id]);
    await audit(db, actor, 'command.cancel', { entityType: 'content_run', entityId: r.id });
    return { ...S.presentRun(r), request: r.request };
  });
}

module.exports = { KINDS, FLOW, MINUTES, list, create, cancel };
