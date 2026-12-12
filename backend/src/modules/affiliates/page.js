'use strict';
/* Public affiliate program page at /affiliate (Spec §34; owner decision D-14).
 * Built from the landing component library so it follows the same design, CRO,
 * SEO and accessibility standards. Program rules (90-day window, when a referral
 * is successful, fraud rules) come from live configuration, never typed copy.
 * Commission figures and payout timing appear only when the admin writes them. */
const { query } = require('../../db/pool');
const { getSetting } = require('../../core/settings');
const { REGISTRY } = require('../landing/components/library');
const { headTags, ASSET_V, organization } = require('../landing/render');
const { esc } = require('../landing/html');
const siteShell = require('../../core/site-shell');

const T = (max, min = 1) => ({ type: 'string', minLength: min, maxLength: max });
const LANG = { type: 'object', properties: {
  hero_headline: T(110, 8), hero_subheadline: T(320, 10),
  commission_text: { ...T(600, 10), description: 'Approved commission policy shown publicly. Leave empty until the management approves it (no invented rates).' },
  payout_text: { ...T(600, 10), description: 'Approved payout timing / method. Leave empty until approved.' },
  extra_faq: { type: 'array', maxItems: 6, items: { type: 'object', required: ['q', 'a'], properties: { q: T(200, 4), a: T(800, 1) } } },
} };
const PAGE_SCHEMA = { type: 'object', properties: { ar: LANG, en: LANG } };

let gen = 0; const cache = new Map();
const bump = () => { gen++; cache.clear(); };

