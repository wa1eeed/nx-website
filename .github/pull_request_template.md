## What

<!-- What changes and why, in a few lines. Link the owner's request or the requirement IDs (R-xx-yy). -->

## How it was checked

- [ ] `cd backend && npm test` is green
- [ ] `npm audit --omit=dev` reports 0 vulnerabilities
- [ ] Website: checked `/ar/` and `/en/` on desktop and mobile; `?v=N` bumped where CSS/JS changed
- [ ] Control panel: checked at 1440 px and 390 px

## Documentation (same pull request)

- [ ] `CHANGELOG.md` updated (Unreleased)
- [ ] `npm run docs` run if routes, MCP tools or the schema changed
- [ ] `docs/admin/CONFIGURATION.md` updated if an environment variable or setting changed
- [ ] `docs/admin/SECURITY_AND_PERMISSIONS.md` updated if a security control changed
- [ ] Module document and traceability matrix rows updated
- [ ] `docs/admin/OWNER_DECISIONS.md` updated if this implements an owner instruction

## Deploy notes

<!-- Which Coolify resources need a redeploy (Hub, site, blog), migrations included, settings to enter after deploy. -->
