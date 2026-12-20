-- Lead/request contact sync (owner 6.130).
-- Request handling used to move only the request: a request could be worked,
-- answered and closed while its lead still read "new, not contacted yet"
-- (جديد، لم يتواصل بعد) in the leads table. The code now advances a "new"
-- lead to "contacted" on any documented handling; this migration repairs the
-- rows that already drifted, using only evidence already on record:
--   * a request past "new" (in progress / replied / waiting / done / closed),
--   * a sent email on a request, or a personal (single) email-center send,
--   * a logged contact event (call / meeting / WhatsApp / email / reply),
--   * a recorded first response.
-- Bulk campaign mail is marketing, not contact, and is not evidence.
-- Only "new" leads move; further stages are never regressed, and closing a
-- request never closes the person.

WITH evidence AS (
  SELECT l.id,
         LEAST(
           COALESCE(l.first_response_at, 'infinity'::timestamptz),
           COALESCE((SELECT min(s.updated_at) FROM form_submissions s
                     WHERE s.lead_id = l.id AND s.deleted_at IS NULL
                       AND s.status IN ('in_progress','replied','waiting','done','closed')),
                    'infinity'::timestamptz),
           COALESCE((SELECT min(m.created_at) FROM request_messages m
                     JOIN form_submissions s ON s.id = m.submission_id
                     WHERE s.lead_id = l.id AND m.direction = 'out' AND m.status = 'sent'),
                    'infinity'::timestamptz),
           COALESCE((SELECT min(o.sent_at) FROM outbound_emails o
                     JOIN email_campaigns c ON c.id = o.campaign_id
                     WHERE o.lead_id = l.id AND c.kind = 'single' AND o.status = 'sent'),
                    'infinity'::timestamptz),
           COALESCE((SELECT min(a.at) FROM lead_activities a
                     WHERE a.lead_id = l.id AND a.kind = 'event'),
                    'infinity'::timestamptz)
         ) AS at
  FROM hub_leads l
  WHERE l.status = 'new' AND l.deleted_at IS NULL AND l.merged_into_id IS NULL
), moved AS (
  UPDATE hub_leads l
  SET status = 'contacted',
      stage_changed_at = CASE WHEN e.at = 'infinity'::timestamptz THEN now() ELSE e.at END,
      first_response_at = COALESCE(l.first_response_at,
                                   CASE WHEN e.at = 'infinity'::timestamptz THEN now() ELSE e.at END),
      updated_at = now()
  FROM evidence e
  WHERE l.id = e.id AND e.at <> 'infinity'::timestamptz
  RETURNING l.id
)
INSERT INTO lead_activities(lead_id, actor_label, kind, body, data)
SELECT id, 'system', 'status',
       'مزامنة حالة: كان له تعامل موثق (طلب مُعالج أو بريد أو تواصل مسجل) وبقي «جديد»، فانتقل إلى «تم التواصل».',
       '{"from":"new","to":"contacted","via":"backfill_054"}'::jsonb
FROM moved;
