'use strict';
/* Visual identity and request-form standard of the landing design guide (owner 6.61).
 *
 * The guide holds two structured blocks next to its plain-language rules:
 *   identity      exact design tokens (colours, type scale, line heights, radii). They DRIVE the
 *                 campaign design system: /landing/_a/identity.css is generated from them and loaded
 *                 after page.css on every /landing page, the /landing hub and /affiliate, so a value
 *                 the owner changes in /admin changes the pages, and Claude reads the same values.
 *   form          the request/booking form standard: fixed base fields (name, mobile, email), custom
 *                 fields per page, limits, and the shared success confirmation (message + sound).
 *
 * Values are validated here: hex colours only, sizes inside safe ranges (the H1 has a hard ceiling so
 * it can never be oversized), and no yellow (owner rule 2026-12-13: brand colours only). */

const hex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));

// Every token: key, CSS custom property, group, Arabic label (shown in /admin), English note (for Claude), default.
// Defaults are the values of the campaign design system (assets/page.css) the first landing page shipped with,
// except the H1, lowered from 4.4rem to 3.6rem (owner rule: the hero H1 must not be oversized).
const COLORS = [
  ['brand', '--brand', 'الأزرق الأساسي للهوية', 'Primary NX brand blue (logos, key accents).', '#1F5FD6'],
  ['brand_2', '--brand-2', 'الأزرق المتوسط', 'Secondary NX blue (supporting accents, offers, badges).', '#2C74B3'],
  ['accent', '--acc', 'لون التفاعل: الأزرار والروابط والتركيز', 'Interaction colour: links, focus rings, icons, checked states.', '#2563EB'],
  ['highlight', '--hi', 'أزرق سماوي للإبراز على الخلفية الداكنة', 'Sky blue for highlights on dark stages.', '#38BDF8'],
  ['sky', '--sky', 'سماوي ثانوي للرسوم والمؤشرات', 'Secondary cyan for diagrams and indicators.', '#22D3EE'],
  ['grad_1', '--g1', 'التدرج: اللون الأول', 'Brand gradient stop 1 (primary buttons, highlighted words).', '#2563EB'],
  ['grad_2', '--g2', 'التدرج: اللون الأوسط', 'Brand gradient stop 2.', '#0EA5E9'],
  ['grad_3', '--g3', 'التدرج: اللون الأخير', 'Brand gradient stop 3.', '#7C3AED'],
  ['ink', '--ink', 'لون النص الرئيسي', 'Main text colour on light backgrounds.', '#0B1220'],
  ['ink_2', '--ink-2', 'لون النص الثانوي', 'Secondary text (intros, descriptions).', '#4A5568'],
  ['muted', '--muted', 'نص خافت (ملاحظات صغيرة)', 'Muted text (captions, footnotes).', '#6B7488'],
  ['line', '--line', 'لون الحدود والفواصل', 'Borders and dividers.', '#E4E9F2'],
  ['canvas', '--canvas', 'خلفية الأقسام الفاتحة', 'Light section background.', '#F7F9FC'],
  ['surface', '--surface', 'خلفية البطاقات', 'Card surface.', '#FFFFFF'],
  ['stage', '--stage', 'الخلفية الداكنة (الواجهة وقسم النموذج)', 'Dark stage (hero, form section).', '#050B18'],
  ['stage_2', '--stage-2', 'الخلفية الداكنة الثانية', 'Second dark stage tone.', '#0A1630'],
  ['success', '--ok', 'لون النجاح والتأكيد', 'Success and confirmation (form success, check marks).', '#10B981'],
  ['danger', '--bad', 'لون المشكلة والخطأ', 'Problems and errors (pain points, form errors).', '#E11D48'],
  ['warning', '--warn', 'لون التنبيه (حالات التأخير في المحاكاة)', 'Attention state in simulations (late, waiting). Orange, never yellow.', '#F59E0B'],
].map(([key, css, label, note, def]) => ({ key, css, label, note, def, kind: 'color' }));

