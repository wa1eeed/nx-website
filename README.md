# NX Solutions — nx.sa

The official website of **NX Solutions** and the platform behind it. One domain,
`https://nx.sa`, served by three applications in this repository:

| Application | Paths on nx.sa | Stack | Folder |
|---|---|---|---|
| **Website** | `/ar/…`, `/en/…`, `/assets/…` | Static HTML, one CSS file, vanilla JS, nginx | [`/ar`](ar), [`/en`](en), [`/assets`](assets) |
| **NX Blog** | `/ar/blog`, `/en/blog` | Node app, articles on Cloudflare R2, MCP | [`blog/`](blog) |
| **NX Business Hub** | `/admin`, `/landing`, `/affiliate`, `/mcp`, `/go`, `/api/hub` | Node + Express, PostgreSQL 16, MCP | [`backend/`](backend) |

The **NX Business Hub** is the control panel and core of the live site: marketing landing
pages generated through Claude (MCP), tracking and 90-day attribution, lead capture, the
affiliate program, payments (Tap) and commissions, analytics, and the security and audit
around them.

## Quick start

```bash
# Website (no build step)
python3 -m http.server 8765            # http://localhost:8765/ar/  or  /en/

# NX Business Hub (needs PostgreSQL 16)
cd backend && npm install && npm run migrate && npm run dev     # http://localhost:4000/admin/
cd backend && npm test                                          # full test suite
```

## Documentation

| Topic | Where |
|---|---|
| **Control panel — NX Business Hub** (architecture, configuration, MCP, security, operations, decisions) | [`docs/admin/README.md`](docs/admin/README.md) |
| Hub binding specification | [`docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md`](docs/admin/NX_BUSINESS_HUB_MASTER_SPECIFICATION.md) |
| Website (design system, bilingual rules, integrations, SEO) | [`docs/PROJECT.md`](docs/PROJECT.md) |
| Website deployment, caching, nginx | [`docs/DEPLOY.md`](docs/DEPLOY.md) |
| NX Blog | [`blog/README.md`](blog/README.md) |
| What changed and when | [`CHANGELOG.md`](CHANGELOG.md) |
| How to contribute (branches, tests, documentation rule) | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| Troubleshooting known failures | [`docs/admin/TROUBLESHOOTING.md`](docs/admin/TROUBLESHOOTING.md) |
| Media lifecycle and R2 orphan cleanup | [`docs/admin/MEDIA_LIFECYCLE.md`](docs/admin/MEDIA_LIFECYCLE.md) |
| Security policy and reporting | [`SECURITY.md`](SECURITY.md) |
| Rules for AI assistants working in this repository | [`CLAUDE.md`](CLAUDE.md) |

## Ground rules

- No production deploy, DNS change, data deletion or real money operation without the owner's
  explicit approval. Nothing merges into `main` without approval.
- Mirror every website change in both `/ar/` and `/en/`, and bump the `?v=N` cache-bust query
  after any CSS or JS change.
- Never invent prices, commission rates, testimonials, statistics, clients or claims.
- Documentation changes in the same pull request as the code it describes.
- **Docs + llms + SEO/AEO/GEO rule (owner, 2026-12-31):** every page addition or edit
  ships in the same batch with documentation updated, llms files updated and mutually
  consistent (`llms.txt`, `llms-full.txt`, `.well-known/llms.txt`, landing/blog llms
  indexes), and SEO/AEO/GEO surfaces checked (title/meta, canonical, hreflang, OG, schema
  matching visible content, FAQ, internal links, sitemap integrity, robots). Observed
  always, across the whole project; a batch that leaves docs/llms/SEO stale is not done.
  Detail: `backend/standards/SEO_AEO_GEO_STANDARDS.md`.

## Hosting

All three applications run on Coolify. The website's nginx serves the static files and
proxies the blog and Hub paths, so visitors only ever see `https://nx.sa`.

## Ownership

Proprietary. © NX Solutions. All rights reserved.
