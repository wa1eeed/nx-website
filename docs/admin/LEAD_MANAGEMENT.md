# Lead management (Spec §44–§46)

- **Sources:**
  - Landing-page forms and the site forms, all through `/landing/_form/{key}`. Site forms use `site-request`.
  - WhatsApp references
  - Manual entry (phone, email)
- **Protections:**
  - same-origin only
  - rate limit per network
  - honeypot and fill-time check
  - server-side validation with conditional fields and consent
  - duplicate detection: the same email or phone within the window joins the open lead
- **Lead record:** `hub_leads`, holding the reference `NX-L-…`, source, page, visit, UTM, status, owner, notes and the attributed marketer.
- **Status flow:** `new` → `contacted` → `qualified` or `unqualified` → `converted` or `lost`, plus `spam`.
- **Conversion:** converting a lead creates a customer and an opportunity, and the referral follows them. Won or lost is a sales outcome only.
- **Site requests (owner 6.34):** the site's "start a project" wizard (`assets/js/nx-form.js`) posts to `site-request` with structured answers (`role`, `sector`, `stage`, `service`, `best_time`, migration 016) and an optional referral code. A live check (`GET /landing/_form/_code?c=`) only answers `{ valid }`. The customer sees the request number (`NX-R-…` since 6.49) on success. The Hub is the system of record; Zoho web-to-lead still gets a copy. Since 6.49 they are worked in the Requests inbox below, with every other form. `GET /api/hub/leads` still takes `form`, `code` (`yes` or an outcome) and `service` filters, and `GET /api/hub/leads/site-requests/stats` stays for the referral-code numbers.
- **Export:** CSV export is guarded against formula injection. The AI role can read leads but cannot change them.
- **Notifications:** each form submission raises `request.received` (in-app and email, branded template with the full request). `lead.created` stays for manual leads and is off by default for forms (migration 018), so a submission is announced once.

## Requests (owner 6.49)

A lead is the customer; a **request** is one submission. Every valid submission of any form is a
request (`form_submissions` row) with its own reference `NX-R-XXXXXX`, even when the duplicate
rule joins it to the customer's open lead (it is flagged `duplicate` = known customer, never
dropped). Code: `backend/src/modules/requests/`.

- **Status:** `new` → `in_progress` → `replied` / `waiting` → `done` or `closed`, plus `spam`.
  Sending an email moves `new`/`in_progress` to `replied`; a customer reply moves `replied`,
  `waiting` or `done` back to `in_progress`.
- **Source:** a landing page (title and path) or the site (contact page, start-your-project wizard,
  product request), from `page_id`, `source_path` (the `_path` field) and `site_form`.
- **Type:** the service or product asked for (`interest`, the form's `settings.interest`, the
  wizard's `service`), else the form name. Wizard codes (`launch`, `fintech`, `morning`, ...) are
  shown as words.
- **History:** `request_events` (append-only): received, note, status, assign, email_out,
  email_in, crm. **Conversation:** `request_messages` (out/in).
- **Email:** `POST /api/hub/requests/:ref/email` sends through Resend from `customer_from`, with
  Reply-To = `inbound_address` and the reference in the subject and `X-NX-Request`. Replies come
  through Resend Inbound (`email.received` webhook at `/api/hub/webhooks/resend`, Svix-signed);
  the body is read from `GET https://api.resend.com/emails/receiving/{id}`, matched by reference,
  else by the customer's address, and quoted history is stripped.
- **Zoho CRM:** the Hub posts a copy of each request to Zoho Web-to-Lead (settings key `zoho`),
  except site forms whose browser script already does it (`skip_site_forms`: `contact`, `product`).
  The result is a `crm` event; a network error is retried by the outbox.
- **API:** `GET /api/hub/requests` (filters `status` incl. `open`, `form`, `source` landing|site,
  `assigned` me|none, `from`, `to`, `q`), `GET /api/hub/requests/stats`, `GET/PATCH
  /api/hub/requests/:ref` (id or reference), `POST .../notes`, `POST .../email`.
  MCP: `list_requests`, `get_request`, `update_request`, `add_request_note` (no email tool).
- **Panel:** `/admin → الطلبات` (`#/requests`) and the request page `#/requests/:id`.
- **Customer profile (owner 6.53):** `GET /leads/:ref/profile` returns every request of the lead
  (the same data as the request page, newest first, max 20), all request messages in one
  conversation and the visitor's last 15 non-bot visits with channel and device. Needs `leads.read`.
- **Device type (owner 6.53):** taken from the form post's User-Agent, then the browser's copy in
  `_ctx.ua`, refined by touch and screen (iPadOS reports a Mac UA). Older requests fall back to the
  tracked visit's UA.
- **Email events (owner 6.52):** the same webhook receives every Resend `email.*` event. Events are
  stored once per Svix id in `email_events`; for emails sent from a request they update
  `request_messages.delivery` (sent, delivered, opened + count, clicks, bounced, complained, delayed,
  failed, suppressed), add a timeline entry the first time, and a bounce/complaint/failure/suppression
  raises `request.email_problem`. `GET /api/hub/email-events` lists the latest (settings → البريد).
- **Unread replies (owner 6.51):** a customer reply sets `reply_unread_at` and emits `request.reply`;
  such requests sort first, can be filtered (`unread=1`) and are counted with new requests in
  `GET /api/hub/requests/attention` (sidebar badge). Opening the request (`POST .../seen`), emailing
  the customer or changing the status clears it.
- **Visit context (owner 6.50):** `form_submissions.context` (migration 019) holds the device
  (type, OS, browser, in-app browser, screen, viewport), language, time zone, the session's pages
  with active seconds and the session start, entry page and referrer host. `GET /api/hub/requests/:ref`
  returns `visit`: that context plus the Hub's own visit (UTM, click ids, tracking link, entry page),
  the visitor's first visit and visit count, and tracked events up to the submission, with a
  `channel` in words (campaign, ads, link, search, social, referral, direct).
- **Forms behave the same:** landing forms, the contact page and the wizard all play the success
  chime and show the request number.

## Email center (owner 6.55)

`/admin#/emails` lists every email sent to customers: request replies (`request_messages`) and messages
from the email center (`outbound_emails`, grouped by `email_campaigns`). Resend webhook events update
each message's `delivery` JSON and are logged in `email_events`, so the page shows sent, delivered,
opened, clicked, bounced, complained and replied counts and a per-message timeline. New messages go to
one contact, a segment (status, source, form, converted, marketer, created between) or everyone; bulk
messages are sent one by one through the outbox (`email.outbound`) and carry an unsubscribe link.
`{{name}}` in the subject or body is replaced with the contact's name.

