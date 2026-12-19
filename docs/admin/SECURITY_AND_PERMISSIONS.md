# Security and permissions (Spec §27, §52, §57)

This page describes how the NX Business Hub protects the control panel, the affiliate
portal, the MCP server and the data behind them. The repository-wide policy, including
how to report a vulnerability, is in [`/SECURITY.md`](../../SECURITY.md).

Owner instruction (2026-12-12): apply the essential cyber-security standards to the platform
and document them. Every control below is enforced in code and covered by automated tests
(`backend/test/hub-security.test.js` and the module tests).

## 1. Identity and roles

- **Roles:** `super_admin`, `marketing_manager`, `marketing_editor` (no publishing),
  `sales_agent`, `finance_manager`, `finance_viewer`, `ai_agent` (the default MCP identity, D-23:
  everything except money, users/tokens, knowledge approval and publishing prices; finance read-only), `affiliate`, `customer` (reserved).
- **Permissions:** dotted keys such as `landing.publish`, `site.publish`, `payments.confirm` and
  `commissions.approve`, granted to roles in `role_permissions`.
- **Where they are checked:** in the module services (`requirePerm`), not in the routes. The
  control panel API, the MCP server and the public routes therefore share one enforcement
  point (Spec §22, S61-I2).
- **Separate sessions:** admin (`nx_hub`) and affiliate (`nx_aff`) sessions are scoped. An
  affiliate session never opens the panel and the reverse is also true.

## 2. Authentication (control panel)

| Control | Implementation |
|---|---|
| Password storage | bcrypt, cost 12 (`backend/src/lib/auth.js`). |
| Password policy | 10 to 72 bytes, not a common password, not one repeated character, must not contain the email name (`core/security.js → passwordProblem`). Applied to admins and affiliates. |
| User enumeration | An unknown email runs a bcrypt comparison against a dummy hash, so it takes as long as a wrong password, and gets the same message. |
| Brute force, per IP | 20 login attempts per 15 minutes per IP on `/api/hub/auth/login`, `/api/hub/auth/mfa` and `/api/aff/login`. |
| Brute force, per account | After `lock_after` failures (default 5) the account is locked for `lock_minutes` (default 15). Each further lock doubles, capped at 24 hours. A locked account refuses even the right password (HTTP 429). An administrator can unlock from المستخدمون والأدوار. |
| Two-factor (TOTP) | RFC 6238 (SHA-1, 30 s, 6 digits), ±1 step tolerance. Works with Google Authenticator, Microsoft Authenticator, 1Password and similar apps. The secret is sealed with AES-256-GCM. A code is accepted only once (`totp_last_step`), so a captured code cannot be replayed. |
| Login with two-factor | The password step creates a 10-minute *pending* session that opens nothing except `/api/hub/auth/mfa`. Five wrong codes end it. On success the token is **rotated** (new session, old one deleted). |
| Recovery codes | 10 single-use codes, shown once, stored as SHA-256 hashes. New codes need the password and a current TOTP code, and replace the old ones. |
| Enforced two-factor | Policy switch *إلزام كل مستخدمي اللوحة بالتحقق بخطوتين*. A user without two-factor can then reach only the account page (`403 mfa_enrollment_required` elsewhere). The switch cannot be turned on by an admin who has not enrolled. |
| Lost phone | An administrator resets the user's two-factor (المستخدمون والأدوار → إعادة ضبط 2FA). That ends the user's sessions; the user enrols again. Self-reset is refused. |
| Break-glass | `ADMIN_PASSWORD_RESET=true` on the Hub resource resets the bootstrap admin on the next boot. Audited as `auth.break_glass_reset`. See [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md). |

## 3. Sessions

- 32 random bytes per session token. Only its SHA-256 hash is stored (`user_sessions`).
- Cookie flags: `HttpOnly`, `Secure` in production, `SameSite=Strict`, host-only on nx.sa.
- Absolute lifetime 14 days. **Idle timeout** `idle_minutes` (default 720 = 12 hours) for admin sessions.
- Changing the password ends every other session of the user. An administrator suspending a
  user or changing their password ends that user's sessions.
