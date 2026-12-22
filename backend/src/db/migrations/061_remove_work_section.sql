-- Owner 6.160: the Our Work section is removed entirely (ar/en, index and
-- every case study). Each old URL answers 301 to its nearest solutions,
-- sectors or home page through page_redirects, seeded here so the removal
-- is complete on deploy without a separate MCP archive pass. The imported
-- records and the section itself are dropped so the Hub no longer lists or
-- serves them; the registry rows outlive them.
INSERT INTO page_redirects(from_path, to_path, kind, reason, created_by) VALUES
  ('/ar/work/', '/ar/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/ibp/', '/ar/sectors/insurtech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/iwork/', '/ar/sectors/business-systems/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/nitaq/', '/ar/solutions/commerce/services/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/nqlah/', '/ar/solutions/delivery/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/nx-health/', '/ar/sectors/healthtech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/nx-logistic/', '/ar/sectors/logistics/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/plate-auctions/', '/ar/solutions/plate-market/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/ar/work/real-estate-brokerage/', '/ar/sectors/proptech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/', '/en/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/ibp/', '/en/sectors/insurtech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/iwork/', '/en/sectors/business-systems/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/nitaq/', '/en/solutions/commerce/services/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/nqlah/', '/en/solutions/delivery/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/nx-health/', '/en/sectors/healthtech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/nx-logistic/', '/en/sectors/logistics/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/plate-auctions/', '/en/solutions/plate-market/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061'),
  ('/en/work/real-estate-brokerage/', '/en/sectors/proptech/', 'site', 'Owner 6.160: Our Work section deleted entirely', 'migration 061')
ON CONFLICT (from_path) DO UPDATE SET to_path = EXCLUDED.to_path, kind = 'site',
  reason = EXCLUDED.reason, created_by = EXCLUDED.created_by, updated_at = now();
DELETE FROM site_pages WHERE section_key = 'work';
DELETE FROM site_sections WHERE key = 'work';
