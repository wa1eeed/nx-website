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
- **Export:** CSV export is guarded against formula injection. The AI role can read leads but cannot change them.
- **Notifications:** `lead.created` goes to the team, in-app and by email, according to the notification rules.
