# Owner instructions and decisions

Every instruction and decision the owner (Waleed, NX Solutions) gave for the NX Business Hub,
in order, with where it is implemented. This is a standing record: new instructions are added
here in the same pull request that implements them (see [DEVELOPMENT.md](DEVELOPMENT.md)).
Architecture decisions with numbers (D-xx) are detailed in
[MASTER_IMPLEMENTATION_PLAN.md](MASTER_IMPLEMENTATION_PLAN.md).

Status: **Done** = implemented, tested and merged. **Owner** = an action only the owner can take.

## 1. Mandate (2026-12-11)

| # | Instruction | Where | Status |
|---|---|---|---|
| 1.1 | Replace the old backend and the old affiliate program at the domain root, or evolve them, to build a backend and a landing-page generation system following the same idea as the blog (content through MCP). | `backend/` (Hub), [NX_BUSINESS_HUB_ARCHITECTURE.md](NX_BUSINESS_HUB_ARCHITECTURE.md) | Done |
| 1.2 | `NX_BUSINESS_HUB_MASTER_SPECIFICATION.md` is the official, unified reference for all engineering, marketing and business requirements. | [Specification](NX_BUSINESS_HUB_MASTER_SPECIFICATION.md) | Done |
| 1.3 | Audit the current project: structure, database, blog, MCP, affiliate program. | [CURRENT_SYSTEM_AUDIT.md](CURRENT_SYSTEM_AUDIT.md) | Done |
| 1.4 | Write a Master Implementation Plan and a Requirements Traceability Matrix so no requirement is missed. | [Plan](MASTER_IMPLEMENTATION_PLAN.md), [RTM](REQUIREMENTS_TRACEABILITY_MATRIX.md) | Done |
| 1.5 | Make the specification a permanent reference and point to it from `CLAUDE.md`. | `CLAUDE.md` | Done |
| 1.6 | Execute by the phases, controls and acceptance criteria of the specification; never shrink scope or drop a requirement without stating why. | RTM `Notes` column, [FINAL_REPORT.md](FINAL_REPORT.md) | Done |

## 2. Scope and URL decisions (2026-12-12, D-14 to D-16)

| # | Decision | Where | Status |
|---|---|---|---|
| 2.1 | Canonical host `https://nx.sa`, no www. | `nginx.conf`, `SITE_URL` | Done |
| 2.2 | One domain, paths only, **no subdomains** (no `landing.nx.sa`). | `nginx.conf` proxies Hub paths | Done |
| 2.3 | `/admin` is the control panel of the live site, the core of the platform; marketers and commissions are managed inside it. | `backend/src/admin/` | Done |
| 2.4 | `/landing` is a hub of cards (title, short intro) linking to `/landing/{slug}`. | `modules/landing` | Done |
| 2.5 | `/affiliate` is the affiliate program's public page. | `modules/affiliates` | Done |
| 2.6 | No real legacy affiliate data exists: retire the old program instead of migrating it. Owner approved deleting the legacy pages, API and nine tables. | migration `009_retire_legacy_partners`, 301 redirects in `nginx.conf` | Done |
| 2.7 | Build the control panel early (milestone M2b), not at the end. | Plan D-16 | Done |

## 3. Working rules (2026-12-12)

| # | Instruction | How it is applied | Status |
|---|---|---|---|
| 3.1 | Do not ask the owner for operational values (WhatsApp number, commission rates, keys, thresholds): make them admin settings with sensible defaults. | Every such value is in الإعدادات; [CONFIGURATION.md](CONFIGURATION.md) | Done |
| 3.2 | Always apply best-practice standards; ask only for real decisions. | Decision cards only for merges and irreversible steps | Done |
| 3.3 | Work continuously: when a milestone is done, start the next one. | M0 to M9 delivered back to back | Done |
| 3.4 | Goal: finish every phase, merge, deploy, test live, and connect through MCP. | PR #2 merged and live; MCP at `nx.sa/mcp` | Done |
| 3.5 | No production deploy, DNS change, data deletion or real money operation without explicit approval; never merge to `main` without approval. | Every merge was approved on a decision card | Done |

## 4. Launch and integration (2026-12-12)

