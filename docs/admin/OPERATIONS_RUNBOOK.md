# Operations runbook

How to deploy, check, roll back and recover the NX Business Hub. Production changes, DNS
changes, data deletion and real money operations need the owner's explicit approval
(CLAUDE.md hard rules). Coolify is operated by the owner.

## Services

| Coolify resource | What | Build |
|---|---|---|
| `nx.sa` (site) | nginx serving `/ar`, `/en`, `/assets`, and proxying the Hub and blog paths | repo root `Dockerfile`, `nginx.conf` |
| `api.nx.sa` (Hub) | Express app + PostgreSQL 16 | base directory `/backend`, compose file `/docker-compose.yaml` |
| `blog.nx.sa` (blog) | NX Blog | `blog/` |

The Hub is reached by visitors only through `https://nx.sa/...` paths. `api.nx.sa` is the
internal address the site nginx uses; nobody needs to open it.

## Release procedure

1. All work happens on branch `claude/project-thread-kbhxcd`; one pull request per change set.
2. Before opening the PR: `cd backend && npm test` (all green), `npm audit --omit=dev`
   (0 vulnerabilities), `npm run docs` if routes, tools or schema changed, CHANGELOG entry.
3. The owner approves the merge into `main`.
4. In Coolify, redeploy **api.nx.sa**. Migrations run automatically on start, each in its own
   transaction, recorded in `schema_migrations`.
5. Redeploy the **site** only when `nginx.conf`, files under `/ar`, `/en`, `/assets`, or root
   files such as `robots.txt`, `llms.txt` or `sitemap.xml` changed. The PR says when.
6. Run the checks below.

## Post-deploy checks

| Check | Expected |
|---|---|
| `https://nx.sa/admin/` | Login page |
| Login with your account | Overview with KPI cards |
| `https://nx.sa/landing/` | Offers hub (campaign design system, own header and footer) |
| `https://nx.sa/affiliate/` | Affiliate program page with the site header and footer |
| `https://nx.sa/landing/sitemap.xml` | XML with the landing and affiliate pages |
| `https://nx.sa/mcp/<token>` (GET) | `{"ok":true,"transport":"streamable-http"}` |
| `https://api.nx.sa/api/health` | `{"ok":true,"service":"nx-business-hub","version":"<package version>","uptime_seconds":<n>,"db":"ok"}` (503 with `"db":"down"` when PostgreSQL does not answer) |
| `https://nx.sa/api/health` | Same body, proxied by the site nginx |
| `/admin` → النظام → حالة المنصة | Checks read as expected; see [HEALTH_MONITORING.md](HEALTH_MONITORING.md) |

## Rollback

- **Code:** revert the merge commit on `main` (GitHub → the PR → Revert), then redeploy.
  Migrations are additive; a revert does not drop columns, so the previous code keeps working.
- **Hub unreachable:** the site and blog keep working without the Hub. Removing the Hub
  `location` block from `nginx.conf` takes `/admin`, `/landing` and `/affiliate` offline
  without touching the rest of the site.
- **A landing page:** `/admin` → the page → السجل → rollback to a previous revision, or unpublish.

## Incident playbooks

### A user is locked out after wrong passwords
The lock lifts by itself (15 minutes by default, doubling on repeat). To lift it now:
`/admin` → الإعدادات → المستخدمون والأدوار → فتح القفل. Recorded as `auth.unlock`.

### A user lost the phone with the authenticator
1. The user signs in with one of the recovery codes and then turns two-factor off and on again.
2. Without recovery codes: an administrator opens المستخدمون والأدوار → إعادة ضبط 2FA. The
   user's sessions end; the user enrols again at the next login.

### The only administrator is locked out or lost two-factor (break-glass)
1. In Coolify, on **api.nx.sa**, set `ADMIN_EMAIL` to that account, `ADMIN_PASSWORD` to a new
   strong password, and `ADMIN_PASSWORD_RESET=true`.
2. Redeploy. The account gets the new password, its lock and two-factor are cleared, its
   sessions end. The event is audited as `auth.break_glass_reset`.
3. **Remove `ADMIN_PASSWORD_RESET` immediately** and redeploy, then sign in and turn two-factor on again.

### A secret key leaked (Tap, Resend, R2, Claude)
1. Revoke or roll the key at the provider (Tap dashboard, Resend, Cloudflare, Anthropic Console).
2. Enter the new key in the matching settings section. The old one is overwritten.
3. Check سجل التدقيق for unexpected activity in the exposure window.

### An MCP token leaked
`/admin` → الإعدادات → مفاتيح الوصول → revoke. If it was the env `MCP_TOKEN`, also replace the
value in Coolify and redeploy (the old hash stays revoked once revoked in the panel).

### Session secret or settings key rotation
- Changing `SESSION_SECRET` signs everyone out and invalidates first-party attribution cookies.
- Changing `SETTINGS_ENCRYPTION_KEY` (or `SESSION_SECRET` when it is not set) makes the sealed
  keys unreadable: re-enter the Tap, Resend, R2 and Claude keys, and two-factor users must enrol again.
  Plan it, do not do it casually.

### Payment webhook failures
`/admin` → المدفوعات shows gateway charges and their status. Tap webhooks are verified with the
hashstring and the charge is re-read from Tap before anything changes. Test-mode charges never
confirm a payment. Re-sending the webhook from the Tap dashboard is safe (idempotent).

### Emails are not delivered
`/admin` → الإعدادات → البريد الإلكتروني shows sent and failed counters and the last error.
Send a test email from there. Most failures are an unverified sender domain in Resend.

## Backups

PostgreSQL backups are configured on the Hub database resource in Coolify (owner side).
Recommended: daily, kept 14 days, plus a manual backup before any release that has a migration.
Restore test: restore the latest backup into a scratch database and run `npm run migrate`
against it; it should report nothing to apply.
