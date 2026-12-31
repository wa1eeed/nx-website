# Changelog

All notable changes to nx.sa and the NX Business Hub. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the Hub uses
[Semantic Versioning](https://semver.org/) (`backend/package.json`). Dates are in
Asia/Riyadh time.

Every pull request adds its entry under **Unreleased**; a release moves them under a version.
The `docs-sync` test checks that the current package version and every database migration
are named here.

## [Unreleased]

- llms/SEO sync + documentation rule (owner 2026-12-31): `llms.txt`, `llms-full.txt` and
  `.well-known/llms.txt` now all carry the sixth service under its current name
  («تهيئة خدماتك ومنتجاتك لوكلاء العملاء» / NX Agent-Ready) in the summary, audience,
  positioning and FAQ, with broad services-page-or-catalogue wording and light tanween;
  sitemap empty `<url>` entries removed and home/services `lastmod` refreshed. Standing
  rule: every page addition or edit updates documentation, llms files and SEO/AEO/GEO
  surfaces in the same batch (guard test in site-seo.test.js).
- NX Agent-Ready renamed and landing published (owner 2026-12-31): Arabic display name
  «تهيئة خدماتك ومنتجاتك لوكلاء العملاء» everywhere (service page, homepage, footers,
  related cards, landing pair, llms); landing ar/en live with the "why allow agents"
  section; empty-dark-box bento sections replaced with filled grids/simulations on the
  Agent-Ready, smart-business-website and zatca-fatoora-integration landings.

- NX Agent-Ready form padding, second fix (owner 2026-12-31): the first
  specificity fix still lost live — the page reset
  `body.arx :is(section,.arx-bar,.stick) *` is (0,2,1) because `:is()` takes
  its most specific argument, outranking `body.arx section form` (0,1,3),
  so card padding stayed zero. Form now carries `.arx-form` and its rules
  are `body.arx section form.arx-form` (0,2,3); asset v6. Regression test
  in page-chrome-isolation.test.js pins selector, markup and asset version.

- NX Agent-Ready live form padding fix (owner 2026-12-31): the page-scoped
  reset `body.arx :is(section,.arx-bar,.stick) *` outranked `body.arx form`,
  zeroing the assessment form card padding live (labels flush/clipped,
  submit at card edge). Form rules raised to `body.arx section form`
  (40px card padding, 20px inline on mobile), submit is a pill inside the
  card both languages, asset v5. Home about stat corrected to six services
  ar/en (was five beside six cards).

- NX Agent-Ready publish batch prepared locally (owner 2026-12-31, not yet
  pushed/deployed/published): catalog entries ar/en, static HTML mirrors
  with dedicated 1200x630 share images on R2 (registered in the media
  lifecycle), sitemap and llms/llms-full listings, shell footer links,
  home services block becomes six services with a fifth path tab, and
  cross-link snippets plus related cards on Automate, Connect, Build and
  Upgrade (Scale: related card only), ar/en, in prepared documents and
  static mirrors. Site-SEO page count 58 -> 60.
- NX Agent-Ready service page, draft batch (owner 2026-12-31): prepared ar/en
  documents `backend/site-content/{ar,en}/services/agent-ready.json` with own
  layer `service-agent-ready.css` / `service-agent-ready.js` (body `p-svc hv2 arx`).
  Hero simulation is a general services/products example end to end (customer
  agent, KYA/KYC/KYB verification gateway, mandate limits, owner approval,
  audit receipt); story chapters problem -> cost -> self-diagnosis -> solution
  -> trust -> bounded mandates -> result; readiness check; three scopes with
  no displayed prices (priced after knowing the scope of work, the size of
  the establishment and the development required); scope-measuring request
  form wired through `window.NXLead`. Draft/preview only: no catalog entry,
  static HTML, sitemap or llms listing yet, so the public paths stay 404
  until the separate publish batch is approved and deployed.

- NX Agent-Ready draft preview header/footer and preview fix (owner feedback
  2026-12-31): page layer CSS no longer leaks into the site chrome (the
  universal reset and generic `.bar`/`.logo`/`.lang` rules were overriding
  the fixed site nav, its wrap padding and the footer); chapter bar sits
  below the fixed nav in flow and is hidden on mobile instead of leaving
  an empty bar, hero clears the nav on mobile, anchors clear both bars;
  sticky CTA hides from the request form onward (related + footer
  included), is unclickable while hidden, and respects safe-area insets.
  Audit receipt settled state is visible by default (its clip-path had
  zeroed the IntersectionObserver ratio so it never revealed); readiness
  result text darkened (it inherited the dark-section result colour);
  scope-one pricing line aligned to the approved wording ar/en. Assets
  bumped to `service-agent-ready.css/js?v=2`.

- Blog connector moved to the connectors tab (owner 6.183, 2026-12-30): the
  blog keys card left the blog/social tab, is now named «موصل المدونة» and
  sits in the MCP connections tab under the platform connections, with an
  explicit note that platform keys and blog keys do not work in each
  other's place. The old tab is now social media only (Buffer), and the
  status row links to the connectors tab. Same fix applied to the Orbit
  admin/client panels and the waleed.in admin, which are copies of this
  panel. Admin assets admin.js v70.

- Blog assistant key editing on phones (owner 6.182, 2026-12-30): expanded
  edit rows inside card tables no longer squeeze their explanation, secret
  field, name and expiry into side-by-side columns with vertical Arabic text.
  A full-width edit cell now stacks its fields at phone width, and it no
  longer inherits the first column label. Admin assets admin.js v69 /
  admin.css v54.

- Admin login redesign (owner 6.181, 2026-12-30): the blue side banner is
  gone; login and two-factor are one centred card with the original NX logo
  on the navy brand background, mobile-first (50px/16px inputs, show/hide
  password, busy spinner with double-submit guard). Wrong-password and
  rate-limit errors now show in Arabic — they were silent because the shared
  action helper swallows 401. Auth logic unchanged; admin.js v68 / admin.css
  v53; rendered 1440/390 including error, busy and MFA states.

- Visitor journey + analytics tabs (owner-approved 2026-12-29): shared
  journey read model (`modules/analytics/journey.js`, same as Orbit) groups
  legacy duplicate visit rows into sessions with collapsed repeat pages,
  null duration when unmeasured, Riyadh-day counters (total/today/7/30/90)
  and a summary card in the journey dialog. Analytics fixes identical to
  Orbit: unified page-view definition (KPI = daily series = sources),
  measured-only average duration, visitor-to-lead only for leads with a
  visit, period-bounded lead attribution in channels/pages/entries/sources,
  engagement total includes form submits, collected trend, real share
  denominators with `<1%`, duplicate donuts removed, truncation flags
  (200/100/300), UTM tree collapses empty levels with per-level filter,
  referrers no longer mis-drill, Arabic CSV, API-served Arabic notes.
  Admin assets bumped to admin.js v67 / admin.css v52 (rebased onto current
  main so no newer Hub fixes regress). Test: `visitor-journey` isolated.

### Mail sending failures made visible and resilient (owner 6.180, 2026-12-29)

- Root cause of «إرسال للعميل» looking dead: Resend rejected every send with
  `403 The server.nx.sa domain is not verified` because the key saved in
  Settings → البريد belongs to a Resend account where the sender domain is not
  verified, and it overrides the server key. The button disabled its click
  target (often the icon), showed no busy state, and the error rendered in a
  slot at the top of the page, far from the compose form; the stored message
  error was a bare `403`.
- The mailer now parses Resend's error body and returns/stores the real reason
  (`request_messages.error`, `outbound_emails.error`, notification delivery
  `last_error`), classified as `domain_not_verified` / `invalid_key` /
  `network`. Send failures answer in plain Arabic naming the reason. When the
  settings key is rejected for an unverified domain and a different server
  `RESEND_API_KEY` exists, the send is retried once with the server key (a 403
  means Resend did not accept it, so no duplicate); network failures are never
  retried. The settings warning stays visible after a fallback send. Inbound
  reply fetch likewise falls back to the server key.
- Every compose surface (request page, email center single/campaign including
  the lead-page «مراسلة بالبريد» path, settings test email) disables the actual
  button with a «جارٍ الإرسال…» busy state, shows the error beside the form
  and as a toast, and keeps the draft on failure. Settings → البريد explains
  the unverified-domain blocker in Arabic with both remedies (verify the
  domain in the account owning the saved key, adding the `send.<domain>` SPF
  TXT + MX records Resend shows; or delete the saved key to return to the
  server key).
- Permanent rejections (HTTP 4xx except 408/409/429) no longer burn the
  notification outbox's 8 attempts, and a bulk campaign fails its queued rest
  at once with the same reason instead of calling Resend per recipient.
  Transient failures keep retrying. Admin asset `admin.js?v=66`. No migration.
  Regression tests in `hub-mail-storage`, `hub-requests`, `hub-email`,
  `hub-admin-notifications` and `admin-static` (stubbed Resend, isolated DB).

### Buffer publish probe during the limit pause (owner 6.179, 2026-12-28)

- Refinement of the 6.178 circuit breaker: automatic sync still stays paused for the whole
  pause after a Buffer 429/limit answer, but delivery may now probe publishing with at most
  one waiting approved post per probe interval («تجربة النشر أثناء الإيقاف كل» in the Buffer
  card, `buffer.sync.publish_probe_hours`, default 1 hour, 0–12; 0 is a full pause as
  before), so publishing resumes as soon as Buffer accepts calls again instead of waiting
  out the full pause.
- The first probe runs one interval after the pause started, never immediately, and only
  when an approved post is waiting and otherwise deliverable; with no waiting post there
  are zero probe calls. The probe uses the normal delivery path (upload + create as
  needed) and its calls are counted. Success clears the pause and normal delivery resumes;
  another 429 renews the sync pause and spaces the next probe by another interval. A
  non-limit probe failure follows the existing fail handling and that post is not
  probe-retried every interval. A probe never triggers an extra sync.
- The Buffer card shows the sync paused-until time and the next publish-probe time while
  paused. Admin asset `admin.js?v=65`. No database migration (settings JSON; probe state in
  the existing `buffer_api_usage` key). Regression tests in `hub-content.test.js`.

### Buffer sync settings and API quota guard (owner 6.178, 2026-12-28)

- Root cause of the exhausted Buffer quota: the Hub read Buffer back every 15 minutes with
  two API calls each — 5,760 calls per 30 days against the free plan's 3,000 API calls per
  rolling 30 days for the whole account (the 10-queued-per-channel limit is separate).
- Automatic Buffer sync now runs at owner-chosen Asia/Riyadh times in the Buffer card
  (default 08:00, 14:00, 19:30, 23:40; on/off toggle, 1–12 times), one combined query per
  sync for every status due from 14 days ago onward, with the monthly estimate shown in the
  card (120 calls by default) and at most one catch-up sync after a restart or pause.
- Every Buffer network call the Hub makes (GraphQL and uploads) is counted in per-day
  buckets (`buffer_api_usage` settings key, pruned to 30 days). Automatic sync pauses at an
  owner-set monthly budget (default 2,400) with the reason shown in the card; publishing and
  manual sync continue.
- A 429/limit answer from Buffer opens a circuit breaker (default 12 hours, editable 1–72):
  no Buffer call at all until it ends, approved posts wait without failing, and a post held
  by the pause still goes out afterwards. A manual sync/test by the owner probes once
  through the pause. Essential syncs (lost send answer, share-now confirmation) run over
  budget but wait out a pause.
- No database migration (settings JSON). Regression tests in `hub-content.test.js`.

### Landing component polish (owner 6.177, 2026-12-26)

- Hero flow stage is lighter and more readable (brighter glass panel and nodes,
  larger captions/chips), the live-event pill wraps instead of truncating its
  text, and the hero price/trust line is larger with stronger contrast.
- New per-page `affiliate.hide_banner` toggle (admin «التحويل والملخص» tab and
  MCP `update_landing_page`): hides the partner-program band the template
  appends after the lead form without disabling the affiliate offer, the
  marketer library entry, or attribution. Absent/false keeps today's band;
  on a published page it applies on save like the other affiliate fields.
  No database migration (document JSON).
- Dashboard-tour screenshots render straight at their natural ratio, never
  tilted or cropped; the priced-offer card shares its width between copy and
  price instead of leaving an empty half.
- Anchor jumps clear the fixed header (112px scroll offset) and reveal their
  target instantly instead of faded; scroll-reveal is gentler and
  pre-reveals, and the hero visual no longer starts near-invisible.
- Eyebrow/tag colour now meets 4.5:1 on light canvas; card body text is
  slightly larger. Regression tests in `hub-components.test.js`.

- Public MCP Arabic search matching: proclitic stripping (بالنفاذ/للنفاذ/ونفاذ match نفاذ), interrogative/filler stopwords so «كيف» never outranks the core term, title-weighted scoring, and regression tests for the Nafath phrasings.
- Migrations already on main, now named here for docs-sync:
  `064_company_compliance_tenders`, `065_company_pages_polish`,
  `066_tender_executor_pass`, `067_tender_source_links`,
  `068_request_section_cta`.

- Public MCP rich cards: selling headline, sector badge, three published highlights/chips, explicitly illustrative mini simulation, why-it-fits reason, progress steps on success; «most requested» badge only from aggregate real request counts.

### Public MCP: Your Tech Assistant by NX (owner 6.170, 2026-12-25)

- New customer-facing MCP server at `/mcp/public`, physically separate from
  the admin MCP with a closed list of 10 tools: browse services, sectors
  and published offers, compare, search the public site, ask and get a
  recommendation with sources from sectors/offers/blog, then a smart
  request form (budget and size optional) submitted only after summary and
  explicit consent, and tracking by reference + token.
- Requests reuse the site request path (stored request, deduplicated lead
  with source `mcp`, `request.received` event) and appear in the same
  inbox. No OTP in v1: rate limits, session idempotency and spam checks,
  stored unverified and labelled as such in admin. Migration
  `069_public_mcp`. Kill switch `PUBLIC_MCP_ENABLED=false`.
- Presentation polish: rich structured cards with next-step actions,
  confirmation/success/status cards, short display text, and server
  instructions that keep agent prose to one line without repeating cards.
  Prices appear only when published text states them.
- Admin connector settings tab («مساعدك التقني») with live-applied
  on/off, bilingual name/description, enabled tools, rate/spam limits,
  announced response time, price/referral visibility, and basic stats.
- Deploy: Hub + site (migration 069 runs on hub boot; connector icon assets
  ship with the site); no blog deploy.

### AI-crawler content correction (owner 6.168, 2026-12-25)

- Content-only correction for AI crawlers, design and layout untouched:
  home ar/en title, hero, "What is NX Solutions", fit / not-fit section
  (existing comparison pattern) and FAQ questions on AI agents and who
  nx.sa suits; positioning blocks (for / problem / difference / typical
  scope) on the five service pages inside the existing summary block.
- Service names unified with the homepage everywhere visible: NX Build
  (/services/launch/), NX Upgrade (/services/grow/), NX Automate
  (/services/automation360/); old NX Launch / NX Grow / NX 360 remain
  only as alternateName synonyms in llms.txt and JSON-LD. URLs unchanged.
  Migration `064_service_names` renames the seeded products.
- `llms.txt` replaced (services first, empty Case studies section
  removed, AI agents and fit stated); `llms-full.txt` and
  `/.well-known/llms.txt` added.
- JSON-LD on home ar/en: Organization (unified @id, Arabic and English
  alternateName), WebSite, FAQPage, Service ×5. `sameAs` stays empty:
  no documented official NX social links on the site, none invented.
- Every "60 to 90 days" launch claim removed per the standing rule.
  Deploy: Site + Hub (migration 064; reload and republish home and the
  five service pages ar/en from the prepared documents); no blog.

### Social Intelligence results pagination (owner 6.167, 2026-12-22)

- Owner asked whether results keep stacking down the page: "load more"
  accumulated evidence cards endlessly. Evidence (6/page), investigations
  (3/page), audit runs (10/page) and in-card thumbnails (4/page) now use
  true pagination — each page replaces the previous one with
  previous/next and a page count. Admin assets bumped (admin.js v60).
  Deploy: Hub only, no migration.

### Social Intelligence media proxy (owner 6.166, 2026-12-22)

- Owner screenshots showed white placeholder covers: media URLs were
  extracted, but the admin CSP allows only self/R2 img/media sources, so
  provider CDNs (TikTok/YouTube/Reddit) were blocked. Covers, avatars,
  posters and clips now load through authenticated
  `/api/hub/verify/media` (verify.read, https public hosts only,
  SSRF-checked on every redirect, image/video types only, size capped,
  range forwarded for clips). Extraction also decodes `&amp;` entities,
  handles protocol-relative URLs, Reddit preview source images and
  `fallback_url` clips. Admin assets bumped (admin.js v59).
  Deploy: Hub only, no migration.

### Social Intelligence Center UX fix (owner 6.165, 2026-12-22)

- Owner pressed verify, saw nothing, pressed again and got three runs;
  results also showed no clips/images and only a few items. The builder
  and tool-run buttons now disable immediately with a spinner, elapsed
  status and a re-entry guard, and reuse one idempotency key per intent
  so retries cannot duplicate a run. Media normalization now recurses
  into nested provider shapes (cover/play_addr/avatar url_lists, YouTube
  thumbnails derived from video id) and extracts playable video URLs;
  cards render inline video with poster and play badges, and stored
  results are re-normalized on read so old runs gain media without
  re-running. All items are reachable: inline load-more per result,
  paginated detail overlay (12/page), evidence gallery load-more over
  the latest 50 results, up to 50 items kept per result. Admin assets
  bumped (admin.js v58, admin.css v45). Deploy: Hub only, no migration.

### Social Intelligence Center visual redesign (owner 6.164, 2026-12-22)

- Owner rejected the first design and text-only results. The page is now a
  visual command center: radar hero with quota rings, three-step how-to,
  template chips with an inline verdict gauge and evidence cards, and a
  full operations console where every one of the 56 free tools is
  searchable, runnable in-platform with its own input form (like the Monid
  site) and returns a visual card immediately. Results are media cards —
  cover/avatar, author, metric chips and log-scale engagement charts —
  with a detail overlay listing every item; investigations show confidence
  gauges, platforms show usage charts, audit is a status timeline and the
  tool registry is grouped by platform. Server normalization now extracts
  per-item media, author, link, time and metrics into `normalized`
  (raw payload kept for audit) and the overview returns it. Admin assets
  bumped (admin.js v57, admin.css v44). Deploy: Hub only, no migration.

### Social Intelligence Center (owner 6.163, 2026-12-22)

- New «مركز التحقق والرصد الذكي» page in the Hub (Marketing section):
  free-only Monid verification across TikTok, YouTube, Reddit, Instagram,
  LinkedIn, people, TinyFish web search/fetch and DefiLlama — 56 free
  endpoints checked live 2026-12-22, `maxCost=0` on every run, paid tools
  never enabled. Quota engine with transactional reserve/commit/release,
  platform allocations, borrowing, urgent reserve, cache and idempotency;
  saved evidence, investigations with transparent verdicts, watchlists,
  audit log and tool registry with Arabic instructions. General MCP at
  `/mcp/verify` plus REST under `/api/hub/verify`, same counters.
  Migration `063_social_intelligence`. Deploy: Hub only; owner then
  enters the Monid key in the page (sealed at rest) and runs the live
  catalog check.

### Home page design restored after Our Work removal (owner 6.160, 2026-12-22)

- Correction: the prepared home documents first shipped for the Our Work
  removal were generated from the old static home page, so publishing
  them replaced the developed Hub home design (body.hv2, home-v2
  styles/scripts, about/film/path/offers/sticky blocks) with the old
  static layout. The prepared documents now carry the developed design
  exactly as published before (Hub v20), with only the selected-work
  block, the hero work button and the hero panel work links removed
  (panels retargeted to sector/solution pages), and the retired Zoho
  script swapped for nx-analytics. Republished live as Hub v23 ar/en.
  Deploy: Hub (prepared documents); no site, blog or migration needed
  for the live pages.

### Regulators marquee on Connect hero (owner 6.162, 2026-12-22)

- The empty space under the interactive approval board on
  ar/en services/connect now carries a small moving strip like the home
  trust strip: the regulatory-integration label over a slow marquee of
  authority logos (SAMA, CMA, ZATCA, Ministry of Commerce, REGA, TGA,
  Nafath), styled in the page dossier language with edge fade, pause on
  hover and a static wrap under prefers-reduced-motion. Static HTML and
  prepared site-content documents updated; service-connect.css v4.
  Deploy: Site + Hub; no blog, no migration.
- Correction (same day): the strip first shipped as a third child of the
  two-column hero grid, which broke the original hero layout. The board
  and strip now share one column wrapper (`.gc-side`) so the hero is
  exactly as before with the strip only under the board; grid children
  get `min-width:0`. service-connect.css v5.
- Second correction (same day): Hub-published hero HTML went live before
  the site CSS deploy, and the marquee intrinsic width widened its grid
  column, squeezing the title column. Hero tracks are now
  `minmax(0,...)` (service-connect.css v6) and the same critical guard
  ships as inline style attributes in the hero markup, so published HTML cannot overflow
  while static CSS lags behind.


### Landing permanent deletion unblocked for attributed pages (owner 6.161, 2026-12-22)

- Permanently deleting a landing page referenced by affiliate attribution
  touchpoints (e.g. the Due Diligence page, redirecting to
  /ar/services/scale/) failed with a bare "Server error": the touchpoints
  table is append-only evidence and its page_id FK is ON DELETE SET NULL,
  so the page delete fired an UPDATE the append-only trigger forbade.
  Migration 062_touchpoint_page_unlink recreates that trigger with the same depth guard as page
  revisions (migrations 002/060): direct edits stay forbidden, only the
  referential unlink from deleting the page passes, keeping touchpoint
  history with its page link nulled. Regression test in
  hub-page-redirects. Deploy: Hub only (migration 062); no site, no blog.

### Our Work section removed (owner 6.160, 2026-12-22)

- Owner directed deleting the whole Our Work section with all its pages
  (ar/en index and eight case studies). Every old URL answers 301 to its
  nearest alternative: the index to home, plate auctions to
  solutions/plate-market, and each case study to its matching solutions or
  sectors page (seeded in page_redirects by migration 061_remove_work_section). Nav and footer
  links removed site-wide, the home showcase section removed, hero sector
  panels retargeted, contact cards point at solutions, catalog/sitemap/llms
  entries dropped, and migration 061 removes the imported records and the
  work section. Deploy: site + Hub (migration 061); no blog. Follow-up:
  the 12 plate-auctions screenshots were dropped from the media lifecycle
  static-share registry so they orphan and delete, and prepared home page
  documents (site-content ar/en index.json, no work section) ship with the
  Hub so the published home pages can be reloaded and republished. The
  landing success panel and the home showcase data in nx.js (v146) no
  longer link to work pages; they point at solutions and the matching
  sectors pages. Footer verified free of work links in the Hub shell and
  every static page.
  Cleanup: remaining work links removed from the blog shell (nav and
  footer), 404 page and llms.txt; dead work carousel/story/switcher code
  removed from nx.js (v147), work styles from nx.css (v144) and the home
  showcase stage from home-v2 (v3); the stale hub-leads assertion now
  expects the solutions link. Static work files still need manual
  deletion in GitHub (snapshot push cannot delete files).

### Plate-auctions offer screen (owner 6.159, 2026-12-22)

- Owner's follow-up sealed-offer (som) capture (R2 media 104) added to
  the case study ar/en: it now illustrates the offers selling path and a
  new feature row explains the live 2.5% commission/total calculation,
  no deposit held on offers, and a new offer replacing the previous one,
  with floating notifications. Deploy: site + Hub; no blog, no migration.

### Plate-auctions extra screens (owner 6.158, 2026-12-22)

- Owner's follow-up overview, wallet and payment-completion captures
  (R2 media 101-103) added to the case study ar/en: a payment-completion
  feature row in the deal journey and an overview/wallet screenshot pair
  with floating notifications. Deploy: site + Hub; no blog, no migration.

### Plate-auctions case study refresh (owner 6.157, 2026-12-22)

- Laptop-frame hero auto-scrolling the full homepage capture, all eight
  owner-supplied screenshots (R2 media 93-100) replacing the old ones,
  rewritten ar/en feature copy, floating notification animation around
  every screenshot. Deploy: site + Hub; no blog, no migration.

### All designed offer share images installed (owner 6.156, 2026-12-22)

- Owner directed updating the social share image of every page designed
  today, none missed. Latest registered 1200x630 JPGs (original NX logo
  composited, never redrawn) are now `og:image`, `og:image:secure_url`,
  `twitter:image` and schema image on booking (media 61/62), insurtech
  (63/64), healthtech (65/66), proptech (67/68), ecommerce (71/72),
  sectors general on the ar/en homepages (73/74), logistics (75/76),
  on-demand (77/78), blockchain v2 (81/82), business-systems (83/84)
  and services/launch v4 (91/92), joining commerce and fintech from
  6.154. Homepages gained secure_url/type/1200x630/alt. All 22 image
  URLs verified reachable as image/jpeg; each is registered in the
  media lifecycle static share list so it is never orphaned, and
  `site-seo` now accepts registered R2 share images (2/2).
  Deploy: site + Hub; no blog, no migration. Social platforms may
  keep a cached preview for the same URL.

### Optional 301 alternative at archive/delete for every page (owner 6.155, 2026-12-22)

- Deleting or archiving any page — landing, site solution/sector/service,
  blog article — now offers an owner-chosen internal alternative URL
  («رابط بديل 301» in the admin dialogs, `redirect_to` in MCP): the old URL
  answers 301 to it and keeps its search value; left empty it answers 410
  and leaves the index cleanly. New `page_redirects` registry (migration
  `060_page_redirects.sql`) outlives permanent deletion; restoring or republishing clears it.
  Site pages gained archive, owner-only permanent delete and restore
  (admin `#/site`, MCP tools), overriding the static file. Blog delete/
  unpublish register in the Hub first and the blog server answers 301/410
  on a miss. Asset `admin.js?v=55`; regression `hub-page-redirects` 3/3.
  Deploy: Hub (migration 060) + blog; no site deploy.

### Commerce and FinTech share images (owner 6.154, 2026-12-22)

- The approved v2 offer images (1200x630 JPG, original NX logo composited,
  never redrawn) are now also the social share images: all four uploaded to R2 media (ids 51-54) and wired into
  `og:image`, `og:image:secure_url`, `twitter:image` and, for fintech,
  the Service schema image (type `image/jpeg`, 1200x630), replacing the
  old commerce share images and the generic `og-cover.png` on fintech.
  Binary files cannot travel through the GitHub snapshot push, so the
  images are served from R2; the media lifecycle counts these static
  share images and site-offer images as displayed usage, so they are
  never orphaned.
  Social platforms may keep a cached preview for the same URL.

### Site offers moved to the landing pages section (owner 6.153, 2026-12-22)

- The «عروض من صفحات الموقع» admin section moved from واجهة الصفحات
  والتصنيفات (`#/hub`) to صفحات الهبوط (`#/pages`), below the landing
  pages table, at the owner's direction. Functionality, API, permissions
  (`hub.manage` for editing) and data are unchanged; save/delete refresh
  stays in the landing pages section. Asset `admin.js?v=54`; regression
  in `admin-static`.

### Site pages as offers (owner 6.152, 2026-12-22)

- The owner can select any main-site solution, sector or service page
  (site catalog) as an offer from `/admin` → صفحات الهبوط (`#/pages`) →
  «عروض من صفحات الموقع»: service name, summary, image, commission
  percentage, and toggles for the offers hub (`/landing/`, `/landing/en/`)
  and the marketer portal. The image defaults to the page's own share
  image (`og:image`, previewed in the form) and the summary to its meta
  description; the image can be replaced by upload/library pick or URL.
  One row per language (migration `059_site_offers`); saving one language
  creates its ar/en pair row with its own page image and summary.
- Hub cards merge with landing offers (search, sort, pagination; a category
  filter excludes site offers) and link to the site page. The affiliate
  public page and the marketer portal list portal-enabled site offers with
  image, commission and the marketer's tracked link (`?ref=` on the site
  page, plus self-service short links).
