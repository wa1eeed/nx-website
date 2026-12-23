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
- **Site requests (owner 6.34):** the site's "start a project" wizard (`assets/js/nx-form.js`) posts to `site-request` with structured answers (`role`, `sector`, `stage`, `service`, `best_time`, migration 016) and an optional referral code. A live check (`GET /landing/_form/_code?c=`) only answers `{ valid }`. The customer sees the request number (`NX-R-…` since 6.49) on success. The Hub is the only system of record; no copy is sent to any external CRM (owner 6.90). Since 6.49 they are worked in the Requests inbox below, with every other form. `GET /api/hub/leads` still takes `form`, `code` (`yes` or an outcome) and `service` filters, and `GET /api/hub/leads/site-requests/stats` stays for the referral-code numbers.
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
- **Marketing source on the request (owner 6.83; section/CTA 2026-12-24):** every submission stores
  `utm_source/medium/campaign/content/term/id` and `referrer_host` on `form_submissions` (migration
  036), captured server-side at submit time from the page address, gaps filled from the visit, and
  the referring host from the visit or the browser journey's session referrer (`_ctx.referrer`) when
  no visit was recorded. Migration `068_request_section_cta` adds `source_section` (id of the section
  that held the form, rendered into the hidden `_section` field) and `source_cta` (last `data-lp-cta`
  clicked on the page before submitting, kept tab-only in `sessionStorage` by `landing.js` under the
  same tracking opt-out, sent as `_cta`; the submit button never overwrites it). Both are validated
  short slugs server-side; free text is dropped. They ride `GET /api/hub/requests` and the request
  page's «من أين جاء» card («قسم النموذج في الصفحة» / «آخر زر ضغطه قبل النموذج»). Older requests
  stay empty — no backfill is invented. Capture is best effort and never blocks the public form.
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
- **No external CRM copy (owner 6.90):** requests live only in the Hub. The owner is notified
  by email (`request.received`); recipients and mail readiness are shown on the requests page
  and editable in الإعدادات ← البريد الإلكتروني, so a missing mail setup is never silent.
  Historical `crm` timeline events from before the removal stay readable.
- **API:** `GET /api/hub/requests` (filters `status` incl. `open`, `form`, `source` landing|site,
  `assigned` me|none, `followup=due`, `deleted=1` trash, `from`, `to`, `q`),
  `GET /api/hub/requests/stats` (includes `notify`: recipients and mail readiness), `GET/PATCH
  /api/hub/requests/:ref` (id or reference; PATCH takes `status`, `assigned_to`,
  `next_follow_up_at`), `POST .../notes`, `POST .../email`, `POST /api/hub/requests/bulk`
  (status/assignment for up to 100), `POST .../delete` and `POST .../restore`.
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
opened, clicked, replied, delayed, bounced, complained, suppressed, scheduled, failed and unsubscribed
counts (owner 6.123) and a per-message timeline. Every count is per message that ever reached that
state, so each KPI matches its message-list filter (`delivered`, `opened`, `unopened`, `clicked`,
`delayed`, `bounced`, `complained`, `suppressed`, `scheduled`); the replies count covers request
replies (`request_messages`) and lead-only replies (`lead_messages`) together. Campaign cards and the
campaign page carry the same delayed/suppressed/scheduled (and failed) stats. New messages go to
one contact, a segment (status, source, form, converted, marketer, created between) or everyone; bulk
messages are sent one by one through the outbox (`email.outbound`) and carry an unsubscribe link.
`{{name}}` in the subject or body is replaced with the contact's name.

### Lead email replies and Resend events (owner 6.94, migration 044)

