# Company operations — compliance & tender opportunities (owner 6.170, polished 6.171, mobile 6.172, executor pass 6.173)

Two owner-facing modules under the new sidebar section «الشركة» (Company) in
`/admin`, sharing one service (`backend/src/modules/company/service.js`) across
the panel, REST (`/api/hub/compliance`, `/api/hub/tenders`) and MCP, so
permissions, validation and audit are identical on every channel. Migration
`064_company_compliance_tenders.sql`, polished by
`065_company_pages_polish.sql` (owner 6.171), executor pass/read state by
`066_tender_executor_pass.sql` (owner 6.173).

## «الامتثال والتشغيل» — compliance & renewals (`#/compliance`)

The company's own register: what expires, when, and how many days remain.

- Tabs: «السجلات والتراخيص» (records & licences, `records`), «الاشتراكات»
  (subscriptions — **any** service, not only domains/hosting: type is free
  text with datalist suggestions (domain, hosting, email, AI tools, design,
  accounting, CRM, security, backup…), plus a free title, provider and
  plan/package name, `subscriptions`), and the
  proposed third tab «العقود والالتزامات» (contracts, insurance, recurring
  obligations, certificates and government-platform accounts, `obligations`),
  plus «الكل» (all).
- Each record: type, title, issuer/provider, reference number, issue/start
  date, expiry/renewal date, reminder window in days, amount + currency +
  billing cycle, plan/package, status (`active`/`pending`, or manually `archived`/
  `cancelled`), responsible person, service URL, document URL, notes and an
  auto-renew flag.
- Countdowns are computed server-side on the Asia/Riyadh calendar day:
  `days_remaining` and `urgency` — `expired` (< 0), `urgent` (within the
  record's reminder window or 30 days, whichever is wider), `soon` (≤ 90
  days), `ok`, `no-date`, `closed` (archived/cancelled). Cards show the day
  count, a progress bar over the record's lifetime, and edit/delete.
- Search, urgency filter and sort (nearest expiry, title, newest) are
  client-side over the loaded register.
- Quick-add template chips sit above the list (and in the empty state):
  commercial registration, Zakat certificate, social insurance, chamber
  subscription, wage protection, domain, hosting, Etimad account, email, AI
  tools, design, accounting, CRM, security, backup and a blank subscription.
  A template only prefills the add form —
  **no record is ever seeded**; nothing is saved until the owner confirms.
- Overview (`#/`) carries a dedicated compliance banner fed by the
  permission-gated `compliance` block of `GET /api/hub/overview`: health
  state, next expiry with days remaining, expired/urgent/soon counts and a
  call to action. When something is expired or near expiry the banner turns
  to its alert styling and names the most urgent record.
- Permissions: `compliance.read` / `compliance.write`. `super_admin` has
  both; finance roles read only. Since 6.171 `ai_agent` also reads and
  writes compliance, so the owner's MCP assistants can add company records
  and subscriptions on request (there is no compliance delete MCP tool;
  panel delete stays a panel action).
- Design (6.171): both pages use the content calendar / blog / social
  composition — a navy hero stage with live headline, glass stat tiles and a
  big countdown, pill tabs, a labelled filter bar, rich cards with icon
  tiles/chips, urgency-grouped sections and a collapsible «كيف يعمل هذا
  القسم؟» explainer. The overview banner carries category/urgency chips.

## «فرص المناقصات» — tender opportunities (`#/tenders`)

- Tabs: «الفرص» (opportunities) and «الإعدادات» (settings).
- Opportunity cards in the blog/content-calendar visual language: fit score
  (0–100), entity, source, submission-deadline countdown chip, estimated
  value and document price, pipeline status, score-reason chips and the next
  step. Filters: search, opportunity type (مناقصة/شراء مباشر/أخرى —
  competition/direct purchase/other), city/region, entity, source/platform,
  pipeline status, closing window (7/30/90 days, closed, no date) and minimum
  fit score, with an active-filter count, one-tap clear and a result count;
  sort by score, deadline or newest. The same filters exist server-side on
  `listTenders`/MCP (`tender_type`, `region`, `entity`, `min_score`,
  `deadline_days`) with region/entity/source facets.
- Details page (`#/tenders/:id`): full description and scope, requirements
  and documents checklists, eligibility, timeline (published, questions
  deadline, submission deadline, opening), financials and facts, score
  reasons, risks, source link, pipeline status change, edit, delete (with
  confirmation, then back to the list), and owner notes (add; delete needs
  `tenders.manage`).
- Pipeline: `new → reviewing → interested → preparing → submitted → won/lost`,
  plus `excluded` and `expired`.
- Settings tab: the owner's binding search instructions for MCP — free text
  plus structured fields (include/exclude keywords, activities, regions,
  sources, min/max estimated value, minimum days to deadline, scoring
  guidance, exclusions, required output fields). Saving needs
  `tenders.manage` and is audited.
