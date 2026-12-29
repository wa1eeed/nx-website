# Feature register — 2026-12-18/19 platform programme

This register is the single index of everything added or changed on 2026-12-18 and
2026-12-19, written for whoever continues the platform next: Claude, فارس (Muse),
another AI assistant, or a human programmer. Each row names the owner decision, the
dashboard surface, the code, and the migration, so a change can be traced without
reading the whole history. The binding detail lives in the linked module documents
and in [OWNER_DECISIONS.md](OWNER_DECISIONS.md); this file does not override them.

All documentation in this repository is written in professional technical English.
Arabic appears only as an exact quotation of dashboard text, with an English gloss.

## How to use this register

- Before changing a feature below, read its module document and owner decision.
- Do not reintroduce a removed behaviour (for example Zoho sync, Claude-only
  executor wording, or a single-language landing publish) without a new owner
  decision recorded in [OWNER_DECISIONS.md](OWNER_DECISIONS.md).
- Migrations are append-only and run automatically on Hub boot. Never edit an
  applied migration.
- Deploy order and manual steps are in [DEPLOY_HUB.md](DEPLOY_HUB.md) and
  [../DEPLOY.md](../DEPLOY.md). The Hub, the static site, and the blog are three
  separate Coolify applications; a change may need one, two, or all three.

## Register

