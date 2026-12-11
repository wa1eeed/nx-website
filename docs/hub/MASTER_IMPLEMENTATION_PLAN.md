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
 landing.nx.sa, www.landing.nx.sa ── 301 (path + query kept) ──▶ https://nx.sa/landing/...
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
| D-02 | Canonical host = `SITE_URL` (default `https://nx.sa`, the site's current canonical apex). Pending owner confirmation; switching to `www` is one env var plus an nginx change. | Spec writes `www.nx.sa`, but the live site 301s www → apex; splitting hosts would hurt SEO (§14 duplicate prevention). |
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
| D-13 | Attribution policy stored as versioned rows; each referral stores the `policy_version` it was created under. | §42 no retroactive changes. |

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
`(opportunity_id)`, unique commission per `(payment_allocation_id, rule_id)`,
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
- Contracts documented per module in `docs/hub/*` and served as MCP resources.

## 7. Delivery milestones (all inside Spec Phase 1 unless marked)

| # | Milestone | Content | Exit criteria |
|---|---|---|---|
| M0 | Discovery & governance | Audit, this plan, RTM, spec in repo, `CLAUDE.md` | Docs merged |
| M1 | Platform foundation | migrations runner, users/roles/permissions, sessions, API tokens, audit logs, domain events outbox + worker, settings, MCP server core (tools/resources/prompts) | unit + DB tests green |
| M2 | Landing engine | component registry (core library + variants), renderer, hub page, lifecycle (draft/scheduled/published/archived/expired), revisions/rollback/duplicate, signed preview, SEO + JSON-LD + sitemap + robots, social metadata, quality gate, knowledge base, MCP landing tools, standards docs (§26) | §29 scenarios for pages pass on staging |
| M3 | Tracking engine | visitors/visits/events, UTM + click IDs + custom allowlist, tracking links, `/go` short links, open-redirect guard, bot filter, attribution engine (90 d), nginx proxy + `landing.nx.sa` redirects | §61 Attribution scenarios pass |
| M4 | Forms, leads, CRM base | form builder, submissions, conversion actions, WhatsApp refs, leads inbox, customers, opportunities, notifications engine (email + in-app), outbound webhooks | §61 Lead Conversion pass |
| M5 | Affiliate program | public page, registration/verification/approval, codes, portal (overview, marketing library, referrals, commissions, analytics, settings), eligibility settings | §61 Affiliate Registration + Landing Integration pass |
| M6 | Payments & commissions | payment records, confirmation workflow, successful referral logic, commission rules, ledger, manual payouts, refunds | §61 Payment & Commission pass |
| M7 | Admin dashboard completion & analytics | all 19 sections (§32), landing tabs, live preview editor, unified analytics (§54), extended MCP tools (§56) | §61 Integration & Security pass |
| M8 | Legacy migration & cut-over | backup, migrate, reconcile, redirect old portal URLs, retire old pages (with approval) | reconciliation report signed off |
| M9 | Staging acceptance & report | full §29 + §61 runs on staging, final report (§62 list) | owner approval for production |
| P2 | Spec Phase 2 | A/B testing, advanced analytics, Zoho CRM sync, conversion APIs, ROI calculators, advanced interactive components, AI-assisted optimization | after Phase 1 stable |

Each milestone ships as its own PR to `main` (never auto-merged), with the RTM
statuses updated in the same PR.

## 8. Environments & authorisations needed

- **Staging:** a second Coolify resource (compose: hub + Postgres) on e.g.
  `staging-hub.nx.sa`, plus a staging copy of the static site. Needs the owner
  to create it (DNS + Coolify). Until then tests run on a local PostgreSQL 16 in CI/sandbox.
- **Production actions that need explicit approval:** nginx proxy changes,
  DNS for `landing.nx.sa`/`www.landing.nx.sa`, running the legacy migration,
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
