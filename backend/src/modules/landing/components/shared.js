'use strict';
/* Schema fragments and render helpers shared by the component library. */
const { esc, inline, icon, ICONS } = require('../html');

const T = (max, min = 1, extra = {}) => ({ type: 'string', minLength: min, maxLength: max, ...extra });
const RICH = (max) => T(max, 1, { description: 'Plain text; inline **bold**, *italic* and [label](link) allowed. No HTML.' });
const ICON = { type: 'string', enum: ICONS, description: 'Line icon from the NX set.' };
const IMAGE = {
  type: 'object', required: ['src', 'alt'],
  properties: {
    src: T(500, 1, { format: 'media', description: 'Image on the R2 media bucket (public URL from get_media_info); upload with upload_media_base64 / get_media_upload_url or a site /assets/ path. Real product images preferred.' }),
    alt: T(200, 3, { description: 'Meaningful alt text in the page language.' }),
    width: { type: 'integer', minimum: 1, maximum: 6000 },
    height: { type: 'integer', minimum: 1, maximum: 6000 },
    caption: T(200),
  },
};
const VIDEO = {
  type: 'object', required: ['src', 'title'],
  properties: {
    src: T(500, 1, { format: 'media', description: 'MP4/WebM on the R2 media bucket (public URL from get_media_info).' }),
    poster: T(500, 1, { format: 'media' }),
    title: T(160, 3, { description: 'Accessible title of the video.' }),
    autoplay: { type: 'boolean', description: 'Muted, looping, inline motion video (plays when visible; no sound). Use for short motion pieces, not talking videos.' },
  },
};
const GOALS = ['request_quote', 'book_demo', 'book_consultation', 'whatsapp_inquiry', 'lead_submission',
  'free_trial', 'registration', 'subscription', 'purchase', 'download', 'learn_more'];
const CTA = {
  type: 'object', required: ['label', 'action'],
  description: 'A call to action. Label must be specific (e.g. "احجز عرضا توضيحيا للمنصة"), not a generic "Contact us".',
  properties: {
    label: T(60, 2),
    action: { type: 'string', enum: ['link', 'anchor', 'whatsapp', 'email', 'phone', 'form'],
      description: 'link = href; anchor = jump to section id in href; whatsapp/email/phone use the approved company contacts; form = scroll to the lead_form section (href = its section id).' },
    href: T(500, 1, { description: 'For link: /path or https URL. For anchor/form: the target section id.' }),
    message: T(400, 1, { description: 'WhatsApp prefilled message or email subject.' }),
    goal: { type: 'string', enum: GOALS, description: 'Conversion goal this CTA serves (analytics).' },
    style: { type: 'string', enum: ['primary', 'secondary', 'ghost'] },
  },
};
const SOURCED = (kind) => ({
  type: 'object', required: ['source'],
  properties: { source: T(120, 2, { description: `Key of an APPROVED knowledge entry of kind "${kind}". Content is taken from the knowledge base, never typed here (no fabricated proof).` }) },
});
const HEADING = T(140, 2);
const list = (items, max, min = 1) => ({ type: 'array', minItems: min, maxItems: max, items });

