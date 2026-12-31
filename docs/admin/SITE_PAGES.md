# Site pages (owner 6.28, roadmap D-22)

The main site's own pages (home, services, solutions, sectors, work, contact, legal) are brought
under the control panel one by one, so they can be edited from `/admin → صفحات الموقع` and through
MCP, without a code change or a deploy. Landing (offer) pages stay in their own module
([CONVERSION_ENGINE.md](CONVERSION_ENGINE.md)).

Code: `backend/src/modules/site/` (`catalog.js`, `doc.js`, `service.js`, `public.js`).
Tables: `site_sections`, `site_pages`, `site_page_revisions` (append-only), `site_page_previews`
(migration `015_site_pages.sql`).

## Lifecycle

| Step | What happens |
|---|---|
| Catalog | `catalog.js` lists every static page (88 today) with its section. `/admin` and `list_site_pages` show them all with a status: `not_imported` (still the static file), `draft`, `published`, `changed` (the draft differs from live). |
| Import | `import_site_page {path}` reads the static page (the repository file in development, the live page in production) and turns it into a document: the head becomes fields, the content between the site header and footer becomes **blocks** of the site's own markup, one per top-level section (`hero`, `trust`, `services`, `why`, `sectors`, `work`, `band`, `proc`, `faq`, `contact` for the home page). Nothing is rewritten, so the design stays identical. |
| Edit | `update_site_page` (or the page screen in `/admin`): head fields (title, description, keywords, Open Graph, X, JSON-LD), `body_class`, `nav_active`, scripts, styles (page stylesheets after `nx.css`, `/assets/css/*.css` only, for a page redesign), and block operations `update_block`, `replace_text` (exact text inside one block: the cheapest edit), `add_block`, `remove_block`, `move_block`, `reorder_blocks`. Atomic, optimistic concurrency with `expected_version`, a revision per save. |
| Preview | `preview_site_page` gives a private, noindex link to the current draft (`/site/_preview/<token>`, 1 to 720 hours, token stored as a hash). |
| Publish | `publish_site_page` (permission `site.publish`) copies the draft to the live version. |
| Serve | nginx asks the Hub first for every `/ar/...` and `/en/...` page. The Hub answers only for a **published** page; anything else returns 404 and nginx serves the static file as before. If the Hub is slow (2 s connect) or down, nginx serves the static file too. |
| History | `list_site_page_revisions`, `restore_site_page_revision` (copies an old version into the draft; publish to put it live), `discard_site_page_draft` (back to the live version). Revisions cannot be changed or deleted. |

## Rendering

The Hub renders the page with the site chrome from `core/site-shell.js` (the same navigation and
footer as every other page, taken from `core/shell/{lang}.html` in the Hub image, never fetched
from the live site, which would feed the Hub its own cached chrome back), the head from the document fields,
`nx.css`, `nx.js` and the page's allow-listed scripts. On a language home page the navigation's
home anchors stay in-page (`#services`), as on the static page. Canonical, `hreflang` (with
`x-default` on the English page) and JSON-LD are kept. Published pages are cached in memory for
60 seconds and the cache is cleared on publish.

## Markup rules (checked on every save)

Blocks are the site's own HTML, so they are **checked, not trusted** (`doc.js → checkHtml`):

- refused tags: `script`, `style`, `iframe`, `frame`, `object`, `embed`, `applet`, `base`, `meta`,
  `link`, `noscript`, `template`, `portal`, `math`, document tags;
- refused attributes: every inline handler (`on*`), `srcdoc`, `formaction`;
- refused URLs: `javascript:`, `vbscript:`, `file:` and `data:` (except base64 raster images), also
  when entity-encoded;
- refused styles: `expression()`, `javascript:`, `behavior`, `-moz-binding`, `@import`;
- tags must be balanced (a block cannot swallow the footer); up to 60 blocks of 120 KB; up to 4 stylesheets and 8 scripts.

Scripts are limited to `/assets/js/*.js`. The site's one inline handler
pattern (`onerror="this.style.display='none'"` on images) is converted on import to
`data-hide-on-error`, handled by `nx.js`.

Some static pages cannot be imported yet, and the import says why: pages with an inline `<script>`
(solutions, commerce, grow, scale, work index, fintech) need it moved to `/assets/js/` first; the
contact pages embed an iframe; a few work pages have unbalanced markup. They are handled as each
section is migrated.

## Permissions

`site.read`, `site.write` (import, edit, restore into the draft, discard), `site.publish`.
Granted to `super_admin`, `marketing_manager` (all three), `marketing_editor` (read, write) and the
MCP identity `ai_agent` (all three, D-23). Every action is audited (`site.page_*`).

