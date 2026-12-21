'use strict';
/* Domain events through a transactional outbox (Spec §53, D-08).
 *   emit(db, ...)  — call inside the business transaction; the event commits or
 *                    rolls back with the change it describes.
 *   on(type, name, fn) — register a handler. Each (event, handler) pair runs to
 *                    success at most once (event_handler_runs), so handlers may be
 *                    retried safely and replays never double-apply.
 *   runOnce(pool)  — process due events; failed handlers retry with backoff. */
const handlers = new Map();   // type -> [{ name, fn }]
const MAX_ATTEMPTS = 8;

async function emit(db, type, { aggregateType, aggregateId, payload = {}, idempotencyKey, version = 1 } = {}) {
  const { rows } = await db.query(
    `INSERT INTO domain_events(type, version, aggregate_type, aggregate_id, payload, idempotency_key)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [type, version, aggregateType || null, aggregateId == null ? null : String(aggregateId), payload, idempotencyKey || null]);
  return rows[0] ? rows[0].id : null;   // null = duplicate (already emitted)
}

function on(type, name, fn) {
  if (!handlers.has(type)) handlers.set(type, []);
  const list = handlers.get(type);
  if (!list.some(h => h.name === name)) list.push({ name, fn });
}

async function runOnce(pool, { limit = 20 } = {}) {
  const client = await pool.connect();
  let processed = 0;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT * FROM domain_events WHERE status='pending' AND next_attempt_at <= now()
        ORDER BY occurred_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [limit]);
    for (const ev of rows) {
      const list = [...(handlers.get(ev.type) || []), ...(handlers.get('*') || [])];
      const doneRows = (await client.query(
        `SELECT handler FROM event_handler_runs WHERE event_id=$1 AND status='done'`, [ev.id])).rows;
      const done = new Set(doneRows.map(r => r.handler));
      let failed = null;
      for (const h of list) {
        if (done.has(h.name)) continue;
        try {
          await h.fn(ev, { pool });
          await client.query(
            `INSERT INTO event_handler_runs(event_id, handler, status) VALUES ($1,$2,'done')
             ON CONFLICT (event_id, handler) DO UPDATE SET status='done', attempts=event_handler_runs.attempts+1, last_error=NULL, updated_at=now()`,
            [ev.id, h.name]);
        } catch (e) {
          failed = e;
          await client.query(
            `INSERT INTO event_handler_runs(event_id, handler, status, last_error) VALUES ($1,$2,'failed',$3)
             ON CONFLICT (event_id, handler) DO UPDATE SET status='failed', attempts=event_handler_runs.attempts+1, last_error=$3, updated_at=now()`,
            [ev.id, h.name, String(e.message).slice(0, 500)]);
        }
      }
      if (!failed) {
        await client.query(`UPDATE domain_events SET status='done', attempts=attempts+1, processed_at=now(), last_error=NULL WHERE id=$1`, [ev.id]);
      } else {
        const attempts = ev.attempts + 1;
        const giveUp = attempts >= MAX_ATTEMPTS;
        await client.query(
          `UPDATE domain_events SET attempts=$2, status=$3, last_error=$4,
             next_attempt_at = now() + make_interval(secs => $5) WHERE id=$1`,
          [ev.id, attempts, giveUp ? 'failed' : 'pending', String(failed.message).slice(0, 500), Math.min(3600, 2 ** attempts * 5)]);
      }
      processed++;
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return processed;
}

let timer = null;
let running = false;
function startWorker(pool, { everyMs = 3000 } = {}) {
  if (timer) return;
  // Single-flight (owner 6.144): handlers may send email inside the outbox
  // transaction; overlapping ticks each hold a pool client and can exhaust
  // the pool, hanging every query including MCP auth. Never overlap.
  const tick = () => {
    if (running) return;
    running = true;
    runOnce(pool).catch(e => console.error('[events]', e.message)).finally(() => { running = false; });
  };
  timer = setInterval(tick, everyMs);
  timer.unref();
}
function stopWorker() { if (timer) clearInterval(timer); timer = null; }

module.exports = { emit, on, runOnce, startWorker, stopWorker, _handlers: handlers };
