# Commission rules (Spec §47–§49)

- **No seeded rates.** Rules are created by finance or admin users in `/admin` → commission rules. A rule starts as a draft and is then activated. An active rule can only change `effective_until` and `public_note`.
- **Rule fields:**
  - kind: `percentage` (rate) or `fixed` (amount)
  - scope: marketer, group, page, campaign or product
  - applies to: all payments or the first payment only
  - minimum payment
  - holding days (default 30)
  - approval: manual, or automatic after the hold
  - effective dates
- **Precedence** (most specific wins): marketer 16 > group 8 > page 5 > campaign 4 > product 2. Ties go to the newest activation.
- **Base:** the eligible net amount (the paid amount without VAT), minus refunds. One payment earns at most one commission. Each installment earns on its own net.
- **Snapshot:** every commission stores the rule it used (`rule_snapshot`). Later rule changes never alter past commissions.
- **No rule:** the referral still becomes successful. The commission waits in `under_review` with no amount until someone recalculates it after creating a rule.
- **Statuses:** `pending` → (hold) → `approved` → `payable` → `paid`, plus `under_review` and `reversed`. Approval can require a second person (`hub_finance.four_eyes`).
