# NX Business Hub (backend)

Express + PostgreSQL 16 modular monolith behind `https://nx.sa/admin`, `/landing`,
`/affiliate`, `/mcp`, `/go` and `/api/hub`. Full documentation:
[`docs/admin/README.md`](../docs/admin/README.md).

```bash
npm install
npm run migrate                    # legacy baseline + versioned migrations
npm run hub -- create-user you@example.com 'A-long-passphrase-42' 'Your Name' super_admin
npm run dev                        # http://localhost:4000/admin/
npm test                           # full suite against a real PostgreSQL
npm run docs                       # regenerate docs/admin/reference/ from the code
```

| Script | What |
|---|---|
| `start` / `dev` | Run the server (with file watching in dev) |
| `migrate` | Apply pending migrations from `src/db/migrations/` |
| `hub` | Admin CLI: `create-user`, `create-token`, `approve-knowledge` |
| `test` | `node --test` suites, one throwaway database each |
| `docs` | Generate the HTTP route, MCP tool and data model references |

Guides: [development](../docs/admin/DEVELOPMENT.md) · [configuration](../docs/admin/CONFIGURATION.md) ·
[MCP](../docs/admin/MCP_SERVER.md) · [security](../docs/admin/SECURITY_AND_PERMISSIONS.md) ·
[operations](../docs/admin/OPERATIONS_RUNBOOK.md) · [deploy](../docs/admin/DEPLOY_HUB.md).
