'use strict';
/* Typed access to the shared `settings` table (reused from the legacy schema). */
const DEFAULTS = {
  // Approved company contact points used by CTAs. Empty until the owner sets them:
  // a WhatsApp CTA cannot pass the quality gate without an approved number (Spec §46).
  hub_contact: { whatsapp: '', email: '', phone: '' },
  hub_quality: { threshold: 85 },
};
async function getSetting(db, key) {
  const { rows } = await db.query('SELECT value FROM settings WHERE key=$1', [key]);
  return { ...(DEFAULTS[key] || {}), ...(rows[0] ? rows[0].value : {}) };
}
async function putSetting(db, key, value) {
  await db.query(`INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [key, value]);
}
module.exports = { getSetting, putSetting, DEFAULTS };
