# NX Business Hub — Master Implementation Plan

Authoritative requirements: [`NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](NX_BUSINESS_HUB_MASTER_SPECIFICATION.md)
(Part I §01–§30 + Part II §31–§62, one project). Every requirement is tracked in
[`REQUIREMENTS_TRACEABILITY_MATRIX.md`](REQUIREMENTS_TRACEABILITY_MATRIX.md).
Starting point: [`CURRENT_SYSTEM_AUDIT.md`](CURRENT_SYSTEM_AUDIT.md).

Conflict rule (Spec header + §31): the vision and Part II win on architecture,
scope, business, affiliate and payments; Part I standards stay mandatory.

---

## 1. Target architecture (§31, §27, §53)

**Modular monolith** — one Node/Express + PostgreSQL application, evolved in
place from the existing `backend/` service (same stack, same Coolify resource
type, same Postgres container). It becomes the single backend for the public
landing pages, the admin dashboard, the affiliate portal, the tracking
endpoints, the REST API and the MCP server.

```
                       ┌───────────────── nx.sa (nginx, static site) ─────────────────┐
 visitor ─────────────▶│ /ar/*  /en/*           static pages (unchanged)              │
                       │ /{ar,en}/blog/*        → blog.nx.sa      (unchanged)          │
                       │ /landing* /go/* /affiliate* /admin* /t/* /api/hub/*            │
                       │                        → hub (backend/, proxied same-origin)  │
                       └──────────────────────────────────────────────────────────────┘
 No subdomains (owner decision D-14): everything lives under nx.sa paths.
 Claude / any MCP client ──▶ hub /mcp  (Bearer or path token, scoped, audited)

 hub (backend/src)
 ├─ core/        config, db (migrations, tx), http, auth (users, roles, permissions,
 │               sessions, API tokens), audit log, domain events (outbox + worker), settings
 ├─ modules/
 │   ├─ landing/      pages, revisions, components registry, renderer (SSR), hub page,
 │   │                lifecycle, preview, SEO/social, quality gate, categories
 │   ├─ campaigns/    campaigns, campaign↔page, campaign↔product, strategy
 │   ├─ catalog/      products & services (reuses legacy `products`)
 │   ├─ knowledge/    approved marketing knowledge base (MCP resources)
 │   ├─ tracking/     visitors, sessions, events, UTM, tracking links, short links, attribution
 │   ├─ forms/        form builder, submissions, conversion actions, WhatsApp refs
 │   ├─ crm/          leads, customers, contacts, opportunities, activities
 │   ├─ affiliates/   applications, profiles, codes, eligibility, referrals, portal API
 │   ├─ payments/     payment records, allocations, refunds, provider adapters (future)
 │   ├─ commissions/  rules, records, ledger, payouts
 │   ├─ notifications/templates, rules, deliveries (email + in-app)
 │   ├─ analytics/    unified funnel queries
 │   └─ webhooks/     outbound subscriptions, signed deliveries, inbound dedupe
 ├─ mcp/         MCP server (tools + resources + prompts) calling module services
 └─ web/         admin dashboard, affiliate portal, public affiliate page (server-rendered)
```

Rules that keep it one system (§20, §32): admin UI, affiliate portal, MCP and
REST all call the **same module service functions**; services enforce
permissions and business rules; no route or tool writes SQL of another module.

## 2. Architecture decisions (ADR log)

| ID | Decision | Why |
|---|---|---|
| D-01 | Evolve `backend/` into the Hub (modular monolith). Package renamed `nx-business-hub`; directory kept so the Coolify resource keeps working. | §20/§31: reuse auth, DB, services; no microservices. |
| D-02 | Canonical host = `SITE_URL` = `https://nx.sa` (apex, no www). **Confirmed by the owner 2026-12-11.** | Spec writes `www.nx.sa`, but the live site 301s www → apex; splitting hosts would hurt SEO (§14 duplicate prevention). |
| D-03 | Landing pages are **structured JSON in PostgreSQL** (page + ordered sections, each validated against a component schema) and **server-rendered on request** with an in-process cache purged on change. | §04: no rebuild/redeploy to create or publish; §06: no free HTML/CSS/JS; §14: crawlable SSR HTML. |
| D-04 | URLs: hub `/landing/` (Arabic chrome) and `/landing/en/` (English chrome); page `/landing/{slug}/`; each page has one language, translations linked by `translation_group` for hreflang. Reserved slugs: `en`, `ar`, `_preview`, `_a`, `page`, `category`, `sitemap.xml`. | §04 URL pattern is language-less; site is bilingual. |
| D-05 | Hub is proxied **same-origin** by the site nginx (like the blog). | First-party cookies for attribution (§41), no CORS, one canonical origin; tracking cookies never cached (§55). |
| D-06 | Versioned SQL migrations (`src/db/migrations/NNN_*.sql`, `schema_migrations` table, one transaction each). Legacy `schema.sql` stays as baseline `000`. Nothing legacy is dropped. | §33 safe migration, rollback. |
| D-07 | Money as `NUMERIC(14,2)` in SQL and integer minor units (halalas) in JS; rates as `NUMERIC(7,4)`. Never floats. | §49. |
| D-08 | Domain events via **transactional outbox** table + in-process worker (`FOR UPDATE SKIP LOCKED`, retries with backoff, idempotency keys). No message broker. | §53 cost efficiency. |
| D-09 | One identity table `users` with `roles` ↔ `permissions`; affiliates, admins, (future) customers are users with different roles. Legacy `partners` rows are migrated, not deleted. | §35, §58 future customer portal without duplicate accounts. |
| D-10 | MCP auth via hashed, scoped API tokens (`api_tokens`), each bound to a user; default scopes exclude publish and finance. | §22, §56: separate draft vs publish vs finance rights. |
| D-11 | No AI API at runtime. Quality gate splits programmatic checks (blocking) from AI editorial scores (submitted via MCP, recorded). | §27, §25, §62. |
| D-12 | No new heavy dependencies: in-house JSON-schema subset validator, server-rendered admin with vanilla JS, existing Express/pg. | §03. |
| D-14 | **Owner decision 2026-12-11 — one domain, paths only.** The Hub is the control panel and core of the live site `nx.sa`: admin panel at `nx.sa/admin` (all modules: landing pages, campaigns, leads, affiliates/marketers, commissions, payments, settings); landing hub at `nx.sa/landing` (cards: cover, title, short intro, link) and pages at `nx.sa/landing/{slug}`; affiliate program public page at `nx.sa/affiliate`; marketers and commissions are managed inside `/admin`. No `landing.nx.sa` or any other subdomain. | Owner's direction; also simpler SEO (one origin) and first-party cookies. Spec §04 `landing.nx.sa` redirects are therefore not built (RTM R-00-06/R-29-08 note the reason). |
| D-15 | **No real legacy affiliate data** (owner, 2026-12-11). The legacy NX Partners program has no real partners, referrals or balances, so M8 becomes a retirement of the old code/pages instead of a data migration. Dropping legacy tables or deleting old pages still waits for explicit owner approval at cut-over. | Owner's answer; removes migration risk. |
| D-16 | **Admin panel moves earlier.** Because `/admin` is the core of the project for the owner, an admin shell (login, roles, landing pages, hub, knowledge, media, audit) ships as milestone **M2b**, right after M2; each later module (M3–M6) ships with its own admin screens instead of waiting for M7. Old `/{ar,en}/affiliate/admin` pages are retired at cut-over. | Owner's priority; Spec §32 sections unchanged. |
| D-13 | Attribution policy stored as versioned rows; each referral stores the `policy_version` it was created under. | §42 no retroactive changes. |
| D-17 | **Payment gateway: Tap** (owner, 2026-12-12). Test and live keys entered in `/admin`, sealed at rest; test-mode charges never confirm a payment. | Owner's choice; see PAYMENT_GATEWAY_TAP.md. |
| D-18 | **Control panel design system** (owner, 2026-12-12): Tabler (RTL) and Tabler Icons vendored, font Tajawal, official Saudi riyal symbol after every amount, grouped sidebar, all settings under الإعدادات, KPI cards with breakdowns. | Owner's direction; no CDN (strict CSP `'self'`). |
| D-19 | **Operational values live in settings, not environment variables** (owner rule 3.1): email (Resend), storage (R2), payments (Tap), Claude, security policy. Environment variables remain a fallback. | Owner can manage everything from `/admin`; secrets sealed with AES-256-GCM. |
| D-20 | **Security baseline** (owner, 2026-12-12): per-account lockout, TOTP two-factor with recovery codes (enforceable by policy), idle session timeout, password policy, SVG screening, no-store API responses, dependency audit per release. TOTP is implemented with `node:crypto`; QR codes use the small `qrcode` package; R2 signing uses `aws4fetch`. | Essential controls for an internet-facing admin; documented in SECURITY_AND_PERMISSIONS.md. Two small dependencies are accepted as an exception to D-12. |
| D-21 | **Documentation**: a dedicated, English control-panel documentation set in `docs/admin/` (renamed from `docs/hub/` by D-22) (index `docs/admin/README.md`), repository-wide `README`, `CHANGELOG`, `CONTRIBUTING`, `SECURITY` at the root, references generated from code (`npm run docs`), and a `docs-sync` test. Docs change in the same PR as the code. | Owner instruction 6.3 to 6.5 (OWNER_DECISIONS.md). |
| D-23 | **Claude manages the platform through MCP** (owner, 2026-12-12): the default MCP identity (`ai_agent`) gets every non-financial permission, publishing included; finance stays read-only (no payment records, confirmations, refunds, commission rules, approvals or payouts). Users and tokens, knowledge approval and secret settings stay with people. `/affiliate` gets a draft → preview → publish flow with full per-section control. | Owner instructions 6.11 to 6.13. Users/tokens: a token able to grant roles could escalate itself. Knowledge approval: the human check behind "never invent claims". |
| D-22 | **One control panel for the whole site** (owner, 2026-12-12): the docs folder is `docs/admin`. `/admin` starts with landing pages and the affiliate program; once both are proven in production, the static site pages and the rest of nx.sa are brought under the same panel step by step. | Owner instructions 6.8 and 6.9. New modules keep content in the database and rendering in the backend so site pages can move in later without a rewrite. |

## 3. Unified data model (§57)

Logical entities → physical tables (prefix-free, one schema). Legacy tables
(`partners`, `clicks`, `conversions`, `ledger`, `payouts`, `links`, `leads`,
`products`, `settings`, `sessions`, `password_resets`) remain until cut-over.

- **Core:** `users`, `roles`, `permissions`, `role_permissions`, `user_roles`,
  `user_sessions`, `api_tokens`, `audit_logs`, `domain_events`, `settings` (reused),
  `products` (reused + extended: `kind` product|service).
- **Marketing:** `landing_pages`, `landing_page_revisions`, `landing_categories`,
  `campaigns`, `campaign_pages`, `campaign_products`, `media_assets`,
  `knowledge_entries`, `quality_reports`.
- **Tracking:** `visitors`, `visits` (sessions), `tracking_events`,
  `tracking_links`, `tracking_parameters`, `attribution_touchpoints`.
- **Sales:** `forms`, `form_submissions`, `leads`, `lead_activities`,
  `customers`, `customer_contacts`, `opportunities`, `conversion_events`,
  `interaction_refs` (WhatsApp/phone/email reference codes).
- **Affiliate:** `affiliate_profiles`, `affiliate_applications`, `affiliate_codes`,
  `affiliate_groups`, `affiliate_eligibility`, `attribution_policies`, `referrals`.
- **Payments:** `payment_records`, `payment_allocations`, `refund_records`.
- **Commissions:** `commission_rules`, `commission_records`, `commission_ledger`,
  `payout_records`.
- **Infrastructure:** `notification_templates`, `notification_rules`,
  `notifications` (in-app), `notification_deliveries`, `webhook_endpoints`,
  `webhook_deliveries`, `inbound_webhooks`, `integration_settings`.

Constraints: FKs everywhere, unique `(affiliate_codes.code)`, unique referral per
`(opportunity_id)`, unique commission per payment (`commission_records.payment_id`, M6),
unique `payment_records(provider, external_reference)`, unique
`domain_events(idempotency_key)`.

## 4. Business rules enforced in code (§42, §43, §47, §49, §50, §52, §59)

1. **90-day window, First Valid Affiliate Touch**: first valid touch creates an
   attribution (`active`, `expires_at = touched_at + policy.window_days`); while
   active, other affiliate touches are recorded as touchpoints only; repeat
   clicks never extend; expired → `expired`, a new valid touch may start a new one.
2. **Lead attribution lock**: a confirmed contact (form submission or manually
   confirmed WhatsApp/phone/email reference) inside the window creates a
   `referral` locked to the opportunity; expiry after lock does not remove it.
3. **Referral success** only when a payment record linked to the opportunity is
   `confirmed` + `verified`, non-zero, net eligible amount > 0 (or ≥ policy minimum).
4. **Commission** only from an approved rule (priority: affiliate+product >
   affiliate > campaign > product/service > program default; no default rate is
   seeded). Base = net paid (excl. VAT and refunds). Rule snapshot stored.
   One commission per allocation; replays are idempotent.
5. **Refunds** create reversal/adjustment ledger entries, never deletes.
6. **Balances** are sums of `commission_ledger` by bucket; no editable balance.
7. **Affiliates cannot** see other affiliates, customer PII, change statuses,
   record payments, approve commissions, edit rules or balances (API-level checks).
8. **MCP finance** is read-only by default; drafts only; confirmations need a
   human with `finance.*` permission.

## 5. Permissions (§22, §35, §52, §56)

Roles: `super_admin`, `marketing_manager`, `marketing_editor`, `sales_agent`,
`finance_manager`, `finance_viewer`, `affiliate`, `ai_agent` (MCP default),
(future) `customer`. Permissions are `module.action` strings, e.g.
`landing.read`, `landing.write`, `landing.publish`, `leads.read`, `leads.write`,
`affiliates.manage`, `payments.record`, `payments.confirm`, `commissions.approve`,
`commissions.pay`, `settings.manage`, `users.manage`, `audit.read`. Full matrix
in `SECURITY_AND_PERMISSIONS.md`.

## 6. Interfaces

- **Public:** `/landing/`, `/landing/en/`, `/landing/{slug}/`,
  `/landing/sitemap.xml`, `/landing/_preview/{token}/`, `/go/{code}`,
  `/affiliate/` (+ `register`, `login`, `dashboard`), `/t/*` tracking beacons,
  `/api/hub/forms/{id}/submit`.
- **Admin REST:** `/api/hub/admin/{module}/...` (session + permission).
- **Affiliate REST:** `/api/hub/affiliate/...` (session, own data only).
- **Machine:** `/mcp` (Streamable HTTP, JSON-RPC 2.0), `/api/hub/webhooks/inbound/{provider}`.
- Contracts documented per module in `docs/admin/*` and served as MCP resources.

## 7. Delivery milestones (all inside Spec Phase 1 unless marked)

| # | Milestone | Content | Exit criteria |
|---|---|---|---|
| M0 | Discovery & governance | Audit, this plan, RTM, spec in repo, `CLAUDE.md` | Docs merged |
| M1 | Platform foundation | migrations runner, users/roles/permissions, sessions, API tokens, audit logs, domain events outbox + worker, settings, MCP server core (tools/resources/prompts) | unit + DB tests green |
| M2 | Landing engine | component registry (core library + variants), renderer, hub page, lifecycle (draft/scheduled/published/archived/expired), revisions/rollback/duplicate, signed preview, SEO + JSON-LD + sitemap + robots, social metadata, quality gate, knowledge base, MCP landing tools, standards docs (§26) | §29 scenarios for pages pass on staging |
| M2b | Admin panel core at `/admin` (D-16) — **delivered 2026-12-12** | server-rendered admin (vanilla JS, D-12): login, users & roles, landing pages list + section/content/design editor with live preview, publish/schedule/rollback, hub & categories, knowledge approvals, media, API/MCP tokens, audit log; nginx proxy plan for `/admin`, `/landing`, `/affiliate`, `/mcp` | admin scenarios S61-I2 + S29 via UI |
| M3 | Tracking engine — **delivered 2026-12-12** | visitors/visits/events, UTM + click IDs + custom allowlist, tracking links, `/go` short links, open-redirect guard, bot filter, attribution engine (90 d), admin screens for links | §61 Attribution scenarios pass |
| M4 | Forms, leads, CRM base — **delivered 2026-12-12** | form builder, submissions, conversion actions, WhatsApp refs, leads inbox, customers, opportunities, notifications engine (email + in-app). Outbound webhooks moved to M7 (integrations) with the rest of R-18-01 sync; leads live in `hub_leads` because the legacy `leads` table stays until M8 | §61 Lead Conversion pass (L4 affiliate view in M5) |
| M5 | Affiliate program — **delivered 2026-12-12** | public page, registration/verification/approval, codes, portal (overview, marketing library, self-service short links, referrals, analytics, settings), eligibility settings. Portal commissions tab, per-page commission info, and eligible affiliates/groups per page move to M6 with commission rules (same screen and data). Old static /ar/affiliate pages stay until M8 | §61 Affiliate Registration + Landing Integration pass |
| M6 | Payments & commissions — **delivered 2026-12-12** | payment records, confirmation workflow, successful referral logic, commission rules, ledger, manual payouts, refunds, signed provider webhook, per-page affiliate audience + groups, portal commissions. Simplification: no `payment_allocations` table; a payment links to one opportunity and earns at most one commission (unique `commission_records.payment_id`), which gives the same no-double-commission guarantee. Split payments across deals are recorded as separate payments | §61 Payment & Commission pass |
| M7 | Admin dashboard completion & analytics — **delivered 2026-12-12** | all 19 sections (§32), landing tabs, live preview editor, unified analytics (§54), extended MCP tools (§56). Also: campaigns + customers screens, outbound signed webhooks (§53), consent-gated marketing pixels (§19), MCP argument type/pattern checks | §61 Integration & Security pass |
| M8 | Legacy retirement & cut-over (D-15) — **delivered 2026-12-12**: site forms + ?ref= capture moved to the Hub, links moved to /affiliate, old pages/API/code deleted and migration 009 drops the 9 legacy tables (owner approval), 301 map ready | backup, confirm the legacy tables hold no real data, redirect old portal URLs to the new routes, retire old affiliate pages/code (with approval) | reconciliation report signed off |
| M9 — **delivered 2026-12-12** (FINAL_REPORT.md) | Staging acceptance & report | full §29 + §61 runs on staging, final report (§62 list) | owner approval for production |
| P2 | Spec Phase 2 | A/B testing, advanced analytics, Zoho CRM sync, conversion APIs, ROI calculators, advanced interactive components, AI-assisted optimization | after Phase 1 stable |

Each milestone ships as its own PR to `main` (never auto-merged), with the RTM
statuses updated in the same PR.

## 8. Environments & authorisations needed

- **Pre-production check (no subdomain, D-14):** the Hub runs as its own Coolify
  resource (hub + Postgres). Before nginx routes `/admin`, `/landing`, `/affiliate`
  to it, it is tested on its private Coolify-generated URL. The switch of nginx
  routes is the production step that needs approval. Tests also run on a local
  PostgreSQL 16 in CI/sandbox.
- **Production actions that need explicit approval:** nginx proxy changes,
  running the Hub migrations on the production database, retiring legacy tables,
  retiring old affiliate pages, any real money operation.
- **Business inputs needed:** commission rates and payout policy (none are
  invented), affiliate terms text approval, WhatsApp business number, approved
  knowledge base facts (pricing, claims, testimonials).

## 9. Testing strategy (§29, §61)

- `node --test` suites against a real PostgreSQL (no mocks for business logic):
  unit (validators, renderer, money), service (rules), HTTP (routes, permissions),
  MCP (JSON-RPC end to end).
- Acceptance scripts mirroring every §29 and §61 scenario, IDs linked in the RTM.
- Non-regression: existing site and blog untouched; nginx config tested with `nginx -t`.
