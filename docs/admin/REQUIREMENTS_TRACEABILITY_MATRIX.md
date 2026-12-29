# Requirements Traceability Matrix (RTM)

Source: [`NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](NX_BUSINESS_HUB_MASTER_SPECIFICATION.md).
Plan: [`MASTER_IMPLEMENTATION_PLAN.md`](MASTER_IMPLEMENTATION_PLAN.md).

**ID** = `R-<spec section>-<n>`. **MS** = milestone (M0–M9 in Spec Phase 1, P2 = Spec Phase 2,
FR = future module: architecture readiness only, as the Spec instructs).
**Test** = acceptance test ID (`AT-*` = automated in `backend/test/`, `S29-*` / `S61-*` = Spec
acceptance scenario, `REV` = documented review, `STG` = staging verification).

**Status:** `Done` (implemented + tested) · `Partial` (started, gaps listed) · `Planned` ·
`P2` (Spec puts it in Phase 2) · `FR` (Spec: prepare only) · `Blocked` (needs owner input/authorisation) ·
`Changed` (owner changed the requirement; the reason is in Notes).

Automated tests live in `backend/test/hub-landing.test.js` (M1/M2) and `backend/test/hub-admin.test.js` (M2b, `AT-ADMIN`) and `backend/test/hub-tracking.test.js` (M3, `AT-TRK`), real PostgreSQL;
each test name lists the S29 / R- ids it covers. Last run 2026-12-12: 66/66 pass.

Rule: no requirement is removed. A requirement that changes scope gets a note with the reason.

---

## Vision & governance (header, §26, §30, §59, §62)

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-00-01 | One integrated project, one unified backend (Business Hub) | core | M1 | REV | Partial | D-01; M1 core + M2 landing live in backend/; tracking/leads/affiliate/payments follow in M3-M6 |
| R-00-02 | Phase 1 modules: Admin Dashboard, Landing Engine, Campaigns, Affiliate Program, Affiliate Portal, Tracking & Attribution, Dynamic Forms, Leads, Basic Customer & Opportunity, Payment Records, Referrals, Commissions, Analytics, Notifications, API & Webhooks, MCP | all | M1–M7 | S29, S61 | Done | All Phase 1 modules delivered M1–M8 with admin screens, MCP tools and end-to-end tests |
| R-00-03 | Prepare (not build) orders, e-payments, invoices, subscriptions, contracts, quotes, customer portal, communication, support, CMS | core | FR | REV | Prepared | Seams listed in BUSINESS_MODULES_ROADMAP.md; nothing built (by design) |
| R-00-04 | Keep existing site + blog and all their functions | ops | all | S29-20, S61-I8 | Done | blog/ untouched; site pages only changed for affiliate links and the Hub form/beacon calls; every internal link checked (hub-acceptance) |
| R-00-05 | Landing hub at `/landing`, pages at `/landing/{slug}` | landing | M2 | AT-LP-URL | Done | D-02/D-04 host decision. Owner 6.23: hub redesigned in the campaign design system; published public pages listed automatically (hub-site.test.js). |
| R-00-06 | `landing.nx.sa` and `www.landing.nx.sa` redirect to main path | ops | M3 | S29-08 | Changed | Owner decision 2026-12-11 (D-14): no subdomains at all; everything under nx.sa paths. landing.nx.sa is not created, so no redirect is needed. Re-open if a subdomain is ever added. |
| R-00-07 | Replace old `/affiliate` program fully, keep the public URL, support register/login/dashboard routes | affiliates | M5/M8 | AT-AFF, AT-SITE (hub-site.test.js) | Done | Hub serves /affiliate (public, terms, register, login, dashboard). Old static /ar|en/affiliate pages, portal JS/CSS and the old legal terms page deleted (owner approval 2026-12-12); links moved; 301 map in DEPLOY_HUB.md. |
| R-00-08 | Audit + migrate existing accounts, codes, referrals, balances before removing old implementation | migration | M8 | S61-I7 | Changed | Owner 2026-12-12 (D-15): no real legacy data. Legacy API, routes and 9 tables retired; migration 009 drops the tables. |
| R-00-09 | Public sites, admin, affiliate portal, MCP, APIs share services/data/permissions | core | M1 | AT-AFF (hub-affiliates.test.js), AT-CORE-SHARED | Done | Admin, MCP and the affiliate portal all call the same affiliates/tracking/leads services and DB. |
| R-00-10 | Affiliate code per approved affiliate; all eligible published pages auto-listed with personalised link; 90-day tracking; success only on actual qualifying payment; commission on collected amounts | affiliates | M5/M6 | AT-FIN (hub-finance.test.js), AT-AFF | Done | Success only on confirmed payment and commission on net collected amounts: M6. |
| R-00-11 | Master Implementation Plan + RTM linking each requirement to ID, module, phase, acceptance test, status | docs | M0 | REV | Done | this file |
| R-00-12 | Document decisions, business rules, data, APIs, MCP, permissions | docs | all | REV | Partial | |
| R-00-13 | Test on Staging, keep site/blog stable | ops | M9 | STG | Blocked | Staging resource to be created by owner |
| R-00-14 | Mock data / cosmetic UIs are not delivery | all | all | REV | Done | Every screen calls real services with DB, permissions and audit; tests run against real PostgreSQL |
| R-00-15 | No AI API for programmable functions | all | all | REV | Done | No AI provider SDK or key in the Hub; rendering, attribution, commissions and analytics are code |
| R-00-16 | No data deletion, production deploy, DNS change, or real money operation without authorisation | ops | all | REV | Done | Nothing merged, deployed or deleted without the owner; legacy deletion and cut-over await approval |
| R-00-17 | Final report: features, decisions, DB, migration, admin, affiliate portal, MCP, attribution rules, payment/commission workflow, tests, security, configuration, limitations, future readiness | docs | M9 | REV | Done | docs/admin/FINAL_REPORT.md |
| R-00-18 | Spec kept as permanent reference and referenced in CLAUDE.md | docs | M0 | REV | Done | |
| R-00-19 | D-22: the main site's own pages under `/admin` and MCP, step by step (owner 6.28) | site | D-22 | AT-SITE-PAGES (hub-site-pages.test.js) | Partial | Home page (ar, en) importable, editable, previewable, publishable; other sections follow. Blocks are validated site markup rather than landing components (Spec §06 "no unrestricted HTML") to keep the existing design identical: scripts, handlers, frames and script URLs are refused (SITE_PAGES.md).; page stylesheets (`styles`) and home v2 design (owner 6.29, 6.30) Services started (owner 6.35): service-v2 design layer and the "Platform development" page as drafts.; solution v2 layer and plate-market page, import carries page stylesheets (owner 6.36) |

## Part I — Campaign Engine

### §01–§02 Expertise & strategic goals

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-01-01 | Output quality at world-class level, not template-like or "AI-looking" | landing | M2 | REV + quality gate | Partial | encoded in standards docs + gate; Component library + standards + quality gate; real quality proven on first pages. 2026-12-12: split hero journey visual, balanced grids, campaign cards on /affiliate, bilingual proof fields (hub-components.test.js). 2026-12-13 (owner 6.18): campaign design system page.css, cinematic hero, interactive components (ticker, countdown, flow, tabs, qualifier), autoplay motion video, partner band + affiliate share kit. 2026-12-15 (owner 6.56): owner-edited landing design guide in /admin, mandatory for every MCP client (hub-guide.test.js). 2026-12-15 (owner 6.61): identity tokens in the guide drive page.css through /landing/_a/identity.css (no yellow, H1 ceiling) |
| R-02-01 | Create marketing pages from natural language via MCP without code changes | mcp, landing | M2 | S29-01 | Done | |
| R-02-02 | Convert visitors to leads and deals | forms, crm | M4 | AT-LEAD (hub-leads.test.js) | Partial | Forms → leads → customer + opportunity done (M4); deals/payments in M6 |
| R-02-03 | Receive ad/social campaign traffic | tracking | M3 | AT-TRK-UTM | Done | UTM/click ids/ref on landing and site pages, short links per channel, per-source analytics |
| R-02-04 | Organic search traffic | landing SEO | M2 | S29-10 | Partial | SEO foundations done (SSR, meta, sitemap, JSON-LD); traffic outcome measured after launch |
| R-02-05 | AI answer-engine visibility | landing SEO | M2 | REV | Partial | Answer-first structure + JSON-LD done; visibility measured after launch |
| R-02-06 | Measure and improve campaigns continuously | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | /admin Analytics (funnel, breakdowns, filters) + page analytics tab + MCP analytics tools |
| R-02-07 | Growing owned library of marketing assets | landing | M2 | REV | Partial | Pages, revisions, knowledge base and media registry stored; library UI in M7 |
| R-02-08 | Success = measurable business results | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | Collected money, customers and ROI per campaign/page/affiliate (§54) |

### §03 Study existing project first

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-03-01 | Audit architecture, stack, DB, blog, MCP, auth, media, storage/CDN, APIs, design system, SEO, analytics, integrations, deployment, docs | docs | M0 | REV | Done | CURRENT_SYSTEM_AUDIT.md |
| R-03-02 | Reuse existing components/services; do not rebuild what exists | all | all | REV | Partial | |
| R-03-03 | No new tech/dependencies without engineering reason | all | all | REV | Done | No new runtime dependency added after M1 (Express, pg, helmet, rate-limit, cookie-parser); Playwright only for local checks |
| R-03-04 | Keep site, blog and services stable | ops | all | S29-20 | Done | Hub is a separate service; rollback = remove nginx location (DEPLOY_HUB.md) |

### §04 URLs & domains

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-04-01 | Hub at `/landing` | landing | M2 | AT-LP-HUB | Done | |
| R-04-02 | Independent URL per page `/landing/{slug}` | landing | M2 | AT-LP-URL | Done | |
| R-04-03 | Main path is canonical | landing SEO | M2 | AT-LP-SEO | Done | |
| R-04-04 | Subdomains 301 to main path, keep path + UTM + ref params | ops | M3 | S29-08, S29-09 | Blocked | DNS/nginx approval |
| R-04-05 | Single source of content, no duplicated pages or databases | landing | M2 | AT-LP-URL | Done | |
| R-04-06 | Create/edit/publish without rebuild or redeploy | landing | M2 | S29-21 | Done | D-03 |

### §05 Landing Pages Hub

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-05-01 | Professional hero, strong headline, marketing description | landing | M2 | AT-LP-HUB | Done | editable via `update_landing_hub` |
| R-05-02 | Pages as cards: cover, title, short description, campaign type + category, CTA per card | landing | M2 | AT-LP-HUB | Done | |
| R-05-03 | Featured campaigns | landing | M2 | AT-LP-HUB | Done | |
| R-05-04 | Categories and filters | landing | M2 | AT-LP-HUB | Done | |
| R-05-05 | Search inside pages | landing | M2 | AT-LP-HUB | Done | server-side `?q=` (crawlable) |
| R-05-06 | Order by priority or date | landing | M2 | AT-LP-HUB | Done | |
| R-05-07 | Valuable internal links | landing | M2 | REV | Partial | Hub links to pages + breadcrumbs; related-pages block planned with analytics (M7) |
| R-05-08 | Crawlable pagination | landing | M2 | AT-LP-HUB | Done | `?page=N` real links |
| R-05-09 | Published public pages appear automatically | landing | M2 | S29-06 | Done | |
| R-05-10 | Unlisted pages: reachable by URL, absent from hub | landing | M2 | S29-07 | Done | |
| R-05-11 | Hub visibility separate from indexing setting | landing | M2 | AT-LP-VIS | Done | |
| R-05-12 | Hub is itself a strong marketing page | landing | M2 | REV | Partial | Hub hero/copy editable via update_landing_hub; editorial quality depends on content |

### §06 Dynamic builder

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-06-01 | Modular component-based architecture, no fixed template | landing | M2 | S29-02 | Done | |
| R-06-02 | AI controls structure, section selection, ordering, layout variants | landing | M2 | AT-LP-SECT | Done | |
| R-06-03 | AI controls typography, color schemes, backgrounds, visual hierarchy | landing | M2 | AT-LP-DESIGN | Done | token-based enums |
| R-06-04 | AI controls media placement, CTA placement, alignment, spacing/density | landing | M2 | AT-LP-DESIGN | Done | |
| R-06-05 | AI controls navigation visibility, form placement, responsive behaviour, animation | landing | M2 | AT-LP-DESIGN | Done | Form placement via lead_form sections (inline/split/multi_step) added in M4 |
| R-06-06 | Structured content schemas, safe reusable components | landing | M2 | AT-LP-SCHEMA | Done | |
| R-06-07 | No unrestricted JS/HTML/CSS injection | landing | M2 | AT-LP-XSS | Done | |
| R-06-08 | Balance creativity vs. quality, security, brand | landing | M2 | REV | Partial | Schema limits + quality gate + standards; final judgement is editorial review |
| R-06-09 | Pages must not look identical with only text changed | landing | M2 | S29-02 | Done | |

### §07 Page types

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-07-01 | Types: product, SaaS, service, direct sales, promotional offer, lead gen, industry-specific, paid ads, product launch, demo booking, consultation booking, comparison, partnership, waitlist, event/webinar, limited-time | landing | M2 | AT-LP-TYPES | Done | `page_type` enum |
| R-07-02 | Strategy/design/content chosen per type, not one structure | landing, docs | M2 | REV | Done | playbook per type |

### §08 Component library

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-08-01 | Hero section (with design variants) | landing | M2 | AT-LP-COMP | Done | |
| R-08-02 | Announcement bar | landing | M2 | AT-LP-COMP | Done | |
| R-08-03 | Powerful headline / supporting subheadline / UVP | landing | M2 | AT-LP-COMP | Done | part of hero + `headline` |
| R-08-04 | Product showcase | landing | M2 | AT-LP-COMP | Done | |
| R-08-05 | Video hero | landing | M2 | AT-LP-COMP | Done | hero variant |
| R-08-06 | Split hero | landing | M2 | AT-LP-COMP | Done | hero variant |
| R-08-07 | Problem-oriented hero | landing | M2 | AT-LP-COMP | Done | hero variant |
| R-08-08 | Offer-oriented hero | landing | M2 | AT-LP-COMP | Done | hero variant |
| R-08-09 | Customer pain points | landing | M2 | AT-LP-COMP | Done | |
| R-08-10 | Problem & solution | landing | M2 | AT-LP-COMP | Done | |
| R-08-11 | Benefits grid | landing | M2 | AT-LP-COMP | Done | |
| R-08-12 | Features grid | landing | M2 | AT-LP-COMP | Done | |
| R-08-13 | Business outcomes | landing | M2 | AT-LP-COMP | Done | |
| R-08-14 | Before & after | landing | M2 | AT-LP-COMP | Done | |
| R-08-15 | How it works | landing | M2 | AT-LP-COMP | Done | |
| R-08-16 | Product screenshots | landing | M2 | AT-LP-COMP | Done | |
| R-08-17 | Product demonstration (video) | landing | M2 | AT-LP-COMP | Done | Owner 6.73: `stories` circles with a full-screen 9:16 story player and a form CTA (hub-components.test.js) |
| R-08-18 | Industry use cases | landing | M2 | AT-LP-COMP | Done | |
| R-08-19 | Comparison tables | landing | M2 | AT-LP-COMP | Done | |
| R-08-20 | Interactive product showcase | landing | P2 | AT-LP-COMP | Done | §28 Phase 2 "advanced interactive components"; owner 6.166: `macbook_scroll` stacked laptops opening with the scroll, real screenshots in the frame (hub-components.test.js) |
| R-08-21 | ROI calculator | landing | P2 | — | P2 | §28 Phase 2 |
| R-08-22 | Cost saving calculator | landing | P2 | — | P2 | §28 Phase 2 |
| R-08-23 | Verified testimonials (only from knowledge base, verified flag) | landing | M2 | AT-LP-CLAIMS | Done | |
| R-08-24 | Customer logos | landing | M2 | AT-LP-COMP | Done | |
| R-08-25 | Case studies | landing | M2 | AT-LP-COMP | Done | |
| R-08-26 | Verified statistics (source required) | landing | M2 | AT-LP-CLAIMS | Done | |
| R-08-27 | Social proof | landing | M2 | AT-LP-COMP | Done | |
| R-08-28 | Security & compliance | landing | M2 | AT-LP-COMP | Done | |
| R-08-29 | Certifications | landing | M2 | AT-LP-COMP | Done | |
| R-08-30 | Integrations | landing | M2 | AT-LP-COMP | Done | |
| R-08-31 | Objection handling | landing | M2 | AT-LP-COMP | Done | |
| R-08-32 | FAQ (+ FAQPage JSON-LD when appropriate) | landing | M2 | AT-LP-COMP | Done | |
| R-08-33 | Primary / secondary CTA | landing | M2 | AT-LP-COMP | Done | |
| R-08-34 | Sticky mobile CTA | landing | M2 | AT-LP-COMP | Done | page design option |
| R-08-35 | Pricing cards (approved prices only) | landing | M2 | AT-LP-COMP | Done | Owner 6.71: approved = live in /admin → الأسعار والباقات (pricing.publish); Claude proposes drafts only (hub-pricing.test.js) |
| R-08-36 | Offer section | landing | M2 | AT-LP-COMP | Done | Owner 6.168: optional structured `price {current, was, currency, label, note, badge}` as a designed block under its own heading (was struck through, derived saving chip); countdown opt-in `inline_phrase` coloured text countdown in parentheses with ended state (hub-components.test.js) |
| R-08-37 | Lead capture form | landing, forms | M4 | AT-LEAD (hub-leads.test.js) | Done | lead_form renders the real form; works with and without JS. Owner 6.70: contact form experience (chips, +966 prefix, counter, busy label, success card buttons); path picker and quiz answers prefill it. Owner 6.169: journey variant simplified to at most three fast stations (need/contact/summary), same destination and core fields, blueprint hidden on mobile |
| R-08-38 | Multi-step form | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | variant multi_step (steps of three fields, per-step validation). Owner 6.168: variant `journey` — same form/action/fields/validation/success as a customer-journey assistant (metro map, story stations audience/branches/current_site/message/company/contact/summary, live blueprint, keywords, summary with edit, no-JS submittable; hub-components.test.js) |
| R-08-39 | WhatsApp CTA | landing, forms | M4 | AT-LEAD (hub-leads.test.js) | Done | WhatsApp CTA adds an NX-WA reference via /t/wa |
| R-08-40 | Book a demo / request a quote / book a consultation / free trial | landing | M2 | AT-LP-COMP | Done | Form CTAs (action form) now validated and live |
| R-08-41 | Final CTA | landing | M2 | AT-LP-COMP | Done | |
| R-08-42 | Thank-you page | landing, forms | M4 | AT-LEAD (hub-leads.test.js) | Done | success message or thank_you_path per form |
| R-08-43 | Multiple design variants for key components | landing | M2 | AT-LP-COMP | Done | |
| R-08-44 | Use only components that serve the journey | docs, gate | M2 | REV | Partial | Every section has a purpose field; filler detection is advisory (quality warnings) |

### §09 Marketing intelligence framework

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-09-01 | Campaign strategy fields: objective, ICP, persona, industry, pains, outcomes, awareness level, motivation, objections, search intent, traffic source, alternatives, USP, value proposition, offer strategy, proof, primary/secondary conversion goals, recommended structure, copy framework, art direction | landing | M2 | AT-LP-STRAT | Done | `strategy` JSON schema |
| R-09-02 | Strategy is the basis of the page (required before publish) | landing gate | M2 | AT-LP-GATE | Done | |
| R-09-03 | Awareness levels: unaware … most aware | landing | M2 | AT-LP-STRAT | Done | enum |
| R-09-04 | Funnel stage TOFU/MOFU/BOFU drives message, length, CTA | landing, docs | M2 | REV | Partial | funnel_stage field stored and checked; no automatic copy generation by design |

### §10 Copywriting standards

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-10-01 | Frameworks AIDA, PAS, FAB, BAB, JTBD, direct response, outcome-based, VPD, storytelling, objection handling, customer-centric; not mechanical | docs | M2 | REV | Partial | COPYWRITING_STANDARDS.md; copy_framework field + MARKETING_PLAYBOOK; applied by the AI author |
| R-10-02 | Mandatory content rules (hook, clarity in seconds, outcomes, benefits, objections, natural language, no clichés, Saudi market, scannable, length by complexity, message match) | docs, gate | M2 | REV | Partial | Rules in standards + quality review; not fully machine-checkable |
| R-10-03 | Never fabricate clients, testimonials, numbers, achievements, partnerships; no unverifiable claims | gate, knowledge | M2 | AT-LP-CLAIMS | Done | claims must reference knowledge entries |
| R-10-04 | Scarcity/urgency only if real (expiry date required for countdown/limited offer) | gate | M2 | AT-LP-GATE | Done | |

### §11 Sales funnel

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-11-01 | Journey stages Attention…Conversion, each section has a marketing function | landing | M2 | AT-LP-SECT | Partial | `purpose` per section; Section purpose enum enforced; journey coverage checked as warnings |
| R-11-02 | No filler sections | docs, gate | M2 | REV | Partial | Advisory check only |
| R-11-03 | Message match ad ↔ page ↔ offer ↔ CTA | docs | M2 | REV | Partial | traffic_source + message fields stored; match is judged in editorial review |
| R-11-04 | Different structures for paid, organic, retargeting, direct outreach | landing | M2 | REV | Partial | `traffic_source` in strategy; Standards describe structures per traffic source; not enforced in code |

### §12 CRO

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-12-01 | Primary conversion goal per page (quote, demo, consultation, WhatsApp, lead, trial, registration, subscription, purchase) | landing | M2 | AT-LP-GATE | Done | required to publish |
| R-12-02 | CRO practices list (above-fold value + CTA, hierarchy, minimal distraction, low-friction forms, strategic CTAs, mobile-first, trust, objections, offer clarity, next steps, transparent pricing, contextual CTA, sticky mobile CTA, thank-you pages) | landing, docs | M2 | AT-LP-GATE + REV | Done | Low-friction forms: minimal fields, half-width, inline errors, Saudi phone formats |
| R-12-03 | Specific CTA copy, not generic "Contact us" | gate | M2 | AT-LP-GATE | Done | warning on generic labels |
| R-12-04 | No assumed conversion rate; measure real data | analytics | M3 | REV | Done | Rates computed from stored counts only (analytics service); null when no data |

### §13 Visual design

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-13-01 | Premium, conversion-focused, editorial quality, hierarchy, typography, white space, responsive, mobile-first | landing | M2 | REV + STG | Partial | Design system reuses nx.css; visual QA on staging pending |
| R-13-02 | WCAG 2.2 AA | landing | M2 | AT-LP-A11Y | Partial | automated subset + review; Semantic HTML, alt text, focus styles, contrast tokens; formal WCAG 2.2 AA audit on staging pending |
| R-13-03 | Official NX identity (logo, colors, fonts) | landing | M2 | REV | Partial | uses nx.css tokens; Uses site logo/fonts/colour tokens from assets/css/nx.css |
| R-13-04 | Native Arabic RTL and English LTR | landing | M2 | S29-17 | Done | |
| R-13-05 | Art direction per campaign (enterprise, premium SaaS, minimalist, editorial, product-led, bold promo, industry, data-driven, cinematic) | landing | M2 | AT-LP-DESIGN | Done | `art_direction` enum → theme |
| R-13-06 | Avoid overuse of gradients, glassmorphism, generic illustrations, animations, decoration, repetitive cards, stock photos | docs, gate | M2 | REV | Partial | Guidance in LANDING_PAGE_DESIGN_SYSTEM; no gradients/glass components shipped |
| R-13-07 | Prefer real product images and approved assets | knowledge | M2 | REV | Partial | Media restricted to approved hosts (media.nx.sa); real images must be supplied |

### §14 SEO

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-14-01 | SSR, crawlable semantic HTML5 | landing | M2 | AT-LP-SEO | Done | |
| R-14-02 | Dynamic meta title/description, unique H1, heading hierarchy | landing | M2 | AT-LP-SEO | Done | |
| R-14-03 | SEO-friendly slugs | landing | M2 | AT-LP-SLUG | Done | Owner 6.22: campaign key of 2 to 5 English keywords from the title, `-en` pair for English, derived when omitted, quality warnings; the key is `utm_campaign` (hub-landing.test.js). |
| R-14-04 | Canonical URLs | landing | M2 | S29-10 | Done | |
| R-14-05 | Dynamic XML sitemap updated on publish/remove | landing | M2 | S29-11 | Done | `/landing/sitemap.xml`, also lists /affiliate and its terms (ar/en) |
| R-14-06 | robots.txt entries | ops | M3 | REV | Done | robots.txt: private Hub paths disallowed, /landing/sitemap.xml added |
| R-14-07 | Index/noindex controls | landing | M2 | AT-LP-VIS | Done | |
| R-14-08 | Internal linking, breadcrumbs (+ BreadcrumbList) | landing | M2 | AT-LP-SEO | Done | |
| R-14-09 | Image alt text (required by schema) | landing | M2 | AT-LP-SCHEMA | Done | |
| R-14-10 | Open Graph, social metadata | landing | M2 | S29-12 | Done | Falls back to the site og-cover image when a page sets none |
| R-14-11 | JSON-LD: Organization, WebPage, CollectionPage, ItemList, Service, SoftwareApplication, Product, Offer, BreadcrumbList, FAQPage; matching visible content only | landing | M2 | AT-LP-JSONLD | Done | |
| R-14-12 | hreflang for equivalent language versions | landing | M2 | AT-LP-SEO | Done | translation_group; self + x-default on every page incl. /affiliate and its terms (2026-12-12) |
| R-14-13 | Redirect management (slug changes keep old URLs) | landing | M2 | AT-LP-REDIR | Done | `landing_redirects` |
| R-14-14 | Search Console readiness, Core Web Vitals, orphan prevention, duplicate & cannibalization prevention | landing | M2 | AT-LP-SEO + REV | Partial | keyword overlap check in gate; Canonical, sitemap, orphan-free hub listing done; Search Console setup and CWV field data after launch |
| R-14-15 | SEO content strategy fields (primary/secondary/semantic/long-tail keywords, intents, queries, topics, internal links, overlap, unique value) | landing | M2 | AT-LP-STRAT | Partial | `seo_strategy`; SEO fields stored (primary keyword etc.); cannibalisation check on duplicate primary_keyword planned |
| R-14-16 | No keyword stuffing; no near-duplicate pages; real data only for volumes | gate, docs | M2 | REV | Partial | No volumes invented by design; near-duplicate detection planned |

### §15 AEO & GEO

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-15-01 | Answer-first, entity-based, semantic, clear definitions, question headings, concise answers, facts, original insight, verifiable info, consistent entity, topical authority, structured info, transparent business info, accurate specs, freshness, internal links | landing, docs | M2 | REV | Partial | `summary` field + FAQ; FAQ + answer-first components and standards; content-dependent |
| R-15-02 | Machine-readable NX ↔ products ↔ services ↔ sectors relations | landing | M2 | AT-LP-JSONLD | Partial | Organization/Service/SoftwareApplication JSON-LD; full entity graph later |
| R-15-03 | Key info available without JS | landing | M2 | AT-LP-SEO | Done | SSR |
| R-15-04 | Separate search/retrieval crawler policy from training policy | ops | M3 | REV | Done | robots.txt has separate groups for AI search/retrieval bots and AI training bots; training group can be changed alone |
| R-15-05 | No unproven GEO/AEO claims or guarantees | docs | M2 | REV | Partial | Standards forbid such claims; editorial |

### §16 Social & sharing

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-16-01 | Custom OG title/description/image, X card, WhatsApp/LinkedIn/Facebook previews | landing | M2 | S29-12 | Done | |
| R-16-02 | Campaign tracking URLs + UTM per channel (X, LinkedIn, Instagram, TikTok, Snapchat, WhatsApp, Email, Google Ads, Direct outreach) | tracking | M3 | AT-TRK-URL | Done | URL builder + short links per channel; channel list and UTM pairs in TRACKING_PARAMETER_STANDARDS.md |
| R-16-03 | AI customises sharing metadata per campaign | mcp | M2 | AT-MCP-LP | Done | |
| R-16-04 | Keep tracking params on redirects | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Tracking params kept on redirects |

### §17 Performance

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-17-01 | CWV targets LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 (p75 field data when available) | landing | M2 | STG | Partial | Small CSS/JS, SSR, explicit image sizes; CWV to be measured on staging |
| R-17-02 | Responsive images, WebP/AVIF, optimisation, CDN, caching, font optimisation, lazy loading, minimal JS, code splitting, query optimisation | landing | M2 | AT-LP-PERF + STG | Partial | Lazy loading, fetchpriority, width/height, caching done; image transforms (WebP/AVIF resize) not yet |
| R-17-03 | Reuse current media/storage (R2) | media | M2 | AT-MEDIA (hub-mail-storage.test.js) | Done | Direct upload from /admin → مكتبة الوسائط to the R2 bucket behind media.nx.sa (keys in /admin → الإعدادات → التخزين, secret sealed; R2_* env fallback). Type/size/alt checks, registered in media_assets with bytes. 2026-12-14 (6.46/6.47): public URL is the blog's r2.dev URL (media.nx.sa never set up; old links rewritten on render, migration 017); MCP stores files itself (upload_media_base64, import_media_from_url, get_media_upload_url). Static `assets/` videos/PDF not moved yet: moving changes live URLs, done after media.nx.sa is verified live |
| R-17-04 | Works on mobile / slow networks | landing | M2 | STG | Partial | Mobile-first CSS, sticky CTA; staging test on slow network pending |

### §18 Leads (Part I view)

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-18-01 | Dynamic forms, custom fields, campaign ID, source, UTM attribution, status, qualification, duplicate detection, spam protection, notifications, webhooks, CRM integration, conversion tracking, sales attribution | forms, crm | M4 | AT-LEAD (hub-leads.test.js) | Done | Outbound webhooks delivered in M7 (signed, retried, deduplicated); CRM sync P2 |
| R-18-02 | Study integration with existing CRM (Zoho) instead of duplicating | crm | M7/P2 | REV | Partial | Outbound signed webhooks for any CRM/automation tool done (M7); native Zoho sync stays P2 |
| R-18-03 | Know campaign, channel, action, status, qualification, deal, value per lead | crm, analytics | M4 | AT-LEAD (hub-leads.test.js) | Partial | campaign/channel/action/status per lead done; deal value with payments (M6) |
| R-18-04 | PDPL-compliant consent & privacy | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | consent field type; consent text + time stored with the submission; GPC/opt-out respected |

### §19 Analytics

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-19-01 | Per page: views, unique visitors, sources, UTM, referrers, devices, scroll depth, CTA clicks, WhatsApp clicks, form starts/submits/abandonment, conversion rate, qualified leads, lead→customer, revenue | analytics | M3/M7 | AT-AN (hub-analytics.test.js) | Done | Per page: visits, visitors, sources, UTM, referrers, devices, scroll 25/50/75/100, CTA/WhatsApp clicks, form starts/submits/abandonment, conversion, qualified, lead→customer, collected revenue; owner 6.83: «أداء صفحات الهبوط» view ties every published page to visits, form requests, conversion rate and top sources, requests store UTM/referrer (migration 036) |
| R-19-02 | GA4, GTM, Meta, X, TikTok, Snapchat, LinkedIn pixels | tracking | M7 | AT-AN (hub-analytics.test.js) | Done | IDs in /admin Integrations (format-validated); loaded only on published /landing pages after visitor consent (nx_consent cookie, 180 days); Lead event on form success. Owner 6.38: also on published Hub site pages via assets/js/nx-consent.js (Google Consent Mode v2, ad pixels after consent, GPC honoured) + Search Console / Bing verification meta (hub-site-pages.test.js) |
| R-19-03 | Conversion APIs (server-side) | tracking | P2 | — | P2 | §28 Phase 2 |
| R-19-04 | Separate CTA click vs conversion vs qualified vs closed deal; WhatsApp click ≠ deal | analytics | M3 | S61-L7 | Done | cta_click, whatsapp_click, form_start, form_submit, qualified, customer and successful referral are separate (CONVERSION_ENGINE.md) |
| R-19-05 | Event deduplication browser vs server (event_id) | tracking | M3 | AT-TRK-DEDUP | Partial | Browser events are deduped per visit/form (form_start once, scroll milestones once); server-side conversion APIs are P2 (R-19-03), so browser/server event_id dedupe ships with them |
| R-19-06 | AI reads/compares results via MCP and suggests improvements | mcp | M7 | AT-AN (hub-analytics.test.js) | Done | get_campaign_analytics, get_conversion_funnel, get_analytics_breakdown, get_traffic_sources, get_page_engagement, compare_landing_pages; owner 6.58: get_site_analytics, list_recent_visits, get_visitor_journey |
| R-19-07 | Owner 6.58: 360 analytics of the whole site: which page/URL was visited, full UTM drill-down incl. utm_content, visit trail, channels, devices/geo, compare periods | analytics | 6.58 | AT-AN 6.58 (hub-analytics.test.js) | Done | Every site/blog page view recorded with path and title (nx.js); country/city per visit (local GeoLite, no IP stored); /admin#/analytics redesigned with tabs, drill-down filters, visit feed and visitor journey ([ANALYTICS.md](ANALYTICS.md)) |

### §20 A/B testing

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-20-01 | Architecture supports experiments (control/variants, allocation, goals, duration, stats, history) | landing | M2 | REV | Prepared | Revisions + per-page analytics + campaigns grouping pages are the base for variants; no experiment engine in Phase 1 |
| R-20-02 | Full A/B testing functions | landing | P2 | — | P2 | Spec §20/§28 allow deferral |
| R-20-03 | MCP `create_ab_test`, `get_ab_test_results`, `list_ab_tests`, `stop_ab_test` | mcp | P2 | — | P2 | Not exposed by the MCP server until built, so no client sees a non-working tool |

### §21 Lifecycle

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-21-01 | States draft, scheduled, published, archived, expired | landing | M2 | AT-LP-LIFE | Done | |
| R-21-02 | Independent controls: visibility, index, preview, featured, category, audience, objective, conversion goal, publish date, expiry, revisions, versions, rollback, duplication, social metadata, strategy, A/B variants | landing | M2 | AT-LP-LIFE | Done | A/B = P2 |
| R-21-03 | Secure preview links | landing | M2 | S29-04 | Done | |
| R-21-04 | Revisions + rollback without affecting leads/analytics | landing | M2 | S29-19 | Done | |
| R-21-05 | On expiry update state/content/visibility per strategy; never show expired offers as active | landing | M2 | AT-LP-EXPIRE | Done | `expiry_behavior` |

### §22 MCP (Part I tools)

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-22-01 | Campaign tools: create/get/list/search/update/duplicate/preview/validate/publish/schedule/unpublish/archive/rollback/get_revisions `_landing_page` | mcp | M2 | AT-MCP-LP | Done | |
| R-22-02 | Content & design tools: list_landing_components, get_component_schema, add/update/reorder/remove_landing_section, update_landing_design, update_campaign_strategy, upload_campaign_media, list_campaign_media, update_landing_seo, update_social_sharing_metadata | mcp | M2 | AT-MCP-LP, AT-MEDIA | Done | All component tools done; MCP uploads straight to R2 (upload_media_base64, import_media_from_url, get_media_upload_url) and upload_campaign_media registers by URL after checking the object exists (2026-12-14, 6.46); humans upload directly from /admin (R-17-03) |
| R-22-03 | Hub tools: get/update_landing_hub, manage_campaign_categories, set_featured_campaign, update_campaign_visibility, reorder_featured_campaigns | mcp | M2 | AT-MCP-LP | Done | |
| R-22-04 | Analytics & leads tools: get_campaign_analytics, compare_campaign_performance, get_campaign_leads, get_conversion_funnel, generate_campaign_tracking_url, get_traffic_sources, get_campaign_revenue_attribution | mcp | M3–M7 | AT-AN (hub-analytics.test.js) | Done | Analytics tools above; leads via M4 tools; tracking URLs via M3 tools; revenue attribution in funnel money + breakdown by affiliate/campaign |
| R-22-05 | A/B tools | mcp | P2 | — | P2 | |
| R-22-06 | Structured input/output schemas, auth, RBAC, scoped permissions, validation, rate limiting, idempotency, audit logs, errors, pagination, optimistic concurrency | mcp | M1 | AT-MCP-CORE | Done | |
| R-22-07 | Batch updates in one call | mcp | M2 | AT-MCP-BATCH | Done | `update_landing_page.operations[]` |
| R-22-08 | Reuse existing auth where suitable | mcp | M1 | REV | Partial | Hub users/sessions/tokens reuse legacy patterns; legacy partners mapped to users in M8 |
| R-22-09 | Draft/edit rights separate from public publishing | mcp | M1 | AT-MCP-PERM | Done | |
| R-22-10 | Any MCP client bound by the same standards | mcp | M2 | REV | Done | server-side gate |

### §23 Knowledge base

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-23-01 | Company profile, brand guidelines, products, services, features, approved pricing, offers, integrations, industries, personas, approved claims, verified testimonials, case studies, FAQs, contacts, approved media | knowledge | M2 | AT-KB | Partial | `knowledge_entries` + seed from site content; Knowledge base with kinds + approval workflow; content must be entered and approved by NX. Owner 6.60: moved to Settings → مراجع Claude with sections by kind, plain Arabic editor, bulk approve and append-only revisions (`knowledge_revisions`) |
| R-23-02 | Exposed as MCP resources / retrieval tools | mcp | M2 | AT-KB | Done | |
| R-23-03 | AI must not invent facts; mark "needs confirmation" or omit | gate, docs | M2 | AT-LP-CLAIMS | Done | |

### §24 Campaign creation workflow

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-24-01 | 23-step workflow from NL prompt to published links + summary | mcp prompts | M2 | S29-01 | Partial | Lead capture steps added (create_form, attach_form_to_landing_page) |
| R-24-02 | No code changes or redeploy | landing | M2 | S29-21 | Done | |
| R-24-03 | Any authorised MCP client, not only Claude | mcp | M2 | REV | Done | |

### §25 Quality gate

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-25-01 | 100-point scoring (offer 15, hook 10, audience 10, content 15, design 10, CTA 15, trust 10, SEO 10, performance 5) | gate | M2 | AT-LP-GATE | Done | |
| R-25-02 | Target ≥ 85 before publishing | gate | M2 | AT-LP-GATE | Done | configurable threshold |
| R-25-03 | Report: overall, categories, critical issues, improvements, recommended changes, validation results, readiness | gate | M2 | AT-LP-GATE | Done | |
| R-25-04 | Separate AI editorial score from programmatic checks | gate | M2 | AT-LP-GATE | Done | D-11 |
| R-25-05 | Block publish on broken links, invalid forms, missing goal, broken CTA, unsupported claims, critical a11y, security, wrong canonical, rendering errors — regardless of score | gate | M2 | AT-LP-GATE | Done | |

### §26 Permanent AI instructions

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-26-01 | Docs: LANDING_PAGE_ARCHITECTURE, _COMPONENTS, _DESIGN_SYSTEM, MARKETING_PLAYBOOK, CAMPAIGN_STRATEGY_STANDARDS, COPYWRITING_STANDARDS, ART_DIRECTION_STANDARDS, CRO_STANDARDS, SALES_FUNNEL_STANDARDS, SEO_AEO_GEO_STANDARDS, SOCIAL_SHARING_STANDARDS, CAMPAIGN_ANALYTICS, MCP_LANDING_TOOLS, LANDING_PAGE_QUALITY_CHECKLIST, LANDING_PAGE_PUBLISHING_WORKFLOW | docs | M2 | REV | Done | `docs/admin/standards/` |
| R-26-02 | CLAUDE.md references them | docs | M2 | REV | Done | |
| R-26-03 | MCP resources + prompts serve them | mcp | M2 | AT-MCP-RES | Done | |
| R-26-04 | Versioned standards, updatable without system changes | mcp | M2 | AT-MCP-RES | Done | |

### §27 Security & architecture principles

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-27-01 | SoC, SSOT, modular, secure/privacy by design, API-first, MCP-compatible, maintainable, extensible, scalable, backward compatible, observable, cost efficient | all | all | REV | Done | Modular monolith, services as single source for REST and MCP, outbox, audit (NX_BUSINESS_HUB_ARCHITECTURE.md) |
| R-27-02 | No unrestricted AI DB access | mcp | M1 | REV | Done | tools call services only |
| R-27-03 | No untrusted code in pages | landing | M2 | AT-LP-XSS | Done | |
| R-27-04 | Protect forms, files, media, publishing tools | all | M2–M4 | AT-LEAD (hub-leads.test.js) | Done | Forms: same-origin, rate limit, honeypot, timing, size limits, server validation; files via approved media hosts |
| R-27-05 | AI not needed to serve pages; AI for content/config/analysis only | landing | M2 | REV | Done | |
| R-27-06 | No unnecessary AI provider costs or lock-in | all | all | REV | Done | No AI provider at runtime; MCP is client-agnostic: named per-assistant connections (فارس/Claude/ChatGPT/custom) with own key, preset, expiry and revocation, and a selectable scheduled worker (owner 6.79, migration 030) |
| R-27-07 | Owner addition 2026-12-12: control panel protected by the essential cyber-security controls (lockout, two-factor, idle timeout, password policy, secure headers, upload screening, dependency audit) and documented | core | M10 | AT-SEC (hub-security.test.js) | Done | SECURITY_AND_PERMISSIONS.md; OWNER_DECISIONS.md 6.6 |
| R-27-08 | Owner addition 2026-12-12: professional English documentation (README, CHANGELOG, CONTRIBUTING, SECURITY, configuration, MCP, operations, owner decisions) kept in sync with every change | docs | M10 | AT-DOCS (docs-sync.test.js) | Done | docs/admin/README.md index; generated references; OWNER_DECISIONS.md 6.3–6.5 |

### §28–§30 Roadmap, acceptance, execution

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-28-01 | Phase 1 list (hub, builder, components, DB, lifecycle, preview/publish, MCP, knowledge, SEO, social, lead capture, basic analytics, UTM, gate, AI instructions, docs) + §60 | all | M1–M9 | S29, S61 | Partial | M1+M2 delivered; rest per milestones |
| R-28-02 | Phase 2 list (advanced analytics, CRM integration, advanced qualified-lead tracking, advanced revenue attribution, A/B, advanced interactive components, ROI calculators, conversion APIs, AI-assisted optimisation) | all | P2 | — | P2 | |
| R-28-03 | No multi-tenancy | core | M1 | REV | Done | |
| R-29-01 | S29-01 Create full page via MCP without code | mcp | M2 | S29-01 | Done | |
| R-29-02 | S29-02 Multiple pages with different designs/structures | landing | M2 | S29-02 | Done | |
| R-29-03 | S29-03 Edit content + reorder sections via MCP | mcp | M2 | S29-03 | Done | |
| R-29-04 | S29-04 Secure preview | landing | M2 | S29-04 | Done | |
| R-29-05 | S29-05 Publish and return URL | mcp | M2 | S29-05 | Done | |
| R-29-06 | S29-06 Public page auto-listed in hub | landing | M2 | S29-06 | Done | |
| R-29-07 | S29-07 Unlisted not in hub | landing | M2 | S29-07 | Done | |
| R-29-08 | S29-08 Domains and redirects work | ops | M3 | S29-08 | Changed | D-14: only nx.sa paths; verified as: www→apex 301 (existing nginx) + /landing routes. No landing.nx.sa. |
| R-29-09 | S29-09 UTM preserved | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | UTM preserved through /go and redirects |
| R-29-10 | S29-10 Canonical, meta, structured data | landing | M2 | S29-10 | Done | |
| R-29-11 | S29-11 Sitemap updates on publish/remove | landing | M2 | S29-11 | Done | |
| R-29-12 | S29-12 Social metadata works | landing | M2 | S29-12 | Done | |
| R-29-13 | S29-13 All CTAs work | landing | M2/M4 | AT-LEAD (hub-leads.test.js) | Done | All CTA actions incl. form validated by the quality gate |
| R-29-14 | S29-14 Forms received, leads recorded | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | Form submissions stored and leads recorded (hub-leads.test.js) |
| R-29-15 | S29-15 Conversion + analytics events recorded | tracking | M3/M4 | AT-LEAD (hub-leads.test.js) | Done | page_view, cta_click, form_submit, whatsapp_click events recorded |
| R-29-16 | S29-16 Mobile + desktop rendering | landing | M2 | S29-16 | Partial | Playwright screenshots; Responsive CSS; visual check on staging pending |
| R-29-17 | S29-17 RTL + LTR | landing | M2 | S29-17 | Done | |
| R-29-18 | S29-18 Permissions + MCP tools safe | mcp | M2 | S29-18 | Done | |
| R-29-19 | S29-19 Rollback | landing | M2 | S29-19 | Done | |
| R-29-20 | S29-20 Site + blog unaffected | ops | M3 | AT-ACC (hub-acceptance.test.js) | Done | blog/ and nginx.conf unchanged vs main; site link check passes |
| R-29-21 | S29-21 No redeploy needed | landing | M2 | S29-21 | Done | |
| R-29-22 | Test on staging before production | ops | M9 | STG | Planned | Run on the Hub private Coolify URL before switching nginx (DEPLOY_HUB.md §1); needs the owner's Coolify access |
| R-30-01 | Final execution steps 1–12 (reuse, gaps, architecture, DB, components, MCP, plan, implement, test, fix, document, report) | all | M0–M9 | REV | Partial | |

## Part II — Business Hub

### §31 Vision

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-31-01 | Campaign Engine is one module of NX Business Hub | core | M1 | REV | Done | |
| R-31-02 | Modular architecture ready for: customer mgmt, customer portal, orders, affiliates, campaigns, leads, sales, payments, billing, subscriptions, quotes, contracts, communication, support, notifications, analytics, website CMS, AI/MCP mgmt | core | FR | REV | Prepared | BUSINESS_MODULES_ROADMAP.md |
| R-31-03 | Modular monolith, no microservices | core | M1 | REV | Done | D-01 |

### §32 Admin dashboard

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-32-01 | Manual admin UI in addition to MCP; reuse existing admin where suitable | web/admin | M2b–M7 | AT-ADMIN (hub-admin.test.js) | Partial | Control panel live at /admin (M2b, D-16): landing pages, /landing hub + categories + featured, knowledge, media, users & roles, MCP/API tokens, settings, audit. Other modules add their screens in M3–M6. |
| R-32-02 | Sections: Overview, Landing Pages, Campaigns, Tracking Links, Forms, Leads, Customers, Affiliates, Affiliate Applications, Referrals, Commissions, Payment Records, Analytics, Media Library, Notifications, Integrations, Users & Permissions, Settings, Audit Logs | web/admin | M2–M7 | AT-ADMIN | Done | All §32 sections live in /admin: Campaigns, Customers, Analytics and Integrations added in M7 (no "coming soon" items left) |
| R-32-03 | Same services/DB/permissions as MCP; MCP actions visible in admin and vice versa | core | M1 | S61-I2 | Done | |
| R-32-04 | Works without MCP/AI | web/admin | M2b–M7 | AT-ADMIN | Partial | Landing pages can be created, edited, reviewed and published entirely from /admin without MCP/AI (AT-ADMIN flow test). Later modules same rule. |
| R-32-05 | Landing page tabs: Content, Design & Layout, Components, Conversion Goals, CTA Settings, Forms, SEO, Social Sharing, Tracking, Affiliate Settings, Notifications, Analytics, Revisions, Publishing Settings | web/admin | M2/M7 | AT-ADMIN | Done | Analytics shown in the page Tracking tab (funnel, scroll depth, CTA clicks, referrers, UTM) |
| R-32-06 | Practical section/content/design editor with live preview (no drag & drop required) | web/admin | M2b | AT-ADMIN + Playwright | Done | Schema-driven section/content/design editor (forms generated from the component schemas, JSON mode for experts), add/reorder/remove sections, live draft preview (desktop/mobile), optimistic concurrency. Verified with tests and a Playwright run. |
| R-32-07 | Owner 6.59: admin clicks (tabs, filters, actions) keep the page position; no jump to the top | web/admin | 6.59 | Playwright (desktop 1366, phone 390) | Done | `route()` scroll keeper: same screen keeps position, new screen at top, Back/Forward restores, settings sections open at frame top ([ADMIN_PORTAL_ARCHITECTURE.md](ADMIN_PORTAL_ARCHITECTURE.md#scroll-position)) |

### §33 Replace existing affiliate program

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-33-01 | Inspect public page, registration, accounts, codes, DB, auth, commission rules, referral records, integrations | docs | M0 | REV | Done | CURRENT_SYSTEM_AUDIT.md §11 |
| R-33-02 | Replace with native Hub affiliate system | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Hub affiliate module (affiliate_profiles, codes, status history, terms, portal). |
| R-33-03 | Keep public URL `/affiliate`, redesign page + registration | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Public page at /affiliate (ar) and /affiliate/en, plus terms. Goes live when nginx routes /affiliate to the Hub (DEPLOY_HUB.md, needs approval). |
| R-33-04 | No deletion of history, accounts, referrals, dues without safe migration; keep active codes/links working | migration | M8 | AT-SITE (hub-site.test.js) | Done | No real legacy data (D-15). Site forms and ?ref= capture go to the Hub; old URLs 301 to the new routes (keep ?ref and UTM). |
| R-33-05 | DB migration + backup + rollback plan before removing old implementation | migration | M8 | S61-I7 | Done | Owner chose deletion without backup (no data). Migration 009 is idempotent; rollback for the cut-over = remove the nginx location (DEPLOY_HUB.md). |

### §34 Public affiliate page

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-34-01 | Explains idea, joining, promoting, links, 90-day tracking, referral counting, success definition, earning/payout conditions, eligible products/services, portal benefits, FAQ, terms, privacy, CTA | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Sections built from live rules: attribution window from current policy, success definition, live count of open pages, FAQ (FAQPage JSON-LD), terms, privacy, CTAs. |
| R-34-02 | Same CRO/copy/UX/SEO/AEO/GEO standards | affiliates | M5 | AT-AFF (hub-affiliates.test.js), REV | Done | Rendered with the Landing Engine components (same CSS, SEO head, canonical, hreflang). Mobile checked in Playwright 2026-12-12. |
| R-34-03 | No unapproved rates, dates or financial promises; business info editable from admin | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Commission and payout text are empty admin fields until the owner fills them; test asserts no % or SAR figures appear by default. |

### §35 Registration & onboarding

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-35-01 | Individuals, companies, institutions | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | account_type individual/company/institution; allowed types are an admin setting. |
| R-35-02 | Fields: name, email, mobile, account type, company, country, channels, website, social, experience, terms + privacy acceptance | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Owner 6.26: city added (migration 014); mobile = dial code (IP default) + number, E.164, validated per country. |
| R-35-03 | No mandatory ID/bank data at signup | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | No ID or bank data at signup; payout details requested only when a commission is payable (M6). |
| R-35-04 | Email verification, secure auth, password reset, activation, review, approval, suspension, reactivation, terms version tracking | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Email verification and reset tokens (hashed, single use, expiring), approve/reject/suspend/reactivate/close with required reasons, terms version stored on acceptance. Owner 6.24: three-step sign-up wizard + onboarding screen; the confirmation link signs in and opens the dashboard with an onboarding panel; resend endpoint. Owner 6.122: branded reset email in the marketer's language honouring `RESET_TOKEN_MINUTES`, per-account throttle, identical answers for unknown/unverified/throttled addresses, weak/reused passwords refused without burning the link, reset ends all sessions and is audited; signed-in change ends other sessions. |
| R-35-05 | States: pending verification, pending approval, active, suspended, rejected, closed | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | TRANSITIONS table enforced in service; status history append-only. |
| R-35-06 | Manual vs auto approval setting; default manual | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | hub_affiliate.approval_mode, default manual, editable in /admin. Owner 6.26: live setting is auto (code on email confirmation). |
| R-35-07 | Reuse auth; separate admin/affiliate/customer roles | core | M1 | AT-AFF (hub-affiliates.test.js), AT-TRK | Done | Scoped sessions: admin cookie nx_hub, affiliate cookie nx_aff; an affiliate session never opens /admin and vice versa. |

### §36 Affiliate identity & code

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-36-01 | Internal immutable affiliate ID + unique public code (e.g. NX-A1048) | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | profile id internal; public code NX-A + random digits, prefix is an admin setting. |
| R-36-02 | Code works on all pages, not product-bound, no personal data, tamper-proof ownership, short-link friendly, future product/checkout integration | affiliates | M5 | AT-AFF (hub-affiliates.test.js), AT-TRK | Done | Works on every eligible page, no personal data, never auth. Product/checkout integration hooks come with M6. Owner 6.34: the code can also be typed on the site request form; it opens a referral under review only when it is the first valid touch (AT-SITE). |
| R-36-03 | Admin code change keeps old codes/links/referrals working (alias) | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Code change keeps the old code as an alias; retire is explicit. |
| R-36-04 | Code is never authentication | affiliates | M5 | AT-TRK (hub-tracking.test.js) | Done | Codes only attribute; never used for auth |

### §37 Affiliate portal

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-37-01 | Responsive, AR/EN, at `/affiliate/dashboard` (+ `/affiliate/register`, `/affiliate/login`) | web/affiliate | M5 | AT-AFF (hub-affiliates.test.js) | Done | /affiliate/register, /login, /forgot, /reset, /dashboard (ar/en, mobile checked). Owner 6.122: header language pill is the only switch; offers are fetched/rendered strictly in the portal language (no offers toggle, no per-offer version button, deep links convert via the pair map). |
| R-37-02 | Overview: code, clicks, unique visitors, active referrals, interested leads, successful referrals, conversion rate, pending/approved/payable/paid/reversed commissions | web/affiliate | M5 | AT-FIN (hub-finance.test.js), AT-AFF | Done | Commission balances (pending/approved/payable/paid/reversed) come from the ledger. |
| R-37-03 | Marketing library auto-lists eligible published pages with card fields (title, cover, description, product/service, category, commission info if approved, status, expiry, preview, personal link, copy, share, assets, per-page stats) | web/affiliate | M5 | AT-FIN (hub-finance.test.js), AT-AFF | Done | Library card shows the active rule that applies to this affiliate on this page (or its public note). Downloadable assets: page media is linked from the page itself; a separate asset pack is not built (no source material yet). |
| R-37-04 | New MCP-published pages appear automatically; personal links auto-generated (`?ref=CODE`) | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Library reads published snapshots live; no copy step. |
| R-37-05 | No per-affiliate page copies | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | |
| R-37-06 | Referrals view with masked customer data | web/affiliate | M5 | AT-AFF (hub-affiliates.test.js) | Done | Masked name + interest + status only; test asserts no email/company/surname. |
| R-37-07 | Commissions view (reference, referral ref, product, type, amount, status, calc/approval/expected payout/paid dates, reversal reason) | web/affiliate | M6 | AT-FIN (hub-finance.test.js) | Done | Portal "My commissions": reference, referral ref, product, type/rate, amount, status, expected payable date, paid date + payout ref, reversal/review reason. |
| R-37-08 | Analytics (own only): clicks/leads by page, successes, conversion, sources, commission performance, date filters | web/affiliate | M5 | AT-FIN (hub-finance.test.js), AT-AFF | Done | Own clicks/leads by page, successes, commissions, date filters in the portal; admin analytics by source covers the affiliate view |
| R-37-09 | Account settings: profile, channels, notifications, payout details when needed; no automated payouts now | web/affiliate | M5 | AT-AFF (hub-affiliates.test.js) | Done | Profile, channels, links, notification email, language, password, terms acceptance. Payout details deferred until payable (no automated payouts). |

### §38 Eligibility

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-38-01 | All public eligible pages available to affiliates by default | affiliates | M5 | S61-P3 | Done | Default page audience is all active marketers; restriction is opt-in per page |
| R-38-02 | Per page/campaign: enabled, eligible affiliates, groups, commission rule, eligibility period, visibility, assets, custom terms | affiliates | M5 | AT-FIN (hub-finance.test.js), AT-TRK | Done | Per-page audience (all, or chosen groups/affiliates) enforced in attribution and the library; per-page/campaign/group/affiliate commission rules. |
| R-38-03 | Disable affiliate for a page without unpublishing | affiliates | M5 | AT-TRK (hub-tracking.test.js) | Partial | Per-page affiliate.enabled + eligibility dates enforced by the attribution engine (M3); affiliate library UI in M5 |
| R-38-04 | Exclude unpublished/expired/archived/unauthorised pages automatically | affiliates | M5 | AT-AFF (hub-affiliates.test.js) | Done | Library lists only published, public, unexpired, affiliate-enabled pages inside their window. |
| R-38-05 | Disabling never deletes historic referrals/commissions | affiliates | M5 | AT-TRK (hub-tracking.test.js) | Done | Disabling marketing keeps historic attributions (test) |
| R-38-06 | Separate landing page, campaign, product/service, affiliate program, commission rule (many-to-many) | core | M2 | REV | Partial | Tables campaigns, campaign_pages, campaign_products, landing_page_products; commission rules in M6 |

### §39 Tracking engine

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-39-01 | Central reusable tracking engine for landing pages now and whole site later | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | src/modules/tracking: /go, /t/e beacon, server-side touch on landing pages; reusable for any site path |
| R-39-02 | UTM params (source, medium, campaign, content, term, id) | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | visits.utm_* + visitor first/last source |
| R-39-03 | ref, affiliate_id, sub_id, click_id, tracking_id, gclid, fbclid, ttclid, msclkid, twclid | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | ref + click ids (gclid, fbclid, ttclid, msclkid, twclid, click_id, sub_id, tracking_id) recorded; affiliate_id reserved (never trusted, codes only) |
| R-39-04 | Custom parameters with allowlist (admin + MCP) | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | tracking_parameters allowlist; unknown params dropped; admin /admin/#/tracking |
| R-39-05 | Tracking URL builder (admin) + MCP tools per page, campaign, affiliate, source, channel, ad, post, content | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Admin URL builder + short links; MCP create_tracking_link, build_tracking_url, list/update/stats. Owner 6.57: destinations from every site section (section, then page dropdown) via /tracking/destinations and list_tracking_destinations |
| R-39-06 | Separate marketing attribution vs affiliate attribution | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | visitors.first/last_source (marketing) vs affiliate_attributions (affiliate) |
| R-39-07 | Untrusted URL params never decide commissions or financial records; validate code, affiliate status, campaign server-side | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Code, affiliate status, page eligibility checked server-side; touches never touch money |
| R-39-08 | No sensitive PII in tracking URLs | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Only codes/utm stored; builder refuses ref in params; IP stored as salted hash |

### §40 Short links

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-40-01 | `nx.sa/go/{code}` linked to page/campaign/affiliate/UTM/custom params/destination | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | tracking_links: page, campaign, affiliate code, params, destination |
| R-40-02 | Affiliates create/copy own short links for allowed pages; admin/MCP for campaigns | tracking | M3/M5 | AT-TRK, AT-AFF (hub-affiliates.test.js) | Done | Affiliates create, copy and pause their own /go links for pages in their library; admin caps active links per affiliate (default 100). |
| R-40-03 | Unique codes, click tracking, destination mgmt, status, expiry, redirect history, UTM + ref preservation, analytics | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | codes, clicks (human vs filtered), destination edit, active/paused/archived, expiry, history, UTM + ref kept, stats |
| R-40-04 | Open-redirect prevention (allowlisted hosts only) | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Destinations are nx.sa paths only, re-checked at redirect time |
| R-40-05 | Destination edits keep historic data | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | tracking_link_history (append-only); clicks keep link_id |
| R-40-06 | Short-link visit + landing visit counted as one click | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Short link + resulting page share one visit; second touch silent |

### §41–§42 Attribution window & rules

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-41-01 | Valid affiliate link visit starts 90-day window (admin-configurable) | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | attribution_policies v1 = 90 days; new window = new version (admin) |
| R-41-02 | First-party visitor ID, first-party cookies, server-side attribution, sessions, affiliate clicks, touchpoints, expiry, lead attribution, future authenticated attribution | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Lead attribution lock added in M4; authenticated attribution remains future |
| R-41-03 | Persist across direct returns, page changes, search arrivals; browser session end does not expire it | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Cookie survives browser sessions (180 days default); direct/organic returns keep attribution |
| R-41-04 | No fingerprinting; respect privacy/refusal; PDPL | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | No fingerprinting; nx_track=0 opt-out (/t/consent) and Global Privacy Control honoured |
| R-41-05 | No guarantee when cookies deleted/device changed; recovery only via valid customer ID or referral reference | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Cleared cookie = new visitor; no identity guessing (test) |
| R-42-01 | First Valid Affiliate Touch, 90 days, rules 1–10 | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | First Valid Touch, no replacement, repeats do not extend, expiry, new window after expiry; locked attributions survive (rule 8-9 lock set by M4) |
| R-42-02 | Example: day 1 click, day 70 quote, day 110 payment = success | tracking, payments | M6 | AT-FIN (hub-finance.test.js) | Done | Lead lock keeps the referral after the window; a payment on any later date confirms it (tests use payments months after the click). |
| R-42-03 | Click/CTA ≠ confirmed interested lead | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Click ≠ lead; leads only from submitted forms or staff-confirmed conversations |
| R-42-04 | Configurable models later (first/last touch, others) | tracking, analytics | M3 | AT-TRK (hub-tracking.test.js), last-touch-analytics.test.js | Partial | Owner 6.181 (2026-12-30): commission model stays first_valid_touch (90 days) only; last_touch exists solely as the analytics-only «آخر مصدر قبل الشراء» reading beside the first referral in Analytics → Sources & campaigns (`purchase_attribution`), and `setPolicy` refuses it as a commission model without changing any policy. Other models remain unbuilt. |
| R-42-05 | Store applied policy version per referral; no retroactive change without documented admin action | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | policy_id/version/window_days stored per attribution; change is a new version (test) |
| R-42-06 | Admin procedures for disputes, existing customers, repeat referrals, ineligible referrals | affiliates | M6 | AT-AFF, AT-FIN (hub-finance.test.js) | Partial | Referral review (reason required), existing-customer and self-referral go to review (M4), commission review/recalculate/reverse/adjust (M6). A formal dispute ticket is not built. |

### §43 Referral lifecycle

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-43-01 | Separate statuses for clicks, referrals, leads, opportunities, payments, commissions | core | M3–M6 | REV | Partial | Separate status sets for attribution, referral, lead, opportunity; payments/commissions in M6 |
| R-43-02 | Click/attribution: tracked, active, expired, invalid | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | affiliate_attributions.status tracked|active|expired|invalid + touchpoint outcomes |
| R-43-03 | Referral: interested lead, under review, qualified, in progress, awaiting payment, successful, rejected, cancelled, reversed | affiliates | M4/M6 | AT-LEAD, AT-FIN (hub-finance.test.js) | Done | successful set only by a confirmed qualifying payment; reversed when all its money is refunded. |
| R-43-04 | Commission: pending, under review, approved, payable, paid, reversed, adjusted | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | pending, under_review, approved, payable, paid, reversed used; "adjusted" is a ledger entry type only (amount changes keep the stage); removed from commission statuses in migration 053 (owner 6.126). |
| R-43-05 | Affiliate understands the 8 stages (UI copy) | web/affiliate | M5 | REV | Done | Portal referral statuses and the public page explain the stages in Arabic and English. |
| R-43-06 | Successful only after confirmed qualifying payment linked to customer + opportunity + referral | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |

### §44 Leads & customers

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-44-01 | Lead fields: IDs (lead, customer, page, campaign, affiliate, referral, tracking link, visitor/session), contact, requested product/service, submission, first/last touch, affiliate attribution, status, assignee, created, activity | crm | M4 | AT-LEAD (hub-leads.test.js) | Done | hub_leads + referrals + submissions + activities hold every listed field |
| R-44-02 | Inbox, search/filter, assignment, notes, qualification, status, duplicate detection, customer matching, opportunity creation, timeline, export, notifications | crm | M4 | AT-LEAD (hub-leads.test.js) | Done | /admin leads inbox, filters, assign, notes, statuses, duplicates, customer matching, convert, timeline, CSV export, notifications. Owner 6.49: every form submission is also a request (NX-R-…) in /admin → الطلبات with source, type, status, assignee, internal notes, email conversation (Resend out, Resend Inbound in), Zoho copy and request.received notices (hub-requests.test.js) |
| R-44-03 | Convert lead → customer + opportunity keeping referral/tracking history | crm | M4 | AT-LEAD (hub-leads.test.js) | Done | convertLead keeps lead, referral, touches; referral → in_progress with opportunity |
| R-44-04 | Customer separate from opportunities/requests; multiple interests per customer | crm | M4 | AT-LEAD (hub-leads.test.js) | Done | customers and opportunities are separate tables; one customer, many opportunities |
| R-44-05 | No big CRM now; base entities only | crm | M4 | REV | Done | Base entities only |

### §45 Forms & conversion actions

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-45-01 | Field types text, email, phone, number, select, multi-select, checkbox, radio, textarea; required/optional; validation; conditional logic; consent; success messages; thank-you pages | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | All field types, required, validation, show_if, consent, success message, thank-you path. Owner 6.61: landing forms must meet the guide's request form standard (base fields name/phone/email, custom fields, required settings, privacy note), enforced on MCP and in the quality gate; one shared success panel with chime (hub-guide.test.js) |
| R-45-02 | Page-specific or shared forms | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | Forms are shared by key; any page can use any form |
| R-45-03 | CTA actions: open form, submit lead, request quote, demo, callback, WhatsApp, email, book appointment, download asset, redirect to product, free trial, (future) checkout | landing, forms | M4 | AT-LEAD (hub-leads.test.js) | Partial | Open form, submit lead, demo/quote/callback (forms), WhatsApp, email, phone, link/redirect done; appointment booking, asset download, free trial, checkout later |
| R-45-04 | Interaction events linked to campaign, page, referral | tracking | M4 | AT-LEAD (hub-leads.test.js) | Done | form_submit events carry page, visit, campaign link and attribution |
| R-45-05 | Submit pipeline steps 1–8 in order, DB first, not email-only | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | Validate → store → lead → attribution → referral → event → notify (outbox) → success; DB first |

### §46 WhatsApp & communication

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-46-01 | Click event, link to page/campaign/affiliate, unique reference code, prefilled message with reference, approved number | forms | M4 | AT-LEAD (hub-leads.test.js) | Done | whatsapp_click event, NX-WA code tied to page/visit/affiliate, prefilled message, approved number |
| R-46-02 | Manual lead from WhatsApp via reference code in admin | crm | M4 | AT-LEAD (hub-leads.test.js) | Done | /admin manual lead with reference + MCP create_manual_lead |
| R-46-03 | Click ≠ message sent | analytics | M4 | AT-LEAD (hub-leads.test.js) | Done | Click never creates a lead |
| R-46-04 | Ready for WhatsApp Business inbound webhooks | webhooks | FR | REV | Prepared | NX-WA references + /t/wa; inbound WhatsApp webhooks would match by reference |
| R-46-05 | Same click-vs-confirmed principle for phone/email | forms | M4 | AT-LEAD (hub-leads.test.js) | Partial | Phone/email clicks are events only; manual leads by source phone/email. Reference codes for phone/email later |
| R-46-06 | Communication Center ready, not built | core | FR | REV | Prepared | Notification rules model channels; communication center not built |

### §47–§48 Payments

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-47-01 | Payment record fields (payment, customer, opportunity, lead, referral, product/service, invoice ref, external ref, amount, currency, tax, eligible net, method, date, status, verification, recorded by, verified by, notes) | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-47-02 | Methods: bank transfer, gateway, card, other approved | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-47-03 | Statuses: pending, confirmed, failed, partially refunded, refunded, reversed | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-47-04 | Unconfirmed payment never makes referral successful or earns commission | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-47-05 | Confirmation pipeline steps 1–10 | payments | M6 | AT-FIN (hub-finance.test.js) | Done | processConfirmed() in finance/service.js runs steps 1–10 for manual and webhook confirmations. |
| R-47-06 | Partial payments, installments, refunds without double commission | payments | M6 | AT-FIN (hub-finance.test.js) | Done | One commission per payment; installments each earn on their own net; refunds recompute on the kept net with ledger entries. |
| R-47-07 | Success at first qualifying non-zero payment unless admin sets a minimum | payments | M6 | AT-FIN (hub-finance.test.js) | Done | hub_finance.min_success_payment (default 0 = first non-zero confirmed payment). |
| R-47-08 | Commission on paid amounts, not contract value | commissions | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-47-09 | No rule ⇒ no invented rate; show "success, commission needs setup" | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | Commission under_review with no amount + "set up a rule, then recalculate". |
| R-48-01 | Provider-independent module; adapters for gateways, links, checkout, transfers, invoicing, subscriptions, accounting | payments | FR | AT-FIN, AT-TAP (hub-tap.test.js) | Partial | Provider-neutral records plus the first adapter: Tap (owner choice 2026-12-12) with test/live keys in /admin settings, hosted payment links, hashstring-verified webhook re-read from Tap. Test-mode captures never confirm a payment. Other adapters on demand. |
| R-48-02 | External transaction IDs, webhook signature verification, replay protection | payments | M6 | AT-FIN (hub-finance.test.js) | Done | HMAC-SHA256 with timestamp tolerance, unique (provider, event_id), unique external refs for payments and refunds. |
| R-48-03 | Gateway confirmation runs the same business logic as manual confirmation | payments | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-48-04 | Client-side redirect never proof of payment | payments | M6 | AT-FIN (hub-finance.test.js), REV | Done | Only a confirmed record (human with payments.confirm or signed webhook) counts; no success-page path exists. |

### §49–§50 Commissions & ledger

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-49-01 | Percentage, fixed, product, service, campaign, affiliate-specific; eligibility rules; approval; reversal; adjustments | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | Percentage/fixed; affiliate, group, page, campaign, product scopes; min payment; approval manual or after hold; reverse; adjust. |
| R-49-02 | Ready for qualified-lead, recurring, renewal, tiered, bonuses, hybrid | commissions | FR | REV | Partial | applies_to + kind columns extend to recurring/tiered later; not built (spec: future). |
| R-49-03 | Phase 1: commission only on confirmed payment | commissions | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-49-04 | Admin defines type, rate, fixed amount, product/service, affiliate, campaign, effective/expiry dates, minimum payment, approval rules, holding period, payout eligibility | commissions | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-49-05 | Clear priority; no double commission on same amount | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | Specificity: affiliate > group > page > campaign > product > general; ties newest. One commission per payment (unique). |
| R-49-06 | Rule snapshot on accrual | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | rule_snapshot JSON; active rule terms cannot be edited (409). |
| R-49-07 | Base = net paid excl. VAT and refunds (exceptions configurable) | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | Base = eligible net (amount − VAT, adjustable per payment for exclusions) minus the refunded share. |
| R-49-08 | Decimal/money types, no floats | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | NUMERIC(14,2) in SQL; integer halalas + BigInt in lib/money.js. |
| R-49-09 | No default commercial rates without approval | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | No rule seeded; legacy products.commission_pct (15) is not read. |
| R-50-01 | Ledger of earned, approved, reversed, adjusted, paid, payout reference; each linked to cause | commissions | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-50-02 | Balances derived: pending, approved, payable, paid, reversed | commissions | M6 | AT-FIN (hub-finance.test.js) | Done |  |
| R-50-03 | No direct balance edits; no deleting financial history; reversing entries | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | DB triggers block UPDATE/DELETE on commission_ledger, refund_records, payout_records, payment_history. |
| R-50-04 | Manual payout recording only; no transfers, wallets, custody | commissions | M6 | AT-FIN (hub-finance.test.js) | Done | Payout = record with bank reference; capped at the payable balance. |

### §51 Notifications

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-51-01 | Email + in-app, templates, rules, recipients, delivery logs, retries | notifications | M4 | AT-LEAD (hub-leads.test.js) | Partial | Email (Resend) + in-app, rules, recipients, delivery log, retries via outbox done; Resend key, sender and reply-to managed in /admin → الإعدادات → البريد with a test send (AT-MAIL, hub-mail-storage.test.js); editable templates later |
| R-51-02 | Recipients by page, campaign, product, service, assignee, event type | notifications | M4 | AT-LEAD (hub-leads.test.js) | Partial | Recipients by role, assignee, per-form extra emails, event type; per page/campaign/product rules later |
| R-51-03 | Events: affiliate registered/approved/rejected, lead created, referral registered/qualified, payment confirmed, referral successful, commission created/approved/paid/reversed | notifications | M4–M6 | AT-LEAD, AT-AFF, AT-FIN (hub-finance.test.js) | Partial | In-app: lead created, referral registered, affiliate registered, payment recorded, referral successful, commission created. Team email: affiliate registered (owner 6.122, migration 052, branded notice with marketer details and review link, configurable recipients, `MAIL_ADMIN` fallback). Affiliate emails: confirmation, approval/status, password reset, referral successful, payout. Commission approved/reversed notices not yet. |
| R-51-04 | Persist core operation first, send independently; email failure never loses data | notifications | M4 | AT-LEAD (hub-leads.test.js) | Done | Outbox after commit; mail failure retried, never loses data |
| R-51-05 | Control which notifications reach admin/affiliates/customers | notifications | M4 | AT-LEAD (hub-leads.test.js) | Partial | Admin rules in /admin settings; affiliate/customer channels with M5 |
| R-51-06 | Ready for WhatsApp, SMS, push | notifications | FR | REV | Prepared | Channel is a column on notification_rules |

### §52 Fraud & security

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-52-01 | Self-referral, duplicate lead, duplicate conversion, duplicate commission, invalid codes, suspicious clicks, bot filtering, rate limiting, spam, cookie stuffing, forced redirects, payment verification, refunds, suspicious account review | affiliates, tracking | M3–M6 | AT-TRK (hub-tracking.test.js) | Partial | M3 items + M4: duplicate lead detection, form spam (honeypot/timing/rate limit), existing-customer and self-referral review. Duplicate conversion/commission, payment verification, refunds in M6. |
| R-52-02 | Classify suspicious clicks; they cannot affect money without verification | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | Bursts per network+code flagged suspicious; bots filtered; neither can attribute |
| R-52-03 | Affiliate cannot: see others, see sensitive customer data, change referral status, record payments, approve own commission, edit rules, change balances, steal locked referrals — enforced at API level | core | M5 | S61-R6, S61-I4, AT-FIN (hub-finance.test.js), AT-AFF | Done | Affiliate session cannot reach /api/hub (401, tested); portal returns own records only; no payment/rule/balance endpoints for affiliates. |

### §53 Domain events

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-53-01 | Events: landing_page.published/updated, campaign.activated/expired, tracking_link.clicked, affiliate.registered/approved/suspended, referral.attributed/expired/successful, lead.created/qualified, customer.created, opportunity.created, payment.recorded/confirmed/refunded, commission.created/approved/reversed/paid, notification.sent | core | M1+ | AT-EVT | Partial | Emitted: landing_page.*, campaign.activated, lead.created, referral.registered/successful, affiliate.*, payment.recorded, commission.created, payout.recorded. All are subscribable as outbound webhooks. |
| R-53-02 | Idempotent handling, event IDs, retries, delivery logs, dedupe, transactional outbox, webhook signatures, versioning | core | M1 | AT-EVT | Done | D-08 |
| R-53-03 | No paid broker required | core | M1 | REV | Done | |
| R-53-04 | Add payment/CRM/external services without rebuilding referral/commission logic | core | FR | REV | Prepared | Provider webhooks + trustedSource confirmation + outbound webhooks |

### §54 Unified analytics

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-54-01 | Funnel Traffic → Page → Campaign → Affiliate → Lead → Customer → Opportunity → Payment → Commission | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | Funnel visits → CTA → form start → lead → qualified → customer → opportunity → confirmed payment → commission |
| R-54-02 | Metrics: visits per page/campaign/affiliate, interested, qualified, successful, paid, revenue per campaign/affiliate, due/paid commissions, refunds, conversion, revenue per lead/visitor, affiliate acquisition cost, ROI (with cost data) | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | Visits per page/campaign/affiliate, leads, qualified, successful, payments, collected, refunds, due/paid commissions, conversion, revenue per lead/visitor, affiliate acquisition cost, ROI only when a real campaign cost is recorded |
| R-54-03 | Filters: period, product, service, campaign, page, affiliate, source | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | period, product (payments), campaign, page, affiliate, source |
| R-54-04 | No double counting; each attribution model shown separately; contracted vs collected separate | analytics | M7 | AT-AN (hub-analytics.test.js) | Done | Each lead once, bots/spam/duplicates excluded; lead-source and locked-referral models labelled separately; collected money only (the Hub stores no contract value) |

### §55 Affiliate SEO

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-55-01 | Canonical without tracking params | landing | M2 | AT-LP-SEO | Done | |
| R-55-02 | Referral URLs not in sitemap; no per-affiliate copies | landing | M2 | AT-LP-SEO | Done | |
| R-55-03 | Keep UTM + affiliate params across redirects | tracking | M3 | AT-TRK (hub-tracking.test.js) | Done | /go and slug redirects keep utm, custom params and ref |
| R-55-04 | Portal and internal data not indexed or reachable by crawlers | web | M5 | AT-AFF-NOINDEX | Done | Portal, admin, previews: X-Robots-Tag noindex, no-store; robots.txt disallows them |
| R-55-05 | Tracking does not hurt content, social metadata, CDN performance | landing | M3 | AT-TRK (hub-tracking.test.js) | Done | HTML identical with/without params; plain requests stay public-cacheable |
| R-55-06 | No visitor tracking data leaks between visitors via cache | landing | M3 | AT-TRK (hub-tracking.test.js) | Done | Responses that set the visitor cookie are private/no-store; no visitor data in HTML |

### §56 Extended MCP

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-56-01 | Forms tools (create/get/update/list form, attach_form_to_landing_page, update_conversion_action) | mcp | M4 | AT-LEAD (hub-leads.test.js) | Done | create_form, get_form, update_form, list_forms, attach_form_to_landing_page; conversion actions via update_landing_page |
| R-56-02 | Tracking tools (create_tracking_link, create_short_link, list/update_tracking_link, get_tracking_analytics, manage_tracking_parameters, get_attribution_report) | mcp | M3 | AT-ACC (hub-acceptance.test.js) | Done | create_tracking_link/create_short_link, list/update_tracking_link, build_tracking_url, get_tracking_stats/get_tracking_analytics, manage_tracking_parameters, get_attribution_report |
| R-56-03 | Affiliate tools (list/get affiliate, list applications, approve, suspend, analytics, generate link, list campaigns, update landing affiliate settings) | mcp | M5 | AT-AFF (hub-affiliates.test.js) | Done | Campaigns: list_campaigns/get_campaign/create_campaign/update_campaign added in M7 |
| R-56-04 | Referral & lead tools (list/get referral, list/get lead, update status, assign, add note, create manual lead, match_referral_reference, get_customer_opportunities) | mcp | M4 | AT-LEAD (hub-leads.test.js) | Partial | list/get lead, update status, assign, note, create manual lead, match_referral_reference, get_customer_opportunities (permission-gated; default AI role is read-only). list/get referral with M5 |
| R-56-05 | Payment & commission tools (list/get payment, create_payment_record_draft, referral payment history, list/get commission, financial summary, list rules, preview calculation) | mcp | M6 | AT-FIN (hub-finance.test.js) | Done | get_financial_summary, list/get_payment, get_referral_payment_history, create_payment_record_draft, list_commission_rules, preview_commission, list/get_commission, get_affiliate_balances. |
| R-56-06 | Notification tools (list/update rules, update template, delivery logs) | mcp | M4 | AT-LEAD (hub-leads.test.js) | Partial | list/update notification rules + delivery log; templates later |
| R-56-07 | AI cannot confirm payments, approve commissions, pay, or change balances without explicit finance permission; read-only finance by default; drafts for human review; marketing vs finance separation; audit of every sensitive action | mcp | M1/M6 | AT-FIN (hub-finance.test.js) | Done | confirm_payment / approve_commission / create_payment_record_draft exist but are hidden from the default ai_agent role (tested); every action audited. |
| R-56-08 | Owner decision D-23: the default MCP identity manages everything except money (finance read-only), users/tokens and knowledge approval; the `/affiliate` page is editable through MCP (draft, preview, publish) | mcp | D-23 | AT-MCP-SCOPE (hub-mcp-scope.test.js) | Done | Migration 013 grants `ai_agent` landing.publish, hub.manage, leads.write, customers.write, affiliates.manage, referrals.manage, notifications.manage, integrations.manage, settings.manage, audit.read. 32 new tools (123 total). Publishing by AI is an explicit owner grant; the quality gate still blocks unsupported claims. Payment drafts (`payments.record`) stay with people as the owner asked for read-only finance. |

### §57 Data architecture

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-57-01 | Logical entities Core/Marketing/Tracking/Sales/Affiliate/Payments/Infrastructure designed without duplication | core | M1–M6 | REV | Partial | plan §3; Core + Marketing entities done; Tracking/Sales/Affiliate/Payments in M3-M6 |
| R-57-02 | Reuse existing entities (products, settings, users) | core | M1 | REV | Done | |
| R-57-03 | FKs, indexes, unique constraints, transactions; replay of the same financial event cannot duplicate referrals/commissions | core | M1–M6 | AT-DB | Partial | FKs/indexes/unique/transactions/idempotency keys done for M1-M2; financial replay tests in M6 |

### §58 Customer portal readiness

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-58-01 | Customer identity, records, payments, access control designed for future portal; lead → customer account keeps history | crm, core | FR | REV | Prepared | FUTURE_CUSTOMER_PORTAL.md |

### §59 Documentation

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-59-01 | NX_BUSINESS_HUB_ARCHITECTURE, BUSINESS_MODULES_ROADMAP, ADMIN_PORTAL_ARCHITECTURE, AFFILIATE_PROGRAM_ARCHITECTURE, AFFILIATE_PORTAL, AFFILIATE_ATTRIBUTION_RULES, AFFILIATE_COMMISSION_RULES, AFFILIATE_FINANCIAL_LEDGER, TRACKING_ENGINE, TRACKING_PARAMETER_STANDARDS, LEAD_MANAGEMENT, PAYMENT_RECORDS, CONVERSION_ENGINE, NOTIFICATION_ENGINE, DOMAIN_EVENTS, SECURITY_AND_PERMISSIONS, FUTURE_CUSTOMER_PORTAL, DATA_MIGRATION_PLAN, REQUIREMENTS_TRACEABILITY_MATRIX | docs | M1–M8 | REV | Done | All §59 documents in docs/admin/ |
| R-59-02 | CLAUDE.md + MCP resources/prompts for rules | docs, mcp | M2 | AT-MCP-RES | Partial | CLAUDE.md + MCP resources/prompts for standards done |
| R-59-03 | Business rules documented: 90-day window, first valid touch, lead lock, success conditions, confirmed payment, commission eligibility, refunds/reversals, duplicates, finance permissions | docs | M3–M6 | REV | Done | AFFILIATE_ATTRIBUTION_RULES.md, AFFILIATE_COMMISSION_RULES.md, AFFILIATE_FINANCIAL_LEDGER.md, PAYMENT_RECORDS.md |
| R-59-04 | Rules enforced in backend code, not only in AI instructions | core | M3–M6 | AT-* | Done | Enforced in services and DB triggers; covered by hub-tracking, hub-leads, hub-finance, hub-acceptance |

### §60 Updated Phase 1 scope

| ID | Requirement | Module | MS | Test | Status | Notes |
|---|---|---|---|---|---|---|
| R-60-01 | Admin dashboard, affiliate onboarding, auth & permissions, portal, marketing library, personal links, short links, tracking, 90-day attribution, referral lifecycle, forms, leads, basic customers/opportunities, manual payments, confirmation workflow, success logic, commissions, ledger, manual payouts, email + in-app notifications, basic analytics, API & webhooks, MCP, security & audit, legacy migration, docs | all | M1–M8 | S61 | Done | All listed Phase 1 features delivered; legacy migration = retirement (D-15) |
| R-60-02 | Future: orders, customer portal, checkout, gateway, automated payouts, CRM, billing, subscriptions, quotes/contracts, WhatsApp Business, communication center, support, CMS, advanced revenue attribution, advanced A/B, AI sales ops | all | FR | REV | Prepared | BUSINESS_MODULES_ROADMAP.md |

### §61 End-to-end acceptance tests

| ID | Scenario | MS | Status |
|---|---|---|---|
| S61-R1…R6 | Register, validate, approve, unique code, portal login, no cross-affiliate access | M5 | Pass (hub-affiliates.test.js) |
| S61-P1…P6 | Create via MCP, publish, auto in library, per-affiliate link, no copies, expired removed | M5 | Pass (hub-affiliates.test.js, hub-landing.test.js) |
| S61-T1…T10 | Valid link visit, 90-day start, direct return, cross-page persistence, other affiliate during window, first touch wins, expiry without lead, lead locks, payment after day 90 keeps attribution, refusal/cookie deletion handled | M3/M6 | Pass (hub-tracking.test.js T1–T8, T10; hub-acceptance.test.js T9 payment on day 110) |
| S61-L1…L8 | Form submit, stored, visible to admin, interested referral visible to affiliate, admin notified, no PII exposure, WhatsApp click ≠ lead, manual WhatsApp link via reference | M4/M5 | Pass (hub-leads.test.js L1–L3, L5–L8; hub-affiliates.test.js L4 portal view with masked customer) |
| S61-PC1…PC10 | Unconfirmed payment no success, confirm, success, correct commission, rule applied, partials, duplicate payment no double commission, partial/full refund, approval + payout recorded, balances reconcile with ledger | M6 | Pass (hub-finance.test.js) |
| S61-I1…I10 | MCP allowed functions, MCP changes visible in admin, unauthorised finance blocked, no cross-affiliate access, webhook dedupe, audit logs, backup/migration/rollback, site + blog unaffected, SEO + core links safe, no CDN/cache leaks | M7–M9 | Pass except I7 production run: I1 MCP permissions (hub-landing, hub-finance, hub-analytics), I2/I6 (hub-landing), I3 (hub-finance), I4 (hub-affiliates, hub-finance), I5 webhook dedupe (hub-analytics, hub-finance), I7 migrations idempotent + backup/rollback steps in DEPLOY_HUB.md (to run at cut-over), I8 blog/ and nginx.conf unchanged + I9 every internal site link resolves (hub-acceptance), I10 no-store on visitor responses (hub-tracking) |
