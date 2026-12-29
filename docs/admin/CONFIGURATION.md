# Configuration

The Hub is configured in two places:

1. **Environment variables**, set on the Coolify resource. They cover the infrastructure
   and the bootstrap secrets the server needs before it can read its own database.
2. **Settings in the control panel** (`/admin` → الإعدادات), stored in the `settings` table.
   They cover every operational value. Secrets entered there are sealed with AES-256-GCM
   (`backend/src/core/secrets.js`) and are never returned to the browser in full.

Owner rule (2026-12-12): operational values such as commission rates, the WhatsApp number,
API keys and thresholds belong in the control panel, never in a question to the owner and
never in an environment variable when a setting can hold them. Where both exist, the
setting wins and the environment variable is a fallback.

`backend/test/docs-sync.test.js` fails when the code reads an environment variable that is
not listed on this page.

## Environment variables

### Required in production

The server refuses to start in production when a secret is left at its development default
(`backend/src/config.js`).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL 16 connection string. The Docker Compose file builds it from `DB_PASSWORD`. |
| `PG_POOL_MAX` | `10` | Hub PostgreSQL pool size, clamped to 5-30 (owner 6.145). Raise only with database capacity to match. |
| `SESSION_SECRET` | Signs first-party cookies. Also derives the settings encryption key when `SETTINGS_ENCRYPTION_KEY` is not set. 32+ random characters. |
| `IP_SALT` | Salt for the one-way hashes of visitor IP addresses. 32+ random characters. |
| `WEBHOOK_SECRET` | Shared secret of the legacy generic webhook endpoint. 32+ random characters. |
| `NODE_ENV` | `production` on Coolify. Enables secure cookies and hides internal error messages. |

### Strongly recommended

| Variable | Purpose |
|---|---|
| `SETTINGS_ENCRYPTION_KEY` | Dedicated key for secrets sealed in the `settings` table. Set it once and never change it: changing it makes stored keys unreadable (they must then be entered again). |
| `HUB_PROXY_SECRET` | 64 hex characters, **same value on the site resource and the Hub resource**. The site nginx sends it with every proxied request so the Hub can trust `X-NX-Client-IP` as the visitor address. Under 16 characters disables it. |
| `MCP_TOKEN` | Creates (idempotently) the system MCP identity with the `ai_agent` role and this token (`client_type=env`). Usable by any MCP client at `https://nx.sa/mcp/<token>`; dashboard-issued connections are preferred per assistant. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the first `super_admin` on first boot. It never overwrites a password changed later in the panel. Password: 10+ characters. |

### Optional

