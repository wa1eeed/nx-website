# Control panel `/admin` (Spec §32)

- **Stack:** static vanilla JS (`src/admin/public/admin.js`), no build step (D-12). The DOM is built with `createElement` and `textContent`, so no user data is ever parsed as HTML.
- **Headers:** strict CSP (`script-src 'self'; style-src 'self'`, no inline styles), `X-Robots-Tag: noindex`.
- **Session:** cookie `nx_hub` (HttpOnly, Secure, SameSite=Strict). Cross-site POSTs are rejected by an origin guard. Logins are rate-limited.
- **Data:** every screen calls `/api/hub/*`, which runs the same services as MCP.

## Sections (all live)

| Group | Screens |
|---|---|
| Home | Overview: pages by status, pending payments, commissions to review |
| Landing pages | Pages (editor tabs: sections, design, strategy, SEO, social, hub card, conversion, settings, quality & publishing, tracking and analytics, revisions), `/landing` hub and categories, media library |
| Tracking | Tracking links and short links, URL builder, attribution policy and parameters |
| Leads | Leads inbox, forms builder, notifications |
| Affiliates | Marketers (applications, codes, status, finance), referrals, program settings and the `/affiliate` page, groups |
| Finance | Payments, commissions, commission rules, payouts, finance settings |
| Analytics & campaigns | Analytics (funnel, breakdowns, filters), campaigns, customers |
| Administration | Users and roles, MCP/API tokens, settings, integrations and pixels, audit log |

Navigation hides what the user's permissions do not allow, and the API enforces the same checks. A screen never assumes that a hidden button means an allowed action.

## Scroll position

`/admin` is a hash-routed single page; each view rebuilds the page. `route()` decides where the page
sits after a render (owner 6.59):

| Navigation | Result |
|---|---|
| Same screen: same hash path, any query (tab, filter, refresh, save, approve, delete) | Position kept |
| Another screen (link to a different path) | Top of the page |
| Back / Forward | Position saved on that history entry (`history.state.nxY`, written while scrolling) |
| Another settings section (`#/settings/*`) | Settings frame kept; the new section opens at its top |

While a view clears and rebuilds, `<html>` keeps a temporary `min-height` (set through CSSOM, allowed
by the strict CSP) until the new content is tall enough or 2 s pass, so the browser never clamps the
scroll to 0. On phones the active item of horizontal tab strips (`.tabs`, `.set-nav`, `.an-seg`) is
scrolled into view. Views must not call `window.scrollTo` themselves.

## Design system (2026-12-12, owner request)

- The UI is built on **Tabler 1.8.2** (MIT, RTL build, served locally from `src/admin/public/vendor/`), with **Tabler Icons** (MIT, local SVG sprite) and the **Tajawal** typeface (OFL, self-hosted). There is no CDN, so the CSP stays `'self'`.
- Money uses the official **Saudi riyal symbol** (SAMA), drawn as SVG and placed after the amount. The admin uses `moneyEl()` and the affiliate portal uses `money()`.
- Legacy class names in the views map onto Tabler classes in one place, `mapCls()` in `admin.js`. Fields, tables and checkboxes get their Tabler classes automatically in `h()`.
- Navigation:
  - The sidebar is grouped by workflow: المحتوى (Content), المبيعات (Sales),
    التسويق (Marketing), شركاء التسويق (Marketing partners), المالية (Finance),
    النظام (System). Marketing sits directly above Marketing partners
    (owner 6.95, 2026-12-19); routes are unchanged, and each page's pretitle
    breadcrumb is derived from its sidebar group, so the rename propagates.
  - All settings live under **/admin → الإعدادات** (`#/settings/<section>`), with a grouped side menu. The old routes (`#/tokens`, `#/users`, `#/tracking`, `#/commission-rules`, `#/integrations`, `#/knowledge`) redirect there.
  - The settings group **مراجع Claude** holds the two references every AI client reads before writing a page: the landing design guide (how) and the marketing knowledge base (what; [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md)).
- The overview has KPI cards (a headline number, its trend against the previous 30 days, and a breakdown) and daily bar charts. The data comes from `GET /api/hub/overview`.
