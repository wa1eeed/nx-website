# Landing page documents kept in the repository

Draft page documents that live in code until the owner approves creating them
in the Hub (landing_pages). Nothing here is published by existing in this
folder: publishing still goes through the Hub quality gate.

## iSales White Label (draft, owner 2027-01-01)

- `isales-white-label.ar.json` — Arabic document, intended slug
  `isales-white-label`.
- `isales-white-label.en.json` — English document, intended slug
  `isales-white-label-en`.
- Naming (owner approved 2027-01-01, corrected same day): service name /
  offer-card title is «نظام المبيعات والتسويق الآلي» / "Automated Sales &
  Marketing System" — the system is automated sales and marketing; targeting
  and campaign launch stay as a description of what it does inside the page,
  not the title
  (set as `service_name` when the pages are created in the Hub; it is a page
  column, not a document field, and it feeds the offers card, schema
  `serviceType` and the llms entry). Hero headline: «منصة تحمل علامتك
  التجارية، على دومينك الخاص» / "A platform under your brand, on your own
  domain". The owner then removed the «وNX تشغّلها خلف الستار» / "run by NX
  behind the scenes" tail everywhere (White Label buyers already know), and
  approved publishing the same day. The earlier
  «منصة بيع باسمك» phrasing is retired everywhere in the documents, summary (llms source), SEO/social/card
  fields and alt text, in the same batch.
- Concept: one customer journey (discover, draft, send, open, click, reply,
  deal). Hero variant `isales` renders the command-center simulation in a
  frame with floating live cards and the journey line; each stage is an
  `isales_journey` section with its own screen simulation and motion
  (`components/isales.js`, styles in `assets/page.css`, behaviour in
  `assets/landing.js`).
- No displayed prices: the conversion is a request-pricing form
  (`site-request`), priced after knowing the business size and scope.
- All features are named, including A/B testing and WhatsApp, which activate
  before final launch (owner decision).
- Simulations are labelled illustrative with sample data, except two real
  screenshots taken read-only from isales.nx.sa (owner 2027-01-01), served
  from `assets/isales-funnel.jpg` (campaign message funnel, tracking section)
  and `assets/isales-insights.jpg` (30-day activity, revenue section) via the
  `/_a/:file` whitelist. Both are cropped to aggregated numbers only: no
  company name or email appears, verified visually before mounting. Targeting,
  messages and inbox screens expose real names/emails and must never be used;
  the command center shows 0 SAR / 0%, so the hero stays a labelled
  simulation. Captions state which part is real; alt text is descriptive in
  both languages, and the answer-first summary (the llms.txt source) mentions
  the two real screenshots, keeping docs, llms and SEO/AEO/GEO in one batch.
- SEO/AEO/GEO fields are filled in the documents (title, description,
  keywords, related queries, internal links, schema type, answer-first
  summary, FAQ). The system generates canonical, hreflang, Open Graph,
  JSON-LD, sitemap and `/landing/llms.txt` entries from the published
  document, so llms files update in the same publish batch automatically.
- Hero colour (owner approved 2027-01-01): breaks the usual NX navy with a
  warm ivory background, deep NX navy text (13.7:1), one coral/amber accent,
  and the command-center screen staying dark inside its frame. Header, menu
  and footer are the unified ones, untouched. Share image and card cover
  (1200x630, ar/en) follow the same spirit: light ivory background unlike the
  dark unified internal-page share images, tilted browser frame on the
  client's own domain, funnel bars with a coral touch, original NX logo in
  its colours on light. Images live in the media library (R2) so the
  quality gate sees them registered; `social.image` and `card.cover` carry
  those URLs.

## Automated Personal Website (owner approved publishing 2027-01-01)

- `personal-website.ar.json` — Arabic document, slug `personal-website`.
- `personal-website.en.json` — English document, slug `personal-website-en`.
- Second of the three white-label products, built and published the same way
  as iSales (owner: «يس و نفس الوضع»). Service name / offer-card title
  «الموقع الشخصي المؤتمت» / "Automated Personal Website", set as
  `service_name` at Hub creation. Hero «حضورك الشخصي يعمل عنك، على دومينك
  الخاص» / "Your personal presence works for you, on your own domain".
  No prices: request-pricing form (`site-request` / `site-request-en`),
  priced after knowing the scope. No «خلف الستار» phrasing anywhere.
- Concept: hero variant `personal` renders the personal site itself in an
  editorial frame with floating live cards (article published, post awaiting
  approval, partnership opportunity) and the presence line; each feature is
  a `personal_journey` section with its own screen simulation and motion
  (`components/personal.js`, styles in `assets/page.css`): site on the owner
  domain, articles in the owner name, social publishing behind an approval
  gate, agent answering from approved knowledge only, classified
  requests/opportunities, analytics, tracked links, MCP readability.
  Simulations are labelled illustrative with sample data; no real personal
  data or screenshot of a real person is shown.
- Colour direction is a third one, distinct from iSales ivory/coral and the
  usual NX navy: deep emerald hero (#06231B), mint text (contrast above
  10:1), one gold accent. Unified header/menu/footer untouched. Share image
  and card cover 1200x630 ar/en follow the same emerald editorial spirit,
  unlike the dark unified internal-page images and unlike iSales; original
  NX logo composited, never redrawn. Images live in the media library (R2);
  `social.image` and `card.cover` carry those URLs.
