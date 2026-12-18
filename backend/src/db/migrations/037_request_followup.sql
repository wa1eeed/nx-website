-- Request follow-up reminder (2026-12-18). A request that stays "new" (جديد) for more than
-- one business day (Sunday to Thursday, Asia/Riyadh) raises a request.stale notice through the
-- existing notifications system, at most once per request per day. The instant notice on a new
-- request (request.received, migration 018) and the status workflow
-- (new/in_progress/replied/waiting/done/closed/spam, migration 018) already exist and are reused
-- as they are. This migration only adds the reminder notice rules and a timeline kind for it.

-- the reminder lands on the request timeline, next to notes and status changes
ALTER TABLE request_events DROP CONSTRAINT IF EXISTS request_events_kind_check;
ALTER TABLE request_events ADD CONSTRAINT request_events_kind_check
  CHECK (kind IN ('received','note','status','assign','email_out','email_in','crm','email_event','reminder'));

-- reminder rules mirror the new-request notice, and also reach the assignee when there is one
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('request.stale', 'email',  ARRAY['super_admin','sales_agent']),
  ('request.stale', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
-- carry over any extra addresses the owner set on the new-request email rule
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type='request.stale' AND r.channel='email' AND o.event_type='request.received' AND o.channel='email' AND cardinality(o.emails) > 0;
UPDATE notification_rules SET to_assigned = true WHERE event_type = 'request.stale';