| # | Feature | Owner | Dashboard surface | Code | Migration |
|---|---|---|---|---|---|
| 1 | Multi-assistant MCP connections: add a connection for any assistant type (Muse, Claude, ChatGPT, custom), permission bundles, optional expiry, per-assistant rotation and revocation, Bearer auth at `POST /mcp` | 6.79 | Settings → AI and connections → MCP connections | `backend/src/core/users.js`, `core/actor.js`, `modules/content/connections.js`, `admin/public/admin.js` | 030 |
| 2 | Blog connector keys per assistant, Claude row first and untouched, sealed value with password-confirmed reveal/replace | 6.80 | Settings → AI and connections → Blog and social media | `modules/content/connections.js`, `blog/src/server.js` | 031, 032, 033 |
| 3 | Pinned scheduled-work executor, run-now confirmation naming the executor, per-request executor choice, assigned runs claimable only by the assignee | 6.81 | Executor card; blog/social/landing create buttons | `modules/content/{service,engine,commands}.js` | 034 |
| 4 | Generic multi-assistant wording across the Hub; Claude named only where genuinely Claude-specific | 6.81 note | Whole panel | `admin/public/admin.js` | — |
| 5 | Collapsed "How does this section work?" explanations on blog, article sharing, social, and content calendar pages | 6.81 note | Content pages | `admin/public/admin.js`, `admin.css` | — |
| 6 | Generic per-assistant instant start: trigger link plus sealed secret per connection, legacy Claude link as fallback, SSRF guard | 6.82 | Settings → AI and connections → Instant start | `modules/content/connections.js` | 035 |
| 7 | Executor credit guard: cheap `get_executor_status` pre-check, explicit non-executor refusal | 6.88 | Executor card warning | `mcp/tools.js`, `modules/content/engine.js` | — |
| 8 | Professional executor switching: pass registry, standby protocol, platform STOP/START orders with acknowledgment | 6.89 | Settings → AI and connections → Executor and passes | `modules/content/{connections,engine}.js` | 040 |
| 9 | Content streams: blog daily, article sharing twice daily, social nightly, all executor-claimed; social topic plan like the blog plan | 6.77, 6.87 | Content → Blog / Social / Calendar | `modules/content/*` | 027, 028 |
| 10 | Buffer media assets imported and backfilled (14-day window) so post images/videos show in the Hub | — | Content → Social, Calendar | `modules/content/connections.js` | — |
| 11 | Landing conversion measurement per page with request source capture (UTM, referrer) | 6.83 | Marketing → Landing page performance | `modules/analytics/*`, `modules/requests/service.js` | 036 |
| 12 | Request follow-up reminder after one business day, age filter, overdue badge | 6.86 | Requests list | `modules/requests/service.js` | 037 |
| 13 | Health monitoring: database-aware `GET /api/health`, platform status page, failure notices | 6.84 | Platform status | `modules/health/*`, site nginx | — |
| 14 | Daily database backup to a private R2 bucket, retention, verification, restore runbook | 6.85 | Platform status → Backup card | `modules/backup/*`, `backend/Dockerfile` | 039 |
| 15 | CI: full test suite with PostgreSQL on push and pull requests | — | GitHub Actions | `.github/workflows/test.yml` | — |
| 16 | CRM lifecycle: request → lead → customer, dedupe, merge, follow-up dates, soft delete with trash/restore | 6.90 | Requests, Leads, Customers | `modules/{requests,leads,customers}/*` | 041 |
| 17 | Zoho removed end to end (Hub copy, site Web-to-Lead, SalesIQ, PageSense, Desk, tokens, docs) | 6.90 | — | site HTML/JS, `modules/requests/*` | 041 |
| 18 | Leads become in-platform CRM: pipeline board, manual leads, detail page, notes, events, reminders, metrics | 6.91 | Lead management (`#/leads`) | `modules/leads/service.js`, `admin.js` | 042 |
| 19 | Featured offers control (toggle, rank, filter) and same-size carousel on `/landing` | 6.92 | Landing pages list; public `/landing` | `modules/landing/{public,render,service}.js` | — |
| 20 | Arabic/English pair enforcement for landing pages and blog articles | 6.92 | Landing pages list; blog submit | `modules/landing/service.js`, `modules/content/service.js` | — |
| 21 | Due Diligence readiness landing page published (NX Scale offer) | — | `/landing/due-diligence-readiness/` | landing document in database, media on R2 | — |
| 22 | Lead detail professional redesign (header primary actions, work in main column, information in side column) and reversible lead archive with automatic reactivation on a new request | 6.93 | Lead detail (`#/leads/:id`), leads list archived chip | `modules/leads/service.js`, `admin.js`, `admin.css`, `mcp/tools.js` | 043 |
| 23 | Next-step vs reminders card clarity (commitment to the lead vs personal alarms) and lead email reply routing with customer-page correspondence | 6.94 | Lead detail cards and messages tab, customer page correspondence, notifications | `modules/requests/service.js`, `modules/notifications/service.js`, `admin.js`, `admin.css` | 044 |
| 24 | Executor scope clarity: shared includes/excludes block in summary and management cards; executor runs scheduled content work only, never platform control | 6.97 | Settings → AI and connections → Blog and social media; MCP connections | `admin/public/admin.js`, `admin.css` | — |
| 25 | Unified UTM attribution: server-side tagging of every system-generated link (social posts, article shares, blog share buttons) under one source/medium/campaign convention | 6.98 | Analytics UTM tree; landing-page performance sources | `modules/tracking/utm.js`, `modules/content/{service,engine}.js`, `blog/src/templates.js` | — |
| 26 | R2 media lifecycle: only displayed/approved files stay in R2; unreferenced trials marked orphaned after landing update/publish, audited deletion, manual owner-confirmed or scheduled (6.100), with grace period | 6.99 | Media library displayed/orphan tabs with usage tags (`#/media`, orphans settings.manage); scheduled orphan deletion after 30 days with 7-day owner notice and keep exemption (6.100) | `modules/media/lifecycle.js`, `modules/media/storage.js`, `admin.js` | 045, 046 |
| 27 | Interactive code `simulation` landing component (scene state machine, stage rail, typed fields, check rows, count-up metrics, streamed log, toast; RTL, mobile, reduced-motion, readable without JS); partner landing sections as realistic Saudi simulations instead of section videos | 6.101 | Landing pages (`technology-partner` ar/en) | `modules/landing/components/motion.js`, `modules/landing/assets/{page.css,landing.js}` | — |
| 28 | Hero film play circle: click expands the stage slightly and plays from the start with sound and native controls, close/Esc/end returns to the muted loop; smaller AI orb (orb removed in 6.104) | 6.102 | Landing cinematic/video heroes | `modules/landing/components/{shared,library}.js`, `modules/landing/assets/{page.css,landing.js}` | — |
| 29 | Landing asset version is a boot-time content hash of the CSS/JS (no manual bump, no stale-cache unstyled sections); simulation framing and scroll margin under the fixed header | 6.103 | All landing pages | `modules/landing/render.js`, `modules/landing/assets/page.css` | — |
| 30 | Partner hero integrated-ecosystem message (deeper than a website or AI coding alone), red YouTube-like play badge on the frame's right, AI orb/agent avatar removed entirely | 6.104 | `technology-partner` ar/en; hero films | `modules/landing/components/{shared,library}.js`, `modules/landing/assets/{page.css,landing.js}` | — |
| 31 | Marketer dashboard matching the admin style: grouped sidebar, offers with tracked links, wallet with commission states and withdrawal requests reserving payable commissions, sealed masked IBAN (mod-97), payout holds; admin statements, withdrawal approve/reject/pay, net platform revenue | 6.105 | `/affiliate/dashboard`; admin payouts and withdrawals | `modules/affiliates/*`, `modules/finance/service.js`, `admin/public/admin.js` | 047 |
| 32 | Creative affiliate program page: contextual header register/login pills on affiliate pages only (signed-in marketer sees one dashboard button), animated wallet journey section with live minimum withdrawal | 6.106 | `/affiliate/` ar/en | `core/site-shell.js`, `modules/affiliates/page.js`, `modules/landing/assets/page.css` | — |
| 33 | Affiliate terms v2: 90-day attribution, commission on collected amounts, prohibited promotion (incl. self-referral), wallet threshold/hold/reversal, taxes, termination, Saudi law and Riyadh courts; structured terms page, acceptance at registration (drafting, legal review advised) | 6.107 | `/affiliate/terms/` ar/en; registration | `modules/affiliates/page.js`, `modules/landing/assets/page.css` | 048 |
| 34 | Marketer registration and sign-in redesign: split-screen auth with animated referral-to-wallet simulation, password strength/visibility, validation states, terms acceptance cards; auth flow and security unchanged | 6.108 | `/affiliate/register`, login, forgot/reset/verify | `modules/affiliates/public.js`, `modules/affiliates/assets/*` | — |
| 35 | Offline-deal invoicing: deal value, invoice linked to customer/opportunity/lead, append-only accounting entries, instalments each crediting commission on the collected net, refund/void reversal; signed idempotent payment-event intake for future paid pages; admin sidebar scroll preserved; compact affiliate header pills | 6.109 | Admin finance/invoices, customer page, marketer wallet | `modules/finance/{service,webhooks}.js`, `admin/public/admin.js`, `core/site-shell.js` | 049 |
| 36 | Affiliate terms compact legal heading scale (page title and clause headings no longer hero-sized) | 6.110 | `/affiliate/terms/` ar/en | `modules/affiliates/page.js`, `modules/landing/assets/page.css` | — |
| 37 | Affiliate terms page in the creative legal design of the site legal pages: dark dotted hero with version/date meta, sticky numbered contents rail, summary card (`lpx-term-sum`), numbered clause cards, related documents, print and reduced-motion | 6.111 | `/affiliate/terms/` ar/en | `modules/affiliates/page.js`, `modules/landing/assets/page.css` | — |
| 38 | Marketer offers overhaul: compact offer cards, offer detail with instructions, tracked/short links, editable ready targeting texts and materials auto-generated from new landing pages (explicit kit wins); offers language toggle added here, removed in 6.122 | 6.112 | Marketer portal offers | `modules/affiliates/{service,public}.js`, `modules/affiliates/assets/*` | — |
| 39 | Marketer account page and electronic contract: registered personal/bank details, designed contract with print/PDF, sign flow with sealed ID snapshot and audit; admin terms editor publishing new versions, signed snapshots kept | 6.113 | Marketer portal account; admin terms editor | `modules/affiliates/{service,public}.js`, `modules/affiliates/assets/*`, `admin/public/admin.js` | 050 |
| 40 | Offer detail product-page redesign and strict offer language filter (language-filtered cards re-rendered, never hidden-toggled; per-language counts) | 6.114 | Marketer portal offer detail | `modules/affiliates/service.js`, `modules/affiliates/assets/*` | — |
| 41 | Targeting texts as five channel tabs (WhatsApp, X/Twitter, TikTok+Snap, Instagram, other) with offer-suited generated content; compact elegant offer hero | 6.115 | Marketer portal offer detail | `modules/affiliates/service.js`, `modules/affiliates/assets/*` | — |
| 42 | Offer texts/materials and contract discoverability: detail section jump chips, always-rendered cards with honest empty notes, account contract banner, content-fingerprint asset version | 6.116 | Marketer portal offer detail and account | `modules/affiliates/public.js`, `modules/affiliates/assets/*` | — |
| 43 | Portal sections hidden by site CSS class collision (`.aff-panel`/`.aff-msg`) fixed: portal CSS outranks collisions, regression test | 6.117 | Marketer portal | `modules/affiliates/assets/affiliate.css` | — |
| 44 | Affiliate page available-offers carousel (up to nine newest open offers in the page language, image cards) with browse-all-offers button | 6.118 | `/affiliate/` ar/en | `modules/affiliates/page.js`, `modules/landing/assets/page.css` | — |
| 45 | Affiliate agreement refinement: 10-character ID shown in full as entered, animated signing success state with PDF download, operative NX-first-party agreement with automatic date, admin-editable contract text as a versioned bundle, signed contracts immutable | 6.119 | Marketer portal contract; admin terms/agreement editor | `modules/affiliates/contract-template.js`, `modules/affiliates/service.js`, `modules/affiliates/assets/*`, `admin/public/admin.js` | 051 |
| 46 | Affiliate wallet section contrast and heading scale: dark navy stage, high-contrast flow/state text | 6.120 | `/affiliate/` wallet section | `modules/affiliates/page.js`, `modules/landing/assets/page.css` | — |
| 47 | Marketer account tabs (personal, bank, contract, security) with red missing-data count badges from one completeness source, progress card, deep links; overview banner while the contract is unsigned | 6.121 | Marketer portal account and overview | `modules/affiliates/assets/*` | — |
| 48 | Affiliate registration admin email in the branded team-notice template (marketer details, review link, configurable recipients, `MAIL_ADMIN` fallback) and hardened marketer password recovery/change (branded reset email, `RESET_TOKEN_MINUTES`, hashed single-use tokens, per-account throttle, no enumeration, session invalidation, audit); header-only language switch converting portal + offers together (no offers toggle/version button, pair-map deep links) | 6.122 | Settings → notifications; `/affiliate/forgot`, `/affiliate/reset`, portal security tab | `modules/notifications/service.js`, `modules/affiliates/{service,public}.js`, `services/mailer.js`, `admin/public/admin.js` | 052 |
| 49 | Resend all-events completeness: delayed/suppressed/scheduled (and delivered/failed) in email overview KPIs, message filters and campaign stats with KPI-equals-filter semantics; replies count lead-only replies too; recent-events API/settings table enriched with honest source label (unmatched is not assumed a team notice), lead/request/message/campaign links, click link and bounce/failure reason; first delivered/opened/clicked once on the lead timeline; scheduled delivery chip | 6.123 | Email center (`#/emails`, campaign page), settings → البريد recent events, lead timeline, customer correspondence chips | `modules/email/service.js`, `modules/requests/service.js`, `admin/public/admin.js`, `admin.css` | — |
| 50 | Partners & finance admin design sweep: shared hero/KPI/funnel/stacked-distribution/timeline design layer across marketers, marketer detail, referrals, program, invoices/ledger, payments, commissions and payouts, with per-marketer conversion and instant referral filtering | 6.124 | Admin شركاء التسويق + المالية sections | `admin/public/admin.js`, `admin.css` | — |
| 51 | Customer + marketer smoke journeys and review-gate fixes: connected end-to-end suite; under-review referrals gate success/commission/approval; phone self-referral detection; short links drop attribution when the marketer is not active; IBAN frozen while not active; closure email | 6.125 | Affiliate portal, `/go` links, finance commissions | `test/hub-journeys-smoke.test.js`, `modules/finance/service.js`, `modules/leads/service.js`, `modules/tracking/public.js`, `modules/affiliates/service.js` | — |
| 52 | Smoke-gap fixes: attribution release on suspend/close + locked-window expiry, admin settlement path for closed marketers, referral review matrix, `awaiting_payment` wired / `adjusted` ledger-only, form `?ref=` attribution under review, `_page` binding, spam release, submit idempotency, dedupe concurrency + identity-split guard + last-contact window, merge moves correspondence/reminders, invoice value/VAT journal/commission mirroring, Resend race replay + inbound retry + sender check, per-address opt-out, delete/archive money guards, restore duplication guard | 6.126 | Affiliate attribution/portal money, forms/requests, leads/customers, invoices/journal, email center | `test/hub-smoke-gaps.test.js`, `modules/{tracking,affiliates,leads,finance,requests,email,customers}/service.js` | 053 |
| 53 | Admin UX layer (Phase 2): cmdk-style Ctrl/Cmd+K command palette over permission-allowed pages/settings/actions with Arabic-normalised search and RTL keyboard navigation; Sonner-style stacked toasts augmenting page notices; generic opt-in sortable/filterable tables on key admin lists (loaded rows only, server filters/pagination preserved); Recharts-style SVG donuts added below the overview charts and on analytics without changing the liked overview/blog/calendar/creative layouts; Phase 1 UI surfacing — spam release button, admin create-withdrawal for a closed marketer (reason required, approval/payment separate), Arabic money-guard 409 messaging with server detail kept, `awaiting_payment` referral chip/label/explanation | 6.127 | Whole admin panel; requests list, marketer detail, referrals | `admin/public/admin.js`, `admin.css`, `index.html` (v40/v34), `test/admin-dom.test.js` | — |

