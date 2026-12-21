-- Deleted-request lead visibility + trash retention (owner 6.135).
-- Deleting a request used to leave its lead in the pipeline forever, even
-- when every request of that person was deleted. The code now auto-archives
-- such a lead (reversible; restoring a request brings it back) unless a
-- guard applies: linked customer / converted stage, manually created lead,
-- an opportunity, money (invoice or open/paid commission), or a live
-- referral. This migration repairs the rows that already drifted, with the
-- same guards, and adds purged_at for the 90-day trash retention sweep
-- (personal data anonymised after 90 days in the trash; audit and money
-- skeletons stay).

ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;
ALTER TABLE hub_leads        ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;
ALTER TABLE customers        ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ;

WITH drifted AS (
  SELECT l.id,
         (SELECT max(s.deleted_at) FROM form_submissions s WHERE s.lead_id = l.id) AS last_deleted
  FROM hub_leads l
  WHERE l.deleted_at IS NULL AND l.merged_into_id IS NULL AND l.archived_at IS NULL
    AND l.customer_id IS NULL AND l.status <> 'converted' AND l.source <> 'manual'
    AND EXISTS (SELECT 1 FROM form_submissions s WHERE s.lead_id = l.id AND s.deleted_at IS NOT NULL)
    AND NOT EXISTS (SELECT 1 FROM form_submissions s
                    WHERE s.lead_id = l.id AND s.deleted_at IS NULL AND s.status <> 'spam')
    AND NOT EXISTS (SELECT 1 FROM opportunities o WHERE o.lead_id = l.id)
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.lead_id = l.id
                    OR i.opportunity_id IN (SELECT id FROM opportunities WHERE lead_id = l.id))
    AND NOT EXISTS (SELECT 1 FROM commission_records c JOIN referrals r ON r.id = c.referral_id
                    WHERE r.lead_id = l.id
                      AND c.status IN ('pending','under_review','approved','payable','paid'))
    AND NOT EXISTS (SELECT 1 FROM referrals r WHERE r.lead_id = l.id
                    AND r.status NOT IN ('rejected','cancelled','reversed'))
), moved AS (
  UPDATE hub_leads l
  SET archived_at = COALESCE(d.last_deleted, now()),
      archived_by = 'system',
      archive_reason = 'auto:all-requests-deleted — أُرشف تلقائيًا: حُذفت كل طلباته الحية فلا يظهر في العملاء المحتملين. استعادة طلب تعيده.',
      updated_at = now()
  FROM drifted d
  WHERE l.id = d.id
  RETURNING l.id
)
INSERT INTO lead_activities(lead_id, actor_label, kind, body, data)
SELECT id, 'system', 'note',
       'أُرشف تلقائيًا لأن كل طلباته الحية محذوفة؛ استعادة أي طلب تعيده إلى المتابعة.',
       '{"auto_archived":true,"via":"backfill_056"}'::jsonb
FROM moved;
