-- Electronic affiliate contract (owner 6.113): signed snapshot per terms version.
CREATE TABLE IF NOT EXISTS affiliate_contracts (
  id            BIGSERIAL PRIMARY KEY,
  profile_id    BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  terms_version TEXT NOT NULL,
  nationality   TEXT NOT NULL,
  id_type       TEXT NOT NULL CHECK (id_type IN ('national_id','iqama','passport')),
  id_number_sealed TEXT NOT NULL,
  id_last4      TEXT NOT NULL,
  snapshot      JSONB NOT NULL,
  signed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip            TEXT,
  user_agent    TEXT,
  UNIQUE (profile_id, terms_version)
);
CREATE INDEX IF NOT EXISTS affiliate_contracts_profile_idx ON affiliate_contracts(profile_id, signed_at DESC);