// ---- render helpers ----
function ctaHref(cta, ctx) {
  const c = ctx.contact || {};
  switch (cta.action) {
    case 'link': return cta.href;
    case 'anchor': case 'form': return '#' + String(cta.href || '').replace(/^#/, '');
    case 'whatsapp': return c.whatsapp ? `https://wa.me/${c.whatsapp}${cta.message ? '?text=' + encodeURIComponent(cta.message) : ''}` : null;
    case 'email': return c.email ? `mailto:${c.email}${cta.message ? '?subject=' + encodeURIComponent(cta.message) : ''}` : null;
    case 'phone': return c.phone ? `tel:${c.phone}` : null;
    default: return null;
  }
}
function button(cta, ctx, fallbackStyle = 'primary') {
  if (!cta) return '';
  const href = ctaHref(cta, ctx);
  const style = cta.style || fallbackStyle;
  const cls = style === 'primary' ? 'btn btn-primary' : style === 'secondary' ? 'btn lp-btn-secondary' : 'btn btn-ghost';
  const ext = /^https:/.test(href || '') && !/^https:\/\/(www\.)?nx\.sa\//.test(href);
  return `<a class="${cls}" href="${esc(href || '#')}" data-lp-cta="${esc(cta.action)}"${cta.goal ? ` data-lp-goal="${esc(cta.goal)}"` : ''}${ext ? ' rel="noopener" target="_blank"' : ''}>${esc(cta.label)}${icon('arrow', 'lp-ic lp-ic-arrow')}</a>`;
}
const buttons = (ctas, ctx) => {
  const b = ctas.filter(Boolean).map((c, i) => button(c, ctx, i === 0 ? 'primary' : 'ghost')).join('');
  return b ? `<div class="lp-ctas">${b}</div>` : '';
};
function img(image, { eager = false, cls = '' } = {}) {
  if (!image) return '';
  const wh = image.width && image.height ? ` width="${image.width}" height="${image.height}"` : '';
  const el = `<img src="${esc(image.src)}" alt="${esc(image.alt)}"${wh} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"${cls ? ` class="${cls}"` : ''}>`;
  return image.caption ? `<figure class="lp-fig">${el}<figcaption>${esc(image.caption)}</figcaption></figure>` : el;
}
function video(v, { hero = false, lang = 'ar' } = {}) {
  if (!v) return '';
  const auto = v.autoplay || hero;
  // Non-hero posters are deferred (data-poster, set by landing.js near the viewport):
  // a poster attribute downloads immediately even far below the fold, and pages with
  // several videos paid for every poster up front. The hero poster stays eager.
  const poster = v.poster ? (hero ? ` poster="${esc(v.poster)}"` : ` data-poster="${esc(v.poster)}"`) : '';
  const el = `<video class="lp-video${auto ? ' lpx-autoplay' : ''}"${auto ? ' muted loop playsinline preload="metadata" data-lpx-autoplay' : ' controls preload="none" playsinline'}${poster} title="${esc(v.title)}"><source src="${esc(v.src)}" type="${/\.webm(\?|$)/i.test(v.src) ? 'video/webm' : 'video/mp4'}"></video>`;
  if (!hero) return el;
  // Hero film (owner 6.102, 6.104): muted looping preview with a red YouTube-like play mark on the
  // physical right of the frame; clicking expands the stage a little and plays from the start with
  // sound and native controls. Close/Esc returns.
  const en = lang === 'en';
  return `<div class="lpx-herovid" data-lpx-herovid>${el}<button type="button" class="lpx-herovid-play" data-lpx-herovid-play aria-label="${en ? 'Play the video with sound' : 'تشغيل الفيديو بالصوت'}"><span class="lpx-herovid-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 8.2v7.6L16.5 12z"/></svg></span><span class="lpx-herovid-label">${en ? 'Play with sound' : 'شغّل بالصوت'}</span></button><button type="button" class="lpx-herovid-close" data-lpx-herovid-close aria-label="${en ? 'Close video' : 'إغلاق الفيديو'}" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
}
// Section heading: the hero owns the page's only h1; every other heading is h2.
const head = (p, extra = '') => (p.heading || p.intro || p.eyebrow
  ? `<header class="lp-head">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}${p.heading ? `<h2>${esc(p.heading)}</h2>` : ''}${p.intro ? `<p class="lp-intro">${inline(p.intro)}</p>` : ''}${extra}</header>`
  : '');
const pointsList = (pts, ic = 'check') => pts && pts.length
  ? `<ul class="lp-points">${pts.map(t => `<li>${icon(ic)}<span>${inline(t)}</span></li>`).join('')}</ul>` : '';

module.exports = { T, RICH, ICON, IMAGE, VIDEO, CTA, GOALS, SOURCED, HEADING, list, ctaHref, button, buttons, img, video, head, pointsList, esc, inline, icon };
