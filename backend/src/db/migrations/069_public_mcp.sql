-- Public MCP "Your Tech Assistant by NX" (owner 6.170): customers browse NX
-- services/sectors/offers and submit a request from inside their AI agent.
-- Physically separate from the admin MCP; closed public tools only.
-- Requests reuse the site request path (form_submissions + intake +
-- request.received) with source 'mcp'. No OTP in v1 (owner decision
-- 2026-12-25): contact_verified=false marks the request unverified in admin.

ALTER TABLE hub_leads DROP CONSTRAINT IF EXISTS hub_leads_source_check;
ALTER TABLE hub_leads ADD CONSTRAINT hub_leads_source_check
  CHECK (source IN ('form','whatsapp','phone','email','manual','referral','event','mcp'));

ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'form',
  ADD COLUMN IF NOT EXISTS contact_verified BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS tracking_token_hash TEXT;
COMMENT ON COLUMN form_submissions.channel IS 'Intake channel: form (site) or mcp (public MCP agent request)';
COMMENT ON COLUMN form_submissions.contact_verified IS 'False for public MCP requests: no OTP in v1, shown as unverified in admin';
COMMENT ON COLUMN form_submissions.tracking_token_hash IS 'SHA-256 of the customer tracking token (public MCP only); the plain token is shown once';

-- The MCP request form row: form_submissions.form_id is NOT NULL, and the
-- request must appear in the same inbox as site requests.
INSERT INTO forms(key, name, lang, fields, settings, created_by) VALUES (
  'mcp-request', 'طلب عبر مساعدك التقني من NX', 'ar', '[]'::jsonb,
  '{"interest":"طلب عبر وكيل ذكاء اصطناعي","success_message":"وصلنا طلبك. سيتواصل معك فريق NX."}'::jsonb,
  'migration-065')
ON CONFLICT (key) DO NOTHING;

-- Smart-form sessions: short-lived drafts, token stored hashed only.
CREATE TABLE IF NOT EXISTS public_mcp_sessions (
  id            BIGSERIAL PRIMARY KEY,
  token_hash    TEXT NOT NULL UNIQUE,
  lang          TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  platform      TEXT,
  data          JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_hash       TEXT,
  submitted_ref TEXT,
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT now() + interval '1 hour',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_mcp_sessions_expiry ON public_mcp_sessions(expires_at);
