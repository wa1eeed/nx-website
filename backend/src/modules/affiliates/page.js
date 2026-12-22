'use strict';
/* Public affiliate program page at /affiliate (Spec §34; owner decision D-14).
 * Built from the landing component library so it follows the same design, CRO,
 * SEO and accessibility standards. Program rules (90-day window, when a referral
 * is successful, fraud rules) come from live configuration, never typed copy.
 * Commission figures and payout timing appear only when the admin writes them. */
const { query } = require('../../db/pool');
const { getSetting } = require('../../core/settings');
const { REGISTRY } = require('../landing/components/library');
const { headTags, ASSET_V, organization, LPX_FONTS, themeClasses, pageCss } = require('../landing/render');
const { icon } = require('../landing/html');
const { esc } = require('../landing/html');
const siteShell = require('../../core/site-shell');

const T = (max, min = 1) => ({ type: 'string', minLength: min, maxLength: max });
const { SECTION, checkCtas } = require('../landing/doc');
const { validate } = require('../../core/schema');
const P = (type, key) => REGISTRY.get(type).schema.properties[key];
// Built-in sections of /affiliate, in default order. Their text can be overridden per language;
// the referral rules (days, lock, success, fraud) stay generated from live configuration.
const BUILTIN = ['hero', 'pulse', 'how', 'rules', 'simulator', 'promote', 'portal', 'wallet', 'fit', 'commission', 'faq', 'start'];
const HIDEABLE = BUILTIN.filter(x => x !== 'hero');
// Section types Claude may add to /affiliate. Types that show facts from the knowledge base
// (testimonials, stats, pricing, logos ...) or need a form are excluded: the page has no claim gate.
const CUSTOM_TYPES = ['announcement_bar', 'benefits', 'features', 'outcomes', 'how_it_works', 'use_cases', 'objections',
  'faq', 'cta_banner', 'rich_text', 'pain_points', 'problem_solution', 'screenshots', 'demo_video'];
const obj = (properties, desc) => ({ type: 'object', properties, ...(desc ? { description: desc } : {}) });
const LANG = obj({
  seo_title: { ...T(70, 10), description: 'Browser/search title. Default: the program name.' },
  seo_description: { ...T(170, 50), description: 'Meta description. Default: the hero subheadline.' },
  og_image: { type: 'string', format: 'media', description: '1200x630 share image on the R2 media bucket (public URL from get_media_info).' },
  hero_headline: T(110, 8), hero_subheadline: { ...T(320, 10), description: '{days} is replaced by the current attribution window.' },
  commission_text: { ...T(600, 10), description: 'Approved commission policy shown publicly. Leave empty until the management approves it (no invented rates).' },
  payout_text: { ...T(600, 10), description: 'Approved payout timing / method. Leave empty until approved.' },
  extra_faq: { type: 'array', maxItems: 6, items: { type: 'object', required: ['q', 'a'], properties: { q: T(200, 4), a: T(800, 1) } } },
  sections: obj({
    hero: obj({ eyebrow: P('hero', 'eyebrow'), highlight: P('hero', 'highlight'), value_points: P('hero', 'value_points'), variant: { type: 'string', enum: REGISTRY.get('hero').variants },
      register_label: T(60, 2), login_label: T(60, 2),
      visual_title: P('hero', 'visual_title'),
      visual_steps: { ...P('hero', 'visual_steps'), description: 'Split hero visual: the referral journey as numbered steps. Default: the live journey (visit, interest lock, confirmed payment, commission).' } }),
    pulse: obj({ items: { ...P('ticker', 'items'), description: 'Moving strip under the hero. {days} is replaced by the attribution window.' } }),
    how: obj({ heading: T(140, 2), intro: P('how_it_works', 'intro'), steps: P('how_it_works', 'steps'), variant: { type: 'string', enum: REGISTRY.get('how_it_works').variants } }),
    rules: obj({ heading: T(140, 2), intro: P('features', 'intro') }, 'Rule cards come from live configuration; only the heading and intro change.'),
    simulator: obj({ eyebrow: T(60), heading: T(140, 2), intro: T(400, 1) }, 'Interactive referral simulator. The outcomes are generated from the live attribution rules.'),
    promote: obj({ heading: T(140, 2), intro: T(400, 1) }),
    portal: obj({ heading: T(140, 2), intro: P('benefits', 'intro'), items: P('benefits', 'items'), variant: { type: 'string', enum: REGISTRY.get('benefits').variants } }),
    fit: obj({ eyebrow: T(60), heading: T(140, 2), intro: T(400, 1), questions: P('qualifier', 'questions'), outcomes: P('qualifier', 'outcomes') }, 'Self-check "is the program right for me?". Give questions and outcomes together to replace the defaults.'),
    wallet: obj({ eyebrow: T(60), heading: T(140, 2), intro: T(400, 1) }, 'Wallet and withdrawal section. Balances and the minimum withdrawal come from live configuration.'),
    commission: obj({ heading: T(140, 2) }),
    faq: obj({ heading: T(140, 2), items: P('faq', 'items'), replace_defaults: { type: 'boolean', description: 'true: items replace the default questions; false (default): items are added after them.' } }),
    start: obj({ heading: T(140, 2), text: T(300, 1) }),
  }, 'Per-section text overrides. Omit a field to keep the default.'),
  hidden: { type: 'array', maxItems: HIDEABLE.length, items: { type: 'string', enum: HIDEABLE }, description: 'Built-in sections to hide (the hero always shows).' },
  order: { type: 'array', maxItems: 24, items: { type: 'string', pattern: '^[a-z][a-z0-9-]{0,39}$' }, description: 'Section ids in display order (built-in and custom). Missing ids keep their default place at the end.' },
  custom_sections: { type: 'array', maxItems: 8, items: { ...SECTION, properties: { ...SECTION.properties, type: { type: 'string', enum: CUSTOM_TYPES } } },
    description: `Extra sections from the landing component library (${CUSTOM_TYPES.join(', ')}). Ids must not clash with built-in ids.` },
});
const PAGE_SCHEMA = { type: 'object', properties: { ar: LANG, en: LANG } };

// drop empty strings and empty objects so "" means "use the default"
function prune(v) {
  if (Array.isArray(v)) return v.map(prune);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const y = prune(x); if (y === '' || y === undefined || y === null) continue; if (y && typeof y === 'object' && !Array.isArray(y) && !Object.keys(y).length) continue; o[k] = y; }
    return o;
  }
  return typeof v === 'string' ? v.trim() : v;
}
// Merge an update into the stored content: per language, top-level keys given replace the stored ones
// (sections merge per section id); keys not given are kept. null removes a key.
function mergePage(cur, input) {
  const out = JSON.parse(JSON.stringify(cur || {}));
  for (const L of ['ar', 'en']) {
    if (!input || input[L] === undefined) continue;
    if (input[L] === null) { delete out[L]; continue; }
    const t = out[L] || (out[L] = {});
    for (const [k, v] of Object.entries(input[L] || {})) {
      if (v === null) delete t[k];
      else if (k === 'sections') { t.sections = t.sections || {}; for (const [id, sv] of Object.entries(v || {})) { if (sv === null) delete t.sections[id]; else t.sections[id] = { ...(t.sections[id] || {}), ...sv }; } }
      else t[k] = v;
    }
  }
  return prune(out);
}
function validatePage(page) {
  const errors = validate(PAGE_SCHEMA, page, '$');
  if (errors.length) return errors;
  for (const L of ['ar', 'en']) {
    const p = page[L]; if (!p) continue;
    const ids = new Set(BUILTIN);
    (p.custom_sections || []).forEach((s, i) => {
      const at = `$.${L}.custom_sections[${i}]`;
      if (ids.has(s.id)) errors.push(`${at}.id: "${s.id}" is already used`);
      ids.add(s.id);
      const c = REGISTRY.get(s.type);
      if (s.variant && !c.variants.includes(s.variant)) errors.push(`${at}.variant: must be one of ${c.variants.join(', ')}`);
      validate(c.schema, s.props, `${at}.props`, errors);
    });
    checkCtas(p, `$.${L}`, errors);
    for (const id of p.order || []) if (!ids.has(id)) errors.push(`$.${L}.order: unknown section id "${id}"`);
  }
  return errors;
}

