# NX Business Hub (backend)

Express + PostgreSQL 16 modular monolith behind `https://nx.sa/admin`, `/landing`,
`/affiliate`, `/mcp`, `/go` and `/api/hub`. Full documentation:
[`docs/hub/README.md`](../docs/hub/README.md).

```bash
npm install
npm run migrate                    # legacy baseline + versioned migrations
npm run hub -- create-user you@example.com 'A-long-passphrase-42' 'Your Name' super_admin
npm run dev                        # http://localhost:4000/admin/
npm test                           # full suite against a real PostgreSQL
npm run docs                       # regenerate docs/hub/reference/ from the code
```

| Script | What |
|---|---|
| `start` / `dev` | Run the server (with file watching in dev) |
| `migrate` | Apply pending migrations from `src/db/migrations/` |
| `hub` | Admin CLI: `create-user`, `create-token`, `approve-knowledge` |
| `test` | `node --test` suites, one throwaway database each |
| `docs` | Generate the HTTP route, MCP tool and data model references |

Guides: [development](../docs/hub/DEVELOPMENT.md) · [configuration](../docs/hub/CONFIGURATION.md) ·
[MCP](../docs/hub/MCP_SERVER.md) · [security](../docs/hub/SECURITY_AND_PERMISSIONS.md) ·
[operations](../docs/hub/OPERATIONS_RUNBOOK.md) · [deploy](../docs/hub/DEPLOY_HUB.md).
