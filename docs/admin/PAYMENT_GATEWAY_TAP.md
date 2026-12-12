# Tap payment gateway (owner choice, 2026-12-12)

- Settings: /admin → الإعدادات → الدفع (Tap). Test keys (`pk_test_`/`sk_test_`) and live keys (`pk_live_`/`sk_live_`) are stored encrypted (AES-256-GCM, `src/core/secrets.js`, key `SETTINGS_ENCRYPTION_KEY` or derived from `SESSION_SECRET`). The browser only ever sees the last 4 characters.
- Mode switch: test ↔ live, with a confirmation prompt before live. Enabling requires keys for the selected mode. Every change is audited.
- Flow: a pending payment record → "رابط دفع Tap" → `POST /v2/charges` (`src_all`, hosted page) → link sent to the customer.
  - Return page `/pay/return?tap_id=…` re-reads the charge and shows the status.
  - Webhook `/api/hub/payments/webhooks/tap` checks the `hashstring` HMAC, then re-reads the charge from Tap (the read is the source of truth), and is deduped on `charge:status`.
- Business rules: only a **live** CAPTURED charge whose amount and currency match confirms the payment, through the same `confirmPayment` logic as manual confirmation (commissions follow). Test captures are recorded in history only. Mismatches are recorded and never confirm.
- Tables: `gateway_charges` (migration 010); history rows in `payment_history`.
- Tap dashboard: set the webhook URL shown in the settings page (`https://nx.sa/api/hub/payments/webhooks/tap`).