let gen = 0; const cache = new Map();
const bump = () => { gen++; cache.clear(); };

const COPY = {
  ar: {
    title: 'برنامج NX للتسويق بالعمولة', crumbs: 'التسويق بالعمولة',
    headline: 'سوّق حلول NX واحصل على عمولة عن كل عميل يدفع',
    sub: 'انضم لبرنامج NX للتسويق بالعمولة: رابط خاص لكل عرض، وتتبع شفاف لمدة {days} يوما، ولوحة تعرض لك زياراتك وإحالاتك أولا بأول.',
    register: 'قدّم على البرنامج الآن', login: 'دخول المسوقين',
    how: 'كيف يعمل البرنامج', steps: [
      ['قدّم طلب الانضمام', 'سجّل بياناتك وقنوات التسويق التي تستخدمها، ثم أكّد بريدك الإلكتروني.'],
      ['نراجع طلبك', 'يراجع فريق NX الطلب، وعند الموافقة تحصل على كود إحالة خاص بك مثل NX-A1048.'],
      ['خذ روابطك الجاهزة', 'تجد في لوحتك كل صفحات الهبوط المتاحة للتسويق، ولكل صفحة رابط خاص بكودك تنسخه وتشاركه.'],
      ['تابع إحالاتك', 'تعرض لك اللوحة الزيارات والعملاء المهتمين وحالة كل إحالة حتى نجاحها.']],
    rules: 'كيف نحسب الإحالة', rulesItems: (d) => [
      ['clock', `${d} يوما من أول زيارة`, `تُنسب الإحالة لأول مسوق صالح يزور العميل صفحاتنا عن طريقه، ولمدة ${d} يوما. تكرار الزيارة لا يمدد المدة، ولا تنتقل الإحالة لمسوق آخر خلالها.`],
      ['lock', 'تثبيت الإحالة عند التسجيل', 'إذا سجّل العميل اهتمامه (نموذج أو محادثة مؤكدة) خلال المدة، تثبت الإحالة لك حتى إتمام الفرصة، حتى لو انتهت المدة بعدها.'],
      ['wallet', 'متى تنجح الإحالة', 'تنجح الإحالة بعد تسجيل دفعة مالية فعلية مؤكدة من العميل، وليس بمجرد التواصل أو طلب عرض سعر أو توقيع عقد.'],
      ['shield', 'تتبع عادل وشفاف', 'لا نحتسب النقرات الآلية أو المشبوهة أو الإحالة الذاتية، ونحتفظ بسجل كامل لكل قرار يخص إحالاتك.']],
    journeyTitle: 'رحلة الإحالة', journey: (d) => [['زيارة عبر رابطك', `تُنسب لك ${d} يوما من أول زيارة`], ['العميل يسجّل اهتمامه', 'تُثبت الإحالة باسمك'], ['دفعة مؤكدة من العميل', 'هنا تنجح الإحالة'], ['عمولتك', 'على المبلغ المحصّل فعلا']],
    open: 'تفاصيل العرض',
    promote: 'ماذا تسوّق', promoteIntro: (n) => n ? `حاليا ${n} عرض متاح للتسويق، وتظهر أي عرض جديد في لوحتك تلقائيا فور نشرها.` : 'تظهر كل عرض جديد في لوحتك تلقائيا فور نشرها.',
    portal: 'لوحة المسوق', portalItems: [
      ['layers', 'مكتبة التسويق', 'كل العروض المتاحة في بطاقات، مع رابطك الخاص لكل صفحة ومعاينتها.'],
      ['chart', 'أرقامك أولا بأول', 'الزيارات والزوار والعملاء المهتمين ونسبة التحويل لكل صفحة.'],
      ['users', 'حالة كل إحالة', 'تتابع كل إحالة من التسجيل حتى النجاح، دون كشف بيانات العملاء الشخصية.'],
      ['globe', 'بالعربية والإنجليزية', 'تعمل اللوحة على الجوال والكمبيوتر وباللغتين.']],
    commission: 'العمولات والصرف', commissionDefault: 'تُعلن قواعد العمولة المعتمدة لكل منتج أو خدمة داخل لوحة المسوق بعد الموافقة على طلبك، وتُحتسب على المبالغ المحصلة فعليا من العميل.',
    faq: 'أسئلة شائعة', faqItems: (d) => [
      ['هل التسجيل في البرنامج مجاني؟', 'نعم، التقديم مجاني. نراجع كل طلب قبل تفعيل الحساب.'],
      ['هل أحتاج موقعا إلكترونيا لأنضم؟', 'لا. يكفي أن تكون لديك قناة تسويق واضحة مثل حسابات التواصل أو شبكة علاقات مهنية أو مجتمع رقمي.'],
      ['ماذا لو زار العميل الصفحة عن طريق مسوق آخر قبلي؟', `الإحالة لأول مسوق صالح خلال ${d} يوما من زيارته، وهذه القاعدة تحمي حقك بنفس الطريقة.`],
      ['هل أرى بيانات العملاء الذين أحلتهم؟', 'ترى حالة كل إحالة والمنتج المطلوب واسما مختصرا، ولا نعرض أرقام التواصل أو تفاصيل العميل الخاصة.'],
      ['هل يمكن أن يتغير كود الإحالة؟', 'إذا تغير كودك إداريا يبقى الكود القديم يعمل للروابط المنشورة، ولا تتأثر إحالاتك السابقة.']],
    final: 'جاهز تبدأ؟', finalText: 'قدّم طلبك الآن، وبعد الموافقة تجد روابطك جاهزة في لوحتك.',
    eyebrow: 'برنامج شركاء NX', highlight: 'عمولة عن كل عميل يدفع',
    points: ['التقديم مجاني', 'رابط خاص لكل عرض', 'تتبع {days} يوما من أول زيارة'],
    refK: 'رابطك الخاص', refCopy: 'نسخ', refCopied: 'تم النسخ', refWindow: 'نافذة {days} يوما', refFirst: 'أول زيارة صالحة', refAria: 'مثال توضيحي لرابط إحالة ورحلة الإحالة حتى العمولة',
    pulse: ['رابط خاص لكل عرض', 'تتبع {days} يوما من أول زيارة', 'تثبيت الإحالة عند تسجيل الاهتمام', 'عمولة على المبالغ المحصلة فعلا', 'رسائل جاهزة للمشاركة', 'لوحة بالعربية والإنجليزية'],
    howK: 'أربع خطوات', rulesK: 'قواعد واضحة', rulesTabs: ['النافذة', 'التثبيت', 'النجاح', 'العدالة'],
    sim: { k: 'جرّبها بنفسك', h: 'محاكي الإحالة', intro: 'حرّك المؤشر واختر الحالة، وشاهد لمن تُنسب الإحالة حسب قواعد البرنامج الحالية.',
      day: 'بعد كم يوم من أول زيارة عبر رابطك سجّل العميل اهتمامه؟', unit: 'يوم', other: 'هل زار العميل رابط مسوق آخر قبلك خلال المدة؟', no: 'لا', yes: 'نعم',
      win: 'نافذة الإحالة', axis0: 'أول زيارة',
      ok: ['الإحالة لك', 'سجّل العميل اهتمامه خلال {days} يوما من أول زيارة عبر رابطك، فتثبت الإحالة باسمك حتى إتمام الفرصة، وتنجح عند تسجيل دفعة مؤكدة من العميل.'],
      late: ['انتهت مدة النسبة', 'مرّت أكثر من {days} يوما على تلك الزيارة، فلا تُحتسب الإحالة بناء عليها. شارك رابطك مع من يحتاج الحل الآن.'],
      first: ['الإحالة للمسوّق الأسبق', 'تُنسب الإحالة لأول مسوق صالح زار العميل عن طريقه، والقاعدة نفسها تحمي إحالاتك أنت من أي مسوق يأتي بعدك.'] },
    promoteK: 'العروض المتاحة', browseAll: 'تصفح جميع العروض', offerPrev: 'العرض السابق', offerNext: 'العرض التالي', offerGo: (n,total)=>`الانتقال إلى العرض ${n} من ${total}`, portalK: 'كل ما تحتاجه في مكان واحد',
    kitItem: ['chat', 'حزمة تسويق جاهزة', 'رسائل مكتوبة مسبقا لواتساب وX ولينكدإن والبريد لكل عرض، ورابطك الخاص مضاف داخلها تلقائيا.'],
    fit: { k: 'دقيقة واحدة', h: 'هل البرنامج يناسبك؟', intro: 'ثلاثة أسئلة سريعة تعرف بعدها هل البرنامج مناسب لقنواتك وجمهورك.', start: 'ابدأ', restart: 'أعد الاختبار',
      qs: [['من يتابعك أو تتعامل معه غالبا؟', [['أصحاب شركات ومديرون', 3], ['رواد أعمال ومتاجر إلكترونية', 3], ['جمهور عام لا يهتم بالأعمال', 0]]],
        ['كيف تسوّق عادة؟', [['علاقات مهنية وتوصيات مباشرة', 3], ['محتوى في منصات التواصل', 2], ['إعلانات مدفوعة', 2], ['لم أسوّق من قبل', 1]]],
        ['كم وقتا تستطيع أن تخصص للتسويق؟', [['بشكل منتظم ضمن عملي', 3], ['ساعات قليلة في الأسبوع', 2], ['لا أعرف بعد', 1]]]],
      outs: [[7, 'البرنامج مناسب لك جدا', 'جمهورك وقنواتك قريبة من عملاء NX. قدّم طلبك، وبعد الموافقة تجد روابطك ورسائلك الجاهزة في لوحتك.', 'reg'],
        [4, 'مناسب، ابدأ بعرض واحد', 'اختر العرض الأقرب لجمهورك وركّز عليها أولا، ثم توسّع. التقديم مجاني ونراجع كل طلب.', 'reg'],
        [-50, 'قد لا يكون الوقت مناسبا الآن', 'يناسب البرنامج من يصل إلى أصحاب الأعمال وصنّاع القرار. اطّلع على العروض المتاحة لتعرف نوع العملاء الذين نخدمهم.', 'hub']],
      hub: 'تصفح العروض' },
    wallet: { k: 'محفظتك', h: 'عمولتك تتحرك أمامك حتى تصل حسابك', intro: 'كل عمولة تمر بحالات واضحة في محفظتك، وتطلب السحب متى بلغ رصيدك المتاح الحد الأدنى، بلا مراسلات ولا غموض.',
      states: [['معلقة', 'إحالة ناجحة بانتظار الاعتماد'], ['معتمدة', 'اجتازت المراجعة'], ['متاحة للسحب', 'ضمن رصيدك القابل للطلب'], ['مدفوعة', 'وصلت حسابك برقم تحويل']],
      flow: ['إحالة ناجحة', 'عمولة في المحفظة', 'طلب سحب', 'تحويل لحسابك'],
      min: 'يظهر الحد الأدنى لطلب السحب في محفظتك', iban: 'بيانات صرف مشفرة لا تظهر إلا مقنعة، والآيبان الكامل للمالية فقط عند الصرف وكل عرض مدقق.',
      hold: 'قد تُحجز عمولة مؤقتا للمراجعة مع بيان السبب في محفظتك، ولا تُصرف عمولة محجوزة.' },
    dash: 'لوحتي',
    commissionK: 'الشفافية أولا', faqK: 'قبل أن تبدأ', home: 'الرئيسية', rights: 'جميع الحقوق محفوظة',
    terms: 'شروط البرنامج', privacy: 'سياسة الخصوصية', other: 'English',
  },
  en: {
    title: 'NX Affiliate Program', crumbs: 'Affiliate program',
    headline: 'Promote NX solutions and earn a commission on every paying customer',
    sub: 'Join the NX affiliate program: a personal link for every offer, transparent {days}-day tracking, and a dashboard that shows your visits and referrals as they happen.',
    register: 'Apply to the program', login: 'Affiliate sign in',
    how: 'How it works', steps: [
      ['Apply', 'Share your details and the channels you market through, then confirm your email.'],
      ['We review your application', 'The NX team reviews it; once approved you get your own referral code, like NX-A1048.'],
      ['Get ready-made links', 'Your dashboard lists every landing page open to affiliates, each with a link carrying your code.'],
      ['Follow your referrals', 'See visits, interested customers and the status of every referral until it succeeds.']],
    rules: 'How referrals are counted', rulesItems: (d) => [
      ['clock', `${d} days from the first visit`, `A referral belongs to the first valid affiliate through whom the customer visits our pages, for ${d} days. Repeat visits do not extend it, and it never moves to another affiliate during that time.`],
      ['lock', 'Locked when the customer registers', 'If the customer registers interest (a form or a confirmed conversation) within the window, the referral is locked to you until the deal closes, even after the window ends.'],
      ['wallet', 'When a referral succeeds', 'A referral succeeds once an actual, confirmed payment from the customer is recorded, not at first contact, a quotation request or a signed contract.'],
      ['shield', 'Fair, transparent tracking', 'Automated or suspicious clicks and self-referrals are not counted, and every decision about your referrals is kept on record.']],
    journeyTitle: 'The referral journey', journey: (d) => [['A visit through your link', `Credited to you for ${d} days from the first visit`], ['The client registers interest', 'The referral locks to you'], ['A confirmed payment', 'This is where the referral succeeds'], ['Your commission', 'On the amount actually collected']],
    open: 'Offer details',
    promote: 'What you promote', promoteIntro: (n) => n ? `${n} offers are open to affiliates right now, and every new offer appears in your dashboard as soon as it is published.` : 'Every new offer appears in your dashboard as soon as it is published.',
    portal: 'Your affiliate dashboard', portalItems: [
      ['layers', 'Marketing library', 'Every open offer as a card, with your personal link and a preview.'],
      ['chart', 'Live numbers', 'Visits, visitors, interested customers and conversion rate per page.'],
      ['users', 'Every referral\'s status', 'Follow each referral from sign-up to success, without exposing customers\' personal data.'],
      ['globe', 'Arabic and English', 'Works on mobile and desktop, in both languages.']],
    commission: 'Commissions and payouts', commissionDefault: 'The approved commission rules for each product or service are published in the affiliate dashboard once your application is approved, and are calculated on amounts actually collected from the customer.',
    faq: 'Frequently asked questions', faqItems: (d) => [
      ['Is joining free?', 'Yes. Applying is free; we review every application before activating the account.'],
      ['Do I need a website?', 'No. A clear marketing channel is enough, such as social accounts, a professional network or an online community.'],
      ['What if another affiliate sent the customer first?', `The referral belongs to the first valid affiliate within ${d} days of the visit, and the same rule protects your referrals.`],
      ['Can I see the customers I referred?', 'You see each referral\'s status, the requested product and a shortened name; we never show contact details or private customer information.'],
      ['Can my referral code change?', 'If your code is changed by the team, the old code keeps working for published links and your past referrals are unaffected.']],
    final: 'Ready to start?', finalText: 'Apply now; once approved, your links are waiting in your dashboard.',
    eyebrow: 'NX Partner Program', highlight: 'every paying customer',
    points: ['Free to join', 'A personal link for every offer', '{days}-day tracking from the first visit'],
    refK: 'Your personal link', refCopy: 'Copy', refCopied: 'Copied', refWindow: '{days}-day window', refFirst: 'First valid visit', refAria: 'Illustrative referral link and the referral journey up to the commission',
    pulse: ['A personal link for every offer', '{days}-day tracking from the first visit', 'Locked when the client registers interest', 'Commission on amounts actually collected', 'Ready-to-share messages', 'Dashboard in Arabic and English'],
    howK: 'Four steps', rulesK: 'Clear rules', rulesTabs: ['Window', 'Lock', 'Success', 'Fairness'],
    sim: { k: 'Try it yourself', h: 'Referral simulator', intro: 'Move the slider, pick a case, and see who gets the referral under the program\'s current rules.',
      day: 'How many days after the first visit through your link did the client register interest?', unit: 'days', other: 'Did the client visit another affiliate\'s link before yours, within the window?', no: 'No', yes: 'Yes',
      win: 'Referral window', axis0: 'First visit',
      ok: ['The referral is yours', 'The client registered interest within {days} days of the first visit through your link, so the referral locks to you until the deal closes, and succeeds once a confirmed payment is recorded.'],
      late: ['The window has closed', 'More than {days} days passed since that visit, so it no longer counts toward a referral. Share your link with people who need the solution now.'],
      first: ['The earlier affiliate gets it', 'A referral belongs to the first valid affiliate through whom the client visited, and the same rule protects your referrals from anyone who comes after you.'] },
    promoteK: 'Open offers', browseAll: 'Browse all offers', offerPrev: 'Previous offer', offerNext: 'Next offer', offerGo: (n,total)=>`Go to offer ${n} of ${total}`, portalK: 'Everything in one place',
    kitItem: ['chat', 'Ready-made marketing kit', 'Pre-written messages for WhatsApp, X, LinkedIn and email for every offer, with your personal link already inside.'],
    fit: { k: 'One minute', h: 'Is the program right for you?', intro: 'Three quick questions to see whether the program fits your channels and audience.', start: 'Start', restart: 'Start again',
      qs: [['Who follows you or works with you most?', [['Business owners and managers', 3], ['Entrepreneurs and online stores', 3], ['A general audience not into business', 0]]],
        ['How do you usually market?', [['Professional network and direct referrals', 3], ['Content on social platforms', 2], ['Paid ads', 2], ['I have not marketed before', 1]]],
        ['How much time can you give it?', [['Regularly, as part of my work', 3], ['A few hours a week', 2], ['Not sure yet', 1]]]],
      outs: [[7, 'A strong fit', 'Your audience and channels are close to NX clients. Apply, and once approved your links and ready messages are waiting in your dashboard.', 'reg'],
        [4, 'A good fit: start with one offer', 'Pick the offer closest to your audience and focus on it first, then expand. Applying is free and every application is reviewed.', 'reg'],
        [-50, 'Maybe not the right time', 'The program suits people who reach business owners and decision makers. Browse the open offers to see the clients we serve.', 'hub']],
      hub: 'Browse offers' },
    wallet: { k: 'Your wallet', h: 'Your commission moves in front of you until it reaches your account', intro: 'Every commission passes through clear states in your wallet, and you request a withdrawal once your available balance reaches the minimum. No chasing, no ambiguity.',
      states: [['Pending', 'A successful referral awaiting approval'], ['Approved', 'Passed review'], ['Available', 'Part of your withdrawable balance'], ['Paid', 'In your account with a transfer reference']],
      flow: ['Successful referral', 'Commission in wallet', 'Withdrawal request', 'Transfer to your account'],
      min: 'The minimum withdrawal amount is shown in your wallet', iban: 'Payout details are encrypted and only ever shown masked; the full IBAN is visible to finance only at payout, and every view is audited.',
      hold: 'A commission may be held temporarily for review with the reason shown in your wallet; held commissions are never paid out.' },
    dash: 'My dashboard',
    commissionK: 'Transparency first', faqK: 'Before you start', home: 'Home', rights: 'All rights reserved',
    terms: 'Program terms', privacy: 'Privacy policy', other: 'العربية',
  },
};

