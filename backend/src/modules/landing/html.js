'use strict';
/* HTML helpers for server-side rendering. Every piece of content is escaped;
 * the only markup content can produce is the inline subset below (Spec §06:
 * no unrestricted HTML/CSS/JS). */
const { FORMATS } = require('../../core/schema');

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const safeHref = (h) => (typeof h === 'string' && FORMATS.link(h) ? h : null);

// Inline formatting: **bold**, *italic*, [text](link). Applied after escaping,
// so no raw HTML can pass; links are re-validated.
function inline(text) {
  let s = esc(text);
  s = s.replace(/\[([^\]]{1,120})\]\(([^)\s]{1,400})\)/g, (m, label, href) => {
    const raw = href.replace(/&amp;/g, '&');
    const ok = safeHref(raw);
    if (!ok) return label;
    const ext = /^https:/.test(raw) && !/^https:\/\/(www\.)?nx\.sa\//.test(raw);
    return `<a href="${esc(raw)}"${ext ? ' rel="noopener" target="_blank"' : ''}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]{1,300})\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*]{1,300})\*/g, '$1<em>$2</em>');
  return s;
}

const attr = (name, v) => (v == null || v === '' ? '' : ` ${name}="${esc(v)}"`);

// Minimal SVG line icon set (design system: SVG line icons only, no emoji).
const ICON_PATHS = {
  check: '<path d="M4 12l5 5L20 6"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6M16 4.5a3.5 3.5 0 010 7M18 14c2.5.6 4 2.8 4 6"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  link: '<path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',
  doc: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h7M9 17h7"/>',
  truck: '<path d="M2 6h12v10H2zM14 10h4l4 4v2h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  wallet: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M16 13h2M2 10h20"/>',
  chat: '<path d="M4 4h16v12H8l-4 4z"/>',
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4 6.5 20.3l1-6.2L3 9.7l6.2-.9z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
const ICONS = Object.keys(ICON_PATHS);
const icon = (name, cls = 'lp-ic') => ICON_PATHS[name]
  ? `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`
  : '';

module.exports = { esc, inline, attr, safeHref, icon, ICONS };
