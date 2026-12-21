-- Owner 6.141: an offer's card title is its service name, not the hero
-- marketing headline (which stays inside the landing hero only). One row per
-- language, so service_name is naturally Arabic on the ar page and English
-- on its en pair. Backfill: known services by slug, else the category name
-- in the page language, else the internal name.
ALTER TABLE landing_pages ADD COLUMN IF NOT EXISTS service_name TEXT;
UPDATE landing_pages p SET service_name = CASE
  WHEN p.slug ~ '(zatca|fatoora)' THEN CASE WHEN p.lang='en' THEN 'ZATCA e-invoicing integration' ELSE 'الربط مع الفوترة الإلكترونية وZATCA' END
  WHEN p.slug ~ 'due-diligence' THEN CASE WHEN p.lang='en' THEN 'Due Diligence readiness' ELSE 'الفحص نافي الجهالة Due Diligence' END
  WHEN p.slug ~ '(technology-partner|smart-website|digital-entity|corporate-website)' THEN CASE WHEN p.lang='en' THEN 'Digital entity & corporate websites' ELSE 'تأسيس الكيان الرقمي ومواقع الشركات' END
  WHEN p.slug ~ '(booking|clinic|salon|appointment)' THEN CASE WHEN p.lang='en' THEN 'Booking & appointments system' ELSE 'نظام الحجوزات والمواعيد' END
  ELSE COALESCE((SELECT CASE WHEN p.lang='en' THEN c.name_en ELSE c.name_ar END FROM landing_categories c WHERE c.id=p.category_id), p.internal_name)
END
WHERE p.service_name IS NULL OR btrim(p.service_name)='';
ALTER TABLE landing_pages ADD CONSTRAINT landing_pages_service_name_len CHECK (service_name IS NULL OR length(service_name) <= 120);
