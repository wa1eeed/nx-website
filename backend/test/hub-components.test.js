'use strict';
/* Renderer unit tests for component behaviour that needs no database (landing component library). */
const test = require('node:test');
const assert = require('node:assert/strict');
const { REGISTRY } = require('../src/modules/landing/components/library');

const cta = { label: 'قدّم طلبك الآن', action: 'link', href: '/affiliate/register' };
const hero = (variant, extra = {}) => REGISTRY.get('hero').render({ headline: 'عنوان الصفحة الرئيسي', subheadline: 'سطر داعم', primary_cta: cta, ...extra }, { variant }, { lang: 'ar' });

test('hero: split or showcase without a visual falls back to centered (no empty column)', () => {
  assert.match(hero('split'), /lp-hero-centered/);
  assert.doesNotMatch(hero('split'), /lp-hero-media/);
  assert.match(hero('showcase'), /lp-hero-centered/);
});

test('hero: split with visual_steps renders the numbered journey beside the text', () => {
  const html = hero('split', { visual_title: 'رحلة الإحالة', visual_steps: [{ title: 'زيارة عبر رابطك' }, { title: 'عمولتك', text: 'على المبلغ المحصّل' }] });
  assert.match(html, /lp-hero-split/);
  assert.match(html, /<figure class="lp-journey"/);
  assert.match(html, /01<\/span>.*زيارة عبر رابطك/s);
  assert.match(html, /02<\/span>.*عمولتك/s);
});

test('knowledge-sourced components use the page language fields (label_en on English pages)', () => {
  const entry = { key: 'stat.x', kind: 'statistic', data: { value: '150+', label: 'نظام ومنصة', label_en: 'Systems shipped', as_of: 'ديسمبر 2026', as_of_en: 'December 2026' } };
  const knowledge = new Map([['stat.x', entry]]);
  const render = (lang) => REGISTRY.get('stats').render({ items: [{ source: 'stat.x' }] }, { variant: 'band' }, { lang, knowledge });
  assert.match(render('en'), /Systems shipped/);
  assert.match(render('en'), /December 2026/);
  assert.doesNotMatch(render('en'), /نظام ومنصة/);
  assert.match(render('ar'), /نظام ومنصة/);
});

test('quality gate: urgency detector matches whole words only ("depends on" is not "ends on")', () => {
  const { URGENCY } = require('../src/modules/landing/quality');
  assert.equal(URGENCY.test('The cost depends on the number of sources.'), false);
  assert.equal(URGENCY.test('We are in a rush; hurrying is not urgency copy.'), false);
  assert.equal(URGENCY.test('The offer ends on 31 March.'), true);
  assert.equal(URGENCY.test('Hurry, places are going fast.'), true);
  assert.equal(URGENCY.test('عرض محدود'), true);
});

// ---- interactive components and campaign chrome (owner 6.18) ----
const R = (type, props, s = {}, ctx = {}) => REGISTRY.get(type).render(props, { id: 'x', ...s }, { lang: 'ar', knowledge: new Map(), ...ctx });
const { validateDoc } = require('../src/modules/landing/doc');
const { renderPage, darkTop, partnerBand } = require('../src/modules/landing/render');

