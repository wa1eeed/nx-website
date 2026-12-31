# Landing Page Components
Version: 1.2 · Spec §08 · Live list: MCP `list_landing_components`, schemas: `get_component_schema`

| Category | Components (variants) |
|---|---|
| Attention & hook | announcement_bar (info, offer) · hero (**cinematic**, centered, split, problem, offer, video, showcase) · product_showcase (device, plain, **macbook_scroll**) · **ticker** (marquee, static) · **countdown** (band, card) |
| Persuasion | pain_points (list, cards) · problem_solution (split, stacked) · benefits (grid, rail, numbered) · features (grid, **bento**, list, rail) · outcomes (cards, rail) · before_after (split, **toggle**) · **stories** (rings) · how_it_works (steps, timeline) · screenshots (gallery, single, **macbook_scroll**) · **macbook_scroll** (stack) · demo_video (`preview`) · use_cases (cards, list) · comparison_table · **flow** (stage) · **tabs** (pills, side) |
| Trust (proof from approved knowledge only) | testimonials · logos (strip, **badges**) · case_studies · stats · certifications · integrations · security_compliance · objections · faq (accordion, open) |
| Conversion | **path_picker** (cards) · **qualifier** (quiz) · cta_banner (primary, split, minimal) · pricing · offer (card, band) · whatsapp_cta (band, card) · lead_form (inline, split, multi_step, **journey** — needs Dynamic Forms, M4) · page-level sticky mobile CTA and header CTA |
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
- **Every page carries motion and interaction (owner 6.18).** Default recipe for a campaign:
  hero `cinematic` (with `highlight` and `visual_flow`, a looping motion `video`, or a real image),
  a `ticker` under it, one interactive block that qualifies the visitor (`qualifier` or `tabs`),
  a `countdown` only when a real public date exists, and `features` as `bento`.
- `countdown` is for REAL dates only (regulation, launch, event) and always cites `source_label` +
  `source_url`. It is not a sales deadline; time-limited offers still need the page `expires_at`.
  Opt-in `inline_phrase {before, after}` (owner 6.168) adds one sentence with the remaining time as
  coloured text in parentheses — «ينتهي العرض خلال (19 يوماً و4 ساعات…) بتوقيت الرياض» /
  "The offer ends in (19 days…) Riyadh time" — no date or clock time in the phrase; the
  days/hours/minutes/seconds clock stays, the source date drops, and `done_text` replaces the
  phrase when it ends. Empty `inline_phrase: {}` uses the page-language defaults.
- `qualifier`: 2 to 5 questions, options carry points, outcomes are honest copy with their own CTA
  (the highest `min` reached wins). Never promise eligibility or results; say the result is a guide.
- `visual_flow` / `flow`: text-only diagram (source -> NX core -> destination -> result). The QR is a
  decorative pattern; never show logos or screens that are not real.
- `video.autoplay`: muted, looping motion piece (no speech), plays only while visible. Motion videos
  are rendered from an HTML scene frame by frame (see LANDING_PAGE_DESIGN_SYSTEM) and uploaded to
  media.nx.sa; label sample data as illustrative.
- Grids balance themselves: 4 cards render as one row of 4 (or 2 by 2), never 3 plus an orphan.
- Pricing shows only approved pricing entries. Offers with deadlines require a real `expires_at`.
- Section `style`: background (canvas, surface, ink, brand, muted), align (start, center), spacing
  (sm, md, lg), hide_on (mobile | desktop).
