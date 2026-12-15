# Landing design guide

Owner instruction 6.56 (2026-12-15): one safe, authoritative place for every rule about creating
landing pages, so that any Claude chat, inside or outside the project, that creates a landing page
through the NX Business Hub MCP follows the same rules automatically. The owner must be able to
read and change it easily from the control panel, in Arabic, without JSON.

| | |
|---|---|
| Panel | `/admin` → الإعدادات → مراجع Claude → **دليل تصميم صفحات الهبوط** (`#/settings/landing-guide`), next to the [knowledge base](KNOWLEDGE_BASE.md) |
| Code | `backend/src/modules/guide/service.js`, built-in first version in `guide/default.js`, identity tokens and form standard in `guide/identity.js` |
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

## Visual identity values (owner 6.61)

Next to the rules, the guide holds a structured **identity** block: the exact design tokens of the
campaign design system. They are not documentation only, they **drive the pages**:

- `GET /landing/_a/identity.css` is generated from the live guide (`.lpx{--brand:…;--acc:…;…}`) and
  linked after `page.css` on every `/landing/<slug>` page, the `/landing` hub and `/affiliate`
  (`render.pageCss()`). The URL carries a stamp that changes on every save or restore, and saving
  also clears the rendered-page cache, so a change reaches published pages within minutes.
- `page.css` reads every brand colour, the type scale, line heights and radii from these variables
  (`--brand --brand-2 --acc --hi --sky --g1 --g2 --g3 --ink --ink-2 --muted --line --canvas --surface
  --stage --stage-2 --ok --bad --warn --h1-min --h1-max --h2-min --h2-max --fs-body --lh-h1-ar
  --lh-h2-ar --lh-h1-en --lh-body --lh-body-ar --r --r-sm`); its own values are the defaults.
  `--gold` is mapped to `--brand-2` (owner rule: no yellow).
- Validation (`identity.normalizeIdentity`): colours must be `#RRGGBB`; any saturated colour with a
  yellow hue (about 42° to 72°) is refused; each size has a range, and the H1 has a hard ceiling of
  4.4rem (default 3.6rem, lowered from the first page's 4.4rem by the owner rule "H1 not oversized");
  H2 must stay smaller than H1.
- Fonts are fixed by the design system and listed for Claude: Alexandria / IBM Plex Sans Arabic
  (Arabic), Sora / Inter (English), JetBrains Mono (numbers and code).
- Claude receives the values twice: as a table in the guide text and as `identity.tokens` in
  `get_landing_design_guide` (`key`, `css_var`, `value`, `use`).

## Request / booking form standard (owner 6.61)

The structured **form** block sets the standard every landing page form must meet. Defaults:
`email_required: true`, `min_custom_fields: 1`, `max_fields: 8`, `success_sound: true`,
`require_privacy_note: true`. The rules section «نموذج الطلب أو الحجز» explains it in Arabic.

| Check (`identity.formIssues`) | |
|---|---|
| Base fields | The first three fields are `name` (text), `phone` (phone), `email` (email), in that order, not conditional; name and phone required, email required unless `email_required` is off |
| Custom fields | At least `min_custom_fields` fields other than name, phone, email, message and consent |
| Size | At most `max_fields` fields |
| Settings | `submit_label`, `success_message` and `interest` are set |
| Section | The `lead_form` section has a `privacy_note` (when `require_privacy_note`) |

Where it is enforced:

- MCP `create_form` and `update_form` refuse a non-conforming form (HTTP 422, code `form_standard`,
  `details.issues`). The shared site form `site-request` is exempt.
- MCP `attach_form_to_landing_page` refuses to attach a non-conforming form; it now defaults to the
  `split` variant and accepts `points` and `privacy_note`, like the first landing page.
- The quality gate (`validate_landing_page`, publishing) has a blocking check per `lead_form`
  section: `form_standard:<id>` and `form_privacy:<id>`.
- `/admin` may still save any form (people are trusted), but `GET /forms` and `GET /forms/:key`
  return `landing_standard { ok, issues, issues_ar }`, and the form page shows what is missing.
  A new form created in `/admin` starts with name, phone, email and the required settings.

**Shared success confirmation.** Every `lead_form` renders the same hidden panel
(`library.js successPanel`): animated check mark in the success colour, title (`success_title`,
default «تم استلام طلبك»), the form's `success_message`, and the request number. On success
`landing.js showDone()` hides the fields inside the same white card, shows the panel, moves focus to
it and plays the three-note chime (Web Audio API, no file) unless the guide's `success_sound` is off
(`data-lp-sound="0"`). It follows `prefers-reduced-motion`. The look is taken from the first landing
page (ZATCA Fatoora integration): split layout on the dark stage, white rounded card, full-width
button.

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
- Card «الهوية البصرية: القيم الدقيقة»: every token grouped (NX identity, gradient, text and borders,
  backgrounds, states, sizes, line heights, radii), each colour with a colour picker and hex box,
  each size with its allowed range, and a live preview (heading, gradient word, button, form card,
  success line) painted through the CSSOM. "إرجاع القيم الأصلية" resets the values before saving.
- Card «معيار نموذج الطلب أو الحجز»: the fixed base fields, switches for email required, privacy
  note and success sound (with "استمع للصوت"), the custom/maximum field counts, and a preview of the
  success confirmation. Both cards save with the guide as part of the same version; the history shows
  "قيم الهوية البصرية" and "معيار النموذج" when they change.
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
