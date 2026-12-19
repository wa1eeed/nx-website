# Feature register — 2026-12-18/19 platform programme

This register is the single index of everything added or changed on 2026-12-18 and
2026-12-19, written for whoever continues the platform next: Claude, فارس (Muse),
another AI assistant, or a human programmer. Each row names the owner decision, the
dashboard surface, the code, and the migration, so a change can be traced without
reading the whole history. The binding detail lives in the linked module documents
and in [OWNER_DECISIONS.md](OWNER_DECISIONS.md); this file does not override them.

All documentation in this repository is written in professional technical English.
Arabic appears only as an exact quotation of dashboard text, with an English gloss.

## How to use this register

- Before changing a feature below, read its module document and owner decision.
- Do not reintroduce a removed behaviour (for example Zoho sync, Claude-only
  executor wording, or a single-language landing publish) without a new owner
  decision recorded in [OWNER_DECISIONS.md](OWNER_DECISIONS.md).
- Migrations are append-only and run automatically on Hub boot. Never edit an
  applied migration.
- Deploy order and manual steps are in [DEPLOY_HUB.md](DEPLOY_HUB.md) and
  [../DEPLOY.md](../DEPLOY.md). The Hub, the static site, and the blog are three
  separate Coolify applications; a change may need one, two, or all three.

## Register

