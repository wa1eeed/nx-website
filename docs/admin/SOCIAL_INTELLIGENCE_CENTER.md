# Social Intelligence Center

Owner decision 6.163. Arabic dashboard page: «مركز التحقق والرصد الذكي»
(`/admin/#/verification-center`), under التسويق (Marketing).

## Scope and live catalog

Checked live on 2026-12-22 against the Monid public registry
(`https://api.monid.ai/public/v1/endpoints?tags=free`): **56 free endpoints**
at $0.00 — sft 25 (TikTok 6, YouTube 6, Reddit 5, Instagram 4, LinkedIn 2,
people 2), TinyFish 2 (web search, fetch), DefiLlama 29. X, Threads and
Facebook had no free endpoint in that check and are not offered as free.
`POST /api/hub/verify/catalog/sync` re-checks the live registry, disables
anything no longer $0, and registers new free endpoints disabled until
classified in code. Every run sends `maxCost: 0`; a non-zero reported cost
releases the reservation and fails closed. Paid endpoints are never enabled.

## Limits (settings, not hard-coded behaviour)

Social pool 50/hour and 200/day shared, 300/day across all sft, resetting
00:00 UTC (03:00 Asia/Riyadh). LinkedIn search/enrich 30/day each. People
search/enrich 30/day and 3/min each. TinyFish search 30/min and 500/hour;
fetch 150 URLs/min and 1,000 URLs/day. DefiLlama 30/min and 500/day.
All limits, allocations, cache TTLs and per-agent daily caps are editable
in the page and stored in `verify_settings.config`.

Default social allocation: TikTok 35%, YouTube 25%, Instagram 20%,
Reddit 10%, LinkedIn 10% (sum enforced at 100%), urgent reserve 5% for the
owner, borrowing from surplus enabled and recorded on the run.

## Quota engine

One service (`backend/src/modules/verify/service.js`) serves the admin UI,
MCP and REST. Each run: reserve inside a transaction under an advisory
lock (all relevant buckets, allocation, borrowing, agent cap, provider
block), call Monid outside the transaction, then commit exactly the
reserved units on a real result or release on failure, empty result, 404
or 429. A provider 429 blocks further calls until the retry time and
consumes nothing. Idempotency keys return the first run; cached results
(search 6h, profiles 24h, transcripts 7d, DeFi 1h by default) consume
nothing and show their fetch time. Force refresh consumes one unit only
on success. Two concurrent calls at remaining quota 1: one wins, one is
refused (regression-tested).

## Key, permissions, privacy

The Monid key is entered by the super admin only, in the page, stored
sealed (AES-256-GCM) in `verify_settings.monid_key_sealed`, never returned
to the browser, MCP or logs; `MONID_API_KEY` is an env fallback and
`MONID_API_BASE` overrides the API origin for tests. Permissions:
`verify.read`, `verify.run`, `verify.people` (restricted, audited),
`verify.manage`, `verify.watch`. People tools are public professional
data only. Web fetch is SSRF-guarded (private/loopback/link-local hosts
refused after DNS resolution). Results, investigations, watchlists, runs
and audit rows are stored in `verify_*` tables (migration
`063_social_intelligence`).

## MCP and REST

Remote MCP (Streamable HTTP) at `https://nx.sa/mcp/verify` (same server
and per-provider tokens as `/mcp`; revoke a token to stop that provider
only): `verify_quota_status`, `verify_catalog`, `verify_claim`
(`plan_only` declares quota first), `social_search`, `social_profile`,
`social_posts`, `social_post`, `social_comments`, `social_transcript`,
`people_search`, `people_enrich`, `web_search`, `web_fetch`,
`crypto_snapshot`, `verify_get_result`, `verify_list_investigations`,
`verify_watchlists`. REST under `/api/hub/verify/*` uses the same service
and counters. Claim verdicts list supporting evidence, confidence factors
and what remains unverified; social data alone is never presented as
conclusive proof. DeFi data is timestamped and not investment advice.

## Visual results and operations console (owner 6.164)

Results are visual evidence cards, never text-only rows: server
normalization extracts per-item cover/avatar, author/handle, source link,
publish time, duration and metrics (views, likes, comments, shares,
followers, TVL, price) into `verify_results.normalized`, while the raw
provider payload stays stored for audit. The page renders metric chips,
log-scale engagement charts, thumbnail strips and a detail overlay with
every item; investigations render a confidence gauge with its factors.
The operations console makes every free tool runnable inside the Hub —
searchable tool picker, per-tool input form (query, handle, URL, URL list
or JSON for DeFi), run, and an immediate visual result card — the same
operations as the Monid site, under the same quota counters.

## Deploy

Hub only (migration 063 runs on boot). After deploy the owner enters the
Monid key in the page and presses the live catalog check; until then the
page, counters, catalog and plans work and runs fail closed with a clear
key-missing message and no quota consumed.
