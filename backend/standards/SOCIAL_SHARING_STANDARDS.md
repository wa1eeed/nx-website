# Social Sharing Standards
Version: 1.0 · Spec §16

- Every campaign page sets `social.og_title`, `social.og_description`, `social.image` (1200×630 on
  media.nx.sa, text large enough for WhatsApp/LinkedIn thumbnails) and `social.image_alt`.
- X uses `summary_large_image`; WhatsApp, LinkedIn and Facebook read Open Graph.
- Share copy matches the ad and the page (message match).
- Each channel gets its own tracking link (Tracking Engine, M3): utm_source = x | linkedin | instagram |
  tiktok | snapchat | whatsapp | email | google | outreach; utm_medium = social | paid_social | cpc |
  email | messaging | referral; utm_campaign = the campaign slug. Tracking parameters never change the
  canonical URL or the page HTML.
