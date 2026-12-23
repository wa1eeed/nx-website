-- Request section/CTA source (owner-agreed measurement pass, 2026-12-24): a form
-- submission now also keeps which page section held the form and the last CTA the
-- visitor clicked on that page before submitting, so a request can be tied to the
-- section/CTA that produced it, not only to its UTM/referrer (migration 036).
-- Values are short validated slugs captured at submit time; additive only and the
-- public form never depends on these columns. No backfill: older requests have no
-- recorded section/CTA and stay honestly empty.
ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS source_section TEXT,
  ADD COLUMN IF NOT EXISTS source_cta     TEXT;
COMMENT ON COLUMN form_submissions.source_section IS 'Id of the landing section that held the submitted form (validated slug, captured at submit time)';
COMMENT ON COLUMN form_submissions.source_cta IS 'Last CTA action (data-lp-cta) clicked on the page before submitting, e.g. header, sticky, form; validated slug';
CREATE INDEX IF NOT EXISTS form_submissions_source_cta ON form_submissions(source_cta, created_at DESC) WHERE source_cta IS NOT NULL;
