# Deploying the NX Business Hub on nx.sa (D-14: one domain, paths only)

Status: **instructions only.** Nothing here has been applied to production. Each
production step below needs the owner's explicit approval (CLAUDE.md hard rules).

## Target URLs

| Path on `https://nx.sa` | Served by |
|---|---|
| `/ar/*`, `/en/*` | static site (unchanged) |
| `/{ar,en}/blog/*` | NX Blog (unchanged) |
| `/admin/` | Hub control panel (UI) |
| `/api/hub/*` | Hub admin API used by the panel |
| `/landing/`, `/landing/en/`, `/landing/{slug}/`, `/landing/sitemap.xml` | Hub landing engine |
| `/mcp` | Hub MCP server (Claude and other MCP clients) |
| `/go/{code}` | branded short links (M3) |
| `/t/e`, `/t/consent` | first-party tracking beacon and tracking opt-out (M3) |
| `/affiliate` | affiliate program: public page, terms, register, login, dashboard (built in the Hub, M5; today the static page answers) |

No new subdomain is created. The Hub reuses the existing Coolify resource
`api.nx.sa` (the retired NX Partners backend, same `backend/` folder and
database). Visitors never see that host: the site nginx proxies the Hub paths to it,
exactly as it does for the blog at `blog.nx.sa`.

## 1. Point the existing api.nx.sa resource at the Hub (Coolify)

1. Resource `api.nx.sa`: base directory `/backend`, Docker Compose location
   `/docker-compose.yaml`, branch `claude/project-thread-kbhxcd` until PR #2 merges,
   then `main`.
2. Environment: keep the existing variables (`DB_PASSWORD`, `SESSION_SECRET`,
   `IP_SALT`, `WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) and add:
   - `MCP_TOKEN`: 64 hex characters, for the Claude connector (role `ai_agent`: manages everything except money, users and knowledge approval)
   - `HUB_PROXY_SECRET`: 64 hex characters; the **same value** goes on the site resource (step 2)
   - `RESEND_API_KEY` (optional): transactional email. Preferred: enter it in /admin → الإعدادات →
     البريد الإلكتروني (sealed in the database, with a test send); the env var is only a fallback.
   - R2 keys for media upload (admin and MCP): see "Media on R2" below.
   - R2 keys for direct media upload: enter them in /admin → الإعدادات → التخزين والوسائط
     (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` are an env fallback).
   - `ADMIN_PASSWORD` must be at least 10 characters.
3. Deploy. On start the container runs the migrations: the nine legacy tables are
   dropped (migration 009) and the Hub tables are created in the same database.
4. **Check:** `https://api.nx.sa/api/health` answers `"ok":true`; `https://api.nx.sa/admin/`
   shows the login and accepts `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## 2. Route the paths from the site nginx (merge of PR #2, approval needed)

Already in `nginx.conf` on the branch, so merging PR #2 deploys it:

- `location ~ ^/(admin|landing|affiliate|mcp|go|t|pay|api/hub|api/aff|site/_preview)(/|$)` proxies to
  `https://api.nx.sa` (variable + resolver, so the site starts even if the Hub is down;
  `Host api.nx.sa` so its Traefik routes the request).
- `location ~ ^/(ar|en)/([a-z0-9-]+/)*$` (owner 6.28) asks the Hub first for every page of
  the main site, with `proxy_intercept_errors` and `error_page 404 500 502 503 504 =
  @static_page`: the Hub answers only for a site page published in `/admin → صفحات الموقع`;
  anything else, and any Hub error or a 2 s connect timeout, is served from the static files
  as before. Blog paths (`^~ /ar/blog`, `^~ /en/blog`) never reach it. See SITE_PAGES.md.
- The api.nx.sa Traefik rewrites `X-Forwarded-For`, so nginx sends the visitor IP in
  `X-NX-Client-IP` together with `X-NX-Proxy-Secret`. The Hub trusts that IP only when
  the secret matches its own `HUB_PROXY_SECRET`. The header comes from
  `deploy/nginx/hub-proxy.conf.template`, rendered at container start by the nginx
  image (`envsubst`). **Add `HUB_PROXY_SECRET` to the site's Coolify resource** with the
  Hub's value (hex only); without it the site works but every visitor shares one IP
  for rate limits.
