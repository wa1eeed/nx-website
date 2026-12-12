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

No subdomain is created. The Hub has no public hostname of its own; nginx reaches
it on the Coolify network (or its private Coolify-generated URL).

## 1. Create the Hub resource (Coolify)

1. New resource from this repository, base directory `backend/`, Dockerfile build.
2. Attach a PostgreSQL 16 database (Coolify service). Set `DATABASE_URL`.
3. Environment:
   - `NODE_ENV=production`, `PORT=4000`
   - `SITE_URL=https://nx.sa` (canonical, no www — D-02)
   - `PUBLIC_ORIGIN=https://nx.sa`
   - `SESSION_SECRET`, `IP_SALT`, `WEBHOOK_SECRET`: long random values
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD`: first super admin for `/admin` (password at least 10 characters; remove it after first login)
   - `MCP_TOKEN`: long random value for the Claude connector (role `ai_agent`, cannot publish)
4. Deploy. The container runs `npm run migrate` (legacy baseline + Hub migrations) and starts.
5. **Pre-production check:** open the private Coolify URL: `/api/health`, `/admin/`
   (log in, create a draft page, preview it), `/landing/`. Nothing is public yet.

## 2. Route the paths from the site nginx (approval needed)

Add to `nginx.conf` next to the blog locations (same variable + resolver pattern,
so nginx still starts if the Hub is down). Replace `HUB_UPSTREAM` with the Hub's
internal address on the Coolify network (for example `http://nx-hub:4000`) or its
private Coolify URL.

```nginx
location ~ ^/(admin|api/hub|api/aff|landing|affiliate|mcp|go|t)(/|$) {
    set $nx_hub HUB_UPSTREAM;
    proxy_pass $nx_hub;
    proxy_set_header Host nx.sa;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
    proxy_http_version 1.1;
    proxy_connect_timeout 5s;
    proxy_read_timeout 60s;
    client_max_body_size 2m;
}
```

**`/affiliate` today:** the site nginx rewrites `/affiliate` and `/affiliate/...` to
`/$lang/affiliate/` (the legacy static pages, lines 66–67 of `nginx.conf`). The
Hub location above must sit **before** those rewrites, and `affiliate` is removed
from the two rewrite lists, otherwise the old pages keep answering. The old
`/ar/affiliate/` and `/en/affiliate/` pages then get a 301 to `/affiliate/` and
`/affiliate/en/`. The old pages were deleted in M8 (owner approval, 2026-12-12), so these redirects are required at cut-over.

Old affiliate URLs → new routes (M8, add with the Hub location, before the rewrites):

```nginx
location ~ ^/(ar|en)/affiliate/(admin|admin-login)(/.*)?$ { return 301 /admin/; }
location ~ ^/ar/affiliate/portal(/.*)?$  { return 301 /affiliate/dashboard/; }
location ~ ^/en/affiliate/portal(/.*)?$  { return 301 /affiliate/dashboard/?lang=en; }
location ~ ^/ar/affiliate/(register|login|forgot|reset)/?$ { return 301 /affiliate/$1/$is_args$args; }
location ~ ^/en/affiliate/(register|login|forgot|reset)/?$ { return 301 /affiliate/$1/?lang=en; }
location ~ ^/ar/affiliate/?$ { return 301 /affiliate/$is_args$args; }
location ~ ^/en/affiliate/?$ { return 301 /affiliate/en/$is_args$args; }
location ~ ^/ar/legal/affiliate-terms/?$ { return 301 /affiliate/terms/; }
location ~ ^/en/legal/affiliate-terms/?$ { return 301 /affiliate/en/terms/; }
```

`$is_args$args` keeps `?ref=` and UTM parameters on the redirect. Site links were
already moved to the new paths in M8, so these redirects only serve old bookmarks
and shared links.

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

Remove the nginx location and redeploy the site: the static site and blog are
unaffected. The Hub database is kept.
