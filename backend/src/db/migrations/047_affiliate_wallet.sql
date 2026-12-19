-- Affiliate wallet & withdrawals: payout bank details (IBAN sealed at rest),
-- withdrawal requests over payable commissions, and an admin payout hold on
-- commissions. Additive only; the append-only ledger stays the balance source.

-- ---------- payout details (one per affiliate; IBAN never stored in clear) ----------
CREATE TABLE affiliate_payout_details (
  profile_id       BIGINT PRIMARY KEY REFERENCES affiliate_profiles(id),
  beneficiary_name TEXT NOT NULL,
  bank_name        TEXT NOT NULL,
  iban_sealed      TEXT NOT NULL,              -- core/secrets seal() output
  iban_last4       TEXT NOT NULL CHECK (iban_last4 ~ '^[A-Z0-9]{4}$'),
  iban_country     TEXT NOT NULL CHECK (iban_country ~ '^[A-Z]{2}$'),
  updated_by       TEXT NOT NULL,              -- actor label (affiliate:<id> or staff)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------- withdrawal requests ----------
-- A request covers a fixed set of payable commissions (link table below) and
-- snapshots the payout details at request time, so editing bank details later
-- never redirects an already-requested payment.
CREATE TABLE withdrawal_requests (
  id               BIGSERIAL PRIMARY KEY,
  ref              TEXT NOT NULL UNIQUE,       -- WD-XXXXXX
  profile_id       BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  amount           NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency         TEXT NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','rejected','cancelled','paid')),
  beneficiary_name TEXT NOT NULL,
  bank_name        TEXT NOT NULL,
  iban_sealed      TEXT NOT NULL,
  iban_last4       TEXT NOT NULL CHECK (iban_last4 ~ '^[A-Z0-9]{4}$'),
  iban_country     TEXT NOT NULL CHECK (iban_country ~ '^[A-Z]{2}$'),
  payout_id        BIGINT REFERENCES payout_records(id),
  requested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by      TEXT,
  reviewed_at      TIMESTAMPTZ,
  review_reason    TEXT,
  cancelled_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((status = 'paid') = (payout_id IS NOT NULL))
);
CREATE INDEX withdrawal_requests_profile ON withdrawal_requests(profile_id, created_at DESC);
CREATE INDEX withdrawal_requests_status ON withdrawal_requests(status, created_at DESC);

-- Commissions covered by a request, with the amount frozen at request time.
-- `active` is true while the request is pending/approved; the partial unique
-- index makes it impossible for one commission to sit in two open requests.
CREATE TABLE withdrawal_request_commissions (
  withdrawal_id BIGINT NOT NULL REFERENCES withdrawal_requests(id),
  commission_id BIGINT NOT NULL REFERENCES commission_records(id),
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  active        BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (withdrawal_id, commission_id)
);
CREATE UNIQUE INDEX withdrawal_request_commissions_open
  ON withdrawal_request_commissions(commission_id) WHERE active;
CREATE INDEX withdrawal_request_commissions_withdrawal
  ON withdrawal_request_commissions(withdrawal_id);

-- ---------- admin payout hold on a commission ----------
-- Held commissions stay in their ledger bucket but are excluded from
-- withdrawals and from manual payouts until released.
ALTER TABLE commission_records ADD COLUMN payout_hold_at TIMESTAMPTZ;
ALTER TABLE commission_records ADD COLUMN payout_hold_by TEXT;
ALTER TABLE commission_records ADD COLUMN payout_hold_reason TEXT;
CREATE INDEX commission_records_payout_hold
  ON commission_records(profile_id) WHERE payout_hold_at IS NOT NULL;

-- Finance settings: minimum withdrawal and the withdrawals on/off switch
-- (defaults also live in code, so a missing key is fine).
UPDATE settings SET value = value || '{"min_withdrawal":"100.00","withdrawals_enabled":true}'::jsonb
WHERE key = 'hub_finance' AND NOT (value ? 'min_withdrawal');

INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('withdrawal.requested', 'in_app', ARRAY['super_admin','finance_manager'])
ON CONFLICT (event_type, channel) DO NOTHING;
