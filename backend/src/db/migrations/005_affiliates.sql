-- NX Affiliate Program (Spec §33–§38, §42, §52; plan M5).
-- affiliate_profiles / affiliate_codes exist since 003; this adds onboarding data,
-- review history, one-time user tokens (email verification, password reset) and groups.

ALTER TABLE affiliate_profiles
  ADD COLUMN account_type        TEXT NOT NULL DEFAULT 'individual' CHECK (account_type IN ('individual','company','institution')),
  ADD COLUMN company_name        TEXT,
  ADD COLUMN country             TEXT,
  ADD COLUMN phone               TEXT,
  ADD COLUMN website             TEXT,
  ADD COLUMN channels            TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN social_profiles     TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN experience          TEXT,
  ADD COLUMN lang                TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  ADD COLUMN terms_version       TEXT,
  ADD COLUMN terms_accepted_at   TIMESTAMPTZ,
  ADD COLUMN privacy_accepted_at TIMESTAMPTZ,
  ADD COLUMN status_reason       TEXT,
  ADD COLUMN reviewed_by         TEXT,
  ADD COLUMN reviewed_at         TIMESTAMPTZ,
  ADD COLUMN notify_email        BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN payout_details      JSONB NOT NULL DEFAULT '{}'::jsonb;   -- collected later, only when a payout is due (§35)

-- Every status change, append-only (§35 review / suspension / reactivation evidence).
CREATE TABLE affiliate_status_history (
  id          BIGSERIAL PRIMARY KEY,
  profile_id  BIGINT NOT NULL REFERENCES affiliate_profiles(id),
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  from_status TEXT,
  to_status   TEXT NOT NULL,
  reason      TEXT,
  actor_label TEXT
);
CREATE INDEX affiliate_status_history_profile ON affiliate_status_history(profile_id, at);
CREATE TRIGGER affiliate_status_history_append_only BEFORE UPDATE OR DELETE ON affiliate_status_history
  FOR EACH ROW EXECUTE FUNCTION hub_forbid_mutation();

-- Terms versions shown to applicants; acceptance stores the version (§35 "Terms Version Tracking").
CREATE TABLE affiliate_terms (
  version     TEXT PRIMARY KEY,
  lang_ar     TEXT NOT NULL,
  lang_en     TEXT NOT NULL,
  is_current  BOOLEAN NOT NULL DEFAULT false,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX affiliate_terms_one_current ON affiliate_terms(is_current) WHERE is_current;

-- One-time tokens (email verification, password reset). Only the hash is stored.
CREATE TABLE user_tokens (
  token_hash  TEXT PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_tokens_user ON user_tokens(user_id, purpose);

-- Affiliate groups (future exclusive campaigns, §38). Membership only for now.
CREATE TABLE affiliate_groups (
  id          BIGSERIAL PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE affiliate_group_members (
  group_id    BIGINT NOT NULL REFERENCES affiliate_groups(id) ON DELETE CASCADE,
  profile_id  BIGINT NOT NULL REFERENCES affiliate_profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, profile_id)
);

-- Program settings (§34, §35): manual approval is the starting policy until the owner decides.
-- Public page copy is editable in /admin; no commission figures until the admin sets them.
INSERT INTO settings(key, value) VALUES
  ('hub_affiliate', '{"approval_mode":"manual","code_prefix":"NX-A","allow_account_types":["individual","company","institution"]}')
ON CONFLICT (key) DO NOTHING;

-- Baseline terms v1: only the program rules already fixed by the specification
-- (attribution window, success on confirmed payment, fraud rules). No rates, dates
-- or financial promises; the admin edits and versions them in /admin.
INSERT INTO affiliate_terms(version, is_current, created_by, lang_ar, lang_en) VALUES ('1', true, 'system',
$ar$1. برنامج التسويق بالعمولة من NX Solutions مفتوح للأفراد والشركات والمؤسسات بعد مراجعة الطلب والموافقة عليه.
2. يحصل كل مسوق معتمد على كود إحالة عام فريد. الكود للتعريف بالإحالة فقط، ولا يُستخدم لتسجيل الدخول أو إثبات أي صلاحية.
3. تُنسب الإحالة لأول مسوق صالح يزور العميل صفحاتنا عن طريقه، ولمدة 90 يوما من تلك الزيارة. لا تُمدد المدة بتكرار الزيارة، ولا تنتقل لمسوق آخر خلالها.
4. إذا سجّل العميل اهتمامه (نموذج أو محادثة مؤكدة) خلال المدة، تثبت الإحالة للمسوق حتى إتمام الفرصة التجارية.
5. لا تُعتبر الإحالة ناجحة بمجرد التواصل أو طلب عرض سعر أو توقيع عقد أو إصدار فاتورة، وإنما بعد تسجيل دفعة مالية فعلية مؤكدة ومؤهلة.
6. تُحتسب العمولات وفق القواعد المعتمدة والمعلنة في لوحة المسوق، وعلى المبالغ المحصلة فعليا. تُعكس العمولة عند الاسترداد أو الإلغاء.
7. يُمنع الإحالة الذاتية، والنقرات الآلية أو المصطنعة، وحشو ملفات تعريف الارتباط، والتحويل القسري، والإعلان المضلل.
8. يحق لـ NX إيقاف الحساب أو رفض الإحالات المخالفة لهذه الشروط بعد المراجعة، مع الاحتفاظ بسجل كامل لكل قرار.
9. لا نعرض للمسوق البيانات الشخصية للعملاء المحالين، ويرى حالات إحالاته فقط.
10. قد تُحدَّث هذه الشروط بإصدار جديد، ويسري الإصدار الجديد على الإحالات الجديدة فقط.$ar$,
$en$1. The NX Solutions affiliate program is open to individuals, companies and institutions after the application is reviewed and approved.
2. Every approved affiliate gets a unique public referral code. The code identifies referrals only; it is never a login or proof of any permission.
3. A referral belongs to the first valid affiliate through whom the customer visits our pages, for 90 days from that visit. Repeat visits do not extend the window, and it does not move to another affiliate during it.
4. If the customer registers interest (a form or a confirmed conversation) within the window, the referral is locked to the affiliate until the opportunity closes.
5. A referral is not successful because of contact, a quotation request, a signed contract or an invoice, but only after an actual confirmed and qualifying payment is recorded.
6. Commissions follow the approved rules shown in the affiliate portal and are calculated on amounts actually collected. A commission is reversed on refund or cancellation.
7. Self-referrals, automated or artificial clicks, cookie stuffing, forced redirects and misleading advertising are not allowed.
8. NX may suspend an account or reject referrals that break these terms after review, and keeps a full record of every decision.
9. Affiliates never see the personal data of referred customers; they see the status of their own referrals only.
10. These terms may be updated with a new version, which applies to new referrals only.$en$)
ON CONFLICT (version) DO NOTHING;

INSERT INTO notification_rules(event_type, channel, roles) VALUES
  ('affiliate.registered', 'in_app', ARRAY['super_admin','marketing_manager'])
ON CONFLICT (event_type, channel) DO NOTHING;
