# Analytics 360 (Spec §19, §54; owner 6.58)

`/admin` → التحليلات is one view of all nx.sa traffic: site pages, `/landing` pages, the `/affiliate`
page and the blog. It answers "which page was visited, from where, by which campaign, and what
happened next" for any period, and links traffic to leads, customers and collected money.

Code: `backend/src/modules/analytics/explorer.js` (360 view, visit feed, visitor journey) and
`backend/src/modules/analytics/service.js` (funnel and breakdowns, unchanged). Everything is SQL over
the operational tables (`visits`, `tracking_events`, `hub_leads`, `payment_records`). No sampling,
no estimates, no AI.

## What is recorded

| Where | What | How |
|---|---|---|
| Every site and blog page (`assets/js/nx.js`) | one `page_view` with `path`, `title`, query string and referrer | `POST /t/e`, same origin. Before 6.58 only visits with `ref`/UTM/click ids were sent. |
| `/landing/*`, `/affiliate` (`landing.js`) | `page_view`, `cta_click`, `scroll_depth`, `form_start`, WhatsApp | `POST /t/e`, `/t/wa` |
| Short links `/go/{code}` | `short_link_click` and the visit | server side |
| Each visit (session) | entry path, referrer host, all UTM fields, click ids, tracking link, user agent, **country and city** | country/city from the bundled GeoLite database (`core/geo.js`) when the visit starts. No external call; the IP address is never stored (only the salted hash that already existed). Migration `024_analytics_360.sql`. |

Opted-out visitors (`nx_track=0`) and Global Privacy Control are honoured by the server: they get no
visitor id and no attribution. Bots (user agent) are stored but excluded from every report.

## Definitions

- **Day:** a Riyadh day (`Asia/Riyadh`). Periods are inclusive (`from`, `to`).
- **Visit:** a session; a new UTM source or tracking link starts a new visit (`hub_tracking.session_minutes`).
- **Page views:** `page_view` events; a visit recorded only server side counts its entry page once.
- **Bounce:** a visit with at most one page view and no CTA click, form start, form submit, WhatsApp or outbound click.
- **Duration:** last activity minus start of the visit (one-page visits count 0 s).
- **New / returning visitor:** new when the visitor's first visit is inside the period.
- **Leads:** spam and duplicates excluded, each lead once. With a traffic filter, a lead counts only if its own visit matches the filter.
- **Money:** collected SAR (confirmed payments minus refunds) by payment date.
- **Comparison:** the previous period of the same length, immediately before `from`.

## Channels

Fixed rules, first match wins:

1. `affiliate`: the visit carries a marketer touch (`attribution_touchpoints`).
2. `paid`: `utm_medium` is cpc/ppc/paid/paid_social/display/cpm/ads/banner, or a gclid/fbclid/ttclid/msclkid/twclid.
3. `email`: `utm_medium` is email/e-mail/newsletter (e.g. the iSales emails).
4. `ai`: `utm_source` or referrer is ChatGPT, OpenAI, Perplexity, Claude, Gemini, Copilot, You.com, Phind.
5. `social`: `utm_medium` social, or a social source/referrer (Facebook, Instagram, X, LinkedIn, TikTok, Snapchat, YouTube, WhatsApp, Telegram, Reddit, Pinterest, Threads).
6. `campaign`: any other `utm_source`.

System-generated links (social posts, article shares, blog share buttons) are UTM-tagged
server-side under the convention in [TRACKING_ENGINE.md](TRACKING_ENGINE.md) (owner 6.98),
so they appear in the UTM tree and landing-page performance next to manual tracking links,
which record the same visit fields — one report, no duplication.
7. `organic`: a search-engine referrer (Google, Bing, Yahoo, DuckDuckGo, Yandex, Baidu, Ecosia, Naver, Brave).
8. `referral`: any other referrer. 9. `direct`: nothing of the above.

## The page in /admin

- **Toolbar:** periods (today, 7, 30, 90 days, 12 months), custom dates, compare on/off, channel, page type, device and language.
- **Drill-down:** every page, source, medium, campaign, content, device and country is a link that adds
  it as a filter; active filters show as removable chips. The URL hash holds period, filters and tab, so a view can be bookmarked.
- **KPI cards** (headline number, trend against the previous period, breakdown): visits, page views, engagement, leads, customers and collected money (Saudi riyal symbol).
- **Tabs:** نظرة شاملة (daily trend with previous period, channels, top pages, top sources, latest visits, devices, countries) ·
  الصفحات (every page viewed with full path, type, views, visitors, entries, leads; search; entry pages with bounce and duration; CSV) ·
  المصادر والحملات (channels table, referrers, UTM tree source → medium → campaign → content with term and entry page; CSV) ·
  الزيارات لحظة بلحظة (feed of visits with source, UTM, marketer code, tracking link, ordered page trail, duration, device, location, new/returning, actions and leads; load more; visitor journey dialog) ·
  الجمهور والأجهزة (devices, new vs returning, language, browsers, OS, countries, cities, day × hour heatmap in Riyadh time) ·
  القمع والتحويل (the existing funnel and breakdowns by landing page, source, device, marketer, campaign, day).

## Landing page performance (owner 6.83)

«أداء صفحات الهبوط» (`#/landing-performance`, under التسويق) lists **every published landing page**
for a chosen period (default last 30 days) with visits (distinct sessions that viewed the page,
bots excluded), page views, form submissions/requests stored for the page (spam shown separately
and never counted), the conversion rate (submissions / visits) and the top sources. Sources merge
visit sources and request sources: UTM source first, then the referring host; `direct` when a
visit recorded neither, `unknown` for older requests with no source captured. A page with no
recorded visits has no rate and shows «لا بيانات بعد»; nothing is estimated. A request sent
without a recorded page view (tracking blocked) can push a short-period rate above 100%, and the
view states this.

Since migration `036_request_source.sql`, each form submission stores its UTM parameters and
referring host on the request itself, captured server-side at submit time from the page address
and the visit (best effort; the public form never depends on it), backfilled from the visit for
older requests. The page is also resolved from the source path (`/landing/<slug>`) when the form
carries no page id.

## API and MCP

| Route (`/api/hub`, `analytics.read`) | MCP tool | Returns |
|---|---|---|
| `GET /analytics/overview` | `get_site_analytics` | KPIs + previous, series, channels, pages, entry pages, UTM rows, referrers, devices, browsers, OS, countries, cities, languages, heatmap, latest visits |
| `GET /analytics/visits` (`limit`, `before`) | `list_recent_visits` | visit feed with trail; page with `next_before` |
| `GET /analytics/visitors/:id` | `get_visitor_journey` | every visit and event of one pseudonymous visitor; its leads only with `leads.read` |
| `GET /analytics/landing-performance` (`from`, `to`) | none | per published landing page: visits, page views, submissions, conversion rate, top sources, totals (owner 6.83) |

Filters (all optional): `from`, `to`, `compare=none`, `source`, `medium`, `campaign` (utm_campaign),
`content`, `term`, `channel`, `path` (visits that viewed it), `entry` (visits that started on it), `device`,
`country`, `kind` (site, landing, affiliate, blog), `lang`, `visitor`. `(none)` matches an empty UTM field.

Tests: `backend/test/hub-analytics.test.js` ("owner 6.58 analytics 360").