| 54 | Affectui-inspired admin layer: Decision Inbox on the overview (instruction proposals, pending marketers, withdrawals, referral reviews; quick approve/reject on existing endpoints/permissions only, referral review via its existing dialog); expandable Tool Call Cards for audit events and latest MCP assistant actions with channel filter chips; email draft review/edit with preview panel before the existing send; dismissible change summary since last visit (per-user localStorage baseline, overview counts); reusable empty states and filter chips applied without changing server filters; liked overview/blog/calendar/creative layouts preserved additively | 6.128 | Overview, audit, MCP connections, email center, marketers, referrals, payouts | `admin/public/admin.js`, `admin.css`, `index.html` (v41/v35), `test/admin-static.test.js`, `test/admin-dom.test.js` | — |
| 55 | Bold admin redesign scoped by route (overview, sales CRM, marketing landing/offers, partners, finance, system settings/MCP): dark gradient hero head with section chip, per-section accent hues, glowing sidebar, glass topbar, gradient KPI stage, dark-header tables, pill tabs; content section (blog/social/calendar/site/media) excluded and unchanged; presentation only, no API/permission change | 6.129 | Overview, sales, marketing, partners, finance, system | `admin/public/admin.js`, `admin.css`, `index.html` (v42/v36), `test/admin-static.test.js`, `test/admin-dom.test.js` | — |

