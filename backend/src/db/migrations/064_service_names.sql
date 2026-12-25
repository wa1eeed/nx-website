-- Owner 6.168 (2026-12-25): unify the three service names with the homepage.
-- NX Build / NX Upgrade / NX Automate are the visible names; the old
-- NX Launch / NX Grow / NX 360 survive only as alternateName synonyms in
-- llms.txt and JSON-LD. URLs (/launch/, /grow/, /automation360/) unchanged.
UPDATE products SET name_ar = 'NX Build',    name_en = 'NX Build'    WHERE slug = 'services/launch';
UPDATE products SET name_ar = 'NX Upgrade',  name_en = 'NX Upgrade'  WHERE slug = 'services/grow';
UPDATE products SET name_ar = 'NX Automate', name_en = 'NX Automate' WHERE slug = 'services/automation360';
