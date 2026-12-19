-- Affiliate registration admin email (owner 6.122): a new marketer application
-- emails the team in the same branded notice template as a new request, not
-- only an in-app bell entry. Recipients stay configurable in
-- /admin -> settings -> notifications (roles + extra addresses); the seed
-- mirrors the in-app rule from migration 005 and carries over any extra
-- addresses the owner already configured for new-request email, so the
-- people who hear about requests also hear about marketer applications.
-- ON CONFLICT DO NOTHING: an existing (possibly deliberately edited or
-- disabled) rule is never overridden.
INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('affiliate.registered', 'email', ARRAY['super_admin','marketing_manager'])
ON CONFLICT (event_type, channel) DO NOTHING;

UPDATE notification_rules r SET emails = o.emails FROM notification_rules o
  WHERE r.event_type = 'affiliate.registered' AND r.channel = 'email'
    AND o.event_type = 'request.received' AND o.channel = 'email'
    AND cardinality(r.emails) = 0 AND cardinality(o.emails) > 0;
