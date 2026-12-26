'use strict';
/* The landing page document: structured content + design + strategy (Spec §06, §09, §14, §16).
 * Stored as JSONB (landing_pages.doc). Validated strictly; unknown keys are rejected. */
const { validate, FORMATS } = require('../../core/schema');
const { REGISTRY } = require('./components/library');
const { T, GOALS } = require('./components/shared');

const PAGE_TYPES = ['product', 'saas', 'service', 'direct_sales', 'promotional_offer', 'lead_generation',
  'industry', 'paid_ads', 'product_launch', 'demo_booking', 'consultation_booking', 'comparison',
  'partnership', 'waitlist', 'event_webinar', 'limited_time'];
const FUNNEL_PURPOSES = ['attention', 'relevance', 'problem_recognition', 'interest', 'desire',
  'value_demonstration', 'trust_building', 'objection_handling', 'decision', 'conversion'];
const ART_DIRECTIONS = ['enterprise_corporate', 'premium_saas', 'minimalist_technology', 'modern_editorial',
  'product_led', 'bold_promotional', 'industry_professional', 'data_driven', 'cinematic_technology'];
const AWARENESS = ['unaware', 'problem_aware', 'solution_aware', 'product_aware', 'most_aware'];
const FRAMEWORKS = ['AIDA', 'PAS', 'FAB', 'BAB', 'JTBD', 'direct_response', 'outcome_based', 'value_proposition_design', 'storytelling', 'objection_handling', 'customer_centric'];
const TRAFFIC = ['paid_search', 'paid_social', 'organic_search', 'social_organic', 'retargeting', 'email', 'whatsapp', 'direct_outreach', 'affiliate', 'mixed'];

const strArr = (max, n = 12) => ({ type: 'array', maxItems: n, items: T(max, 1) });

const DESIGN = {
  type: 'object', description: 'Visual system for the page, all values are brand tokens (no free CSS).',
  properties: {
    art_direction: { type: 'string', enum: ART_DIRECTIONS },
    color_scheme: { type: 'string', enum: ['light', 'dark', 'brand', 'contrast'], description: 'Overall scheme; sections may override their background.' },
    accent: { type: 'string', enum: ['brand', 'sky', 'gold', 'highlight'] },
    typography: { type: 'string', enum: ['standard', 'editorial', 'technical'], description: 'editorial = larger display type; technical = more mono labels.' },
    density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] },
    corners: { type: 'string', enum: ['soft', 'sharp'] },
    navigation: { type: 'string', enum: ['minimal', 'none'], description: 'minimal = logo + one CTA (recommended for paid traffic); none = logo only.' },
    header_cta: { type: 'object', properties: { label: T(40, 2), href: T(200, 1, { format: 'link' }) } },
    sticky_mobile_cta: { type: 'object', properties: { label: T(40, 2), href: T(200, 1, { description: 'For link: /path or https URL. For anchor/form: the target section id.' }), action: { type: 'string', enum: ['link', 'anchor', 'whatsapp', 'form'] }, message: T(400, 1) } },
    animation: { type: 'string', enum: ['none', 'subtle'] },
  },
};
const SECTION = {
  type: 'object', required: ['id', 'type', 'props'],
  properties: {
    id: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,39}$', description: 'Stable section id (anchor).' },
    type: { type: 'string', enum: [...REGISTRY.keys()] },
    variant: { type: 'string' },
    purpose: { type: 'string', enum: FUNNEL_PURPOSES, description: 'Marketing function of this section in the journey (Spec §11).' },
    props: { type: 'object', additionalProperties: true },
    style: { type: 'object', properties: {
      background: { type: 'string', enum: ['canvas', 'surface', 'ink', 'brand', 'muted'] },
      align: { type: 'string', enum: ['start', 'center'] },
      spacing: { type: 'string', enum: ['sm', 'md', 'lg'] },
      hide_on: { type: 'array', items: { type: 'string', enum: ['mobile', 'desktop'] }, maxItems: 1 },
    } },
  },
};
const STRATEGY = {
  type: 'object', description: 'Campaign strategy prepared BEFORE writing the page (Spec §09).',
  properties: {
    objective: T(400), icp: T(600), persona: T(600), target_industry: T(200),
    pain_points: strArr(200), desired_outcomes: strArr(200),
    awareness_level: { type: 'string', enum: AWARENESS },
    funnel_stage: { type: 'string', enum: ['TOFU', 'MOFU', 'BOFU'] },
    buying_motivation: T(400), objections: strArr(200), search_intent: T(200),
    traffic_source: { type: 'string', enum: TRAFFIC }, competitive_alternatives: strArr(200),
    usp: T(300), value_proposition: T(400), offer_strategy: T(400),
    proof_available: strArr(120, 20), primary_conversion_goal: { type: 'string', enum: GOALS },
    secondary_conversion_goal: { type: 'string', enum: GOALS }, recommended_structure: strArr(80, 20),
    copy_framework: { type: 'string', enum: FRAMEWORKS }, art_direction_notes: T(600),
    open_questions: strArr(300, 20),
  },
};
const SEO = {
  type: 'object',
  properties: {
    title: T(70, 10, { description: 'Meta title, ~50–60 chars, primary keyword first.' }),
    description: T(170, 50, { description: 'Meta description 140–160 chars.' }),
    primary_keyword: T(80), secondary_keywords: strArr(80), semantic_keywords: strArr(80, 20),
    long_tail_keywords: strArr(120), search_intent: { type: 'string', enum: ['commercial', 'transactional', 'informational', 'navigational'] },
    related_queries: strArr(160), internal_links: strArr(200), unique_value: T(400),
    schema_type: { type: 'string', enum: ['Service', 'SoftwareApplication', 'Product', 'WebPage'] },
    breadcrumb_label: T(60),
  },
};
const SOCIAL = {
  type: 'object',
  properties: {
    og_title: T(90, 5), og_description: T(200, 20),
    image: T(500, 1, { format: 'media', description: '1200x630 share image (render via the blog render_image or upload_campaign_media).' }),
    image_alt: T(200, 3), x_card: { type: 'string', enum: ['summary_large_image', 'summary'] },
  },
};
const CARD = {
  type: 'object', description: 'How the page appears as a card in the hub and the affiliate library.',
  properties: { cover: T(500, 1, { format: 'media' }), cover_alt: T(200, 3), summary: T(220, 20), cta_label: T(40, 2, { description: 'Deprecated (owner 6.142): the hub card button is unified as «تفاصيل العرض» / "Offer details"; a stored value is kept but ignored.' }), campaign_type_label: T(40, 2) },
};
const DOC = {
  type: 'object', required: ['sections'],
  properties: {
    summary: T(400, 40, { description: 'Answer-first summary (2–3 sentences) of what is offered, to whom, and the value (AEO).' }),
    sections: { type: 'array', maxItems: 30, items: SECTION },
    design: DESIGN, strategy: STRATEGY, seo: SEO, social: SOCIAL, card: CARD,
    conversion: { type: 'object', properties: { primary_goal: { type: 'string', enum: GOALS }, secondary_goal: { type: 'string', enum: GOALS } } },
    affiliate: { type: 'object', properties: {
      enabled: { type: 'boolean' },
      hide_banner: { type: 'boolean', description: 'Hide the partner-program band the template appends after the lead form (owner 6.177). Absent/false keeps it; affiliate enablement, the offers library and attribution are unaffected. Applies on save for a published page, like the other affiliate fields.' },
      terms: T(800), marketing_notes: T(800), audience: { ...T(300), description: 'Who the offer is for, shown to affiliates on the offer card (defaults to strategy.icp).' },
      share_kit: { type: 'object', description: 'Ready-made posts for affiliates. {link} is replaced by the partner\'s own tracked link (added at the end when missing). Same honesty rules as the page.',
        properties: { whatsapp: T(700, 10), x: T(270, 10), linkedin: T(1300, 10), instagram: T(1300, 10), email_subject: T(120, 4), email_body: T(1500, 10) } },
      assets: { type: 'array', maxItems: 6, description: 'Downloadable creatives for affiliates (covers, stories, short videos) on the R2 media bucket (public URL from get_media_info).',
        items: { type: 'object', required: ['src', 'label'], properties: { src: T(500, 1, { format: 'media' }), label: T(80, 2), kind: { type: 'string', enum: ['image', 'video'] } } } },
      eligible_from: T(40, 1, { format: 'date_time' }), eligible_until: T(40, 1, { format: 'date_time' }) } },
  },
};

