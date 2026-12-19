# Troubleshooting and operational lessons

Symptom-first guide for the failures this platform has actually had. Each entry
states the symptom, the cause, and the fix. Architecture and normal operation
live in [NX_BUSINESS_HUB_ARCHITECTURE.md](NX_BUSINESS_HUB_ARCHITECTURE.md) and
[OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md); this file is only for when
something is wrong.

## MCP connection returns 403

**Symptom.** An assistant's MCP client gets `403 Forbidden` from
`https://nx.sa/mcp` or `https://blog.nx.sa/mcp`, with no `WWW-Authenticate`
header, even with a valid new key.

**Cause.** The key was sent in the URL path segment (`/mcp/<key>`). Some
clients and proxies mangle or strip that segment. This cost hours on
2026-12-18 on both the Hub and the blog.

**Fix.** Always send the key as an `Authorization: Bearer <key>` header to the
bare `/mcp` endpoint. The path form still works for clients that support it
(Claude's connector, the Hub-to-blog link), but Bearer is the supported form
for every new connection. A 403 with a correct Bearer key means the key is
revoked, expired, or belongs to an inactive user; check the connections table
in Settings → AI and connections. See [MCP_SERVER.md](MCP_SERVER.md).

## R2 storage "not configured" or media upload fails

**Symptom.** Landing-page media upload fails with "storage is not configured",
or the dashboard rejects the R2 settings with "account ID is 32 hex
characters".

**Cause.** The three R2 fields are different values and are easy to confuse:
Account ID (32 hexadecimal characters, from the Cloudflare dashboard URL or
the S3 endpoint `https://<Account ID>.r2.cloudflarestorage.com`), Access Key
ID, and Secret Access Key (both from an R2 API token, shown once at creation).
Pasting the access key into the Account ID field triggers the 32-hex error.
Settings can also be lost when a Coolify redeploy drops environment values;
dashboard settings are preferred over environment variables.

**Fix.** Create a new R2 API token (Object Read & Write, scoped to the media
bucket `nx-media`), enter the three fields in Settings → media/storage, save,
then run the connection test. Secrets cannot be retrieved after creation;
create a new token instead of looking for the old secret. See
[CONFIGURATION.md](CONFIGURATION.md).

## Scheduled content run was missed

**Symptom.** A blog, article-sharing, or social run closes as "missed" and the
owner is notified.

**Behaviour, by stream.** A missed blog topic is never lost: it stays planned,
the next run takes the oldest planned topic, and the plan shifts by the missed
days. A missed article-share is not auto-compensated; the article stays
published and can be shared manually from the Hub. Social posts already
scheduled in Buffer still publish during an outage; a missed nightly social
preparation run is not compensated, but the next run refills the coming three
days, and due planned social topics remain for the next run.

**Cause.** Usually no executor claimed the run: the pinned executor's
assistant was stopped, its pass task was disabled, or production was
unreachable. Check the pinned executor and pass registry in Settings → AI and
connections → Executor and passes, and the run history under Content. See
[CONTENT_ENGINE.md](CONTENT_ENGINE.md).

## Non-executor assistant keeps waking and wasting credit

**Symptom.** After changing the pinned executor, the previous assistant still
runs its scheduled pass and only then discovers it is not the executor.

**Cause.** The Hub cannot disable a scheduled task inside another provider's
account. Claim protection prevents wrong execution, not wasted passes.

**Fix.** The platform issues explicit STOP/START orders (owner decision
6.89): the previous executor receives "you are stopped, do not pass again
until activated" at its next check-in or instantly via its instant-start
link, and must disable its own pass task; the new executor receives "you are
now active, resume your usual pass schedule". Each assistant's pass task must
call `get_executor_status` first and stop immediately when not the executor.
Verify order acknowledgment in the Executor and passes card. See
[CONTENT_ENGINE.md](CONTENT_ENGINE.md) and [MCP_SERVER.md](MCP_SERVER.md).

## Deleting a scheduled social post

Deleting a scheduled post from the content calendar or the social page also
deletes it from Buffer (`deletePost`), so it will not publish. Deleting an
already-published post in the Hub does **not** remove it from Instagram, X, or
TikTok; delete it in the platform account itself.

## Health check returns 404 on nx.sa but works on the Hub domain

**Symptom.** `https://nx.sa/api/health` returns the site 404 page while the
Hub health endpoint answers on its own domain.

**Cause.** The website nginx did not proxy `/api/health` to the Hub. Fixed in
the site nginx configuration; the fix only takes effect after deploying the
**website** Coolify application, not just the Hub.

**Fix.** Deploy the website application, then verify both
`https://nx.sa/api/health` and the Hub domain return `"ok":true`. See
[HEALTH_MONITORING.md](HEALTH_MONITORING.md) and [../DEPLOY.md](../DEPLOY.md).

## Whole site unreachable, containers healthy

**Symptom.** nx.sa, the blog, and MCP all time out, but after recovery the
Hub uptime shows it never restarted and the database is healthy. This
happened on 2026-12-18/19.

**Cause.** Connectivity, proxy, or network interruption to the VPS, not an
application crash.

**Fix.** Check Coolify application status and logs first to distinguish a
failed deploy from a network outage; check Hub uptime in `/api/health` after
recovery. External uptime monitoring is the owner's manual step in
[HEALTH_MONITORING.md](HEALTH_MONITORING.md); without it, an outage is only
noticed by a human.

## Test run filed leads into a live CRM (historical)

On 2026-12-18 the full test suite, run locally, submitted fixture requests
that were copied to the then-live Zoho CRM and notified the owner as if they
were customers. Zoho has since been removed end to end (owner decision 6.90),
so this exact path no longer exists. The standing rule remains: tests and
trials must never touch live CRM, notifications, or customer-facing systems;
use `.example` emails and reserved test phone numbers, and verify side
effects before denying them. See [DEVELOPMENT.md](DEVELOPMENT.md).

## CI workflow file exists locally but not on GitHub

`.github/workflows/test.yml` is in the local branch but was not pushed: the
GitHub App integration used for pushes lacks the workflows permission and
GitHub rejects the tree with 403. Until the owner adds the file manually in
GitHub or grants the permission, CI does not run on push. The same push
limitation means file deletions are not propagated: `assets/js/nx-zoho.js`
and `diag-zoho.html` were deleted locally during Zoho removal but may still
exist in the remote repository, unreferenced. Delete them manually in GitHub.

## Instruction proposals waiting for approval

Content instruction changes (blog-run, blog-social-run, social-playbook,
social-run) are submitted as proposals and do not take effect until the owner
approves them in Content → Blog/Social → Instructions. If behaviour does not
match recently agreed rules, check for unapproved proposals first. The landing
design guide is owner-edited in Settings → Assistant references; assistants
cannot update it through MCP.

## Dashboard shows old UI after deploy

The admin bundle is cached by the browser. Hard-refresh (Ctrl+Shift+R) or open
the panel in a private window before concluding a deploy did not arrive.
Verify production code directly when in doubt.

## Manual steps that code cannot do

These remain owner actions; the platform surfaces them but cannot complete
them: Coolify deploys (Hub, website, blog are separate applications),
external uptime monitoring, private R2 backup bucket creation, revoking keys
exposed in chat or screenshots and rotating `MCP_TOKEN`, approving instruction
proposals, editing the landing design guide, and updating each assistant's
pass-task text from the copyable text in the Executor and passes card.
