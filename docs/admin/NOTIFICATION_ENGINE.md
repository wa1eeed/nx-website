# Notification engine (Spec §51)

- **Channels:** in-app (`/admin` bell and the notifications screen) and email (Resend; skipped and logged when `RESEND_API_KEY` is not set).
- **Rules:** `notification_rules`, one per event type and channel. A rule names roles, extra emails and whether to notify the assigned owner. Rules are edited in `/admin` → settings.
- **Email layout (owner 6.50):** team emails use `mailer.noticeLayout`: brand bar and logo, title card
  with a badge, customer card (call, WhatsApp, email), up to four figures, the message, sectioned
  label/value tables and one button; plain-text part from `mailer.textOf`. Sender shown as NX Solutions.
- **Events with rules:** `request.email_problem` (a customer email bounced, was marked as spam, failed or was suppressed; also to the assignee; owner 6.52), `request.reply` (a customer replied to a request email; also to the assignee; owner 6.51), `lead.reply` (a lead replied to an email-center message with no request to attach to; also to the assignee; owner 6.94), `lead.email_problem` (an email-center message to a lead bounced, was marked as spam, failed or was suppressed; also to the assignee; owner 6.94), `request.received` (every form submission, owner 6.49: rows for reference, type, source, page, customer, answers, the message as a quote, button to `/admin/#/requests/:id`), `lead.created` (manual leads; off by default for forms since migration 018), `referral.registered`, `affiliate.registered`, `payment.recorded`, `referral.successful`, `commission.created`.
- **Emails to marketers:** application approved, referral successful and payout recorded. These carry no customer contact details.
- **Delivery:** handlers run from the outbox, so a failing email never blocks or rolls back the business operation. Failed handlers retry with backoff.
- **Future channels** (WhatsApp, SMS, push) are new channel values on the same rules.