// With automatic approval (program setting, owner 6.26) the code is issued as soon as the email is
// confirmed, so the copy must not promise a manual review.
const AUTO = {
  ar: { steps: [
      ['سجّل في دقيقتين', 'بياناتك وقنوات التسويق التي تستخدمها، ثم أكّد بريدك الإلكتروني.'],
      ['كودك جاهز فوراً', 'فور تأكيد بريدك تفتح لوحتك ومعها كود إحالة خاص بك مثل NX-A1048.'],
      ['خذ روابطك الجاهزة', 'تجد في لوحتك كل العروض المتاحة للتسويق، ولكل عرض رابط خاص بكودك تنسخه وتشاركه.'],
      ['تابع إحالاتك', 'تعرض لك اللوحة الزيارات والعملاء المهتمين وحالة كل إحالة حتى نجاحها.']],
    commissionDefault: 'تُعلن قواعد العمولة المعتمدة لكل منتج أو خدمة داخل لوحة المسوق، وتُحتسب على المبالغ المحصلة فعليا من العميل.',
    finalText: 'سجّل الآن، وبعد تأكيد بريدك تجد كودك وروابطك جاهزة في لوحتك.',
    outs: ['جمهورك وقنواتك قريبة من عملاء NX. سجّل الآن، وبعد تأكيد بريدك تجد روابطك ورسائلك الجاهزة في لوحتك.', 'اختر العرض الأقرب لجمهورك وركّز عليه أولا، ثم توسّع. التسجيل مجاني وكودك جاهز فور تأكيد بريدك.'] },
  en: { steps: [
      ['Sign up in two minutes', 'Your details and the channels you market on, then confirm your email.'],
      ['Your code, right away', 'As soon as you confirm your email your dashboard opens with your own referral code, like NX-A1048.'],
      ['Take your ready links', 'Your dashboard lists every offer open to affiliates, each with a link carrying your code to copy and share.'],
      ['Follow your referrals', 'See visits, interested clients and the status of every referral until it succeeds.']],
    commissionDefault: 'The approved commission rules for each product or service are published in the affiliate dashboard and are calculated on amounts actually collected from the customer.',
    finalText: 'Sign up now; once you confirm your email, your code and links are waiting in your dashboard.',
    outs: ['Your audience and channels are close to NX clients. Sign up, and once you confirm your email your links and ready messages are waiting in your dashboard.', 'Pick the offer closest to your audience and focus on it first, then expand. Signing up is free and your code is ready once you confirm your email.'] },
};
function copyFor(L, auto) {
  if (!auto) return COPY[L];
  const a = AUTO[L]; const c = COPY[L];
  return { ...c, steps: a.steps, commissionDefault: a.commissionDefault, finalText: a.finalText,
    fit: { ...c.fit, outs: c.fit.outs.map((o, i) => (i < 2 ? [o[0], o[1], a.outs[i], o[3]] : o)) } };
}

