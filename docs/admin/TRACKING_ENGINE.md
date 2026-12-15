# Tracking engine (Spec §39–§41, §19)

- **Entry points:**
  - Server-side touch on `/landing/{slug}?…` (works without JS)
  - `/go/{code}` short links
  - `/t/e` beacon (page_view, cta_click, scroll_depth 25/50/75/100, form_start, outbound_click)
  - `/t/wa` for WhatsApp reference codes
  - `/t/consent` for opt-out
- **Static site:** `nx.js` sends one `/t/e` page_view when a page opens with `?ref=`, UTM or click ids.
- **Records:**
  - `visitors`: first-party `nx_vid` cookie, default 180 days
  - `visits`: a session window of 30 minutes, configurable
  - `tracking_events`, `affiliate_attributions`, `attribution_touchpoints`
- **Filtering:** bots are classified by user agent. Suspicious bursts per hashed IP are capped (default 20 per hour). Both are stored but excluded from reports and attribution.
- **Caching:** plain page responses stay public-cacheable. A response that sets a visitor cookie is `private, no-store`. HTML is identical with or without tracking parameters, and the canonical URL never carries them (§55).
- **Short links:** destinations must be paths on nx.sa (no open redirect). Parameters and the marketer code are kept. One click is one visit, and history is kept.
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