| 56 | Bold media library (own magenta/violet section in the route-scoped stage: dark hero, gallery hover lift, thumbnail zoom/overlay, styled orphan rows) and redesigned overview latest-leads/latest-pages cards as rich linked rows under dark gradient headers with icon tile and count chip; rest of content section unchanged; overview payload adds only already-permitted fields; whole marketer portal bold stage (per-section accents, offers/detail, links, referrals, wallet, account/contract, auth; language switch and print contract preserved) | 6.131 | Media library, overview, marketer portal | `admin/public/admin.js`, `admin.css`, `index.html` (v43/v38), `core/routes/admin.js`, `test/admin-static.test.js`, `test/admin-dom.test.js` | — |

| 57 | Landing component polish: lighter readable hero flow stage, wrapping live-event pill, larger hero price line, per-page `affiliate.hide_banner` toggle for the template partner band after the lead form (admin conversion tab + MCP, applies on save, affiliate offer/attribution unaffected), straight uncropped dashboard-tour screenshots, balanced priced-offer card, 112px anchor offset with instant reveal on jump, eyebrow contrast ≥4.5:1 | 6.177 | Landing pages (public), landing editor conversion tab | `modules/landing/{doc,render}.js`, `modules/landing/assets/{page.css,landing.js}`, `admin/public/admin.js`, `mcp/tools.js`, `test/hub-components.test.js` | — |
| 58 | Mail sending resilience and visible failures: Resend error body parsed, classified (domain_not_verified/invalid_key/network) and stored as the real reason instead of a bare status; plain-Arabic send failures; one safe retry with the server key when the settings key is rejected for an unverified sender domain (never on network failure); busy send button with inline error beside the compose form, toast and draft kept on request page, email center and settings test; Settings → البريد Arabic domain-verification remedies; permanent 4xx stops notification-email outbox retries and fails a campaign's queued rest at once | 6.180 | Request page compose, email center (`#/emails/new`, lead-page «مراسلة بالبريد»), Settings → البريد الإلكتروني, notification email, campaigns | `services/mailer.js`, `modules/{requests,email,notifications}/service.js`, `core/mail-settings.js`, `admin/public/admin.js`, `index.html` (v66) | — |

