# Marketing knowledge base

> **Prices moved (owner 6.71):** prices and packages are no longer knowledge entries. They live in
> /admin → الإعدادات → الأسعار والباقات, one record per service ([PRICING.md](PRICING.md)). The `pricing`
> kind stays only for history; pages do not read it.

The knowledge base holds the **facts about NX** that a page may state: company profile, services and
solutions, prices and offers, industries, integrations, case studies, testimonials, statistics,
claims, FAQs and contact channels (Spec §23). Only entries with status **approved** are facts. The
landing engine renders proof sections (testimonials, statistics, logos, prices, case studies) only
from approved entries, and every AI client is told the same rule.

It sits next to the landing design guide (owner 6.60):

| Reference | Answers | Where |
|---|---|---|
| [Landing design guide](LANDING_DESIGN_GUIDE.md) | **How** Claude writes and designs a page (rules) | `/admin` → الإعدادات → مراجع Claude → دليل تصميم صفحات الهبوط |
| Knowledge base (this document) | **What** Claude may say about NX (facts) | `/admin` → الإعدادات → مراجع Claude → **قاعدة المعرفة** (`#/settings/knowledge`) |

The old route `#/knowledge` (and `#/knowledge?…`) redirects to `#/settings/knowledge`. The overview
banner for pending entries opens the page filtered to "needs confirmation".

## Panel

- **Header card**: number of entries, counts per status, a two-tile explainer (guide = how,
  knowledge = what) and the status legend.
- **Filter bar**: status chips (all, needs confirmation, approved, excluded) with counts, a search
  over title, text and details, and "add entry".
- **Sections by kind**, each a card with a short description, counts and a jump link:
  الشركة والهوية والتواصل (`company_profile`, `brand_guidelines`, `contact`), الخدمات والحلول
  (`service`, `product`, `feature`), الأسعار والعروض (`pricing`, `offer`), القطاعات والجمهور
  (`industry`, `persona`), التكاملات والشهادات (`integration`, `certification`), أعمالنا وآراء العملاء
  (`case_study`, `customer_logo`, `testimonial`), الأرقام والإحصاءات (`statistic`), التعهدات والحقائق
  (`claim`), الأسئلة الشائعة (`faq`), الوسائط المعتمدة (`media_asset`).
- **Bulk approve per section**: when a section has entries waiting, a person with
  `knowledge.approve` approves all of them in one action (one transaction, all or nothing).
- **Each entry** shows its status, kind, language, title, a preview of its text, its source (or a
  "no source" warning) and who approved it. Actions: approve, edit, history, send back for review,
  exclude (status `retired`).
- **Editor** (dialog): plain Arabic fields, no JSON. Kind, language, title, full text, the main
  detail fields of the kind (e.g. statistic: value, what it measures in Arabic and English, as-of;
  case study: client, title, summaries, sector, link), FAQ as question/answer pairs, lists as one
  item per line, any other stored detail under "تفاصيل أخرى" with an Arabic label (unknown fields
  keep their own name and can be removed or added). Nested values written by Claude are shown
  read-only and preserved. Source, a fixed key for new entries, an "approved as fact" switch for
  approvers (otherwise the entry is saved as needs confirmation) and a change note.
- **History** (dialog): every revision with action, who, when and note; each can be expanded and
  restored (saved as a new revision).

## Rules (enforced in `backend/src/modules/knowledge/service.js`)

- Any save by someone without `knowledge.approve`, and any save by an approver who does not tick
  "approved", stores the entry as `needs_confirmation`. The default MCP identity (`ai_agent`) has
  `knowledge.write` but never `knowledge.approve`, so `propose_knowledge_entry` cannot approve.
- `data` must be an object; kinds with a data schema (`testimonial`, `statistic`, `customer_logo`,
  `case_study`, `certification`, `integration`, `pricing`) must carry their required fields.
- Every create, edit, status change and restore writes a revision to `knowledge_revisions`
  (append-only, migration `025_knowledge_revisions.sql`, seeded with one `import` revision per
  existing entry) and an `audit_logs` row, in the same transaction.
- Restoring a revision whose status was approved returns it to approved only for an approver;
  anyone else restores it as needs confirmation.
- Setting the status an entry already has is a no-op (no revision, no audit row).

## API (`/api/hub`)

| Route | Permission | Use |
|---|---|---|
| `GET /knowledge-meta` | `knowledge.read` | kinds, data schemas, counts per status |
| `GET /knowledge?kind=&status=&lang=&q=&limit=` | `knowledge.read` | list; `status=all` includes excluded entries (limit up to 500) |
| `GET /knowledge/:key` | `knowledge.read` | one entry |
| `POST /knowledge` | `knowledge.write` (+ `knowledge.approve` for `approve: true`) | create or edit; optional `note` |
| `POST /knowledge/:key/status` | `knowledge.approve` | approve, send back, exclude |
| `POST /knowledge-bulk/status` | `knowledge.approve` | `{ keys: [...], status }`, 1 to 300 keys, all or nothing |
| `GET /knowledge/:key/history` | `knowledge.read` | revisions, newest first |
| `POST /knowledge/:key/revisions/:rev/restore` | `knowledge.write` | restore as a new revision |

## MCP

Unchanged: `get_marketing_knowledge` (read, approved entries are facts) and
`propose_knowledge_entry` (saved as needs confirmation), plus the resource `nx://knowledge/approved`.
See [MCP_SERVER.md](MCP_SERVER.md).
