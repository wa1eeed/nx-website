'use strict';
/* The clock of the content engine (owner 6.74), called every minute by server.js. No AI here:
 *  1 schedule   a stream whose time has come gets one run (slot_key is unique, so never twice)
 *  2 fire       only when the run's executor has an instant-start link: start it for waiting runs; a
 *               refused start is retried, then reported. Otherwise the chosen MCP worker comes at
 *               its pass times and claims what waits
 *  3 watch      a run that is not finished by its alert time is closed and reported (once)
 *  4 deliver    approved posts go to Buffer: scheduled while its queue has room, else sent at their time
 *  5 sync       read back from the blog and Buffer what is live, moved, failed or added there by hand
 * A post is never sent twice: the row is marked `sending` first, and when Buffer's answer is lost the
 * sync looks for it there; if it is not found the post is reported, not sent again. */
const { query, tx } = require('../../db/pool');
const { emit } = require('../../core/events');
const { audit } = require('../../core/audit');
const { systemActor } = require('../../core/actor');
const C = require('./connections');
const S = require('./service');
const { tagText } = require('../tracking/utm');

const CATCH_UP = 30 * 60e3;       // a restart may start a run up to 30 minutes late
const RETRY = [60, 180, 600];     // seconds between start attempts
const state = { syncedAt: null, syncError: null, nextBlog: 0, essentialSyncAt: 0, bufferNote: null };
const problem = (db, payload, key) => emit(db, 'content.problem', { aggregateType: 'content', aggregateId: payload.run_id || payload.item_id || null, payload, idempotencyKey: `content.problem:${key}` });
const actor = systemActor('content-engine');

async function schedule(now = new Date()) {
  for (const key of S.STREAMS) {
    const s = await S.stream(key); if (!s.enabled) continue;
    const today = S.day(now);
    for (const d of [S.addDays(today, -1), today]) if (s.settings.days.includes(S.weekday(d))) for (const t of s.settings.run_times) {
      const due = S.at(d, t); const late = now - due;
      if (late < 0 || late > CATCH_UP || due < new Date(s.updated_at)) continue; // a time that passed before the last change never starts
      await tx(async (db) => {
        const open = (await db.query('SELECT id FROM content_runs WHERE stream=$1 AND status = ANY($2)', [key, S.OPEN_RUN])).rows[0];
        if (open) return;
        await db.query(`INSERT INTO content_runs(stream, origin, slot_key, due_at, alert_at, created_by) VALUES ($1,'schedule',$2,$3,$4,'schedule') ON CONFLICT DO NOTHING`, [key, `${d}T${t}`, due, await S.alertAt(due, s.settings.alert_after_minutes, db)]);
      });
    }
  }
}