A single email sent from the lead page goes through the email center with Reply-To set to the
configured inbound address. A reply (`email.received`, Svix-signed) is matched in this order:
request reference `NX-R-…` in subject/body, the sender's latest request, lead reference `NX-L-…`,
then the sender's lead (preferring a lead the center has emailed). A request match is stored in
`request_messages`, reopens the request, sets the unread flag, adds a lead timeline activity and
emits `request.reply`. A lead-only match (no request, e.g. a manually created lead) is stored in
`lead_messages`, adds a lead timeline activity, unarchives an open archived lead and emits
`lead.reply`. Both kinds appear merged in the lead «المراسلات» tab and in the customer page
correspondence card, so a reply is visible on the lead, its request (when one exists) and the
customer. The owner is notified in-app and by email per the notification rules (assignee included);
the reply does not arrive in the owner's personal mailbox unless that mailbox is a rule recipient.

Every Resend delivery event (`email.sent`, `delivered`, `opened`, `clicked`, `bounced`,
`complained`, `delivery_delayed`, `failed`, `suppressed`, `scheduled`) is stored once per Svix id
in `email_events` and reflected on the message `delivery` JSON, which the request page, lead
messages tab, customer correspondence and email center all render as delivery chips; the message
detail page lists the full event timeline. First-time events on a request email also add a request
timeline entry. A bounce/complaint/failure/suppression raises `request.email_problem` for request
emails and `lead.email_problem` (plus a lead timeline note) for email-center messages; a complaint
also unsubscribes the lead. Since owner 6.123 the first delivered, opened and clicked event of an
email-center message also lands once on the lead timeline («حالة البريد», with the subject, and the
first clicked link; repeats and later links do not duplicate it), and a scheduled message shows a
«مجدولة لدى Resend» chip wherever delivery chips render (request, lead messages, customer
correspondence, email center). Events that match no Hub message are logged for troubleshooting only
(settings → البريد, latest events): `GET /api/hub/email-events` (`settings.manage`) returns each
event's source (`request`, `request_reply`, `email_center`, `campaign`, `lead_reply`, or honestly
`unmatched`/`unmatched_reply` — never assumed to be a team notice, since it may be mail sent outside
the Hub), Arabic source label, lead, request, message key (`e<id>`/`r<id>`), campaign, click link and
bounce/failure reason, and the settings table links to each of them. New events also store `lead_id`
on `email_events` when the message is matched.

**Owner Resend setup (required once):** in Resend, verify the sending domain (SPF/DKIM), create a
sending API key and save it in الإعدادات ← البريد الإلكتروني with the customer sender; under
Receiving, copy the inbound address (`…@….resend.app` or a receiving domain with its MX records)
into «عنوان استقبال الردود»; under Webhooks, add `https://nx.sa/api/hub/webhooks/resend`, select
**All events** (including `email.received`), and paste the signing secret (`whsec_…`) into the
same settings card. Without the inbound address and webhook, replies go to the sender mailbox and
never reach the Hub; without All events, delivery states stay blank.


## Lifecycle refinement (owner 6.90, migration 041)

One lifecycle in three sections, explained in the panel («كيف يعمل هذا القسم؟» on each list):
a **request** is one form submission, a **lead** is the person behind one or more requests
(a repeat contact joins the open lead by phone/email), and a **customer** exists only after
a lead is converted, which also creates an opportunity. Spam submissions create no lead.

- **Requests:** `next_follow_up_at` (settable, overdue badge, reminder on the day, once per
  day), duplicate warning linking the person's other requests, bulk status/assignment,
  source/UTM and linked lead/customer on the detail page.
- **Leads:** manual `priority` (high/normal/low) plus an automatic fresh flag (48 hours),
  `next_follow_up_at`, stale reminder (`lead.stale`: follow-up due or idle past the configured
  days, default 7, once per day on business days; see owner 6.136), merge of duplicates (requests and references move to the kept
  record; activities are append-only so both timelines get a merge note; blocked with two
  referrals, two customers, or a converted source), clearer Arabic stage labels.
- **Customers:** `status` (active/inactive/blocked), editable contact details, notes, and
  the full request history through linked leads.
