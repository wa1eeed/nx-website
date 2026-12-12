# Future customer portal (Spec §58) — prepared, not built

- **Identity:** the `customer` role exists. A customer user will link to `customers.id`, and the session would use its own cookie, like `nx_aff`.
- **History kept:** lead → customer → opportunity → payments are linked by id. Converting a lead never loses its source, visit or referral.
- **Planned features:** view payments and invoices, open requests, and see the status of opportunities. These are read views over `customers`, `opportunities` and `payment_records`, scoped to the customer id the way the affiliate portal is scoped to the profile id.
- **Not in Phase 1:** no customer login, checkout or self-service payments.