- The account page lists active sessions (device, last activity) and can end one or all others.
- Affiliate password recovery (owner 6.122): reset tokens are 32 random bytes stored only as SHA-256 hashes,
  single-use under a row lock (concurrent submits cannot both succeed), superseded when a newer link is
  issued, and expire after `RESET_TOKEN_MINUTES` (default 60, clamped 5–1440). The forgot endpoint answers
  identically for unknown, unverified, rejected, closed and throttled addresses, and only email-confirmed
  accounts that may sign in receive a link. Rate limits: a dedicated per-IP recovery bucket (20 per
  15 minutes, separate from sign-in) and a per-account throttle (one link a minute, three an hour) that
  neither floods the inbox nor invalidates the live link. Weak, email-name and reused passwords are refused
  without consuming the token; success ends every session, kills other reset links, clears lockout, and is
  audited (`auth.password_reset_requested`, `auth.password_reset`). The signed-in password change applies the
  same policy, ends every other session, kills outstanding reset links, and is audited
  (`auth.password_change`).
- Affiliate email confirmation (owner 6.24): the one-time, 48-hour confirmation link proves the
  applicant owns the mailbox, so it also opens an affiliate session (scope `affiliate`) and the
  dashboard. Only statuses that may sign in get a session; the sign-in is audited as `auth.login`
  with `via: email_verification_link`. This one cookie is `SameSite=Lax` because it is set on a
  navigation that starts in the mail client; the portal API still rejects cross-site writes
  (same-origin check). Password sign-in still requires a confirmed email. Resending the link
  (`POST /api/aff/resend`) is rate-limited and answers the same for every address.

## 4. Requests and browser protection

| Control | Implementation |
|---|---|
| CSRF | `SameSite=Strict` cookies plus an origin guard: a state-changing request whose `Origin` is not nx.sa is refused (`middleware.js → originGuard`). CORS allows only `PUBLIC_ORIGIN`. |
| Content Security Policy (`/admin`) | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://media.nx.sa https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev https://nx.sa; media-src 'self' https://media.nx.sa https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`. No inline script or inline style attributes anywhere in the panel. |
| Other headers | Helmet defaults (HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), plus `Permissions-Policy` (camera, microphone, geolocation, payment, USB off) and `Cross-Origin-Opener-Policy: same-origin` on `/admin`; `X-Robots-Tag: noindex` on private areas. |
| Caching | `Cache-Control: no-store` on every `/api/hub` and `/api/aff` response. |
| Input limits | JSON bodies 32 KB (1 MB for page documents), uploads 25 MB, schema checks on every document and MCP argument. |
| Errors | In production a 5xx answers `Server error` only; details go to the server log. |
| Rate limits | 240 requests per minute per IP on the API, 120 per minute on `/go`, 90 per minute on the tracking beacon, per-form limits on lead capture, and per-token limits on MCP.. The referral code check on site forms (`GET /landing/_form/_code`) is limited to 30 per minute per IP and answers only `{ valid }` (no marketer name or status). |
| Visitor IP | Taken from `X-NX-Client-IP` only when the request carries the shared `HUB_PROXY_SECRET` (constant-time compare), so a client cannot spoof its address. |

## 4a. Requests and customer email (owner 6.49)

- Customer replies arrive at `POST /api/hub/webhooks/resend` only with a valid Svix signature
  (HMAC-SHA256 with the sealed `inbound_secret`, timestamp within 5 minutes, constant-time
  compare); anything else gets 401. Rate limited (120/min), raw body capped at 256 KB, idempotent
  per Resend email id. The body is fetched from Resend's API, stored as plain text only (HTML
  tags stripped) and rendered with `textContent` in the panel.
- Emailing a customer needs `leads.write` and is available only to people in `/admin`; there is
  no MCP tool for it (AI clients can read, update status and add notes). Every send is audited
  (`request.email`) and kept in the conversation, failed ones included.
- Visit context (owner 6.50): the session trail lives in the visitor's `sessionStorage` (one tab,
  never a cookie) and is sent only with a form the visitor submits; it is not sent at all after an
  opt-out (`nx_track=0`) or with Global Privacy Control, and the server ignores it for opted-out
  visitors. `core/visit-context.js` keeps only same-site paths, clips titles (120), seconds (1 day)
  and list length (30), and accepts strict formats for screen, language and time zone. Device data
  comes from the User-Agent; no IP address, city or geolocation is stored or looked up.
