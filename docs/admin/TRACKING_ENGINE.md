# Tracking engine (Spec §39–§41, §19)

- **Entry points:**
  - Server-side touch on `/landing/{slug}?…` (works without JS)
  - `/go/{code}` short links
  - `/t/e` beacon (page_view, cta_click, scroll_depth 25/50/75/100, form_start, outbound_click)
  - `/t/wa` for WhatsApp reference codes
  - `/t/consent` for opt-out
- **Static site and blog:** `nx.js` sends one `/t/e` page_view on every page with its path, title, query and
  referrer (owner 6.58; before that only when the page opened with `?ref=`, UTM or click ids). Reports: [ANALYTICS.md](ANALYTICS.md).
- **Location:** a new visit stores country and city from the bundled GeoLite database (`core/geo.js`); the IP is not stored.
- **Records:**
  - `visitors`: first-party `nx_vid` cookie, default 180 days
  - `visits`: a session window of 30 minutes, configurable
  - `tracking_events`, `affiliate_attributions`, `attribution_touchpoints`
- **Filtering:** bots are classified by user agent. Suspicious bursts per hashed IP are capped (default 20 per hour). Both are stored but excluded from reports and attribution.
- **Caching:** plain page responses stay public-cacheable. A response that sets a visitor cookie is `private, no-store`. HTML is identical with or without tracking parameters, and the canonical URL never carries them (§55).
- **Short links:** destinations must be paths on nx.sa (no open redirect). Parameters and the marketer code are kept. One click is one visit, and history is kept.
- **UTM convention (owner 6.98):** every link the system generates is tagged server-side by
  `modules/tracking/utm.js` under one naming convention — `utm_source` is the platform
  (`x`, `instagram`, `tiktok`, `linkedin`, `facebook`, `threads`, `whatsapp`, `telegram`,
  `email`, `copy`, `native`; Buffer's `twitter` service is named `x`, matching the manual
  tracking-link builder), `utm_medium` is how it left (`social` for daily social posts,
  `blog-share` for article-sharing posts, `share-button` for blog share/copy buttons), and
  `utm_campaign` is the offer/article slug the link points at (the landing campaign key
  without the `-en` suffix, so both languages roll up into one campaign; other site paths
  use their path segments, the home page is `home`). Tagging happens at
  `submit_social_posts`, on post edit in /admin, again idempotently at Buffer delivery
  (covers posts approved before tagging), and in the blog share buttons
  (`blog/src/templates.js`). It is idempotent: existing `utm_*` values are never
  overwritten, other parameters and the hash are preserved, and external links, `/go/…`
  short links (already attributed), admin/API paths and canonical/og URLs are never
  tagged. The executor writes clean links; attribution does not depend on it. Manual
  tracking links keep their own parameters and record the same visit fields, so automatic
  and manual links appear together, without duplication, in the analytics UTM tree
  (source → medium → campaign, with leads) and in landing-page performance (source /
  medium / campaign with visits and form requests). See [ANALYTICS.md](ANALYTICS.md).
- **Link destinations (owner 6.57):** a link can point to any page of the site, not only landing pages.
  `GET /api/hub/tracking/destinations` (MCP `list_tracking_destinations`, `tracking.read`, optional
  `lang=ar|en`) returns the pages grouped by section: published landing pages first, then the site
  sections from `site_sections` (home, services, solutions, sectors, work, contact, legal) built from
  the site catalog plus any imported page outside it, then other public pages (`/landing/`,
  `/affiliate/`). In `/admin` the new-link dialog and the link page use a two-step picker: section and
  language, then a dropdown of that section's pages, with a "custom path" option for any other nx.sa
  path. A landing page is sent as `page` (the link joins the page's stats); any other page as
  `destination`. A `destination` equal to `/landing/<slug>/` is tied to that page too. The default
  `utm_campaign` is the landing slug, or the path without the language (`/ar/sectors/fintech/` ->
  `sectors_fintech`).
