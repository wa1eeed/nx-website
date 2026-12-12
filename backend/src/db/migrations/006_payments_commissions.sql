-- M6: payment records, commission rules, commissions, append-only ledger, payouts
-- (Spec §43, §47–§50, §52). Money is NUMERIC(14,2) in SQL and integer halalas in JS.
-- No commission rate is seeded: a commission exists only under a rule the admin created
-- and activated. The legacy products.commission_pct is NOT read by this engine.

-- ---------- payment records (§47, §48) ----------
CREATE TABLE payment_records (
  id                   BIGSERIAL PRIMARY KEY,
  ref                  TEXT NOT NULL UNIQUE,                         -- PAY-XXXXXX
  customer_id          BIGINT NOT NULL REFERENCES customers(id),
  opportunity_id       BIGINT REFERENCES opportunities(id),           -- required to confirm
  lead_id              BIGINT REFERENCES hub_leads(id),
  referral_id          BIGINT REFERENCES referrals(id),               -- set when confirmed
  product_id           INT REFERENCES products(id),
  invoice_ref          TEXT,
  provider             TEXT NOT NULL DEFAULT 'manual' CHECK (provider ~ '^[a-z0-9_]{2,30}$'),
  external_reference   TEXT,
  amount               NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  tax_amount           NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  eligible_net_amount  NUMERIC(14,2) NOT NULL CHECK (eligible_net_amount >= 0),
  currency             TEXT NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
  method               TEXT NOT NULL CHECK (method IN ('bank_transfer','payment_gateway','card','other')),
  paid_at              DATE NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','confirmed','failed','partially_refunded','refunded','reversed')),
  verification_status  TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','verified','rejected')),
  recorded_by          TEXT NOT NULL,
  verified_by          TEXT,
  verified_at          TIMESTAMPTZ,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (tax_amount + eligible_net_amount <= amount)
);
CREATE UNIQUE INDEX payment_records_external ON payment_records(provider, external_reference) WHERE external_reference IS NOT NULL;
CREATE INDEX payment_records_opportunity ON payment_records(opportunity_id);
CREATE INDEX payment_records_customer ON payment_records(customer_id);
CREATE INDEX payment_records_status ON payment_records(status, created_at DESC);

CREATE TABLE refund_records (
  id                  BIGSERIAL PRIMARY KEY,
  payment_id          BIGINT NOT NULL REFERENCES payment_records(id),
  kind                TEXT NOT NULL CHECK (kind IN ('refund','reversal')),
  amount              NUMERIC(14,2) NOT NULL CHECK (amount > 0),         -- gross returned
  eligible_net_amount NUMERIC(14,2) NOT NULL CHECK (eligible_net_amount >= 0), -- share of the eligible net
  external_reference  TEXT,
  reason              TEXT NOT NULL,
  recorded_by         TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refund_records_payment ON refund_records(payment_id);
CREATE UNIQUE INDEX refund_records_external ON refund_records(payment_id, external_reference) WHERE external_reference IS NOT NULL;
CREATE TRIGGER refund_records_append_only BEFORE UPDATE OR DELETE ON refund_records FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

CREATE TABLE payment_history (
  id          BIGSERIAL PRIMARY KEY,
  payment_id  BIGINT NOT NULL REFERENCES payment_records(id),
  action      TEXT NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_label TEXT NOT NULL,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payment_history_payment ON payment_history(payment_id, at);
CREATE TRIGGER payment_history_append_only BEFORE UPDATE OR DELETE ON payment_history FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Provider webhooks (§48): signature-verified, each provider event processed once.
CREATE TABLE inbound_webhooks (
  id           BIGSERIAL PRIMARY KEY,
  provider     TEXT NOT NULL,
  event_id     TEXT NOT NULL,
  event_type   TEXT,
  payload      JSONB NOT NULL,
  outcome      TEXT NOT NULL DEFAULT 'received',
  detail       TEXT,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

-- ---------- commission rules (§49) ----------
-- Precedence (most specific wins): affiliate+product > affiliate > group > page/campaign >
-- product > program default. Same specificity: newest effective_from, then newest id.
CREATE TABLE commission_rules (
  id               BIGSERIAL PRIMARY KEY,
  name             TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN ('percentage','fixed')),
  rate             NUMERIC(7,4) CHECK (rate > 0 AND rate <= 100),           -- percent
  fixed_amount     NUMERIC(14,2) CHECK (fixed_amount > 0),
  currency         TEXT NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
  profile_id       BIGINT REFERENCES affiliate_profiles(id),
  group_id         BIGINT REFERENCES affiliate_groups(id),
  product_id       INT REFERENCES products(id),
  page_id          BIGINT REFERENCES landing_pages(id),
  campaign_id      BIGINT REFERENCES campaigns(id),
  applies_to       TEXT NOT NULL DEFAULT 'all_payments' CHECK (applies_to IN ('all_payments','first_payment')),
  min_payment      NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (min_payment >= 0),
  holding_days     INT NOT NULL DEFAULT 30 CHECK (holding_days BETWEEN 0 AND 365),
  approval         TEXT NOT NULL DEFAULT 'manual' CHECK (approval IN ('manual','auto_after_hold')),
  effective_from   DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_until  DATE,
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  public_note      TEXT,                                                   -- what affiliates see in the library
  created_by       TEXT NOT NULL,
  activated_by     TEXT,
  activated_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'percentage' AND rate IS NOT NULL AND fixed_amount IS NULL) OR (kind = 'fixed' AND fixed_amount IS NOT NULL AND rate IS NULL)),
  CHECK (num_nonnulls(page_id, campaign_id) <= 1),
  CHECK (effective_until IS NULL OR effective_until >= effective_from)
);
CREATE INDEX commission_rules_active ON commission_rules(status, effective_from);