## Developing a page (owner 6.29, 6.30)

Importing keeps the page identical; developing it is the next step, done on the draft:

1. **Content pass** through MCP: keyword-led title and answer-first description, an answer-first
   definition block for AEO/GEO, FAQPage JSON-LD matching the visible FAQ, specific CTAs, no em
   dashes, internal links to offers (`/landing`) and the affiliate program. Never new numbers or
   claims that are not approved knowledge.
2. **Redesign**: a page stylesheet in `assets/css/<page>-v2.css` scoped to a body class
   (`hv2` for the home page) and, when needed, a behaviour file in `assets/js/`.
   **Chrome isolation (owner rule, 2026-12-31): a new page must never affect the unified
   site chrome — the main menu (mobile drawer included), header and footer stay exactly as
   they are site-wide.** Page CSS is scoped to the page content only: no universal-selector
   margin/padding reset at page root (`body.<page> *` zeroes chrome container padding), no
   unscoped rules on chrome classes (`.bar`, `.burger`, `.nav-drawer`, `.logo`, `.lang`,
   footer `sft-*` — a page-content ancestor must scope them), no redefinition of `nx.css`
   custom properties (`--ink`, `--line`, `--brand`, ...) on `body`/`html`/`:root` (page
   variables carry a page prefix, e.g. `--lx-*`, or live on content elements), and fixed
   page elements (sticky CTA) hide while the mobile menu is open (`body.drawer-open`).
   Enforced by `backend/test/page-chrome-isolation.test.js`. The draft sets
   `styles`, `scripts` and `body_class`; blocks use the new classes. Reused blocks (work carousel,
   FAQ, form, `.nxv` card) keep their `nx.js` behaviour. The static page and `nx.css` stay as they
   are until the owner approves publishing.
3. **Section templates** (owner 6.35): a section shares one design layer on top of the home's.
   Service pages use `body_class` `p-svc hv2 sv2`, `styles` `home-v2.css` + `service-v2.css`
   and `scripts` `home-v2.js` + `service-v2.js`, with the same block set (hero, trust, answer,
   build, why, proc, after, faq, contact, rel, sticky). The first page of a section is the
   showcase; the rest follow once the owner approves it.
   Superseded for services by owner 6.43: each service gets its own v3 layer. `services/launch` v3:
   `service-launch.css` (body `p-svc hv2 lc`, prefix `lc-`, behaviour `nx-sim.js`), builder
   `hub-content/services-v3/launch.py`, drafts via `services-v3/build-doc.js <repo> <slug>`. Its
   "assemble your platform" picker is pure CSS (`:has`, CSS counters). `services/automation360` v3:
   `service-automation.css` (body `p-svc hv2 au`, prefix `au-`), builder `services-v3/automation360.py`.
   `services/connect` v3: `service-connect.css` (body `p-svc hv2 gc`, prefix `gc-`), builder
   `services-v3/connect.py` (API lines are HTML-escaped into `data-type`).
   `services/grow` v3: `service-grow.css` (body `p-svc hv2 mo`, prefix `mo-`), builder `services-v3/grow.py`.
   `services/scale` v3: `service-scale.css` (body `p-svc hv2 vr`, prefix `vr-`), builder `services-v3/scale.py`.
   All five services are on their own v3 layers; `service-v2` is no longer used by any service page.
   `services/agent-ready` (NX Agent-Ready — Arabic display name «تهيئة خدماتك ومنتجاتك لوكلاء
   العملاء», EN "Preparing your services and products for customer agents", owner 2026-12-31):
   sixth service, LIVE ar/en, own layer `service-agent-ready.css` + `service-agent-ready.js`
   (body `p-svc hv2 arx`, prefix `arx-`), documents
   `backend/site-content/{ar,en}/services/agent-ready.json`; listed on the homepage (six
   services), shell footers, related/cross-link blocks on the other five services, sitemap and
   llms files. Campaign landing pair `/landing/agent-ready/` + `/landing/agent-ready-en/` is
   also LIVE (conversion page; service page carries the detail). Discoverability wording stays
   broad — services/products in a machine-readable format from the services page or catalogue,
   whichever the client has; never catalogue-confined. Hero carries the general animated
   example (services/products toggle): customer agent -> NX verification gateway -> business
   -> owner approval -> audit receipt, with KYA/KYC/KYB checkpoints. No displayed prices:
   scopes are priced after knowing the scope of work, the size of the establishment and the
   development required; the request form measures that scope and submits through
   `window.NXLead` (nx-form.js plumbing, no generic onboarding form host). Claim boundary:
   NX prepares/connects the KYA layer and KYC/KYB routes via official channels or licensed
   providers per sector; never a licensed-provider or direct-government-connection claim.
   Brand rule (owner 6.44): a page's own design may vary, but its colours stay within the NX palette
   (navy `#0A1A2F`/`#144272`, blues `#205295`/`#2C74B3`/`#3E8BD6`, cyan `#5BC8E8`, teal `#136B7E`;
   red only for errors). Hero titles: max ~3rem, Arabic line-height 1.3, no negative letter-spacing.
   Solutions index (`pd-`, builder `hub-content/solutions-index/build.py` + `build-doc.js`) and Our work index (`wx-`, builder `hub-content/work-index/`) follow it: own design each, NX palette, screenshots cropped so no browser bar, client URL or personal name shows.
   Commerce solutions v4 (owner 6.44): each of the nine pages moves off the shared `commerce-v3` template to its own CSS and builder in `hub-content/commerce-v4/` (shared content helpers in `common.py`). Done: `pay-for-saas` (`ps-`), `services` (`fs-`), `booking` (`bz-`), `payouts` (`py-`), `affiliate` (`af-`), `franchise` (`fr-`), `logistics-pay` (`lp-`), `experts` (`xp-`), `market-builder` (`mb-`).
   Solution pages (owner 6.36) keep their own product mock-ups and add the `sol2` layer:
   `body_class` `p-work hv2 sol2`, `styles` = the page's own stylesheet(s) + `home-v2.css` +
   `solution-v2.css`, `scripts` + `home-v2.js` + `solution-v2.js`. Sections carry `data-chap`
   labels for the chapter rail, the hero gets the breadcrumb, an "In short" block follows the
   hero, and a sticky CTA block closes the page.
