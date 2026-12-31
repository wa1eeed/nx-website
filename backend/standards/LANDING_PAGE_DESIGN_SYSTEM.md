# Landing Page Design System
Version: 2.0 · Spec §13, §17 · Source of truth: /landing/_a/page.css (campaign pages) + /landing/_a/landing.css (shared components, hub)

## Campaign pages have their own visual system (owner decision 6.18, 2026-12-13)
Campaign pages (`/landing/<slug>`) must not look like the site's service pages. They load `page.css`
and not the site stylesheet.
- **Type:** Arabic display Alexandria (600 to 800) with IBM Plex Sans Arabic for text; Latin Sora for
  display with Inter for text; JetBrains Mono for labels, numbers and the countdown.
- **Palette:** deep stage #050B18 for the hero, the conversion stage and dark bands; canvas #F7F9FC;
  electric gradient #2563EB -> #0EA5E9 -> #7C3AED for highlights and primary buttons; success #10B981.
- **Signature moves:** cinematic hero (aurora light, masked grid, gradient-highlighted phrase, glass
  visual with 3D tilt), moving ticker, bento features with a dark lead card, dark lead-form stage with a
  white elevated form, gradient-bordered partner band (hideable per page with
  `affiliate.hide_banner`, owner 6.177), floating glass header that turns solid.
- **Motion (every page):** staggered reveal for below-the-fold blocks, cursor spotlight on cards,
  animated beams and pulses in the flow stage, timeline fill, countdown tick, tab indicator, quiz
  transitions, autoplay motion video while visible. `design.animation = none` and
  `prefers-reduced-motion` switch all of it off; above-the-fold content is never hidden.
- **Motion video recipe:** build the scene as HTML/CSS with one shared timeline (e.g. 13 s), realistic
  UI (real VAT rate, the official riyal symbol, sample data marked as such), render it frame by frame
  at 25 fps with Playwright, encode H.264 MP4 (`-crf 24 -pix_fmt yuv420p -movflags +faststart`,
  1920x1080, under ~1.5 MB), take a poster frame, upload both with the NX Blog connector
  (`get_media_upload_url`), then use `video.autoplay` and list the MP4 in `affiliate.assets`.

## Tokens and rules (all pages)

- **Brand (site and hub):** palette canvas #F6F7F9, surface #FFF, ink #0A1A2F, brand #144272, brand-2 #205295,
  highlight #2C74B3, sky #5BA3DF, gold #B7902E (accent, sparingly). Type: Plus Jakarta Sans (EN),
  Tajawal (AR), JetBrains Mono for labels and numbers. SVG line icons only, no emoji.
- **Page tokens** (`design`): art_direction, color_scheme (light, dark, brand, contrast), accent
  (brand, sky, gold, highlight), typography (standard, editorial, technical), density (compact,
  comfortable, spacious), corners (soft, sharp), navigation (minimal, none), animation (none, subtle).
- **Variety without chaos:** combine art direction, scheme, section backgrounds, variants and order so
  pages do not look alike. Never vary by inventing colours or CSS.
- **Accessibility (WCAG 2.2 AA):** one H1, logical headings, alt text, visible focus, 4.5:1 text contrast
  (guaranteed by the tokens), reduced-motion respected, tap targets ≥ 44px, `lang` + `dir` set.
- **RTL/LTR:** layouts use logical properties; Arabic pages are written natively, not translated word
  for word.
- **Performance:** hero image is the LCP element (`fetchpriority=high`, explicit width/height), other
  images lazy; ~2 KB of JS; no layout shift from late content; WebP/AVIF on media.nx.sa.
- **Avoid:** generic AI illustrations, rows of identical cards, generic stock photos, motion that hides
  content or loops distractingly near text, fake screenshots presented as real products. Gradients and
  glass are allowed only as the system above defines them.

## Standing rule: no empty dark bento box (owner, 2026-12-31)

Never use a features/bento pattern that renders a large mostly-empty dark box with the
title at the bottom, on any landing page. The visual area must be filled with real content:
a simulation with rows/fields/checkpoints, or filled equal cards. (Owner: «المربع الغامق
فارغ بشكل ممل... اي landing page ما ياخذ هالنوعية من التصميم في هذا القسم تحديدا».)
