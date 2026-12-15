-- Prices and packages in Settings (owner 6.71, 2026-12-15): every priced service keeps its packages in
-- one place, /admin → الإعدادات → الأسعار والباقات, instead of one knowledge entry per package. Landing
-- pages show only the LIVE packages of the service they name. A person with pricing.publish (the owner)
-- saves straight to live; Claude (ai_agent) can only propose a draft that waits for that person.

INSERT INTO permissions(key, description, is_financial) VALUES
  ('pricing.read',    'Read service prices and packages', false),
  ('pricing.write',   'Propose price and package changes (saved as a draft)', false),
  ('pricing.publish', 'Make prices and packages live on the pages', false)
ON CONFLICT (key) DO NOTHING;

INSERT INTO role_permissions(role_key, permission_key)
SELECT 'super_admin', unnest(ARRAY['pricing.read', 'pricing.write', 'pricing.publish']) ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'marketing_manager', unnest(ARRAY['pricing.read', 'pricing.write', 'pricing.publish']) ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'marketing_editor', unnest(ARRAY['pricing.read', 'pricing.write']) ON CONFLICT DO NOTHING;
-- Claude proposes, never publishes a price (same human check as knowledge.approve).
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'ai_agent', unnest(ARRAY['pricing.read', 'pricing.write']) ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_key, permission_key)
SELECT 'sales_agent', 'pricing.read' ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS pricing_services (
  key         TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  live        JSONB,                   -- { name, name_en, currency, note, note_en, plans[] } shown on pages
  draft       JSONB,                   -- a proposal waiting for pricing.publish (never shown on pages)
  draft_by    TEXT,
  draft_at    TIMESTAMPTZ,
  published_by TEXT,
  published_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only history of every change (who, what, when), restorable from /admin.
CREATE TABLE IF NOT EXISTS pricing_revisions (
  id          BIGSERIAL PRIMARY KEY,
  key         TEXT NOT NULL,
  rev         INTEGER NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('seed', 'publish', 'propose', 'discard', 'archive', 'activate')),
  snapshot    JSONB,
  created_by  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key, rev)
);

-- The first priced service, as the owner agreed it in chat on 2026-12-15 (prices exclude VAT).
INSERT INTO pricing_services(key, live, published_by, published_at) VALUES ('smart-website', $json${
  "name": "الموقع الرسمي الذكي", "name_en": "Smart business website", "currency": "SAR",
  "note": "الأسعار غير شاملة ضريبة القيمة المضافة، والسعر النهائي يتحدد حسب النطاق بعد الاستشارة. رسوم الاستضافة والتشغيل السنوية توضح في العرض.",
  "plans": [
    { "key": "presence", "name": "الحضور الذكي", "price": "5,900", "from": true, "features": [
      "تصميم عربي مخصص لنشاطك، مو قالب جاهز، وسريع على الجوال",
      "حتى 10 صفحات رئيسية وفرعية",
      "تهيئة لقوقل ولإجابات الذكاء الاصطناعي: صفحة لكل خدمة وبيانات منظمة",
      "نموذج طلب احترافي وإشعار فوري بكل طلب",
      "لوحة طلبات (CRM) لفرز الطلبات ومتابعتها بالحالات والملاحظات",
      "روابط تتبع ذكية لكل إعلان وحملة، وتعرف أي إعلان جاب كل طلب",
      "إحصائيات سلوك الزوار: من وين جوا، وش تصفحوا، ووين طلعوا",
      "رحلة كل عميل داخل الموقع قبل ما يطلب",
      "ربط نطاق باسم نشاطك وشهادة أمان",
      "الكود والبيانات ملكك بالكامل",
      "دعم فني مجاني 3 أشهر بعد الإطلاق",
      "جلسة تدريب لفريقك على لوحة التحكم" ] },
    { "key": "smart", "name": "الموقع الذكي", "price": "14,900", "from": true, "highlight": true, "features": [
      "كل ما في باقة الحضور الذكي، وفوقها:",
      "مساعد ذكي مدرّب على خدماتك وأسعارك، يرد 24 ساعة ويحوّل للواتساب",
      "حجز مواعيد أو طلبات مباشرة من الموقع",
      "دفع إلكتروني بمدى وApple Pay والبطاقات عبر بوابة دفع مرخصة",
      "تذكير تلقائي للي ما كمّل حجزه أو طلبه",
      "صفحة لكل خدمة بدون حد الـ10 صفحات",
      "لوحة أداء: الطلبات والإيراد وأفضل الإعلانات ونسبة التحويل",
      "دعم فني مجاني 6 أشهر بعد الإطلاق",
      "إضافة اختيارية: وحدة التسويق الآلي بمحرك iSales" ] },
    { "key": "enterprise", "name": "الشركات والمنصات", "custom": true, "features": [
      "كل ما في باقة الموقع الذكي",
      "ربط مع أنظمتكم: ERP وCRM والمحاسبة",
      "التحقق من الهوية عبر نفاذ، وخدمات KYC وKYB",
      "الفوترة الإلكترونية المتوافقة مع هيئة الزكاة",
      "تعدد الفروع والصلاحيات والأقسام",
      "وحدة التسويق الآلي بمحرك iSales",
      "اتفاقية مستوى خدمة ومدير مشروع مخصص" ],
      "note": "نحدد النطاق والسعر في اجتماع مع فريقكم، وتستلمون عرضاً مفصلاً بمراحل واضحة." }
  ] }$json$::jsonb, 'owner (chat 2026-12-15)', now())
ON CONFLICT (key) DO NOTHING;
INSERT INTO pricing_revisions(key, rev, action, snapshot, created_by)
SELECT 'smart-website', 1, 'seed', live, 'owner (chat 2026-12-15)' FROM pricing_services WHERE key = 'smart-website'
ON CONFLICT (key, rev) DO NOTHING;

-- The per-package knowledge entries proposed earlier the same day are replaced by the service above.
UPDATE knowledge_entries SET status = 'retired', updated_at = now()
 WHERE kind = 'pricing' AND key LIKE 'pricing.smart-website.%' AND status <> 'retired';
