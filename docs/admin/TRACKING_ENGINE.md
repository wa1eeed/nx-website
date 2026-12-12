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