| Variable | Default | Purpose |
|---|---|---|
| `ADMIN_NAME` | `NX Admin` | Display name of the bootstrap admin. |
| `ADMIN_PASSWORD_RESET` | off | Break-glass recovery. When `true`, the next boot resets the bootstrap admin to `ADMIN_PASSWORD`, clears its lock and two-factor, and ends its sessions. Remove it right after use. See [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md). |
| `MCP_TOKEN_SCOPES` | none | Comma-separated permission keys that narrow the env MCP token further. |
| `MCP_EXTRA_ROLES` | none | Comma-separated roles added to the MCP identity, for example `marketing_manager` to let Claude publish. Off by default: AI drafts, humans publish. |
| `PORT` | `4000` | HTTP port inside the container. |
| `PUBLIC_ORIGIN` | `https://nx.sa` | Origin allowed by CORS and the origin guard. |
| `SITE_URL` | `https://nx.sa` | Base for canonical URLs, sitemaps, emails and links. |
| `PUBLIC_MCP_ENABLED` | enabled | Kill switch for the public MCP (`/mcp/public`, owner 6.170): set `false` to refuse every public tool call. |
| `BLOG_URL` | `https://blog.nx.sa` | Public blog base; the public MCP reads its RSS for article recommendations. |
| `PUBLIC_MCP_BLOG_RSS_URL` | derived from `BLOG_URL` | Full RSS URL override for the public MCP blog search (tests). |
| `COOKIE_DOMAIN` | unset | Leave unset: cookies are host-only on nx.sa. |
| `TRUST_PROXY` | `1` | Number of proxy hops in front of the app. Traefik is one hop; visitor IPs from the site nginx arrive in `X-NX-Client-IP` instead (see `HUB_PROXY_SECRET`). |
| `MEDIA_HOSTS` | `media.nx.sa,nx.sa,www.nx.sa` | Hosts accepted for media URLs in pages and the media library. |
| `STANDARDS_DIR` | `backend/standards` | Folder of the 15 permanent standards served over MCP. |
| `RESEND_API_KEY` | none | Fallback for the Resend key. Prefer الإعدادات → البريد الإلكتروني. Also the one-time retry key when the settings key is rejected because the sender domain is not verified in its Resend account (owner 6.180); the settings page then shows both remedies. |
| `MONID_API_KEY` | none | Fallback Monid key for the Social Intelligence Center. Prefer the sealed key entered by the owner in the center page; never exposed to browsers, MCP or logs. |
| `MONID_API_BASE` | `https://api.monid.ai` | Monid API origin override (tests). |
| `RESEND_INBOUND_SECRET` | none | Fallback for the Resend Inbound webhook signing secret (`whsec_…`) that verifies customer replies at `/api/hub/webhooks/resend`. Prefer الإعدادات → البريد الإلكتروني. |
| `MAIL_FROM` | `NX Solutions <no-reply@server.nx.sa>` | Fallback sender. Prefer the panel setting. |
| `MAIL_REPLY_TO` | `hello@nx.sa` | Fallback reply-to. |
| `MAIL_ADMIN` | `hello@nx.sa` | Comma-separated fallback inboxes for team email notices when an active notification rule resolves to no recipient (owner 6.122). A disabled rule stays disabled. |
| `RESET_TOKEN_MINUTES` | `60` | Lifetime of affiliate password-reset links, clamped to 5–1440 and stated in the reset email (owner 6.122). |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | none, `nx-media`, `https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev` (the blog's public URL) | Fallback for media uploads. Prefer الإعدادات → التخزين والوسائط. |
| `R2_OLD_PUBLIC_URLS` | none | Comma-separated earlier public addresses of the bucket (same name as the blog). `https://media.nx.sa` is always treated as old. Links on them are rewritten to `R2_PUBLIC_URL` in served pages and when files are registered. |
| `R2_ENDPOINT` | Cloudflare default | Overrides the S3 endpoint (tests use a local fake). |
| `BACKUP_R2_BUCKET`, `BACKUP_R2_PREFIX` | none, `db-backups` | Private R2 bucket and prefix for the daily database backup (owner 6.85). The admin card «النسخ الاحتياطي» on حالة المنصة wins when set. The bucket must be private and separate from the media bucket; see [BACKUP_RESTORE.md](BACKUP_RESTORE.md). |
| `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_KEY` | media storage credentials | Backup-only R2 credentials; each falls back to the media storage credential when unset. |
| `BACKUP_R2_ENDPOINT` | Cloudflare default | Overrides the backup S3 endpoint (tests use a local fake). |
| `PG_DUMP_PATH` | `pg_dump` on PATH | Overrides the `pg_dump` binary used by the daily backup. |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGSSLMODE` | set by the Hub | Not operator settings: the backup module derives them from `DATABASE_URL` and passes them to the `pg_dump` child process so no password appears on its command line. |
| `TAP_API_BASE` | `https://api.tap.company/v2` | Overrides the Tap API base (tests use a local fake). |
| `PAYMENT_WEBHOOK_SECRET_<PROVIDER>` | none | HMAC secret for a generic payment provider webhook (`/api/hub/payments/webhooks/<provider>`). No secret means the provider is disabled. Tap does not use it: Tap webhooks are verified with the Tap secret key from the panel. |

`CONTENT_TEST_ORIGIN` is read only when `NODE_ENV=test`: it points the content engine at a local stand-in for Claude,
the blog and Buffer. Never set it on a server.

`TEST_ADMIN_DATABASE_URL` is read only by `backend/test/helpers.js`: the PostgreSQL admin
connection used to create and drop the throwaway per-file test databases. It defaults to
`postgres://nx:nx@localhost/postgres`; CI points it at its PostgreSQL service container.

## Settings in the control panel

Every row below is a key in the `settings` table, edited from `/admin` → الإعدادات, with a
permission check and an audit record on every change.

| Panel section | Key | Holds | Permission |
|---|---|---|---|
| عام والتواصل | `hub_contact`, `hub_quality` | Approved WhatsApp, email and phone used by CTAs; the quality-gate threshold for publishing | `settings.manage` |
| الإشعارات | rules in `notification_rules` | Who is notified of what, by which channel | `notifications.manage` |
| استقبال العملاء المحتملين | `hub_leads` | Duplicate window, spam protection, lead lock | `leads.read` to view, `settings.manage` to change |
| البريد الإلكتروني | `mail` | Resend key (sealed), sender, reply-to; test send. Customer messaging (owner 6.49): `customer_from` (sender shown to customers), `inbound_address` (Resend Inbound address used as Reply-To), `inbound_secret` (webhook signing secret, sealed); the webhook URL to paste in Resend is shown | `settings.manage` |
| التخزين والوسائط | `storage` | R2 account, access key, secret (sealed), bucket, folder; connection test | `settings.manage` |
| دليل تصميم صفحات الهبوط | `landing_guide`, tables `landing_guide_versions`, `landing_guide_reads` | The owner's binding landing rules (versioned, restorable) and enforcement: `enforce` (default on: MCP `create_landing_page` needs a fresh read of the current version), `read_valid_hours` (default 24, 1 to 168). See [LANDING_DESIGN_GUIDE.md](LANDING_DESIGN_GUIDE.md) | `landing.read` to view; editing by a signed-in person with `settings.manage` only |
| الأسعار والباقات | tables `pricing_services`, `pricing_revisions` | Each priced service and its packages (price, "starts at", "by scope", features, recommended package); live version shown on pages, plus a draft proposal; append-only history ([PRICING.md](PRICING.md)) | `pricing.read` to view, `pricing.write` to propose, `pricing.publish` to make live |
| الذكاء الاصطناعي والربط → Claude API | `ai_claude` | Claude API key (sealed), model (list read from Anthropic, kept one hour), effort | `settings.manage` |
| (written by the Hub) | `content_worker` | Time, connection and client type of the last scheduled-worker pass | none, read only |
| الذكاء الاصطناعي والربط → اتصالات MCP، المدونة والسوشال ميديا | `content_connections` | Scheduled-work executor (pinned connector key id or any eligible, pass and standby times), per-connection instant-start trigger links with sealed secrets (migration 035; legacy Claude start link kept as fallback), executor pass registry and STOP/START orders on `api_tokens` (migration 040), blog key, Buffer key (sealed); Buffer channels, queue limit and sync settings (`buffer.sync`: automatic sync on/off, daily Riyadh sync times, monthly API budget for automatic sync, pause hours after a limit answer, publish-probe interval during the pause; owner 6.178/6.179, see [CONTENT_ENGINE.md](CONTENT_ENGINE.md)). The Hub's Buffer call counter, limit pause, publish-probe state and last sync/slot are written by the Hub in settings key `buffer_api_usage`. Timing and rules of each section are in table `content_streams` | `content.manage` (timing: `content.write`) |
| مفاتيح الوصول | table `api_tokens` | MCP and API tokens (stored as SHA-256 hashes), scopes, rate limits | `users.manage` |
| الذكاء الاصطناعي والربط → المدونة والسوشال ميديا | table `blog_keys` | Per-assistant blog connector keys (owner 6.80, SHA-256 hashes plus sealed value for password-confirmed reveal/replace since migration 033, optional expiry, per-key revocation); Claude's blog key stays the sealed `content_connections.blog.token` | `content.manage` |
| الدفع الإلكتروني (Tap) | `tap`, `hub_finance` | Test and live keys (sealed), active mode, finance rules (four-eyes, VAT) | `settings.manage` |
| قواعد العمولة | table `commission_rules` | Commission rules; no rate is ever seeded | `commissions.read` |
| التتبع والإسناد | `hub_tracking` | Attribution window (90 days by spec), tracking parameters | `tracking.read` |
| التكاملات والبكسلات | `hub_pixels`, table `webhook_endpoints` | Ad and analytics ids (GA4/GTM under Consent Mode, ad pixels only after consent) for /landing and published site pages; `google_verification` / `bing_verification` search ownership tokens (meta tags on site pages); outbound webhooks | `integrations.manage` |
| المستخدمون والأدوار | tables `users`, `user_roles` | Accounts, roles, unlock, two-factor reset | `users.manage` |
| سياسة الأمان | `security` | Require two-factor, idle timeout, lockout threshold and duration | `settings.manage` |
| برنامج التسويق بالعمولة | `hub_affiliate`, `affiliate_page` | Program rules, auto-approval, terms versions, public page content | `settings.manage` |

## Site container (nginx)

| Variable | Default | Purpose |
|---|---|---|
| `HUB_PROXY_SECRET` | `not-set` | Same value as on the Hub; vouches for `X-NX-Client-IP`. |
