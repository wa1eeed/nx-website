'use strict';
/* NX Campaign Engine component library (Spec §08). Each component is a
 * structured schema + a server-side renderer. AI clients compose pages from
 * these through MCP; nothing outside these schemas can reach the HTML. */
const S = require('./shared');
const { T, RICH, ICON, IMAGE, VIDEO, CTA, SOURCED, HEADING, list, buttons, button, img, video, head, pointsList, esc, inline, icon } = S;

const headProps = { eyebrow: T(60), heading: HEADING, intro: RICH(400) };
const card = { type: 'object', required: ['title', 'text'], properties: { icon: ICON, title: T(90, 2), text: RICH(320) } };

const C = [];
const def = (o) => C.push(o);
const M = require('./motion');
const A = require('./auction');

// ---------- Attention & hook ----------
def({
  type: 'announcement_bar', category: 'attention', variants: ['info', 'offer'],
  description: 'Thin bar above the hero for a real announcement or a time-bound offer (needs a page expiry date when it mentions urgency).',
  schema: { type: 'object', required: ['text'], properties: { text: RICH(160), cta: CTA } },
  render: (p, s, ctx) => `<div class="lp-announce lp-announce-${s.variant || 'info'}"><div class="wrap"><p>${inline(p.text)}</p>${p.cta ? S.button(p.cta, ctx, 'ghost') : ''}</div></div>`,
});
const heroJourney = (title, steps) => `<figure class="lp-journey" aria-label="${esc(title || '')}">${title ? `<figcaption class="eyebrow">${esc(title)}</figcaption>` : ''}<ol>${steps.map((x, i) => `<li><span class="lp-journey-n mono" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span><strong>${esc(x.title)}</strong>${x.text ? `<small>${esc(x.text)}</small>` : ''}</span></li>`).join('')}</ol></figure>`;
// Hero AI assistant (owner 6.70, orb removed 6.104): a dark pill that shows one event at a time:
// what an AI assistant on the customer's site does for them. Events cycle in landing.js; without JS
// or with reduced motion the first event stays. No avatar/orb element (owner: remove it entirely).
const TONE_IC = { ai: 'chat', ok: 'check', warn: 'bolt', info: 'clock' };
function agentPill(a, ctx) {
  const ev = a.events.slice(0, 8);
  return `<div class="lpx-agent" data-lpx-agent aria-label="${esc(a.name || (ctx.lang === 'en' ? 'AI assistant' : 'المساعد الذكي'))}">
<div class="lpx-agent-pill" aria-live="polite">${ev.map((e, i) => `<p class="lpx-agent-ev lpx-tone-${e.tone || 'ai'}${i === 0 ? ' is-on' : ''}"${i ? ' hidden' : ''}><span class="lpx-agent-tag">${icon(TONE_IC[e.tone || 'ai'] || 'chat', 'lpx-agent-ic')}${esc(e.tag)}</span>${e.who ? `<b>${esc(e.who)}</b>` : ''}<span class="lpx-agent-tx" data-text="${esc(e.text)}">${esc(e.text)}</span></p>`).join('')}</div>
${a.name ? `<p class="lpx-agent-name">${esc(a.name)}</p>` : ''}</div>`;
}

