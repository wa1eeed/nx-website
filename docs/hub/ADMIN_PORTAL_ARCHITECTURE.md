# Control panel `/admin` (Spec §32)

- **Stack:** static vanilla JS (`src/admin/public/admin.js`), no build step (D-12). The DOM is built with `createElement` and `textContent`, so no user data is ever parsed as HTML.
- **Headers:** strict CSP (`script-src 'self'; style-src 'self'`, no inline styles), `X-Robots-Tag: noindex`.
- **Session:** cookie `nx_hub` (HttpOnly, Secure, SameSite=Strict). Cross-site POSTs are rejected by an origin guard. Logins are rate-limited.
- **Data:** every screen calls `/api/hub/*`, which runs the same services as MCP.

## Sections (all live)

| Group | Screens |
|---|---|
| Home | Overview: pages by status, pending payments, commissions to review |
| Landing pages | Pages (editor tabs: sections, design, strategy, SEO, social, hub card, conversion, settings, quality & publishing, tracking and analytics, revisions), `/landing` hub and categories, knowledge base, media library |
| Tracking | Tracking links and short links, URL builder, attribution policy and parameters |
| Leads | Leads inbox, forms builder, notifications |
| Affiliates | Marketers (applications, codes, status, finance), referrals, program settings and the `/affiliate` page, groups |
| Finance | Payments, commissions, commission rules, payouts, finance settings |
| Analytics & campaigns | Analytics (funnel, breakdowns, filters), campaigns, customers |
| Administration | Users and roles, MCP/API tokens, settings, integrations and pixels, audit log |

Navigation hides what the user's permissions do not allow, and the API enforces the same checks. A screen never assumes that a hidden button means an allowed action.
