-- Invoices & accounting entries (owner 6.109).
-- Most NX pages carry no price and no online payment: the deal is agreed
-- offline, an invoice is issued, and the customer pays by transfer in one or
-- more instalments. The invoice is the deal record (value excl. VAT, VAT,
-- total); each collected instalment is a payment_records row linked to it,
-- and confirming that payment is what earns the affiliate commission on the
-- collected net. Pages that later gain online payment feed the same
-- payment_records path through the generic signed payment-event intake.
-- accounting_entries is the append-only journal: invoice issued, payment
-- received, refund, void. Amounts NUMERIC(14,2), halalas in JS.

CREATE TABLE invoices (
  id             BIGSERIAL PRIMARY KEY,
  ref            TEXT NOT NULL UNIQUE,                    -- INV-XXXXXX (platform reference)
  number         TEXT,                                    -- invoice number as issued to the customer
  customer_id    BIGINT NOT NULL REFERENCES customers(id),
  opportunity_id BIGINT REFERENCES opportunities(id),
  lead_id        BIGINT REFERENCES hub_leads(id),
  product_id     INT REFERENCES products(id),
  subtotal       NUMERIC(14,2) NOT NULL CHECK (subtotal >= 0),  -- deal value excl. VAT
  vat_amount     NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total          NUMERIC(14,2) NOT NULL CHECK (total > 0),
  currency       TEXT NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
  issued_at      DATE NOT NULL DEFAULT CURRENT_DATE,
  due_at         DATE,
  status         TEXT NOT NULL DEFAULT 'issued'
                 CHECK (status IN ('issued','partially_paid','paid','void')),
  notes          TEXT,
  created_by     TEXT NOT NULL,
  voided_by      TEXT,
  voided_at      TIMESTAMPTZ,
  void_reason    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (subtotal + vat_amount = total),
  CHECK (due_at IS NULL OR due_at >= issued_at)
);
CREATE UNIQUE INDEX invoices_number ON invoices(number) WHERE number IS NOT NULL;
CREATE INDEX invoices_customer ON invoices(customer_id, created_at DESC);
CREATE INDEX invoices_opportunity ON invoices(opportunity_id);
CREATE INDEX invoices_status ON invoices(status, issued_at DESC);

ALTER TABLE payment_records
  ADD COLUMN IF NOT EXISTS invoice_id BIGINT REFERENCES invoices(id);
CREATE INDEX IF NOT EXISTS payment_records_invoice ON payment_records(invoice_id);

CREATE TABLE accounting_entries (
  id             BIGSERIAL PRIMARY KEY,
  entry_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  entry_type     TEXT NOT NULL CHECK (entry_type IN
                   ('invoice_issued','payment_received','refund','invoice_void','commission_earned')),
  debit_account  TEXT NOT NULL,
  credit_account TEXT NOT NULL,
  amount         NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency       TEXT NOT NULL DEFAULT 'SAR' CHECK (currency ~ '^[A-Z]{3}$'),
  invoice_id     BIGINT REFERENCES invoices(id),
  payment_id     BIGINT REFERENCES payment_records(id),
  commission_id  BIGINT REFERENCES commission_records(id),
  memo           TEXT,
  actor_label    TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX accounting_entries_invoice ON accounting_entries(invoice_id, id);
CREATE INDEX accounting_entries_date ON accounting_entries(entry_date DESC, id DESC);
CREATE TRIGGER accounting_entries_append_only BEFORE UPDATE OR DELETE ON accounting_entries
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();