## Executor protocol (summary)

Full detail: [CONTENT_ENGINE.md](CONTENT_ENGINE.md) and
[MCP_SERVER.md](MCP_SERVER.md).

1. Scope: the executor runs scheduled content work only (blog, sharing, social,
   create-now requests incl. landing pages). It grants no platform control;
   each assistant's powers are its MCP connection permission bundle.
2. One pinned executor for scheduled work; a create/run-now request may choose a
   different eligible assistant for that request only.
3. Every assistant registers its pass once (`register_executor_pass`) and calls
   `get_executor_status` first at every pass.
4. Mode `active` claims work. Mode `standby` stops immediately and checks again
   only at the standby times (06:00 and 18:00 Asia/Riyadh by default).
5. A platform order overrides the mode: STOP disables the assistant's own
   scheduled pass task until START; START re-enables its usual stored schedule.
   Changing the pinned executor issues STOP to the previous assistant and START
   to the new one, audited as `executor.change`.
6. Instant start is per connection: any provider that accepts an external
   trigger can be linked; providers without one use the scheduled pass. The Hub
   cannot start or stop a task inside another provider's account; an order is
   delivered at the assistant's next check-in, or immediately through its
   trigger link, and the assistant itself acts on it.

## CRM lifecycle (summary)

Full detail: [LEAD_MANAGEMENT.md](LEAD_MANAGEMENT.md).

