# Landing design guide

Owner instruction 6.56 (2026-12-15): one safe, authoritative place for every rule about creating
landing pages, so that any Claude chat, inside or outside the project, that creates a landing page
through the NX Business Hub MCP follows the same rules automatically. The owner must be able to
read and change it easily from the control panel, in Arabic, without JSON.

| | |
|---|---|
| Panel | `/admin` → الإعدادات → مراجع Claude → **دليل تصميم صفحات الهبوط** (`#/settings/landing-guide`), next to the [knowledge base](KNOWLEDGE_BASE.md) |
| Code | `backend/src/modules/guide/service.js`, built-in first version in `guide/default.js` |
| Tables | `landing_guide_versions`, `landing_guide_reads` (migration `023_landing_guide.sql`); setting `landing_guide` |
| MCP | tool `get_landing_design_guide`, also inside `get_landing_standards`; resource `nx://guide/landing-design` |
| Tests | `backend/test/hub-guide.test.js` |

## Structure

The guide is an optional intro plus **sections** (for example: topic and scope, design and brand
identity, typography, copy, funnel, affiliate angle, SEO/AEO/GEO, media, workflow). Each section has
a title, a short description and a list of **rules**. A rule is one plain sentence with:

| Level | Arabic label | Meaning for Claude |
|---|---|---|
| `must` | إلزامي | Binding on every page |
| `never` | ممنوع | Must never happen |
| `should` | موصى به | Applied unless Claude states a clear reason in its summary |

Each rule also has an on/off switch: a disabled rule stays in the guide for later but is not sent
to Claude. Limits: 30 sections, 60 rules per section, 800 characters per rule, 2,000 for the intro.
Text is stored as plain text (control characters stripped) and rendered as text, never as HTML.

## Editing (control panel)

- The page shows the live version, who changed it and when, and counters of active
  must / never / should rules, with a legend of what each level means.
- Each section is a card: title, description, then its rules. Every rule row has a level selector,
  a text box, an on/off switch, move up / down and delete. "إضافة قاعدة" and "إضافة قسم جديد" add
  lines; sections move and delete the same way.
- A sticky save bar (shown only while there are unsaved edits, so it never covers the page on a phone) takes an optional note ("what changed") and saves a **new version**. Unsaved
  edits are guarded when leaving the page. Saving uses optimistic concurrency: if someone else saved
  in the meantime the save is refused with `version_conflict` and nothing is lost.
- "معاينة ما يقرؤه Claude" shows the exact text MCP clients receive.
- People with `landing.read` but without `settings.manage` see the guide read-only.
- The landing pages screen (`#/pages`) has a "دليل التصميم" button that opens the guide.

## Versions, restore and audit

- `landing_guide_versions` is append-only. Every save is a new row with the full content, the
  editor, the time, the note and a computed summary of changes against the previous version (rules
  added, edited, removed; sections added, removed, renamed; intro changed; order changed).
- Version 0 is the built-in guide in `guide/default.js`, seeded from every owner rule given before
  2026-12-15. It is always listed and can be restored.
- "استرجاع" copies an older version into a **new** version (`restored_from` records the source),
  so history is never rewritten.
- Each save and restore writes `landing_guide.save` / `landing_guide.restore` to `audit_logs` in the
  same transaction; enforcement changes write `settings.landing_guide`.

## How AI clients receive it

- **MCP server instructions** (sent on `initialize`) start with a MANDATORY line: read
  `get_landing_design_guide` before creating or redesigning a landing page.
- **`get_landing_design_guide`** (permission `landing.read`) returns the version, the Markdown text
  and the active rules by section. Levels appear as `[MUST · إلزامي]`, `[NEVER · ممنوع]`,
  `[SHOULD · موصى به]`. The text states that the guide overrides the general standards where they
  differ.
- **`get_landing_standards`** with no name also returns the guide as `design_guide` (so a client
  with a cached tool list, which may not know the new tool yet, still gets it); with name
  `LANDING_DESIGN_GUIDE` it returns the guide alone. Resource `nx://guide/landing-design` returns
  the Markdown.
- The prompts `create_landing_campaign` and `improve_landing_page` start with the guide and ask
  Claude to report the version it followed and any SHOULD rule it skipped.
- The in-panel writer ("إنشاء بمساعدة Claude", [AI_CLAUDE_API.md](AI_CLAUDE_API.md)) gets the live
  guide appended to its system prompt on every job.

## Enforcement

Every read through MCP records `(identity, version, time)` in `landing_guide_reads`. While the
setting **enforce** is on (default), `create_landing_page` and `duplicate_landing_page` over MCP are refused with HTTP 428 /
code `design_guide_not_read` unless the calling identity has read the **current** version within
`read_valid_hours` (default 24, range 1 to 168). After the owner saves a new version every client
must read it again before creating another page. The error text tells the client exactly what to
call. Both values are edited in the "الإلزام" card of the same page.

The gate applies to the MCP channel only. People creating pages in `/admin` are not gated, and the
in-panel Claude writer always has the guide in its system prompt.

## Who can change it

Only a signed-in person with `settings.manage`. The service refuses any other identity (API token,
MCP, system) even if it holds `settings.manage`, and no MCP tool writes the guide, so an AI client
can never rewrite the rules it must follow. See
[SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md#9a-landing-design-guide-owner-656).
