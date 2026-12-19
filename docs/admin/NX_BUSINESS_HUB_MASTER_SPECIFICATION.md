# NX BUSINESS HUB
## Master Project Specification & Implementation Directive

All requirements in this document are specifications for one integrated project, not two separate projects. This document is the unified implementation reference for the project.

### Final Project Vision

Develop a backend and a central management and operations system for the official NX Solutions website under the internal name NX Business Hub. The system is not an independent SaaS product and not merely a landing-page engine; it is the core infrastructure for managing the official website's current and future sections and functions.

The current phase starts with the following modules: Central Administration Dashboard, Landing Page Engine, Campaign Management, Affiliate Marketing Program, Affiliate Portal, Tracking & Attribution Engine, Dynamic Forms, Lead Management, Basic Customer & Opportunity Management, Payment Records, Referral Management, Commission Management, Analytics, Notifications, API & Webhooks, MCP Integration.

Prepare the architecture for adding order management, electronic payments, invoices, subscriptions, contracts, quotations, a customer portal, communication, customer service, and website content management. Do not implement the future modules now, but lay the foundations so they can be added without rebuilding the project or duplicating data or business logic.

### Public Website Structure

Preserve the current official website, the blog, and all their functions. Use `https://www.nx.sa/landing` as the landing-pages hub and `https://www.nx.sa/landing/{slug}` for each published page. Support the domains `landing.nx.sa` and `www.landing.nx.sa` by redirecting them to the primary path in accordance with the specifications. Completely replace the current affiliate-marketing implementation at `https://nx.sa/affiliate` with the new program natively integrated into NX Business Hub, while preserving the same public URL and supporting the registration, sign-in, and affiliate-dashboard paths. Inspect and migrate existing accounts, data, codes, referrals, and entitlements, if any, before removing the old implementation.

### Unified Management

A central backend and unified business logic. The public interfaces, the administration dashboard, the affiliate dashboard, MCP, and the APIs all work with the same services, data, and permissions. Do not create a separate backend for each module without necessity. Reuse the existing administration dashboard, authentication, database, and services where appropriate after inspection.

### Affiliate Marketing Integration

Every approved affiliate receives a unique referral code. All public, published landing pages eligible for affiliate marketing appear automatically in the affiliate dashboard, with a dedicated link for each page carrying the affiliate's code. The default tracking duration is 90 days. When a customer makes confirmed contact during the valid referral period, the customer is recorded as a lead and the referral is fixed to the sales opportunity. A referral is not considered successful until an actual, eligible financial payment has been recorded and approved. Commission is calculated in accordance with the approved rules and the amounts actually collected.

### Specification Preservation & Implementation Instructions

All content-production, design, marketing-output, CRO, Sales Funnels, SEO, AEO, GEO, MCP, performance, security, and quality standards in Part I are mandatory, as are the central-architecture, control-panel, affiliate-marketing, tracking, customer, payment, and commission requirements in Part II, within the specified implementation phases. Do not exclude requirements because of their volume. Consolidate duplication without losing substance. In the event of conflict, this vision and Part II govern architecture, scope, business, affiliate marketing, and payments.

Read the entire document before implementation. Inspect the current project and prepare a Master Implementation Plan and a Requirements Traceability Matrix linking every requirement to an identifier, module, phase, acceptance test, and implementation status. Document decisions, business rules, data, APIs, MCP, and permissions. Implement and test in Staging while preserving the stability of the website and blog. Do not treat Mock Data or cosmetic interfaces as final implementation. Do not use an AI API for functions that can be implemented programmatically. Do not delete data, publish to Production, change DNS, or carry out real financial operations without authorization. Finally, review all items and provide a report covering implementation, tests, constraints, deferrals, settings, and required authorizations.

---

# PART I — NX Campaign Engine
## AI-Powered Landing Pages & Conversion Marketing System

Develop and implement an integrated system for creating, managing, and publishing marketing landing pages within the NX Solutions website, leveraging the same methodology and infrastructure previously adopted in developing the blog and connecting it to MCP.

The project is not merely adding a Landing Pages section to the website; it is building an intelligent marketing and sales engine that can be operated and managed entirely through AI models via MCP, in addition to the manual administration specified in Part II.

## 01 — Required Role and Expertise

Treat the project as an integrated team of leading global experts in the following fields:

- Senior Software Architecture
- AI-Native Product Engineering
- MCP Architecture
- Conversion Rate Optimization (CRO)
- Direct Response Copywriting
- Behavioral Psychology
- Digital Marketing Strategy
- Sales Funnel Engineering
- Growth Marketing
- Premium UI/UX Design
- Landing Page Design
- Technical SEO
- Answer Engine Optimization (AEO)
- Generative Engine Optimization (GEO)
- Marketing Analytics & Attribution

The quality of the system and of the pages it produces must compete with the best practices adopted by major global technology and marketing companies. A conventional implementation or stereotypical designs that look AI-generated are not acceptable.

## 02 — Strategic Objective

Transform the NX Solutions website into a scalable digital marketing and sales asset, so that marketing pages can be launched for any product, service, offer, campaign, or target sector by giving a natural-language instruction to Claude or any AI model connected via MCP.

The system must be able to achieve the following objectives:

- Create professional marketing pages without programming intervention each time.
- Convert visitors into prospective customers and actual deals.
- Receive traffic from advertising campaigns and social media.
- Attract organic traffic from search engines.
- Improve the chances of our products and services appearing in AI platform answers.
- Measure campaign performance and improve it continuously.
- Build a growing library of company-owned digital marketing assets.

The primary success criterion is not merely the beauty of the page, but its ability to achieve measurable commercial results.

## 03 — Study the Current Project Before Implementation

Begin by comprehensively inspecting the current project, including:

- Architecture
- Technology Stack
- Database Schema
- Blog System
- MCP Server
- Authentication & Authorization
- Media Management
- Storage & CDN
- Existing APIs
- Design System
- SEO Infrastructure
- Analytics
- Existing Integrations
- Deployment Architecture
- Existing Documentation

Understand specifically how the blog was built and connected to MCP, and how content is created, published, and managed. Reuse existing components, infrastructure, and services where appropriate, and do not rebuild functionality that already exists. Do not change the current architecture or add new dependencies and technologies without a clear engineering justification. Preserve the stability of the website, the blog, and all current services.

## 04 — URL and Domain Structure

The main page of the landing-page system is at:

https://www.nx.sa/landing

With support for the following domains:

https://landing.nx.sa

https://www.landing.nx.sa

Each marketing page has its own independent URLs, for example:

- https://www.nx.sa/landing/logistics-management-system
- https://www.nx.sa/landing/insurance-broker-platform
- https://www.nx.sa/landing/marketplace-solutions
- https://www.nx.sa/landing/open-banking-solutions

Use the main website path as the primary Canonical address for indexing, and redirect the subdomains to it using a Permanent Redirect while preserving page paths and UTM and referral parameters. There must be a single source of content, with no duplicated copies of pages or databases. Creating, editing, or publishing a new page must not require rebuilding or redeploying the project programmatically.

## 05 — Landing Pages Hub

Design a professional main page that brings together all public, published landing pages, similar in concept to the blog's main page but with an independent marketing identity and experience.

It must include:

- A professional Hero Section.
- A strong main headline.
- A considered introductory and marketing description.
- Pages displayed as professional cards.
- A cover image for each page.
- The page title and its short description.
- Campaign type and classification.
- A suitable CTA for each card.
- Featured Campaigns.
- Categories and filters.
- Search within the pages.
- Page ordering by priority or date.
- Internal links of marketing and organic value.
- Crawlable, indexable Pagination.

When any public landing page is published through MCP, it must appear automatically on the main page. Support creating Unlisted pages that do not appear on the main page but can be reached through their direct links. Separate the settings for a page's visibility on the main page from the settings for allowing it to be indexed by search engines. The main page must not be merely an archive of pages; it must be a strong marketing page in its own right, aimed at discovering the company's products, services, solutions, and commercial offers.

## 06 — Dynamic Landing Page Builder

Do not rely on a fixed, uniform template for all landing pages. Develop a dynamic engine based on Modular Component-Based Architecture so that the AI can build each page from a set of independent marketing and design components and control their properties, ordering, and presentation.

The AI must be able to control:

- Page Structure
- Section Selection
- Section Ordering
- Layout Variants
- Typography
- Color Schemes
- Background Styles
- Visual Hierarchy
- Media Placement
- CTA Placement
- Content Alignment
- Spacing & Density
- Navigation Visibility
- Form Placement
- Responsive Behavior
- Animation & Microinteractions

Use Structured Content Schemas and safe, reusable components. Do not allow unrestricted injection of JavaScript, HTML, or CSS code. The system must balance the AI's creative freedom with maintaining design quality, security, and visual identity. Pages must not all look alike with only the text changed.

## 07 — Landing Page Types

The system must support creating multiple page types, including at least:

- Product Landing Pages
- SaaS Landing Pages
- Service Landing Pages
- Direct Sales Pages
- Promotional Offer Pages
- Lead Generation Pages
- Industry-Specific Landing Pages
- Paid Advertising Landing Pages
- Product Launch Pages
- Demo Booking Pages
- Consultation Booking Pages
- Comparison Pages
- Partnership Pages
- Waitlist Pages
- Event & Webinar Pages
- Limited-Time Campaigns

The AI must choose the strategy, design, and content appropriate to each type, instead of imposing one structure on all pages.

## 08 — Marketing Component Library

Build an integrated library of components that the AI can use when composing pages.