- `request_events` is append-only (database trigger), so the request history cannot be edited.
- Admin notification emails carry the customer's details by owner decision (6.49); they go only
  to staff addresses from the notification rules, never to the customer.

### Email center (owner 6.55)

- Sending needs `leads.write`; reading needs `leads.read`. Every send is audited (`email.send`) in the
  same transaction as the campaign and message rows.
- Audiences always exclude contacts without email, opted out, spam or duplicates, are de-duplicated by
  address and capped at 5,000. Button links must be `https://`.
- Unsubscribe tokens are `<lead id>.<HMAC-SHA256(session secret, "unsub:"+id)>`; a wrong token is
  rejected. The GET page only shows a confirm form (mail scanners cannot unsubscribe anyone); POST is
  rate limited and also serves RFC 8058 one-click. A spam complaint unsubscribes the contact.
- Email previews are served as raw HTML with their own CSP: `default-src 'none'`, no scripts,
  `frame-ancestors 'self'` and `sandbox`, and are shown in a sandboxed iframe in /admin.

## 5. Secrets and keys

- Reveal (owner 6.52): a saved key can be shown in `/admin` only to a signed-in person with
  `settings.manage` who re-enters their password (`POST /api/hub/settings/secrets/reveal`, rate limited
  10 per 15 minutes). API tokens and MCP can never reveal a key. Each reveal, and each wrong password,
  is audited by key id without the value; the page hides the value again after one minute and does not
  keep it.

- Payment (Tap), email (Resend), storage (R2) and Claude API keys are entered in the panel and
  sealed with AES-256-GCM (`core/secrets.js`). The UI only ever receives `{ set, last4 }`.
- Audit records of settings changes say *set* or *not set*, never the value.
- MCP and API tokens are stored as SHA-256 hashes, can be scoped, expire, and can be revoked.
- Environment secrets are checked at startup: production refuses development defaults.

## 6. Files and media

- Uploads go straight to the R2 bucket `nx-media`, never to the app server's disk or
  the repository. Hub files live under `hub/`, blog files under `blog/`.
- MCP uploads (`upload_media_base64` 4 MB, `import_media_from_url` 25 MB, `get_media_upload_url`
  100 MB) need `media.write` and go through the same type, size, alt-text and SVG checks; a
  signed upload link is valid 15 minutes for one object key, is audited (`media.upload_url`),
  and the file is only added to the library after a HEAD on R2 confirms it exists.
- `import_media_from_url` is SSRF-guarded: https only, port 443, no credentials in the URL, no
  redirects, and both the host name and every address it resolves to must be public (loopback,
  private, link-local, CGNAT and internal names are refused).
- Public media address: the bucket's r2.dev URL (`https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev`, same as the blog; owner 6.47). The
  storage setting only accepts that form (or `https://media.nx.sa`), and media URLs in pages are
  limited to `MEDIA_HOSTS` plus that host. Active SVG is refused before upload.
- Allowed types: JPG, PNG, WebP, AVIF, SVG, GIF, MP4, WebM, PDF. Maximum 25 MB. Images need alt text.
- **SVG screening:** an SVG with script, event handlers, `javascript:` URLs, `foreignObject`,
  embedded HTML, entity declarations or external references is refused.
- Media URLs in pages must point to approved hosts (`MEDIA_HOSTS`).

## 6a. Site page markup (owner 6.28)

Main site pages edited in the panel or through MCP keep the site's own HTML, so each block is
checked on every save (`modules/site/doc.js`): no `script`, `style`, `iframe`, `object`, `embed`,
`base`, `meta`, `link` or `template` tags, no inline handlers (`on*`), no `srcdoc`/`formaction`, no
`javascript:`/`vbscript:`/`file:`/non-image `data:` URLs (entity-encoded forms included), no
`expression()`/`@import` styles, balanced tags only. Scripts come only from `/assets/js/`; page stylesheets (`styles`) only from `/assets/css/*.css` on the same origin,
never `nx.css` itself, at most four. Publishing needs `site.publish`; previews are private hashed tokens with an
expiry; revisions are append-only. nginx serves the static file whenever the Hub does not answer
with a published page.

## 7. Outbound calls

Webhook URLs must be https, must resolve to public IP addresses and must not carry
credentials. They are checked again at send time against DNS rebinding (SSRF).

