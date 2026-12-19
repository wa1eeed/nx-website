# Media lifecycle: R2 keeps only displayed and approved files

Owner decisions 6.99 and 6.100 (2026-12-19), migrations `045_media_lifecycle.sql`
and `046_media_library_tabs.sql`,
code `backend/src/modules/media/lifecycle.js`.

## The rule

Cloudflare R2 (bucket `nx-media`) keeps **only files that are displayed or
approved**. While a landing page is being developed, trial images and videos
are uploaded and shown in the draft for the owner's approval. When a trial is
replaced, a section is removed, or the page is approved/published without it,
the file becomes an **orphan** and is deleted. Unapproved trials must never
accumulate in R2.

## States

Every registered file (`media_assets`) has a `lifecycle_status`:

| State | Meaning |
|---|---|
| `active` | Referenced by a live document (displayed or approved). Never deletable. |
| `orphaned` | No live document references it any more. Deletion candidate. |
| `deleted` | R2 object removed by a manual owner-confirmed or scheduled cleanup; the registry row remains as the audit trail. |

## What counts as a reference

References are collected from live documents only:

- landing pages: working copy (`doc`) **and** published snapshot;
- the landing hub content;
- site pages: working and live documents;
- content items (blog articles and social posts, excluding cancelled);
- approved knowledge-base entries.

Old landing-page **revisions are deliberately not references**. Keeping every
revision's media would keep every trial forever, which is exactly what this
mechanism exists to prevent. The trade-off is explicit: rolling back to an old
revision can point at a file that has since been deleted. The grace period,
the advance notice and the keep exemption below are the safeguard; re-upload
the file if a rollback needs it.

Blog media under `blog/` in the same bucket belongs to the blog app and is out
of scope: this mechanism only lists and deletes objects under the Hub prefix
(default `hub/`).

## How orphans are found

`refresh()` recomputes references and marks registered files `orphaned` when
unreferenced and `active` again when referenced. It runs automatically after
every landing-page update (replacement cleanup) and publish (approval
cleanup), and on demand when the owner opens the orphan report. Marking is
not deletion: nothing is removed from R2 by a refresh.

The media library (`#/media`) has two tabs (owner 6.100): **displayed files**
first — only active, referenced files, each card tagged with where it is
displayed (main site page, landing page, article, social post, approved
knowledge, offers hub, naming the page/article where feasible; multiple tags
when used in several places) — and **orphan files** second
(`#/media?tab=orphans`, `settings.manage` only), explaining why orphans exist
(unapproved trials from page development) and the deletion policy below.
Previously deleted records and registered files whose R2 object is missing
appear in the orphan tab, never as empty cards in the displayed tab; a
referenced-but-missing file is flagged for repair and is never auto-deleted.

The orphan report (`GET /api/hub/media/orphans`) lists:

- registered orphans, with size, age, source, orphan reason, scheduled
  deletion date and retention state;
- previously deleted records (registry cleanup) and missing objects;
- **unregistered** R2 objects under the Hub prefix (for example a signed
  upload that was never registered into the library), with size and age.

## How deletion works

Scheduled deletion (owner 6.100): the owner does **not** have to delete
orphans manually. An orphan unreferenced for **30 days** is deleted
automatically by the Hub tick; the owner is notified **7 days before**
(`media.orphan_expiring`, in-app and email to super admins) and can instead
**keep** the file in the orphan tab (`POST /api/hub/media/orphans/keep`),
which exempts it from scheduled deletion until it is re-referenced or deleted
manually. Referenced and recent files are never auto-deleted, and references
are re-checked immediately before any deletion. Every scheduled deletion is
audited with its reason.

Manual deletion stays available: in the orphan tab the owner selects files,
gives a reason, and confirms. The server then, for each file:

1. re-checks references immediately before deleting — a file referenced by
   any live document is skipped, whatever an earlier report said;
2. enforces a **24-hour grace period** from upload, so a file that has not
   been placed in a document yet cannot be deleted by mistake (the owner can
   force it in the same confirmation; the force is audited);
3. refuses anything outside the Hub prefix (blog files are never deleted
   from here);
4. deletes the R2 object, marks the registry row `deleted` with who/when,
   and writes an audit entry (`media.delete_orphan`) with the reason.

API: `POST /api/hub/media/orphans/delete` with
`{confirm: true, reason, ids: [...], keys: [...], force?: true}` returns
`{deleted: [...urls], skipped: [{url, why}]}`. There is intentionally **no
MCP deletion tool**: assistants upload trials; deletion is the owner's
manual confirmation or the scheduled cleanup above, never an assistant's call.

## Working agreement for page development

1. Upload trials freely; they display in the draft for approval.
2. On approval/publish, run the orphan report and delete everything not
   displayed, or leave it to the scheduled cleanup (30 days, 7-day notice,
   keep exemption). After cleanup, R2 holds exactly the approved files.
3. The same applies mid-development whenever a trial is replaced: the old
   file is already marked orphaned; delete it in the next cleanup pass or
   let the scheduled cleanup take it.

## Verified state at introduction (2026-12-19)

Partner landing drafts (`technology-partner`, `technology-partner-en`)
display exactly 18 Hub files (8 motion videos, 8 posters, 2 film posters),
and the media registry contained exactly those 18 for that page — no
registered trial orphans. Unregistered objects, if any, appear in the orphan
report after deploy and are deleted from there.