async function liveFacts() {
  const pol = (await query(`SELECT window_days FROM attribution_policies WHERE is_current`)).rows[0];
  const pages = (await query(`SELECT p.slug, p.lang, published_snapshot->'affiliate' AS a, published_snapshot->'card' AS card, published_snapshot->'social' AS social, published_snapshot->>'summary' AS summary,
      COALESCE(NULLIF(btrim(p.service_name),''), p.internal_name) AS title,
      extract(epoch FROM p.published_at) AS at, c.name_ar, c.name_en
    FROM landing_pages p LEFT JOIN landing_categories c ON c.id=p.category_id
    WHERE p.status='published' AND p.visibility='public' AND (p.expires_at IS NULL OR p.expires_at > now())`)).rows
    .map(r => ({ ...r, at: Number(r.at) || 0, category: { ar: r.name_ar, en: r.name_en } }));
  const now = Date.now();
  const isOpen = (p) => { const a = p.a || {}; return a.enabled !== false && !(a.eligible_from && Date.parse(a.eligible_from) > now) && !(a.eligible_until && Date.parse(a.eligible_until) < now); };
  // Site offers (owner 6.152) open to marketers join the same carousel.
  const SO = require('../site/offers');
  const siteOffers = [...await SO.portalOffers('ar'), ...await SO.portalOffers('en')]
    .map(r => ({ slug: null, href: r.path, lang: r.lang, category: { ar: SO.SECTION_LABEL[r.section].ar, en: SO.SECTION_LABEL[r.section].en },
      title: r.service_name, text: r.summary || '', image: r.image_url, imageAlt: r.service_name, at: new Date(r.updated_at).getTime() / 1000 }));
  const open = pages.filter(isOpen).length + siteOffers.length;
  // The newest open campaigns, shown as cards in the "promote" section (title and summary from the page card).
  const campaigns = [...pages.filter(isOpen)
    .map(p => ({ slug: p.slug, href: null, lang: p.lang, category: p.category, title: p.title, text: (p.card && p.card.summary) || p.summary, image: (p.card && p.card.cover) || (p.social && p.social.image) || null, imageAlt: (p.card && p.card.cover_alt) || (p.social && p.social.image_alt) || '', at: p.at })),
    ...siteOffers].sort((a, b) => (b.at || 0) - (a.at || 0))
    .filter(x => x.title && (x.text || x.href));
  const cats = (await query(`SELECT DISTINCT c.name_ar, c.name_en FROM landing_pages p JOIN landing_categories c ON c.id=p.category_id WHERE p.status='published' AND p.visibility='public'`)).rows;
  const auto = ((await getSetting({ query }, 'hub_affiliate')) || {}).approval_mode === 'auto';
  const fin = (await getSetting({ query }, 'finance')) || {};
  const minW = Number(fin.min_withdrawal) > 0 ? Number(fin.min_withdrawal) : 100;
  return { days: pol ? pol.window_days : 90, open, cats, campaigns, auto, minW };
}