// Type scale and shape. min/max are the editable range; unit is what the CSS uses.
const SCALE = [
  ['h1_min', '--h1-min', 'عنوان الواجهة H1: أصغر حجم (الجوال)', 'H1 size on small screens', 2.1, 1.6, 2.6, 'rem'],
  ['h1_max', '--h1-max', 'عنوان الواجهة H1: أكبر حجم (الشاشات الكبيرة)', 'H1 size ceiling on large screens (never larger)', 3.6, 2.6, 4.4, 'rem'],
  ['h2_min', '--h2-min', 'عناوين الأقسام H2: أصغر حجم', 'H2 size on small screens', 1.85, 1.4, 2.2, 'rem'],
  ['h2_max', '--h2-max', 'عناوين الأقسام H2: أكبر حجم', 'H2 size ceiling', 3, 2, 3.2, 'rem'],
  ['body_size', '--fs-body', 'حجم نص الفقرات', 'Body text size', 17, 15, 19, 'px'],
  ['lh_h1_ar', '--lh-h1-ar', 'تباعد أسطر H1 العربي', 'Arabic H1 line height', 1.28, 1.2, 1.6, ''],
  ['lh_h2_ar', '--lh-h2-ar', 'تباعد أسطر H2 العربي', 'Arabic H2 line height', 1.35, 1.25, 1.7, ''],
  ['lh_h1_en', '--lh-h1-en', 'تباعد أسطر H1 الإنجليزي', 'English H1 line height', 1.08, 1.05, 1.4, ''],
  ['lh_body', '--lh-body', 'تباعد أسطر الفقرات (إنجليزي)', 'English body line height', 1.7, 1.5, 2, ''],
  ['lh_body_ar', '--lh-body-ar', 'تباعد أسطر الفقرات (عربي)', 'Arabic body line height', 1.85, 1.6, 2.1, ''],
  ['radius', '--r', 'استدارة البطاقات', 'Card corner radius', 20, 8, 32, 'px'],
  ['radius_sm', '--r-sm', 'استدارة الحقول والعناصر الصغيرة', 'Input and small element radius', 12, 4, 20, 'px'],
].map(([key, css, label, note, def, min, max, unit]) => ({ key, css, label, note, def, min, max, unit, kind: 'number' }));

const TOKENS = [...COLORS, ...SCALE];
const BY_KEY = new Map(TOKENS.map(t => [t.key, t]));

// Fonts are fixed by the design system (loaded from Google Fonts in render.js); documented for Claude.
const FONTS = {
  ar: { display: 'Alexandria', body: 'IBM Plex Sans Arabic' },
  en: { display: 'Sora', body: 'Inter' },
  mono: 'JetBrains Mono',
};

// Owner rule: no yellow or clashing colours. A saturated colour with a yellow hue (about 42° to 72°) is refused.
function isYellow(h) {
  const n = parseInt(h.slice(1), 16); const r = (n >> 16) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2; const d = mx - mn;
  if (d < 0.08) return false; // grey
  const s = d / (1 - Math.abs(2 * l - 1));
  let hue = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (hue < 0) hue += 360;
  return hue >= 42 && hue <= 72 && s > 0.35 && l > 0.25 && l < 0.92;
}

const DEFAULT_IDENTITY = Object.fromEntries(TOKENS.map(t => [t.key, t.def]));

