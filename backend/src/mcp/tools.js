'use strict';
/* MCP tools for the NX Campaign Engine (Spec §22). Every tool calls the same
 * module services as the admin API, so permissions, validation, audit and
 * business rules are identical whichever client is used. */
const L = require('../modules/landing/service');
const K = require('../modules/knowledge/service');
const M = require('../modules/media/service');
const STOR = require('../modules/media/storage');
const TR = require('../modules/tracking/service');
const FM = require('../modules/forms/service');
const LD = require('../modules/leads/service');
const NT = require('../modules/notifications/service');
const AF = require('../modules/affiliates/service');
const FN = require('../modules/finance/service');
const AN = require('../modules/analytics/service');
const EX = require('../modules/analytics/explorer');
const CP = require('../modules/campaigns/service');
const CU = require('../modules/customers/service');
const IG = require('../modules/integrations/service');
const SITESET = require('../core/site-settings');
const AFPAGE = require('../modules/affiliates/page');
const SP = require('../modules/site/service');
const SO = require('../modules/site/offers');
const { REGISTRY, COMPONENTS } = require('../modules/landing/components/library');
const { DESIGN, STRATEGY, SEO, SOCIAL, SECTION, PAGE_TYPES, CARD } = require('../modules/landing/doc');
const { requirePerm } = require('../core/actor');
const { HttpError } = require('../lib/http');
const standards = require('./standards');
const GUIDE = require('../modules/guide/service');
const PRICING = require('../modules/pricing/service');
const VF = require('../modules/verify/service');
const CO = require('../modules/company/service');

const REF = { type: ['string', 'integer'], description: 'Landing page id or slug.' };
const VER = { type: 'integer', description: 'Optimistic concurrency: the page version you read. The call fails with version_conflict if someone changed it since.' };
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const t = [];
const tool = (name, permission, description, inputSchema, handler) => t.push({ name, permission, description, inputSchema, handler });

// ---------------- Campaign management ----------------
tool('create_landing_page', 'landing.write',
  'Create a landing page as a DRAFT. AR/EN PAIR RULE: every campaign ships BOTH languages: the Arabic page at /landing/<key>/ and the English pair at /landing/<key>-en/, linked with translation_of. Create both drafts before publishing either; a first publish without the pair is refused (pair_missing) unless pair_override_reason is given. MANDATORY first: get_landing_design_guide (the owner\'s binding design rules; this call is refused until you have read the current version). Then read get_landing_standards and get_marketing_knowledge, and prepare the campaign strategy (Spec §09) before writing. You may pass the whole document (sections, design, strategy, seo, social, card, conversion) in one call. Returns the page with its version.',
  obj({ slug: { type: 'string', description: 'Campaign URL key: 2 to 5 English keywords from the campaign title, lowercase-hyphenated, no years or filler words (e.g. zatca-fatoora-integration). An English translation takes <key>-en; omit slug with translation_of and it is set for you. The key is the campaign name in tracking (utm_campaign).' }, lang: { type: 'string', enum: ['ar', 'en'] },
    page_type: { type: 'string', enum: PAGE_TYPES }, internal_name: { type: 'string' }, service_name: { type: 'string', description: 'Offer/service name shown as the card title in the offers hub and marketer portal, in the page language (e.g. الربط مع الفوترة الإلكترونية وZATCA / ZATCA e-invoicing integration). NOT the hero marketing headline, which stays inside the page hero only. Defaults from the slug when omitted.' }, visibility: { type: 'string', enum: ['public', 'unlisted'] },
    indexable: { type: 'boolean' }, category: { type: 'string', description: 'Category slug (manage_campaign_categories).' }, priority: { type: 'integer' },
    expires_at: { type: 'string', description: 'ISO date; required for real deadlines/limited offers.' }, translation_of: REF,
    doc: { type: 'object', description: 'Page document: { summary, sections[], design, strategy, seo, social, card, conversion, affiliate }. See get_component_schema.' },
    idempotency_key: { type: 'string', description: 'Retry-safe key: the same key returns the first result instead of creating twice.' } },
  ['lang', 'page_type', 'internal_name']),
  async (a, x) => { await GUIDE.assertRead(a); return L.createPage(a, x); });
tool('get_landing_page', 'landing.read', 'Full page: settings, status, version, URLs and the working document.', obj({ page: REF }, ['page']), (a, x) => L.getPage(a, x.page));
tool('list_landing_pages', 'landing.read', 'List pages (summary fields), filterable, paginated with offset/next_offset.',
  obj({ status: { type: 'string', enum: ['draft', 'scheduled', 'published', 'archived', 'expired'] }, lang: { type: 'string', enum: ['ar', 'en'] },
    visibility: { type: 'string', enum: ['public', 'unlisted'] }, featured: { type: 'boolean' }, category: { type: 'string' }, page_type: { type: 'string' },
    limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0 } }), (a, x) => L.listPages(a, x));
tool('search_landing_pages', 'landing.read', 'Full-text search over slugs, names and content. Use it to avoid duplicate pages and keyword cannibalization before creating one.',
  obj({ q: { type: 'string' }, status: { type: 'string' }, lang: { type: 'string' }, limit: { type: 'integer' }, offset: { type: 'integer' } }, ['q']), (a, x) => L.listPages(a, x));
tool('update_landing_page', 'landing.write',
  'Batch-edit a page in ONE call (saves tokens): settings changes plus any number of operations (affiliate.hide_banner=true hides the partner-program band after the lead form without disabling the affiliate offer): add_section {section, after|before|position}, update_section {id, props (merged; replace_props:true to replace), variant, purpose, style, new_id}, remove_section {id}, move_section {id, after|before|position}, reorder_sections {order:[ids]}, set {key: summary|design|strategy|seo|social|card|conversion|affiliate, value (merged; replace:true to replace)}. Atomic: all or nothing. Creates a revision.',
  obj({ page: REF, expected_version: VER, settings: { type: 'object', description: 'slug, internal_name, service_name (card title in offers hub/marketer portal, page language; not the hero headline), page_type, visibility, indexable, priority, category, expires_at, expiry_behavior (unlist_and_notice|redirect|archive), expiry_redirect.' },
    operations: { type: 'array', items: { type: 'object' } }, doc: { type: 'object', description: 'Full replacement of the document (rarely needed).' }, note: { type: 'string' } }, ['page']),
  (a, x) => L.updatePage(a, x.page, x));
tool('duplicate_landing_page', 'landing.write', 'Copy a page into a new draft (optionally as the translation in the other language). Like create_landing_page, it needs a fresh read of get_landing_design_guide.',
  obj({ page: REF, slug: { type: 'string' }, internal_name: { type: 'string' }, lang: { type: 'string', enum: ['ar', 'en'] } }, ['page', 'slug']), async (a, x) => { await GUIDE.assertRead(a); return L.duplicatePage(a, x.page, x); });
tool('preview_landing_page', 'landing.read', 'Create a private, unguessable, noindex preview link of the current working copy (default 7 days).',
  obj({ page: REF, hours: { type: 'integer', minimum: 1, maximum: 720 } }, ['page']), (a, x) => L.createPreviewLink(a, x.page, x));
tool('validate_landing_page', 'landing.read', 'Run the Quality Gate: programmatic checks (blocking issues + warnings) and the latest editorial review for this exact version. Returns the full quality report and publishing readiness.',
  obj({ page: REF }, ['page']), (a, x) => L.validatePage(a, x.page));
tool('submit_quality_review', 'landing.write',
  'Submit your editorial 100-point evaluation of the CURRENT version (Spec §25): scores {offer 0-15, hook 0-10, audience 0-10, content 0-15, design 0-10, cta 0-15, trust 0-10, seo 0-10, performance 0-5}, critical_issues[], improvements[], recommended_changes[]. Be strict and honest; target is 85+. Any edit invalidates the review.',
  obj({ page: REF, scores: { type: 'object' }, critical_issues: { type: 'array', items: { type: 'string' } }, improvements: { type: 'array', items: { type: 'string' } }, recommended_changes: { type: 'array', items: { type: 'string' } } }, ['page', 'scores']),
  (a, x) => L.submitQualityReview(a, x.page, x));
tool('create_landing_pair_draft', 'landing.write', 'Create the missing other-language pair of a page as a linked DRAFT scaffold (same structure and metadata, language flipped, pair slug <key> / <key>-en, title marked as needing translation). Translate and review it, then publish it like any page. Refused when the pair already exists.',
  obj({ page: REF }, ['page']), (a, x) => L.createPairDraft(a, x.page));
tool('publish_landing_page', 'landing.publish', 'Publish now (needs landing.publish). Blocked by any critical quality issue; needs an editorial review of this version; below the 85 target requires override_reason. AR/EN PAIR RULE: a first publish is refused (pair_missing) when the other-language pair does not exist yet, at least as a draft; create it first (create_landing_page with translation_of, or create_landing_pair_draft), or pass pair_override_reason for an intentional single-language page (recorded in the audit log). Republishing a page that was live before only returns a pair_warning. Returns the live URL.',
  obj({ page: REF, override_reason: { type: 'string' }, pair_override_reason: { type: 'string', description: 'Only for an intentional single-language first publish; recorded in the audit log.' } }, ['page']),
  (a, x) => L.publishPage(a, x.page, { override_reason: x.override_reason, pair_override_reason: x.pair_override_reason }));
tool('schedule_landing_page', 'landing.publish', 'Schedule this version to go live at publish_at (ISO). Same quality gate and AR/EN pair rule as publishing: a first schedule without the other-language pair needs pair_override_reason.',
  obj({ page: REF, publish_at: { type: 'string' }, override_reason: { type: 'string' }, pair_override_reason: { type: 'string' } }, ['page', 'publish_at']), (a, x) => L.publishPage(a, x.page, x));
tool('unpublish_landing_page', 'landing.publish', 'Take a live page offline (back to draft). History, leads and analytics are kept.', obj({ page: REF, reason: { type: 'string' } }, ['page']), (a, x) => L.unpublishPage(a, x.page, x));
tool('archive_landing_page', 'landing.publish', 'Archive a page (offline, read-only). Ask the owner for an internal alternative URL (redirect_to): the old URL then answers 301 to it, keeping search value; without one it answers 410.', obj({ page: REF, reason: { type: 'string' }, redirect_to: { type: 'string', description: 'Internal alternative path, e.g. /landing/ or /ar/solutions/commerce/. Omit for 410.' } }, ['page']), (a, x) => L.archivePage(a, x.page, x));
tool('restore_landing_page', 'landing.publish', 'Restore an archived page to draft.', obj({ page: REF }, ['page']), (a, x) => L.restorePage(a, x.page, x));
tool('delete_landing_page', 'landing.publish', 'PERMANENTLY delete a landing page and all its revisions. Owner-only (super_admin): the service refuses other actors. Requires confirm_slug typed exactly as the page slug and a recorded reason. A published/scheduled page must be unpublished or archived first. Leads/requests/tracking history is kept unlinked; media files become orphans. Irreversible: only on the owner explicit instruction naming the page.',
  obj({ page: REF, confirm_slug: { type: 'string' }, reason: { type: 'string' }, redirect_to: { type: 'string', description: 'Internal alternative path for a 301 after deletion, e.g. /landing/. Omit for 410. The redirect survives the deletion.' } }, ['page', 'confirm_slug', 'reason']), (a, x) => L.deletePage(a, x.page, x));
tool('list_site_offers', 'landing.read', 'Site pages (solutions/sectors/services) selected as offer cards in the offers hub and marketer portal, with card fields, commission rate and hub/portal toggles. The site page itself is separate from its offer card.', obj({}), async (a) => { const r = await SO.listAdmin(a); return { offers: r.offers }; });
tool('remove_site_offer', 'hub.manage', 'Remove one site-page offer card from the offers hub and marketer portal. The site page itself stays live untouched; its active commission rule is archived and attribution/referral history is kept unlinked. Only on the owner explicit instruction naming the offer.', obj({ id: { type: 'integer', description: 'Site offer id from list_site_offers.' } }, ['id']), (a, x) => SO.remove(a, x.id));
tool('save_site_offer', 'hub.manage', 'Create or update the offer card for one site catalog page (solutions/sectors/services), creating its ar/en pair row when missing; syncs its commission rule. Only on the owner explicit instruction naming the offer.', obj({ path: { type: 'string', description: 'Catalog page path, e.g. /ar/services/agent-ready/.' }, service_name: { type: 'string' }, summary: { type: 'string' }, image_url: { type: 'string' }, commission_rate: { type: 'number' }, show_in_hub: { type: 'boolean' }, show_in_portal: { type: 'boolean' }, sort_order: { type: 'integer' } }, ['path']), (a, x) => SO.save(a, x));
tool('rollback_landing_page', 'landing.write', 'Restore the content of an earlier revision into the working copy (new revision). publish:true also republishes it (needs landing.publish and passes the gate). Leads and analytics are unaffected.',
  obj({ page: REF, rev_no: { type: 'integer' }, publish: { type: 'boolean' }, override_reason: { type: 'string' }, pair_override_reason: { type: 'string' } }, ['page', 'rev_no']), (a, x) => L.rollbackPage(a, x.page, x));
