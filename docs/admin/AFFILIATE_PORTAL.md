# Affiliate portal (Spec §37)

- **Routes:** `/affiliate/register/`, `/login/`, `/forgot/`, `/reset`, `/verify`, `/dashboard/`. Add `?lang=en` for English.
- **Security:** API under `/api/aff/*`, session cookie `nx_aff`, kept separate from the admin session. Pages are `noindex`, `no-store` and framed by nobody.
- **Sign-up and onboarding (owner 6.24):** `/affiliate/register` is a three-step wizard (account; how you market; review and accept). After sending, an onboarding screen shows the four milestones (received, confirm email, team review, go live), a button to open the applicant's mailbox and a resend button (`POST /api/aff/resend`). The confirmation link signs the applicant in and opens `/affiliate/dashboard?welcome=1`; the dashboard shows the onboarding panel while the application is pending, and the code plus "copy your first link" once active. Step 1 takes the mobile as a dialling-code list plus the number (left to right, validated per country, stored as E.164); step 2 starts with country and city. The code and country default to the visitor's location (local GeoIP, owner 6.26). With `approval_mode` `auto` the milestones are three (received, confirm email, go live) and the code is issued on confirmation. Account pages use the campaign design system (`page.css`); the dashboard keeps the site header and footer.
- **Isolation:** a marketer only ever reads their own rows. The scope comes from the session's profile id, never from a request parameter.

## Tabs

| Tab | Shows |
|---|---|
| Overview | Clicks, visitors, active attributions, interested leads, successful referrals, conversion |
| Solutions to promote (`#library`) | Every published offer open to affiliates appears automatically as a card: solution name, category, who it is for (`affiliate.audience` or `strategy.icp`), the commission, the marketer's link, copy and share buttons, the commission note, and (when the page has them) a ready-made marketing kit: `affiliate.share_kit` posts for WhatsApp, X, LinkedIn, Instagram and email with the marketer's own link already inside, plus `affiliate.assets` images and motion videos to download. Every campaign page also shows a partner band that sends visitors to `/affiliate/` and partners to this library. |
| My links | Self-service short links |
| Referrals | Own referrals, with the customer name masked |
| Analytics | Per-page clicks and leads with date filters |
| My commissions | Ledger balances (pending, approved, payable, paid, reversed) and each commission's status |
| Settings | Profile, password, payout details |

Emails are sent when an application is approved, when a referral succeeds and when a payout is recorded.