| # | Instruction | Where | Status |
|---|---|---|---|
| 4.1 | Reuse the existing Coolify resource `api.nx.sa` for the Hub. | [DEPLOY_HUB.md](DEPLOY_HUB.md) | Done |
| 4.2 | Generate the `MCP_TOKEN`. | Generated and handed over in the conversation, never committed | Done |
| 4.3 | `/landing` and `/affiliate` use the main site's header and footer. | `core/site-shell.js` (PR #3) | Done |
| 4.4 | Tracking-link builder: choose the landing page from a dropdown, best-practice fields. | `#/links` dialog (PR #3) | Done |
| 4.5 | Settings page for generating landing pages through MCP and the Claude API, clear and guided. | الإعدادات → ربط Claude, [AI_CLAUDE_API.md](AI_CLAUDE_API.md) | Done |
| 4.6 | Payment gateway: Tap (developers.tap.company), with test and live keys and an easy switch. | الإعدادات → الدفع الإلكتروني, [PAYMENT_GATEWAY_TAP.md](PAYMENT_GATEWAY_TAP.md) | Done |
| 4.7 | Every `/admin` page follows best-practice UX and navigation and works fully on mobile. | PR #3, PR #4 | Done |

## 5. Control panel design (2026-12-12, PR #4)

| # | Instruction | Where | Status |
|---|---|---|---|
| 5.1 | A powerful, professional control panel comparable to any business dashboard. | Full redesign, [ADMIN_PORTAL_ARCHITECTURE.md](ADMIN_PORTAL_ARCHITECTURE.md) | Done |
| 5.2 | Well-grouped sidebar navigation. | Groups: content, marketing, sales, partners, finance, system | Done |
| 5.3 | All settings gathered in one elegant settings page. | الإعدادات with its own side menu; old links redirect there | Done |
| 5.4 | Use a leading design library for all components, fields and buttons. | Tabler 1.8 (RTL) + Tabler Icons, vendored | Done |
| 5.5 | Overview counters with a big number and a breakdown inside the same card; merge counters that measure the same thing. | `kpi()` cards, 14-day charts | Done |
| 5.6 | Use the official Saudi riyal symbol. | SVG symbol after every amount: panel, affiliate portal, landing pricing | Done |
| 5.7 | Panel font: Tajawal. | Vendored Tajawal (400, 500, 700, 800) | Done |
| 5.8 | The panel must serve the overall goal of the project (landing pages for marketing). | Content group first; page editor, quality gate, tracking | Done |

## 6. Quality, documentation and security (2026-12-12)

| # | Instruction | Where | Status |
|---|---|---|---|
| 6.1 | All landing pages and the affiliate page comply with SEO, AEO and GEO. | Canonical, hreflang with x-default, Open Graph with default image, JSON-LD, sitemaps, `llms.txt`, AI crawler policy (PR #5) | Done |
| 6.2 | Re-read every instruction in the conversation and verify each is applied precisely. | This document; gaps found and closed in PR #5 and the security PR | Done |
| 6.3 | Professional, detailed English documentation; choose between merging with the site docs or a dedicated folder. | Dedicated control-panel folder `docs/admin/` with an index, plus repository-wide `README`, `CHANGELOG`, `CONTRIBUTING`, `SECURITY` at the root. See [README.md](README.md) | Done |
| 6.4 | Include all conventional documentation files (README, CHANGELOG, and the rest), the MCP documentation and the owner's instructions in full. | Root files, [MCP_SERVER.md](MCP_SERVER.md), this document | Done |
| 6.5 | Documentation is updated continuously and in sync with every development, change or update, without gaps. | Rule in `CLAUDE.md` and `CONTRIBUTING.md`, PR template checklist, generated references, `docs-sync` test | Done |
| 6.6 | Protect the panel against cyber attacks, apply the essential platform security standards, and document them. | Lockout, two-factor, recovery codes, idle timeout, password policy, headers, SVG screening, dependency audit; [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md) | Done |
| 6.7 | Confirm every instruction since the start was applied, then publish. | Verification table in the final report of the security and documentation PR | Done |
| 6.8 | Name the documentation folder `docs/admin` (not `docs/hub`). | Folder renamed, every link and the generator updated (D-22) | Done |
| 6.9 | `/admin` will become the control panel for the **whole** site. After the landing pages and the affiliate program are proven, the static pages and the rest of nx.sa are connected to the same panel step by step. | Recorded as D-22 in the plan, the roadmap and the docs index; design new work so site content can move into the panel later | Recorded (roadmap) |
| 6.10 | Correct any documentation that this decision makes out of date. | Index, architecture, plan, roadmap and changelog wording updated | Done |
| 6.11 | Every MCP permission is documented and explained in the docs and on the MCP settings page in the panel. | [MCP_SERVER.md](MCP_SERVER.md) (scope table), generated [reference/MCP_TOOLS.md](reference/MCP_TOOLS.md), panel الإعدادات → ربط Claude lists every permission, whether Claude has it, and its tools | Done |
| 6.12 | The `/affiliate` page can be edited, styled and generated through MCP. | Draft → preview → publish tools; per-section text, order, hidden sections, extra component sections, SEO (D-23) | Done |
| 6.13 | Widen Claude's MCP permissions to everything, except finance: payments and commissions stay read-only. | Migration 013 (D-23). Also kept with people for security: users and API tokens, approving knowledge facts, and secret settings | Done |
| 6.14 | Fix the MCP link on the settings page: the copied link was wrong. | Link built on `SITE_URL` (`https://nx.sa/mcp/<token>`) from a key pasted in the browser; new keys show a ready link | Done |
| 6.15 | Generate the Claude key from the MCP settings page and show the correct ready link. | One-click connector key (shown once with `https://nx.sa/mcp/<key>`, hashed, rotate, revoke) | Done |
| 6.16 | Content and design made through MCP must reach the highest creative standard and full SEO, AEO and GEO compliance (2026-12-12). | Copy follows `COPYWRITING_STANDARDS` and `SEO_AEO_GEO_STANDARDS`; design gaps found while drafting `/affiliate` closed in code (split hero journey visual, balanced grids, campaign cards, bilingual proof fields) | Done |
| 6.17 | Landing pages are standalone marketable campaigns, not copies of the site's service pages (2026-12-12). | Each page: one offer, one audience, one problem, built to sell and to be shared by affiliates; the knowledge base only supplies verified facts | Ongoing |
| 6.18 | Campaign pages must look far more creative and professional than the site pages, with animation and interaction on every generated page, excellent type and layout, full international landing-page standards and realistic motion video and imagery (2026-12-13). | Own design system `page.css` (cinematic hero, motion, interactive components `ticker`, `countdown`, `flow`, `tabs`, `qualifier`, bento features, autoplay motion video); videos rendered from HTML motion scenes and stored on media.nx.sa; standards `LANDING_PAGE_DESIGN_SYSTEM.md`, `LANDING_PAGE_COMPONENTS.md` | Done |
| 6.19 | It must be clear how affiliates market each landing page (2026-12-13). | Partner band on every campaign page that is open to affiliates; per-page `affiliate.share_kit` and `affiliate.assets` shown in the portal marketing library with the partner's own link | Done |
| 6.20 | The `/affiliate` page must get the same creative design as campaign pages, or more (2026-12-13). | `/affiliate` and its terms use the campaign design system (`page.css`, own glass header and footer): cinematic hero with an animated referral-link card, ticker, timeline steps, rule tabs, an interactive referral simulator driven by the live attribution window, bento dashboard features with the marketing kit, and a "is the program right for you?" self-check. No commission figures unless approved in the admin. | Done |
| 6.21 | Claude never picks landing-page topics on its own: the owner names the topic, or topics are agreed together first (2026-12-13). | Working rule for MCP content sessions; recorded in `backend/standards/LANDING_PAGE_PUBLISHING_WORKFLOW.md` | Done |
| 6.22 | Every landing page URL carries the page name taken from its title, built so it also serves tracking, the affiliate program and campaign parameters (2026-12-13). | One **campaign key** per campaign: 2 to 5 English keywords from the title or primary keyword (`/landing/<key>/` in Arabic, `/landing/<key>-en/` in English). `create_landing_page` derives it when no slug is given and sets the `-en` pair for translations; the quality gate warns on long keys, filler words, years and broken pairs. The key is `utm_campaign` in affiliate links and in the tracking-link builder, so both languages roll up into one campaign. `backend/src/modules/landing/slug.js`, `TRACKING_PARAMETER_STANDARDS.md` | Done |
| 6.23 | Every new landing page must appear on `/landing`, and the hub must be very professional and distinctive, with a strong title and hero that fit its purpose (2026-12-13). | Published public pages are listed automatically (drafts are not). The hub uses the campaign design system: dark cinematic hero with a highlighted headline, search, live counts, a deck of the newest covers, category ticker, featured spotlight, filter chips, animated cards, partner band. New hub field `highlight` (MCP `update_landing_hub`). | Done |
| 6.24 | "Apply now" on `/affiliate` must open a smart, carefully designed sign-up and onboarding flow, and the dashboard opens after registering (2026-12-13). | Three-step wizard (account, how you market, review and accept) with step checks, password strength, account-type cards, channel chips, saved progress and server errors mapped to their step; then an onboarding screen (milestones, open mailbox, resend). The email confirmation link signs the applicant in and opens `/affiliate/dashboard?welcome=1`, which shows the onboarding milestones and next step. Email confirmation stays mandatory (security baseline: no account discovery, verified mailbox before any session). | Done |
| 6.25 | `/landing` is a public offers page for NX solutions, products and services, not a page aimed at marketers and not called "campaigns". Marketers see the same offers automatically in their dashboard as cards with the solution name, the target audience, the commission and their own referral link (2026-12-13). | Hub copy says offers (عروض), header and closing CTAs go to contact, no partner band on the hub; spotlight only when there are more than three offers. Portal tab renamed "Solutions to promote"; each card shows `audience` (new `affiliate.audience`, defaults to `strategy.icp`), the commission (or a note until set) and the partner's link. | Done |
| 6.26 | A marketer gets the referral code right after sign-up and onboarding. Sign-up asks for country, city and mobile; the mobile field is a country dialling-code dropdown, defaulted to the visitor's country by IP, plus the rest of the number, entered left to right (2026-12-13). | `hub_affiliate.approval_mode` set to `auto` (email confirmation stays required, then the code is issued). Wizard step 1 has the dial-code list + national number (E.164, validated per country), step 2 country and city prefilled from a local GeoIP lookup (`core/geo.js`); migration 014 adds `affiliate_profiles.city`. | Done |
| 6.27 | The /affiliate page uses the same header and footer as the main site. Landing (offer) pages have no footer at all, like a professional marketing landing page (2026-12-13). | `affiliates/page.js` shell renders `siteShell.chrome()` nav and footer around the campaign design system; `landing/render.js` drops the page footer (header with logo and CTA kept, partner band kept). | Done |
| 6.28 | Bring the main site's own pages (home, services such as Grow and Scale, solutions, work, sectors...) into the control panel as "site pages", grouped by the site's sections and separate from landing pages, editable through MCP now and with a builder later. Start with the home page (2026-12-13). | `modules/site` + migration 015: catalog of all 88 pages by section, import into blocks of the site's own markup, draft, private preview, publish, revisions; `/admin → صفحات الموقع`; 9 MCP tools; nginx asks the Hub first and falls back to the static file. Home page (ar, en) imported and verified identical. See SITE_PAGES.md. | Done (home) |
| 6.29 | Importing a page is only the first step: every site page we take over must be developed, not just moved. For the home page: first a content pass (copy, SEO, AEO, GEO, CTAs) on the draft, then a modern redesign (2026-12-13). | Phase 1 applied to the home drafts through MCP (keyword titles, answer-first block, FAQPage schema, offers block, specific CTA). Phase 2: `assets/css/home-v2.css`, `assets/js/home-v2.js`, site-page `styles` field | Phase 1 done; phase 2 in review |
| 6.30 | Everything we develop must respect all earlier instructions on professionalism, attractiveness and visitor behaviour, with SEO, AEO, GEO and strong copy: pages that sell, on par with the leading companies in the field (2026-12-13). | Standing rule for site pages, landing pages and `/affiliate` | Ongoing |
| 6.31 | Site copy must be plain, clear and natural, never forced (example given: "لا شيء مبني بعد"). Claude may rename the NX services to more professional names (2026-12-13). | Home drafts rewritten through MCP (copy v3). Services on the home page: Platform development, System modernization, Process automation, Government integration and compliance, Investment and scale readiness (Arabic: تطوير المنصات والأنظمة، تحديث الأنظمة القائمة، أتمتة العمليات، الربط الحكومي والامتثال، الجاهزية للاستثمار والتوسع). Service page URLs unchanged; nav and service pages follow when each page is developed | Home done |
| 6.32 | The "Our work" cards must be more creative and beautiful, with animation; a first card redesign was not enough ("نحتاج تصميم افضل و ابداع اكثر") (2026-12-13). | Replaced the cards with an interactive showcase stage: tilted browser device with live screens, floating feature chips, per-project accent, numbered tab rail with story-style autoplay progress, accessible tabs, reduced-motion safe (`home-v2.css`, `home-v2.js`, home `work` block via MCP) | Done |
| 6.33 | A cinematic promotional video presenting NX services, products and solutions, if Claude judges it better; it may be uploaded to the media server directly (2026-12-13). | 48 s company film per language (services, real product screens, Saudi regulators, closing CTA), rendered from an HTML motion scene (`hub-content/company-film/build-film.js`, `render-film.js`) and stored on media.nx.sa (`blog/2026/12/nx-company-film-{ar,en}-*.mp4`). Home `film` block after "about": muted autoplay while in view, pause button, poster; no autoplay with reduced motion | Done |
| 6.34 | The project request form (formerly tied to the old panel) must be improved and linked to a requests page in the new `/admin`, with a referral or discount code field so referrals and commissions can be tracked (2026-12-13). | Request form v2 (`nx-form.js`): new service names, referral code field prefilled from the partner link with a live check, structured answers, request number shown on success; Hub is the system of record (Zoho keeps a copy). `/admin → طلبات الموقع`: headline numbers, filters, answers, code outcome, marketer. A typed code opens a referral **under review** and never overrides the first valid touch (`AFFILIATE_ATTRIBUTION_RULES.md` §6). Discount codes are not built: there is no pricing or discount engine and prices are never invented; a typed partner code covers referral tracking. Migration 016 | Done |
| 6.35 | After the home page, develop the inner pages section by section: services first (all of them), then solutions, then sectors. Start with ONE service page and ONE solution page so the owner can judge the approach, then apply it to the rest (2026-12-13). | Service page v2 design system: `assets/css/service-v2.css` + `assets/js/service-v2.js` (`body.sv2`, on top of `home-v2.css`/`home-v2.js`). First page: "Platform development" (`/{ar,en}/services/launch/`, NX Build) as Hub drafts: blueprint-to-live hero, answer-first block with a fit check, six-part system explorer, comparison, process with what you get at each step, after-launch options, FAQ (FAQPage), related services. Invented-looking numbers from the static page removed. Not published | In progress |
| 6.36 | Always merge pull requests and publish drafts without waiting for approval, to save time (owner still runs the Coolify redeploys). Continue with the first solution page (2026-12-13). | Standing approval recorded in project memory. First solution page: plate-market, solution v2 layer `solution-v2.css`/`.js` (body `p-work hv2 sol2`), import now carries page stylesheets (SITE_PAGES.md). | Done |
| 6.37 | Continue: roll the service-page approach out to the remaining services; the owner redeploys when done (2026-12-13). | Drafts for `grow`, `automation360`, `connect`, `scale` (ar/en) via MCP; inline JS of static `grow`/`scale` moved to `assets/js/svc-{grow,scale}.js`. See CHANGELOG. |
| 6.38 | Claude may delete non-service pages it judges unnecessary and add, develop or remove whatever is best; keywords and SEO/AEO/GEO always count on public pages. Google Search Console, Analytics and social pixels will be connected from /admin later, so prepare the pages now (2026-12-13). | Tracking card + MCP `update_tracking_pixels` gain Search Console / Bing verification; published site pages load the ids through `assets/js/nx-consent.js` (Consent Mode v2, pixels after consent). Page audit: no page is pure filler; overlaps (`commerce/market-builder` vs `commerce/marketplace`, `sectors/booking` vs `commerce/booking`) and thin pages (`work/nitaq`) are handled in the solutions/work rollout, with 301s for any removed URL. See CHANGELOG and SITE_PAGES. |
| 6.39 | After services, develop Our work next, then the other sections in turn. Remove every link that lets visitors open a client platform as a live example (e.g. IBP) (2026-12-13). | Links and address labels removed from `work/ibp`, `work/plate-auctions`, `solutions/plate-market` (static and Hub draft). Work section is the next phase after services. |
| 6.40 | IBP: drop "live" wording on the external integrations (Yaqeen and others); say the integration is supported or ready, in professional wording (2026-12-13). | Badges "Integration supported / ربط مدعوم", section text "ready to connect", screenshot badges "Platform view / واجهة المنصة". |
| 6.41 | Continue the rollout without waiting; the owner redeploys when told (2026-12-13). | Services launch, automation360, connect published (ar/en). Large redesigns now ship as prepared drafts (`backend/site-content`, MCP `load_site_page_draft`), so each redeploy unlocks a batch of pages. |
| 6.42 | Order after "Our work": footer, contact page (new professional form tied to the /admin requests page), legal pages, then sectors, then solutions. Every page gets its own design, not one shared layout; full page standards (keywords, copy, SEO/AEO/GEO) on every page (2026-12-13). | Footer v2 in every static page and shell (`nx.css` v142, `.sft`). Contact page v2 with its own form into Site requests (`nx-contact.js`, `site_form=contact-page`). Legal pages v2 (same text, new reading layout; privacy cookies section matches the real cookies). Sectors v2: all 10 sector pages rewritten (plain copy, no unverified figures, Service + FAQPage JSON-LD), each with its own accent, hero visual, layouts and section order; the old fintech page and its claims (bank counts, transaction counts, certifications) replaced. Smart Commerce solutions v3: the 9 solution pages each get their own hero visual, story, money board and capability layouts; Marketplace Engine keeps its flagship design. Smart Commerce hub rebuilt (comparison and capability matrix). Solutions index and delivery keep their own designs with the v2 type layer, keywords and no delivery-time promise. |
| 6.43 | Sector and service pages must not look alike. Rebuild every sector page (then every service page) with its previous full detail, each with its own design, and every feature or example shown as a carefully designed, interactive, animated simulation that looks like a real platform. Every page we build must convert: clear message, design standards, copy (2026-12-13). | FinTech sector page v3 (`sector-fintech.css/js`, body `p-sector hv2 fx`): full original content back, 12 working simulations (open-banking consent, auto-filled KYC, capability console, phone app, IBAN verifier, treasury dashboard, industry journeys, webhook log), mid-page CTAs and a sticky CTA. Unsourced figures (30+ banks, 1M+ accounts, 1B+ transactions, SOC 2 / ISO) stay off until the owner confirms them. HealthTech v3 (clinical look, live consult, patient journey, module map) and InsurTech v3 (claims board, policy wizard, risk matrix, module bento) Logistics v3 (live route map, shipment track, zig-zag module widgets) and On-demand v3 (three live phones, step-through app, module switcher) done. Owner confirmed (2026-12-13) that unsourced figures stay hidden on every sector. Other sectors and the services follow, one design each. |

## 7. Owner actions still open

These need the owner because they happen outside the repository:

| # | Action | Where |
|---|---|---|
| 7.1 | Enter the Resend key and sender in الإعدادات → البريد الإلكتروني, then send a test. | `/admin` |
| 7.2 | Enter the R2 keys in الإعدادات → التخزين والوسائط, then test the connection. | `/admin` |
| 7.3 | Enter the Tap test keys, run a test payment, then the live keys when ready. | `/admin` |
| 7.4 | Turn on two-factor for your account, then require it for everyone. | `/admin#/account`, سياسة الأمان |
| 7.5 | Set `SETTINGS_ENCRYPTION_KEY` once on the Hub resource and keep a copy. | Coolify |
| 7.6 | Enable daily PostgreSQL backups on the Hub database. | Coolify |
| 7.7 | Add the commission rules and approve the knowledge entries (prices, proof) the pages may use. | `/admin` |
