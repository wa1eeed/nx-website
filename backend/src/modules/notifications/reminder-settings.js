'use strict';
/* Automatic stale/follow-up reminder settings (owner 6.136), edited in
 * Settings -> Notifications. These govern only the automatic stale notices
 * (lead.stale / request.stale). A personal reminder a person set on a lead
 * (lead.reminder) still fires once at its own due time, and the per-event
 * notification rules still decide channel and recipients.
 *
 * Defaults preserve the previous hardcoded behaviour exactly: a lead idle
 * for more than 7 days, a request still new after 1 business day, at most
 * one automatic reminder per record per Riyadh day, no lifetime cap. */
const { query, tx } = require('../../db/pool');
const { getSetting, putSetting } = require('../../core/settings');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');

const DEFAULTS = {
  enabled: true,
  lead_idle_days: 7,
  request_new_business_days: 1,
  repeat_days: 1,
  max_reminders: 0, // 0 = no cap, per stale episode (see canRemind)
};
const RANGES = {
  lead_idle_days: [1, 365],
  request_new_business_days: [1, 30],
  repeat_days: [1, 365],
  max_reminders: [0, 100],
};
const fail = (s, m, c) => { throw new HttpError(s, m, c); };
const intIn = (v, [lo, hi], fallback) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
};
function normalise(raw = {}) {
  const out = { enabled: raw.enabled !== false };
  for (const [k, range] of Object.entries(RANGES)) out[k] = intIn(raw[k], range, DEFAULTS[k]);
  return out;
}
async function getReminderSettings(db = { query }) {
  return normalise(await getSetting(db, 'hub_reminders'));
}
async function saveReminderSettings(actor, input = {}) {
  requirePerm(actor, 'notifications.manage');
  const next = { enabled: input.enabled !== false };
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const n = Number(input[k]);
    if (!Number.isInteger(n) || n < lo || n > hi)
      fail(400, `${k} must be an integer between ${lo} and ${hi}`, 'bad_request');
    next[k] = n;
  }
  return tx(async (db) => {
    const before = await getReminderSettings(db);
    await putSetting(db, 'hub_reminders', next);
    await audit(db, actor, 'notification_reminder_settings.save',
      { entityType: 'settings', entityId: 'hub_reminders', before, after: next });
    return next;
  });
}
/**
 * Repeat / cap gate for one stale episode. `anchor` identifies the episode:
 * the lead's last-activity time (idle) or follow-up date, the request's
 * creation time (still new) or follow-up date. A new anchor (the record
 * moved, or a new follow-up date was set) starts a fresh episode, so the
 * cap never silences a record forever. Repeat spacing is measured from the
 * last automatic reminder of the same episode; the per-Riyadh-day
 * idempotency key in the producers still applies on top.
 */
async function canRemind(db, type, aggregateId, anchor, now, settings) {
  if (!settings.enabled) return false;
  if (settings.repeat_days <= 1 && !settings.max_reminders) return true;
  const rows = (await db.query(`SELECT occurred_at, payload FROM domain_events
    WHERE type=$1 AND aggregate_id=$2 ORDER BY occurred_at DESC LIMIT 200`,
  [type, String(aggregateId)])).rows
    .filter(r => String((r.payload || {}).anchor || '') === String(anchor || ''));
  if (settings.max_reminders && rows.length >= settings.max_reminders) return false;
  if (rows.length && settings.repeat_days > 1) {
    const last = new Date(rows[0].occurred_at).getTime();
    if (now.getTime() - last < settings.repeat_days * 86400e3) return false;
  }
  return true;
}
module.exports = { DEFAULTS, RANGES, normalise, getReminderSettings, saveReminderSettings, canRemind };
