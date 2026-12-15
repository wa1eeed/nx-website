# Tracking parameter standards (Spec §40)

| Kind | Parameters |
|---|---|
| Campaign | `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `utm_id` |
| Click ids | `gclid`, `fbclid`, `ttclid`, `msclkid`, `twclid`, `click_id`, `sub_id`, `tracking_id` (stored, never shown to marketers) |
| Marketer | `ref` (marketer code). Never put a code in `utm_*`. |
| Custom | Admin allow-list only (`/admin` → tracking settings, or MCP `manage_tracking_parameters`). Keys: lowercase, digits, `_`. |

Rules:

- **Campaign key (owner 6.22).** Every landing campaign has one key, its Arabic slug (the English page
  is `<key>-en`). It is the `utm_campaign` of affiliate links and the default `utm_campaign` of
  tracking links created for a page, so both languages of a campaign report as one campaign.

- Use lowercase values with hyphens: `utm_source=linkedin`, `utm_medium=paid-social`, `utm_campaign=shipping-launch-2026`.
- Suggested `utm_source` / `utm_medium` pairs by channel:

  | Channel | `utm_source` | `utm_medium` |
  |---|---|---|
  | Google Ads | `google` | `cpc` |
  | LinkedIn | `linkedin` | `social` or `paid-social` |
  | X | `x` | `social` |
  | Instagram | `instagram` | `social` |
  | TikTok | `tiktok` | `paid-social` |
  | Snapchat | `snapchat` | `paid-social` |
  | WhatsApp | `whatsapp` | `message` |
  | Email | `email` | `email` |
  | Direct outreach | `outreach` | `direct` |

- Never put personal data (names, emails, phones) in a parameter.
- Pick the destination from the site's sections (landing pages, sectors, solutions, services, home, contact...) in the link dialog, or MCP `list_tracking_destinations`.
- Build links with the URL builder or MCP `build_tracking_url`. Use a short link (`create_tracking_link`) for every ad, post or message, so clicks are counted per channel.