### Attention & Hook Components

- Hero Section
- Announcement Bar
- Powerful Headline
- Supporting Subheadline
- Unique Value Proposition
- Product Showcase
- Video Hero
- Split Hero
- Problem-Oriented Hero
- Offer-Oriented Hero

### Persuasion Components

- Customer Pain Points
- Problem & Solution
- Benefits Grid
- Features Grid
- Business Outcomes
- Before & After
- How It Works
- Product Screenshots
- Product Demonstration
- Industry Use Cases
- Comparison Tables
- Interactive Product Showcase
- ROI Calculator
- Cost Saving Calculator

### Trust Components

- Verified Testimonials
- Customer Logos
- Case Studies
- Verified Statistics
- Social Proof
- Security & Compliance
- Certifications
- Integrations
- Objection Handling
- FAQ

### Conversion Components

- Primary CTA
- Secondary CTA
- Sticky Mobile CTA
- Pricing Cards
- Offer Section
- Lead Capture Form
- Multi-Step Form
- WhatsApp CTA
- Book a Demo
- Request a Quote
- Book a Consultation
- Free Trial
- Final CTA
- Thank You Page

Provide multiple Design Variants for the important components so the AI can choose the presentation suited to the nature of the campaign. Do not use all components on every page. Use only what serves the marketing journey and the commercial objective.

## 09 — Marketing Intelligence Framework

Before creating any page, the AI must prepare an internal Campaign Strategy including:

- Campaign Objective
- Ideal Customer Profile (ICP)
- Buyer Persona
- Target Industry
- Customer Pain Points
- Desired Outcomes
- Customer Awareness Level
- Buying Motivation
- Buying Objections
- Search Intent
- Traffic Source
- Competitive Alternatives
- Unique Selling Proposition
- Value Proposition
- Offer Strategy
- Available Proof & Evidence
- Primary Conversion Goal
- Secondary Conversion Goal
- Recommended Page Structure
- Recommended Copywriting Framework
- Visual Art Direction

This strategy must be the basis on which the page is built.

### Customer Awareness Levels

Take into account the customer's awareness level according to the following stages:

- Unaware
- Problem Aware
- Solution Aware
- Product Aware
- Most Aware

Do not address a customer who does not recognize their problem in the same way as a customer searching for the price of a specific product.

Also take into account the customer's stage within the Sales Funnel:

- TOFU
- MOFU
- BOFU

The marketing message, page length, and CTA type must change according to the customer's stage, purchase intent, and traffic source.

## 10 — World-Class Copywriting Standards

Content production must follow the best global practices in writing sales and direct-marketing pages.

Use the following frameworks as appropriate:

- AIDA — Attention, Interest, Desire, Action
- PAS — Problem, Agitate, Solution
- FAB — Features, Advantages, Benefits
- BAB — Before, After, Bridge
- Jobs to Be Done
- Direct Response Copywriting
- Outcome-Based Selling
- Value Proposition Design
- Storytelling
- Objection Handling
- Customer-Centric Messaging

Do not apply the frameworks mechanically or repeat the same sequence and style on all pages.

### Mandatory Content Rules

- Start with a strong, clear, and specific Hook headline.
- Make the visitor understand what we offer, for whom, and what the value is within the first seconds.
- Focus on the outcomes the customer will obtain, not merely the features.
- Convert technical features into commercial benefits and outcomes.
- Address the customer's real needs.
- Provide convincing reasons to make the decision.
- Clarify the unique value compared with alternatives when reliable information is available.
- Address objections before asking for a decision.
- Use natural, professional commercial language.
- Avoid generic, overused phrases and filler.
- Avoid the stereotypical style common in AI-generated content.
- Take into account the commercial culture and purchasing behavior in the Saudi market.
- Make the content visually Scannable.
- Use smart subheadings and concise paragraphs.
- Determine page length based on the complexity of the offer and the customer's awareness level.
- Maintain consistency between the advertisement and the page content.
- Do not invent customers, testimonials, numbers, statistics, achievements, or partnerships.
- Do not use unverifiable claims.
- Do not use scarcity or urgency unless they are real.

Content that merely explains the service is not acceptable; the content must be carefully crafted so the customer understands its value, wants to obtain it, and takes the next step.

## 11 — High-Converting Sales Funnel Architecture

Treat each page as an integrated sales journey. Depending on the nature of the campaign, the journey may include:

1. Attention
2. Relevance
3. Problem Recognition
4. Interest
5. Desire
6. Value Demonstration
7. Trust Building
8. Objection Handling
9. Decision
10. Conversion

Every section of the page must serve a clear marketing function. Do not add sections merely to fill or lengthen the page. Remove any element that does not serve persuasion, understanding, trust, conversion, or the visitor's informational need. Apply Message Match between the advertisement, the page, the offer, and the CTA. Support different structures for paid campaigns, organic visits, retargeting campaigns, and customers arriving from direct marketing.

## 12 — Conversion Rate Optimization (CRO)

Define a clear Primary Conversion Goal for each page, such as:

- Request a Quote
- Book a Demo
- Book a Consultation
- WhatsApp Inquiry
- Lead Submission
- Free Trial
- Registration
- Subscription
- Purchase

Apply conversion-optimization best practices, including:

- Above-the-Fold Value Proposition.
- Primary CTA Above the Fold.
- Clear Visual Hierarchy.
- Minimal Distractions.
- Low-Friction Forms.
- Strategic CTA Placement.
- Mobile-First Conversion Experience.
- Relevant Trust Signals.
- Objection Reduction.
- Clear Offer Presentation.
- Clear Next Steps.
- Transparent Pricing where appropriate.
- Contextual CTA Copy.
- Sticky Mobile CTA where appropriate.
- Conversion-Focused Thank You Pages.

The CTA must not be merely a generic button such as Contact Us when a more specific and clear call can be used. For example:

- «اطلب عرض سعر لنظام شركتك» ("Request a quote for your company's system")
- «احجز عرضا توضيحيا للمنصة» ("Book a platform demo")
- «اكتشف كيف يمكن أتمتة عمليات شركتك» ("Discover how your company's operations can be automated")
- «ابدأ تجربتك المجانية» ("Start your free trial")
- «ناقش احتياجات مشروعك مع فريقنا» ("Discuss your project needs with our team")

Choose the CTA according to the offer, objective, and audience, not based on a fixed template. Do not assume a guaranteed conversion rate; instead, build the system so conversions can be measured and improved based on actual data.

## 13 — Premium Visual Design & Art Direction

The quality of design and visual presentation must be at the level of the world's best technology companies.

Adopt the following principles:

- Premium Visual Experience
- Conversion-Focused Design
- Editorial Design Quality
- Strong Visual Hierarchy
- Modern Typography
- Strategic White Space
- High-Quality Visual Assets
- Professional Product Presentation
- Visual Storytelling
- Consistent Brand Identity
- Responsive Design
- Mobile-First Experience
- Accessibility
- WCAG 2.2 AA

Use NX Solutions' current official visual identity, including the approved logo, colors, and fonts. Support Arabic RTL and English LTR natively. The AI must define an Art Direction for each campaign before designing it, for example:

- Enterprise Corporate
- Premium SaaS
- Minimalist Technology
- Modern Editorial
- Product-Led Design
- Bold Promotional
- Industry-Specific Professional
- Data-Driven Design
- Cinematic Technology

Do not make all pages use the same backgrounds, layouts, icons, sections, and color gradients. Avoid excessive use of:

- Gradients
- Glassmorphism
- Generic AI Illustrations
- Excessive Animations
- Decorative Elements
- Repetitive Cards
- Generic Stock Photography

Use actual product images, interfaces, and approved company assets where available. Design must serve the marketing message, not the reverse.

## 14 — Advanced SEO Architecture

Apply modern technical and editorial search-engine best practices to the main page and all pages eligible for indexing.

This includes:

- Server-Side Rendering or Pre-Rendering appropriate to the current architecture.
- Crawlable HTML.
- Semantic HTML5.
- Dynamic Meta Titles.
- Dynamic Meta Descriptions.
- Unique H1.
- Semantic Heading Hierarchy.
- SEO-Friendly Slugs.
- Canonical URLs.
- Dynamic XML Sitemap.
- Robots.txt.
- Index / Noindex Controls.
- Internal Linking.
- Breadcrumbs.
- Image Alt Text.
- Open Graph.
- Social Sharing Metadata.
- JSON-LD Structured Data.
- Hreflang where equivalent language versions are available.
- Redirect Management.
- Google Search Console Readiness.
- Core Web Vitals.
- Orphan Pages Prevention.
- Duplicate Content Prevention.
- Keyword Cannibalization Prevention.

Support Structured Data appropriate to the actual content, such as:

- Organization
- WebPage
- CollectionPage
- ItemList
- Service
- SoftwareApplication
- Product
- Offer
- BreadcrumbList
- FAQPage where appropriate

Do not use Schema Markup that does not match the visible content.

### SEO Content Strategy

Before creating an indexable page, define:

- Primary Keyword
- Secondary Keywords
- Semantic Keywords
- Long-Tail Keywords
- Commercial Search Intent
- Transactional Search Intent
- Relevant Search Queries
- Related Topics
- Internal Linking Opportunities
- Existing Content Overlap
- Unique Content Value

Do not use Keyword Stuffing. Do not create multiple similar pages targeting minor keyword variations. Where research tools are available, use real data instead of inventing search volumes or competition indicators. The SEO strategy must fit the page's commercial objective without weakening its ability to convert.

