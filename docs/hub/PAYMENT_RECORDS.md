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
