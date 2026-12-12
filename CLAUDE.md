# CLAUDE.md — NX Solutions website & NX Business Hub

## Permanent reference (read first)

**[`docs/hub/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](docs/hub/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md)**
is the official, unified source of every engineering, marketing and business
requirement for the NX Business Hub (landing pages / Campaign Engine, affiliate
program, tracking, leads, payments, commissions, MCP). It is binding for all
work in this repository:

- Do not drop, shrink or reinterpret a requirement without writing down why in
  the RTM (`Notes` column) and telling the owner.
- On conflict, the vision and Part II win on architecture, scope, business,
  affiliate and payments; Part I standards stay mandatory.
- Every change that implements a requirement updates its row in
  [`docs/hub/REQUIREMENTS_TRACEABILITY_MATRIX.md`](docs/hub/REQUIREMENTS_TRACEABILITY_MATRIX.md).

Companion documents (index: [`docs/hub/README.md`](docs/hub/README.md)):

- [`docs/hub/OWNER_DECISIONS.md`](docs/hub/OWNER_DECISIONS.md) — every owner instruction and decision, with where it is implemented.
- [`docs/hub/MASTER_IMPLEMENTATION_PLAN.md`](docs/hub/MASTER_IMPLEMENTATION_PLAN.md) — architecture, decisions (D-xx), milestones.
- [`docs/hub/CURRENT_SYSTEM_AUDIT.md`](docs/hub/CURRENT_SYSTEM_AUDIT.md) — what existed before the Hub.
- [`docs/hub/DATA_MIGRATION_PLAN.md`](docs/hub/DATA_MIGRATION_PLAN.md) — legacy affiliate data migration.
- [`backend/standards/`](backend/standards/) — the 15 permanent marketing, design, SEO and publishing standards (Spec §26). They ship with the Hub image and are served to AI clients as MCP resources (`nx://standards/<NAME>`) and through `get_landing_standards`.
- `docs/hub/*.md` — per-module architecture and business-rule documents (Spec §59).

## Hard rules (from the spec)

- No production deploy, DNS change, data deletion or real money operation without the owner's explicit approval. Never merge to `main` without approval.
- No mock data or cosmetic UI counted as delivered. Features must work end to end with the database, business logic and permissions.
- No AI API at runtime for anything that can be done programmatically. AI writes content and configuration through MCP; the backend renders, stores, tracks and calculates.
- Business rules (90-day first-valid-touch attribution, lead lock, success only on confirmed payment, commission on net collected amounts, append-only ledger, finance permissions) are enforced in backend code, never only in prompts.
- Never invent prices, commission rates, testimonials, statistics, clients or claims.
- Money: `NUMERIC` in SQL, integer halalas in JS. Never floating point.
- Keep the static site and the blog working; mirror site changes in `/ar/` and `/en/`.

## Documentation rule (owner instruction, 2026-12-12)

Documentation is in English and is updated in the same pull request as every development,
change or update, continuously and without gaps. Start at [`docs/hub/README.md`](docs/hub/README.md).
Follow the table in [`CONTRIBUTING.md`](CONTRIBUTING.md#documentation-is-part-of-the-change):
CHANGELOG, `npm run docs` for routes/MCP tools/schema, CONFIGURATION for env vars and settings,
SECURITY_AND_PERMISSIONS for security controls, OWNER_DECISIONS for every new owner instruction.
`backend/test/docs-sync.test.js` must pass.

## Security baseline (owner instruction, 2026-12-12)

Keep the controls in [`docs/hub/SECURITY_AND_PERMISSIONS.md`](docs/hub/SECURITY_AND_PERMISSIONS.md)
working and documented: permission checks in services, audit in the same transaction, secrets
sealed and never returned, strict CSP on `/admin`, lockout, two-factor, idle timeout, upload
screening, `npm audit` clean before each release.

## URLs (owner decision D-14, 2026-12-11)

One domain, paths only, no subdomains. Canonical host `https://nx.sa` (no www).
`/admin` is the Hub control panel (all modules, incl. marketers and commissions);
`/landing` is the landing hub (cards) and `/landing/{slug}` each page; `/affiliate`
is the affiliate program's public page.

## Repository map

| Path | What |
|---|---|
| `/ar`, `/en`, `assets/` | Static bilingual site (nginx). See `docs/PROJECT.md`. |
| `blog/` | NX Blog app + its MCP (`blog.nx.sa`, proxied at `/{ar,en}/blog`). See `blog/README.md`. |
| `backend/` | **NX Business Hub** (Express + PostgreSQL modular monolith, evolved from the legacy NX Partners API). See `backend/README.md`. |
| `docs/hub/` | Hub spec, plan, RTM, module docs, standards. |
| `nginx.conf` | Site routing; proxies the blog and the Hub paths. |

## Working on the Hub

```bash
cd backend && npm install
# needs PostgreSQL 16; tests create and drop their own database
npm run migrate        # legacy baseline + versioned migrations
npm test               # node --test against a real Postgres (DATABASE_URL or local socket)
```

Work branch for the current effort: `claude/project-thread-kbhxcd`. One PR per milestone.
