'use strict';
/* Interactive and animated components (owner instruction 6.18, 2026-12-13): every generated
 * page carries motion and interaction. Everything here is server-rendered and readable
 * without JavaScript; landing.js only adds behaviour (tabs, quiz, countdown ticking).
 * Motion respects prefers-reduced-motion in CSS and JS. No content is invented here:
 * dates need a source, quiz outcomes are the page's own copy. */
const S = require('./shared');
const { T, RICH, ICON, IMAGE, VIDEO, CTA, HEADING, list, buttons, img, video, head, pointsList, esc, inline, icon } = S;
const { ctaHref } = S;

const headProps = { eyebrow: T(60), heading: HEADING, intro: RICH(400) };
// Values a visitor's choice writes into the page form: { field_key: option value }.
const PREFILL = { type: 'object', description: 'Form field key to value, applied to the page form when chosen, e.g. {"current_site": "none"}.', maxProperties: 4,
  propertyNames: { pattern: '^[a-z][a-z0-9_]{0,39}$' }, additionalProperties: { type: 'string', maxLength: 60 } };
const node = { type: 'object', required: ['title'], properties: { title: T(60, 2), caption: T(80, 1), items: list(T(40, 1), 4, 0) } };
const FLOW = {
  type: 'object', required: ['source', 'core', 'target'],
  description: 'An integration or process shown as an animated diagram: source -> core -> target, then a result. Text only; no logos unless they are real.',
  properties: { source: node, core: node, target: node, result: { type: 'object', required: ['title'], properties: { title: T(60, 2), text: T(120, 1) } } },
};

// A deterministic decorative QR-like pattern (illustration only, encodes nothing).
function qrPattern(seed = 7) {
  const n = 21; let x = seed; const cells = [];
  const finder = (r, c) => [[0, 0], [0, n - 7], [n - 7, 0]].some(([a, b]) => r >= a && r < a + 7 && c >= b && c < b + 7);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (finder(r, c)) continue;
    x = (x * 1103515245 + 12345) & 0x7fffffff;
    if (x % 100 < 46) cells.push(`M${c} ${r}h1v1h-1z`);
  }
  const f = (a, b) => `M${b} ${a}h7v7h-7zM${b + 1} ${a + 1}v5h5v-5zM${b + 2} ${a + 2}h3v3h-3z`;
  return `<svg class="lpx-qr" viewBox="-1 -1 ${n + 2} ${n + 2}" aria-hidden="true"><path fill-rule="evenodd" d="${f(0, 0)}${f(0, n - 7)}${f(n - 7, 0)}${cells.join('')}"/></svg>`;
}

