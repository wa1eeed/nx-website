# Landing Page Architecture
Version: 1.0 · Spec §04–§06, §21, §27 · Decisions D-02…D-05, D-11 in docs/admin/MASTER_IMPLEMENTATION_PLAN.md

- **Single source:** a page is one row in `landing_pages` with a JSON document (`doc`) validated against
  the component schemas. The live page renders from `published_snapshot`; edits change the working copy
  only, so drafting never breaks a live campaign.
- **No rebuilds:** pages are server-rendered per request by the Hub and cached in memory; every write
  invalidates the cache. Creating, editing or publishing never needs a deploy.
- **URLs:** hub `/landing/` (Arabic) and `/landing/en/`; page `/landing/{slug}/`. Each page has one language;
  translations share `translation_group` (hreflang). Renamed slugs keep a 301 from the old slug.
  `landing.nx.sa` and `www.landing.nx.sa` 301 to the same path with the query string intact.
- **Canonical:** always `{SITE_URL}/landing/{slug}/` without parameters. Tracking and affiliate
  parameters never change the HTML, so the page is cache-safe and never leaks visitor data.
- **Security:** content is data, not markup. All text is escaped; only `**bold**`, `*italic*` and
  `[label](link)` are allowed inline; links must be site paths or https; media must come from
  `media.nx.sa` or `/assets/`. No custom HTML, CSS or JavaScript can be injected.
- **Separation:** AI creates content and configuration through MCP; the backend renders, stores, tracks
  and enforces rules. No AI call happens when a visitor opens a page.
- **Statuses:** draft, scheduled, published, archived, expired. Visibility (public/unlisted), indexing
  (index/noindex), featured, category, publish date and expiry are independent settings.
- **Expiry:** `unlist_and_notice` (page stays reachable with an "ended" notice, noindex, out of the hub,
  sitemap and affiliate library), `redirect` (to a site path, query preserved) or `archive` (410).