const bookingBoard = (p, ctx) => {
  const en = ctx.lang === 'en';
  const steps = (p.visual_steps && p.visual_steps.length ? p.visual_steps : (p.value_points || []).map(t => ({ title: t }))).slice(0, 4);
  const slots = Array.from({ length: 12 }, (_, i) => `<span class="lp-cal-slot${[1,4,6,9].includes(i) ? ' is-booked' : [2,7].includes(i) ? ' is-live' : ''}" style="--d:${(i % 6) * 0.35}s"><i></i></span>`).join('');
  return `<figure class="lp-cal" aria-label="${esc(p.visual_title || (en ? 'Live booking calendar' : 'تقويم حجوزات مباشر'))}">
<div class="lp-cal-head"><span class="lp-cal-ic">${icon('calendar')}</span><span><b>${esc(p.visual_title || (en ? 'Live availability' : 'التوافر المباشر'))}</b><small>${en ? 'Slots confirm in real time' : 'الفترات تتأكد لحظيا'}</small></span><em><i></i>${en ? 'Live' : 'مباشر'}</em></div>
<div class="lp-cal-grid" aria-hidden="true">${slots}</div>
<ol class="lp-cal-steps">${steps.map((x,i)=>`<li style="--d:${i*0.5}s"><span>${icon(['calendar','card','bell','check'][i] || 'check')}</span><span><b>${esc(x.title)}</b>${x.text?`<small>${esc(x.text)}</small>`:''}</span></li>`).join('')}</ol>
</figure>`;
};
def({
  type: 'hero', category: 'attention', variants: ['cinematic', 'centered', 'split', 'problem', 'offer', 'video', 'showcase', 'calendar', 'auction'],
  description: 'Opening section. Holds the page\'s only H1 (headline), the supporting subheadline, the unique value proposition and the primary CTA above the fold. Variants: centered (message-led), split (text + visual: an image, or visual_steps when there is no real image), problem (opens on the pain), offer (offer-led, needs offer props), video (video hero), showcase (large product visual under the text), cinematic (dark animated stage), calendar (light booking-calendar board: animated availability slots fill and confirm beside the text; for booking/scheduling offers, distinct from cinematic), auction (live plate auction board cloned from the plate-market page: Saudi plate on a stage, pulsing live pill, animated bid/toast/clock with extension; owner 6.150). A split or showcase hero with no visual falls back to the centered layout.',
  schema: { type: 'object', required: ['headline', 'subheadline', 'primary_cta'], properties: {
    eyebrow: T(60), headline: T(110, 8), highlight: T(60, 2, { description: 'Exact phrase from the headline to emphasise with the accent gradient.' }), subheadline: RICH(320),
    value_points: list(T(90, 2), 4), primary_cta: CTA, secondary_cta: CTA,
    image: IMAGE, video: VIDEO, trust_note: RICH(160),
    problem: T(220, 4, { description: 'Problem statement shown before the headline (variant problem).' }),
    offer: { type: 'object', required: ['badge', 'text'], properties: { badge: T(40), text: RICH(200) } },
    visual_steps: list({ type: 'object', required: ['title'], properties: { title: T(60, 2), text: T(120, 1) } }, 5, 2),
    visual_title: T(60, 2, { description: 'Caption above visual_steps.' }),
    visual_flow: { ...M.FLOW, description: 'Animated integration stage beside the text (variant cinematic or split).' },
    agent: { type: 'object', required: ['events'], description: 'AI assistant under the hero visual: a live notification pill that cycles through what the assistant does for the business (owner 6.70; avatar/orb removed 6.104). Illustrative events in the customer\'s world; never present them as real customer data or results.',
      properties: { name: T(40, 2, { description: 'Assistant label, e.g. "مساعدك الذكي".' }), events: list({ type: 'object', required: ['tag', 'text'], properties: { tag: T(30, 2), tone: { type: 'string', enum: ['ai', 'ok', 'warn', 'info'] }, who: T(40, 2), text: T(90, 2) } }, 8, 2) } },
  } },
  render: (p, s, ctx) => {
    let v = s.variant || 'centered';
    let media = v === 'video' || (v === 'cinematic' && p.video) ? video(p.video, { hero: true, lang: ctx.lang }) : img(p.image, { eager: true, cls: 'lp-hero-img' });
    // Server-built visual (e.g. the /affiliate referral card). Never from page content.
    if (!media && v === 'cinematic' && ctx.heroMedia) media = ctx.heroMedia;
    if (v === 'calendar') media = bookingBoard(p, ctx);
    if (v === 'auction') media = A.auctionBoard(p, ctx);
    if (!media && (v === 'cinematic' || v === 'split') && p.visual_flow) media = M.stage(p.visual_flow, { compact: true, lang: ctx.lang });
    // No real image: a split hero can show its journey as a typographic visual (no invented screenshots).
    if (!media && v === 'split' && p.visual_steps && p.visual_steps.length) media = heroJourney(p.visual_title, p.visual_steps);
    if (!media && (v === 'split' || v === 'showcase')) v = 'centered';
    const text = `<div class="lp-hero-text">
      ${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}
      ${v === 'problem' && p.problem ? `<p class="lp-hero-problem">${esc(p.problem)}</p>` : ''}
      ${v === 'offer' && p.offer ? `<p class="lp-badge">${esc(p.offer.badge)}</p>` : ''}
      <h1>${M.headline(p)}</h1>
      <p class="lp-sub">${inline(p.subheadline)}</p>
      ${v === 'offer' && p.offer ? `<p class="lp-offer-line">${inline(p.offer.text)}</p>` : ''}
      ${pointsList(p.value_points)}
      ${buttons([p.primary_cta, p.secondary_cta], ctx)}
      ${p.trust_note ? `<p class="lp-trust-note">${inline(p.trust_note)}</p>` : ''}</div>`;
    const agent = p.agent && p.agent.events && p.agent.events.length ? agentPill(p.agent, ctx) : '';
    if (!media && agent) media = '';
    return `<div class="wrap lp-hero lp-hero-${v}">${text}${media || agent ? `<div class="lp-hero-media">${media || ''}${agent}</div>` : ''}</div>`;
  },
});
def({
  type: 'product_showcase', category: 'attention', variants: ['device', 'plain', 'macbook_scroll'],
  description: 'Large real product visual with a short explanation and key points. Variant macbook_scroll (owner 6.166): the image sits inside a laptop screen frame whose lid opens and grows as the visitor scrolls; for several screens in one section use the macbook_scroll component instead.',
  schema: { type: 'object', required: ['image'], properties: { ...headProps, image: IMAGE, points: list(T(120, 2), 6), cta: CTA } },
  render: (p, s, ctx) => s.variant === 'macbook_scroll'
    ? `<div class="wrap">${head(p)}<div class="lpx-macs"><article class="lpx-mac-item lpx-mac-solo"><div class="lpx-mac-stage">${M.macFrame(p.image, p.heading || p.image.alt)}</div>${p.points || p.cta ? `<div class="lpx-mac-copy">${pointsList(p.points)}${p.cta ? buttons([p.cta], ctx) : ''}</div>` : ''}</article></div></div>`
    : `<div class="wrap">${head(p)}<div class="lp-showcase lp-showcase-${s.variant || 'device'}">${img(p.image)}</div>${pointsList(p.points)}${p.cta ? buttons([p.cta], ctx) : ''}</div>`,
});

