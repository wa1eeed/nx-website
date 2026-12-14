-- Customer replies stand out (owner 6.51): a request with a reply nobody has read yet is flagged,
-- listed first under "ردود جديدة", and announced by a notice (in-app + email).
ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS reply_unread_at TIMESTAMPTZ;
COMMENT ON COLUMN form_submissions.reply_unread_at IS 'Time of the oldest customer reply not yet seen by staff; cleared when the request is opened, answered or its status changes';
CREATE INDEX IF NOT EXISTS form_submissions_reply_unread ON form_submissions(reply_unread_at) WHERE reply_unread_at IS NOT NULL;
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('request.reply', 'email',  ARRAY['super_admin','sales_agent']),
  ('request.reply', 'in_app', ARRAY['super_admin','marketing_manager','sales_agent'])
ON CONFLICT (event_type, channel) DO NOTHING;
UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type='request.reply' AND r.channel='email' AND o.event_type='request.received' AND o.channel='email' AND cardinality(o.emails) > 0;
UPDATE notification_rules SET to_assigned = true WHERE event_type = 'request.reply';
