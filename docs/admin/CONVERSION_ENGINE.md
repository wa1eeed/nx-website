# Conversion engine (Spec §19, §45)

Events are kept separate on purpose, and none of them implies the next:

| Event | Meaning | Recorded by |
|---|---|---|
| `cta_click` | A button was clicked | beacon |
| `whatsapp_click` | WhatsApp opened, with an `NX-WA-…` reference | `/t/wa` |
| `form_start` | First interaction with a form | beacon |
| `form_submit` | Valid submission, which creates or joins a lead | form endpoint |
| qualified | A sales decision on the lead | admin |
| customer / opportunity | Lead converted | admin |
| successful referral | Confirmed payment only | finance |

Each landing page declares its primary and secondary conversion goals (`conversion` in the page document). CTAs carry `data-lp-goal`, so clicks are reported per goal. On form success the page fires `lp:lead`, and the consented pixels send a `Lead` event. Analytics computes rates from these real counts only (§12).