// "What you promote" (owner 6.118): elegant carousel of the open offers in this language
// (newest first, up to 9) reusing the offers-hub card + scroll-snap carousel (arrows, dots,
// swipe, RTL, reduced motion via landing.js), each card carrying the offer image, with a
// "browse all offers" button below linking to the public offers hub. A short paragraph when
// none is open yet. Never an empty heading.
function promoteSection(L, c, o, f, fill) {
  const heading = o.heading || c.promote;
  const intro = o.intro ? fill(o.intro) : c.promoteIntro(f.open);
  const mine = (f.campaigns || []).filter(x => x.lang === L).slice(0, 9);
  const hub = L === 'en' ? '/landing/en/' : '/landing/';
  if (!mine.length) {
    return { id: 'promote', type: 'rich_text', variant: 'narrow', props: { eyebrow: c.promoteK, heading, paragraphs: [intro,
      ...(f.cats.length ? [f.cats.map(x => (L === 'en' ? x.name_en : x.name_ar)).filter(Boolean).join(' · ')] : [])] } };
  }
  const card = (x) => `<article class="lpx-hcard">
  <a class="lpx-hcard-media" href="${esc(x.href || `/landing/${x.slug}/`)}" tabindex="-1" aria-hidden="true">${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" width="1200" height="630">` : `<span class="lpx-hcard-ph">${icon('layers')}</span>`}</a>
  <div class="lpx-hcard-body">
    ${x.category && x.category[L] ? `<p class="lpx-hcard-meta"><span>${esc(String(x.category[L]).slice(0, 60))}</span></p>` : ''}
    <h3><a href="${esc(x.href || `/landing/${x.slug}/`)}">${esc(String(x.title).slice(0, 90))}</a></h3>
    <p>${esc(String(x.text).slice(0, 300))}</p>
    <a class="lpx-hcard-cta" href="${esc(x.href || `/landing/${x.slug}/`)}">${esc(c.open)} ${icon('arrow', 'lp-ic lp-ic-arrow')}</a>
  </div></article>`;
  return { id: 'promote', html: () => `<div class="wrap"><div class="lp-head"><p class="eyebrow">${esc(c.promoteK)}</p><h2 id="lpx-aff-offers-title">${esc(heading)}</h2><p>${esc(intro.slice(0, 400))}</p></div>
<div class="lpx-aff-offers" data-lpx-feat>
  ${mine.length > 1 ? `<div class="lpx-feat-nav lpx-aff-offers-nav"><button class="lpx-feat-btn" type="button" data-feat-prev aria-label="${esc(c.offerPrev)}" aria-controls="lpx-aff-offers-track">${icon('arrow')}</button><button class="lpx-feat-btn" type="button" data-feat-next aria-label="${esc(c.offerNext)}" aria-controls="lpx-aff-offers-track">${icon('arrow')}</button></div>` : ''}
  <div class="lpx-feat-track" id="lpx-aff-offers-track" tabindex="0" role="region" aria-labelledby="lpx-aff-offers-title">${mine.map(card).join('')}</div>
  ${mine.length > 1 ? `<div class="lpx-feat-dots">${mine.map((x, i) => `<button class="lpx-feat-dot${i === 0 ? ' is-on' : ''}" type="button" data-feat-dot="${i}" aria-label="${esc(c.offerGo(i + 1, mine.length))}"${i === 0 ? ' aria-current="true"' : ''}></button>`).join('')}</div>` : ''}
</div>
<p class="lpx-aff-offers-all"><a class="btn btn-primary" href="${hub}">${esc(c.browseAll)} ${icon('arrow', 'lp-ic lp-ic-arrow')}</a></p>
</div>` };
}

// The referral card in the hero: an illustrative link (example code) and the live journey, animated in CSS.
function refVisual(L, c, f, steps) {
  const fill = (x) => String(x).replace(/\{days\}/g, f.days);
  return `<div class="lpx-ref" role="img" aria-label="${esc(c.refAria)}">
