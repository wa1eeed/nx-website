-- Tender search source links (owner 6.174): the owner adds website links as
-- extra search sources in the tenders settings tab. Cumulative semantics:
-- written instructions + structured fields + every enabled source link are
-- executed together on each executor pass; sources only add where to look,
-- the written scope restrictions still bind every result.
-- source_links NULL = never saved -> the panel/MCP show the built-in
-- defaults (Etimad, Tanafos, Forsah). Once the owner saves (add/edit/toggle/
-- delete) the explicit list is stored, so deleting a default sticks and the
-- defaults never resurrect.
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS source_links jsonb;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS source_links_updated_at timestamptz;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS source_links_updated_by text;
-- Which sources the executor actually checked on its last pass (names/URLs),
-- shown in the executor card so an unreachable/login-walled source is visible.
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_sources jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Owner pass request («اطلب مرور المنفذ الآن», same owner decision): the
-- owner asks from the panel for an executor pass now; the request makes the
-- refresh due immediately regardless of cadence, and the executor picks it
-- up on its next pass/conversation (the platform cannot wake an assistant
-- instantly). Recording the pass clears the request.
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_requested_at timestamptz;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_requested_by text;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_request_note text NOT NULL DEFAULT '';
