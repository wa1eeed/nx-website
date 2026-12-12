# NX Business Hub — Architecture (Spec §59)

The Hub is one Express + PostgreSQL 16 **modular monolith** in `backend/`. It serves
the control panel, the landing pages, the affiliate program, tracking, leads,
payments, commissions, analytics, webhooks and the MCP server, all under
`https://nx.sa` paths (D-14). The static site (`/ar`, `/en`) and the blog are, for now,
separate services behind the same nginx. They are planned to come under `/admin` step by step
after the landing pages and the affiliate program are proven (D-22, BUSINESS_MODULES_ROADMAP.md).

## Runtime layout

| Path | Served by | Notes |
|---|---|---|
| `/ar`, `/en`, `/assets` | nginx (static) | Site pages; `nx.js` and `nx-form.js` call the Hub same-origin |
| `/ar/blog`, `/en/blog` | blog app | unchanged |
| `/admin` | Hub (`src/admin`) | Vanilla JS panel, strict CSP, `noindex` |
| `/api/hub` | Hub (`src/core/routes/admin.js`) | Admin REST, cookie `nx_hub` |
| `/landing`, `/landing/{slug}` | Hub (`modules/landing`) | Server-rendered, cacheable |
| `/landing/_form/{key}` | Hub (`modules/leads/public.js`) | All form posts, site forms included |
| `/affiliate`, `/api/aff` | Hub (`modules/affiliates`) | Public page, portal, cookie `nx_aff` |
| `/go/{code}`, `/t/e`, `/t/wa`, `/t/consent` | Hub (`modules/tracking`, `modules/leads`) | Short links and first-party beacons |
| `/mcp` | Hub (`src/mcp`) | Streamable HTTP, Bearer tokens |
| `/api/hub/payments/webhooks/{provider}` | Hub (`modules/finance/webhooks.js`) | Signed provider callbacks |

## Code layout

- `src/core`: actors and permissions (`actor.js`), users, sessions, tokens (`users.js`), append-only audit (`audit.js`), transactional outbox (`events.js`), settings, JSON-schema checks.
- `src/modules/<name>/service.js`: business rules. Every caller (admin REST, MCP, public routes) goes through these services, so permissions, validation and audit are identical (§22, S61-I2).
- `src/db/migrations/NNN_*.sql`: versioned, run once, recorded in `schema_migrations`. `npm run migrate` also applies the legacy baseline.
- `standards/`: the 15 permanent marketing standards, served to AI clients as MCP resources.

## Principles applied

- **No AI at runtime.** Pages, tracking, attribution, commissions and analytics are plain code. AI writes content and configuration through MCP only (§27).
- **Money:** `NUMERIC` in SQL, integer halalas in JS (`src/lib/money.js`), BigInt for percentages with half-up rounding.
- **Append-only history:** `audit_logs`, `commission_ledger`, `payment_history`, `refund_records` and `payout_records` reject UPDATE and DELETE through a DB trigger (`hub_forbid_mutation`).
- **Events:** domain events are written in the same transaction as the change and handled after commit (see DOMAIN_EVENTS.md).
- **Privacy:** first-party cookies only, IPs hashed, GPC and opt-out honoured, and marketing pixels load only after consent.

## Deployment

See `DEPLOY_HUB.md`. The Hub runs as its own Coolify service with its own database. nginx proxies the Hub paths listed above. Rollback means removing the nginx location; the site and the blog keep working without the Hub.
