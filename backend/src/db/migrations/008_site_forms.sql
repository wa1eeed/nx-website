-- M8 (D-15): the static site's own forms (contact wizard, product request) record their
-- leads in the Hub instead of the legacy NX Partners API on api.nx.sa (one domain, D-14).
-- This is configuration, editable in /admin → Forms; it holds no customer data.
INSERT INTO forms(key, name, lang, fields, settings, created_by) VALUES (
  'site-request', 'نماذج الموقع (تواصل وطلب منتج)', 'ar',
  '[
    {"key":"name","type":"text","label":"الاسم","required":true,"max_length":160},
    {"key":"email","type":"email","label":"البريد الإلكتروني"},
    {"key":"phone","type":"phone","label":"الجوال"},
    {"key":"company","type":"text","label":"الشركة","max_length":160},
    {"key":"interest","type":"text","label":"الخدمة أو المنتج المطلوب","max_length":160},
    {"key":"message","type":"textarea","label":"التفاصيل","max_length":4000},
    {"key":"site_form","type":"text","label":"نموذج الموقع","max_length":40},
    {"key":"referral_code","type":"text","label":"كود إحالة كتبه العميل (يُراجع يدويا ولا يُسند تلقائيا)","max_length":40}
  ]'::jsonb,
  '{"success_message":"شكرا لك، وصلنا طلبك وسنتواصل معك قريبا."}'::jsonb,
  'system:migration'
) ON CONFLICT (key) DO NOTHING;