-- ---------- commissions (§43 commission status, §49) ----------
-- One commission per payment: the same paid amount never earns twice.
CREATE TABLE commission_records (
  id             BIGSERIAL PRIMARY KEY,
  ref            TEXT NOT NULL UNIQUE,                          -- COM-XXXXXX
  profile_id     BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  referral_id    BIGINT NOT NULL REFERENCES referrals(id),
  payment_id     BIGINT NOT NULL UNIQUE REFERENCES payment_records(id),
  rule_id        BIGINT REFERENCES commission_rules(id),
  rule_snapshot  JSONB,                                         -- frozen rule at calculation time
  base_amount    NUMERIC(14,2) NOT NULL,                        -- eligible net paid
  amount         NUMERIC(14,2),                                 -- NULL = needs a rule / review
  currency       TEXT NOT NULL DEFAULT 'SAR',
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','under_review','approved','payable','paid','reversed','adjusted')),
  status_reason  TEXT,
  hold_until     DATE,
  approved_by    TEXT,
  approved_at    TIMESTAMPTZ,
  payout_id      BIGINT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX commission_records_profile ON commission_records(profile_id, created_at DESC);
CREATE INDEX commission_records_status ON commission_records(status);

-- ---------- payouts (§50: manual only; no transfers, no wallet) ----------
CREATE TABLE payout_records (
  id           BIGSERIAL PRIMARY KEY,
  ref          TEXT NOT NULL UNIQUE,                            -- PO-XXXXXX
  profile_id   BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  amount       NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency     TEXT NOT NULL DEFAULT 'SAR',
  method       TEXT NOT NULL CHECK (method IN ('bank_transfer','other')),
  reference    TEXT NOT NULL,                                   -- bank transfer reference
  paid_at      DATE NOT NULL,
  notes        TEXT,
  recorded_by  TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER payout_records_append_only BEFORE UPDATE OR DELETE ON payout_records FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();
ALTER TABLE commission_records ADD CONSTRAINT commission_records_payout FOREIGN KEY (payout_id) REFERENCES payout_records(id);

-- ---------- affiliate financial ledger (§50) ----------
-- Append-only. Balances are sums of the bucket deltas; there is no editable balance.
--   earned:   pending +x            approved: pending -x, approved +x
--   payable:  approved -x, payable +x   paid: payable -x, paid +x
--   reversed: <bucket> -x, reversed +x   adjusted: <bucket> ±x (reason required)
CREATE TABLE commission_ledger (
  id              BIGSERIAL PRIMARY KEY,
  profile_id      BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  commission_id   BIGINT REFERENCES commission_records(id),
  payment_id      BIGINT REFERENCES payment_records(id),
  refund_id       BIGINT REFERENCES refund_records(id),
  payout_id       BIGINT REFERENCES payout_records(id),
  entry_type      TEXT NOT NULL CHECK (entry_type IN ('earned','approved','payable','paid','reversed','adjusted')),
  pending_delta   NUMERIC(14,2) NOT NULL DEFAULT 0,
  approved_delta  NUMERIC(14,2) NOT NULL DEFAULT 0,
  payable_delta   NUMERIC(14,2) NOT NULL DEFAULT 0,
  paid_delta      NUMERIC(14,2) NOT NULL DEFAULT 0,
  reversed_delta  NUMERIC(14,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'SAR',
  reason          TEXT,
  actor_label     TEXT NOT NULL,
  at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX commission_ledger_profile ON commission_ledger(profile_id, at);
CREATE INDEX commission_ledger_commission ON commission_ledger(commission_id);
CREATE TRIGGER commission_ledger_append_only BEFORE UPDATE OR DELETE ON commission_ledger FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Per-page affiliate audience (§38): all affiliates, or only chosen groups/affiliates.
CREATE TABLE page_affiliate_access (
  page_id     BIGINT NOT NULL REFERENCES landing_pages(id) ON DELETE CASCADE,
  group_id    BIGINT REFERENCES affiliate_groups(id) ON DELETE CASCADE,
  profile_id  BIGINT REFERENCES affiliate_profiles(id) ON DELETE CASCADE,
  CHECK (num_nonnulls(group_id, profile_id) = 1)
);
CREATE UNIQUE INDEX page_affiliate_access_u ON page_affiliate_access(page_id, COALESCE(group_id, 0), COALESCE(profile_id, 0));

-- Finance settings (§47): success at the first confirmed non-zero eligible payment unless the
-- admin sets a minimum; optional four-eyes (recorder cannot confirm their own payment).
INSERT INTO settings(key, value) VALUES
  ('hub_finance', '{"min_success_payment":0,"four_eyes":false,"default_currency":"SAR"}')
ON CONFLICT (key) DO NOTHING;


INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('payment.recorded',     'in_app', ARRAY['super_admin','finance_manager']),
  ('referral.successful',  'in_app', ARRAY['super_admin','marketing_manager','finance_manager']),
  ('commission.created',   'in_app', ARRAY['super_admin','finance_manager'])
ON CONFLICT (event_type, channel) DO NOTHING;
