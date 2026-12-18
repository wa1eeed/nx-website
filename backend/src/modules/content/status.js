'use strict';
/* One honest picture of everything the content work depends on (owner 6.75): read by the page
 * «الذكاء الاصطناعي والربط». Facts only, from the database; the test buttons make the live calls. */
const { query } = require('../../db/pool');
const { requirePerm } = require('../../core/actor');
const { getSetting } = require('../../core/settings');
const C = require('./connections');
const S = require('./service');

const LATE = 45 * 60e3; // a pass may start some minutes late; after this it counts as missed
/** The latest pass that should be over by now. */
function lastPass(times, now = new Date()) {
  const limit = new Date(+now - LATE);
  for (let i = 0; i < 2; i++) { const d = S.addDays(S.day(limit), -i); for (const t of [...times].reverse()) if (S.at(d, t) <= limit) return S.at(d, t); }
  return null;
}
async function get(actor) {
  requirePerm(actor, 'content.manage');
  const c = await C.raw(); const times = C.pollTimes(c); const executor = await C.workerInfo(c); const w = await getSetting({ query }, 'content_worker');
  const k = (await query(`SELECT count(*)::int AS n, max(t.last_used_at) AS used FROM api_tokens t JOIN user_roles r ON r.user_id=t.user_id AND r.role_key='ai_agent' WHERE t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())`)).rows[0];
  const guides = (await query('SELECT count(*) FILTER (WHERE live_version > 0)::int AS live, count(*)::int AS total, count(*) FILTER (WHERE draft_body IS NOT NULL)::int AS waiting FROM content_guides')).rows[0];
  const ai = await require('../ai/service').state(); const E = require('./engine').state; const expected = lastPass(times);
  const channels = (c.buffer.channels || []).filter(x => x.enabled); const stored = await require('../media/storage').isReady();
  const seen = w.last_pass_at ? new Date(w.last_pass_at) : null;
  return {
    key: { state: k.n ? (k.used ? 'ok' : 'warn') : 'todo', active: k.n, last_used_at: k.used },
    worker: { state: !executor.eligible ? 'warn' : !seen ? 'wait' : expected && seen < new Date(+expected - 5 * 60e3) ? 'warn' : 'ok', last_pass_at: seen, last_pass_by: w.by || null, next_pass: S.nextPass(times, new Date()), times, immediate: executor.immediate_claude, executor },
    blog: { state: c.blog.token ? 'ok' : 'todo' },
    buffer: { state: !c.buffer.api_key || !channels.length ? 'todo' : channels.some(x => x.disconnected) ? 'warn' : 'ok', channels: channels.map(({ service, name, disconnected }) => ({ service, name, disconnected: !!disconnected })) },
    storage: { state: stored ? 'ok' : 'todo' },
    guides: { state: guides.live === guides.total ? 'ok' : 'todo', ...guides },
    api: { state: ai.key_set ? (ai.enabled ? 'ok' : 'off') : 'off', model: ai.model },
    sync: { at: E.syncedAt, error: E.syncError },
    streams: await Promise.all(S.STREAMS.map(async key => ({ key, enabled: (await S.stream(key)).enabled }))),
  };
}
module.exports = { get, lastPass };
