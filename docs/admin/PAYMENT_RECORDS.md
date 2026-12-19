# Payment records (Spec §47–§48)

- **Created as `pending`**, either manually in `/admin` (with permission `payments.record`) or as an MCP draft. A payment must be linked to an opportunity before it can be confirmed.
- **Confirmation** needs `payments.confirm` and can require a second person (four-eyes). It runs §47 in one transaction:
  1. verify the payment
  2. mark the referral successful, if the minimum is met
  3. find the rule
  4. create the commission with its snapshot
  5. write the ledger entries
  6. emit the events
- **Provider webhooks:** `POST /api/hub/payments/webhooks/{provider}`, signed with `X-NX-Signature: t=…,v1=HMAC-SHA256("t.body")` using `PAYMENT_WEBHOOK_SECRET_{PROVIDER}`, with a 5-minute tolerance and replay protection. A webhook only confirms, fails or refunds records that already exist. A browser redirect is never proof of payment.
- **States:** `pending`, `confirmed`, `failed`, `partially_refunded`, `refunded`, `reversed`. `payment_history` and `refund_records` are append-only.
- **Amounts:** `amount`, `tax_amount`, `eligible_net_amount` (defaults to amount minus tax) and `currency`, all `NUMERIC`.

## Invoices and accounting entries (owner 6.109, migration `049_invoices_accounting.sql`)

Most NX pages carry no price and no online payment, so the deal is recorded
as an **invoice**: admin enters the deal value excl. VAT (`subtotal`), the VAT
rate (default 15%) or amount, the invoice number as issued, and links the
customer, opportunity and lead. Issuing writes an append-only
`accounting_entries` journal row (Dr Accounts receivable / Cr Revenue) and
sets the opportunity value to the invoice total.

- **Instalments:** each collected amount is recorded against the invoice
  (`POST /api/hub/invoices/:id/payments`). Its VAT share defaults to the
  invoice proportion, so the eligible net is the collected amount excl. VAT.
  Confirming the instalment (same screen, `payments.confirm`, four-eyes
  respected) runs the normal confirmation path: referral success, commission
  per instalment on the collected net, ledger, plus journal rows
  (Dr Bank / Cr Accounts receivable; Dr Commission expense / Cr Commission
  payable). Instalments can never exceed the invoice total.
- **Status:** `issued` → `partially_paid` → `paid` from collected minus
  refunds. A refund reopens the invoice and reverses/reduces that
  instalment's commission. **Void** requires no collected money, fails pending
  instalments, and writes a reversing journal row; the invoice stays in the
  record as `void`.
- **Admin:** Finance → «الفواتير والقيود» (invoices with invoiced/collected/
  outstanding/VAT totals and collection progress, plus the journal), invoice
  detail with instalments, commissions and entries, and an issue-invoice
  action on the customer page. Statements report invoiced, VAT, collected
  gross and outstanding per currency. The marketer wallet shows the source
  invoice reference and payment date only, never customer identity.
- **Paid pages (future):** the generic signed intake
  `POST /api/hub/payments/webhooks/{provider}` (HMAC `X-NX-Signature`,
  `PAYMENT_WEBHOOK_SECRET_{PROVIDER}`, replay-safe by event id) accepts
  `payment.confirmed` with `data.invoice_id`/`data.invoice_ref`, or with an
  existing `data.customer_id` + `data.opportunity_id`, plus
  `external_reference` and `amount` (optional `tax_amount`, `paid_at`,
  `method`, `currency`). It creates the payment against that existing record
  and confirms it through the identical path, so commissions earn
  automatically. It never invents a customer, opportunity or invoice, and an
  amount mismatch against an existing record is ignored. Provider adapters
  map their own payload/signature to this contract; no provider is faked.
