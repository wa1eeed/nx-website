# Affiliate portal (Spec §37)

- **Routes:** `/affiliate/register/`, `/login/`, `/forgot/`, `/reset`, `/verify`, `/dashboard/`. Add `?lang=en` for English.
- **Security:** API under `/api/aff/*`, session cookie `nx_aff`, kept separate from the admin session. Pages are `noindex`, `no-store` and framed by nobody.
- **Isolation:** a marketer only ever reads their own rows. The scope comes from the session's profile id, never from a request parameter.

## Tabs

| Tab | Shows |
|---|---|
| Overview | Clicks, visitors, active attributions, interested leads, successful referrals, conversion |
| Marketing library | Eligible pages with the marketer's link, copy and share buttons, the commission note, and (when the page has them) a ready-made marketing kit: `affiliate.share_kit` posts for WhatsApp, X, LinkedIn, Instagram and email with the marketer's own link already inside, plus `affiliate.assets` images and motion videos to download. Every campaign page also shows a partner band that sends visitors to `/affiliate/` and partners to this library. |
| My links | Self-service short links |
| Referrals | Own referrals, with the customer name masked |
| Analytics | Per-page clicks and leads with date filters |
| My commissions | Ledger balances (pending, approved, payable, paid, reversed) and each commission's status |
| Settings | Profile, password, payout details |

Emails are sent when an application is approved, when a referral succeeds and when a payout is recorded.