| # | Feature | Owner | Dashboard surface | Code | Migration |
|---|---|---|---|---|---|
| 1 | Multi-assistant MCP connections: add a connection for any assistant type (Muse, Claude, ChatGPT, custom), permission bundles, optional expiry, per-assistant rotation and revocation, Bearer auth at `POST /mcp` | 6.79 | Settings → AI and connections → MCP connections | `backend/src/core/users.js`, `core/actor.js`, `modules/content/connections.js`, `admin/public/admin.js` | 030 |
| 2 | Blog connector keys per assistant, Claude row first and untouched, sealed value with password-confirmed reveal/replace | 6.80 | Settings → AI and connections → Blog and social media | `modules/content/connections.js`, `blog/src/server.js` | 031, 032, 033 |
| 3 | Pinned scheduled-work executor, run-now confirmation naming the executor, per-request executor choice, assigned runs claimable only by the assignee | 6.81 | Executor card; blog/social/landing create buttons | `modules/content/{service,engine,commands}.js` | 034 |
| 4 | Generic multi-assistant wording across the Hub; Claude named only where genuinely Claude-specific | 6.81 note | Whole panel | `admin/public/admin.js` | — |
| 5 | Collapsed "How does this section work?" explanations on blog, article sharing, social, and content calendar pages | 6.81 note | Content pages | `admin/public/admin.js`, `admin.css` | — |
| 6 | Generic per-assistant instant start: trigger link plus sealed secret per connection, legacy Claude link as fallback, SSRF guard | 6.82 | Settings → AI and connections → Instant start | `modules/content/connections.js` | 035 |
| 7 | Executor credit guard: cheap `get_executor_status` pre-check, explicit non-executor refusal | 6.88 | Executor card warning | `mcp/tools.js`, `modules/content/engine.js` | — |
| 8 | Professional executor switching: pass registry, standby protocol, platform STOP/START orders with acknowledgment | 6.89 | Settings → AI and connections → Executor and passes | `modules/content/{connections,engine}.js` | 040 |
| 9 | Content streams: blog daily, article sharing twice daily, social nightly, all executor-claimed; social topic plan like the blog plan | 6.77, 6.87 | Content → Blog / Social / Calendar | `modules/content/*` | 027, 028 |
| 10 | Buffer media assets imported and backfilled (14-day window) so post images/videos show in the Hub | — | Content → Social, Calendar | `modules/content/connections.js` | — |
| 11 | Landing conversion measurement per page with request source capture (UTM, referrer) | 6.83 | Marketing → Landing page performance | `modules/analytics/*`, `modules/requests/service.js` | 036 |
| 12 | Request follow-up reminder after one business day, age filter, overdue badge | 6.86 | Requests list | `modules/requests/service.js` | 037 |
| 13 | Health monitoring: database-aware `GET /api/health`, platform status page, failure notices | 6.84 | Platform status | `modules/health/*`, site nginx | — |
| 14 | Daily database backup to a private R2 bucket, retention, verification, restore runbook | 6.85 | Platform status → Backup card | `modules/backup/*`, `backend/Dockerfile` | 039 |
| 15 | CI: full test suite with PostgreSQL on push and pull requests | — | GitHub Actions | `.github/workflows/test.yml` | — |
| 16 | CRM lifecycle: request → lead → customer, dedupe, merge, follow-up dates, soft delete with trash/restore | 6.90 | Requests, Leads, Customers | `modules/{requests,leads,customers}/*` | 041 |
| 17 | Zoho removed end to end (Hub copy, site Web-to-Lead, SalesIQ, PageSense, Desk, tokens, docs) | 6.90 | — | site HTML/JS, `modules/requests/*` | 041 |
| 18 | Leads become in-platform CRM: pipeline board, manual leads, detail page, notes, events, reminders, metrics | 6.91 | Lead management (`#/leads`) | `modules/leads/service.js`, `admin.js` | 042 |
| 19 | Featured offers control (toggle, rank, filter) and same-size carousel on `/landing` | 6.92 | Landing pages list; public `/landing` | `modules/landing/{public,render,service}.js` | — |
| 20 | Arabic/English pair enforcement for landing pages and blog articles | 6.92 | Landing pages list; blog submit | `modules/landing/service.js`, `modules/content/service.js` | — |
| 21 | Due Diligence readiness landing page published (NX Scale offer) | — | `/landing/due-diligence-readiness/` | landing document in database, media on R2 | — |
| 22 | Lead detail professional redesign (header primary actions, work in main column, information in side column) and reversible lead archive with automatic reactivation on a new request | 6.93 | Lead detail (`#/leads/:id`), leads list archived chip | `modules/leads/service.js`, `admin.js`, `admin.css`, `mcp/tools.js` | 043 |
| 23 | Next-step vs reminders card clarity (commitment to the lead vs personal alarms) and lead email reply routing with customer-page correspondence | 6.94 | Lead detail cards and messages tab, customer page correspondence, notifications | `modules/requests/service.js`, `modules/notifications/service.js`, `admin.js`, `admin.css` | 044 |
| 25 | Unified UTM attribution: server-side tagging of every system-generated link (social posts, article shares, blog share buttons) under one source/medium/campaign convention | 6.98 | Analytics UTM tree; landing-page performance sources | `modules/tracking/utm.js`, `modules/content/{service,engine}.js`, `blog/src/templates.js` | — |
| 24 | Executor scope clarity: shared includes/excludes block in summary and management cards; executor runs scheduled content work only, never platform control | 6.97 | Settings → AI and connections → Blog and social media; MCP connections | `admin/public/admin.js`, `admin.css` | — |
| 26 | R2 media lifecycle: only displayed/approved files stay in R2; unreferenced trials marked orphaned after landing update/publish, owner-confirmed audited deletion with grace period | 6.99 | Media library displayed/orphan tabs with usage tags (`#/media`, orphans settings.manage); scheduled orphan deletion after 30 days with 7-day owner notice and keep exemption (6.100) | `modules/media/lifecycle.js`, `modules/media/storage.js`, `admin.js` | 045, 046 |

## Executor protocol (summary)

Full detail: [CONTENT_ENGINE.md](CONTENT_ENGINE.md) and
[MCP_SERVER.md](MCP_SERVER.md).

1. Scope: the executor runs scheduled content work only (blog, sharing, social,
   create-now requests incl. landing pages). It grants no platform control;
   each assistant's powers are its MCP connection permission bundle.
