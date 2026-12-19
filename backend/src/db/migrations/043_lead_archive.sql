-- Lead archive (owner 6.93): a reversible parking state for dead, paused or
-- handled-duplicate leads. Archived leads leave the operational lists, board,
-- metrics and reminders, keep their full history, and reactivate automatically
-- when the person contacts us again. Archive is not deletion: soft delete stays
-- owner-only (settings.manage) for erroneous, spam or test records.
-- Additive only.

ALTER TABLE hub_leads
  ADD COLUMN IF NOT EXISTS archived_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by    TEXT,
  ADD COLUMN IF NOT EXISTS archive_reason TEXT;

CREATE INDEX IF NOT EXISTS hub_leads_archived ON hub_leads(archived_at)
  WHERE archived_at IS NOT NULL;