function normalizeIdentity(input, bad) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const t of TOKENS) {
    const v = src[t.key];
    if (v == null || v === '') { out[t.key] = t.def; continue; }
    if (t.kind === 'color') {
      if (!hex(v)) throw bad(`${t.label}: use a colour like #1F5FD6`);
      const c = String(v).toUpperCase();
      if (isYellow(c)) throw bad(`${t.label}: ${c} is a yellow tone; the guide allows NX brand colours only (no yellow)`);
      out[t.key] = c;
    } else {
      const n = Number(v);
      if (!Number.isFinite(n) || n < t.min || n > t.max) throw bad(`${t.label}: from ${t.min} to ${t.max}${t.unit ? ' ' + t.unit : ''}`);
      out[t.key] = Math.round(n * 100) / 100;
    }
  }
  if (out.h1_min > out.h1_max) throw bad('H1: the smallest size cannot be larger than the largest');
  if (out.h2_min > out.h2_max) throw bad('H2: the smallest size cannot be larger than the largest');
  if (out.h2_max >= out.h1_max) throw bad('H2 must stay smaller than H1');
  return out;
}

// ---- request / booking form standard ----
const BASE_FIELDS = [
  { key: 'name', type: 'text', ar: 'اسم العميل', en: 'Customer name' },
  { key: 'phone', type: 'phone', ar: 'رقم الجوال', en: 'Mobile number' },
  { key: 'email', type: 'email', ar: 'البريد الإلكتروني', en: 'Email' },
];
const FORM_LIMITS = { min_custom: [0, 6], max_fields: [4, 12] };
const DEFAULT_FORM = { email_required: true, min_custom_fields: 1, max_fields: 8, success_sound: true, require_privacy_note: true };

function normalizeForm(input, bad) {
  const src = input && typeof input === 'object' ? input : {};
  const int = (v, [lo, hi], label, d) => {
    if (v == null || v === '') return d;
    const n = Number(v);
    if (!Number.isInteger(n) || n < lo || n > hi) throw bad(`${label} must be ${lo} to ${hi}`);
    return n;
  };
  const out = {
    email_required: src.email_required !== false,
    min_custom_fields: int(src.min_custom_fields, FORM_LIMITS.min_custom, 'min_custom_fields', DEFAULT_FORM.min_custom_fields),
    max_fields: int(src.max_fields, FORM_LIMITS.max_fields, 'max_fields', DEFAULT_FORM.max_fields),
    success_sound: src.success_sound !== false,
    require_privacy_note: src.require_privacy_note !== false,
  };
  if (out.max_fields < BASE_FIELDS.length + out.min_custom_fields) throw bad('max_fields must leave room for the base fields and the custom fields');
  return out;
}

const NON_CUSTOM = new Set(['name', 'phone', 'email', 'message', 'consent']);

/** Check a form definition against the standard. Returns a list of problems (empty = conforms),
 *  in plain English for AI clients, or in Arabic for /admin (lang 'ar'). */
function formIssues(form, std = DEFAULT_FORM, lang = 'en') {
  const ar = lang === 'ar';
  const issues = [];
  const say = (en, a) => issues.push(ar ? a : en);
  const fields = (form && form.fields) || [];
  const settings = (form && form.settings) || {};
  BASE_FIELDS.forEach((b, i) => {
    const f = fields[i];
    const need = b.key !== 'email' || std.email_required;
    if (!f || f.key !== b.key) { say(`field ${i + 1} must be the base field "${b.key}" (${b.en}); the base fields come first, in the order name, phone, email`, `الحقل رقم ${i + 1} يجب أن يكون «${b.ar}» (${b.key})؛ الحقول الأساسية أولاً بالترتيب: الاسم، الجوال، البريد`); return; }
    if (f.type !== b.type) say(`base field "${b.key}" must have type ${b.type}`, `حقل «${b.ar}» يجب أن يكون من نوع ${b.type}`);
    if (need && !f.required) say(`base field "${b.key}" must be required`, `حقل «${b.ar}» يجب أن يكون إلزامياً`);
    if (f.show_if) say(`base field "${b.key}" cannot be conditional (show_if)`, `حقل «${b.ar}» لا يكون مشروطاً بحقل آخر`);
  });
  const custom = fields.filter(f => !NON_CUSTOM.has(f.key) && f.type !== 'consent');
  if (custom.length < std.min_custom_fields) say(`add at least ${std.min_custom_fields} custom field(s) that fit the page's service (for example business type, current system, branches, preferred date)`, `أضف ${std.min_custom_fields} حقلاً مخصصاً على الأقل يناسب الخدمة (مثل نوع النشاط أو النظام الحالي أو عدد الفروع)`);
  if (fields.length > std.max_fields) say(`at most ${std.max_fields} fields; ask only what the first call needs`, `الحد الأقصى ${std.max_fields} حقول؛ اطلب فقط ما تحتاجه أول مكالمة`);
  if (!settings.submit_label) say('settings.submit_label is required: a specific action, like "احجز العرض التوضيحي"', 'اكتب نص زر الإرسال (مثل «احجز العرض التوضيحي»)');
  if (!settings.success_message) say('settings.success_message is required: say what happens next and when', 'اكتب رسالة النجاح: ماذا يحدث بعد الإرسال ومتى');
  if (!settings.interest) say('settings.interest is required: the service the request is about', 'حدد المنتج أو الخدمة المطلوبة (interest)');
  return issues;
}

