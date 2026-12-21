# Social Sharing Standards
Version: 1.0 · Spec §16

- Every campaign page sets `social.og_title`, `social.og_description`, `social.image` (exactly 1200×630
  JPG/PNG on the R2 media bucket, registered in the media library so dimensions are verified,
  text large enough for WhatsApp/LinkedIn thumbnails, ideally under 300 KB) and `social.image_alt`.
  Enforced by the publish gate (owner 6.148): a hub card cover alone is not a share image,
  WebP/AVIF/SVG share images are rejected, and rendered og/twitter tags are checked.
- X uses `summary_large_image`; WhatsApp, LinkedIn and Facebook read Open Graph.
- Tracked `/go/` short links answer social preview crawlers with the destination page's OG tags
  and clean canonical; humans keep the attributed redirect.
- Share copy matches the ad and the page (message match).
- Each channel gets its own tracking link (Tracking Engine, M3): utm_source = x | linkedin | instagram |
  tiktok | snapchat | whatsapp | email | google | outreach; utm_medium = social | paid_social | cpc |
  email | messaging | referral; utm_campaign = the campaign slug. Tracking parameters never change the
  canonical URL or the page HTML.
