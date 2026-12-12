# NX Business Hub — backend (Node + PostgreSQL)

This service is evolving into the **NX Business Hub** (see `../CLAUDE.md` and
`../docs/hub/`). Hub parts, all on `https://nx.sa` paths (D-14):

| Path | What | Code |
|---|---|---|
| `/admin/` | Control panel (landing pages, /landing hub, knowledge, media, users, tokens, settings, audit) | `src/admin/`, API `src/core/routes/admin.js` at `/api/hub` |
| `/landing/…` | Server-rendered landing pages, hub of cards, sitemap | `src/modules/landing/` |
| `/mcp` | MCP server for Claude and other clients | `src/mcp/` |

Local run: `npm run migrate && node src/db/hub-cli.js create-user you@example.com 'a-long-password' 'Name' super_admin && npm start`,
then open `http://localhost:4000/admin/`. Deploy: `../docs/hub/DEPLOY_HUB.md`.

The legacy NX Partners program (its API, tables and `/ar|en/affiliate` pages) was retired in M8 (owner decision, 2026-12-12). Its replacement is the Hub's affiliate program: see `docs/hub/AFFILIATE_PROGRAM_ARCHITECTURE.md`.
