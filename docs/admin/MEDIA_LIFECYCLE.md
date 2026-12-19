# Media lifecycle: R2 keeps only displayed and approved files

Owner decision 6.99 (2026-12-19), migration `045_media_lifecycle.sql`,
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
| `deleted` | R2 object removed by an owner-confirmed cleanup; the registry row remains as the audit trail. |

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
revision can point at a file that has since been deleted. The grace period and
owner-confirmed deletion below are the safeguard; re-upload the file if a
rollback needs it.

Blog media under `blog/` in the same bucket belongs to the blog app and is out
of scope: this mechanism only lists and deletes objects under the Hub prefix
(default `hub/`).

## How orphans are found

`refresh()` recomputes references and marks registered files `orphaned` when
unreferenced and `active` again when referenced. It runs automatically after
every landing-page update (replacement cleanup) and publish (approval
cleanup), and on demand when the owner opens the orphan report. Marking is
not deletion: nothing is removed from R2 by a refresh.

The orphan report (`GET /api/hub/media/orphans`, card «ملفات يتيمة في R2» on
the media library page, `settings.manage` only) lists:

- registered orphans, with size, age, source and orphan reason;
- **unregistered** R2 objects under the Hub prefix (for example a signed
  upload that was never registered into the library), with size and age.

## How deletion works

Deletion is never automatic. In the media library card the owner selects
files, gives a reason, and confirms. The server then, for each file:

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
MCP deletion tool**: assistants upload trials, the owner approves and deletes.

## Working agreement for page development

1. Upload trials freely; they display in the draft for approval.
2. On approval/publish, run the orphan report and delete everything not
   displayed. After cleanup, R2 holds exactly the approved files.
3. The same applies mid-development whenever a trial is replaced: the old
   file is already marked orphaned; delete it in the next cleanup pass.

## Verified state at introduction (2026-12-19)

Partner landing drafts (`technology-partner`, `technology-partner-en`)
display exactly 18 Hub files (8 motion videos, 8 posters, 2 film posters),
and the media registry contained exactly those 18 for that page — no
registered trial orphans. Unregistered objects, if any, appear in the orphan
report after deploy and are deleted from there.