- A **request** is one form submission. A **lead** is the person or company
  behind one or more requests, deduplicated by phone/email into the open lead.
  A **customer** exists only after a lead is converted, which also creates an
  opportunity. Spam never creates a lead.
- Pipeline stages: new, contacted, qualified, proposal, negotiation, won (the
  conversion), lost (reason required), plus unqualified and spam.
- Deletion is soft everywhere: reason required, `settings.manage` only, audited,
  trash with restore, excluded from lists and statistics. Customer deletion is
  blocked by open opportunities or live payments. There is no hard delete.
- Archive (6.93) is the reversible default for dead or paused leads:
  `leads.write` with a reason, excluded from operational lists, board, metrics
  and reminders, history kept, and a new request reactivates the record
  automatically. Delete remains owner-only for erroneous, spam or test records.
- Zoho is removed. Historical Zoho copies stay in Zoho untouched; nothing syncs.
  New-request notification is by email, recipients editable in Settings → Email.

## Landing rules (summary)

- Featured offers are controlled per page (toggle and rank) in the landing-pages
  list; the public featured section is a same-size-card carousel, maximum six.
- Every landing page ships as an Arabic/English pair. First publish or schedule
  without the other-language pair is refused (`422 pair_missing`) unless the
  owner records an override reason in the audit log. A draft pair unblocks
  publishing. Legacy published pages without a pair republish with a warning and
  carry a missing-pair badge with a create-pair-draft action.
- Blog article submission in one language only is rejected, naming the missing
  language.
- The template partner-program band after the lead form can be hidden per page
  with `affiliate.hide_banner` (owner 6.177) without disabling the affiliate
  offer; absent/false keeps the band.

## Operations (summary)

- Health: [HEALTH_MONITORING.md](HEALTH_MONITORING.md). Backup and restore:
  [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Security model:
  [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md).
- Development workflow, test commands, and documentation duties:
  [DEVELOPMENT.md](DEVELOPMENT.md).

## Known limitations and manual steps

- The CI workflow file exists in the repository but could not be pushed through
  the GitHub App integration (workflow permission); add it manually in GitHub if
  it is missing on `main`.
- Two deleted Zoho files may still exist on `main` as unreferenced leftovers
  (`assets/js/nx-zoho.js`, `diag-zoho.html`) because the snapshot push tool cannot
  delete files. They are not loaded by any page; delete them in GitHub.
- Manual owner steps still open are listed in
  [OWNER_DECISIONS.md](OWNER_DECISIONS.md) section 7: private R2 backup bucket and
  first manual backup, Coolify healthcheck and external monitor, executor
  pass-task protocol update in each assistant account, instruction-proposal
  approvals, landing-guide pair-rule text, and the two missing English landing
  pairs (`due-diligence-readiness`, `smart-business-website`).
- Migration numbering skips 038 (037 then 039). The gap is harmless: the
  migrator keys by filename and tolerates gaps; nothing references 038.
- An executor order is acknowledged when delivered. If the assistant session
  dies before acting on it, its task stays as it was until the next switch.