// ---------- Persuasion ----------
def({
  type: 'pain_points', category: 'persuasion', variants: ['list', 'cards'],
  description: 'Customer pains in the customer\'s own words (problem recognition).',
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list(card, 6, 2) } },
  render: (p, s) => `<div class="wrap">${head(p)}<div class="lp-grid lp-${s.variant || 'list'}">${p.items.map(i => `<article class="lp-item">${icon(i.icon || 'target')}<h3>${esc(i.title)}</h3><p>${inline(i.text)}</p></article>`).join('')}</div></div>`,
});
def({
  type: 'problem_solution', category: 'persuasion', variants: ['split', 'stacked'],
  description: 'The problem and how the offer solves it, side by side.',
  schema: { type: 'object', required: ['problem', 'solution'], properties: { ...headProps,
    problem: { type: 'object', required: ['title', 'points'], properties: { title: T(90), points: list(RICH(200), 6) } },
    solution: { type: 'object', required: ['title', 'points'], properties: { title: T(90), points: list(RICH(200), 6) } } } },
  render: (p, s) => `<div class="wrap">${head(p)}<div class="lp-duo lp-duo-${s.variant || 'split'}"><div class="lp-duo-a"><h3>${esc(p.problem.title)}</h3>${pointsList(p.problem.points, 'target')}</div><div class="lp-duo-b"><h3>${esc(p.solution.title)}</h3>${pointsList(p.solution.points)}</div></div></div>`,
});
const gridComp = (type, description, variants) => def({
  type, category: 'persuasion', variants, description,
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list(card, 9, 2) } },
  render: (p, s) => `<div class="wrap">${head(p)}<div class="lp-grid lp-${s.variant || variants[0]}">${p.items.map((i, n) => `<article class="lp-item">${s.variant === 'numbered' ? `<span class="lp-num mono">${String(n + 1).padStart(2, '0')}</span>` : icon(i.icon || 'check')}<h3>${esc(i.title)}</h3><p>${inline(i.text)}</p></article>`).join('')}</div></div>`,
});
gridComp('benefits', 'Business benefits (what the customer gains), not features.', ['grid', 'rail', 'numbered']);
gridComp('features', 'Capabilities, each translated into its business benefit. Variant bento = asymmetric spotlight cards (first card large).', ['grid', 'bento', 'list', 'rail']);
gridComp('outcomes', 'Business outcomes. Do not put numbers here unless they come from a verified statistic (use the stats component).', ['cards', 'rail']);
def({
  type: 'before_after', category: 'persuasion', variants: ['split', 'toggle'],
  description: 'Before vs after the solution (BAB). Variant toggle: one card with a before/after switch the visitor flips (owner 6.70).',
  schema: { type: 'object', required: ['before', 'after'], properties: { ...headProps,
    before: { type: 'object', required: ['title', 'points'], properties: { title: T(90), points: list(RICH(200), 6) } },
    after: { type: 'object', required: ['title', 'points'], properties: { title: T(90), points: list(RICH(200), 6) } } } },
  render: (p, s, ctx) => {
    if (s.variant !== 'toggle') return `<div class="wrap">${head(p)}<div class="lp-duo lp-ba"><div class="lp-duo-a"><h3>${esc(p.before.title)}</h3>${pointsList(p.before.points, 'clock')}</div><div class="lp-duo-b"><h3>${esc(p.after.title)}</h3>${pointsList(p.after.points)}</div></div></div>`;
    const en = ctx.lang === 'en';
    return `<div class="wrap lp-narrow">${head(p)}<div class="lpx-flip" data-lpx-flip data-side="after">
<div class="lpx-flip-sw" role="group" aria-label="${en ? 'Before or after' : 'قبل أو بعد'}"><button type="button" data-side="before" aria-pressed="false">${en ? 'Before' : 'قبل'}</button><button type="button" data-side="after" aria-pressed="true">${en ? 'After' : 'بعد'}</button><span class="lpx-flip-ink" aria-hidden="true"></span></div>
<div class="lpx-flip-cards"><div class="lpx-flip-card lp-duo-a" data-card="before"><h3>${esc(p.before.title)}</h3>${pointsList(p.before.points, 'clock')}</div><div class="lpx-flip-card lp-duo-b" data-card="after"><h3>${esc(p.after.title)}</h3>${pointsList(p.after.points)}</div></div></div></div>`;
  },
});
def({
  type: 'how_it_works', category: 'persuasion', variants: ['steps', 'timeline'],
  description: 'The path from first contact to result, in 3 to 6 steps.',
  schema: { type: 'object', required: ['steps'], properties: { ...headProps, steps: list({ type: 'object', required: ['title', 'text'], properties: { title: T(90, 2), text: RICH(260) } }, 6, 2) } },
  render: (p, s) => `<div class="wrap">${head(p)}<ol class="lp-steps lp-${s.variant || 'steps'}">${p.steps.map((st, n) => `<li><span class="lp-num mono">${String(n + 1).padStart(2, '0')}</span><h3>${esc(st.title)}</h3><p>${inline(st.text)}</p></li>`).join('')}</ol></div>`,
});
def({
  type: 'screenshots', category: 'persuasion', variants: ['gallery', 'single', 'macbook_scroll'],
  description: 'Real product screenshots with captions. Variant macbook_scroll (owner 6.166): each screenshot inside a laptop screen frame whose lid opens and grows as the visitor scrolls, stacked vertically; the caption becomes the item title.',
  schema: { type: 'object', required: ['images'], properties: { ...headProps, images: list(IMAGE, 8) } },
  render: (p, s, ctx) => s.variant === 'macbook_scroll'
    ? `<div class="wrap">${head(p)}<div class="lpx-macs">${p.images.map((i, n) => M.macItem({ title: i.caption || i.alt, image: { ...i, caption: undefined } }, n, ctx)).join('')}</div></div>`
    : `<div class="wrap">${head(p)}<div class="lp-shots lp-shots-${s.variant || 'gallery'}">${p.images.map(i => img({ ...i, caption: i.caption })).join('')}</div></div>`,
});
def({
  type: 'demo_video', category: 'persuasion', variants: ['framed'],
  description: 'Product demonstration video.',
  schema: { type: 'object', required: ['video'], properties: { ...headProps, video: VIDEO, cta: CTA,
    preview: { type: 'boolean', description: 'Play muted with captions as soon as the video is on screen, with a "play with sound" button that restarts it with sound (owner 6.70). For videos whose captions carry the message.' } } },
  render: (p, s, ctx) => {
    const en = ctx.lang === 'en';
    if (!p.preview) return `<div class="wrap">${head(p)}<div class="lp-demo">${video(p.video)}</div>${p.cta ? buttons([p.cta], ctx) : ''}</div>`;
    const v = p.video;
    return `<div class="wrap">${head(p)}<div class="lp-demo lpx-vprev" data-lpx-vprev><video class="lp-video" muted playsinline preload="none"${v.poster ? ` poster="${esc(v.poster)}"` : ''} title="${esc(v.title)}"><source src="${esc(v.src)}" type="${/\.webm(\?|$)/i.test(v.src) ? 'video/webm' : 'video/mp4'}"></video>
<button type="button" class="lpx-vprev-snd" data-lpx-sound><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/></svg><span>${en ? 'Play with sound' : 'شغّل بالصوت'}</span></button></div>${p.cta ? buttons([p.cta], ctx) : ''}</div>`;
  },
});
def({
  type: 'use_cases', category: 'persuasion', variants: ['cards', 'list'],
  description: 'Use cases by industry or role.',
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list({ type: 'object', required: ['title', 'text'], properties: { industry: T(60), icon: ICON, title: T(90, 2), text: RICH(300), link: T(300, 1, { format: 'link' }) } }, 8, 2) } },
  render: (p, s) => `<div class="wrap">${head(p)}<div class="lp-grid lp-${s.variant || 'cards'}">${p.items.map(i => `<article class="lp-item lp-sector">${i.icon ? `<span class="lp-sector-ic">${icon(i.icon)}</span>` : ''}${i.industry ? `<p class="lp-tag mono">${esc(i.industry)}</p>` : ''}<h3>${esc(i.title)}</h3><p>${inline(i.text)}</p>${i.link ? `<a class="lp-more" href="${esc(i.link)}">${icon('arrow')}</a>` : ''}</article>`).join('')}</div></div>`,
});
def({
  type: 'comparison_table', category: 'persuasion', variants: ['table'],
  description: 'Comparison against alternatives. Only claims that are true and verifiable; no competitor names unless the knowledge base supports the comparison.',
  schema: { type: 'object', required: ['columns', 'rows'], properties: { ...headProps,
    columns: list(T(40), 4, 2), highlight_column: { type: 'integer', minimum: 0, maximum: 3 },
    rows: list({ type: 'object', required: ['label', 'values'], properties: { label: T(90), values: list({ type: ['string', 'boolean'] }, 4, 2) } }, 14, 2),
    note: RICH(240) } },
  render: (p) => `<div class="wrap">${head(p)}<div class="lp-table-wrap"><table class="lp-table"><thead><tr><th scope="col"><span class="lp-sr">—</span></th>${p.columns.map((c, i) => `<th scope="col"${i === p.highlight_column ? ' class="is-hi"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.values.map((v, i) => `<td${i === p.highlight_column ? ' class="is-hi"' : ''}>${v === true ? icon('check') + '<span class="lp-sr">✓</span>' : v === false ? '<span aria-label="no">—</span>' : esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${p.note ? `<p class="lp-note">${inline(p.note)}</p>` : ''}</div>`,
});

// ---------- Trust (content comes from APPROVED knowledge entries) ----------
// One bilingual entry can carry per-language fields: `label` (default) and `label_en` / `label_ar`.
// The page language wins when its field exists, so an English page never shows the Arabic label.
const localized = (d, lang) => {
  if (!lang) return d;
  const out = { ...d };
  for (const k of Object.keys(d)) { const v = d[`${k}_${lang}`]; if (!/_(ar|en)$/.test(k) && typeof v === 'string' && v.trim()) out[k] = v; }
  return out;
};
// First letters of a name for a badge without a logo: two Latin initials, or the first Arabic word's first letter.
const monogram = (name = '') => { const w = String(name).replace(/[^\p{L}\p{N}\s.]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '·'; if (/^[A-Z]{2,3}$/.test(w[0])) return w[0];
  return /^[A-Za-z0-9]/.test(w[0]) ? w[0].replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() : w[0][0]; };
const sourced = (type, kind, description, variants, renderItem, max = 9) => def({
  type, category: 'trust', variants, description, claims: kind,
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list(SOURCED(kind), max) } },
  render: (p, s, ctx) => {
    const items = p.items.map(i => ctx.knowledge.get(i.source)).filter(Boolean);
    if (!items.length) return '';
    const html = items.map(e => renderItem(localized(e.data || {}, ctx.lang), e, s.variant)).join('');
    if (type === 'logos' && s.variant === 'badges') return `<div class="wrap">${head(p)}</div><div class="lpx-badges"><div class="lpx-badges-track">${html}<div class="lpx-badges-dup" aria-hidden="true">${html}</div></div></div>`;
    return `<div class="wrap">${head(p)}<div class="lp-grid lp-${type} lp-${s.variant || variants[0]}">${html}</div></div>`;
  },
});
sourced('testimonials', 'testimonial', 'Verified testimonials only (knowledge kind testimonial).', ['grid', 'single'],
  (d) => `<figure class="lp-quote"><blockquote>${esc(d.quote)}</blockquote><figcaption><strong>${esc(d.author)}</strong>${d.role ? `<span>${esc(d.role)}${d.company ? ' · ' + esc(d.company) : ''}</span>` : ''}</figcaption></figure>`, 6);
