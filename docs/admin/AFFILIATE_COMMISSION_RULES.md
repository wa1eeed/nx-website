# Commission rules (Spec §47–§49)

- **No seeded rates.** Rules are created by finance or admin users in `/admin` → commission rules. A rule starts as a draft and is then activated. An active rule can only change `effective_until` and `public_note`.
- **Rule fields:**
  - kind: `percentage` (rate) or `fixed` (amount)
  - scope: marketer, group, page, site offer (owner 6.152), campaign or product
  - applies to: all payments or the first payment only
  - minimum payment
  - holding days (default 30)
  - approval: manual, or automatic after the hold
  - effective dates
- **Precedence** (most specific wins): marketer 16 > group 8 > page/site offer 5 > campaign 4 > product 2. Ties go to the newest activation.
- **Site offers (owner 6.152):** selecting a site solution/sector/service page as an offer in `/admin` → واجهة الصفحات والتصنيفات with a commission percentage syncs an active percentage rule scoped to that offer (`site_offer_id`, manual approval, 30-day hold). Changing the percentage archives the synced rule and creates a new one; clearing it or deleting the offer archives it. Attribution through the offer's tracked link stamps `site_offer_id` on the attribution and referral, so confirmed payments earn the offer rate through the same engine.
- **Base:** the eligible net amount (the paid amount without VAT), minus refunds. One payment earns at most one commission. Each installment earns on its own net.
- **Snapshot:** every commission stores the rule it used (`rule_snapshot`). Later rule changes never alter past commissions.
- **No rule:** the referral still becomes successful. The commission waits in `under_review` with no amount until someone recalculates it after creating a rule.
- **Statuses:** `pending` → (hold) → `approved` → `payable` → `paid`, plus `under_review` and `reversed`. Approval can require a second person (`hub_finance.four_eyes`).
