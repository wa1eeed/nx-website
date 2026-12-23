# nx.sa control panel documentation (NX Business Hub)

The NX Business Hub is the backend and control panel of **nx.sa**. It runs the marketing
landing pages (Campaign Engine), tracking and attribution, lead capture, the affiliate
program, payments and commissions, analytics, and an MCP server through which AI assistants (Claude, Muse, ChatGPT, or a custom assistant) write
and manage content. It is one Express + PostgreSQL 16 modular monolith in [`backend/`](../../backend).

**Naming and scope:** *NX Business Hub* is the name the binding specification gives to the
platform; this folder is `docs/admin/` because the platform is, first of all, the nx.sa control
panel (owner decision D-22). Today it runs the control panel (`/admin`), the landing pages
(`/landing`), the affiliate program (`/affiliate`), tracking, leads, payments, commissions and the
MCP server. **Roadmap:** once the landing pages and the affiliate program are proven in
production, the static site pages and the rest of nx.sa will be brought under the same panel step
by step, so `/admin` becomes the control panel for the whole site. The code lives in `backend/`.

| Public path | What |
|---|---|
| `nx.sa/admin` | Control panel (all modules, settings, users, audit) |
| `nx.sa/ar/...`, `nx.sa/en/...` | The main site; a page published in `/admin → صفحات الموقع` is served by the Hub, every other page stays static ([SITE_PAGES.md](SITE_PAGES.md)) |
| `nx.sa/landing`, `nx.sa/landing/{slug}` | Landing hub of cards and the landing pages |
| `nx.sa/affiliate` | Affiliate program page, registration and marketer portal |
| `nx.sa/mcp` | MCP server for AI assistants |
| `nx.sa/go/{code}` | Tracking short links |

## Start here

| If you want to… | Read |
|---|---|
| Understand the system in 10 minutes | [NX_BUSINESS_HUB_ARCHITECTURE.md](NX_BUSINESS_HUB_ARCHITECTURE.md) |
| Run it locally and make a change | [DEVELOPMENT.md](DEVELOPMENT.md), then [CONTRIBUTING.md](../../CONTRIBUTING.md) |
| Configure it (environment and panel settings) | [CONFIGURATION.md](CONFIGURATION.md) |
| Deploy it or recover from an incident | [DEPLOY_HUB.md](DEPLOY_HUB.md), [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) |
| Diagnose a known failure (MCP 403, missed runs, R2, executor credit) | [TROUBLESHOOTING.md](TROUBLESHOOTING.md) |
| Connect an AI assistant through MCP | [MCP_SERVER.md](MCP_SERVER.md) |
| See everything built on 2026-12-18/19 in one index | [FEATURE_REGISTER.md](FEATURE_REGISTER.md) |
| Clean unapproved trial files out of R2 | [MEDIA_LIFECYCLE.md](MEDIA_LIFECYCLE.md) |
| Check platform health / back up and restore | [HEALTH_MONITORING.md](HEALTH_MONITORING.md), [BACKUP_RESTORE.md](BACKUP_RESTORE.md) |
| Review its security | [SECURITY_AND_PERMISSIONS.md](SECURITY_AND_PERMISSIONS.md), [/SECURITY.md](../../SECURITY.md) |
| Know what the owner asked for and decided | [OWNER_DECISIONS.md](OWNER_DECISIONS.md) |
| See what changed and when | [/CHANGELOG.md](../../CHANGELOG.md) |

## Requirements and planning

| Document | Purpose |
|---|---|
| [NX_BUSINESS_HUB_MASTER_SPECIFICATION.md](NX_BUSINESS_HUB_MASTER_SPECIFICATION.md) | The binding specification (62 sections). On conflict, the vision and Part II win on architecture, scope, business, affiliate and payments; Part I standards stay mandatory. |
| [MASTER_IMPLEMENTATION_PLAN.md](MASTER_IMPLEMENTATION_PLAN.md) | Architecture decisions (D-01 to D-21) and milestones M0 to M9 |
| [REQUIREMENTS_TRACEABILITY_MATRIX.md](REQUIREMENTS_TRACEABILITY_MATRIX.md) | Every requirement with module, milestone, test and status |
| [CURRENT_SYSTEM_AUDIT.md](CURRENT_SYSTEM_AUDIT.md) | What existed before the Hub |
| [DATA_MIGRATION_PLAN.md](DATA_MIGRATION_PLAN.md) | Legacy affiliate data (retired, no real data) |
| [FINAL_REPORT.md](FINAL_REPORT.md) | Delivery report of M0 to M9 |
| [BUSINESS_MODULES_ROADMAP.md](BUSINESS_MODULES_ROADMAP.md), [FUTURE_CUSTOMER_PORTAL.md](FUTURE_CUSTOMER_PORTAL.md) | What comes after |