- The commission percentage syncs into a real commission rule scoped to the
  offer; attribution and referrals stamp `site_offer_id`, so a confirmed
  payment earns the offer rate through the existing commission engine
  (a more specific affiliate/group rule still wins).
- SEO/GEO/AEO for the selectable pages: all 58 solutions/sectors/services
  pages (ar + en) now carry complete OG/Twitter metadata (site name,
  locale + alternate, image secure_url/type/1200x630/alt, twitter image
  alt; duplicate twitter tags removed, missing og:title/description added
  on the Scale pages), Service/SoftwareApplication schema with image,
  inLanguage and serviceType, plus existing Breadcrumb + FAQ schema.
  Sectors and services were added to `llms.txt` (ar + en), hub-enabled
  site offers appear in `/landing/llms.txt`, and the admin offers section
  shows a per-page SEO audit badge. Regression: `hub-site-offers`,
  `site-seo`.

### Permanent landing page deletion (owner 6.151, 2026-12-22)

- Owner-only (`super_admin`) permanent deletion of a landing page from the
  admin lifecycle card and the `delete_landing_page` MCP tool, with typed
  slug confirmation and a recorded reason. Published/scheduled pages must
  be unpublished or archived first. The page and its revisions are removed;
  leads/requests/tracking history stays unlinked, commission rules and AI
  jobs are unlinked, media files become orphans for lifecycle cleanup, and
  the deletion is audited. No migration.

### Auction showcase landing art cloned from plate-market (owner 6.150, 2026-12-22)

- Hero variant `auction` (live plate board with toast, leading/outbid
  states, bid bump, countdown extension, manual bid) and component
  `auction_showcase` (rail, market, account, deal, wallet, admin,
  rules, plates, calculator): server-rendered browser-window product
  screens in plate-market tokens, auto-scrolling showcase rail,
  commission calculator, ticking countdowns, Saudi plate SVG,
  illustrative figures labelled, reduced-motion static, readable
  without JS. This realistic-simulation professionalism is the
  standing standard for future offer pages. Regression:
  `hub-landing-art`.

### Distinct landing art: calendar hero, light simulation, sector icons (owner 6.147, 2026-12-21)

- Every new landing must look distinct. New hero variant `calendar`
  (light animated booking-calendar board, availability slots fill and
  confirm), simulation variant `light_console` (light modern platform
  console inside the section instead of the dark stage), per-sector
  icons on `use_cases` cards with a designed icon tile, and new line
  icons (calendar, home, medical, scissors, trophy, car, gift,
  building, mic, wrench, utensils, bell, card). Brand tokens only,
  reduced-motion respected. Smart-booking drafts revised to this art;
  sector heading broadened beyond restaurants. Regression:
  `hub-landing-art`.

### MCP protocol regression guarantee (owner 6.146, 2026-12-21)

- Live `/mcp/health` answered ok (172 tools, db ok, pool idle) while the
  assistant client `list-tools` aborted at an exact ~15s transport
  timeout; unauthenticated POSTs and unrelated external POSTs from the
  same VM egress hung the same way, proving the drop is in the client
  egress path, not the hub or the protocol. Server now negotiates
  protocol `2025-11-25` as well as older versions, and
  `hub-mcp-reliability` regression-tests the full handshake:
  initialize negotiation/fallback, silent initialized notification,
  tools/list shape, ping, unknown-method error, and timeout behavior.
  The assistant-side client retries only safe read handshake/list calls
  with backoff and never replays tool calls.

### MCP reliability hardening (owner 6.145, 2026-12-21)

- MCP requests no longer hang to the client timeout: auth is bounded (8s,
  single indexed query including roles/permissions, fast structured 503),
  read methods 10s, tool calls 35s, with one-line JSON logs carrying no
  token or arguments. New secret-free `GET /mcp/health` diagnostics (db
  ping, tool count, pool total/idle/waiting, uptime); pool counts also in
  `/api/health`; pool size env-tunable via `PG_POOL_MAX` with an
  idle-in-transaction timeout and a saturation queue watchdog log.
  Regression: `hub-mcp-reliability`.

### Hub hang resilience (owner 6.144, 2026-12-21)

- MCP `list-tools` timed out while the site answered, then the whole hub
  stopped answering (Coolify 503 / timeouts). Root-cause class: the mailer
  send fetch had no timeout and notification handlers run inside the outbox
  transaction, while the events worker ticked every 3s with no overlap
  guard — a hung send could hold pool clients until the pg pool (max 10,
  no connection/statement timeouts) was exhausted and every query,
  including MCP auth, queued forever. Fixes: 15s fetch timeout on send,
  single-flight events worker and 60s lifecycle tick, pool
  `connectionTimeoutMillis` 5s + `query_timeout`/`statement_timeout` 30s,
  and the HTTP listener starts before env bootstraps so health answers
  even if a bootstrap query hangs. Regression: `hub-resilience`.

### Offer-card edits reflect immediately (owner 6.143, 2026-12-21)

- Editing offer-card fields in the admin landing-page editor now shows on
  the site offers hub and in the marketer portal immediately, without
  republishing: `service_name`, category, priority and visibility are
  live columns, and the document `card` / `affiliate` / `summary` blocks
  are synced into the published snapshot on save for a published page.
  Draft sections and SEO still wait for publish, and the editor says so.
- The offers hub and affiliate program page no longer allow browser or
  shared-cache staleness (`Cache-Control: no-cache`; the server render
  cache was already invalidated by every write), so an edit is visible
  on the next load instead of after the old 60s + stale-while-revalidate
  window. Asset `admin.js?v=52`.

### Unified offer-card button (owner 6.142, 2026-12-21)

- Every offers-hub card (`/landing/`, `/landing/en/`), in the featured
  carousel and the full list alike, now carries the same entry button:
  «تفاصيل العرض» in Arabic, "Offer details" in English. A stored
  per-card `cta_label` is kept for existing documents but ignored, and
  the admin field is marked deprecated.
- The affiliate public offers carousel, which reuses the same card,
  uses the same unified button instead of «افتح العرض» / "Open the
  offer". Asset `admin.js?v=51`.

### Offer service name and compact marketer cards (owner 6.141, 2026-12-21)

- New dedicated `service_name` field on landing pages (migration
  `058_landing_service_name`), one per language row, editable in the admin
  landing-page settings and through the MCP create/update tools. Backfill
  and create-time defaults derive a sensible service name from the slug
  (e.g. ZATCA e-invoicing integration, digital entity & corporate
  websites), else the category name, else the internal name.
- Offers-hub cards, the affiliate public carousel and the marketer portal
  offer cards/detail now title cards with the service name; the hero
  marketing headline stays inside the landing hero only.
- Marketer offer cards are compact and contain exactly: service name,
  commission, a small dedicated commission-notes line, referrals counter
  and an offer-details button. NX identity colours, computed contrast
  >= 4.5:1 on the white card. Asset `admin.js?v=50`.

### Requests page responsive layout (owner 6.140, 2026-12-21)

- Requests page fits web and mobile widths: KPI cards go 3 -> 2 -> 1
  columns, status chips scroll in one row on mobile, filters and the
  bulk-action bar wrap with full-width controls on small screens, and
  alerts wrap without overflow.
- Requests table: scrolls inside its wrap on narrow web windows instead
  of pushing the page sideways (`.table-wrap` overflow, shared by the
  other wrapped tables), and becomes labelled stacked cards at mobile
  widths with every field, checkbox and spam-release action reachable.
  Layout only; design and contrast unchanged. Assets `admin.js?v=49`,
  `admin.css?v=42`.

### Email performance counters redesign (owner 6.139, 2026-12-21)

- Correspondence counters redesigned as light professional cards on the
  dark NX hero: brand top rule, frameless brand icon, dark label, value
  and subtext with computed contrast at least 4.5:1 on each card;
  bad/warn counters tinted with dark red/amber values. Root cause was a
  bold-stage override forcing dark slate text onto the dark hero.
- Same forced-dark override removed from the lead-detail dark summary;
  finance hero stat labels raised for contrast. Asset `admin.css?v=41`.

### KPI card headline and icons (owner 6.138, 2026-12-21)

- Requests KPI renamed to «طلبات صفحات الهبوط» (landing-page requests) with the number alone as the bold headline; KPI units render small and non-bold, and text status values render at a smaller size.
- KPI icons are frameless: no coloured tile, gradient or shadow; the icon itself carries the NX brand colour on every admin KPI card. Assets `admin.js?v=48`, `admin.css?v=40`.

### Admin notification detail level + where-note (owner 6.137, 2026-12-21)

- Notification settings already existed per event type and channel
  (active, roles, extra addresses, assignee) in Settings ->
  Notifications; each email rule now also carries a detail level
  (migration `057_notification_detail_level.sql`): `detailed`
  (default, full sections) or `summary` (title, intro and the
  where-note only). One unified branded format is kept on purpose;
  free-form templates are not offered.
- Every admin notification email ends with a plain note instead of a
  button: «يمكنك الاطلاع على التفاصيل عبر قسم …، صفحة …» (you can see
  the details in section …, page …), mapped per notice type
  (sales requests/leads, content blog/social run log, partners,
  finance, system health, media orphans).
- Content run problem/review/command notices are enriched: stream,
  run number and origin, scheduled and alert times, assigned
  executor and who claimed it, current status, what was expected,
  the previous run and its outcome, instant-start attempts and the
  recorded reason. Article/post failure notices carry stream,
  channel, publish time, status and reason.
- Asset `admin.js?v=47`.

### Admin notification email without CTA + configurable stale reminders (owner 6.136, 2026-12-21)

- Admin notification email no longer carries a CTA button or an admin
  link, for every event type (new request/lead, reply, email problem,
  stale/follow-up reminder, personal reminder, referral, marketer
  registration, content and command notices) in HTML and plain text; the
  legacy new-lead mail lost its button too. In-app notices keep their
  link, and customer/marketer email is unchanged.
- Deleted or archived records no longer notify: delivery rechecks the
  request/lead state, so an event queued before a delete or archive is
  suppressed instead of emailing the team about a gone record.
  Archiving, deleting or auto-archiving a lead cancels its open personal
  reminders, clears its follow-up date and clears its unread in-app
  notices; deleting a request does the same for that request.
- Stale-reminder frequency is configurable in Settings -> Notifications:
  enable/off, lead idle days (default 7), request-new business days
  (default 1), repeat spacing in days (default 1, at most once per
  Riyadh day) and a per-episode maximum (default 0 = no cap). Checks run
  every minute on business days (Sunday-Thursday, Asia/Riyadh) and stop
  when the record is handled, closed, deleted or archived. Personal
  reminders still fire once at their own due time. Asset
  `admin.js?v=46`.

### Deleted-request lead visibility + 90-day trash retention (owner 6.135, 2026-12-21)

- Deleting a person's last live request now auto-archives their lead, so
  they leave the leads list, pipeline board, counts and metrics instead of
  lingering after their requests were deleted. Guards keep the lead
  visible when a customer is linked, the stage is converted, the lead was
  created manually, or an opportunity, invoice, open/paid commission or
  live referral exists. Restoring a request brings an auto-archived lead
  back; a deliberate archive is never undone this way. Migration
  `056_deleted_request_lead_visibility.sql` repairs already-drifted leads
  with the same guards.
- Trash retention is now explicit: soft-deleted requests, leads and
  customers stay restorable for 90 days; after that a scheduled sweep
  (`purgeExpiredTrash`, server tick) anonymises their personal data
  irreversibly and restore is refused, while append-only audit/activity
  skeletons and money records stay intact. Admin copy states the 90 days
  in the delete dialog, the deleted banner and the section guides.
  Asset `admin.js?v=45`.

### Tracking-link root destination + page title alignment (owner 6.134, 2026-12-21)

- A tracking link whose custom destination is exactly `/` (the company
  home page, e.g. for an email signature) no longer fails with a bare
  "Server error": migration `055_tracking_link_root_destination.sql`
  relaxes the destination check from migration 003, which required a
  second character, while protocol-relative destinations stay blocked.
  Destination and name validation now answer in Arabic, and the link
  dialog defaults `utm_campaign=home` for `/`.
- Bold admin page titles align to the inline start (right in Arabic,
  left in English) instead of appearing centred, with actions at the
  opposite end. The rule is scoped to `.main.nx-bold`, so the blog,
  content calendar and social pages are untouched.

### Tracked-link card contrast root fix (owner 6.133, 2026-12-20)

- The marketer portal general tracked-link card no longer shows pale
  near-white copy on a light background: the bold layer had grouped its
  background with the light link row, while its text is authored for a
  dark stage. The card is restored to a dark navy stage with explicit
  descendant colours, small muted copy on light portal cards is darkened,
  and a computed-style regression test resolves the exact card classes in
  live stylesheet order (`nx.css`, then `affiliate.css`) at WCAG AA.

### Bold contrast correction (owner 6.132, 2026-12-20)

- Bold design must not make text pale: every text-bearing bold gradient
  stop in the admin, media library and marketer portal is darkened so
  white text meets WCAG AA (>=4.5:1), muted text on light surfaces is
  dark slate, and text on dark stages (sidebar, hero, table heads,
  wallet, contract head, auth side) is explicitly near-white. Badges,
  tabs, chips, placeholders and small text are darkened on their tints.
  Asset `admin.css?v=38`; affiliate assets are content-fingerprinted.
  Guarded by a computed-contrast regression test in `admin-static`.

### Bold media library and overview recent cards (owner 6.131, 2026-12-20)

- The media library joins the bold admin stage as its own section
  (magenta/violet accent, dark hero, gallery cards with hover lift and
  thumbnail zoom, styled orphan rows); the rest of the content section
  (blog, social, content calendar, site pages) remains excluded and
  unchanged.
- The overview «آخر العملاء المحتملين» (latest leads) and «آخر الصفحات»
  (latest pages) cards are redesigned as rich linked rows under dark
  gradient headers with icon tile and count chip, replacing the plain
  tables; the whole row opens the record. The overview payload only adds
  already-permitted fields. Functions and permissions are unchanged.
  Asset versions `admin.js?v=43`, `admin.css?v=37`.
- The whole marketer portal gets the same bold stage: per-section accents
  for overview, offers and offer detail, links, referrals,
  wallet/withdrawal and account tabs/contract, plus bold auth screens.
  Language switch, contract signing flow and the print contract are
  unchanged.

### Lead/request contact sync (owner 6.130, 2026-12-20)

- A lead still «جديد، لم يتواصل بعد» (new, not contacted yet) now leaves
  that stage on any documented handling: a request worked, answered,
  waiting, done or closed (single or bulk), an email sent on a request or
  personally from the email center, a customer reply, or a logged contact.
  Only `new` → `contacted`, with `first_response_at` stamped and a timeline
  activity naming the evidence; further stages are never regressed, bulk
  campaign mail does not count, and closing one request never closes the
  person. Migration `054_lead_contacted_sync.sql` backfills leads that had
  already drifted, from evidence on record only.

### Bold admin redesign, content excluded (owner 6.129, 2026-12-20)

