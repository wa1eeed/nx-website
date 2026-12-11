# Campaign Analytics
Version: 1.0 · Spec §19, §54 · Implementation: Tracking Engine (M3) and Unified Analytics (M7)

Metrics per page: views, unique visitors, sources, UTM, referrers, devices, scroll depth, CTA clicks,
WhatsApp clicks, form starts/submits/abandonment, conversion rate, qualified leads, lead→customer rate,
revenue attribution.

Definitions that must never be mixed: click ≠ lead ≠ qualified lead ≠ opportunity ≠ confirmed payment ≠
commission. A WhatsApp click is an intent signal, not a message or a lead. Browser and server events are
deduplicated by event id. Marketing attribution and affiliate attribution are reported separately and
revenue is never counted twice.

Until M3 ships, the MCP analytics tools are not exposed; do not estimate performance numbers.