## 15 — AEO & GEO Strategy

Pages must be prepared for discovery, understanding, retrieval, and citation by search engines and AI platforms, such as:

- ChatGPT Search
- Google AI Search
- Gemini
- Perplexity
- Microsoft Copilot
- Claude Web Search

Adopt documented, up-to-date best practices, including:

- Answer-First Content
- Entity-Based SEO
- Semantic Content Architecture
- Clear Product Definitions
- Clear Service Definitions
- Natural Language Questions
- Question-Based Headings
- Concise Direct Answers
- Fact-Based Statements
- Original Insights
- Verifiable Information
- Consistent Brand Entity Information
- Topical Authority
- Structured Information
- Transparent Business Information
- Accurate Product Specifications
- Content Freshness
- Relevant Internal Links

The relationship between NX Solutions, its products and services, and the sectors it targets must be clear and machine-understandable. Support retrieval of important information without requiring complex JavaScript execution. Review the latest official policies for search-engine and AI-platform crawlers. Separate crawl-permission policies for search and retrieval purposes from content-use policies for model-training purposes. Do not rely on unproven GEO and AEO practices, and do not claim that any measure guarantees the company's appearance in AI answers.

## 16 — Social Media & Campaign Sharing

Because landing pages will be a primary destination for the marketing campaigns shared on social media, every page must support:

- Custom Open Graph Title
- Custom Open Graph Description
- Custom Social Sharing Image
- X Card Metadata
- WhatsApp Link Preview
- LinkedIn Link Preview
- Facebook Link Preview
- Campaign Tracking URLs
- UTM Parameters

The AI must be able to customize social-sharing data for each campaign. Provide a mechanism to create independent marketing links by channel, such as:

- X
- LinkedIn
- Instagram
- TikTok
- Snapchat
- WhatsApp
- Email
- Google Ads
- Direct Outreach

Preserve tracking parameters when redirecting links.

## 17 — Performance & Technical Quality

Target good Core Web Vitals:

- LCP ≤ 2.5 seconds
- INP ≤ 200 milliseconds
- CLS ≤ 0.1

At the 75th percentile of actual visits where data is available. Use techniques appropriate to the current architecture, including:

- Responsive Images
- WebP / AVIF
- Image Optimization
- CDN
- Caching
- Font Optimization
- Lazy Loading
- Minimal JavaScript
- Code Splitting
- Database Query Optimization

Reuse the current media-management and storage system. Do not let visual effects or a large number of components negatively affect page load speed. Pages must work efficiently on mobile phones and slow connections.

## 18 — Lead Management & Sales Funnel Tracking

The system must contain a central mechanism for receiving and managing prospective customers arriving from campaigns. Support:

- Dynamic Lead Forms
- Custom Form Fields
- Campaign ID
- Lead Source
- UTM Attribution
- Lead Status
- Lead Qualification
- Duplicate Detection
- Spam Protection
- Notifications
- Webhooks
- CRM Integration
- Conversion Tracking
- Sales Attribution

Study integration with the current customer-management system instead of creating a duplicate CRM. It must be possible to know which campaign brought the customer, which channel they came from, what action they took, the prospective customer's status, whether they became a qualified customer, whether they converted into a deal, and the deal value where available. Apply personal-data protection, privacy, and consent controls in accordance with the regulatory requirements in force in the Kingdom of Saudi Arabia.

## 19 — Campaign Analytics & Attribution

Every page must have independent performance analytics. Support measuring:

- Page Views
- Unique Visitors
- Traffic Sources
- UTM Attribution
- Referrers
- Device Types
- Scroll Depth
- CTA Clicks
- WhatsApp Clicks
- Form Starts
- Form Submissions
- Form Abandonment
- Conversion Rate
- Qualified Leads
- Lead-to-Customer Rate
- Revenue Attribution

Support integration with the following tools as needed and according to the current architecture:

- Google Analytics 4
- Google Tag Manager
- Meta Pixel
- X Pixel
- TikTok Pixel
- Snapchat Pixel
- LinkedIn Insight Tag
- Conversion APIs

Distinguish between a CTA click, an actual conversion, a qualified customer, and a completed deal. Do not treat a click on a WhatsApp button as a deal or a confirmed customer. Apply Event Deduplication when combining browser tracking and server-side tracking. The AI must be able to read campaign results via MCP, compare and analyze them, and propose data-based improvements.

## 20 — A/B Testing & Continuous Optimization

Design the architecture so that it will in future support testing different page elements, including:

- Headlines
- Hooks
- Hero Sections
- CTA Copy
- CTA Placement
- Page Layout
- Pricing Presentation
- Offers
- Lead Forms
- Social Proof Placement
- Page Length

The system must support:

- Control Variant
- Test Variants
- Traffic Allocation
- Conversion Goals
- Experiment Duration
- Statistical Analysis
- Experiment History

Do not declare any version a winner based on early results or an insufficient sample size. Conversion tests must be measurable and reviewable. Not all advanced testing functions need to be implemented in the first phase, but the core architecture must not prevent adding them later.

## 21 — Campaign Lifecycle Management

The system must support the following states:

- Draft
- Scheduled
- Published
- Archived
- Expired

With independent properties to control:

- Public / Unlisted Visibility
- Index / Noindex
- Preview Access
- Featured Campaign
- Campaign Category
- Target Audience
- Campaign Objective
- Conversion Goal
- Publish Date
- Expiration Date
- Revision History
- Version Control
- Rollback
- Campaign Duplication
- Social Sharing Metadata
- Campaign Strategy
- A/B Variants

Provide secure Preview Links to review pages before publishing them. Support retaining page versions and rolling back to a previous version without affecting prospective customers and historical analytics. When an offer ends, update the page status, content, and visibility settings according to the campaign strategy. Do not continue displaying expired offers as if they were active.

## 22 — MCP Integration

Extend the current MCP Server so the AI can manage the landing-page system without direct access to code or the database. Provide the following tools or their equivalents after studying the current architecture.

### Campaign Management

- create_landing_page
- get_landing_page
- list_landing_pages
- search_landing_pages
- update_landing_page
- duplicate_landing_page
- preview_landing_page
- validate_landing_page
- publish_landing_page
- schedule_landing_page
- unpublish_landing_page
- archive_landing_page
- rollback_landing_page
- get_landing_page_revisions

### Content & Design Management

- list_landing_components
- get_component_schema
- add_landing_section
- update_landing_section
- reorder_landing_sections
- remove_landing_section
- update_landing_design
- update_campaign_strategy
- upload_campaign_media
- list_campaign_media
- update_landing_seo
- update_social_sharing_metadata

### Landing Hub Management

- get_landing_hub
- update_landing_hub
- manage_campaign_categories
- set_featured_campaign
- update_campaign_visibility
- reorder_featured_campaigns

### Analytics & Lead Management

- get_campaign_analytics
- compare_campaign_performance
- get_campaign_leads
- get_conversion_funnel
- generate_campaign_tracking_url
- get_traffic_sources
- get_campaign_revenue_attribution

### A/B Testing

- create_ab_test
- get_ab_test_results
- list_ab_tests
- stop_ab_test

Design the tools to be clear and easy for AI models to understand. Apply:

- Structured Input Schemas
- Structured Outputs
- Authentication
- Role-Based Authorization
- Scoped Permissions
- Input Validation
- Rate Limiting
- Idempotency
- Audit Logs
- Error Handling
- Pagination
- Optimistic Concurrency Control where needed

Support applying multiple updates to a page in one batch to reduce the number of MCP calls and context and token consumption. Reuse current authentication and permission mechanisms where appropriate. Separate draft-creation and editing permissions from public-publishing permissions. Every connected AI model must comply with the approved standards regardless of the model or application used.

## 23 — AI Marketing Knowledge Base

The AI must have access to approved information about the company, its products, and its services before creating any campaign. Reuse existing information sources or provide suitable Knowledge Resources including:

- Company Profile
- Brand Guidelines
- Product Information
- Service Information
- Product Features
- Approved Pricing
- Approved Offers
- Supported Integrations
- Target Industries
- Customer Personas
- Approved Marketing Claims
- Verified Testimonials
- Case Studies
- Frequently Asked Questions
- Official Contact Information
- Approved Media Assets

Make this information available to the AI via MCP Resources or suitable retrieval tools. The AI must not invent information about our products, prices, or capabilities when it is unavailable. When essential information is missing, state that it requires confirmation or exclude it from the page.

## 24 — Intelligent Campaign Creation Workflow

In future, it must be possible to give Claude a simple instruction such as:

"Create a marketing campaign targeting shipping and parcel companies in Saudi Arabia to market our logistics system, and prepare a professional landing page for publishing on X, LinkedIn, and WhatsApp."

The AI then executes an integrated Workflow in accordance with the available permissions and tools:

1. Retrieve approved company and product information.
2. Analyze the target audience.
3. Study customer needs and objections.
4. Analyze search intent and competition where research tools are available.
5. Define the campaign strategy.
6. Select the offer and commercial value.
7. Define the conversion goal.
8. Select the appropriate marketing framework.
9. Write the marketing content.
10. Define the Art Direction.
11. Select the page components.
12. Compose the design and structure.
13. Select approved media.
14. Prepare the CTA and conversion forms.
15. Prepare SEO, AEO, and GEO.
16. Prepare Social Sharing Metadata.
17. Generate UTM links.
18. Verify content quality.
19. Verify the page's technical soundness.
20. Create a Preview.
21. Publish the page where the necessary authorization is available.
22. Return the final links.
23. Return a summary of the campaign, its strategy, and its objective.

