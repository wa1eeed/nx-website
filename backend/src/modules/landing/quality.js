'use strict';
/* Landing Page Quality Gate (Spec §25).
 * Two separate parts, as the spec requires:
 *   1. programmatic checks — computed here, deterministic. "blocking" issues stop
 *      publishing regardless of any score.
 *   2. editorial review — the 100-point score an AI (or a human) submits through
 *      submit_quality_review / the admin. Stored per exact document hash. */
const { validateDoc } = require('./doc');
const { REGISTRY } = require('./components/library');
const { renderPage } = require('./render');
const { FORMATS } = require('../../core/schema');

const CATEGORIES = { offer: 15, hook: 10, audience: 10, content: 15, design: 10, cta: 15, trust: 10, seo: 10, performance: 5 };
const GENERIC_CTA = /^(contact( us)?|click here|submit|send|learn more|read more|تواصل معنا|اتصل بنا|اضغط هنا|إرسال|ارسال|اعرف المزيد|المزيد)$/i;
const URGENCY = /(لفترة محدودة|ينتهي|آخر فرصة|عرض محدود|الأماكن محدودة|limited time|\bends (soon|on)\b|last chance|only \d+ (left|spots)|\bhurry\b)/i;

function collectCtas(doc) {
  const out = [];
  const walk = (v, where) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${where}[${i}]`));
    if (typeof v.label === 'string' && typeof v.action === 'string') out.push({ cta: v, where });
    for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  };
  (doc.sections || []).forEach(s => walk(s.props, `section ${s.id}`));
  return out;
}
const textOf = (doc) => JSON.stringify(doc.sections || []);

/**
 * @param page   landing_pages row (settings)
 * @param doc    working document
 * @param ctx    { knowledgeAll: Map(key→entry incl. non-approved), contact, siteUrl,
 *                 publishedSlugs: Set, otherKeywords: Map(keyword→slug) }
 */
function programmaticChecks(page, doc, ctx) {
  const blocking = [];
  const warnings = [];
  const passed = [];
  const check = (id, ok, msg, level = 'blocking') => {
    if (ok) passed.push(id);
    else (level === 'blocking' ? blocking : warnings).push({ id, message: msg });
  };

  const schemaErrors = validateDoc(doc);
  check('schema', schemaErrors.length === 0, `Document does not match the component schemas: ${schemaErrors.slice(0, 8).join('; ')}`);
  const sections = doc.sections || [];
  const ids = new Set(sections.map(s => s.id));
  const heroes = sections.filter(s => s.type === 'hero');
  check('single_h1', heroes.length === 1, heroes.length ? 'Exactly one hero (the only H1) is allowed.' : 'A hero section (H1 + value proposition + primary CTA) is required.');
  check('hero_first', !heroes.length || sections.findIndex(s => s.type === 'hero') <= 1, 'The hero must open the page (an announcement bar may precede it).', 'warning');

  const goal = (doc.conversion && doc.conversion.primary_goal) || (doc.strategy && doc.strategy.primary_conversion_goal);
  check('conversion_goal', !!goal, 'Missing primary conversion goal (conversion.primary_goal).');
  const st = doc.strategy || {};
  const missing = ['objective', 'awareness_level', 'primary_conversion_goal'].filter(k => !st[k]);
  if (!st.icp && !st.persona) missing.push('icp or persona');
  check('strategy', missing.length === 0, `Campaign strategy incomplete (Spec §09): missing ${missing.join(', ')}.`);
  check('strategy_depth', ['pain_points', 'objections', 'value_proposition', 'traffic_source', 'copy_framework'].every(k => st[k] && (!Array.isArray(st[k]) || st[k].length)),
    'Strategy lacks pain points, objections, value proposition, traffic source or copy framework.', 'warning');

  // CTAs
  const ctas = collectCtas(doc);
  const contact = ctx.contact || {};
  check('has_cta', ctas.length > 0, 'The page has no call to action.');
  for (const { cta, where } of ctas) {
    let ok = true; let why = '';
    if (cta.action === 'whatsapp' && !contact.whatsapp) { ok = false; why = 'no approved WhatsApp number in settings (hub_contact.whatsapp)'; }
    if (cta.action === 'email' && !contact.email) { ok = false; why = 'no approved email in settings'; }
    if (cta.action === 'phone' && !contact.phone) { ok = false; why = 'no approved phone in settings'; }
    if ((cta.action === 'anchor' || cta.action === 'form') && !ids.has(String(cta.href || '').replace(/^#/, ''))) { ok = false; why = `target section "${cta.href}" does not exist`; }
    if (cta.action === 'form') {
      const target = sections.find(s => s.id === String(cta.href || '').replace(/^#/, ''));
      if (target && target.type !== 'lead_form') { ok = false; why = 'form CTA must point to a lead_form section'; }
    }
    if (cta.action === 'link') {
      if (!cta.href || !FORMATS.link(cta.href)) { ok = false; why = 'invalid link'; }
      const m = /^\/landing\/([a-z0-9-]+)\/?$/.exec(cta.href || '');
      if (m && m[1] !== page.slug && !(ctx.publishedSlugs || new Set()).has(m[1])) { ok = false; why = `links to unpublished landing page /landing/${m[1]}/`; }
    }
    check(`cta:${where}`, ok, `Broken CTA at ${where} ("${cta.label}"): ${why}.`);
    check(`cta_copy:${where}`, !GENERIC_CTA.test(String(cta.label).trim()), `Generic CTA label "${cta.label}" at ${where}; use specific, contextual copy (Spec §12).`, 'warning');
  }
  const sticky = doc.design && doc.design.sticky_mobile_cta;
  if (sticky && sticky.action === 'whatsapp') check('sticky_cta', !!contact.whatsapp, 'Sticky WhatsApp CTA has no approved number.');
  if (sticky && (sticky.action === 'anchor' || sticky.action === 'form')) check('sticky_cta', ids.has(String(sticky.href || '').replace(/^#/, '')), 'Sticky CTA target section does not exist.');

  // Path picker (owner 6.70): every hidden section must exist, and no choice may hide the form or the hero
  for (const s of sections.filter(x => x.type === 'path_picker')) {
    for (const o of (s.props && s.props.options) || []) {
      const bad = (o.hide || []).filter(id => !ids.has(id));
      check(`path:${s.id}:${o.label}`, !bad.length, `Path choice "${o.label}" hides sections that do not exist: ${bad.join(', ')}.`);
      const vital = (o.hide || []).filter(id => { const t = sections.find(x => x.id === id); return t && (t.type === 'lead_form' || t.type === 'hero' || t.id === s.id); });
      check(`path_vital:${s.id}:${o.label}`, !vital.length, `Path choice "${o.label}" must not hide the hero, the form or itself: ${vital.join(', ')}.`);
    }
  }
  // Forms (Spec §45): every lead_form must point to an active form in the same language
  for (const s of sections.filter(x => x.type === 'lead_form')) {
    const f = ctx.forms && ctx.forms.get(s.props && s.props.form_key);
    check(`form:${s.id}`, !!f && f.status === 'active', `Section "${s.id}" uses form "${s.props && s.props.form_key}", which does not exist or is archived (create it with create_form).`);
    if (f && f.lang !== page.lang) check(`form_lang:${s.id}`, false, `Form "${f.key}" is in ${f.lang} but the page is ${page.lang}.`, 'warning');
    // NX request form standard from the landing design guide (owner 6.61): base fields, custom fields, settings, privacy note.
    if (f && f.key !== 'site-request') {
      const std = ctx.formStd || require('../guide/identity').DEFAULT_FORM;
      const issues = require('../guide/identity').formIssues(f, std);
      check(`form_standard:${s.id}`, !issues.length, `Form "${f.key}" does not meet the NX request form standard (landing design guide): ${issues.join('; ')}. Fix it with update_form.`);
      if (std.require_privacy_note) check(`form_privacy:${s.id}`, !!(s.props && s.props.privacy_note), `Section "${s.id}" needs a privacy_note with a link to the privacy policy (form standard).`);
    }
  }

  // Claims must come from approved knowledge (Spec §10, §23, §25)
  for (const s of sections) {
    const c = REGISTRY.get(s.type);
    if (!c || !c.claims) continue;
    const refs = (s.props.items || []).map(i => i.source);
    for (const key of refs) {
      const e = ctx.knowledgeAll.get(key);
      const ok = e && e.status === 'approved' && e.kind === c.claims;
      check(`claim:${s.id}:${key}`, ok, `Unsupported claim in ${s.id}: "${key}" is ${!e ? 'not in the knowledge base' : e.kind !== c.claims ? `a ${e.kind}, expected ${c.claims}` : `"${e.status}", not approved`}.`);
    }
  }
  // Prices come only from the live packages in /admin → الأسعار والباقات (owner 6.71)
  for (const s of sections.filter(x => x.type === 'pricing')) {
    const svc = ctx.pricing && ctx.pricing.get(s.props && s.props.service);
    check(`pricing:${s.id}`, !!(svc && (svc.plans || []).length), `Pricing section ${s.id}: service "${s.props && s.props.service}" has no live prices. Prices are set in /admin → الإعدادات → الأسعار والباقات (propose_pricing saves a draft for the owner).`);
  }
  // Real urgency only (Spec §10)
  const needsExpiry = page.page_type === 'limited_time' || sections.some(s => (s.type === 'offer' && s.props.deadline_label) || (s.type === 'announcement_bar' && s.variant === 'offer')) || URGENCY.test(textOf(doc));
  // Owner 6.167: a dated offer on an evergreen page is real urgency when the
  // page carries a countdown to that exact target (with its done state), so
  // the page itself need not expire/unlist when the offer ends.
  const countdownTarget = sections.filter(s => s.type === 'countdown').map(s => Date.parse(s.props && s.props.target)).find(t => Number.isFinite(t));
  check('urgency_real', !needsExpiry || !!page.expires_at || !!countdownTarget, 'Urgency/deadline language requires a real expiry date (page expires_at or a countdown target).');

  // SEO, AEO, GEO & sharing. The owner guide makes these MUST rules, so the
  // publish gate blocks on them instead of warning after the fact (6.148).
  const seo = doc.seo || {};
  const social = doc.social || {};
  const faqItems = sections.filter(s => s.type === 'faq').flatMap(s => (s.props && s.props.items) || []);
  if (page.indexable) {
    check('seo_title', !!seo.title, 'Indexable page needs seo.title.');
    check('seo_description', !!seo.description, 'Indexable page needs seo.description.');
    check('seo_keyword', !!seo.primary_keyword, 'Indexable page needs an SEO strategy (primary keyword) (Spec §14).');
    for (const [id, field, label] of [
      ['seo_secondary_keywords', 'secondary_keywords', 'secondary keywords'],
      ['seo_semantic_keywords', 'semantic_keywords', 'semantic keywords'],
      ['seo_long_tail_keywords', 'long_tail_keywords', 'long-tail keywords'],
      ['seo_related_queries', 'related_queries', 'related queries'],
      ['seo_internal_links', 'internal_links', 'internal links to relevant site pages'],
    ]) check(id, Array.isArray(seo[field]) && seo[field].length > 0, `SEO/AEO/GEO strategy needs ${label} (seo.${field}).`);
    check('seo_search_intent', !!seo.search_intent, 'SEO strategy needs seo.search_intent.');
    check('seo_unique_value', !!seo.unique_value, 'SEO strategy needs seo.unique_value (why this page, not a near-duplicate).');
    check('seo_schema_type', !!seo.schema_type, 'Structured data needs seo.schema_type (Service, SoftwareApplication, Product or WebPage).');
    check('seo_breadcrumb_label', !!seo.breadcrumb_label, 'Breadcrumb structured data needs seo.breadcrumb_label.');
    const t = [...String(seo.title || '')].length;
    if (seo.title) check('seo_title_len', t >= 25 && t <= 65, `Meta title is ${t} characters; aim for about 50–60.`, 'warning');
    const d = [...String(seo.description || '')].length;
    if (seo.description) check('seo_desc_len', d >= 110 && d <= 165, `Meta description is ${d} characters; aim for 140–160.`, 'warning');
    const other = seo.primary_keyword && (ctx.otherKeywords || new Map()).get(seo.primary_keyword.trim().toLowerCase());
    check('cannibalization', !other, `Primary keyword already targeted by /landing/${other}/ (keyword cannibalization).`, 'warning');
    check('orphan', page.visibility === 'public', 'Indexable but unlisted: not linked from the hub (orphan risk). Link it internally or set noindex.', 'warning');
  }
  require('./slug').slugWarnings(page, ctx.slugPeers || []).forEach((w, i) => check(`slug:${i}`, false, w, 'warning'));
  if (page.indexable || page.visibility === 'public') {
    check('summary', !!doc.summary, 'Add an answer-first summary (AEO/GEO): what is offered, to whom, and the value.');
    check('faq', faqItems.length >= 3 && faqItems.every(f => f.q && f.a),
      'AEO/GEO needs a visible FAQ section with at least 3 direct question-and-answer items (also emitted as FAQPage structured data).');
    check('social_og_title', !!social.og_title, 'Social sharing needs social.og_title.');
    check('social_og_description', !!social.og_description, 'Social sharing needs social.og_description.');
    check('social_image', !!social.image, 'No dedicated social share image (social.image). A hub card cover alone is not a share image.');
    check('social_image_alt', !!social.image_alt, 'Social sharing needs social.image_alt.');
    check('social_x_card', social.x_card === 'summary_large_image', 'X sharing needs social.x_card = summary_large_image.');
    if (social.image) {
      check('social_image_format', /\.(jpe?g|png)(\?|$)/i.test(social.image),
        'Social share image must be JPG or PNG; WebP/AVIF/SVG previews are dropped by some social and messaging apps.');
      const media = ctx.mediaByUrl && ctx.mediaByUrl.get(social.image);
      check('social_image_registered', !!media,
        'Social share image is not in the media library, so its real dimensions cannot be verified. Upload/register it through the platform media tools.');
      if (media) {
        check('social_image_dimensions', Number(media.width) === 1200 && Number(media.height) === 630,
          `Social share image must be exactly 1200x630; the registered image is ${media.width || '?'}x${media.height || '?'}.`);
        if (media.bytes != null) {
          check('social_image_bytes', Number(media.bytes) <= 5 * 1024 * 1024,
            'Social share image is over 5 MB; social platforms may drop the preview.');
          check('social_image_light', Number(media.bytes) <= 300 * 1024,
            'Social share image is over 300 KB; messaging apps may drop or delay the thumbnail. Aim for a light JPG.', 'warning');
        }
      }
    }
  }
  if (page.visibility === 'public') check('hub_card', !!(doc.card && doc.card.summary && doc.card.cover && doc.card.cover_alt), 'Hub card needs a cover, cover alt text and summary.');
  check('dashes', !/[—–]/.test(textOf(doc)), 'Text contains em/en dashes; NX style avoids them.', 'warning');
  if (sections.length > 9) check('sticky_mobile', !!sticky, 'Long page without a sticky mobile CTA.', 'warning');
  const aw = st.awareness_level;
  if (aw === 'most_aware') check('length_fit', sections.length <= 7, 'Most-aware visitors need a short page focused on the offer and CTA.', 'warning');
  if (aw === 'unaware' || aw === 'problem_aware') check('length_fit', sections.some(s => ['pain_points', 'problem_solution', 'before_after'].includes(s.type)), 'Low-awareness audience: open with the problem (pain_points / problem_solution).', 'warning');

  // Rendering (critical rendering issues)
  let html = '';
  try {
    html = renderPage({ ...page, updated_at: new Date() }, doc, { siteUrl: ctx.siteUrl, lang: page.lang, knowledge: approvedOnly(ctx.knowledgeAll), pricing: ctx.pricing, contact, translations: [], socialImage: ctx.mediaByUrl && social.image ? ctx.mediaByUrl.get(social.image) : null });
    check('render', true, '');
  } catch (e) { check('render', false, `Rendering failed: ${e.message}`); }
  if (html) {
    check('html_size', html.length < 400000, `HTML is ${Math.round(html.length / 1024)} KB; keep pages light.`);
    const h1 = (html.match(/<h1[\s>]/g) || []).length;
    check('a11y_h1', h1 === 1, `Page renders ${h1} H1 elements; exactly one is required.`);
    check('a11y_img_alt', !/<img(?![^>]*\balt=)[^>]*>/.test(html), 'An image is missing alt text.');
    check('canonical', html.includes(`<link rel="canonical" href="${ctx.siteUrl}/landing/${page.slug}/">`), 'Canonical URL is not the clean main path.');
    if (page.indexable) {
      check('robots_indexable', html.includes('content="index, follow, max-image-preview:large"'), 'Indexable page must render index/follow robots metadata.');
      check('hreflang_self', html.includes(`hreflang="${page.lang}" href="${ctx.siteUrl}/landing/${page.slug}/"`), 'Page must render a self-referencing hreflang alternate.');
      check('jsonld_graph', html.includes('"@type":"Organization"') && html.includes('"@type":"WebPage"') && html.includes('"@type":"BreadcrumbList"'),
        'Structured data must include Organization, WebPage and BreadcrumbList.');
      if (faqItems.length) check('jsonld_faq', html.includes('"@type":"FAQPage"'), 'Visible FAQ must be emitted as FAQPage structured data.');
      if (seo.schema_type && seo.schema_type !== 'WebPage') check('jsonld_entity', html.includes(`"@type":"${seo.schema_type}"`),
        `Structured data must include the declared ${seo.schema_type} entity.`);
    }
    if (social.image) {
      check('og_image_rendered', html.includes(`property="og:image" content="${social.image}"`), 'Rendered page must carry og:image with social.image.');
      check('twitter_image_rendered', html.includes(`name="twitter:image" content="${social.image}"`), 'Rendered page must carry twitter:image with social.image.');
      check('og_image_dimensions_rendered', html.includes('property="og:image:width" content="1200"') && html.includes('property="og:image:height" content="630"'),
        'Rendered page must declare the verified 1200x630 share-image dimensions.');
    }
    check('perf_images', (html.match(/<img/g) || []).length <= 40, 'Too many images for a fast mobile page.', 'warning');
  }
  return { blocking, warnings, passed };
}
function approvedOnly(all) {
  return new Map([...(all || new Map())].filter(([, e]) => e.status === 'approved'));
}

function validateReview(input) {
  const scores = input && input.scores;
  const errs = [];
  if (!scores || typeof scores !== 'object') errs.push('scores object required');
  let total = 0;
  for (const [k, max] of Object.entries(CATEGORIES)) {
    const v = scores && scores[k];
    if (!Number.isInteger(v) || v < 0 || v > max) errs.push(`scores.${k} must be an integer 0..${max}`);
    else total += v;
  }
  if (scores) for (const k of Object.keys(scores)) if (!(k in CATEGORIES)) errs.push(`unknown score ${k}`);
  return { errs, total };
}

module.exports = { programmaticChecks, validateReview, CATEGORIES, approvedOnly, URGENCY };
