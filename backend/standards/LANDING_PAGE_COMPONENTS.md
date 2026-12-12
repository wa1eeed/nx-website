# Landing Page Components
Version: 1.0 · Spec §08 · Live list: MCP `list_landing_components`, schemas: `get_component_schema`

| Category | Components (variants) |
|---|---|
| Attention & hook | announcement_bar (info, offer) · hero (centered, split, problem, offer, video, showcase) · product_showcase (device, plain) |
| Persuasion | pain_points (list, cards) · problem_solution (split, stacked) · benefits (grid, rail, numbered) · features (grid, list, rail) · outcomes (cards, rail) · before_after · how_it_works (steps, timeline) · screenshots (gallery, single) · demo_video · use_cases (cards, list) · comparison_table |
| Trust (proof from approved knowledge only) | testimonials · logos · case_studies · stats · certifications · integrations · security_compliance · objections · faq (accordion, open) |
| Conversion | cta_banner (primary, split, minimal) · pricing · offer (card, band) · whatsapp_cta (band, card) · lead_form (inline, split, multi_step — needs Dynamic Forms, M4) · page-level sticky mobile CTA and header CTA |
| Content | rich_text (narrow, wide) |

Rules
- Use only the sections that serve the journey; no filler. Every section has a `purpose` (Spec §11).
- The hero is the only H1 and must carry the value proposition and primary CTA above the fold.
- Proof components take items as `{ "source": "<knowledge key>" }`; the text comes from the approved
  entry. A page cannot publish with unapproved or missing proof. One bilingual entry may carry
  per-language fields (`label` + `label_en`, `summary` + `summary_en`, `text` + `text_en`,
  `as_of` + `as_of_en`): the page language field wins when present.
- Hero `split` needs a visual. With no real image, give `visual_steps` (2 to 5 numbered steps, plus an
  optional `visual_title`): they render as a typographic journey card, never a fake screenshot. A
  `split` or `showcase` hero with no visual falls back to the centered layout (no empty column).
- Grids balance themselves: 4 cards render as one row of 4 (or 2 by 2), never 3 plus an orphan.
- Pricing shows only approved pricing entries. Offers with deadlines require a real `expires_at`.
- Section `style`: background (canvas, surface, ink, brand, muted), align (start, center), spacing
  (sm, md, lg), hide_on (mobile | desktop).
- Phase 2 (Spec §28): interactive product showcase, ROI calculator, cost-saving calculator.