// The animated integration stage (hero visual or flow section).
function stage(f, { compact = false, lang = 'ar' } = {}) {
  const card = (n, cls, inner = '') => `<div class="lpx-node ${cls}"><p class="lpx-node-t">${esc(n.title)}</p>${n.caption ? `<p class="lpx-node-c">${esc(n.caption)}</p>` : ''}${inner}${n.items && n.items.length ? `<ul class="lpx-chips">${n.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</div>`;
  const doc = `<div class="lpx-doc" aria-hidden="true"><span></span><span></span><span></span><b></b></div>`;
  const beam = '<div class="lpx-beam" aria-hidden="true"><i></i><i></i><i></i></div>';
  const res = f.result ? `<div class="lpx-result">${qrPattern(lang === 'en' ? 11 : 7)}<div><p class="lpx-result-t">${icon('check', 'lp-ic')}${esc(f.result.title)}</p>${f.result.text ? `<p class="lpx-result-c">${esc(f.result.text)}</p>` : ''}</div></div>` : '';
  return `<div class="lpx-stage${compact ? ' lpx-stage-c' : ''}" role="img" aria-label="${esc([f.source.title, f.core.title, f.target.title, f.result && f.result.title].filter(Boolean).join(' → '))}">
${card(f.source, 'lpx-src', doc)}${beam}${card(f.core, 'lpx-core', '<span class="lpx-pulse" aria-hidden="true"></span>')}${beam}${card(f.target, 'lpx-dst')}${res}</div>`;
}

function headline(p) {
  const h = esc(p.headline);
  if (!p.highlight || !p.headline.includes(p.highlight)) return h;
  const hl = esc(p.highlight);
  return h.replace(hl, `<span class="lpx-hl">${hl}</span>`);
}

// MacBook Scroll (owner 6.166): a laptop lid that opens and grows as the visitor
// scrolls, with a real product screenshot inside the screen frame. The idea is
// reimplemented in NX identity (no third-party code or assets). Server-rendered
// open and readable without JS; landing.js only writes --mac-p (0..1) from the
// scroll position, and CSS turns it into lid angle, scale and glare. Reduced
// motion and animation:none pages keep the open, static laptop.
function macFrame(image, title = '') {
  if (!image) return '';
  const wh = image.width && image.height ? ` width="${image.width}" height="${image.height}"` : '';
  return `<figure class="lpx-mac" data-lpx-mac${title ? ` aria-label="${esc(title)}"` : ''}>
<div class="lpx-mac-lid"><span class="lpx-mac-cam" aria-hidden="true"></span><div class="lpx-mac-screen"><img src="${esc(image.src)}" alt="${esc(image.alt)}"${wh} loading="lazy" decoding="async"><span class="lpx-mac-glare" aria-hidden="true"></span></div></div>
<div class="lpx-mac-base" aria-hidden="true"><span></span></div>
${image.caption ? `<figcaption>${esc(image.caption)}</figcaption>` : ''}</figure>`;
}
function macItem(it, i, ctx) {
  return `<article class="lpx-mac-item">
<div class="lpx-mac-copy"><p class="lpx-mac-n mono" aria-hidden="true">${String(i + 1).padStart(2, '0')}</p>${it.eyebrow ? `<p class="eyebrow">${esc(it.eyebrow)}</p>` : ''}<h3>${esc(it.title)}</h3>${it.text ? `<p>${inline(it.text)}</p>` : ''}${pointsList(it.points)}${it.cta ? buttons([it.cta], ctx) : ''}</div>
<div class="lpx-mac-stage">${macFrame(it.image, it.title)}</div></article>`;
}


// Text countdown for the inline phrase (owner 6.168): "19 يوماً و4 ساعات و12 دقيقة و30 ثانية".
// landing.js carries the same formatter so the phrase ticks with the clock cells.
function countText(ms, lang) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const v = [Math.floor(t / 86400), Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60];
  if (lang === 'en') {
    const u = ['day', 'hour', 'minute', 'second'];
    const parts = v.map((n, i) => n ? `${n} ${u[i]}${n === 1 ? '' : 's'}` : '').filter(Boolean);
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : (parts[0] || '0 seconds');
  }
  const ar = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
  const parts = [
    v[0] ? ar(v[0], 'يوم واحد', 'يومان', 'أيام', 'يوماً') : '',
    v[1] ? ar(v[1], 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة') : '',
    v[2] ? ar(v[2], 'دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة') : '',
    v[3] ? ar(v[3], 'ثانية واحدة', 'ثانيتان', 'ثوانٍ', 'ثانية') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' و') : '0 ثانية';
}

function register(def) {
  def({
    type: 'ticker', category: 'attention', variants: ['marquee', 'static'],
    description: 'A moving strip of short phrases (capabilities, guarantees, keywords). Never put statistics or client names here unless approved.',
    schema: { type: 'object', required: ['items'], properties: { items: list(T(50, 2), 10, 3) } },
    render: (p, s) => {
      const row = p.items.map(i => `<li>${esc(i)}</li>`).join('<li class="lpx-dot" aria-hidden="true"></li>');
      return s.variant === 'static' ? `<div class="wrap"><ul class="lpx-ticker-static">${row}</ul></div>`
        : `<div class="lpx-ticker" aria-label="${esc(p.items.join(' · '))}"><div class="lpx-ticker-in" aria-hidden="true"><ul>${row}<li class="lpx-dot"></li></ul><ul>${row}<li class="lpx-dot"></li></ul></div></div>`;
    },
  });
  def({
    type: 'countdown', category: 'attention', variants: ['band', 'card'],
    description: 'Live countdown to a REAL date (a regulatory deadline, a launch, an event) with its public source. Not for invented urgency: source_url is required and the date must be true. Opt-in inline_phrase (owner 6.168) adds one sentence with the remaining time as coloured text in parentheses, e.g. "ينتهي العرض خلال (19 يوماً و4 ساعات…) بتوقيت الرياض" / "The offer ends in (19 days…) Riyadh time" — no date or clock time in the phrase; the professional days/hours/minutes/seconds clock stays, the source date line drops its date to avoid repetition, and done_text replaces the phrase when the offer ends. Without inline_phrase nothing changes (regulatory countdowns keep their date line).',
    schema: { type: 'object', required: ['heading', 'target', 'source_label', 'source_url'], properties: { eyebrow: T(60), heading: HEADING, text: RICH(300),
      target: T(40, 10, { format: 'date_time', description: 'ISO date or date-time of the real deadline.' }),
      source_label: T(120, 2, { description: 'Who announced the date, e.g. "هيئة الزكاة والضريبة والجمارك".' }),
      source_url: T(400, 8, { format: 'link', description: 'Public https link to the announcement.' }),
      inline_phrase: { type: 'object', description: 'Opt-in inline sentence around a live text countdown in parentheses. Empty object uses the defaults for the page language.',
        properties: { before: T(80, 2, { description: 'Text before the parentheses, e.g. "ينتهي العرض خلال" / "The offer ends in".' }),
          after: T(80, 2, { description: 'Text after the parentheses, e.g. "بتوقيت الرياض" / "Riyadh time". No date or clock time here.' }) } },
      done_text: T(160, 2, { description: 'Shown after the date has passed.' }), cta: CTA } },
    render: (p, s, ctx) => {
      const L = ctx.lang === 'en' ? 'en' : 'ar';
      const lab = L === 'en' ? ['Days', 'Hours', 'Minutes', 'Seconds'] : ['يوم', 'ساعة', 'دقيقة', 'ثانية'];
      const t = Date.parse(p.target);
      const ms = Math.max(0, t - Date.now());
      const v = [Math.floor(ms / 864e5), Math.floor(ms / 36e5) % 24, Math.floor(ms / 6e4) % 60, Math.floor(ms / 1e3) % 60];
      const date = new Date(t).toLocaleDateString(L === 'en' ? 'en-GB' : 'ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
      const ip = p.inline_phrase;
      const done = ms <= 0;
      const doneText = p.done_text || (L === 'en' ? 'The offer has ended' : 'انتهى العرض');
      const phrase = ip ? (done
        ? `<p class="lpx-count-inline is-done" data-count-inline>${esc(doneText)}</p>`
        : `<p class="lpx-count-inline" data-count-inline>${esc(ip.before || (L === 'en' ? 'The offer ends in' : 'ينتهي العرض خلال'))} (<span class="lpx-count-text" data-lpx-count-text data-lang="${L}">${esc(countText(ms, L))}</span>) ${esc(ip.after || (L === 'en' ? 'Riyadh time' : 'بتوقيت الرياض'))}</p>`) : '';
      const src = ip
        ? `<p class="lpx-count-src">${icon('clock')}<a href="${esc(p.source_url)}" rel="noopener" target="_blank">${esc(p.source_label)}</a></p>`
        : `<p class="lpx-count-src">${icon('clock')}<time datetime="${esc(new Date(t).toISOString())}">${esc(date)}</time> · <a href="${esc(p.source_url)}" rel="noopener" target="_blank">${esc(p.source_label)}</a></p>`;
      return `<div class="wrap"><div class="lpx-count lpx-count-${s.variant || 'band'}${done ? ' is-done' : ''}" data-lpx-count="${esc(new Date(t).toISOString())}"${p.done_text ? ` data-done="${esc(p.done_text)}"` : ''}>
<div class="lpx-count-copy">${p.eyebrow ? `<p class="eyebrow">${esc(p.eyebrow)}</p>` : ''}<h2>${esc(p.heading)}</h2>${p.text ? `<p>${inline(p.text)}</p>` : ''}${phrase}
${src}</div>
<div class="lpx-count-clock" role="timer" aria-live="off">${v.map((n, i) => `<div><b class="mono" data-u="${i}">${String(n).padStart(2, '0')}</b><span>${lab[i]}</span></div>`).join('')}</div>
${p.cta ? `<div class="lpx-count-cta">${buttons([p.cta], ctx)}</div>` : ''}</div></div>`;
    },
  });
  def({
    type: 'flow', category: 'persuasion', variants: ['stage', 'light_console'],
    description: 'Animated diagram of how the solution works end to end (source system -> NX core -> destination -> result). Ideal for integrations.',
    schema: { type: 'object', required: ['flow'], properties: { ...headProps, flow: FLOW, points: list(RICH(160), 4, 0) } },
    render: (p, s, ctx) => `<div class="wrap lpx-flow">${head(p)}<div class="lpx-flow-grid"><div class="lpx-flow-vis">${stage(p.flow, { lang: ctx.lang })}</div>${p.points && p.points.length ? `<div class="lpx-flow-pts">${pointsList(p.points)}</div>` : ''}</div></div>`,
  });
  def({
    type: 'tabs', category: 'persuasion', variants: ['pills', 'side'],
    description: 'Interactive tabs: one panel per audience, system type or scenario. Each panel has a title, text and points (and an optional real image).',
    schema: { type: 'object', required: ['items'], properties: { ...headProps,
      items: list({ type: 'object', required: ['label', 'title', 'text'], properties: { label: T(30, 2), icon: ICON, title: T(90, 2), text: RICH(400), points: list(RICH(140), 5, 0), image: IMAGE } }, 6, 2) } },
    render: (p, s) => {
      const id = s.id || 'tabs';
      return `<div class="wrap">${head(p)}<div class="lpx-tabs lpx-tabs-${s.variant || 'pills'}" data-lpx-tabs>
<div class="lpx-tablist" role="tablist">${p.items.map((t, i) => `<button type="button" role="tab" id="${esc(id)}-t${i}" aria-controls="${esc(id)}-p${i}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${t.icon ? icon(t.icon) : ''}<span>${esc(t.label)}</span></button>`).join('')}<span class="lpx-tab-ink" aria-hidden="true"></span></div>
<div class="lpx-panels">${p.items.map((t, i) => `<div role="tabpanel" id="${esc(id)}-p${i}" aria-labelledby="${esc(id)}-t${i}" class="lpx-panel${i === 0 ? ' is-on' : ''}"><div><h3>${esc(t.title)}</h3><p>${inline(t.text)}</p>${pointsList(t.points)}</div>${t.image ? `<div class="lpx-panel-media">${img(t.image)}</div>` : ''}</div>`).join('')}</div></div></div>`;
    },
  });
  def({
    type: 'qualifier', category: 'conversion', variants: ['quiz'],
    description: 'Interactive self-check (2 to 5 questions). Each option carries points; the highest outcome whose min is reached is shown with its CTA. Works as a lead qualifier ("Are you in scope?"). Outcomes are your own honest copy, never a promise.',
    schema: { type: 'object', required: ['questions', 'outcomes'], properties: { ...headProps,
      questions: list({ type: 'object', required: ['q', 'options'], properties: { q: T(160, 4), help: T(200, 2), options: list({ type: 'object', required: ['label', 'points'], properties: { label: T(80, 1), points: { type: 'integer', minimum: -10, maximum: 10 }, prefill: PREFILL } }, 5, 2) } }, 5, 2),
      outcomes: list({ type: 'object', required: ['min', 'title', 'text'], properties: { min: { type: 'integer', minimum: -50, maximum: 50 }, title: T(100, 2), text: RICH(400), cta: CTA } }, 4, 2),
      start_label: T(40, 2), restart_label: T(40, 2) } },
    render: (p, s, ctx) => {
      const L = ctx.lang === 'en';
      const outs = [...p.outcomes].sort((a, b) => b.min - a.min);
      return `<div class="wrap lp-narrow"><div class="lpx-quiz" data-lpx-quiz>${head(p)}
<div class="lpx-quiz-bar" aria-hidden="true"><span></span></div>
<ol class="lpx-quiz-qs">${p.questions.map((q, i) => `<li class="lpx-q${i === 0 ? ' is-on' : ''}" data-q="${i}"><fieldset><legend><span class="lpx-q-n mono">${String(i + 1).padStart(2, '0')} / ${String(p.questions.length).padStart(2, '0')}</span>${esc(q.q)}</legend>${q.help ? `<p class="lpx-q-h">${esc(q.help)}</p>` : ''}<div class="lpx-opts">${q.options.map((o, j) => `<label class="lpx-opt"><input type="radio" name="${esc(s.id)}-q${i}" value="${o.points}"${o.prefill ? ` data-prefill="${esc(JSON.stringify(o.prefill))}"` : ''}><span>${esc(o.label)}</span>${icon('arrow', 'lp-ic lp-ic-arrow')}</label>`).join('')}</div></fieldset></li>`).join('')}</ol>
<div class="lpx-outs" aria-live="polite">${outs.map(o => `<div class="lpx-out" data-min="${o.min}" hidden><p class="lpx-out-k mono">${L ? 'Your result' : 'نتيجتك'}</p><h3>${esc(o.title)}</h3><p>${inline(o.text)}</p>${o.cta ? buttons([o.cta], ctx) : ''}<button type="button" class="lpx-restart" data-lpx-restart>${esc(p.restart_label || (L ? 'Start again' : 'أعد الاختبار'))}</button></div>`).join('')}</div>
</div></div>`;
    },
  });
  def({
    type: 'path_picker', category: 'conversion', variants: ['cards'],
    description: 'Ask the visitor where they stand (2 or 3 choices) right after the hero. Each choice hides the sections meant for the other paths (hide: section ids) and can prefill the page form (prefill: {field: value}). Without JS or before a choice every section stays visible (owner 6.70).',
    schema: { type: 'object', required: ['heading', 'options'], properties: { ...headProps,
      options: list({ type: 'object', required: ['label'], properties: { label: T(50, 2), text: T(120, 2), icon: ICON,
        hide: list({ type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,59}$' }, 12, 0), prefill: PREFILL, note: T(140, 2, { description: 'Shown after the choice, e.g. what the next video covers.' }) } }, 3, 2) } },
    render: (p) => `<div class="wrap lp-narrow"><div class="lpx-path" data-lpx-path>${head(p)}
<div class="lpx-path-opts">${p.options.map(o => `<button type="button" class="lpx-path-o" aria-pressed="false" data-hide="${esc((o.hide || []).join(' '))}"${o.prefill ? ` data-prefill="${esc(JSON.stringify(o.prefill))}"` : ''}${o.note ? ` data-note="${esc(o.note)}"` : ''}>${o.icon ? `<span class="lpx-path-ic">${icon(o.icon)}</span>` : ''}<span class="lpx-path-t"><b>${esc(o.label)}</b>${o.text ? `<small>${esc(o.text)}</small>` : ''}</span>${icon('arrow', 'lp-ic lpx-path-go')}</button>`).join('')}</div>
<p class="lpx-path-note" data-path-note hidden></p></div></div>`,
  });

  // Interactive code simulation (owner 6.101): the sector-page pattern inside the landing
  // platform. Scenes cycle like nx-sim.js data-cycle: a rail of stages, a live screen mock
  // (typed fields, sequential check rows, count-up metrics, streamed log, notification toast).
  // Server-rendered and readable without JS; landing.js adds the state machine. Illustrative
  // copy only: never present scene data as real customer data or results.
  const simScene = { type: 'object', required: ['label', 'title', 'text'], properties: {
    label: T(40, 2), title: T(90, 2), text: RICH(320),
    screen_title: T(60, 2),
    fields: list({ type: 'object', required: ['label', 'value'], properties: { label: T(50, 1), value: T(60, 1) } }, 4, 0),
    rows: list({ type: 'object', required: ['label'], properties: { label: T(90, 2), state: { type: 'string', enum: ['done', 'live', 'wait'] } } }, 6, 0),
    metrics: list({ type: 'object', required: ['label', 'value'], properties: { label: T(50, 1), value: { type: 'number', minimum: 0, maximum: 100000000 }, suffix: T(12, 0), decimals: { type: 'integer', minimum: 0, maximum: 2 } } }, 4, 0),
    log: list(T(110, 2), 6, 0),
    toast: { type: 'object', required: ['title', 'text'], properties: { title: T(60, 2), text: T(120, 2) } } } };
  def({
    type: 'simulation', category: 'persuasion', variants: ['stage', 'light_console'],
    description: 'Interactive code animation like the sector pages (variant light_console = light modern platform console inside the section, distinct from the dark stage): scenes cycle automatically and by tap, each showing a realistic live screen (typed fields, check rows lighting in sequence, count-up metrics, streamed event log, notification). Use to simulate how a system actually works: government verification, customer journey, automation, dashboard. Scene data is illustrative, never real customer data or results.',
    schema: { type: 'object', required: ['scenes'], properties: { ...headProps, note: T(140, 2), scenes: list(simScene, 5, 2) } },
    render: (p, s, ctx) => {
      const en = ctx.lang === 'en';
      const rail = p.scenes.map((sc, i) => `<button type="button" class="lpx-sim2-dot${i === 0 ? ' is-on' : ''}" data-go="${i}" aria-pressed="${i === 0}"><span class="lpx-sim2-n mono">${String(i + 1).padStart(2, '0')}</span><b>${esc(sc.label)}</b></button>`).join('');
      const scenes = p.scenes.map((sc, i) => `<div class="lpx-sim2-sc${i === 0 ? ' is-on' : ''}" data-st="${i}"${i ? ' hidden' : ''}>
<div class="lpx-sim2-copy"><h3>${esc(sc.title)}</h3><p>${inline(sc.text)}</p>${sc.rows && sc.rows.length ? `<ul class="lpx-sim2-rows">${sc.rows.map(r => `<li data-row data-state="${r.state || 'done'}"><i aria-hidden="true"></i><span>${esc(r.label)}</span></li>`).join('')}</ul>` : ''}</div>
<div class="lpx-sim2-screen" role="img" aria-label="${esc(sc.screen_title || sc.title)}">
<div class="lpx-sim2-bar"><span></span><span></span><span></span><b>${esc(sc.screen_title || '')}</b><em class="lpx-sim2-live"><i></i>${en ? 'Live' : 'مباشر'}</em></div>
${sc.fields && sc.fields.length ? `<div class="lpx-sim2-fields">${sc.fields.map(f => `<div class="lpx-sim2-fld"><small>${esc(f.label)}</small><b data-type="${esc(f.value)}">${esc(f.value)}</b></div>`).join('')}</div>` : ''}
${sc.metrics && sc.metrics.length ? `<div class="lpx-sim2-mets">${sc.metrics.map(m => `<div><small>${esc(m.label)}</small><b class="mono" data-count="${m.value}" data-dec="${m.decimals || 0}" data-suf="${esc(m.suffix || '')}">${m.value}${esc(m.suffix || '')}</b><span class="lpx-sim2-bar2"><i style="--p:${Math.min(100, Math.max(12, m.value % 100))}%"></i></span></div>`).join('')}</div>` : ''}
${sc.log && sc.log.length ? `<div class="lpx-sim2-log" data-log="${esc(JSON.stringify(sc.log))}" aria-hidden="true"></div>` : ''}
${sc.toast ? `<div class="lpx-sim2-toast" data-toast>${icon('check')}<span><b>${esc(sc.toast.title)}</b><small>${esc(sc.toast.text)}</small></span></div>` : ''}
</div></div>`).join('');
      return `<div class="wrap">${head(p)}<div class="lpx-sim2${s.variant === 'light_console' ? ' lpx-sim2-light' : ''}" data-lpx-sim2><div class="lpx-sim2-rail" role="group" aria-label="${en ? 'Simulation stages' : 'مراحل المحاكاة'}">${rail}</div><div class="lpx-sim2-stage">${scenes}</div>${p.note ? `<p class="lpx-sim2-note">${esc(p.note)}</p>` : ''}</div></div>`;
    },
  });
  def({
    type: 'macbook_scroll', category: 'persuasion', variants: ['stack'],
    description: 'MacBook Scroll tour (owner 6.166): one section holding 1 to 6 laptops stacked vertically; each lid opens and the laptop grows as the visitor scrolls, with a real product screenshot inside the screen frame. Use for a dashboard/product tour instead of three separate product_showcase sections (saves section slots). Screenshots must be real product screens; illustrative data must be labelled in the caption or text. Without JS or with reduced motion each laptop renders open and static.',
    schema: { type: 'object', required: ['items'], properties: { ...headProps, cta: CTA,
      items: list({ type: 'object', required: ['title', 'image'], properties: {
        eyebrow: T(60), title: T(90, 2), text: RICH(320), image: IMAGE,
        points: list(T(120, 2), 4, 0), cta: CTA } }, 6, 1) } },
    render: (p, s, ctx) => `<div class="wrap">${head(p)}<div class="lpx-macs">${p.items.map((it, i) => macItem(it, i, ctx)).join('')}</div>${p.cta ? buttons([p.cta], ctx) : ''}</div>`,
  });
  def({
    type: 'stories', category: 'persuasion', variants: ['rings'],
    description: 'Story circles (owner 6.73): round thumbnails with an animated ring like a new story; a tap opens a full-screen 9:16 story player with progress bars, tap or swipe to move, a sound switch and a CTA that can prefill the page form. Use short vertical videos (about 20 to 30 s) that show one thing each, e.g. a sector demo. Label illustrative content as such (note).',
    schema: { type: 'object', required: ['items'], properties: { ...headProps,
      note: T(140, 2, { description: 'Small line under the circles, e.g. "نماذج توضيحية".' }),
      items: list({ type: 'object', required: ['label', 'video', 'cta'], properties: {
        label: T(24, 2), title: T(80, 2, { description: 'Shown at the top of the story.' }), video: VIDEO,
        thumb: T(500, 1, { format: 'media', description: 'Square image for the circle (R2). Defaults to the video poster.' }), cta: CTA, prefill: PREFILL } }, 10, 2) } },
    render: (p, s, ctx) => {
      const en = ctx.lang === 'en';
      const items = p.items.map((it, i) => `<button type="button" class="lpx-st" data-i="${i}" data-src="${esc(it.video.src)}"${it.video.poster ? ` data-poster="${esc(it.video.poster)}"` : ''} data-title="${esc(it.title || it.label)}" data-label="${esc(it.label)}" data-href="${esc(ctaHref(it.cta, ctx) || '#')}" data-cta="${esc(it.cta.label)}"${it.prefill ? ` data-prefill="${esc(JSON.stringify(it.prefill))}"` : ''} aria-label="${esc((en ? 'Watch: ' : 'شاهد: ') + (it.title || it.label))}"><span class="lpx-st-ring"><span class="lpx-st-img">${it.thumb || it.video.poster ? `<img src="${esc(it.thumb || it.video.poster)}" alt="" loading="lazy" decoding="async">` : ''}</span></span><span class="lpx-st-l">${esc(it.label)}</span></button>`).join('');
      return `<div class="wrap">${head(p)}<div class="lpx-stories" data-lpx-stories data-close="${en ? 'Close' : 'إغلاق'}" data-sound="${en ? 'Sound' : 'الصوت'}"><div class="lpx-st-row">${items}</div>${p.note ? `<p class="lpx-st-note">${esc(p.note)}</p>` : ''}</div></div>`;
    },
  });
}

module.exports = { register, stage, headline, qrPattern, FLOW, macFrame, macItem, countText };
