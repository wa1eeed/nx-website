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
- **Site requests (owner 6.34):** the site's "start a project" wizard (`assets/js/nx-form.js`) posts to `site-request` with structured answers (`role`, `sector`, `stage`, `service`, `best_time`, migration 016) and an optional referral code. A live check (`GET /landing/_form/_code?c=`) only answers `{ valid }`. The customer sees the request number `NX-L-…` on success. The Hub is the system of record; Zoho web-to-lead still gets a copy. Staff work them in `/admin → طلبات الموقع` (`#/requests`): headline numbers (`GET /api/hub/leads/site-requests/stats`), filters by status, code, marketer and service, and each row shows the answers, the entered code with its outcome and the marketer. `GET /api/hub/leads` takes `form`, `code` (`yes` or an outcome) and `service` filters.
- **Export:** CSV export is guarded against formula injection. The AI role can read leads but cannot change them.
- **Notifications:** `lead.created` goes to the team, in-app and by email, according to the notification rules.