- **Soft deletion (all three):** `deleted_at`/`deleted_by`/`delete_reason`, reason required,
  `settings.manage` only, audited, trash view (`?deleted=1`) with restore. Lists, stats,
  dashboard and analytics exclude deleted (and merged) records. Semantics (owner 6.135):
  deleting a person's last live request auto-archives their lead (marker
  `auto:all-requests-deleted`), so the person leaves the leads list, board, counts and
  metrics; guards keep the lead visible when a customer is linked, the stage is
  converted, the lead was created manually, or an opportunity, invoice, open/paid
  commission or live referral exists, and restoring a request unarchives only an
  auto-archived lead. Migration 056 repairs already-drifted leads with the same guards.
  Deleting a lead keeps its requests in the inbox and does not delete the customer;
  deleting a customer keeps lead/request history and is blocked while open opportunities
  or live payments exist. Deletion is platform only: nothing is synced to or from any
  external system.
- **Trash retention (owner 6.135):** soft-deleted requests, leads and customers stay
  restorable in the trash for **90 days** from `deleted_at`. After that the scheduled
  `purgeExpiredTrash` sweep (server tick) anonymises personal data irreversibly
  (form answers, contact details, message bodies; `purged_at` stamped) and restore is
  refused with a `purged` conflict, while append-only audit/activity skeletons and money
  records remain so finance and audit history never break. Money-carrying records cannot
  be soft-deleted in the first place, so the sweep never anonymises financial data.

## CRM pipeline (owner 6.91, migration 042)

The leads section is the in-platform CRM; there is no separate system and no
external sync. The panel section is named "Lead management" (Arabic UI label
quoted in the panel) and the route stays `#/leads`.

- **Stages:** `new` → `contacted` → `qualified` → `proposal` → `negotiation` →
  won, where won is the existing conversion (customer + opportunity), not a
  separate status. `lost` requires a reason; `unqualified` and `spam` remain.
- **Contact sync (owner 6.130, migration 054):** a lead leaves `new`
  («جديد، لم يتواصل بعد», new, not contacted yet) on any documented handling
  anywhere: a request moved to in progress / replied / waiting / done /
  closed (single or bulk), an email sent on a request or personally from the
  email center, a customer reply, or a logged call/meeting/WhatsApp/email
  contact. `leads.markContacted` advances only `new` → `contacted`, stamps
  `first_response_at`, and writes a timeline activity naming the evidence; a
  further stage is never regressed or overwritten, reopening a request never
  moves the person back, bulk campaign mail is marketing and does not count,
  and closing one request never closes the person. Migration 054 backfills
  leads that had already drifted, from evidence on record only.
- **Pipeline board:** drag-and-drop columns with exit-criteria hints, counts and
  expected value per stage, board/list toggle, owner/source/priority/stale/due
  filters, and a keyboard-accessible stage select on every card.
- **Manual creation:** name, phone, email, company, source (manual, referral,
  event, WhatsApp, phone, email), service interest, notes, next step, expected
  value, priority. A phone/email match warns first: open the existing lead or
  create anyway (`force_new`).
- **Lead detail page (redesigned owner 6.93):** header with name, company,
  reference, stage and priority badges, owner, next step with its due date, and
  the primary actions «تسجيل تواصل» (log contact; scrolls to and focuses the
  contact form) and convert when eligible, with email and back as secondary
  actions. The main column holds the work: stage stepper, next-step card,
  contact log and reminders (`lead_reminders`: add, done, snooze;
  `lead.reminder` notice once when due, snoozing re-arms), the
  timeline/requests/messages/visits/log/opportunities tabs, and follow-up
  drafts. The side column holds information: contact, company, source and UTM,
  referral, linked customer, requests and opportunities, contact editing, one
  «الإدارة» (management) card grouping owner and priority assignment plus
  «إغلاق السجل» (close record: lost with reason, unqualified, spam; the stepper
  covers the open stages, so there is no duplicate stage select), duplicate
  merge, related records, the internal note, and «الأرشفة والحذف» (archive and
  delete) last. Responsive: the side column stacks below the main column and
  the stepper fits a phone without horizontal scrolling; focus-visible and
  `prefers-reduced-motion` are respected.
