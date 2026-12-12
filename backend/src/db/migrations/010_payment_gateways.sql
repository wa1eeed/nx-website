-- Online payment gateway charges (Tap Payments). One row per hosted payment link issued
-- for a pending payment record. The charge status from the gateway never confirms a
-- payment by itself in test mode; in live mode a verified CAPTURED webhook runs the same
-- confirmation logic as a finance user (Spec §48).
CREATE TABLE gateway_charges (
  id            BIGSERIAL PRIMARY KEY,
  payment_id    BIGINT NOT NULL REFERENCES payment_records(id),
  provider      TEXT NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,30}$'),
  mode          TEXT NOT NULL CHECK (mode IN ('test','live')),
  charge_id     TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'INITIATED',
  amount        NUMERIC(14,3) NOT NULL,
  currency      TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  payment_url   TEXT,
  created_by    TEXT NOT NULL,
  last_payload  JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, charge_id)
);
CREATE INDEX gateway_charges_payment ON gateway_charges(payment_id);