- Route-scoped bold stage for the overview, sales CRM, marketing
  landing/offers, partners, finance and system settings/MCP pages:
  dark gradient hero head with a section chip, per-section accent hues,
  glowing sidebar, glass topbar, gradient KPI cards, dark-header zebra
  tables and pill tab strips, adapting affectUI/Tremor/shadcn patterns
  vanilla in the NX identity. The content section (blog, social, content
  calendar, site pages, media) is not in the scope map and renders
  exactly as before. Presentation only; no API or permission change.
  Asset versions `admin.js?v=42`, `admin.css?v=36`.


### Affectui-inspired admin layer (owner 6.128, 2026-12-20)

- Decision Inbox appended to the overview after the KPI grid: pending
  instruction proposals, pending marketers (approval and email
  verification), pending withdrawals and under-review referrals in one
  section with group filter chips. Quick approve/reject uses only existing
  endpoints and the exact write permission each backend route requires
  (`content.manage`, `affiliates.manage`, `commissions.approve`); referral
  review opens the existing dialog (target status + reason), so no
  one-click decision was invented. Reasons are asked where required, a
  failed group is named instead of dropped, and the inbox re-renders in
  place after a decision. The liked overview layout above it is unchanged.
- Tool Call Cards: audit events render as one-line expandable cards
  (actor, action, entity, time; raw code, channel and before/after/meta
  inside) with channel filter chips (assistants/panel/system/API) over the
  loaded events; the latest MCP assistant actions are appended to the MCP
  connections page (`audit.read` only, existing `GET /audit`).
- Email Draft review in the correspondence center: «مراجعة وإرسال» opens a
  review step with the recipient summary, editable subject/body synced
  back to the compose form, and a live preview panel; sending still goes
  through the existing `POST /emails`.
- Change Summary since last visit on the overview: a per-user
  `localStorage` baseline plus activity, assistant-action and pending
  counts from the overview payload already loaded; dismissible, and the
  first visit only seeds the baseline.
- Reusable `emptyState` and `filterChips` (filter-menu style) applied to
  the inbox, audit, email center, marketers, referrals and withdrawals;
  link chips keep the exact server filters, button chips filter loaded
  rows only. Blog, content calendar and creative pages are not restyled.
- Asset versions bumped (`admin.js?v=41`, `admin.css?v=35`). No API,
  schema or permission change. Tests: `admin-static` 6.128 checks plus the
  DOM simulation covering change-summary dismiss, all four inbox decisions
  against a mocked API (no live CRM/email/notification side effects),
  audit tool cards/filter/empty state, and draft edit-to-send.

### Admin UX layer + Phase 1 UI surfacing (owner 6.127, 2026-12-19)

- Command palette (cmdk-style, vanilla): Ctrl/Cmd+K or the topbar search
  button opens a dark, RTL-aware palette over every permission-allowed page,
  settings section and quick action (spam review, awaiting-payment referrals,
  pending withdrawals, new landing page/tracking link/lead/invoice/payment/
  email, refresh). Arabic-normalised search (diacritics, ة/ه, ي/ى, hamza forms),
  arrow/Home/End/Page keys, Enter, Esc, focus restore; never opens under a modal.
- Sonner-style stacked toasts: notices queue (max four) with icons, dismiss
  buttons and pause on hover/focus instead of replacing each other. Page-level
  notices are unchanged; money-guard errors additionally toast so they are seen.
- Generic opt-in sortable/filterable tables on the key admin lists (landing
  pages, marketers, referrals, leads, requests, customers, invoices, ledger
  entries, payments, commissions, withdrawal requests): header sort with
  `aria-sort`, third click restores the original order, numeric/date/money
  aware via `data-sort-value`, and an instant Arabic-normalised filter where
  the page has no instant filter of its own. Sorting/filtering act on loaded
  rows only, so server filters and pagination are preserved exactly.
- Recharts-style SVG donut charts, additive only: landing-page status and
  commission-amount distribution below the existing overview charts (the liked
  overview layout above them is unchanged), and channel/device visit shares on
  the analytics overview. Legend, shares, centre total and hover titles; data
  comes only from what each page already loaded. The blog, content calendar
  and partners/finance creative pages are not restyled.
- Phase 1 (6.126) surfaced in the UI: spam requests get a «ليس مزعجًا — تحرير»
  release button with a confirmation explaining normal intake and no
  retroactive attribution; a closed marketer's page shows a final-settlement
  card and, with `commissions.approve`, creates a withdrawal on their behalf
  (reason required, currency chosen, approval/payment remain separate steps);
  money/state guard errors (`money_attached`, `on_hold`, `duplicate`, generic
  409 and withdrawal blockers) speak Arabic first with the server detail kept
  underneath; referrals gain the «بانتظار الدفع» (`awaiting_payment`) filter
  chip and an in-table explanation that success waits for collected payment.
- Asset versions bumped (`admin.js?v=40`, `admin.css?v=34`). No API, schema or
  permission change. Tests: `admin-static` UX-layer/preservation checks plus
  `admin-dom.test.js`, a DOM simulation (mocked API, no database) covering
  boot, overview/donuts, palette keyboard flow, toast stacking, sort/filter,
  spam release, money-guard messaging, awaiting-payment and the closed-marketer
  withdrawal.

### Smoke-journey gap fixes (owner 6.126, 2026-12-19)

- Migration `053_smoke_gap_fixes`: per-address email opt-outs, form-submit
  idempotency keys, journal VAT/commission-adjustment entry types, and
  `adjusted` removed from commission statuses (ledger-only; legacy rows
  return to `pending`).
- Affiliate: suspend/close/reject releases unlocked attributions and locked
  attributions free the visitor after one window; earned money after closure
  settles via an admin-created withdrawal (reason required, minimum waived
  for final settlement); referral review transition matrix;
  `awaiting_payment` wired to invoice issue/void/payment.
- Customer: form-address `?ref=` attributes under review, `_page` bound to
  published pages carrying the form, spam release, submit idempotency,
  dedupe concurrency/identity-split/last-contact window, merge moves
  correspondence and reminders, invoice/journal VAT split and commission
  mirroring without overwriting opportunity value, Resend race replay,
  inbound body-loss retry (502), reply sender check, per-address opt-out,
  delete/archive money guards and restore duplication guard.
- Tests: `hub-smoke-gaps.test.js` (13 targeted tests) plus journey/invoice/
  email expectation updates. Admin UI surfacing is Phase 2 (not in this batch).

### Partners & finance admin design sweep (owner 6.124, 2026-12-19)

- Fix: the sweep renamed the shared `initials` helper to `finInitials`
  without updating its existing callers, so `baseShell` threw a
  `ReferenceError` on every route and the panel stayed on «جار التحميل…».
  The original name is restored, admin asset versions are bumped
  (`admin.js?v=39`, `admin.css?v=33`), and a boot regression test guards it.

- One shared vanilla design layer for شركاء التسويق and المالية in the admin
  hub, adapting the owner's reference repositories without a React build:
  Tremor-style KPI cards, shadcn-like surfaces, Tabler icons, Recharts-style
  funnel and stacked distribution bars, avatar identity rows, code chips and
  a vertical status timeline, all inside the NX identity with reduced-motion
  and mobile card tables.
- Marketers list gains a hero, active/pending/click/referral KPIs, a
  partners funnel and per-marketer conversion; marketer detail gains a
  profile hero, performance KPIs, a referral journey funnel, per-page
  performance bars and a status timeline instead of a bare table.
- Referrals gain status KPIs, a referral funnel and instant client-side
  filtering; the program page gains a summary hero. Invoices gain collection
  KPIs and a collected/outstanding stack, accounting entries gain totals,
  payments gain a hero, KPIs and a status distribution, commissions gain
  state KPIs and a distribution stack, and payouts gain a summary hero over
  the existing statements/withdrawals control. No API or schema change.

### Resend all-events completeness (owner 6.123, 2026-12-19)

- The email overview now counts every Resend state: delayed, suppressed and
  scheduled KPIs (plus a failed tile) join sent/delivered/opened/clicked/
  replies/bounced/complained/unsubscribed, and the message list gains
  delivered, delayed, suppressed and scheduled filters. Each count is per
  message that ever reached that state, so a KPI always matches its filter.
  The replies count now includes lead-only replies (`lead_messages`) beside
  request replies.
- Campaign cards and the campaign page show delayed, suppressed, scheduled
  and failed stats from the same KPI source.
- Recent Resend events (`GET /api/hub/email-events`, settings → البريد) say
  where each event came from — request, request reply, email center,
  campaign, lead reply, or honestly unmatched (no longer labelled a team
  notice; it may be mail sent outside the Hub) — and link to the lead,
  request, message and campaign, with the click link or bounce/failure
  reason shown. Matched events now also store `lead_id`.
- The first delivered, opened and clicked event of an email-center message
  lands once on the lead timeline («حالة البريد», with the subject and the
  first clicked link); repeats and second links do not duplicate it. A
  scheduled chip joins the delivery chips (request, lead, customer
  correspondence, email center), and the message page names suppressed,
  scheduled and delayed-then-delivered states.
- Test fix: the affiliate-offers static test still expected the client-side
  language filter removed in owner 6.122; it now asserts the portal-language
  library fetch and the `pairs` deep-link conversion. No live email was sent
  in tests (stubbed mailer, signed webhook fixtures, throwaway PostgreSQL).

### Review fixes: terms summary test, feature register, decision order (2026-12-19)

- The site test now expects the affiliate terms summary card
  (`lpx-term-sum`, owner 6.111) instead of the removed summary chips
  (`lpx-term-chips`), and asserts the old class is gone.
- The feature register now covers owner decisions 6.101–6.122 in order
  (rows 27–48; it previously stopped at 6.100 with 6.122 appended out of
  sequence), and rows 24/25 are back in decision order.
- Owner decisions 6.101–6.122 sit in numeric order inside section 6,
  before the open owner actions (section 7), with one consistent status
  form (built on this local branch; live after push + Hub deploy, naming
  the migration where one runs on boot); earlier out-of-order rows
  (6.57/6.59, 6.83, 6.91/6.92) are also back in sequence, the section 6
  table gains its Notes column, and an unescaped pipe in 6.93 is fixed.
- The media lifecycle header comment and `MEDIA_LIFECYCLE.md` no longer
  say deletion is never automatic: deletion is manual owner-confirmed or
  scheduled after 30 days with 7-day notice and a keep exemption
  (owner 6.100), references re-checked either way.

### Affiliate registration admin email and password recovery (owner 6.122, 2026-12-19)

- A new marketer registration now emails the team (migration
  `052_affiliate_registration_email.sql`): the `affiliate.registered` email
  notification rule is seeded active for `super_admin` and
  `marketing_manager`, carrying over any extra addresses configured for
  new-request email, and stays editable in settings → notifications. The
  email uses the same branded notice template as a new request, with the
  marketer's details (contact card with call/WhatsApp/email, account type,
  place, channels, website, social profiles, experience, terms version,
  current status) and a button to review the application in `/admin`.
  An active email rule that resolves to no recipient falls back to
  `MAIL_ADMIN` instead of dropping the notice silently.
- Marketer password recovery is hardened end to end: the reset email uses
  the branded customer template in the marketer's language (English links
  open the English reset page), the link lifetime honours
  `RESET_TOKEN_MINUTES` (default 60, clamped 5–1440) and is stated in the
  email, tokens stay hashed, single-use and superseded by a newer link,
  weak/email-name/reused passwords are refused without burning the link,
  and a successful reset ends every session and is audited. Requests answer
  identically for unknown, unverified, rejected, closed and throttled
  addresses; only accounts that may sign in receive a link. On top of the
  per-IP recovery limiter, a per-account throttle allows one link a minute
  and three an hour, so a marketer's inbox cannot be flooded and their live
  link cannot be invalidated by repeated requests.
- One language switch only (owner 6.122): the header pill converts the
  portal and its offers together. The separate offers language toggle and
  the per-offer Arabic/English version button are removed, the legacy stored
  offer-language preference is dropped, and `GET /api/aff/library?lang=`
  returns only that language's offers (title, summary, audience, category,
  commission, share kit and materials all in the portal language), so an
  English portal never shows an Arabic offer. A deep link kept across a
  header switch (`#offers/<other-language slug>`) opens its pair in the
  portal language via the library `pairs` map; an offer with no version in
  the portal language shows a localised unavailable notice instead of
  mixed-language content.
- Signed-in password change now matches the documented policy: email-name
  and reused passwords refused, every other session ended (the current one
  stays), outstanding reset links killed, and the change audited. All
  marketer emails (verification, approval/status, recovery) use the branded
  customer frame.

### Affiliate account tabs with missing-data alerts (owner 6.121, 2026-12-19)

- The marketer account page is now four tabs (Personal details, Bank
  details, Contract, Security) with a profile-completeness progress card.
  A tab with missing data carries a red alert badge with the missing count
  (green check when complete); missing items are also listed as clickable
  chips, and the sidebar/bottom-nav account item shows the total. Deep
  links `#account/<tab>` open a specific tab; badges refresh in place
  after saving profile/bank details or signing the contract.
- The marketer overview shows an elegant navy banner when the affiliate
  contract is unsigned (or a new version awaits re-signing), asking to
  complete activation/signing with a button straight to the contract tab.

### Affiliate wallet section contrast (owner 6.120, 2026-12-19)

- The wallet journey panel on the public affiliate page is now a dark navy
  stage, so flow steps, commission-state cards and the payout note keep
  high-contrast white/pale-blue text instead of pale text on a light panel.
  The section heading is capped at a compact size.

### Affiliate agreement refinement (owner 6.119, 2026-12-19)

- The marketer contract is now a proper affiliate marketing agreement for
  NX Solutions as first party (operative clauses from appointment and
  attribution through commission earning, payout, refunds/set-off, taxes,
  IP, PDPL, termination, liability, Saudi law/Riyadh courts and electronic
  execution), with the program terms annexed, parties block, automatic
  signing/approval date in the header and execution block, and the
  certified-electronic footer.
- ID field is capped at ten characters with a live counter and format-aware
  input; entered nationality/ID type/ID number reflect live and in full in
  the marketer's own contract. The ID stays sealed at rest, is decrypted only
  for the owner's own portal/PDF, is not duplicated in snapshot JSON, and
  audit keeps the masked form.
- Signing shows the animated «تم تفعيل العقد وتوقيعه بنجاح» success state,
  removes all signing/activation controls, and offers contract PDF download.
- Admin affiliate settings edit terms and agreement text as one versioned
  legal bundle (migration `051_affiliate_contract_text.sql`, token
  substitution, built-in template fallback); publishing affects the public
  terms page and new contracts only — signed snapshots are immutable and
  re-signing is requested. Legal paragraph structure is preserved on save.

### Affiliate program open-offers carousel (owner 6.118, 2026-12-19)

- The public affiliate page "available offers" section is now an elegant
  scroll-snap carousel reusing the offers-hub card and carousel engine
  (arrows, dots, swipe, RTL, reduced motion): up to 9 newest open offers in
  the page language, each card carrying the offer image (card cover, else
  social image, else branded placeholder), category, title and summary.
- A "Browse all offers" / «تصفح جميع العروض» button below the carousel
  links to the public offers hub (`/landing/`, `/landing/en/`).

### Affiliate portal sections hidden by site CSS (owner 6.117, 2026-12-19)

- Root cause found by rendering the portal with the live stylesheet order:
  the dashboard shell loads the main site stylesheet (`nx.css`) before
  `affiliate.css`, and `nx.css` reuses `aff-*` class names for the public
  affiliate program page. Its `.aff-panel{display:none}` (program-page tab
  panels) hid every portal section card — account personal/bank details,
  the electronic contract, offer targeting texts and marketing materials —
  and `.aff-msg{display:none}` hid portal notices. The 6.116 below-the-fold
  explanation was wrong; the sections were rendered but display:none.
- Portal stylesheet now explicitly outranks the colliding site rules under
  `body.aff-dash-on` (panel/msg display, note/icon/link-row/badge resets),
  `[hidden]` always wins so the contract sign form stays closed until the
  sign button opens it, and the offer-detail rail stacks earlier (1180px).
- Regression test asserts the portal resets cover every site `display:none`
  collision and that account/offer-detail render markers exist.

### Offer texts/materials and contract discoverability (owner 6.116, 2026-12-19)

- Investigation: live affiliate asset v=17 was byte-identical to local and
  contained the targeting texts, materials and contract; the sections sat
  below the fold with no signpost, and empty states rendered nothing.
- Offer detail now opens with section jump chips (tracked link, targeting
  texts, marketing materials, instructions); targeting-texts and materials
  cards always render, with an honest note when the account is not yet
  active or no materials are attached. Account page opens with a contract
  banner jumping to the electronic contract section.
- Affiliate asset version is now a content fingerprint of affiliate.js/css,
  so cache can never serve a stale portal after deploy.

### Offer targeting tabs and compact offer hero (owner 6.115, 2026-12-19)

- Ready targeting texts are five channel tabs — WhatsApp, Twitter/X
  (280-fit with counter), TikTok & Snap (3-second hook script + caption +
  hashtags), Instagram (caption + hashtags), and Other (generic text plus
  LinkedIn share and email with subject). Generated kit now produces every
  channel from the offer title/summary/audience; explicit page kit entries
  override per channel, generated defaults fill the rest.
- Offer detail hero resized to page proportions: narrower media column,
  compact padding/title/summary (3-line clamp), smaller chips, mobile
  21/9 cover. Affiliate asset version v=17.

### Offer detail redesign and strict offer-language filter (owner 6.114, 2026-12-19)

- Fixed offers mixing Arabic and English under one language selection:
  `.aff-item{display:flex}` overrode `[hidden]{display:none}`. Cards now
  re-render from the strictly filtered list; toggle shows per-language
  counts and the choice persists (default: portal language).
- Offer detail (`#offers/<slug>`) redesigned as a product page: split hero
  with cover/chips/audience/actions, sticky commission + performance +
  commission-journey rail, tracked-link panel, channel-tabbed ready texts
  (WhatsApp/X/LinkedIn/Instagram/email), featured-video materials and
  checklist instructions. `portalLibrary` adds `pair_slug` for the
  other-language version; affiliate asset version v=16.

### Marketer account page, electronic contract and terms editor (owner 6.113, 2026-12-19)

- Account tab: registered personal information, bank details in place
  (IBAN sealed/masked), and a designed electronic affiliate contract
  (NX logo, company first party, marketer second party, numbered terms
  clauses, certified-electronic footer) with print/PDF.
- "Activate and sign" flow: nationality (Saudi Arabia first), ID type
  (national ID/iqama/passport) and ID number reflected masked into the
  contract; validated, sealed, snapshotted with timestamp/IP/user agent
  (migration `050_affiliate_contracts.sql`), audited.
- Admin terms editor clarified with next-version suggestion and previews;
  a new version reflects on the public terms page and new contracts,
  signed contracts keep their snapshot, re-signing is requested.

### Marketer offers page overhaul (owner 6.112, 2026-12-19)

- Offers are compact cards (name, brief, commission, stats) with a
  "Market this service" button opening an offer detail view (`#offers/<slug>`):
  full details and instructions, tracked link, short-link creation, editable
  ready targeting texts per channel (WhatsApp/X/LinkedIn/Instagram/email) with
  copy and share actions, and ready marketing materials (images and offer
  video with download/copy).
- Automatic: every newly published landing page appears in the offers library
  with generated share texts and materials derived from its own document
  (social/OG image, card cover, section videos); explicit affiliate share kit
  or assets on the page still win. Sharing the tracked link carries the offer
  OG image automatically (landing render: social image, else card cover, else
  site cover).
- Offers language toggle (Arabic/English, defaults to portal language) instead
  of showing both languages at once. The general tracked-link card explains it
  markets all site pages/services/products and that any customer request,
  booking or contact form carries the marketer code automatically, with a
  framed targeting tip. The email-confirmed welcome card is dismissible and
  one-time. Copy-link field text is dark and clearly readable, including
  selection. Affiliate asset version 14.

### Affiliate terms creative legal design (owner 6.111, 2026-12-19)

- Affiliate terms page redesigned in the creative legal language of
  `/ar/legal/terms` (legal-v2): dark dotted hero with breadcrumb, compliance
  kicker, version/date meta and rings art; sticky numbered contents rail;
  "in short" summary card; numbered clause cards with target highlight;
  related-documents cards and an ask banner; print and reduced-motion rules.
  Arabic + English. The compact heading scale from owner 6.110 is kept.
  No content, route, or terms-version change.

### Affiliate terms heading scale (owner 6.110, 2026-12-19)

- Terms page headings shrunk to a legal-document hierarchy: page title
  clamp(1.55rem, 2.4vw, 2rem) and clause headings clamp(1.05rem, 1.4vw, 1.2rem)
  via scoped CSS that outranks the generic landing h1/h2 clamp; contents
  links .95rem. No content or route change.

### Invoices, accounting entries, payment-event intake, sidebar scroll, compact affiliate header (owner 6.109, 2026-12-19)

- Migration `049_invoices_accounting.sql`: invoices (deal value excl. VAT, VAT,
  total, number, customer/opportunity/lead links, issued/partially_paid/paid/
  void) and an append-only accounting journal. Admin records each collected
  instalment against an invoice; confirming it earns the affiliate commission
  on the collected net (proportional VAT share), partial payments earn per
  instalment, refunds reopen the invoice and reverse the commission, void
  writes a reversing entry. Statements report invoiced/collected/outstanding.
- Generic signed payment-event intake now also creates + confirms a payment
  against an existing invoice or customer+opportunity (idempotent external
  reference, amount checked), so a future paid landing page earns commissions
  automatically through the same path. No provider is faked.
