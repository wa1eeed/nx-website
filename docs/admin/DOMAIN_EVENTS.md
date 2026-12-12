# Domain events (Spec §53)

- **Transactional outbox:** `emit(db, type, …)` inserts into `domain_events` inside the same transaction as the change. A worker (`runOnce`, every tick) runs the registered handlers after commit.
- **Idempotency:** `event_handler_runs` (event id + handler) makes a handler run once. Failures retry with exponential backoff, and the event gives up after the maximum attempts.
- **Rule:** tables written by handlers have no FK to `domain_events`, because the worker holds the event row lock.
- **Emitted today:**
  - `landing_page.created`, `.updated`, `.published`, `.unpublished`, `.archived`, `.restored`
  - `campaign.activated`, `campaign.expired`
  - `lead.created`
  - `referral.registered`, `referral.successful`
  - `affiliate.registered`, `.approved`, `.reactivated`, `.suspended`, `.rejected`, `.closed`
  - `payment.recorded`
  - `commission.created`
  - `payout.recorded`
- **Outbound webhooks:** any of these can be sent to admin-registered https endpoints, signed like the inbound webhooks (`X-NX-Signature`). `X-NX-Delivery` carries the event id for deduplication. Delivery is logged per endpoint, and payloads carry ids only.
