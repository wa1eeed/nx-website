-- Smoke-journey gap fixes (owner 6.126). Money/data safety defaults:
--  * email opt-out is per ADDRESS, not per lead: a new lead with an opted-out
--    address must not resurrect bulk mail to it.
--  * form submissions carry a client idempotency key so a retried submit
--    returns the first request instead of creating a second one.
--  * the journal can split VAT out of revenue and mirror commission
--    adjustments/reversals (previously one combined invoice line and no
--    commission-adjustment lines at all).
--  * 'adjusted' is a commission LEDGER entry type, never a commission status
--    (an adjusted commission keeps its stage); remove it from the status
--    domain. Any legacy row in that state returns to 'pending' — the safest
--    bucket, since it cannot be paid until staff approve it again.

CREATE TABLE IF NOT EXISTS email_optouts (
  email        TEXT PRIMARY KEY,               -- lower-cased address
  opted_out_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source       TEXT NOT NULL DEFAULT 'unsubscribe',
  lead_id      BIGINT REFERENCES hub_leads(id)
);
INSERT INTO email_optouts(email, opted_out_at, source, lead_id)
  SELECT lower(email), min(email_opt_out_at), 'legacy_lead_opt_out', min(id)
  FROM hub_leads WHERE email IS NOT NULL AND email <> '' AND email_opt_out_at IS NOT NULL
  GROUP BY lower(email)
ON CONFLICT (email) DO NOTHING;

ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS form_submissions_idempotency
  ON form_submissions(form_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE accounting_entries DROP CONSTRAINT IF EXISTS accounting_entries_entry_type_check;
ALTER TABLE accounting_entries ADD CONSTRAINT accounting_entries_entry_type_check
  CHECK (entry_type IN ('invoice_issued','vat_output','payment_received','refund',
                        'invoice_void','commission_earned','commission_adjusted',
                        'commission_reversed'));

UPDATE commission_records SET status='pending',
  status_reason='legacy adjusted status normalised to pending (owner 6.126)'
  WHERE status='adjusted';
ALTER TABLE commission_records DROP CONSTRAINT IF EXISTS commission_records_status_check;
ALTER TABLE commission_records ADD CONSTRAINT commission_records_status_check
  CHECK (status IN ('pending','under_review','approved','payable','paid','reversed'));
