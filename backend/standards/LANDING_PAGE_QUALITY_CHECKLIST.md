# Landing Page Quality Checklist
Version: 1.0 · Spec §25

Editorial score (submit_quality_review), 100 points:
| Category | Max | Ask |
|---|---:|---|
| offer | 15 | Is the offer and business value clear, specific and attractive for this ICP? |
| hook | 10 | Does the headline say what, for whom and why now within seconds? |
| audience | 10 | Does the copy match the persona, awareness level and traffic source? |
| content | 15 | Persuasive, outcome-led, scannable, no clichés, no invented facts? |
| design | 10 | Fits the art direction, clear hierarchy, distinct from other pages, mobile-first? |
| cta | 15 | Specific CTAs, right placement, low friction, clear next step? |
| trust | 10 | Real proof near decisions; objections handled? |
| seo | 10 | Keyword strategy, intent fit, answer-first summary, FAQ, no cannibalization? |
| performance | 5 | Light media, few heavy sections, fast on mobile? |

Target ≥ 85. The score is an internal indicator, not a conversion guarantee.

Programmatic gate (validate_landing_page) — blocking regardless of score: schema errors, missing or
multiple H1/hero, missing primary conversion goal, incomplete strategy, broken CTAs (missing targets,
contacts not approved, links to unpublished pages), lead forms before the Forms module, unsupported
claims (proof not from approved knowledge), urgency without a real expiry, missing SEO title/description
on indexable pages, rendering errors, missing alt text, wrong canonical, oversized HTML.
Blocking since owner 6.148 (guide MUST rules): incomplete SEO strategy fields, missing answer-first
summary, visible FAQ under 3 Q&A, missing/invalid social block (dedicated 1200x630 JPG/PNG share
image registered in the media library, og title/description/alt, summary_large_image), missing hub
card cover/alt/summary on public pages, and rendered canonical/robots/hreflang/JSON-LD/og checks.
Warnings: generic CTA copy, weak strategy depth, title/description length, cannibalization, orphan
indexable pages, share image over 300 KB, dashes, long page without sticky CTA,
length that does not fit awareness.
