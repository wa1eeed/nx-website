# Affiliate program (Spec §34–§38)

- **Public page:** `/affiliate` (ar) and `/affiliate/en/`. Texts and terms are edited in `/admin` → program settings. Commission figures come only from active rules and are never hard-coded. Since 2026-12-13 (owner 6.20) the page uses the campaign design system (`landing/_a/page.css`) with built-in sections `hero, pulse, how, rules, simulator, promote, portal, fit, commission, faq, start`; the simulator and every `{days}` text read the current attribution policy.
- **Lifecycle:**
  1. The marketer registers and verifies their email.
  2. The application waits in `pending_approval`. Auto-approval is optional, in settings.
  3. Once approved, the marketer becomes `active` and gets a unique code (`NX-A####`).
  4. Later states: `suspended`, `rejected`, `closed`. Every change is written to `affiliate_status_history` with a reason.
- **Codes:** `affiliate_codes`. A code change keeps the old code as an alias. A retired code, or the code of a suspended marketer, stops attributing.
- **Groups and page audience:** pages are open to all active marketers by default. A page can be limited to chosen groups or marketers (`page_affiliate_access`). The tracking check `pageEligible` refuses touches from anyone else.
- **Library:** published, affiliate-enabled pages appear automatically in the portal, with the marketer's own link and commission info. Personal links are the canonical URL plus `?ref=`; no page copies are made (§55).
- **Self-service short links:** up to `max_links_per_affiliate` (default 100), limited to eligible pages, and pausable.
- **Data:** `affiliate_profiles`, `affiliate_codes`, `affiliate_groups`, `affiliate_group_members`, `affiliate_terms` (versioned), `referrals`.