- Server-level 301s for the retired pages (before the language rewrites, and
  `affiliate` removed from those rewrites):
  `/ar|en/affiliate/admin*` → `/admin/`, `/ar/affiliate/portal` → `/affiliate/dashboard/`
  (English adds `?lang=en`), `/ar|en/affiliate/{register,login,forgot,reset}` →
  `/affiliate/{same}/`, `/ar/affiliate/*` → `/affiliate/`, `/en/affiliate/*` →
  `/affiliate/en/`, `/ar|en/legal/affiliate-terms/` → `/affiliate/terms/` and
  `/affiliate/en/terms/`. Query strings (`?ref=`, UTM) are kept.

Checked locally with nginx 1.24 (`nginx -t` and every redirect above) against a local Hub.

**Site forms and referral capture (M8):** `assets/js/nx-form.js` now posts every
site lead (contact wizard, product request) to `/landing/_form/site-request`
(the form is seeded by migration 008 and editable in `/admin/#/forms`), next to
the Zoho post. `assets/js/nx.js` sends one `/t/e` beacon when a page is opened
with `?ref=` or campaign parameters. Both are same-origin, so they need the Hub
location above; the legacy `api.nx.sa` API is no longer called by the site.

The Hub sets its own security headers (CSP on `/admin`, `noindex` on admin and
previews, caching on public pages). Session cookies are `HttpOnly`, `Secure`,
`SameSite=Strict` on `nx.sa`.

## 3. After routing

- Add `https://nx.sa/landing/sitemap.xml` to the site's `robots.txt` / Search Console.
- Connect Claude: MCP URL `https://nx.sa/mcp` with `Authorization: Bearer <MCP_TOKEN>`
  (or a token created in `/admin/#/tokens`).
- Set the approved WhatsApp number in `/admin/#/settings` (WhatsApp CTAs cannot
  pass the quality gate without it).
- Review the affiliate program texts and terms in `/admin/#/affiliate-program`
  (commission and payout text stay empty until you fill them).
- Approve knowledge entries (prices, testimonials, statistics) in `/admin/#/knowledge`.

## Rollback

Revert the merge of PR #2 and redeploy the site: the static site and blog are
unaffected. The Hub database is kept.

## 2026-12-12 update (PR #3)

- The site's nginx now also proxies `/pay` (Tap return page). Redeploy the **site** resource after the merge.
- Tap and Claude API keys are entered in /admin → الإعدادات, not as env vars. Optional env: `SETTINGS_ENCRYPTION_KEY` (otherwise derived from `SESSION_SECRET`; changing either makes stored keys unreadable, so re-enter them).
- Migrations 010 (gateway_charges) and 011 (ai_jobs) run automatically on Hub start.

## Media on R2 (media.nx.sa)

The Hub and the blog share one public R2 bucket, `nx-media`: blog files under `blog/`, Hub files
under `hub/`. Its public address is `https://media.nx.sa`. Because nx.sa's DNS is not hosted on
Cloudflare, R2 cannot serve that name itself; the site nginx serves it from the bucket's public
r2.dev address (`deploy/nginx/media.conf.template`). `media.nx.sa` already resolves to the same
server as nx.sa.

1. **Site resource (nx.sa) in Coolify:** add `https://media.nx.sa` to its domains (next to
   `https://nx.sa`) so Traefik issues the certificate. `R2_PUBLIC_ORIGIN` defaults to the
   bucket's r2.dev host in the Dockerfile; set it only if the bucket's public URL changes.
   Redeploy.
2. **Hub resource (api.nx.sa):** R2 keys, either in /admin → الإعدادات → التخزين والوسائط or as
   env vars with the blog's names and values: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=nx-media`, `R2_PUBLIC_URL=https://media.nx.sa`, plus
   `R2_OLD_PUBLIC_URLS=https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev`. Do not copy the
   blog's `R2_PREFIX` (the Hub keeps its own `hub/` folder). Redeploy.
3. **Blog resource (blog.nx.sa):** once `https://media.nx.sa/blog/...` opens in a browser, set
   `R2_PUBLIC_URL=https://media.nx.sa` and
   `R2_OLD_PUBLIC_URLS=https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev`; the blog rewrites old
   links when it builds. Redeploy.
4. Check: `curl -I https://media.nx.sa/blog/<any file>` answers 200 with `X-Cache`, and
   /admin → الإعدادات → التخزين والوسائط → اختبار the connection.

Static site files in `assets/` (including the large videos and the delivery PDF) are still served
from the site image. Moving them to R2 changes the URLs of live pages, so it is a separate step
after media.nx.sa is verified live (`import_media_from_url` with the `/assets/...` path, then point
the pages at the new URL). New media is not added to the repository.
