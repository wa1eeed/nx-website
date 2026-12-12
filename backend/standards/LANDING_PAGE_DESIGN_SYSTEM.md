# Landing Page Design System
Version: 1.0 · Spec §13, §17 · Source of truth: /assets/css/nx.css (site) + /landing/_a/landing.css

- **Brand:** palette canvas #F6F7F9, surface #FFF, ink #0A1A2F, brand #144272, brand-2 #205295,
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
- **Avoid:** heavy gradients, glassmorphism, generic AI illustrations, decorative noise, rows of identical
  cards, generic stock photos, excessive animation.