async function fire(run) {
  const r = (await query(`UPDATE content_runs SET fire_attempts=fire_attempts+1, next_fire_at=now() + make_interval(secs => $2) WHERE id=$1 AND status='queued' RETURNING *`, [run.id, RETRY[Math.min(run.fire_attempts, RETRY.length - 1)]])).rows[0];
  if (!r) return run;
  try {
    const executor = await C.resolveExecutor(r.assigned_token_id == null ? null : Number(r.assigned_token_id));
    const x = await C.fireExecutor(executor, `NX content run ${r.id} (${r.stream})`);
    // Claude may have claimed it already: never move a claimed run back.
    return (await query(`UPDATE content_runs SET status=CASE WHEN status='queued' THEN 'fired' ELSE status END, session_url=$2, fire_error=NULL WHERE id=$1 RETURNING *`, [r.id, x.session_url])).rows[0];
  } catch (e) {
    if (e.ambiguous) return (await query(`UPDATE content_runs SET status=CASE WHEN status='queued' THEN 'fired' ELSE status END, fire_error=$2 WHERE id=$1 RETURNING *`, [r.id, e.message])).rows[0];
    const last = !e.retry || r.fire_attempts > RETRY.length;
    return tx(async (db) => {
      // The run stays claimable until its alert time, so the backup schedule in Claude can still pick it up.
      const u = (await db.query(`UPDATE content_runs SET fire_error=$2, next_fire_at=CASE WHEN $3 THEN NULL ELSE next_fire_at END WHERE id=$1 RETURNING *`, [r.id, e.message.slice(0, 400), last])).rows[0];
      if (last) await problem(db, { run_id: Number(r.id), what: 'fire', stream: r.stream }, `fire:${r.id}`);
      return u;
    });
  }
}
async function fireWaiting() {
  // Fire queued runs whose executor has an instant-start link (its own, or the
  // legacy Claude link for a Claude/unpinned executor). Others wait for the pass.
  const rows = (await query(`SELECT * FROM content_runs WHERE status='queued' AND alert_at > now()
      AND (fire_attempts=0 OR next_fire_at <= now()) ORDER BY id LIMIT 5`)).rows;
  for (const r of rows) {
    let executor; try { executor = await C.resolveExecutor(r.assigned_token_id == null ? null : Number(r.assigned_token_id)); }
    catch (_) { continue; }
    if (executor.immediate) await fire(r);
  }
}
async function watch() {
  for (const { id } of (await query(`SELECT id FROM content_runs WHERE status = ANY($1) AND alert_at <= now()`, [S.OPEN_RUN])).rows) await tx(async (db) => {
    const r = (await db.query(`UPDATE content_runs SET status='missed', error='not finished in time', finished_at=now() WHERE id=$1 AND status = ANY($2) RETURNING *`, [id, S.OPEN_RUN])).rows[0];
    if (!r) return; await S.releaseItems(db, id); await problem(db, { run_id: Number(id), what: 'missed', stream: r.stream }, `run:${id}`);
  });
  // An article the blog should be showing by now but is not.
  for (const it of (await query(`SELECT id FROM content_items WHERE kind='article' AND status='scheduled' AND publish_at < now() - interval '30 minutes'`)).rows) await tx((db) => problem(db, { item_id: Number(it.id), what: 'article_not_live' }, `live:${it.id}:${S.day(new Date())}`));
}

// ---------------- deliver posts ----------------
const ext = (m) => (/\.(png|jpe?g|mp4)$/i.exec(new URL(m.url).pathname) || [m.type === 'video' ? '.mp4' : '.png'])[0];
/** Buffer keeps its own copy of every file. → true when all are ready. */
async function ensureAssets(it, opts) {
  const files = [...it.media, ...(it.data.thread || []).flatMap(t => t.media || [])]; const have = { ...(it.data.assets || {}) };
  for (const m of files) if (!have[m.url]) have[m.url] = await C.uploadByUrl(m.url, `nx-${it.id}-${files.indexOf(m) + 1}${ext(m)}`, opts);
  const wait = Object.values(have).filter(a => a.status === 'processing').map(a => a.id);
  if (wait.length) { const st = await C.assetStatus(wait, opts); for (const a of Object.values(have)) if (st.has(a.id)) a.status = st.get(a.id); }
  if (Object.values(have).some(a => a.status === 'failed')) throw new Error('Buffer could not read one of the files');
  it.data = { ...it.data, assets: have }; await query(`UPDATE content_items SET data = data || $2 WHERE id=$1`, [it.id, { assets: have }]);
  return Object.values(have).every(a => a.status === 'ready');
}
function postInput(it, channelId, now) {
  const A = (list) => (list || []).map(m => { const id = it.data.assets[m.url].id;
    return m.type === 'video' ? { video: { id, ...(m.thumbnail_ms != null ? { metadata: { thumbnailOffset: m.thumbnail_ms } } : {}) } } : { image: { id, metadata: { altText: m.alt || '' } } }; });
  const thread = it.data.thread || []; const video = it.media.some(m => m.type === 'video'); const meta = {};
  if (it.channel === 'instagram') meta.instagram = { type: video ? 'reel' : 'post', shouldShareToFeed: true };
  if (it.channel === 'tiktok') meta.tiktok = { isBrandOrganic: it.data.promotional === true, isAiGenerated: false };
  const tag = (t) => tagText(t, { source: it.channel, medium: it.stream === 'blog_social' ? 'blog-share' : 'social' }); // idempotent safety net for posts approved before tagging (owner 6.98)
  if (it.channel === 'twitter' && thread.length) meta.twitter = { thread: thread.map(t => ({ text: tag(t.text), assets: A(t.media) })) };
  return { channelId, schedulingType: 'automatic', text: tag(it.text), assets: thread.length ? A(thread[0].media) : A(it.media), ...(Object.keys(meta).length ? { metadata: meta } : {}), ...(now ? { mode: 'shareNow' } : { mode: 'customScheduled', dueAt: new Date(it.publish_at).toISOString() }) };
}
const failItem = (it, message) => tx(async (db) => { const r = (await db.query(`UPDATE content_items SET status='failed', error=$2, updated_at=now() WHERE id=$1 AND status IN ('approved','sending') RETURNING id`, [it.id, String(message).slice(0, 500)])).rows[0];
  if (r) await problem(db, { item_id: Number(it.id), what: 'post_failed' }, `item:${it.id}:${Date.now()}`); });