This process must be completed without modifying code or redeploying the project. Do not restrict the system to Claude only. Make it usable by any compatible, authorized MCP client.

## 25 — Landing Page Quality Gate

Develop a mandatory Quality Assurance Framework before publishing any page. Every page must be evaluated out of 100 points according to the following criteria:

| Criterion | Points |
|---|---:|
| Strength of the offer and commercial value | 15 |
| Strength of the Hook and headlines | 10 |
| Fit for the target audience | 10 |
| Content quality and persuasion | 15 |
| Design and visual presentation | 10 |
| CTA and conversion experience | 15 |
| Trust and objection handling | 10 |
| SEO, AEO, and GEO | 10 |
| Performance and mobile experience | 5 |
| Total | 100 |

Target a score of no less than 85/100 before publishing. The evaluation report must include:

- Overall Quality Score
- Individual Category Scores
- Critical Issues
- Improvement Opportunities
- Recommended Changes
- Validation Results
- Publishing Readiness

Separate the editorial evaluation performed by the AI from the technical checks that can be verified programmatically. Publishing must be blocked when there are fundamental errors such as:

- Broken Links
- Invalid Forms
- Missing Conversion Goal
- Broken CTA
- Unsupported Marketing Claims
- Critical Accessibility Issues
- Security Issues
- Incorrect Canonical Configuration
- Critical Rendering Issues

Do not bypass fundamental errors even if the page receives a high score. The quality score is an internal indicator, not a guarantee of the conversion rate.

## 26 — Permanent AI Instructions & Documentation

This is a fundamental point in the project. The marketing, design, and editorial standards mentioned in this request must not remain confined to this conversation. Convert them into a permanent, structured instruction system within the project.

Create specialized documentation files, such as:

- LANDING_PAGE_ARCHITECTURE.md
- LANDING_PAGE_COMPONENTS.md
- LANDING_PAGE_DESIGN_SYSTEM.md
- MARKETING_PLAYBOOK.md
- CAMPAIGN_STRATEGY_STANDARDS.md
- COPYWRITING_STANDARDS.md
- ART_DIRECTION_STANDARDS.md
- CRO_STANDARDS.md
- SALES_FUNNEL_STANDARDS.md
- SEO_AEO_GEO_STANDARDS.md
- SOCIAL_SHARING_STANDARDS.md
- CAMPAIGN_ANALYTICS.md
- MCP_LANDING_TOOLS.md
- LANDING_PAGE_QUALITY_CHECKLIST.md
- LANDING_PAGE_PUBLISHING_WORKFLOW.md

Update CLAUDE.md to reference these files. Provide suitable MCP Resources and MCP Prompts so that any AI model connected to the system can retrieve the necessary instructions and standards before creating or editing any page. Support versioning and updating the standards in future without changing the entire system. These files must become a permanent marketing, design, and engineering constitution for the project.

## 27 — Security & Architecture Principles

Adhere to the following principles:

- Separation of Concerns
- Single Source of Truth
- Modular Architecture
- Secure by Design
- Privacy by Design
- API-First
- MCP-Compatible
- Maintainability
- Extensibility
- Scalability
- Backward Compatibility
- Observability
- Cost Efficiency

Do not allow the AI unrestricted direct access to the database. Do not allow execution of untrusted code within pages. Apply protection controls for forms, files, media, and publishing tools. Do not make the AI a required element for operating the page when a user visits it. The AI is responsible for content creation, composition, management, and analysis, while the software system handles rendering, publishing, storage, tracking, and conversions. Do not use an AI API inside the website for functions that can be implemented efficiently programmatically. Avoid adding unnecessary operating costs or unnecessary dependence on a specific AI provider.

## 28 — Implementation Roadmap

### Phase 1 — Core Marketing Infrastructure

Begin by implementing:

- Landing Pages Hub
- Dynamic Landing Page Builder
- Core Component Library
- Content & Campaign Database
- Campaign Lifecycle Management
- Preview & Publishing
- MCP Integration
- Marketing Knowledge Resources
- SEO Infrastructure
- Social Sharing
- Lead Capture
- Basic Campaign Analytics
- UTM Tracking
- Quality Gate
- Permanent AI Instructions
- Documentation

This phase also includes the mandatory modules specified in Section 60 of Part II.

### Phase 2 — Advanced Marketing Intelligence

After Phase 1 stabilizes, move on to:

- Advanced Analytics
- CRM Integration
- Advanced Qualified Lead Tracking (basic qualification is in Phase 1)
- Advanced Revenue Attribution
- A/B Testing
- Advanced Interactive Components
- ROI Calculators
- Conversion APIs
- AI-Assisted Campaign Optimization

Do not overcomplicate Phase 1. Design the architecture to be extensible in future, but do not implement unnecessary features at the expense of launch speed and system stability. The system is currently for managing the NX Solutions company website, not a multi-tenant SaaS product. Do not add Multi-Tenancy complexity at this stage.

## 29 — Testing & Acceptance Criteria

Before Phase 1 is considered complete, practically verify the following scenarios:

- Creating a complete page via MCP without modifying code.
- Creating more than one page with different designs and structures.
- Editing content and section ordering via MCP.
- Creating a secure preview.
- Publishing the page and returning its link.
- The public page appearing automatically in the Landing Hub.
- Unlisted pages not appearing on the main page.
- Domains and redirects working correctly.
- UTM Parameters being preserved.
- Canonical, Meta Tags, and Structured Data working.
- The Sitemap updating on publishing or removal.
- Social-sharing data working.
- All CTA buttons working.
- Forms receiving submissions and prospective customers being recorded.
- Conversion and analytics events being recorded.
- Sound rendering on mobile and desktop.
- Sound RTL and LTR.
- Sound permissions and MCP tools.
- The ability to roll back to a previous page version.
- No impact on the current website and blog.
- No Redeployment required when creating or editing a page.

Test the implementation in a Staging environment before moving it to Production.

## 30 — Final Execution Instructions (Part I)

Begin now by studying the current project and understanding its structure and documentation, after also reading Part II. Then:

1. Identify the components and services that can be reused.
2. Identify the gaps and functions that need development.
3. Prepare a professional Architecture Design.
4. Design the appropriate Database Schema.
5. Design the Component System.
6. Define the MCP Tools, Resources, and Prompts.
7. Define the implementation plan and its phases.
8. Implement the unified Phase 1.
9. Test all functions.
10. Address discovered errors and problems.
11. Document the system completely.
12. Provide a final report explaining what was implemented, what was tested, and what requires external configuration or additional authorization.

Do not settle for a theoretical explanation or a proposed plan only; carry out actual implementation within the available environment permissions. Make appropriate engineering decisions independently based on the current architecture and best practices, and document important decisions and their reasons. Review the latest relevant official documentation and standards when making technical and marketing decisions, and do not rely on outdated practices or unreliable assumptions. Do not publish changes to Production, modify DNS settings, or carry out unauthorized external procedures.

The ultimate goal is to build an intelligent marketing and sales system through which NX Solutions can create, launch, manage, and improve world-class marketing pages using AI via MCP, at the lowest possible operating cost and the highest level of quality, security, and scalability.

---
# PART II — NX Business Hub
## Architecture Extension — Affiliate Marketing, Attribution, Lead Management & Business Infrastructure

This part complements Part I on developing the NX Campaign Engine and does not replace it. All engineering, marketing, design, and editorial requirements and standards in Part I must be adopted, in addition to the following requirements, and merged into a single implementation plan before starting to design the architecture and database. In the event of conflict, the most recent requirements govern project scope, administrative and commercial architecture, affiliate marketing, tracking, and payments.

## 31 — Updated Project Vision

After re-examining the project's future vision, the system must not be limited to being a Landing Page Engine or Campaign Management System.

Establish a central infrastructure for managing the official website and the commercial and marketing operations of NX Solutions under the internal name:

**NX Business Hub**

With the NX Campaign Engine as one of the core modules within this system.

Many modules will be added in future, including:

- Customer Management
- Customer Portal
- Orders Management
- Affiliate Management
- Campaign Management
- Lead Management
- Sales Management
- Payment Management
- Billing & Invoicing
- Subscription Management
- Quotations & Proposals
- Contracts Management
- Customer Communication
- Customer Support
- Notifications Center
- Business Analytics
- Website Content Management
- AI & MCP Management

Implementing all these modules now is not required. What is required is establishing a Modular Architecture that allows them to be added later without rebuilding the project, duplicating databases, or creating isolated systems that are difficult to connect.

The current phase focuses on landing pages, marketing campaigns, prospective-customer management, affiliate marketing, tracking, and recording the payments needed to prove referral success. Adopt a Modular Monolith or the architecture appropriate to the current project, and avoid unnecessary complexity such as Microservices at this stage unless there is a real engineering need.

## 32 — Central Administration Dashboard

MCP must not be the only means of managing the system. Provide a professional central administration dashboard that enables management to control all core functions manually, in addition to controlling them through Claude or any AI model connected via MCP. Reuse the current website administration dashboard where appropriate.

The dashboard includes the following sections:

- Overview
- Landing Pages
- Campaigns
- Tracking Links
- Forms
- Leads
- Customers
- Affiliates
- Affiliate Applications
- Referrals
- Commissions
- Payment Records
- Analytics
- Media Library
- Notifications
- Integrations
- Users & Permissions
- Settings
- Audit Logs