- Admin Finance gains «الفواتير والقيود» (invoices + journal), invoice detail
  with instalments/commissions/entries, and issue-invoice from the customer
  page. Marketer wallet shows the masked source invoice reference.
- Admin sidebar scroll position is preserved across navigation and the active
  item is revealed with the smallest adjustment instead of resetting to top.
- Affiliate page header register/login buttons are compact pills with shorter
  labels, responsive, so they no longer crowd the main menu sections.

### Affiliate register and sign-in pages redesign (owner 6.108, 2026-12-19)

- Split-screen auth pages (register, sign in, forgot, reset, verify) gain an
  animated referral-to-wallet mini simulation on the brand side (visit,
  referral locked, confirmed payment, wallet ready to withdraw), a mobile
  value strip, Tabler-style input icons, valid/invalid field states with
  `aria-invalid`, password visibility with eye/eye-off, a shared strength
  meter on register and reset, a Caps Lock hint, busy submit states and
  Sonner-style toasts. Terms/privacy acceptance cards highlight when checked.
- Auth flows and security are unchanged: same routes, rate limiter,
  same-origin guard, session cookie and validation rules. Asset version
  bumped to `v=13`.

### Affiliate terms v2 and structured terms page (owner 6.107, 2026-12-19)

- Migration `048_affiliate_terms_v2.sql` publishes comprehensive Arabic and
  English program terms (eligibility, attribution, prohibited promotion,
  payout holds/reversals, taxes, termination, liability, brand/IP, PDPL,
  Saudi governing law), replacing only the untouched baseline v1.
- Terms page renders summary chips, a table of contents and structured
  clauses. Drafting: owner/legal review recommended.

### Affiliate program page: contextual header CTA and wallet journey (owner 6.106, 2026-12-19)

- Affiliate pages replace the site project button in the header with marketer
  sign-in and register actions; signed-in marketers see one dashboard button.
- New animated wallet section: referral to commission states to withdrawal
  request to transfer, with the live minimum withdrawal and payout transparency.

### Affiliate dashboard overhaul: sidebar, offers, wallet, withdrawals (owner 6.105, 2026-12-19)

- The marketer dashboard is rebuilt in the admin hub design language with a
  grouped sidebar (overview, offers, links, referrals, wallet, account),
  KPI cards, an SVG funnel and commission-state donut, toasts, a Ctrl/⌘K
  palette and a mobile drawer/bottom bar. Patterns are adapted in vanilla
  JS/CSS (shadcn/Radix surfaces, Tabler-style icons, Tremor KPIs,
  Recharts-style charts, Sonner toasts); no React/Tailwind build. Legacy
  hashes `#library` and `#commissions` still resolve.
- Affiliates get a wallet API (`/api/aff/wallet`): ledger balances with
  rejected (= reversed) shown separately, held / in-withdrawal / available
  amounts, commission states, withdrawal history, and masked payout bank
  details. The IBAN is validated (format + mod-97 checksum), sealed at rest,
  and only ever returned masked to the portal; finance sees the full IBAN on
  the admin withdrawal detail (`commissions.pay`, audited).
- Withdrawal requests (`/api/aff/withdrawals`) reserve selected payable
  commissions (default: all available), enforce an active account, saved
  payout details, the finance minimum withdrawal (default 100 SAR) and the
  withdrawals on/off switch in finance settings. Admin approves, rejects with
  a reason, or pays an approved request with a bank reference — paying reuses
  the manual payout path atomically, so a commission can never be paid twice
  or around an open request.
- Admin payout hold/release on commissions (`/commissions/:id/hold|release`,
  reason required): held commissions are excluded from withdrawals and manual
  payouts until released.
- Affiliate statements (`/affiliate-statements`, optional `from`/`to` period):
  per-marketer earnings, revenue, holds, withdrawals and payouts, plus
  platform confirmed-payment net revenue, commissions by state, payouts and
  pending withdrawals. Withdrawal events notify finance in-app and email the
  affiliate on approval/rejection (payment already emailed as a payout).
  Migration `047_affiliate_wallet.sql`.

### Partner hero ecosystem message, red play mark, AI orb removed (owner 6.104, 2026-12-19)

- Hero film play affordance is now a red YouTube-like play mark on the physical
  right of the video frame, keeping expand-with-sound behaviour.
- The hero AI orb/avatar element is removed entirely; the agent live-event
  pill remains on its own.
- Partner landing drafts retitled around the integrated-ecosystem message:
  AI coding is fast, but the business needs a deeper harmonised ecosystem
  (customer website, internal operations systems, government/third-party
  integration) as a growth engine for efficiency and compliance.

### Landing asset cache-busting and simulation framing (owner 6.103, 2026-12-19)

- Landing CSS/JS asset version is now a content hash computed at boot, so any
  change busts browser/CDN caches automatically. The manual version was not
  bumped when the simulation CSS shipped, so the simulation rendered unstyled
  from a day-old cached stylesheet.
- Simulation screen card framing tightened (no oversized empty screen, field
  label/value separated, mobile toast in flow) and sections get a
  scroll-margin so anchors clear the fixed header.

### Hero film play circle and smaller AI orb (owner 6.102, 2026-12-19)

- Cinematic/video hero films show a gradient play circle with a "Play with sound" label over the
  muted looping preview. Clicking expands the stage a little and plays from the start with sound
  and native controls; close, Esc, or the end of the film returns to the muted preview. Keyboard
  accessible, reduced-motion respected.
- The hero AI orb is smaller (74 to 52 px, avatar 118 to 84 px) with a refined gradient and glow.

### Interactive code simulation component (owner 6.101, 2026-12-19)

- New landing component `simulation`: the sector-page animation pattern inside
  the landing platform. Scenes cycle automatically and by tap, each with a
  realistic live screen mock: typed fields, check rows lighting in sequence,
  count-up metrics, streamed event log and a notification toast.
- Server-rendered and readable without JS; RTL and `prefers-reduced-motion`
  respected; scene data is illustrative, never real customer data.

### Media library tabs, usage tags and scheduled orphan cleanup (owner 6.100, 2026-12-19)

- Media library split into displayed-files and orphan-files tabs; orphan tab
  explains why orphans exist and the deletion policy.
- Every displayed file card is tagged with where it is used (site page,
  landing page, article, social, knowledge, offers), naming the page/article.
- Deleted and missing-object records move to the orphan tab instead of empty
  cards; referenced-but-missing files are flagged for repair.
- Orphans are auto-deleted after 30 days orphaned, with owner notice 7 days
  before; owner can delete immediately or keep (exempt). Referenced/recent
  files are never auto-deleted; all deletions audited. Migration `046_media_library_tabs.sql`.


### Media lifecycle cleanup (owner 6.99, 2026-12-19)
- R2 keeps only displayed and approved files. Registered media now carries a
  lifecycle state (`active` / `orphaned` / `deleted`, migration
  `045_media_lifecycle.sql`): references are collected from live documents
  (landing working copies and published snapshots, landing hub, site pages,
  content items, approved knowledge), and files nothing references any more —
  trials replaced during page development or dropped before approval — are
  marked orphaned automatically after landing updates and publishes. The
  media library gained an owner-only orphan report (registered orphans plus
  unregistered R2 objects under the Hub prefix) and confirmed, reasoned,
  audited deletion with a 24-hour grace period and a reference re-check at
  delete time; blog files are never touched. No MCP deletion tool by design.
  See `docs/admin/MEDIA_LIFECYCLE.md`.

### UTM attribution wiring (owner 6.98, 2026-12-19)
- Every link the system generates now carries UTM parameters under one naming
  convention: `utm_source` is the platform (`x`, `instagram`, `tiktok`, …),
  `utm_medium` is how it left (`social`, `blog-share`, `share-button`), and
  `utm_campaign` is the offer/article slug (landing campaign key, so both
  languages roll up together). Tagging is server-side at post submission, on
  post edit, idempotently again at Buffer delivery, and in the blog share
  buttons; existing parameters are preserved, external and short tracking
  links are untouched, and canonical URLs stay clean. Manual tracking links
  and automatic tags report together in the analytics UTM tree and in
  landing-page performance (visits and form requests by source/medium/campaign).

### Executor scope clarity (owner 6.97, 2026-12-19)
- Both executor cards (summary in «المدونة والسوشال ميديا», management in
  اتصالات MCP) now open with one shared scope block: the executor only decides
  who runs scheduled content work (blog articles, article sharing, social
  posts, owner create-now requests including landing pages) and grants no
  platform control — no settings, users or keys, finances, or data changes
  beyond the connection's own permission bundle, which remains each
  assistant's actual powers. Pinning decides only who receives scheduled work.

### Blog and social media tab rename, executor summary (owner 6.96, 2026-12-19)
- The AI settings tab «المدونة وBuffer» is now «المدونة والسوشال ميديا» (Blog and
  social media); the route key is unchanged and Buffer is named inside the tab
  as the social publishing tool. Executor management stays with the MCP
  connections — the executor is an MCP connection and also governs commands
  and landing requests — while the renamed tab opens with an executor summary
  card (pinned executor, pass times, pending orders) linking back to it.


### Sidebar order and Marketing partners rename (owner 6.95, 2026-12-19)
- The hub sidebar now reads المحتوى (Content), المبيعات (Sales), التسويق
  (Marketing), شركاء التسويق (Marketing partners), المالية (Finance), النظام
  (System): the Marketing section sits directly above the partners section,
  renamed from «الشركاء» to «شركاء التسويق». Routes are unchanged and page
  pretitle breadcrumbs follow the sidebar group automatically.

### Lead cards clarity and Resend reply routing (owner 6.94, 2026-12-19)
- **Next step vs reminders.** The two lead-detail cards are now unmistakable: «الخطوة التالية»
  is a blue commitment card (one action owed to the lead plus its due date, overdue state,
  drives the stale alerts) and «تذكيراتي» is a dashed amber personal-alarm card (several
  reminders for the owner, snooze/done, no effect on the lead's plan or stage). Each card
  carries a one-line explanation and the next-step field shows a full example.
- **Lead email replies (migration `044_lead_email_replies`).** A reply to an email-center
  message sent from the lead page now lands on the lead even with no form request
  (`lead_messages`, timeline activity, `lead.reply` notification, unarchives an open lead);
  request replies keep attaching to the request and now also add a lead timeline activity.
  The customer page gained a correspondence card (messages, replies, delivery chips).
  A bounce/complaint/failure/suppression on an email-center message raises
  `lead.email_problem` with a lead timeline note. See
  [LEAD_MANAGEMENT.md](docs/admin/LEAD_MANAGEMENT.md) for the event matrix and the one-time
  Resend dashboard setup (inbound address, All-events webhook, signing secret).

### Lead detail redesign and lead archive (owner 6.93, 2026-12-19)
- **Lead detail layout.** Header with stage and priority badges, owner, next
  step and due date, and primary actions «تسجيل تواصل» (scrolls to and focuses
  the contact form) and convert when eligible; email and back are secondary.
  The main column holds the work (stage stepper, next step, contact log and
  reminders, timeline/requests/messages/visits/log/opportunities tabs,
  drafts); the side column holds information (contact, company, source,
  referral, linked customer, requests, opportunities), contact editing, one
  «الإدارة» card (owner, priority, close as lost/unqualified/spam; the
  duplicate stage select is gone), duplicates, related records, internal note,
  and «الأرشفة والحذف» last. Responsive stacking, focus-visible and
  reduced-motion support; the stepper fits a phone without horizontal scroll.
- **Lead archive.** Migration `043_lead_archive` adds `archived_at`,
  `archived_by`, `archive_reason`. Archiving needs `leads.write` and a reason,
  is audited and on the timeline, and removes the lead from the default list,
  board, counts, metrics, statistics, dashboard operational numbers, reminders,
  duplicate candidates and email audiences; `archived=1` lists archived leads
  only and responses carry `archived_count`. A new request from an archived
  open lead reactivates it automatically with a timeline note. Converted leads
  may be archived; deleted or merged may not. Routes
  `POST /leads/:ref/archive` and `/unarchive`; MCP `archive_lead` and
  `unarchive_lead`. Delete stays owner-only for erroneous, spam or test
  records, and the panel explains archive versus delete in the how-it-works
  section, the detail card and both confirmation dialogs.
- **Documentation rule.** CONTRIBUTING and the development guide now state the
  owner's standing rule as a mandatory step: after every change, by any
  developer or assistant, the documentation files are updated in the same
  change to match whatever was added, modified or corrected.

### Documentation audit and feature register (2026-12-19)
- **Feature register.** New `docs/admin/FEATURE_REGISTER.md` indexes everything
  built on 2026-12-18/19 (owner decisions 6.79-6.92) with dashboard surface, code
  paths and migrations, for Claude, Muse, other assistants and human programmers.
- **Docs refreshed in English.** README index, MCP server, content engine, lead
  management (CRM pipeline), configuration and owner-decision statuses updated to
  the shipped multi-assistant platform; stale Claude-only and Zoho statements fixed.
- **MCP fix.** `update_lead_status` now advertises the `proposal` and
  `negotiation` pipeline stages in its description and schema enum.

### Featured offers control and Arabic/English pairs (owner 6.92, 2026-12-19)
- **Featured control.** Landing-pages list shows featured badge with rank, quick
  toggle, inline rank editing, featured filter and a «كيف يعمل قسم عروض مميزة؟»
  explanation; the ordering section flags pages outside the top six or not
  published. Fixed `featured=false` query parsing.
- **Featured carousel.** /landing «عروض مميزة» is now a scroll-snap carousel of
  up to six featured offers with the same card size as other offers (spotlight
  big card removed), arrows, dots, RTL, keyboard focus and reduced-motion
  support; the section shows whenever a featured offer exists.
- **AR/EN pair enforcement.** First publish or schedule of a landing page
  without its other-language pair is refused (`422 pair_missing`) unless an
  override reason is recorded in the audit log; a draft pair unblocks it.
  Already-published pages without a pair republish with a warning only. Admin
  list badges missing pairs and offers «إنشاء النسخة الإنجليزية/العربية»
  creating a linked draft scaffold marked for translation; MCP tool
  `create_landing_pair_draft` added and pair rule stated in create/publish
  tool descriptions.
- **Blog pair check.** `submit_blog_article` now rejects a one-language
  submission naming the missing language instead of an opaque upstream error.

### Leads become an in-platform CRM (owner 6.91, 2026-12-19)
- **Pipeline board.** «إدارة العملاء المحتملين» (`#/leads`, route unchanged) is now a full
  in-platform CRM: drag-and-drop stages جديد، تم التواصل، مؤهل، عرض سعر، تفاوض، مكسب
  (conversion to customer + opportunity), خسارة with a required reason; stage exit-criteria
  hints, counts and expected value per stage, board/list toggle, filters by owner, source,
  priority, stale and due follow-up, and a keyboard stage select on every card. Migration
  042_crm_pipeline is additive (proposal/negotiation stages, referral/event sources,
  next_step, lost_reason, expected_value, first_response_at, stage_changed_at,
  opportunities.value, lead_reminders, lead.reminder notification rules).
- **Manual leads with dedupe warning.** Create a lead by hand (name, phone, email, company,
  source manual/referral/event/WhatsApp/phone/email, service interest, notes, next step,
  expected value, priority); a phone/email match warns first and offers opening the existing
  record or creating anyway (`force_new`).
- **Lead detail page.** Stage stepper, next step with due date, reminders (add, done,
  snooze, notice when due via `lead.reminder`), log a contact event (call, meeting,
  WhatsApp, email with outcome), unified timeline (requests, stage changes, notes, events,
  reminders, conversion), linked requests/opportunity/customer, source and UTM, edit
  contact, merge duplicates, soft delete and restore as before.
- **Metrics and smart touches.** Funnel conversion between stages, first-response average
  and median, wins by source, stale count and open pipeline value, with honest empty
  states. Explainable priority suggestion from source, company, interest, freshness,
  staleness, stage and expected value, with manual override. Follow-up draft templates
  prepared for owner approval; nothing is sent automatically.

### Requests/leads/customers lifecycle and full Zoho removal (owner 6.90, 2026-12-19)
- **One lifecycle, explained in the panel.** الطلبات, العملاء المحتملون and العملاء each open
  with «كيف يعمل هذا القسم؟»: a request is one form submission, a lead is the person behind
  one or more requests (a repeat contact joins the open lead by phone/email), and a customer
  exists only after a lead is converted (which also creates an opportunity). Migration
  041_crm_lifecycle is additive.
- **Requests:** settable next follow-up date with overdue badge and a same-day reminder,
  duplicate warning linking the person's other requests, bulk status/assignment, source/UTM
  and linked lead/customer on the detail page, and an honest banner when the new-request
  email notification cannot be delivered (mail not configured, rule off, or no recipients),
  naming the recipients when it can. Recipients are editable in الإعدادات ← البريد الإلكتروني
  («تنبيه الطلب الجديد بالبريد»).
- **Leads:** manual priority (high/normal/low) plus an automatic fresh flag, next follow-up
  date, stale reminder (`lead.stale`, once a day on business days), merge of duplicates
  (requests and references move; both timelines keep a merge note), clearer Arabic stage
  labels, and a convert action that explains it creates the customer and an opportunity.
- **Customers:** status (active/inactive/blocked), editable contact details, notes, and the
  full request history through linked leads.
- **Soft deletion in all three sections:** reason required, `settings.manage` only, audited,
  trash view with restore; lists, stats, dashboard and analytics exclude deleted and merged
  records. Deleting a request touches neither lead nor customer; deleting a lead keeps its
  requests in the inbox; deleting a customer keeps the history and is blocked while open
  opportunities or live payments exist.
- **Zoho removed entirely (owner override).** The Hub request copy, its settings and stored
  configuration, the site Web-to-Lead posts and hardcoded form tokens, the SalesIQ chat,
  PageSense, the Desk feedback widget (the contact page now uses the Hub form), the
  diagnostic page and the test guard are all gone; migration 041 deletes the stored `zoho`
  settings row. GA4 measurement is preserved in the renamed `assets/js/nx-analytics.js`,
  and pages published earlier are rewritten to it when served. Historical copies already in
  Zoho are untouched and nothing syncs either way; if an external CRM is ever needed again
  it returns as a professional settings integration. Privacy and terms pages no longer
  disclose the removed tools.

### Professional executor switching (owner 6.89, 2026-12-19)
- **Executor switching with a pass registry and explicit STOP/START orders.** Migration
  040_executor_pass_registry adds per-connection pass method/times, standby times, last
  check-in/claim and pending platform order columns to `api_tokens`. Assistants register
  their own pass with the new MCP tool `register_executor_pass` (content.write);
  `get_executor_status` now returns mode active/standby, standby times, next standby
  check, due runs and any platform order in `command`, acknowledged on delivery.
  Changing the pinned executor issues STOP to the previous assistant («أنت موقّف، لا
  تكرر المرور حتى يتم تفعيلك») and START to the new one («أنت الآن مفعّل، عالج مرورك
  وفق مواعيدك المعتادة المخزنة»), fires instant-linked assistants immediately (order
  included in the fire text), audits `executor.change` and sends the owner an in-app
  `executor.changed` notice with the resume instruction. Standby assistants check
  cheaply twice a day (06:00/18:00 Riyadh by default, editable) and auto-resume when
  re-pinned. `get_content_instructions` outside a claimed run returns a tiny guarded
  rejection to a standby assistant instead of the full text; claimed runs, the pinned
  executor and signed-in people are unaffected. The executor card is now «المنفّذ
  والمرور»: pass-registry table with mode, method, times, order state and
  acknowledgment time, standby-times editor, «كيف يعمل التبديل؟» explanation and a
  confirmation summarizing the consequences per assistant before saving. The Hub still
  cannot reach into a provider account: orders are delivered at the next check-in or
  instantly through a trigger link, and the assistant itself stops or resumes its task.

### Executor pre-check before each pass (owner 6.88, 2026-12-19)
- **No credit waste after an executor change.** New MCP tool `get_executor_status`: one tiny
  call at the start of a scheduled pass returning the pinned executor, whether the caller is
  it, pass times and next run times. A non-executor stops immediately; `claim_content_run`
  refusal now names the current executor and tells the assistant in Arabic to have its pass
  task disabled. The executor card warns persistently and on change that the previous
  assistant's pass task lives in its own account and must be stopped there. The Hub cannot
  disable another assistant's scheduled task remotely.

### Database backup (owner 6.85, 2026-12-18)
- **Daily database backup.** The Hub now runs `pg_dump -Fc` (PostgreSQL 16 client added to
  `backend/Dockerfile`) every day at 03:30 Asia/Riyadh with catch-up, uploads the compressed
  dump over the R2 S3 API to a separate private bucket under `db-backups/` (never a public
  URL, bucket must be named explicitly), verifies the stored size, records SHA-256, and keeps
  the last 14 successful backups by default. Every attempt is a `db_backups` row (migration
  039_db_backups); missing `pg_dump`, bucket or R2 credentials record a failed attempt, log
  `[backup]` and send a deduplicated `backup.problem` notice, never a fake success. Admin card
  «النسخ الاحتياطي» on «حالة المنصة» (`settings.manage` only): last backup time, size and
  status, audited «نسخ الآن», enable switch, retention, bucket and prefix; حالة المنصة gains a
  backup check. Setup, restore and test-restore steps, plus the Coolify scheduled
  PostgreSQL-resource backup as a recommended complement:
  [BACKUP_RESTORE.md](docs/admin/BACKUP_RESTORE.md). Owner must create the private R2 bucket
  and token, deploy the Hub, then set the bucket in the card and run «نسخ الآن» once.

### Platform health monitoring (owner 6.84, 2026-12-18)
- **Health monitoring.** `GET /api/health` is now mounted before rate limiting and the module
  mounts, pings PostgreSQL with a 2 second timeout, and answers only `ok`, service, version,
  uptime and database state (`503` with `"db":"down"` when the database does not answer,
  `Cache-Control: no-store`, no environment or secrets). The site nginx now proxies
  `/api/health` to the Hub, so `https://nx.sa/api/health` no longer answers the static 404
  (covered by `nginx-routes.test.js`). The Hub logs a non-blocking `[health]` self-check at
  boot and every 30 minutes (database, migrations applied/pending, R2 configured, Buffer
  configured with channel counts, blog configured; no secret values) and sends deduplicated
  `health.problem` failure notices through the existing notification rules, at most once per
  distinct failure per Riyadh day. New `/admin` page «حالة المنصة» (`#/health`,
  `GET /api/hub/health`): database, migrations, R2, Buffer channels, blog connection, sync
  state, last run per content stream and last errors. No migration; notice rules seed
  idempotently. Manual Coolify healthcheck and external monitor steps:
  [HEALTH_MONITORING.md](docs/admin/HEALTH_MONITORING.md). Deploy the Hub first, then the site.
### Landing page conversion measurement
- **Landing page conversion measurement (owner 6.83, 2026-12-18).** New «أداء صفحات الهبوط»
  view in /admin (التسويق) ties every published landing page to its visits (distinct sessions
  that viewed it), page views, form submissions/requests, conversion rate and top sources
  (UTM first, then referring host) for a chosen period, from the existing tracking and request
  data. Pages with no recorded data show «لا بيانات بعد» and a page with no visits has no
  invented rate. Form submissions now keep their source on the request itself: migration
  `036_request_source.sql` adds UTM and referring-host columns to `form_submissions`, backfilled
  from each request's visit, and the public form captures them server-side from the page
  address and the visit (best effort, never blocking a submission); the page is also resolved
  from the source path when the form carries no page id. API: `GET /analytics/landing-performance`.
### Request follow-up
- **Follow-up reminder for unanswered requests (2026-12-18).** The instant notice on a new
  request (`request.received`, in-app and email) and the status workflow
  (جديد / قيد المتابعة / تم الرد / بانتظار العميل / مكتمل / مغلق / مزعج) already existed and are
  reused unchanged. What is new: a request that stays جديد for more than one business day
  (Sunday to Thursday, Asia/Riyadh; weekend arrivals count from Sunday) raises a
  `request.stale` reminder through the existing notification rules, at most once per request
  per day and never on Friday or Saturday, and the reminder lands on the request timeline.
  Rules are seeded by migration `037_request_followup` and editable in الإعدادات ← الإشعارات
  («تذكير بطلب جديد بلا رد»). The requests list gains an age filter (وصلت اليوم / آخر 7 أيام /
  أقدم من 7 أيام / متأخرة بلا رد) next to the existing status filter, an overdue badge on
  late rows, an overdue count in the summary card, and a banner linking straight to the
  overdue list.
### Added
- **«خطة محتوى السوشال» (owner 6.77 part 3, 2026-12-18).** Planned social topics like the article
  plan, reusing `content_items` (stream `social`, kind `post`, status `planned`; channels, pillar and
  angle in `data`, no migration): add, edit and delete from «خطة مواضيع السوشال» on the social page
  and from the content calendar (dated topics on their day, undated or overdue under «مواضيع بلا
  موعد», drag to move). New MCP tool `add_social_topics` mirroring `add_article_topics`;
  `update_content_item` also takes `pillar` and `channels` for a planned topic. The daily social
  claim now carries `work.planned_topics` (due within the horizon, or undated) and the run steps tell
  the executor to make those first, following channel, pillar and angle, and to send `topic_id` with
  `submit_social_posts` so the used topic leaves the plan. Topics are never sent to Buffer by
  themselves. The `social-playbook` and `social-run` instruction texts still need the owner's
  approval of a proposal that names the plan; the Hub steps already carry the rule meanwhile.

### Fixed
- **Social post media now shows in the Hub (owner, 2026-12-18).** Posts submitted through the Hub
  already stored their R2 media, but posts imported from Buffer (sent outside the Hub, or before
  the Hub) arrived text-only because the Buffer sync never asked for post assets. `listPosts` now
  requests `assets{id url mimeType thumbnailUrl altText}` (with a no-assets fallback if the schema
  rejects it), imports store the media, and sync backfills media for existing items whose media is
  empty without overwriting submitted media. Video thumbnails/posters render in the social list
  and post dialog. Scheduled posts and sent posts from the last 14 days backfill on the next sync;
  older sent posts stay text-only.

### Changed
- **Generic per-assistant instant start (owner 6.82, 2026-12-18).** Instant start is no longer
  Claude-only: each MCP connection can carry its own trigger link and sealed secret (migration
  035_instant_start), so any provider accepting an external trigger starts immediately; providers without one
  `035_instant_start.sql`), so any provider accepting an external trigger starts immediately; providers without one
  Claude-only: each MCP connection can carry its own trigger link and sealed secret (`035_instant_start.sql`), so any provider accepting an external trigger starts immediately; providers without one
  stay on the scheduled pass, with the fields available if they open it. The legacy Claude link
  remains a fallback for a Claude executor. Confirmation dialogs state the chosen executor's
  method; links are SSRF-guarded (https, no private hosts).