// ---- generated CSS (served at /landing/_a/identity.css) ----
function css(identity) {
  const id = identity || DEFAULT_IDENTITY;
  const decl = TOKENS.map(t => `${t.css}:${t.kind === 'color' ? id[t.key] : id[t.key] + t.unit}`).join(';');
  return `/* NX landing visual identity: generated from the landing design guide in /admin. Do not edit. */\n.lpx{${decl}}\n`;
}

// What Claude reads: the exact values in a short table plus the form standard.
function markdown(identity, form) {
  const id = identity || DEFAULT_IDENTITY;
  const f = form || DEFAULT_FORM;
  const lines = ['## Visual identity: exact values (binding)',
    'These values drive the NX campaign design system (CSS custom properties on .lpx). Use the variables, not new colours. Any colour you add must be a tint or shade of these.', '',
    '| Token | CSS variable | Value | Use |', '|---|---|---|---|'];
  for (const t of TOKENS) lines.push(`| ${t.key} | ${t.css} | ${id[t.key]}${t.kind === 'number' ? t.unit : ''} | ${t.note} |`);
  lines.push('', `Brand gradient: linear-gradient(120deg, ${id.grad_1}, ${id.grad_2}, ${id.grad_3}) (var(--grad)).`,
    `Headings: H1 = clamp(${id.h1_min}rem, 5.4vw, ${id.h1_max}rem), never larger; H2 = clamp(${id.h2_min}rem, 3.7vw, ${id.h2_max}rem). Arabic line height H1 ${id.lh_h1_ar}, H2 ${id.lh_h2_ar}; body ${id.lh_body_ar} (Arabic) / ${id.lh_body} (English).`,
    `Fonts: Arabic display ${FONTS.ar.display}, Arabic body ${FONTS.ar.body}; English display ${FONTS.en.display}, body ${FONTS.en.body}; numbers and code ${FONTS.mono}.`, '',
    '## Request / booking form standard (binding, checked by the platform)',
    `Base fields first, in this order: name (text, required), phone (phone, required), email (email, ${f.email_required ? 'required' : 'optional'}).`,
    `Then at least ${f.min_custom_fields} custom field(s) that fit this page's service; at most ${f.max_fields} fields in total. settings.submit_label, settings.success_message and settings.interest are required.`,
    `${f.require_privacy_note ? 'The lead_form section must have a privacy_note linking the privacy policy. ' : ''}The success confirmation is the shared component (check mark, title, your success_message, request number${f.success_sound ? ', notification sound' : ''}); never build a custom one.`,
    'create_form, update_form and attach_form_to_landing_page refuse a form that does not meet this standard; validate_landing_page blocks publishing.');
  return lines.join('\n');
}

module.exports = { TOKENS, COLORS, SCALE, FONTS, BASE_FIELDS, FORM_LIMITS, DEFAULT_IDENTITY, DEFAULT_FORM, normalizeIdentity, normalizeForm, formIssues, isYellow, css, markdown };