- Executor pass card («إعدادات المنفذ ومروره», owner 6.173) at the top of
  the settings tab: enable toggle and update cadence — daily, weekly, or
  custom every N hours (1–720) — with the last pass time, its result
  (found/added counts and summary) and the next due time / due-now /
  overdue state. Default is enabled + daily, due immediately until the
  first recorded pass. The Hub cannot wake an assistant by itself: the
  contract is that whenever an executor passes by (its scheduled pass or
  any chat) it checks `due_now` (`get_tender_executor_status`, or
  `settings.executor` inside `get_tender_search_instructions`); if due, it
  searches per the binding instructions, upserts what it finds, then calls
  `record_tender_executor_pass` (`tenders.write`) with found/added counts,
  which stamps the pass and computes the next due time. Saving the cadence
  needs `tenders.manage` and never consumes the default search
  instructions (separate `executor_updated_*` columns).
- Read/unread (owner 6.173): new opportunities are unread (`read_at` null;
  pre-existing rows stayed unread). The sidebar shows the unread count
  beside «فرص المناقصات» exactly like orders (`.snav-count`, fed by
  `GET /tenders/attention`, updated in place after mark-read), and the
  overview payload carries the same summary under `tenders`. Opening the
  details page marks the opportunity read (explicit «تعليم كمقروءة» button
  too), «تعليم الكل كمقروء» sits in the banner, unread cards carry an
  accent edge, bold title and «غير مقروءة» chip, and the filter bar has a
  read-state filter. Marking read needs `tenders.write` and is audited
  (`tender.read` / `tender.read_all`).
- Latest-opportunities banner (owner 6.173) on the tenders page: counts
  added today / this week (Sunday start) / this month on Asia/Riyadh
  calendar boundaries, the unread count, and the newest opportunity's
  title, entity and relative time, linking to its details. The same
  summary is in `listTenders`, `GET /tenders/summary` and the overview
  payload.
- Dedupe: an upsert matching an existing `source + external_ref`, or the same
  `source_url`, updates that record instead of duplicating it, and a deduped
  update never resets the owner's pipeline status unless `status` is passed
  explicitly.
- Permissions: `tenders.read` / `tenders.write` / `tenders.manage`.
  `super_admin` has all; `ai_agent` reads and writes (search, record, note,
  move status) but cannot delete opportunities or change the instructions.

## MCP tools

| Tool | Permission | Purpose |
|---|---|---|
| `get_tender_search_instructions` | `tenders.read` | **Mandatory first step before searching**; returns the owner's binding instructions plus `settings.executor` (cadence, last pass, `next_due_at`, `due_now`) |
| `get_tender_executor_status` | `tenders.read` | Cheap executor-pass check: cadence, last pass/result, next due, `due_now`; if due, search + upsert + record the pass |
| `record_tender_executor_pass` | `tenders.write` | Stamp a completed pass (found/added counts + summary); computes the next due time |
| `list_tender_opportunities` | `tenders.read` | Recorded opportunities with score and days to deadline |
| `get_tender_opportunity` | `tenders.read` | Full details incl. notes |
| `upsert_tender_opportunity` | `tenders.write` | Create/update, deduped as above |
| `add_tender_note` | `tenders.write` | Note on an opportunity |
| `update_tender_status` | `tenders.write` | Pipeline move |
| `delete_tender_opportunity` | `tenders.manage` | Permanent delete, owner instruction only |
| `update_tender_search_instructions` | `tenders.manage` | Save/merge the binding search instructions, owner instruction only |
| `list_compliance_items` | `compliance.read` | Register with countdowns + summary |
| `upsert_compliance_item` | `compliance.write` | Create/update (id, or category + reference number) |

Agents must never invent an opportunity, value, deadline, requirement,
licence number or date: unknown fields stay empty.

## Mobile formatting (owner 6.172)

Both pages, the tender details/settings, the overview banner and the
add/edit dialogs are formatted for phone widths (verified at 360px and
390px, RTL, no horizontal overflow): grid pill tabs with nothing cut off,
paired filter fields with a full-row search, equal hero stat tiles with a
compact countdown row, full-row card titles (status/deadline chip wraps
under), 44px+ touch targets and 16px dialog inputs (no focus zoom). The
filter bar carries an explicit `flex-direction:row` — Tabler's `.card`
column flex otherwise shrinks its fields and stretches them vertically.
The 6.173 latest banner and executor card follow the same layer: banner
stats become an equal 3-column grid with a full-width 44px mark-all button,
and the executor save button stretches full width.

## Audit and tests

Every mutation (compliance create/update/delete; tender create/update/
status/note/note-delete/settings/delete/read/read-all/executor-settings/
executor-pass) writes an `audit_logs` row in the same transaction
(`compliance.*`, `tender.*`). Covered by `backend/test/hub-company.test.js`
(permissions, CRUD, urgency computation, dedupe, notes, delete, settings,
executor cadence/due math, summary boundaries, read state, audit), the
company assertions in `admin-static.test.js`, and the banner/pages exercise
in `admin-dom.test.js`.
