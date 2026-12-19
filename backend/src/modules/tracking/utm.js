'use strict';
/* Unified UTM naming convention (owner 6.98) for every link the system generates.
 *
 *   utm_source   the platform the link is published on: x, instagram, tiktok,
 *                linkedin, facebook, threads, whatsapp, telegram, email, copy, native
 *                (Buffer's "twitter" service is named x, matching the manual
 *                tracking-link builder in /admin)
 *   utm_medium   how it left: social (daily social posts), blog-share (article
 *                sharing posts), share-button (blog share/copy buttons)
 *   utm_campaign the offer/article slug the link points at: the landing campaign
 *                key (slug without the -en suffix, so both languages roll up into
 *                one campaign) or the blog article slug; other site paths use
 *                their path segments, the home page is "home"
 *
 * Tagging is server-side and idempotent: existing utm_* values are never
 * overwritten, other parameters and the hash are preserved, external links,
 * short tracking links (/go/… — already attributed) and admin/API paths are
 * left untouched. Manual tracking links keep their own parameters and land in
 * the same visit rows, so both appear in the same analytics reports. */

const NX_HOSTS = new Set(['nx.sa', 'www.nx.sa', 'blog.nx.sa']);
try { NX_HOSTS.add(new URL(process.env.SITE_URL || 'https://nx.sa').hostname.toLowerCase()); } catch (_) { /* default hosts above */ }

const SOURCE_ALIAS = { twitter: 'x' };
const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || null;
const sourceName = (channel) => norm(SOURCE_ALIAS[String(channel || '').toLowerCase()] || channel);

/** Campaign name for a destination path: landing key, article slug, else path. */
function campaignForPath(pathname) {
  const seg = String(pathname || '/').split('/').filter(Boolean);
  if (!seg.length) return 'home';
  if (seg[0] === 'landing' && seg[1]) return norm(seg[1].replace(/-en$/, '')) || 'landing';
  if ((seg[0] === 'ar' || seg[0] === 'en') && seg[1] === 'blog' && seg[2]) return norm(seg[2]) || 'blog';
  const rest = (seg[0] === 'ar' || seg[0] === 'en') ? seg.slice(1) : seg;
  return norm(rest.join('-')) || 'home';
}

/** Tag one NX URL. Returns the input unchanged when it must not be tagged. */
function tagUrl(raw, { source, medium, campaign, content } = {}) {
  let u;
  try { u = new URL(String(raw)); } catch (_) { return raw; }
  if (!/^https?:$/.test(u.protocol) || !NX_HOSTS.has(u.hostname.toLowerCase())) return raw;
  if (/^\/(go|admin|api)(\/|$)/.test(u.pathname)) return raw; // already attributed / not public
  const set = (k, v) => { const n = norm(v); if (n && !u.searchParams.has(k)) u.searchParams.set(k, n); };
  set('utm_source', sourceName(source));
  set('utm_medium', medium);
  set('utm_campaign', campaign || campaignForPath(u.pathname));
  set('utm_content', content);
  return u.toString();
}

const URL_RE = /https?:\/\/[^\s<>"'()[\]{}]+/gi;
const TRAILING = /[.,;:!?،؛؟…]+$/;

/** Tag every NX link inside post text; punctuation after a link stays outside it. */
function tagText(text, opts = {}) {
  return String(text || '').replace(URL_RE, (m) => {
    const trail = (m.match(TRAILING) || [''])[0];
    const core = trail ? m.slice(0, -trail.length) : m;
    return tagUrl(core, opts) + trail;
  });
}

module.exports = { tagUrl, tagText, campaignForPath, sourceName };