- **Conversion kit (owner 6.70).**
  - Hero `agent`: an AI assistant under the hero visual, an avatar (our own character image, or an
    animated orb when none is given) above a pill that cycles 2 to 8 short events (`tag`, `tone`
    ai/ok/warn/info, `who`, `text`). Events are illustrative scenes from the customer's business,
    never presented as real customer data or results. Never use another company's character art.
  - `path_picker`: right after the hero, 2 or 3 choices ("where are you today?"). Each choice hides the
    sections meant for the other paths (`hide`: section ids) and can fill the page form (`prefill`:
    `{field: value}`). Before a choice, and without JS, everything stays visible. The gate blocks a
    choice that hides a missing section, the hero, the form or the picker itself.
  - `stories`: 2 to 10 short vertical videos (9:16, about 20 to 30 s, one idea each, burned-in captions,
    music without voice is fine) shown as story circles. Each item has a `label` (one or two words), a
    `video` with a `poster`, an optional square `thumb` for the circle, a specific `cta` (usually the form)
    and an optional `prefill`. Demo or sector examples must say so in `note` (e.g. "نماذج توضيحية") and
    in the video itself; never present a demo as a real client.
  - `qualifier` options can `prefill` the form too, so the visitor never types an answer twice.
  - `demo_video.preview`: for videos whose burned-in captions carry the message. Plays muted while on
    screen (nothing loads before), with a "play with sound" button that restarts it with sound.
  - `before_after` `toggle`: one card with a before/after switch; it shows "before", then flips once.
  - `logos` `badges`: round badges (logo, or a monogram when there is none) with the name and an optional
    `note`, moving as a marquee. Same rule as every proof component: approved `customer_logo` entries,
    with permission to show the name.
  - `pricing` (owner 6.71): name one priced service (`service`, from `get_pricing`) and the section shows its
    live packages from /admin → الأسعار والباقات; `custom_cta` is the button of a "by scope" package. Never
    write prices in any other section. Claude proposes prices with `propose_pricing` (a draft for the owner).
  - Lead forms follow the site's contact form: option chips for radio and multi-select fields, a fixed
    `+966` phone prefix, a counter on long text, a busy submit label, and the shared success card with
    buttons to the home page and our work.
  - `offer.price` (owner 6.168): `{current, was, currency, label, note, badge}` with display strings
    as approved (e.g. current "4,900", was "8,750", label "رسوم التأسيس — قبل الضريبة", badge
    "بدون باقة تشغيل شهرية"). The heading stays its own line; the price is a designed block under it
    (current large, was struck through, saving chip derived). Only owner-approved offer prices;
    package pricing still belongs to `pricing`.
  - `lead_form` variant `journey` (owner 6.168, simplified 6.169): the same form, action, core
    fields, validation and success as a fast customer-journey assistant in at most three stations —
    what you need (business type, goal and optional iSales interest on one screen; branches/channels
    never get stations of their own), contact details, then a quick summary and send. Metro progress,
    a light live blueprint (hidden on mobile so it never obstructs sending), a summary with edit
    before sending, and optional `journey.keywords` quick words (`{label, field, value}`) that fill
    existing fields. Without JS the plain form stays submittable; never add qualification steps or
    change the destination for presentation.
- `macbook_scroll` (owner 6.166): a dashboard/product tour of 1 to 6 laptops stacked vertically in
  one section; each lid opens and the laptop grows as the visitor scrolls, with a real product
  screenshot inside the screen frame. Prefer it over several `product_showcase` sections (one
  section slot for the whole tour). Screenshots must be real product screens, cropped of private
  data and error banners; illustrative data is labelled in the caption or text. Without JS or with
  reduced motion each laptop renders open and static. The same frame is the `macbook_scroll`
  variant of `product_showcase` (one screen) and `screenshots` (caption becomes the item title).
- Phase 2 (Spec §28): interactive product showcase, ROI calculator, cost-saving calculator.

## Standing rule: no empty dark bento box (owner, 2026-12-31)

Never use a features/bento pattern that renders a large mostly-empty dark box with the
title at the bottom, on any landing page. The visual area must be filled with real content:
a simulation with rows/fields/checkpoints, or filled equal cards. (Owner: «المربع الغامق
فارغ بشكل ممل... اي landing page ما ياخذ هالنوعية من التصميم في هذا القسم تحديدا».)