async function deliver() {
  const conf = (await C.raw()).buffer; if (!conf.api_key) return;
  // Circuit breaker (owner 6.178): while Buffer is limit-paused, automatic sync stays paused
  // for the whole pause and approved posts simply wait, none is failed for the pause. The one
  // exception (owner 6.179) is the publish probe: at most one waiting approved post is
  // attempted per probe interval — the first one interval after the pause started — through
  // the normal delivery path below, so publishing resumes as soon as Buffer accepts calls
  // again. No waiting deliverable post means zero probe calls.
  const usage = await C.bufferUsage();
  let probing = false;
  if (usage.paused) {
    const nextProbe = C.nextPublishProbeAt(C.bufferSyncSettings(conf), usage);
    state.bufferNote = `مزامنة Buffer موقّفة حتى ${usage.paused_until} بسبب حد الطلبات`
      + (nextProbe ? `، وتجربة نشر منشور معتمد منتظر في ${nextProbe}` : '، والنشر موقّف معها');
    if (!nextProbe || Date.now() < new Date(nextProbe).getTime()) return;
    probing = true;
  }
  const channels = await C.enabledChannels();
  const list = (await query(`SELECT * FROM content_items WHERE kind='post' AND status='approved' AND publish_at < now() + interval '30 days' ORDER BY publish_at LIMIT 100`)).rows;
  if (!list.length) return;
  const queued = Object.fromEntries((await query(`SELECT channel, count(*)::int AS n FROM content_items WHERE kind='post' AND status IN ('scheduled','sending') AND publish_at > now() GROUP BY channel`)).rows.map(r => [r.channel, r.n]));
  let sent = 0;
  for (const it of list) {
    if (sent >= 6) break; // spread work over the minutes
    const ch = channels.find(c => c.service === it.channel); const left = it.publish_at - Date.now();
    // While probing, selection has no side effects: a post that is not deliverable now
    // (channel off, stream off, expired, no queue room, or already failed a probe for a
    // non-limit reason) is skipped, never failed, and the next waiting post is considered.
    if (probing && usage.publish_probe_failed_ids.includes(Number(it.id))) continue;
    if (!ch) { if (left < 0 && !probing) await failItem(it, 'القناة غير مفعّلة في Buffer'); continue; }
    // Stream switched off: hold its posts. They go out when it is switched on again and their time has not passed.
    // A post a person asked for on the Commands page goes out either way.
    if (!it.data.command && !(await S.stream(it.stream)).enabled) continue;
    // A post whose time passed during a limit pause is held by the pause, not late by neglect:
    // it still goes out when the pause ends instead of failing (owner 6.178).
    const heldByPause = usage.last_pause && it.publish_at <= new Date(usage.last_pause.until)
      && Date.now() - new Date(usage.last_pause.until) < 24 * 3600e3;
    if (left < -3600e3 && !heldByPause) { if (!probing) await failItem(it, 'فات موعد المنشور بأكثر من ساعة ولم يُرسل'); continue; }
    const room = (queued[it.channel] || 0) < (conf.queue_limit || 10); const now = left <= 60e3;
    if (!room && left > 20 * 60e3) continue; // wait for room; files are prepared in the last 20 minutes
    if (probing && !room && !now) continue; // a probe never spends calls preparing a post it cannot send
    // The probe attempt is recorded before its first Buffer call: one attempt per interval,
    // and only once a waiting deliverable post exists.
    if (probing) await C.markPublishProbe();
    try {
      if (!(await ensureAssets(it, probing ? { probe: true } : undefined))) { if (probing) return; continue; }
    } catch (e) {
      if (e.config || e.limit || e.bufferPaused) return;
      if (left < 0 || !(e.retry || e.ambiguous)) await failItem(it, e.message);
      else if (probing) await C.markPublishProbeFailed(it.id);
      if (probing) return;
      continue;
    }
    if (!room && !now) continue;
    if (!(await query(`UPDATE content_items SET status='sending', sending_at=now() WHERE id=$1 AND status='approved' RETURNING id`, [it.id])).rows[0]) {
      if (probing) return; // the attempt is spent; never probe a second post in this interval
      continue;
    }
    sent++;
    try {
      const p = await C.createPost(postInput(it, ch.id, now), probing ? { probe: true } : undefined);
      await query(`UPDATE content_items SET status='scheduled', buffer_id=$2, error=NULL, updated_at=now() WHERE id=$1`, [it.id, p.id]); queued[it.channel] = (queued[it.channel] || 0) + 1;
      if (now) state.essentialSyncAt = state.essentialSyncAt ? Math.min(state.essentialSyncAt, Date.now() + 120e3) : Date.now() + 120e3;
      // A successful probe cleared the pause (any successful Buffer call does): normal
      // delivery resumes for the remaining waiting posts in this same pass.
      if (probing) { probing = false; state.bufferNote = null; }
    } catch (e) {
      if (e.ambiguous) { state.essentialSyncAt = Date.now(); if (probing) return; continue; }          // essential sync decides, even over budget
      if (e.limit || e.bufferPaused || (e.retry && left > -1800e3)) {
        await query(`UPDATE content_items SET status='approved', sending_at=NULL WHERE id=$1 AND status='sending'`, [it.id]);
        if (probing && !e.limit && !e.bufferPaused) await C.markPublishProbeFailed(it.id);
        return;
      }
      await failItem(it, e.message);
      if (probing) return;
    }
  }
}

