# CLAUDE.md — NX Solutions website & NX Business Hub

## Permanent reference (read first)

**[`docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md)**
is the official, unified source of every engineering, marketing and business
requirement for the NX Business Hub (landing pages / Campaign Engine, affiliate
program, tracking, leads, payments, commissions, MCP). It is binding for all
work in this repository:

- Do not drop, shrink or reinterpret a requirement without writing down why in
  the RTM (`Notes` column) and telling the owner.
- On conflict, the vision and Part II win on architecture, scope, business,
  affiliate and payments; Part I standards stay mandatory.
- Every change that implements a requirement updates its row in
  [`docs/admin/REQUIREMENTS_TRACEABILITY_MATRIX.md`](docs/admin/REQUIREMENTS_TRACEABILITY_MATRIX.md).

Companion documents (index: [`docs/admin/README.md`](docs/admin/README.md)):

- [`docs/admin/OWNER_DECISIONS.md`](docs/admin/OWNER_DECISIONS.md) — every owner instruction and decision, with where it is implemented.
- [`docs/admin/MASTER_IMPLEMENTATION_PLAN.md`](docs/admin/MASTER_IMPLEMENTATION_PLAN.md) — architecture, decisions (D-xx), milestones.
- [`docs/admin/CURRENT_SYSTEM_AUDIT.md`](docs/admin/CURRENT_SYSTEM_AUDIT.md) — what existed before the Hub.
- [`docs/admin/DATA_MIGRATION_PLAN.md`](docs/admin/DATA_MIGRATION_PLAN.md) — legacy affiliate data migration.
- [`backend/standards/`](backend/standards/) — the 15 permanent marketing, design, SEO and publishing standards (Spec §26). They ship with the Hub image and are served to AI clients as MCP resources (`nx://standards/<NAME>`) and through `get_landing_standards`.
- `docs/admin/*.md` — per-module architecture and business-rule documents (Spec §59).

## Hard rules (from the spec)

- No production deploy, DNS change, data deletion or real money operation without the owner's explicit approval. Never merge to `main` without approval.
- No mock data or cosmetic UI counted as delivered. Features must work end to end with the database, business logic and permissions.
- No AI API at runtime for anything that can be done programmatically. AI writes content and configuration through MCP; the backend renders, stores, tracks and calculates.
- Business rules (90-day first-valid-touch attribution, lead lock, success only on confirmed payment, commission on net collected amounts, append-only ledger, finance permissions) are enforced in backend code, never only in prompts.
- Never invent prices, commission rates, testimonials, statistics, clients or claims.
- Money: `NUMERIC` in SQL, integer halalas in JS. Never floating point.
- Keep the static site and the blog working; mirror site changes in `/ar/` and `/en/`.
- Images, video and files for the Hub (landing pages, site pages, campaigns) go to Cloudflare R2
  (`https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/...`, bucket `nx-media`, the blog's public URL; no media.nx.sa, owner 6.47) through the Hub MCP
  (`upload_media_base64`, `import_media_from_url`, `get_media_upload_url`) or /admin, never into
  the repository (owner 6.46). See `docs/admin/DEPLOY_HUB.md` → "Media on R2".

## Documentation rule (owner instruction, 2026-12-12)

Documentation is in English and is updated in the same pull request as every development,
change or update, continuously and without gaps. Start at [`docs/admin/README.md`](docs/admin/README.md).
Follow the table in [`CONTRIBUTING.md`](CONTRIBUTING.md#documentation-is-part-of-the-change):
CHANGELOG, `npm run docs` for routes/MCP tools/schema, CONFIGURATION for env vars and settings,
SECURITY_AND_PERMISSIONS for security controls, OWNER_DECISIONS for every new owner instruction.
`backend/test/docs-sync.test.js` must pass.

- **Docs + llms + SEO/AEO/GEO rule (owner, 2026-12-31):** every page addition or edit
  ships in the same batch with documentation updated, llms files updated and mutually
  consistent (`llms.txt`, `llms-full.txt`, `.well-known/llms.txt`, landing/blog llms
  indexes), and SEO/AEO/GEO surfaces checked (title/meta, canonical, hreflang, OG, schema
  matching visible content, FAQ, internal links, sitemap integrity, robots). Observed
  always, across the whole project; a batch that leaves docs/llms/SEO stale is not done.
  Detail: `backend/standards/SEO_AEO_GEO_STANDARDS.md`.

## Security baseline (owner instruction, 2026-12-12)

Keep the controls in [`docs/admin/SECURITY_AND_PERMISSIONS.md`](docs/admin/SECURITY_AND_PERMISSIONS.md)
working and documented: permission checks in services, audit in the same transaction, secrets
sealed and never returned, strict CSP on `/admin`, lockout, two-factor, idle timeout, upload
screening, `npm audit` clean before each release.

## URLs (owner decision D-14, 2026-12-11)

One domain, paths only, no subdomains. Canonical host `https://nx.sa` (no www).
`/admin` is the Hub control panel (all modules, incl. marketers and commissions);
`/landing` is the landing hub (cards) and `/landing/{slug}` each page; `/affiliate`
is the affiliate program's public page.

## Roadmap (owner decision D-22, 2026-12-12)

`/admin` starts with landing pages and the affiliate program. Once both are proven in production,
the static site pages and the rest of nx.sa move under the same panel step by step, so `/admin`
becomes the control panel for the whole site. Design new work with that in mind.

## Repository map

| Path | What |
|---|---|
| `/ar`, `/en`, `assets/` | Static bilingual site (nginx). See `docs/PROJECT.md`. |
| `blog/` | NX Blog app + its MCP (`blog.nx.sa`, proxied at `/{ar,en}/blog`). See `blog/README.md`. |
| `backend/` | **NX Business Hub** (Express + PostgreSQL modular monolith, evolved from the legacy NX Partners API). See `backend/README.md`. |
| `docs/admin/` | Hub spec, plan, RTM, module docs, standards. |
| `nginx.conf` | Site routing; proxies the blog and the Hub paths. |

## Working on the Hub

```bash
cd backend && npm install
# needs PostgreSQL 16; tests create and drop their own database
npm run migrate        # legacy baseline + versioned migrations
npm test               # node --test against a real Postgres (DATABASE_URL or local socket)
```

Work branch for the current effort: `claude/project-thread-kbhxcd`. One PR per milestone.