The dashboard and MCP must work with the same Backend Services, Business Logic, database, and permissions. Any action performed via MCP must appear immediately in the dashboard, and any administrative edit must be retrievable via MCP in accordance with permissions. Do not create two separate management systems. The system must continue to operate normally even if MCP or AI is not used.

### Landing Page Administration

It must be possible to manage each page through tabs including:

- Content
- Design & Layout
- Components
- Conversion Goals
- CTA Settings
- Forms
- SEO
- Social Sharing
- Tracking
- Affiliate Settings
- Notifications
- Analytics
- Revisions
- Publishing Settings

Provide a practical editor for sections, content, and design properties with Live Preview. Developing a complex Drag & Drop editor is not required in Phase 1, but sufficient administrative capability must be provided to create, edit, and manage pages without resorting to code or mandatory reliance on AI.

## 33 — Existing Affiliate Program Replacement

There is currently an affiliate-marketing program on the website at:

https://nx.sa/affiliate

Inspect the current system completely, including:

- Public Affiliate Page
- Registration Process
- Existing Affiliate Accounts
- Existing Referral Codes
- Database Structure
- Existing Authentication
- Existing Commission Rules
- Existing Referral Records
- Existing Integrations

Cancel the old implementation and replace it with an integrated affiliate-marketing system operating natively within NX Business Hub.

Preserve the current public URL:

https://www.nx.sa/affiliate

But redesign the page and build the registration and program-introduction functions to align with the new system.

Do not delete historical data, affiliate accounts, referrals, or previous entitlements without study and safe migration. If there are already active accounts, referral codes, or links, migrate them and preserve their continuity where possible, and document any conflict or procedure requiring administrative approval.

Prepare a Database Migration, Backup, and Rollback Plan before removing the old implementation. What is required is replacing the old system, not losing the data or rights arising from it.

## 34 — Public Affiliate Program Page

Rebuild the public affiliate-program page as a high-quality marketing page, in accordance with the same CRO, Copywriting, UI/UX, SEO, AEO, and GEO standards approved in Part I.

The page explains:

- The program concept.
- The joining mechanism.
- The mechanism for marketing NX Solutions products and services.
- How to obtain referral links.
- The 90-day tracking duration.
- How referrals are calculated.
- When a referral is considered successful.
- The conditions for commission entitlement and payout.
- The types of products and services available for marketing.
- The benefits of the affiliate dashboard.
- Frequently asked questions.
- The program terms and conditions.
- The privacy policy.
- A clear CTA for registration or sign-in.

Do not include commission rates, payout dates, or financial promises not approved by management. Make commercial information manageable and updatable from the dashboard.

## 35 — Affiliate Registration & Onboarding

Create an integrated registration system for affiliate marketers. Support registration for individuals, companies, and institutions according to program policy.

The data may include:

- Full Name
- Email Address
- Mobile Number
- Account Type
- Company Name where needed
- Country
- Marketing Channels
- Website where available
- Social Media Profiles
- Marketing Experience where needed
- Terms & Conditions Acceptance
- Privacy Policy Acceptance

Do not collect identity or bank-account data mandatorily at initial registration unless there is a real need. Verification and financial-entitlement data can be completed later when needed to pay commissions.

Support:

- Email Verification
- Secure Authentication
- Password Reset
- Account Activation
- Application Review
- Administrative Approval
- Account Suspension
- Account Reactivation
- Terms Version Tracking

Affiliate states are:

- Pending Verification
- Pending Approval
- Active
- Suspended
- Rejected
- Closed

Provide an administrative setting allowing a choice between manual approval and automatic approval of registrations that meet the conditions. Use manual approval as the initial setting until management defines its policy. Reuse the current authentication and user-management system if suitable, separating roles and permissions between administration, affiliates, and future customers.

## 36 — Unique Affiliate Identity & Referral Code

Assign a fixed internal Affiliate ID to every affiliate, in addition to a unique, non-duplicated Affiliate Referral Code.

For example: NX-A1048

The code must be:

- Unique.
- Usable on all landing pages.
- Not tied to a single product.
- Free of personal data.
- Not manipulable in a way that affects referral ownership.
- Usable in short links.
- Capable of future integration with products and registration and payment pages.

Separate the internal Affiliate ID from the public code that is shared. If the code is changed administratively, define the behavior of old codes and preserve published links and previous referrals as far as possible. Do not use the public referral code as a means of authentication or proof of permission.

## 37 — Affiliate Portal

Create a dedicated portal for affiliate marketers, with a professional design responsive to mobile and desktop, supporting Arabic and English.

A path such as the following may be used:

https://www.nx.sa/affiliate/dashboard

And the paths `/affiliate/register` and `/affiliate/login`, or the paths appropriate to the current authentication architecture.

The portal includes the following sections:

### Overview

Displays to the affiliate:

- Affiliate Code
- Total Clicks
- Unique Visitors
- Active Referrals
- Interested Leads
- Successful Referrals
- Conversion Rate
- Pending Commissions
- Approved Commissions
- Payable Commissions
- Paid Commissions
- Reversed Commissions

### Marketing Library

This section is fundamental to the project. All public, published, active landing pages available for affiliate marketing must be displayed automatically.

Each page appears as a card containing:

- Landing Page Title
- Cover Image
- Short Marketing Description
- Product or Service Name
- Category
- Commission Information when approved
- Campaign Status
- Campaign Expiration Date where available
- Preview Landing Page
- Personalized Affiliate Link
- Copy Link
- Share Link
- Marketing Assets where available
- Performance Statistics for this Page

When any new Landing Page is created and published via MCP, it must appear automatically in the marketing library of all eligible affiliates. A dedicated link for each affiliate must be generated automatically using their code.

Example:

- https://www.nx.sa/landing/logistics-management-system?ref=NX-A1048
- https://www.nx.sa/landing/insurance-broker-platform?ref=NX-A1048
- https://www.nx.sa/landing/marketplace-solutions?ref=NX-A1048

Do not create duplicate copies of landing pages for each affiliate. All affiliates promote the same original page, while the Tracking Engine determines the affiliate's identity and the referral source.

### Referrals

Displays the referrals linked to the affiliate, their statuses and dates, and the products or services of interest. Do not disclose customers' personal data, contact methods, or sensitive commercial details to the affiliate without a legitimate need and approved permission. Use referral identifiers and limited or partially masked data according to the approved policy.

### Commissions

Displays:

- Commission Reference
- Referral Reference
- Product or Service
- Commission Type
- Commission Amount
- Commission Status
- Calculation Date
- Approval Date
- Expected Payout Date where available
- Paid Date
- Reversal or Adjustment Reason where present

### Analytics

Displays only the affiliate's own performance, including:

- Clicks by Landing Page
- Leads by Landing Page
- Successful Referrals
- Conversion Rates
- Traffic Sources where available
- Commission Performance
- Date Range Filters

### Account Settings

Includes managing the account, profile, marketing channels, notifications, and entitlement data where needed. Do not develop an automatic electronic payout mechanism in the current phase, but prepare the architecture to add it in future.

## 38 — Landing Page Affiliate Eligibility

All public, marketing-eligible landing pages must be available to affiliates by default.

With independent settings for each page and campaign, including:

- Affiliate Enabled / Disabled
- Eligible Affiliates
- Affiliate Groups
- Commission Rule
- Campaign Eligibility Period
- Affiliate Visibility
- Marketing Assets
- Custom Affiliate Terms

Management can stop affiliate marketing for a specific page without unpublishing the public page. In future, exclusive campaigns can be assigned to specific affiliates or groups. Unpublished, expired, archived, and unauthorized-for-marketing pages must be excluded from the affiliate library automatically. Disabling marketing for a page does not delete historical referrals or commissions due for it.

Separate the following:

- Landing Page
- Campaign
- Product / Service
- Affiliate Program
- Commission Rule

So that one page can be used in several campaigns, and several pages can be run to market one product.

## 39 — Advanced Tracking Engine

Build a central, independent tracking engine that can be used now with landing pages and in future with all sections of the NX website and its products and services.

Support the standard tracking parameters:

- utm_source
- utm_medium
- utm_campaign
- utm_content
- utm_term
- utm_id

And support additional referral and tracking parameters:

- ref
- affiliate_id where needed for integration
- sub_id
- click_id
- tracking_id
- gclid
- fbclid
- ttclid
- msclkid
- twclid

Support Custom Tracking Parameters definable from the dashboard and MCP using a clear Allowlist. Provide a Tracking URL Builder in the dashboard, in addition to MCP tools to create separate tracking links by:

- Landing Page
- Campaign
- Affiliate
- Traffic Source
- Marketing Channel
- Advertisement
- Social Media Post
- Marketing Content

Separate Marketing Attribution from Affiliate Attribution. A customer may arrive through a particular marketing channel while simultaneously being linked to an affiliate marketer. Do not allow untrusted URL parameters to determine commission entitlement or modify any financial record directly. Verify the validity of codes and parameters and the status of the affiliate and campaign in the Backend. Do not store sensitive personal data in tracking links.

## 40 — Branded Short Links

Provide a short-link system belonging to the company domain.

For example: https://nx.sa/go/A7K92

A link may be associated with:

- Landing Page
- Campaign
- Affiliate
- UTM Parameters
- Custom Tracking Parameters
- Destination URL

The affiliate must be able to create or copy their own short link for each page they are permitted to market. The system administrator or Claude via MCP must be able to create short links for ordinary marketing campaigns.

Support:

- Unique Link Codes
- Click Tracking
- Destination Management
- Link Status
- Expiration Date
- Redirect History
- UTM Preservation
- Affiliate Code Preservation
- Analytics