// ---------------- read back ----------------
const key = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 180);
async function syncBuffer(probe = false) {
  const conf = (await C.raw()).buffer; const byId = new Map((conf.channels || []).map(c => [c.id, c.service]));
  if (!conf.api_key || !(conf.channels || []).some(c => c.enabled)) return false;
  const startedAt = new Date();
  // One combined query per sync (owner 6.178): every status, due from 14 days ago onward.
  // A dueAt start in the past includes future scheduled posts, so the queue is still read whole;
  // only error/sending posts due more than 14 days ago fall out of the window.
  const posts = await C.listPosts({ status: ['scheduled', 'sending', 'error', 'sent'], since: new Date(Date.now() - 14 * 864e5), probe });
  const seen = new Set();
  for (const p of posts) {
    seen.add(p.id); const service = byId.get(p.channelId); if (!service) continue;
    const status = p.status === 'sent' ? 'published' : p.status === 'error' ? 'failed' : 'scheduled'; const when = p.status === 'sent' ? (p.sentAt || p.dueAt) : p.dueAt;
    let it = (await query('SELECT * FROM content_items WHERE buffer_id=$1', [p.id])).rows[0];
    if (!it) { // an answer that was lost: the same text on the same channel, sent by us a moment ago
      const lost = (await query(`SELECT * FROM content_items WHERE kind='post' AND status='sending' AND buffer_id IS NULL AND channel=$1`, [service])).rows.find(x => key(x.text) === key(p.text));
      if (lost) it = (await query(`UPDATE content_items SET buffer_id=$2 WHERE id=$1 RETURNING *`, [lost.id, p.id])).rows[0];
    }
    if (!it) { await query(`INSERT INTO content_items(stream, kind, status, title, publish_at, channel, text, media, buffer_id, external_url, error, origin, slug, created_by) VALUES ($1,'post',$2,$3,$4,$5,$6,$7,$8,$9,$10,'import',$11,'Buffer') ON CONFLICT (buffer_id) DO NOTHING`,
      [articleIn(p.text) ? 'blog_social' : 'social', status, key(p.text).slice(0, 120), when, service, p.text || '', JSON.stringify(mediaOf(p)), p.id, p.externalLink || null, (p.error && p.error.message) || null, articleIn(p.text)]); continue; }
    // Backfill: posts imported before media was read from Buffer (or sent outside the Hub)
    // get their image/video from Buffer's assets; submitted media is never overwritten.
    if (!(it.media || []).length && mediaOf(p).length) await query(`UPDATE content_items SET media=$2, updated_at=now() WHERE id=$1 AND media='[]'::jsonb`, [it.id, JSON.stringify(mediaOf(p))]);
    if (it.status === 'cancelled') continue;
    const r = (await query(`UPDATE content_items SET status=$2, publish_at=coalesce($3, publish_at), external_url=coalesce($4, external_url), error=$5, text=CASE WHEN $2='scheduled' AND $6 <> '' THEN $6 ELSE text END, updated_at=now() WHERE id=$1 AND (status IS DISTINCT FROM $2 OR publish_at IS DISTINCT FROM $3 OR external_url IS DISTINCT FROM coalesce($4, external_url) OR ($2='scheduled' AND text IS DISTINCT FROM $6)) RETURNING status`,
      [it.id, status, when, p.externalLink || null, (p.error && p.error.message) || null, p.text || ''])).rows[0];
    if (r && status === 'failed' && it.status !== 'failed') await tx((db) => problem(db, { item_id: Number(it.id), what: 'post_failed' }, `buffer:${p.id}`));
  }
  // Scheduled here but gone there: someone removed it in Buffer.
  for (const it of (await query(`SELECT id, buffer_id FROM content_items WHERE kind='post' AND status='scheduled' AND buffer_id IS NOT NULL AND updated_at < $1 AND publish_at > now() - interval '13 days'`, [new Date(startedAt - 120e3)])).rows) {
    if (!seen.has(it.buffer_id)) await query(`UPDATE content_items SET status='cancelled', error='حُذف من Buffer', updated_at=now() WHERE id=$1 AND status='scheduled'`, [it.id]);
  }
  for (const it of (await query(`SELECT * FROM content_items WHERE status='sending' AND buffer_id IS NULL AND sending_at < $1::timestamptz - interval '3 minutes'`, [startedAt])).rows) await failItem(it, 'لم يؤكد Buffer استلام المنشور ولم نجده هناك. تأكد من الحساب ثم أعد الإرسال.');
  await C.markBufferSync();
  return true;
}
const articleIn = (t) => { const m = /nx\.sa\/ar\/blog\/([a-z0-9-]+)/.exec(String(t || '')); return m ? m[1] : null; };
/** Buffer asset → Hub media entry ({type,url,alt,thumbnail}), the shape submit stores and the UI renders. */
const mediaOf = (p) => (p.assets || []).filter(a => a && a.url).map(a => ({ type: /^video\//.test(a.mimeType || '') || /\.mp4(\?|$)/i.test(a.url) ? 'video' : 'image', url: a.url, ...(a.altText ? { alt: a.altText } : {}), ...(a.thumbnailUrl ? { thumbnail: a.thumbnailUrl } : {}) }));

async function syncBlog() {
  const { posts } = await C.blog('list_posts'); const bySlug = new Map();
  for (const p of posts) { const x = bySlug.get(p.slug) || { slug: p.slug, langs: [] }; x.langs.push(p.lang); if (p.lang === 'ar' || !x.main) x.main = p; if (p.lang === 'en') x.title_en = p.title; bySlug.set(p.slug, x); }
  for (const x of bySlug.values()) {
    const p = x.main; const live = p.status === 'published' && p.live; const status = live ? 'published' : p.status === 'published' ? 'scheduled' : null;
    const it = (await query(`SELECT * FROM content_items WHERE kind='article' AND slug=$1`, [x.slug])).rows[0];
    const data = { category: p.category, langs: x.langs, ...(x.title_en ? { title_en: x.title_en } : {}) };
    if (!it) { if (status) await query(`INSERT INTO content_items(stream, kind, status, title, publish_at, slug, data, external_url, origin, created_by) VALUES ('blog','article',$1,$2,$3,$4,$5,$6,'import','blog') ON CONFLICT DO NOTHING`, [status, p.title, p.date, x.slug, data, p.url]); continue; }
    if (status && ['scheduled', 'published', 'cancelled', 'review', 'changes'].includes(it.status)) await query(`UPDATE content_items SET status=$2, title=$3, publish_at=$4, data=data || $5, external_url=$6, error=NULL, updated_at=now() WHERE id=$1 AND (status, title, publish_at) IS DISTINCT FROM ($2, $3, $4::timestamptz)`, [it.id, status, p.title, p.date, data, p.url]);
    else if (!status && ['scheduled', 'published'].includes(it.status)) await query(`UPDATE content_items SET status='cancelled', error='سُحب من المدونة', updated_at=now() WHERE id=$1`, [it.id]); // taken offline in the blog
  }
}

/** The latest configured Riyadh sync slot at or before `now`, as 'YYYY-MM-DDTHH:MM'. */
function latestSyncSlot(times, now = new Date()) {
  for (let i = 0; i < 2; i++) { const d = S.addDays(S.day(now), -i);
    for (const t of [...times].sort().reverse()) if (S.at(d, t) <= now) return `${d}T${t}`; }
  return null;
}
/** The slot an automatic sync is due for, or null. At most one catch-up after a restart or a
 *  long pause: only the latest passed slot is ever due, never a burst of missed ones. */
function syncSlotDue(times, lastSlot, now = new Date()) {
  const slot = latestSyncSlot(times, now);
  return slot && slot > (lastSlot || '') ? slot : null;
}

async function sync(force, now = new Date()) {
  const t = now.getTime(); let err = null; let attempted = false; let bufferOk = false;
  if (force || t >= state.nextBlog) { state.nextBlog = t + 5 * 60e3; if (await C.blogReady()) { attempted = true; try { await syncBlog(); } catch (e) { err = `المدونة: ${e.message}`; } } }
  // Buffer (owner 6.178): manual sync probes once through a limit pause; an essential sync
  // (a send whose answer was lost, or a share-now confirmation) runs even over the monthly
  // budget but waits out a pause; automatic sync runs only at the configured Riyadh times,
  // pauses at the budget, and never retries every minute.
  const runBuffer = async (probe) => { attempted = true; try { bufferOk = await syncBuffer(probe); if (bufferOk) state.bufferNote = null; return true; }
    catch (e) { err = `Buffer: ${e.message}`; return e; } };
  if (force) await runBuffer(true);
  else if (state.essentialSyncAt && state.essentialSyncAt <= t) {
    const usage = await C.bufferUsage();
    if (usage.paused) state.bufferNote = `مزامنة Buffer موقّفة حتى ${usage.paused_until} بسبب حد الطلبات`;
    else { const r = await runBuffer(false); if (r === true || !(r.limit || r.bufferPaused)) state.essentialSyncAt = 0; }
  } else {
    const conf = (await C.raw()).buffer; const settings = C.bufferSyncSettings(conf);
    if (settings.enabled && conf.api_key && (conf.channels || []).some(c => c.enabled)) {
      const usage = await C.bufferUsage(); const slot = syncSlotDue(settings.times, usage.last_slot, now);
      if (slot && usage.paused) state.bufferNote = `مزامنة Buffer موقّفة حتى ${usage.paused_until} بسبب حد الطلبات`;
      else if (slot && usage.calls_30d >= settings.monthly_budget)
        state.bufferNote = `المزامنة التلقائية موقّفة: طلبات اللوحة إلى Buffer آخر 30 يوم (${usage.calls_30d}) وصلت حدك الشهري (${settings.monthly_budget}). النشر مستمر، والمزامنة اليدوية تعمل.`;
      else if (slot) { await C.markBufferSlot(slot); await runBuffer(false); }
    }
  }
  if (!attempted) return;
  if (err) state.syncError = err;
  else if (bufferOk) { state.syncError = null; state.syncedAt = new Date().toISOString(); }
}
async function syncNow(a) {
  require('../../core/actor').requirePerm(a, 'content.write');
  await sync(true); await audit({ query }, a, 'content.sync', { entityType: 'content', after: { error: state.syncError } });
  return { ok: !state.syncError, error: state.syncError, synced_at: state.syncedAt, buffer_note: state.bufferNote };
}

let busy = false;
async function tick() {
  if (busy) return; busy = true;
  try { for (const step of [schedule, fireWaiting, watch, deliver, sync]) try { await step(); } catch (e) { console.error(`[content] ${step.name}:`, e.message); } } finally { busy = false; }
}
module.exports = { tick, schedule, fire, fireWaiting, watch, deliver, sync, syncNow, syncBlog, syncBuffer, postInput, state, actor, latestSyncSlot, syncSlotDue };