- **Metrics:** stage conversion funnel, first-response average and median
  (`first_response_at`), wins by source, stale count, open pipeline value.
  Empty states are honest; no invented numbers.
- **Smart touches:** an explainable priority suggestion with manual override,
  stale alerts, and follow-up draft templates prepared for owner approval.
  Nothing is ever auto-sent in the owner's name.
- **Request stale reminder (owner 6.86, migration 037):** a request still `new`
  after one business day (Sunday-Thursday, Asia/Riyadh) raises `request.stale`
  at most once per day, never on Friday or Saturday, with an age filter and an
  overdue badge in the requests list.
- **Admin notification email and reminder settings (owner 6.136):** team
  notification email carries no CTA button and no admin link (in-app notices
  keep their link; customer/marketer email is unchanged). Delivery rechecks
  record state, so a notice queued before a request/lead was deleted or a
  lead archived is suppressed; archiving, deleting or auto-archiving a lead
  cancels its open personal reminders, follow-up date and unread in-app
  notices, and deleting a request clears its follow-up date and unread
  notices. Automatic stale reminders are configurable in Settings ->
  Notifications: enabled/off, lead idle days (default 7), request-new
  business days (default 1), repeat spacing (default 1 day, at most once per
  Riyadh day) and a per-episode maximum (default 0 = no cap). The server
  tick checks every minute on business days; reminders stop when the record
  is handled, closed, deleted or archived. Personal reminders fire once at
  their own due time and are not governed by these settings.

## Lead archive (owner 6.93, migration 043)

Archive is the reversible default for a lead that is dead, paused, or a handled
duplicate. It is not deletion.

- **Model:** `archived_at`, `archived_by`, `archive_reason` on `hub_leads`
  (migration `043_lead_archive`, additive, partial index on archived rows).
  Archiving needs `leads.write` and a reason, is audited (`lead.archive` /
  `lead.unarchive`), and is recorded on the timeline. Converted leads may be
  archived (a closed record parked away); deleted or merged records may not,
  and an already archived lead cannot be archived again.
- **Exclusions:** archived leads leave the default list, the pipeline board,
  status counts, CRM metrics (funnel cohort, stale count, open pipeline),
  lead/site-request statistics, dashboard operational counts and recent leads,
  stale and due reminders, duplicate/merge candidates, the manual-create
  duplicate warning, and email-campaign audiences. Historical acquisition
  analytics keep counting them: archiving parks a record, it does not rewrite
  history. `GET /api/hub/leads?archived=1` lists archived leads only; list and
  board responses carry `archived_count` (also `counts.archived` on the list).
  The detail page stays viewable with an archive banner and an unarchive
  action. Merging into an archived lead is refused until it is unarchived;
  merging an archived duplicate into a live record stays allowed.
- **Reactivation:** intake matches an archived lead however old it is. A new
  form request (or manual registration) for an archived open lead unarchives
  it, joins the request to the same record, and adds the timeline note
  «أُعيد تفعيله بطلب جديد» (reactivated by a new request), so a returning
  person never spawns a duplicate beside their history and never silently
  disappears into a hidden record. A closed archived lead (lost, unqualified,
  converted) follows the existing closed-duplicate rule: a new lead is
  created pointing at it.
- **Archive versus delete:** delete stays soft, `settings.manage` only, with a
  required reason, trash and restore, and is for erroneous, spam or test
  records. The panel explains the distinction in the leads how-it-works
  section «الأرشفة والحذف», in the detail archive/delete card, and in both
  confirmation dialogs. The leads page has a «المؤرشفة (n)» (archived) chip
  next to the trash chip and an archived badge in the table.
- **API and MCP:** `POST /api/hub/leads/:ref/archive` (reason required) and
  `POST /api/hub/leads/:ref/unarchive`; MCP tools `archive_lead` and
  `unarchive_lead` (`leads.write`), and `list_leads` accepts `archived=1`.
  There is deliberately no MCP delete tool.
