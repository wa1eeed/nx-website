'use strict';
/* Public MCP connector settings (owner 6.170): stored in the shared
 * `settings` table under `public_mcp`, edited from the admin tab
 * «مساعدك التقني», and read by the public MCP server with a short cache so
 * changes take effect without a restart. Env kill switch still wins. */
const { query } = require('../../db/pool');

const ALL_TOOLS = ['list_services', 'list_sectors', 'list_offers', 'get_offer', 'compare_offers',
  'search_site', 'ask_and_recommend', 'start_request', 'submit_request', 'track_request'];

const DEFAULTS = {
  enabled: true,
  name_ar: 'مساعدك التقني من NX',
  name_en: 'Your Tech Assistant by NX',
  description_ar: 'مساعدك التقني بأقل التكاليف، بدون توظيف فريق تقني. اسأل عن أي احتياج تقني، واستعرض القطاعات والعروض والمدونة، واطلب وتابع من داخل محادثتك.',
  description_en: 'Your tech assistant at the lowest cost, without hiring a tech team. Ask about any technical need, browse sectors, offers and articles, then request and track inside your chat.',
  tools_enabled: [...ALL_TOOLS],
  read_limit_per_min: 120,
  write_limit_per_min: 20,
  max_requests_10min: 3,
  spam_link_threshold: 3,
  response_time_ar: 'بيوصلك رد NX على وسيلة التواصل اللي عطيتنا.',
  response_time_en: 'NX replies on the contact you gave.',
  show_prices: true,
  show_referral: true,
  icon_path: '/assets/images/connector/nx-tech-assistant-connector-icon-v2.png',
};

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
const intIn = (v, lo, hi, dflt) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

function sanitize(input = {}) {
  const out = { ...DEFAULTS };
  if (input.enabled !== undefined) out.enabled = !!input.enabled;
  for (const [k, max] of [['name_ar', 80], ['name_en', 80], ['description_ar', 400], ['description_en', 400],
    ['response_time_ar', 200], ['response_time_en', 200], ['icon_path', 300]]) {
    if (input[k] !== undefined) out[k] = clean(input[k], max) || DEFAULTS[k];
  }
  if (Array.isArray(input.tools_enabled)) {
    out.tools_enabled = ALL_TOOLS.filter(t => input.tools_enabled.includes(t));
  }
  out.read_limit_per_min = intIn(input.read_limit_per_min, 10, 1000, DEFAULTS.read_limit_per_min);
  out.write_limit_per_min = intIn(input.write_limit_per_min, 1, 200, DEFAULTS.write_limit_per_min);
  out.max_requests_10min = intIn(input.max_requests_10min, 1, 20, DEFAULTS.max_requests_10min);
  out.spam_link_threshold = intIn(input.spam_link_threshold, 1, 10, DEFAULTS.spam_link_threshold);
  if (input.show_prices !== undefined) out.show_prices = !!input.show_prices;
  if (input.show_referral !== undefined) out.show_referral = !!input.show_referral;
  return out;
}

let cache = { at: 0, value: null };
async function getSettings() {
  if (cache.value && Date.now() - cache.at < 5000) return cache.value;
  let value = { ...DEFAULTS };
  try {
    const { rows } = await query(`SELECT value FROM settings WHERE key='public_mcp'`);
    if (rows[0]) value = sanitize({ ...DEFAULTS, ...rows[0].value });
  } catch { /* defaults until the table is reachable */ }
  cache = { at: Date.now(), value };
  return value;
}
function invalidate() { cache = { at: 0, value: null }; }

async function saveSettings(db, input) {
  const value = sanitize(input);
  await db.query(`INSERT INTO settings(key, value) VALUES ('public_mcp',$1)
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [value]);
  invalidate();
  return value;
}

/* Basic, non-sensitive stats for the admin tab: counts and last request
 * time only, never customer data. */
async function stats() {
  const { rows } = await query(`SELECT
    count(*)::int AS total,
    count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS last_7d,
    count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS last_30d,
    count(*) FILTER (WHERE is_spam)::int AS spam,
    max(created_at) AS last_at
    FROM form_submissions WHERE channel='mcp' AND deleted_at IS NULL`);
  const sessions = await query(`SELECT count(*)::int AS n FROM public_mcp_sessions WHERE created_at > now() - interval '7 days'`);
  return { ...rows[0], sessions_7d: sessions.rows[0].n };
}

module.exports = { ALL_TOOLS, DEFAULTS, sanitize, getSettings, saveSettings, stats, invalidate };