sourced('logos', 'customer_logo', 'Customer logos with permission (knowledge kind customer_logo). Variant badges: round badges with the logo or a monogram, the name and an optional one-line note, moving as a marquee (owner 6.70).', ['strip', 'badges'],
  (d, e, v) => v === 'badges'
    ? `<div class="lpx-badge">${d.logo ? `<span class="lpx-badge-c"><img src="${esc(d.logo)}" alt="" loading="lazy"></span>` : `<span class="lpx-badge-c lpx-badge-m" aria-hidden="true">${esc(monogram(d.name))}</span>`}<span class="lpx-badge-t"><b>${esc(d.name)}</b>${d.note ? `<small>${esc(d.note)}</small>` : ''}</span></div>`
    : `<div class="lp-logo">${d.logo ? `<img src="${esc(d.logo)}" alt="${esc(d.name)}" loading="lazy">` : `<span>${esc(d.name)}</span>`}</div>`, 16);
sourced('case_studies', 'case_study', 'Case studies (knowledge kind case_study).', ['cards'],
  (d) => `<article class="lp-item lp-case"><p class="lp-tag mono">${esc(d.client)}</p><h3>${esc(d.title || d.result)}</h3><p>${esc(d.summary || d.solution || '')}</p>${d.link && S.esc(d.link) ? `<a class="lp-more" href="${esc(d.link)}">${icon('arrow')}</a>` : ''}</article>`, 6);
sourced('stats', 'statistic', 'Verified statistics with their source (knowledge kind statistic).', ['band', 'inline'],
  (d) => `<div class="lp-stat"><p class="lp-stat-v mono">${esc(d.value)}</p><p class="lp-stat-l">${esc(d.label)}</p>${d.as_of ? `<p class="lp-stat-src">${esc(d.as_of)}</p>` : ''}</div>`, 6);
sourced('certifications', 'certification', 'Certifications and regulatory approvals actually held (knowledge kind certification).', ['strip', 'cards'],
  (d) => `<div class="lp-item lp-cert">${icon('shield')}<h3>${esc(d.name)}</h3>${d.issuer ? `<p>${esc(d.issuer)}</p>` : ''}</div>`);
sourced('integrations', 'integration', 'Integrations that really exist (knowledge kind integration).', ['strip', 'cards'],
  (d) => `<div class="lp-item lp-integ">${d.logo ? `<img src="${esc(d.logo)}" alt="${esc(d.name)}" loading="lazy">` : icon('link')}<h3>${esc(d.name)}</h3>${d.text ? `<p>${esc(d.text)}</p>` : ''}</div>`, 16);
def({
  type: 'security_compliance', category: 'trust', variants: ['grid', 'rail'],
  description: 'How the solution handles security, privacy and Saudi compliance (PDPL, NCA, ZATCA ...). Describe real practices; certifications themselves go in the certifications component.',
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list(card, 8, 2) } },
  render: (p, s) => `<div class="wrap">${head(p)}<div class="lp-grid lp-${s.variant || 'grid'}">${p.items.map(i => `<article class="lp-item">${icon(i.icon || 'shield')}<h3>${esc(i.title)}</h3><p>${inline(i.text)}</p></article>`).join('')}</div></div>`,
});
def({
  type: 'objections', category: 'trust', variants: ['list'],
  description: 'Handle the main buying objections before asking for the decision.',
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list({ type: 'object', required: ['objection', 'answer'], properties: { objection: T(160, 4), answer: RICH(500) } }, 8, 2) } },
  render: (p) => `<div class="wrap">${head(p)}<div class="lp-objections">${p.items.map(i => `<div class="lp-obj"><h3>${esc(i.objection)}</h3><p>${inline(i.answer)}</p></div>`).join('')}</div></div>`,
});
def({
  type: 'faq', category: 'trust', variants: ['accordion', 'open'],
  description: 'Questions buyers and answer engines ask; concise direct answers (AEO). Emits FAQPage JSON-LD.',
  schema: { type: 'object', required: ['items'], properties: { ...headProps, items: list({ type: 'object', required: ['q', 'a'], properties: { q: T(200, 4), a: RICH(800) } }, 12, 2) } },
  render: (p, s) => `<div class="wrap lp-narrow">${head(p)}<div class="lp-faq">${p.items.map(i => s.variant === 'open'
    ? `<div class="lp-faq-i"><h3>${esc(i.q)}</h3><p>${inline(i.a)}</p></div>`
    : `<details class="lp-faq-i"><summary><h3>${esc(i.q)}</h3></summary><p>${inline(i.a)}</p></details>`).join('')}</div></div>`,
});

