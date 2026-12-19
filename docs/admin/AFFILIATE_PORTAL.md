# Affiliate portal (Spec §37)

- **Routes:** `/affiliate/register`, `/login`, `/forgot`, `/reset`, `/verify`,
  `/dashboard`. Add `?lang=en` for English.
- **Security:** API under `/api/aff/*`, session cookie `nx_aff`, kept separate
  from the admin session. Pages are `noindex`, `no-store` and framed by nobody.
- **Sign-up and onboarding (owner 6.24):** `/affiliate/register` is a
  three-step wizard (account; how you market; review and accept). The
  confirmation link signs the applicant in and opens
  `/affiliate/dashboard?welcome=1`; the dashboard shows the onboarding panel
  while the application is pending, and the code plus "copy your first link"
  once active. Account pages use the campaign design system (`page.css`).
- **Auth pages (owner 6.108):** register, sign in, forgot, reset and verify
  share a split-screen layout: brand side with an animated
  referral-to-wallet mini simulation (reduced-motion safe, illustration
  only, no figures), form side with icon inputs, valid/invalid states,
  password visibility and strength meter (register and reset), Caps Lock
  hint, busy states and stacked toasts. A value strip replaces the brand
  side on mobile. Flows, rate limiting, same-origin guard and the session
  cookie are unchanged.
- **Registration notice (owner 6.122):** a new application emits
  `affiliate.registered`; the team gets an in-app notice and an email in the
  branded team-notice template (marketer details, contact card, review
  button to `/admin/#/affiliates/:id`) to the recipients configured in
  settings → notifications (seeded: `super_admin`, `marketing_manager`, plus
  any extra addresses carried over from new-request email; `MAIL_ADMIN`
  fallback when an active rule resolves to nobody). Duplicate registrations
  create no second application and no second notice.
- **Forgot password (owner 6.122):** `POST /api/aff/forgot` answers
  identically for every address (unknown, unverified, rejected, closed,
  throttled); only email-confirmed accounts that may sign in
  (pending approval, active, suspended) receive a link. The branded reset
  email is in the marketer's language and English links carry `&lang=en`.
  The token is 32 random bytes stored only as a SHA-256 hash, single-use,
  superseded by a newer link, and expires after `RESET_TOKEN_MINUTES`
  (default 60, clamped 5–1440; stated in the email). Per-IP recovery rate
  limiting (its own bucket, separate from sign-in) plus a per-account
  throttle (one link a minute, three an hour; a throttled request sends
  nothing and leaves the live link valid) prevent inbox flooding and
  link-invalidation abuse. `POST /api/aff/reset` refuses weak, email-name
  and reused passwords without consuming the link; success changes the
  password, ends every session, kills other reset links, clears lockout,
  and writes `auth.password_reset_requested` / `auth.password_reset` audit
  rows. The reset page localises invalid/expired links and offers a fresh
  request instead of a dead form.
- **Password change:** the signed-in change applies the same policy, ends
  every other session (the current one stays), kills outstanding reset
  links, and is audited as `auth.password_change`.
- **Isolation:** a marketer only ever reads their own rows. The scope comes
  from the session's profile id, never from a request parameter.

## Dashboard (owner 6.105)

The dashboard uses the admin hub design language with a grouped sidebar
(overview, offers, links, referrals, wallet, account), KPI cards, an SVG
funnel and commission-state donut, stacked toasts, a Ctrl/⌘K command palette
and a mobile drawer with bottom bar. Patterns are adapted in vanilla JS/CSS
(shadcn/Radix surfaces, Tabler-style icons, Tremor KPI cards, Recharts-style
charts, Sonner toasts, Magic UI glow); there is no React or Tailwind build.
Legacy hashes `#library` (offers) and `#commissions` (wallet) still resolve.

| Section | Shows |
|---|---|
| Overview | KPI cards (clicks, leads, conversion, available to withdraw), funnel clicks to successful referrals, commission-state donut, per-page clicks/leads |
| Offers (`#offers`) | Code banner with the general tracked link; every published offer open to affiliates as a card with commission, the marketer's tracked link (copy/share), short-link creation, ready-made marketing kit (`affiliate.share_kit`, `affiliate.assets`) and per-offer clicks/leads |
| Links (`#links`) | General tracked links for main site pages, make-my-link for any nx.sa page, self-service short links with clicks and pause/resume |
| Referrals (`#referrals`) | Own referrals with masked customer name, status filter chips |
| Wallet (`#wallet`) | Balance hero, commission states (pending, approved, available, paid, rejected), withdrawal request over selected payable commissions, payout bank details, withdrawal history with cancel while pending |
| Account (`#account`) | Profile and password |

## Wallet, withdrawals and payout control (owner 6.105, migration 047)