test('hero cinematic: highlighted phrase and an animated integration stage', () => {
  const html = hero('cinematic', { headline: 'لا تستبدل نظامك. اربطه كما هو', highlight: 'اربطه كما هو',
    visual_flow: { source: { title: 'نظامك' }, core: { title: 'طبقة NX' }, target: { title: 'فاتورة' }, result: { title: 'معتمدة' } } });
  assert.match(html, /lp-hero-cinematic/);
  assert.match(html, /<span class="lpx-hl">اربطه كما هو<\/span>/);
  assert.match(html, /class="lpx-stage/);
  assert.match(html, /role="img" aria-label="نظامك → طبقة NX → فاتورة → معتمدة"/);
});

test('countdown: needs a public source, renders the live clock and the source link', () => {
  const ok = validateDoc({ sections: [{ id: 'd', type: 'countdown', props: { heading: 'آخر موعد', target: '2027-02-01T00:00:00+03:00', source_label: 'الهيئة', source_url: 'https://zatca.gov.sa/x' } }] });
  assert.equal(ok.length, 0, ok.join('; '));
  const bad = validateDoc({ sections: [{ id: 'd', type: 'countdown', props: { heading: 'آخر موعد', target: '2027-02-01' } }] });
  assert.ok(bad.some(e => /source_url/.test(e)), bad.join('; '));
  const html = R('countdown', { heading: 'آخر موعد', target: '2027-02-01T00:00:00+03:00', source_label: 'الهيئة', source_url: 'https://zatca.gov.sa/x' });
  assert.match(html, /data-lpx-count="2027-01-31T21:00:00.000Z"/);
  assert.match(html, /role="timer"/);
  assert.match(html, /href="https:\/\/zatca.gov.sa\/x" rel="noopener" target="_blank">الهيئة/);
});

test('quality gate: dated offer countdown satisfies urgency without expiring the page (owner 6.167)', () => {
  const { programmaticChecks } = require('../src/modules/landing/quality');
  const doc = { sections: [
    { id: 'packages', type: 'offer', props: { heading: 'عرض لفترة محدودة', deadline_label: 'حتى 12 يناير 2027', cta } },
    { id: 'offer', type: 'countdown', props: { heading: 'تبقى على انتهاء العرض', target: '2027-01-12T23:59:59+03:00', source_label: 'NX Solutions', source_url: 'https://nx.sa/landing/x/#packages', done_text: 'انتهى العرض' } },
  ] };
  const r = programmaticChecks({ slug: 'x', lang: 'ar' }, doc, { knowledgeAll: new Map(), contact: {}, siteUrl: 'https://nx.sa', publishedSlugs: new Set(), otherKeywords: new Map(), forms: new Map() });
  assert.ok(!r.blocking.some(b => b.id === 'urgency_real'), JSON.stringify(r.blocking));
});

test('qualifier: questions as radio groups, outcomes hidden and ordered by threshold', () => {
  const html = R('qualifier', { heading: 'هل تشملك؟', questions: [{ q: 'سؤال أول', options: [{ label: 'نعم', points: 2 }, { label: 'لا', points: -10 }] }, { q: 'سؤال ثان', options: [{ label: 'أ', points: 1 }, { label: 'ب', points: 3 }] }],
    outcomes: [{ min: -50, title: 'لا', text: 'غالبا لا' }, { min: 4, title: 'نعم', text: 'غالبا نعم' }] });
  assert.equal((html.match(/type="radio"/g) || []).length, 4);
  assert.ok(html.indexOf('data-min="4"') < html.indexOf('data-min="-50"'));
  assert.equal((html.match(/class="lpx-out" data-min="[-0-9]+" hidden/g) || []).length, 2);
});

test('tabs: ARIA tablist with one selected tab and linked panels', () => {
  const html = R('tabs', { items: [{ label: 'ERP', title: 'نظام ERP', text: 'نص' }, { label: 'خاص', title: 'نظام خاص', text: 'نص' }] });
  assert.match(html, /role="tablist"/);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(html, /aria-controls="x-p1"/);
  assert.match(html, /id="x-p1" aria-labelledby="x-t1"/);
});

test('ticker and autoplay video: motion markup, muted loop without sound', () => {
  assert.match(R('ticker', { items: ['أ', 'ب', 'ج'] }), /lpx-ticker-in/);
  const v = R('demo_video', { video: { src: 'https://media.nx.sa/a.mp4', title: 'عرض', autoplay: true } });
  assert.match(v, /muted loop playsinline/);
  assert.match(v, /type="video\/mp4"/);
});

test('campaign page: own type system, dark top, partner band for affiliates', () => {
  const doc = { sections: [{ id: 'hero', type: 'hero', variant: 'cinematic', props: { headline: 'عنوان الحملة الرئيسي', subheadline: 'سطر', primary_cta: cta } }], affiliate: { enabled: true } };
  assert.equal(darkTop(doc), true);
  const html = renderPage({ id: 1, slug: 's', lang: 'ar', internal_name: 'x', indexable: true }, doc, { siteUrl: 'https://nx.sa', lang: 'ar', knowledge: new Map(), contact: {}, translations: [], forms: new Map() });
  assert.match(html, /\/landing\/_a\/page\.css/);
  assert.doesNotMatch(html, /\/assets\/css\/nx\.css/);
  assert.match(html, /class="[^"]*lpx lpx-darktop"/);
  assert.match(html, /lpx-partner[\s\S]*href="\/affiliate\/"[\s\S]*#library/);
  // owner 6.27: offer pages end without a footer, like a focused marketing landing page
  assert.doesNotMatch(html, /<footer\b/);
  assert.equal(partnerBand({ affiliate: { enabled: false } }, { lang: 'ar' }), '');
});

test('affiliate share kit: the partner link is filled in or appended', () => {
  const { shareKit } = require('../src/modules/affiliates/service');
  const k = shareKit({ whatsapp: 'شوف هذا {link}', x: 'بدون رابط', email_subject: 'عنوان' }, 'https://nx.sa/landing/s/?ref=AB12');
  assert.equal(k.whatsapp, 'شوف هذا https://nx.sa/landing/s/?ref=AB12');
  assert.equal(k.x, 'بدون رابط\nhttps://nx.sa/landing/s/?ref=AB12');
  assert.equal(k.email_subject, 'عنوان');
  assert.equal(shareKit({ x: 'a' }, null), null);
});

test('affiliate offers auto-derive kit and materials from a new landing page (owner 6.112)', () => {
  const { generatedShareKit, deriveAssets, shareKit } = require('../src/modules/affiliates/service');
  const kit = shareKit(generatedShareKit({ lang: 'ar', title: 'منظومة متكاملة', summary: 'محرك أعمالك.', audience: 'الشركات' }), 'https://nx.sa/landing/t/?ref=AB12');
  assert.match(kit.whatsapp, /منظومة متكاملة/); assert.match(kit.whatsapp, /ref=AB12/);
  for (const ch of ['x','tiktok_snap','instagram','other']) { assert.ok(kit[ch], ch); assert.match(kit[ch], /ref=AB12/); }
  assert.match(kit.tiktok_snap, /#/); assert.match(kit.instagram, /#/);
  assert.ok(kit.x.length <= 280, 'x text fits 280 with link');
  assert.match(kit.email_body, /ref=AB12/);
  const assets = deriveAssets({ card: { cover: 'https://r2.example/cover.jpg' }, social: { image: 'https://r2.example/og.jpg' },
    sections: [{ type: 'hero', props: { video: { src: 'https://r2.example/film.mp4' } } }] }, 'ar');
  assert.deepEqual(assets.map(a => a.kind), ['image', 'image', 'video']);
});

// ---- owner 6.70: conversion kit ----
test('hero agent: live pill only, no avatar/orb element, first event visible, rest hidden (owner 6.104)', () => {
  const agent = { name: 'مساعدك الذكي', events: [{ tag: 'حجز جديد', tone: 'ok', who: 'سلمان', text: 'حجز صيانة بكرة' }, { tag: 'استفسار', text: 'سأل عن السعر' }] };
  const html = hero('cinematic', { agent, visual_flow: { source: { title: 'أ' }, core: { title: 'ب' }, target: { title: 'ج' } } });
  assert.match(html, /<div class="lp-hero-media">.*lpx-stage.*data-lpx-agent/s, 'agent sits under the hero visual');
  assert.doesNotMatch(html, /lpx-orb|lpx-agent-av/);
  assert.match(html, /class="lpx-agent-ev lpx-tone-ok is-on"><span class="lpx-agent-tag">.*حجز جديد.*<b>سلمان<\/b>/s);
  assert.match(html, /lpx-tone-ai"\s*hidden/);
});

test('hero film: red YouTube-like play mark on frame right, expand-with-sound hooks, no orb (owner 6.104)', () => {
  const html = hero('cinematic', { video: { src: 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/film.mp4', poster: 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/film.jpg', title: 'فيلم الشركة' } });
  assert.match(html, /data-lpx-herovid/);
  assert.match(html, /data-lpx-herovid-play[^>]*aria-label="تشغيل الفيديو بالصوت"/);
  assert.match(html, /lpx-herovid-badge/);
  assert.match(html, /data-lpx-herovid-close[^>]*hidden/);
  assert.match(html, /muted loop playsinline[^>]*data-lpx-autoplay/, 'muted preview preserved');
  assert.match(html, / poster="https:\/\/pub-[^"]+\/film\.jpg"/, 'hero poster stays eager (above the fold)');
  const fs = require('fs'); const css = fs.readFileSync(__dirname + '/../src/modules/landing/assets/page.css', 'utf8');
  assert.doesNotMatch(css, /\.lpx-orb\{/);
  assert.match(css, /\.lpx-herovid-play\{[^}]*right:18px/);
  assert.match(css, /\.lpx-herovid-badge\{[^}]*background:#FF0000/);
  assert.match(css, /\.lpx-herovid\.is-open\{transform:scale\(1\.1\)/);
});

test('path picker: each choice carries the sections it hides and the form values it fills', () => {
  const html = REGISTRY.get('path_picker').render({ heading: 'وين وضعك؟', options: [{ label: 'ما عندي موقع', hide: ['smart'], prefill: { current_site: 'social_only' }, note: 'الفيديو الجاي لك' }, { label: 'عندي موقع', hide: ['social'] }] }, { id: 'path' }, { lang: 'ar' });
  assert.match(html, /data-lpx-path/);
  assert.match(html, /data-hide="smart" data-prefill="\{&quot;current_site&quot;:&quot;social_only&quot;\}" data-note="الفيديو الجاي لك"/);
  assert.match(html, /aria-pressed="false" data-hide="social"/);
});

test('quality gate: a path choice may not hide a missing section, the form or the hero', () => {
  const { programmaticChecks } = require('../src/modules/landing/quality');
  const doc = { sections: [
    { id: 'hero', type: 'hero', props: { headline: 'عنوان الصفحة الرئيسي', subheadline: 'سطر داعم', primary_cta: cta } },
    { id: 'path', type: 'path_picker', props: { heading: 'وين وضعك؟', options: [{ label: 'أ', hide: ['ghost'] }, { label: 'ب', hide: ['hero'] }] } }] };
  const r = programmaticChecks({ slug: 'x', lang: 'ar' }, doc, { knowledgeAll: new Map(), contact: {}, siteUrl: 'https://nx.sa', publishedSlugs: new Set(), otherKeywords: new Map(), forms: new Map() });
  const msgs = r.blocking.map(b => b.message).join('\n');
  assert.match(msgs, /hides sections that do not exist: ghost/);
  assert.match(msgs, /must not hide the hero, the form or itself: hero/);
});

test('stories: circles carry the video, poster, CTA and prefill; the thumb falls back to the poster', () => {
  const R = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/';
  const item = (label, extra = {}) => ({ label, title: 'موقع ' + label, video: { src: R + label + '.mp4', poster: R + label + '-p.jpg', title: 'قصة ' + label }, cta: { label: 'أبي موقع مثله', action: 'form', href: 'consult' }, ...extra });
  const html = REGISTRY.get('stories').render({ heading: 'شوف مواقع جاهزة', note: 'نماذج توضيحية', items: [item('clinic', { thumb: R + 'clinic-t.jpg', prefill: { business: 'health' } }), item('salon')] }, { id: 'stories' }, { lang: 'ar' });
  assert.match(html, /data-lpx-stories data-close="إغلاق"/);
  assert.match(html, /data-src="https:\/\/pub-[^"]+\/clinic\.mp4" data-poster="[^"]+clinic-p\.jpg"/);
  assert.match(html, /data-href="#consult" data-cta="أبي موقع مثله" data-prefill="\{&quot;business&quot;:&quot;health&quot;\}"/);
  assert.match(html, /<img src="[^"]+clinic-t\.jpg"/, 'thumb used for the circle');
  assert.match(html, /<img src="[^"]+salon-p\.jpg"/, 'poster used when there is no thumb');
  assert.match(html, /class="lpx-st-note">نماذج توضيحية/);
  assert.equal((html.match(/class="lpx-st"/g) || []).length, 2);
  assert.ok(REGISTRY.get('stories').schema.properties.items.minItems === 2, 'at least two stories');
});

test('demo video preview: muted inline player that loads nothing until seen, with a sound button', () => {
  const html = REGISTRY.get('demo_video').render({ heading: 'فيديو', video: { src: 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/v.mp4', title: 'v', poster: 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/p.jpg' }, preview: true }, {}, { lang: 'ar' });
  assert.match(html, /data-lpx-vprev><video class="lp-video" muted playsinline preload="none"/);
  assert.match(html, /data-poster="https:\/\/pub-[^"]+\/p\.jpg"/, 'below-fold poster deferred to data-poster (speed pass)');
  assert.doesNotMatch(html, / poster=/, 'no eager poster attribute below the fold');
  assert.match(html, /data-lpx-sound>.*شغّل بالصوت/s);
  const plain = REGISTRY.get('demo_video').render({ video: { src: 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/v.mp4', title: 'v' } }, {}, { lang: 'ar' });
  assert.match(plain, /controls preload="none"/, 'without preview the video is unchanged');
});

test('before/after toggle and client badges marquee', () => {
  const ba = REGISTRY.get('before_after').render({ before: { title: 'قبل', points: ['ضياع'] }, after: { title: 'بعد', points: ['ترتيب'] } }, { variant: 'toggle' }, { lang: 'ar' });
  assert.match(ba, /data-lpx-flip data-side="after"/);
  assert.match(ba, /data-card="before".*data-card="after"/s);
  const knowledge = new Map([['logo.a', { data: { name: 'IBP Insure', note: 'منصة وساطة تأمين' } }], ['logo.b', { data: { name: 'نقلة لوجستيك' } }]]);
  const lg = REGISTRY.get('logos').render({ heading: 'منصات بنيناها', items: [{ source: 'logo.a' }, { source: 'logo.b' }] }, { variant: 'badges' }, { lang: 'ar', knowledge });
  assert.match(lg, /lpx-badges-track/);
  assert.match(lg, /lpx-badge-m" aria-hidden="true">IBP<.*<b>IBP Insure<\/b><small>منصة وساطة تأمين<\/small>/s);
  assert.match(lg, /lpx-badges-dup" aria-hidden="true"/, 'second copy for a seamless loop is hidden from screen readers');
  const strip = REGISTRY.get('logos').render({ items: [{ source: 'logo.a' }] }, { variant: 'strip' }, { lang: 'ar', knowledge });
  assert.match(strip, /<div class="lp-logo"><span>IBP Insure<\/span><\/div>/);
  assert.doesNotMatch(strip, /lpx-badge/);
});

test('pricing: one service\'s live packages, "starts at" label, a by-scope package without a currency (owner 6.71)', () => {
  const pricing = new Map([['smart-website', { name: 'الموقع الذكي', currency: 'SAR', note: 'غير شاملة الضريبة', plans: [
    { key: 'presence', name: 'الحضور الذكي', price: '5,900', from: true, features: ['تصميم مخصص'] },
    { key: 'smart', name: 'الموقع الذكي', price: '14,900', from: true, highlight: true },
    { key: 'enterprise', name: 'الشركات', custom: true }] }]]);
  const meet = { label: 'احجز اجتماعاً مع فريقنا', action: 'form', href: 'consult' };
  const html = REGISTRY.get('pricing').render({ service: 'smart-website', cta, custom_cta: meet }, {}, { lang: 'ar', pricing });
  assert.match(html, /<small class="lp-price-from">يبدأ من<\/small> <span class="mono">5,900<\/span>/);
  assert.match(html, /lp-plan is-hi"><p class="lp-plan-badge">/);
  assert.match(html, /<p class="lp-price lp-price-custom">حسب النطاق<\/p>.*احجز اجتماعاً مع فريقنا/s);
  assert.match(html, /lp-pricing-terms">غير شاملة الضريبة/);
  assert.equal(REGISTRY.get('pricing').render({ service: 'missing', cta }, {}, { lang: 'ar', pricing }), '', 'no live prices: nothing rendered');
});

test('simulation: sector-style scenes with rail, typed fields, rows, metrics, log, toast', () => {
  const props = { heading: 'محاكاة', scenes: [
    { label: 'التحقق', title: 'نفاذ يتحقق', text: 'نص', screen_title: 'نظامك', fields: [{ label: 'الهوية', value: '10•••••472' }],
      rows: [{ label: 'اتصال', state: 'done' }, { label: 'تحقق', state: 'live' }], metrics: [{ label: 'طلبات', value: 128, suffix: '' }],
      log: ['POST /verify 200'], toast: { title: 'تم', text: 'اكتمل' } },
    { label: 'النتيجة', title: 'فاتورة', text: 'نص' }] };
  const html = R('simulation', props);
  assert.match(html, /data-lpx-sim2/);
  assert.equal((html.match(/data-go=/g) || []).length, 2);
  assert.match(html, /data-type="10•••••472"/);
  assert.match(html, /data-count="128"/);
  assert.match(html, /data-toast/);
  const ok = validateDoc({ sections: [{ id: 's', type: 'simulation', props }] });
  assert.equal(ok.length, 0, ok.join('; '));
});

test('landing asset version is a content hash so CSS/JS changes bust caches (owner 6.103)', () => {
  const { ASSET_V } = require('../src/modules/landing/render');
  assert.match(ASSET_V, /^[0-9a-f]{12}$/);
  const fs = require('fs'); const path = require('path');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  assert.match(css, /\.lpx-sim2\{/);
  assert.match(css, /scroll-margin-top:112px/);
  assert.match(css, /scroll-padding-top:112px/);
});

test('macbook_scroll: stacked laptops with real screenshots inside the screen frame (owner 6.166)', () => {
  const R2 = 'https://pub-c9deab024d154a8e802f9651f954ec00.r2.dev/hub/landing/business-hub/2026/12/';
  const props = { heading: 'جولة داخل اللوحة', items: [
    { title: 'التحليلات والمؤشرات والعدادات', text: 'تعرف مصدر كل عميل.', image: { src: R2 + 'business-hub-analytics-indicators-67986d7a.webp', alt: 'شاشة تحليلات Business Hub', width: 1920, height: 1200 } },
    { title: 'تقويم المحتوى', image: { src: R2 + 'business-hub-content-calendar-7c0c05fe.webp', alt: 'شاشة تقويم المحتوى', width: 1920, height: 1200 } },
    { title: 'المدونة المؤتمتة', image: { src: R2 + 'business-hub-blog-automation-401924c1.webp', alt: 'شاشة المدونة المؤتمتة', width: 1920, height: 1200 } }] };
  const html = R('macbook_scroll', props, { variant: 'stack' });
  assert.equal((html.match(/data-lpx-mac/g) || []).length, 3, 'three laptops stacked in one section');
  assert.equal((html.match(/lpx-mac-screen"><img/g) || []).length, 3, 'each screenshot inside the screen frame');
  assert.match(html, /business-hub-analytics-indicators-67986d7a\.webp/);
  assert.match(html, /business-hub-content-calendar-7c0c05fe\.webp/);
  assert.match(html, /business-hub-blog-automation-401924c1\.webp/);
  assert.doesNotMatch(html, /waleed@nx\.sa|Buffer request limit/, 'no private or error content in the tour');
  const ok = validateDoc({ sections: [{ id: 'tour', type: 'macbook_scroll', variant: 'stack', props }] });
  assert.equal(ok.length, 0, ok.join('; '));
  // the same frame is reachable from the existing showcase/screenshots sections
  const single = R('product_showcase', { heading: 'التحليلات', image: props.items[0].image }, { variant: 'macbook_scroll' });
  assert.match(single, /lpx-mac-solo[\s\S]*data-lpx-mac/);
  const gallery = R('screenshots', { images: props.items.map(i => ({ ...i.image, caption: i.title })) }, { variant: 'macbook_scroll' });
  assert.equal((gallery.match(/data-lpx-mac/g) || []).length, 3);
  const fs = require('fs'); const path = require('path');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.doesNotMatch(css, /\.lpx-mac-lid\{[^}]*rotateX/, 'screenshots stay straight, never tilted (owner 6.177)');
  assert.match(css, /\.lpx-mac-screen img\{display:block;width:100%;height:auto\}/, 'screenshot keeps its natural ratio, uncropped');
  assert.doesNotMatch(css, /\.lpx-mac-screen\{[^}]*aspect-ratio/, 'no forced crop box on the screenshot');
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\s*\.lpx-mac\{--mac-p:1 !important\}/, 'reduced motion keeps the laptop open');
  assert.match(js, /data-lpx-mac[\s\S]*--mac-p/, 'landing.js writes the scroll progress');
  assert.match(js, /macs\.length && MOTION/, 'no scroll effect when motion is off or reduced');
});

test('offer price: structured block under its own heading, was struck through, saving derived (owner 6.168)', () => {
  const props = { heading: 'باقة متكاملة واحدة', text: 'كل ما يحتاجه موقعك', cta,
    price: { current: '4,900', was: '8,750', currency: 'SAR', label: 'رسوم التأسيس — قبل الضريبة', badge: 'بدون باقة تشغيل شهرية', note: 'الاستضافة اختيارية' } };
  const html = R('offer', props, { variant: 'card' });
  assert.match(html, /<h2>باقة متكاملة واحدة<\/h2><p>كل ما يحتاجه موقعك<\/p><div class="lp-offer-price">/, 'heading stays its own line, price block follows');
  assert.doesNotMatch(html.match(/<h2>.*?<\/h2>/)[0], /4,900/, 'no price inside the heading line');
  assert.match(html, /lp-offer-badge">.*بدون باقة تشغيل شهرية/s);
  assert.match(html, /lp-offer-save mono" dir="ltr">-44%</, 'saving chip derived from the two approved prices');
  assert.match(html, /lp-offer-price-label">رسوم التأسيس — قبل الضريبة/);
  assert.match(html, /lp-offer-now mono" dir="ltr">4,900<\/span> <svg class="lp-sar"/, 'current price large with the riyal symbol');
  assert.match(html, /<s class="lp-offer-was mono" dir="ltr"><span class="lp-sr">بدل <\/span>8,750<\/s>/, 'previous price struck through with a screen-reader label');
  assert.match(html, /lp-offer-price-note">الاستضافة اختيارية/);
  const en = REGISTRY.get('offer').render({ ...props, heading: 'One integrated package', price: { ...props.price, label: 'Setup fee — before VAT', badge: 'No monthly operating package' } }, { variant: 'band' }, { lang: 'en' });
  assert.match(en, /Setup fee — before VAT/); assert.match(en, /No monthly operating package/); assert.match(en, /instead of/);
  const plain = R('offer', { heading: 'عرض', cta }, { variant: 'card' });
  assert.doesNotMatch(plain, /lp-offer-price/, 'no price prop: previous markup unchanged');
  const ok = validateDoc({ sections: [{ id: 'packages', type: 'offer', variant: 'card', props }] });
  assert.equal(ok.length, 0, ok.join('; '));
  const bad = validateDoc({ sections: [{ id: 'packages', type: 'offer', props: { heading: 'عرض', cta, price: { was: '8,750' } } }] });
  assert.ok(bad.some(e => /price\.current/.test(e)), bad.join('; '));
});

test('countdown inline phrase: text countdown in parentheses, clock kept, date line dropped, done state (owner 6.168)', () => {
  const { countText } = require('../src/modules/landing/components/motion');
  assert.equal(countText((19 * 86400 + 4 * 3600 + 12 * 60 + 30) * 1000, 'ar'), '19 يوم و4 ساعات و12 دقيقة و30 ثانية');
  assert.equal(countText((19 * 86400 + 4 * 3600 + 12 * 60 + 30) * 1000, 'en'), '19 days, 4 hours, 12 minutes and 30 seconds');
  assert.equal(countText(61000, 'ar'), 'دقيقة واحدة وثانية واحدة');
  assert.equal(countText(0, 'en'), '0 seconds');
  const target = new Date(Date.now() + (19 * 86400 + 4 * 3600 + 30) * 1000).toISOString();
  const props = { heading: 'العرض', target, source_label: 'NX Solutions', source_url: 'https://nx.sa/landing/x/#packages', inline_phrase: {}, done_text: 'انتهى العرض' };
  const html = R('countdown', props, { variant: 'band' });
  assert.match(html, /lpx-count-inline" data-count-inline>ينتهي العرض خلال \(<span class="lpx-count-text" data-lpx-count-text data-lang="ar">19 يوم و4 ساعات و\d+ ثانية<\/span>\) بتوقيت الرياض/, 'default Arabic phrase, coloured text countdown in parentheses, no date or clock time');
  assert.equal((html.match(/data-u=/g) || []).length, 4, 'professional days/hours/minutes/seconds clock stays');
  assert.doesNotMatch(html, /<time/, 'source date dropped to avoid repetition');
  assert.match(html, /lpx-count-src">.*href="https:\/\/nx\.sa\/landing\/x\/#packages"/s, 'source link kept');
  const en = REGISTRY.get('countdown').render({ ...props, inline_phrase: { before: 'The offer ends in', after: 'Riyadh time' }, done_text: 'The offer has ended' }, { variant: 'band' }, { lang: 'en' });
  assert.match(en, /The offer ends in \(<span class="lpx-count-text" data-lpx-count-text data-lang="en">19 days, 4 hours and \d+ seconds<\/span>\) Riyadh time/);
  const past = R('countdown', { ...props, target: '2020-01-01T00:00:00+03:00' }, { variant: 'band' });
  assert.match(past, /lpx-count lpx-count-band is-done/);
  assert.match(past, /lpx-count-inline is-done" data-count-inline>انتهى العرض<\/p>/, 'clear ended state replaces the phrase');
  assert.doesNotMatch(past, /data-lpx-count-text/);
  const legacy = R('countdown', { heading: 'آخر موعد', target: '2027-02-01T00:00:00+03:00', source_label: 'الهيئة', source_url: 'https://zatca.gov.sa/x' });
  assert.match(legacy, /<time/, 'regulatory countdown without inline_phrase keeps its date line');
  assert.doesNotMatch(legacy, /count-inline/);
  const ok = validateDoc({ sections: [{ id: 'offer', type: 'countdown', variant: 'band', props }] });
  assert.equal(ok.length, 0, ok.join('; '));
  const fs = require('fs'); const path = require('path');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.match(js, /data-lpx-count-text[\s\S]*countText\(ms/, 'landing.js ticks the text countdown with the clock');
  assert.match(js, /phrase\.textContent = box\.getAttribute\('data-done'\)/, 'ended state replaces the phrase client-side');
});

test('lead_form journey: same form/action/fields/success, at most three fast stations, no-JS submittable (owner 6.169)', () => {
  const fields = [
    { key: 'name', label: 'الاسم', type: 'text', required: true },
    { key: 'phone', label: 'الجوال', type: 'phone', required: true },
    { key: 'email', label: 'البريد', type: 'email' },
    { key: 'company', label: 'الشركة', type: 'text', required: true },
    { key: 'audience', label: 'جمهورك', type: 'radio', required: true, options: [{ value: 'b2b', label: 'شركات' }, { value: 'b2c', label: 'أفراد' }] },
    { key: 'branches', label: 'الفروع', type: 'select', required: true, options: [{ value: '1', label: 'فرع واحد' }, { value: 'multi', label: 'عدة فروع' }] },
    { key: 'current_site', label: 'موقعك الحالي', type: 'radio', required: true, options: [{ value: 'none', label: 'لا يوجد' }, { value: 'old', label: 'موقع قديم' }] },
    { key: 'message', label: 'هدفك', type: 'textarea' },
    { key: 'isales_interest', label: 'مهتم بإضافة iSales', type: 'checkbox' },
  ];
  const forms = new Map([['smart-website-consult-ar', { key: 'smart-website-consult-ar', status: 'active', lang: 'ar',
    settings: { submit_label: 'أرسل طلبي', success_title: 'تم استلام طلبك', success_message: 'سنتواصل معك' }, fields }]]);
  const props = { heading: 'احجز استشارتك', form_key: 'smart-website-consult-ar',
    journey: { blueprint_title: 'مخطط موقعك الحي', keywords: [{ label: 'شركات', field: 'audience', value: 'b2b' }] } };
  const html = REGISTRY.get('lead_form').render(props, { variant: 'journey' }, { lang: 'ar', forms, pageId: 7, pagePath: '/landing/x/' });
  assert.match(html, /<form class="lp-form lp-form-journey" method="post" action="\/landing\/_form\/smart-website-consult-ar" data-lp-form="smart-website-consult-ar"/, 'same destination as every variant');
  assert.deepEqual([...html.matchAll(/data-station="([^"]+)"/g)].map(m => m[1]),
    ['need', 'contact', 'summary'], 'at most three stations: need, contact, summary');
  assert.deepEqual([...html.matchAll(/data-field="([^"]+)"/g)].map(m => m[1]),
    ['audience', 'branches', 'current_site', 'message', 'isales_interest', 'company', 'name', 'phone', 'email'],
    'need screen groups type, branches, channels, goal and iSales; contact screen groups company and contact');
  assert.match(html, /وش تحتاج؟/, 'first station asks what the visitor needs');
  assert.match(html, /بيانات التواصل/, 'second station is contact details');
  assert.match(html, /مراجعة سريعة — ثم أرسل/, 'third station is a quick summary and send');
  assert.match(html, /data-j-progress="خطوة \{n\} من \{t\}"/, 'simple step progress');
  for (const f of fields) assert.match(html, new RegExp(`name="${f.key}"`), `field ${f.key} present`);
  assert.match(html, /name="audience" value="b2b" required/, 'required validation untouched');
  assert.match(html, /data-journey-metro hidden/, 'metro starts hidden: plain form without JS');
  assert.doesNotMatch(html, /lp-blueprint|data-journey-blueprint|مخطط موقعك الحي/, 'owner 6.176: blueprint rectangle removed, form only (existing blueprint_title still accepted)');
  assert.match(html, /data-journey-kw hidden>.*data-kw-field="audience" data-kw-value="b2b"/s, 'quick-word keyword fills an existing field');
  assert.match(html, /data-station="summary"[^>]*hidden/, 'empty summary station hidden without JS');
  assert.match(html, /lp-done-t">تم استلام طلبك/, 'shared success panel unchanged');
  assert.match(html, /<button class="btn btn-primary lp-submit" type="submit"/, 'real submit button present without JS');
  assert.doesNotMatch(html, /lp-station[^>]*hidden[^>]*data-station="need"|data-station="need"[^>]*hidden/, 'first station visible without JS');
  const split = REGISTRY.get('lead_form').render({ heading: 'ح', form_key: 'smart-website-consult-ar' }, { variant: 'split' }, { lang: 'ar', forms });
  assert.deepEqual([...split.matchAll(/data-field="([^"]+)"/g)].map(m => m[1]),
    fields.map(f => f.key), 'split variant keeps the form field order');
  assert.doesNotMatch(split, /lp-station|data-lp-journey/, 'split variant has no journey markup');
  const ok = validateDoc({ sections: [{ id: 'consult', type: 'lead_form', variant: 'journey', props }] });
  assert.equal(ok.length, 0, ok.join('; '));
  const fs = require('fs'); const path = require('path');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.match(js, /setupSteps\(form\) \|\| setupJourney\(form\)/, 'journey wired into the shared form handler (server errors goTo their station)');
  assert.match(js, /data-edit-station/, 'summary edit returns to the station');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.css'), 'utf8');
  assert.match(css, /\.lp-form\.is-done \.lp-journey-main\{display:none\}/, 'success panel replaces the journey');
  assert.doesNotMatch(css, /\.lp-blueprint/, 'no blueprint styles remain');
  assert.match(css, /\.lp-journey-main\{[^}]*max-width:720px[^}]*margin-inline:auto/, 'form alone in one clean centered column');
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.lp-journey-bar span/, 'reduced motion respected');
});

test('speed pass: head preconnects to the media origin; lead form carries section/CTA fields', () => {
  const { headTags } = require('../src/modules/landing/render');
  const head = headTags({ ctx: { lang: 'ar', siteUrl: 'https://nx.sa' }, title: 't', description: 'd', canonical: 'https://nx.sa/landing/x/', robots: 'index', og: {} });
  assert.match(head, /<link rel="preconnect" href="https:\/\/pub-[^"]+\.r2\.dev">/, 'media origin preconnect');
  const form = { key: 'demo', status: 'active', lang: 'ar', settings: {}, fields: [{ key: 'name', type: 'text', label: 'الاسم' }] };
  const html = REGISTRY.get('lead_form').render({ heading: 'اطلب', form_key: 'demo' }, { id: 'consult', variant: 'inline' },
    { lang: 'ar', pageId: 5, pagePath: '/landing/x/', forms: new Map([['demo', form]]) });
  assert.match(html, /name="_section" value="consult"/, 'form section rendered server-side');
  assert.match(html, /name="_cta" value=""/, 'last-CTA field present for landing.js to fill');
});


test('landing component polish: partner band toggle, readable hero stage, balanced offer (owner 6.177)', () => {
  // Per-page partner band toggle: absent/false keeps the band, true hides only the band.
  assert.match(partnerBand({ affiliate: { enabled: true } }, { lang: 'ar' }), /lpx-partner/);
  assert.match(partnerBand({ affiliate: { enabled: true, hide_banner: false } }, { lang: 'ar' }), /lpx-partner/);
  assert.equal(partnerBand({ affiliate: { enabled: true, hide_banner: true } }, { lang: 'ar' }), '');
  assert.equal(validateDoc({ sections: [], affiliate: { enabled: true, hide_banner: true } }).length, 0);
  assert.ok(validateDoc({ sections: [], affiliate: { hide_banner: 'yes' } }).some(e => /hide_banner/.test(e)));
  const fs = require('fs'); const path = require('path');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  // Hero stage: lighter panel, readable labels/chips, wrapping notification pill.
  assert.match(css, /\.lpx-stage\{[^}]*linear-gradient\(160deg,#10244A,#0A1630/);
  assert.match(css, /\.lpx-core\{[^}]*linear-gradient\(160deg,#1D4ED8,#6D28D9\)/);
  assert.match(css, /\.lpx-result\{[^}]*linear-gradient\(120deg,#065F46,#0B5563\)/);
  assert.match(css, /\.lpx \.lpx-agent-ev\{[^}]*color:#E2E8F0/, 'pill text outranks .lp p on light heroes');
  assert.match(css, /\.lpx \.lpx-node-t\{[^}]*color:#fff/);
  assert.match(css, /\.lpx-node\{[^}]*rgba\(23,42,76,\.88\)/);
  assert.match(css, /\.lpx \.lpx-node-c\{[^}]*font-size:\.9rem[^}]*color:#C3D4EE/);
  assert.match(css, /html\[lang=ar\] \.lpx-chips li\{font-family:var\(--fb\);font-size:\.86rem\}/);
  assert.match(css, /\.lpx-agent-ev\{[^}]*flex-wrap:wrap/);
  assert.doesNotMatch(css, /\.lpx-agent-ev\{[^}]*white-space:nowrap/);
  assert.match(css, /\.lpx-agent-tx\{flex:1 1 100%;order:3;min-width:0/);
  assert.doesNotMatch(css, /\.lpx-agent-tx\{[^}]*text-overflow:ellipsis/);
  // Hero price/trust line and eyebrow contrast tokens.
  assert.match(css, /\.lp-hero-cinematic \.lp-trust-note\{color:#DCE6F5;font-size:1\.02rem;font-weight:600/);
  assert.match(css, /\.lpx \.eyebrow\{[^}]*color:var\(--lp-acc-eyebrow,#1D4ED8\)/);
  const lum = (hex) => { const c = [0, 2, 4].map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio('#1D4ED8', '#E4ECFA') >= 4.5, 'eyebrow on canvas tint');
  assert.ok(ratio('#DCE6F5', '#050B18') >= 4.5, 'hero price line on stage');
  assert.ok(ratio('#C3D4EE', '#172A4C') >= 4.5, 'stage caption on node');
  assert.ok(ratio('#FFFFFF', '#1D4ED8') >= 4.5, 'core title on blue');
  assert.ok(ratio('#FFFFFF', '#6D28D9') >= 4.5, 'core title on violet');
  assert.ok(ratio('#DBEAFE', '#1D4ED8') >= 4.5, 'core caption on blue');
  assert.ok(ratio('#ECFDF5', '#065F46') >= 4.5, 'result title on green');
  assert.ok(ratio('#C9F7DF', '#0B5563') >= 4.5, 'result caption on teal');
  assert.ok(ratio('#E2E8F0', '#12263A') >= 4.5, 'pill text on pill');
  assert.ok(ratio('#1E3A5F', '#F7F9FC') >= 4.5, 'split hero price line on canvas');
  assert.ok(ratio('#E3EBF8', '#142646') >= 4.5, 'stage chips on node');
  assert.ok(ratio('#4A5568', '#FFFFFF') >= 4.5, 'card body on white');
  // Reveal: gentler, pre-reveals, anchor targets appear instantly; hero never near-invisible.
  assert.match(css, /\.lpx-rv\.lpx-instant\{transition:none\}/);
  assert.match(js, /rootMargin: '0px 0px 18% 0px'/);
  assert.match(js, /lpx-instant', 'is-in'/);
  assert.match(css, /@keyframes lpxIn\{from\{opacity:\.45/);
  // Priced offer shares the card width between copy and price.
  assert.match(css, /\.lp-offer-priced\{display:grid;grid-template-columns:minmax\(0,1\.05fr\) minmax\(0,\.95fr\)/);
  assert.match(css, /\.lp-offer-priced>\.lp-offer-price\{grid-column:2/);
});