<div class="lpx-ref-link"><span class="lpx-ref-k">${icon('link', 'lp-ic')}${esc(c.refK)}</span><code dir="ltr">nx.sa/landing/…<b>?ref=NX-A1048</b></code><span class="lpx-ref-copy" aria-hidden="true"><i>${esc(c.refCopy)}</i><i>${icon('check', 'lp-ic')}${esc(c.refCopied)}</i></span></div>
<ol class="lpx-ref-steps">${steps.map((x, i) => `<li style="--i:${i}"><span class="lpx-ref-n mono">${String(i + 1).padStart(2, '0')}</span><div><p class="lpx-ref-t">${esc(x.title)}</p>${x.text ? `<p class="lpx-ref-c">${esc(x.text)}</p>` : ''}</div></li>`).join('')}</ol>
<span class="lpx-ref-chip lpx-ref-chip-a">${icon('clock', 'lp-ic')}${esc(fill(c.refWindow))}</span><span class="lpx-ref-chip lpx-ref-chip-b">${icon('lock', 'lp-ic')}${esc(c.refFirst)}</span></div>`;
}

// Interactive simulator: the three outcomes come from the live attribution rules.
function simulator(L, c, o, f) {
  const t = c.sim; const fill = (x) => String(x).replace(/\{days\}/g, f.days);
  const max = Math.max(120, f.days * 2);
  const out = (k, [h, x], ic) => `<div class="lpx-sim-r lpx-sim-${k}" data-state="${k}"${k === 'ok' ? '' : ' hidden'}><span class="lpx-sim-ic">${icon(ic, 'lp-ic')}</span><div><h3>${esc(h)}</h3><p>${esc(fill(x))}</p></div></div>`;
  return `<div class="wrap"><div class="lp-head"><p class="eyebrow">${esc(o.eyebrow || t.k)}</p><h2>${esc(o.heading || t.h)}</h2><p>${esc(fill(o.intro || t.intro))}</p></div>
<div class="lpx-sim" data-lpx-sim data-days="${f.days}" data-max="${max}" style="--w:${(f.days / max).toFixed(4)}">
<div class="lpx-sim-ctl"><label class="lpx-sim-day"><span>${esc(t.day)}</span><span class="lpx-sim-val"><output>${Math.round(f.days / 3)}</output> ${esc(t.unit)}</span>
<input type="range" min="1" max="${max}" value="${Math.round(f.days / 3)}" aria-label="${esc(t.day)}"></label>
<fieldset class="lpx-sim-other"><legend>${esc(t.other)}</legend><label><input type="radio" name="lpx-sim-other" value="0" checked><span>${esc(t.no)}</span></label><label><input type="radio" name="lpx-sim-other" value="1"><span>${esc(t.yes)}</span></label></fieldset></div>
<div class="lpx-sim-track" aria-hidden="true"><div class="lpx-sim-win"><span>${esc(t.win)} · ${f.days}</span></div><i class="lpx-sim-pin"></i><div class="lpx-sim-axis"><span>${esc(t.axis0)}</span><span class="mono">${f.days}</span><span class="mono">${max}</span></div></div>
<div class="lpx-sim-out" aria-live="polite">${out('ok', t.ok, 'check')}${out('late', t.late, 'clock')}${out('first', t.first, 'users')}</div>
</div></div>`;
}

// Wallet journey simulation (owner 6.106): referral -> commission states -> withdrawal -> transfer,
// animated in CSS like the hero referral card. Minimum comes from live finance settings.
function walletSection(L, c, o, f) {
  const w = c.wallet;
  return `<div class="wrap"><div class="lp-head lpx-wallet-head"><p class="eyebrow">${esc(o.eyebrow || w.k)}</p><h2>${esc(o.heading || w.h)}</h2><p>${esc(o.intro || w.intro)}</p></div>
<div class="lpx-wallet">
<ol class="lpx-wallet-flow">${w.flow.map((x, i) => `<li style="--i:${i}"><span class="lpx-ref-n mono">${String(i + 1).padStart(2, '0')}</span><span>${esc(x)}</span></li>`).join('')}</ol>
<div class="lpx-wallet-states">${w.states.map(([t, x], i) => `<div class="lpx-wallet-state" style="--i:${i}"><span class="lpx-wallet-dot"></span><h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join('')}</div>
<p class="lpx-wallet-note">${icon('wallet', 'lp-ic')}${esc(w.min)} · ${esc(w.iban)} ${esc(w.hold)}</p>
</div></div>`;
}

function sections(L, c, ov, f) {
  const fill = (s) => String(s).replace(/\{days\}/g, f.days);
  const base = L === 'en' ? '/affiliate/en' : '/affiliate';
  const so = ov.sections || {};
  const o = (id) => so[id] || {};
  const reg = { label: o('hero').register_label || c.register, action: 'link', href: `/affiliate/register${L === 'en' ? '?lang=en' : ''}`, goal: 'affiliate_signup' };
  const login = { label: o('hero').login_label || c.login, action: 'link', href: `/affiliate/login${L === 'en' ? '?lang=en' : ''}` };
  const keep = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined));
  const faqDefault = c.faqItems(f.days).map(([q, a]) => ({ q, a }));
  const faqExtra = [...(o('faq').items || []), ...(ov.extra_faq || [])];
  const headline = ov.hero_headline || c.headline;
  const hl = o('hero').highlight || (ov.hero_headline ? undefined : c.highlight);
  const steps = o('hero').visual_steps || c.journey(f.days).map(([title, text]) => ({ title, text }));
  const heroV = o('hero').variant || 'cinematic';
  const rules = c.rulesItems(f.days);
  const portalItems = o('portal').items || [c.kitItem, ...c.portalItems].map(([icon, title, text]) => ({ icon, title, text }));
  const fit = o('fit'); const F = c.fit;
  const hub = { label: F.hub, action: 'link', href: L === 'en' ? '/landing/en/' : '/landing/' };
  const S = [
    { id: 'hero', type: 'hero', variant: heroV, props: keep({ eyebrow: o('hero').eyebrow || c.eyebrow, headline, highlight: hl, subheadline: fill(ov.hero_subheadline || c.sub),
      value_points: (o('hero').value_points || c.points).map(fill), primary_cta: reg, secondary_cta: login,
      visual_title: o('hero').visual_title || c.journeyTitle, visual_steps: steps }), media: heroV === 'cinematic' ? refVisual(L, c, f, steps) : null },
    { id: 'pulse', type: 'ticker', variant: 'marquee', props: { items: (o('pulse').items || c.pulse).map(x => fill(x).slice(0, 50)) } },
    { id: 'how', type: 'how_it_works', variant: o('how').variant || 'timeline', props: keep({ eyebrow: c.howK, heading: o('how').heading || c.how, intro: o('how').intro, steps: o('how').steps || c.steps.map(([title, text]) => ({ title, text })) }) },
    { id: 'rules', type: 'tabs', variant: 'pills', props: keep({ eyebrow: c.rulesK, heading: o('rules').heading || c.rules, intro: o('rules').intro, items: rules.map(([ic, title, text], i) => ({ label: c.rulesTabs[i], icon: ic, title, text })) }) },
    { id: 'simulator', html: (ctx) => simulator(L, c, o('simulator'), f) },
    promoteSection(L, c, o('promote'), f, fill),
    { id: 'portal', type: o('portal').variant ? 'benefits' : 'features', variant: o('portal').variant || 'bento', props: keep({ eyebrow: c.portalK, heading: o('portal').heading || c.portal, intro: o('portal').intro, items: portalItems }) },
    { id: 'wallet', html: (ctx) => walletSection(L, c, o('wallet'), f) },
    { id: 'fit', type: 'qualifier', variant: 'quiz', props: { eyebrow: fit.eyebrow || F.k, heading: fit.heading || F.h, intro: fit.intro || F.intro, restart_label: F.restart,
      questions: fit.questions && fit.outcomes ? fit.questions : F.qs.map(([q, opts]) => ({ q, options: opts.map(([label, points]) => ({ label, points })) })),
      outcomes: fit.questions && fit.outcomes ? fit.outcomes : F.outs.map(([min, title, text, cta]) => ({ min, title, text, cta: cta === 'reg' ? reg : hub })) } },
    { id: 'commission', type: 'rich_text', variant: 'narrow', props: { eyebrow: c.commissionK, heading: o('commission').heading || c.commission, paragraphs: [ov.commission_text || c.commissionDefault, ...(ov.payout_text ? [ov.payout_text] : []),
      L === 'en' ? `[${c.terms}](${base}/terms/)` : `[${c.terms}](/affiliate/terms/)`] } },
    { id: 'faq', type: 'faq', variant: 'accordion', props: { eyebrow: c.faqK, heading: o('faq').heading || c.faq, items: [...(o('faq').replace_defaults && faqExtra.length >= 2 ? [] : faqDefault), ...faqExtra].slice(0, 12).map(x => ({ q: fill(x.q), a: fill(x.a) })) } },
    { id: 'start', type: 'cta_banner', variant: 'primary', props: { heading: o('start').heading || c.final, text: o('start').text || c.finalText, primary_cta: reg, secondary_cta: login } },
    ...(ov.custom_sections || []),
  ].filter(s => !(ov.hidden || []).includes(s.id));
  const order = ov.order || [];
  const rank = (s) => { const i = order.indexOf(s.id); return i === -1 ? order.length + S.indexOf(s) : i; };
  return S.sort((a, b) => (a.id === 'hero' ? -1 : b.id === 'hero' ? 1 : rank(a) - rank(b)));
}

