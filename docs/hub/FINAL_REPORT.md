# NX Business Hub — Final report (Phase 1, M0–M9)

Branch `claude/project-thread-kbhxcd`, PR #2 → `main`. As of 2026-12-12 nothing is merged or deployed, and no data has been deleted.
Tests: **66/66 pass**. They are end-to-end tests against a real PostgreSQL 16, in 10 files under `backend/test/`.

## 1. What was built

| Area | Result |
|---|---|
| Control panel `/admin` | Every §32 section is live, with no placeholder screens: overview, landing pages (full editor), `/landing` hub, knowledge, media, tracking links, attribution settings, leads, forms, notifications, marketers, referrals, program settings, payments, commissions, rules, payouts, analytics, campaigns, customers, users and roles, MCP tokens, settings, integrations and pixels, audit log |
| Landing Engine | Pages are server-rendered at `/landing/{slug}` from structured documents, with a component library, design tokens, SEO and JSON-LD, sitemap, revisions and rollback, scheduling and expiry, and a quality gate that blocks unsupported claims. The `/landing` page shows cards. |
| MCP (`/mcp`) | About 90 tools for pages, knowledge, media, tracking, forms, leads, affiliates, finance, analytics and campaigns. The 15 standards are exposed as resources. Tools are filtered by permission and arguments are validated. The default AI role cannot publish, confirm payments or approve commissions. |
| Tracking | Branded `/go` links, a first-party beacon, UTM, click ids and custom parameters, bot and burst filtering, and opt-out/GPC. Attribution is first valid touch over 90 days, and the policy is versioned. |
| Leads | Form builder, server validation, spam and duplicate handling, WhatsApp reference codes, an inbox with status, owner and notes, conversion to customer and opportunity, and CSV export. The site's own forms now feed the same inbox. |
| Affiliate program | `/affiliate` public page (ar and en), registration and verification, approval, codes and aliases, groups, per-page audience, and a portal with library, links, referrals, analytics and commissions. Emails go out at the key steps. |
| Payments and commissions | Manual payments plus signed provider webhooks, one code path for §47, admin-defined rules with precedence and snapshots, holding periods and approval, an append-only ledger, refunds and reversals, and manual payouts. |
| Analytics | Funnel from visit to commission, breakdowns by page, source, device, affiliate, campaign and day, per-page engagement, and ROI from recorded cost only. |
| Integrations | Signed outbound webhooks for every domain event, and consent-gated GA4, GTM, Meta, TikTok, Snap, X and LinkedIn pixels. |

## 2. Owner decisions applied

- D-14: one domain, paths only (`/admin`, `/landing`, `/affiliate`), canonical `https://nx.sa`.
- D-15: there is no real legacy affiliate data, so M8 is a retirement, not a migration.
- D-16: the admin panel moved earlier.
- Operational values (commission rates, WhatsApp number, thresholds, pixels) are admin settings with sensible defaults. Nothing is invented: no rate is seeded, and no price, testimonial or statistic is published without approval in the knowledge base.

## 3. Database

`backend/src/db/migrations/001–008`: core, landing, tracking, leads, affiliates, payments and commissions, analytics and integrations, site forms. The migrations are idempotent and versioned. The legacy tables (`partners`, `sessions`, `links`, `clicks`, `conversions`, `leads`, `ledger`, `payouts`, `password_resets`) are still present and no longer used. `products` and `settings` are shared with the Hub.

## 4. Documents

Architecture and rules are in `docs/hub/`:

- Architecture, roadmap and security: `NX_BUSINESS_HUB_ARCHITECTURE`, `BUSINESS_MODULES_ROADMAP`, `SECURITY_AND_PERMISSIONS`.
- Control panel and affiliate program: `ADMIN_PORTAL_ARCHITECTURE`, `AFFILIATE_PROGRAM_ARCHITECTURE`, `AFFILIATE_PORTAL`.
- Business rules: `AFFILIATE_ATTRIBUTION_RULES`, `AFFILIATE_COMMISSION_RULES`, `AFFILIATE_FINANCIAL_LEDGER`, `PAYMENT_RECORDS`.
- Tracking, leads and events: `TRACKING_ENGINE`, `TRACKING_PARAMETER_STANDARDS`, `LEAD_MANAGEMENT`, `CONVERSION_ENGINE`, `NOTIFICATION_ENGINE`, `DOMAIN_EVENTS`.
- Future work and migration: `FUTURE_CUSTOMER_PORTAL`, `DATA_MIGRATION_PLAN`.
- Status and deployment: the requirements matrix (RTM), `DEPLOY_HUB`.

## 5. Not done, and why

| Item | Status | Reason |
|---|---|---|
| Staging run (R-29-22) | Waiting | Needs the Hub running on its private Coolify URL (owner access) |
| Deleting legacy tables and old `/ar|en/affiliate` pages | Waiting | Owner decision card. The old pages are already unlinked, and the 301 map is ready. |
| Server-side conversion APIs, browser/server event dedupe (R-19-03/05) | Phase 2 | §28 puts CAPI in Phase 2 |
| A/B experiments engine, customer portal, checkout, automated payouts, Zoho sync, WhatsApp Business | Prepared, not built | Phase 2 per spec. The seams are listed in `BUSINESS_MODULES_ROADMAP.md`. |
| `payment_allocations` (one payment split across several opportunities) | Simplified | One commission per payment. Installments are separate payments. Recorded in the plan. |

## 6. Go-live steps

These follow `DEPLOY_HUB.md`. Each step needs the owner.

1. **Coolify:** create or update the Hub resource from `backend/` with the PostgreSQL 16 database. Set the environment: `SESSION_SECRET`, `IP_SALT`, `WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `MCP_TOKEN`, and optionally `RESEND_API_KEY`. Deploy, then check the private URL.
2. **Merge PR #2.** The site now calls same-origin Hub paths, so the merge and the nginx routing go out together.
3. **nginx:** add the Hub location and the old-URL 301 map, and remove `affiliate` from the legacy rewrites (`DEPLOY_HUB.md` §2).
4. **Live checks:**
   - `/api/health`, `/admin/`, `/landing/`, `/affiliate/`
   - a site form reaches `/admin` → Leads
   - a `?ref=` visit shows in tracking
5. **MCP:** add the connector `https://nx.sa/mcp` with `Authorization: Bearer <MCP_TOKEN>`, then ask Claude to create a draft landing page.
6. **In `/admin`:**
   - set the WhatsApp number
   - create the commission rules
   - review the program texts
   - approve knowledge entries
   - add pixel IDs if they are used