## 8. Data protection

- Visitor IPs are stored only as salted one-way hashes.
- Analytics location (owner 6.58): when a visit starts, its country and city come from the same local GeoLite lookup and are stored on `visits`; the IP is never stored or sent anywhere (only the existing salted hash), bots are skipped, and opted-out / GPC visitors still get no visitor id. Analytics routes and MCP tools need `analytics.read`; the visitor journey shows lead ids only with `leads.read`.
- Sign-up location hints (country, city) come from a local GeoLite lookup (`core/geo.js`, `fast-geoip`): the IP never leaves the server, private ranges are skipped, and the lookup result is only a default the applicant can change.
- No personal data in URLs, tracking events or webhook payloads.
- Customer names are masked in the affiliate portal.
- CSV exports are protected against formula injection.
- First-party cookies only; Global Privacy Control and opt-out are honoured; ad pixels load
  only after consent. On published site pages (owner 6.38) Google tags run under Consent Mode v2
  with storage denied until the visitor accepts (`assets/js/nx-consent.js`); previews never track.

## 9. Audit trail

`audit_logs` is append-only (a database trigger refuses UPDATE and DELETE). It records who
did what, from which channel, with before and after values. Security events recorded:
`auth.login`, `auth.login_failed`, `auth.locked`, `auth.login_blocked`, `auth.mfa_failed`,
`auth.mfa_enable`, `auth.mfa_disable`, `auth.mfa_reset`, `auth.mfa_recovery_codes`,
`auth.password_change`, `auth.sessions_end`, `auth.unlock`, `auth.break_glass_reset`, and
every `settings.*` change. They are visible in `/admin` → سجل التدقيق.

Knowledge entries (the facts pages may state) also keep their own append-only revision table,
`knowledge_revisions`: every create, edit, approval, send-back, exclusion and restore is a numbered
snapshot written in the same transaction as the change and its `knowledge.*` audit row. Approving
(one entry or a whole section via `POST /knowledge-bulk/status`) needs `knowledge.approve`, which the
MCP identity never has ([KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md)).

Prices (owner 6.71) live in `pricing_services` with their own append-only `pricing_revisions`; every
save, proposal, publish, rejection and archive writes a `pricing.*` audit row in the same
transaction. `pricing.publish` (super admin, marketing manager) makes prices live; `pricing.write`
alone (marketing editor, the MCP identity) only saves a draft, so Claude can never put a price on a
page ([PRICING.md](PRICING.md)).

## 9a. Landing design guide (owner 6.56)

- The guide that every AI client must follow is edited only by a signed-in person with
  `settings.manage` (`actor.type === 'user'`). API tokens and MCP identities are refused even when
  they hold `settings.manage`, and there is no MCP tool that writes it, so an AI client cannot
  change its own rules.
- Versions are append-only (`landing_guide_versions`); restore creates a new version. Saves,
  restores and enforcement changes are audited in the same transaction.
- Saves use optimistic concurrency (`expected_version`, `version_conflict`) and an advisory lock.
- Rule text is plain text with control characters stripped and length limits; the panel renders it
  with `textContent`, never as HTML.
- Enforcement gate: MCP `create_landing_page` is refused (428 `design_guide_not_read`) until the
  calling identity read the current version within `read_valid_hours`.
- Identity values (owner 6.61) are validated server side before they reach CSS: colours only as
  `#RRGGBB`, numbers only inside fixed ranges, so `/landing/_a/identity.css` can never carry
  injected CSS. The file is served as `text/css` with `nosniff`. The admin preview sets the values
  through the CSSOM, which the strict panel CSP allows (no inline style attributes).
- Form standard: MCP form tools are checked in the service (`forms.assertLandingStandard`), not in
  prompts, and publishing is blocked by the quality gate.

## 9b. Content engine (owner 6.74)

- **Permissions:** `content.read`, `content.write` (plan, timing, submit, propose instructions), `content.approve`,
  `content.manage` (live instructions, connections). `ai_agent` has the first three. Live instructions, connections,
  the approval mode, forbidden words, sizes and minimums are changed only by a signed-in person, so an AI client
  cannot loosen the rules it works under.
- **Approval:** an AI client can pass on an approval only when the owner allowed it for that section, and never while
  the run that produced the content is open.