Apply controls to prevent Open Redirect and disallow redirection to unauthorized domains. When a link's destination is changed, preserve the historical visit and conversion data. A visit to the short link and the resulting landing-page visit must not be counted as two independent visits for the same click.

## 41 — 90-Day Affiliate Attribution Window

This is a fundamental business rule in the affiliate-marketing program.

When a customer visits a valid link containing an approved affiliate's code, the referral must be recorded and a 90-day Attribution Window activated. Use 90 days as the default duration, with the possibility of administrative adjustment in future.

The system must support:

- First-Party Visitor Identification
- First-Party Cookies or appropriate authorized means
- Server-Side Attribution
- Session Tracking
- Affiliate Click Tracking
- Attribution Touchpoints
- Attribution Expiration
- Lead Attribution
- Authenticated User Attribution in future

The visitor's association with the affiliate must persist during the tracking period even if they return to the website directly, move to another page, or arrive from a search engine, as long as they can be identified lawfully and by reliable technical means. Do not let the end of a browser session automatically end referral validity.

Do not use Device Fingerprinting or means of circumventing privacy choices and tracking refusal. Observe the privacy policy and personal-data protection requirements in the Kingdom of Saudi Arabia. Do not guarantee that tracking will work when Cookies are deleted, the device is changed, or tracking is refused. Provide reliable attribution-recovery means where a customer identifier or valid referral reference is available, without guessing the visitor's identity.

## 42 — Affiliate Attribution Rules

Adopt the following policy by default:

**First Valid Affiliate Touch — 90 Days**

How it works:

1. When a valid affiliate link is visited for the first time, the referral is recorded.
2. A 90-day period begins from the date this referral is recorded.
3. During this period, visiting another affiliate's link does not automatically replace the first affiliate.
4. Direct or organic visits do not delete the affiliate referral.
5. Repeated clicks do not extend the referral period indefinitely.
6. When 90 days expire without an interested customer being recorded, the referral becomes ineligible.
7. A new period can begin through a new valid referral after the previous period expires.
8. If the customer records a request or confirmed contact during the period, the referral is fixed to the resulting sales opportunity.
9. After the referral is fixed, expiry of the 90-day period does not cause the affiliate to lose their right in this sales opportunity.
10. Fixing the referral to a sales opportunity does not automatically grant the affiliate commission on all the customer's future purchases.

Example:

- Day one: visit to the affiliate link.
- Day seventy: a quote request is recorded.
- Day one hundred and ten: a confirmed financial payment is recorded.

In this case the referral is considered successful even though payment occurred after 90 days, because the customer was acquired and recorded during the valid referral period.

A mere click on a link or CTA must not be considered a confirmed interested customer. Make the Attribution Model policy customizable in future, supporting First Touch, Last Touch, and other rules where needed. Record the version of the policy applied to the referral, so future amendments do not retroactively affect existing rights without a documented administrative procedure. Provide administrative procedures for handling disputed cases, pre-existing customers, duplicate referrals, and ineligible referrals.

## 43 — Referral Lifecycle

Separate the statuses of clicks, referrals, prospective customers, sales opportunities, payments, and commissions. Do not use a single status for all these entities.

### Click & Attribution Status

- Tracked
- Active
- Expired
- Invalid

### Referral Status

- Interested Lead
- Under Review
- Qualified
- In Progress
- Awaiting Payment
- Successful
- Rejected
- Cancelled
- Reversed

### Commission Status

- Pending
- Under Review
- Approved
- Payable
- Paid
- Reversed
- Adjusted

The affiliate must clearly understand the difference between:

- Visiting the link.
- Recording an interested customer.
- Qualifying the customer.
- The existence of a sales opportunity.
- Recording a payment transaction.
- Referral success.
- Commission approval.
- Commission payout.

A referral is not considered successful merely because the customer made contact, requested a quote, signed a contract, or an invoice was issued.

**A referral does not become Successful until an actual, confirmed, eligible financial payment has been recorded in accordance with program rules and linked to the customer, the sales opportunity, and the referral.**

## 44 — Lead & Customer Management Foundation

Build a central Lead Management Module serving all landing pages, campaigns, and referrals.

When a prospective customer is recorded, save:

- Lead ID
- Customer ID where available
- Landing Page ID
- Campaign ID
- Affiliate ID where a referral exists
- Referral ID
- Tracking Link ID
- Visitor / Session Reference
- Contact Details
- Requested Product or Service
- Form Submission
- First Touch Attribution
- Last Touch Attribution
- Affiliate Attribution
- Lead Status
- Assigned Sales Representative
- Created Date
- Activity History

Support:

- Lead Inbox
- Search & Filtering
- Lead Assignment
- Internal Notes
- Lead Qualification
- Status Management
- Duplicate Detection
- Customer Matching
- Opportunity Creation
- Activity Timeline
- Export
- Notifications

It must be possible to convert the prospective customer into a Customer Record and create a linked sales opportunity without losing the referral and tracking history. Separate the customer person or company from the different sales opportunities and orders. There may be one customer interested in more than one product or service. Do not create a huge CRM in Phase 1, but establish the entities and relationships needed to add customer and sales management in future.

## 45 — Dynamic Forms & Conversion Actions

Provide a dynamic Form Builder controllable from the administration dashboard and MCP.

It must support:

- Text
- Email
- Phone
- Number
- Select
- Multi-Select
- Checkbox
- Radio
- Textarea
- Required / Optional Fields
- Field Validation
- Conditional Logic where needed
- Consent Fields
- Success Messages
- Thank You Pages

Each page can use its own form or a shared form. CTA buttons must support the following actions:

- Open Form
- Submit Lead
- Request Quotation
- Request Demo
- Request Callback
- Open WhatsApp
- Open Email
- Book Appointment
- Download Asset
- Redirect to Product
- Start Free Trial
- Redirect to Checkout in future

Interaction events must be recorded and linked to the campaign, page, and referral data.

When a form is submitted successfully:

1. Validate the data.
2. Save the request in the database.
3. Create a Lead or link it to an existing record.
4. Verify Affiliate Attribution.
5. Create or update the referral linked to the sales opportunity.
6. Record a Conversion Event.
7. Send notifications.
8. Show a success message or Thank You Page to the customer.

Do not rely on sending email alone to save requests.

## 46 — WhatsApp & Communication Attribution

Given the importance of WhatsApp in our marketing operations in the Saudi market, support WhatsApp buttons in an advanced manner.

When the WhatsApp CTA is clicked:

- Record a WhatsApp Click Event.
- Link it to the page, campaign, and affiliate where available.
- Generate a unique Reference Code for the interaction.
- Allow adding the reference to the message prepared for the customer.
- Open the conversation using the company's approved number.

Example message:

> «السلام عليكم، أرغب في الاستفسار عن نظام إدارة شركات الشحن والطرود.» ("Hello, I would like to inquire about the shipping and parcel company management system.")
>
> «رقم المرجع: NX-WA-1048» ("Reference number:")

It must be possible to record an interested customer from a WhatsApp conversation manually from the administration dashboard using the Reference Code, linking the customer, referral, and sales opportunity. Do not treat a click on WhatsApp as evidence that an actual message was sent. When the WhatsApp Business Platform becomes available in future, the architecture must be able to receive Incoming Message Webhooks and match conversations to tracking references. Apply the same principle of distinguishing between a click and confirmed contact to call buttons, email, and other channels. Prepare the architecture to add a Communication Center in future, but do not implement a complete messaging system in the current phase.

## 47 — Payment Records & Successful Referral Logic

This module is necessary in Phase 1 to ensure the correctness of referral success and commission entitlement. Building an accounting system or an integrated payment gateway is not currently required. Provide a Payment Records Module that allows management to record customers' actual payments, verify them, and link them to sales opportunities.

The payment record must include:

- Payment ID
- Customer ID
- Opportunity ID
- Lead ID where available
- Referral ID where available
- Product / Service Reference
- Invoice Reference where available
- External Payment Reference
- Payment Amount
- Currency
- Tax Amount where available
- Eligible Net Amount
- Payment Method
- Payment Date
- Payment Status
- Verification Status
- Recorded By
- Verified By
- Internal Notes

Support recording payment methods such as:

- Bank Transfer
- Payment Gateway
- Card Payment
- Other Approved Payment Methods

Payment statuses are separate from referral status, such as:

- Pending
- Confirmed
- Failed
- Partially Refunded
- Refunded
- Reversed

Recording an unconfirmed payment must not lead to referral success or commission entitlement.

When an eligible financial payment is confirmed:

1. Verify the payment status.
2. Verify its link to the customer and the sales opportunity.
3. Verify the existence of a fixed, valid referral.
4. Verify the commission-eligibility rules.
5. Update the referral status to Successful when the conditions are met.
6. Calculate the commission where an approved commission rule exists.
7. Create a Commission Record.
8. Record the operation in the Audit Log.
9. Update the affiliate dashboard.
10. Send the appropriate notifications.

Support Partial Payments, Installments, and Refunds without double-counting commission. Initially, referral success occurs upon confirmation of the first non-zero eligible payment, unless management defines a different minimum in the program rules. Any payment-linked commission must be calculated according to amounts actually paid and the approved rules, not the total value of an unpaid contract. Where no approved commission rule exists, do not invent a financial rate. Show that the referral is successful and that commission calculation requires configuration or review.

## 48 — Future Payment Gateway Integration

Design the Payment Records Module independently of the payment provider.

