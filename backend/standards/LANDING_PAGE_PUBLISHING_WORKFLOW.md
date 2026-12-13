# Landing Page Publishing Workflow
Version: 1.2 (2026-12-13) · Spec §24, §25, §21, §22

The mandatory order of work for any AI client or person creating or changing an NX landing page.
Skipping a step is not allowed; the backend enforces the critical ones.

## 0. The topic comes from the owner
Never choose a campaign topic on your own (owner instruction 6.21). Build a page only for a topic the
owner named, or one from a list agreed with the owner beforehand. Suggestions are welcome, but they
are proposals until the owner picks one.

## 1. Understand before writing
1. Read this file, `MARKETING_PLAYBOOK`, `CAMPAIGN_STRATEGY_STANDARDS`, `COPYWRITING_STANDARDS`,
   `CRO_STANDARDS`, `ART_DIRECTION_STANDARDS`, `SEO_AEO_GEO_STANDARDS`, `SOCIAL_SHARING_STANDARDS`.
2. `get_marketing_knowledge` for the company profile, the product/service, approved pricing, offers,
   integrations, personas and proof (testimonials, statistics, logos, case studies, certifications).
3. Missing essential facts are **open questions** (strategy.open_questions). Never fill gaps with
   invented facts. If a fact is essential to the page, stop and ask; otherwise leave it out.
4. `search_landing_pages` for the product and keyword: no duplicate pages, no keyword cannibalization.

## 2. Strategy first
Write the full campaign strategy (`strategy`, all Spec §09 fields), the SEO strategy (`seo`), the art
direction (`design.art_direction` + `strategy.art_direction_notes`) and a section plan where every
section has a funnel `purpose`. The page is built from this strategy, not from a template.

## 3. Build the draft
- **URL (owner 6.22):** the campaign key is 2 to 5 English keywords from the campaign title or primary
  keyword, lowercase with hyphens, no years or filler words (`zatca-fatoora-integration`). The Arabic
  page uses the key, the English page `<key>-en`. Omit `slug` and the backend derives it; for a
  translation pass `translation_of` and the pair is set for you. The key is the campaign's name in
  tracking (`utm_campaign`) and in partner links, so keep it stable after publishing.
- Every published public page appears on `/landing` automatically; drafts never do.
- `create_landing_page` with the complete document in ONE call (draft). Use `idempotency_key`.
- Edits: `update_landing_page` with `operations[]` and `expected_version`, batching changes.
- Every image: real product or approved asset, registered with `upload_campaign_media`, with alt text.

## 4. Review
1. `preview_landing_page` and look at the page on mobile and desktop, in its language direction.
2. `validate_landing_page`: fix every blocking issue; treat warnings seriously.
3. `submit_quality_review` with an honest 100-point score (see `LANDING_PAGE_QUALITY_CHECKLIST`).
   Any edit invalidates the review; review again after changes.

## 5. Publish (only with authority)
- Publishing needs the `landing.publish` permission and the user's request. Default AI tokens cannot publish.
- Blocking issues always stop publishing. Below 85 needs an explicit `override_reason`, recorded in the audit log.
- `schedule_landing_page` for a future time; real offers need `expires_at` and an `expiry_behavior`.

## 6. Report back
Return: preview URL, live URL (if published), campaign summary (objective, audience, offer, primary
conversion goal), open questions, and suggested tracking links per channel (X, LinkedIn, WhatsApp …).

## Lifecycle reference
draft → (scheduled) → published → expired | archived. Unpublish returns to draft. Rollback restores a
revision's content into the working copy; leads and analytics are attached to the page, never lost.