// ---------- Conversion ----------
def({
  type: 'cta_banner', category: 'conversion', variants: ['primary', 'split', 'minimal'],
  description: 'Primary, secondary or final call to action block.',
  schema: { type: 'object', required: ['heading', 'primary_cta'], properties: { heading: HEADING, text: RICH(300), primary_cta: CTA, secondary_cta: CTA, reassurance: RICH(160) } },
  render: (p, s, ctx) => `<div class="wrap"><div class="lp-cta lp-cta-${s.variant || 'primary'}"><div><h2>${esc(p.heading)}</h2>${p.text ? `<p>${inline(p.text)}</p>` : ''}</div>${buttons([p.primary_cta, p.secondary_cta], ctx)}${p.reassurance ? `<p class="lp-trust-note">${inline(p.reassurance)}</p>` : ''}</div></div>`,
});
def({
  type: 'pricing', category: 'conversion', variants: ['cards'],
  description: 'Packages of one priced service (owner 6.71). Prices live in /admin → الإعدادات → الأسعار والباقات (MCP get_pricing), never in page text: name the service key and the page shows its LIVE packages. A service with no live packages blocks publishing.',
  schema: { type: 'object', required: ['service', 'cta'], properties: { ...headProps, note: RICH(300),
    service: { type: 'string', pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', maxLength: 60, description: 'Priced service key from get_pricing, e.g. smart-website.' },
    cta: { ...CTA, description: 'Button under every package with a price.' },
    custom_cta: { ...CTA, description: 'Button under a "by scope" package (custom price), e.g. book a meeting. Defaults to cta.' } } },
  render: (p, s, ctx) => {
    const svc = ctx.pricing && ctx.pricing.get(p.service);
    if (!svc || !(svc.plans || []).length) return '';
    const en = ctx.lang === 'en';
    const L = (o, k) => (en && o[k + '_en']) || o[k];
    const plans = svc.plans.map(pl => {
      const feats = (en && pl.features_en && pl.features_en.length) ? pl.features_en : (pl.features || []);
      const price = pl.custom ? { price: en ? 'By scope' : 'حسب النطاق' } : { price: pl.price, from: pl.from, currency: svc.currency || 'SAR', period: L(pl, 'period') };
      const note = L(pl, 'note');
      return `<article class="lp-plan${pl.highlight ? ' is-hi' : ''}">${pl.highlight ? `<p class="lp-plan-badge">${en ? 'Recommended' : 'الأنسب لأغلب الأنشطة'}</p>` : ''}<h3>${esc(L(pl, 'name'))}</h3>${priceLine(price, ctx.lang)}${pointsList(feats)}${button(pl.custom ? (p.custom_cta || p.cta) : p.cta, ctx, pl.highlight ? 'primary' : 'ghost')}${note ? `<p class="lp-note">${esc(note)}</p>` : ''}</article>`;
    }).join('');
    const svcNote = L(svc, 'note');
    return `<div class="wrap">${head(p)}<div class="lp-pricing lp-pricing-${svc.plans.length}">${plans}</div>${p.note ? `<p class="lp-note">${inline(p.note)}</p>` : ''}${svcNote ? `<p class="lp-note lp-pricing-terms">${esc(svcNote)}</p>` : ''}</div>`;
  },
});
// Structured offer price (owner 6.168): the heading stays its own line and the price is a
// designed block under it — current price large, previous price struck through, the fee basis
// (label, e.g. setup fee before VAT) and a badge (e.g. no monthly operating package). Prices are
// display strings exactly as approved ("4,900"), never floats; the saving chip is derived math.
function offerPrice(price, lang) {
  if (!price || !price.current) return '';
  const en = lang === 'en';
  const num = (v) => { const n = Number(String(v || '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
  const cur = num(price.current), was = num(price.was);
  const save = cur && was && was > cur ? Math.round((1 - cur / was) * 100) : null;
  const badges = `${price.badge ? `<span class="lp-offer-badge">${icon('check', 'lp-offer-badge-ic')}${esc(price.badge)}</span>` : ''}${save ? `<span class="lp-offer-save mono" dir="ltr">-${save}%</span>` : ''}`;
  return `<div class="lp-offer-price">
${badges ? `<p class="lp-offer-badges">${badges}</p>` : ''}
${price.label ? `<p class="lp-offer-price-label">${esc(price.label)}</p>` : ''}
<p class="lp-offer-price-row"><span class="lp-offer-now mono" dir="ltr">${esc(price.current)}</span> ${currencyMark(price.currency || 'SAR', lang)}${price.was ? `<s class="lp-offer-was mono" dir="ltr"><span class="lp-sr">${en ? 'instead of' : 'بدلاً من'} </span>${esc(price.was)}</s>` : ''}</p>
${price.note ? `<p class="lp-offer-price-note">${inline(price.note)}</p>` : ''}
</div>`;
}
def({
  type: 'offer', category: 'conversion', variants: ['card', 'band'],
  description: 'A concrete offer. Urgency or deadlines only when real: the page must have an expiry date. Optional structured price (owner 6.168): price {current, was, currency, label, note, badge} renders as its own designed block under the heading (current large, was struck through, saving chip derived); keep the heading free of the price. Use only owner-approved offer prices here; package pricing still belongs to the pricing component.',
  schema: { type: 'object', required: ['heading', 'cta'], properties: { eyebrow: T(60), heading: HEADING, text: RICH(400), points: list(RICH(160), 6), cta: CTA, terms: RICH(400), deadline_label: T(80, 2, { description: 'e.g. "العرض ساري حتى 31 ديسمبر". Requires the page expires_at.' }),
    price: { type: 'object', required: ['current'], description: 'Structured offer price, display strings as approved (e.g. current "4,900", was "8,750").',
      properties: { current: T(20, 1, { description: 'Current price as shown, e.g. "4,900".' }), was: T(20, 1, { description: 'Previous price, shown struck through, e.g. "8,750".' }),
        currency: T(12, 1, { description: 'Defaults to SAR (riyal symbol).' }),
        label: T(80, 2, { description: 'Fee basis line, e.g. "رسوم التأسيس — قبل الضريبة" / "Setup fee — before VAT".' }),
        note: RICH(200), badge: T(80, 2, { description: 'Clear feature badge, e.g. "بدون باقة تشغيل شهرية" / "No monthly operating package".' }) } } } },
  render: (p, s, ctx) => `<div class="wrap"><div class="lp-offer lp-offer-${s.variant || 'card'}${p.price ? ' lp-offer-priced' : ''}">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>${p.text ? `<p>${inline(p.text)}</p>` : ''}${offerPrice(p.price, ctx.lang)}${pointsList(p.points)}${p.deadline_label ? `<p class="lp-deadline mono">${icon('clock')} ${esc(p.deadline_label)}</p>` : ''}${buttons([p.cta], ctx)}${p.terms ? `<p class="lp-note">${inline(p.terms)}</p>` : ''}</div></div>`,
});
def({
  type: 'whatsapp_cta', category: 'conversion', variants: ['band', 'card'],
  description: 'WhatsApp conversation CTA using the approved company number. A click is tracked as a click, not as a lead.',
  schema: { type: 'object', required: ['heading', 'label', 'message'], properties: { heading: HEADING, text: RICH(300), label: T(60, 2), message: T(400, 4) } },
  render: (p, s, ctx) => `<div class="wrap"><div class="lp-wa lp-wa-${s.variant || 'band'}">${icon('chat')}<div><h2>${esc(p.heading)}</h2>${p.text ? `<p>${inline(p.text)}</p>` : ''}</div>${button({ label: p.label, action: 'whatsapp', message: p.message, goal: 'whatsapp_inquiry' }, ctx, 'primary')}</div></div>`,
});
// Lead form markup. Works without JS (plain POST); landing.js adds inline submit,
// conditional fields and multi-step. The server re-validates everything (Spec §45).
const RIYAL_SVG = '<svg class="lp-sar" viewBox="40 0 1150 1270" role="img" aria-label="%LABEL%"><path fill="currentColor" d="M0,0M750,1119 C730,1163,716,1211,711,1262 C711,1262,1136,1172,1136,1172 C1156,1127,1169,1079,1174,1028 C1174,1028,750,1119,750,1119Z M1136,901 C1136,901,1136,901,1136,901 C1156,857,1169,809,1174,758 C1174,758,843,828,843,828 C843,828,843,693,843,693 C843,693,1136,631,1136,631 C1156,587,1169,538,1174,488 C1174,488,843,558,843,558 C843,558,843,72,843,72 C793,100,748,138,711,183 C711,183,711,586,711,586 C711,586,579,614,579,614 C579,614,579,6,579,6 C528,34,483,72,447,117 C447,117,447,642,447,642 C447,642,151,705,151,705 C131,750,117,798,112,849 C112,849,447,777,447,777 C447,777,447,948,447,948 C447,948,88,1024,88,1024 C68,1068,55,1117,50,1167 C50,1167,425,1088,425,1088 C456,1081,482,1063,499,1038 C499,1038,568,936,568,936 C568,936,568,936,568,936 C575,926,579,913,579,899 C579,899,579,749,579,749 C579,749,711,721,711,721 C711,721,711,992,711,992 C711,992,1136,901,1136,901Z "/></svg>';
// A plan price: "starts at" when the entry says from:true (owner 6.70); a price with no digits ("حسب النطاق",
// "Custom") is shown as words, without a currency mark.
function priceLine(d, lang) {
  const en = lang === 'en';
  const from = d.from === true || d.from === 'true' ? `<small class="lp-price-from">${en ? 'Starts at' : 'يبدأ من'}</small> ` : '';
  if (!/\d/.test(String(d.price || ''))) return `<p class="lp-price lp-price-custom">${esc(d.price)}</p>`;
  return `<p class="lp-price">${from}<span class="mono">${esc(d.price)}</span> ${currencyMark(d.currency, lang)}${d.period ? ` <small>/ ${esc(d.period)}</small>` : ''}</p>`;
}
function currencyMark(c, lang) { const v = String(c || '').trim(); return /^(SAR|ر\.?س\.?|ريال|riyal|SR)$/i.test(v) ? RIYAL_SVG.replace('%LABEL%', lang === 'en' ? 'Saudi riyal' : 'ريال سعودي') : esc(v); }
function formField(f, L) {
  const id = `f-${f.key}`;
  const req = f.required ? ' required' : '';
  const reqMark = f.required ? '<span class="lp-req" aria-hidden="true">*</span>' : '';
  const help = f.help ? `<small class="lp-help" id="${id}-h">${esc(f.help)}</small>` : '';
  const desc = f.help ? ` aria-describedby="${id}-h"` : '';
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '';
  const cond = f.show_if ? ` data-show-if="${esc(f.show_if.field)}" data-show-equals="${esc(f.show_if.equals)}"` : '';
  const wrap = (inner, extra = '') => `<div class="lp-field lp-w-${f.width || 'full'}${extra}" data-field="${esc(f.key)}"${cond}>${inner}<small class="lp-err" role="alert"></small></div>`;
  const opts = f.options || [];
  switch (f.type) {
    case 'textarea':
      return wrap(`<label for="${id}">${esc(f.label)}${reqMark}</label><textarea id="${id}" name="${esc(f.key)}" rows="4"${ph}${req}${desc} maxlength="${f.max_length || 2000}"></textarea><span class="lp-count" data-count aria-hidden="true">0 / ${f.max_length || 2000}</span>${help}`);
    case 'select':
      return wrap(`<label for="${id}">${esc(f.label)}${reqMark}</label><select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">${L === 'en' ? 'Choose…' : 'اختر…'}</option>${opts.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select>${help}`);
    case 'radio': case 'multi_select':
      // option chips, same look and behaviour as the site's contact form topics (owner 6.70)
      return wrap(`<fieldset${desc}><legend>${esc(f.label)}${reqMark}</legend><div class="lp-chips">${opts.map((o, i) => `<label class="lp-chip"><input type="${f.type === 'radio' ? 'radio' : 'checkbox'}" name="${esc(f.key)}" value="${esc(o.value)}"${f.type === 'radio' && f.required && i === 0 ? ' required' : ''}><span class="lp-chip-ic">${icon('check', 'lp-chip-svg')}</span><span class="lp-chip-t">${esc(o.label)}</span></label>`).join('')}</div>${help}</fieldset>`, ' lp-field-group');
    case 'checkbox': case 'consent':
      return wrap(`<label class="lp-opt"><input type="checkbox" id="${id}" name="${esc(f.key)}" value="on"${req}${desc}> ${esc(f.type === 'consent' ? f.consent_text : f.label)}${reqMark}</label>${help}`, ' lp-field-check');
    default: {
      const type = { email: 'email', phone: 'tel', number: 'number' }[f.type] || 'text';
      const extra = f.type === 'phone' ? ' inputmode="tel" autocomplete="tel" dir="ltr"' : f.type === 'email' ? ' autocomplete="email" dir="ltr"'
        : f.key === 'name' ? ' autocomplete="name"' : f.key === 'company' ? ' autocomplete="organization"' : '';
      const mm = f.type === 'number' ? `${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''}` : ` maxlength="${f.max_length || 200}"`;
      // after the fixed +966 prefix a local "05…" placeholder reads wrong: show "5…" (owner 6.72)
      const phPhone = f.type === 'phone' && f.placeholder ? ` placeholder="${esc(String(f.placeholder).replace(/^\+?966\s*/, '').replace(/^0(?=5)/, ''))}"` : ph;
      const input = `<input id="${id}" type="${type}" name="${esc(f.key)}"${f.type === 'phone' ? phPhone : ph}${req}${desc}${extra}${mm}>`;
      // Saudi mobile with a fixed +966 prefix, like the site's contact form; the server accepts 5XXXXXXXX after it
      if (f.type === 'phone') return wrap(`<label for="${id}">${esc(f.label)}${reqMark}</label><div class="lp-phone" dir="ltr"><span>+966</span>${input}</div>${help}`);
      return wrap(`<label for="${id}">${esc(f.label)}${reqMark}</label>${input}${help}`);
    }
  }
}
// The one success confirmation every landing form uses (owner 6.61, taken from the first landing page):
// it replaces the fields inside the same white card, with an animated check, a title, the form's
// success_message and the request number, and plays a short notification chime (landing.js).
function successPanel(st, L) {
  const en = L === 'en';
  return `<div class="lp-done" hidden tabindex="-1">
<span class="lp-done-ic" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7.5 7.5L37 19"/></svg></span>
<h3 class="lp-done-t">${esc(st.success_title || (en ? 'Request received' : 'تم استلام طلبك'))}</h3>
<p class="lp-done-m">${esc(st.success_message || (en ? 'Thank you. We will contact you soon.' : 'شكراً لك، سنتواصل معك قريباً.'))}</p>
<p class="lp-done-ref" hidden><span>${en ? 'Request number' : 'رقم الطلب'}</span> <b dir="ltr"></b></p>
<div class="lp-done-a"><a href="/${en ? 'en' : 'ar'}/">${en ? 'Back to home' : 'العودة للرئيسية'}</a><a href="/${en ? 'en' : 'ar'}/solutions/">${en ? 'See our solutions' : 'تصفّح حلولنا'}</a></div>
</div>`;
}
// Journey lead form (owner 6.168): the agreed customer-journey assistant as a presentation
// variant of the SAME form — same action, fields, validation and success panel. Stations are
// ordered to sell (audience, branches, current site, goal, company, contact, summary); unknown
// fields keep a station of their own before contact, consent fields sit on the summary station.
// Server-rendered complete and submittable without JS (metro, blueprint, keywords and nav start
// hidden); landing.js turns it into one story question at a time with a live blueprint.
const JOURNEY_STATIONS = [
  { key: 'audience', fields: ['audience'], ar: ['جمهورك', 'من تخدم؟'], en: ['Audience', 'Who do you serve?'] },
  { key: 'branches', fields: ['branches'], ar: ['فروعك', 'كم فرعاً لديك؟'], en: ['Branches', 'How many branches do you have?'] },
  { key: 'current_site', fields: ['current_site'], ar: ['موقعك اليوم', 'وين موقعك اليوم؟'], en: ['Today', 'Where is your site today?'] },
  { key: 'message', fields: ['message'], ar: ['هدفك', 'وش هدفك من الموقع؟'], en: ['Your goal', 'What should the site achieve for you?'] },
  { key: 'company', fields: ['company'], ar: ['شركتك', 'وش اسم شركتك؟'], en: ['Company', 'What is your company called?'] },
];
function journeyStations(form, L) {
  const en = L === 'en';
  const byKey = new Map(form.fields.map(f => [f.key, f]));
  const used = new Set();
  const stations = [];
  for (const st of JOURNEY_STATIONS) {
    const fields = st.fields.map(k => byKey.get(k)).filter(Boolean);
    if (!fields.length) continue;
    fields.forEach(f => used.add(f.key));
    stations.push({ key: st.key, title: en ? st.en[0] : st.ar[0], question: en ? st.en[1] : st.ar[1], fields });
  }
  const rest = form.fields.filter(f => !used.has(f.key) && !['name', 'phone', 'email'].includes(f.key));
  const extra = rest.filter(f => f.type !== 'consent' && f.type !== 'checkbox');
  const consent = rest.filter(f => f.type === 'consent' || f.type === 'checkbox');
  if (extra.length) stations.push({ key: 'details', title: en ? 'Details' : 'تفاصيل', question: en ? 'A few more details' : 'تفاصيل إضافية', fields: extra });
  const contact = ['name', 'phone', 'email'].map(k => byKey.get(k)).filter(Boolean);
  if (contact.length) stations.push({ key: 'contact', title: en ? 'Contact' : 'التواصل', question: en ? 'How do we reach you?' : 'كيف نتواصل معك؟', fields: contact });
  stations.push({ key: 'summary', title: en ? 'Summary' : 'المخطط', question: en ? 'Your blueprint is ready — review and send' : 'مخططك جاهز — راجع وأرسل', fields: consent });
  return stations;
}
function journeyHtml(p, form, L) {
  const en = L === 'en';
  const stations = journeyStations(form, L);
  const j = p.journey || {};
  const metro = `<div class="lp-metro-wrap" data-journey-metro hidden>
<p class="lp-journey-prog" data-journey-prog aria-live="polite"></p>
<ol class="lp-metro">${stations.map((st, i) => `<li><button type="button" class="lp-metro-st" data-go-station="${i}"${i === 0 ? ' aria-current="step"' : ''} disabled><span class="lp-metro-dot" aria-hidden="true"><span class="lp-metro-n mono">${i + 1}</span></span><span class="lp-metro-t">${esc(st.title)}</span></button></li>`).join('')}</ol>
<div class="lp-journey-bar" aria-hidden="true"><span data-journey-bar></span></div></div>`;
  const keywords = j.keywords && j.keywords.length ? `<div class="lp-journey-kw" data-journey-kw hidden><span class="lp-journey-kw-t mono">${en ? 'Quick words' : 'كلمات سريعة'}</span>${j.keywords.map(k => `<button type="button" class="lp-journey-kw-b" data-kw-field="${esc(k.field)}" data-kw-value="${esc(k.value)}">${esc(k.label)}</button>`).join('')}</div>` : '';
  const sections = stations.map((st, i) => `<section class="lp-station${st.key === 'summary' ? ' lp-station-summary' : ''}" data-station="${esc(st.key)}" data-station-i="${i}" aria-label="${esc(st.title)}"${st.key === 'summary' && !st.fields.length ? ' data-journey-summary-only hidden' : ''}>
<p class="lp-station-k mono" aria-hidden="true">${String(i + 1).padStart(2, '0')} · ${esc(st.title)}</p>
<h3 class="lp-station-q" tabindex="-1">${esc(st.question)}</h3>
${st.key === 'summary' ? '<div class="lp-journey-summary" data-journey-summary hidden></div>' : ''}
<div class="lp-station-fields">${st.fields.map(f => formField(f, L)).join('')}</div>
</section>`).join('');
  const bpFields = stations.filter(st => st.key !== 'summary').flatMap(st => st.fields);
  const blueprint = `<aside class="lp-blueprint" data-journey-blueprint hidden aria-label="${esc(j.blueprint_title || (en ? 'Your live blueprint' : 'مخططك الحي'))}">
<p class="lp-blueprint-t">${icon('target', 'lp-blueprint-ic')}${esc(j.blueprint_title || (en ? 'Your live blueprint' : 'مخططك الحي'))}<span class="lp-blueprint-pct mono" data-blueprint-pct>0%</span></p>
<ul class="lp-blueprint-lines">${bpFields.map(f => `<li data-bp-row="${esc(f.key)}"><span class="lp-blueprint-l">${esc(f.label)}</span><span class="lp-blueprint-v" data-bp="${esc(f.key)}">${en ? 'Not yet' : 'لسا'}</span></li>`).join('')}</ul>
<div class="lp-blueprint-bar" aria-hidden="true"><span data-blueprint-bar></span></div></aside>`;
  const nav = `<div class="lp-fnav lp-journey-nav" data-journey-nav hidden>
<button type="button" class="btn btn-ghost lp-fback" data-journey-back><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg><span>${en ? 'Back' : 'السابق'}</span></button>
<button type="button" class="btn btn-primary lp-fnext" data-journey-next><span data-journey-next-label>${en ? 'Next' : 'التالي'}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>`;
  return { metro, keywords, sections, blueprint, nav };
}
def({
  type: 'lead_form', category: 'conversion', variants: ['inline', 'split', 'multi_step', 'journey'],
  description: 'Lead capture form bound to a Form from the Dynamic Forms module (create it with create_form; reference it by form_key). Submissions are validated and stored server-side, create or update a lead and lock the affiliate referral. Variants: inline, split (copy beside the form), multi_step (fields in steps of three), journey (owner 6.168: the same form, action, fields, validation and success as a customer-journey assistant — metro progress map, one story question per station in selling order audience/branches/current_site/message/company/contact/summary, a live blueprint that fills with the answers, optional quick-word keywords that set existing fields, and a blueprint summary with edit before sending; without JS the plain form stays submittable).',
  schema: { type: 'object', required: ['form_key', 'heading'], properties: { heading: HEADING, text: RICH(300), form_key: T(80, 2), points: list(T(90, 2), 4, 0), privacy_note: RICH(200),
    journey: { type: 'object', description: 'Journey variant options only; never changes fields or submission.',
      properties: { blueprint_title: T(60, 2, { description: 'Live blueprint panel title, e.g. "مخطط موقعك الحي".' }),
        keywords: list({ type: 'object', required: ['label', 'field', 'value'], properties: { label: T(40, 2), field: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,39}$', description: 'Existing form field key the quick word fills.' }, value: T(120, 1, { description: 'Value written into that field (an option value for radio/select fields).' }) } }, 8, 0) } } } },
  render: (p, s, ctx) => {
    const form = ctx.forms && ctx.forms.get(p.form_key);
    if (!form || form.status !== 'active') return '';
    const L = form.lang || ctx.lang;
    const st = form.settings || {};
    const copy = `<div class="lp-form-copy"><h2>${esc(p.heading)}</h2>${p.text ? `<p>${inline(p.text)}</p>` : ''}${p.points && p.points.length ? pointsList(p.points) : ''}</div>`;
    const sound = !(ctx.formStd && ctx.formStd.success_sound === false);
    const journey = s.variant === 'journey' ? journeyHtml(p, form, L) : null;
    const jAttrs = journey ? ` data-lp-journey="1" data-j-edit="${L === 'en' ? 'Edit' : 'تعديل'}" data-j-empty="${L === 'en' ? 'Not answered' : 'بدون إجابة'}" data-j-progress="${L === 'en' ? 'Station {n} of {t}' : 'المحطة {n} من {t}'}" data-j-next="${L === 'en' ? 'Next' : 'التالي'}" data-j-review="${L === 'en' ? 'Review the blueprint' : 'مراجعة المخطط'}"` : '';
    const fieldsHtml = journey
      ? `<div class="lp-journey-grid"><div class="lp-journey-main">${journey.metro}${journey.keywords}<div class="lp-fields lp-journey-fields">${journey.sections}</div>${journey.nav}</div>${journey.blueprint}</div>`
      : `<div class="lp-fields">${form.fields.map(f => formField(f, L)).join('')}</div>`;
    const html = `<form class="lp-form${s.variant === 'multi_step' ? ' lp-form-multi' : ''}${journey ? ' lp-form-journey' : ''}" method="post" action="/landing/_form/${esc(form.key)}" data-lp-form="${esc(form.key)}" data-lp-sound="${sound ? 1 : 0}"${jAttrs} accept-charset="utf-8">
<input type="hidden" name="_page" value="${ctx.pageId || ''}"><input type="hidden" name="_lang" value="${L}"><input type="hidden" name="_path" value="${esc(ctx.pagePath || '')}"><input type="hidden" name="_t" value="">
<div class="lp-hp" aria-hidden="true"><label>Website<input type="text" name="_hp" tabindex="-1" autocomplete="off"></label></div>
${fieldsHtml}
<p class="lp-form-msg" role="status" aria-live="polite"></p>
${successPanel(st, L)}
<button class="btn btn-primary lp-submit" type="submit" data-lp-cta="form_submit" data-lp-goal="lead_submission" data-sending="${L === 'en' ? 'Sending…' : 'جارٍ الإرسال…'}"><span data-label>${esc(st.submit_label || (L === 'en' ? 'Send' : 'إرسال'))}</span>${icon('arrow', 'lp-submit-ic')}</button>
${p.privacy_note ? `<p class="lp-form-privacy">${inline(p.privacy_note)}</p>` : ''}
</form>`;
    return `<div class="wrap"><div class="lp-form-box lp-form-${s.variant || 'inline'}">${copy}${html}</div></div>`;
  },
});
def({
  type: 'rich_text', category: 'content', variants: ['narrow', 'wide'],
  description: 'Answer-first explanatory text (definitions, context) for readers and answer engines.',
  schema: { type: 'object', required: ['paragraphs'], properties: { ...headProps, paragraphs: list(RICH(900), 8) } },
  render: (p, s) => `<div class="wrap ${s.variant === 'wide' ? '' : 'lp-narrow'}">${head(p)}<div class="lp-prose">${p.paragraphs.map(t => `<p>${inline(t)}</p>`).join('')}</div></div>`,
});

M.register(def);
A.register(def);

const REGISTRY = new Map(C.map(c => [c.type, c]));
module.exports = { REGISTRY, COMPONENTS: C };