The architecture must be capable of future integration with:

- Payment Gateways
- Payment Links
- Online Checkout
- Bank Transfers
- Invoicing Systems
- Subscription Billing
- External Accounting Systems

Through API, Webhooks, and Payment Provider Adapters.

Support recording External Transaction IDs, verifying Webhook signatures, and preventing duplicate payment processing. When a payment gateway is added in future, payment confirmation from the trusted source must trigger the same Business Logic used when recording and approving a payment manually. Do not create a different commission-calculation path for each payment method. Do not rely on a Client-Side Redirect or a payment success page as final evidence of receiving the amount.

## 49 — Commission Management Engine

Create a flexible, extensible Commission Engine.

It must support:

- Percentage-Based Commission
- Fixed Amount Commission
- Product-Specific Commission
- Service-Specific Commission
- Campaign-Specific Commission
- Affiliate-Specific Commission
- Commission Eligibility Rules
- Commission Approval
- Commission Reversal
- Commission Adjustments

Prepare the architecture to support in future:

- Qualified Lead Commission
- Recurring Commission
- Subscription Renewal Commission
- Tiered Commission
- Performance Bonuses
- Hybrid Commission Models

But in the current phase, successful referral and sales commission depend on actual confirmed payment, and no commission is granted merely for visiting a link or recording an interested customer.

Management must be able to define:

- Commission Type
- Commission Rate
- Fixed Amount
- Eligible Product / Service
- Applicable Affiliate
- Applicable Campaign
- Effective Date
- Expiration Date
- Minimum Eligible Payment
- Commission Approval Rules
- Commission Holding Period
- Payout Eligibility

Set clear priority rules where more than one commission rule is applicable, and do not allow more than one commission on the same amount without an explicit policy permitting it. Retain a Commission Rule Snapshot when entitlement is fixed, so the historical commission value does not change when rules are amended later. Initially, calculate commissions on the net eligible amount actually paid after excluding value-added tax and refunded amounts, with the possibility of defining clear exceptions according to company policy. Use suitable Decimal or Money Types, and do not use Floating Point in financial calculations. Do not adopt unapproved default commercial commission rates.

## 50 — Affiliate Financial Ledger

Provide a clear financial record of all affiliate commission movements, not merely an editable Balance field.

Support recording:

- Commission Earned
- Commission Approved
- Commission Reversed
- Commission Adjusted
- Commission Paid
- Payout Reference

Every movement must be linked to the referral and payment reference or the administrative procedure that caused it.

Calculate balances from reliable financial records, separating:

- Pending Balance
- Approved Balance
- Payable Balance
- Paid Amount
- Reversed Amount

Do not allow balances to be edited directly without a documented financial movement. Historical financial records must not be deleted when a refund or adjustment occurs; instead, create an appropriate reversing or correcting movement. In the current phase, supporting manual recording of commission payout after approval is sufficient. Do not implement automatic electronic financial transfers, a Wallet System, or money-holding services for affiliates in this phase.

## 51 — Notifications & Communication Rules

Create a central Notifications Engine usable with the system's current and future sections.

It supports:

- Email Notifications
- In-App Notifications
- Notification Templates
- Notification Rules
- Recipient Management
- Delivery Logs
- Retry Mechanism

Recipients can be customized by:

- Landing Page
- Campaign
- Product
- Service
- Assigned Employee
- Event Type

Events include:

- Affiliate Registered
- Affiliate Approved
- Affiliate Rejected
- Lead Created
- Referral Registered
- Referral Qualified
- Payment Confirmed
- Referral Successful
- Commission Created
- Commission Approved
- Commission Paid
- Commission Reversed

The core operation must be saved in the database first, then notification sending processed reliably and independently. Failure to send email must not lead to loss of the request, referral, or payment. Provide the ability to control notifications reaching management, affiliates, and customers. Prepare the system to support additional channels in future, such as WhatsApp, SMS, and Push Notifications, without implementing them all now.

## 52 — Affiliate Fraud Prevention & Security

Apply appropriate security controls to protect the affiliate-marketing program from manipulation.

These include:

- Self-Referral Detection
- Duplicate Lead Detection
- Duplicate Conversion Prevention
- Duplicate Commission Prevention
- Invalid Referral Codes
- Suspicious Click Detection
- Bot Traffic Filtering
- Rate Limiting
- Spam Protection
- Cookie Stuffing Prevention
- Forced Redirect Prevention
- Payment Verification
- Refund Handling
- Suspicious Account Review

Not all clicks are real human visits. Suspicious clicks must be classified and must not be allowed to affect financial entitlements without verification.

The affiliate must not be able to:

- View another affiliate's data.
- View sensitive customer data.
- Change referral status.
- Record a financial payment for the customer.
- Approve their own commission.
- Change their own commission rule.
- Change their balances.
- Seize referrals fixed to another affiliate.

Apply precise permissions at the API and Backend level, not merely by hiding interface elements.

## 53 — Event-Driven Business Architecture

The system must be extensible through unified Domain Events.

Examples:

- landing_page.published
- landing_page.updated
- campaign.activated
- campaign.expired
- tracking_link.clicked
- affiliate.registered
- affiliate.approved
- affiliate.suspended
- referral.attributed
- referral.expired
- lead.created
- lead.qualified
- customer.created
- opportunity.created
- payment.recorded
- payment.confirmed
- payment.refunded
- referral.successful
- commission.created
- commission.approved
- commission.reversed
- commission.paid
- notification.sent

Use the mechanism appropriate to the current architecture to process events reliably.

Support:

- Idempotent Event Handling
- Event IDs
- Retry Policies
- Delivery Logs
- Event Deduplication
- Transactional Outbox where needed
- Webhook Signatures
- Event Versioning

Do not require a Message Broker or costly infrastructure services if reliable processing can be implemented using the current architecture. Adding a payment system, CRM, or external service in future must be possible without rebuilding the referral and commission logic.

## 54 — Unified Analytics & Revenue Attribution

Provide a unified analytics system linking:

Traffic → Landing Page → Campaign → Affiliate → Lead → Customer → Opportunity → Payment → Commission

It must be possible to know:

- The number of visits per page.
- The number of visits per campaign.
- The number of visits per affiliate.
- The number of interested customers.
- The number of qualified customers.
- The number of successful referrals.
- Amounts actually paid.
- Revenue attributed to each campaign.
- Revenue attributed to each affiliate.
- Commissions due.
- Commissions paid out.
- Refunded amounts.
- Conversion rate.
- Revenue per Lead.
- Revenue per Visitor.
- Affiliate Acquisition Cost.
- Campaign ROI where cost data is available.

All indicators must be filterable by time period, product, service, campaign, page, affiliate, and visit source. The same revenue must not be counted twice because of its simultaneous association with the campaign and the affiliate. Present each attribution model independently and clearly. Separate contracted revenue from amounts actually collected.

## 55 — Affiliate SEO & Tracking URL Handling

Tracking links and affiliate links must not cause Duplicate Content or Keyword Cannibalization problems or inflate the number of indexed links.

For example:

https://www.nx.sa/landing/logistics-management-system

Is the primary Canonical URL.

Whereas:

https://www.nx.sa/landing/logistics-management-system?ref=NX-A1048

Is a tracking link for the same page, not an independent page in terms of content and indexing.

Apply:

- Canonical URL without tracking parameters.
- Do not include referral links in the XML Sitemap.
- Preserve UTM and Affiliate Parameters during redirects.
- Do not create duplicate pages for each affiliate.
- Do not index affiliate-dashboard pages or internal data.
- Do not allow search engines to access private data.
- Preserve page speed when executing tracking.

The tracking engine and URL parameters must not negatively affect core content, Social Sharing Metadata, or CDN performance. Ensure that one visitor's private tracking data is not leaked to another visitor because of caching.

## 56 — Extended MCP Integration

In addition to all MCP tools mentioned in Part I, extend administrative capabilities to include the new modules.

Provide the following tools or their equivalents according to the final architecture.

### Forms Management

- create_form
- get_form
- update_form
- list_forms
- attach_form_to_landing_page
- update_conversion_action

### Tracking Management

- create_tracking_link
- create_short_link
- list_tracking_links
- update_tracking_link
- get_tracking_analytics
- manage_tracking_parameters
- get_attribution_report

### Affiliate Management

- list_affiliates
- get_affiliate
- list_affiliate_applications
- approve_affiliate
- suspend_affiliate
- get_affiliate_analytics
- generate_affiliate_link
- list_affiliate_campaigns
- update_landing_affiliate_settings

### Referrals & Leads

- list_referrals
- get_referral
- list_leads
- get_lead
- update_lead_status
- assign_lead
- add_lead_note
- create_manual_lead
- match_referral_reference
- get_customer_opportunities

### Payments & Commissions

- list_payment_records
- get_payment_record
- create_payment_record_draft
- get_referral_payment_history
- list_commissions
- get_commission
- get_affiliate_financial_summary
- list_commission_rules
- preview_commission_calculation

### Notifications

- list_notification_rules
- update_notification_rule
- update_notification_template
- get_notification_delivery_logs

The AI must not be able to confirm financial payments, approve commissions, pay out amounts, or adjust balances without explicit financial permissions and approved verification procedures. Use Read-Only Access to financial data as the safe default setting, with the ability to create drafts for operations requiring human review. Separate marketing-management permissions from financial permissions. Every sensitive financial procedure must be reviewable and auditable, with the responsible user identifiable.

## 57 — Unified Data Architecture

