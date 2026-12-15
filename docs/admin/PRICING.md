# Prices and packages (owner 6.71)

Prices are set by the owner in **/admin → الإعدادات → الأسعار والباقات**, one record per priced service
(for example `smart-website`), not in the knowledge base. Each service holds up to six packages.

## What a package holds

| Field | Meaning |
|---|---|
| `name`, `name_en` | Package name |
| `price` | Digits only, without VAT (`5,900`). Left out when `custom` is set |
| `from` | Shows "يبدأ من / Starts at" before the price |
| `custom` | Price set per project: shows "حسب النطاق / By scope" and the section's `custom_cta` |
| `period` | Optional, e.g. "شهرياً" |
| `highlight` | The recommended package (one per service) |
| `features`, `features_en` | One line per feature (up to 14) |
| `note`, `note_en` | Small print under the package |

The service also has a `note` shown under all packages (VAT, final price after the consultation).

## Who can do what

- **pricing.publish** (super admin, marketing manager): saving makes the prices live at once. Can publish
  or reject a proposal, archive a service (refused while a published page shows it) and restore any
  revision.
- **pricing.write** only (marketing editor, Claude through MCP `propose_pricing`): saves a **draft**. A draft
  never appears on a page; /admin shows it with "نشر المقترح" and "رفض".
- **pricing.read**: view (also sales).

Every change is a numbered revision in `pricing_revisions` with an audit row in the same transaction.

## Pages

A landing page shows prices only through a `pricing` section: `{ service: "<key>", cta, custom_cta }`.
It renders the service's live packages; one service can feed several pages (Arabic, English), and the
settings page lists the pages that use each service. The quality gate blocks publishing a page whose
pricing section names a service with no live packages. Writing prices in any other section is against
the design guide.

## History

- 2026-12-15: created. The first service, `smart-website` (الحضور الذكي from 5,900 SAR with up to 10
  main and sub pages, الموقع الذكي from 14,900 SAR, الشركات والمنصات by scope), was seeded by migration
  026 as the owner agreed it in chat; the three per-package knowledge entries proposed earlier that day
  were retired.