- `GET /api/aff/wallet` returns ledger balances per currency with held,
  in-withdrawal and available amounts, commission states (reversed is shown
  as rejected), selectable payable commissions, withdrawal history, masked
  payout details, the minimum withdrawal and blockers.
- Payout details (`PUT /api/aff/wallet/payout-details`): beneficiary, bank and
  IBAN. The IBAN is validated (format and mod-97 checksum; Saudi IBANs are
  SA plus 22 digits), sealed at rest with `core/secrets`, and only ever
  returned masked to the portal. Finance sees the full IBAN on the admin
  withdrawal detail with `commissions.pay`; each view is audited.
- Withdrawal requests (`POST /api/aff/withdrawals`) reserve selected payable
  commissions (empty selection means all available). They require an active
  account, saved payout details, the finance minimum withdrawal (default
  100 SAR) and withdrawals enabled in finance settings. A commission can be
  in only one open request (partial unique index), so double payment is
  impossible. The marketer can cancel while pending.
- Admin (payouts and withdrawals, `#/payouts`): withdrawal requests with
  approve, reject with reason, and pay with a bank reference. Paying reuses
  the manual payout path atomically and links the payout record. Statements
  (`GET /affiliate-statements`, optional `from`/`to`) show per-marketer
  earnings, attributed revenue, holds, withdrawals and payouts, plus platform
  confirmed-payment net revenue, commissions by state and pending withdrawals.
- Payout holds (`POST /commissions/:id/hold|release`, reason required): a held
  commission is excluded from withdrawals and manual payouts until released.
  Commissions inside an open withdrawal cannot be manually paid, reversed or
  adjusted; reject the withdrawal first.
- Events `withdrawal.requested/approved/rejected/paid/cancelled` and
  `commission.payout_held/payout_hold_released` are audited, notify finance
  in-app on request, and email the affiliate on approval/rejection; payment
  is emailed through the existing payout notice.

Attribution is unchanged end to end: tracked click, attribution window, lead,
referral, confirmed payment, commission from an active rule, approval, holding
period, payable, withdrawal or manual payout. Both sides see the same states.

Emails are sent to the team when a marketer registers, and to the marketer
for email confirmation, password reset, application approval/rejection/
suspension, a successful referral, withdrawal approval or rejection, and a
recorded payout.


## Public program page (owner 6.106)

`/affiliate/` and `/affiliate/en/` use a contextual header: marketer sign-in (secondary) and register (primary) replace the site project button only on affiliate pages; a signed-in marketer sees a single dashboard button. The page includes an animated wallet journey (referral, commission states, withdrawal request, transfer) with the minimum withdrawal read from live finance settings.

Terms v2 (migration 048, owner 6.107) is comprehensive Arabic/English drafting covering eligibility, attribution, prohibited promotion, payout holds/reversals, taxes, termination, liability, brand/IP, PDPL and Saudi governing law; it replaces only the untouched baseline v1 and owner/legal review is recommended. The terms page renders a summary card (`lpx-term-sum`) and a table of contents. Heading scale is a compact legal-document hierarchy (owner 6.110), overriding the generic landing hero sizes. The page uses the creative legal design of `/ar/legal/terms` (owner 6.111): dark dotted hero with rings art, sticky numbered contents rail, summary card, numbered clause cards, related-documents cards and an ask banner.

## Offers library and detail (owner 6.112, 6.114, 6.122)

The portal offers page shows compact cards in the portal language only
(owner 6.122): the header language pill is the single language switch and
converts the portal and every offer together. There is no offers language
toggle and no per-offer Arabic/English version button; the legacy stored
offer-language preference (`nx-aff-offer-lang`) is removed on sight.
`GET /api/aff/library?lang=ar|en` returns only that language's offers —
title, summary, audience, category, commission text, share kit and
materials all in the portal language — plus a `pairs` map from an
other-language slug/page id to its pair in the requested language, so a
deep link kept across a header switch (`#offers/<slug>`, hash preserved by
the header pill) opens the converted offer and canonicalises the hash. An
offer with no version in the portal language is absent from the list and
its deep link shows a localised unavailable notice pointing at the header
switch, never mixed-language content. The unfiltered library (no `lang`)
remains for internal short-link creation. "Market this service" opens
`#offers/<slug>`, a product-page detail: breadcrumb, compact split hero
(cover, category/campaign/status chips, audience, copy-link and preview
actions), a sticky rail (commission card, the marketer's
clicks/leads/conversion, and the click-to-wallet commission journey), the
tracked-link panel with short-link creation, channel-tabbed ready texts
in five channel tabs (WhatsApp, Twitter/X clipped to fit 280 with a
counter, TikTok & Snap hook script + caption + hashtags, Instagram caption
+ hashtags, Other generic text with LinkedIn/email actions; copy/share,
WhatsApp text includes the tracked link and the landing page OG image —
social image, else card cover, else site cover — is carried
automatically), ready materials with the offer video featured, and
checklist marketing instructions. `portalLibrary` derives everything from
published public landing pages, so a newly published page appears
automatically: share texts are generated per channel from
headline/summary/audience; explicit `affiliate.share_kit` entries override
their channel and generated defaults fill the rest (owner 6.115), and
materials are derived from the social image, card cover and section
videos, merged after any explicit `affiliate.assets`. The general tracked
link card explains whole-site marketing and automatic code carriage on any
request/booking/contact form, with a direct-link targeting tip. The
email-confirmed welcome card is dismissible and shown once per marketer
(localStorage); copy-link fields use dark readable text.