Design the database so it serves the current project and allows future modules to be added without duplicating data.

Study the following entities and their relationships:

### Core

- Users
- Roles
- Permissions
- Customers
- Customer Contacts
- Products
- Services

### Marketing

- Landing Pages
- Page Revisions
- Campaigns
- Campaign Products
- Tracking Links
- Tracking Parameters
- Media Assets

### Tracking

- Visitors
- Sessions
- Tracking Events
- Attribution Touchpoints
- Affiliate Clicks
- Attribution Records

### Sales

- Forms
- Form Submissions
- Leads
- Opportunities
- Lead Activities
- Conversion Events

### Affiliate

- Affiliate Profiles
- Affiliate Applications
- Affiliate Codes
- Affiliate Campaign Eligibility
- Referrals
- Commission Rules
- Commission Records
- Commission Ledger
- Payout Records

### Payments

- Payment Records
- Payment Allocations
- Payment References
- Refund Records

### Infrastructure

- Notification Rules
- Notification Templates
- Notification Deliveries
- Domain Events
- Webhook Deliveries
- Integration Settings
- Audit Logs

This is a proposed list of Logical Entities, not an instruction to create an independent table for each item. Reuse current entities and avoid duplicating product, customer, and user data between modules. Relationships between customers, sales opportunities, payments, referrals, and commissions must be clear and auditable. Apply Foreign Keys, Indexes, Unique Constraints, and Database Transactions wherever necessary. The architecture must prevent duplicate referrals and commissions resulting from reprocessing the same financial event.

## 58 — Future Customer Portal Readiness

A customer portal will be added in future through which customers can manage their commercial relationship with NX Solutions.

It may include:

- Customer Profile
- Orders & Order History
- Purchased Products
- Active Services
- Subscriptions
- Quotations
- Contracts
- Invoices
- Payment History
- Payment Links
- Outstanding Payments
- Support Tickets
- Communication History
- Project Updates
- Documents
- Notifications

Do not implement a complete Customer Portal now. But design Customer Identity, Customer Records, Payment Records, and Access Control in a way that allows these functions to be added without radical migration or duplicate accounts. A customer who arrived from a Landing Page must be convertible in future into a customer account inside the customer portal while preserving their commercial history and associated referrals.

## 59 — Permanent Documentation

Update the previous documentation files and add the following documents, or organize them according to a suitable Documentation Structure:

- NX_BUSINESS_HUB_ARCHITECTURE.md
- BUSINESS_MODULES_ROADMAP.md
- ADMIN_PORTAL_ARCHITECTURE.md
- AFFILIATE_PROGRAM_ARCHITECTURE.md
- AFFILIATE_PORTAL.md
- AFFILIATE_ATTRIBUTION_RULES.md
- AFFILIATE_COMMISSION_RULES.md
- AFFILIATE_FINANCIAL_LEDGER.md
- TRACKING_ENGINE.md
- TRACKING_PARAMETER_STANDARDS.md
- LEAD_MANAGEMENT.md
- PAYMENT_RECORDS.md
- CONVERSION_ENGINE.md
- NOTIFICATION_ENGINE.md
- DOMAIN_EVENTS.md
- SECURITY_AND_PERMISSIONS.md
- FUTURE_CUSTOMER_PORTAL.md
- DATA_MIGRATION_PLAN.md
- REQUIREMENTS_TRACEABILITY_MATRIX.md

Update CLAUDE.md to reference the approved instructions and standards. Provide relevant MCP Resources and MCP Prompts so the AI understands the system mechanism and the referral, commission, tracking, and permission rules.

Document all business rules clearly, especially:

- 90-Day Attribution Window.
- First Valid Affiliate Touch.
- Lead Attribution Lock.
- Referral Success Conditions.
- Confirmed Payment Requirements.
- Commission Eligibility.
- Refund & Reversal Rules.
- Duplicate Prevention.
- Financial Approval Permissions.

Do not confine these rules to AI instructions. Core business rules must be enforced programmatically within Backend Business Logic, so that neither MCP nor the dashboard can bypass them without an authorized procedure.

## 60 — Updated Implementation Scope

### Phase 1 — Business & Marketing Foundation

Implement in the current phase the core requirements in Part I, in addition to:

- Central Administration Dashboard
- Affiliate Registration & Onboarding
- Affiliate Authentication & Permissions
- Affiliate Portal
- Dynamic Marketing Library
- Personalized Affiliate Links
- Branded Short Links
- Central Tracking Engine
- 90-Day Attribution
- Referral Lifecycle Management
- Dynamic Forms
- Lead Management
- Basic Customer & Opportunity Records
- Manual Payment Recording
- Payment Confirmation Workflow
- Successful Referral Logic
- Commission Management
- Affiliate Financial Ledger
- Manual Commission Payout Recording
- Email & In-App Notifications
- Basic Unified Analytics
- API & Webhook Foundation
- MCP Integration
- Security & Audit Logs
- Existing Affiliate System Migration
- Documentation

### Future Phases

Prepare the architecture to add:

- Orders Management
- Customer Portal
- Online Checkout
- Payment Gateway Integration
- Automated Affiliate Payouts
- Advanced CRM
- Billing & Invoicing
- Subscription Management
- Quotations & Contracts
- WhatsApp Business Integration
- Customer Communication Center
- Customer Support
- Website Content Management
- Advanced Revenue Attribution
- Advanced A/B Testing
- AI-Assisted Sales Operations

Do not implement all future-phase functions now. What is required is building a professional, extensible foundation, not inflating the initial project scope.

## 61 — Mandatory End-to-End Acceptance Tests

Before Phase 1 is considered complete, practically test the following scenarios.

### Affiliate Registration

- Registering a new affiliate.
- Verifying registration data.
- Approving the account.
- Creating a unique referral code.
- Signing in to the affiliate dashboard.
- No access to other affiliates' data.

### Landing Page Integration

- Creating a new Landing Page via MCP.
- Publishing the page.
- It appearing automatically in the eligible affiliates' library.
- Creating a link carrying each affiliate's code.
- No duplicate copies of the page being created.
- Expired or ineligible pages being removed from the library.

### Attribution

- Visiting a valid affiliate link.
- Recording the referral and starting the 90-day period.
- The customer returning directly.
- Preserving the referral when moving between pages.
- Visiting another affiliate's link during the period.
- Applying First Valid Affiliate Touch.
- Referral validity expiring after 90 days without a customer being recorded.
- Recording a customer during the referral period and fixing attribution.
- Not losing attribution when payment occurs after the 90 days expire.
- Correct handling of tracking refusal and Cookie deletion.

### Lead Conversion

- Submitting a contact form.
- Saving the customer in the database.
- The customer appearing in the administration dashboard.
- An interested referral appearing in the affiliate dashboard.
- Sending a notification to management.
- Not disclosing unauthorized personal data to the affiliate.
- Not treating WhatsApp clicks as confirmed customers.
- Manually linking a WhatsApp customer via Reference Code.

### Payment & Commission

- Recording an unconfirmed payment without converting the referral to Successful.
- Confirming an eligible payment.
- Updating the referral to Successful.
- Calculating the correct commission.
- Applying the approved commission rule.
- Handling partial payments.
- Handling duplicate payment without duplicating commission.
- Handling partial and full refunds.
- Recording commission approval and payout.
- Reconciling affiliate balances with the financial ledger.

### Integration & Security

- Executing permitted functions via MCP.
- MCP edits being reflected in the administration dashboard.
- Preventing unauthorized financial operations.
- Preventing access to other affiliates' data.
- Testing Webhook Deduplication.
- Testing Audit Logs.
- Testing backup, migration, and rollback.
- No impact on the current website and blog.
- Sound SEO and primary links.
- No leakage of visitor data through CDN or Cache.

## 62 — Final Execution Directive

Merge Part I and Part II into a single Master Implementation Plan before starting implementation. Begin by inspecting the current project and existing systems, especially the blog, MCP, and the current affiliate-registration system.

Define:

1. What can be reused.
2. What must be developed.
3. What must be replaced.
4. What must be migrated from the old data.
5. The final architectural structure.
6. Relationships between modules.
7. The database.
8. Referral and commission rules.
9. Permissions.
10. API Contracts.
11. MCP Tools.
12. Implementation phases and tests.

Do not settle for creating cosmetic interfaces or Mock data unconnected to the Backend. All functions required in the current phase must actually work with the database, business logic, permissions, and analytics.

Keep operating costs low, reuse the existing infrastructure, and avoid paid services and unnecessary dependencies. All tracking, referral, form, financial-calculation, payment, and notification operations must be implemented programmatically without needing an AI API. AI is used only for tasks requiring its capabilities, such as campaign creation, content, design, analysis, and optimization.

Implement and test the work within a Staging environment, and do not delete data, publish changes to Production, modify DNS, or carry out real financial operations without authorization.

Provide, at the end of implementation, a report explaining:

- Implemented Features
- Architecture Decisions
- Database Changes
- Existing System Migration
- Admin Portal Capabilities
- Affiliate Portal Capabilities
- MCP Capabilities
- Attribution Rules
- Payment & Commission Workflow
- Test Results
- Security Validation
- Remaining Configuration
- Known Limitations
- Future Module Readiness

The ultimate goal is to establish NX Business Hub as a central commercial and marketing system owned by NX Solutions, starting with the landing-page engine and affiliate marketing, and becoming in future the core infrastructure for managing the official website, orders, customers, sales, payments, subscriptions, communication, and the company's commercial operations.

---

# End of Master Specification
