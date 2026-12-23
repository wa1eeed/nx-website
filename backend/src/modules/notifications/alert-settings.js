'use strict';
/* Health-alert controls (owner 6.175), edited in Settings -> Notifications.
 * The health check itself is a light local snapshot (database ping + stored
 * configuration state; it does not call Buffer or the blog), so checking
 * every 30 minutes is healthy and cheap — the noise control is the email
 * cooldown + digest, not a rarer check. Defaults keep the previous cadence
 * (30 min, one email per failure per day) and turn the digest on, because
 * several failing checks used to mean several emails. */
const { query, tx } = require('../../db/pool');
const { getSetting, putSetting } = require('../../core/settings');
const { requirePerm } = require('../../core/actor');
const { audit } = require('../../core/audit');
const { HttpError } = require('../../lib/http');

const DEFAULTS = {
  health_interval_minutes: 30,
  health_email_enabled: true,
  health_cooldown_hours: 24,
  health_digest: true,
};
const RANGES = { health_interval_minutes: [5, 1440], health_cooldown_hours: [1, 720] };
const fail = (s, m, c) => { throw new HttpError(s, m, c); };
const intIn = (v, [lo, hi], fallback) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : fallback;
};
function normalise(raw = {}) {
  const out = {
    health_email_enabled: raw.health_email_enabled !== false,
    health_digest: raw.health_digest !== false,
  };
  for (const [k, range] of Object.entries(RANGES)) out[k] = intIn(raw[k], range, DEFAULTS[k]);
  return out;
}
async function getAlertSettings(db = { query }) {
  return normalise(await getSetting(db, 'hub_health_alerts'));
}
async function saveAlertSettings(actor, input = {}) {
  requirePerm(actor, 'notifications.manage');
  const next = {
    health_email_enabled: input.health_email_enabled !== false,
    health_digest: input.health_digest !== false,
  };
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const n = Number(input[k]);
    if (!Number.isInteger(n) || n < lo || n > hi)
      fail(400, `${k} must be an integer between ${lo} and ${hi}`, 'bad_request');
    next[k] = n;
  }
  return tx(async (db) => {
    const before = await getAlertSettings(db);
    await putSetting(db, 'hub_health_alerts', next);
    await audit(db, actor, 'notification_health_alert_settings.save',
      { entityType: 'settings', entityId: 'hub_health_alerts', before, after: next });
    return next;
  });
}
/** Pure timer gate: server.js polls every minute and runs the health check
 * only when the configured interval has elapsed, so changing the interval in
 * settings takes effect within a minute without a restart. */
function shouldRunHealth(lastRunAt, now, settings) {
  if (!lastRunAt) return true;
  return now - lastRunAt >= normalise(settings).health_interval_minutes * 60e3;
}
/** Cooldown bucket for the health.problem idempotency key: the same failure
 * re-notifies at most once per cooldown window. */
function cooldownBucket(now, settings) {
  return Math.floor(now / (normalise(settings).health_cooldown_hours * 3600e3));
}
module.exports = { DEFAULTS, RANGES, normalise, getAlertSettings, saveAlertSettings, shouldRunHealth, cooldownBucket };
