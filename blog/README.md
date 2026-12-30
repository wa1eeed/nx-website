# NX Blog

The NX Solutions blog at **https://nx.sa/ar/blog/** and **https://nx.sa/en/blog/**.
There is no admin panel and no database: articles are written, edited and
published from a chat in Claude or ChatGPT through an MCP connector.

```
Claude / ChatGPT ──MCP──▶ blog.nx.sa/mcp/<token>   (this app, own Coolify resource)
                              │  saves the article to R2 (private bucket nx-blog-content)
                              │  keeps every previous version in history/
                              │  rebuilds the static pages (under a second): live at once
                              │  stores images/video/PDF on R2 (public bucket nx-media)
                              ▼
visitor ──▶ nx.sa/ar/blog/... ──(site nginx proxies)──▶ this app's static pages
media   ──▶ media.nx.sa/blog/...                         (R2, never this server)
```

- **Storage:** articles live in a **private** R2 bucket (`nx-blog-content`, no
  public domain, so drafts stay private); media in the public bucket
  (`nx-media` on `media.nx.sa`). The server only keeps a working copy, restored
  from R2 on every start, so a redeploy or a new server loses nothing. Nothing
  is committed to GitHub.
- **Pages:** generated from Markdown with the site's own design (`/assets/css/nx.css`),
  header and footer, read from `nx.sa/{ar,en}/contact/` every few minutes, so
  nav changes on the site show up here automatically (`shell/` holds a bundled
  fallback copy).
- **SEO:** canonical + hreflang (AR/EN pairs share a slug), BlogPosting,
  BreadcrumbList and FAQPage JSON-LD, Open Graph/Twitter cards, RSS per language,
  sitemap at `/ar/blog/sitemap.xml` (listed in `robots.txt`).
- **Drafts:** new articles are drafts with a private, unguessable, `noindex`
  preview link (`/{lang}/blog/_preview/<key>/<slug>/`).
- **Scheduling:** `publish_post` with a future `publishAt`; the app checks every
  `SYNC_MINUTES` (default 10).
- **History:** every save keeps the previous version; `list_versions` and
  `restore_version` bring any of them back, including deleted articles.

## MCP tools

`get_blog_guide` (editorial guide, categories, brand) · `list_site_pages` ·
`list_posts` · `get_post` · `create_post` (draft) · `update_post` (fields, full
body, or find/replace edits) · `publish_post` (now or scheduled) ·
`unpublish_post` · `delete_post` · `render_image` (HTML → PNG/JPEG on R2) ·
`get_media_upload_url` (one-time R2 upload link) · `import_media_from_url` ·
`upload_media_base64` (small files; MP3 podcast audio up to 12 MB) · `list_media` · `list_versions` ·
`get_version` · `restore_version` · `preview_post` (shows unsaved text) · `blog_status`.

**Podcast episodes:** upload an MP3 with `upload_media_base64`
(`contentType: audio/mpeg`, up to 12 MB), then set the article fields
`podcastUrl` (the returned URL), `podcastTitle` and `podcastSeconds` with
`create_post`/`update_post`. The episode appears as an unmistakable audio strip at the top of the
article, before the cover and body, in both languages: a big round brass
play button with a soft pulsing ring, visible waveform bars that dance
while playing and fill with progress, the episode duration, and a seek
bar shown from the start, so it never reads as a picture. Motion respects
`prefers-reduced-motion`. It takes the player slot over the generated
article audio when both exist.

The editorial guide the assistant follows is `src/guide.md`. Edit it to change
the voice, structure or rules; it is served by `get_blog_guide`.

---

## Go-live

### 1) Cloudflare R2 (two buckets)

1. Cloudflare dashboard → **R2** → **Create bucket** → `nx-media` (images, video, PDF).
2. `nx-media` → **Settings → Custom Domains → Connect domain** → `media.nx.sa`.
   (This needs the `nx.sa` DNS zone on Cloudflare. If it is not, turn on the
   bucket's **Public Development URL** (`https://pub-….r2.dev`) to start, and
   use it as `R2_PUBLIC_URL`; move to `media.nx.sa` later. When you move, set
   `R2_PUBLIC_URL=https://media.nx.sa` and `R2_OLD_PUBLIC_URLS=<the r2.dev URL>`:
   links in existing articles are rewritten automatically.)
   nx.sa's DNS is not on Cloudflare, so the blog stays on the r2.dev URL
   (owner 6.47). The NX Business Hub uses the same bucket and URL under `hub/`.
   See `docs/admin/DEPLOY_HUB.md` → "Media on R2".
3. **Create bucket** → `nx-blog-content` (the articles). Leave it **private**:
   no custom domain, no public URL.
4. R2 → **Manage API tokens → Create API token** → permission **Object Read &
   Write**, applied to **both** buckets. Keep the **Access Key ID**, the
   **Secret Access Key** (shown once) and your **Account ID**.

### 2) (no GitHub token needed)

Articles are stored on R2, so the app never writes to GitHub.

### 3) Coolify resource

1. Coolify → same project → **+ New → Application** → this repository, branch `main`.
2. **Build pack: Dockerfile**, **Base directory: `/blog`**, port **3000**.
3. Domain: `https://blog.nx.sa` (DNS `A`/`CNAME` for `blog.nx.sa` → the server).
4. **Watch paths** (Configuration → General → Build), so only blog code
   changes redeploy the blog:
   ```
   blog/**
   ```
5. Environment variables:
   ```
   MCP_TOKEN=<openssl rand -hex 24>
   R2_ACCOUNT_ID=<account id>
   R2_ACCESS_KEY_ID=<access key id>
   R2_SECRET_ACCESS_KEY=<secret access key>
   R2_BUCKET=nx-media
   R2_CONTENT_BUCKET=nx-blog-content
   R2_PUBLIC_URL=https://media.nx.sa
   ```
   Optional: `SITE_URL` (default `https://nx.sa`),
   `APP_HOST` (default `blog.nx.sa`), `SYNC_MINUTES` (default `10`),
   `PREVIEW_SECRET` (defaults to `MCP_TOKEN`).

   Article audio (optional): a natural-voice MP3 is made with Azure AI Speech
   when an article is published or its text changes, stored on R2 and shown as
   a player. Create a Speech resource in the Azure portal and add:
   ```
   AZURE_SPEECH_KEY=<key 1 of the Speech resource>
   AZURE_SPEECH_REGION=<its region, e.g. uaenorth or westeurope>
   ```
   Optional voices: `TTS_VOICE_AR` (default `ar-SA-HamedNeural`, or
   `ar-SA-ZariyahNeural`) and `TTS_VOICE_EN` (default `en-US-AndrewNeural`).
   Without these the article shows no listen button. Existing articles get
   their audio automatically after the next deploy.
6. No persistent storage is needed: articles are restored from R2 on start.
7. Deploy. Check `https://blog.nx.sa/healthz` → `{"ok":true,...}`.

### 4) The website (this repo's root)

Merging the blog PR changes these things on the live site:
- `nginx.conf`: `/ar/blog` and `/en/blog` are proxied to `https://blog.nx.sa`.
- `robots.txt`: blog sitemap + previews disallowed.
- Footer: a Blog / المدونة link on every page with a Company column.

Redeploy the static site after merging. Recommended **watch paths** for the
static site, so blog code changes do not redeploy it:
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
Without R2 credentials the app works on the local `blog/content/` folder only
(git-ignored), and reads the header/footer and sitemap from this repo.

## Content format

`posts/<slug>/<lang>.md` in the content bucket (and in the local working copy):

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
