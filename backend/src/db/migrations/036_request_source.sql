-- Request source capture (owner 6.83, 2026-12-18): every form submission keeps the marketing
-- source it arrived with (UTM parameters and the referring host), copied server-side at submit
-- time from the page address and the visit. Before this, the source lived only on the visit,
-- so a request could not be tied to its campaign once the visit was gone or never recorded
-- (spam, opted-out visitors). Additive only; the public form never depends on these columns.
ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS utm_source    TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium    TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign  TEXT,
  ADD COLUMN IF NOT EXISTS utm_content   TEXT,
  ADD COLUMN IF NOT EXISTS utm_term      TEXT,
  ADD COLUMN IF NOT EXISTS utm_id        TEXT,
  ADD COLUMN IF NOT EXISTS referrer_host TEXT;
COMMENT ON COLUMN form_submissions.utm_source IS 'UTM source captured server-side at submit time (page address, else the visit)';
COMMENT ON COLUMN form_submissions.referrer_host IS 'External referring host of the visit that submitted the form (host only, never a full URL)';
CREATE INDEX IF NOT EXISTS form_submissions_page ON form_submissions(page_id, created_at DESC);
CREATE INDEX IF NOT EXISTS form_submissions_source ON form_submissions(utm_source, created_at DESC);

-- Backfill from the visit each existing request already points to (real recorded data only).
UPDATE form_submissions s SET
  utm_source = COALESCE(s.utm_source, v.utm_source),
  utm_medium = COALESCE(s.utm_medium, v.utm_medium),
  utm_campaign = COALESCE(s.utm_campaign, v.utm_campaign),
  utm_content = COALESCE(s.utm_content, v.utm_content),
  utm_term = COALESCE(s.utm_term, v.utm_term),
  utm_id = COALESCE(s.utm_id, v.utm_id),
  referrer_host = COALESCE(s.referrer_host, v.referrer_host)
FROM visits v WHERE v.id = s.visit_id
  AND (s.utm_source IS NULL OR s.referrer_host IS NULL);
