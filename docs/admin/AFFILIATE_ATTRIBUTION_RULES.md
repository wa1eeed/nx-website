# Attribution rules (Spec §39–§43, owner-confirmed)

1. **Model:** first valid touch, 90-day window. The policy is versioned in `attribution_policies`. A change creates a new version and never rewrites existing attributions (D-13).
2. **A valid touch** is a navigation (page view, `/go` click or site beacon) carrying an active code for an active marketer, on a page open to that marketer. It must not come from a bot, a suspicious click burst, or a visitor who opted out (GPC or `nx_track=0`). It must not be a self-referral.
3. **First touch wins.**
   - Another marketer's touch inside the window is recorded as `kept_existing` and changes nothing.
   - A repeat from the same marketer never extends the window.
4. **Expiry:** with no lead, the attribution expires at day 90. A later valid touch starts a new window.
5. **Lead lock:** a lead recorded inside the window locks the attribution and creates a `referral`. A locked referral survives the end of the window, so a payment on day 110 still pays the marketer (§42 example, test S61-T9). The lock protects that referral, not the visitor forever: one window after the lock the visitor is free for a new attribution (owner 6.126).
   - **Release:** suspending, closing or rejecting a marketer releases their *unlocked* attributions immediately, so those visitors can be attributed by another marketer instead of being blocked until window end. Locked referrals and earned commissions stand; money already payable after closure is settled by staff creating a withdrawal on the marketer's behalf (reason required, minimum waived for final settlement).
   - A `?ref=` carried on the form address with no prior landing touch attributes like a typed code (rule 6): referral `under_review` until staff confirm.
6. **What cannot attribute:**
   - A code remembered client-side never attributes on its own.
   - A code the customer **types** into the site request form (owner 6.34, 2026-12-13) goes through the same checks as a link: active code, active marketer, not a self-referral, not a bot or opted-out visitor, page eligibility, click-burst guard, and first valid touch. If it creates the visitor's attribution, the lead's referral opens **`under_review`** (reason: typed on the form) and counts only after staff confirm it with the customer. If another marketer already holds the first valid touch, that marketer keeps the referral (`other_affiliate`). The code and the outcome are kept on the lead (`hub_leads.entered_code`, `entered_code_result`).
   - A WhatsApp click is not a lead. Staff link the chat with its `NX-WA-…` reference.
7. **Success** comes only from a confirmed payment. Won or lost opportunities never change it.
8. **Evidence:** `attribution_touchpoints` keeps every touch with its outcome (`attributed`, `repeat`, `kept_existing`, `invalid`, `bot`, `suspicious`, `opted_out`, `self`). The visitor trail is available for disputes.
9. **Last touch is analytics only (owner 6.181, 2026-12-30).** «آخر مصدر قبل الشراء» (last source before purchase) is a read-only reading in التحليلات → المصادر والحملات: beside the locked first referral it shows the latest recorded visit of the same visitor on or before the payment date. It never changes attribution, the 90-day window, or who earns the commission, and `setPolicy` refuses `model: 'last_touch'` as a commission model with that explanation. See [ANALYTICS.md](ANALYTICS.md).
