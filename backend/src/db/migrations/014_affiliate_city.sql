-- Owner instruction 6.26 (2026-12-13): affiliates give their country and city at sign-up.
-- country now holds an ISO 3166-1 alpha-2 code for new applicants (older rows keep their text).
ALTER TABLE affiliate_profiles ADD COLUMN IF NOT EXISTS city text;
