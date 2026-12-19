# Development guide

Everything a developer needs to run, change and test the NX Business Hub locally.

## Prerequisites

- Node.js 18 or newer (the container image uses Node 20).
- PostgreSQL 16 with a role that can create databases (the tests create and drop their own).
- No build step: the panel is plain JavaScript and CSS served as files.

## First run

```bash
cd backend
npm install
cp .env.example .env            # then edit the values
export DATABASE_URL=postgres://nx:nx@localhost/nx_hub_dev
npm run migrate                 # legacy baseline + versioned migrations
npm run hub -- create-user you@example.com 'A-long-passphrase-42' 'Your Name' super_admin
npm run dev                     # http://localhost:4000/admin/
```

In development the Hub also serves the site's `/assets` so landing pages render with the real
header, footer and fonts. Environment variables are listed in [CONFIGURATION.md](CONFIGURATION.md).

## Repository layout (Hub)

```
backend/
  src/
    app.js                 Express app: middleware order, mounts, error handler
    server.js              process entry: migrations, bootstrap identities, workers, listen
    config.js              environment → config (fails fast on dev secrets in production)
    middleware.js          visitor IP from the site proxy, origin guard, CORS, errors
    core/                  actors and permissions, users and sessions, security policy,
                           audit, outbox events, settings, secrets, JSON-schema checks,
                           site shell (header/footer), control panel API routes
    modules/<name>/        one folder per business module (service.js = rules,
                           public.js = public routes, other files = helpers)
    mcp/                   MCP protocol, tools, standards resources
    admin/                 the control panel: static.js (headers), public/ (HTML, JS, CSS, vendor)
    db/                    pool, migrate.js, migrations/NNN_*.sql, hub-cli.js
    lib/                   small shared helpers (auth, money, http errors)
  standards/               the 15 permanent marketing standards (served over MCP)
  scripts/gen-docs.js      generates docs/admin/reference/*
  test/                    node:test suites against a real PostgreSQL
```

Modules: `landing`, `knowledge`, `media`, `tracking`, `forms`, `leads`, `notifications`,
`affiliates`, `finance`, `analytics`, `campaigns`, `customers`, `integrations`, `ai`,
`content`, `requests`, `health`, `backup`, `email`, `guide`, `pricing`, `site`.

## Rules that apply to every change

1. **Business rules live in services.** Routes and MCP tools only translate input and call a
   service. Each service function starts with `requirePerm(actor, '<permission>')`.
2. **Audit in the same transaction.** Every write calls `audit(db, actor, action, …)` inside the
   transaction that makes the change.
3. **Money:** `NUMERIC` in SQL, integer halalas in JavaScript (`src/lib/money.js`). Never a float.
4. **Migrations are append-only.** Add `NNN_name.sql`; never edit an applied migration. Name the
   migration in the CHANGELOG.
5. **No mock data, no cosmetic features.** A feature counts when it works end to end with the
   database, permissions and audit, and has a test.
6. **No AI at runtime** for anything code can do (Spec §27).
7. **Never invent** prices, rates, testimonials, statistics, clients or claims.
8. **Bilingual:** user-facing site content exists in Arabic and English (`/ar`, `/en`).
9. **Control panel UI:** Tabler (RTL) components and Tabler Icons, font Tajawal, the official
   Saudi riyal symbol after every amount, no inline scripts or style attributes (strict CSP),
   works on mobile. All settings live in الإعدادات.
10. **Documentation is part of the change.** See below.

## Documentation is part of the change

Owner standing rule (2026-12-12, restated as mandatory 2026-12-19): after every change,
the documentation files must be updated to match whatever was added, modified or
corrected on the platform. This is a required step of every future change, by any
developer or assistant (human, Claude, Muse, or any other), in the same change,
without gaps or exceptions. A change without its documentation update is not complete.

