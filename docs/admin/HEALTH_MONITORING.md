# Health monitoring (owner 6.84)

How the platform reports that it is alive, and the manual steps the owner does
once in Coolify and in an external monitor. Nothing here needs a code change.

## What exists in the code

| Piece | What it does |
|---|---|
| `GET /api/health` | Public, no login. Mounted before rate limiting and the module mounts. Pings PostgreSQL with a 2 second timeout. Answers `200` with `{"ok":true,"service":"nx-business-hub","version":"<package version>","uptime_seconds":<n>,"db":"ok","time":"<iso>"}` and `Cache-Control: no-store`. When the database does not answer it returns `503` with `"ok":false` and `"db":"down"`. It never returns the environment name, configuration or any secret. |
| Site nginx proxy | `nginx.conf` proxies `/api/health` to the Hub, so `https://nx.sa/api/health` works as well as `https://api.nx.sa/api/health`. Before this change the site answered its static 404 for that path. |
| Boot self-check | At start-up, and then at the owner-configured interval (default 30 minutes; Settings → الإشعارات → «تنبيه حالة المنصة», 5–1440 minutes, applied without restart — the check is a light local snapshot, so 30 minutes is healthy), the Hub logs `[health]` lines: version, uptime, database state and latency, migrations applied out of total (with pending names), whether R2 storage is configured, whether Buffer is configured with its enabled and disconnected channel counts, and whether the blog connection is configured with its active assistant keys. No secret values are logged. A failed check never blocks or stops the boot. |
| «حالة المنصة» page | `/admin` → النظام → حالة المنصة (`#/health`, data from `GET /api/hub/health`). Database, migrations, R2 storage, Buffer channels, blog connection, sync state, the last run and last completed run of each content stream, and the last errors from runs and posts. |
| Failure notices | A failing check (pending migrations, R2 or Buffer or blog missing while a stream that needs it is enabled, a disconnected Buffer channel, a failed sync) sends one notice through the existing notification rules: in-app for `super_admin` and `marketing_manager`, email for `super_admin`. The same failure re-notifies at most once per email cooldown window (default 24 hours, configurable 1–720); with the digest on (default) simultaneous failures arrive as one combined email while in-app notices stay per check; health email can be switched off entirely (in-app continues). Owner 6.175. Rules are seeded automatically and edited in `/admin` → الإعدادات → الإشعارات (`health.problem`). Content run failures keep their existing `content.problem` notice and are not repeated here. A dead database cannot store a notice, so database and whole-Hub outages are covered by the external monitor below, not by these notices. |

## Deploy order for this change

1. Deploy the **Hub** app (`api.nx.sa`) in Coolify first. Migrations run on
   start as usual; this change adds no migration.
2. Then deploy the **site** app (`nx.sa`), because `nginx.conf` changed.
   Until the site is deployed, `https://nx.sa/api/health` still answers the
   static 404 while `https://api.nx.sa/api/health` already works.
3. Verify both addresses answer `"ok":true`:
   `https://api.nx.sa/api/health` and `https://nx.sa/api/health`.
4. Open `/admin` → النظام → حالة المنصة and confirm the checks read as expected.
5. In the Hub logs in Coolify, confirm the `[health]` lines appear after start.

## Manual step 1: Coolify healthcheck on the Hub app

This lets Coolify itself notice a hung or database-less Hub container.

1. In Coolify, open the Hub application (`api.nx.sa`).
2. Open its **Healthcheck** settings (for a compose resource, the healthcheck
   of the Hub app service, not the PostgreSQL service).
3. Enable the healthcheck and set exactly:
   - Path: `/api/health`
   - Port: `4000`
   - Interval: `30s`
   - Timeout: `5s`
   - Retries: `3`
   - Start period: `60s` (covers migrations and boot before the first failure counts)
4. Save, then redeploy the Hub app once so the healthcheck takes effect.
5. Confirm the container shows as healthy in Coolify after the start period.

Notes:

- The endpoint returns `503` when PostgreSQL does not answer, so a database
  outage also marks the Hub unhealthy. That is intended.
- If the container is marked unhealthy right after a deploy, read the Hub logs
  first (the `[health]` lines say which dependency failed) before changing
  these values. Do not raise the timeout to hide a real failure.

## Manual step 2: the site app

The site app is nginx serving static files and proxying the Hub and blog. It
has no database, so it does not need the Hub health endpoint.

- Optional: enable a healthcheck on the site app with path `/` and port `80`,
  interval `30s`, timeout `5s`, retries `3`, start period `30s`. This only
  proves nginx is serving.
- Do not point the site healthcheck at `/api/health`: that would mark the
  whole site unhealthy whenever the Hub or its database is down, even though
  the static site still works without the Hub.

## Manual step 3: external monitor (UptimeRobot or Better Stack)

Coolify runs on the same server it watches, so an outside monitor is what
alerts when the server, Coolify or the database is down. Create two monitors
in UptimeRobot or Better Stack (either is fine; the settings are the same):

1. **Hub monitor**
   - Type: HTTP(s), keyword check.
   - URL: `https://api.nx.sa/api/health`
   - Keyword: `"ok":true` must exist in the response body. This catches a
     `503` database failure as well as a full outage, because `"ok":false`
     does not contain the keyword.
   - Interval: 1 minute if the plan allows it, otherwise 5 minutes.
   - Alert after 2 consecutive failures, so one slow response does not page you.
2. **Site monitor**
   - Type: HTTP(s).
   - URL: `https://nx.sa/`
   - Interval and failure threshold: same as the Hub monitor.
   - This one separates "the site is down" from "only the Hub is down": if the
     Hub monitor alerts and the site monitor does not, the static site is
     still serving and the problem is the Hub app or its database.

## Manual step 4: alert channels and a test alert

1. In the monitor service, add two alert channels and attach both to both
   monitors:
   - Email to the owner's inbox.
   - One fast channel that reaches the phone at once: the monitor service's
     mobile app push, Telegram, or WhatsApp, whichever the chosen service
     offers and the owner already uses.
2. Send a test alert from the monitor service to each channel and confirm
   both arrive. Do not skip this: an untested channel is not an alert.
3. Optional end-to-end test, only with the owner's approval and in a quiet
   minute: pause the Hub app in Coolify, wait for the Hub monitor to alert on
   both channels, then start it again and confirm the recovery message. The
   site monitor must stay green during this test.

## Reading an alert

| Signal | Meaning | First move |
|---|---|---|
| Hub monitor down, site monitor up | Hub app or its database is down; static site still serves | Coolify: Hub app logs, `[health]` lines, database service state |
| Both monitors down | Server, network or DNS level problem | Coolify host itself, then DNS |
| `health.problem` notice in the panel or email | Hub is up but a dependency check failed | `/admin` → النظام → حالة المنصة names the check and the fix |
| Coolify marks the Hub unhealthy | `/api/health` failed 3 times in a row | Hub logs; check the database service before restarting anything |
