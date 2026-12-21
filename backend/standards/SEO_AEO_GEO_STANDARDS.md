# SEO, AEO and GEO Standards
Version: 1.0 · Spec §14, §15, §55

Enforced by the publish gate (owner 6.148): an indexable page cannot publish without the full strategy below, an answer-first summary, a visible FAQ with at least 3 direct Q&A items, and the social-sharing block. Before an indexable page: primary, secondary, semantic and long-tail keywords, commercial/transactional
intent, related queries, internal links, overlap with existing pages and the page's unique value
(`seo`). Use real data from search tools when available; never invent volumes or difficulty.

Technical (enforced by the renderer): SSR semantic HTML, one H1, dynamic title/description, canonical
without parameters, hreflang for translations, breadcrumbs + BreadcrumbList, Organization, WebPage,
Service/SoftwareApplication/Product (+Offer only from approved prices), FAQPage when an FAQ is visible,
`/landing/sitemap.xml` (published + indexable only, no tracking URLs), noindex for previews, expired and
search-result pages.

Content: answer-first `summary`, clear definitions of the product/service and who it is for,
question-based headings where natural, concise factual answers, consistent NX entity naming,
freshness (update dates are real), internal links to the relevant site pages and blog articles.

Do not: stuff keywords, create near-duplicate pages for keyword variants, mark up content that is not
visible, or claim that any tactic guarantees appearance in AI answers. Crawler policy for search and
retrieval bots is set separately from AI training bots in robots.txt; review the official crawler
documentation before changing it.
