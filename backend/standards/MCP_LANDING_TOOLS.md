# MCP Landing Tools
Version: 1.0 · Spec §22, §26

Endpoint: `POST {hub}/mcp` with `Authorization: Bearer <token>` or `POST {hub}/mcp/<token>`.
Tokens are scoped; the default AI identity can draft, analyse and read finance but cannot publish.

Campaign: create_landing_page, get_landing_page, list_landing_pages, search_landing_pages,
update_landing_page (batch operations + expected_version), duplicate_landing_page, preview_landing_page,
validate_landing_page, submit_quality_review, publish_landing_page, schedule_landing_page,
unpublish_landing_page, archive_landing_page, restore_landing_page, rollback_landing_page,
get_landing_page_revisions.
Content & design: list_landing_components, get_component_schema, add/update/reorder/remove_landing_section,
update_landing_design, update_campaign_strategy, update_landing_seo, update_social_sharing_metadata,
upload_campaign_media, list_campaign_media.
Hub: get_landing_hub, update_landing_hub, manage_campaign_categories, set_featured_campaign,
update_campaign_visibility, reorder_featured_campaigns.
Knowledge & standards: get_marketing_knowledge, propose_knowledge_entry, get_landing_standards.
Resources: `nx://standards/<NAME>`, `nx://knowledge/approved`. Prompts: create_landing_campaign,
improve_landing_page.

Coming with their milestones: analytics & leads tools (M3–M7), A/B tools (Phase 2), forms, tracking,
affiliate, referral, payment, commission and notification tools (Spec §56).

Conventions: errors return `{error, code, details}` with `isError: true`; `version_conflict` means
re-read and retry; `quality_gate_blocked` lists the blocking issues; lists paginate with
`offset`/`next_offset`; create calls accept `idempotency_key`. All writes are audited with the token's
identity.