const COPY = {
  ar: {
    title: 'برنامج NX للتسويق بالعمولة', crumbs: 'التسويق بالعمولة',
    headline: 'سوّق حلول NX واحصل على عمولة عن كل عميل يدفع',
    sub: 'انضم لبرنامج NX للتسويق بالعمولة: رابط خاص لكل حملة، وتتبع شفاف لمدة {days} يوما، ولوحة تعرض لك زياراتك وإحالاتك أولا بأول.',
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
    promote: 'ماذا تسوّق', promoteIntro: (n) => n ? `حاليا ${n} صفحة هبوط متاحة للتسويق، وتظهر أي حملة جديدة في لوحتك تلقائيا فور نشرها.` : 'تظهر كل حملة جديدة في لوحتك تلقائيا فور نشرها.',
    portal: 'لوحة المسوق', portalItems: [
      ['layers', 'مكتبة التسويق', 'كل الحملات المتاحة في بطاقات، مع رابطك الخاص لكل صفحة ومعاينتها.'],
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
    terms: 'شروط البرنامج', privacy: 'سياسة الخصوصية', other: 'English',
  },
  en: {
    title: 'NX Affiliate Program', crumbs: 'Affiliate program',
    headline: 'Promote NX solutions and earn a commission on every paying customer',
    sub: 'Join the NX affiliate program: a personal link for every campaign, transparent {days}-day tracking, and a dashboard that shows your visits and referrals as they happen.',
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
    promote: 'What you promote', promoteIntro: (n) => n ? `${n} landing pages are open to affiliates right now, and every new campaign appears in your dashboard as soon as it is published.` : 'Every new campaign appears in your dashboard as soon as it is published.',
    portal: 'Your affiliate dashboard', portalItems: [
      ['layers', 'Marketing library', 'Every open campaign as a card, with your personal link and a preview.'],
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
    terms: 'Program terms', privacy: 'Privacy policy', other: 'العربية',
  },
};

async function liveFacts() {
  const pol = (await query(`SELECT window_days FROM attribution_policies WHERE is_current`)).rows[0];
  const pages = (await query(`SELECT published_snapshot->'affiliate' AS a FROM landing_pages WHERE status='published' AND visibility='public' AND (expires_at IS NULL OR expires_at > now())`)).rows;
  const now = Date.now();
  const open = pages.filter(p => { const a = p.a || {}; return a.enabled !== false && !(a.eligible_from && Date.parse(a.eligible_from) > now) && !(a.eligible_until && Date.parse(a.eligible_until) < now); }).length;
  const cats = (await query(`SELECT DISTINCT c.name_ar, c.name_en FROM landing_pages p JOIN landing_categories c ON c.id=p.category_id WHERE p.status='published' AND p.visibility='public'`)).rows;
  return { days: pol ? pol.window_days : 90, open, cats };
}

function sections(L, c, ov, f) {
  const fill = (s) => s.replace('{days}', f.days);
  const base = L === 'en' ? '/affiliate/en' : '/affiliate';
  const reg = { label: c.register, action: 'link', href: `/affiliate/register${L === 'en' ? '?lang=en' : ''}`, goal: 'affiliate_signup' };
  const login = { label: c.login, action: 'link', href: `/affiliate/login${L === 'en' ? '?lang=en' : ''}` };
  const S = [
    { id: 'hero', type: 'hero', variant: 'centered', props: { headline: ov.hero_headline || c.headline, subheadline: fill(ov.hero_subheadline || c.sub), primary_cta: reg, secondary_cta: login } },
    { id: 'how', type: 'how_it_works', variant: 'steps', props: { heading: c.how, steps: c.steps.map(([title, text]) => ({ title, text })) } },
    { id: 'rules', type: 'features', variant: 'grid', props: { heading: c.rules, items: c.rulesItems(f.days).map(([icon, title, text]) => ({ icon, title, text })) } },
    { id: 'promote', type: 'rich_text', variant: 'narrow', props: { heading: c.promote, paragraphs: [c.promoteIntro(f.open), ...(f.cats.length ? [f.cats.map(x => (L === 'en' ? x.name_en : x.name_ar)).filter(Boolean).join(' · ')] : [])] } },
    { id: 'portal', type: 'benefits', variant: 'grid', props: { heading: c.portal, items: c.portalItems.map(([icon, title, text]) => ({ icon, title, text })) } },
    { id: 'commission', type: 'rich_text', variant: 'narrow', props: { heading: c.commission, paragraphs: [ov.commission_text || c.commissionDefault, ...(ov.payout_text ? [ov.payout_text] : []),
      L === 'en' ? `[${c.terms}](${base}/terms/)` : `[${c.terms}](/affiliate/terms/)`] } },
    { id: 'faq', type: 'faq', variant: 'accordion', props: { heading: c.faq, items: [...c.faqItems(f.days).map(([q, a]) => ({ q, a })), ...(ov.extra_faq || [])] } },
    { id: 'start', type: 'cta_banner', variant: 'primary', props: { heading: c.final, text: c.finalText, primary_cta: reg, secondary_cta: login } },
  ];
  return S;
}

function shell(L, { title, description, canonical, alternates = [], ld = [], body, robots = 'index, follow', switchTo = null }) {
  const c = COPY[L];
  const ctx = { lang: L, siteUrl: siteUrl(), contact: {} };
  const other = L === 'en' ? '/affiliate/' : '/affiliate/en/';
  const site = siteShell.chrome(L, { switchTo: switchTo || other, analytics: !/noindex/.test(robots) });
  return `<!doctype html>
<html lang="${L}" dir="${L === 'ar' ? 'rtl' : 'ltr'}">
<head>
${headTags({ ctx, title, description, canonical, robots, og: { title, description }, alternates, ld, chromeHead: site.head })}
</head>
<body class="lp lp-site lp-art-enterprise_corporate lp-scheme-light lp-accent-brand lp-type-standard lp-density-comfortable lp-corners-soft lp-anim" data-lp-lang="${L}">
${site.bodyOpen}
<nav class="lp-crumbs wrap" aria-label="breadcrumb"><a href="/${L}/">${L === 'en' ? 'Home' : 'الرئيسية'}</a><span aria-hidden="true">/</span><a href="${L === 'en' ? '/affiliate/en/' : '/affiliate/'}">${esc(c.crumbs)}</a><span aria-hidden="true">/</span><a href="/affiliate/login${L === 'en' ? '?lang=en' : ''}">${esc(c.login)}</a></nav>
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
  return list.map(s => `<section id="${esc(s.id)}" class="lp-s lp-s-${s.type} lp-bg-${s.id === 'rules' || s.id === 'faq' ? 'surface' : 'auto'} lp-al-${s.type === 'hero' || s.type === 'cta_banner' ? 'center' : 'auto'} lp-sp-md" data-lp-section="${s.type}">${REGISTRY.get(s.type).render(s.props, s, ctx)}</section>`).join('\n');
}

async function renderProgram(L) {
  const key = `program:${L}`;
  const hit = cache.get(key); if (hit && hit.gen === gen && Date.now() - hit.at < 300e3) return hit.html;
  const c = COPY[L];
  const ov = ((await getSetting({ query }, 'affiliate_page')) || {})[L] || {};
  const f = await liveFacts();
  const list = sections(L, c, ov, f);
  const ctx = { lang: L, siteUrl: siteUrl(), contact: {}, knowledge: new Map(), forms: new Map() };
  const canonical = `${siteUrl()}${L === 'en' ? '/affiliate/en/' : '/affiliate/'}`;
  const description = (ov.hero_subheadline || c.sub).replace('{days}', f.days).slice(0, 300);
  const faq = list.find(s => s.type === 'faq').props.items;
  const html = shell(L, { title: `${c.title} | NX Solutions`, description, canonical,
    alternates: [{ lang: 'ar', href: `${siteUrl()}/affiliate/` }, { lang: 'en', href: `${siteUrl()}/affiliate/en/` }, { lang: 'x-default', href: `${siteUrl()}/affiliate/` }],
    ld: [{ '@context': 'https://schema.org', '@graph': [organization(siteUrl()),
      { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: c.title, description, inLanguage: L, publisher: { '@id': `${siteUrl()}/#organization` }, about: { '@id': `${siteUrl()}/#organization` } },
      breadcrumb(L, [[c.title, canonical]]),
      { '@type': 'FAQPage', mainEntity: faq.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') } })) }] }],
    body: renderSections(list, ctx) });
  cache.set(key, { gen, at: Date.now(), html });
  return html;
}

async function renderTerms(L) {
  const t = (await query(`SELECT * FROM affiliate_terms WHERE is_current`)).rows[0];
  const c = COPY[L];
  const text = t ? (L === 'en' ? t.lang_en : t.lang_ar) : '';
  const body = `<section class="lp-s lp-sp-md"><div class="wrap lp-narrow"><div class="lp-head"><h1>${esc(c.terms)}</h1>${t ? `<p class="mono">v${esc(t.version)} · ${new Date(t.created_at).toISOString().slice(0, 10)}</p>` : ''}</div>
<div class="lp-prose">${text.split(/\n+/).map(p => `<p>${esc(p)}</p>`).join('')}</div>
<p><a class="btn btn-primary" href="/affiliate/register${L === 'en' ? '?lang=en' : ''}">${esc(c.register)}</a></p></div></section>`;
  const canonical = `${siteUrl()}${L === 'en' ? '/affiliate/en/terms/' : '/affiliate/terms/'}`;
  const description = L === 'en' ? 'Terms of the NX Solutions affiliate program: who can join, how referrals are attributed, when a commission is earned and how it is paid.'
    : 'شروط برنامج NX Solutions للتسويق بالعمولة: من يمكنه الانضمام، وكيف تُنسب الإحالات، ومتى تُستحق العمولة وكيف تُصرف.';
  const progUrl = `${siteUrl()}${L === 'en' ? '/affiliate/en/' : '/affiliate/'}`;
  return shell(L, { title: `${c.terms} | NX Solutions`, description, canonical, body, switchTo: L === 'en' ? '/affiliate/terms/' : '/affiliate/en/terms/',
    alternates: [{ lang: 'ar', href: `${siteUrl()}/affiliate/terms/` }, { lang: 'en', href: `${siteUrl()}/affiliate/en/terms/` }, { lang: 'x-default', href: `${siteUrl()}/affiliate/terms/` }],
    ld: [{ '@context': 'https://schema.org', '@graph': [organization(siteUrl()),
      { '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: c.terms, description, inLanguage: L, publisher: { '@id': `${siteUrl()}/#organization` },
        ...(t ? { dateModified: new Date(t.created_at).toISOString(), version: String(t.version) } : {}) },
      breadcrumb(L, [[c.title, progUrl], [c.terms, canonical]])] }] });
}

module.exports = { PAGE_SCHEMA, renderProgram, renderTerms, bump, COPY, shell };