- **Instant-start card explains the reverse direction (owner, 2026-12-18).** Under the card title,
  a note states the connectors above mean the assistant calls the Hub with its key, while this card
  is the opposite: the Hub calls Claude via the run link and token for an immediate start, when that
  is needed, and that leaving it empty changes nothing (runs wait for the pinned executor's pass).
- **Hub-wide Claude-confined wording audit (owner, 2026-12-18).** Every user-visible Claude
  mention in the Admin Hub classified: genuinely Claude-specific stays (Claude API tab and jobs,
  instant-start link, Claude connection/blog key rows, type labels); everything else reworded to
  المساعد / المساعد المنفّذ, including the Commands page (now names the pinned executor),
  knowledge base, landing design guide editor, pricing, affiliate/site pages and notifications.
- **«كيف يعمل هذا القسم؟» explanations on content pages (owner, 2026-12-18).** Collapsed
  professional explanation card on المدونة, النشر في السوشال, السوشال ميديا and تقويم المحتوى:
  schedule, topic source, executor, publishing and what happens if the executor stops.
  Remaining Claude-only wording on these pages reworded to المساعد المنفّذ; Claude stays named
  only where genuinely specific (its blog key, Claude API, instant-start).
- **Run-now and landing-create go to the chosen executor (owner 6.81, 2026-12-18).** The blog,
  social and landing-page create buttons open a confirmation naming the pinned executor
  («سيتم التواصل مع المنفّذ المثبّت …»), with a chooser of eligible MCP connections for that run
  only and a note that the pinned executor is changed in «الذكاء الاصطناعي والربط» ← اتصالات MCP ←
  «المنفّذ والمواعيد». Runs store `assigned_token_id` (migration
  `034_run_assigned_executor.sql`); only the assignee can claim an assigned run, unassigned runs
  follow the pin, and Claude's instant-start link fires only when the executor is Claude. Landing
  creation queues a `landing` command for the executor, with Claude API direct as a labeled
  alternative when enabled.
- **AI linking page reworded for multiple assistants (owner, 2026-12-18).** «الذكاء الاصطناعي والربط»
  copy no longer reads as Claude-only: the executor card explains any eligible assistant (Muse,
  Claude, ChatGPT, custom) can run scheduled work, pass times are explained generically (the
  executor's own scheduled task, whatever it is named there, plus the Hub copy used for alerts),
  the instant-start card is «البدء الفوري (اختياري، Claude فقط)», and the Claude API tab states it is
  optional and Claude-only. Wording only, no behavior change.


### Added
- **اختبارات تلقائية (CI, 2026-12-18).** `.github/workflows/test.yml` runs the full backend
  test suite (including `docs-sync`) on every push to `main` and every pull request: Node 20
  (matching `backend/Dockerfile`), `npm ci` with the npm cache, and a PostgreSQL 16 service
  container for the throwaway per-file test databases. No production secrets are provided and
  tests cannot reach any external service (Zoho was removed entirely in owner 6.90);
  `backend/test/helpers.js` clears inherited external-service variables so a local run is
  equally safe. `TEST_ADMIN_DATABASE_URL` is documented in
  `docs/admin/CONFIGURATION.md`, migration
  `035_instant_start.sql` is named in full above, and the generated references in
  `docs/admin/reference/` are refreshed — the three pre-existing docs-sync failures that
  would have made CI red on arrival. No behaviour change.
- **Blog key values revealable/editable; Claude Hub row unified (owner, 2026-12-18).** Blog assistant
  keys now behave exactly like Claude's blog row: the value is kept sealed in the Hub
  (`blog_keys.sealed_value`, migration `033_blog_key_values_claude_type.sql`) beside its hash, revealed
  from the edit row after a password confirmation (audited `blog_key.reveal`, rate limited), and
  replaceable there — the blog then accepts the new value and rejects the old. Keys issued before this
  have no sealed value until the owner pastes the current value once. In «اتصالات MCP», Claude's env
  `MCP_TOKEN` row is now type **Claude** with the same تعديل/إلغاء buttons as every connection; boot no
  longer rewrites its name/scopes/expiry, and revoking it is permanent across restarts (recover by
  creating a new Claude connection or rotating `MCP_TOKEN` in Coolify and updating Claude's connector).
- **Unified key-row actions (owner, 2026-12-18).** Every row in the blog assistant-keys table and the
  «اتصالات MCP» connections table now has the same اختبار + تعديل + إلغاء treatment as Claude's blog row:
  test reports the key's state (active/revoked/expired, plus permission preset and scheduled-work
  eligibility for MCP connections) without exposing the key, and edit changes name and expiry (and the
  permission preset for MCP connections) in an expandable row, audited as `blog_key.update` /
  `api_token.update`. Also fixes a literal "null" rendered
  under the blog keys table.
- **Blog connector keys per assistant (owner 6.80).** The blog card in «الذكاء الاصطناعي والربط» →
  **المدونة وBuffer** now has an **إضافة مفتاح مساعد آخر** button on top and one assistant-keys table whose
  first row is Claude's existing blog key (unchanged, still connected, save/test/reveal from its row, never
  revocable), followed by independent assistant keys: named keys for Muse, Claude,
  ChatGPT or a custom assistant (`nxb_…`, shown once as the full connector link and as the key alone),
  optional expiry, status, creation and last-use dates, and per-key revocation. Keys are stored hashed in
  the Hub (`blog_keys`); the blog app verifies them through `POST /api/hub/content/blog-key/verify`
  (authenticating with its own env token, positive answers cached 60 s, fails closed), while its env
  `MCP_TOKEN` keeps working directly in the path or as a Bearer header. Migration `031_blog_keys.sql`. The assistant type formerly named فارس is now **Muse** in both key
  systems; migration `032_muse_client_type.sql` renames existing rows and the create APIs still accept
  the legacy type.
- **MCP connections for any third-party assistant (owner 6.79).** «الذكاء الاصطناعي والربط» now has one
  **اتصالات MCP** tab instead of «ربط Claude» and «مساعد آخر»: create a named connection for Muse, Claude,
  ChatGPT or a custom assistant, each with its own key (shown once as the full connector link and as the key
  alone), permission preset (full, content, landing/marketing, read-only), optional expiry, status, creation
  and last-use dates, and per-key revocation. Rotation revokes only keys of the same assistant type, and the
  env `MCP_TOKEN` key keeps working. The scheduled content worker can be pinned to one eligible connection
  (or left to any eligible connection), with its pass times; Claude's routine start link remains an optional
  instant start when Claude is the executor. Migration `030_mcp_connections.sql`.
- **Article editor (owner 6.77).** `#/content/article/{slug}`: write or edit any blog article in Arabic and English without
  AI: text, headings, pictures, tables, quotes, video, cover, Google appearance, takeaways, FAQ. Live readiness score,
  preview of unsaved text in the site's own design, publish now or at a time, previous versions with a comparison, withdraw,
  recovery of unsaved work. Untouched blocks are saved letter for letter. "Ask Claude" returns a proposal to compare and
  accept; it never changes the article itself (`edit` requests, MCP `submit_article_edit`). Migration `029_article_edits.sql`.
- **Blog MCP:** `preview_post` (unsaved preview) and `get_version` (read a previous version). The blog needs a deploy for both.
- **Content calendar (owner 6.77).** `#/content/calendar`: blog and social in one week or month, with filters; drag an item
  to another day and it keeps its hour (the blog or Buffer follows), open it to edit, see the posting times nobody has
  taken and ask for a post in one tap, and topics that have no day yet.
- **Countdowns (owner 6.78).** A publishing room on the calendar with a live clock to the next item, a ring for each section,
  a publishing streak and a 28-day strip; rings per channel on the social page, per section on the blog page and the
  overview, and a chip on every scheduled item. Clocks follow the server's time and the page moves on when an item goes out.
- **Commands page and one connection page (owner 6.75).** **الأوامر** (`#/commands`): ask for an article, a post or
  video, the sharing of a chosen article, or anything else in free text. Each request is one tracked run with its
  status, results and report; it starts at Claude's next pass, at once with a start link, or immediately from any
  connected chat with one copied line. **الذكاء الاصطناعي والربط** (`#/ai`): the real state of every link with its fix
  and test, four numbered steps to connect Claude (key, connector, scheduled task with ready text, proof of the last
  pass), the blog and Buffer keys, Claude API, and how to connect another assistant. The Claude model list comes from
  Anthropic, so a new model appears by itself; the page shows the tokens used this month by jobs of the panel.
  New permission `commands.send` (free requests), event `command.done`. Migration `028_commands.sql`.
- **Notes beside the content settings (owner 6.76):** how preparation, publishing and Claude's passes relate, with an
  example from the saved times; how instructions apply; and which times must be changed in Claude too.
- **MCP `set_post_notes`:** records the idea, sound and pillar of posts made before the Hub, so the social run does not
  repeat them. Internal notes only.
- **Content engine: the blog and social media in the panel (owner 6.74).** Two pages under المحتوى:
  **المدونة** (plan, approval, published articles; a tab that shares articles on social media; instructions,
  run log, settings) and **السوشال ميديا** (the calendar of everything scheduled in Buffer with its send time;
  instructions, run log, settings). Claude comes to the Hub at fixed times (or is started at the exact minute
  with an optional link), takes one run,
  and the Hub checks the result in code (sizes read from the files, sources, length, wording, free times), asks for
  approval where wanted, publishes through the blog and Buffer, and reports a run that did not finish. The
  same controls work from chat through 16 MCP tools. Instructions are versioned in the database, with
  comparison, approval and restore; they are never in the repository. All three sections start switched off.
  Migration `027_content_engine.sql`; see `docs/admin/CONTENT_ENGINE.md`.
- **Blog:** `get_blog_guide` returns the live guide from the panel (cached five minutes), with the bundled
  `guide.md` as fallback.
- **Story circles (`stories`, owner 6.73).** A landing section of 2 to 10 round thumbnails with an animated
  ring, like a new Instagram story; a tap opens a full-screen 9:16 player with progress bars, tap or swipe
  to move (RTL aware), hold to pause, swipe down or Esc to close, a sound switch and a CTA that closes the
  player, scrolls to the form and prefills it (`prefill`). Watched stories turn grey (kept in the visitor's
  browser only); `story_view` and `story_cta` are tracked. Landing asset version 23.

### Fixed
- **Landing request form layout (owner 6.72).** On wide screens a multi-step form sits beside its copy in a
  card no wider than 560px (an inline form is centred, 640px), instead of stretching across the page. The
  steps get a progress header ("الخطوة 1 من 3" with a bar) and one button row (back + next, or back + send);
  the mobile sticky bar steps aside while a form is on screen; a local "05…" phone placeholder shows as
  "5…" after the +966 prefix. Landing asset version 22.
- **Path picker lands on the chosen path (owner 6.70).** A choice now scrolls to the first section of that
  path (one another choice would hide), wherever it sits on the page, below the fixed header, instead of
  the next section. Landing asset version 21.

### Added
- **Prices and packages in Settings (owner 6.71).** /admin → الإعدادات → الأسعار والباقات keeps every
  priced service with its packages (price, "starts at", "by scope", features, recommended package),
  the pages that show it, a draft proposal and its history. The owner's save is live at once; Claude
  (`propose_pricing`) and editors only propose drafts. Landing `pricing` sections now name a service
  (`service`, `cta`, `custom_cta`) instead of knowledge entries, and the quality gate blocks a service
  with no live prices. Migration `026_pricing` adds `pricing_services`, `pricing_revisions` and the `pricing.*`
  permissions (`026_pricing`), and seeds the smart-website packages agreed on 2026-12-15. Landing asset version 20.
- **Sound toggle on the homepage film (owner 6.69).** A film whose `<video>` carries `data-sound` gets a
  "تشغيل الصوت / Sound on" button in its corner (`assets/js/home-v2.js`, `assets/css/home-v2.css`). The
  film still autoplays muted as browsers require; one tap turns on the voice and music and, the first
  time, restarts the film from the top. Icon-only on small screens, keyboard and screen-reader labelled.
- **Landing conversion kit (owner 6.70).** For every landing page:
  - Hero `agent`: an AI assistant under the hero visual, with an animated NX orb (or our own character
    image) and a pill that cycles what the assistant does (a booking, an answer, a reminder, a
    complaint routed to the owner).
  - New `path_picker` section: the visitor says where they stand, and the sections for the other paths
    step aside. Their choice and the matching quiz answer fill the form.
  - `demo_video.preview`: the video plays muted with its captions once on screen, with a
    "شغّل بالصوت" button that restarts it with sound.
  - `before_after` `toggle`: a before/after switch.
  - `logos` `badges`: round client badges in a marquee.
  - The quality gate blocks a path choice that hides a missing section, the hero or the form.
  - `pricing`: a plan entry with `from: true` shows "يبدأ من" / "Starts at" before the price, and a price
    with no digits ("حسب النطاق") is shown as words without a currency mark.
- **Landing forms follow the site's contact form (owner 6.70).** Option chips, a fixed `+966` phone
  prefix (a 9-digit mobile typed after it is stored as `+9665…`), a text counter, a "جارٍ الإرسال…"
  busy label, and home and work buttons in the shared success card. Supersedes PR #76.
  Landing asset version 19.

### Changed
- **New homepage company film (owner 6.68).** The film under «تعرّف على NX» is replaced by a new
  61-second film (ar + en) with no client screenshots: each capability is an animated simulation
  (building a platform, modernizing a legacy system, an automated workflow with its run log, a
  compliance-ready onboarding flow with Nafath, KYC, KYB, AML and open banking through a
  SAMA-authorized provider, and investment and scale readiness), followed by the ten sectors and a
  closing CTA. Files on R2 under `blog/2026/12/nx-company-film-v2-*`; the home `film` block (Hub site
  pages 1 and 2, v19) has a new heading, intro and duration badge. The old film files are no longer
  used and are listed for the owner to delete.
- **Homepage About paragraph (owner 6.65).** The paragraph under «ما هي NX Solutions؟» no longer
  repeats the five service names listed just below it. It now says NX works with the client at every
  stage and, for regulated businesses, builds compliance capabilities into the client's own platform:
  integrations with regulators and government systems for data verification, Nafath, open banking
  through SAMA-authorized providers, and KYC, KYB and AML screening for the client's customers.
  Published on Hub site pages 1 and 2 (ar + en).
- **Company one-liner without the city (owner 6.66).** The «ما هي NX Solutions؟» answer, the homepage
  meta description and the blog's About box now read «NX Solutions شركة تقنية سعودية، شريك المنشآت
  والشركات الناشئة في بناء منصاتها الرقمية وتطويرها وتجهيزها للامتثال التنظيمي، لتنمو أعمالها بثقة.»
  (EN equivalent), with no «مقرّها الرياض». The schema.org address keeps Riyadh.
- **Footer tagline and homepage hero copy (owner 6.64).** The footer description on every page
  (92 static pages, blog shell, Hub shell for `/landing`, `/affiliate` and Hub-served site pages)
  now reads «شريكك التقني في بناء المنصات الرقمية وتطويرها وربطها بالجهات التنظيمية في المملكة، من
  الفكرة حتى التوسّع.» / "Your technology partner for building, evolving and integrating digital
  platforms with the Kingdom's regulators, from idea to scale." The homepage hero (Hub site pages
  1 and 2) leads with growth, not delivery terms: «التقنية التي تنمو بها أعمالك.» / "The technology
  your business grows on."; the code handover and support contract wording left the hero (it stays
  in the About facts and FAQ), and regulator names live in the chips and the logo strip under it.
- **Footer CR label (owner 6.63).** The commercial registration in the footer bottom bar now reads
  `C.R: 7053481185` in both languages (was «سجل تجاري» / `CR`), isolated as LTR on Arabic pages.

### Added
- **VAT logo in the site footer (owner 6.62).** The footer bottom bar shows the VAT
  (ضريبة القيمة المضافة) logo beside the copyright on all 92 static pages, the blog shell and the
  Hub shell (`/landing`, `/affiliate`, Hub-served site pages). Optimized WebP
  `assets/images/vat-ksa.webp` (3.6 KB, 2x for 44px), alt text in Arabic and English, lazy loaded,
  white tile on the dark footer, stacks on mobile. `nx.css` cache key bumped to `v=143`.
