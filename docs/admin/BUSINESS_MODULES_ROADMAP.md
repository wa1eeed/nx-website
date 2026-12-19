# Business modules roadmap (Spec §31, §60)

## Phase 1 — delivered on `claude/project-thread-kbhxcd` (M0–M9)

| Module | Where | Milestone |
|---|---|---|
| Core (users, roles, permissions, audit, outbox, settings) | `src/core` | M1 |
| Landing Engine + MCP | `modules/landing`, `src/mcp` | M2 |
| Control panel `/admin` | `src/admin` | M2b–M7 |
| Tracking & attribution | `modules/tracking` | M3 |
| Forms, leads, customers, opportunities, notifications | `modules/forms`, `leads`, `customers`, `notifications` | M4, M7 |
| Affiliate program + portal | `modules/affiliates` | M5 |
| Payments, commissions, ledger, payouts | `modules/finance` | M6 |
| Analytics, campaigns, outbound webhooks, pixels | `modules/analytics`, `campaigns`, `integrations` | M7 |
| Legacy cut-over | site JS, links, `DEPLOY_HUB.md` | M8 |

## Next phase: the whole site in `/admin` (D-22)

After the landing pages and the affiliate program are proven in production, the static site pages
(`/ar`, `/en`) and the rest of nx.sa are brought under the same control panel step by step, so
`/admin` becomes the control panel for the whole site. The seams are already there: the site
header and footer are rendered by the Hub (`core/site-shell.js`), pages are stored as versioned
revisions, and SEO, sitemaps and `llms.txt` are generated from the database.

## Prepared, not built (Phase 2+)

Each item below has a seam in the current design, so it can be added without rebuilding referral or commission logic (R-53-04).

| Future module | Seam already in place |
|---|---|
| Online checkout / payment gateway | `payment_records.provider` + signed webhook endpoint; `confirmPayment(..., { trustedSource })` runs the same §47 steps |
| Automated payouts | `payout_records` + ledger `paid_delta`; a payout provider only needs to call `createPayout` |
| CRM sync (external, if ever needed) | outbound signed webhooks for every domain event; leads live in the Hub first |
| Customer portal | `customers`, `opportunities`, `payment_records` tied by id; `customer` role reserved |
| Orders, invoices, subscriptions, quotes, contracts | `products`, `payment_records.invoice_ref`, `campaign_products` |
| WhatsApp Business, SMS, push | notification channels are rows in `notification_rules`; WhatsApp reference codes (`NX-WA-…`) already link chats to leads |
| A/B experiments | page revisions plus per-page analytics; variants become page ids under one campaign |
| Server-side conversion APIs | events carry ids; the pixel consent flag is stored per visitor |
