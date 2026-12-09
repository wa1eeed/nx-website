# NX Blog

The NX Solutions blog at **https://nx.sa/ar/blog/** and **https://nx.sa/en/blog/**.
There is no admin panel and no database: articles are written, edited and
published from a chat in Claude or ChatGPT through an MCP connector.

```
Claude / ChatGPT ──MCP──▶ blog.nx.sa/mcp/<token>   (this app, own Coolify resource)
                              │  writes blog/content/posts/<slug>/<lang>.md
                              │  commits + pushes to GitHub (full history)
                              │  rebuilds the static pages (under a second)
                              │  stores images/video/PDF on Cloudflare R2
                              ▼
visitor ──▶ nx.sa/ar/blog/... ──(site nginx proxies)──▶ this app's static pages
media   ──▶ media.nx.sa/blog/...                         (R2, never this server)
```

- **Pages:** generated from Markdown with the site's own design (`/assets/css/nx.css`),
  header and footer (read from `ar/contact/index.html` and `en/contact/index.html`
  on every build, so nav changes on the site show up here automatically).
- **SEO:** canonical + hreflang (AR/EN pairs share a slug), BlogPosting,
  BreadcrumbList and FAQPage JSON-LD, Open Graph/Twitter cards, RSS per language,
  sitemap at `/ar/blog/sitemap.xml` (listed in `robots.txt`).
- **Drafts:** new articles are drafts with a private, unguessable, `noindex`
  preview link (`/{lang}/blog/_preview/<key>/<slug>/`).
- **Scheduling:** `publish_post` with a future `publishAt`; the app checks every
  `SYNC_MINUTES` (default 10).
- **Edits on GitHub** (or by anyone else) are pulled in on the same schedule.

## MCP tools

`get_blog_guide` (editorial guide, categories, brand) · `list_site_pages` ·
`list_posts` · `get_post` · `create_post` (draft) · `update_post` (fields, full
body, or find/replace edits) · `publish_post` (now or scheduled) ·
`unpublish_post` · `delete_post` · `render_image` (HTML → PNG/JPEG on R2) ·
`get_media_upload_url` (one-time R2 upload link) · `import_media_from_url` ·
`upload_media_base64` (small files) · `list_media` · `blog_status`.

The editorial guide the assistant follows is `src/guide.md`. Edit it to change
the voice, structure or rules; it is served by `get_blog_guide`.

---

## Go-live

### 1) Cloudflare R2 (media storage)

1. Cloudflare dashboard → **R2** → **Create bucket** → name `nx-media`.
2. Bucket → **Settings → Custom Domains → Connect domain** → `media.nx.sa`.
   (This needs the `nx.sa` DNS zone on Cloudflare. If it is not, turn on the
   bucket's **Public Development URL** (`https://pub-….r2.dev`) to start, and
   use it as `R2_PUBLIC_URL`; move to `media.nx.sa` later.)
3. R2 → **Manage API tokens → Create API token** → permission **Object Read &
   Write**, scoped to the `nx-media` bucket. Keep the **Access Key ID**, the
   **Secret Access Key** and your **Account ID** (shown on the R2 overview page).

### 2) GitHub token (so articles are saved to this repo)

GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate:
- Repository access: **Only select repositories → `wa1eeed/nx-website`**
- Permissions: **Contents → Read and write** (nothing else)
- Expiration: up to you (set a reminder to rotate it).

The app only ever writes inside `blog/content/`, but GitHub cannot limit a
token to one folder, so keep this token private (Coolify env only).

### 3) Coolify resource

1. Coolify → same project → **+ New → Application** → this repository, branch `main`.
2. **Build pack: Dockerfile**, **Base directory: `/blog`**, port **3000**.
3. Domain: `https://blog.nx.sa` (DNS `A`/`CNAME` for `blog.nx.sa` → the server).
4. **Watch paths** (Configuration → General → Build), so new articles do not
   rebuild the app:
   ```
   blog/**
   !blog/content/**
   ```
5. Environment variables:
   ```
   MCP_TOKEN=<openssl rand -hex 24>
   BLOG_GITHUB_TOKEN=<fine-grained token from step 2>
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   R2_BUCKET=nx-media
   R2_PUBLIC_URL=https://media.nx.sa
   ```
   Optional: `GIT_BRANCH` (default `main`), `SITE_URL` (default `https://nx.sa`),
   `APP_HOST` (default `blog.nx.sa`), `SYNC_MINUTES` (default `10`),
   `PREVIEW_SECRET` (defaults to `MCP_TOKEN`).
6. Optional: persistent storage mounted at `/data` (faster restarts; without it
   the app re-clones the blog content on start, which takes a few seconds).
7. Deploy. Check `https://blog.nx.sa/healthz` → `{"ok":true,...}`.

### 4) The website (this repo's root)

Merging the blog PR changes three things on the live site:
- `nginx.conf`: `/ar/blog` and `/en/blog` are proxied to `https://blog.nx.sa`.
- `robots.txt`: blog sitemap + previews disallowed.
- Footer: a Blog / المدونة link on every page with a Company column.

Redeploy the static site after merging. Recommended **watch paths** for the
static site, so publishing an article does not redeploy the whole site:
```
**
!blog/**
```

### 5) Connect Claude and ChatGPT

- **Claude:** Settings → Connectors → **Add custom connector** → name `NX Blog`,
  URL `https://blog.nx.sa/mcp/<MCP_TOKEN>`.
- **ChatGPT:** Settings → Apps & Connectors (developer mode) → **Create** →
  same URL, authentication **None**.

The token is in the URL, so treat the URL like a password. To rotate it, change
`MCP_TOKEN` in Coolify and update the connector URL.

**Uploading files you made in Claude's workspace** (`get_media_upload_url`):
Claude's sandbox only reaches allowed domains. Add
`<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` under claude.ai → Settings →
Capabilities → allowed domains. `render_image` and `import_media_from_url`
need nothing extra, because the server does the upload.

---

## Local development

```bash
cd blog && npm install
BLOG_DEV=1 MCP_TOKEN=dev CHROMIUM_PATH="$(which chromium || which google-chrome)" npm start
# http://localhost:3000/ar/blog/   (site assets are served from the repo root)
# MCP: http://localhost:3000/mcp/dev
```
Without `BLOG_GITHUB_TOKEN` the app works on the local `blog/content/` folder and
never commits or pushes.

## Content format

`blog/content/posts/<slug>/<lang>.md`:

```markdown
---
title: ...
description: ...
category: government-integration
tags: [نفاذ, الفوترة الإلكترونية]
cover: https://media.nx.sa/blog/2026/12/cover-ab12cd.png
coverAlt: ...
status: draft | published
date: 2026-12-14T06:00:00Z
updated: ...
faq:
  - q: ...
    a: ...
cta: { title: ..., text: ..., label: ..., href: /ar/solutions/... }
---

Lead paragraph...

## Section
```

Categories (fixed, see `src/config.js`): digital-transformation, fintech,
government-integration, compliance, ecommerce, automation, customer-experience,
logistics, business-growth, tech-news.