tool('get_landing_page_revisions', 'landing.read', 'Revision history (newest first).', obj({ page: REF, limit: { type: 'integer' } }, ['page']), (a, x) => L.listRevisions(a, x.page, x));

// ---------------- Content & design ----------------
tool('list_landing_components', 'landing.read', 'The component library: type, category (attention, persuasion, trust, conversion, content), variants and when to use each. Use only what serves the journey.',
  obj({}), () => ({ components: COMPONENTS.map(c => ({ type: c.type, category: c.category, variants: c.variants, description: c.description, proof_from_knowledge_kind: c.claims || null })) }));
tool('get_component_schema', 'landing.read', 'JSON schema of a component\'s props, or of a page-level block: section | design | strategy | seo | social | card.',
  obj({ type: { type: 'string' } }, ['type']), (a, x) => {
    const blocks = { section: SECTION, design: DESIGN, strategy: STRATEGY, seo: SEO, social: SOCIAL, card: CARD };
    if (blocks[x.type]) return { type: x.type, schema: blocks[x.type] };
    const c = REGISTRY.get(x.type);
    if (!c) throw new HttpError(404, `unknown component ${x.type}`, 'not_found');
    return { type: c.type, variants: c.variants, description: c.description, props_schema: c.schema };
  });
const opTool = (name, desc, schema, build, before) => tool(name, 'landing.write', desc, obj({ page: REF, expected_version: VER, ...schema.properties }, ['page', ...(schema.required || [])]),
  async (a, x) => { if (before) await before(a, x); return L.updatePage(a, x.page, { expected_version: x.expected_version, operations: build(x) }); });
opTool('add_landing_section', 'Add one section ({id, type, variant, purpose, props, style}) after/before a section id or at a position.',
  { properties: { section: { type: 'object' }, after: { type: 'string' }, before: { type: 'string' }, position: { type: 'integer' } }, required: ['section'] },
  (x) => [{ op: 'add_section', section: x.section, after: x.after, before: x.before, position: x.position }]);
opTool('update_landing_section', 'Update one section: props (merged unless replace_props), variant, purpose, style.',
  { properties: { id: { type: 'string' }, props: { type: 'object' }, replace_props: { type: 'boolean' }, variant: { type: 'string' }, purpose: { type: 'string' }, style: { type: 'object' } }, required: ['id'] },
  (x) => [{ op: 'update_section', id: x.id, props: x.props, replace_props: x.replace_props, variant: x.variant, purpose: x.purpose, style: x.style }]);
opTool('reorder_landing_sections', 'Set the full section order.', { properties: { order: { type: 'array', items: { type: 'string' } } }, required: ['order'] }, (x) => [{ op: 'reorder_sections', order: x.order }]);
opTool('remove_landing_section', 'Remove a section.', { properties: { id: { type: 'string' } }, required: ['id'] }, (x) => [{ op: 'remove_section', id: x.id }]);
const setTool = (name, key, desc) => opTool(name, desc, { properties: { value: { type: 'object' }, replace: { type: 'boolean' } }, required: ['value'] }, (x) => [{ op: 'set', key, value: x.value, replace: x.replace }]);
setTool('update_landing_design', 'design', 'Update the design block (art_direction, color_scheme, accent, typography, density, corners, navigation, header_cta, sticky_mobile_cta, animation). Merged unless replace.');
setTool('update_campaign_strategy', 'strategy', 'Update the campaign strategy (Spec §09 fields).');
setTool('update_landing_seo', 'seo', 'Update SEO: title, description, keywords, intent, schema_type, breadcrumb_label.');
setTool('update_social_sharing_metadata', 'social', 'Update Open Graph / X card: og_title, og_description, image (1200x630 on the R2 media bucket (public URL from get_media_info)), image_alt, x_card.');
tool('upload_campaign_media', 'media.write',
  'Register a file in the media library by URL (images need alt text). Use it after a get_media_upload_url PUT, or for a file already on the bucket or a site /assets/ path. Links on an old address (https://media.nx.sa) are stored on the current public URL. To put a new file on R2 use upload_media_base64, import_media_from_url or get_media_upload_url (they register the file themselves, except the signed link).',
  obj({ url: { type: 'string' }, kind: { type: 'string', enum: ['image', 'video', 'document'] }, alt_ar: { type: 'string' }, alt_en: { type: 'string' }, width: { type: 'integer' }, height: { type: 'integer' }, page: REF }, ['url', 'kind']),
  (a, x) => M.register(a, x, 'mcp'));
const MEDIA_META = { filename: { type: 'string', description: 'Original name, e.g. booking-hero-ar.mp4; becomes part of the stored name.' }, folder: { type: 'string', description: 'Optional subfolder under hub/, e.g. landing/booking or site/home.' },
  alt_ar: { type: 'string' }, alt_en: { type: 'string' }, width: { type: 'integer' }, height: { type: 'integer' }, page: REF };
tool('get_media_info', 'media.write', 'Where Hub files are stored: R2 bucket, public address (the same r2.dev URL the blog uses), folder, whether storage is ready, size limits and accepted types. Never returns keys.',
  obj({}), (a) => STOR.status(a));
tool('upload_media_base64', 'media.write', 'Store a small file (up to 4 MB: image, SVG, PDF, short video) on R2 under <public URL>/hub/... and add it to the media library. data is base64 or a data: URL. Images need alt text. Use get_media_upload_url for larger files.',
  obj({ data: { type: 'string' }, content_type: { type: 'string', description: 'image/png, image/jpeg, image/webp, image/avif, image/svg+xml, image/gif, video/mp4, video/webm or application/pdf. Taken from the data URL or file name when omitted.' }, ...MEDIA_META }, ['data', 'filename']),
  (a, x) => STOR.uploadBase64(a, x));
tool('import_media_from_url', 'media.write', 'Copy a public https file (up to 25 MB), or a site path such as /assets/video/x.mp4, onto R2 under <public URL>/hub/... and add it to the media library. Returns the new URL to use in pages.',
  obj({ url: { type: 'string' }, content_type: { type: 'string' }, ...MEDIA_META }, ['url']),
  (a, x) => STOR.importFromUrl(a, x));
tool('get_media_upload_url', 'media.write', 'One-time signed link (15 minutes) to PUT a large file (up to 100 MB, e.g. MP4 or PDF) straight to R2. Then call upload_campaign_media with the returned public_url to add it to the library. The upload host is <account>.r2.cloudflarestorage.com.',
  obj({ filename: { type: 'string' }, content_type: { type: 'string' }, bytes: { type: 'integer', description: 'File size in bytes (optional check).' }, folder: { type: 'string' } }, ['filename']),
  (a, x) => STOR.signedUpload(a, x));
tool('list_campaign_media', 'landing.read', 'List registered campaign media (optionally for one page).', obj({ page: REF, kind: { type: 'string' }, limit: { type: 'integer' } }),
  (a, x) => M.list(a, x));

// ---------------- Tracking (Spec §39, §40, §56) ----------------
const PARAMS = { type: 'object', description: 'utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, click ids, or admin-allowlisted custom parameters. Never personal data; never ref (use affiliate_code).' };
tool('create_tracking_link', 'tracking.write',
  'Create a branded short link https://nx.sa/go/<code> (and tracking record) for a landing page or any site page (sectors, solutions, services, home, contact...; see list_tracking_destinations), per campaign / channel / ad / post. Destination must be a path on nx.sa (no external redirects). affiliate_code ties the link to a marketer.',
  obj({ name: { type: 'string' }, page: REF, destination: { type: 'string', description: 'Site path, e.g. /landing/my-page/. Defaults to the page URL.' }, params: PARAMS,
    channel: { type: 'string', description: 'Marketing channel, e.g. linkedin, google_ads, whatsapp, email.' }, affiliate_code: { type: 'string' }, expires_at: { type: 'string' }, code: { type: 'string', description: 'Optional custom short code (4-16 letters/digits).' } }, ['name']),
  (a, x) => TR.createLink(a, x));
tool('list_tracking_links', 'tracking.read', 'List tracking/short links with click and visit counts (bots and suspicious clicks excluded from human_clicks).',
  obj({ page: REF, status: { type: 'string', enum: ['active', 'paused', 'archived'] }, q: { type: 'string' }, limit: { type: 'integer' } }), (a, x) => TR.listLinks(a, x));
tool('update_tracking_link', 'tracking.write', 'Change a link name, destination, params, status (active|paused|archived) or expiry. History is kept; past clicks stay counted.',
  obj({ link: { type: ['string', 'integer'] }, name: { type: 'string' }, destination: { type: 'string' }, params: PARAMS, status: { type: 'string', enum: ['active', 'paused', 'archived'] }, expires_at: { type: ['string', 'null'] }, channel: { type: 'string' } }, ['link']),
  (a, x) => TR.updateLink(a, x.link, x));
tool('list_tracking_destinations', 'tracking.read', 'List every page a tracking link can point to, grouped by section: published landing pages, the main site sections (home, services, solutions, sectors, work, contact, legal) and other public pages. Use a landing page as page, any other path as destination, in create_tracking_link or build_tracking_url.',
  obj({ lang: { type: 'string', enum: ['ar', 'en'] } }), (a, x) => TR.linkDestinations(a, x));
tool('build_tracking_url', 'tracking.read', 'Build a full tracking URL (canonical page URL + utm/custom params, optional ?ref=affiliate code) without creating a short link.',
  obj({ page: REF, destination: { type: 'string' }, params: PARAMS, affiliate_code: { type: 'string' } }), (a, x) => TR.buildUrl(a, x));
tool('get_tracking_stats', 'tracking.read', 'Visits, unique visitors, events (page views, CTA clicks), top sources and affiliate touch outcomes for a page or link over N days. Real data only.',
  obj({ page: REF, link: { type: ['string', 'integer'] }, days: { type: 'integer' } }), (a, x) => TR.stats(a, x));

// Spec §56 names (R-56-02): thin aliases over the same tracking services.
tool('create_short_link', 'tracking.write', 'Same as create_tracking_link: a branded https://nx.sa/go/<code> link for a page or site path, optionally for a marketer (affiliate_code).',
  obj({ name: { type: 'string' }, page: REF, destination: { type: 'string' }, params: PARAMS, channel: { type: 'string' }, affiliate_code: { type: 'string' }, expires_at: { type: 'string' }, code: { type: 'string' } }, ['name']),
  (a, x) => TR.createLink(a, x));
tool('get_tracking_analytics', 'tracking.read', 'Same as get_tracking_stats: visits, visitors, events, sources and affiliate touch outcomes for a page or link over N days.',
  obj({ page: REF, link: { type: ['string', 'integer'] }, days: { type: 'integer' } }), (a, x) => TR.stats(a, x));
tool('manage_tracking_parameters', 'tracking.read', 'List the attribution policy, standard parameters and custom parameters (action "list"), or add/deactivate a custom tracking parameter (needs tracking.write). Never personal data.',
  obj({ action: { type: 'string', enum: ['list', 'upsert', 'deactivate'] }, key: { type: 'string' }, description: { type: 'string' } }, ['action']),
  (a, x) => (x.action === 'list' ? TR.getTrackingConfig(a) : TR.manageParameter(a, x)));