2. One pinned executor for scheduled work; a create/run-now request may choose a
   different eligible assistant for that request only.
3. Every assistant registers its pass once (`register_executor_pass`) and calls
   `get_executor_status` first at every pass.
4. Mode `active` claims work. Mode `standby` stops immediately and checks again
   only at the standby times (06:00 and 18:00 Asia/Riyadh by default).
5. A platform order overrides the mode: STOP disables the assistant's own
   scheduled pass task until START; START re-enables its usual stored schedule.
   Changing the pinned executor issues STOP to the previous assistant and START
   to the new one, audited as `executor.change`.
6. Instant start is per connection: any provider that accepts an external
   trigger can be linked; providers without one use the scheduled pass. The Hub
   cannot start or stop a task inside another provider's account; an order is
   delivered at the assistant's next check-in, or immediately through its
   trigger link, and the assistant itself acts on it.

## CRM lifecycle (summary)

Full detail: [LEAD_MANAGEMENT.md](LEAD_MANAGEMENT.md).

- A **request** is one form submission. A **lead** is the person or company
  behind one or more requests, deduplicated by phone/email into the open lead.
  A **customer** exists only after a lead is converted, which also creates an
  opportunity. Spam never creates a lead.
- Pipeline stages: new, contacted, qualified, proposal, negotiation, won (the
  conversion), lost (reason required), plus unqualified and spam.
- Deletion is soft everywhere: reason required, `settings.manage` only, audited,
  trash with restore, excluded from lists and statistics. Customer deletion is
  blocked by open opportunities or live payments. There is no hard delete.
- Archive (6.93) is the reversible default for dead or paused leads:
  `leads.write` with a reason, excluded from operational lists, board, metrics
  and reminders, history kept, and a new request reactivates the record
  automatically. Delete remains owner-only for erroneous, spam or test records.
- Zoho is removed. Historical Zoho copies stay in Zoho untouched; nothing syncs.
  New-request notification is by email, recipients editable in Settings → Email.

## Landing rules (summary)

- Featured offers are controlled per page (toggle and rank) in the landing-pages
  list; the public featured section is a same-size-card carousel, maximum six.
- Every landing page ships as an Arabic/English pair. First publish or schedule
  without the other-language pair is refused (`422 pair_missing`) unless the
  owner records an override reason in the audit log. A draft pair unblocks
  publishing. Legacy published pages without a pair republish with a warning and
  carry a missing-pair badge with a create-pair-draft action.
- Blog article submission in one language only is rejected, naming the missing
  language.

## Operations (summary)

- Health: [HEALTH_MONITORING.md](HEALTH_MONITORING.md). Backup and restore:
  [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Security model:
  [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md).
- Development workflow, test commands, and documentation duties:
  [DEVELOPMENT.md](DEVELOPMENT.md).

## Known limitations and manual steps

- The CI workflow file exists in the repository but could not be pushed through
  the GitHub App integration (workflow permission); add it manually in GitHub if
  it is missing on `main`.
- Two deleted Zoho files may still exist on `main` as unreferenced leftovers
  (`assets/js/nx-zoho.js`, `diag-zoho.html`) because the snapshot push tool cannot
  delete files. They are not loaded by any page; delete them in GitHub.
- Manual owner steps still open are listed in
  [OWNER_DECISIONS.md](OWNER_DECISIONS.md) section 7: private R2 backup bucket and
  first manual backup, Coolify healthcheck and external monitor, executor
  pass-task protocol update in each assistant account, instruction-proposal
  approvals, landing-guide pair-rule text, and the two missing English landing
  pairs (`due-diligence-readiness`, `smart-business-website`).
- Migration numbering skips 038 (037 then 039). The gap is harmless: the
  migrator keys by filename and tolerates gaps; nothing references 038.
- An executor order is acknowledged when delivered. If the assistant session
  dies before acting on it, its task stays as it was until the next switch.
