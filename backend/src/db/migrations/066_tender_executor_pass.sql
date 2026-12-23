-- Tender executor pass + read state (owner 6.173): the owner configures how
-- often the executor («المنفذ») must refresh «فرص المناقصات» (daily / weekly /
-- custom every N hours); whenever an executor passes and the refresh is due,
-- it searches per the binding instructions, records opportunities and then
-- records the pass (found/added counts), so the panel shows the last pass,
-- its result and the next due time. Opportunities carry a read state: new
-- ones are unread (sidebar badge, like orders), opening the details or
-- «تعليم الكل كمقروء» marks them read. Existing rows stay unread (read_at
-- NULL) — they are new to the owner.
ALTER TABLE tender_opportunities ADD COLUMN IF NOT EXISTS read_at timestamptz;
CREATE INDEX IF NOT EXISTS tender_opportunities_unread_idx
  ON tender_opportunities(created_at DESC) WHERE read_at IS NULL;

ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_cadence text NOT NULL DEFAULT 'daily'
  CHECK (executor_cadence IN ('daily', 'weekly', 'custom'));
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_interval_hours int NOT NULL DEFAULT 24
  CHECK (executor_interval_hours BETWEEN 1 AND 720);
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_run_at timestamptz;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_found int;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_added int;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_summary text NOT NULL DEFAULT '';
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_last_by text;
-- Separate from the instructions updated_by/updated_at: saving executor
-- settings alone must not mark the (default) search instructions as saved.
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_updated_at timestamptz;
ALTER TABLE tender_settings ADD COLUMN IF NOT EXISTS executor_updated_by text;
