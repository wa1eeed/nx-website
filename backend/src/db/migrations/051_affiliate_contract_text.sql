-- Editable affiliate agreement text per legal version (owner 6.119).
-- Null means the built-in agreement template; signed snapshots are immutable.
ALTER TABLE affiliate_terms ADD COLUMN IF NOT EXISTS contract_ar TEXT;
ALTER TABLE affiliate_terms ADD COLUMN IF NOT EXISTS contract_en TEXT;