4. **Pages with inline code** (all moved by 2026-12-13 except `contact`, which embeds an `<iframe>`, and `commerce/marketplace`, which uses `<template>`): an inline `<style>` (head) or `<script>` must move into
   `/assets/css` or `/assets/js` first; the import then carries the page's own stylesheets
   (`/assets/css/*.css` except `nx.css`) and scripts.

## Prepared drafts (owner 6.41)

A redesign that replaces most of a page is written in the repository as a full page document
(`head`, `body_class`, `nav_active`, `blocks`, `scripts`, `styles`) at
`backend/site-content/<lang>/<path>.json` (`/ar/` is `ar/index.json`). The file ships with the Hub
image; MCP `load_site_page_draft {path}` validates it and makes it the page's draft (creating the
page entry if it was never imported), with a revision and an audit entry. Preview and publish as usual.
Small edits still go through `update_site_page`.

Prepared so far: `services/grow`, `services/scale`, `solutions/plate-market`, `work` (index) and
the 8 `work/<slug>` case studies (layer `work-v2`, body class `p-work hv2 sol2 wk2`), and `contact`
(layer `contact-v2`, body class `p-contact hv2 cv2`; its form posts to the Hub form `site-request`), and
`legal/{privacy,terms,refunds,sla}` (layer `legal-v2`, body class `p-legal hv2 lg2 lg-page-<name>`), ar and en.
`sectors/{fintech,healthtech,insurtech,logistics,on-demand,ecommerce,proptech,booking,business-systems,blockchain}` (layer `sector-v2`, body class `p-sector hv2 sc2 sc-<slug>`), ar and en. Each sector has its own accent, signature hero visual, hero variant (split, center, light, band), section layouts (challenges as cards, list, split or dark; build as bento, grid, list or tabs; journey horizontal or vertical) and section order, and links to its matching case study. Built by `hub-content/sectors-v2/build.py` (idempotent) and `build-sector-doc.js`.
`sectors/fintech` v3 (owner 6.43) replaces the shared sector-v2 layout with its own layer (`sector-fintech.css` / `sector-fintech.js`, body class `p-sector hv2 fx`, prefix `fx-`). Every feature is a working simulation driven by small data attributes: `data-cycle` + `data-st` / `data-go` (state machines), `data-tabs` + `data-tab` / `data-pane` (consoles with auto-advance), `data-type` (typing), `data-count` (count-up), `data-seq` (step lighting), `data-filter`. Simulations start when visible and show their final state under reduced motion. Builder: `hub-content/sectors-v3/fintech.py` (+ `page.py`, `icons.py`, `build-doc.js`). `sectors/healthtech` v3: layer `sector-healthtech.css` (body `p-sector hv2 hx`, prefix `hx-`) on the shared behaviour runtime `assets/js/nx-sim.js`, which carries the same data attributes plus `data-toggle`/`data-tg`, `data-inview`, `data-log`, `data-replay` and the `.sim-stick` sticky CTA. Builder `hub-content/sectors-v3/healthtech.py`. `sectors/insurtech` v3: layer `sector-insurtech.css` (body `p-sector hv2 ix`, prefix `ix-`), builder `sectors-v3/insurtech.py`; `nx-sim.js` v2 adds `data-quote="base"`, where range inputs with `data-k` reprice an example quote shown in `[data-q]`. Unsourced figures from the old pages stay off. `sectors/logistics` v3: layer `sector-logistics.css` (body `p-sector hv2 lx`, prefix `lx-`), builder `sectors-v3/logistics.py`; the hero map is inline SVG with `animateMotion` (no script). `sectors/on-demand` v3: layer `sector-on-demand.css` (body `p-sector hv2 od`, prefix `od-`), builder `sectors-v3/on_demand.py`. `sectors/ecommerce` v3: layer `sector-ecommerce.css` (body `p-sector hv2 ec`, prefix `ec-`), builder `sectors-v3/ecommerce.py`. `sectors/proptech` v3: layer `sector-proptech.css` (body `p-sector hv2 pt`, prefix `pt-`), builder `sectors-v3/proptech.py`. `sectors/booking` v3: layer `sector-booking.css` (body `p-sector hv2 rz`, prefix `rz-` because nx.css already owns `bk-`), builder `sectors-v3/booking.py`. `sectors/business-systems` v3: layer `sector-business-systems.css` (body `p-sector hv2 os`, prefix `os-`), builder `sectors-v3/business_systems.py`. `sectors/blockchain` v3: layer `sector-blockchain.css` (body `p-sector hv2 bc`, prefix `bc-`), builder `sectors-v3/blockchain.py`; its fit check is pure CSS (`:has(input:checked)`). All ten sectors are now on their own v3 layers; sector-v2 is no longer used by any sector page.
`solutions/commerce/<slug>` for the 9 Smart Commerce solutions (layer `commerce-v3`, body class `p-sol hv2 cm3 cm-<slug>`): each picks its own hero (dark, light or center), hero visual (phone, card, ticket, receipt or wallet), story layout (rail, vline, feed or stack), money board (bars, donut, stack or flow, with the 1 / 100 / 1,000 transactions switch) and capability layout (grid, list or accordion). Content comes from the earlier pages (`hub-content/solutions-v3/commerce.json`), built by `engine.py` and `build-doc.js`. `solutions/commerce` (hub, `hub.py`) adds a capability matrix built from the same data. `solutions/commerce/marketplace` keeps its own flagship design (v2 type, no `<template>`, so it imports).
`solutions` (index) and `solutions/delivery` keep their own designs and gain the v2 type layer (body class `p-work hv2`, `home-v2.css`), a keywords meta, no em dashes, and no delivery-time promise ("running in days" removed: timelines are given only after review).

