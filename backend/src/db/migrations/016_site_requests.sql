-- Site request form v2 (owner 6.34): the home/contact project-request wizard records its answers as
-- structured fields (not only free text), and a referral code the customer enters on the form is
-- kept on the lead with what the Hub did with it. Requests are listed in /admin → طلبات الموقع.

ALTER TABLE hub_leads
  ADD COLUMN IF NOT EXISTS entered_code        TEXT,
  ADD COLUMN IF NOT EXISTS entered_code_result TEXT
    CHECK (entered_code_result IS NULL OR entered_code_result IN ('referral_review','matched_existing','other_affiliate','invalid','not_tracked'));
COMMENT ON COLUMN hub_leads.entered_code IS 'Referral code the customer typed on a site form (upper case), as entered';
COMMENT ON COLUMN hub_leads.entered_code_result IS 'referral_review = opened a referral under review; matched_existing = same marketer as the link attribution; other_affiliate = a different marketer already holds the first valid touch; invalid = unknown, retired or inactive code; not_tracked = visitor declined tracking or bot';
CREATE INDEX IF NOT EXISTS hub_leads_entered_code ON hub_leads(entered_code) WHERE entered_code IS NOT NULL;

-- add the wizard's answers to the site-request form (keys that already exist are left alone)
UPDATE forms f SET
  fields = (
    SELECT jsonb_agg(CASE WHEN o->>'key' = 'referral_code'
      THEN o || '{"label":"كود الإحالة الذي أدخله العميل (يفتح إحالة قيد المراجعة)"}'::jsonb ELSE o END ORDER BY i)
    FROM jsonb_array_elements(f.fields) WITH ORDINALITY AS t(o, i)
  ) || COALESCE((
    SELECT jsonb_agg(n) FROM jsonb_array_elements('[
      {"key":"role","type":"text","label":"الدور في المنشأة","max_length":120},
      {"key":"sector","type":"text","label":"القطاع","max_length":40},
      {"key":"stage","type":"text","label":"مرحلة المنشأة","max_length":40},
      {"key":"service","type":"text","label":"الخدمة المطلوبة","max_length":40},
      {"key":"best_time","type":"text","label":"الوقت المفضل للتواصل","max_length":40}
    ]'::jsonb) n
    WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(f.fields) o WHERE o->>'key' = n->>'key')), '[]'::jsonb),
  version = f.version + 1,
  updated_at = now()
WHERE f.key = 'site-request';