// Every CTA-like object ({action, href}) anywhere in the doc: a "link" must be a safe
// /path or https URL; anchor/form targets must be plain section ids.
const CTA_ACTIONS = new Set(['link', 'anchor', 'whatsapp', 'email', 'phone', 'form']);
function checkCtas(node, at, errors) {
  if (Array.isArray(node)) return node.forEach((v, i) => checkCtas(v, `${at}[${i}]`, errors));
  if (!node || typeof node !== 'object') return;
  if (typeof node.action === 'string' && CTA_ACTIONS.has(node.action)) {
    if (node.action === 'link' && !(typeof node.href === 'string' && FORMATS.link(node.href))) errors.push(`${at}.href: link CTA needs a /path or https URL`);
    if ((node.action === 'anchor' || node.action === 'form') && !(typeof node.href === 'string' && /^#?[A-Za-z0-9_-]{1,60}$/.test(node.href))) errors.push(`${at}.href: anchor/form CTA needs a section id`);
  }
  for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object') checkCtas(v, `${at}.${k}`, errors);
}

function validateDoc(doc) {
  const errors = validate(DOC, doc, '$');
  if (errors.length) return errors;
  const ids = new Set();
  (doc.sections || []).forEach((s, i) => {
    const at = `$.sections[${i}]`;
    if (ids.has(s.id)) errors.push(`${at}.id: duplicate id "${s.id}"`);
    ids.add(s.id);
    const c = REGISTRY.get(s.type);
    if (!c) return;
    if (s.variant && !c.variants.includes(s.variant)) errors.push(`${at}.variant: must be one of ${c.variants.join(', ')}`);
    validate(c.schema, s.props, `${at}.props`, errors);
  });
  checkCtas(doc, '$', errors);
  return errors;
}

const emptyDoc = () => ({ sections: [], design: { navigation: 'minimal', animation: 'subtle' }, strategy: {}, seo: {}, social: {}, card: {}, conversion: {}, affiliate: { enabled: true } });

module.exports = { checkCtas, DOC, DESIGN, SECTION, STRATEGY, SEO, SOCIAL, CARD, validateDoc, emptyDoc, PAGE_TYPES, FUNNEL_PURPOSES, ART_DIRECTIONS, AWARENESS, FRAMEWORKS };
