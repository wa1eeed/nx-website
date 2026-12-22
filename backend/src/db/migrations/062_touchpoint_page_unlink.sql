-- Owner 6.161: permanently deleting a landing page that affiliate
-- attribution touchpoints reference failed with a bare "Server error".
-- The touchpoints table is append-only evidence, and its page_id FK is
-- ON DELETE SET NULL, so deleting the page fires an UPDATE that the
-- append-only trigger forbade. Same pattern as landing/site page
-- revisions (migrations 002/060): direct edits stay forbidden, only the
-- referential unlink from deleting the page itself passes, keeping the
-- touchpoint history with its page link nulled.
DROP TRIGGER attribution_touchpoints_append_only ON attribution_touchpoints;
CREATE TRIGGER attribution_touchpoints_append_only BEFORE UPDATE OR DELETE ON attribution_touchpoints
  FOR EACH ROW WHEN (pg_trigger_depth() < 1) EXECUTE FUNCTION hub_forbid_mutation();