// The campaign design system (page.css) inside the main site's own header and footer (owner 6.27):
// /affiliate is part of nx.sa, so it shares the site's navigation (nav.bar) and footer.
function shell(L, { title, description, canonical, alternates = [], ld = [], body, robots = 'index, follow', switchTo = null, image = null, dark = true }) {
  const ctx = { lang: L, siteUrl: siteUrl(), contact: {} };
  const other = switchTo || (L === 'en' ? '/affiliate/' : '/affiliate/en/');
  const c = COPY[L]; const q = L === 'en' ? '?lang=en' : '';
  const site = siteShell.chrome(L, { switchTo: other, analytics: !/noindex/.test(robots),
    cta: [{ href: `/affiliate/login${q}`, label: L === 'en' ? 'Affiliate login' : 'دخول المسوقين', aff: true }, { href: `/affiliate/register${q}`, label: L === 'en' ? 'Join as affiliate' : 'سجّل كمسوّق', primary: true, aff: true }] });
  return `<!doctype html>
<html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}">
<head>
${headTags({ ctx, title, description, canonical, robots, og: { title, description, ...(image ? { image } : {}) }, alternates, ld,
    chromeHead: [site.head, LPX_FONTS].filter(Boolean).join('\n'), extraCss: pageCss() })}
</head>
<body class="${themeClasses({})} lpx lpx-aff lpx-sitechrome${dark ? ' lpx-darktop' : ''}" data-lp-lang="${L}">
${site.bodyOpen}
<div class="lpx-progress" aria-hidden="true"><span></span></div>
<main id="main">
${body}
</main>
${site.footer}
${site.script}
<script src="/landing/_a/landing.js?v=${ASSET_V}" defer></script>
</body>
</html>`;
}
const breadcrumb = (L, trail) => ({ '@type': 'BreadcrumbList', itemListElement: [[L === 'en' ? 'Home' : 'الرئيسية', `${siteUrl()}/${L}/`], ...trail]
  .map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });
const siteUrl = () => (process.env.SITE_URL || 'https://nx.sa').replace(/\/$/, '');
function renderSections(list, ctx) {
  return list.map(s => {
    if (s.html) return `<section id="${esc(s.id)}" class="lp-s lp-s-${esc(s.id)} lp-bg-auto lp-al-auto lp-sp-md" data-lp-section="${esc(s.id)}">${s.html(ctx)}</section>`;
    const st = s.style || {};
    const bg = st.background || 'auto';
    const al = st.align || (s.type === 'cta_banner' ? 'center' : 'auto');
    const hide = (st.hide_on || []).map(x => ` lp-hide-${x}`).join('');
    const inner = REGISTRY.get(s.type).render(s.props, s, s.media ? { ...ctx, heroMedia: s.media } : ctx);
    return `<section id="${esc(s.id)}" class="lp-s lp-s-${s.type} lp-bg-${bg} lp-al-${al} lp-sp-${st.spacing || 'md'}${hide}" data-lp-section="${s.type}">${inner}</section>`;
  }).join('\n');
}