## Module documents (Spec §59)

| Area | Documents |
|---|---|
| Control panel | [ADMIN_PORTAL_ARCHITECTURE.md](ADMIN_PORTAL_ARCHITECTURE.md) |
| Main site pages | [SITE_PAGES.md](SITE_PAGES.md) |
| Landing pages and conversion | [LANDING_DESIGN_GUIDE.md](LANDING_DESIGN_GUIDE.md) (the owner's binding rules, edited in /admin), [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md) (the approved facts about NX), [PRICING.md](PRICING.md) (prices and packages per service), [CONVERSION_ENGINE.md](CONVERSION_ENGINE.md), standards in [`backend/standards/`](../../backend/standards) |
| Blog and social media content | [CONTENT_ENGINE.md](CONTENT_ENGINE.md) (plan, schedule, instructions, approval, executor runs, Buffer) |
| Analytics | [ANALYTICS.md](ANALYTICS.md) (360 view, definitions, channels, filters) |
| Company operations | [COMPANY_OPERATIONS.md](COMPANY_OPERATIONS.md) (compliance & renewals register, tender opportunities + MCP search instructions) |
| Tracking and attribution | [TRACKING_ENGINE.md](TRACKING_ENGINE.md), [TRACKING_PARAMETER_STANDARDS.md](TRACKING_PARAMETER_STANDARDS.md), [AFFILIATE_ATTRIBUTION_RULES.md](AFFILIATE_ATTRIBUTION_RULES.md) |
| CRM (requests, leads, customers) and notifications | [LEAD_MANAGEMENT.md](LEAD_MANAGEMENT.md), [NOTIFICATION_ENGINE.md](NOTIFICATION_ENGINE.md) |
| Affiliate program | [AFFILIATE_PROGRAM_ARCHITECTURE.md](AFFILIATE_PROGRAM_ARCHITECTURE.md), [AFFILIATE_PORTAL.md](AFFILIATE_PORTAL.md), [AFFILIATE_COMMISSION_RULES.md](AFFILIATE_COMMISSION_RULES.md), [AFFILIATE_FINANCIAL_LEDGER.md](AFFILIATE_FINANCIAL_LEDGER.md) |
| Payments | [PAYMENT_RECORDS.md](PAYMENT_RECORDS.md), [PAYMENT_GATEWAY_TAP.md](PAYMENT_GATEWAY_TAP.md) |
| AI assistants and executor protocol | [MCP_SERVER.md](MCP_SERVER.md), [CONTENT_ENGINE.md](CONTENT_ENGINE.md), [AI_CLAUDE_API.md](AI_CLAUDE_API.md) (Claude API only) |
| Events | [DOMAIN_EVENTS.md](DOMAIN_EVENTS.md) |

## Reference (generated from the code)

These files are produced by `npm run docs` in `backend/` and checked by the `docs-sync` test,
so they always match the code:

- [reference/HTTP_ROUTES.md](reference/HTTP_ROUTES.md): every HTTP route
- [reference/MCP_TOOLS.md](reference/MCP_TOOLS.md): every MCP tool with its permission and arguments
- [reference/DATA_MODEL.md](reference/DATA_MODEL.md): every table and column

## Conventions of this documentation

- English, plain and direct. Arabic appears only where it quotes the interface.
- One subject per document; this index links them all.
- A change to code, configuration, security or an owner decision updates the matching
  document in the same pull request (see [DEVELOPMENT.md](DEVELOPMENT.md#documentation-is-part-of-the-change)).
