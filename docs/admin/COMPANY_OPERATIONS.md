# Company operations — compliance & tender opportunities (owner 6.170)

Two owner-facing modules under the new sidebar section «الشركة» (Company) in
`/admin`, sharing one service (`backend/src/modules/company/service.js`) across
the panel, REST (`/api/hub/compliance`, `/api/hub/tenders`) and MCP, so
permissions, validation and audit are identical on every channel. Migration
`064_company_compliance_tenders.sql`.

## «الامتثال والتشغيل» — compliance & renewals (`#/compliance`)

The company's own register: what expires, when, and how many days remain.

- Tabs: «السجلات والتراخيص» (records & licences, `records`), «الاشتراكات»
  (subscriptions — services, domains, hosting, `subscriptions`), and the
  proposed third tab «العقود والالتزامات» (contracts, insurance, recurring
  obligations, certificates and government-platform accounts, `obligations`),
  plus «الكل» (all).
- Each record: type, title, issuer/provider, reference number, issue/start
  date, expiry/renewal date, reminder window in days, amount + currency +
  billing cycle, status (`active`/`pending`, or manually `archived`/
  `cancelled`), responsible person, service URL, document URL, notes and an
  auto-renew flag.
- Countdowns are computed server-side on the Asia/Riyadh calendar day:
  `days_remaining` and `urgency` — `expired` (< 0), `urgent` (within the
  record's reminder window or 30 days, whichever is wider), `soon` (≤ 90
  days), `ok`, `no-date`, `closed` (archived/cancelled). Cards show the day
  count, a progress bar over the record's lifetime, and edit/delete.
- Search, urgency filter and sort (nearest expiry, title, newest) are
  client-side over the loaded register.
- The empty state offers starter templates (commercial registration, Zakat
  certificate, social insurance, chamber subscription, wage protection,
  domain, hosting, Etimad account). A template only prefills the add form —
  **no record is ever seeded**; nothing is saved until the owner confirms.
- Overview (`#/`) carries a dedicated compliance banner fed by the
  permission-gated `compliance` block of `GET /api/hub/overview`: health
  state, next expiry with days remaining, expired/urgent/soon counts and a
  call to action. When something is expired or near expiry the banner turns
  to its alert styling and names the most urgent record.
- Permissions: `compliance.read` / `compliance.write`. `super_admin` has
  both; finance roles read only. **AI agents get no compliance access** —
  licence numbers and amounts stay out of MCP agent scope unless the owner
  grants the permission to a token whose user holds it.

## «فرص المناقصات» — tender opportunities (`#/tenders`)

- Tabs: «الفرص» (opportunities) and «الإعدادات» (settings).
- Opportunity cards in the blog/content-calendar visual language: fit score
  (0–100), entity, source, submission-deadline countdown chip, estimated
  value and document price, pipeline status, score-reason chips and the next
  step. Search plus status/source filters; sort by score, deadline or newest.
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
| `get_tender_search_instructions` | `tenders.read` | **Mandatory first step before searching**; returns the owner's binding instructions |
| `list_tender_opportunities` | `tenders.read` | Recorded opportunities with score and days to deadline |
| `get_tender_opportunity` | `tenders.read` | Full details incl. notes |
| `upsert_tender_opportunity` | `tenders.write` | Create/update, deduped as above |
| `add_tender_note` | `tenders.write` | Note on an opportunity |
| `update_tender_status` | `tenders.write` | Pipeline move |
| `delete_tender_opportunity` | `tenders.manage` | Permanent delete, owner instruction only |
| `list_compliance_items` | `compliance.read` | Register with countdowns + summary |
| `upsert_compliance_item` | `compliance.write` | Create/update (id, or category + reference number) |

Agents must never invent an opportunity, value, deadline, requirement,
licence number or date: unknown fields stay empty.

## Audit and tests

Every mutation (compliance create/update/delete; tender create/update/
status/note/note-delete/settings/delete) writes an `audit_logs` row in the
same transaction (`compliance.*`, `tender.*`). Covered by
`backend/test/hub-company.test.js` (permissions, CRUD, urgency computation,
dedupe, notes, delete, settings, audit), the company assertions in
`admin-static.test.js`, and the banner/pages exercise in `admin-dom.test.js`.
