# Financial ledger (Spec §50)

- `commission_ledger` is append-only: DB triggers refuse UPDATE and DELETE.
- Each row carries signed deltas for `pending`, `approved`, `payable`, `paid` and `reversed`, with the commission, the payment and a reason.
- **Balances are computed** by summing the deltas per marketer and are never stored. `balances()` and the portal read the same query.
- **Refunds:**
  - A partial refund recomputes the commission on the reduced net and writes the difference.
  - A full refund or a reversal writes a `reversed` entry.
  - Nothing is edited in place.
- **Payouts:** recorded manually with a bank reference in `payout_records`, which is append-only. A payout cannot exceed the payable balance. A correction after payout shows as an amount owed back.
- **Reconciliation:** the sum of ledger deltas equals the sum of commission amounts by status. This is covered by test PC10.
