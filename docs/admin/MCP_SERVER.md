# MCP server

The Hub exposes a [Model Context Protocol](https://modelcontextprotocol.io) server so any MCP
client (Muse, Claude, ChatGPT or another assistant) can plan, write and manage landing pages, tracking links, leads,
affiliates and reports. It follows the same pattern as the NX Blog connector.

Design rule (Spec §27, owner decision): **AI writes content and configuration through MCP;
the backend renders, stores, tracks and calculates.** No AI API is called at runtime for
anything the code can do. Business rules, permissions and validation live in the services,
so a tool call can do exactly what the same user could do in the control panel, and nothing more.

The full, generated list of tools is in [reference/MCP_TOOLS.md](reference/MCP_TOOLS.md).

## Endpoint and transport

| Item | Value |
|---|---|
| URL | `https://nx.sa/mcp` |
| Transport | Streamable HTTP, stateless, JSON-RPC 2.0 (batches accepted) |
| Protocol versions | `2025-06-18`, `2025-03-26`, `2024-11-05` (negotiated in `initialize`) |
| Authentication | `Authorization: Bearer <token>`, or the token in the path (`https://nx.sa/mcp/<token>`) for clients that cannot send headers |
| Failure without a valid token | HTTP 403 with JSON-RPC error `-32001` and no `WWW-Authenticate` header, so clients do not start an OAuth flow |
| Server info | `nx-business-hub`, version = `backend/package.json` version |
| Code | `backend/src/mcp/server.js` (protocol), `tools.js` (tools), `standards.js` (resources) |

## Connecting any assistant (owner 6.79)

1. In `/admin` → الذكاء الاصطناعي والربط → **اتصالات MCP**, choose the assistant type
   (Muse, Claude, ChatGPT or custom), give the connection its own name, pick a permission
   preset (full MCP-agent permissions, content, landing/marketing, or read-only) and an
   optional expiry, then press **إنشاء الاتصال والمفتاح**. The panel shows, once, the ready
   link `https://nx.sa/mcp/<key>` and the key alone, each with a copy button. The key is
   stored hashed (`api_tokens.client_type` records which assistant it was issued to,
   migration `030_mcp_connections.sql`); the page lists every connection with its type,
   scopes, status, creation, last use and expiry, and each key can be revoked on its own.
   Rotation revokes only earlier keys of the same assistant type, never another
   assistant's keys and never the env key. Scopes are validated against the `ai_agent`
   role, so a connection cannot grant itself users, tokens or finance writes.
   You can also use the `MCP_TOKEN` value set in Coolify: `https://nx.sa/mcp/<MCP_TOKEN>`, or create
   a key for another user in الإعدادات → مفاتيح الوصول.
   The default identity created from `MCP_TOKEN` has the `ai_agent` role (owner decision D-23):
   it manages content, publishing, the `/affiliate` page, leads, customers, affiliates, forms,
   campaigns, tracking, notifications, webhooks and non-secret settings. Finance is read-only.
2. Add the link in the assistant: Claude (Settings → Connectors → Add custom connector),
   ChatGPT (Plugins → Add custom MCP server), Muse (paste only the key segment after
   `/mcp/` into its secure entry page), or any client that takes a remote Streamable HTTP
   MCP server URL or a Bearer token for `https://nx.sa/mcp`.
3. Ask the assistant to start with the prompt **create_landing_campaign**, or with any request; the
   server instructions tell it to read the owner's landing design guide and the standards first.

### Landing design guide (mandatory, owner 6.56)

The owner keeps the binding rules for every landing page in /admin → الإعدادات → دليل تصميم صفحات
الهبوط ([LANDING_DESIGN_GUIDE.md](LANDING_DESIGN_GUIDE.md)). Every client gets them through
`get_landing_design_guide` (also inside `get_landing_standards` and as `nx://guide/landing-design`).
While enforcement is on, `create_landing_page` is refused (`design_guide_not_read`) until the
calling identity has read the current version within the configured hours. No MCP tool can edit
the guide.

Since owner 6.61 the guide also returns `identity` (the exact design tokens that build every page)
and `form_standard` (base fields name, phone, email; custom fields; limits). `create_form`,
`update_form` and `attach_form_to_landing_page` refuse a landing form that misses the standard
(HTTP 422 `form_standard`, `details.issues`), and the publishing quality gate blocks it.

The panel page الذكاء الاصطناعي والربط → اتصالات MCP shows the same steps per assistant, with copy buttons.
The same page chooses the scheduled content worker: any eligible connection, or one pinned
connection (an active key with `content.write`); only that connection may then claim runs.
Instant start is generic per connection (owner 6.82): each assistant may carry a trigger link plus sealed secret; the legacy Claude routine link remains a fallback for a Claude executor. See the executor protocol in [CONTENT_ENGINE.md](CONTENT_ENGINE.md) and [FEATURE_REGISTER.md](FEATURE_REGISTER.md).

## Tokens and permissions

- Tokens live in `api_tokens`, stored as SHA-256 hashes. They can be scoped to a subset of the
  user's permissions, can expire, and can be revoked from the panel.
- `tools/list` returns only the tools the token's permissions allow.
- Every call is checked again in the service (`requirePerm`).
- Every token has a fixed-window rate limit per minute (`rate_per_min`, default 120).
- Writes are audited with channel `mcp`, so the audit trail shows which changes came from AI.
- Arguments are checked against each tool's schema: required fields, unknown fields, types,
  enums and patterns. Money arrives as a decimal string, never a float.
- Page edits use optimistic concurrency (`expected_version`): a stale write fails with
  `version_conflict` instead of overwriting someone else's change.

## Capabilities

### Tools (by group)

| Group | Examples | Typical permission |
|---|---|---|
| Campaign management | `create_landing_page`, `update_landing_page`, `validate_landing_page`, `submit_quality_review`, `publish_landing_page`, `rollback_landing_page` | `landing.write`, `landing.publish` |
| Content and design | `list_landing_components`, `get_component_schema`, `add_landing_section`, `update_landing_design`, `update_landing_seo` | `landing.write` |
| Media on R2 (`<public URL>/hub/...`, the blog's r2.dev URL) | `get_media_info`, `upload_media_base64` (≤4 MB), `import_media_from_url` (≤25 MB), `get_media_upload_url` (signed PUT, ≤100 MB), `upload_campaign_media` (register by URL), `list_campaign_media` | `media.write` (list: `landing.read`) |
| Tracking | `list_tracking_destinations`, `create_tracking_link`, `build_tracking_url`, `create_short_link`, `get_tracking_analytics`, `get_attribution_report` | `tracking.*` |
| Landing hub | `get_landing_hub`, `update_landing_hub`, `set_featured_campaign`, `manage_campaign_categories` | `hub.manage` |
| Knowledge, standards and design guide | `get_landing_design_guide` (mandatory before `create_landing_page`), `get_marketing_knowledge`, `propose_knowledge_entry`, `get_landing_standards` | `landing.read`, `knowledge.*` |
| Forms and leads | `create_form`, `attach_form_to_landing_page`, `list_leads` (archived excluded unless `archived=1`), `assign_lead`, `add_lead_note`, `archive_lead`, `unarchive_lead` | `forms.*`, `leads.*` |
| Requests (owner 6.49) | `list_requests`, `get_request`, `update_request` (status, assignee), `add_request_note`. Emailing a customer is kept to people in /admin: no MCP tool | `leads.read`, `leads.write` |
| Notifications | `list_notification_rules`, `update_notification_rule` | `notifications.manage` |
| Affiliates | `list_affiliates`, `set_affiliate_status`, `list_referrals`, `review_referral` | `affiliates.*` |
| Payments and commissions | `get_financial_summary`, `create_payment_record_draft`, `confirm_payment`, `preview_commission`, `approve_commission` | `payments.*`, `commissions.*` |
| Analytics, campaigns, customers | `get_campaign_analytics`, `get_conversion_funnel`, `compare_landing_pages`, `create_campaign`, `list_customers`, `convert_lead`, `set_opportunity_status` | `analytics.read`, `campaigns.*`, `customers.*` |
| Affiliate page and program | `get_affiliate_page`, `update_affiliate_page`, `preview_affiliate_page`, `publish_affiliate_page`, `publish_affiliate_terms`, `update_affiliate_program_settings`, `change_affiliate_code`, `save_affiliate_group`, `set_page_affiliate_audience` | `affiliates.*`, `settings.manage`, `landing.publish` |
| Site and tracking settings (non-secret) | `update_site_contact`, `update_tracking_pixels`, `update_tracking_settings`, `set_attribution_window`, `update_lead_settings` | `settings.manage` |
| Integrations and audit | `list_webhooks`, `save_webhook`, `test_webhook`, `list_audit_log` | `integrations.manage`, `audit.read` |

The full list with every argument is generated in [reference/MCP_TOOLS.md](reference/MCP_TOOLS.md).
The panel shows the same catalogue, per permission and with what the default identity may do,
at الذكاء الاصطناعي والربط → اتصالات MCP (`GET /api/hub/mcp-catalog`).

### Blog and social media content (owner 6.74)

`get_content_overview`, `list_content_items`, `list_content_runs`, `add_article_topics`, `add_social_topics`, `update_content_item`, `set_post_notes`,
`cancel_content_item`, `approve_content_item`, `return_content_item`, `update_content_schedule`, `run_content_now`,
`get_content_instructions`, `propose_content_instructions`, and, inside a run the Hub started: `claim_content_run`, `submit_article_edit`,
`submit_blog_article`, `submit_social_posts`, `complete_content_run`. See [CONTENT_ENGINE.md](CONTENT_ENGINE.md).

### What the default identity (`ai_agent`) may do (D-23)

| Area | Allowed | Kept with people |
|---|---|---|
| Landing pages, hub, campaigns, forms, media, tracking | read, write, **publish** (quality gate still applies) | |
| `/affiliate` page and program | edit draft, preview, publish, terms versions, program settings | |
| Leads, customers, opportunities | read, update, assign, convert | |
| Affiliates and referrals | approve, suspend, codes, groups, page audience, resolve disputes | |
| Notifications, webhooks, non-secret settings, audit | manage / read | |
| Payments and commissions | **read only** | record, confirm, refund, commission rules, approve, pay |
| Users, roles, API tokens | | all |
| Knowledge base | read, propose | approve, bulk approve, restore revisions in `/admin` → الإعدادات → قاعدة المعرفة ([KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md)) |
| Secret settings (mail, storage, Tap, Claude API, security policy) | | all (no MCP tool exists) |

### The `/affiliate` page workflow

`get_affiliate_page` (live content, draft, default text of every built-in section) →
`update_affiliate_page` (draft; per language: SEO, hero, per-section text, hidden sections,
order, extra sections from the component library) → `preview_affiliate_page` (private,
noindex) → `publish_affiliate_page`. Keys passed replace stored ones, omitted keys are kept,
`null` removes a key. The referral rule cards (window days, lock, success on confirmed payment,
fraud) are generated from live configuration and cannot be rewritten; commission and payout
text must be approved wording. Extra sections are limited to types that do not show knowledge
facts (no testimonials, statistics, logos, pricing or forms).

### Resources

| URI | Content |
|---|---|
| `nx://guide/landing-design` | The owner's landing design guide (Markdown, active rules only). Needs `landing.read` |
| `nx://standards/<NAME>` | The 15 permanent standards in `backend/standards/` (Spec §26), for example `nx://standards/LANDING_PAGE_PUBLISHING_WORKFLOW` |
| `nx://knowledge/approved` | Approved marketing knowledge (prices, proof, claims) as JSON. Needs `knowledge.read` |

### Prompts

| Name | Arguments | What it runs |
|---|---|---|
| `create_landing_campaign` | `brief` (required), `lang` | The full campaign workflow of Spec §24: design guide, standards, knowledge, duplicate check, strategy, draft, preview, validation, quality review. Publishing only when asked and allowed. |
| `improve_landing_page` | `page` (required) | Quality gate on an existing page, then one batched update with `expected_version`, then a new review. |

## Guard rails that apply to AI

- Proof sections (testimonials, statistics, clients, prices) accept only **approved** knowledge
  entries. AI can propose an entry; a human approves it.
- The quality gate blocks publishing on broken links, unapproved claims, fake urgency and
  missing required SEO fields.
- `ai_agent` cannot record, confirm or refund payments, change commission rules, approve or pay
  commissions, manage users or tokens, or approve knowledge entries (D-23). Give a token more
  roles only on purpose (`MCP_EXTRA_ROLES`).
- No MCP tool reads or writes secret settings; webhook signing secrets are shown once, on
  creation or rotation, for the receiving system.

## Example

```http
POST /mcp HTTP/1.1
Host: nx.sa
Authorization: Bearer nxh_...
Content-Type: application/json

{"jsonrpc":"2.0","id":1,"method":"tools/call",
 "params":{"name":"build_tracking_url","arguments":{"page":"erp-demo","params":{"utm_source":"linkedin","utm_medium":"paid_social","utm_campaign":"q1-erp"}}}}
```

## Changing the MCP server

Adding or changing a tool means: the service function first (with its permission check and
audit), then the tool in `tools.js`, then a test in `backend/test/`, then `npm run docs` to
refresh [reference/MCP_TOOLS.md](reference/MCP_TOOLS.md), then a CHANGELOG entry. The
`docs-sync` test fails if the reference is stale.

### Clients with an older tool schema

Claude caches a connector's tool list, so after a release adds an argument the client may not know
its type yet. For an argument whose schema type is `array` or `object` (and not also `string`), the
server accepts the value sent as a JSON string and parses it before validation
(`coerceArgs` in `backend/src/mcp/server.js`). Nothing else is relaxed: unknown arguments are still
rejected, the parsed value is still type-checked, and services validate it as usual. To see a new
argument in the tool list itself, remove and re-add the connector in Claude.


## Public MCP: Your Tech Assistant by NX (owner 6.170)

A second, physically separate MCP server for customers, at
`POST https://nx.sa/mcp/public` (health: `GET /mcp/public/health`). It is
mounted before the admin MCP so the public path can never reach an admin
token route, and it shares no tool list or permission with the admin server.

Positioning (owner, 2026-12-25): the customer adds the tool as their own
tech assistant at the lowest cost, without hiring a tech team. NX is a
technology partner running an integrated ecosystem (customer portal,
internal operations, Saudi government/payment integration, AI agents), not
a cheap programming service. The server `instructions` carry this wording.

Closed tool list (10 tools, nothing else):

| Tool | Kind | Returns |
|---|---|---|
| `list_services` | read | The five NX services from the site catalog |
| `list_sectors` | read | Sectors served, from the site catalog |
| `list_offers` | read | Published landing offers + hub site offers only |
| `get_offer` | read | One published offer by slug/path |
| `compare_offers` | read | Two or three offers from published fields |
| `search_site` | read | Published public pages and offers |
| `ask_and_recommend` | read | Recommendation with sources from sectors, offers, services and the public blog RSS |
| `start_request` | write | Smart-form session (1 hour) and adaptive questions; budget and size optional |
| `submit_request` | write | Creates the request after summary + explicit consent |
| `track_request` | write | Own request status by reference + tracking token |

Request creation reuses the site request path exactly: `form_submissions`
first with an `NX-R-` reference, then `leads.intake` (deduplicated person,
source `mcp`), then the `request.received` event, so the request appears in
the same admin inbox with source "AI agent" and UTM `mcp/agent/<platform>`.
No OTP in v1 (owner decision): spam is bounded by per-IP rate limits,
session idempotency and content checks, and the row is stored with
`channel='mcp'`, `contact_verified=false`, labelled unverified (غير موثّق)
in admin. The tracking token is returned once and stored hashed; a wrong
reference/token pair answers uniformly. Kill switch:
`PUBLIC_MCP_ENABLED=false`. Connector icon (owner-approved v2, original NX
logo composited in white on a chat-bubble/orbit mark with «مساعدك التقني» in
Tajawal): `assets/images/connector/nx-tech-assistant-connector-icon-v2.png`
at 1600×1600 plus 1024/512/256/128 exports for directory submissions
(Muse / ChatGPT / Claude listing forms); the stable public URL after deploy
is `https://nx.sa/assets/images/connector/nx-tech-assistant-connector-icon-v2.png`
(and `-1024`/`-512`/`-256`/`-128` siblings). `initialize` returns these as
`serverInfo.icons` with `websiteUrl`, the presentation brand block carries
the icon, and the admin «مساعدك التقني» tab shows and edits the icon path.

Presentation (owner 6.170 polish): every tool returns rich
`structuredContent` with a `presentation` block — brand name/tagline,
headline, rich cards (selling headline and three highlights/chips derived only
from the published name/summary, sector badge, an explicitly illustrative
mini simulation with sector-appropriate status rows, why-it-fits reason,
existing public card image, source link, published price label only when the
published text states one) and next-step actions (request, compare, ask,
track) — plus one short `display_text`. Server instructions tell the agent
to present cards through the host template, keep prose to one line and
never repeat card content and never present the illustrative simulation as real data. A «most requested» badge appears only from aggregate real MCP request counts (minimum three, no customer data), otherwise it is absent. `submit_request` without consent returns a
confirmation card (labelled rows, recipient, send/edit actions); success
returns a success card (reference, status, progress steps, announced response time, track
action); `track_request` returns a status card with progress steps. Tools
carry Arabic titles and MCP annotations (read-only/destructive hints).
The host platform (Muse / ChatGPT / Claude) owns the card frame, fonts and
buttons; NX owns the data, words, order and images. The NX logo is never
redrawn; only existing public images are referenced.

Search matching (`search_site`, `ask_and_recommend`) normalizes Arabic on
both sides: common proclitics are stripped (بالنفاذ / للنفاذ / ونفاذ all
match نفاذ), interrogative and filler words (كيف، ماذا، هل، عندي، أبغى…)
are stopworded so they can never rank a blog title above the core term,
and scoring weights an exact stemmed-token hit in the title above category
above summary. Regression tests cover بالنفاذ / للنفاذ / ربط نفاذ phrasings
against a «كيف…» blog article that must not lead.

Connector settings (admin tab «الذكاء الاصطناعي والربط ← مساعدك التقني»,
`settings.manage`, `GET/PUT /api/hub/settings/public-mcp`, audited): stored
in `settings.public_mcp` and applied live (5-second cache) — connector
on/off, tool name and description in Arabic and English (served in
`initialize` and card branding), enabled tools from the closed list
(disabled tools vanish from `tools/list` and refuse calls), read/write
rate limits, max requests per IP per 10 minutes, spam link threshold,
announced response time on the success card, show/hide published prices,
show/hide the marketer referral question. The tab also shows basic
non-sensitive stats (MCP request totals, 7/30 days, spam blocked, last
request time, form sessions) with no customer data. The env kill switch
still overrides the tab. Code: `backend/src/mcp/public-server.js`,
`backend/src/mcp/public-tools.js`, `backend/src/modules/public-requests/`,
migration `069_public_mcp`. Tests: `backend/test/hub-public-mcp.test.js`
(isolation, published-only reads, recommendation sources, consent gate,
unverified creation, tracking, admin label) on a throwaway database with a
stubbed blog RSS; no live CRM or notifications are touched.
