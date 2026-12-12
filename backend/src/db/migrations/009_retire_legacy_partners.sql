-- M8 (D-15): retire the legacy NX Partners program. Owner approved on 2026-12-12
-- (no real partner data exists). The Hub's affiliate program replaces it.
DROP TABLE IF EXISTS conversions, clicks, links, ledger, payouts, password_resets, sessions, leads, partners CASCADE;
-- legacy-only settings
DELETE FROM settings WHERE key IN ('program', 'migration_catalog_v3');
-- legacy commission defaults on products are never used by the Hub (rates come only from admin rules)
ALTER TABLE products DROP COLUMN IF EXISTS commission_pct;
ALTER TABLE products DROP COLUMN IF EXISTS promotable;
-- products that were client case studies or retired pages, never sold through the Hub
DELETE FROM products p WHERE p.slug IN ('work/ibp', 'work/nqlah', 'work/nx-logistic', 'work/iwork', 'solutions/fintech-open-banking')
  AND NOT EXISTS (SELECT 1 FROM payment_records x WHERE x.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM commission_rules x WHERE x.product_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM campaign_products x WHERE x.product_id = p.id);