- **Runs:** one claim per run (random token, stored hashed). A second session gets nothing. A scheduled time starts
  at most once. Submitting is refused until every part of the live instructions was read in that run.
- **Outbound calls:** fixed hosts only (`api.anthropic.com`, `blog.nx.sa`, `api.buffer.com`, `uploads.buffer.com`),
  no redirects, timeouts. Media is opened only from the NX media bucket. Keys are sealed, shown as last four
  characters, and revealed only after a password check.
- **No double posting:** a post is marked before it is sent; when Buffer's answer is lost the Hub looks for the post
  there and reports it if missing. Only a person can send a failed post again.
- **Instructions are not in the repository,** which is public. `GET /api/hub/content/blog-guide` gives the blog app
  the writing guide and needs the blog's own key (constant-time comparison, rate limited).

**Article text (owner 6.77).** The blog keeps raw HTML and its pages, previews included, share the domain of `/admin`. So a text
saved or previewed from the editor, and any edit Claude proposes, is refused when it holds HTML (except a few plain tags),
script or data links, or links outside web, page, mail and phone addresses. HTML already in the article stays allowed letter
for letter. A cover must be a file on the NX media storage. Only a signed-in person saves or publishes.

**Requests from the Commands page (owner 6.75).** A free request is carried out with the permissions of the MCP agent, which
are wider than an editor's, so it needs `commands.send` (system manager only until the owner gives it to another role).
Article, post and share requests need `content.write` and pass the same checks and approval as scheduled work. Only a
signed-in person can send a request, never an API token, and every request and cancellation is in the audit log. Finance, users
and secret settings stay out of reach because the MCP agent has no permission for them.

## 10. Money safety

- Optional four-eyes rule on finance actions.
- Confirming a payment needs a finance permission. Test-mode gateway payments never confirm.
- Payouts cannot exceed the payable amount.
- The commission ledger, payment history, refunds and payouts are append-only.

## 11. Dependencies

`npm audit --omit=dev` must report no known vulnerability before a release. Last check:
2026-12-13, 0 vulnerabilities (Express 4.22.3, after adding `fast-geoip` and `libphonenumber-js`).

## 12. Recommended platform settings (owner side)

These are outside the code and are listed so nothing is forgotten:

1. Turn on two-factor for your own account, then switch on *إلزام التحقق بخطوتين* in سياسة الأمان.
2. Set `SETTINGS_ENCRYPTION_KEY` on the Hub resource once, and keep a copy in a password manager.
3. Keep the Coolify dashboard behind its own strong password and two-factor.
4. Enable automated PostgreSQL backups on the Hub database in Coolify.
5. Restrict the Cloudflare R2 token to *Object Read & Write* on the media bucket only, and the
   Resend key to *sending access* only.

## Assistant keys, executor triggers, and soft deletion (2026-12-18/19)

- **Per-assistant MCP connections (owner 6.79):** each assistant has its own key
  (SHA-256 hash stored, value shown once), permission bundle, optional expiry,
  and isolated rotation/revocation. Authentication is Bearer at `POST /mcp`;
  a key in the URL path is not accepted from assistant connectors.
- **Per-assistant blog keys (owner 6.80):** hashed in `blog_keys` with a sealed
  value (migration 033) for password-confirmed, audited reveal/replace. The blog
  verifies non-env keys through the Hub and fails closed; Claude's env key is
  never revocable from the panel.
- **Instant-start trigger links (owner 6.82):** per-connection link plus sealed
  secret, replace-only and never listed. Links are SSRF-guarded: HTTPS only,
  private/loopback/link-local hosts rejected, timeout, no redirect following.
- **Executor orders (owner 6.88/6.89):** only the pinned or assigned assistant
  may claim a run; a non-executor receives a tiny refusal and no instructions.
  STOP/START orders are stored per connection and acknowledged on delivery.
- **Soft deletion (owner 6.90):** requests, leads and customers delete softly
  with a required reason, `settings.manage` only, audited, restorable from the
  trash. Customer deletion is blocked by open opportunities or live payments.
- **Health endpoint (owner 6.84):** public `GET /api/health` exposes only
  service name, version, uptime and database state; no environment or secrets.
- **Backups (owner 6.85):** dumps go to a separate private R2 bucket with no
  public URL; see [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