| You changed | Update |
|---|---|
| Anything user-visible or behavioural | `CHANGELOG.md` (Unreleased section) |
| An HTTP route, an MCP tool, or the schema | `cd backend && npm run docs` (regenerates `docs/admin/reference/`) |
| An environment variable or a setting | [CONFIGURATION.md](CONFIGURATION.md) |
| A security control | [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md) |
| A module's rules | that module's document in `docs/admin/` |
| A requirement's status | its row in [REQUIREMENTS_TRACEABILITY_MATRIX.md](REQUIREMENTS_TRACEABILITY_MATRIX.md) |
| An owner decision or instruction | [OWNER_DECISIONS.md](OWNER_DECISIONS.md) |
| A feature added or changed in the 2026-12-18/19 programme | [FEATURE_REGISTER.md](FEATURE_REGISTER.md) |
| Deployment or recovery steps | [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md), [DEPLOY_HUB.md](DEPLOY_HUB.md) |

`backend/test/docs-sync.test.js` enforces the mechanical part: the generated references must
match the code and a freshly migrated schema, every environment variable the code reads must
be documented, and the CHANGELOG must name the package version and every migration.

## Tests

```bash
cd backend
npm test                                   # whole suite, real PostgreSQL, one database per file
node --test test/hub-security.test.js      # one file
UPDATE_DOCS=1 node --test test/docs-sync.test.js   # refresh generated references
```

`TEST_ADMIN_DATABASE_URL` (default `postgres://nx:nx@localhost/postgres`) is the connection
used to create the throwaway databases. External services are replaced by small local HTTP
servers (Tap, S3/R2) or a fetch interceptor (Resend), never by mocking the code under test.

| Suite | Covers |
|---|---|
| `hub-landing` | landing engine: documents, components, quality gate, publishing, revisions, SEO |
| `hub-admin` | panel API: users, tokens, media, settings, bootstrap admin |
| `hub-tracking` | short links, beacon, 90-day first-valid-touch attribution |
| `hub-leads` | forms, lead capture, duplicates, lead lock, notifications |
| `hub-crm-pipeline`, `hub-lead-archive` | CRM board, stages, reminders, metrics; lead archive exclusions and reactivation |
| `hub-affiliates` | registration, approval, scoped sessions, codes, portal, password reset |
| `hub-finance`, `hub-tap` | payments, confirmation, commissions, ledger, Tap gateway |
| `hub-analytics` | analytics, campaigns, customers, webhooks, pixels |
| `hub-ai` | Claude API drafts (draft-only) |
| `hub-site` | site integration: header/footer, SEO, sitemaps, llms.txt, redirects |
| `hub-mail-storage` | email and R2 settings, uploads, riyal symbol in pricing |
| `hub-security` | lockout, two-factor, recovery codes, idle timeout, headers, SVG screening |
| `hub-acceptance` | the Spec §61 acceptance scenarios end to end |
| `docs-sync` | documentation in step with code |

## Working with the panel UI

- Entry: `src/admin/public/index.html` → `admin.js` (single file, hash routes such as `#/pages`).
- After changing `admin.js` or `admin.css`, bump the `?v=` query in `index.html`.
- Icons: add the Tabler icon name to the sprite list and regenerate `vendor/icons.svg`; bump its `?v=` in `admin.js`.
- Check desktop (1440 px) and mobile (390 px) before opening a PR.

## Branches and pull requests

See [CONTRIBUTING.md](../../CONTRIBUTING.md).


## Multi-developer workflow (Claude, Muse, humans)

The platform is developed from source by the owner with Claude, فارس (Muse),
other assistants, and human programmers. To avoid conflicts and regressions:

1. Read [FEATURE_REGISTER.md](FEATURE_REGISTER.md) and the relevant owner decision
   before changing a feature built on 2026-12-18/19.
2. Work on a branch, run the targeted suites plus `docs-sync`, and update the
   module document, [OWNER_DECISIONS.md](OWNER_DECISIONS.md) when a decision
   changes, and `CHANGELOG.md` in the same change.
3. All documentation is written in professional technical English. Arabic is
   quoted only for exact dashboard text, with an English gloss.
4. Push to `main` only with owner approval. Deployment is manual in Coolify per
   application (Hub, site, blog); say explicitly which applications a change
   needs. Hub migrations run automatically on boot.
5. Tests must never touch live external services. The 2026-12-18 incident, where
   a local test run filed test leads into the then-live Zoho CRM, is the reason:
   test helpers clear external-service variables, and Zoho has since been
   removed entirely (owner 6.90).
6. CI (`.github/workflows/test.yml`) runs the full backend suite with
   PostgreSQL 16 on push to `main` and on pull requests.