## Account tabs and missing-data alerts (owner 6.121)

The account page is four tabs — Personal details, Bank details, Contract,
Security — under a profile-completeness progress card. One completeness
source (`accountMissing` in `assets/affiliate.js`, fed by `GET /api/aff/me`
flags `payout_details_set`, `contract_signed`, `needs_terms`) drives a red
alert badge with the missing count on any tab with gaps (green check when
complete), clickable missing-item chips, the progress percentage, and the
total badge on the sidebar/bottom-nav account item. Missing means: phone,
city or marketing channels (plus organisation name for non-individual
accounts), bank details not saved, or the contract unsigned / a new version
awaiting re-signing; security is always complete. Tabs are a proper
roving-tabindex tablist with RTL-aware arrow keys, deep-linkable as
`#account/<tab>`, and badges/progress refresh in place after profile save,
bank save and contract signing. The overview shows a navy banner asking to
complete contract activation/signing (button to `#account/contract`)
whenever the contract is unsigned, and nothing once signed.

## Account page and electronic contract (owner 6.113, refined 6.119)

The account tab shows the marketer's registered personal information, bank
details (beneficiary, bank, IBAN sealed and masked, editable in place), and
the electronic affiliate marketing agreement: NX logo header, NX Solutions
as first party, the marketer and their registered data as second party,
operative agreement clauses (appointment and relationship, account and
tracked links, marketing obligations, attribution, when commission is
earned, wallet/payout, refunds and set-off, taxes, brand/IP, confidentiality
and PDPL, term/termination, liability, changes, Saudi governing law and
Riyadh courts, electronic execution), then the current program terms as a
numbered annex, an execution block with the automatic signing/approval date,
and the certified-electronic footer statement with company data.

"Activate and sign the contract" opens nationality (Saudi Arabia first), ID
type (national ID / iqama / passport) and ID number. The ID field accepts at
most ten characters (digits for national ID/iqama, alphanumeric for passport)
with a live counter, and the entered values reflect live and in full into the
marketer's own contract (owner 6.119). `POST /api/aff/contract/sign`
validates formats (Saudi national ID and iqama are ten digits starting 1/2;
passport is 5–10 alphanumeric characters), seals the ID number at rest, and
stores an immutable snapshot (parties, agreement text, annexed terms, version
and signing date) with timestamp, IP and user agent in `affiliate_contracts`
(migration 050). The full ID is decrypted only for the owner's own portal
response and PDF; it is not duplicated in snapshot JSON, and audit records
keep the masked form. On success the portal shows the animated
"تم تفعيل العقد وتوقيعه بنجاح" state, removes every signing/activation
control, and offers "تحميل العقد PDF" (browser print-to-PDF of the signed
document, including full ID and signing date).

Terms and agreement text are one versioned legal bundle edited in the admin
affiliate program settings ("Affiliate terms and electronic contract"):
public terms ar/en plus agreement ar/en (migration `051_affiliate_contract_text.sql`;
blank agreement columns use the built-in template in
`modules/affiliates/contract-template.js`). Optional tokens
`{{company_name}} {{marketer_name}} {{marketer_code}} {{nationality}}
{{id_type}} {{id_number}} {{signed_date}} {{terms_version}}` are substituted
at render/signing. Publishing creates a new immutable version that appears
immediately on the public terms page and in new contracts, existing signed
contracts keep their full snapshot unchanged, and marketers are asked to
re-sign the new version (`needs_signing`). Legal paragraph structure is
preserved on save.

Stylesheet order warning (owner 6.117): the dashboard shell loads the main
site stylesheet (`assets/css/nx.css`) before `affiliate.css`, and `nx.css`
reuses `aff-*` class names for the public affiliate program page, including
`.aff-panel{display:none}` and `.aff-msg{display:none}`. Portal section
cards therefore must keep their explicit `body.aff-dash-on` display resets
at the end of `affiliate.css`; removing them hides account details, the
contract, and offer texts/materials while the DOM still contains them.