- **Visual identity and request form standard in the landing design guide (owner 6.61).** Two new
  guide sections (Arabic rules) plus two structured blocks edited in the same page:
  - *Identity values*: 31 exact tokens (brand blues, interaction colour, gradient, text, borders,
    backgrounds, state colours, H1/H2 sizes, line heights, radii) with colour pickers and a live
    preview. They generate `GET /landing/_a/identity.css`, loaded after `page.css` on every landing
    page, the `/landing` hub and `/affiliate`, so the guide drives the design system. Yellow tones
    are refused, the H1 has a 4.4rem ceiling, and the default H1 is now 3.6rem (was 4.4rem).
    `page.css` now reads its colours and type scale from these variables; `--gold` maps to brand blue.
  - *Form standard*: base fields name, phone, email first (email required by default), at least one
    custom field, at most 8 fields, required submit label / success message / interest, privacy
    note. MCP `create_form`, `update_form` and `attach_form_to_landing_page` refuse non-conforming
    forms (`form_standard`); the quality gate blocks publishing; `/admin` forms show what is missing
    (`landing_standard`).
  - *One success confirmation*: animated check, title (`success_title`), success message, request
    number and the chime (switchable in the guide), inside the same form card, as on the first
    landing page. `get_landing_design_guide` also returns `identity` and `form_standard`.

### Fixed
- **Request details page error "Cannot read properties of undefined (reading 'utm')".** Analytics 360
  (6.58) added a second `visitCard` function to `admin.js`; inside the panel's single closure the later
  declaration replaced the request page's own visit card. The analytics one is now `anVisitCard`, and
  `backend/test/admin-static.test.js` fails on any duplicate top-level function name in `admin.js`.

### Added
- **Marketing knowledge base moved into Settings (owner 6.60).** `/admin` → الإعدادات → مراجع Claude →
  قاعدة المعرفة, next to the landing design guide and in the same style. A header explains guide = how
  Claude writes, knowledge = what it may say about NX, and that only approved entries are facts.
  Entries are grouped in sections by kind (company, services, prices and offers, industries,
  integrations, work and testimonials, statistics, claims, FAQ, media) with status chips, search and
  jump links; each entry shows status, source and approver with approve, edit, history, send back and
  exclude. Plain Arabic editor without JSON (main fields per kind, FAQ as question/answer pairs, lists
  one item per line, other details with Arabic labels). Bulk approve per section
  (`POST /api/hub/knowledge-bulk/status`, all or nothing). Every change is an append-only revision
  with history and restore (`GET /knowledge/:key/history`, `POST /knowledge/:key/revisions/:rev/restore`,
  migration `025_knowledge_revisions.sql`). `GET /knowledge?status=all` lists excluded entries too.
  The old `#/knowledge` route redirects. MCP tools unchanged. Docs: `docs/admin/KNOWLEDGE_BASE.md`.
- **Analytics 360 (owner 6.58).** `/admin#/analytics` rebuilt as a full view of nx.sa traffic: period
  presets and custom dates with comparison to the previous period; filters for channel, page type,
  device and language; every page, source, medium, campaign, content, device and country is a
  drill-down link (removable filter chips, state kept in the URL). KPI cards (visits, page views,
  engagement, leads, customers and collected money) with trends and breakdowns. Tabs: overview (daily
  trend, channels, top pages, top sources, latest visits), pages (every page viewed with its full
  path, views, visitors, entries, leads; entry pages with bounce and duration; CSV), sources (channels,
  referrers, UTM tree source → medium → campaign → content with term and entry page; CSV), live visits
  (source, UTM, marketer code, tracking link, ordered page trail, duration, device, country/city,
  new or returning, actions and leads; visitor journey dialog), audience (devices, browsers, OS,
  languages, countries, cities, day × hour heatmap in Riyadh time) and funnel. New routes
  `GET /api/hub/analytics/overview`, `/analytics/visits`, `/analytics/visitors/:id` and MCP tools
  `get_site_analytics`, `list_recent_visits`, `get_visitor_journey` (`analytics.read`). Channels:
  affiliate, paid, email, AI assistants, social, campaign, organic, referral, direct. Docs:
  `docs/admin/ANALYTICS.md`.
- **Every site page view is recorded (owner 6.58).** `assets/js/nx.js` (v144) sends a first-party
  `page_view` with path and title on every site and blog page, not only when the URL carries
  `ref`/UTM/click ids, so the panel shows which page was visited and the trail of each visit. Each
  new visit stores country and city from the bundled GeoLite database (the IP is not stored).
  Migration `024_analytics_360.sql` (`visits.country`, `visits.city`, indexes). The site and the blog
  must be redeployed for the new `nx.js` to load.
- **Landing design guide (owner 6.56).** One owner-edited place for every landing-page rule:
  `/admin` → الإعدادات → دليل تصميم صفحات الهبوط. Sections of plain Arabic rules, each with a level
  (إلزامي / موصى به / ممنوع), an on/off switch and move/delete controls; a sticky save bar with a
  change note; a preview of exactly what Claude reads; append-only versions with a change summary,
  restore (as a new version) and audit. Seeded with every earlier owner rule for landing pages.
  MCP: new tool `get_landing_design_guide`, the guide inside `get_landing_standards` (index and
  `LANDING_DESIGN_GUIDE`), resource `nx://guide/landing-design`, a MANDATORY line in the server
  instructions and both prompts. `create_landing_page` over MCP is refused (`design_guide_not_read`)
  until the calling identity has read the current version within `read_valid_hours` (setting
  `landing_guide`, enforce on by default). The in-panel Claude writer gets the guide in its system
  prompt. Only a signed-in person can edit the guide. Migration `023_landing_guide.sql` (tables
  `landing_guide_versions`, `landing_guide_reads`). Docs: `docs/admin/LANDING_DESIGN_GUIDE.md`.
- **Tracking links to any site page (owner 6.57).** The new-link dialog in `/admin#/links` (and the
  "change destination" card on a link's page) now picks the destination in two steps: the section
  (landing pages, home, services, solutions, sectors, work, contact, legal, other public pages) and
  the language, then a dropdown of that section's pages. A custom nx.sa path is still possible. New
  route `GET /api/hub/tracking/destinations` and MCP tool `list_tracking_destinations`
  (`tracking.read`). A link whose destination is `/landing/<slug>/` is tied to that landing page so it
  counts in the page's stats. The dialog no longer needs a published landing page to open, and
  `#/links?new=1` opens it once (it no longer reopens after the link is created).
- **Email center (owner 6.55).** New `/admin#/emails` page ("المراسلات"): KPIs for sent, delivered,
  opened, clicked, bounced, complaints, replies and unsubscribes with a 14-day chart; a list of every
  customer email (request replies and direct/bulk messages) with filters; campaigns; and a details page
  per message (`#/emails/e<id>` or `r<id>`) with the customer card, every Resend event on a timeline and
  a preview of the email as sent. `#/emails/new` sends to one customer, a segment (status, source, form,
  converted, marketer, dates) or all customers, with a live recipient count and preview. Bulk sends go
  through the outbox one email at a time. The customer profile gains a "مراسلة بالبريد" button.
  Migration `022_email_center.sql` (tables `email_campaigns`, `outbound_emails`,
  `hub_leads.email_opt_out_at`, `email_events.outbound_id`).
- **Branded customer email.** `mailer.customerLayout` gives every customer email (request replies and
  the email center) the same frame as the team notice: hero with subject and reference, paragraphs,
  optional button, NX Solutions signature with site, email and WhatsApp.
- **Unsubscribe.** Bulk emails carry `List-Unsubscribe` / `List-Unsubscribe-Post` (RFC 8058) and a
  footer link to `/t/u/<token>` (HMAC-signed). Opted-out, spam, duplicate and no-email contacts are
  never in an audience; a complaint unsubscribes the contact.

### Fixed
- **Control panel keeps your place when you click (owner 6.59).** Every tab, filter, refresh and
  action in `/admin` re-rendered the page and jumped back to the top. `route()` now keeps the scroll
  position when you stay on the same screen (same path, any query: tabs, filters, saves, approvals),
  starts a different screen at the top, returns Back/Forward to where you were on that entry
  (`history.state.nxY`), and treats settings sections as one screen (the new section opens at its top,
  the menu stays). The page height is held while a view rebuilds so the browser cannot clamp the scroll
  to 0, and on phones the active tab of a horizontal tab strip is scrolled into view. Works under the
  strict `/admin` CSP (CSSOM only, no inline styles). `admin.js?v=30`.
- Inner scrolling lists on the request and customer pages no longer trap the mouse wheel: when the list
  ends, the page keeps scrolling.

### Added
- **Journey test fixes (owner 6.54).** The marketer portal overview gains "General referral links":
  ready `?ref=CODE` links to the main pages, plus a field that turns any nx.sa page into the
  marketer's link. A request that came through a marketer now shows "مسوق بالعمولة: name" as its
  channel instead of "direct".

### Fixed
- The customer page (`#/customers/:id`) printed `[object HTMLTableElement]` instead of the payments
  table and a raw ISO date. It also gains a button to the full customer profile.
- Marketer balances and confirmed payment totals use the riyal symbol, not "(SAR)". Click outcomes,
  notice bodies (referral status, amounts) and audit actions are shown in Arabic words, with the
  code kept under the action.

- **Customer profile (owner 6.53).** `/admin#/leads/:id` is now a profile modelled on the request
  page. It has a hero card (contact, counts, last activity, device) and tabs for every request
  (message, answers and full visit card), the conversation across all requests with delivery status,
  recent visits, the activity log and opportunities. The data comes from the new
  `GET /api/hub/admin/leads/:ref/profile` (`requests.forLead`).
- **Accurate device type (owner 6.53).** The browser sends its User-Agent and the `mobile` hint with
  the visit context. iPadOS (Mac UA plus touch) is shown as a tablet, and the screen size decides when
  there is no UA. Requests without a context take the device of the tracked visit. nx.js v143 and
  landing.js v17.

### Changed
- **Landing design guide review (owner 6.56).** `duplicate_landing_page` over MCP now needs the same
  fresh guide read as `create_landing_page`; the refusal message also names `get_landing_standards`
  for clients with a cached tool list; built-in guide: rich, detailed content is a MUST and a NEVER
  rule for live client platform links and unapproved client names or logos; a "دليل التصميم" button
  on the landing pages screen; the save bar appears only with unsaved edits; editor names and dates
  keep their order in right-to-left text.
- Request page: pages browsed are shown newest first. Long lists (pages, conversation, timeline,
  other requests) scroll inside their card so the page stays short.

- **Every Resend event on the request (owner 6.52).** The Resend webhook (all events) now records
  `email.sent`, `delivered`, `opened`, `clicked`, `bounced`, `complained`, `delivery_delayed`,
  `failed`, `suppressed` and `scheduled` as well as `received`. Each event is logged once by its
  Svix id in `email_events` (migration `021_email_events.sql`; no message bodies). Customer emails
  sent from a request get their delivery story on the message (`request_messages.delivery`):
  delivered, opened (with count), links clicked, bounce reason, complaint, delay. The first time of
  each shows in the request timeline (`email_event`). A bounce, complaint, failure or suppression raises
  `request.email_problem` (in-app + email + assignee) and marks the message failed. `/admin →
  الإعدادات → البريد` lists the latest events (`GET /api/hub/email-events`) to show the webhook works.
- **Saved keys look saved (owner 6.52).** Secret fields (Resend key, webhook signing secret, R2
  secret, Tap secret keys, Claude key) show a filled, masked value with a "محفوظ" badge, an eye that
  reveals the key for one minute after the user re-enters their password, a copy button, and
  "تغيير" to type a new one (with its own eye). Reveal: `POST /api/hub/settings/secrets/reveal`
  (`core/secret-reveal.js`), people only (no API token or MCP), `settings.manage`, 10 per 15 minutes,
  audited as `settings.secret_reveal` / `settings.secret_reveal_denied` without the value.

### Added
- **Customer replies stand out (owner 6.51).** A reply that arrives through Resend Inbound flags
  the request (`form_submissions.reply_unread_at`, migration `020_request_replies.sql`), lists it
  first, and raises the new event `request.reply`: an in-app notice and an email (new notice layout,
  the reply quoted) to super_admin and sales_agent and to the request's assignee. `/admin → الطلبات`
  shows a banner and a "ردود جديدة" filter, marks the row and the newest message, and the sidebar
  item counts new requests plus unread replies (`GET /api/hub/requests/attention`). The flag clears
  when someone opens the request (`POST /api/hub/requests/:ref/seen`, which also marks its notices
  read), replies to the customer or changes the status.

### Added
- **Customer visit on the request page (owner 6.50).** The request page shows where the customer
  came from (search, social, campaign, ad, tracking link, another site or direct), the entry page and
  the page the request was sent from, every page of the session in order with active reading time,
  time on site before sending, number of visits and first visit, and the device (type, OS, browser,
  in-app browser, screen, language, time zone). `assets/js/nx.js` and `landing.js` keep the session
  trail in `sessionStorage` (tab only, no cookie) and the forms send it as `_ctx`; nothing is kept
  when the visitor opted out of tracking (`nx_track=0`) or sends Global Privacy Control. The server
  clips and types every value (`core/visit-context.js`) and stores it in
  `form_submissions.context` (migration `019_request_context.sql`). No IP address or location.
- New admin notice email (`mailer.noticeLayout`): brand bar and logo, navy title card, customer card
  with call / WhatsApp / email buttons, visit figures, the message, request details and source in
  labelled tables (labels dark bold, values grey), one button to the request. Used for every team
  notification; subject carries the reference, type and name.
- Script versions on Hub-served site pages are rewritten to the current ones
  (`core/asset-versions.js`), so a change to `nx.js` / `nx-form.js` / `nx-contact.js` reaches
  published pages without republishing them. Static pages: `nx.js?v=142`, `nx-form.js?v=121`,
  `nx-contact.js?v=3`.

### Changed
- Emails from the Hub go out as **NX Solutions**: a sender still named "NX Partners" (old
  `MAIL_FROM`) or a bare address is shown as `NX Solutions <address>` (`mailer.brandFrom`).
- Request page: labels in the details card are dark and bold, values grey.

- **Requests inbox (owner 6.49).** Every valid submission of any form (landing pages, the site's
  "start your project" wizard, the contact page, product requests) is a request with its own
  reference `NX-R-XXXXXX`, even when it joins a known customer's lead (before, a repeat
  submission inside the 30-day duplicate window only touched the old lead: no new item, no
  notification). Migration `018_requests.sql`: `form_submissions` gains `ref_code`, `status`
  (new, in_progress, replied, waiting, done, closed, spam), `source_path`, `assigned_to`,
  `duplicate`; new append-only `request_events` (received, note, status, assign, email_out,
  email_in, crm) and `request_messages` (the email conversation).
- `/admin → الطلبات` (`#/requests`): headline numbers (last 30 days, open now, landing vs site,
  by form), status chips, filters (form, source, assignee, search), each row with customer,
  request type, where it came from and time. Request page (`#/requests/:id`): customer card with
  call, WhatsApp, email and lead links; message; labelled answers; status change with reason;
  assignee; internal notes; email composer and the conversation; timeline; other requests of the
  same customer; referral and tracking.
- Email the customer from the request page through Resend (`POST /api/hub/requests/:ref/email`):
  sender `customer_from`, Reply-To the Resend Inbound address, reference in the subject and in the
  `X-NX-Request` header, branded HTML. Customer replies come back through Resend Inbound:
  `POST /api/hub/webhooks/resend` (event `email.received`, Svix signature required), matched by
  the reference, else by the sender's address; quoted history stripped; idempotent per email id;
  a reply reopens the request.
- Notifications: new event `request.received` (email to super_admin + sales_agent, in-app to
  super_admin, marketing_manager, sales_agent) with the full request in the branded template
  (logo, rows, the customer's message, button to the request). The form rule `lead.created` is
  switched off so a submission is not announced twice; its extra emails move to the new rule.
- Zoho CRM copy of each request from the server (settings key `zoho`, `/admin → الإعدادات →
  البريد`): landing forms and the contact page now reach Zoho; the wizard and product forms
  already post from the browser and are skipped (`skip_site_forms`) so Zoho gets one copy.
- Success chime and the request number on landing forms (`landing.js`, assets `?v=16`) and the
  contact page (`nx-contact.js?v=2`), like the wizard.
- MCP: `list_requests`, `get_request`, `update_request`, `add_request_note`. Emailing customers is
  kept to people in `/admin` (no MCP tool).
- Mail settings: `customer_from`, `inbound_address`, `inbound_secret` (sealed) and the webhook URL.

### Changed
- `/landing` and `/landing/en/` (the offers hub) now use the main site's own header (`nav.bar`
  with the full menu and language switch) and footer, like `/affiliate` (owner 6.48), instead of
  the campaign header and small footer. Site footer headings keep their own size inside the
  campaign design system (`page.css`, assets `?v=15`).

