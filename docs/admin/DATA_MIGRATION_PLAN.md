# Data Migration Plan — legacy NX Partners → NX Business Hub (Spec §33, §61 I7)

> **Update 2026-12-11 (owner, D-15):** the legacy program holds **no real partner
> data**. This plan is kept as the safety checklist for cut-over: run the
> inventory query (section 2) to confirm the tables are empty or test-only, then
> retire the old pages and code with the owner's approval. Data-mapping
> sections apply only if the inventory unexpectedly finds real rows.

Status: **plan only.** Nothing in production is touched until the owner approves
the run (Spec: no data deletion or production change without authorisation).

## 1. Principles

1. Legacy tables are **never dropped or rewritten** by the migration. New Hub tables
   are filled from them; legacy rows get a `migrated_to` reference only.
2. Every active code and link keeps resolving (Spec §33, §36).
3. Money reconciles to the halala: for every partner, the Hub ledger buckets
   must equal the legacy ledger + pending conversions before cut-over.
4. Idempotent: running it twice produces the same result (`legacy_map` table
   keyed by `(legacy_table, legacy_id)`).
5. Reversible: rollback = restore the pre-run dump, or simply keep serving the
   legacy endpoints (they are untouched until cut-over).

## 2. Pre-flight (read-only)

- `pg_dump -Fc` of the production DB to off-server storage (R2 private bucket),
  checksum recorded. Restore tested into staging.
- Inventory query: counts per legacy table, partners by status, sum of ledger by
  type, pending conversions, open payouts, codes in use in the last 90 days.
- Owner reviews the inventory and decides policies (section 5).

## 3. Mapping

| Legacy | Hub | Rule |
|---|---|---|
| `partners` (role=partner) | `users` + `user_roles(affiliate)` + `affiliate_profiles` | password hash kept (bcrypt), email, phone, lang; status map: `pending`→`pending_approval`, `active`→`active`, `suspended`→`suspended`; `company`→account type company. IBAN moved to payout details (encrypted at rest field). |
| `partners` (role=admin) | `users` + `user_roles(super_admin)` | owner confirms each admin. |
| `partners.ref_code` | `affiliate_codes(code, is_primary=true)` | kept verbatim, so `?ref=OLD` keeps working. New-format code (`NX-A####`) issued as additional primary only if owner wants; old stays as alias. |
| `partners.coupon_code` | `affiliate_codes(kind='coupon')` | kept verbatim. |
| `links` | `tracking_links` (owner = affiliate) | campaign → utm_campaign. |
| `clicks` (last 90 d) | `attribution_touchpoints` + `affiliate_clicks` | hashed IP kept; older clicks archived as aggregates only. |
| `leads` | `leads` (+ `customers` when won) | direct leads stay direct; `partner_id` → referral in status by legacy status (`pending`→`interested_lead`, `won`→`successful`*, `lost`→`rejected`). |
| `conversions` (approved) + `ledger` | `commission_records(source='legacy')` + `commission_ledger` | amounts copied exactly; rule snapshot = `{legacy:true, pct}`. *Legacy "won" success had no payment record: flagged `legacy_unverified_payment` for owner review rather than silently treated as Spec-compliant. |
| `conversions` (pending) | `commission_records(status='under_review')` | |
| `payouts` | `payout_records` + ledger `paid` entries | |
| `settings.program` | `attribution_policies` v0 (60 d, legacy) + program settings | Existing referrals keep their 60-day policy (no retroactive change, §42); new touches use v1 (90 d). Rates are **not** copied into default rules (§49: no unapproved rates) unless the owner confirms them. |

## 4. Run order

1. Deploy Hub with migrations up to the current version (new tables only).
2. Run `npm run migrate:legacy -- --dry-run` → report (counts, mapping, conflicts).
3. Owner approves report → run for real inside one transaction per entity group.
4. Reconciliation report: per affiliate, legacy vs Hub balances; must be zero diff.
5. Switch tracking (`nx.js` beacon + `/r`) to Hub endpoints; legacy endpoints answer
   via the Hub (compatibility routes) for at least 180 days.
6. Old pages `/{ar,en}/affiliate/{portal,admin,login,register}` 301 to the new Hub
   pages (only after owner sign-off).

## 5. Decisions needed from the owner

- Is `api.nx.sa` live with real partner data? (unverified from the audit sandbox)
- Commission rates and payout schedule to adopt as approved rules.
- Treatment of legacy "won" commissions that have no recorded payment.
- Whether existing partners keep old codes as primary or get `NX-A####` codes.

## 6. Rollback

- Before cut-over: nothing user-facing changed; drop nothing, simply stop.
- After cut-over: re-point nginx/`nx.js` to legacy endpoints (one config change);
  Hub writes after cut-over are exported by `npm run export:since -- <timestamp>`
  for manual replay. Production dump from step 2 is the last resort.