- SEO/AEO/GEO fields are filled in the documents; the system generates
  canonical, hreflang, Open Graph, JSON-LD, sitemap and `/landing/llms.txt`
  entries from the published document and its answer-first summary, so llms
  updates in the same publish batch. Regression: `personal-landing` 4/4.

## Orbit White Label (owner approved publishing 2027-01-01)

- `orbit-white-label.ar.json` — Arabic document, slug `orbit-white-label`.
- `orbit-white-label.en.json` — English document, slug `orbit-white-label-en`.
- Third white-label product, same treatment as iSales and the Automated
  Personal Website. Owner positioning (2027-01-01): Orbit is for companies
  and commercial activities generally; it is a comprehensive control system
  with the website built in, for automating the website and social
  channels, increasing reach and customer acquisition, and spreading in
  search engines and AI search engines. It must never read as an ERP or a
  general company-resources system (no accounting/inventory/HR implication
  in title, hero or summary). Service name / offer-card title
  «منصة Orbit لموقع منشأتك وانتشارها» / "Orbit Platform for Your
  Business Website & Growth", set as `service_name` at Hub creation
  (renamed 2027-01-01: owner rejected the previous service name and the
  plum/lime card image as very poor and unprofessional). Hero «موقع منشأتك
  وتواصلها وانتشارها، في لوحة تحكم واحدة». No prices: request-pricing
  form. No «خلف الستار» phrasing.
- Features from orbit.nx.sa and Orbit documentation: built-in website on
  the client domain, content/blog, automated social publishing behind an
  approval gate, Google reputation (reviews, reply drafts, complaint
  analysis), requests/bookings/products by activity, growth analytics,
  SEO/AEO/GEO and llms visibility, tracked links, one control panel.
  Eight `orbit_journey` sections (`components/orbit.js`), labelled
  simulations with sample data.
- Official Orbit colours (owner 2027-01-01): deep institutional navy
  hero, white/blue-grey text above 10:1, official petrol, one restrained
  gold accent, orbit rings — plum/lime removed everywhere including the
  simulations. Distinct from iSales ivory/coral and personal
  emerald/gold. Unified header/menu/footer untouched. Share/card images
  1200x630 ar/en redesigned from scratch in the same official colours:
  business website window on the client domain with KPIs and growth
  chart, original NX logo composited white on dark, media-registered;
  `social.image` and `card.cover` carry those URLs.
- Product separation (owner 2027-01-01): the Automated Personal Website
  page never mentions Orbit; it is a smart automated site for
  entrepreneurs and professionals. Checked live in both languages (zero
  Orbit mentions) and its summary/strategy/audience sharpened to
  entrepreneurs and professionals, republished in the same batch. Orbit is
  the companies/commercial-activities product. Do not mix the two.
- SEO/AEO/GEO fields filled; llms entries generate from the published
  summary in the same batch. Regression: `orbit-landing` 4/4.

- Short form + realistic Orbit screens (owner 2027-01-01): all three
  white-label documents set `visible_fields: [name, phone, email, message]`
  on `lead_form`, so only four fields render (the shared `site-request`
  definition keeps its internal wizard/CRM fields for the site). Orbit
  simulations were rebuilt as realistic feature screens (sample business,
  avatars, pills, timelines, charts) after the owner called the first
  examples plain. Owner correction same day: no side rail/menu in any
  simulation — a rail implies this is the platform's actual shape; the
  examples illustrate the feature only and the screen fills the full frame
  width. iSales and Automated Personal Website simulations were checked:
  neither had a side rail, so only Orbit changed.

- All-features selling grid (owner 2027-01-01): owner asked «هل هذي كل
  مميزات orbit؟!» — the eight journey sections did not cover the full
  23-module Orbit registry. New `orbit_modules` section «كل اللي تحتاجه
  جاهز» after the journey sections shows all 23 modules grouped by selling
  value (sell & receive customers; content, reach and acquisition;
  intelligence, control and measurement), each with icon and the gain for
  the business, plus honest activation limits (plan gating, Google
  Business Profile API approval pending for live reputation connection,
  payment gateway on the business's own keys, verification quotas). FAQ
  and answer-first summary name all 23, so llms/SEO/AEO/GEO update in the
  same publish batch. Guard: exactly 23 module cards in `orbit-landing`.

- Business Hub merge (owner 2027-01-01): Business Hub strengths moved into
  Orbit — short pain opening, «باقة التشغيل الكامل من NX» SAR 4,900 instead
  of 9,800 before VAT until 12 January 2027 with countdown and no monthly
  operating package, record-expiry warnings and tender opportunities with
  two real panel screenshots cropped to hide account email/CR/sidebar
  (media 144/145). Brand «NX Orbit»; page/offer-card name «منصة NX Orbit لموقع منشأتك
  وانتشارها», Orbit alone after first definition; Business Hub ar/en archived with 301 to Orbit, offer card
  and commission continue on Orbit, name retired from live surfaces.
  Summary/SEO/card/affiliate/FAQ updated in the same batch for llms/SEO.
  Package heading (owner wording, 2027-01-01): «نظام ذكي متكامل: موقع رسمي
  مدمج، ومحتوى مؤتمت، ونشر اجتماعي يعمل عنك». Countdown shows the date
  only, no announcement source link (countdown source is optional in code).