## Tracking and search verification (owner 6.38)

The ids live in one setting (`hub_pixels`), edited in /admin (Settings, tracking card) or with MCP
`update_tracking_pixels`. On a **published** site page the Hub renders:

- `<meta name="google-site-verification">` / `<meta name="msvalidate.01">` when the Search Console
  or Bing token is set (paste the token or the whole meta tag; only the content is kept);
- `data-nx-px` on `<body>` plus `/assets/js/nx-consent.js` when any analytics or ad id is set. The
  script sets Google Consent Mode v2 defaults to denied, starts GTM/GA4 at once (cookieless until
  consent), shows the consent banner, loads ad pixels only after "Accept", treats Global Privacy
  Control as a decline, and maps the request form's `nx:lead` event to Lead / `generate_lead`.
  The site's own GTM container from the shell moves under this layer instead of loading twice.

With no ids set, pages render with the shell's GTM snippet as before. Previews never carry any of it.
Any element with `data-nx-consent` reopens the banner (for a footer "Cookie settings" link).

## Roadmap

1. Home page (`/ar/`, `/en/`): imported, content pass done, v2 design in review.
2. Section by section (owner 6.35: services, then solutions, then sectors; one showcase page
   first): services started with "Platform development" (`/services/launch/`). Then work, contact, legal (move inline scripts to
   `/assets/js/` where needed).
3. Shared header and footer as editable site settings.
4. A visual builder on top of the same blocks.

## Site offers (owner 6.152)

A solutions, sectors or services page can be selected as an offer without importing or editing it: `/admin` → صفحات الهبوط (`#/pages`) → «عروض من صفحات الموقع» (moved there by owner 6.153; editing still requires `hub.manage`). The offer row (`site_offers`, one per language, ar/en pair auto-created) carries the service name, summary, image URL, commission percentage and hub/portal toggles. Hub-enabled offers merge into `/landing/` (card links to the site page); portal-enabled offers appear on the affiliate public page and in the marketer portal with a tracked link. See OWNER_DECISIONS 6.152.