### Fixed
- **Hub media on the blog's storage address (owner 6.47).** media.nx.sa was never set up, so
  images and videos on the landing cards and pages (booking, ZATCA) did not show. The Hub now uses
  the same public URL as the blog, the R2 bucket's `https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev` (`core/media-url.js`, default of
  `R2_PUBLIC_URL`). Served landing, site and `/affiliate` pages (HTML, sitemap, llms.txt) rewrite
  any `https://media.nx.sa/` link to it, files registered on media.nx.sa are stored on it, and
  migration `017_media_public_url` rewrites links already stored in content tables (logs and
  finance left as written). /admin → الإعدادات → التخزين والوسائط shows and validates the public
  URL (empty = the blog's), and the panel no longer mentions media.nx.sa. The nginx `media.nx.sa`
  block from the previous entry is removed. Moving to a custom domain later is one env change
  (`R2_PUBLIC_URL`); old links follow automatically.
- **Media storage on R2 (owner 6.46, superseded by 6.47 above).** `https://media.nx.sa` did not work: nx.sa's DNS is not on
  Cloudflare, so R2 cannot attach it as a custom domain, and the name pointed at our own server,
  which answered with an untrusted certificate. Every Hub link on media.nx.sa (for example the
  ZATCA landing share images) was broken, and the blog had stayed on the bucket's `r2.dev`
  address. The site nginx now serves `media.nx.sa` from the bucket (`nx-media`) through
  `deploy/nginx/media.conf.template` (read-only GET/HEAD, local cache, immutable caching,
  `script-src 'none'` on direct opens); the r2.dev host is `R2_PUBLIC_ORIGIN` on the site
  resource. Owner steps in `docs/admin/DEPLOY_HUB.md` → "Media on R2".

### Added
- MCP tools that store files on R2 themselves, in the Hub's own folder (`hub/`), and register them
  in the media library: `get_media_info`, `upload_media_base64` (up to 4 MB),
  `import_media_from_url` (public https file or a site `/assets/` path, up to 25 MB, SSRF checks
  on the name and every resolved address, no redirects) and `get_media_upload_url` (one-time
  signed PUT link, 15 minutes, up to 100 MB; SVG only through the screened base64 path).
  AI clients no longer need the blog connector to put campaign media on R2.
- `upload_campaign_media` checks that a file on our bucket really exists (HEAD) and records its
  size; links on the bucket's old address (`R2_OLD_PUBLIC_URLS`, the r2.dev URL) are stored on
  `https://media.nx.sa`.
- `media-src https://media.nx.sa` in the `/admin` and `/affiliate` Content Security Policies, so
  videos from the bucket play.

### Changed

- NX Market Builder page v4 (`/ar|en/solutions/commerce/market-builder/`): its own storefront-builder design (`solution-market-builder.css`, body `p-sol hv2 mb`): a browser storefront that changes template while a setup checklist fills in, a ready versus custom comparison with Marketplace Engine, a four-area setup configurator, the story as stacking blocks, an example split bar and capabilities tiles. All nine commerce solution pages now have their own designs. NX brand colours (6.44), plain headings (6.45).

- NX Experts page v4 (`/ar|en/solutions/commerce/experts/`): its own expert-profile design (`solution-experts.css`, body `p-sol hv2 xp`): an expert profile whose time slots get booked and paid, the platform's two income streams (subscription and commission) by volume, the story as a row of app screens, the expert's dashboard with sessions, balance and plan tabs, and capabilities. NX brand colours (6.44), plain headings (6.45).

- NX Logistics Pay page v4 (`/ar|en/solutions/commerce/logistics-pay/`): its own route-and-waybill design (`solution-logistics-pay.css`, body `p-sol hv2 lp`): a Riyadh to Jeddah route with a moving truck and a waybill whose payment state follows the trip, a proof-of-delivery gate simulator, a four-way waterfall by volume, the story as a shipment tracking timeline and a TMS comparison table. NX brand colours (6.44), plain headings (6.45).

- NX Franchise page v4 (`/ar|en/solutions/commerce/franchise/`): its own head-office branch-network design (`solution-franchise.css`, body `p-sol hv2 fr`): an HQ board where branches light up and send their royalty, a branch invoice cut into three stubs by volume, a contract settings card, the story on a growth rail, branch sales bars and a capabilities grid. NX brand colours (6.44), plain headings (6.45).

- NX Affiliate page v4 (`/ar|en/solutions/commerce/affiliate/`): its own creator-dashboard design (`solution-affiliate.css`, body `p-sol hv2 af`): a marketer dashboard with click bars and a referral link, a sale travelling from the link to a three-way split, an attribution trail, a split donut by volume, the story as day tabs, three party cards and a two-column capabilities list. NX brand colours (6.44), plain headings (6.45).

- NX Payouts page v4 (`/ar|en/solutions/commerce/payouts/`): its own driver-wallet design (`solution-payouts.css`, body `p-sol hv2 py`): a wallet phone with a live order feed and a withdrawal that moves from requested to sent, a payout-channel simulator (same bank, another bank via Sarie, scheduled run), the story as a day timeline with a balance meter, a company payout console filtered by city, before and after, and split bars by volume. NX brand colours (6.44), plain headings (6.45).

- NX Booking page v4 (`/ar|en/solutions/commerce/booking/`): its own reservation-calendar design (`solution-booking.css`, body `p-sol hv2 bz`): calendar hero with a held, confirmed, captured booking ticket, a cancellation policy simulator, a week-calendar story, a 1/100/1000 bookings ledger and numbered capability tiles. NX brand colours (owner 6.44), plain headings (owner 6.45). Prepared drafts in `backend/site-content/<lang>/solutions/commerce/booking.json`.
- NX Services page v4 (owner 6.44, ar/en): its own light field-service app design (`solution-services.css`, body `p-sol hv2 fs`): a phone that runs the job from amount held to technician on the way, customer confirmation and capture with the split, a two-path explainer (job completed vs cancelled before arrival), Abu Fahd's story as phone notifications, a job receipt split for 1, 100 and 1,000 jobs, the capabilities as an accordion, service categories, FAQ, related solutions and the lead form. Builder `hub-content/commerce-v4/services.py`.
- NX Pay for SaaS page v4 (owner 6.44, ar/en): first commerce solution on its own design (`solution-pay-for-saas.css`, body `p-sol hv2 ps`) instead of the shared commerce-v3 template: a salon system window where a booking is paid inside the product and split automatically, a webhook-style event log, the customer's payments dashboard, a five-step story stepper, a split calculator for 1, 100 and 1,000 transactions, the eight capabilities as API modules, who it suits and how the software company earns, FAQ, related solutions and the lead form. Builders in `hub-content/commerce-v4/` (`common.py`, `pay_for_saas.py`, `build-doc.js`).
- Plain headings on nine sector pages (owner 6.45, ar/en): figurative titles replaced with direct ones a visitor understands at once (for example the real-estate "platform floor plan, pick any room" heading is now "What does the property platform we build include?"). Pages: proptech, ecommerce, insurtech, on-demand, logistics, booking, business-systems, fintech, healthtech. Script: `hub-content/sectors-v3/headings-645.py` (edits the builders).
- Solutions index v3 (owner 6.44, ar/en): its own products-showroom design (`assets/css/solutions-index.css`, body `p-sol hv2 pd`): a hero product switcher with real screenshots of the plate auctions and delivery platforms, both platforms as framed showcases with a second screen and live notifications, the ten smart commerce solutions as bento cards each running its own mini interface (order splits, escrow steps, booking calendar, payout batch, franchise hub, shipment route), a filter by goal, how it works, ready product vs custom build, FAQ (FAQPage JSON-LD, ItemList of all 12 products) and the lead form. New card screenshots in `assets/images/solutions/` (browser bar and personal names removed).
- Our work index v3 (owner 6.44, ar/en): its own project-theater design (`assets/css/work-index.css`, body `p-work hv2 wx`): a hero over a moving wall of project screens, an auto-advancing project selector with a framed screenshot, tag chips and a phone for NX Health, a designed interface for Nitaq (no screenshot yet), shared traits, FAQ and the lead form. New cropped screenshots in `assets/images/work/cards/` (no browser bar, client URLs or staff names). The unverifiable confidentiality note (SAMA sandbox, PIF, "real outcomes") is gone.
- Brand alignment of the ten sector pages and five service pages (owner 6.44): every page keeps its own design and elements, but colours are pulled back to the NX identity (navy, blue, cyan, teal); off-brand yellows, oranges, limes, violets, pinks and strong greens are remapped by hue with lightness kept, danger reds and neutrals stay. Hero titles are a little smaller (max 3rem) with more line height, and Arabic headings get no negative letter-spacing, so two-line titles never touch. Remap tool: `hub-content/brand-fix/remap.py`. Stylesheets bumped to `?v=3`; prepared drafts rebuilt.
- Investment readiness service page v3 (owner 6.43, ar/en): its own investor data-room design (midnight navy, ivory, champagne gold) with a hero readiness report that moves from gaps to remediation to ready and unlocks the data room, the six workstreams as data-room folders each with a running exhibit (gap analysis, streaming append-only audit log, security findings closing, access matrix, capacity vs growth plan, bilingual data-room index), a due diligence questionnaire you flip from unprepared to prepared, and the process as a countdown to the round. Full v2 content kept. Prepared drafts in `backend/site-content/<lang>/services/scale.json`. All five service pages now have their own v3 design.
- System modernization service page v3 (owner 6.43, ar/en): its own operations-console design (graphite panels, amber warnings turning teal) with a hero health dashboard that flips from before to after, the six areas as console tabs each running its own tool (risk map, query timings, load test, release pipeline, security scan, docs tree), rewrite vs step-by-step as two timelines, and the process as a system map that heals part by part. Full v2 content kept. Prepared drafts in `backend/site-content/<lang>/services/grow.json`.
- Government integration service page v3 (owner 6.43, ar/en): its own official-dossier design (institutional green, gold, paper, folder tabs, approval stamps) with a hero board where ZATCA, Nafath and SAMA move from sandbox to testing to approved and the stamp lands, the six gateways as folder tabs each running a realistic API request and response, a gap report vs working integration split, and the process as an approval tracker. Full v2 content kept. Prepared drafts in `backend/site-content/<lang>/services/connect.json`.
- Process automation service page v3 (owner 6.43, ar/en): its own workflow-canvas design (dotted canvas, violet wires, lime pulses, node cards) with a hero that flips sticky-note manual work into a running flow, the six automation engines as node graphs that run when picked, a board where each manual pain turns into its automated answer, and the process as a pipeline. Full v2 content kept. Prepared drafts in `backend/site-content/<lang>/services/automation360.json`.
- Platform development service page v3 (owner 6.43, ar/en): its own blueprint design (blueprint blue, white grid, highlighter yellow) replacing the shared service-v2 layout: a browser that goes from blueprint to design to a live dashboard, an "assemble your platform" picker where the six parts light up a system map and show what each includes (pure CSS), a scorecard against off-the-shelf tools, a four-step timeline with versions v0.1 to v1.0, and an after-launch fork. Full v2 content kept. Prepared drafts in `backend/site-content/<lang>/services/launch.json`.
- Blockchain & digital assets sector page v3 (owner 6.43, ar/en): its own night-ledger design (ink black, cyan, amber, monospace hashes) with a live permissioned chain where three nodes sign a new block, an honest "do you even need blockchain?" check (a normal database is recommended when nothing applies), four use-case labs (tokenised asset ownership grid, escrow contract typed out and executed, supply-chain trace that rejects a tampered record, certificate check genuine vs altered), a sector map and capability cards. Full original content kept. Prepared drafts in `backend/site-content/<lang>/sectors/blockchain.json`. All ten sectors are now v3.
- Business operating systems (ERP) sector page v3 (owner 6.43, ar/en): its own enterprise desktop design (graphite, paper white, indigo, signal green) with a live ERP window (modules, KPIs, revenue chart, streaming system events), a before/after switch that pulls scattered tools into one system, one order traced through sales, inventory, ZATCA invoicing, bank reconciliation, payroll and reports, module consoles (invoices, payroll run with GOSI and Mudad, stock, CRM board, reports), an industry-by-module matrix, an approach spectrum and six control simulations. Full original content kept, mock figures labelled as a demo. Prepared drafts in `backend/site-content/<lang>/sectors/business-systems.json`.
- Booking & reservations sector page v3 (owner 6.43, ar/en): its own warm appointment-book design (cream, plum, coral, mint) with a phone that books a slot, takes a mada deposit and sends a WhatsApp reminder, a ticket per business type (clinic, salon, chalet, tour, gym), a staff timetable that locks a slot for the first request and offers the second one the nearest free slot, a "how do your customers book?" model picker with animated flows, six capability simulations and a ZATCA receipt beside the compliance FAQ. Full original content kept, keywords and FAQ schema rewritten, links to the ready booking solution. Prepared drafts in `backend/site-content/<lang>/sectors/booking.json`.
- PropTech sector page v3 (owner 6.43, ar/en): its own calm-architecture design (stone, forest green, brass) with a live map search (price pins, verified listing card), a fanned stack of deal documents (listing with deed and REGA checks, plot verification drawn on a cadastral grid, Ejar lease with signatures and seal), a conflict-free auction room (two bids at the same instant, the stale one declined), the six failure modes as a technical inspection report, and a floor plan whose rooms open the six modules with working widgets. Unsourced figures (3.4x, 0 double bookings, -68%, A+) stay off.
- E-commerce sector page v3 (owner 6.43, ar/en): its own bold retail design (ink, paper, electric lime, coral) with a live storefront in a browser window (items added to the cart, total counting up, paid and invoiced toast), a campaign-day monitoring room (traffic spike with flat response time, servers scaling out, order queue), a checkout run (cart, mada / Apple Pay with 3-D Secure, simplified tax invoice with QR), the six failure modes as error screens with the fix, six expanding module panels with working widgets (atomic deploy, ZATCA clearance chain, gateway failover, vendor onboarding, typo-tolerant Arabic search, returns) and a link to NX Smart Commerce. Unsourced figures (0.6s, 12x, +41%, 0 CLS) stay off.
- On-demand sector page v3 (owner 6.43, ar/en): its own bright two-sided app design (cream, ink, hot pink, mint) with three live phones in the hero (customer request, matching radar, provider job offer with an accept timer), a step-through customer app (request, live arrival map, rating with the payment split and ZATCA invoice), six problems as typographic rows that open to problem and fix, and a module switcher with six working widgets (explainable matching, predicted vs actual ETA, surge curve with a cap, provider compliance file, payment ledger, SOS and trip anomaly). No prices shown; unsourced figures (<200ms, +-2 min, -34%, 100%) stay off.
- Logistics sector page v3 (owner 6.43, ar/en): its own control-tower design (asphalt and signal orange) with a live route map as the hero (a vehicle moving along the route, shipment card with progress and ETA), a 3-stage shipment track (order, dispatch and tracking, proof of delivery with escrow release), six failure-mode cards, and six modules in zig-zag rows, each with a working widget (manual vs optimised route, WMS pick wave, cold-chain temperature alert, unified carrier event stream, FASAH clearance pipeline, returns to ZATCA credit note). Unsourced figures (-31%, 2.1x, 98.7%, 0 lost) stay off.
- InsurTech sector page v3 (owner 6.43, ar/en): its own claims command-centre design (deep indigo, amber, violet on warm paper) with a live claims board, a 3-step policy wizard (Nafath-verified risk capture, risk score and example premium, signed policy), a risk matrix of six failure modes with before/after, and a bento of six working modules (settlement donut, CCHI message stream, Najm FNOL map, risk sliders that reprice an example quote, fraud link graph, broker portal). Unsourced figures (72%, -59%, 3.8x, 0 gaps) stay off (owner decision 2026-12-13). `nx-sim.js` gains `data-quote` (range inputs reprice an example quote).
- HealthTech sector page v3 (owner 6.43, ar/en): its own clinical design (white, teal, coral) with a live virtual-consult window (chat, ECG, vitals, e-prescription), a 3-stage patient journey, six failure modes that open to show the fix, and a system map of six modules each with its own simulation (FHIR record, PDPL encryption, Nafath, video quality, prescription ledger, CCHI pre-authorisation). Unsourced figures from the old page stay off. New shared behaviour runtime `assets/js/nx-sim.js` (no styles; every page keeps its own design).
- FinTech sector page v3 (owner 6.43, ar/en): its own design instead of the shared sector layout, the full original content restored (KYC journey, open banking context, obstacles, ecosystem layer, 5 capabilities, apps, NX Verify, 13 solutions, treasury dashboard, bank coverage, 17 industry journeys, integration, methodology, governance, engagement models, why us, FAQ), each feature shown as an interactive simulation, plus mid-page and sticky calls to action. Unsourced figures stay off until confirmed.
- Solutions index and the parcel delivery solution (ar/en): v2 type layer, keywords meta, em dashes removed, and the "running in days" promise dropped (it contradicted the rule that timelines come only after review). Prepared Hub drafts `site-content/<lang>/solutions.json` and `site-content/<lang>/solutions/delivery.json`.
- Smart Commerce hub (`/solutions/commerce/`) v3: payment-split hero, solution tiles, "ready or built around you" comparison (Market Builder vs Marketplace Engine) and an interactive capability matrix (which shared capability each solution uses), FAQPage, ItemList and BreadcrumbList JSON-LD. Prepared draft `site-content/<lang>/solutions/commerce.json`.
- Smart Commerce solution pages v3 (owner 6.42): `pay-for-saas`, `services`, `booking`, `payouts`, `affiliate`, `franchise`, `logistics-pay`, `experts`, `market-builder` (ar/en) rebuilt with their own accent, hero visual, story, money board and capability layouts, a short answer block, keywords and Service, BreadcrumbList and FAQPage JSON-LD. New layer `assets/css/commerce-v3.css` + `assets/js/commerce-v3.js`. `marketplace`: v2 type, em dashes removed, the `<template>` order pool is now a hidden `div` (`nx-commerce.js` v171) so the page imports into the Hub. Prepared drafts in `backend/site-content/<lang>/solutions/commerce/`.
- Sector booking FAQ now describes NX Booking accurately (the payment layer for bookings).
- Sector pages v2 (owner 6.42): the 10 sector pages (ar/en) rewritten in plain copy with target keywords, Service, BreadcrumbList and FAQPage JSON-LD and a short answer block for AI search. Each page has its own accent, animated hero visual, hero variant, section layouts and order, and links to its matching case study. Unverified figures on the old pages (response times, conversion uplift, bank and transaction counts, certifications) removed. New layer `assets/css/sector-v2.css` + `assets/js/sector-v2.js` (tabs, journey, screenshot cycle); `assets/js/sector-fintech.js` removed. Prepared Hub drafts in `backend/site-content/<lang>/sectors/`.

### Fixed
- Blog header: the language switch now points to the article in the other language again. The blog borrows the nav from the live contact page, which the Hub now renders with a link (`<a class="lang">`) instead of the old `onclick` span. The blog also picks up the v2 footer once the Hub serves it (needs the api.nx.sa redeploy of PR 26).
- Hub site chrome (`core/site-shell.js`) no longer fetches the header and footer from the live `/{lang}/contact/` page. Once that page was published from the Hub, the fetch fed the Hub its own cached old footer, so Hub-served pages kept the pre-v2 footer without matching CSS. The chrome now always comes from `core/shell/{lang}.html` in the image.

### Changed (owner 6.42, footer v2)
- **Site footer redesigned** on every static page and in the Hub and blog shells (the Hub borrows it from
  the live contact page): dark band with a project call to action, contact details, columns with the
  new service names and key solutions, compliance frameworks, legal links bar and back-to-top.
  Styles in `nx.css` (`.sft`, cache key `v=142`); the plain `<footer>` tag is kept for the shell parser.
- **Contact page v2** (`/ar|en/contact/`): the Zoho Desk iframe is gone. The page has its own form
  (`assets/js/nx-contact.js`, topic chips, validation, honeypot, optional referral code) that posts to
  the Hub form `site-request` with `site_form=contact-page`, so every message lands in /admin, Site
  requests, with a request number shown to the visitor. New design layer `assets/css/contact-v2.css`
  (body `cv2`), ContactPage + Organization contactPoint, BreadcrumbList and FAQPage JSON-LD.
  Prepared drafts `backend/site-content/<lang>/contact.json`.
- **Legal pages v2** (`/ar|en/legal/{privacy,terms,refunds,sla}/`): same legal text in a new reading
  layout (`assets/css/legal-v2.css`, `assets/js/legal-v2.js`, body `lg2` + a per-page accent): hero
  art per document, "in short" summary, sticky contents rail with the current section and reading
  progress, print styles, related documents, WebPage + BreadcrumbList JSON-LD, no em dashes. The SLA
  page shows the 99.9% target and response times by priority as a visual; the privacy page's cookies
  section now lists the cookies the site really sets (`nx_consent`, `nx_track`, `nx_vid`, consent-mode
  Google tags, ad pixels only after consent) and has controls to change the cookie choice or stop visit
  tracking (`POST /t/consent`). Prepared drafts `backend/site-content/<lang>/legal/<page>.json`.
- v2 pages keep each desktop nav label on one line (`nx.css`).
- /admin Site requests: the service column falls back to the contact topic and names the source form.

### Added (owner 6.39, "Our work" phase)
- **Our work v2**: new design layer `assets/css/work-v2.css` + `assets/js/work-v2.js` (body class
  `wk2`): cinematic hero, chapter rail, animated method timeline, pointer-lit cards; the work index
  gets a sector filter and cards that cycle through each project's screenshots.
- Prepared drafts for `/ar|en/work/` and the 8 case studies (ibp, iwork, nitaq, nqlah, nx-health,
  nx-logistic, plate-auctions, real-estate-brokerage): cleaner titles and descriptions,
  BreadcrumbList + CreativeWork / CollectionPage JSON-LD, no external client links, no em dashes,
  unverified real-estate figures removed.

### Added (owner 6.41)
- **Prepared site-page drafts**: full page documents written in the repository under
  `backend/site-content/<lang>/<path>.json` ship with the Hub image (`Dockerfile` copies the folder)
  and load into a page draft with MCP `load_site_page_draft` (or `POST /api/hub/site/pages/load`),
  creating the page entry if needed. Audited (`site.page_load`), revisioned, never published by
  itself. Avoids resending 30-80 KB of HTML through MCP for every redesigned page.
- First prepared drafts: `services/grow`, `services/scale`, `solutions/plate-market` (ar and en).

### Changed (owner 6.39, 6.40)
- **No live links to client platforms** (owner 6.39): the IBP case study no longer links to the
  running platform (hero, facts row, gallery and closing buttons removed; meta description and
  browser-bar labels no longer name its address); the plate auctions case study and the plate
  market solution page (static + Hub draft) drop their "see a live example" link and address labels.
- **IBP integrations** (owner 6.40): "Active / نشط" badges on Nafath, Wathiq, Yaqeen, ZATCA, National
  Address and PEP screening now read "Integration supported / ربط مدعوم"; the section text says the
  platform is ready to connect; screenshot badges read "Platform view / واجهة المنصة" instead of "Live".
- Inline code moved to files so every remaining page can be imported into the Hub:
  `assets/css/solutions-commerce.css` + `assets/js/solutions-commerce.js` (solutions index and the
  11 commerce pages, ar/en, identical code), `assets/css/delivery.css` + `assets/js/delivery.js`,
  `assets/js/sector-fintech.js`, `assets/js/work-index.js`, `assets/css/work-plate-auctions.css`.
  Scripts are wrapped in an IIFE and loaded with `defer`; page height and behaviour checked against
  the previous version at 1440 and 390 px.
- `sectors/fintech`: two unbalanced `</div>` fixed (same rendering). Four English case studies get
  meta descriptions under 170 characters (were over 320).

### Added (owner 6.38)
- **Site-wide tracking and search verification, managed from /admin**: the tracking card in
  /admin (and MCP `update_tracking_pixels`) now also takes `google_verification` (Search Console)
  and `bing_verification` (Bing Webmaster Tools); a pasted `<meta>` tag keeps only its content.
  Published Hub site pages render them as `<meta>` tags.
- Published Hub site pages load the configured GA4 / GTM / Meta / TikTok / Snapchat / X / LinkedIn
  ids through the new `assets/js/nx-consent.js` (+ `assets/css/nx-consent.css`): Google tags run
  under Google Consent Mode v2 with storage denied until the visitor accepts; ad pixels load only
  after consent; Global Privacy Control counts as a decline; same `nx_consent` cookie as /landing.
  The site's existing GTM container is kept under the consent layer, so no tag runs twice. With no
  ids set, pages render exactly as before. Previews never track.
- `nx-form.js` fires a `nx:lead` event on success, sent as a Lead / `generate_lead` event.

### Changed (owner 6.37)
- **Service pages v2 rollout**: the remaining services (`grow`, `automation360`, `connect`, `scale`,
  ar and en) get the same design and copy approach as `launch` (body `p-svc hv2 sv2`), applied as Hub
  drafts through MCP. Plain copy, new service names (NX Upgrade, NX Automate, NX Connect, NX Scale),
  answer-first block, interactive capability map, FAQPage JSON-LD. Unverified figures from the static
  pages (ROI, percentages, "certified" badges, guarantees) were left out.
- The inline scripts of the static `grow` and `scale` pages moved to `assets/js/svc-grow.js` and
  `assets/js/svc-scale.js`, so both pages can be imported into the Hub.

### Added (owner 6.36)
- **Solution page v2 layer and first solution page** ("Premium plate auctions",
  `/ar/solutions/plate-market/`, `/en/solutions/plate-market/`): `assets/css/solution-v2.css` and
  `assets/js/solution-v2.js`, scoped to `body.sol2` on top of `home-v2.css`/`home-v2.js` (body
  `p-work hv2 sol2`). Cinematic dark hero with the live auction under a spotlight and a glass bid bar,
  breadcrumb and live kicker in the hero, the screens rail rising over the hero edge, an answer-first
  "In short" block with a "fits you if" card, a chapter rail built from `section[data-chap]`, a reading
  progress bar, scroll reveal, pointer glow on cards, a dark final call to action and a mobile sticky
  CTA. The page keeps its own interactive product mock-ups. Copy: plain Arabic instead of dialect, no
  em dashes (also in the page's UI strings), the unverified "market worth billions" line removed, FAQ
  JSON-LD rebuilt from the visible FAQ. Respects `prefers-reduced-motion`.
- The plate-market page's inline `<style>` and `<script>` moved to `assets/css/plate-market-{ar,en}.css`
  and `assets/js/plate-market-{ar,en}.js` (the static page loads them; same rendering). Fonts in those
  files read `--pm-fd`/`--pm-fb`, so the v2 layer can switch them to the landing type system.

### Changed (owner 6.36)
- **Import carries the page's own stylesheets**: `fromStatic` now keeps every `/assets/css/*.css` link of
  the static page except `nx.css` in `doc.styles`, and refuses a page with an inline `<style>` in its
  head ("move them into /assets/css first") instead of silently dropping its styling. Site page
  documents may now list up to 8 scripts (was 6).

### Added (owner 6.35)
- **Service page v2 design** for the inner pages (services first, then solutions and sectors):
  `assets/css/service-v2.css` and `assets/js/service-v2.js`, scoped to `body.sv2` and loaded on top of
  `home-v2.css`/`home-v2.js` (the page body is `p-svc hv2 sv2`, so it shares the home's type system,
  buttons, FAQ, form and sticky CTA). New pieces: breadcrumb, a "blueprint to live" hero window (a scan
  line reveals the working product over its wireframe; labels only, no numbers), an answer-first block
  with a "this service is for you if" check, a six-part system explorer (accessible tabs with progress
  bars and an orbit map that lights the active part, driven by `[data-x-show]`), process steps with
  "you get", after-launch options and a government-integration strip, and related services. Respects
  `prefers-reduced-motion`; the hero loop pauses off screen. First page: "Platform development"
  (`/ar/services/launch/`, `/en/services/launch/`) applied to Hub drafts through MCP; not published.

### Added (owner 6.29, 6.30)
- **Home page v2 design** (phase 2 of the home page work): `assets/css/home-v2.css` and
  `assets/js/home-v2.js`, scoped to `body.hv2`, so the static pages and `nx.css` are untouched.
  Dark hero with the interactive platform card and gateway chips, regulators marquee, answer-first
  "What is NX Solutions?" block (AEO/GEO), a "Where are you now?" chooser (accessible tabs that route
  each visitor to the right service), bento services with pointer spotlight, comparison, sector
  grid, work carousel (unchanged behaviour), offers (live Fatoora offer, all offers, affiliate
  program), stats band, a process timeline that fills on scroll, FAQ with a sticky intro, a dark
  consultation form and a mobile sticky CTA. Uses the landing pages' type system (owner 2026-12-13): Alexandria + IBM Plex Sans
  Arabic, Sora + Inter in English. Respects `prefers-reduced-motion`. Applied to the home
  page drafts through MCP after deploy; nothing goes live without the owner's approval.
- **Site pages can load page stylesheets**: new document field `styles` (up to 4, `/assets/css/*.css`
  only, never `nx.css`), set with `update_site_page` (`styles`, empty list or null removes them) and
  rendered after `nx.css`. Test in `backend/test/hub-site-pages.test.js`.

### Changed (owner 6.32)
- **Home page "Our work" is now an interactive showcase stage** (`home-v2.css`, `home-v2.js`, `body.hv2` only;
  new markup applied to the home drafts through MCP). One project at a time on a large tilted browser device with
  the real product screens rotating, floating feature chips, a big outlined project number, a light sweep and a
  per-project accent colour that also tints the section glow. A rail of numbered tabs with story-style progress
  bars auto-advances every 7 seconds, pauses on hover, focus, off-screen and hidden tabs, and stops once the visitor
  picks a project. Accessible tabs (arrow keys, Home, End; inactive panels are `inert`), pointer tilt on desktop,
  a scrolling rail on mobile, no autoplay with reduced motion. The "quick look" story buttons keep working.

### Added (owner 6.33)
- **Company film on the home page.** A 48-second cinematic intro covering the services, real product screens and the Saudi regulators the platforms work with. It is rendered from an HTML motion scene, one per language (`hub-content/company-film/`), and stored on media.nx.sa.
  - New `film` block styles in `home-v2.css`: an animated gradient frame and a glow.
  - `[data-x-film]` in `home-v2.js`: the film autoplays muted while on screen, never with reduced motion, and a button pauses and resumes it.

### Added (owner 6.34)
- **Site request form v2 and "طلبات الموقع" in `/admin`.**
  - The "start a project" wizard (`assets/js/nx-form.js`) uses the new service names.
  - It adds an optional **referral code** field. The field is prefilled from the partner link and checked live (`GET /landing/_form/_code`, answers only `{ valid }`).
  - Answers are sent as structured fields: role, sector, stage, service and best time.
  - The customer sees the request number (`NX-L-…`) on success.
  - The Hub is the system of record. Zoho still gets a copy.
  - A typed code goes through the same checks as a link and opens the referral **under review**. It never overrides another marketer's first valid touch. The code and its outcome are kept on the lead.
  - Migration `016_site_requests.sql`:
    - `hub_leads.entered_code` and `hub_leads.entered_code_result`.
    - The new `site-request` form fields.
  - New admin page `#/requests`:
    - Headline numbers (`GET /api/hub/leads/site-requests/stats`).
    - Filters by status, code, marketer and service.
    - Answers, code outcome and marketer per row.
  - `GET /api/hub/leads` takes `form`, `code` and `service` filters.
  - `nx.css` is now v141 and `nx-form.js` v120 on every page.
  - Tests in `hub-site.test.js`.

### Fixed
- **MCP calls from clients with a cached (older) tool schema**: Claude keeps the tool list it loaded
  when the connector was added, so an argument added in a later release (for example
  `update_site_page.styles`) arrived as a JSON string and was rejected with "must be array or null".
  The server now parses a string argument back into an array or object before validation, but only
  when that property's schema expects an array or object and does not also accept a string. The
  parsed value still goes through the normal checks. Test: `backend/test/mcp-coerce-args.test.js`.
- **Affiliate sign-up, login and portal on nx.sa**: the site nginx did not proxy `/api/aff/*` to the
  Hub, so every portal API call got the static 404 page and sign-up showed an error. `/api/aff` and
  the site-page preview links (`/site/_preview/...`) are now proxied with the other Hub paths. New
  test `backend/test/nginx-routes.test.js` fails if a browser-facing Hub path is missing from
  `nginx.conf`. Needs a redeploy of the site (nx.sa) only.

### Added (owner 6.28, D-22)
- **Site pages in the control panel**: `/admin → صفحات الموقع` lists all 88 pages of the main site
  by section (home, services, solutions, sectors, work, contact, legal). A page is imported once
  (its content becomes blocks of the site's own markup, so the design is identical), edited as a
  draft in the panel or through MCP, previewed privately and published, with an append-only
  revision history, restore and discard. Starts with the home page (`/ar/`, `/en/`). New module
  `backend/src/modules/site`, migration `015_site_pages.sql` (tables `site_sections`, `site_pages`,
  `site_page_revisions`, `site_page_previews`; permissions `site.read`, `site.write`,
  `site.publish`), MCP tools `list_site_pages`, `get_site_page`, `import_site_page`,
  `update_site_page`, `preview_site_page`, `publish_site_page`, `list_site_page_revisions`,
  `restore_site_page_revision`, `discard_site_page_draft`. Docs: `docs/admin/SITE_PAGES.md`.
- **nginx**: every `/ar/...` and `/en/...` page is asked of the Hub first; only published site pages
  are answered there, everything else (and any Hub error or timeout) is served from the static
  files as before.
- **`nx.js` v141**: `data-hide-on-error` hides images that fail to load (replaces inline `onerror`
  handlers, which Hub-served pages refuse).

### Changed (owner 6.27)
- **`/affiliate` uses the site's own header and footer**: the program page and its terms keep the
  campaign design system for their content, inside the main site's navigation (`nav.bar`) and footer,
  as the rest of nx.sa (`core/site-shell.js`). The page's own glass header and footer are removed.
- **Offer pages have no footer**: published landing pages end with their last section and the partner
  band, like a focused marketing landing page; the minimal header (logo + CTA) stays. Public copy on
  these pages says offer instead of campaign (partner band, expired notice). Landing asset version 14.
- **Site footer and mobile menu** (`assets/css/nx.css` v140): Arabic footer headings and the
  registration line are no longer letter-spaced (it broke Arabic letter joining); the mobile menu
  button has no browser border or background. Inside `/affiliate`, the site header and footer keep
  the site's own colours, fonts and width.

### Added
- **Marketer location and mobile at sign-up** (owner 6.26): step 2 of the affiliate wizard asks for
  country and city; the mobile field is a country dialling-code list plus the number, left to right.
  Code and country default to the visitor's location, looked up from the client IP in a local
  GeoLite database (`fast-geoip`, no outside call, the IP is not stored). Numbers are validated per
  country and stored as E.164 (`libphonenumber-js`). Migration `014_affiliate_city.sql` adds
  `affiliate_profiles.city`. `GET /api/aff/options` now returns `countries`, `geo` and
  `approval_mode`. Affiliate asset version 10.

### Changed
- **Referral code right after sign-up** (owner 6.26): the program's approval mode is set to automatic
  in the live settings, so confirming the email activates the account and issues the code. With
  automatic approval, the onboarding screen shows three milestones (received, confirm email, go
  live) and the `/affiliate` page copy no longer mentions a team review. Marketer-facing copy says
  offers instead of campaigns.
- **`/landing` is a public offers page** (owner 6.25): copy speaks of offers on NX solutions,
  products and services; header and closing CTAs lead to contact; the partner band is removed from
  the hub; the featured spotlight shows only when there are more than three offers. Landing asset
  version 12.
- **Affiliate portal offer cards** (owner 6.25): the library tab is now "Solutions to promote"; each
  card shows who the offer is for (`affiliate.audience`, new optional field, defaults to
  `strategy.icp`) and always a commission line. Affiliate asset version 9.

### Added
- **Campaign URL rule** (owner 6.22): one campaign key per campaign, 2 to 5 English keywords
  (`/landing/<key>/`, English `/landing/<key>-en/`). `create_landing_page` no longer requires
  `slug`: it derives the key from the English primary keyword or internal name, and gives a
  translation the `-en` pair. Pages expose `campaign_key`. Affiliate links and new tracking links
  default `utm_campaign` to the key. Quality warnings for long keys, filler words, years and
  mismatched translation pairs (`landing/slug.js`).
- **Campaign hub redesign** (owner 6.23): `/landing` and `/landing/en/` use the campaign design
  system (cinematic hero, search, live counts, newest-covers deck, category ticker, featured
  spotlight, chips, animated cards, empty state, partner band). New hub field `highlight`.
  Landing asset version 11.
- **Affiliate sign-up wizard and onboarding** (owner 6.24): register, sign-in, password recovery
  and an invalid-link page use a split layout in the campaign design system. Registration is a
  three-step wizard followed by an onboarding screen. New `POST /api/aff/resend` (rate-limited,
  same answer for every address). The email confirmation link now signs the applicant in
  (audited as `auth.login` via `email_verification_link`) and redirects to
  `/affiliate/dashboard?welcome=1`, which shows an onboarding panel. `/api/aff/options` returns
  `attribution_days`. Affiliate asset version 8.
- **`/affiliate` redesign** (owner 6.20): the program page and its terms use the campaign design
  system instead of the site shell (analytics kept). Cinematic hero with an animated referral card
  (illustrative link `?ref=NX-A1048` and the live four-step journey), ticker, timeline, rule tabs,
  an interactive referral simulator (`data-lpx-sim`, outcomes from the live attribution window),
  bento dashboard features including the marketing kit, and a qualifier self-check. New
  override keys in the `/affiliate` content: `sections.hero.highlight`, `sections.pulse`,
  `sections.simulator`, `sections.fit`. Asset version 10.
- **Campaign page design system** (owner 6.18): `/landing/<slug>` pages get their own look, separate
  from the site pages. New stylesheet `landing/_a/page.css` (asset version 9): Arabic display type
  Alexandria with IBM Plex Sans Arabic, Latin Sora with Inter; dark cinematic hero with aurora and
  grid, glass header that turns solid on scroll, scroll progress bar, staggered reveal, cursor
  spotlight cards, 3D tilt on the hero visual, animated timeline, dark conversion stage around the
  lead form. All motion is off with `design.animation = none` and for `prefers-reduced-motion`;
  above-the-fold content is never hidden. The site stylesheet `nx.css` is no longer loaded on
  campaign pages (the hub and `/affiliate` keep the site shell).
- Hero variant `cinematic` with `highlight` (gradient phrase in the H1) and `visual_flow`, an
  animated integration stage (source, NX core, destination, result with an illustrative QR).
- New components: `ticker` (moving strip), `countdown` (live countdown to a real date; `source_url`
  is required), `flow` (animated diagram section), `tabs` (accessible tabs), `qualifier`
  (interactive self-check quiz with scored outcomes and a CTA per outcome; the result is sent as a
  `cta_click` event `quiz_result`). Features variant `bento`. `video.autoplay`: muted looping motion
  video that plays only while visible.
- Affiliates on every campaign page: a partner band before the footer ("Know businesses that need
  this?") links to `/affiliate/` and to the campaign in the partner's marketing library. Pages can
  carry `affiliate.share_kit` (WhatsApp, X, LinkedIn, Instagram, email posts with `{link}`) and
  `affiliate.assets` (images and videos to download); the portal library shows them with the
  partner's own link already filled in (copy, send on WhatsApp, post on X, share on LinkedIn).
  Affiliate assets version 7.
- Hero `visual_steps` / `visual_title`: a split hero without a real image shows a numbered journey
  card beside the text. The `/affiliate` hero uses it by default when set to `split`, built from the
  live rules (visit, interest lock, confirmed payment, commission).
- `/affiliate` "What you promote" lists the open campaigns in the page language as cards (title,
  summary, link to `/landing/<slug>`, up to 6) once two or more are published; before that it stays a
  short paragraph, never an empty heading.

### Changed
- Knowledge-sourced components (stats, case studies, integrations, testimonials ...) read the page
  language field first (`label_en`, `summary_en`, `text_en` ...), so one bilingual entry serves both
  languages and an English page never shows the Arabic label.
- Balanced grids: 4 cards sit in one row of 4 (or 2 by 2), never 3 plus an orphan. Landing asset
  version 8.

### Fixed
- A `split` or `showcase` hero with no image left an empty half; it now falls back to centered.
- Quality gate: the urgency detector matched words inside other words ("depends on" read as
  "ends on"), blocking honest English pages. It now matches whole words only.

### Fixed
- الإعدادات → ربط Claude copied an unusable link (`/mcp/<المفتاح>` with an Arabic placeholder, on
  the host the panel was opened from). It now builds the full link on the public site address
  (`SITE_URL`, `https://nx.sa/mcp/<token>`) from a key pasted on the page, kept in the browser
  only; a new access key's dialog shows its ready link. `/auth/me` returns `site_url` and `mcp_url`.

### Added
- Claude connector keys on الإعدادات → ربط Claude: create a key for the MCP agent with one click
  (shown once, with the ready `https://nx.sa/mcp/<key>` link, stored hashed), rotate (revoke the
  previous keys) and revoke. `GET`/`POST /api/hub/mcp/connector-keys`.

### Changed
- Revoking a key is permanent, also for the `MCP_TOKEN` key: a restart no longer restores it.
  To stop using `MCP_TOKEN`, revoke it or remove the variable.

## [1.5.0] - 2026-12-12

Claude manages the platform through MCP (owner decision D-23).

### Added
- `/affiliate` page editing through MCP: `get_affiliate_page`, `update_affiliate_page` (draft),
  `preview_affiliate_page` (private, noindex), `publish_affiliate_page`,
  `discard_affiliate_page_draft`. Per language: SEO title, description and share image, hero,
  per-section text, hidden sections, order and extra sections from the component library.
  The panel shows a pending draft with preview, publish and discard.
- 32 new MCP tools (123 in total): affiliate program settings, terms versions, codes, groups and
  page audience; lead conversion, opportunity status, lead settings, form archiving; site
  contact, pixels, tracking settings and attribution window; webhooks; audit log.
- Panel page الإعدادات → ربط Claude lists every permission, whether Claude has it and the tools
  it unlocks (`GET /api/hub/mcp-catalog`).

### Changed
- Migration `013_ai_agent_scope`: the default MCP identity may publish and manage leads,
  customers, affiliates, referrals, notifications, integrations, non-secret settings and read
  the audit log. Finance stays read-only; users, tokens and knowledge approval stay with people.
- Site contact and pixel settings moved into a shared service (`core/site-settings.js`) used by
  the panel and MCP.

### Changed
- Documentation folder renamed from `docs/hub/` to `docs/admin/` (owner decision D-22); every
  link and the reference generator updated.
- Recorded the roadmap that `/admin` becomes the control panel for the whole site, static pages
  included, after the landing pages and the affiliate program are proven.

## [1.4.0] - 2026-12-12

Security hardening and the documentation set.

### Added
- Account lockout per user after repeated failed passwords (default 5), with a lock that
  doubles on each repeat up to 24 hours; administrators can unlock. Migration `012_security`.
- Two-factor authentication (TOTP, RFC 6238) with QR enrolment, replay protection and ten
  single-use recovery codes. Login with two-factor uses a short pending session and rotates
  the session token after the second step.
- Security policy in الإعدادات → سياسة الأمان: require two-factor for every panel user, idle
  session timeout, lockout threshold and duration.
- Account page (`/admin#/account`): change password (ends other sessions), two-factor on/off,
  new recovery codes, list and end active sessions.
- Users page: two-factor and lock badges, unlock, reset two-factor.
- Audit events for every login, failure, lock, two-factor change and password change.
- Password policy (length, common passwords, email name) for admins and affiliates.
- SVG uploads screened for script, event handlers and external references.
- `Cache-Control: no-store` on all `/api/hub` and `/api/aff` responses; `Permissions-Policy` and
  `Cross-Origin-Opener-Policy` on `/admin`.
- `ADMIN_PASSWORD_RESET` break-glass recovery for the bootstrap admin.
- Documentation: repository `README`, `CHANGELOG`, `CONTRIBUTING`, `SECURITY`, a pull request
  template, and in `docs/admin/`: an index, `CONFIGURATION`, `DEVELOPMENT`, `MCP_SERVER`,
  `OPERATIONS_RUNBOOK`, `OWNER_DECISIONS`, a rewritten `SECURITY_AND_PERMISSIONS`, and references
  generated from the code (`npm run docs`: HTTP routes, MCP tools, data model).
- `docs-sync` test: generated references, environment variables and this changelog must match the code.
- `/api/health` and the MCP server report the package version.

### Changed
- `ADMIN_PASSWORD` creates the bootstrap admin once and no longer overwrites a password
  changed in the panel.
- The site image no longer ships `CLAUDE.md` and the new repository documentation files, so they are not served on nx.sa (`.dockerignore`, `Dockerfile`).
- Express 4.22.3, which clears the `qs`, `body-parser` and `proxy-addr` advisories
  (`npm audit`: 0 vulnerabilities).

## [1.3.0] - 2026-12-12 (PR #5)

### Added
- Email (Resend) settings in the panel: sealed key, sender, reply-to, test send.
- Storage (Cloudflare R2) settings in the panel and direct uploads from the media library to
  `media.nx.sa`, with type, size and alt-text checks.
- `/landing/llms.txt`; the root `llms.txt` links the landing hub and the affiliate program.
- The official Saudi riyal symbol in the landing pricing component.

### Fixed
- SEO, AEO and GEO: default Open Graph image, hreflang with `x-default` on every page,
  JSON-LD and a real description on the affiliate terms, affiliate pages in the sitemap.

## [1.2.0] - 2026-12-12 (PR #4)

### Changed
- Control panel redesign: Tabler (RTL) and Tabler Icons, Tajawal font, official riyal symbol
  after every amount, grouped sidebar, all settings in one page with its own menu, overview KPI
  cards with breakdowns and 14-day charts.

## [1.1.0] - 2026-12-12 (PR #3)

### Added
- The main site header and footer on `/landing` and `/affiliate`.
- Tracking-link dialog with a dropdown of published landing pages.
- Tap payment gateway with test and live keys (migration `010_payment_gateways`).
- Claude API drafts from the panel (migration `011_ai_jobs`).
- Mobile navigation for the panel; `/pay/return` route in nginx.

## [1.0.0] - 2026-12-12 (PR #2)

First production release of the NX Business Hub, milestones M0 to M9 and the cut-over.

### Added
- M0: specification in the repository, implementation plan, traceability matrix, system audit.
- M1: core: users, roles and permissions, API tokens, append-only audit, transactional outbox
  (migration `001_hub_core`).
- M2: landing engine: 29 components, server rendering, landing hub, revisions, preview links,
  quality gate, knowledge base, media registry, MCP server and the 15 standards
  (migration `002_landing_engine`).
- M2b: control panel at `/admin`.
- M3: tracking: short links, first-party beacon, 90-day first-valid-touch attribution,
  versioned policies (migration `003_tracking`).
- M4: forms, leads, lead lock, WhatsApp references, notifications (migration `004_leads`).
- M5: affiliate program: public page, registration, approval, portal, codes (migration `005_affiliates`).
- M6: payments, commissions, append-only ledger, payouts (migration `006_payments_commissions`).
- M7: analytics, campaigns, customers, outbound webhooks, pixels with consent (migration `007_analytics_integrations`).
- M8: site forms and referral capture moved to the Hub (migration `008_site_forms`).
- M9: acceptance tests, module documents, robots.txt AI crawler groups.

### Removed
- The legacy NX Partners program: pages, API and its nine tables (migration
  `009_retire_legacy_partners`), with 301 redirects from the old URLs. Owner approved.

## Website and blog

Changes to the static website and the blog before the Hub are recorded in the git history
and in [`docs/TODO.md`](docs/TODO.md).