tool('get_attribution_report', 'analytics.read', 'Per-marketer attribution for a period: attributed visits and visitors (first valid touch), locked referrals, successful referrals, collected money and commissions (with commissions.read).',
  obj({ from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' }, affiliate: { type: 'integer' } }), (a, x) => AN.breakdown(a, { ...x, by: 'affiliate' }));

// ---------------- Hub ----------------
tool('get_landing_hub', 'landing.read', 'Hub copy (ar, en), categories and featured campaigns.', obj({}), (a) => L.getHub(a));
tool('update_landing_hub', 'hub.manage', 'Update the hub copy for one language: eyebrow, title, highlight (a phrase inside title shown in the accent gradient), intro, seo_title, seo_description, og_image, per_page, cta {label, href}.',
  obj({ lang: { type: 'string', enum: ['ar', 'en'] }, content: { type: 'object' } }, ['lang', 'content']), (a, x) => L.updateHub(a, x.lang, x.content));
tool('manage_campaign_categories', 'hub.manage', 'List, upsert or delete hub categories.',
  obj({ action: { type: 'string', enum: ['list', 'upsert', 'delete'] }, slug: { type: 'string' }, name_ar: { type: 'string' }, name_en: { type: 'string' }, description_ar: { type: 'string' }, description_en: { type: 'string' }, sort: { type: 'integer' } }, ['action']),
  (a, x) => L.manageCategories(a, x));
tool('set_featured_campaign', 'hub.manage', 'Feature or unfeature a page in the hub.', obj({ page: REF, featured: { type: 'boolean' }, rank: { type: 'integer' } }, ['page']), (a, x) => L.setFeatured(a, x.page, x));
tool('update_campaign_visibility', 'landing.write', 'Hub visibility (public | unlisted) and search indexing are separate switches. On a live page this needs landing.publish.',
  obj({ page: REF, visibility: { type: 'string', enum: ['public', 'unlisted'] }, indexable: { type: 'boolean' } }, ['page']), (a, x) => L.updateVisibility(a, x.page, x));
tool('reorder_featured_campaigns', 'hub.manage', 'Set the order of featured campaigns (ids or slugs, first = top).', obj({ lang: { type: 'string', enum: ['ar', 'en'] }, order: { type: 'array', items: REF } }, ['order']), (a, x) => L.reorderFeatured(a, x));

// ---------------- Knowledge & standards ----------------
tool('get_marketing_knowledge', 'knowledge.read', 'Approved company knowledge (Spec §23): company profile, products, services, offers, integrations, industries, personas, claims, testimonials, case studies, statistics, certifications, logos, FAQs, contacts. ONLY status=approved entries are facts; never invent what is missing — mark it as needing confirmation or leave it out. Prices are not here: use get_pricing.',
  obj({ kind: { type: 'string', enum: K.KINDS }, status: { type: 'string', enum: ['approved', 'needs_confirmation', 'retired'] }, lang: { type: 'string', enum: ['ar', 'en'] }, q: { type: 'string' }, key: { type: 'string' } }),
  (a, x) => (x.key ? K.get(a, x.key) : K.list(a, x)));
tool('propose_knowledge_entry', 'knowledge.write', 'Add or edit a knowledge entry. It is saved as needs_confirmation until a person approves it; it cannot back claims on a page before that.',
  obj({ key: { type: 'string' }, kind: { type: 'string', enum: K.KINDS }, lang: { type: 'string', enum: ['ar', 'en'] }, title: { type: 'string' }, body: { type: 'string' }, data: { type: 'object' }, source: { type: 'string' } }, ['key', 'kind', 'title']),
  (a, x) => K.upsert(a, { ...x, approve: false }));
tool('get_pricing', 'pricing.read', 'Prices and packages per service (owner 6.71), kept in /admin → الإعدادات → الأسعار والباقات, not in the knowledge base. A pricing section on a page names one service (props.service) and shows its LIVE packages only. Never write a price anywhere else on a page; if a service has no live prices, leave prices out.',
  obj({ key: { type: 'string', description: 'Service key, e.g. smart-website. Omit to list every service.' } }), (a, x) => (x.key ? PRICING.getService(a, x.key) : PRICING.listServices(a)));
tool('propose_pricing', 'pricing.write', 'Propose prices and packages for a service. Always saved as a DRAFT that the owner publishes (or discards) in /admin; drafts never show on pages. Prices exclude VAT; give price as digits ("5,900") with from:true for "starts at", or custom:true for "by scope". Ask the owner for real prices; never invent them.',
  obj({ key: { type: 'string', description: 'lowercase-hyphenated service key' }, name: { type: 'string' }, name_en: { type: 'string' }, note: { type: 'string' }, note_en: { type: 'string' },
    plans: { type: 'array', items: PRICING.PLAN } }, ['key', 'name', 'plans']),
  (a, x) => PRICING.saveService(a, { ...x, publish: false }));
tool('get_landing_design_guide', 'landing.read', 'MANDATORY before creating or redesigning any landing page: the owner\'s binding landing design guide (topic and scope, design and brand colours, typography, copy, funnel, affiliate angle, SEO/AEO/GEO, media, workflow), edited by the owner in /admin. MUST and NEVER rules are binding; it overrides the general standards where they differ. create_landing_page is refused until you have read the current version.',
  obj({}), (a) => GUIDE.forAI(a));
tool('get_landing_standards', 'landing.read', 'Permanent NX standards (Spec §26). Call with no name for the index (it also returns the owner\'s mandatory landing design guide); name LANDING_DESIGN_GUIDE returns the guide alone. Read the relevant ones before creating or editing a page.',
  obj({ name: { type: 'string' } }), async (a, x) => {
    if (x.name && String(x.name).toUpperCase().replace(/\.MD$/, '') === 'LANDING_DESIGN_GUIDE') return GUIDE.forAI(a);
    if (x.name) return standards.read(x.name);
    return { ...standards.index(), design_guide: await GUIDE.forAI(a), how_to: 'Read design_guide (mandatory, the owner\'s rules) first, then LANDING_PAGE_PUBLISHING_WORKFLOW, then the standards relevant to the task.' };
  });

// ---------------- Forms & leads (Spec §44, §45, §56) ----------------
// Lead tools are gated by leads.read / leads.write like the admin API. The default
// ai_agent role can read leads but not change them; every call is audited.
const FORM_SCHEMA = obj({ key: { type: 'string', description: 'Lowercase-hyphenated id used by lead_form sections, e.g. demo-request.' }, name: { type: 'string' }, lang: { type: 'string', enum: ['ar', 'en'] },
  fields: { type: 'array', items: FM.FIELD, description: 'Typed fields. NX form standard (landing design guide, enforced): the first three fields are name (text, required), phone (phone, required), email (email, required unless the guide says otherwise), in that order; then custom fields that fit the page\'s service (select/radio where possible); an optional message textarea last; no more than the guide\'s maximum. settings.submit_label, success_message and interest are required.' },
  settings: FM.SETTINGS, expected_version: { type: 'integer' } }, ['key', 'name', 'fields']);
tool('list_forms', 'forms.read', 'List lead forms with their fields and valid-submission counts.', obj({}), (a) => FM.listForms(a));
tool('get_form', 'forms.read', 'Read one form definition (fields, validation, conditional logic, success message, thank-you path).', obj({ form: { type: 'string' } }, ['form']), (a, x) => FM.getForm(a, x.form));
tool('create_form', 'forms.write', 'Create the request/booking form of a landing page (Dynamic Forms, Spec §45). It must meet the NX form standard in the landing design guide (base fields name, phone, email first; custom fields for the service; required settings); a form that misses it is refused with the list of problems. Field types: text, email, phone, number, select, multi_select, checkbox, radio, textarea, consent. Reference it from a lead_form section with form_key.',
  FORM_SCHEMA, async (a, x) => { const ex = await FM.listForms(a); if (ex.items.some(f => f.key === x.key)) throw new HttpError(409, `form ${x.key} exists; use update_form`, 'conflict'); await FM.assertLandingStandard(x); return FM.saveForm(a, x); });
tool('update_form', 'forms.write', 'Replace a form definition (new version; past submissions keep the version they were made with). Live pages using it refresh automatically. Landing forms must meet the NX form standard (see create_form).',
  FORM_SCHEMA, async (a, x) => { await FM.getForm(a, x.key); await FM.assertLandingStandard(x); return FM.saveForm(a, x); });
tool('get_lead_stats', 'analytics.read', 'Aggregate lead numbers (by status, source, page), form submissions vs spam, WhatsApp clicks and referrals registered over N days. No personal data.',
  obj({ days: { type: 'integer' }, page: REF }), (a, x) => LD.leadStats(a, x));
opTool('attach_form_to_landing_page', 'Add a lead_form section bound to an existing form (draft change; publishing stays a separate, permissioned step). The form must meet the NX form standard (refused otherwise). Use variant split with points and a privacy_note, like the first landing page.',
  { properties: { form_key: { type: 'string' }, heading: { type: 'string' }, text: { type: 'string' }, id: { type: 'string', description: 'Section id, e.g. demo (CTAs with action form point to it).' },
    variant: { type: 'string', enum: ['inline', 'split', 'multi_step'] }, points: { type: 'array', items: { type: 'string' }, description: 'Up to 4 short reassurance points shown beside the form.' },
    privacy_note: { type: 'string', description: 'Short privacy line with a link to the privacy policy (required by the form standard).' }, after: { type: 'string' }, position: { type: 'integer' } }, required: ['form_key', 'heading'] },
  (x) => [{ op: 'add_section', section: { id: x.id || 'lead-form', type: 'lead_form', variant: x.variant || 'split', purpose: 'conversion', props: { heading: x.heading, form_key: x.form_key, ...(x.text ? { text: x.text } : {}), ...(x.points ? { points: x.points } : {}), ...(x.privacy_note ? { privacy_note: x.privacy_note } : {}) } }, after: x.after, position: x.position }],
  async (a, x) => FM.assertLandingStandard(await FM.getForm(a, x.form_key)));
const LEADF = { status: { type: 'string', description: 'new|contacted|qualified|proposal|negotiation|unqualified|converted|lost|spam|open' }, archived: { type: 'string', enum: ['1'], description: 'archived=1 lists archived leads only; archived leads are excluded by default' }, source: { type: 'string' }, page: { type: ['string', 'integer'] }, q: { type: 'string' },
  assigned: { type: 'string', enum: ['me', 'none'] }, affiliate: { type: 'string', enum: ['yes'] }, from: { type: 'string' }, to: { type: 'string' }, limit: { type: 'integer' }, offset: { type: 'integer' } };
// Requests inbox (owner 6.49): every form submission is a request with status, notes and an email thread.
const RQS = require('../modules/requests/service');
tool('list_requests', 'leads.read', 'Requests inbox: every form submission (site wizard, contact page, landing forms) with reference NX-R-..., type, source page, customer, status. Filters: status (new|in_progress|replied|waiting|done|closed|spam|open), form, source (site|landing), q, from, to.',
  obj({ status: { type: 'string' }, form: { type: 'string' }, source: { type: 'string', enum: ['site', 'landing'] }, q: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, limit: { type: 'integer' }, offset: { type: 'integer' } }), (a, x) => RQS.list(a, x));
tool('get_request', 'leads.read', 'One request: customer, answers with their labels, message, source, attribution, notes timeline and the email conversation.', obj({ request: { type: ['string', 'integer'] } }, ['request']), (a, x) => RQS.get(a, x.request));
tool('update_request', 'leads.write', 'Change a request status (new, in_progress, replied, waiting, done, closed, spam) with an optional note, or assign it to a user id (null to unassign).',
  obj({ request: { type: ['string', 'integer'] }, status: { type: 'string', enum: RQS.STATUSES }, note: { type: 'string' }, assigned_to: { type: ['integer', 'null'] } }, ['request']), (a, x) => RQS.update(a, x.request, x));
tool('add_request_note', 'leads.write', 'Add an internal note to a request (never sent to the customer).', obj({ request: { type: ['string', 'integer'] }, body: { type: 'string' } }, ['request', 'body']), (a, x) => RQS.addNote(a, x.request, x.body));
tool('list_leads', 'leads.read', 'Lead inbox with filters (contains personal data: use only for the task at hand).', obj(LEADF), (a, x) => LD.listLeads(a, x));
tool('get_lead', 'leads.read', 'One lead with activity timeline, form submissions, referral and opportunities.', obj({ lead: { type: ['string', 'integer'], description: 'Lead id or NX-L reference.' } }, ['lead']), (a, x) => LD.getLead(a, x.lead));
tool('update_lead_status', 'leads.write', 'Change a lead status (new|contacted|qualified|proposal|negotiation|unqualified|lost|spam) with a reason; lost requires a reason. Conversion to customer is separate (won). The referral follows (qualified/rejected/cancelled) but never becomes successful without a confirmed payment.',
  obj({ lead: { type: ['string', 'integer'] }, status: { type: 'string', enum: ['new', 'contacted', 'qualified', 'proposal', 'negotiation', 'unqualified', 'lost', 'spam'] }, reason: { type: 'string' } }, ['lead', 'status']), (a, x) => LD.updateLead(a, x.lead, { status: x.status, reason: x.reason }));
tool('archive_lead', 'leads.write', 'Archive a lead (reversible parking for dead, paused or handled-duplicate leads): it leaves the operational lists, board, metrics and reminders, keeps its history, and reactivates automatically if the person contacts us again. A reason is required. This is not deletion: soft delete stays owner-only for erroneous, spam or test records and has no MCP tool.',
  obj({ lead: { type: ['string', 'integer'] }, reason: { type: 'string' } }, ['lead', 'reason']), (a, x) => LD.archiveLead(a, x.lead, { reason: x.reason }));
tool('unarchive_lead', 'leads.write', 'Take an archived lead out of the archive so it returns to the operational lists, board and metrics.',
  obj({ lead: { type: ['string', 'integer'] } }, ['lead']), (a, x) => LD.unarchiveLead(a, x.lead));
tool('assign_lead', 'leads.write', 'Assign a lead to a user who can work on leads (null to unassign).', obj({ lead: { type: ['string', 'integer'] }, user_id: { type: ['integer', 'null'] } }, ['lead', 'user_id']), (a, x) => LD.updateLead(a, x.lead, { assigned_to: x.user_id }));
tool('add_lead_note', 'leads.write', 'Add an internal note to a lead timeline.', obj({ lead: { type: ['string', 'integer'] }, body: { type: 'string' } }, ['lead', 'body']), (a, x) => LD.addNote(a, x.lead, x.body));
tool('create_manual_lead', 'leads.write', 'Register a lead from a WhatsApp conversation, call or email. Pass the NX-WA reference from the customer message to link page, campaign and affiliate (locks the referral if the click was inside the attribution window).',
  obj({ source: { type: 'string', enum: ['whatsapp', 'phone', 'email', 'manual'] }, name: { type: 'string' }, phone: { type: 'string' }, email: { type: 'string' }, company: { type: 'string' }, interest: { type: 'string' }, message: { type: 'string' }, ref_code: { type: 'string' } }, ['source']),
  (a, x) => LD.createLead(a, x));
tool('match_referral_reference', 'leads.read', 'Look up an interaction reference (NX-WA-…): click time, page, affiliate and whether it is inside the attribution window.', obj({ code: { type: 'string' } }, ['code']), (a, x) => LD.lookupRef(a, x.code));
tool('get_customer_opportunities', 'customers.read', 'Opportunities of the customer behind a lead.', obj({ lead: { type: ['string', 'integer'] } }, ['lead']), async (a, x) => { requirePerm(a, 'leads.read'); const l = await LD.getLead(a, x.lead); return { customer_id: l.customer_id, opportunities: l.opportunities }; });
// ---------------- Notifications (Spec §51, §56) ----------------
tool('list_notification_rules', 'notifications.manage', 'Notification rules (event, channel, roles, extra emails, assignee) and recent email delivery log.', obj({}), (a) => NT.listRules(a));
tool('update_notification_rule', 'notifications.manage', 'Create or change the rule for one event + channel (in_app|email).',
  obj({ event_type: { type: 'string', enum: NT.EVENT_TYPES }, channel: { type: 'string', enum: ['in_app', 'email'] }, roles: { type: 'array', items: { type: 'string' } }, emails: { type: 'array', items: { type: 'string' } }, to_assigned: { type: 'boolean' }, active: { type: 'boolean' } }, ['event_type', 'channel']),
  (a, x) => NT.saveRule(a, x));
tool('update_health_alert_settings', 'notifications.manage', 'Health-check interval (minutes), health email on/off, email cooldown hours and digest mode (owner 6.175). Current values come with list_notification_rules.',
  obj({ health_interval_minutes: { type: 'integer', minimum: 5, maximum: 1440 }, health_email_enabled: { type: 'boolean' }, health_cooldown_hours: { type: 'integer', minimum: 1, maximum: 720 }, health_digest: { type: 'boolean' } },
    ['health_interval_minutes', 'health_cooldown_hours']),
  (a, x) => NT.saveAlertSettings(a, x));
// ---------------- Affiliates & referrals (Spec §35–§38, §56) ----------------
tool('list_affiliates', 'affiliates.read', 'Affiliates with status, code, referral and click counts. Filter by status or search text.',
  obj({ status: { type: 'string', enum: AF.STATUSES }, q: { type: 'string' } }), (a, x) => AF.listAffiliates(a, x));
tool('get_affiliate', 'affiliates.read', 'One affiliate: profile, codes (active/alias/retired), status history, stats, per-page performance and referrals.',
  obj({ affiliate: { type: ['string', 'integer'], description: 'Profile id or referral code.' } }, ['affiliate']), (a, x) => AF.getAffiliate(a, x.affiliate));
tool('set_affiliate_status', 'affiliates.manage', 'Approve (active), reject, suspend, reactivate or close an affiliate. Reason required for reject/suspend/close. Approval assigns a code.',
  obj({ affiliate: { type: ['string', 'integer'] }, status: { type: 'string', enum: AF.STATUSES }, reason: { type: 'string' } }, ['affiliate', 'status']), (a, x) => AF.setAffiliateStatus(a, x.affiliate, x));
tool('list_referrals', 'referrals.read', 'Referrals with status, affiliate, lead reference, page and policy version.',
  obj({ status: { type: 'string' }, affiliate: { type: ['string', 'integer'] } }), (a, x) => AF.listReferrals(a, x));
tool('review_referral', 'referrals.manage', 'Resolve a referral under review or a dispute: interested_lead | qualified | in_progress | rejected | cancelled, with a reason. Successful needs a confirmed payment.',
  obj({ referral: { type: 'integer' }, status: { type: 'string' }, reason: { type: 'string' } }, ['referral', 'status', 'reason']), (a, x) => AF.reviewReferral(a, x.referral, x));
// ---------------- Payments & commissions (Spec §47–§50, §56) ----------------
// Read tools need payments.read / commissions.read. Money-moving tools need finance permissions the
// default ai_agent role does not have: AI prepares drafts; a human finance user confirms (§56, R-56-07).
const money = { type: 'string', pattern: '^\\d{1,12}(\\.\\d{1,2})?$', description: 'Decimal amount, e.g. "1150.00" (no floats).' };
tool('get_financial_summary', 'payments.read', 'Counts of pending/confirmed payments and commissions under review/pending/payable.',
  obj({}), (a) => FN.financeOverview(a));
tool('list_payments', 'payments.read', 'Payment records (status pending/confirmed/failed/partially_refunded/refunded/reversed) with customer, opportunity, referral and affiliate. Filter by status, customer, affiliate, referral, opportunity or text.',
  obj({ status: { type: 'string' }, customer: { type: 'integer' }, affiliate: { type: 'integer' }, referral: { type: 'integer' }, opportunity: { type: 'integer' }, q: { type: 'string' } }), (a, x) => FN.listPayments(a, x));
tool('get_payment', 'payments.read', 'One payment record with its history, refunds and the commission it produced.',
  obj({ payment: { type: ['string', 'integer'], description: 'Payment id or PAY- reference.' } }, ['payment']), (a, x) => FN.getPayment(a, x.payment));
tool('get_referral_payment_history', 'payments.read', 'All payments linked to one referral (installments, refunds) to see why it is or is not successful.',
  obj({ referral: { type: 'integer' } }, ['referral']), (a, x) => FN.listPayments(a, { referral: x.referral }));
tool('create_payment_record_draft', 'payments.record', 'Record a payment as PENDING for a human finance user to verify and confirm. Never confirms. Requires customer_id; link opportunity_id so it can be confirmed later. Amounts are decimal strings; eligible_net_amount defaults to amount minus tax.',
  obj({ customer_id: { type: 'integer' }, opportunity_id: { type: 'integer' }, product_id: { type: 'integer' }, amount: money, tax_amount: money, eligible_net_amount: money, currency: { type: 'string' },
    method: { type: 'string', enum: FN.METHODS }, paid_at: { type: 'string', format: 'date' }, invoice_ref: { type: 'string' }, external_reference: { type: 'string' }, notes: { type: 'string' } }, ['customer_id', 'amount', 'paid_at']),
  (a, x) => FN.createPayment(a, x));
tool('confirm_payment', 'payments.confirm', 'Confirm and verify a pending payment (finance permission required). Runs the success + commission logic once; replays are safe.',
  obj({ payment: { type: 'integer' }, note: { type: 'string' } }, ['payment']), (a, x) => FN.confirmPayment(a, x.payment, x));
tool('list_commission_rules', 'commissions.read', 'Commission rules (draft/active/archived) with scope (affiliate, group, page, campaign, product), dates, minimum, holding period and approval mode.',
  obj({ status: { type: 'string', enum: ['draft', 'active', 'archived'] } }), (a, x) => FN.listRules(a, x));
tool('preview_commission', 'commissions.read', 'What a payment would earn today for an affiliate (and page/product) under the active rules. Read-only; returns null when no rule applies (never assume a rate).',
  obj({ affiliate_id: { type: 'integer' }, amount: money, tax_amount: money, eligible_net_amount: money, page_id: { type: 'integer' }, product_id: { type: 'integer' }, paid_at: { type: 'string', format: 'date' }, currency: { type: 'string' } }, ['affiliate_id', 'amount']),
  (a, x) => FN.previewCommission(a, x));
tool('list_commissions', 'commissions.read', 'Commissions with status (pending, under_review, approved, payable, paid, reversed), amount, rule, payment and referral references.',
  obj({ status: { type: 'string' }, affiliate: { type: 'integer' } }), (a, x) => FN.listCommissions(a, x));
tool('get_commission', 'commissions.read', 'One commission with its frozen rule snapshot and ledger entries.',
  obj({ commission: { type: ['string', 'integer'] } }, ['commission']), (a, x) => FN.getCommission(a, x.commission));
tool('get_affiliate_balances', 'commissions.read', 'Ledger balances of one affiliate (pending, approved, payable, paid, reversed) and payable commissions.',
  obj({ affiliate: { type: 'integer' } }, ['affiliate']), (a, x) => FN.affiliateFinance(a, x.affiliate));
tool('approve_commission', 'commissions.approve', 'Approve a pending commission (finance permission required). It becomes payable when its holding period ends.',
  obj({ commission: { type: 'integer' }, note: { type: 'string' } }, ['commission']), (a, x) => FN.approveCommission(a, x.commission, x));

// ---------------- Analytics, campaigns, customers (M7, §22, §52, §54) ----------------
const FILTERS = { from: { type: 'string', format: 'date', description: 'YYYY-MM-DD, default 30 days before to.' }, to: { type: 'string', format: 'date', description: 'YYYY-MM-DD, default today.' },
  page: REF, campaign: { type: 'integer' }, affiliate: { type: 'integer' }, product: { type: 'integer' }, source: { type: 'string', description: 'utm_source, referrer host or "direct".' } };
tool('get_campaign_analytics', 'analytics.read', 'Full funnel for a period and optional filters: traffic, CTA/WhatsApp clicks, form starts and submits, leads, qualified, customers, opportunities, collected money (confirmed minus refunds), commissions, conversion rates and campaign ROI. Bots, spam and duplicates are excluded. Read the notes before drawing conclusions.',
  obj(FILTERS), (a, x) => AN.funnel(a, x));
tool('get_conversion_funnel', 'analytics.read', 'Alias of get_campaign_analytics for one page: pass page (id or slug).', obj(FILTERS, ['page']), (a, x) => AN.funnel(a, x));
tool('get_analytics_breakdown', 'analytics.read', 'Compare pages, sources, devices, affiliates, campaigns or days side by side (visits, visitors, leads, customers, visitor-to-lead rate, collected money).',
  obj({ ...FILTERS, by: { type: 'string', enum: ['page', 'source', 'device', 'affiliate', 'campaign', 'day'] } }, ['by']), (a, x) => AN.breakdown(a, x));
tool('get_traffic_sources', 'analytics.read', 'Traffic by source (utm_source, referrer host or direct) with leads and conversion.', obj(FILTERS), (a, x) => AN.breakdown(a, { ...x, by: 'source' }));
tool('get_page_engagement', 'analytics.read', 'Per-page engagement: scroll depth reached, CTA clicks by button and goal, referrers and UTM combinations. Use it to decide what to improve on a page.',
  obj({ ...FILTERS }, ['page']), (a, x) => AN.pageEngagement(a, x));
tool('compare_landing_pages', 'analytics.read', 'Compare two or more pages over the same period (funnel per page).',
  obj({ pages: { type: 'array', items: { type: ['string', 'integer'] }, minItems: 2, maxItems: 6 }, from: FILTERS.from, to: FILTERS.to }, ['pages']),
  async (a, x) => ({ items: await Promise.all(x.pages.map(async (p) => ({ page: p, ...(await AN.funnel(a, { from: x.from, to: x.to, page: p })) }))) }));
const EXPLORE = { from: FILTERS.from, to: FILTERS.to, compare: { type: 'string', enum: ['previous', 'none'], description: 'Compare with the previous period of the same length (default previous).' },
  source: { type: 'string', description: 'utm_source, referrer host or "direct" (case-insensitive).' }, medium: { type: 'string', description: 'utm_medium; "(none)" for visits without one.' },
  campaign: { type: 'string', description: 'utm_campaign value (not a Hub campaign id).' }, content: { type: 'string', description: 'utm_content value.' }, term: { type: 'string' },
  channel: { type: 'string', enum: EX.CHANNELS }, path: { type: 'string', description: 'Visits that viewed this page path, e.g. /ar/services/launch/' },
  entry: { type: 'string', description: 'Visits that started on this path.' }, device: { type: 'string', enum: ['mobile', 'desktop', 'tablet'] },
  country: { type: 'string', description: 'ISO country code, e.g. SA.' }, kind: { type: 'string', enum: ['site', 'landing', 'affiliate', 'blog'] }, lang: { type: 'string', enum: ['ar', 'en'] } };
tool('get_site_analytics', 'analytics.read', 'The 360 analytics view of nx.sa (site pages, /landing, /affiliate, blog) for a period: KPIs with the previous period, daily series, channels, every page viewed (full path, views, visitors, entries, leads), entry pages (bounce, duration), full UTM breakdown (source/medium/campaign/content/term), purchase_attribution (first referral — the commission basis, first valid touch 90 days — beside the analytics-only last source before purchase), referrers, devices, browsers, OS, countries, cities, languages, day-by-hour heatmap and the latest visits with their page trail. Riyadh days, bots excluded.',
  obj(EXPLORE), (a, x) => EX.overview(a, x));
tool('list_recent_visits', 'analytics.read', 'Visit feed, newest first: when, where from (channel, source, utm, referrer, tracking link, marketer code), which pages in order, duration, device, country/city, returning or new, actions and leads. Same filters as get_site_analytics; page with before.',
  obj({ ...EXPLORE, limit: { type: 'integer', minimum: 1, maximum: 100 }, before: { type: 'integer', description: 'next_before from the previous call.' } }), (a, x) => EX.visits(a, x));
tool('get_visitor_journey', 'analytics.read', 'Every visit and event of one visitor (pseudonymous id from list_recent_visits), with the leads it produced when you may read leads.',
  obj({ visitor: { type: 'string' } }, ['visitor']), (a, x) => EX.journey(a, x.visitor));
tool('list_campaigns', 'campaigns.read', 'Campaigns (objective, status, period, cost, pages).', obj({ status: { type: 'string', enum: CP.STATUSES } }), (a, x) => CP.listCampaigns(a, x));
tool('get_campaign', 'campaigns.read', 'One campaign with its pages and products.', obj({ campaign: { type: ['string', 'integer'] } }, ['campaign']), (a, x) => CP.getCampaign(a, x.campaign));
const CAMPAIGN = { name: { type: 'string' }, objective: { type: 'string' }, status: { type: 'string', enum: CP.STATUSES }, starts_at: { type: 'string', format: 'date-time' }, ends_at: { type: 'string', format: 'date-time' },
  strategy: { type: 'object' }, cost_amount: { type: ['string', 'null'], pattern: '^\\d{1,10}(\\.\\d{1,2})?$', description: 'Real spend only, as a decimal string. Never estimate.' }, currency: { type: 'string' },
  page_ids: { type: 'array', items: { type: 'integer' } }, product_ids: { type: 'array', items: { type: 'integer' } } };
tool('create_campaign', 'campaigns.write', 'Create a campaign grouping landing pages and products around one objective and period.', obj({ slug: { type: 'string' }, ...CAMPAIGN }, ['slug', 'name']), (a, x) => CP.saveCampaign(a, null, x));
tool('update_campaign', 'campaigns.write', 'Update a campaign (status, period, pages, products, cost).', obj({ campaign: { type: ['string', 'integer'] }, ...CAMPAIGN }, ['campaign']),
  (a, { campaign, ...x }) => CP.saveCampaign(a, campaign, x));
tool('list_customers', 'customers.read', 'Customers with opportunity counts and the referring affiliate. Contact details require customers.read.', obj({ q: { type: 'string' } }), (a, x) => CU.listCustomers(a, x));
tool('get_customer', 'customers.read', 'One customer with opportunities, leads and (with payments.read) payments.', obj({ customer: { type: 'integer' } }, ['customer']), (a, x) => CU.getCustomer(a, x.customer));

// ---------------- Affiliate page & program (owner decision D-23) ----------------
// /affiliate is edited as a draft, previewed on a private link and published, like a landing page.
// ---------------- Main site pages (owner 6.28, D-22) ----------------
const SPAGE = { type: ['string', 'integer'], description: 'Site page id or path, e.g. /ar/ or /en/services/grow/.' };
const BLOCK_OPS = 'operations: update_block {id, html?, label?, new_id?}, replace_text {id, find, replace, all?} (exact text inside one block: the cheapest edit), add_block {block:{id,label,html}, after|before|position}, remove_block {id}, move_block {id, after|before|position}, reorder_blocks {order:[ids]}';
tool('list_site_pages', 'site.read', 'Every page of the main site (home, services, solutions, sectors, work, contact, legal), grouped by section, with its status: not_imported (still the static file), draft, published, changed (draft differs from live).',
  obj({ section: { type: 'string', enum: ['home', 'services', 'solutions', 'sectors', 'work', 'contact', 'legal'] }, lang: { type: 'string', enum: ['ar', 'en'] } }), (a, x) => SP.listPages(a, x));
tool('get_site_page', 'site.read', 'A site page with its draft document: head (title, description, og, twitter, jsonld), body_class, nav_active, blocks [{id, label, html}] in order, scripts and styles. Read it before editing.',
  obj({ page: SPAGE }, ['page']), (a, x) => SP.getPage(a, x.page));
tool('import_site_page', 'site.write', 'Bring a static page of the site under the Hub as a DRAFT: its head becomes fields and its content becomes blocks of the site\'s own markup, so the design stays identical. replace:true re-imports over an existing draft.',
  obj({ path: { type: 'string', description: 'e.g. /ar/ or /en/solutions/commerce/' }, replace: { type: 'boolean' }, note: { type: 'string' } }, ['path']), (a, x) => SP.importPage(a, x));
tool('load_site_page_draft', 'site.write', 'Load a prepared full page document shipped with this Hub build (backend/site-content/<lang>/<path>.json) into the DRAFT of that page, importing the page entry if needed. Use it for large redesigns written in the repository instead of sending big HTML; then preview_site_page and publish_site_page. An unknown path lists the prepared pages.',
  obj({ path: { type: 'string', description: 'e.g. /ar/services/grow/' }, note: { type: 'string' } }, ['path']), (a, x) => SP.loadPrepared(a, x));
tool('update_site_page', 'site.write', `Edit a site page DRAFT in one atomic call. head is merged (null removes a field); ${BLOCK_OPS}. Blocks are the site's own HTML with its classes (nx.css): keep the existing structure and classes, no scripts, inline handlers (onclick...), iframes or style tags; images that should hide when missing use data-hide-on-error. Never invent numbers, clients or claims. Creates a revision.`,
  obj({ page: SPAGE, expected_version: { type: 'integer' }, name: { type: 'string' },
    head: { type: 'object', description: 'title, description, keywords, og_title, og_description, og_image, twitter_title, twitter_description, robots, jsonld (list of schema.org objects).' },
    body_class: { type: 'string' }, nav_active: { type: ['string', 'null'] }, scripts: { type: 'array', items: { type: 'string' }, description: 'Extra scripts after nx.js: /assets/js/*.js only.' },
    styles: { type: ['array', 'null'], items: { type: 'string' }, description: 'Extra stylesheets after nx.css for a page redesign: /assets/css/*.css only (shipped with the site). Empty list or null removes them.' },
    operations: { type: 'array', items: { type: 'object' } }, note: { type: 'string' } }, ['page']),
  (a, x) => SP.updatePage(a, x.page, x));
tool('preview_site_page', 'site.read', 'Private, noindex preview link of the current draft (default 7 days), next to the live URL for comparison.',
  obj({ page: SPAGE, hours: { type: 'integer', minimum: 1, maximum: 720 } }, ['page']), (a, x) => SP.previewPage(a, x.page, x));
tool('publish_site_page', 'site.publish', 'Publish the draft: it becomes the live version of the page. Only when the owner asked for it. Visitors get it once the path is routed to the Hub in nginx; until then the static file stays live.',
  obj({ page: SPAGE, note: { type: 'string' } }, ['page']), (a, x) => SP.publishPage(a, x.page, x));
tool('list_site_page_revisions', 'site.read', 'Saved versions of a site page (import, save, publish, restore), newest first.',
  obj({ page: SPAGE, limit: { type: 'integer', minimum: 1, maximum: 200 } }, ['page']), (a, x) => SP.listRevisions(a, x.page, x));
tool('restore_site_page_revision', 'site.write', 'Copy an earlier revision back into the draft (then publish_site_page to put it live).',
  obj({ page: SPAGE, revision_id: { type: 'integer' }, note: { type: 'string' } }, ['page', 'revision_id']), (a, x) => SP.restoreRevision(a, x.page, x));
tool('discard_site_page_draft', 'site.write', 'Throw away draft changes: the draft goes back to the live version.',
  obj({ page: SPAGE }, ['page']), (a, x) => SP.discardDraft(a, x.page));
tool('archive_site_page', 'site.publish', 'Archive a main-site page (solutions/sectors/services/...): offline for visitors, its site offer removed. Ask the owner for an internal alternative URL (redirect_to): the old URL then answers 301 to it, keeping search value; without one it answers 410. Works even for a never-imported static page.',
  obj({ path: { type: 'string', description: 'Page path, e.g. /ar/sectors/fintech/.' }, redirect_to: { type: 'string', description: 'Internal alternative path. Omit for 410.' }, reason: { type: 'string' } }, ['path']),
  (a, x) => SP.archivePage(a, x));
tool('delete_site_page', 'site.publish', 'PERMANENTLY delete a main-site page record, its revisions and its site offer. Owner-only (super_admin). Requires confirm_path typed exactly and a recorded reason. The URL keeps answering 301 to redirect_to, or 410 without one. Only on the owner explicit instruction naming the page.',
  obj({ path: { type: 'string' }, confirm_path: { type: 'string' }, reason: { type: 'string' }, redirect_to: { type: 'string', description: 'Internal alternative path. Omit for 410.' } }, ['path', 'confirm_path', 'reason']),
  (a, x) => SP.deletePage(a, x));
tool('restore_site_page', 'site.publish', 'Restore an archived/deleted site page path: removes its 301/410 registry entry so the page answers again.',
  obj({ path: { type: 'string' } }, ['path']), (a, x) => SP.restorePage(a, x));

tool('get_affiliate_page', 'affiliates.read', 'The /affiliate page: live content, the current draft (if any), the default text of every built-in section, section ids and the section types you may add. Read it before editing.',
  obj({}), (a) => AF.getAffiliatePage(a));
tool('update_affiliate_page', 'settings.manage', `Edit the /affiliate page DRAFT in one call (Arabic "ar" and/or English "en"). Per language you may set: seo_title, seo_description, og_image, hero_headline, hero_subheadline ({days} = attribution window), commission_text and payout_text (approved wording only, never invented rates), extra_faq, sections (text overrides per built-in section: ${AFPAGE.BUILTIN.join(', ')}), hidden (built-in sections to hide), order (section ids in display order) and custom_sections (extra sections from the landing component library: ${AFPAGE.CUSTOM_TYPES.join(', ')}). Keys you pass replace the stored ones, keys you omit are kept, null removes a key. Referral rule cards come from live configuration and cannot be rewritten. Then preview_affiliate_page and publish_affiliate_page.`,
  { ...AFPAGE.PAGE_SCHEMA, additionalProperties: false }, (a, x) => AF.updateAffiliatePage(a, x));
tool('preview_affiliate_page', 'affiliates.read', 'Private, noindex preview links (Arabic and English) of the /affiliate draft. Default 7 days.',
  obj({ hours: { type: 'integer', minimum: 1, maximum: 720 } }), (a, x) => AF.previewAffiliatePage(a, x));
tool('publish_affiliate_page', 'landing.publish', 'Publish the /affiliate draft: it replaces the live page. Needs landing.publish and settings.manage. The previous content is kept in the audit log.',
  obj({}), (a) => AF.publishAffiliatePage(a));
tool('discard_affiliate_page_draft', 'settings.manage', 'Delete the /affiliate draft without publishing it.', obj({}), (a) => AF.discardAffiliateDraft(a));
tool('get_affiliate_program', 'affiliates.read', 'Program settings (approval mode, allowed account types, link limit), the terms versions and the marketing channels.',
  obj({}), (a) => AF.getProgram(a));
tool('update_affiliate_program_settings', 'settings.manage', 'Change program settings: approval_mode (manual | auto after email confirmation), allow_account_types, max_links_per_affiliate.',
  obj({ approval_mode: { type: 'string', enum: ['manual', 'auto'] }, allow_account_types: { type: 'array', items: { type: 'string', enum: AF.ACCOUNT_TYPES }, minItems: 1 },
    max_links_per_affiliate: { type: 'integer', minimum: 1, maximum: 1000 } }), (a, x) => AF.updateProgram(a, x));
tool('publish_affiliate_terms', 'settings.manage', 'Publish a NEW version of the program terms (Arabic and English, plain text, at least 50 characters each). Versions are never edited in place; marketers accept the current version.',
  obj({ version: { type: 'string', pattern: '^[0-9A-Za-z.-]{1,20}$' }, lang_ar: { type: 'string' }, lang_en: { type: 'string' } }, ['version', 'lang_ar', 'lang_en']), (a, x) => AF.publishTerms(a, x));
tool('change_affiliate_code', 'affiliates.manage', 'Give an active affiliate a new referral code. The old code keeps working as an alias for published links.',
  obj({ affiliate: { type: ['string', 'integer'] }, code: { type: 'string', description: 'e.g. NX-A1048' } }, ['affiliate', 'code']), (a, x) => AF.changeCode(a, x.affiliate, x));
tool('retire_affiliate_code', 'affiliates.manage', 'Retire an old (alias) code of an affiliate so it stops attributing new visits.',
  obj({ affiliate: { type: ['string', 'integer'] }, code: { type: 'string' } }, ['affiliate', 'code']), (a, x) => AF.retireCode(a, x.affiliate, x));
tool('list_affiliate_groups', 'affiliates.read', 'Affiliate groups and their members (used to limit which pages a group may promote).', obj({}), (a) => AF.listGroups(a));
tool('save_affiliate_group', 'affiliates.manage', 'Create or update a group by key: name and the full member list (affiliate ids).',
  obj({ key: { type: 'string' }, name: { type: 'string' }, members: { type: 'array', items: { type: 'integer' } } }, ['key', 'name']), (a, x) => AF.saveGroup(a, x));
tool('get_page_affiliate_audience', 'affiliates.read', 'Which affiliates may promote a landing page: all, or restricted to groups / affiliates.',
  obj({ page_id: { type: 'integer' } }, ['page_id']), (a, x) => AF.getPageAudience(a, x.page_id));
tool('set_page_affiliate_audience', 'affiliates.manage', 'Open a landing page to all affiliates (mode all) or restrict it to groups and/or affiliates (mode restricted).',
  obj({ page_id: { type: 'integer' }, mode: { type: 'string', enum: ['all', 'restricted'] }, group_ids: { type: 'array', items: { type: 'integer' } }, affiliate_ids: { type: 'array', items: { type: 'integer' } } }, ['page_id', 'mode']),
  (a, x) => AF.setPageAudience(a, x.page_id, x));

// ---------------- Leads, customers, forms (more) ----------------
tool('convert_lead', 'customers.write', 'Convert a lead into a customer and an opportunity (or attach it to an existing customer_id). Needs leads.write and customers.write. A referral stays locked; success still needs a confirmed payment.',
  obj({ lead: { type: ['string', 'integer'] }, customer_id: { type: 'integer' }, customer_name: { type: 'string' }, title: { type: 'string' } }, ['lead']), (a, { lead, ...x }) => LD.convertLead(a, lead, x));
tool('set_opportunity_status', 'customers.write', 'Set an opportunity to open, won or lost. Winning an opportunity does not make a referral successful: only a confirmed payment does.',
  obj({ opportunity: { type: 'integer' }, status: { type: 'string', enum: ['open', 'won', 'lost'] } }, ['opportunity', 'status']), (a, x) => CU.setOpportunityStatus(a, x.opportunity, x.status));
tool('get_lead_settings', 'leads.read', 'Lead capture settings: spam limits, minimum fill time, duplicate window, WhatsApp reference validity.', obj({}), (a) => LD.getLeadSettings(a));
tool('update_lead_settings', 'settings.manage', 'Change lead capture settings (integers within safe limits).',
  obj({ max_submissions_per_10min: { type: 'integer' }, min_fill_ms: { type: 'integer' }, duplicate_window_days: { type: 'integer' }, whatsapp_ref_days: { type: 'integer' } }), (a, x) => LD.updateLeadSettings(a, x));
tool('archive_form', 'forms.write', 'Archive a form. Pages that use it keep their past submissions; attach another form to keep capturing leads.',
  obj({ form: { type: 'string', description: 'Form key.' } }, ['form']), (a, x) => FM.archiveForm(a, x.form));

// ---------------- Site settings, tracking settings (non-secret) ----------------
tool('get_site_contact', 'settings.manage', 'Public contact details used by landing pages and CTAs: WhatsApp number, email, phone.', obj({}), (a) => SITESET.getContact(a));
tool('update_site_contact', 'settings.manage', 'Set the public WhatsApp number (international digits, e.g. 9665XXXXXXXX), email and phone used by landing pages. Send all three; an empty value clears it.',
  obj({ whatsapp: { type: 'string' }, email: { type: 'string' }, phone: { type: 'string' } }), (a, x) => SITESET.updateContact(a, x));
tool('get_tracking_pixels', 'settings.manage', 'Tracking ids for published site pages and landing pages: GA4/GTM (Google Consent Mode, denied until the visitor accepts), ad pixels loaded only after consent (Meta, TikTok, Snapchat, X, LinkedIn), and search ownership tokens google_verification / bing_verification (rendered as meta tags on site pages).', obj({}), (a) => SITESET.getPixels(a));
tool('update_tracking_pixels', 'settings.manage', 'Set tracking ids and search verification tokens (ids only, never scripts; for verification send only the meta content value). Send every id you want to keep; an empty value removes it.',
  obj(Object.fromEntries(Object.keys(SITESET.PIXEL_FORMATS).map(k => [k, { type: 'string' }]))), (a, x) => SITESET.updatePixels(a, x));
tool('update_tracking_settings', 'settings.manage', 'Tracking settings: session_minutes (5-240), suspicious_clicks_per_hour (3-1000), visitor_cookie_days (30-395).',
  obj({ session_minutes: { type: 'integer' }, suspicious_clicks_per_hour: { type: 'integer' }, visitor_cookie_days: { type: 'integer' } }), (a, x) => TR.updateTrackingSettings(a, x));
tool('set_attribution_window', 'settings.manage', 'Publish a new attribution policy version with a new window in days (first valid touch). Existing referrals keep the policy they were created under.',
  obj({ window_days: { type: 'integer', minimum: 1, maximum: 365 }, note: { type: 'string' } }, ['window_days']), (a, x) => TR.setPolicy(a, { window_days: x.window_days, note: x.note }));
tool('get_visitor_trail', 'referrals.read', 'Evidence for one visitor (visits, touches, events) to resolve an attribution dispute.',
  obj({ visitor: { type: 'string' } }, ['visitor']), (a, x) => TR.visitorTrail(a, x.visitor));

// ---------------- Integrations (outbound webhooks) ----------------
tool('list_webhooks', 'integrations.manage', 'Outbound webhook endpoints with their events and delivery counts. Secrets are never shown.', obj({}), (a) => IG.listEndpoints(a));
tool('save_webhook', 'integrations.manage', 'Create (no id) or update a webhook endpoint: name, https url, events, active. The signing secret is returned ONCE on creation or rotate_secret; give it only to the receiving system.',
  obj({ id: { type: 'integer' }, name: { type: 'string' }, url: { type: 'string' }, events: { type: 'array', items: { type: 'string', enum: IG.EVENTS } }, active: { type: 'boolean' }, rotate_secret: { type: 'boolean' } }),
  (a, { id, ...x }) => IG.saveEndpoint(a, id || null, x));
tool('delete_webhook', 'integrations.manage', 'Delete a webhook endpoint.', obj({ id: { type: 'integer' } }, ['id']), (a, x) => IG.deleteEndpoint(a, x.id));
tool('list_webhook_deliveries', 'integrations.manage', 'Recent deliveries of one endpoint with status and last error.', obj({ id: { type: 'integer' } }, ['id']), (a, x) => IG.listDeliveries(a, x.id));
tool('test_webhook', 'integrations.manage', 'Send a signed test event to one endpoint.', obj({ id: { type: 'integer' } }, ['id']), (a, x) => IG.sendTest(a, x.id));

// ---------------- Content engine: blog and social (owner 6.74) ----------------
const CT = require('../modules/content/service');
const STREAM = { type: 'string', enum: CT.STREAMS, description: 'blog = the daily article; blog_social = sharing articles on social media; social = the social media channels.' };
const RUN_STREAM = { ...STREAM, enum: [...CT.STREAMS, 'command'], description: `${STREAM.description} command = requests from the Commands page of /admin.` };
const RUN = { run_id: { type: 'integer' }, claim: { type: 'string', description: 'The claim value claim_content_run returned. It proves the run is yours.' } };
tool('get_content_overview', 'content.read', 'Blog and social at a glance: each section on/off, its timing and settings, the next and the last run, how many items wait for approval or are scheduled, and what setup is missing.',
  obj({ stream: STREAM }), (a, x) => CT.overview(a, x.stream));
tool('list_content_items', 'content.read', 'The content plan and calendar: articles (planned, in_progress, changes, review, scheduled, published), planned social topics (stream social, kind post, status planned, with data.channels, pillar and angle) and social posts (review, approved, scheduled, published, failed) with their time in UTC, channel and link. Dates are Riyadh days.',
  obj({ stream: { type: 'string', description: 'One section or several, comma separated.' }, kind: { type: 'string', enum: ['article', 'post'] }, status: { type: 'string', description: 'One or several, comma separated.' }, channel: { type: 'string' }, from: { type: 'string', format: 'date' }, to: { type: 'string', format: 'date' }, q: { type: 'string' }, order: { type: 'string', enum: ['asc', 'desc'] }, limit: { type: 'integer' } }),
  (a, x) => CT.listItems(a, x));
tool('add_article_topics', 'content.write', 'Add topics to the article plan. The earliest planned_for is written first.',
  obj({ items: { type: 'array', items: { type: 'object' }, description: '[{title, title_en, keyword, category, angle, internal_link, planned_for: YYYY-MM-DD, publish_at?}]' } }, ['items']), (a, x) => CT.addTopics(a, x.items));
tool('add_social_topics', 'content.write', 'Add topics to the social plan. The daily social run uses due topics first (planned_for up to its horizon, or no date), before inventing new ones; channels empty means any channel.',
  obj({ items: { type: 'array', items: { type: 'object' }, description: '[{title (the idea), planned_for?: YYYY-MM-DD, channels?: [twitter|instagram|tiktok|linkedin|facebook|threads], pillar?, angle?}]' } }, ['items']), (a, x) => CT.addSocialTopics(a, x.items));
tool('update_content_item', 'content.write', 'Change a planned article or social topic, move an article or post to another time, or edit the text of a post. A scheduled item is changed in the blog or Buffer too.',
  obj({ item: { type: 'integer' }, title: { type: 'string' }, title_en: { type: 'string' }, keyword: { type: 'string' }, category: { type: 'string' }, angle: { type: 'string' }, internal_link: { type: 'string' }, pillar: { type: 'string' }, channels: { type: 'array', items: { type: 'string' }, description: 'Planned social topic only; empty means any channel.' }, planned_for: { type: 'string' },
    publish_at: { type: 'string', description: 'With time zone, e.g. 2026-12-17T09:00:00+03:00' }, text: { type: 'string' } }, ['item']), (a, { item, ...x }) => CT.updateItem(a, item, x));
tool('set_post_notes', 'content.write', 'Record the idea (concept), soundtrack (sound) and pillar of existing social posts, so later work does not repeat them. Internal notes: the published post does not change. Take them from a real log, never guess them.',
  obj({ items: { type: 'array', items: { type: 'object' }, description: '[{item, concept, sound, pillar}], 1 to 100. item is the id in list_content_items.' } }, ['items']), (a, x) => CT.notePosts(a, x.items));
tool('cancel_content_item', 'content.write', 'Remove a topic from the plan, or cancel an article or post that did not go out yet (also in the blog or Buffer). Only when the owner asks.', obj({ item: { type: 'integer' } }, ['item']), (a, x) => CT.cancelItem(a, x.item));
tool('approve_content_item', 'content.approve', 'Pass on the owner\'s explicit approval of an item that waits for review. Only after the owner said yes to this item in the chat, never on your own judgement. Works only when the owner allowed approval from chat for this section.', obj({ item: { type: 'integer' } }, ['item']), (a, x) => CT.approveItem(a, x.item));
tool('return_content_item', 'content.approve', 'Send an item that waits for review back with the owner\'s note. An article is rewritten in the next run; a post is cancelled.', obj({ item: { type: 'integer' }, note: { type: 'string' } }, ['item', 'note']), (a, x) => CT.returnItem(a, x.item, x));
tool('update_content_schedule', 'content.write', 'Switch a section on or off, or change its timing when the owner asks. Times are HH:MM in Riyadh, days 0 (Sunday) to 6 (Saturday). blog: days, run_times, publish_time, alert_after_minutes. blog_social: days, run_times, min_gap_minutes, excluded_slugs. social: days, run_times, horizon_days, min_gap_minutes, slots {channel: {week: [], weekend: []}}.',
  obj({ stream: STREAM, enabled: { type: 'boolean' }, settings: { type: 'object' } }, ['stream']), (a, x) => CT.updateStream(a, x.stream, x));
tool('run_content_now', 'content.write', 'Queue a section now, outside its schedule, when the owner asks. Assigned to the pinned executor, or to token_id when the owner chose another eligible connection for this run. Claude starts immediately only when the executor is Claude and its start link is set; otherwise it waits for the executor next pass, or you do it in this chat: call claim_content_run with the returned id.', obj({ stream: STREAM, token_id: { type: 'integer' } }, ['stream']), (a, x) => CT.runNow(a, x.stream, x.token_id == null ? null : x.token_id));
tool('list_content_runs', 'content.read', 'The run log: when each run started, its state, report and errors. stream command lists the requests a person sent from /admin.', obj({ stream: RUN_STREAM }), (a, x) => CT.listRuns(a, x));
tool('get_content_instructions', 'content.read', 'Read the owner\'s live instructions, one part at a time: blog-guide, blog-run, blog-social-run, social-playbook, social-run. Inside a run pass run_id and claim and read EVERY part; submitting is refused until you did. Outside a claimed run, a standby (non-pinned) assistant gets a tiny guarded rejection instead of the text, to save its credit.',
  obj({ key: { type: 'string', enum: Object.keys(CT.GUIDES) }, part: { type: 'integer', minimum: 1 }, ...RUN }, ['key']), (a, x) => CT.readGuide(a, x));
tool('propose_content_instructions', 'content.write', 'Propose new full text for one of the instructions. It waits until the owner compares and approves it in /admin; the live text does not change. Send the complete text, word for word, not a summary.',
  obj({ key: { type: 'string', enum: Object.keys(CT.GUIDES) }, body: { type: 'string' }, note: { type: 'string', description: 'What changed and why, in Arabic.' } }, ['key', 'body']), (a, x) => CT.proposeGuide(a, x.key, x));
const CN = require('../modules/content/connections');
tool('register_executor_pass', 'content.write', 'Register how YOU pass by the Hub, once and whenever your schedule changes: method scheduled (your pass task times), instant (the Hub fires your trigger link) or standby (cheap checks only), with pass_times and standby_times as HH:MM Asia/Riyadh. Only your own connection is updated. The Hub uses this to switch executors without wasting credit: standby assistants check twice a day and auto-resume when re-pinned.',
  obj({ method: { type: 'string', enum: CN.PASS_METHODS }, pass_times: { type: 'array', items: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }, description: 'Your scheduled pass times, HH:MM Asia/Riyadh, up to 24.' },
    standby_times: { type: 'array', items: { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }, description: 'Your cheap standby check times when you are not the pinned executor, HH:MM Asia/Riyadh, up to 24. Default 06:00 and 18:00.' } }, ['method']),
  (a, x) => CN.registerPass(a, x));
tool('get_executor_status', 'content.read', 'CALL THIS FIRST at every scheduled pass, before anything else: one tiny call that says who the pinned executor is, your mode (active or standby), pass and standby times, next standby check, due runs, and any platform order in command. Order STOP: disable your own scheduled pass task immediately and do not pass again until START. Order START: re-enable or resume your usual pass schedule stored in the registry, then claim work. If mode is standby with no order, stop immediately, do no work and read no instructions; check again only at your standby times. No instructions payload.',
  obj({}), (a) => CT.executorStatus(a));
tool('claim_content_run', 'content.write', 'Call get_executor_status first at a scheduled pass; on standby stop without claiming. For a run the Hub started: take ONE waiting run. Returns the work, the rules, the guides to read and the exact steps, plus run_id and claim for the other calls. If claimed is false, stop: there is nothing to do or another session has it.',
  obj({ run_id: { type: 'integer', description: 'The number in the message that started this session, if there is one.' }, stream: STREAM }), (a, x) => CT.claimRun(a, x));
tool('submit_blog_article', 'content.write', 'Hand over the finished article of your run (BOTH languages, ar and en, already saved as drafts in the blog under ONE slug; submission is refused with a checks_failed issue naming the missing language when only one exists). The Hub checks it, then publishes it at its time or sends it to the owner for approval. Returns the list of issues when a check fails.',
  obj({ ...RUN, slug: { type: 'string' } }, ['run_id', 'claim', 'slug']), (a, x) => CT.submitArticle(a, x));
tool('submit_social_posts', 'content.write', 'Hand over finished posts of your run. The Hub checks text length, sizes, times and wording, then schedules them in Buffer or sends them for approval. All or nothing: on issues nothing is saved.',
  obj({ ...RUN, posts: { type: 'array', items: { type: 'object' }, description: '[{channel, publish_at (one of free_slots; not for blog_social), text, media: [{url, alt, thumbnail_ms?}], thread?: [{text, media}] (X only), pillar, concept, sound, promotional, topic_id? (the planned social topic this post was made from, from work.planned_topics)}]. Media are files on the NX media storage (NX Blog render_image or get_media_upload_url); the Hub reads the real size of each file.' } }, ['run_id', 'claim', 'posts']), (a, x) => CT.submitPosts(a, x));
tool('submit_article_edit', 'content.write', 'Hand over the edit a person asked for in /admin (a run whose work has `article`). It is saved as a proposal; nothing on the blog changes until a person accepts it.',
  obj({ ...RUN, edits: { type: 'array', items: { type: 'object' }, description: '[{lang, body (the full new Markdown), fields? (only those that changed: title, description, summary, takeaways, category, tags, faq, coverAlt), summary (one Arabic line: what changed)}]' } }, ['run_id', 'claim', 'edits']), (a, x) => CT.submitEdit(a, x));
tool('complete_content_run', 'content.write', 'Close your run with a short Arabic report. Use status failed, with the reason, when the work could not be finished.',
  obj({ ...RUN, status: { type: 'string', enum: ['done', 'failed'] }, report: { type: 'string' } }, ['run_id', 'claim', 'status', 'report']), (a, x) => CT.completeRun(a, x));

// ---------------- Audit ----------------
tool('list_audit_log', 'audit.read', 'The latest 200 audit entries (who did what, before and after), optionally for one entity type and id.',
  obj({ entity_type: { type: 'string' }, entity_id: { type: 'string' } }), async (a, x) => {
    requirePerm(a, 'audit.read');
    const { query } = require('../db/pool');
    const args = []; let w = 'true';
    if (x.entity_type) { args.push(x.entity_type); w += ` AND entity_type=$${args.length}`; }
    if (x.entity_id) { args.push(String(x.entity_id)); w += ` AND entity_id=$${args.length}`; }
    return { items: (await query(`SELECT id, at, actor_type, actor_label, channel, action, entity_type, entity_id, before, after, meta FROM audit_logs WHERE ${w} ORDER BY id DESC LIMIT 200`, args)).rows };
  });


// ---------------- Social Intelligence Center (owner 6.163) ----------------
// Free-only Monid tools. Every run passes quota reserve/commit/release and
// maxCost=0; cached, empty and failed calls consume nothing.
const VF_IN = { query:{type:'string'}, handle:{type:'string'}, url:{type:'string'}, limit:{type:'integer'},
  postedWithin:{type:'string'}, sort:{type:'string'}, input:{type:'object'},
  urgent:{type:'boolean'}, force_refresh:{type:'boolean'}, idempotency_key:{type:'string'} };
const vfRun=(provider,endpoint)=>(a,x)=>VF.runTool(a,{provider,endpoint,
  input:{...(x.input||{}),...(x.query?{query:x.query}:{}),
    ...(x.handle?{handle:String(x.handle).replace(/^@/,''),username:String(x.handle).replace(/^@/,''),account:x.handle}:{}),
    ...(x.url?{url:x.url}:{}),...(x.limit?{limit:Math.min(20,x.limit)}:{}),
    ...(x.postedWithin?{postedWithin:x.postedWithin}:{}),...(x.sort?{sort:x.sort}:{})},
  urgent:x.urgent,force_refresh:x.force_refresh,idempotency_key:x.idempotency_key});
tool('verify_quota_status','verify.read','Social Intelligence Center quota: remaining today/hour per platform and group, reset 03:00 Riyadh, Monid key configured (never the key), catalog check state.',obj({}),async(a)=>({ok:true,...await VF.quota()}));
tool('verify_catalog','verify.read','All 56 free Monid endpoints registered in NX with Arabic usage instructions, limits and $0 price. Paid tools are never enabled.',obj({}),(a)=>VF.catalog(a));
tool('verify_claim','verify.run','Composite verification of a claim, URL or topic. Call with plan_only=true first to see declared quota cost, then without it to execute and save evidence with a transparent confidence verdict.',obj({claim:{type:'string'},query:{type:'string'},url:{type:'string'},title:{type:'string'},kind:{type:'string'},plan_only:{type:'boolean'},idempotency_key:{type:'string'}}),(a,x)=>VF.verifyClaim(a,x));
const VF_PLAT={tiktok:'/free/tiktok',youtube:'/free/youtube',reddit:'/free/reddit',instagram:'/free/instagram',linkedin:'/free/linkedin'};
tool('social_search','verify.run','Search TikTok/YouTube/Reddit by keyword, window and sort. One quota unit only on a real result.',obj({platform:{type:'string',enum:['tiktok','youtube','reddit']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+'/search')(a,x));
tool('social_profile','verify.run','Public profile/channel/account on TikTok, YouTube, Instagram, Reddit or LinkedIn.',obj({platform:{type:'string',enum:['tiktok','youtube','instagram','reddit','linkedin']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+(x.platform==='youtube'?'/channel':x.platform==='reddit'?'/user':x.platform==='linkedin'?'/enrich':'/profile'))(a,x));
tool('social_posts','verify.run','Latest posts/videos/reels/subreddit posts for an account or community.',obj({platform:{type:'string',enum:['tiktok','youtube','instagram','reddit']},kind:{type:'string',enum:['posts','reels']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+(x.platform==='tiktok'?'/videos':x.platform==='youtube'?'/channel-videos':x.platform==='reddit'?'/subreddit-posts':x.kind==='reels'?'/reels':'/posts'))(a,x));
tool('social_post','verify.run','Details of one TikTok/YouTube/Reddit post by URL.',obj({platform:{type:'string',enum:['tiktok','youtube','reddit']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+(x.platform==='reddit'?'/post':'/video'))(a,x));
tool('social_comments','verify.run','Comments on one TikTok/YouTube/Instagram/Reddit post.',obj({platform:{type:'string',enum:['tiktok','youtube','instagram','reddit']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+'/comments')(a,x));
tool('social_transcript','verify.run','Transcript of one TikTok or YouTube video.',obj({platform:{type:'string',enum:['tiktok','youtube']},...VF_IN},['platform']),(a,x)=>vfRun('sft',VF_PLAT[x.platform]+'/transcript')(a,x));
tool('people_search','verify.people','Restricted: find people by professional description. Public professional data only, fully audited, 30/day and 3/min.',obj(VF_IN),vfRun('sft','/free/people/search-by-description'));
tool('people_enrich','verify.people','Restricted: enrich one professional profile. Public professional data only, fully audited, 30/day and 3/min.',obj(VF_IN),vfRun('sft','/free/people/enrich'));
tool('web_search','verify.run','TinyFish free web/news/research search for cross-verification.',obj(VF_IN),vfRun('tinyfish','/free/search'));
tool('web_fetch','verify.run','TinyFish free fetch of selected public URLs (SSRF-guarded, up to 10 URLs, quota per URL).',obj({urls:{type:'array',items:{type:'string'}},...VF_IN}),(a,x)=>VF.runTool(a,{provider:'tinyfish',endpoint:'/free/fetch',input:{urls:x.urls||(x.url?[x.url]:[]),...(x.input||{})},urgent:x.urgent,force_refresh:x.force_refresh,idempotency_key:x.idempotency_key}));
tool('crypto_snapshot','verify.run','DefiLlama free snapshot: chains TVL by default, or a named free endpoint from verify_catalog. Timestamped, not investment advice.',obj({endpoint:{type:'string'},...VF_IN}),(a,x)=>vfRun('defillama',x.endpoint||'/free/v2/chains')(a,x));
tool('verify_get_result','verify.read','Saved evidence result by id or ref, no quota consumed.',obj({id:{type:['string','integer']}},['id']),(a,x)=>VF.getResult(a,x.id));
tool('verify_list_investigations','verify.read','Saved investigations with verdicts and evidence ids, no quota consumed.',obj({}),(a)=>VF.listInvestigations(a));
tool('verify_watchlists','verify.read','List watchlists, or create/delete one with action and verify.watch permission.',obj({action:{type:'string',enum:['list','create','delete']},id:{type:'integer'},name:{type:'string'},query:{type:'string'},kind:{type:'string'},platforms:{type:'array',items:{type:'string'}},cadence:{type:'string'}}),(a,x)=>VF.watchlists(a,x,x.action==='create'?'POST':x.action==='delete'?'DELETE':'GET'));


// ---------------- Company: compliance & tender opportunities (owner 6.170, polished 6.171, executor pass 6.173, source links 6.174) ----------------
tool('get_tender_search_instructions', 'tenders.read',
  'MANDATORY FIRST STEP before searching for tender opportunities: read the owner\'s binding search instructions (free-text instructions, include/exclude keywords, activities, regions, sources, estimated-value range, minimum days to deadline, scoring guidance, exclusions, required output fields) and OBEY them while searching. Do not search, score or record opportunities before reading this, and never record an opportunity that violates an exclusion. The result also carries settings.source_links: the owner extra source websites — CUMULATIVE with the written instructions and structured fields, never alternative: check EVERY enabled source link on every search/pass in addition to everything else; sources only add where to look and never override the written scope (IT/telecom only, exclusions, dedupe bind every result); if a source is unreachable or login-walled, note it in the pass summary and continue. The result also carries settings.executor: the refresh cadence the owner set for the executor pass (daily/weekly/custom hours), last pass and next_due_at. Whenever you pass by the Hub and executor.due_now is true, run the update in that same pass (search, upsert, then record_tender_executor_pass with sources_checked); if due_now is false and the owner did not ask, do not re-search.',
  obj({}), (a) => CO.tenderSearchInstructions(a));
tool('get_tender_executor_status', 'tenders.read',
  'Executor pass status for «فرص المناقصات» (owner 6.173): whether the opportunities refresh is enabled, its cadence (daily/weekly/custom every N hours), the last pass time and result (found/added), next_due_at, due_now and pending_request (the owner asked from the panel for a pass now, with an optional note — recording the pass clears it). Check this whenever you pass by the Hub: if due_now is true or pending_request is set, read get_tender_search_instructions, search, upsert every matching opportunity, then record_tender_executor_pass. If due_now is false and the owner did not ask for a search, skip the tender update.',
  obj({}), (a) => CO.tenderExecutorStatus(a));
tool('record_tender_executor_pass', 'tenders.write',
  'Record a completed executor pass over tender opportunities: call AFTER searching per get_tender_search_instructions (written instructions + structured fields + EVERY enabled source link, cumulatively) and upserting what you found, whenever the refresh was due (executor.due_now) or the owner asked for a search. found_count = matching opportunities seen, added_count = newly recorded ones (deduped updates do not count as added), summary = one short line (note any source that was unreachable or login-walled), sources_checked = names/URLs of the sources you actually checked. This stamps the last pass and computes the next due time from the owner cadence.',
  obj({ found_count: { type: 'integer', minimum: 0 }, added_count: { type: 'integer', minimum: 0 },
    summary: { type: 'string' }, sources_checked: { type: 'array', items: { type: 'string' },
      description: 'Source names/URLs actually checked this pass (every enabled source link plus any other source searched).' } },
    ['found_count', 'added_count']),
  (a, x) => CO.recordTenderExecutorPass(a, x));
tool('list_tender_opportunities', 'tenders.read',
  'List recorded tender opportunities («فرص المناقصات») with fit score, submission deadline and days remaining. Filter by status/type (competition/direct_purchase/other)/source/region/entity/min_score/deadline window/search; sort by score (default), deadline or newest. Check this before adding, to avoid duplicates.',
  obj({ status: { type: 'string', enum: CO.TENDER_STATUS }, source: { type: 'string' }, tender_type: { type: 'string', enum: CO.TENDER_TYPES }, region: { type: 'string' }, entity: { type: 'string' }, min_score: { type: 'integer', minimum: 0, maximum: 100 }, deadline_days: { type: 'integer', description: 'Closing within N days; negative means already closed.' }, q: { type: 'string' }, sort: { type: 'string', enum: ['score', 'deadline', 'newest'] } }),
  (a, x) => CO.listTenders(a, x));
tool('get_tender_opportunity', 'tenders.read',
  'Full details of one tender opportunity by id, including requirements, documents, timeline, score reasons, risks and the owner notes.',
  obj({ id: { type: 'integer' } }, ['id']), (a, x) => CO.getTender(a, x.id));
tool('upsert_tender_opportunity', 'tenders.write',
  'Create or update a tender opportunity found while obeying get_tender_search_instructions. Deduped: the same source+external_ref, or the same source_url, updates the existing record instead of duplicating it, and a deduped update never resets the owner pipeline status unless you pass status explicitly. Copy only what the source states — never invent a value, deadline, requirement or eligibility; leave unknown fields empty. fit_score is 0-100 with score_reasons explaining it under the owner scoring guidance.',
  obj({ id: { type: 'integer', description: 'Existing id to update; omit for create/dedupe.' },
    title: { type: 'string' }, entity: { type: 'string', description: 'Buying entity.' },
    source: { type: 'string', description: 'Platform/source name, e.g. اعتماد (Etimad).' }, external_ref: { type: 'string', description: 'Reference number on the source platform.' },
    source_url: { type: 'string' }, tender_type: { type: 'string', enum: CO.TENDER_TYPES },
    activity: { type: 'string' }, region: { type: 'string' }, description: { type: 'string' }, scope: { type: 'string' },
    requirements: { type: 'array', items: { type: 'string' } }, documents: { type: 'array', items: { type: 'string' } },
    eligibility: { type: 'string' },
    published_at: { type: 'string', description: 'ISO date/time.' }, questions_deadline: { type: 'string' },
    submission_deadline: { type: 'string' }, opening_at: { type: 'string' },
    document_price: { type: 'string', description: 'Decimal string.' }, estimated_value: { type: 'string', description: 'Decimal string, only if the source states it.' },
    currency: { type: 'string' }, fit_score: { type: 'integer', minimum: 0, maximum: 100 },
    score_reasons: { type: 'array', items: { type: 'string' } }, risks: { type: 'array', items: { type: 'string' } },
    next_step: { type: 'string' }, status: { type: 'string', enum: CO.TENDER_STATUS } }, ['title']),
  (a, x) => CO.upsertTender(a, x));
tool('add_tender_note', 'tenders.write',
  'Add a note to a tender opportunity (visible on its details page in the panel).',
  obj({ id: { type: 'integer' }, body: { type: 'string' } }, ['id', 'body']),
  (a, x) => CO.addTenderNote(a, x.id, x.body));
tool('update_tender_status', 'tenders.write',
  'Move a tender opportunity in the pipeline: new, reviewing, interested, preparing, submitted, won, lost, excluded, expired.',
  obj({ id: { type: 'integer' }, status: { type: 'string', enum: CO.TENDER_STATUS } }, ['id', 'status']),
  (a, x) => CO.updateTenderStatus(a, x.id, x.status));
tool('delete_tender_opportunity', 'tenders.manage',
  'PERMANENTLY delete a tender opportunity and its notes (tenders.manage; owner only in practice). Only on the owner explicit instruction naming the opportunity.',
  obj({ id: { type: 'integer' } }, ['id']), (a, x) => CO.deleteTender(a, x.id));
tool('update_tender_search_instructions', 'tenders.manage',
  'Save the owner binding tender-search instructions (tenders.manage). Partial updates merge over the current settings (or the owner defaults when nothing was saved yet). source_links sets the extra source websites [{name,url,enabled,note}] (validated and deduped by normalized URL; cumulative with the written instructions — every enabled link is checked on every pass, scope restrictions still bind). Only on the owner explicit instruction; afterwards every assistant must re-read get_tender_search_instructions before searching.',
  obj({ instructions: { type: 'string' }, include_keywords: { type: 'array', items: { type: 'string' } },
    exclude_keywords: { type: 'array', items: { type: 'string' } }, activities: { type: 'array', items: { type: 'string' } },
    regions: { type: 'array', items: { type: 'string' } }, sources: { type: 'array', items: { type: 'string' } },
    min_estimated_value: { type: 'string' }, max_estimated_value: { type: 'string' },
    min_days_to_deadline: { type: 'integer', minimum: 0, maximum: 3650 },
    scoring_guidance: { type: 'string' }, exclusions: { type: 'string' },
    required_output_fields: { type: 'array', items: { type: 'string' } },
    source_links: { type: 'array', items: { type: 'object', properties: {
      name: { type: 'string', description: 'Optional; defaults to the host.' },
      url: { type: 'string' }, enabled: { type: 'boolean' }, note: { type: 'string' } },
      required: ['url'] } } }),
  (a, x) => CO.saveTenderSettings(a, x));
tool('list_compliance_items', 'compliance.read',
  'List company compliance records («الامتثال والتشغيل»): records/licences, subscriptions, contracts/obligations, each with expiry date, days_remaining and urgency (expired/urgent/soon/ok/no-date), plus a summary with the next expiry. Filter by category, urgency or search.',
  obj({ category: { type: 'string', enum: CO.CATEGORIES }, urgency: { type: 'string', enum: ['expired', 'urgent', 'soon', 'ok', 'no-date', 'closed'] }, q: { type: 'string' } }),
  (a, x) => CO.listCompliance(a, x));
tool('upsert_compliance_item', 'compliance.write',
  'Create or update a compliance/renewal record (licence, subscription, contract, obligation). With an id it updates that record; with category+reference_number matching an existing record it updates it instead of duplicating. Dates are YYYY-MM-DD; amount is a decimal string. Never invent a licence number, date or amount — record only what the owner or a document states.',
  obj({ id: { type: 'integer' }, category: { type: 'string', enum: CO.CATEGORIES }, item_type: { type: 'string', description: 'Free-text type; subscriptions are NOT limited to domain/hosting — any service name fits.' },
    title: { type: 'string' }, issuer: { type: 'string' }, reference_number: { type: 'string' },
    issue_date: { type: 'string' }, expiry_date: { type: 'string' }, reminder_days: { type: 'integer', minimum: 0, maximum: 3650 },
    amount: { type: 'string' }, currency: { type: 'string' },
    billing_cycle: { type: 'string', enum: ['', 'once', 'monthly', 'quarterly', 'semiannual', 'annual', 'biennial', 'other'] }, plan: { type: 'string', description: 'Free-text plan/package name for subscriptions.' },
    status: { type: 'string', enum: ['active', 'pending', 'archived', 'cancelled'] }, responsible: { type: 'string' },
    url: { type: 'string' }, document_url: { type: 'string' }, notes: { type: 'string' }, auto_renew: { type: 'boolean' } },
  ['category', 'title']), (a, x) => CO.upsertCompliance(a, x));

module.exports = { TOOLS: t };