// content: the stored /affiliate content ({ar, en}); preview renders a draft with noindex.
async function renderProgram(L, { content, preview = false } = {}) {
  const key = `program:${L}`;
  if (!preview) { const hit = cache.get(key); if (hit && hit.gen === gen && Date.now() - hit.at < 300e3) return hit.html; }
  const ov = ((content !== undefined ? content : await getSetting({ query }, 'affiliate_page')) || {})[L] || {};
  const f = await liveFacts();
  const c = copyFor(L, f.auto);
  const list = sections(L, c, ov, f);
  const ctx = { lang: L, siteUrl: siteUrl(), contact: {}, knowledge: new Map(), forms: new Map() };
  const canonical = `${siteUrl()}${L === 'en' ? '/affiliate/en/' : '/affiliate/'}`;
  const description = (ov.seo_description || ov.hero_subheadline || c.sub).replace(/\{days\}/g, f.days).slice(0, 300);
  const title = ov.seo_title || `${c.title} | NX Solutions`;
  const faq = list.find(s => s.type === 'faq' && s.id === 'faq');
  const html = shell(L, { title, description, canonical, image: ov.og_image || null, robots: preview ? 'noindex, nofollow' : 'index, follow',
    alternates: [{ lang: 'ar', href: `${siteUrl()}/affiliate/` }, { lang: 'en', href: `${siteUrl()}/affiliate/en/` }, { lang: 'x-default', href: `${siteUrl()}/affiliate/` }],
    ld: [{ '@context': 'https://schema.org', '@graph': [organization(siteUrl()),
      { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: c.title, description, inLanguage: L, publisher: { '@id': `${siteUrl()}/#organization` }, about: { '@id': `${siteUrl()}/#organization` } },
      breadcrumb(L, [[c.title, canonical]]),
      ...(faq ? [{ '@type': 'FAQPage', mainEntity: faq.props.items.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') } })) }] : [])] }],
    dark: (list[0] && list[0].variant) === 'cinematic', body: renderSections(list, ctx) });
  if (!preview) cache.set(key, { gen, at: Date.now(), html });
  return html;
}

async function renderTerms(L) {
  const t = (await query(`SELECT * FROM affiliate_terms WHERE is_current`)).rows[0];
  const c = COPY[L];
  const text = t ? (L === 'en' ? t.lang_en : t.lang_ar) : '';
  // Structured legal layout (owner 6.107): ## headings become numbered sections with a
  // table of contents; plain lines stay paragraphs, so older plain-text versions still render.
  const secs = []; let cur = null;
  for (const line of text.split(/\n+/).map(x => x.trim()).filter(Boolean)) {
    if (line.startsWith('## ')) { cur = { title: line.slice(3).trim(), lines: [] }; secs.push(cur); }
    else if (cur) cur.lines.push(line);
    else { cur = { title: '', lines: [line] }; secs.push(cur); }
  }
  // Creative legal layout matching /ar/legal/terms (owner 6.111): dark dotted hero with
  // rings art, sticky numbered contents rail, summary card, numbered clause cards,
  // related-documents cards and an ask banner. Heading scale stays the compact
  // legal-document hierarchy from owner 6.110. Content/version/routes unchanged.
  const titled = secs.filter(x => x.title);
  const toc = titled.map((x, i) => `<li><a href="#term-${i + 1}"><span>${i + 1}</span>${esc(x.title)}</a></li>`).join('');
  let n = 0;
  const bodySecs = secs.map((x) => {
    const paras = x.lines.map(p => `<p>${esc(p)}</p>`).join('');
    if (!x.title) return `<section class="lpx-term-s">${paras}</section>`;
    n += 1;
    return `<section class="lpx-term-s" id="term-${n}"><h2 class="lpx-term-h"><span class="lpx-term-n">${n}</span>${esc(x.title)}</h2>${paras}</section>`;
  }).join('');
  const chips = L === 'en'
    ? ['90-day attribution window', 'Commission on collected amounts', 'Wallet, holds and withdrawals', 'Saudi governing law']
    : ['نافذة نسبة 90 يوما', 'عمولة على المبالغ المحصلة', 'محفظة وحجز وسحب', 'القانون السعودي الحاكم'];
  const ui = L === 'en'
    ? { crumbHome: 'Home', kicker: 'Policies and compliance', contents: 'Contents', summary: 'In short',
        summaryNote: 'This summary is for clarity; the full text below is the reference.',
        updated: 'Version', related: 'Related documents', ask: 'A question about this document?', askText: 'Write to us and we will clarify what you need.', contact: 'Contact us',
        docs: [['Privacy policy', 'What data we collect, why, and your rights in it.', '/en/legal/privacy/'],
               ['Terms of use', 'The general terms for using the NX Solutions website.', '/en/legal/terms/'],
               ['Affiliate program', 'Offers, your tracked links, wallet and withdrawals.', '/affiliate/en/']] }
    : { crumbHome: 'الرئيسية', kicker: 'السياسات والامتثال', contents: 'المحتويات', summary: 'باختصار',
        summaryNote: 'هذا الملخص للتوضيح، والنص الكامل أدناه هو المرجع.',
        updated: 'الإصدار', related: 'وثائق ذات صلة', ask: 'عندك سؤال عن هذه الوثيقة؟', askText: 'راسلنا وسنوضح لك ما تحتاجه.', contact: 'تواصل معنا',
        docs: [['سياسة الخصوصية', 'ما البيانات التي نجمعها، ولماذا، وكيف نحميها، وحقوقك فيها.', '/ar/legal/privacy/'],
               ['شروط الاستخدام', 'الشروط العامة لاستخدام موقع NX Solutions.', '/ar/legal/terms/'],
               ['برنامج التسويق بالعمولة', 'العروض وروابطك المتتبعة والمحفظة والسحب.', '/affiliate/']] };
  const docIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 12h6M10 16h6"/></svg>';
  const body = `<section class="lpx-term-hero"><span class="lpx-term-grid-bg" aria-hidden="true"></span><div class="wrap lpx-term-hero-in">
<div><nav class="lpx-term-crumb" aria-label="breadcrumb"><a href="/${L}/">${esc(ui.crumbHome)}</a><span aria-hidden="true">/</span><a href="${L === 'en' ? '/affiliate/en/' : '/affiliate/'}">${esc(c.title)}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(c.terms)}</span></nav>
<span class="lpx-term-kicker">${esc(ui.kicker)}</span>
<div class="lp-head lpx-terms-head"><h1>${esc(c.terms)}</h1></div>
${t ? `<div class="lpx-term-meta"><span><b>${esc(ui.updated)}:</b> v${esc(t.version)}</span><span><time datetime="${new Date(t.created_at).toISOString().slice(0, 10)}">${new Date(t.created_at).toISOString().slice(0, 10)}</time></span></div>` : ''}</div>
<div class="lpx-term-art" aria-hidden="true"><span class="lpx-term-ring r1"></span><span class="lpx-term-ring r2"></span><span class="lpx-term-ring r3"></span>${docIcon.replace('<svg', '<svg class="lpx-term-art-ic"')}</div>
</div></section>
<section class="lpx-term-body"><div class="wrap lpx-term-grid">
${toc ? `<aside class="lpx-term-rail"><div class="lpx-term-rail-in"><p class="lpx-term-rail-h">${esc(ui.contents)}</p><ol class="lpx-term-toc">${toc}</ol></div></aside>` : ''}
<article class="lpx-term-doc">
<div class="lpx-term-sum"><p class="lpx-term-sum-h">${esc(ui.summary)}</p><ul>${chips.map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="lpx-term-sum-n">${esc(ui.summaryNote)}</p></div>
<div class="lp-prose lpx-terms">${bodySecs}</div>
<p class="lpx-term-cta"><a class="btn btn-primary" href="/affiliate/register${L === 'en' ? '?lang=en' : ''}">${esc(c.register)}</a>
<a class="btn btn-ghost" href="/affiliate/login${L === 'en' ? '?lang=en' : ''}">${esc(c.login)}</a></p>
</article></div></section>
<section class="lpx-term-more-s"><div class="wrap">
<h2 class="lpx-term-more-h">${esc(ui.related)}</h2>
<div class="lpx-term-more">${ui.docs.map(d => `<a class="lpx-term-m" href="${d[2]}">${docIcon}<b>${esc(d[0])}</b><span>${esc(d[1])}</span></a>`).join('')}</div>
<div class="lpx-term-ask"><div><b>${esc(ui.ask)}</b><p>${esc(ui.askText)}</p></div><a href="/${L}/contact/">${esc(ui.contact)}</a></div>
</div></section>`;
  const canonical = `${siteUrl()}${L === 'en' ? '/affiliate/en/terms/' : '/affiliate/terms/'}`;
  const description = L === 'en' ? 'Terms of the NX Solutions affiliate program: who can join, how referrals are attributed, when a commission is earned and how it is paid.'
    : 'شروط برنامج NX Solutions للتسويق بالعمولة: من يمكنه الانضمام، وكيف تُنسب الإحالات، ومتى تُستحق العمولة وكيف تُصرف.';
  const progUrl = `${siteUrl()}${L === 'en' ? '/affiliate/en/' : '/affiliate/'}`;
  return shell(L, { title: `${c.terms} | NX Solutions`, description, canonical, body, dark: true, crumb: c.terms, switchTo: L === 'en' ? '/affiliate/terms/' : '/affiliate/en/terms/',
    alternates: [{ lang: 'ar', href: `${siteUrl()}/affiliate/terms/` }, { lang: 'en', href: `${siteUrl()}/affiliate/en/terms/` }, { lang: 'x-default', href: `${siteUrl()}/affiliate/terms/` }],
    ld: [{ '@context': 'https://schema.org', '@graph': [organization(siteUrl()),
      { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: c.terms, description, inLanguage: L, publisher: { '@id': `${siteUrl()}/#organization` },
        ...(t ? { dateModified: new Date(t.created_at).toISOString(), version: String(t.version) } : {}) },
      breadcrumb(L, [[c.title, progUrl], [c.terms, canonical]])] }] });
}

module.exports = { PAGE_SCHEMA, BUILTIN, CUSTOM_TYPES, mergePage, validatePage, prune, renderProgram, renderTerms, bump, COPY, shell };
