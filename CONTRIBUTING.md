# Contributing

How work gets into nx.sa. It applies to people and to AI assistants alike; AI assistants also
follow [`CLAUDE.md`](CLAUDE.md).

## Before you start

- Read the area's documentation: the website in [`docs/PROJECT.md`](docs/PROJECT.md), the Hub in
  [`docs/admin/README.md`](docs/admin/README.md), the blog in [`blog/README.md`](blog/README.md).
- Hub work is bound by the specification
  [`docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md).
  Do not drop, shrink or reinterpret a requirement without recording why in the traceability
  matrix and telling the owner.

## Branches and pull requests

1. Branch from `main`. The current Hub work branch is `claude/project-thread-kbhxcd`.
2. Keep one pull request per coherent change set (one milestone or one feature).
3. Fill in the pull request template, including the documentation checklist.
4. Nothing merges into `main` without the owner's approval. Merges are squash merges.
5. Production deploys, DNS changes, data deletion and real money operations need explicit
   owner approval, even after a merge.

## Commit messages

- First line: what changed, in the imperative, under about 72 characters
  (`Add two-factor authentication to the control panel`).
- Body: why, and anything a reviewer should check. Mention migrations by name.

## Checks before opening a pull request

```bash
cd backend
npm test                     # must be all green (real PostgreSQL)
npm audit --omit=dev         # must report 0 vulnerabilities
npm run docs                 # when routes, MCP tools or the schema changed
```

For the website: check both `/ar/` and `/en/` at desktop and mobile widths, and bump `?v=N`
on changed CSS or JS. For the control panel: check desktop (1440 px) and mobile (390 px).

## Documentation is part of the change

Owner standing rule (mandatory, restated 2026-12-19): after every change, the
documentation files must be updated to match whatever was added, modified or corrected
on the platform. This is a required step of every future change, by any developer or
assistant (human, Claude, Muse, or any other), in the same change, without gaps or
exceptions. A change that alters behaviour, interface, data, routes, tools or rules
without its documentation update is not complete and must not be presented as done.

| You changed | Update in the same pull request |
|---|---|
| Anything user-visible or behavioural | [`CHANGELOG.md`](CHANGELOG.md), Unreleased section |
| An HTTP route, an MCP tool or the schema | `npm run docs` (regenerates `docs/admin/reference/`) |
| An environment variable or a panel setting | [`docs/admin/CONFIGURATION.md`](docs/admin/CONFIGURATION.md) |
| A security control | [`docs/admin/SECURITY_AND_PERMISSIONS.md`](docs/admin/SECURITY_AND_PERMISSIONS.md) |
| A module's business rules | that module's document in `docs/admin/` |
| A requirement's status | [`docs/admin/REQUIREMENTS_TRACEABILITY_MATRIX.md`](docs/admin/REQUIREMENTS_TRACEABILITY_MATRIX.md) |
| An owner instruction or decision | [`docs/admin/OWNER_DECISIONS.md`](docs/admin/OWNER_DECISIONS.md) |
| A feature added or changed in the 2026-12-18/19 programme | [`docs/admin/FEATURE_REGISTER.md`](docs/admin/FEATURE_REGISTER.md) |
| Deployment or recovery | [`docs/admin/OPERATIONS_RUNBOOK.md`](docs/admin/OPERATIONS_RUNBOOK.md) |
| Any page added or edited (site, landing, blog) | Documentation + llms files (`llms.txt`, `llms-full.txt`, `.well-known/llms.txt`, landing/blog llms indexes) + SEO/AEO/GEO surfaces (title/meta, canonical, hreflang, OG, schema, FAQ, internal links, sitemap, robots) — owner rule 2026-12-31, always, whole project |

`backend/test/docs-sync.test.js` fails the build when the generated references, the
environment variable list or the changelog fall behind the code.

## Code standards (Hub)

- Business rules in `src/modules/<module>/service.js`, each function starting with a
  permission check; routes and MCP tools stay thin.
- Every write audited inside its transaction.
- Money: `NUMERIC` in SQL, integer halalas in JavaScript, never floats.
- New migrations only; never edit an applied one.
- No mock data and no cosmetic features: a feature counts when it works end to end and has a test.
- No AI API at runtime for anything code can do.
- Never invent prices, rates, testimonials, statistics, clients or claims.
- Control panel UI: Tabler components and icons, Tajawal, the riyal symbol after amounts, no
  inline scripts or style attributes, mobile support, all settings under الإعدادات.
- Secrets never in the repository, never in logs, never returned to the browser.

## Security issues

Do not open a public issue. Follow [`SECURITY.md`](SECURITY.md).
