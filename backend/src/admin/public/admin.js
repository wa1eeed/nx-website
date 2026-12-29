/* NX Business Hub — control panel at /admin (D-14, D-16).
 * Vanilla JS, no build step (D-12). Every action calls /api/hub, which runs the
 * same services, permissions, validation and audit as the MCP server. The DOM is
 * built with createElement/textContent only: no user data is ever parsed as HTML. */
(() => {
  'use strict';
  const $app = document.getElementById('app');
  const S = { me: null, cache: {} };

  // ---------------- helpers ----------------
  // Legacy short class names map onto the Tabler design system (vendor/tabler.rtl.min.css),
  // so every view gets the same buttons, fields, tables and alerts.
  const CLS = { row: 'nx-row', grid: 'nx-grid', grid2: 'nx-grid2', steps: 'nx-steps', toast: 'nx-toast', timeline: 'nx-timeline', muted: 'text-secondary' };
  function mapCls(tag, v) {
    const t = String(v).split(/\s+/).filter(Boolean);
    const has = (x) => t.includes(x);
    let out = t.map(x => CLS[x] || x);
    if (has('btn')) out = out.map(x => x === 'primary' ? 'btn-primary' : x === 'danger' ? 'btn-outline-danger' : x === 'sm' ? 'btn-sm' : x);
    if (has('card') && !has('card-body') && !has('raw')) out.push('card-body');
    if (has('msg')) out = out.map(x => x === 'msg' ? 'alert' : x === 'err' ? 'alert-danger' : x === 'ok' ? 'alert-success' : x === 'info' ? 'alert-info' : x);
    if (has('notice')) out.push('alert', 'alert-warning');
    return out.join(' ');
  }
  const FIELD_SKIP = new Set(['checkbox', 'radio', 'hidden', 'submit', 'button', 'color', 'range']);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (tag === 'input' && !FIELD_SKIP.has(String((attrs && attrs.type) || 'text'))) el.className = 'form-control';
    else if (tag === 'input' && ['checkbox', 'radio'].includes(attrs && attrs.type)) el.className = 'form-check-input';
    else if (tag === 'select') el.className = 'form-select';
    else if (tag === 'textarea') el.className = 'form-control';
    else if (tag === 'table') el.className = 'table table-vcenter';
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + mapCls(tag, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const fmtDate = (v) => (v ? new Date(v).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const can = (p) => !!(S.me && S.me.permissions.includes(p));
  const pathOf = (url) => { try { const u = new URL(url, location.origin); return u.pathname + u.search; } catch (_) { return url; } };

  const SVGNS = 'http://www.w3.org/2000/svg';
  function icon(name, cls) {
    const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('class', 'icon ' + (cls || '')); s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(SVGNS, 'use'); u.setAttribute('href', `/admin/_a/vendor/icons.svg?v=9#${name}`); s.appendChild(u); return s;
  }
  // Saudi riyal: the official SAMA symbol (vendor sprite #riyal), never the letters "SAR".
  const sar = () => icon('riyal', 'sar');
  const groupDigits = (str) => { const [i, d] = String(str).split('.'); const neg = i.startsWith('-'); const g = i.replace('-', '').replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (neg ? '-' : '') + g + (d && !/^0+$/.test(d) ? '.' + d : ''); };
  function moneyEl(v, c) {
    if (v == null || v === '') return '—';
    const cur = (c || 'SAR').toUpperCase();
    return h('span', { class: 'money' }, h('bdi', null, groupDigits(v)), cur === 'SAR' ? sar() : ' ' + cur);
  }
  const num = (n) => groupDigits(n == null ? 0 : n);
  class ApiError extends Error { constructor(j, status) { super(j.error || 'Error'); this.code = j.code; this.details = j.details; this.status = status; } }
  async function api(method, path, body) {
    const r = await fetch('/api/hub' + path, {
      method, credentials: 'same-origin',
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let j = {};
    try { j = await r.json(); } catch (_) { j = { error: `HTTP ${r.status}` }; }
    if (r.status === 401 && path !== '/auth/login') { S.me = null; renderLogin(); throw new ApiError(j, 401); }
    if (!r.ok || j.ok === false) throw new ApiError(j, r.status);
    return j;
  }
  // Sonner-style stacked toasts (owner 6.127): notices queue instead of replacing
  // each other, pause on hover/focus, and can be dismissed. Page-level notices
  // (.msg/.alert slots) are untouched; toasts only augment them.
  function toastStack() {
    let box = document.querySelector('.nx-toasts');
    if (!box) { box = h('div', { class: 'nx-toasts', 'aria-live': 'polite' }); document.body.appendChild(box); }
    return box;
  }
  function toast(msg, isErr) {
    const box = toastStack();
    while (box.children.length >= 4) box.firstChild.remove(); // oldest gives way, never an unbounded pile
    const t = h('div', { class: 'toast' + (isErr ? ' err' : ''), role: isErr ? 'alert' : 'status' },
      icon(isErr ? 'alert-triangle' : 'circle-check'), h('span', { class: 'nx-toast-t' }, msg),
      h('button', { class: 'nx-toast-x', type: 'button', 'aria-label': 'إغلاق التنبيه', onclick: () => dismiss() }, icon('x')));
    let timer = 0; let left = isErr ? 9000 : 4000; let started = 0;
    const dismiss = () => { clearTimeout(timer); t.classList.add('out'); setTimeout(() => t.remove(), 180); };
    const arm = () => { started = Date.now(); clearTimeout(timer); timer = setTimeout(dismiss, left); };
    const pause = () => { clearTimeout(timer); left = Math.max(600, left - (Date.now() - started)); };
    t.addEventListener('mouseenter', pause); t.addEventListener('mouseleave', arm);
    t.addEventListener('focusin', pause); t.addEventListener('focusout', arm);
    box.appendChild(t); arm();
    return t;
  }
  // Money/state guards (409, owner 6.126) speak Arabic first; the server detail
  // (amounts, refs) stays visible underneath so nothing is hidden by translation.
  const ERR_AR = {
    money_attached: 'لا يمكن إتمام هذا الإجراء: توجد أموال مرتبطة بهذا السجل (فواتير أو عمولات). سوِّها أو أغلقها أولًا، أو استخدم الأرشفة بدل الحذف إن كانت متاحة.',
    on_hold: 'هذه العمولة موقوفة مؤقتًا عن الصرف. ألغِ الإيقاف أولًا ثم أعد المحاولة.',
    duplicate: 'يوجد سجل قائم يطابق هذا السجل، وإتمام الإجراء سيكرره. ادمج السجلين أو أبقِ هذا السجل كما هو.',
    payout_details_missing: 'بيانات الصرف البنكية غير مسجلة لهذا المسوق، فلا يمكن إنشاء طلب سحب حتى تُسجَّل.',
    nothing_payable: 'لا يوجد رصيد مستحق الصرف متاح للسحب حاليًا.',
    below_minimum: 'المبلغ أقل من الحد الأدنى للسحب.',
    withdrawals_disabled: 'طلبات السحب متوقفة حاليًا من الإعدادات.',
    inactive: 'حساب المسوق غير نشط، فلا يستطيع طلب السحب بنفسه.',
  };
  const errText = (e) => (e && ERR_AR[e.code]) || (e && e.status === 409
    ? 'تعذّر إتمام الإجراء لأن حالة السجل تغيّرت أو لا تسمح به الآن. حدّث الصفحة وراجع الحالة ثم أعد المحاولة.'
    : (e && e.message) || 'خطأ');
  function errBox(e) {
    const details = (e && e.details && (Array.isArray(e.details) ? e.details : e.details.critical_issues)) || [];
    const ar = e && (ERR_AR[e.code] || e.status === 409);
    return h('div', { class: 'msg err', role: 'alert' }, h('strong', null, errText(e)),
      ar && e.message && e.message !== errText(e) ? h('div', { class: 'small muted nx-err-detail', dir: 'ltr' }, e.message) : null,
      details.length ? h('ul', { class: 'issues' }, details.slice(0, 20).map(d => h('li', null, String(d)))) : null);
  }
  // Run an action; show its error in `slot` (or a toast) and return its result.
  async function act(fn, okMsg, slot, opts) {
    if (slot) clear(slot);
    try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) {
      if (e.status === 401) return null;
      if (slot) { slot.appendChild(errBox(e)); if ((opts && opts.toastError) || e.code === 'money_attached' || e.code === 'on_hold') toast(errText(e), true); }
      else toast(errText(e), true);
      return null;
    }
  }
  // Sending mail (owner 6.180): the actual button is disabled with a visible
  // busy label, the error lands in a slot beside the compose form AND as a
  // toast, and the draft is left untouched on failure. The old handler set
  // `disabled` on the click target — often the icon inside the button — so
  // the button looked dead while the error rendered at the top of the page.
  async function busySend(btn, fn, okMsg, slot) {
    if (!btn) return act(fn, okMsg, slot, { toastError: true }); // never swallow a send
    if (btn.disabled) return null;
    const original = [...btn.childNodes];
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    btn.replaceChildren(h('span', { class: 'si-spinner', 'aria-hidden': 'true' }), 'جارٍ الإرسال…');
    try { return await act(fn, okMsg, slot, { toastError: true }); }
    finally { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.replaceChildren(...original); }
  }
  // Stored mail errors carry Resend's real reason; show the plain Arabic
  // meaning first when it is the known domain-not-verified rejection.
  function mailErrAr(text) {
    const m = /The ([a-z0-9.-]+\.[a-z]{2,}) domain is not verified/i.exec(String(text || ''));
    return m ? `لم تُرسل: نطاق المرسل (${m[1]}) غير موثّق في حساب Resend صاحب المفتاح المستخدم. الحل في الإعدادات ← البريد الإلكتروني.` : text;
  }
  const T = {
    status: { draft: 'مسودة', scheduled: 'مجدولة', published: 'منشورة', archived: 'مؤرشفة', expired: 'منتهية',
      approved: 'معتمد', needs_confirmation: 'بانتظار التأكيد', retired: 'متقاعد', active: 'نشط', suspended: 'موقوف',
      pending_approval: 'بانتظار الموافقة', pending_verification: 'بانتظار التحقق', rejected: 'مرفوض', closed: 'مغلق',
      ready: 'جاهزة للنشر', blocked: 'محجوبة', needs_editorial_review: 'تحتاج مراجعة تحريرية', below_threshold: 'أقل من الحد المطلوب',
      new: 'جديد، لم يتواصل بعد', contacted: 'تم التواصل معه', qualified: 'مؤهل للشراء', proposal: 'عرض سعر', negotiation: 'تفاوض', unqualified: 'غير مناسب', converted: 'تحوّل إلى عميل', lost: 'خسارة، لم يتم', spam: 'مزعج، غير حقيقي', inactive: 'سابق، غير نشط', blocked: 'محظور',
      interested_lead: 'عميل مهتم', under_review: 'قيد المراجعة', in_progress: 'قيد التنفيذ', awaiting_payment: 'بانتظار الدفع', successful: 'ناجحة',
      cancelled: 'ملغاة', reversed: 'معكوسة', open: 'مفتوحة', won: 'رابحة',
      pending: 'معلّقة', requested: 'بانتظار المراجعة', processing: 'قيد التحويل', held: 'موقوفة مؤقتًا', on_hold: 'موقوفة مؤقتًا', confirmed: 'مؤكدة', failed: 'فاشلة', partially_refunded: 'مستردة جزئيا', refunded: 'مستردة', payable: 'مستحقة الصرف', paid: 'مدفوعة', adjusted: 'معدّلة',
      verified: 'موثّقة', unverified: 'غير موثّقة', not_imported: 'صفحة ثابتة (غير مستوردة)', changed: 'فيها تعديلات غير منشورة', redirected: 'محذوفة بتحويل 301', gone: 'محذوفة (410)' },
    source: { form: 'نموذج', whatsapp: 'واتساب', phone: 'اتصال', email: 'بريد', manual: 'يدوي', referral: 'إحالة', event: 'فعالية' },
    visibility: { public: 'عامة (تظهر في الـ Hub)', unlisted: 'غير مدرجة (بالرابط فقط)' },
    lang: { ar: 'العربية', en: 'English' },
    expiry: { unlist_and_notice: 'إخفاء وإظهار تنبيه انتهاء', redirect: 'تحويل لرابط آخر', archive: 'أرشفة (410)' },
  };
  const badge = (s, label) => h('span', { class: 'badge ' + s }, label || T.status[s] || s);
  const LABELS = {
    headline: 'العنوان الرئيسي', subheadline: 'العنوان الفرعي', heading: 'العنوان', subheading: 'العنوان الفرعي', eyebrow: 'نص تمهيدي',
    title: 'العنوان', text: 'النص', body: 'المحتوى', items: 'العناصر', label: 'النص الظاهر', href: 'الرابط / الهدف', action: 'نوع الإجراء',
    message: 'الرسالة', goal: 'هدف التحويل', style: 'النمط', image: 'الصورة', src: 'رابط الملف', alt: 'النص البديل', width: 'العرض', height: 'الارتفاع',
    primary_cta: 'زر الإجراء الرئيسي', secondary_cta: 'زر الإجراء الثانوي', video: 'الفيديو', poster: 'صورة الغلاف', icon: 'أيقونة',
    q: 'السؤال', a: 'الإجابة', source: 'مفتاح من قاعدة المعرفة', description: 'الوصف', summary: 'الملخص', note: 'ملاحظة', note_delete: 'حذف ملاحظة', settings: 'حفظ الإعدادات', caption: 'تعليق',
    before: 'قبل', after: 'بعد', steps: 'الخطوات', columns: 'الأعمدة', rows: 'الصفوف', points: 'النقاط', price: 'السعر', features: 'المزايا',
    art_direction: 'الاتجاه الفني', color_scheme: 'نظام الألوان', accent: 'لون التمييز', typography: 'الخطوط', density: 'الكثافة', corners: 'الزوايا',
    navigation: 'التنقل', header_cta: 'زر الترويسة', sticky_mobile_cta: 'زر ثابت للجوال', animation: 'الحركة',
    objective: 'هدف الحملة', icp: 'العميل المثالي', persona: 'الشخصية', industry: 'القطاع', pain_points: 'نقاط الألم', desired_outcomes: 'النتائج المرغوبة',
    awareness_level: 'مستوى الوعي', funnel_stage: 'مرحلة القمع', objections: 'الاعتراضات', value_proposition: 'القيمة المقدمة', offer: 'العرض',
    primary_conversion_goal: 'هدف التحويل الأساسي', traffic_source: 'مصدر الزيارات', copy_framework: 'إطار الكتابة', differentiators: 'عوامل التميز',
    primary_keyword: 'الكلمة المفتاحية الأساسية', secondary_keywords: 'كلمات ثانوية', search_intent: 'نية البحث', breadcrumb_label: 'اسم المسار',
    og_title: 'عنوان المشاركة', og_description: 'وصف المشاركة', image_alt: 'النص البديل للصورة', x_card: 'بطاقة X',
    cover: 'صورة الغلاف', cover_alt: 'النص البديل للغلاف', cta_label: 'نص زر البطاقة (مهمل — الزر موحّد: تفاصيل العرض)', campaign_type_label: 'نوع الحملة (ظاهر)',
    primary_goal: 'الهدف الأساسي', secondary_goal: 'الهدف الثانوي', enabled: 'مفعّل', hide_banner: 'إخفاء بانر الشركاء بعد النموذج', terms: 'الشروط', marketing_notes: 'ملاحظات للمسوقين',
    eligible_from: 'مؤهل من', eligible_until: 'مؤهل حتى', quote: 'الاقتباس', author: 'القائل', role: 'المنصب', company: 'الشركة',
    value: 'القيمة', as_of: 'تاريخ/مصدر الرقم', name: 'الاسم', logo: 'الشعار', client: 'العميل', link: 'الرابط', issuer: 'الجهة المانحة',
    plan: 'الباقة', currency: 'العملة', period: 'المدة', permission: 'إذن النشر',
    session_minutes: 'مدة الزيارة (دقائق)', suspicious_clicks_per_hour: 'حد النقرات المشبوهة في الساعة', visitor_cookie_days: 'مدة ملف الزائر (أيام)',
    key: 'المفتاح', type: 'النوع', required: 'إلزامي', placeholder: 'نص توضيحي داخل الحقل', help: 'مساعدة', options: 'الخيارات', min: 'الحد الأدنى', max: 'الحد الأعلى',
    max_length: 'أقصى طول', show_if: 'إظهار بشرط', field: 'الحقل', equals: 'يساوي', consent_text: 'نص الموافقة', submit_label: 'نص زر الإرسال',
    success_message: 'رسالة النجاح', thank_you_path: 'صفحة الشكر', notify_emails: 'بريد إضافي للتنبيه', interest: 'المنتج / الخدمة المطلوبة',
    max_submissions_per_10min: 'أقصى عدد إرسال لكل شبكة خلال 10 دقائق', min_fill_ms: 'أقل زمن تعبئة (ملي ثانية)', duplicate_window_days: 'مدة كشف التكرار (أيام)', whatsapp_ref_days: 'صلاحية مرجع واتساب (أيام)',
    service_name: 'اسم الخدمة (عنوان بطاقة العرض)', internal_name: 'الاسم الداخلي', channel: 'القناة', destination: 'الوجهة', affiliate_code: 'كود المسوق', expires_at: 'ينتهي في', page: 'صفحة الهبوط', params: 'معاملات التتبع',
  };
  const labelOf = (k) => (LABELS[k] ? `${LABELS[k]} (${k})` : k);

  // ---------------- schema-driven form (JSON-schema subset used by the Hub) ----------------
  // get() returns the current value, set(v) stores it (undefined = remove).
  function field(schema, key, get, set, required) {
    schema = schema || {};
    const type = Array.isArray(schema.type) ? (schema.type.includes('string') ? 'string' : schema.type[0]) : schema.type;
    const hint = schema.description ? h('small', null, schema.description) : null;
    const title = labelOf(key) + (required ? ' *' : '');
    if (schema.enum) {
      const sel = h('select', { onchange: () => set(sel.value === '' ? undefined : sel.value) },
        h('option', { value: '' }, '—'), schema.enum.map(v => h('option', { value: v }, String(v))));
      sel.value = get() == null ? '' : String(get());
      return h('label', { class: 'f' }, h('span', null, title), sel, hint);
    }
    if (type === 'boolean') {
      const cb = h('input', { type: 'checkbox', checked: !!get(), onchange: () => set(cb.checked) });
      return h('label', { class: 'check' }, cb, h('span', null, title));
    }
    if (type === 'integer' || type === 'number') {
      const inp = h('input', { type: 'number', value: get() == null ? '' : get(), min: schema.minimum, max: schema.maximum,
        oninput: () => set(inp.value === '' ? undefined : (type === 'integer' ? parseInt(inp.value, 10) : Number(inp.value))) });
      return h('label', { class: 'f' }, h('span', null, title), inp, hint);
    }
    if (type === 'string' || (!type && !schema.properties && !schema.items)) {
      if (!type && schema.type === undefined && !schema.maxLength && !schema.format) return jsonField(key, get, set, hint, title);
      const ltr = ['link', 'https', 'media', 'email', 'phone', 'slug', 'date_time'].includes(schema.format);
      if (schema.format === 'date_time') {
        const inp = h('input', { type: 'datetime-local', value: toLocalInput(get()), onchange: () => set(inp.value ? new Date(inp.value).toISOString() : undefined) });
        return h('label', { class: 'f' }, h('span', null, title), inp, hint);
      }
      const long = (schema.maxLength || 0) > 160;
      const inp = long
        ? h('textarea', { maxlength: schema.maxLength, oninput: () => set(inp.value === '' ? undefined : inp.value) })
        : h('input', { type: 'text', class: ltr ? 'ltr' : null, maxlength: schema.maxLength, oninput: () => set(inp.value === '' ? undefined : inp.value) });
      inp.value = get() == null ? '' : String(get());
      return h('label', { class: 'f' }, h('span', null, title), inp,
        schema.maxLength ? h('small', null, `${schema.description ? schema.description + ' · ' : ''}حتى ${schema.maxLength} حرف`) : hint);
    }
    if (type === 'object' && schema.properties) {
      const req = new Set(schema.required || []);
      const obj = () => { const v = get(); return v && typeof v === 'object' ? v : {}; };
      const fs = h('fieldset', null, h('legend', null, title));
      if (schema.description) fs.appendChild(h('small', { class: 'muted' }, schema.description));
      for (const [k, sub] of Object.entries(schema.properties)) {
        fs.appendChild(field(sub, k, () => obj()[k], (v) => {
          const o = { ...obj() };
          if (v === undefined || (typeof v === 'object' && v && !Array.isArray(v) && !Object.keys(v).length)) delete o[k]; else o[k] = v;
          set(Object.keys(o).length ? o : undefined);
        }, req.has(k)));
      }
      return fs;
    }
    if (type === 'array') {
      const box = h('fieldset', null, h('legend', null, title + (schema.maxItems ? ` (حتى ${schema.maxItems})` : '')));
      const list = h('div');
      const arr = () => (Array.isArray(get()) ? get() : []);
      const draw = () => {
        clear(list);
        arr().forEach((_, i) => {
          const tools = h('div', { class: 'row' }, h('strong', { class: 'small' }, `#${i + 1}`), h('span', { class: 'spacer' }),
            h('button', { type: 'button', class: 'btn sm', 'aria-label': 'تحريك لأعلى', onclick: () => move(i, -1) }, '↑'),
            h('button', { type: 'button', class: 'btn sm', 'aria-label': 'تحريك لأسفل', onclick: () => move(i, 1) }, '↓'),
            h('button', { type: 'button', class: 'btn sm danger', onclick: () => { const a = arr().slice(); a.splice(i, 1); set(a.length ? a : undefined); draw(); } }, 'حذف'));
          list.appendChild(h('div', { class: 'arr-item' }, tools, field(schema.items, `${key}[${i + 1}]`, () => arr()[i], (v) => { const a = arr().slice(); a[i] = v; set(a); })));
        });
      };
      const move = (i, d) => { const a = arr().slice(); const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set(a); draw(); };
      const itemType = schema.items && (Array.isArray(schema.items.type) ? schema.items.type[0] : schema.items.type);
      box.append(list, h('button', { type: 'button', class: 'btn sm', onclick: () => {
        if (schema.maxItems && arr().length >= schema.maxItems) return toast('وصلت للحد الأعلى', true);
        set([...arr(), itemType === 'object' ? {} : itemType === 'integer' || itemType === 'number' ? 0 : '']); draw();
      } }, icon('plus'), 'إضافة عنصر'));
      draw();
      return box;
    }
    return jsonField(key, get, set, hint, title);
  }
  function jsonField(key, get, set, hint, title) {
    const ta = h('textarea', { class: 'code' });
    ta.value = get() === undefined ? '' : JSON.stringify(get(), null, 2);
    const err = h('small', { class: 'muted' });
    ta.addEventListener('input', () => {
      if (!ta.value.trim()) { set(undefined); err.textContent = ''; return; }
      try { set(JSON.parse(ta.value)); err.textContent = ''; } catch (_) { err.textContent = 'JSON غير صالح'; }
    });
    return h('label', { class: 'f' }, h('span', null, title || key), ta, err, hint);
  }
  function toLocalInput(v) {
    if (!v) return '';
    const d = new Date(v); if (isNaN(d)) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  async function cached(key, path) { if (!S.cache[key]) S.cache[key] = await api('GET', path); return S.cache[key]; }

  // ---------------- shell & routing ----------------
  // Sidebar: sections in the order the business works (content → sales → marketing → marketing partners → money).
  const NAV = [
    [null, [['#/', 'نظرة عامة', 'layout-dashboard', null], ['#/commands', 'الأوامر', 'bolt', 'content.read']]],
    ['المحتوى', [['#/content/calendar', 'تقويم المحتوى', 'calendar-event', 'content.read'], ['#/content/blog', 'المدونة', 'book', 'content.read'], ['#/content/social', 'السوشال ميديا', 'device-mobile', 'content.read'], ['#/site', 'صفحات الموقع', 'world', 'site.read'], ['#/pages', 'صفحات الهبوط', 'file-text', 'landing.read'], ['#/hub', 'واجهة الصفحات والتصنيفات', 'layout-grid', 'landing.read'],
      ['#/media', 'مكتبة الوسائط', 'photo', 'landing.read']]],
    ['المبيعات', [['#/requests', 'الطلبات', 'inbox', 'leads.read'], ['#/leads', 'إدارة العملاء المحتملين', 'user-search', 'leads.read'], ['#/emails', 'المراسلات', 'mail', 'leads.read'], ['#/customers', 'العملاء', 'users', 'customers.read'], ['#/forms', 'النماذج', 'forms', 'forms.read']]],
    ['التسويق', [['#/links', 'روابط التتبع', 'link', 'tracking.read'], ['#/campaigns', 'الحملات', 'speakerphone', 'campaigns.read'], ['#/analytics', 'التحليلات', 'chart-bar', 'analytics.read'],
      ['#/landing-performance', 'أداء صفحات الهبوط', 'target', 'analytics.read'], ['#/verification-center', 'مركز التحقق والرصد الذكي', 'shield-check', 'verify.read']]],
    ['شركاء التسويق', [['#/affiliates', 'المسوقون', 'users-group', 'affiliates.read'], ['#/referrals', 'الإحالات', 'arrows-split-2', 'referrals.read'], ['#/affiliate-program', 'برنامج التسويق بالعمولة', 'award', 'affiliates.read']]],
    ['المالية', [['#/invoices', 'الفواتير والقيود', 'receipt', 'payments.read'], ['#/payments', 'المدفوعات', 'credit-card', 'payments.read'], ['#/commissions', 'العمولات', 'coins', 'commissions.read'], ['#/payouts', 'الصرف والسحب', 'cash', 'commissions.read']]],
    ['الشركة', [['#/compliance', 'الامتثال والتشغيل', 'shield-check', 'compliance.read'], ['#/tenders', 'فرص المناقصات', 'target', 'tenders.read']]],
    ['النظام', [['#/ai', 'الذكاء الاصطناعي والربط', 'sparkles', 'content.manage'], ['#/health', 'حالة المنصة', 'server', 'content.manage'], ['#/settings', 'الإعدادات', 'settings', '*settings'], ['#/audit', 'سجل التدقيق', 'history', 'audit.read']]],
  ];
  // Every setting lives in one place: /admin → الإعدادات, grouped and searchable by its side menu.
  const SETTINGS = [
    ['المنصة', [['general', 'عام والتواصل', 'adjustments', 'settings.manage', 'بيانات التواصل المعتمدة وبوابة الجودة'],
      ['notifications', 'الإشعارات', 'bell', 'notifications.manage', 'من يُبلَّغ، وبأي قناة'],
      ['leads', 'استقبال العملاء المحتملين', 'user-search', 'leads.read', 'الحماية من التكرار والإرسال الآلي'],
      ['email', 'البريد الإلكتروني', 'mail', 'settings.manage', 'مزوّد الإرسال، تنبيه الطلبات الجديدة، ومراسلة العملاء وردودهم'],
      ['storage', 'التخزين والوسائط', 'cloud-upload', 'settings.manage', 'رفع الملفات إلى Cloudflare R2 (نفس تخزين المدونة)']]],
    ['التسعير', [['pricing', 'الأسعار والباقات', 'tag', 'pricing.read', 'أسعار كل خدمة وباقاتها، وتنعكس في صفحاتها مباشرة']]],
    ['مراجع المساعدين', [['landing-guide', 'دليل تصميم صفحات الهبوط', 'clipboard-list', 'landing.read', 'كيف يكتب المساعد ويصمم: القواعد الملزمة لكل صفحة'],
      ['knowledge', 'قاعدة المعرفة', 'book', 'knowledge.read', 'ماذا يقول عن NX: الحقائق المعتمدة فقط']]],
    ['الذكاء الاصطناعي', [['claude', 'الذكاء الاصطناعي والربط', 'sparkles', 'settings.manage', 'اتصالات MCP لأي مساعد، والمنصات، وClaude API، وحالة كل ربط'],
      ['tokens', 'مفاتيح الوصول', 'key', 'users.manage', 'مفاتيح MCP والـ API وصلاحياتها']]],
    ['المالية', [['payments', 'الدفع الإلكتروني (Tap)', 'credit-card', 'settings.manage', 'المفاتيح، البيئة التجريبية والحقيقية، وقواعد المالية'],
      ['commission-rules', 'قواعد العمولة', 'percentage', 'commissions.read', 'كيف تُحتسب عمولة المسوقين']]],
    ['التتبع والربط', [['tracking', 'التتبع والإسناد', 'route', 'tracking.read', 'مدة الإسناد ومعاملات التتبع'],
      ['integrations', 'التكاملات والبكسلات', 'plug', 'integrations.manage', 'Webhooks وبكسلات الإعلانات']]],
    ['الفريق والأمان', [['users', 'المستخدمون والأدوار', 'users', 'users.manage', 'الحسابات والصلاحيات'],
      ['security', 'سياسة الأمان', 'shield-lock', 'settings.manage', 'التحقق بخطوتين، مهلة الجلسة، قفل الحساب']]],
  ];
  const settingsAllowed = () => SETTINGS.flatMap(([, it]) => it).filter(x => can(x[3]));
  const allowed = (p) => !p || (p === '*settings' ? settingsAllowed().length > 0 : can(p));
  const closeNav = () => document.body.classList.remove('nav-open');
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const ROLE_AR = { super_admin: 'مدير النظام', marketing_manager: 'مدير التسويق', marketing_editor: 'محرر تسويق', sales_agent: 'مبيعات', finance_manager: 'مدير مالي', finance_viewer: 'مراجع مالي', ai_agent: 'وكيل ذكاء اصطناعي' };
  let sideScroll = 0; // sidebar scroll survives re-renders (owner 6.109)
  // Bold redesign scope (owner 6.129, media added 6.131): overview, sales
  // CRM, marketing landing/offers, partners, finance, system settings/MCP
  // and the media library get the new affectUI-inspired stage. The rest of
  // the content section (blog, social, content calendar, site pages) is
  // deliberately NOT in this map, so those pages render exactly as before.
  // Presentation only: no route, API, permission or action changes.
  const BOLD_SECTIONS = [
    [/^#\/?$/, 'overview', 'نظرة عامة'],
    [/^#\/(requests|leads|emails|customers|forms|notifications)(\/|$)/, 'sales', 'المبيعات'],
    [/^#\/(pages|hub|links|campaigns|analytics|landing-performance|verification-center)(\/|$)/, 'marketing', 'التسويق والعروض'],
    [/^#\/(affiliates|referrals|affiliate-program)(\/|$)/, 'partners', 'شركاء التسويق'],
    [/^#\/(invoices|payments|commissions|payouts)(\/|$)/, 'finance', 'المالية'],
    [/^#\/(ai|ai-jobs|health|settings|audit|account|commands)(\/|$)/, 'system', 'النظام والربط'],
    [/^#\/media(\/|$)/, 'media', 'مكتبة الوسائط'],
  ];
  const boldSection = (hash) => { for (const [re, key, label] of BOLD_SECTIONS) if (re.test(hash)) return { key, label }; return null; };
  // Sidebar unread count for tender opportunities (owner 6.173): one badge,
  // updated in place after mark-read so it never needs a reload.
  let tenderBadgeLocal = false; // a mark-read in this shell beats a stale attention fetch
  function setTenderBadge(n) {
    tenderBadgeLocal = true;
    const el = document.querySelector('[data-nav="#/tenders"]');
    if (!el) return;
    el.querySelectorAll('.snav-count').forEach(x => x.remove());
    if (n) el.appendChild(h('span', { class: 'snav-count hot', title: `${n} فرصة غير مقروءة` }, n > 99 ? '99+' : n));
  }
  function baseShell(title, actions, pretitle) {
    const prevSide = document.querySelector('.side');
    if (prevSide) sideScroll = prevSide.scrollTop;
    const cur = location.hash.split('?')[0] || '#/';
    const isOn = (href) => (href === '#/' ? cur === '#/' || cur === '#' : cur === href || cur.startsWith(href + '/'));
    const nav = h('nav', { class: 'snav', 'aria-label': 'القائمة الرئيسية' });
    let groupOfPage = null;
    for (const [group, links] of NAV) {
      const items = links.filter(([, , , p]) => allowed(p));
      if (!items.length) continue;
      if (group) nav.appendChild(h('div', { class: 'snav-h' }, group));
      for (const [href, label, ic] of items) {
        const on = isOn(href); if (on) groupOfPage = group;
        nav.appendChild(h('a', { href, class: 'snav-a' + (on ? ' on' : ''), 'aria-current': on ? 'page' : null, onclick: closeNav, 'data-nav': href }, icon(ic), h('span', null, label)));
      }
    }
    const roles = (S.me.roles || []).map(r => ROLE_AR[r] || r).join('، ');
    const side = h('aside', { class: 'side', id: 'side' },
      h('a', { class: 'side-brand', href: '#/' }, h('img', { src: '/assets/images/logo.png', alt: 'NX' }), h('span', null, 'Business Hub')),
      nav,
      h('div', { class: 'side-foot' }, h('a', { href: '/landing/', target: '_blank', rel: 'noopener' }, icon('external-link'), h('span', null, 'عرض صفحات الهبوط'))));
    const bell = h('a', { class: 'tb-btn', href: '#/notifications', 'aria-label': 'الإشعارات', title: 'الإشعارات' }, icon('bell'));
    const cmdBtn = h('button', { class: 'tb-cmdk', type: 'button', 'aria-label': 'بحث وتنقل سريع (Ctrl+K)', title: 'بحث وتنقل سريع', onclick: () => openPalette() },
      icon('search'), h('span', { class: 'tb-cmdk-t' }, 'بحث سريع'), h('kbd', { dir: 'ltr' }, 'Ctrl K'));
    const menu = h('details', { class: 'tb-user' }, h('summary', { 'aria-label': 'الحساب' }, h('span', { class: 'avatar avatar-sm' }, initials(S.me.name || S.me.email)),
      h('span', { class: 'tb-user-t' }, h('b', null, S.me.name || S.me.email), h('small', null, roles)), icon('chevron-down', 'tb-caret')),
      h('div', { class: 'tb-menu' }, h('div', { class: 'tb-menu-h' }, h('b', null, S.me.name || ''), h('small', { class: 'mono' }, S.me.email)),
        h('a', { href: '#/account' }, icon('shield-lock'), 'حسابي والأمان'),
        settingsAllowed().length ? h('a', { href: '#/settings' }, icon('settings'), 'الإعدادات') : null,
        h('a', { href: '#/notifications' }, icon('bell'), 'الإشعارات'),
        h('button', { type: 'button', onclick: logout }, icon('logout'), 'تسجيل الخروج')));
    const top = h('header', { class: 'topbar' },
      h('button', { class: 'tb-btn menu-btn', type: 'button', 'aria-label': 'فتح القائمة', 'aria-controls': 'side', onclick: () => document.body.classList.toggle('nav-open') }, icon('menu-2')),
      h('img', { src: '/assets/images/logo.png', alt: 'NX', class: 'mlogo' }), h('span', { class: 'spacer' }), cmdBtn, bell, menu);
    const acts = actions ? [].concat(actions).filter(Boolean) : [];
    const bold = boldSection(cur);
    const head = h('div', { class: 'page-head' + (bold ? ' nx-hero' : '') },
      bold ? h('span', { class: 'nx-hero-orbs', 'aria-hidden': 'true' }) : null,
      h('div', { class: 'nx-hero-t' },
        bold ? h('span', { class: 'nx-hero-chip' }, icon('sparkles'), bold.label) : null,
        h('div', { class: 'page-pretitle' }, pretitle || groupOfPage || 'لوحة التحكم'), h('h1', { class: 'page-title' }, title)),
      acts.length ? h('div', { class: 'nx-row actions' }, acts) : null);
    const main = h('main', { class: 'main' + (bold ? ` nx-bold nx-sec-${bold.key}` : ''), id: 'main' }, head);
    // requests that need attention: new ones and unread customer replies (owner 6.51)
    if (allowed('leads.read')) api('GET', '/requests/attention').then(a => { const n = (a.new || 0) + (a.unread_replies || 0); const el = nav.querySelector('[data-nav="#/requests"]');
      if (n && el) el.appendChild(h('span', { class: 'snav-count' + (a.unread_replies ? ' hot' : ''), title: `${a.new} جديد · ${a.unread_replies} رد جديد` }, n > 99 ? '99+' : n)); }).catch(() => {});
    // unread tender opportunities beside «فرص المناقصات», exactly like orders (owner 6.173)
    tenderBadgeLocal = false;
    if (allowed('tenders.read')) api('GET', '/tenders/attention').then(a => { if (!tenderBadgeLocal) setTenderBadge(a.unread); }).catch(() => {});
    api('GET', '/notifications?unread=1').then(n => { if (n.unread) bell.appendChild(h('span', { class: 'tb-count' }, n.unread > 99 ? '99+' : n.unread)); }).catch(() => {});
    closeNav();
    clear($app).appendChild(h('div', { class: 'layout' + (bold ? ` nx-bold-layout nx-sec-${bold.key}` : '') }, side, h('div', { class: 'scrim', onclick: closeNav }), h('div', { class: 'page' }, top, main)));
    // Restore the sidebar position instead of jumping to its top, then make
    // sure the active item is visible with the smallest possible adjustment.
    side.scrollTop = sideScroll;
    side.addEventListener('scroll', () => { sideScroll = side.scrollTop; }, { passive: true });
    const onEl = nav.querySelector('.snav-a.on');
    if (onEl) {
      const sr = side.getBoundingClientRect(); const r = onEl.getBoundingClientRect();
      if (r.top < sr.top + 8) side.scrollTop -= (sr.top + 8 - r.top);
      else if (r.bottom > sr.bottom - 8) side.scrollTop += (r.bottom - (sr.bottom - 8));
      sideScroll = side.scrollTop;
    }
    return main; // scroll position is decided by route() (keepScroll), never reset here
  }
  // shell(): a normal page, or, while a settings section is open, that section inside the settings frame.
  function shell(title, actions, ...content) {
    if (S.frame) {
      const items = settingsAllowed();
      const sec = items.find(x => x[0] === S.frame) || items[0];
      const main = baseShell('الإعدادات', null, 'النظام');
      const side = h('nav', { class: 'set-nav', 'aria-label': 'أقسام الإعدادات' });
      for (const [g, list] of SETTINGS) {
        const its = list.filter(x => can(x[3])); if (!its.length) continue;
        side.appendChild(h('div', { class: 'set-h' }, g));
        for (const [k, l, ic, , d] of its) side.appendChild(h('a', { href: `#/settings/${k}`, class: 'set-a' + (k === sec[0] ? ' on' : ''), 'aria-current': k === sec[0] ? 'page' : null },
          h('span', { class: 'set-ic' }, icon(ic)), h('span', null, h('b', null, l), h('small', null, d))));
      }
      const acts = actions ? [].concat(actions).filter(Boolean) : [];
      const body = h('div', { class: 'set-body' }, h('div', { class: 'set-head' }, h('div', null, h('h2', null, sec[1]), h('p', null, sec[4])), acts.length ? h('div', { class: 'nx-row actions' }, acts) : null), content);
      main.appendChild(h('div', { class: 'set-wrap' }, side, body));
      document.title = `${sec[1]} · الإعدادات · NX`;
      return body;
    }
    const main = baseShell(title, actions);
    add(main, content);
    document.title = `${title} · لوحة تحكم NX`;
    return main;
  }
  // Tables become cards on phones: each cell is labelled with its column header.
  function labelTables(root) {
    root.querySelectorAll('table').forEach(t => {
      const heads = [...t.querySelectorAll('thead th')].map(th => th.dataset.label || th.textContent.trim());
      if (!heads.length) { t.classList.add('plain'); return; }
      t.classList.add('cards');
      const tb = t.querySelector('tbody');
      if (tb && !tb.children.length && !t.dataset.empty) { t.dataset.empty = '1'; tb.appendChild(h('tr', { class: 'empty-row' }, h('td', { colspan: heads.length }, h('div', { class: 'empty' }, icon('database'), h('span', null, 'لا توجد بيانات بعد'))))); }
      t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (heads[i] && !td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i]); }));
    });
  }
  let labelTimer;
  new MutationObserver(() => { clearTimeout(labelTimer); labelTimer = setTimeout(() => labelTables($app), 30); }).observe($app, { childList: true, subtree: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeNav(); document.querySelectorAll('details.tb-user[open]').forEach(d => { d.open = false; }); } });
  document.addEventListener('click', (e) => document.querySelectorAll('details.tb-user[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }));

  // ---------------- admin UX layer (owner 6.127) ----------------
  // Additive only: the liked overview/blog/calendar/creative pages keep their
  // layout; this layer adds a command palette, opt-in table sorting/filtering
  // and Recharts-style SVG donuts without restyling existing surfaces.
  const arNorm = (v) => String(v == null ? '' : v).toLowerCase()
    .replace(/[ً-ٰٟ]/g, '').replace(/ـ/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
  function paletteItems() {
    const items = [];
    for (const [group, links] of NAV) for (const [href, label, ic, perm] of links)
      if (allowed(perm)) items.push({ group: group || 'الرئيسية', label, ic, href, kw: href });
    for (const [group, links] of SETTINGS) for (const [key, label, ic, perm, desc] of links)
      if (can(perm)) items.push({ group: 'الإعدادات · ' + group, label, ic, href: `#/settings/${key}`, kw: desc || '' });
    const go = (href) => () => { if (location.hash === href) route(); else location.hash = href; };
    const acts = [
      ['طلبات مزعجة للمراجعة والتحرير', 'inbox', 'leads.read', go('#/requests?status=spam'), 'spam مزعج تحرير'],
      ['إحالات بانتظار الدفع', 'hourglass', 'referrals.read', go('#/referrals?status=awaiting_payment'), 'awaiting payment فاتورة'],
      ['طلبات سحب بانتظار المراجعة', 'wallet', 'commissions.read', go('#/payouts'), 'withdrawal صرف سحب'],
      ['صفحة هبوط جديدة', 'plus', 'landing.write', go('#/pages?new=1'), 'landing create'],
      ['رابط تتبع جديد', 'link', 'tracking.write', go('#/links?new=1'), 'tracking link utm'],
      ['تسجيل عميل محتمل يدويًا', 'user-check', 'leads.write', () => manualLeadDialog(), 'lead manual'],
      ['إصدار فاتورة', 'receipt', 'payments.record', () => invoiceDialog(), 'invoice'],
      ['تسجيل دفعة', 'credit-card', 'payments.record', () => paymentDialog(), 'payment'],
      ['مراسلة جديدة', 'mail', 'leads.read', go('#/emails/new'), 'email compose'],
      ['تحديث الصفحة الحالية', 'refresh', null, () => route(), 'reload refresh'],
    ];
    for (const [label, ic, perm, run, kw] of acts)
      if (!perm || can(perm)) items.push({ group: 'إجراءات سريعة', label, ic, run, kw });
    return items;
  }
  let paletteEl = null; let paletteState = null;
  function closePalette() {
    if (!paletteEl || paletteEl.hidden) return;
    paletteEl.hidden = true;
    const back = paletteState && paletteState.back;
    paletteState = null;
    if (back && document.contains(back)) back.focus();
  }
  function openPalette() {
    if (!S.me) return;
    if (document.querySelector('dialog[open]')) return; // a modal owns the screen; palette stays under it
    if (!paletteEl) {
      const input = h('input', { class: 'nx-cmdk-in', type: 'search', placeholder: 'ابحث عن صفحة أو إجراء…', 'aria-label': 'بحث سريع',
        role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'nx-cmdk-list', autocomplete: 'off' });
      const list = h('div', { class: 'nx-cmdk-list', id: 'nx-cmdk-list', role: 'listbox', 'aria-label': 'النتائج' });
      paletteEl = h('div', { class: 'nx-cmdk-backdrop', hidden: true, onclick: (e) => { if (e.target === paletteEl) closePalette(); } },
        h('div', { class: 'nx-cmdk', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'البحث والتنقل السريع' },
          h('div', { class: 'nx-cmdk-head' }, icon('search'), input, h('kbd', { dir: 'ltr' }, 'Esc')),
          list,
          h('div', { class: 'nx-cmdk-foot' }, h('span', null, '↑↓ للتنقل'), h('span', null, 'Enter للفتح'), h('span', null, 'Esc للإغلاق'))));
      document.body.appendChild(paletteEl);
      const draw = () => {
        const q = arNorm(input.value); const toks = q ? q.split(/\s+/) : [];
        const all = paletteState.items.filter(it => !toks.length
          || toks.every(t => arNorm(`${it.label} ${it.group} ${it.kw || ''}`).includes(t)));
        paletteState.shown = all.slice(0, 40);
        if (paletteState.at >= paletteState.shown.length) paletteState.at = Math.max(0, paletteState.shown.length - 1);
        clear(list);
        if (!paletteState.shown.length) list.appendChild(h('div', { class: 'nx-cmdk-none' }, 'لا نتائج مطابقة. جرّب كلمة أخرى.'));
        let lastGroup = null;
        paletteState.shown.forEach((it, i) => {
          if (it.group !== lastGroup) { lastGroup = it.group; list.appendChild(h('div', { class: 'nx-cmdk-g', 'aria-hidden': 'true' }, it.group)); }
          const row = h('div', { class: 'nx-cmdk-r' + (i === paletteState.at ? ' on' : ''), id: 'nx-cmdk-' + i,
            role: 'option', 'aria-selected': i === paletteState.at ? 'true' : 'false',
            onmouseenter: () => { paletteState.at = i; draw(); },
            onclick: () => pick(i) }, icon(it.ic || 'arrow-left'), h('span', { class: 'nx-cmdk-l' }, it.label),
            it.href ? h('small', { class: 'mono', dir: 'ltr' }, it.href.replace('#', '')) : h('small', null, 'إجراء'));
          list.appendChild(row);
        });
        input.setAttribute('aria-activedescendant', paletteState.shown.length ? 'nx-cmdk-' + paletteState.at : '');
        const on = list.querySelector('.nx-cmdk-r.on');
        if (on) on.scrollIntoView({ block: 'nearest' });
      };
      const pick = (i) => {
        const it = paletteState.shown[i]; if (!it) return;
        closePalette();
        if (it.run) it.run();
        else if (location.hash === it.href) route();
        else location.hash = it.href;
      };
      const move = (d) => { const n = paletteState.shown.length; if (!n) return;
        paletteState.at = (paletteState.at + d + n) % n; draw(); };
      input.addEventListener('input', () => { paletteState.at = 0; draw(); });
      input.addEventListener('keydown', (e) => {
        // RTL-aware: the list is vertical, so ↑/↓ (and Ctrl+N/P, Ctrl+J/K) move;
        // ←/→ keep their text-editing meaning inside the Arabic query.
        if (e.key === 'ArrowDown' || (e.ctrlKey && ['n', 'j'].includes(e.key.toLowerCase()))) { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key.toLowerCase() === 'p')) { e.preventDefault(); move(-1); }
        else if (e.key === 'Home') { e.preventDefault(); paletteState.at = 0; draw(); }
        else if (e.key === 'End') { e.preventDefault(); paletteState.at = Math.max(0, paletteState.shown.length - 1); draw(); }
        else if (e.key === 'PageDown') { e.preventDefault(); move(8); }
        else if (e.key === 'PageUp') { e.preventDefault(); move(-8); }
        else if (e.key === 'Enter') { e.preventDefault(); pick(paletteState.at); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
        else if (e.key === 'Tab') { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
      });
      paletteEl._input = input; paletteEl._draw = draw;
    }
    paletteState = { items: paletteItems(), shown: [], at: 0, back: document.activeElement };
    paletteEl.hidden = false;
    paletteEl._input.value = '';
    paletteEl._draw();
    paletteEl._input.focus();
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      if (!S.me) return;
      e.preventDefault();
      if (paletteEl && !paletteEl.hidden) closePalette(); else openPalette();
    }
  });
  // Generic opt-in sortable/filterable table (owner 6.127). Sorting/filtering
  // act on the rows already loaded, so server filters and pagination are
  // preserved exactly; a third click on a header restores the original order.
  function sortVal(cell) {
    const raw = cell && cell.dataset && cell.dataset.sortValue != null ? cell.dataset.sortValue : (cell ? cell.textContent : '');
    const t = arNorm(raw).replace(/,/g, '');
    if (/^-?\d+(\.\d+)?$/.test(t)) return { n: parseFloat(t), t };
    const numM = t.match(/-?\d+(\.\d+)?/);
    const date = Date.parse(String(raw).trim());
    if (!isNaN(date) && /\d{4}-\d{2}-\d{2}/.test(String(raw))) return { n: date, t };
    return { n: numM && /^[^a-z\u0600-\u06ff]*-?\d/.test(t) ? parseFloat(numM[0]) : null, t };
  }
  function sortableTable(table, { filter = false, label = 'الجدول' } = {}) {
    if (!table || table.dataset.nxSortable) return table;
    const thead = table.querySelector('thead'); const tbody = table.querySelector('tbody');
    if (!thead || !tbody) return table;
    table.dataset.nxSortable = '1';
    table.classList.add('nx-sortable');
    const rows = () => [...tbody.children].filter(tr => !tr.classList.contains('empty-row')
      && !tr.classList.contains('nx-no-match') && !(tr.children.length === 1 && tr.children[0].hasAttribute('colspan')));
    rows().forEach((tr, i) => { tr.dataset.nxIdx = i; });
    let cur = { col: -1, dir: 0 };
    const heads = [...thead.querySelectorAll('th')];
    heads.forEach((th, col) => {
      const text = th.textContent.trim();
      th.dataset.label = text;
      if (!text) return;
      const arrow = h('span', { class: 'nx-sort-ar', 'aria-hidden': 'true' }, '↕');
      const btn = h('button', { class: 'nx-sort-btn', type: 'button', title: `فرز حسب ${text}`,
        'aria-label': `فرز حسب ${text}`, onclick: () => {
          const dir = cur.col === col ? (cur.dir === 1 ? -1 : cur.dir === -1 ? 0 : 1) : 1;
          cur = { col: dir ? col : -1, dir };
          heads.forEach((x, i) => { x.removeAttribute('aria-sort');
            const a = x.querySelector('.nx-sort-ar'); if (a) a.textContent = i === cur.col ? (dir === 1 ? '↑' : '↓') : '↕';
            const b = x.querySelector('.nx-sort-btn'); if (b) b.classList.toggle('on', i === cur.col); });
          if (dir) th.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
          const data = rows();
          data.sort((a, b) => {
            if (!dir) return Number(a.dataset.nxIdx) - Number(b.dataset.nxIdx);
            const va = sortVal(a.children[col]); const vb = sortVal(b.children[col]);
            let c = va.n != null && vb.n != null ? va.n - vb.n : va.t.localeCompare(vb.t, 'ar');
            if (!c) c = Number(a.dataset.nxIdx) - Number(b.dataset.nxIdx);
            return c * dir;
          });
          data.forEach(tr => tbody.appendChild(tr));
          const no = tbody.querySelector('.nx-no-match'); if (no) tbody.appendChild(no);
        } }, h('span', null, text), arrow);
      clear(th).appendChild(btn);
    });
    if (!filter) return table;
    const q = h('input', { type: 'search', class: 'nx-tbl-q', placeholder: `تصفية فورية في المعروض من ${label}…`,
      'aria-label': `تصفية ${label}` });
    const count = h('span', { class: 'small muted nx-tbl-count', 'aria-live': 'polite' });
    const apply = () => {
      const toks = arNorm(q.value).split(/\s+/).filter(Boolean);
      let shown = 0;
      rows().forEach(tr => {
        const hit = !toks.length || toks.every(t => arNorm(tr.textContent).includes(t));
        tr.hidden = !hit; if (hit) shown++;
      });
      let no = tbody.querySelector('.nx-no-match');
      if (!shown && rows().length) {
        if (!no) { no = h('tr', { class: 'nx-no-match' }, h('td', { colspan: heads.length, class: 'muted' }, 'لا صفوف مطابقة للتصفية.')); tbody.appendChild(no); }
        no.hidden = false;
      } else if (no) no.hidden = true;
      count.textContent = toks.length ? `عرض ${num(shown)} من ${num(rows().length)}` : '';
    };
    q.addEventListener('input', apply);
    const clearBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { q.value = ''; apply(); q.focus(); } }, icon('x'), 'مسح');
    return h('div', { class: 'nx-tbl' }, h('div', { class: 'nx-tbl-bar' }, icon('filter'), q, count, clearBtn), table);
  }
  // Recharts-style donut (owner 6.127): SVG arcs, centre total, legend with
  // shares; values come only from data the page already loaded.
  const DONUT_COLORS = ['#205295', '#2C74B3', '#1F7A4D', '#E59A00', '#7C5CFC', '#D64570', '#0E7C86', '#8A94A6'];
  function donutChart(parts, { label = 'التوزيع', format = (v) => num(v) } = {}) {
    const data = (parts || []).map(([l, v]) => [l, Math.max(0, parseFloat(v) || 0)]).filter(([, v]) => v > 0);
    const total = data.reduce((a, [, v]) => a + v, 0);
    if (!total) return h('p', { class: 'small muted' }, 'لا بيانات كافية للرسم بعد.');
    const R = 62, C = 2 * Math.PI * R; let off = 0;
    const mk = (t, a) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const svg = mk('svg', { viewBox: '0 0 160 160', class: 'nx-donut', role: 'img', 'aria-label': label });
    svg.appendChild(mk('circle', { cx: 80, cy: 80, r: R, class: 'nx-donut-bg' }));
    data.forEach(([l, v], i) => {
      const frac = v / total;
      const seg = mk('circle', { cx: 80, cy: 80, r: R, class: 'nx-donut-seg',
        stroke: DONUT_COLORS[i % DONUT_COLORS.length],
        'stroke-dasharray': `${Math.max(0, frac * C - 2).toFixed(1)} ${C.toFixed(1)}`,
        'stroke-dashoffset': (-off * C).toFixed(1) });
      const fv = format(v); const t = mk('title', {}); t.textContent = `${l}: ${fv && fv.nodeType ? fv.textContent : fv} (${Math.round(frac * 100)}%)`; seg.appendChild(t);
      svg.appendChild(seg); off += frac;
    });
    const c1 = mk('text', { x: 80, y: 78, class: 'nx-donut-total' }); const ft = format(total); c1.textContent = ft && ft.nodeType ? ft.textContent : ft; svg.appendChild(c1);
    const c2 = mk('text', { x: 80, y: 96, class: 'nx-donut-cap' }); c2.textContent = 'الإجمالي'; svg.appendChild(c2);
    return h('div', { class: 'nx-donut-wrap' }, svg,
      h('ul', { class: 'nx-donut-legend' }, data.map(([l, v], i) =>
        h('li', null, h('span', { class: 'fin-dot nx-donut-dot c' + (i % DONUT_COLORS.length) }),
          h('span', null, l), h('b', null, format(v)), h('small', { class: 'muted' }, `${Math.round(v / total * 100)}%`)))));
  }
  // ---------------- affectui-inspired layer (owner 6.128) ----------------
  // Additive only, vanilla + NX identity: Decision Inbox and a since-last-visit
  // summary appended to the overview, expandable tool-call cards for assistant
  // actions, an email draft review step, and reusable empty states / filter
  // chips. Every action reuses an existing endpoint and its existing
  // permission; nothing here invents an API or restyles a liked page.
  function emptyState(ic, title, sub, action) {
    return h('div', { class: 'nx-empty', role: 'status' }, icon(ic || 'inbox'),
      h('b', null, title), sub ? h('span', null, sub) : null, action || null);
  }
  // Filter-menu chips: links keep server filters exactly; buttons filter rows
  // already loaded. One active chip, count badge optional.
  function filterChips(items, label) {
    return h('nav', { class: 'nx-filter-chips', 'aria-label': label || 'تصفية' }, items.filter(Boolean).map(it =>
      it.href
        ? h('a', { class: 'nx-chip' + (it.active ? ' on' : ''), href: it.href, 'aria-current': it.active ? 'page' : null },
            it.icon ? icon(it.icon) : null, it.label, it.count != null ? h('span', { class: 'nx-chip-n' }, num(it.count)) : null)
        : h('button', { class: 'nx-chip' + (it.active ? ' on' : ''), type: 'button', 'aria-pressed': it.active ? 'true' : 'false', onclick: it.onClick },
            it.icon ? icon(it.icon) : null, it.label, it.count != null ? h('span', { class: 'nx-chip-n' }, num(it.count)) : null)));
  }
  const CHANNEL_AR = { mcp: 'مساعد MCP', admin: 'اللوحة', api: 'API', system: 'النظام', public: 'عام' };
  // One-line expandable card for an audit/assistant action: actor, action,
  // entity and time on the summary line; raw code, channel and the
  // before/after/meta payload inside. Text nodes only, as everywhere here.
  function toolCallCard(a) {
    const entity = a.entity_type ? `${AUD_E[a.entity_type] || a.entity_type}${a.entity_id != null ? ' #' + a.entity_id : ''}` : '—';
    const detail = (a.before || a.after || (a.meta && Object.keys(a.meta).length))
      ? h('pre', { class: 'mono nx-tool-json', dir: 'ltr' }, JSON.stringify({ before: a.before, after: a.after, meta: a.meta }, null, 2)) : null;
    return h('details', { class: 'nx-tool' + (a.channel === 'mcp' ? ' is-assistant' : '') },
      h('summary', null,
        h('span', { class: 'nx-tool-ic' }, icon(a.channel === 'mcp' ? 'sparkles' : a.channel === 'system' ? 'server' : 'user')),
        h('b', { class: 'nx-tool-actor' }, a.actor_label || '—'),
        h('span', { class: 'nx-tool-act' }, auditLabel(a.action)),
        h('span', { class: 'nx-tool-ent small muted' }, entity),
        h('span', { class: 'spacer' }),
        h('span', { class: 'small muted nx-tool-at' }, fmtDate(a.at)),
        icon('chevron-down', 'nx-tool-caret')),
      h('div', { class: 'nx-tool-body' },
        h('div', { class: 'small muted' }, `القناة: ${CHANNEL_AR[a.channel] || a.channel || '—'} · `, h('span', { class: 'mono', dir: 'ltr' }, a.action || '')),
        detail,
        can('audit.read') && a.entity_type
          ? h('a', { class: 'btn sm', href: `#/audit?entity_type=${encodeURIComponent(a.entity_type)}${a.entity_id != null ? '&entity_id=' + encodeURIComponent(a.entity_id) : ''}` }, icon('history'), 'كل أحداث هذا العنصر')
          : null));
  }
  // Latest assistant (MCP) actions for the connections page; audit.read only,
  // existing GET /audit, filtered to the mcp channel in the browser.
  async function assistantActionsCard() {
    if (!can('audit.read')) return null;
    const list = await api('GET', '/audit').catch(() => null);
    if (!list) return null;
    const items = (list.items || []).filter(a => a.channel === 'mcp').slice(0, 8);
    return h('section', { class: 'card raw nx-tools-card' },
      h('div', { class: 'card-header' }, icon('sparkles'), h('h3', { class: 'card-title' }, 'آخر إجراءات المساعدين'),
        h('span', { class: 'spacer' }), h('a', { class: 'btn sm', href: '#/audit' }, 'سجل التدقيق كاملاً', icon('chevron-left'))),
      h('div', { class: 'card-body' }, items.length
        ? h('div', { class: 'nx-tools' }, items.map(toolCallCard))
        : emptyState('sparkles', 'لا إجراءات مساعدين بعد', 'عندما يعمل مساعد عبر اتصال MCP يظهر كل إجراء له هنا بسطر واحد قابل للتوسيع.')));
  }
  // Change summary since the last visit: a localStorage timestamp (per user)
  // plus counts from the overview payload already loaded. First visit only
  // seeds the timestamp; dismissing re-baselines it. Session-cached so
  // re-rendering the overview does not make the banner vanish mid-visit.
  function changeSummary(o) {
    if (S.changeDismissed) return null;
    if (!S.changeSummary) {
      const key = `nx-admin-last-visit:${(S.me && S.me.email) || ''}`;
      let prev = null;
      try { prev = Number(localStorage.getItem(key)) || null; } catch (_) { prev = null; }
      try { localStorage.setItem(key, String(Date.now())); } catch (_) { /* private mode */ }
      if (!prev || prev > Date.now()) { S.changeSummary = { none: true }; return null; }
      const activity = (o.recent_activity || []).filter(a => new Date(a.at).getTime() > prev);
      const pending = (o.leads ? o.leads.new || 0 : 0) + (o.affiliates ? o.affiliates.pending || 0 : 0)
        + (o.knowledge_pending || 0) + (o.finance && o.finance.payments ? o.finance.payments.pending || 0 : 0);
      S.changeSummary = { prev, activity: activity.length,
        assistant: activity.filter(a => a.channel === 'mcp').length, pending };
    }
    const s = S.changeSummary;
    if (s.none || (!s.activity && !s.pending)) return null;
    const parts = [];
    if (s.activity) parts.push(`${num(s.activity)}${s.activity >= 10 ? '+' : ''} نشاطًا مسجلاً${s.assistant ? `، منها ${num(s.assistant)} إجراء مساعد` : ''}`);
    if (s.pending) parts.push(`${num(s.pending)} عنصرًا ينتظر قرارك الآن`);
    const box = h('section', { class: 'nx-change', role: 'status' }, icon('history'),
      h('div', { class: 'nx-change-t' }, h('b', null, 'منذ آخر زيارة'), h('span', null,
        ` (${fmtDate(new Date(s.prev).toISOString())}): ${parts.join(' · ')}.`)),
      h('span', { class: 'spacer' }),
      can('audit.read') ? h('a', { class: 'btn sm', href: '#/audit' }, 'سجل التدقيق') : null,
      h('button', { class: 'nx-change-x', type: 'button', 'aria-label': 'إخفاء ملخص التغييرات', onclick: () => {
        S.changeDismissed = true;
        try { localStorage.setItem(`nx-admin-last-visit:${(S.me && S.me.email) || ''}`, String(Date.now())); } catch (_) { /* ignore */ }
        box.remove();
      } }, icon('x')));
    return box;
  }
  // Decision Inbox (owner 6.128): everything waiting for the owner, in one
  // appended overview section. Each group is permission-gated on its read
  // permission, quick actions on the exact write permission the backend
  // requires, and every call is an existing endpoint:
  //   instruction proposals  GET /content/guides + POST /content/guides/:key/decide (content.manage)
  //   pending marketers      GET /affiliates?status=… + POST /affiliates/:id/status (affiliates.manage)
  //   withdrawals            GET /withdrawals?status=pending + POST /withdrawals/:id/approve|reject (commissions.approve)
  //   referral reviews       GET /referrals?status=under_review + the existing review dialog (referrals.manage)
  // Rejections that need a reason ask for it, exactly as their own pages do;
  // a failed source is named, never silently dropped.
  async function decisionInbox() {
    const groups = [];
    const load = async (key, label, ic, href, perm, fn) => {
      if (!can(perm)) return;
      try { groups.push({ key, label, ic, href, items: await fn() }); }
      catch (e) { groups.push({ key, label, ic, href, items: [], err: e }); }
    };
    await Promise.all([
      load('guides', 'مقترحات التعليمات', 'clipboard-list', '#/content/blog?tab=guides', 'content.read', async () =>
        ((await api('GET', '/content/guides')).items || []).filter(g => g.draft).map(g => ({
          title: g.title, sub: `مقترح من ${g.draft.by || 'المساعد'} · ${fmtDate(g.draft.at)}${g.draft.note ? ' · ' + g.draft.note : ''}`,
          href: String(g.key).startsWith('social') ? '#/content/social?tab=guides' : '#/content/blog?tab=guides',
          actions: can('content.manage') ? [
            { label: 'اعتماد ونشر', primary: true, run: () => confirm('اعتماد هذا النص؟ يُطبق من التشغيل القادم.')
              && act(() => api('POST', `/content/guides/${g.key}/decide`, { accept: true, expected_sha256: g.draft.sha256 }), 'اعتُمد الإصدار الجديد') },
            { label: 'رفض', danger: true, run: () => confirm('رفض المقترح؟')
              && act(() => api('POST', `/content/guides/${g.key}/decide`, { accept: false }), 'رُفض المقترح') },
          ] : [],
        }))),
      load('marketers', 'مسوقون بانتظار القرار', 'users-group', '#/affiliates?status=pending_approval', 'affiliates.read', async () => {
        const [a, b] = await Promise.all([api('GET', '/affiliates?status=pending_approval'),
          api('GET', '/affiliates?status=pending_verification')]);
        return [...(a.items || []), ...(b.items || [])].map(m => ({
          title: m.display_name, sub: `${badgeText(m.status)} · ${m.email || ''} · سجّل ${fmtDate(m.created_at)}`,
          href: `#/affiliates/${m.id}`,
          actions: can('affiliates.manage') ? [
            m.status === 'pending_verification'
              ? { label: 'اعتبار البريد مؤكدًا', primary: true, run: () => confirm(`اعتبار بريد «${m.display_name}» مؤكدًا؟ ينتقل لانتظار الموافقة.`)
                  && act(() => api('POST', `/affiliates/${m.id}/status`, { status: 'pending_approval' }), 'صار بانتظار الموافقة') }
              : { label: 'موافقة وتفعيل', primary: true, run: () => confirm(`موافقة وتفعيل «${m.display_name}»؟ يُنشأ كوده ويصله بريد التفعيل.`)
                  && act(() => api('POST', `/affiliates/${m.id}/status`, { status: 'active' }), 'فُعّل المسوق') },
            { label: 'رفض', danger: true, run: () => { const reason = prompt('سبب الرفض (يُسجّل ويُرسل للمسوق):');
                return reason && act(() => api('POST', `/affiliates/${m.id}/status`, { status: 'rejected', reason }), 'رُفض الطلب'); } },
          ] : [],
        }));
      }),
      load('withdrawals', 'طلبات سحب بانتظار المراجعة', 'cash', '#/payouts?status=pending', 'commissions.read', async () =>
        ((await api('GET', '/withdrawals?status=pending')).items || []).map(w => ({
          title: `${w.affiliate_name || 'مسوق'} · ${w.ref || '#' + w.id}`,
          sub: `${fmtDate(w.created_at || w.requested_at)} · ${num(w.commissions_count || 0)} عمولة`,
          amount: moneyEl(w.amount, w.currency), href: '#/payouts?status=pending',
          actions: can('commissions.approve') ? [
            { label: 'اعتماد', primary: true, run: () => confirm('اعتماد طلب السحب؟ التحويل البنكي خطوة منفصلة بعد الاعتماد.')
              && act(() => api('POST', `/withdrawals/${w.id}/approve`, {}), 'اعتُمد طلب السحب') },
            { label: 'رفض', danger: true, run: () => { const reason = prompt('سبب الرفض (يصل إلى المسوق):');
                return reason && act(() => api('POST', `/withdrawals/${w.id}/reject`, { reason }), 'رُفض طلب السحب'); } },
          ] : [],
        }))),
      load('referrals', 'إحالات قيد المراجعة', 'arrows-split-2', '#/referrals?status=under_review', 'referrals.read', async () =>
        ((await api('GET', '/referrals?status=under_review')).items || []).map(r => ({
          title: `R-${String(r.id).padStart(5, '0')} · ${r.affiliate_name}`,
          sub: `${r.lead_ref || ''}${r.interest ? ' · ' + r.interest : ''} · ${fmtDate(r.created_at)}`,
          href: '#/referrals?status=under_review',
          // No safe one-click approve/reject exists: review needs a target
          // status and a reason, so the inbox opens the existing dialog.
          actions: can('referrals.manage') ? [{ label: 'مراجعة', primary: true, run: () => { reviewDialog(r); return null; } }] : [],
        }))),
    ]);
    if (!groups.length) return null;
    const order = ['guides', 'marketers', 'withdrawals', 'referrals'];
    groups.sort((x, y) => order.indexOf(x.key) - order.indexOf(y.key));
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    const section = h('section', { class: 'card raw nx-inbox', id: 'nx-decision-inbox' });
    let filter = '';
    const paint = () => {
      const shown = groups.filter(g => !filter || g.key === filter);
      section.replaceChildren(
        h('div', { class: 'card-header' }, icon('inbox'), h('h3', { class: 'card-title' }, 'صندوق القرارات'),
          total ? h('span', { class: 'nx-inbox-n' }, num(total)) : null,
          h('span', { class: 'spacer' }), h('span', { class: 'small text-secondary' }, 'كل ما ينتظر قرارك في مكان واحد')),
        h('div', { class: 'card-body' },
          filterChips([{ label: 'الكل', active: !filter, count: total, onClick: () => { filter = ''; paint(); } },
            ...groups.map(g => ({ label: g.label, icon: g.ic, active: filter === g.key, count: g.items.length,
              onClick: () => { filter = filter === g.key ? '' : g.key; paint(); } }))], 'تصفية صندوق القرارات'),
          !total && !groups.some(g => g.err)
            ? emptyState('circle-check', 'لا قرارات تنتظر', 'مقترحات التعليمات والمسوقون وطلبات السحب والإحالات قيد المراجعة ستظهر هنا متى وُجدت.')
            : shown.map(g => h('div', { class: 'nx-inbox-g' },
                h('div', { class: 'nx-inbox-gh' }, icon(g.ic), h('b', null, g.label),
                  h('span', { class: 'small muted' }, num(g.items.length)), h('span', { class: 'spacer' }),
                  h('a', { class: 'btn sm', href: g.href }, 'فتح الصفحة', icon('chevron-left'))),
                g.err ? h('p', { class: 'small muted' }, `تعذر تحميل هذه المجموعة الآن (${g.err.message}). افتح صفحتها للمراجعة.`)
                  : !g.items.length ? h('p', { class: 'small muted nx-inbox-none' }, 'لا شيء هنا الآن.')
                  : g.items.slice(0, 5).map(it => h('div', { class: 'nx-inbox-r' },
                      h('div', { class: 'nx-inbox-m' }, h('a', { href: it.href }, h('b', null, it.title)),
                        h('div', { class: 'small muted' }, it.sub)),
                      it.amount ? h('b', { class: 'nx-inbox-amt' }, it.amount) : null,
                      h('div', { class: 'row nx-inbox-a' }, it.actions.map(a =>
                        h('button', { class: 'btn sm' + (a.primary ? ' primary' : a.danger ? ' danger' : ''), type: 'button',
                          onclick: async () => { const r = await a.run(); if (r) { const fresh = await decisionInbox(); if (fresh) section.replaceWith(fresh); } } }, a.label))))),
                g.items.length > 5 ? h('a', { class: 'small', href: g.href }, `و${num(g.items.length - 5)} أخرى في صفحتها…`) : null))));
    };
    paint();
    return section;
  }
  const badgeText = (s) => T.status[s] || s;
  async function logout() { await act(() => api('POST', '/auth/logout')); S.me = null; S.cache = {}; S.changeSummary = null; S.changeDismissed = false; renderLogin(); }

  function renderLogin() {
    const err = h('div');
    const email = h('input', { type: 'email', autocomplete: 'username', required: true, class: 'ltr' });
    const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const form = h('form', { class: 'login', onsubmit: async (e) => {
      e.preventDefault();
      const r = await act(() => api('POST', '/auth/login', { email: email.value, password: pw.value }), null, err);
      if (r && r.mfa_required) return renderMfaStep();
      if (r) { S.me = r.user; route(); }
    } }, h('h1', null, 'تسجيل الدخول'), h('p', { class: 'text-secondary' }, 'لوحة تحكم NX Business Hub'), err,
      h('label', { class: 'f' }, h('span', null, 'البريد الإلكتروني'), email),
      h('label', { class: 'f' }, h('span', null, 'كلمة المرور'), pw),
      h('button', { class: 'btn primary w-100', type: 'submit' }, icon('lock'), 'دخول'));
    clear($app).appendChild(h('div', { class: 'login-wrap' }, h('div', { class: 'login-side' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions' }),
      h('h2', null, 'مركز أعمال NX'), h('p', null, 'صفحات الهبوط، التتبع، العملاء المحتملون، المسوقون والمدفوعات في مكان واحد.')), h('div', { class: 'login-main' }, form)));
    document.title = 'تسجيل الدخول · لوحة تحكم NX';
    email.focus();
  }
  function renderMfaStep() {
    const err = h('div');
    const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, maxlength: 11, class: 'ltr code-input', placeholder: '123456' });
    const form = h('form', { class: 'login', onsubmit: async (e) => {
      e.preventDefault();
      const r = await act(() => api('POST', '/auth/mfa', { code: code.value.trim() }), null, err);
      if (r) { S.me = r.user; route(); } else if (err.textContent && /again|مجدد/i.test(err.textContent)) setTimeout(renderLogin, 1500);
    } }, h('h1', null, 'التحقق بخطوتين'), h('p', { class: 'text-secondary' }, 'أدخل الرمز المكوّن من 6 أرقام من تطبيق المصادقة في جوالك. إذا فقدت جوالك، أدخل أحد رموز الاسترداد.'), err,
      h('label', { class: 'f' }, h('span', null, 'رمز التحقق'), code),
      h('button', { class: 'btn primary w-100', type: 'submit' }, icon('shield-lock'), 'تحقق'),
      h('button', { class: 'btn w-100 mt-2', type: 'button', onclick: renderLogin }, 'رجوع'));
    clear($app).appendChild(h('div', { class: 'login-wrap' }, h('div', { class: 'login-side' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions' }),
      h('h2', null, 'مركز أعمال NX'), h('p', null, 'حماية إضافية لحسابك: كلمة المرور وحدها لا تكفي للدخول.')), h('div', { class: 'login-main' }, form)));
    document.title = 'التحقق بخطوتين · لوحة تحكم NX';
    code.focus();
  }

  // Social Intelligence Center (owner 6.163; visual redesign 6.164):
  // command center + full in-platform operations console (every free tool
  // runnable here, like the Monid site) + visual evidence cards with media,
  // metrics and charts. Results are never text-only rows.
  const SI_PLAT = {
    tiktok: { label: 'TikTok', ar: 'تيك توك', c1: '#0f0f14', c2: '#25f4ee', glyph: '♪' },
    youtube: { label: 'YouTube', ar: 'يوتيوب', c1: '#c81e1e', c2: '#ff5a3c', glyph: '▶' },
    instagram: { label: 'Instagram', ar: 'إنستغرام', c1: '#7c3aed', c2: '#f59e0b', glyph: '◎' },
    reddit: { label: 'Reddit', ar: 'ريديت', c1: '#ea580c', c2: '#fbbf24', glyph: '◉' },
    linkedin: { label: 'LinkedIn', ar: 'لينكدإن', c1: '#0a66c2', c2: '#38bdf8', glyph: 'in' },
    people: { label: 'People', ar: 'الأشخاص', c1: '#6d28d9', c2: '#c084fc', glyph: '◍' },
    web: { label: 'Web', ar: 'الويب', c1: '#0f766e', c2: '#2dd4bf', glyph: '◎' },
    defi: { label: 'DeFi', ar: 'الرصد المالي', c1: '#b45309', c2: '#facc15', glyph: '◆' },
  };
  const siPlat = (k) => SI_PLAT[k] || SI_PLAT.web;
  const siFmt = (n) => { n = Number(n) || 0;
    if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return num(Math.round(n)); };
  const SI_METRICS = [['views', 'مشاهدة', 'eye'], ['likes', 'إعجاب', 'trending-up'],
    ['comments', 'تعليق', 'message-2'], ['shares', 'مشاركة', 'send'],
    ['followers', 'متابع', 'users'], ['following', 'يتابع', 'user-check'],
    ['posts', 'منشور', 'layout-grid'], ['tvl', 'TVL $', 'coins'], ['price', 'السعر $', 'cash']];
  function siMetricChips(metrics, max) {
    const rows = SI_METRICS.filter(([k]) => metrics && metrics[k] != null).slice(0, max || 5);
    if (!rows.length) return null;
    return h('div', { class: 'si-metrics' }, rows.map(([k, label, ic]) =>
      h('span', { class: 'si-metric', title: label }, icon(ic), h('b', null, siFmt(metrics[k])), h('small', null, label))));
  }
  // Log-scale engagement bars: views dwarf likes, linear bars would hide them.
  function siEngagement(metrics, color) {
    const rows = SI_METRICS.filter(([k]) => metrics && metrics[k] > 0 && k !== 'price').slice(0, 4);
    if (rows.length < 2) return null;
    const top = Math.max(...rows.map(([k]) => Math.log10(metrics[k] + 1)));
    return h('div', { class: 'si-chart', 'aria-label': 'مؤشرات التفاعل' }, rows.map(([k, label]) =>
      h('div', { class: 'si-chart-row' }, h('small', null, label),
        h('span', { class: 'si-chart-track' }, h('span', { style: `width:${Math.max(4, Math.round(Math.log10(metrics[k] + 1) / top * 100))}%;background:${color}` })),
        h('b', null, siFmt(metrics[k])))));
  }
  function siCover(item, platform, big) {
    const p = siPlat(platform);
    const box = h('div', { class: 'si-cover' + (big ? ' big' : ''), style: `background:linear-gradient(135deg,${p.c1},${p.c2})` },
      h('span', { class: 'si-glyph', 'aria-hidden': 'true' }, p.glyph),
      h('span', { class: 'si-cover-plat' }, p.label));
    const src = item && (item.image || item.cover || item.avatar);
    if (item && item.video && big) { const v = h('video', { src: item.video, poster: src || null, controls: true, preload: 'metadata', playsinline: true });
      v.addEventListener('error', () => v.remove()); box.insertBefore(v, box.firstChild); }
    else if (src) { const img = h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      img.addEventListener('error', () => img.remove()); box.insertBefore(img, box.firstChild); }
    if (item && (item.video || item.url) && !big) box.appendChild(h('span', { class: 'si-play', 'aria-hidden': 'true' }, '▶'));
    if (item && item.duration) box.appendChild(h('span', { class: 'si-dur' }, Math.floor(item.duration / 60) + ':' + String(Math.round(item.duration % 60)).padStart(2, '0')));
    return box;
  }
  function siItemCard(item, platform) {
    const p = siPlat(platform);
    return h('article', { class: 'si-item' }, siCover(item, platform),
      h('div', { class: 'si-item-body' },
        item.author || item.handle ? h('div', { class: 'si-author' },
          item.avatar ? (() => { const a = h('img', { src: item.avatar, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
            a.addEventListener('error', () => a.remove()); return a; })() : h('span', { class: 'si-ava', style: `background:${p.c1}` }, (item.author || p.label).slice(0, 1)),
          h('span', null, h('b', null, item.author || item.handle), item.handle ? h('small', null, ' @' + item.handle) : null)) : null,
        h('p', { class: 'si-item-title' }, item.title || item.text || '—'),
        siMetricChips(item.metrics, 4), siEngagement(item.metrics, p.c1),
        item.url ? h('a', { class: 'si-src', href: item.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), 'فتح المصدر') : null));
  }
  function siResultCard(r, onOpen) {
    const p = siPlat(r.platform); const n = r.normalized || {};
    const items = n.items || [];
    const head = items[0] || { title: r.title, text: r.summary, image: n.cover, avatar: n.avatar, url: r.source_url, metrics: n.metrics || {} };
    return h('article', { class: 'si-result' }, siCover(head, r.platform, true),
      h('div', { class: 'si-result-body' },
        h('div', { class: 'si-result-meta' },
          h('span', { class: 'si-chip', style: `background:${p.c1}` }, p.label),
          h('span', { class: 'muted small' }, (n.item_count || items.length || 1) + ' عنصر · ' + fmtDate(r.fetched_at)),
          h('span', { class: 'mono small muted' }, r.ref)),
        h('h4', null, r.title || head.title || 'نتيجة تحقق'),
        r.summary && r.summary !== r.title ? h('p', { class: 'si-summary' }, r.summary) : null,
        siMetricChips(n.metrics || head.metrics, 5),
        siEngagement(n.metrics || head.metrics, p.c1),
        items.length > 1 ? (() => { let shown = 4; const wrap = h('div', { class: 'si-inline-items' });
          const render = () => { clear(wrap);
            wrap.appendChild(h('div', { class: 'si-thumbs big' }, items.slice(1, 1 + shown).map(it =>
              h('button', { class: 'si-thumb-btn', type: 'button', title: it.title || it.text || '', onclick: () => onOpen(r) }, siCover(it, r.platform)))));
            wrap.appendChild(h('div', { class: 'si-pager' },
              h('span', { class: 'small muted' }, `عرض ${Math.min(items.length, 1 + shown)} من ${items.length} عنصرًا`),
              shown + 1 < items.length ? h('button', { class: 'btn sm', type: 'button', onclick: () => { shown += 8; render(); } }, 'عرض المزيد') : null,
              shown > 4 ? h('button', { class: 'btn sm', type: 'button', onclick: () => { shown = 4; render(); } }, 'عرض أقل') : null)); };
          render(); return wrap; })() : null,
        h('div', { class: 'si-actions' },
          h('button', { class: 'btn sm primary', type: 'button', onclick: () => onOpen(r) }, icon('eye'), 'عرض كل العناصر'),
          r.source_url ? h('a', { class: 'btn sm', href: r.source_url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), 'المصدر') : null)));
  }
  async function viewSocialIntel() {
    dirtyCheck = null;
    const [o, cat] = await Promise.all([api('GET', '/verify/overview'), api('GET', '/verify/catalog')]);
    const main = shell('مركز التحقق والرصد الذكي', [
      can('verify.manage') ? h('button', { class: 'btn', type: 'button', onclick: async () => {
        try { const x = await api('POST', '/verify/catalog/sync'); toast(`فُحص الكتالوج الحي: ${x.free_endpoints} أداة مجانية`); route(); }
        catch (e) { toast(errText(e), true); } } }, icon('refresh'), 'فحص كتالوج Monid الحي') : null]);
    main.querySelector('.page-pretitle').textContent = 'Social Intelligence Center · NX Verification & Social Intelligence Center';
    const ring = (label, b, sub) => {
      const pct = b.limit ? Math.min(100, Math.round(b.used / b.limit * 100)) : 0;
      const tone = pct >= 90 ? '#f87171' : pct >= 80 ? '#fbbf24' : '#38bdf8';
      return h('div', { class: 'si-ring-card' },
        h('div', { class: 'si-ring', style: `background:conic-gradient(${tone} ${pct * 3.6}deg,rgba(255,255,255,.18) 0)` },
          h('div', { class: 'si-ring-in' }, h('b', null, num(b.remaining)), h('small', null, 'متبقي'))),
        h('div', null, h('b', null, label), h('div', { class: 'small si-dim' }, `${num(b.used)} من ${num(b.limit)} · ${sub}`)));
    };
    // ---- hero: radar command center ----
    main.appendChild(h('section', { class: 'si-hero' },
      h('div', { class: 'si-radar', 'aria-hidden': 'true' },
        h('span', { class: 'si-orbit o1' }), h('span', { class: 'si-orbit o2' }), h('span', { class: 'si-orbit o3' }),
        Object.values(SI_PLAT).slice(0, 6).map((p, i) => h('span', { class: 'si-orb p' + i, style: `background:linear-gradient(135deg,${p.c1},${p.c2})` }, p.glyph))),
      h('div', { class: 'si-hero-main' },
        h('span', { class: 'si-live' }, h('span', { class: 'si-dot' }), 'مجاني فقط · maxCost=0 · 56 أداة مربوطة'),
        h('h2', null, 'تحقق ورصد عبر المنصات، ونتائج بصرية بالأدلة'),
        h('p', null, 'الصق حسابًا أو رابطًا أو ادعاءً، أو شغّل أي أداة مباشرة من وحدة العمليات. النتيجة بطاقات بصور ومؤشرات تفاعل ورسوم، محفوظة هنا برابط دائم، والعداد لا ينقص إلا عند نتيجة فعلية.'),
        h('div', { class: 'si-hero-meta' },
          h('span', null, icon('key'), o.monid_key.set ? `مفتاح Monid مضبوط ····${o.monid_key.last4}` : 'مفتاح Monid غير مضبوط بعد — أدخله أسفل الصفحة'),
          h('span', null, icon('clock'), 'التجديد 03:00 فجرًا بتوقيت الرياض'),
          h('span', null, icon('refresh'), o.catalog.checked_at ? 'آخر فحص كتالوج ' + fmtDate(o.catalog.checked_at) : 'لم يُفحص الكتالوج حيًا بعد'))),
      h('div', { class: 'si-rings' },
        ring('تواصل اليوم', o.buckets.social_day, '200 مشتركة'),
        ring('تواصل الساعة', o.buckets.social_hour, '50/ساعة'),
        ring('كل sft اليوم', o.buckets.sft_day, '300/يوم'))));
    (o.alerts || []).forEach(a => main.appendChild(h('div', { class: 'alert alert-warning' }, icon('alert-triangle'), a)));
    // ---- how to verify, in three visible steps ----
    main.appendChild(h('section', { class: 'si-steps' },
      [['1', 'search', 'اختر واكتب', 'قالب جاهز أو أداة مباشرة، ثم حساب أو رابط أو ادعاء أو كلمة بحث.'],
       ['2', 'list-details', 'اعرض الخطة', 'ترى قبل التنفيذ: ماذا سيُجلب، من أي منصات، وكم طلبًا سيُخصم.'],
       ['3', 'chart-bar', 'نفّذ واستلم الأدلة', 'بطاقات بصور ومؤشرات ورسوم وحكم ثقة مفسّر، محفوظة داخل المنصة.']]
        .map(([n, ic, t, d]) => h('div', { class: 'si-step' }, h('span', { class: 'si-step-n' }, n),
          h('div', null, h('b', null, icon(ic), ' ', t), h('p', null, d))))));
    // ---- result detail overlay ----
    const detail = h('div', { class: 'si-detail', hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'تفاصيل النتيجة' });
    const openDetail = async (r) => {
      clear(detail); detail.hidden = false;
      detail.appendChild(h('div', { class: 'si-detail-card' }, h('p', { class: 'muted' }, 'جار تحميل العناصر…')));
      try {
        const x = await api('GET', '/verify/results/' + r.id); const full = x.result; const n = full.normalized || {};
        const items = n.items || [];
        clear(detail).appendChild(h('div', { class: 'si-detail-card' },
          h('div', { class: 'si-detail-head' },
            h('span', { class: 'si-chip', style: `background:${siPlat(full.platform).c1}` }, siPlat(full.platform).label),
            h('h3', null, full.title || 'نتيجة تحقق'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => { detail.hidden = true; } }, icon('x'), 'إغلاق')),
          h('div', { class: 'small muted' }, full.ref + ' · ' + (n.item_count || items.length) + ' عنصر · جُلبت ' + fmtDate(full.fetched_at)),
          siMetricChips(n.metrics, 6), siEngagement(n.metrics, siPlat(full.platform).c1),
          items.length ? (() => { let page = 0; const per = 12; const wrap = h('div', null);
            const render = () => { clear(wrap); const pages = Math.ceil(items.length / per);
              wrap.appendChild(h('div', { class: 'si-items' }, items.slice(page * per, page * per + per).map(it => siItemCard(it, full.platform))));
              wrap.appendChild(h('div', { class: 'si-pager' },
                h('button', { class: 'btn sm', type: 'button', disabled: page === 0, onclick: () => { page--; render(); } }, 'السابق'),
                h('span', { class: 'small muted' }, `صفحة ${page + 1} من ${pages} · ${items.length} عنصرًا كاملًا`),
                h('button', { class: 'btn sm', type: 'button', disabled: page >= pages - 1, onclick: () => { page++; render(); } }, 'التالي'))); };
            render(); return wrap; })()
            : h('p', { class: 'muted' }, full.summary || 'لا عناصر مفصلة في هذه النتيجة.')));
      } catch (e) { clear(detail).appendChild(h('div', { class: 'si-detail-card' }, errBox(e),
        h('button', { class: 'btn', type: 'button', onclick: () => { detail.hidden = true; } }, 'إغلاق'))); }
    };
    detail.addEventListener('click', (e) => { if (e.target === detail) detail.hidden = true; });
    main.appendChild(detail);
    // ---- verification builder ----
    const TEMPLATES = [['claim', 'shield-check', 'تحقق من ادعاء أو خبر'], ['account', 'user-search', 'تحقق من حساب أو قناة'],
      ['trend', 'trending-up', 'رصد ترند عبر المنصات'], ['competitor', 'target', 'تحليل منافس'],
      ['content', 'sparkles', 'فرص محتوى وأسئلة جمهور'], ['person', 'id-badge-2', 'تحقق مهني من شخص'],
      ['cross', 'world', 'تحقق متقاطع اجتماعي + ويب'], ['defi', 'coins', 'لقطة سوق DeFi']];
    let template = 'claim';
    const query = h('input', { id: 'si-query', placeholder: 'الصق رابطًا أو حسابًا أو ادعاءً أو موضوعًا… مثال: رابط فيديو، أو @حساب، أو «خبر منتشر عن…»', 'aria-label': 'مدخل التحقق' });
    const chips = h('div', { class: 'si-templates' }, TEMPLATES.map(([v, ic, t]) =>
      h('button', { class: 'si-template' + (v === template ? ' on' : ''), type: 'button', 'data-v': v,
        onclick: (e) => { template = v; chips.querySelectorAll('.si-template').forEach(c => c.classList.toggle('on', c.dataset.v === v)); query.focus(); } },
        icon(ic), t)));
    const planBox = h('div', { class: 'si-plan', 'aria-live': 'polite' },
      h('b', null, 'كيف تتحقق؟ '), 'اختر قالبًا واكتب المدخل، ثم «عرض الخطة» لترى التكلفة قبل أي خصم، ثم «تنفيذ التحقق». النتائج تظهر هنا بطاقات بصرية وتُحفظ في لوحة الأدلة أسفل الصفحة.');
    let siBusy = false; let pendingKey = null; let pendingSig = '';
    const planBtn = h('button', { class: 'btn', type: 'button', onclick: () => runClaim(true) }, icon('list-details'), 'عرض الخطة والتكلفة');
    const runBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => runClaim(false) }, icon('shield-check'), 'تنفيذ التحقق');
    const setBusy = (on, label) => { siBusy = on;
      [planBtn, runBtn].forEach(b => { b.disabled = on; b.setAttribute('aria-busy', on ? 'true' : 'false'); });
      query.disabled = on; chips.querySelectorAll('.si-template').forEach(c => { c.disabled = on; });
      runBtn.innerHTML = on ? '<span class="si-spinner" aria-hidden="true"></span>' + (label || 'جار التحقق… لا تضغط مجددًا') : '';
      if (!on) { runBtn.appendChild(icon('shield-check')); runBtn.appendChild(document.createTextNode('تنفيذ التحقق')); } };
    const runClaim = async (planOnly) => {
      if (siBusy) return toast('التحقق جارٍ الآن — انتظر اكتماله، لن تُنفذ عملية مكررة', true);
      if (!query.value.trim() && template !== 'defi') return toast('أدخل حسابًا أو رابطًا أو ادعاءً أولًا', true);
      const sig = template + '|' + query.value.trim() + '|' + planOnly;
      if (pendingSig !== sig || !pendingKey) { pendingSig = sig;
        pendingKey = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'si-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
      setBusy(true, planOnly ? 'جار عرض الخطة…' : 'جار التحقق… لا تضغط مجددًا');
      const t0 = Date.now();
      clear(planBox).appendChild(h('div', { class: 'si-loading', role: 'status' },
        h('span', { class: 'si-spinner dark', 'aria-hidden': 'true' }),
        h('div', null, h('b', null, planOnly ? 'جار تجهيز الخطة والتكلفة…' : 'التحقق جارٍ الآن'),
          h('div', { class: 'small muted si-elapsed' }, 'حجز آمن أولًا، ثم جلب من المنصات. لا خصم إلا عند نتيجة فعلية. 0 ثانية'))));
      const elapsedEl = planBox.querySelector('.si-elapsed');
      const timer = setInterval(() => { if (elapsedEl) elapsedEl.textContent =
        'حجز آمن أولًا، ثم جلب من المنصات. لا خصم إلا عند نتيجة فعلية. ' + Math.round((Date.now() - t0) / 1000) + ' ثانية'; }, 1000);
      try {
        if (template === 'defi' && !planOnly) {
          const r = await api('POST', '/verify/run', { provider: 'defillama', endpoint: '/free/v2/chains', input: {}, idempotency_key: pendingKey });
          clear(planBox).appendChild(h('div', null, h('b', null, r.cached ? 'لقطة من الذاكرة، بلا خصم' : 'حُفظت لقطة السوق'),
            r.result ? siResultCard(r.result, openDetail) : null));
          return;
        }
        const r = await api('POST', '/verify/claim', { claim: query.value, kind: template, plan_only: planOnly, idempotency_key: pendingKey });
        if (planOnly) {
          clear(planBox).appendChild(h('div', null,
            h('b', null, `خطة التحقق: ${r.plan.total_quota} طلبات كحد أعلى — لا خصم إلا عند نتيجة فعلية`),
            h('ol', { class: 'si-plan-steps' }, r.plan.steps.map(s => h('li', null,
              h('span', { class: 'si-chip', style: `background:${siPlat(s.provider === 'tinyfish' ? 'web' : (s.endpoint.split('/')[2] || 'web')).c1}` }, s.provider),
              h('span', null, s.why), h('code', { dir: 'ltr', class: 'small muted' }, s.endpoint),
              h('span', { class: 'badge bg-blue-lt' }, 'طلب واحد')))),
            h('small', { class: 'muted' }, r.plan.note)));
        } else {
          const v = r.verdict || {};
          clear(planBox).appendChild(h('div', null,
            h('div', { class: 'si-verdict' },
              h('div', { class: 'si-gauge', style: `background:conic-gradient(#1f5fd6 ${(v.confidence_pct || 0) * 3.6}deg,#e6edf7 0)` },
                h('div', { class: 'si-gauge-in' }, h('b', null, (v.confidence_pct || 0) + '%'), h('small', null, 'ثقة'))),
              h('div', null, h('b', null, 'حكم التحقق'), h('p', { class: 'small' }, v.unverified || ''),
                h('div', { class: 'small muted' }, `خصم فعلي ${r.quota_used} · مصادر ناجحة ${(v.factors || {}).successful_sources || 0} · منصات ${((v.factors || {}).platforms || []).join('، ') || '—'}`))),
            (r.evidence || []).filter(e => e.id).length
              ? h('div', { class: 'si-results' }, r.evidence.filter(e => e.id).map(e => siResultCard(e, openDetail)))
              : h('p', { class: 'muted' }, 'لا أدلة ناجحة في هذه المحاولة — لم يُخصم إلا ما نجح فعلًا. راجع سجل العمليات.')));
          toast(`اكتمل التحقق: ثقة ${v.confidence_pct || 0}% · خصم ${r.quota_used}`);
        }
        pendingKey = null; pendingSig = '';
        planBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (e) { clear(planBox).appendChild(h('div', null, errBox(e),
        h('p', { class: 'small muted' }, 'لم تُنفذ عملية مكررة. يمكنك إعادة المحاولة بنفس المدخل وسيُستخدم مفتاح عدم التكرار نفسه.')));
        toast(errText(e), true); }
      finally { clearInterval(timer); setBusy(false); }
    };
    query.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runClaim(false); } });
    main.appendChild(h('section', { class: 'card raw si-builder' },
      h('h3', null, icon('sparkles'), ' منشئ التحقق الذكي'),
      chips,
      h('div', { class: 'si-form' }, query, planBtn, runBtn),
      planBox));
    // ---- operations console: every free tool, runnable here ----
    const tools = cat.items.filter(c => c.enabled);
    const toolSearch = h('input', { placeholder: 'ابحث في الأدوات: بحث، ملف، تعليقات، تفريغ، أسعار…', 'aria-label': 'بحث الأدوات' });
    const toolGrid = h('div', { class: 'si-tools' });
    const opBox = h('div', { class: 'si-op', 'aria-live': 'polite' },
      h('p', { class: 'muted' }, 'اختر أداة من القائمة لتشغيلها مباشرة هنا — نفس عمليات موقع Monid، لكن داخل منصتك وبعداداتك.'));
    let selectedTool = null;
    const fieldFor = (tool) => {
      const e = tool.endpoint;
      if (tool.provider === 'defillama') return [['input', 'مدخلات JSON (اختياري)', '{}']];
      if (/transcript|comments|video$|post$|enrich/.test(e) && tool.platform !== 'people') return [['url', 'رابط المحتوى أو الملف', 'https://…'], ['limit', 'حد النتائج', '10']];
      if (/profile|videos|posts|reels|channel|user/.test(e)) return [['handle', 'الحساب أو القناة (بدون @)', 'username'], ['limit', 'حد النتائج', '10']];
      if (e === '/free/fetch') return [['urls', 'الروابط (كل رابط في سطر، حتى 10)', 'https://…']];
      if (/people|linkedin\/search/.test(e)) return [['query', 'الوصف أو المنصب والشركة والموقع', 'مدير تسويق في الرياض'], ['limit', 'حد النتائج', '10']];
      return [['query', 'كلمة البحث أو الموضوع', 'اكتب كلمة البحث'], ['limit', 'حد النتائج', '10']];
    };
    const renderTools = () => {
      const q = toolSearch.value.trim().toLowerCase();
      clear(toolGrid);
      for (const t of tools.filter(t => !q || (t.display_name + ' ' + t.endpoint + ' ' + t.platform + ' ' + (t.instructions_ar || '')).toLowerCase().includes(q))) {
        const p = siPlat(t.platform);
        toolGrid.appendChild(h('button', { class: 'si-tool' + (selectedTool === t ? ' on' : ''), type: 'button',
          onclick: () => { selectedTool = t; renderTools(); renderOp(t); } },
          h('span', { class: 'si-tool-ic', style: `background:linear-gradient(135deg,${p.c1},${p.c2})` }, p.glyph),
          h('span', { class: 'si-tool-t' }, h('b', null, t.display_name), h('small', null, p.ar + ' · مجاني $0.00'))));
      }
      if (!toolGrid.children.length) toolGrid.appendChild(h('p', { class: 'muted' }, 'لا أدوات مطابقة.'));
    };
    const renderOp = (tool) => {
      const p = siPlat(tool.platform); const fields = {};
      clear(opBox).appendChild(h('div', null,
        h('div', { class: 'si-op-head' },
          h('span', { class: 'si-tool-ic big', style: `background:linear-gradient(135deg,${p.c1},${p.c2})` }, p.glyph),
          h('div', null, h('b', null, tool.display_name),
            h('div', { class: 'small muted' }, tool.instructions_ar || ''),
            h('code', { dir: 'ltr', class: 'small muted' }, tool.provider + ' ' + tool.endpoint + ' · ' + (tool.limits_text || '')))),
        h('div', { class: 'si-form' }, fieldFor(tool).map(([k, label, ph]) => {
            fields[k] = h('input', { placeholder: ph, 'aria-label': label, dir: k === 'url' || k === 'urls' || k === 'handle' ? 'ltr' : null });
            return h('label', { class: 'si-field' }, h('span', null, label), fields[k]); }),
          (() => { const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            if (btn.disabled) return;
            const input = {};
            for (const [k, el] of Object.entries(fields)) { const v = el.value.trim(); if (!v) continue;
              if (k === 'limit') input.limit = Math.min(20, Number(v) || 10);
              else if (k === 'urls') input.urls = v.split(/\s+/).filter(Boolean).slice(0, 10);
              else if (k === 'input') { try { Object.assign(input, JSON.parse(v)); } catch (_) { return toast('مدخلات JSON غير صالحة', true); } }
              else if (k === 'handle') { input.handle = v.replace(/^@/, ''); input.username = input.handle; input.account = v; }
              else input[k] = v; }
            btn.disabled = true; btn.setAttribute('aria-busy', 'true');
            btn.innerHTML = '<span class="si-spinner" aria-hidden="true"></span>جار التنفيذ… لا تضغط مجددًا';
            const out = h('div', { class: 'si-op-out' }, h('div', { class: 'si-loading', role: 'status' },
              h('span', { class: 'si-spinner dark', 'aria-hidden': 'true' }),
              h('div', null, h('b', null, 'العملية جارية الآن'), h('div', { class: 'small muted' }, 'الحجز أولًا، ولا خصم إلا عند نتيجة فعلية.'))));
            opBox.appendChild(out);
            try {
              const r = await api('POST', '/verify/run', { provider: tool.provider, endpoint: tool.endpoint, input, idempotency_key: btn.dataset.idem || (btn.dataset.idem = 'si-tool-' + Date.now() + '-' + Math.random().toString(36).slice(2)) }); btn.dataset.idem = '';
              clear(out).appendChild(h('div', null,
                h('b', null, r.empty ? 'نتيجة فارغة — لم يُخصم من العداد'
                  : r.cached ? 'من الذاكرة المؤقتة — بلا خصم' : `تم — خُصم ${r.quota_used} من العداد`),
                r.result ? siResultCard(r.result, openDetail) : null));
            } catch (e) { clear(out).appendChild(errBox(e)); }
            finally { btn.disabled = false; btn.innerHTML = ''; btn.appendChild(icon('player-play')); btn.appendChild(document.createTextNode('تشغيل الأداة')); }
          } }, icon('player-play'), 'تشغيل الأداة'); return btn; })())));
      const first = opBox.querySelector('input'); if (first) first.focus();
    };
    toolSearch.addEventListener('input', renderTools); renderTools();
    main.appendChild(h('section', { class: 'card raw si-console' },
      h('h3', null, icon('adjustments'), ` وحدة العمليات — كل الأدوات المجانية (${tools.length})`),
      h('p', { class: 'small muted' }, 'كل عملية متاحة في Monid تُشغَّل هنا: اختر الأداة، عبّئ مدخلاتها، نفّذ، واستلم بطاقة بصرية محفوظة في لوحة الأدلة.'),
      toolSearch, toolGrid, opBox));
    // ---- platform cards + usage chart ----
    const grid = h('div', { class: 'si-grid' });
    for (const [k, p] of Object.entries(o.platforms)) {
      const m = siPlat(k);
      const pct = p.pct_of_allocation == null ? 0 : Math.min(100, p.pct_of_allocation);
      grid.appendChild(h('article', { class: 'si-plat' + (pct >= 90 ? ' danger' : pct >= 80 ? ' warn' : '') },
        h('div', { class: 'si-plat-head' },
          h('span', { class: 'si-tool-ic', style: `background:linear-gradient(135deg,${m.c1},${m.c2})` }, m.glyph),
          h('div', null, h('b', null, p.label), h('div', { class: 'small muted' }, p.ar)),
          h('span', { class: 'spacer' }),
          h('span', { class: 'si-plat-num' }, p.allocation == null ? num(p.used_today) : num(p.remaining_allocation),
            h('small', null, p.allocation == null ? 'اليوم' : 'متبقي'))),
        p.allocation == null ? null : h('div', { class: 'si-bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
          h('span', { style: `width:${pct}%;background:linear-gradient(90deg,${m.c1},${m.c2})` })),
        h('div', { class: 'small muted' }, p.allocation == null ? 'عداد مستقل بحدوده الخاصة'
          : `استهلك ${num(p.used_today)} من حصة ${num(p.allocation)} (${pct}%)`,
          ' · ', p.last_run ? 'آخر عملية ' + fmtDate(p.last_run.created_at) : 'لا عمليات بعد'),
        h('button', { class: 'btn sm primary', type: 'button', onclick: () => {
          query.focus(); query.placeholder = 'تحقق عبر ' + p.label + ': حساب أو رابط أو موضوع';
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } }, icon('search'), 'تحقق الآن')));
    }
    const usageRows = Object.entries(o.platforms).filter(([, p]) => p.used_today > 0);
    const usageMax = Math.max(1, ...usageRows.map(([, p]) => p.used_today));
    main.appendChild(h('h3', { class: 'si-h' }, icon('chart-bar'), ' المنصات والمجموعات'));
    main.appendChild(grid);
    if (usageRows.length) main.appendChild(h('section', { class: 'card raw si-usage' },
      h('h3', null, 'استهلاك اليوم بالمنصة'),
      h('div', { class: 'si-chart big' }, usageRows.map(([k, p]) =>
        h('div', { class: 'si-chart-row' }, h('small', null, siPlat(k).ar),
          h('span', { class: 'si-chart-track' }, h('span', { style: `width:${Math.max(3, Math.round(p.used_today / usageMax * 100))}%;background:linear-gradient(90deg,${siPlat(k).c1},${siPlat(k).c2})` })),
          h('b', null, num(p.used_today)))))));
    // ---- evidence gallery ----
    main.appendChild(h('h3', { class: 'si-h' }, icon('photo'), ' لوحة الأدلة والنتائج'));
    if (o.recent_results.length) {
      let shownR = 6; const wrapR = h('div', null);
      const renderR = () => { clear(wrapR);
        wrapR.appendChild(h('div', { class: 'si-results' }, o.recent_results.slice(0, shownR).map(r => siResultCard(r, openDetail))));
        wrapR.appendChild(h('div', { class: 'si-pager' },
          h('span', { class: 'small muted' }, `عرض ${Math.min(shownR, o.recent_results.length)} من ${o.recent_results.length} نتيجة محفوظة`),
          shownR < o.recent_results.length ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => { shownR += 6; renderR(); } }, 'عرض المزيد من النتائج') : null)); };
      renderR(); main.appendChild(wrapR);
    } else {
      const sample = { platform: 'tiktok', ref: 'مثال توضيحي', title: 'هكذا تظهر نتيجتك: فيديو بصورته ومؤشراته',
        summary: 'بعد أول تحقق ناجح تظهر هنا بطاقات حقيقية بصور المحتوى والحساب ومشاهداته وإعجابه وتعليقاته ورسم تفاعله، لا نصوص فقط.',
        fetched_at: new Date().toISOString(), source_url: null,
        normalized: { item_count: 20, cover: null, metrics: { views: 1200000, likes: 84500, comments: 3200, shares: 910 },
          items: [{ title: 'مثال', metrics: { views: 1200000, likes: 84500, comments: 3200, shares: 910 } }] } };
      main.appendChild(h('div', { class: 'si-results' }, siResultCard(sample, () => toast('هذا مثال توضيحي — نفّذ تحققًا لتظهر نتائجك الحقيقية هنا'))));
      main.appendChild(h('p', { class: 'muted' }, 'لا نتائج محفوظة بعد. البطاقة أعلاه مثال لشكل النتيجة فقط.'));
    }
    // ---- investigations ----
    if ((o.investigations || []).length) {
      main.appendChild(h('h3', { class: 'si-h' }, icon('report-analytics'), ' التحقيقات المحفوظة'));
      main.appendChild(h('div', { class: 'si-results' }, o.investigations.map(inv => {
        const v = inv.verdict || {};
        return h('article', { class: 'si-result' }, h('div', { class: 'si-result-body' },
          h('div', { class: 'si-verdict' },
            h('div', { class: 'si-gauge', style: `background:conic-gradient(#1f5fd6 ${(v.confidence_pct || 0) * 3.6}deg,#e6edf7 0)` },
              h('div', { class: 'si-gauge-in' }, h('b', null, (v.confidence_pct || 0) + '%'), h('small', null, 'ثقة'))),
            h('div', null, h('h4', null, inv.title || inv.query), h('div', { class: 'small muted' }, inv.ref + ' · ' + fmtDate(inv.created_at) + ' · ' + inv.status),
              h('p', { class: 'small' }, v.unverified || ''))),
          (v.supporting || []).length ? h('div', { class: 'si-thumbs' }, v.supporting.map(s =>
            h('span', { class: 'si-chip', style: `background:${siPlat(s.platform).c1}` }, siPlat(s.platform).label))) : null));
      })));
    }
    // ---- quota allocation + key ----
    if (can('verify.manage')) {
      const alloc = { ...o.config.allocations }; const inputs = {};
      const allocCard = h('section', { class: 'card raw' }, h('h3', null, icon('adjustments'), ' محرك توزيع الحصص ومفتاح Monid'),
        h('p', { class: 'small muted' }, 'النسب من 200 يوميًا ومجموعها 100%. الاقتراض من فائض منصة أخرى مسجل، والاحتياطي العاجل للمالك فقط.'));
      for (const k of ['tiktok', 'youtube', 'instagram', 'reddit', 'linkedin']) {
        inputs[k] = h('input', { type: 'range', min: 0, max: 100, value: alloc[k], 'aria-label': 'نسبة ' + k });
        const val = h('b', null, alloc[k] + '%');
        inputs[k].addEventListener('input', () => { val.textContent = inputs[k].value + '%'; });
        allocCard.appendChild(h('label', { class: 'si-slider' },
          h('span', null, h('span', { class: 'si-tool-ic sm', style: `background:linear-gradient(135deg,${siPlat(k).c1},${siPlat(k).c2})` }, siPlat(k).glyph), ' ' + siPlat(k).label),
          inputs[k], val));
      }
      const borrow = h('input', { type: 'checkbox', checked: o.config.borrowing });
      allocCard.appendChild(h('div', { class: 'row' }, h('label', { class: 'row' }, borrow, 'الاقتراض التلقائي'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const a = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, Number(el.value)]));
          try { await api('PUT', '/verify/settings', { allocations: a, borrowing: borrow.checked }); toast('حُفظ التوزيع'); route(); }
          catch (e) { toast(errText(e), true); } } }, 'حفظ التوزيع')));
      const key = h('input', { type: 'password', placeholder: o.monid_key.set ? `المفتاح مضبوط ····${o.monid_key.last4} — الصق مفتاحًا جديدًا للاستبدال` : 'الصق مفتاح Monid هنا (يُخزن مشفرًا ولا يظهر مجددًا)', autocomplete: 'off' });
      allocCard.appendChild(h('div', { class: 'si-form' }, key,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          try { await api('PUT', '/verify/key', { key: key.value }); key.value = ''; toast('حُفظ المفتاح مشفرًا'); route(); }
          catch (e) { toast(errText(e), true); } } }, icon('key'), 'حفظ المفتاح بأمان')));
      main.appendChild(allocCard);
    }
    // ---- audit timeline + watchlists + catalog + agents ----
    const STATUS_AR = { committed: ['ناجحة وخُصمت', '#15803d'], released: ['فاشلة بلا خصم', '#b91c1c'],
      empty: ['فارغة بلا خصم', '#b45309'], blocked: ['بلغت الحد بلا خصم', '#b91c1c'], reserved: ['محجوزة', '#1f5fd6'] };
    main.appendChild(h('section', { class: 'card raw' }, h('h3', null, icon('history'), ' سجل العمليات والتدقيق'),
      o.recent_runs.length ? h('div', { class: 'si-audit' }, o.recent_runs.map(r => {
        const st = STATUS_AR[r.status] || [r.status, '#475569'];
        return h('div', { class: 'si-audit-row' },
          h('span', { class: 'si-tool-ic sm', style: `background:linear-gradient(135deg,${siPlat(r.platform).c1},${siPlat(r.platform).c2})` }, siPlat(r.platform).glyph),
          h('div', null, h('b', { class: 'small' }, r.operation || r.endpoint),
            h('div', { class: 'small muted' }, fmtDate(r.created_at) + ' · ' + (r.actor_label || r.channel || '—') + (r.borrowed_from ? ' · اقتراض مسجل' : ''))),
          h('span', { class: 'spacer' }),
          h('span', { class: 'badge', style: `background:${st[1]}1a;color:${st[1]}` }, st[0] + (r.status === 'committed' ? ' ' + num(r.quota_units) : '')));
      })) : h('p', { class: 'muted' }, 'لا عمليات بعد — أول تحقق تنفذه يظهر هنا بحالته وخصمه.')));
    if (can('verify.watch')) {
      const wq = h('input', { placeholder: 'موضوع أو منافس أو كلمة للرصد', 'aria-label': 'قائمة رصد' });
      main.appendChild(h('section', { class: 'card raw' }, h('h3', null, icon('eye'), ' قوائم الرصد'),
        h('div', { class: 'si-form' }, wq, h('button', { class: 'btn', type: 'button', onclick: async () => {
          try { await api('POST', '/verify/watchlists', { query: wq.value, name: wq.value }); toast('أُضيفت قائمة الرصد'); route(); }
          catch (e) { toast(errText(e), true); } } }, 'إضافة رصد')),
        o.watchlists.length ? h('div', { class: 'si-thumbs' }, o.watchlists.map(w =>
          h('span', { class: 'badge bg-blue-lt' }, w.name + ' · ' + w.cadence))) : h('p', { class: 'muted' }, 'لا قوائم رصد بعد.')));
    }
    const byPlat = {};
    for (const c of cat.items) (byPlat[c.platform] = byPlat[c.platform] || []).push(c);
    main.appendChild(h('section', { class: 'card raw' }, h('h3', null, icon('database'), ` سجل الأدوات المجانية (${cat.total})`),
      Object.entries(byPlat).map(([k, items]) => h('details', { class: 'si-cat' },
        h('summary', null, h('span', { class: 'si-tool-ic sm', style: `background:linear-gradient(135deg,${siPlat(k).c1},${siPlat(k).c2})` }, siPlat(k).glyph),
          h('b', null, ' ' + siPlat(k).label + ' — ' + siPlat(k).ar), h('span', { class: 'badge bg-blue-lt' }, items.length + ' أداة')),
        h('div', { class: 'si-cat-items' }, items.map(c => h('div', { class: 'si-cat-item' },
          h('b', { class: 'small' }, c.display_name), h('span', { class: 'small muted' }, c.instructions_ar || ''),
          h('code', { dir: 'ltr', class: 'small muted' }, c.provider + ' ' + c.endpoint),
          h('span', { class: 'badge ' + (c.enabled ? 'bg-green-lt' : 'bg-red-lt') }, c.enabled ? '$0.00' : 'موقوفة'))))))));
    main.appendChild(h('section', { class: 'card raw' }, h('h3', null, icon('robot'), ' ربط الوكلاء'),
      h('p', null, 'MCP عام واحد لأي مزود يدعم MCP، برموز مستقلة من إعدادات مفاتيح الوصول وصلاحيات verify.read وverify.run وverify.people.'),
      h('code', { dir: 'ltr' }, (S.site || location.origin) + '/mcp/verify'),
      h('p', { class: 'small muted' }, 'REST بديل بنفس العدادات: /api/hub/verify · لا يرى أي وكيل مفتاح Monid ولا يتصل به مباشرة.')));
  }

  // ==================== company: compliance & tenders (owner 6.170, polished 6.171) ====================
  // «الامتثال والتشغيل» + «فرص المناقصات», in the blog/calendar (ct-*) visual
  // language. Starter templates only prefill the add form; nothing is seeded.
  const CO_CATS = [['records', 'السجلات والتراخيص', 'id-badge-2'], ['subscriptions', 'الاشتراكات', 'repeat'], ['obligations', 'العقود والالتزامات', 'clipboard-list']];
  const CO_CAT_AR = Object.fromEntries(CO_CATS.map(([k, l]) => [k, l]));
  const CO_URG = { expired: ['منتهية', 'bad'], urgent: ['شارفت على الانتهاء', 'bad'], soon: ['تقترب', 'warn'], ok: ['سارية', 'ok'], 'no-date': ['بدون تاريخ انتهاء', 'info'], closed: ['مغلقة', 'info'] };
  const CO_CYCLE = { '': '—', once: 'مرة واحدة', monthly: 'شهري', quarterly: 'ربع سنوي', semiannual: 'نصف سنوي', annual: 'سنوي', biennial: 'كل سنتين', other: 'أخرى' };
  const CO_TEMPLATES = [
    { label: 'سجل تجاري', category: 'records', item_type: 'سجل تجاري', title: 'السجل التجاري', issuer: 'وزارة التجارة', reminder_days: 45 },
    { label: 'شهادة زكاة', category: 'records', item_type: 'شهادة زكاة', title: 'شهادة الزكاة والدخل', issuer: 'هيئة الزكاة والضريبة والجمارك', reminder_days: 45 },
    { label: 'تأمينات اجتماعية', category: 'records', item_type: 'تأمينات اجتماعية', title: 'شهادة التأمينات الاجتماعية', issuer: 'المؤسسة العامة للتأمينات الاجتماعية', reminder_days: 30 },
    { label: 'اشتراك غرفة', category: 'records', item_type: 'اشتراك غرفة تجارية', title: 'اشتراك الغرفة التجارية', issuer: 'الغرفة التجارية', reminder_days: 30, billing_cycle: 'annual' },
    { label: 'حماية أجور', category: 'obligations', item_type: 'حماية أجور', title: 'شهادة حماية الأجور', issuer: 'وزارة الموارد البشرية والتنمية الاجتماعية', reminder_days: 30 },
    { label: 'نطاق / دومين', category: 'subscriptions', item_type: 'نطاق', title: 'نطاق الموقع', reminder_days: 45, billing_cycle: 'annual', auto_renew: true },
    { label: 'استضافة', category: 'subscriptions', item_type: 'استضافة', title: 'استضافة الخادم', reminder_days: 30, billing_cycle: 'monthly' },
    { label: 'منصة اعتماد', category: 'obligations', item_type: 'حساب منصة حكومية', title: 'حساب منصة اعتماد', issuer: 'منصة اعتماد', reminder_days: 30 },
    { label: 'بريد إلكتروني', category: 'subscriptions', item_type: 'بريد إلكتروني', title: 'اشتراك البريد الإلكتروني', reminder_days: 30, billing_cycle: 'annual' },
    { label: 'أدوات ذكاء اصطناعي', category: 'subscriptions', item_type: 'أدوات ذكاء اصطناعي', title: 'اشتراك أداة ذكاء اصطناعي', reminder_days: 14, billing_cycle: 'monthly' },
    { label: 'تصميم', category: 'subscriptions', item_type: 'تصميم', title: 'اشتراك أداة تصميم', reminder_days: 14, billing_cycle: 'monthly' },
    { label: 'محاسبة', category: 'subscriptions', item_type: 'محاسبة', title: 'اشتراك نظام المحاسبة', reminder_days: 30, billing_cycle: 'annual' },
    { label: 'CRM', category: 'subscriptions', item_type: 'CRM', title: 'اشتراك نظام إدارة العملاء', reminder_days: 30, billing_cycle: 'monthly' },
    { label: 'أمن وحماية', category: 'subscriptions', item_type: 'أمن', title: 'اشتراك الأمن والحماية', reminder_days: 30, billing_cycle: 'annual' },
    { label: 'نسخ احتياطي', category: 'subscriptions', item_type: 'نسخ احتياطي', title: 'اشتراك النسخ الاحتياطي', reminder_days: 14, billing_cycle: 'monthly' },
    { label: 'اشتراك آخر', category: 'subscriptions', item_type: '', title: '', reminder_days: 14, billing_cycle: 'monthly' },
  ];
  // Subscription types are free text (owner 6.171): these are suggestions in a
  // datalist only, never a closed list — any service name can be typed.
  const CO_SUB_TYPES = ['نطاق / دومين', 'استضافة', 'بريد إلكتروني', 'أدوات ذكاء اصطناعي', 'تصميم', 'محاسبة', 'CRM',
    'أمن وحماية', 'نسخ احتياطي', 'اتصالات وإنترنت', 'برامج مكتبية', 'تحليلات وتسويق', 'دعم فني', 'أخرى'];
  const CO_TYPE_ICONS = [[/نطاق|دومين|domain/i, 'world'], [/استضافة|خادم|سحا/i, 'server'], [/بريد|mail/i, 'mail'],
    [/ذكاء|ai/i, 'sparkles'], [/تصميم|design/i, 'palette'], [/محاسب|مال/i, 'calculator'], [/crm|عملاء/i, 'users'],
    [/أمن|حماية/i, 'shield-lock'], [/نسخ|احتياط/i, 'database'], [/سجل|ترخيص/i, 'id-badge-2'], [/زكاة|ضريب/i, 'receipt'],
    [/تأمين/i, 'umbrella'], [/عقد|اتفاق/i, 'file-text'], [/منصة|حساب/i, 'building']];
  const coTypeIcon = (it) => (CO_TYPE_ICONS.find(([re]) => re.test(`${it.item_type || ''} ${it.title || ''}`)) || [])[1]
    || (CO_CATS.find(c => c[0] === it.category) || [])[2] || 'shield-check';
  // Hero stage in the calendar/blog publishing-room language (cd-room): navy
  // band, live headline, glass stat tiles. Presentation only.
  function coStage({ kicker, title, sub, big, bigLabel, bigTone, tiles, alert }) {
    return h('section', { class: 'co-stage' + (alert ? ' is-alert' : '') },
      h('div', { class: 'co-stage-m' },
        h('span', { class: 'co-stage-k' }, h('i', { 'aria-hidden': 'true' }), kicker),
        h('b', { class: 'co-stage-t' }, title),
        sub ? h('p', { class: 'co-stage-s' }, sub) : null,
        tiles && tiles.length ? h('div', { class: 'co-stage-tiles' }, tiles.map(([ic, v, l, tone]) =>
          h('span', { class: 'co-tile' + (tone ? ' ' + tone : '') }, icon(ic),
            h('span', null, h('b', null, v), h('small', null, l))))) : null),
      big != null ? h('div', { class: 'co-stage-big ' + (bigTone || '') }, h('b', null, big), h('small', null, bigLabel)) : null);
  }
  const coHowCompliance = () => ctHow([
    ['ماذا تسجّل هنا؟', [
      'كل ما له تاريخ انتهاء أو تجديد يخص الشركة: السجلات والتراخيص الحكومية في تبويبها، وأي اشتراك خدمة في تبويب الاشتراكات — دومين أو استضافة أو بريد أو أدوات ذكاء اصطناعي أو تصميم أو محاسبة أو غيرها، باسم حر وخطة ومزود كما تكتبه أنت — والعقود والالتزامات في تبويبها.',
      'القوالب الجاهزة تملأ نموذج الإضافة فقط، ولا يُحفظ شيء حتى تؤكد أنت الرقم والتاريخ.']],
    ['كيف تُحسب التنبيهات؟', [
      'العد التنازلي من تاريخ الانتهاء بتوقيت الرياض. «شارفت على الانتهاء» تعني داخل مدة التنبيه التي حددتها للسجل (أو 30 يوماً أيهما أطول)، و«تقترب» خلال 90 يوماً، والمنتهية تظهر أولاً دائماً.',
      'بنر النظرة العامة يعرض أقرب انتهاء وينبّه باسم السجل إذا انتهى أو شارف، دون أن تحتاج فتح هذه الصفحة.']],
    ['من يضيف أيضاً؟', [
      'مساعدوك عبر MCP يستطيعون قراءة السجل وإضافة سجل أو تحديثه بأداتي list_compliance_items وupsert_compliance_item، فاطلب منهم إضافة سجل أو اشتراك بتاريخه وسيظهر هنا.']]]);
  const coHowTenders = () => ctHow([
    ['من أين تأتي الفرص؟', [
      'يبحث مساعدك عبر MCP في المنصات السعودية ملتزماً بتعليمات تبويب «الإعدادات» — والمحصورة في تقنية المعلومات والاتصالات، شاملة الشراء المباشر لا المناقصات فقط، ومنها منصة اعتماد ومنصة تنافُس (tanafos.sa) لغير الربحي — ثم يسجّل كل فرصة هنا كاملة دون تكرار.',
      'وتستطيع إضافة فرصة يدوياً من زر «إضافة فرصة».']],
    ['كيف تقرأ البطاقة؟', [
      'الدائرة درجة الملاءمة من 100، والشريحة الملونة عدّاد إغلاق التقديم، وتحت العنوان الجهة والمصدر والمدينة، وفي الأسفل القيمة التقديرية وقيمة الوثائق والخطوة التالية. فتح البطاقة يعرض التفاصيل الكاملة والملاحظات.',
      'الفلاتر فوق القائمة تصفّي بالنوع (مناقصة/شراء مباشر/أخرى) والمدينة والجهة والمصدر والحالة وموعد الإغلاق وأدنى درجة ملاءمة، وتجتمع مع البحث والترتيب.']],
    ['مرور المنفذ والمقروء', [
      'في تبويب «الإعدادات» بطاقة «إعدادات المنفذ ومروره»: حدّد كل كم يحدّث المنفذ الفرص (يومي، أسبوعي، أو كل عدد ساعات تختاره)، فإذا مرّ وكان التحديث مستحقاً بحث وسجّل الجديد ثم سجّل مروره ونتيجته. وتقدر تطلب مروره الآن من نفس البطاقة، وتضيف روابط مواقع كمصادر بحث إضافية تراكمية مع تعليماتك المكتوبة.',
      'الفرص الجديدة غير مقروءة: يظهر عددها بجانب «فرص المناقصات» في القائمة كما في الطلبات، وبنر أحدث الفرص يلخص فرص اليوم والأسبوع والشهر وأحدث فرصة وجهتها. فتح الفرصة يجعلها مقروءة، وزر «تعليم الكل كمقروء» في البنر يصفّر العدد.']]]);
  function coDaysText(days) {
    if (days == null) return 'بدون تاريخ';
    if (days < 0) return `انتهت قبل ${num(Math.abs(days))} يوم`;
    if (days === 0) return 'تنتهي اليوم';
    if (days === 1) return 'باقي يوم واحد';
    if (days === 2) return 'باقي يومان';
    return `باقي ${num(days)} يوم`;
  }
  const coDate = (v) => (v ? RY(String(v).slice(0, 10) + 'T12:00:00+03:00', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
  function coProgress(it) {
    if (!it.expiry_date || it.days_remaining == null) return null;
    let pct;
    if (it.issue_date && it.expiry_date > it.issue_date) {
      const total = (Date.parse(it.expiry_date) - Date.parse(it.issue_date)) / 864e5;
      pct = Math.min(100, Math.max(0, Math.round((1 - it.days_remaining / total) * 100)));
    } else pct = it.days_remaining < 0 ? 100 : Math.min(100, Math.max(4, Math.round((1 - it.days_remaining / 365) * 100)));
    return h('div', { class: 'co-prog', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': `مضى ${pct}% من المدة` },
      h('span', { class: 'co-prog-f ' + (CO_URG[it.urgency] || [])[1], style: `width:${pct}%` }));
  }
  function coComplianceBanner(c) {
    if (!c) return null;
    const alert = c.health === 'expired' || c.health === 'urgent';
    const first = (c.urgent_items || [])[0];
    const head = c.health === 'empty' ? 'لم تُسجَّل سجلات الشركة بعد'
      : c.health === 'expired' ? `${num(c.expired)} من سجلاتك منتهية وتحتاج تجديداً`
      : c.health === 'urgent' ? `${num(c.urgent)} من سجلاتك شارفت على الانتهاء`
      : c.health === 'soon' ? 'سجلاتك سارية، وبعضها يقترب من الانتهاء' : 'كل سجلات الشركة سارية';
    return h('section', { class: 'co-banner' + (alert ? ' is-alert' : '') + (c.health === 'empty' ? ' is-empty' : ''), 'aria-label': 'الامتثال والتشغيل' },
      h('span', { class: 'co-banner-ic' }, icon(alert ? 'alert-triangle' : 'shield-check')),
      h('div', { class: 'co-banner-m' },
        h('div', { class: 'co-banner-k' }, 'الامتثال والتشغيل'),
        h('b', { class: 'co-banner-t' }, head),
        h('p', { class: 'co-banner-s' },
          c.health === 'empty' ? 'أضف السجل التجاري والتراخيص والاشتراكات والعقود، وستظهر هنا تواريخ انتهائها والأيام المتبقية قبل أن تفاجئك.'
          : [c.next_expiry ? `أقرب انتهاء: ${c.next_expiry.title} · ${coDate(c.next_expiry.expiry_date)} (${coDaysText(c.next_expiry.days_remaining)})` : 'لا تواريخ انتهاء مسجلة بعد',
             c.expired ? ` · منتهية: ${num(c.expired)}` : '', c.urgent ? ` · شارفت: ${num(c.urgent)}` : '',
             c.soon ? ` · تقترب خلال 90 يوماً: ${num(c.soon)}` : '', ` · إجمالي السجلات: ${num(c.total)}`].join('')),
        c.health !== 'empty' ? h('div', { class: 'co-banner-chips' },
          [['id-badge-2', `سجلات وتراخيص ${num(c.by_category.records)}`], ['repeat', `اشتراكات ${num(c.by_category.subscriptions)}`],
           ['clipboard-list', `عقود والتزامات ${num(c.by_category.obligations)}`],
           c.expired ? ['alert-triangle', `منتهية ${num(c.expired)}`, 'bad'] : null,
           c.urgent ? ['hourglass', `شارفت ${num(c.urgent)}`, 'bad'] : null,
           c.soon ? ['clock', `تقترب ${num(c.soon)}`, 'warn'] : null].filter(Boolean).map(([ic, l, tone]) =>
            h('span', { class: 'ct-tag ' + (tone || 'info') }, icon(ic), ' ', l))) : null,
        alert && first ? h('p', { class: 'co-banner-alert', role: 'alert' }, icon('clock'),
          h('span', null, h('b', null, first.title), ` — ${coDaysText(first.days_remaining)} (${coDate(first.expiry_date)})`)) : null),
      h('div', { class: 'co-banner-a' },
        c.next_expiry ? h('span', { class: 'co-count ' + (CO_URG[c.next_expiry.urgency] || [])[1] },
          h('b', null, c.next_expiry.days_remaining == null ? '—' : num(Math.abs(c.next_expiry.days_remaining))),
          h('small', null, c.next_expiry.days_remaining < 0 ? 'يوم منذ الانتهاء' : 'يوم لأقرب انتهاء')) : null,
        h('a', { class: 'btn primary', href: '#/compliance?tab=all' }, 'فتح الامتثال والتشغيل', icon('chevron-left'))));
  }

  // Latest-opportunities summary banner (owner 6.173): added today / this
  // week / this month (Asia/Riyadh), unread count, newest opportunity+entity.
  function coTenderBanner(sum, canWrite) {
    if (!sum) return null;
    const n = sum.newest;
    const stat = (v, l) => h('span', { class: 'co-tbanner-stat' }, h('b', null, num(v)), h('small', null, l));
    return h('section', { class: 'co-tbanner' + (sum.unread ? ' has-unread' : ''), 'aria-label': 'ملخص أحدث الفرص' },
      h('span', { class: 'co-tbanner-ic' }, icon('sparkles')),
      h('div', { class: 'co-tbanner-m' },
        h('div', { class: 'co-tbanner-k' }, 'أحدث الفرص',
          sum.unread ? h('span', { class: 'co-tbanner-unread' }, icon('bell'), `${num(sum.unread)} غير مقروءة`) : null),
        n ? h('a', { class: 'co-tbanner-t', href: `#/tenders/${n.id}` }, n.title)
          : h('b', { class: 'co-tbanner-t' }, 'لا فرص مسجلة بعد'),
        h('p', { class: 'co-tbanner-s' }, n
          ? [n.entity || n.source || '', `أُضيفت ${ago(n.created_at)}`,
             n.fit_score != null ? `درجة ملاءمة ${num(n.fit_score)}` : ''].filter(Boolean).join(' · ')
          : 'حين يمر المنفذ ويجد فرصة مطابقة لتعليماتك ستظهر هنا أولاً، مع عدد فرص اليوم والأسبوع والشهر.')),
      h('div', { class: 'co-tbanner-stats' },
        stat(sum.today, 'اليوم'), stat(sum.week, 'هذا الأسبوع'), stat(sum.month, 'هذا الشهر')),
      sum.unread && canWrite ? h('button', { class: 'btn co-tbanner-read', type: 'button', onclick: async () => {
        const r = await act(() => api('POST', '/tenders/read-all'), 'عُلّمت كل الفرص كمقروءة');
        if (r) { setTenderBadge(0); route(); }
      } }, icon('checks'), 'تعليم الكل كمقروء') : null);
  }
  function coField(label, input, hint, req) { return fld(label, input, hint, req); }
  function coSelect(options, value) {
    const sel = h('select', null, options.map(([k, l]) => h('option', { value: k }, l)));
    sel.value = value == null ? '' : String(value); return sel;
  }
  function complianceDialog(item, preset, onDone) {
    const v = { ...(preset || {}), ...(item || {}) };
    const f = {
      category: coSelect(CO_CATS.map(([k, l]) => [k, l]), v.category || 'records'),
      item_type: h('input', { type: 'text', value: v.item_type || '', list: 'co-sub-types', placeholder: 'اكتب أي نوع: دومين، بريد، أداة ذكاء اصطناعي…' }),
      plan: h('input', { type: 'text', value: v.plan || '', placeholder: 'اسم الخطة / الباقة كما عند المزود' }),
      title: h('input', { type: 'text', required: true, value: v.title || '', placeholder: 'اسم السجل أو الاشتراك' }),
      issuer: h('input', { type: 'text', value: v.issuer || '', placeholder: 'الجهة أو المزود' }),
      reference_number: h('input', { type: 'text', class: 'ltr', value: v.reference_number || '', placeholder: 'رقم السجل / الترخيص / الحساب' }),
      issue_date: h('input', { type: 'date', value: v.issue_date || '' }),
      expiry_date: h('input', { type: 'date', value: v.expiry_date || '' }),
      reminder_days: h('input', { type: 'number', min: 0, max: 3650, value: v.reminder_days == null ? 30 : v.reminder_days }),
      amount: h('input', { type: 'number', min: 0, step: '0.01', class: 'ltr', value: v.amount == null ? '' : v.amount, placeholder: '0.00' }),
      currency: h('input', { type: 'text', class: 'ltr', maxlength: 3, value: v.currency || 'SAR' }),
      billing_cycle: coSelect(Object.entries(CO_CYCLE), v.billing_cycle || ''),
      status: coSelect([['active', 'نشط'], ['pending', 'قيد الإصدار / التجديد'], ['archived', 'مؤرشف'], ['cancelled', 'ملغي']], v.status || 'active'),
      responsible: h('input', { type: 'text', value: v.responsible || '', placeholder: 'من يتابع التجديد؟' }),
      url: h('input', { type: 'url', class: 'ltr', value: v.url || '', placeholder: 'https://…' }),
      document_url: h('input', { type: 'url', class: 'ltr', value: v.document_url || '', placeholder: 'رابط نسخة المستند' }),
      notes: h('textarea', { rows: 3, placeholder: 'ملاحظات التجديد أو أي تفاصيل مهمة' }, v.notes || ''),
      auto_renew: h('input', { type: 'checkbox', checked: !!v.auto_renew }),
    };
    dialog(item ? 'تعديل سجل' : 'إضافة سجل', [h('div', { class: 'co-form' },
      h('datalist', { id: 'co-sub-types' }, CO_SUB_TYPES.map(t => h('option', { value: t }))),
      h('div', { class: 'grid2' }, coField('التبويب', f.category, null, true),
        coField('النوع', f.item_type, 'حر تماماً: الاقتراحات للمساعدة فقط، واكتب أي خدمة أو سجل')),
      h('div', { class: 'grid2' }, coField('العنوان / اسم الاشتراك', f.title, null, true), coField('الخطة / الباقة', f.plan)),
      h('div', { class: 'grid2' }, coField('الجهة / المزود', f.issuer), coField('الرقم المرجعي', f.reference_number)),
      h('div', { class: 'grid2' }, coField('تاريخ الإصدار / البدء', f.issue_date), coField('تاريخ الانتهاء / التجديد', f.expiry_date, 'به يُحسب العد التنازلي والتنبيه')),
      h('div', { class: 'grid2' }, coField('التنبيه قبل الانتهاء (يوم)', f.reminder_days), coField('الحالة', f.status)),
      h('div', { class: 'grid2' }, coField('المبلغ', f.amount), coField('العملة', f.currency)),
      h('div', { class: 'grid2' }, coField('دورة الدفع', f.billing_cycle), coField('المسؤول عن المتابعة', f.responsible)),
      coField('رابط الجهة / الخدمة', f.url), coField('رابط المستند', f.document_url),
      h('label', { class: 'f co-check' }, f.auto_renew, h('span', null, 'تجديد تلقائي')),
      coField('ملاحظات', f.notes))],
    async () => {
      const body = { category: f.category.value, item_type: f.item_type.value, title: f.title.value,
        issuer: f.issuer.value, reference_number: f.reference_number.value,
        issue_date: f.issue_date.value || null, expiry_date: f.expiry_date.value || null,
        reminder_days: Number(f.reminder_days.value || 30), amount: f.amount.value || null,
        currency: f.currency.value || 'SAR', billing_cycle: f.billing_cycle.value, plan: f.plan.value, status: f.status.value,
        responsible: f.responsible.value, url: f.url.value, document_url: f.document_url.value,
        notes: f.notes.value, auto_renew: f.auto_renew.checked };
      const r = await api('POST', item ? `/compliance/${item.id}` : '/compliance', body);
      toast(item ? 'حُفظ التعديل' : 'أُضيف السجل'); onDone(); return r;
    }, item ? 'حفظ' : 'إضافة');
  }
  function coComplianceCard(it, canWrite, reload) {
    const [urgLabel, tone] = CO_URG[it.urgency] || [it.urgency, 'info'];
    const meta = [
      it.issuer ? [icon('building'), it.issuer] : null,
      it.reference_number ? [icon('id-badge-2'), h('bdi', { class: 'mono' }, it.reference_number)] : null,
      it.expiry_date ? [icon('calendar-event'), `ينتهي ${coDate(it.expiry_date)}`] : null,
      it.amount != null ? [icon('wallet'), moneyEl(it.amount, it.currency), it.billing_cycle ? ` · ${CO_CYCLE[it.billing_cycle]}` : ''] : null,
      it.plan ? [icon('tag'), it.plan] : null,
      it.responsible ? [icon('user-check'), it.responsible] : null,
      it.auto_renew ? [icon('repeat'), 'تجديد تلقائي'] : null,
    ].filter(Boolean);
    return h('article', { class: 'co-card is-' + tone },
      h('div', { class: 'co-card-h' },
        h('span', { class: 'co-card-ic is-' + tone }, icon(coTypeIcon(it))),
        h('div', { class: 'co-card-t' }, h('b', null, it.title),
          h('small', null, [CO_CAT_AR[it.category], it.item_type].filter(Boolean).join(' · ')),
          it.issuer ? h('small', { class: 'co-card-issuer' }, it.issuer) : null),
        h('span', { class: 'ct-tag ' + tone }, urgLabel)),
      h('div', { class: 'co-countdown' },
        h('b', null, it.days_remaining == null ? '—' : num(Math.abs(it.days_remaining))),
        h('span', null, it.days_remaining == null ? 'لا تاريخ انتهاء مسجل' : it.days_remaining < 0 ? 'يوم منذ الانتهاء' : it.days_remaining === 0 ? 'ينتهي اليوم' : 'يوم متبقٍ'),
        h('span', { class: 'spacer' }), h('small', { class: 'muted' }, coDaysText(it.days_remaining))),
      coProgress(it),
      meta.length ? h('div', { class: 'co-meta' }, meta.map(m => h('span', { class: 'co-meta-i' }, m))) : null,
      it.notes ? h('p', { class: 'co-notes' }, it.notes) : null,
      h('div', { class: 'co-card-a' },
        it.url ? h('a', { class: 'btn sm', href: it.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'الجهة / الخدمة') : null,
        it.document_url ? h('a', { class: 'btn sm', href: it.document_url, target: '_blank', rel: 'noopener' }, icon('file-text'), 'المستند') : null,
        h('span', { class: 'spacer' }),
        canWrite ? h('button', { class: 'btn sm', type: 'button', onclick: () => complianceDialog(it, null, reload) }, icon('pencil'), 'تعديل') : null,
        canWrite ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => dialog('حذف السجل',
          [h('p', null, `سيُحذف «${it.title}» نهائياً من سجل الامتثال.`)],
          async () => { const r = await api('DELETE', `/compliance/${it.id}`); toast('حُذف السجل'); reload(); return r; }, 'حذف نهائي') }, icon('trash'), 'حذف') : null));
  }
  async function viewCompliance() {
    dirtyCheck = null;
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const tab = qs.get('tab') || 'records';
    const data = await api('GET', '/compliance');
    const s = data.summary; const canWrite = can('compliance.write');
    const main = shell('الامتثال والتشغيل', canWrite
      ? [h('button', { class: 'btn primary', type: 'button', onclick: () => complianceDialog(null, { category: tab === 'all' ? 'records' : tab }, () => route()) }, icon('plus'), tab === 'subscriptions' ? 'إضافة اشتراك' : 'إضافة سجل')] : null);
    main.classList.add('ct-page', 'co-page');
    const alert = s.health === 'expired' || s.health === 'urgent';
    main.appendChild(coStage({
      kicker: 'الامتثال والتشغيل', alert,
      title: s.health === 'empty' ? 'سجلات شركتك واشتراكاتها في مكان واحد'
        : s.health === 'expired' ? `${num(s.expired)} من سجلاتك منتهية وتحتاج تجديداً الآن`
        : s.health === 'urgent' ? `${num(s.urgent)} من سجلاتك شارفت على الانتهاء`
        : s.health === 'soon' ? 'سجلاتك سارية، وبعضها يقترب من الانتهاء' : 'كل سجلات الشركة سارية',
      sub: s.next_expiry ? `أقرب انتهاء: ${s.next_expiry.title} · ${coDate(s.next_expiry.expiry_date)} (${coDaysText(s.next_expiry.days_remaining)})`
        : 'أضف السجل التجاري والتراخيص وأي اشتراك خدمة باسم حر وخطة ومزود، وستظهر تواريخ الانتهاء والأيام المتبقية قبل أن تفاجئك.',
      big: s.next_expiry ? num(Math.abs(s.next_expiry.days_remaining)) : num(s.total),
      bigLabel: s.next_expiry ? (s.next_expiry.days_remaining < 0 ? 'يوم منذ أقرب انتهاء' : 'يوم لأقرب انتهاء') : 'سجل مسجل',
      bigTone: alert ? 'bad' : s.health === 'soon' ? 'warn' : 'ok',
      tiles: [['shield-check', num(s.total), 'إجمالي السجلات'],
        ['id-badge-2', num(s.by_category.records), 'سجلات وتراخيص'],
        ['repeat', num(s.by_category.subscriptions), 'اشتراكات'],
        ['clipboard-list', num(s.by_category.obligations), 'عقود والتزامات'],
        ['alert-triangle', num(s.expired + s.urgent), 'منتهية أو شارفت', (s.expired + s.urgent) ? 'bad' : ''],
        ['hourglass', num(s.soon), 'تقترب خلال 90 يوماً', s.soon ? 'warn' : '']],
    }));
    main.appendChild(coHowCompliance());
    main.appendChild(ctTabs('#/compliance',
      [...CO_CATS.map(([k, l]) => [k, l, s.by_category[k]]), ['all', 'الكل', s.total]], tab));
    if (canWrite) {
      const tmpl = CO_TEMPLATES.filter(t => tab === 'all' || t.category === tab);
      if (tmpl.length) main.appendChild(h('div', { class: 'co-quick' },
        h('span', { class: 'co-quick-l' }, icon('bolt'), tab === 'subscriptions' ? 'إضافة اشتراك سريعة:' : 'إضافة سريعة:'),
        tmpl.map(t => h('button', { class: 'nx-chip', type: 'button', onclick: () => complianceDialog(null, t, () => route()) }, icon('plus'), t.label))));
    }
    const q = h('input', { type: 'search', placeholder: 'بحث بالعنوان أو الجهة أو الرقم أو النوع أو الخطة', 'aria-label': 'بحث في السجلات' });
    const urg = coSelect([['', 'كل الحالات'], ['expired', 'منتهية'], ['urgent', 'شارفت على الانتهاء'], ['soon', 'تقترب'], ['ok', 'سارية'], ['no-date', 'بدون تاريخ'], ['closed', 'مغلقة']], '');
    urg.setAttribute('aria-label', 'تصفية حسب الحالة');
    const sort = coSelect([['expiry', 'الأقرب انتهاءً'], ['title', 'العنوان'], ['newest', 'الأحدث إضافة']], 'expiry');
    sort.setAttribute('aria-label', 'الترتيب');
    const listBox = h('div');
    const draw = () => {
      const needle = arNorm(q.value);
      let items = data.items.filter(it => (tab === 'all' || it.category === tab)
        && (!urg.value || it.urgency === urg.value)
        && (!needle || arNorm(`${it.title} ${it.issuer} ${it.reference_number} ${it.item_type} ${it.plan || ''}`).includes(needle)));
      if (sort.value === 'title') items = [...items].sort((a, b) => a.title.localeCompare(b.title, 'ar'));
      else if (sort.value === 'newest') items = [...items].sort((a, b) => b.id - a.id);
      clear(listBox);
      if (!items.length) {
        listBox.appendChild(h('section', { class: 'card raw' },
          emptyState('shield-check', data.items.length ? 'لا سجلات مطابقة' : 'ابدأ بسجلات شركتك',
            data.items.length ? 'جرّب تغيير التبويب أو البحث أو تصفية الحالة.'
              : 'اختر قالباً جاهزاً فيُملأ نموذج الإضافة باسمه وجهته، ثم أكمل الرقم وتاريخ الانتهاء. الاشتراكات ليست محصورة بالدومين والاستضافة: أي خدمة باسم حر وخطة ومزود. لا يُحفظ شيء حتى تؤكد أنت.',
            canWrite ? h('div', { class: 'co-templates' }, CO_TEMPLATES.map(t =>
              h('button', { class: 'nx-chip', type: 'button', onclick: () => complianceDialog(null, t, () => route()) }, icon('plus'), t.label))) : null)));
        return;
      }
      if (sort.value === 'expiry' && !urg.value) {
        // Grouped by urgency, like the social page groups by day.
        for (const u of ['expired', 'urgent', 'soon', 'ok', 'no-date', 'closed']) {
          const group = items.filter(it => it.urgency === u);
          if (!group.length) continue;
          listBox.appendChild(h('section', { class: 'ct-day co-group' },
            h('h2', null, CO_URG[u][0], h('span', { class: 'ct-n' }, num(group.length))),
            h('div', { class: 'co-grid' }, group.map(it => coComplianceCard(it, canWrite, () => route())))));
        }
      } else {
        listBox.appendChild(h('section', { class: 'ct-day co-group' },
          h('h2', null, 'السجلات', h('span', { class: 'ct-n' }, num(items.length))),
          h('div', { class: 'co-grid' }, items.map(it => coComplianceCard(it, canWrite, () => route())))));
      }
    };
    [q, urg, sort].forEach(el => el.addEventListener('input', draw));
    main.appendChild(h('div', { class: 'card co-filterbar' },
      h('label', { class: 'co-f co-f-grow' }, h('span', null, icon('search'), 'بحث'), q),
      h('label', { class: 'co-f' }, h('span', null, 'الحالة'), urg),
      h('label', { class: 'co-f' }, h('span', null, 'الترتيب'), sort)));
    main.appendChild(listBox); draw();
  }

  // ---- tender opportunities ----
  const CO_TSTATUS = { new: 'جديدة', reviewing: 'قيد المراجعة', interested: 'مهتمون', preparing: 'قيد الإعداد', submitted: 'تم التقديم', won: 'فزنا بها', lost: 'لم نفز', excluded: 'مستبعدة', expired: 'انتهى موعدها' };
  const CO_TTYPE = { competition: 'منافسة', direct_purchase: 'شراء مباشر', other: 'أخرى' };
  const coScoreTone = (v) => (v == null ? 'info' : v >= 70 ? 'ok' : v >= 45 ? 'warn' : 'bad');
  function coDeadlineChip(it) {
    if (!it.submission_deadline) return h('span', { class: 'ct-tag info' }, 'بدون موعد تقديم');
    const tone = it.deadline_urgency === 'expired' || it.deadline_urgency === 'urgent' ? 'bad' : it.deadline_urgency === 'soon' ? 'warn' : 'ok';
    const label = it.days_to_deadline < 0 ? `أُغلق قبل ${num(Math.abs(it.days_to_deadline))} يوم`
      : it.days_to_deadline === 0 ? 'يُغلق اليوم' : `باقي ${num(it.days_to_deadline)} يوم للتقديم`;
    return h('span', { class: 'ct-tag ' + tone }, icon('clock'), ' ', label);
  }
  const coLines = (a) => (a || []).join('\n');
  const coSplit = (v) => v.split('\n').map(x => x.trim()).filter(Boolean);
  function tenderDialog(item, onDone) {
    const v = item || {};
    const dt = (x) => h('input', { type: 'datetime-local', value: x ? ctLocal(x) : '' });
    const f = {
      title: h('input', { type: 'text', required: true, value: v.title || '', placeholder: 'عنوان المنافسة كما في المصدر' }),
      entity: h('input', { type: 'text', value: v.entity || '', placeholder: 'الجهة الطارحة' }),
      source: h('input', { type: 'text', value: v.source || '', placeholder: 'مثال: اعتماد' }),
      external_ref: h('input', { type: 'text', class: 'ltr', value: v.external_ref || '', placeholder: 'رقم المنافسة في المصدر' }),
      source_url: h('input', { type: 'url', class: 'ltr', value: v.source_url || '', placeholder: 'https://…' }),
      tender_type: coSelect(Object.entries(CO_TTYPE), v.tender_type || 'competition'),
      activity: h('input', { type: 'text', value: v.activity || '' }),
      region: h('input', { type: 'text', value: v.region || '' }),
      description: h('textarea', { rows: 4 }, v.description || ''),
      scope: h('textarea', { rows: 4 }, v.scope || ''),
      requirements: h('textarea', { rows: 4, placeholder: 'شرط في كل سطر' }, coLines(v.requirements)),
      documents: h('textarea', { rows: 3, placeholder: 'مستند في كل سطر' }, coLines(v.documents)),
      eligibility: h('textarea', { rows: 3 }, v.eligibility || ''),
      published_at: dt(v.published_at), questions_deadline: dt(v.questions_deadline),
      submission_deadline: dt(v.submission_deadline), opening_at: dt(v.opening_at),
      document_price: h('input', { type: 'number', min: 0, step: '0.01', class: 'ltr', value: v.document_price == null ? '' : v.document_price }),
      estimated_value: h('input', { type: 'number', min: 0, step: '0.01', class: 'ltr', value: v.estimated_value == null ? '' : v.estimated_value }),
      currency: h('input', { type: 'text', class: 'ltr', maxlength: 3, value: v.currency || 'SAR' }),
      fit_score: h('input', { type: 'number', min: 0, max: 100, value: v.fit_score == null ? '' : v.fit_score, placeholder: '0–100' }),
      score_reasons: h('textarea', { rows: 3, placeholder: 'سبب في كل سطر' }, coLines(v.score_reasons)),
      risks: h('textarea', { rows: 3, placeholder: 'خطر في كل سطر' }, coLines(v.risks)),
      next_step: h('input', { type: 'text', value: v.next_step || '' }),
      status: coSelect(Object.entries(CO_TSTATUS), v.status || 'new'),
    };
    dialog(item ? 'تعديل فرصة' : 'إضافة فرصة مناقصة', [h('div', { class: 'co-form' },
      coField('العنوان', f.title, null, true),
      h('div', { class: 'grid2' }, coField('الجهة الطارحة', f.entity), coField('النوع', f.tender_type)),
      h('div', { class: 'grid2' }, coField('المصدر / المنصة', f.source), coField('رقم المنافسة', f.external_ref)),
      coField('رابط المصدر', f.source_url),
      h('div', { class: 'grid2' }, coField('النشاط', f.activity), coField('المنطقة', f.region)),
      coField('الوصف', f.description), coField('نطاق العمل', f.scope),
      coField('المتطلبات', f.requirements, 'شرط في كل سطر'), coField('المستندات المطلوبة', f.documents, 'مستند في كل سطر'),
      coField('الأهلية', f.eligibility),
      h('div', { class: 'grid2' }, coField('تاريخ النشر', f.published_at), coField('آخر موعد للاستفسارات', f.questions_deadline)),
      h('div', { class: 'grid2' }, coField('آخر موعد للتقديم', f.submission_deadline), coField('فتح العروض', f.opening_at)),
      h('div', { class: 'grid2' }, coField('قيمة وثائق المنافسة', f.document_price), coField('القيمة التقديرية', f.estimated_value, 'فقط إن ذكرها المصدر')),
      h('div', { class: 'grid2' }, coField('العملة', f.currency), coField('درجة الملاءمة (0–100)', f.fit_score)),
      coField('أسباب الدرجة', f.score_reasons, 'سبب في كل سطر'), coField('المخاطر', f.risks, 'خطر في كل سطر'),
      h('div', { class: 'grid2' }, coField('الخطوة التالية', f.next_step), coField('الحالة', f.status)))],
    async () => {
      const body = { title: f.title.value, entity: f.entity.value, source: f.source.value,
        external_ref: f.external_ref.value, source_url: f.source_url.value, tender_type: f.tender_type.value,
        activity: f.activity.value, region: f.region.value, description: f.description.value, scope: f.scope.value,
        requirements: coSplit(f.requirements.value), documents: coSplit(f.documents.value), eligibility: f.eligibility.value,
        published_at: ctIso(f.published_at.value), questions_deadline: ctIso(f.questions_deadline.value),
        submission_deadline: ctIso(f.submission_deadline.value), opening_at: ctIso(f.opening_at.value),
        document_price: f.document_price.value || null, estimated_value: f.estimated_value.value || null,
        currency: f.currency.value || 'SAR', fit_score: f.fit_score.value === '' ? null : Number(f.fit_score.value),
        score_reasons: coSplit(f.score_reasons.value), risks: coSplit(f.risks.value),
        next_step: f.next_step.value, status: f.status.value };
      const r = await api('POST', item ? `/tenders/${item.id}` : '/tenders', body);
      toast(item ? 'حُفظ التعديل' : r.deduped ? 'كانت مسجلة من قبل، فحُدّثت بدل تكرارها' : 'أُضيفت الفرصة');
      onDone(r); return r;
    }, item ? 'حفظ' : 'إضافة');
  }
  function coTenderCard(it) {
    const pct = it.fit_score == null ? 0 : Math.max(0, Math.min(100, it.fit_score));
    return h('a', { class: 'ct-post co-tender' + (it.unread ? ' is-unread' : ''), href: `#/tenders/${it.id}` },
      h('span', { class: 'co-score ' + coScoreTone(it.fit_score),
          style: `background:conic-gradient(currentColor ${pct}%, #EDF1F6 0)`,
          'aria-label': it.fit_score == null ? 'بدون درجة ملاءمة' : `درجة الملاءمة ${it.fit_score} من 100` },
        h('span', { class: 'co-score-in' }, h('b', null, it.fit_score == null ? '—' : num(it.fit_score)), h('small', null, 'ملاءمة'))),
      h('span', { class: 'ct-post-b' },
        h('span', { class: 'nx-row' }, h('b', { class: 'co-tender-t' }, it.title), coDeadlineChip(it)),
        h('span', { class: 'nx-row ct-chips' },
          it.unread ? h('span', { class: 'ct-tag co-unread-chip' }, h('i', { 'aria-hidden': 'true' }), 'غير مقروءة') : null,
          h('span', { class: 'ct-tag ' + (it.tender_type === 'direct_purchase' ? 'warn' : 'info') }, icon(it.tender_type === 'direct_purchase' ? 'bolt' : 'target'), ' ', CO_TTYPE[it.tender_type] || it.tender_type),
          h('span', { class: 'ct-tag' }, CO_TSTATUS[it.status] || it.status),
          it.source ? h('span', { class: 'ct-tag info' }, icon('building'), ' ', it.source) : null,
          it.region ? h('span', { class: 'ct-tag' }, icon('map-pin'), ' ', it.region) : null,
          it.activity ? h('span', { class: 'ct-tag' }, it.activity) : null),
        h('span', { class: 'small muted' }, [it.entity, it.external_ref ? `رقم ${it.external_ref}` : ''].filter(Boolean).join(' · ') || '—'),
        it.description ? h('span', { class: 'ct-text' }, it.description) : null,
        h('span', { class: 'nx-row co-tender-f' },
          it.estimated_value != null ? h('span', { class: 'co-meta-i' }, icon('wallet'), 'تقديري: ', moneyEl(it.estimated_value, it.currency)) : null,
          it.document_price != null ? h('span', { class: 'co-meta-i' }, icon('file-text'), 'الوثائق: ', moneyEl(it.document_price, it.currency)) : null,
          it.submission_deadline ? h('span', { class: 'co-meta-i' }, icon('calendar-event'), 'التقديم حتى ', ctWhen(it.submission_deadline)) : null),
        (it.score_reasons || []).length ? h('span', { class: 'nx-row ct-chips' },
          it.score_reasons.slice(0, 3).map(r => h('span', { class: 'ct-tag ok' }, icon('check'), ' ', r))) : null,
        it.next_step ? h('span', { class: 'co-next' }, icon('arrow-left'), h('span', null, h('b', null, 'الخطوة التالية: '), it.next_step)) : null));
  }
  async function viewTenders() {
    dirtyCheck = null;
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const tab = qs.get('tab') || '';
    const data = await api('GET', '/tenders');
    const canWrite = can('tenders.write');
    const main = shell('فرص المناقصات', canWrite && tab !== 'settings'
      ? [h('button', { class: 'btn primary', type: 'button', onclick: () => tenderDialog(null, () => route()) }, icon('plus'), 'إضافة فرصة')] : null);
    main.classList.add('ct-page', 'co-page');
    const active = data.items.filter(i => ['new', 'reviewing', 'interested', 'preparing'].includes(i.status));
    const top = [...active].filter(i => i.fit_score != null).sort((a, b) => b.fit_score - a.fit_score)[0];
    const direct = data.items.filter(i => i.tender_type === 'direct_purchase').length;
    main.appendChild(coStage({
      kicker: 'فرص المناقصات والشراء المباشر', alert: data.closing_soon > 0,
      title: !data.total ? 'فرص تقنية المعلومات والاتصالات، مرصودة لك'
        : data.closing_soon ? `${num(data.closing_soon)} فرصة تُغلق خلال 7 أيام`
        : top ? `أقوى فرصة الآن: ${top.title}` : `${num(data.total)} فرصة مسجلة`,
      sub: top ? `${top.entity || top.source || ''} · درجة ملاءمة ${num(top.fit_score)}${top.days_to_deadline != null ? ` · باقي ${num(top.days_to_deadline)} يوم للتقديم` : ''}${top.next_step ? ` · الخطوة التالية: ${top.next_step}` : ''}`
        : 'يبحث مساعدك في اعتماد وتنافُس وبقية المنصات السعودية ملتزماً بتعليمات الإعدادات، ويسجّل المناقصات والشراء المباشر في تقنية المعلومات والاتصالات دون تكرار.',
      big: num(active.length), bigLabel: 'فرصة قيد العمل', bigTone: data.closing_soon ? 'warn' : 'ok',
      tiles: [['target', num(data.total), 'كل الفرص'],
        ['bolt', num(data.counts.new || 0), 'جديدة'],
        ['shopping-cart', num(direct), 'شراء مباشر'],
        ['hourglass', num(data.closing_soon), 'تُغلق خلال 7 أيام', data.closing_soon ? 'bad' : ''],
        ['send', num(data.counts.submitted || 0), 'تم التقديم'],
        ['award', num(data.counts.won || 0), 'فزنا بها']],
    }));
    main.appendChild(ctTabs('#/tenders', [['', 'الفرص', data.total], ['settings', 'الإعدادات']], tab));
    if (tab === 'settings') { await coTenderSettings(main); return; }
    main.appendChild(coTenderBanner(data.summary, canWrite));
    main.appendChild(coHowTenders());
    const uniq = (k) => [...new Set(data.items.map(i => i[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
    const q = h('input', { type: 'search', placeholder: 'بحث بالعنوان أو الجهة أو النشاط أو الرقم', 'aria-label': 'بحث في الفرص' });
    const type = coSelect([['', 'كل الأنواع'], ...Object.entries(CO_TTYPE)], qs.get('type') || '');
    const region = coSelect([['', 'كل المدن / المناطق'], ...uniq('region').map(r => [r, r])], '');
    const entity = coSelect([['', 'كل الجهات'], ...uniq('entity').map(r => [r, r])], '');
    const src = coSelect([['', 'كل المصادر'], ...uniq('source').map(r => [r, r])], '');
    const st = coSelect([['', 'كل الحالات'], ...Object.entries(CO_TSTATUS)], qs.get('status') || '');
    const win = coSelect([['', 'أي موعد إغلاق'], ['7', 'تُغلق خلال 7 أيام'], ['30', 'تُغلق خلال 30 يوماً'], ['90', 'تُغلق خلال 90 يوماً'], ['-1', 'أُغلقت'], ['none', 'بدون موعد']], '');
    const score = coSelect([['', 'أي درجة ملاءمة'], ['45', '45 فأعلى'], ['70', '70 فأعلى'], ['85', '85 فأعلى']], '');
    const sort = coSelect([['score', 'الأعلى ملاءمة'], ['deadline', 'الأقرب إغلاقاً'], ['newest', 'الأحدث']], 'score');
    const readSt = coSelect([['', 'مقروءة وغير مقروءة'], ['unread', 'غير المقروءة فقط'], ['read', 'المقروءة فقط']], qs.get('read') || '');
    const fields = [['بحث', q, 'search'], ['نوع الفرصة', type], ['المدينة / المنطقة', region], ['الجهة', entity],
      ['المصدر / المنصة', src], ['الحالة', st], ['موعد الإغلاق', win], ['درجة الملاءمة', score], ['المقروء', readSt], ['الترتيب', sort]];
    fields.forEach(([l, el]) => el.setAttribute('aria-label', l));
    const clearBtn = h('button', { class: 'btn sm co-clear', type: 'button', hidden: true }, icon('x'), 'مسح الفلاتر');
    const countEl = h('span', { class: 'co-fcount', 'aria-live': 'polite' });
    const listBox = h('div');
    const draw = () => {
      const needle = arNorm(q.value);
      let items = data.items.filter(it => (!type.value || it.tender_type === type.value)
        && (!region.value || it.region === region.value)
        && (!entity.value || it.entity === entity.value)
        && (!src.value || it.source === src.value)
        && (!st.value || it.status === st.value)
        && (!win.value || (win.value === 'none' ? it.days_to_deadline == null
          : win.value === '-1' ? (it.days_to_deadline != null && it.days_to_deadline < 0)
          : (it.days_to_deadline != null && it.days_to_deadline >= 0 && it.days_to_deadline <= Number(win.value))))
        && (!score.value || (it.fit_score != null && it.fit_score >= Number(score.value)))
        && (!readSt.value || (readSt.value === 'unread' ? it.unread : !it.unread))
        && (!needle || arNorm(`${it.title} ${it.entity} ${it.activity} ${it.external_ref} ${it.region} ${it.source}`).includes(needle)));
      if (sort.value === 'deadline') items = [...items].sort((a, b) => String(a.submission_deadline || '9999').localeCompare(String(b.submission_deadline || '9999')));
      else if (sort.value === 'newest') items = [...items].sort((a, b) => b.id - a.id);
      else items = [...items].sort((a, b) => (b.fit_score ?? -1) - (a.fit_score ?? -1));
      const activeFilters = [q, type, region, entity, src, st, win, score, readSt].filter(el => el.value).length;
      clearBtn.hidden = !activeFilters;
      clearBtn.replaceChildren(icon('x'), `مسح الفلاتر (${num(activeFilters)})`);
      countEl.textContent = items.length === data.items.length
        ? `${num(items.length)} فرصة` : `${num(items.length)} من ${num(data.items.length)} فرصة`;
      clear(listBox);
      if (!items.length) {
        listBox.appendChild(h('section', { class: 'card raw' },
          emptyState('target', data.items.length ? 'لا فرص مطابقة للفلاتر' : 'لا فرص مسجلة بعد',
            data.items.length ? 'خفف الفلاتر أو امسحها كلها لعرض كل الفرص.'
              : 'تعليمات البحث جاهزة في تبويب «الإعدادات» — تقنية معلومات واتصالات فقط، من اعتماد وتنافُس وبقية المنصات، مناقصات وشراء مباشر دون تكرار — فيلتزم بها مساعدك عبر MCP، أو أضف فرصة يدوياً.')));
        return;
      }
      listBox.appendChild(h('section', { class: 'ct-day co-group' },
        h('h2', null, sort.value === 'deadline' ? 'الأقرب إغلاقاً أولاً' : sort.value === 'newest' ? 'الأحدث أولاً' : 'الأعلى ملاءمة أولاً',
          h('span', { class: 'ct-n' }, num(items.length))),
        h('div', { class: 'ct-posts co-tenders' }, items.map(coTenderCard))));
    };
    clearBtn.addEventListener('click', () => { [q, type, region, entity, src, st, win, score, readSt].forEach(el => { el.value = ''; }); draw(); });
    fields.forEach(([, el]) => el.addEventListener('input', draw));
    main.appendChild(h('div', { class: 'card co-filterbar co-filterbar-t' },
      fields.map(([l, el, ic]) => h('label', { class: 'co-f' + (el === q ? ' co-f-grow' : '') },
        h('span', null, ic ? icon(ic) : null, l), el)),
      h('div', { class: 'co-fbar-foot' }, countEl, h('span', { class: 'spacer' }), clearBtn)));
    main.appendChild(listBox); draw();
  }

  // Executor pass card (owner 6.173): cadence daily/weekly/custom hours,
  // last pass + result, next due / overdue. Saved via PUT /tenders/executor.
  function coExecutorCard(s, canManage) {
    const ex = s.executor || { enabled: true, cadence: 'daily', interval_hours: 24 };
    const enabled = h('input', { type: 'checkbox', class: 'form-check-input' });
    enabled.checked = !!ex.enabled;
    const cadence = coSelect([['daily', 'يومي — كل 24 ساعة'], ['weekly', 'أسبوعي — كل 7 أيام'],
      ['custom', 'مخصص — كل عدد ساعات']], ex.cadence || 'daily');
    cadence.setAttribute('aria-label', 'وتيرة تحديث الفرص');
    const hours = h('input', { type: 'number', min: 1, max: 720, step: 1, value: ex.interval_hours || 24 });
    hours.setAttribute('aria-label', 'كل كم ساعة');
    const hoursField = coField('كل كم ساعة؟', hours, 'من ساعة واحدة إلى 720 ساعة (30 يوماً)');
    const syncHours = () => { hoursField.style.display = cadence.value === 'custom' ? '' : 'none'; };
    cadence.addEventListener('change', syncHours); syncHours();
    if (!canManage) [enabled, cadence, hours].forEach(el => { el.disabled = true; });
    const cadenceAr = ex.cadence === 'weekly' ? 'أسبوعي' : ex.cadence === 'custom'
      ? `كل ${num(ex.interval_hours)} ساعة` : 'يومي';
    const pending = ex.pending_request || null;
    const state = pending ? h('span', { class: 'ct-tag bad' }, icon('send'), ' طلب مرور بانتظار المنفذ')
      : !ex.enabled ? h('span', { class: 'ct-tag warn' }, icon('clock'), ' التحديث موقوف')
      : ex.due_now ? h('span', { class: 'ct-tag bad' }, icon('clock'), ex.last_run_at ? ' مستحق الآن — تأخر المرور' : ' مستحق الآن — لم يمر المنفذ بعد')
      : h('span', { class: 'ct-tag ok' }, icon('circle-check'), ` المرور القادم ${fmtDate(ex.next_due_at)}`);
    const facts = [
      ['الوتيرة الحالية', cadenceAr],
      ['آخر مرور', ex.last_run_at ? `${fmtDate(ex.last_run_at)}${ex.last_by ? ' · ' + ex.last_by : ''}` : 'لم يمر بعد'],
      ['نتيجة آخر مرور', ex.last_run_at
        ? `وجد ${num(ex.last_found || 0)} فرصة مطابقة، أضاف ${num(ex.last_added || 0)} جديدة${ex.last_summary ? ' — ' + ex.last_summary : ''}` : '—'],
      ['المرور القادم', pending ? 'بطلبك — عند أول مرور للمنفذ' : !ex.enabled ? 'موقوف' : ex.due_now ? 'مستحق الآن' : fmtDate(ex.next_due_at)],
      ...(ex.last_run_at && (ex.last_sources_checked || []).length
        ? [['مصادر آخر مرور', ex.last_sources_checked.join('، ')]] : []),
      ...(pending ? [['طلب المرور', `طلبته ${fmtDate(pending.requested_at)}${pending.requested_by ? ' · ' + pending.requested_by : ''}${pending.note ? ' — ' + pending.note : ''}`]] : []),
    ];
    const noteIn = h('input', { type: 'text', maxlength: 1000, placeholder: 'ملاحظة للمنفذ (اختيارية): ركّز على الشراء المباشر مثلاً' });
    noteIn.setAttribute('aria-label', 'ملاحظة طلب المرور');
    const requestRow = !canManage ? null : pending
      ? h('div', { class: 'co-reqrow' },
          h('p', { class: 'small muted co-req-s' }, 'طلبك مسجل والمرور مستحق الآن. المنصة لا تستطيع إيقاظ المساعد لحظياً: سيلتقط المنفذ الطلب عند مروره المجدول أو أول محادثة، فيبحث ويسجّل الجديد ثم يُغلق الطلب تلقائياً.'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            const r = await act(() => api('POST', '/tenders/executor/request/cancel'), 'أُلغي طلب المرور');
            if (r) route();
          } }, icon('x'), 'إلغاء طلب المرور'))
      : h('div', { class: 'co-reqrow' }, coField('اطلب مرور المنفذ الآن', noteIn,
            'يُسجَّل طلبك ويصبح التحديث مستحقاً فوراً مهما كانت الوتيرة، ويلتقطه المنفذ عند مروره المجدول أو أول محادثة — المنصة لا توقظ المساعد لحظياً.'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            const r = await act(() => api('POST', '/tenders/executor/request', { note: noteIn.value }),
              'سُجّل طلب المرور — سيلتقطه المنفذ عند مروره');
            if (r) route();
          } }, icon('send'), 'اطلب مرور المنفذ الآن'));
    return h('section', { class: 'card raw co-settings co-executor' },
      h('div', { class: 'card-header' }, icon('robot'), h('h3', { class: 'card-title' }, 'إعدادات المنفذ ومروره'),
        h('span', { class: 'spacer' }), state),
      h('div', { class: 'card-body co-form' },
        h('p', { class: 'small muted co-executor-s' },
          'حدّد كل كم يحدّث المنفذ فرص المناقصات. كل ما مرّ المنفذ بالمنصة وكان التحديث مستحقاً، بحث ملتزماً بتعليماتك أسفله، وسجّل الفرص الجديدة دون تكرار، ثم سجّل مروره ونتيجته هنا. الفرص الجديدة تظهر غير مقروءة وبعددها بجانب «فرص المناقصات» في القائمة.'),
        h('label', { class: 'f co-check' }, enabled, h('span', null, 'تفعيل تحديث الفرص عند مرور المنفذ')),
        h('div', { class: 'grid2' }, coField('وتيرة التحديث', cadence), hoursField),
        h('dl', { class: 'co-facts co-executor-facts' },
          facts.map(([l, v]) => h('div', null, h('dt', null, l), h('dd', null, v)))),
        requestRow,
        canManage ? h('div', { class: 'nx-row end' },
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await act(() => api('PUT', '/tenders/executor', {
              enabled: enabled.checked, cadence: cadence.value,
              interval_hours: Number(hours.value) || 24 }), 'حُفظت إعدادات المنفذ ومروره');
            if (r) route();
          } }, icon('check'), 'حفظ إعدادات المنفذ')) : h('p', { class: 'small muted' },
          'عرض فقط: حفظ إعدادات المنفذ يحتاج صلاحية tenders.manage.')));
  }
  // Source links card (owner 6.174): extra websites as search sources,
  // cumulative with the written instructions — every enabled link is checked
  // on every pass, scope restrictions still bind. Each change saves the
  // explicit list immediately (PUT /tenders/source-links), so deleting a
  // default source sticks.
  function coSourceLinksCard(s, canManage) {
    const links = (s.source_links || []).map(x => ({ ...x }));
    const save = async (next, msg) => {
      const r = await act(() => api('PUT', '/tenders/source-links', { source_links: next }), msg);
      if (r) route();
      return r;
    };
    const editDialog = (idx) => {
      const cur = idx == null ? { name: '', url: '', note: '', enabled: true } : links[idx];
      const name = h('input', { type: 'text', maxlength: 200, value: cur.name || '', placeholder: 'مثال: منصة اعتماد' });
      const url = h('input', { type: 'url', class: 'ltr', required: true, value: cur.url || '', placeholder: 'https://example.sa' });
      const note = h('input', { type: 'text', maxlength: 500, value: cur.note || '', placeholder: 'ملاحظة اختيارية عن هذا المصدر' });
      dialog(idx == null ? 'إضافة مصدر بحث' : 'تعديل مصدر البحث', [
        coField('اسم المصدر (اختياري)', name, 'يُستنتج من رابط الموقع إن تركته فارغاً'),
        coField('رابط الموقع', url, 'مثال: tenders.etimad.sa أو https://tanafos.sa', true),
        coField('ملاحظة', note),
      ], async () => {
        const item = { name: name.value, url: url.value, note: note.value, enabled: cur.enabled !== false };
        const next = idx == null ? [...links, item] : links.map((x, i) => (i === idx ? item : x));
        const r = await api('PUT', '/tenders/source-links', { source_links: next });
        toast(idx == null ? 'أُضيف المصدر' : 'حُفظ المصدر'); route(); return r;
      }, idx == null ? 'إضافة المصدر' : 'حفظ المصدر');
    };
    const rows = links.map((x, i) => {
      const toggle = h('input', { type: 'checkbox', class: 'form-check-input' });
      toggle.checked = x.enabled !== false;
      toggle.disabled = !canManage;
      toggle.setAttribute('aria-label', 'تفعيل مصدر ' + (x.name || x.url));
      toggle.addEventListener('change', () => save(
        links.map((y, j) => (j === i ? { ...y, enabled: toggle.checked } : y)),
        toggle.checked ? 'فُعّل المصدر' : 'عُطّل المصدر'));
      return h('div', { class: 'co-src' + (x.enabled === false ? ' is-off' : '') },
        h('span', { class: 'co-src-ic' }, icon('world')),
        h('div', { class: 'co-src-b' },
          h('div', { class: 'co-src-t' }, x.name || x.url,
            s.source_links_is_default ? h('span', { class: 'ct-tag' }, 'افتراضي') : null,
            x.enabled === false ? h('span', { class: 'ct-tag warn' }, 'معطّل') : null),
          h('a', { class: 'co-src-u ltr', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.url),
          x.note ? h('small', { class: 'muted' }, x.note) : null),
        h('label', { class: 'co-src-tg', title: 'مفعّل' }, toggle),
        h('a', { class: 'btn sm co-src-btn', href: x.url, target: '_blank', rel: 'noopener noreferrer',
          'aria-label': 'فتح ' + (x.name || x.url) }, icon('external-link')),
        canManage ? h('button', { class: 'btn sm co-src-btn', type: 'button', 'aria-label': 'تعديل المصدر',
          onclick: () => editDialog(i) }, icon('pencil')) : null,
        canManage ? h('button', { class: 'btn sm danger co-src-btn', type: 'button', 'aria-label': 'حذف المصدر',
          onclick: () => dialog('حذف مصدر البحث',
            [h('p', null, `سيُحذف «${x.name || x.url}» من مصادر البحث نهائياً، ولن يعود تلقائياً.`)],
            async () => { const r = await api('PUT', '/tenders/source-links',
              { source_links: links.filter((_, j) => j !== i) }); toast('حُذف المصدر'); route(); return r; },
            'حذف نهائي') }, icon('trash')) : null);
    });
    const enabledCount = links.filter(x => x.enabled !== false).length;
    return h('section', { class: 'card raw co-settings co-sources' },
      h('div', { class: 'card-header' }, icon('world'), h('h3', { class: 'card-title' }, 'مصادر البحث — روابط المواقع'),
        h('span', { class: 'spacer' }),
        h('span', { class: 'ct-tag ok' }, icon('circle-check'), ` ${num(enabledCount)} مصدر مفعّل`)),
      h('div', { class: 'card-body co-form' },
        h('p', { class: 'small muted co-executor-s' },
          'أضف روابط مواقع لتكون مصادر إضافية لوفرة الفرص. المصادر تراكمية لا بديلة: في كل مرور يفحص المنفذ كل مصدر مفعّل هنا إضافة إلى تعليماتك المكتوبة وحقولها، ولا تتعارض معها — قيود النطاق في تعليماتك (تقنية المعلومات والاتصالات فقط، الشراء المباشر، منع التكرار) ملزمة لنتائج كل مصدر، فالمصدر يضيف أين يبحث فقط. إن تعذّر فتح مصدر أو احتاج تسجيل دخول، يذكره المنفذ في ملخص مروره ويكمل بقية المصادر.'),
        s.source_links_is_default ? h('p', { class: 'small muted' },
          'هذه المصادر الافتراضية الجاهزة؛ عطّل أو احذف أيّاً منها أو أضف غيرها، وحذفك يثبت ولا تعود تلقائياً.') : null,
        links.length ? h('div', { class: 'co-src-list' }, rows)
          : h('p', { class: 'small muted' }, 'لا مصادر روابط حالياً؛ البحث يعتمد على تعليماتك المكتوبة فقط.'),
        canManage ? h('div', { class: 'nx-row end' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => editDialog(null) },
            icon('plus'), 'إضافة مصدر')) : h('p', { class: 'small muted' },
          'عرض فقط: تعديل المصادر يحتاج صلاحية tenders.manage.')));
  }
  async function coTenderSettings(main) {
    const { settings: s } = await api('GET', '/tenders/settings');
    const canManage = can('tenders.manage');
    const list = (a) => h('textarea', { rows: 3, placeholder: 'عنصر في كل سطر' }, coLines(a));
    const f = {
      instructions: h('textarea', { rows: 8, placeholder: 'مثال: ابحث في منصة اعتماد عن منافسات تطوير الأنظمة والمنصات الرقمية والربط مع الجهات الحكومية، وركّز على ما تستطيع NX تنفيذه وحدها دون شركاء…' }, s.instructions || ''),
      include_keywords: list(s.include_keywords), exclude_keywords: list(s.exclude_keywords),
      activities: list(s.activities), regions: list(s.regions), sources: list(s.sources),
      min_estimated_value: h('input', { type: 'number', min: 0, step: '0.01', class: 'ltr', value: s.min_estimated_value == null ? '' : s.min_estimated_value }),
      max_estimated_value: h('input', { type: 'number', min: 0, step: '0.01', class: 'ltr', value: s.max_estimated_value == null ? '' : s.max_estimated_value }),
      min_days_to_deadline: h('input', { type: 'number', min: 0, max: 3650, value: s.min_days_to_deadline == null ? '' : s.min_days_to_deadline }),
      scoring_guidance: h('textarea', { rows: 5, placeholder: 'كيف تُحسب درجة الملاءمة من 100؟ ما الذي يرفعها وما الذي يخفضها؟' }, s.scoring_guidance || ''),
      exclusions: h('textarea', { rows: 4, placeholder: 'ما الذي يُستبعد دائماً مهما بدا مناسباً؟' }, s.exclusions || ''),
      required_output_fields: list(s.required_output_fields),
    };
    if (!canManage) Object.values(f).forEach(el => { el.disabled = true; });
    if (s.is_default) main.appendChild(h('div', { class: 'ct-help co-default-note' }, icon('sparkles', 'ct-help-i'),
      h('div', null, h('b', null, 'هذه تعليمات افتراضية جاهزة من طلبك، ولم تحفظ بعد نسختك الخاصة. '),
        'محصورة في تقنية المعلومات والاتصالات، وتشمل منصة اعتماد ومنصة تنافُس (tanafos.sa) لغير الربحي وبقية المنصات السعودية، والشراء المباشر مع المناقصات، مع منع التكرار. عدّل أي حقل ثم احفظ، أو اتركها كما هي فهي ملزمة لمساعدك من الآن.')));
    main.appendChild(h('div', { class: 'ct-help' }, icon('info-circle', 'ct-help-i'),
      h('div', null, h('b', null, 'هذه تعليماتك الملزمة للمساعد أثناء بحثه عن الفرص. '),
        'يقرؤها عبر MCP بأداة get_tender_search_instructions قبل أي بحث، ويلتزم بالكلمات والأنشطة والمناطق والمصادر وحدود القيمة والموعد وإرشادات الدرجة والاستبعادات، ثم يسجّل كل فرصة بأداة upsert_tender_opportunity فتظهر في تبويب «الفرص» دون تكرار.')));
    main.appendChild(coExecutorCard(s, canManage));
    main.appendChild(coSourceLinksCard(s, canManage));
    main.appendChild(h('section', { class: 'card raw co-settings' },
      h('div', { class: 'card-header' }, icon('settings'), h('h3', { class: 'card-title' }, 'تعليمات بحث الفرص'),
        h('span', { class: 'spacer' }),
        s.updated_at ? h('small', { class: 'muted' }, `آخر حفظ: ${fmtDate(s.updated_at)}${s.updated_by ? ' · ' + s.updated_by : ''}`) : null),
      h('div', { class: 'card-body co-form' },
        coField('تعليمات البحث (نص حر)', f.instructions, 'اكتبها كما تشرحها لموظف: أين يبحث، وعن ماذا، وما أولوياتك'),
        h('div', { class: 'grid2' }, coField('كلمات يجب أن تظهر', f.include_keywords, 'كلمة في كل سطر'),
          coField('كلمات تُستبعد', f.exclude_keywords, 'كلمة في كل سطر')),
        h('div', { class: 'grid2' }, coField('الأنشطة المطلوبة', f.activities, 'نشاط في كل سطر'),
          coField('المناطق', f.regions, 'منطقة في كل سطر')),
        coField('المصادر / المنصات', f.sources, 'مصدر في كل سطر، مثال: اعتماد'),
        h('div', { class: 'grid2' }, coField('أدنى قيمة تقديرية', f.min_estimated_value),
          coField('أعلى قيمة تقديرية', f.max_estimated_value)),
        coField('أدنى أيام متبقية للتقديم', f.min_days_to_deadline, 'لا تسجّل فرصة يُغلق تقديمها قبل هذا العدد من الأيام'),
        coField('إرشادات درجة الملاءمة', f.scoring_guidance),
        coField('الاستبعادات', f.exclusions),
        coField('حقول إلزامية في كل فرصة مسجلة', f.required_output_fields, 'حقل في كل سطر'),
        canManage ? h('div', { class: 'nx-row end' },
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await act(() => api('PUT', '/tenders/settings', {
              instructions: f.instructions.value,
              include_keywords: coSplit(f.include_keywords.value), exclude_keywords: coSplit(f.exclude_keywords.value),
              activities: coSplit(f.activities.value), regions: coSplit(f.regions.value), sources: coSplit(f.sources.value),
              min_estimated_value: f.min_estimated_value.value || null, max_estimated_value: f.max_estimated_value.value || null,
              min_days_to_deadline: f.min_days_to_deadline.value === '' ? null : Number(f.min_days_to_deadline.value),
              scoring_guidance: f.scoring_guidance.value, exclusions: f.exclusions.value,
              required_output_fields: coSplit(f.required_output_fields.value) }), 'حُفظت تعليمات البحث');
            if (r) route();
          } }, icon('check'), 'حفظ التعليمات')) : h('p', { class: 'small muted' }, 'عرض فقط: حفظ التعليمات يحتاج صلاحية tenders.manage.'))));
  }
  async function viewTender(id) {
    dirtyCheck = null;
    const { item: it, notes } = await api('GET', `/tenders/${id}`);
    const canWrite = can('tenders.write'); const canManage = can('tenders.manage');
    const main = shell(it.title, [
      h('a', { class: 'btn', href: '#/tenders' }, icon('arrow-right'), 'كل الفرص'),
      canWrite ? h('button', { class: 'btn', type: 'button', onclick: () => tenderDialog(it, () => route()) }, icon('pencil'), 'تعديل') : null,
      canManage ? h('button', { class: 'btn danger', type: 'button', onclick: () => dialog('حذف الفرصة',
        [h('p', null, `ستُحذف «${it.title}» وملاحظاتها (${num(notes.length)}) نهائياً.`)],
        async () => { const r = await api('DELETE', `/tenders/${it.id}`); toast('حُذفت الفرصة'); location.hash = '#/tenders'; return r; }, 'حذف نهائي') }, icon('trash'), 'حذف الفرصة') : null]);
    main.classList.add('ct-page', 'co-page');
    // Opening the details marks the opportunity read (owner 6.173).
    if (it.unread && canWrite) {
      try { const r = await api('POST', `/tenders/${it.id}/read`); it.read_at = r.item.read_at; it.unread = false; setTenderBadge(r.unread); } catch (_) {}
    }
    const statusSel = coSelect(Object.entries(CO_TSTATUS), it.status);
    statusSel.setAttribute('aria-label', 'حالة الفرصة');
    statusSel.disabled = !canWrite;
    statusSel.addEventListener('change', async () => {
      const r = await act(() => api('POST', `/tenders/${it.id}/status`, { status: statusSel.value }), 'حُدّثت الحالة');
      if (r) route(); else statusSel.value = it.status;
    });
    main.appendChild(h('section', { class: 'co-hero' },
      h('span', { class: 'co-score lg ' + coScoreTone(it.fit_score) },
        h('b', null, it.fit_score == null ? '—' : num(it.fit_score)), h('small', null, 'درجة الملاءمة')),
      h('div', { class: 'co-hero-m' },
        h('div', { class: 'nx-row' }, h('span', { class: 'ct-tag info' }, CO_TTYPE[it.tender_type] || it.tender_type),
          h('span', { class: 'ct-tag info' }, CO_TSTATUS[it.status] || it.status),
          it.unread ? h('span', { class: 'ct-tag co-unread-chip' }, h('i', { 'aria-hidden': 'true' }), 'غير مقروءة')
            : h('span', { class: 'ct-tag ok' }, icon('checks'), ' مقروءة'),
          coDeadlineChip(it)),
        h('p', { class: 'co-hero-s' }, [it.entity, it.source, it.external_ref ? `رقم ${it.external_ref}` : '', it.activity, it.region].filter(Boolean).join(' · ') || '—'),
        it.next_step ? h('p', null, h('b', null, 'الخطوة التالية: '), it.next_step) : null),
      h('div', { class: 'co-hero-a' },
        it.unread && canWrite ? h('button', { class: 'btn', type: 'button', onclick: async () => {
          const r = await act(() => api('POST', `/tenders/${it.id}/read`), 'عُلّمت الفرصة كمقروءة');
          if (r) { setTenderBadge(r.unread); route(); }
        } }, icon('checks'), 'تعليم كمقروءة') : null,
        h('label', { class: 'f' }, h('span', null, 'الحالة'), statusSel),
        it.source_url ? h('a', { class: 'btn primary', href: it.source_url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'فتح في المصدر') : null)));
    const section = (title, ic, body) => body ? h('section', { class: 'card raw' },
      h('div', { class: 'card-header' }, icon(ic), h('h3', { class: 'card-title' }, title)),
      h('div', { class: 'card-body' }, body)) : null;
    const textOr = (v) => (v ? h('p', { class: 'pre co-text' }, v) : null);
    const checkList = (a) => ((a || []).length
      ? h('ul', { class: 'co-check' }, a.map(x => h('li', null, icon('circle-check'), h('span', null, x)))) : null);
    const timeline = [['النشر', it.published_at], ['آخر موعد للاستفسارات', it.questions_deadline],
      ['آخر موعد للتقديم', it.submission_deadline], ['فتح العروض', it.opening_at]].filter(([, v]) => v);
    const facts = [
      ['الجهة الطارحة', it.entity], ['المصدر / المنصة', it.source], ['رقم المنافسة', it.external_ref],
      ['النشاط', it.activity], ['المنطقة', it.region],
      ['قيمة وثائق المنافسة', it.document_price != null ? moneyEl(it.document_price, it.currency) : null],
      ['القيمة التقديرية', it.estimated_value != null ? moneyEl(it.estimated_value, it.currency) : null],
      ['أُضيفت', fmtDate(it.created_at)], ['آخر تحديث', fmtDate(it.updated_at)],
    ].filter(([, v]) => v);
    const mainCol = h('div', { class: 'co-col' },
      section('الوصف', 'file-text', textOr(it.description)),
      section('نطاق العمل', 'list-details', textOr(it.scope)),
      section('المتطلبات', 'checks', checkList(it.requirements)),
      section('المستندات المطلوبة', 'clipboard-list', checkList(it.documents)),
      section('الأهلية', 'shield-check', textOr(it.eligibility)),
      section('أسباب درجة الملاءمة', 'target', checkList(it.score_reasons)),
      section('المخاطر', 'alert-triangle', (it.risks || []).length
        ? h('ul', { class: 'co-check is-risk' }, it.risks.map(x => h('li', null, icon('alert-triangle'), h('span', null, x)))) : null));
    const noteBox = h('textarea', { rows: 3, placeholder: 'اكتب ملاحظة عن هذه الفرصة…' });
    const notesCard = h('section', { class: 'card raw' },
      h('div', { class: 'card-header' }, icon('note'), h('h3', { class: 'card-title' }, `الملاحظات (${num(notes.length)})`)),
      h('div', { class: 'card-body' },
        notes.length ? h('div', { class: 'co-notes-list' }, notes.map(n => h('article', { class: 'co-note' },
          h('p', { class: 'pre' }, n.body),
          h('div', { class: 'nx-row' }, h('small', { class: 'muted' }, `${n.author || '—'} · ${fmtDate(n.created_at)}`),
            h('span', { class: 'spacer' }),
            canManage ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => dialog('حذف الملاحظة',
              [h('p', { class: 'pre' }, n.body)],
              async () => { const r = await api('DELETE', `/tenders/${it.id}/notes/${n.id}`); toast('حُذفت الملاحظة'); route(); return r; }, 'حذف') }, icon('trash'), 'حذف') : null))))
          : h('p', { class: 'muted' }, 'لا ملاحظات بعد.'),
        canWrite ? h('div', { class: 'co-note-add' }, coField('ملاحظة جديدة', noteBox),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            if (!noteBox.value.trim()) { toast('اكتب الملاحظة أولاً', true); return; }
            const r = await act(() => api('POST', `/tenders/${it.id}/notes`, { body: noteBox.value }), 'أُضيفت الملاحظة');
            if (r) route();
          } }, icon('plus'), 'إضافة ملاحظة')) : null));
    const sideCol = h('div', { class: 'co-col' },
      timeline.length ? section('الجدول الزمني', 'calendar-event',
        h('ol', { class: 'co-timeline' }, timeline.map(([l, v]) => h('li', null,
          h('span', { class: 'co-tl-dot' }), h('div', null, h('b', null, l), h('small', null, ctWhen(v))))))) : null,
      section('بيانات الفرصة', 'info-circle',
        h('dl', { class: 'co-facts' }, facts.map(([l, v]) => h('div', null, h('dt', null, l), h('dd', null, v))))),
      notesCard);
    main.appendChild(h('div', { class: 'co-detail' }, mainCol, sideCol));
  }


  const ROUTES = [
    [/^#\/?$/, viewOverview], [/^#\/account$/, viewAccount], [/^#\/pages$/, viewPages], [/^#\/pages\/(\d+)$/, viewPage], [/^#\/hub$/, viewHub], [/^#\/site$/, viewSite], [/^#\/site\/(\d+)$/, viewSitePage],
    [/^#\/media$/, viewMedia], [/^#\/content\/calendar$/, viewCalendar], [/^#\/content\/article\/([a-z0-9-]+)$/, viewArticle], [/^#\/content\/blog$/, viewContentBlog], [/^#\/content\/social$/, viewContentSocial], [/^#\/commands$/, viewCommands], [/^#\/ai$/, viewAi], [/^#\/health$/, viewHealth],
    [/^#\/settings(?:\/([a-z-]+))?$/, viewSettings], [/^#\/audit$/, viewAudit], [/^#\/links$/, viewLinks], [/^#\/links\/(\d+)$/, viewLink], 
    [/^#\/affiliates$/, viewAffiliates], [/^#\/affiliates\/(\d+)$/, viewAffiliate], [/^#\/referrals$/, viewReferrals], [/^#\/affiliate-program$/, viewProgram],
    [/^#\/emails$/, viewEmails], [/^#\/emails\/new$/, viewEmailNew], [/^#\/emails\/campaigns\/(\d+)$/, viewEmailCampaign], [/^#\/emails\/([er]\d+)$/, viewEmail],
    [/^#\/requests$/, viewRequests], [/^#\/requests\/(\d+)$/, viewRequest], [/^#\/leads$/, viewLeads], [/^#\/leads\/(\d+)$/, viewLead], [/^#\/forms$/, viewForms], [/^#\/forms\/([a-z0-9-]+)$/, viewForm], [/^#\/notifications$/, viewNotifications],
    [/^#\/invoices$/, viewInvoices], [/^#\/invoices\/(\d+)$/, viewInvoice], [/^#\/payments$/, viewPayments], [/^#\/payments\/(\d+)$/, viewPayment], [/^#\/commissions$/, viewCommissions], [/^#\/commissions\/(\d+)$/, viewCommission],
     [/^#\/payouts$/, viewPayouts],
    [/^#\/verification-center$/, viewSocialIntel], [/^#\/compliance$/, viewCompliance], [/^#\/tenders$/, viewTenders], [/^#\/tenders\/(\d+)$/, viewTender], [/^#\/analytics$/, viewAnalytics], [/^#\/landing-performance$/, viewLandingPerformance], [/^#\/campaigns$/, viewCampaigns], [/^#\/campaigns\/(\d+)$/, viewCampaign], [/^#\/customers$/, viewCustomers], [/^#\/customers\/(\d+)$/, viewCustomer],
     [/^#\/ai-jobs\/(\d+)$/, viewAiJob],
  ];
  // ---- scroll position (owner 6.59) ----
  // Every view re-renders the whole page, so without care each tab, filter or action
  // jumped back to the top. Rules: the same screen (an action, a tab, a filter or a
  // refresh: same path, any query) keeps its position; a different screen starts at
  // the top; Back/Forward returns to where you were on that entry. Settings sections
  // count as one screen: switching keeps the frame and shows the new section's top.
  const screenOf = (path) => (path.startsWith('#/settings') ? '#/settings' : path);
  let lastScreen = null; let hold = null; let saveT = 0;
  try { history.scrollRestoration = 'manual'; } catch (_) { /* old browsers */ }
  window.addEventListener('scroll', () => {
    if (hold || saveT) return;
    saveT = setTimeout(() => { saveT = 0; if (!hold) try { history.replaceState(Object.assign({}, history.state, { nxY: Math.round(window.scrollY) }), ''); } catch (_) { /* quota */ } }, 150);
  }, { passive: true });
  function releaseHold() {
    if (!hold) return;
    if (hold.ro) hold.ro.disconnect(); clearTimeout(hold.timer);
    document.documentElement.style.minHeight = ''; hold = null;
  }
  // Keep the page at least as tall as before while the view clears and rebuilds it,
  // so the browser never clamps the scroll to 0 in between.
  function holdScroll(y) {
    releaseHold();
    if (y > 0) document.documentElement.style.minHeight = `${Math.ceil(y + window.innerHeight)}px`;
    hold = { y }; return hold;
  }
  function settleScroll(path, prevPath, hd) {
    if (!hd || hold !== hd) return; // a newer navigation owns the scroll now
    let y = hd.y;
    const wrap = prevPath !== path && path.startsWith('#/settings') && document.querySelector('.set-wrap');
    if (wrap) { const top = wrap.getBoundingClientRect().top + window.scrollY - 76; y = Math.min(y, Math.max(0, top)); }
    window.scrollTo(0, y);
    revealActiveTabs();
    if (y <= 0) { releaseHold(); return; }
    // content may still arrive after the view returns (charts, feeds): release once tall enough
    const done = () => { if (hold !== hd) return; const h0 = $app.getBoundingClientRect().bottom + window.scrollY; if (h0 >= y + window.innerHeight - 2 || hd.late) { window.scrollTo(0, Math.min(y, window.scrollY || y)); releaseHold(); } };
    if (window.ResizeObserver) { hd.ro = new ResizeObserver(done); hd.ro.observe($app); }
    hd.timer = setTimeout(() => { hd.late = true; done(); }, 2000);
    done();
  }
  // Horizontal tab strips (phones) are rebuilt scrolled to their start: bring the active tab into view.
  function revealActiveTabs() {
    document.querySelectorAll('.tabs .on, .set-nav .on, .an-seg .on').forEach(el => {
      const box = el.parentElement; if (!box || box.scrollWidth <= box.clientWidth) return;
      const b = box.getBoundingClientRect(); const r = el.getBoundingClientRect();
      if (r.left < b.left || r.right > b.right) box.scrollLeft += (r.left + r.width / 2) - (b.left + b.width / 2);
    });
  }
  async function route() {
    if (!S.me) {
      try { const me = await api('GET', '/auth/me'); S.me = me.user; S.site = me.site_url; S.mcpUrl = me.mcp_url; } catch (_) { return; }
    }
    S.frame = null;
    let hash = (location.hash || '#/').split('?')[0];
    if (S.me.mfa && S.me.mfa.enrol_required && hash !== '#/account') { location.replace('#/account'); return; }
    const LEGACY = { '#/knowledge': 'knowledge', '#/users': 'users', '#/tokens': 'tokens', '#/tracking': 'tracking', '#/commission-rules': 'commission-rules', '#/integrations': 'integrations' };
    const tab = hash === '#/settings' && new URLSearchParams(location.hash.split('?')[1] || '').get('tab');
    if (LEGACY[hash] || tab) { const q = LEGACY[hash] && location.hash.includes("?") ? "?" + location.hash.split("?")[1] : ""; location.replace(`#/settings/${LEGACY[hash] || tab}${q}`); return; }
    const prevPath = lastScreen; const same = screenOf(hash) === screenOf(prevPath || '');
    const saved = history.state && Number.isFinite(history.state.nxY) ? history.state.nxY : null;
    lastScreen = hash;
    const hd = holdScroll(same ? window.scrollY : (saved != null ? saved : 0));
    for (const [re, fn] of ROUTES) {
      const m = re.exec(hash);
      if (m) { try { await fn(...m.slice(1)); } catch (e) { if (e.status !== 401) shell('خطأ', null, errBox(e)); } settleScroll(hash, prevPath, hd); return; }
    }
    if (hold === hd) releaseHold();
    location.hash = '#/';
  }
  window.addEventListener('hashchange', () => { if (!confirmLeave()) return; route(); });
  let dirtyCheck = null;
  function confirmLeave() { return !dirtyCheck || !dirtyCheck() || window.confirm('لديك تعديلات غير محفوظة. المتابعة بدون حفظ؟'); }
  window.addEventListener('beforeunload', (e) => { if (dirtyCheck && dirtyCheck()) { e.preventDefault(); e.returnValue = ''; } });

  // ---------------- views ----------------
  // KPI card: one headline number, a trend against the previous period, and its breakdown underneath.
  function kpi({ title, ic, value, unit, small, href, trend, rows, foot, tone }) {
    const tr = trend && trend.prev != null ? (() => {
      const { now, prev } = trend; if (!prev && !now) return null;
      const pct = prev ? Math.round(((now - prev) / prev) * 100) : null;
      const up = now >= prev;
      return h('span', { class: 'kpi-trend ' + (up ? 'up' : 'down'), title: `الفترة السابقة: ${num(prev)}` }, icon(up ? 'trending-up' : 'trending-down'), pct == null ? 'جديد' : `${pct > 0 ? '+' : ''}${pct}%`);
    })() : null;
    return h(href ? 'a' : 'div', { class: 'card raw kpi' + (tone ? ' ' + tone : ''), href },
      h('div', { class: 'kpi-top' }, h('span', { class: 'kpi-ic' }, icon(ic)), h('span', { class: 'kpi-t' }, title), h('span', { class: 'spacer' }), tr),
      h('div', { class: 'kpi-v' + (small ? ' small' : '') }, value, unit ? h('span', { class: 'kpi-unit' }, unit) : null),
      rows && rows.length ? h('div', { class: 'kpi-rows' }, rows.filter(Boolean).map(([l, v, cls]) => h('div', { class: 'kpi-r' + (cls ? ' ' + cls : '') }, h('span', null, l), h('b', null, v)))) : null,
      foot ? h('div', { class: 'kpi-foot' }, foot) : null);
  }
  // Daily bars, one series per chart (no dual axis); each bar has its own hover tooltip.
  function barChart(series, key, label) {
    const W = 560, H = 140, pad = 22, n = series.length, max = Math.max(1, ...series.map(d => d[key]));
    const bw = (W - pad) / n; const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H + 18}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label);
    const mk = (t, a) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    [0, 0.5, 1].forEach(f => svg.appendChild(mk('line', { x1: 0, x2: W, y1: pad + (H - pad) * (1 - f), y2: pad + (H - pad) * (1 - f), class: 'grid-l' })));
    series.forEach((d, i) => {
      const v = d[key], bh = v ? Math.max(3, (H - pad) * v / max) : 0, x = W - (i + 1) * bw + 3;  // RTL: newest on the left
      const g = mk('g', { class: 'bar-g' });
      g.appendChild(mk('rect', { x, y: pad, width: bw - 6, height: H - pad, class: 'hit' }));
      if (bh) g.appendChild(mk('rect', { x, y: H - bh, width: bw - 6, height: bh, rx: 4, class: 'bar' }));
      const t = mk('title', {}); t.textContent = `${d.day}: ${num(v)} ${label}`; g.appendChild(t);
      if (i % 2 === 0 || n <= 8) { const tx = mk('text', { x: x + (bw - 6) / 2, y: H + 14, class: 'ax' }); tx.textContent = d.day.slice(8) + '/' + d.day.slice(5, 7); g.appendChild(tx); }
      svg.appendChild(g);
    });
    const mx = mk('text', { x: W - 2, y: pad - 6, class: 'ax', 'text-anchor': 'start' }); mx.textContent = num(max); svg.appendChild(mx);
    return svg;
  }
  async function viewOverview() {
    dirtyCheck = null;
    const o = await api('GET', '/overview');
    const hr = new Date().getHours();
    const main = shell(`${hr < 12 ? 'صباح الخير' : 'مساء الخير'}، ${(S.me.name || '').split(' ')[0] || ''}`, [
      can('landing.write') ? h('a', { class: 'btn primary', href: '#/pages?new=1' }, icon('plus'), 'صفحة هبوط') : null,
      can('tracking.write') ? h('a', { class: 'btn', href: '#/links?new=1' }, icon('link'), 'رابط تتبع') : null]);
    main.querySelector('.page-pretitle').textContent = new Date().toLocaleDateString('ar-SA-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const cards = [];
    if (o.traffic) cards.push(kpi({ title: 'الزيارات · 30 يوماً', ic: 'chart-bar', href: '#/analytics', value: num(o.traffic.visits), trend: { now: o.traffic.visits, prev: o.traffic.prev },
      rows: [['زوار فريدون', num(o.traffic.visitors)], ['على صفحات الهبوط', num(o.traffic.landing)], ['من حملات وروابط تتبع', num(o.traffic.campaign)]] }));
    if (o.leads) cards.push(kpi({ title: 'العملاء المحتملون · 30 يوماً', ic: 'user-search', href: '#/leads', value: num(o.leads.month), trend: { now: o.leads.month, prev: o.leads.prev },
      rows: [['جدد بانتظار التواصل', num(o.leads.new), o.leads.new ? 'warn' : ''], ['بدون مسؤول', num(o.leads.unassigned), o.leads.unassigned ? 'bad' : ''], ['مؤهلون', num(o.leads.qualified)], ['تحوّلوا لعملاء', num(o.leads.converted), 'good']] }));
    if (o.finance) {
      const m = (o.finance.month || [])[0];
      cards.push(kpi({ title: 'المحصّل هذا الشهر', ic: 'wallet', href: '#/payments', value: m ? moneyEl(m.collected, m.currency) : moneyEl('0'),
        rows: [['دفعات مؤكدة', num(m ? m.n : 0)], ['بانتظار التأكيد', [num(o.finance.payments.pending), ' · ', moneyEl(o.finance.pending_amount)], o.finance.payments.pending ? 'warn' : ''],
          m && m.gross !== m.collected ? ['قبل الاسترداد', moneyEl(m.gross, m.currency)] : null] }));
      const ca = o.finance.commission_amounts;
      if (o.finance.commissions) cards.push(kpi({ title: 'عمولات المسوقين', ic: 'coins', href: '#/commissions', value: moneyEl(ca ? ca.payable || '0' : '0'), foot: 'مستحقة الصرف الآن',
        rows: [['تحت المراجعة', [num(o.finance.commissions.under_review + o.finance.commissions.pending), ' · ', moneyEl(String(Number(ca && ca.under_review || 0) + Number(ca && ca.pending || 0)))], o.finance.commissions.under_review ? 'warn' : ''],
          ['معتمدة', moneyEl(ca && ca.approved || '0')], ['مدفوعة', moneyEl(ca && ca.paid || '0'), 'good']] }));
    }
    if (o.affiliates) cards.push(kpi({ title: 'المسوقون', ic: 'users-group', href: '#/affiliates', value: num(o.affiliates.active), foot: 'مسوق نشط',
      rows: [['طلبات بانتظار الموافقة', num(o.affiliates.pending), o.affiliates.pending ? 'warn' : ''], ['موقوفون', num(o.affiliates.suspended)],
        o.affiliates.referrals ? ['إحالات مفتوحة', num(o.affiliates.referrals.open)] : null, o.affiliates.referrals ? ['إحالات ناجحة', num(o.affiliates.referrals.successful), 'good'] : null] }));
    if (o.pages) {
      const by = Object.fromEntries(o.pages.map(r => [r.status, r.n])); const total = o.pages.reduce((a, r) => a + r.n, 0);
      cards.push(kpi({ title: 'صفحات الهبوط', ic: 'file-text', href: '#/pages', value: num(by.published || 0), foot: `منشورة من أصل ${num(total)}`,
        rows: [['مسودات', num(by.draft || 0)], ['مجدولة', num(by.scheduled || 0)], ['منتهية', num(by.expired || 0), by.expired ? 'warn' : ''], ['مؤرشفة', num(by.archived || 0)]] }));
    }
    if (o.knowledge_pending) main.appendChild(h('a', { class: 'attn-bar', href: '#/settings/knowledge?status=needs_confirmation' }, icon('alert-triangle'), h('span', null, h('b', null, `${num(o.knowledge_pending)} عنصر في قاعدة المعرفة بانتظار الاعتماد. `),
      'الأرقام والشهادات والأسعار لا تظهر في أي صفحة قبل اعتمادها.'), h('span', { class: 'spacer' }), h('span', { class: 'btn sm' }, 'راجعها')));
    if (o.compliance) main.appendChild(coComplianceBanner(o.compliance));
    const nx = can('content.read') ? await cdNext().catch(() => null) : null; if (nx) main.appendChild(cdFlows(nx, ['blog', 'blog_social', 'social']));
    // Additive (6.128): since-last-visit summary, then the Decision Inbox
    // section after the KPI grid. Existing overview order is unchanged.
    const change = changeSummary(o); if (change) main.appendChild(change);
    main.appendChild(h('div', { class: 'kpi-grid' }, cards));
    const inboxSlot = h('div'); main.appendChild(inboxSlot);
    decisionInbox().then(x => { if (x && inboxSlot.parentNode) inboxSlot.replaceWith(x); }).catch(() => {});
    if (o.series) main.appendChild(h('div', { class: 'nx-grid2 charts' },
      h('div', { class: 'card raw' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'الزيارات اليومية'), h('span', { class: 'spacer' }), h('span', { class: 'small text-secondary' }, 'آخر 14 يوماً')), h('div', { class: 'card-body' }, barChart(o.series, 'visits', 'زيارة'))),
      h('div', { class: 'card raw' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'العملاء المحتملون يومياً'), h('span', { class: 'spacer' }), h('span', { class: 'small text-secondary' }, 'آخر 14 يوماً')), h('div', { class: 'card-body' }, barChart(o.series, 'leads', 'عميل محتمل')))));
    // Additive distribution donuts (6.127) below the existing charts; the
    // KPI/chart layout above is unchanged.
    const donutCards = [];
    if (o.pages && o.pages.length) donutCards.push(h('div', { class: 'card raw' },
      h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'توزيع صفحات الهبوط حسب الحالة')),
      h('div', { class: 'card-body' }, donutChart(o.pages.map(r => [T.status[r.status] || r.status, r.n]), { label: 'توزيع صفحات الهبوط حسب الحالة' }))));
    if (o.finance && o.finance.commission_amounts) { const ca = o.finance.commission_amounts;
      donutCards.push(h('div', { class: 'card raw' },
        h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'توزيع مبالغ العمولات')),
        h('div', { class: 'card-body' }, donutChart([['مستحقة الصرف', ca.payable], ['معتمدة', ca.approved],
          ['تحت المراجعة والمعلقة', Number(ca.under_review || 0) + Number(ca.pending || 0)], ['مدفوعة', ca.paid]],
          { label: 'توزيع مبالغ العمولات', format: (v) => moneyEl(String(Math.round(v * 100) / 100)) })))); }
    if (donutCards.length) main.appendChild(h('div', { class: 'nx-grid2 charts' }, donutCards));
    const panel = (title, href, body) => h('div', { class: 'card raw' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, title), h('span', { class: 'spacer' }), href ? h('a', { class: 'btn sm', href }, 'عرض الكل', icon('chevron-left')) : null), body);
    // Bold recent cards (owner 6.131): rich linked rows instead of plain
    // tables — gradient avatar/icon tile, identity, source/status chips and
    // date, whole row opens the record. Same data, same permissions.
    const recentPanel = (title, href, ic, tone, count, body) => h('section', { class: 'card raw nx-recent nx-recent-' + tone },
      h('div', { class: 'card-header nx-recent-h' }, h('span', { class: 'nx-recent-ic' }, icon(ic)),
        h('h3', { class: 'card-title' }, title), h('span', { class: 'nx-recent-n' }, num(count)),
        h('span', { class: 'spacer' }), h('a', { class: 'btn sm', href }, 'عرض الكل', icon('chevron-left'))), body);
    const lists = [];
    if (o.recent_leads && o.recent_leads.length) lists.push(recentPanel('آخر العملاء المحتملين', '#/leads', 'user-search', 'leads', o.recent_leads.length,
      h('div', { class: 'nx-recent-list' }, o.recent_leads.map(l => h('a', { class: 'nx-recent-r', href: `#/leads/${l.id}` },
        h('span', { class: 'nx-recent-av', 'aria-hidden': 'true' }, initials(l.name || l.company || l.ref_code)),
        h('span', { class: 'nx-recent-main' }, h('b', null, l.name || 'غير محدد'),
          h('small', null, [l.company, l.interest].filter(Boolean).join(' · ') || l.ref_code)),
        h('span', { class: 'nx-recent-meta' }, badge(l.status),
          h('small', null, T.source[l.source] || l.source || '', ' · ', fmtDate(l.created_at))),
        icon('chevron-left', 'nx-recent-go'))))));
    if (o.recent_pages) lists.push(recentPanel('آخر الصفحات', '#/pages', 'file-text', 'pages', o.recent_pages.length,
      o.recent_pages.length ? h('div', { class: 'nx-recent-list' }, o.recent_pages.map(p => h('a', { class: 'nx-recent-r', href: `#/pages/${p.id}` },
        h('span', { class: 'nx-recent-av nx-recent-tile' + (p.featured ? ' is-featured' : ''), 'aria-hidden': 'true' }, icon(p.featured ? 'award' : 'file-text')),
        h('span', { class: 'nx-recent-main' }, h('b', null, p.internal_name || p.slug),
          h('small', { class: 'mono', dir: 'ltr' }, `/landing/${p.slug}/`)),
        h('span', { class: 'nx-recent-meta' }, badge(p.status),
          h('small', null, T.lang[p.lang] || p.lang, p.visibility === 'unlisted' ? ' · غير مدرجة' : '', p.featured ? ' · مميزة' : '', ' · ', fmtDate(p.updated_at))),
        icon('chevron-left', 'nx-recent-go'))))
        : h('div', { class: 'nx-recent-empty' }, emptyState('file-text', 'لا صفحات بعد', 'أنشئ أول صفحة هبوط وستظهر هنا.'))));
    if (lists.length) main.appendChild(h('div', { class: 'nx-grid2 nx-recent-grid' }, lists));
    if (o.recent_activity) main.appendChild(h('div', { class: 'hide-m' }, panel('آخر النشاطات', can('audit.read') ? '#/audit' : null, auditTable(o.recent_activity.slice(0, 8)))));
  }

  // How «عروض مميزة» works, in plain Arabic, shown wherever featured pages are managed.
  function featuredHow() {
    return h('details', { class: 'adv ct-how' }, h('summary', null, icon('info-circle'), ' كيف يعمل قسم «عروض مميزة»؟'),
      h('div', { class: 'ct-how-s' }, h('b', null, 'أين تظهر الصفحات المميزة؟'), h('ul', null,
        h('li', null, 'تظهر في قسم «عروض مميزة» أعلى صفحة العروض (/landing للعربية و/landing/en للإنجليزية)، في شريط أفقي يمرَّر بالأسهم أو بالسحب، وببطاقات بالحجم نفسه لبقية العروض.'),
        h('li', null, 'يظهر القسم متى وُجدت صفحة مميزة واحدة مؤهلة على الأقل، ويختفي عند البحث أو التصفية بتصنيف أو اختيار ترتيب «الأحدث» أو الانتقال إلى صفحة تالية من قائمة العروض.'))),
      h('div', { class: 'ct-how-s' }, h('b', null, 'ما الصفحات المؤهلة؟'), h('ul', null,
        h('li', null, 'لا تظهر إلا الصفحات المنشورة والعامة وغير المنتهية، وباللغة نفسها لصفحة العروض. تمييز مسودة أو صفحة غير مدرجة لا يُظهرها حتى تُنشر وتصبح عامة.'),
        h('li', null, 'الحد الأقصى ست صفحات لكل لغة، مرتبة برقم الترتيب من الأصغر إلى الأكبر. ما زاد على ست لا يظهر في القسم، لكنه يبقى في قائمة «كل العروض».'))),
      h('div', { class: 'ct-how-s' }, h('b', null, 'كيف أتحكم بها؟'), h('ul', null,
        h('li', null, 'زر التمييز وإلغاؤه ورقم الترتيب في جدول صفحات الهبوط، أو زر التمييز في تبويب «الجودة والنشر» داخل الصفحة نفسها.'),
        h('li', null, 'لإعادة ترتيب المميزة كلها دفعة واحدة: صفحة «واجهة الصفحات والتصنيفات»، قسم «العروض المميزة»، بالأسهم ثم حفظ الترتيب.'))));
  }

  function pagesTable(items, { featured = false, enhance = false } = {}) {
    const canFeat = featured && can('hub.manage');
    const featCell = (p) => {
      const eligible = p.status === 'published' && p.visibility !== 'unlisted';
      const rank = canFeat && p.featured
        ? h('input', { type: 'number', class: 'feat-rank', min: 1, max: 99, value: p.featured_rank == null ? '' : p.featured_rank, 'aria-label': 'ترتيب العرض المميز', title: 'رقم الترتيب: الأصغر يظهر أولاً',
            onchange: async (e) => { const v = parseInt(e.target.value, 10);
              if (!Number.isInteger(v) || v < 1) { toast('رقم الترتيب يجب أن يكون 1 أو أكبر', true); route(); return; }
              if (await act(() => api('POST', `/landing/pages/${p.id}/featured`, { featured: true, rank: v }), 'حُفظ الترتيب')) route(); } })
        : null;
      return h('td', null,
        p.featured ? badge('featured', `مميزة${p.featured_rank == null ? '' : ` · ترتيب ${p.featured_rank}`}`) : h('span', { class: 'small muted' }, 'غير مميزة'),
        p.featured && !eligible ? h('div', { class: 'small muted' }, 'لا تظهر في القسم حتى تُنشر وتكون عامة') : null,
        canFeat ? h('div', { class: 'row feat-ctl' }, rank,
          h('button', { class: 'btn sm', type: 'button', 'aria-pressed': p.featured ? 'true' : 'false',
            onclick: async () => { if (await act(() => api('POST', `/landing/pages/${p.id}/featured`, { featured: !p.featured }), p.featured ? 'أُزيلت من العروض المميزة' : 'أصبحت من العروض المميزة')) route(); } },
            p.featured ? 'إزالة التمييز' : 'تمييز')) : null);
    };
    const cols = ['الصفحة', 'الرابط', 'اللغة', 'الحالة', ...(featured ? ['عرض مميز'] : []), 'آخر تعديل'];
    const tbl = h('table', null, h('thead', null, h('tr', null, cols.map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(p => h('tr', null,
        h('td', null, h('a', { href: `#/pages/${p.id}` }, p.title || p.internal_name || p.slug), p.page_type ? h('div', { class: 'small muted' }, p.page_type) : null,
          // AR/EN pair: badge + one-click scaffold of the missing version as a draft.
          p.pair_missing ? h('div', { class: 'row' }, badge('needs_confirmation', p.lang === 'ar' ? 'بدون نسخة إنجليزية' : 'بدون نسخة عربية'),
            can('landing.write') ? h('button', { class: 'btn sm', type: 'button', onclick: async () => {
              const x = await act(() => api('POST', `/landing/pages/${p.id}/pair-draft`, {}), 'أُنشئت مسودة النسخة الأخرى، وتحتاج إلى ترجمة ومراجعة');
              if (x) location.hash = `#/pages/${x.id}`;
            } }, p.lang === 'ar' ? 'إنشاء النسخة الإنجليزية' : 'إنشاء النسخة العربية') : null)
          // Pair exists but is still a draft while this page is live: flag it so it is not forgotten.
          : p.pair && p.status === 'published' && p.pair.status === 'draft'
            ? h('div', { class: 'row' }, badge('needs_confirmation', p.lang === 'ar' ? 'النسخة الإنجليزية غير منشورة' : 'النسخة العربية غير منشورة'),
              h('a', { class: 'btn sm', href: `#/pages/${p.pair.id}` }, 'فتحها')) : null),
        h('td', { class: 'mono' }, `/landing/${p.slug}/`),
        h('td', null, T.lang[p.lang] || p.lang),
        h('td', null, badge(p.status), p.visibility === 'unlisted' ? h('div', { class: 'small muted' }, 'غير مدرجة') : null,
          p.has_unpublished_changes ? h('div', { class: 'small muted' }, 'تعديلات غير منشورة') : null),
        featured ? featCell(p) : null,
        h('td', { class: 'small', 'data-sort-value': p.updated_at || '' }, fmtDate(p.updated_at)))) : h('tr', null, h('td', { colspan: cols.length, class: 'muted' }, 'لا توجد صفحات.'))));
    return enhance ? sortableTable(tbl, { filter: true, label: 'صفحات الهبوط' }) : tbl;
  }

  const GOALS = [['book_demo', 'حجز عرض توضيحي'], ['request_quote', 'طلب عرض سعر'], ['whatsapp', 'محادثة واتساب'], ['lead_form', 'تعبئة نموذج'], ['call', 'اتصال']];
  async function claudeDialog(meta) {
    const cfg = can('settings.manage') ? await api('GET', '/settings/claude').catch(() => null) : null;
    const o = await api('GET', '/content/overview').catch(() => null);
    const ch = executorChooser(o);
    const apiOn = !cfg || cfg.enabled;
    if (!ch.list.length && cfg && !cfg.enabled) return dialog('إنشاء بمساعدة مساعد', [h('p', null, 'لا يوجد اتصال مساعد مؤهل، وClaude API غير مفعّل بعد.'), h('p', null, h('a', { href: '#/ai' }, 'جهّز الربط من صفحة الذكاء الاصطناعي والربط'))], async () => true, 'حسناً');
    const brief = h('textarea', { required: true, minlength: 20, maxlength: 6000, rows: 6, placeholder: 'مثال: صفحة لنظام إدارة الشحن للشركات اللوجستية الصغيرة والمتوسطة في السعودية. الجمهور: مدراء العمليات. الميزة الأهم: ربط المتاجر بشركات الشحن وتتبع الشحنات من لوحة واحدة. الحملة على لينكدإن وإعلانات Google.' });
    const lang = h('select', null, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
    const goal = h('select', null, GOALS.map(([k, l]) => h('option', { value: k }, l)));
    const type = h('select', null, h('option', { value: '' }, 'يختاره المساعد'), meta.page_types.map(t => h('option', { value: t }, t)));
    const slug = h('input', { type: 'text', class: 'ltr', pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'shipping-management-system' });
    const via = h('select', null,
      ch.list.length ? h('option', { value: 'executor' }, 'المساعد المنفّذ عبر MCP (يستلم الطلب عند مروره المجدول)') : null,
      apiOn ? h('option', { value: 'claude-api' }, 'Claude API مباشرة (يبدأ الآن)') : null);
    dialog('إنشاء صفحة هبوط بمساعدة مساعد', [
      h('p', { class: 'small muted' }, 'يقرأ المساعد معايير NX والمعرفة المعتمدة، ويكتب المسودة كاملة ويفحص جودتها. لا يخترع أسعاراً أو أرقاماً أو آراء عملاء، والصفحة تبقى مسودة حتى تنشرها أنت.'),
      fld('طريقة التنفيذ', via),
      ch.node,
      fld('وصف الحملة', brief, 'ماذا نسوّق، ولمن، وما الهدف، وأين ستُنشر', true),
      h('div', { class: 'grid2' }, fld('لغة الصفحة', lang), fld('الهدف الأساسي', goal)),
      h('details', { class: 'adv' }, h('summary', null, 'خيارات إضافية'), h('div', { class: 'grid2' }, fld('نوع الصفحة', type), fld('الرابط (slug)', slug, 'اختياري، بالإنجليزية وشرطات')))],
    async () => {
      if (via.value === 'claude-api') {
        const j = await api('POST', '/ai/jobs', { brief: brief.value, lang: lang.value, goal: goal.value, page_type: type.value || null, slug: slug.value || null });
        location.hash = `#/ai-jobs/${j.id}`; return j;
      }
      if (!ch.list.length) return null;
      const text = ['أنشئ مسودة صفحة هبوط جديدة وفق دليل تصميم صفحات الهبوط والمعرفة المعتمدة، وافحص جودتها، واتركها مسودة دون نشر.',
        `وصف الحملة: ${brief.value}`, `لغة الصفحة: ${lang.value === 'ar' ? 'العربية' : 'English'}`,
        `الهدف الأساسي: ${(GOALS.find(([k]) => k === goal.value) || [])[1] || goal.value}`,
        type.value ? `نوع الصفحة: ${type.value}` : null, slug.value ? `الرابط المطلوب (slug): ${slug.value}` : null].filter(Boolean).join('\n');
      const r = await api('POST', '/commands', { kind: 'landing', text, token_id: ch.value() });
      toast(r.starts === 'now' ? `بدأ «${(r.executor && r.executor.name) || 'المساعد المنفّذ'}» التنفيذ الآن` : `سُجِّل الطلب لدى «${(r.executor && r.executor.name) || ch.name() || 'المساعد المنفّذ'}» وينفّذه عند مروره المجدول القادم، وتابعه من صفحة الأوامر`);
      return r;
    }, 'تأكيد التنفيذ');
  }
  const TOOL_AR = { get_landing_design_guide: 'قراءة دليل التصميم', get_landing_standards: 'قراءة معايير NX', get_marketing_knowledge: 'قراءة المعرفة المعتمدة', search_landing_pages: 'البحث في الصفحات الحالية', list_landing_pages: 'استعراض الصفحات',
    get_landing_page: 'قراءة الصفحة', list_landing_components: 'استعراض المكونات', get_component_schema: 'قراءة مواصفات المكونات', list_campaign_media: 'استعراض الوسائط', list_forms: 'استعراض النماذج', get_form: 'قراءة النموذج',
    create_landing_page: 'إنشاء المسودة', update_landing_page: 'تعديل المسودة', validate_landing_page: 'فحص الجودة', submit_quality_review: 'تسجيل تقييم الجودة', preview_landing_page: 'إنشاء رابط معاينة',
    propose_knowledge_entry: 'اقتراح معلومة للمعرفة', manage_campaign_categories: 'التصنيفات' };
  async function viewAiJob(id) {
    dirtyCheck = null;
    const j = await api('GET', `/ai/jobs/${id}`);
    const main = shell('طلب Claude API', j.page_id ? [h('a', { class: 'btn primary', href: `#/pages/${j.page_id}` }, 'فتح المسودة')] : null);
    main.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, badge(j.status), h('span', { class: 'small muted' }, `${j.model} · ${fmtDate(j.created_at)} · ${j.created_by}`)),
      h('p', { class: 'pre' }, j.input.brief),
      j.status === 'running' || j.status === 'queued' ? h('p', { class: 'msg info' }, 'Claude API يعمل الآن على هذا الطلب. تتحدث الصفحة تلقائياً.') : null,
      j.error ? h('p', { class: 'msg err' }, j.error) : null,
      j.summary ? h('div', null, h('h2', null, 'ملخص Claude API'), h('p', { class: 'pre' }, j.summary)) : null,
      h('h2', null, 'الخطوات'), j.steps.length ? h('ol', { class: 'steps' }, j.steps.map(st => h('li', null, TOOL_AR[st.tool] || st.tool, ' ', st.ok ? '✓' : h('span', { class: 'muted small' }, `✗ ${st.note || ''}`)))) : h('p', { class: 'muted' }, 'لم تبدأ الخطوات بعد.'),
      j.usage && j.usage.output_tokens ? h('p', { class: 'small muted' }, `الاستهلاك: ${j.usage.input_tokens} توكن إدخال · ${j.usage.output_tokens} توكن إخراج`) : null));
    if (j.status === 'running' || j.status === 'queued') setTimeout(() => { if (location.hash === `#/ai-jobs/${id}`) viewAiJob(id).catch(() => {}); }, 4000);
  }
  async function viewPages() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const meta = await cached('components', '/landing/components');
    const f = { status: qs.get('status') || '', lang: qs.get('lang') || '', q: qs.get('q') || '', featured: ['true', 'false'].includes(qs.get('featured')) ? qs.get('featured') : '' };
    const list = await api('GET', '/landing/pages?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), limit: 100 }));
    const main = shell('صفحات الهبوط', can('landing.write') ? [h('button', { class: 'btn primary', type: 'button', onclick: () => claudeDialog(meta) }, icon('sparkles'), 'إنشاء بمساعدة مساعد'),
      h('button', { class: 'btn', type: 'button', onclick: () => newPageDialog(meta) }, icon('plus'), 'صفحة فارغة'), h('a', { class: 'btn', href: '#/settings/landing-guide' }, icon('clipboard-list'), 'دليل التصميم')] : [h('a', { class: 'btn', href: '#/settings/landing-guide' }, icon('clipboard-list'), 'دليل التصميم')]);
    const jobs = await api('GET', '/ai/jobs').catch(() => ({ items: [] }));
    const recent = jobs.items.filter(j => j.status === 'running' || j.status === 'queued' || Date.now() - new Date(j.created_at) < 864e5).slice(0, 5);
    if (recent.length) main.appendChild(h('div', { class: 'card' }, h('h2', null, 'طلبات Claude API الأخيرة'), recent.map(j => h('div', { class: 'row rule' },
      badge(j.status), h('span', { class: 'spacer small' }, j.input.brief.slice(0, 120)), j.page_id ? h('a', { class: 'btn sm', href: `#/pages/${j.page_id}` }, 'فتح المسودة') : null,
      h('a', { class: 'btn sm', href: `#/ai-jobs/${j.id}` }, 'التفاصيل')))));
    const status = h('select', null, h('option', { value: '' }, 'كل الحالات'), Object.keys(T.status).slice(0, 5).map(s => h('option', { value: s }, T.status[s])));
    const lang = h('select', null, h('option', { value: '' }, 'كل اللغات'), h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
    const q = h('input', { type: 'search', placeholder: 'بحث بالاسم أو الرابط أو المحتوى', value: f.q });
    const feat = h('select', { 'aria-label': 'تصفية حسب العروض المميزة' }, h('option', { value: '' }, 'الكل'), h('option', { value: 'true' }, 'المميزة'), h('option', { value: 'false' }, 'غير المميزة'));
    status.value = f.status; lang.value = f.lang; feat.value = f.featured;
    main.appendChild(h('form', { class: 'card row', onsubmit: (e) => { e.preventDefault(); location.hash = '#/pages?' + new URLSearchParams(Object.entries({ status: status.value, lang: lang.value, q: q.value, featured: feat.value }).filter(([, v]) => v)); } },
      q, status, lang, feat, h('button', { class: 'btn', type: 'submit' }, 'تصفية')));
    main.appendChild(featuredHow());
    main.appendChild(h('p', { class: 'small muted' }, `${list.total} صفحة`));
    main.appendChild(pagesTable(list.items, { featured: true, enhance: true }));
    await siteOffersSection(main, can('hub.manage'));
    if (qs.get('new') && can('landing.write')) newPageDialog(meta);
  }

  function dialog(title, body, onOk, okLabel) {
    const err = h('div');
    const dlg = h('dialog', null, h('form', { method: 'dialog', onsubmit: async (e) => {
      e.preventDefault();
      const r = await act(() => onOk(), null, err);
      if (r !== null && r !== undefined) dlg.close();
    } }, h('div', { class: 'dlg-head' }, h('h2', null, title), h('button', { class: 'dlg-x', type: 'button', 'aria-label': 'إغلاق', onclick: () => dlg.close() }, icon('x'))),
      h('div', { class: 'dlg-body' }, err, body), h('div', { class: 'row end dlg-foot' },
      ['إغلاق', 'تم'].includes(okLabel) ? null : h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'إلغاء'), h('button', { class: 'btn primary', type: 'submit' }, okLabel || 'حفظ'))));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.appendChild(dlg); dlg.showModal();
    return dlg;
  }
  // Optional 301 alternative at archive/delete (owner 6.155): pick an internal
  // page or leave empty for 410. Suggestions cover the common destinations.
  function redirectField() {
    const listId = 'nx-redirect-targets';
    const input = h('input', { type: 'text', class: 'ltr', list: listId, placeholder: '/ar/solutions/commerce/' });
    const el = h('label', { class: 'f' }, h('span', null, 'رابط بديل 301 (اختياري)'),
      input,
      h('datalist', { id: listId }, ['/landing/', '/landing/en/', '/ar/', '/en/', '/ar/blog/', '/en/blog/', '/ar/solutions/commerce/', '/en/solutions/commerce/'].map(v => h('option', { value: v }))),
      h('span', { class: 'small muted' }, 'اختر صفحة قريبة من صفحاتك أو الصق رابطًا داخليًا، فيصلها الزائر ومحرك البحث مباشرة وتنتقل قيمة الرابط إليها. اتركه فارغًا لترجع الصفحة 410 (ذهبت نهائيًا) وتُزال من الفهرس.'));
    return { el, value: () => input.value.trim() || undefined };
  }
  function newPageDialog(meta) {
    const name = h('input', { type: 'text', required: true, maxlength: 160 });
    const slug = h('input', { type: 'text', required: true, class: 'ltr', pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'logistics-management-system' });
    const lang = h('select', null, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
    const type = h('select', null, meta.page_types.map(t => h('option', { value: t }, t)));
    dialog('صفحة هبوط جديدة', [
      h('label', { class: 'f' }, h('span', null, 'اسم داخلي'), name),
      h('label', { class: 'f' }, h('span', null, 'الرابط (slug)'), slug, h('small', null, 'بالإنجليزية وبشرطات، يظهر في nx.sa/landing/…')),
      h('label', { class: 'f' }, h('span', null, 'اللغة'), lang),
      h('label', { class: 'f' }, h('span', null, 'نوع الصفحة'), type),
    ], async () => {
      const p = await api('POST', '/landing/pages', { internal_name: name.value, slug: slug.value, lang: lang.value, page_type: type.value });
      toast('أُنشئت المسودة');
      location.hash = `#/pages/${p.id}`;
      return p;
    }, 'إنشاء');
  }

  // ---------- page editor ----------
  async function viewPage(id) {
    const [meta, docSchema, hubData] = await Promise.all([cached('components', '/landing/components'), cached('docSchema', '/landing/components/doc'), api('GET', '/landing/hub')]);
    let page = await api('GET', `/landing/pages/${id}`);
    let doc = clone(page.doc);
    let saved = JSON.stringify(doc);
    const isDirty = () => JSON.stringify(doc) !== saved;
    dirtyCheck = isDirty;
    let tab = sessionStorage.getItem('nx_tab') || 'sections';
    let selected = (doc.sections[0] || {}).id || null;
    let previewOn = true;
    const msg = h('div');
    const body = h('div');
    const frame = h('iframe', { title: 'معاينة', loading: 'lazy' });
    const previewBox = h('div', { class: 'preview' });

    const header = () => [
      badge(page.status), h('span', { class: 'small muted' }, `الإصدار ${page.version}`),
      page.status === 'published' || page.status === 'expired' ? h('a', { class: 'btn', href: pathOf(page.url), target: '_blank', rel: 'noopener' }, 'فتح الصفحة المنشورة') : null,
      h('button', { class: 'btn', type: 'button', onclick: () => { previewOn = !previewOn; draw(); } }, previewOn ? 'إخفاء المعاينة' : 'إظهار المعاينة'),
      can('landing.write') ? h('button', { class: 'btn primary', type: 'button', onclick: save }, 'حفظ') : null,
    ];
    const main = shell(page.internal_name, header());
    const topActions = main.querySelector('.page-head .nx-row');
    const editor = h('div', { class: 'editor' }, h('div', null, msg, h('div', { class: 'tabs', role: 'tablist' }), body), previewBox);
    main.appendChild(editor);

    async function refreshPreview() {
      if (!previewOn) return;
      const r = await act(() => api('POST', `/landing/pages/${id}/preview`, { hours: 2 }));
      if (r) frame.src = pathOf(r.preview_url);
    }
    async function save() {
      const r = await act(() => api('PATCH', `/landing/pages/${id}`, { expected_version: page.version, doc }), 'حُفظت التعديلات', msg);
      if (r) { page = r; doc = clone(r.doc); saved = JSON.stringify(doc); draw(); refreshPreview(); }
      return r;
    }
    async function saveSettings(settings) {
      const r = await act(() => api('PATCH', `/landing/pages/${id}`, { expected_version: page.version, settings }), 'حُفظت الإعدادات، وتظهر فورًا في صفحة العروض ولوحة المسوقين', msg);
      if (r) { page = r; if (!isDirty()) { doc = clone(r.doc); saved = JSON.stringify(doc); } draw(); }
    }
    const reload = async () => { page = await api('GET', `/landing/pages/${id}`); doc = clone(page.doc); saved = JSON.stringify(doc); draw(); refreshPreview(); };

    const TABS = [['sections', 'الأقسام'], ['design', 'التصميم'], ['strategy', 'الاستراتيجية'], ['seo', 'SEO'], ['social', 'المشاركة'],
      ['card', 'بطاقة /landing'], ['conversion', 'التحويل والملخص'], ['settings', 'الإعدادات'], ['quality', 'الجودة والنشر'], ['tracking', 'التتبع'], ['revisions', 'المراجعات']];
    function draw() {
      clear(topActions); add(topActions, header());
      main.querySelector('h1').textContent = page.internal_name;
      const tabs = editor.querySelector('.tabs'); clear(tabs);
      for (const [k, label] of TABS) tabs.appendChild(h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), class: k === tab ? 'on' : null, onclick: () => { tab = k; sessionStorage.setItem('nx_tab', k); draw(); } }, label));
      editor.className = 'editor' + (previewOn ? '' : ' nopreview');
      clear(previewBox);
      if (previewOn) {
        const mob = h('button', { class: 'btn sm', type: 'button', onclick: () => previewBox.classList.toggle('mobile') }, 'جوال / سطح مكتب');
        add(previewBox, [h('div', { class: 'bar' }, h('strong', null, 'معاينة المسودة'), h('span', { class: 'spacer' }), isDirty() ? h('span', { class: 'small muted' }, 'احفظ لتحديث المعاينة') : null, mob,
          h('button', { class: 'btn sm', type: 'button', onclick: refreshPreview }, 'تحديث')), frame]);
      }
      clear(body);
      ({ sections: tabSections, settings: tabSettings, quality: tabQuality, revisions: tabRevisions, tracking: tabTracking })[tab]
        ? ({ sections: tabSections, settings: tabSettings, quality: tabQuality, revisions: tabRevisions, tracking: tabTracking })[tab]()
        : tabBlock(tab);
    }

    function tabBlock(key) {
      if (key === 'card' || key === 'conversion') body.appendChild(h('div', { class: 'msg info' }, 'حقول بطاقة العرض والتسويق بالعمولة تظهر فور الحفظ في صفحة العروض ولوحة المسوقين دون إعادة نشر. محتوى الصفحة وأقسامها ينتظر إعادة النشر من تبويب الجودة والنشر.'));
      if (key === 'conversion') {
        body.appendChild(field(docSchema.schema.properties.summary, 'summary', () => doc.summary, (v) => { doc.summary = v; }));
        body.appendChild(field(docSchema.schema.properties.conversion, 'conversion', () => doc.conversion, (v) => { doc.conversion = v || {}; }));
        body.appendChild(field(docSchema.schema.properties.affiliate, 'affiliate', () => doc.affiliate, (v) => { doc.affiliate = v || {}; }));
      } else {
        body.appendChild(field(docSchema.schema.properties[key], key, () => doc[key], (v) => { doc[key] = v || {}; }));
      }
      body.appendChild(h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: save }, 'حفظ')));
    }

    function tabSections() {
      const secs = doc.sections;
      const listBox = h('div', { class: 'sections' });
      const edit = h('div');
      const comp = (t) => meta.components.find(c => c.type === t) || {};
      const move = (i, d) => { const j = i + d; if (j < 0 || j >= secs.length) return; [secs[i], secs[j]] = [secs[j], secs[i]]; draw(); };
      secs.forEach((s, i) => listBox.appendChild(h('div', { class: 'sec' + (s.id === selected ? ' on' : ''), tabindex: 0, role: 'button',
        onclick: () => { selected = s.id; draw(); }, onkeydown: (e) => { if (e.key === 'Enter') { selected = s.id; draw(); } } },
        h('span', { class: 't' }, s.type), h('span', { class: 'id' }, `#${s.id}`), s.variant ? h('span', { class: 'badge' }, s.variant) : null, h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm', type: 'button', 'aria-label': 'لأعلى', onclick: (e) => { e.stopPropagation(); move(i, -1); } }, '↑'),
        h('button', { class: 'btn sm', type: 'button', 'aria-label': 'لأسفل', onclick: (e) => { e.stopPropagation(); move(i, 1); } }, '↓'),
        h('button', { class: 'btn sm danger', type: 'button', onclick: (e) => { e.stopPropagation(); if (confirm(`حذف القسم ${s.id}؟`)) { secs.splice(i, 1); if (selected === s.id) selected = (secs[0] || {}).id; draw(); } } }, 'حذف'))));
      if (!secs.length) listBox.appendChild(h('p', { class: 'muted' }, 'لا توجد أقسام بعد. أضف أول قسم (عادة hero).'));
      const typeSel = h('select', null, ['attention', 'persuasion', 'trust', 'conversion', 'content'].map(cat =>
        h('optgroup', { label: cat }, meta.components.filter(c => c.category === cat).map(c => h('option', { value: c.type }, `${c.type}`)))));
      const typeHint = h('small');
      const showHint = () => { typeHint.textContent = comp(typeSel.value).description || ''; };
      typeSel.addEventListener('change', showHint); showHint();
      const addBox = h('div', { class: 'card' }, h('h3', null, 'إضافة قسم'), h('div', { class: 'row' }, typeSel,
        h('button', { class: 'btn', type: 'button', onclick: () => {
          const t = typeSel.value; let n = 1; while (secs.some(s => s.id === `${t.replace(/_/g, '-')}-${n}`)) n++;
          const s = { id: `${t.replace(/_/g, '-')}-${n}`, type: t, props: {} };
          const c = comp(t); if (c.variants && c.variants.length) s.variant = c.variants[0];
          const at = secs.findIndex(x => x.id === selected);
          secs.splice(at >= 0 ? at + 1 : secs.length, 0, s); selected = s.id; draw();
        } }, icon('plus'), 'إضافة بعد القسم المحدد')), typeHint);
      body.append(listBox, addBox, edit);
      const s = secs.find(x => x.id === selected);
      if (s) sectionEditor(s, edit, comp(s.type));
      body.appendChild(h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: save }, 'حفظ')));
    }
    async function sectionEditor(s, box, c) {
      const schema = await cached('comp:' + s.type, `/landing/components/${encodeURIComponent(s.type)}`);
      const sectionSchema = await cached('compSection', '/landing/components/section');
      const card = h('div', { class: 'card' }, h('h3', null, `تحرير القسم #${s.id} (${s.type})`), c.description ? h('p', { class: 'small muted' }, c.description) : null);
      const variant = h('select', { onchange: () => { s.variant = variant.value || undefined; } }, h('option', { value: '' }, '—'), (schema.variants || []).map(v => h('option', { value: v }, v)));
      variant.value = s.variant || '';
      const purpose = h('select', { onchange: () => { s.purpose = purpose.value || undefined; } }, h('option', { value: '' }, '—'), meta.purposes.map(v => h('option', { value: v }, v)));
      purpose.value = s.purpose || '';
      card.append(h('div', { class: 'row' },
        h('label', { class: 'f' }, h('span', null, 'التصميم (variant)'), variant),
        h('label', { class: 'f' }, h('span', null, 'وظيفته في رحلة العميل (purpose)'), purpose)));
      let raw = false;
      const propsBox = h('div');
      const drawProps = () => {
        clear(propsBox);
        propsBox.appendChild(raw
          ? jsonField('props', () => s.props, (v) => { s.props = v || {}; }, null, 'المحتوى (JSON)')
          : field(schema.props_schema, 'props', () => s.props, (v) => { s.props = v || {}; }));
      };
      card.append(h('div', { class: 'row end' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { raw = !raw; drawProps(); } }, 'تبديل: نموذج / JSON')), propsBox);
      if (sectionSchema.schema.properties.style) card.appendChild(field(sectionSchema.schema.properties.style, 'style', () => s.style, (v) => { s.style = v; }));
      drawProps();
      box.appendChild(card);
    }

    function tabSettings() {
      const st = { internal_name: page.internal_name, service_name: page.service_name || '', slug: page.slug, page_type: page.page_type, visibility: page.visibility, indexable: page.indexable,
        priority: page.priority, expires_at: page.expires_at, expiry_behavior: page.expiry_behavior };
      const cats = hubData.categories || [];
      const curCat = cats.find(c => Number(c.id) === page.category_id);
      st.category = curCat ? curCat.slug : null;
      const S2 = {
        type: 'object', properties: {
          internal_name: { type: 'string', maxLength: 160, description: 'لا يظهر للزوار.' },
          service_name: { type: 'string', maxLength: 120, description: 'اسم الخدمة كما يظهر عنوانًا لبطاقة العرض في صفحة العروض ولوحة المسوقين فور الحفظ دون إعادة نشر، بلغة الصفحة. العنوان التسويقي يبقى داخل هيرو الصفحة فقط. مثال: الربط مع الفوترة الإلكترونية وZATCA.' },
          slug: { type: 'string', format: 'slug', maxLength: 80, description: 'تغيير الرابط لصفحة منشورة يحفظ تحويلاً 301 من الرابط القديم.' },
          page_type: { type: 'string', enum: meta.page_types },
          visibility: { type: 'string', enum: ['public', 'unlisted'], description: 'public تظهر كبطاقة في /landing، unlisted بالرابط فقط.' },
          indexable: { type: 'boolean' },
          priority: { type: 'integer', description: 'ترتيب أعلى في /landing.' },
          category: { type: 'string', enum: cats.map(c => c.slug) },
          expires_at: { type: 'string', format: 'date_time', description: 'مطلوب لأي عد تنازلي أو عرض محدود.' },
          expiry_behavior: { type: 'string', enum: Object.keys(T.expiry), description: Object.entries(T.expiry).map(([k, v]) => `${k}: ${v}`).join(' · ') },
          expiry_redirect: { type: 'string', maxLength: 300, description: 'مسار داخل الموقع عند اختيار redirect.' },
        },
      };
      body.appendChild(h('div', { class: 'card small' }, h('div', null, 'الرابط: ', h('span', { class: 'mono' }, page.url)), h('div', null, 'اللغة: ', T.lang[page.lang])));
      body.appendChild(field(S2, 'settings', () => st, (v) => { Object.keys(st).forEach(k => delete st[k]); Object.assign(st, v || {}); }));
      body.appendChild(h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: () => {
        const out = {};
        for (const k of Object.keys(S2.properties)) {
          const was = k === 'category' ? (curCat ? curCat.slug : null) : page[k];
          const now = st[k] === undefined ? null : st[k];
          if (JSON.stringify(was ?? null) !== JSON.stringify(now)) out[k] = now;
        }
        if (!Object.keys(out).length) return toast('لا تغييرات');
        saveSettings(out);
      } }, 'حفظ الإعدادات')));
    }

    async function tabQuality() {
      const box = h('div'); body.appendChild(box);
      if (isDirty()) box.appendChild(h('div', { class: 'msg info' }, 'لديك تعديلات غير محفوظة. التقييم والنشر يعملان على آخر نسخة محفوظة.'));
      const q = await act(() => api('GET', `/landing/pages/${id}/quality`), null, box);
      if (!q) return;
      box.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, h('strong', null, 'جاهزية النشر: '), badge(q.publishing_readiness),
        h('span', { class: 'spacer' }), h('span', null, 'التقييم التحريري: ', h('strong', null, q.overall_quality_score == null ? '—' : `${q.overall_quality_score} / 100`), ` (الهدف ${q.threshold})`)),
        q.critical_issues.length ? [h('h3', null, 'مشاكل تمنع النشر'), h('ul', { class: 'issues' }, q.critical_issues.map(i => h('li', null, i)))] : h('p', { class: 'small' }, `لا مشاكل حرجة. ${q.validation_results.passed_count} فحص ناجح.`),
        q.improvement_opportunities.length ? [h('h3', null, 'فرص تحسين'), h('ul', { class: 'issues' }, q.improvement_opportunities.map(i => h('li', null, i)))] : null,
        h('p', { class: 'small muted' }, 'التقييم مؤشر جودة داخلي وليس ضماناً لنسبة التحويل.')));

      if (can('landing.write')) {
        const scores = {}; const cats = q.category_max;
        const names = { offer: 'العرض', hook: 'الافتتاحية', audience: 'ملاءمة الجمهور', content: 'المحتوى', design: 'التصميم', cta: 'الدعوة للإجراء', trust: 'الثقة', seo: 'SEO', performance: 'الأداء' };
        const grid = h('div', { class: 'scores' }, Object.entries(cats).map(([k, max]) => {
          const inp = h('input', { type: 'number', min: 0, max, required: true, value: q.category_scores ? q.category_scores[k] : '', oninput: () => { scores[k] = parseInt(inp.value, 10); } });
          if (q.category_scores) scores[k] = q.category_scores[k];
          return h('label', { class: 'f' }, h('span', null, `${names[k] || k} (من ${max})`), inp);
        }));
        const improvements = h('textarea', { placeholder: 'سطر لكل ملاحظة' });
        const rev = h('div');
        box.appendChild(h('form', { class: 'card', onsubmit: async (e) => {
          e.preventDefault();
          const r = await act(() => api('POST', `/landing/pages/${id}/quality-review`, { scores, improvements: improvements.value.split('\n').map(s => s.trim()).filter(Boolean) }), 'سُجّل التقييم', rev);
          if (r) draw();
        } }, h('h3', null, 'التقييم التحريري (من 100)'), h('p', { class: 'small muted' }, 'يُسجَّل باسمك في سجل التدقيق ويرتبط بهذه النسخة من المحتوى فقط.'), rev, grid,
          h('label', { class: 'f' }, h('span', null, 'ملاحظات التحسين'), improvements), h('button', { class: 'btn', type: 'submit' }, 'تسجيل التقييم')));
      }

      const out = h('div');
      const lifecycle = h('div', { class: 'card' }, h('h3', null, 'النشر ودورة الحياة'), out);
      const after = async (p, m) => { const r = await act(p, m, out); if (r) { await reload(); } };
      if (can('landing.publish')) {
        const when = h('input', { type: 'datetime-local' });
        const reason = h('input', { type: 'text', placeholder: 'سبب النشر رغم أن التقييم أقل من الهدف (يُسجّل)' });
        // AR/EN pair: first publish without the other language is blocked unless the
        // override box is ticked with a reason (recorded). Already-published pages
        // only warn, so existing single-language pages keep republishing.
        const pairCheck = h('input', { type: 'checkbox' });
        const pairReason = h('input', { type: 'text', placeholder: 'سبب النشر دون النسخة الأخرى (يُسجّل)' });
        const pairPayload = () => (page.pair_missing && pairCheck.checked && pairReason.value.trim() ? { pair_override_reason: pairReason.value.trim() } : {});
        if (['draft', 'published', 'scheduled', 'expired'].includes(page.status)) lifecycle.append(
          page.pair_missing ? h('div', { class: 'msg info' }, page.lang === 'ar' ? 'هذه الصفحة بدون نسخة إنجليزية.' : 'هذه الصفحة بدون نسخة عربية.',
            page.first_published_at ? ' سبق نشرها، لذا يمكن إعادة نشرها، لكن الأفضل إنشاء النسخة الأخرى من قائمة الصفحات.'
              : ' لن تُنشر أول مرة قبل إنشاء النسخة الأخرى، أو تفعيل التجاوز مع ذكر السبب.') : null,
          h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => after(() => api('POST', `/landing/pages/${id}/publish`, { ...(reason.value ? { override_reason: reason.value } : {}), ...pairPayload() }), 'نُشرت الصفحة') }, page.status === 'published' ? 'إعادة النشر بالتعديلات' : 'نشر الآن'),
            when, h('button', { class: 'btn', type: 'button', onclick: () => { if (!when.value) return toast('اختر وقت النشر', true); after(() => api('POST', `/landing/pages/${id}/publish`, { publish_at: new Date(when.value).toISOString(), ...(reason.value ? { override_reason: reason.value } : {}), ...pairPayload() }), 'جُدولت الصفحة'); } }, 'جدولة')),
          q.publishing_readiness === 'below_threshold' ? h('label', { class: 'f' }, h('span', null, 'سبب التجاوز'), reason) : null,
          page.pair_missing && !page.first_published_at ? h('label', { class: 'f' }, h('span', null, pairCheck, ' النشر دون النسخة الأخرى (استثناء مقصود)'), pairReason) : null);
        const row = h('div', { class: 'row' });
        if (['published', 'scheduled', 'expired'].includes(page.status)) row.appendChild(h('button', { class: 'btn', type: 'button', onclick: () => confirm('إلغاء نشر الصفحة؟ ستختفي من /landing ومن sitemap.') && after(() => api('POST', `/landing/pages/${id}/unpublish`, {}), 'أُلغي النشر') }, 'إلغاء النشر'));
        if (page.status !== 'archived') row.appendChild(h('button', { class: 'btn danger', type: 'button', onclick: () => {
          const rf = redirectField();
          dialog('أرشفة الصفحة', [h('p', null, 'ستختفي الصفحة عن الزوار والعروض وخريطة الموقع.'), rf.el], async () => {
            const r = await api('POST', `/landing/pages/${id}/archive`, { redirect_to: rf.value() });
            toast(r.redirect && r.redirect.to_path ? `أُرشفت، والرابط يحوّل 301 إلى ${r.redirect.to_path}` : 'أُرشفت، والرابط يرجع 410');
            await reload(); return r;
          }, 'أرشفة');
        } }, 'أرشفة'));
        else row.appendChild(h('button', { class: 'btn', type: 'button', onclick: () => after(() => api('POST', `/landing/pages/${id}/restore`, {}), 'استُعيدت كمسودة') }, 'استعادة كمسودة'));
        lifecycle.appendChild(row);
      } else lifecycle.appendChild(h('p', { class: 'small muted' }, 'النشر يحتاج صلاحية landing.publish.'));
      // Permanent deletion (owner 6.151): super_admin only, typed slug + reason.
      if ((S.me.roles || []).includes('super_admin')) lifecycle.appendChild(h('div', { class: 'row' },
        ['published', 'scheduled'].includes(page.status)
          ? h('span', { class: 'small muted' }, 'الحذف النهائي متاح بعد إلغاء النشر أو الأرشفة.')
          : h('button', { class: 'btn danger', type: 'button', onclick: () => {
            const slugIn = h('input', { type: 'text', class: 'ltr', required: true, placeholder: page.slug });
            const reasonIn = h('input', { type: 'text', required: true, placeholder: 'سبب الحذف (يُسجّل في التدقيق)' });
            const rf = redirectField();
            dialog('حذف الصفحة نهائيًا', [
              h('p', null, 'سيُحذف «', h('b', null, page.internal_name), '» وكل إصداراته نهائيًا ولا يمكن التراجع. تبقى سجلات العملاء والطلبات والتتبع دون ربط بالصفحة، وتصبح ملفات الوسائط يتيمة تُحذف بدورة حياتها.'),
              h('label', { class: 'f' }, h('span', null, `اكتب رابط الصفحة للتأكيد: ${page.slug}`), slugIn),
              h('label', { class: 'f' }, h('span', null, 'سبب الحذف'), reasonIn), rf.el,
            ], async () => {
              const r = await api('POST', `/landing/pages/${id}/delete`, { confirm_slug: slugIn.value.trim(), reason: reasonIn.value.trim(), redirect_to: rf.value() });
              toast('حُذفت الصفحة نهائيًا'); location.hash = '#/pages'; return r;
            }, 'حذف نهائي');
          } }, 'حذف نهائي')));
      if (can('hub.manage')) lifecycle.appendChild(h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', 'aria-pressed': page.featured ? 'true' : 'false', onclick: () => after(() => api('POST', `/landing/pages/${id}/featured`, { featured: !page.featured }), page.featured ? 'أُزيلت من العروض المميزة' : 'أصبحت من العروض المميزة') }, page.featured ? 'إزالة من العروض المميزة' : 'تمييز في «عروض مميزة»'),
        page.featured ? h('span', { class: 'small muted' }, `مميزة${page.featured_rank == null ? '' : `، ترتيبها ${page.featured_rank}`} — الترتيب يُعدَّل من قائمة صفحات الهبوط، ولا تظهر في القسم إلا وهي منشورة وعامة`) : h('span', { class: 'small muted' }, 'تظهر في قسم «عروض مميزة» أعلى /landing متى كانت منشورة وعامة')));
      if (can('landing.write')) {
        lifecycle.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => {
          const slug = h('input', { type: 'text', class: 'ltr', required: true, value: `${page.slug}-copy` });
          const name = h('input', { type: 'text', required: true, value: `${page.internal_name} (نسخة)` });
          const lang = h('select', null, h('option', { value: page.lang }, `نفس اللغة (${T.lang[page.lang]})`), h('option', { value: page.lang === 'ar' ? 'en' : 'ar' }, 'ترجمة للغة الأخرى'));
          dialog('تكرار الصفحة', [h('label', { class: 'f' }, h('span', null, 'الرابط الجديد'), slug), h('label', { class: 'f' }, h('span', null, 'الاسم الداخلي'), name), h('label', { class: 'f' }, h('span', null, 'اللغة'), lang)],
            async () => { const p = await api('POST', `/landing/pages/${id}/duplicate`, { slug: slug.value, internal_name: name.value, lang: lang.value }); location.hash = `#/pages/${p.id}`; return p; }, 'تكرار');
        } }, 'تكرار / ترجمة')));
      }
      box.appendChild(lifecycle);
    }

    async function tabTracking() {
      if (!can('tracking.read')) { body.appendChild(h('p', { class: 'muted' }, 'يحتاج صلاحية tracking.read.')); return; }
      const [st, links] = await Promise.all([api('GET', `/tracking/stats?page=${id}&days=30`), api('GET', `/tracking/links?page=${id}`)]);
      body.appendChild(statsBlock(st));
      if (can('analytics.read')) body.appendChild(await pageAnalyticsBlock(id).catch(errBox));
      body.appendChild(h('div', { class: 'row' }, h('h2', null, 'روابط هذه الصفحة'), h('span', { class: 'spacer' }),
        can('tracking.write') ? h('button', { class: 'btn', type: 'button', onclick: () => linkDialog({ page: page.slug }) }, icon('plus'), 'رابط تتبع') : null));
      body.appendChild(linksTable(links.items));
      if (can('affiliates.read')) {
        const [aud, groups, affs] = await Promise.all([api('GET', `/landing/pages/${id}/affiliate-audience`), api('GET', '/affiliate-groups'), api('GET', '/affiliates?status=active')]);
        const mode = h('select', null, h('option', { value: 'all' }, 'كل المسوقين النشطين'), h('option', { value: 'restricted' }, 'مجموعات أو مسوقون محددون فقط')); mode.value = aud.mode;
        const gb = groups.items.map(g => ({ id: g.id, el: h('input', { type: 'checkbox', checked: aud.group_ids.includes(g.id) }), l: g.name }));
        const ab = affs.items.map(a => ({ id: a.id, el: h('input', { type: 'checkbox', checked: aud.affiliate_ids.includes(a.id) }), l: a.display_name }));
        const pick = h('div', null, h('div', { class: 'small muted' }, 'المجموعات'), h('div', { class: 'row' }, gb.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.l)))),
          h('div', { class: 'small muted' }, 'مسوقون'), h('div', { class: 'row' }, ab.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.l)))));
        const sync = () => { pick.hidden = mode.value !== 'restricted'; }; mode.addEventListener('change', sync); sync();
        const slot = h('div');
        body.appendChild(h('div', { class: 'card' }, h('h2', null, 'من يسوّق هذه الصفحة'), h('p', { class: 'small muted' }, 'تفعيل التسويق بالعمولة وتواريخه في تبويب الإعدادات. هنا تحدد الجمهور: عند التقييد لا تظهر الصفحة إلا لهم ولا تُنسب نقرات غيرهم.'),
          slot, h('label', { class: 'f' }, h('span', null, 'الجمهور'), mode), pick,
          can('affiliates.manage') ? h('button', { class: 'btn', type: 'button', onclick: () => act(() => api('PUT', `/landing/pages/${id}/affiliate-audience`, { mode: mode.value, group_ids: gb.filter(b => b.el.checked).map(b => b.id), affiliate_ids: ab.filter(b => b.el.checked).map(b => b.id) }), 'حُفظ الجمهور', slot) }, 'حفظ') : null));
      }
    }

    async function tabRevisions() {
      const r = await act(() => api('GET', `/landing/pages/${id}/revisions?limit=100`), null, body);
      if (!r) return;
      const out = h('div'); body.appendChild(out);
      body.appendChild(h('table', null, h('thead', null, h('tr', null, ['#', 'السبب', 'بواسطة', 'الوقت', 'الأقسام', ''].map(t => h('th', null, t)))),
        h('tbody', null, r.revisions.map(v => h('tr', null, h('td', null, v.rev_no, v.rev_no === r.published_revision_no ? h('div', null, badge('published')) : null),
          h('td', null, v.reason, v.note ? h('div', { class: 'small muted' }, v.note) : null), h('td', { class: 'small' }, v.created_by), h('td', { class: 'small' }, fmtDate(v.created_at)), h('td', null, v.sections),
          h('td', null, can('landing.write') ? h('button', { class: 'btn sm', type: 'button', onclick: async () => {
            if (!confirm(`استرجاع محتوى المراجعة ${v.rev_no} إلى المسودة؟ (لا يؤثر على العملاء المحتملين أو التحليلات)`)) return;
            const x = await act(() => api('POST', `/landing/pages/${id}/rollback`, { rev_no: v.rev_no }), 'استُرجع المحتوى. راجعه ثم انشره.', out);
            if (x) reload();
          } }, 'استرجاع') : null))))));
    }

    draw();
    refreshPreview();
  }

  // ---------- hub ----------
  // Site offers (owner 6.152): pick a site solution/sector/service page as an
  // offer — card fields, commission %, hub/portal toggles. Saving one language
  // creates its ar/en pair row automatically; each row is then edited alone.
  async function siteOffersSection(main, editable) {
    const d = await api('GET', '/landing/site-offers');
    const SEC_AR = { solutions: 'الحلول', sectors: 'القطاعات', services: 'الخدمات' };
    const out = h('div');
    main.appendChild(h('h2', null, 'عروض من صفحات الموقع'));
    main.appendChild(h('div', { class: 'msg info' },
      'اختر أي صفحة من حلول أو قطاعات أو خدمات الموقع لتظهر عرضًا: في صفحة العروض (/landing) و/أو في لوحة المسوقين برابط متتبع وعمولة. ',
      'عند اختيار صفحة تُنشأ نسختها باللغة الأخرى تلقائيًا، وتحرّر كل لغة على حدة بعدها. ',
      'نسبة العمولة تُحتسب على صافي المبلغ المحصّل فعليًا من العميل بعد تأكيد الدفعة.'));
    main.appendChild(out);
    const form = (page, offer) => {
      const f = {
        service_name: h('input', { type: 'text', required: true, maxlength: 120, value: (offer && offer.service_name) || page.catalog_name }),
        summary: h('textarea', { rows: 3, maxlength: 400, placeholder: 'تلقائيًا من وصف الصفحة (meta description)' }, (offer && offer.summary) || ''),
        image_url: h('input', { type: 'url', class: 'ltr', dir: 'ltr', placeholder: 'تلقائيًا من صورة مشاركة الصفحة (og:image)', value: (offer && offer.image_url) || '' }),
        commission_rate: h('input', { type: 'number', min: '0', max: '100', step: '0.25', value: offer && offer.commission_rate != null ? offer.commission_rate : '' }),
        sort_order: h('input', { type: 'number', step: '1', value: offer ? offer.sort_order : 0 }),
        show_in_hub: h('input', { type: 'checkbox', checked: !offer || offer.show_in_hub }),
        show_in_portal: h('input', { type: 'checkbox', checked: !offer || offer.show_in_portal }),
      };
      const L = (label, el, hint) => h('label', { class: 'f' }, h('span', null, label), el, hint ? h('small', null, hint) : null);
      // Auto image from the page share image (og:image), replaceable by upload.
      const autoImg = page.seo && page.seo.og_image;
      const imgPrev = h('div', { class: 'row' });
      const drawPrev = () => { clear(imgPrev); const src = f.image_url.value || autoImg;
        if (src) imgPrev.appendChild(h('img', { src, alt: '', width: 240, height: 126, style: 'object-fit:cover;border-radius:10px' }));
        imgPrev.appendChild(h('span', { class: 'small muted' }, f.image_url.value
          ? 'صورة مخصصة لهذا العرض.'
          : autoImg ? 'ستُستخدم صورة مشاركة الصفحة تلقائيًا. ارفع صورة لاستبدالها (يفضل 1200×630).'
          : 'لا صورة مشاركة في الصفحة؛ ارفع صورة (يفضل 1200×630).')); };
      f.image_url.addEventListener('input', drawPrev); drawPrev();
      const seoIssues = (page.seo && page.seo.issues) || [];
      dialog(`${offer ? 'تعديل عرض' : 'إضافة عرض'} — ${page.path}`, [
        L('اسم الخدمة (عنوان بطاقة العرض)', f.service_name),
        L('الملخص', f.summary, 'يظهر تحت العنوان في بطاقة العرض ولوحة المسوقين.'),
        L('صورة العرض', f.image_url, 'اتركها فارغة لاستخدام صورة مشاركة الصفحة تلقائيًا، أو ارفع صورة بديلة.'),
        imgPrev,
        h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => pickMedia('image', (x) => { f.image_url.value = x.url; drawPrev(); }) }, icon('photo'), 'رفع / اختيار صورة بديلة'),
          f.image_url.value ? h('button', { class: 'btn sm', type: 'button', onclick: () => { f.image_url.value = ''; drawPrev(); } }, 'العودة لصورة الصفحة') : null),
        seoIssues.length ? h('div', { class: 'msg info' }, `تنبيه SEO لهذه الصفحة: ${seoIssues.join('، ')}. راجع وسوم المشاركة والمخطط والأسئلة الشائعة في الصفحة نفسها.`) : null,
        L('نسبة عمولة المسوق ٪', f.commission_rate, 'اتركها فارغة إن لم تكن هناك عمولة خاصة بهذا العرض.'),
        L('ترتيب الظهور (الأعلى أولًا)', f.sort_order),
        h('label', { class: 'f' }, f.show_in_hub, h('span', null, 'إظهار في صفحة العروض /landing')),
        h('label', { class: 'f' }, f.show_in_portal, h('span', null, 'إظهار في لوحة المسوقين (رابط متتبع + عمولة)')),
      ], async () => {
        const r = await api('POST', '/landing/site-offers', { path: page.path,
          service_name: f.service_name.value, summary: f.summary.value || null,
          image_url: f.image_url.value || null,
          commission_rate: f.commission_rate.value === '' ? null : Number(f.commission_rate.value),
          sort_order: parseInt(f.sort_order.value || '0', 10),
          show_in_hub: f.show_in_hub.checked, show_in_portal: f.show_in_portal.checked });
        toast(offer ? 'حُفظ العرض' : 'أُضيف العرض ونسخته باللغة الأخرى');
        viewPages();
        return r;
      });
    };
    if (editable) {
      const free = d.pages.filter(p => !p.offer);
      if (free.length) {
        const sel = h('select', { 'aria-label': 'اختيار صفحة من الموقع' },
          ['solutions', 'sectors', 'services'].map(sec => h('optgroup', { label: SEC_AR[sec] },
            free.filter(p => p.section === sec).map(p => h('option', { value: p.path },
              `${p.lang === 'ar' ? 'عربي' : 'English'} — ${p.catalog_name} (${p.path})`)))));
        main.appendChild(h('div', { class: 'row' }, sel,
          h('button', { class: 'btn primary', type: 'button', onclick: () => {
            const page = d.pages.find(p => p.path === sel.value);
            if (page) form(page, null);
          } }, icon('plus'), 'إضافة كعرض')));
      }
    }
    if (!d.offers.length) {
      main.appendChild(h('p', { class: 'muted small' }, 'لا عروض من صفحات الموقع بعد. اختر صفحة أعلاه لتظهر في صفحة العروض ولوحة المسوقين.'));
      return;
    }
    main.appendChild(h('table', null,
      h('thead', null, h('tr', null, ['الصورة', 'اسم الخدمة', 'الصفحة', 'العمولة', 'صفحة العروض', 'لوحة المسوقين', ''].map(t => h('th', null, t)))),
      h('tbody', null, d.offers.map(o => {
        const page = d.pages.find(p => p.path === o.path) || { path: o.path, catalog_name: o.service_name };
        return h('tr', null,
          h('td', null, o.image_url ? h('img', { src: o.image_url, alt: '', width: 96, height: 50, loading: 'lazy', style: 'object-fit:cover;border-radius:8px' }) : h('span', { class: 'muted small' }, 'بدون صورة')),
          h('td', null, h('b', null, o.service_name), o.summary ? h('div', { class: 'small muted' }, o.summary) : null),
          h('td', null, h('a', { class: 'ltr', href: o.path, target: '_blank', rel: 'noopener' }, o.path),
            h('div', { class: 'small muted' }, `${SEC_AR[o.section]} · ${o.lang === 'ar' ? 'العربية' : 'English'}`),
            page.seo && page.seo.issues && page.seo.issues.length
              ? h('div', null, badge('pending', `SEO: ${page.seo.issues.join('، ')}`))
              : h('div', null, badge('active', 'SEO مكتمل'))),
          h('td', null, o.commission_rate != null ? `${o.commission_rate}٪` : '—'),
          h('td', null, o.show_in_hub ? badge('active', 'يظهر') : badge('archived', 'مخفي')),
          h('td', null, o.show_in_portal ? badge('active', 'يظهر') : badge('archived', 'مخفي')),
          h('td', null, editable ? [h('button', { class: 'btn sm', type: 'button', onclick: () => form(page, o) }, 'تعديل'), ' ',
            h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
              if (confirm(`حذف عرض «${o.service_name}» (${o.path})؟ الصفحة نفسها لا تتأثر، ونسخة اللغة الأخرى تبقى.`)) {
                if (await act(() => api('DELETE', `/landing/site-offers/${o.id}`), 'حُذف العرض', out)) viewPages();
              }
            } }, 'حذف')] : null));
      }))));
  }

  async function viewHub() {
    dirtyCheck = null;
    const d = await api('GET', '/landing/hub');
    const main = shell('صفحة /landing والتصنيفات', [h('a', { class: 'btn', href: '/landing/', target: '_blank', rel: 'noopener' }, 'فتح /landing'), h('a', { class: 'btn', href: '/landing/en/', target: '_blank', rel: 'noopener' }, 'فتح /landing/en')]);
    const editable = can('hub.manage');
    const HUB = { type: 'object', properties: {
      eyebrow: { type: 'string', maxLength: 60 }, title: { type: 'string', maxLength: 110 }, intro: { type: 'string', maxLength: 400 },
      seo_title: { type: 'string', maxLength: 70 }, seo_description: { type: 'string', maxLength: 170 }, og_image: { type: 'string', format: 'media', maxLength: 500 },
      per_page: { type: 'integer', minimum: 6, maximum: 48 }, cta: { type: 'object', properties: { label: { type: 'string', maxLength: 40 }, href: { type: 'string', format: 'link', maxLength: 200 } } } } };
    for (const lang of ['ar', 'en']) {
      const cur = clone((d.hub.find(x => x.lang === lang) || {}).content || {});
      const out = h('div');
      main.appendChild(h('div', { class: 'card' }, h('h2', null, `نصوص صفحة /landing (${T.lang[lang]})`), out,
        field(HUB, 'hub', () => cur, (v) => { Object.keys(cur).forEach(k => delete cur[k]); Object.assign(cur, v || {}); }),
        editable ? h('button', { class: 'btn primary', type: 'button', onclick: () => act(() => api('PUT', `/landing/hub/${lang}`, cur), 'حُفظت', out) }, 'حفظ') : null));
    }
    // categories
    const catOut = h('div');
    const catForm = (c = {}) => {
      const f = { slug: h('input', { type: 'text', class: 'ltr', required: true, value: c.slug || '', readonly: c.slug ? true : null }),
        name_ar: h('input', { type: 'text', required: true, value: c.name_ar || '' }), name_en: h('input', { type: 'text', required: true, value: c.name_en || '' }),
        description_ar: h('input', { type: 'text', value: c.description_ar || '' }), description_en: h('input', { type: 'text', value: c.description_en || '' }),
        sort: h('input', { type: 'number', value: c.sort || 0 }) };
      dialog(c.slug ? 'تعديل تصنيف' : 'تصنيف جديد', Object.entries(f).map(([k, el]) => h('label', { class: 'f' }, h('span', null, labelOf(k)), el)),
        async () => { const r = await api('POST', '/landing/categories', { action: 'upsert', ...Object.fromEntries(Object.entries(f).map(([k, el]) => [k, k === 'sort' ? parseInt(el.value || 0, 10) : el.value])) }); toast('حُفظ التصنيف'); viewHub(); return r; });
    };
    main.appendChild(h('h2', null, 'التصنيفات'));
    main.appendChild(catOut);
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['الرابط', 'الاسم', 'Name', 'الترتيب', ''].map(t => h('th', null, t)))),
      h('tbody', null, d.categories.map(c => h('tr', null, h('td', { class: 'mono' }, c.slug), h('td', null, c.name_ar), h('td', null, c.name_en), h('td', null, c.sort),
        h('td', null, editable ? [h('button', { class: 'btn sm', type: 'button', onclick: () => catForm(c) }, 'تعديل'), ' ',
          h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (confirm(`حذف التصنيف ${c.slug}؟ الصفحات ستصبح بلا تصنيف.`)) { if (await act(() => api('POST', '/landing/categories', { action: 'delete', slug: c.slug }), 'حُذف', catOut)) viewHub(); } } }, 'حذف')] : null))))));
    if (editable) main.appendChild(h('p', null, h('button', { class: 'btn', type: 'button', onclick: () => catForm() }, icon('plus'), 'تصنيف جديد')));
    // featured offers carousel on /landing: order here, toggle + rank in the pages list
    main.appendChild(h('h2', null, 'العروض المميزة'));
    main.appendChild(featuredHow());
    for (const lang of ['ar', 'en']) {
      const items = d.featured.filter(f => f.lang === lang);
      if (!items.length) { main.appendChild(h('p', { class: 'muted small' }, `${T.lang[lang]}: لا توجد عروض مميزة، فلن يظهر قسم «عروض مميزة» في صفحة العروض. ميّز صفحة من جدول صفحات الهبوط أو من تبويب «الجودة والنشر» داخل الصفحة.`)); continue; }
      const order = items.map(f => f.id);
      const listEl = h('ol');
      const drawList = () => { clear(listEl); order.forEach((pid, i) => { const f = items.find(x => x.id === pid); listEl.appendChild(h('li', null, h('a', { href: `#/pages/${f.id}` }, f.slug), ' ', badge(f.status), ' ',
        h('span', { class: 'small muted' }, `ترتيب ${f.featured_rank == null ? '—' : f.featured_rank}${i >= 6 ? ' · خارج الستة الأوائل، لا يظهر في القسم' : ''}${f.status !== 'published' ? ' · لا يظهر حتى يُنشر' : ''}`), ' ',
        editable ? [h('button', { class: 'btn sm', type: 'button', onclick: () => { if (i > 0) { [order[i - 1], order[i]] = [order[i], order[i - 1]]; drawList(); } } }, '↑'),
          h('button', { class: 'btn sm', type: 'button', onclick: () => { if (i < order.length - 1) { [order[i + 1], order[i]] = [order[i], order[i + 1]]; drawList(); } } }, '↓')] : null)); }); };
      drawList();
      main.appendChild(h('div', { class: 'card' }, h('h3', null, T.lang[lang]), listEl,
        editable ? h('button', { class: 'btn', type: 'button', onclick: () => act(() => api('POST', '/landing/featured/order', { lang, order }), 'حُفظ الترتيب') }, 'حفظ الترتيب') : null));
    }
  }

  // ---------- marketing knowledge base (Settings → مراجع Claude, owner 6.60) ----------
  // Facts about NX that Claude may state on pages. Grouped by kind, edited in plain Arabic fields (no JSON),
  // each entry approved / needs confirmation / excluded, with a revision history per entry.
  const KST = { approved: 'معتمدة', needs_confirmation: 'بانتظار التأكيد', retired: 'مستبعدة' };
  const KST_HINT = { approved: 'يستخدمها المساعد كحقيقة في الصفحات', needs_confirmation: 'لا تظهر كحقيقة حتى تعتمدها', retired: 'لا تُستخدم أبداً، وتبقى في السجل' };
  const KKIND = { company_profile: 'نبذة الشركة', brand_guidelines: 'صوت العلامة', contact: 'التواصل', service: 'خدمة', product: 'منتج أو حل', feature: 'ميزة',
    pricing: 'سعر', offer: 'عرض', industry: 'قطاع', persona: 'شريحة عملاء', integration: 'تكامل', certification: 'شهادة', case_study: 'من أعمالنا',
    customer_logo: 'شعار عميل', testimonial: 'رأي عميل', statistic: 'رقم', claim: 'تعهد أو حقيقة', faq: 'أسئلة شائعة', media_asset: 'وسائط' };
  const KSECTIONS = [
    ['company', 'الشركة والهوية والتواصل', 'من نحن، صوت العلامة، وقنوات التواصل الرسمية.', ['company_profile', 'brand_guidelines', 'contact']],
    ['services', 'الخدمات والحلول', 'ما تقدمه NX: الخدمات الخمس، الحلول الجاهزة ومزاياها.', ['service', 'product', 'feature']],
    ['offers', 'الأسعار والعروض', 'أي سعر أو عرض يظهر في صفحة يجب أن يكون هنا ومعتمداً.', ['pricing', 'offer']],
    ['industries', 'القطاعات والجمهور', 'القطاعات التي نخدمها وشرائح العملاء.', ['industry', 'persona']],
    ['integrations', 'التكاملات والشهادات', 'الجهات والأنظمة التي نربط بها، وأي شهادة رسمية.', ['integration', 'certification']],
    ['work', 'أعمالنا وآراء العملاء', 'دراسات الحالة وشعارات العملاء وآراؤهم. لا تُذكر إلا بإذن.', ['case_study', 'customer_logo', 'testimonial']],
    ['stats', 'الأرقام والإحصاءات', 'كل رقم يظهر في صفحة يجب أن يكون معتمداً هنا مع تاريخه.', ['statistic']],
    ['claims', 'التعهدات والحقائق', 'ما نعد به العميل، وحقائق تنظيمية نستند إليها.', ['claim']],
    ['faq', 'الأسئلة الشائعة', 'إجابات معتمدة لأسئلة العملاء المتكررة.', ['faq']],
    ['media', 'الوسائط المعتمدة', 'صور وفيديوهات مسموح استخدامها.', ['media_asset']],
  ];
  // Arabic labels for the detail fields Claude and the team use. Unknown fields still show, by their own name.
  const KLBL = { quote: 'نص الرأي', author: 'صاحب الرأي', role: 'المنصب', company: 'الجهة', permission: 'إذن النشر', value: 'الرقم', label: 'ماذا يقيس (عربي)', label_en: 'ماذا يقيس (إنجليزي)',
    as_of: 'حتى تاريخ / طريقة القياس', name: 'الاسم', logo: 'الشعار (رابط صورة)', client: 'العميل', title: 'العنوان', summary: 'الملخص (عربي)', summary_en: 'الملخص (إنجليزي)', link: 'رابط الصفحة',
    sector: 'القطاع', issuer: 'الجهة المانحة', text: 'وصف قصير (عربي)', text_en: 'وصف قصير (إنجليزي)', plan: 'الباقة', price: 'السعر', currency: 'العملة', period: 'المدة', features: 'ما تشمله (سطر لكل بند)',
    note: 'ملاحظة', url: 'رابط الصفحة', service: 'اسم الخدمة', hq: 'المقر', tagline: 'الشعار النصي', website: 'الموقع', services: 'الخدمات (سطر لكل خدمة)', positioning: 'الفكرة المحورية',
    email: 'البريد', phone: 'الهاتف', whatsapp: 'واتساب', city: 'المدينة', country: 'الدولة', hours_ar: 'ساعات العمل (عربي)', hours_en: 'ساعات العمل (إنجليزي)', response_time_ar: 'مدة الرد (عربي)',
    response_time_en: 'مدة الرد (إنجليزي)', contact_page_ar: 'صفحة التواصل (عربي)', contact_page_en: 'صفحة التواصل (إنجليزي)', audience: 'الجمهور', deliverables: 'المخرجات (سطر لكل بند)', pricing: 'التسعير',
    typical_duration: 'المدة المعتادة', engines: 'المحركات (سطر لكل بند)', gateways: 'الجهات (سطر لكل جهة)', sectors: 'القطاعات (سطر لكل قطاع)', base_url: 'رابط القسم', deadline: 'الموعد النهائي',
    deadline_type: 'نوع الموعد', threshold_sar: 'الحد بالريال', years: 'السنوات (سطر لكل سنة)', source_ar: 'المصدر (عربي)', window_days: 'المدة بالأيام', reply_sla: 'مدة الرد', stage_ar: 'المرحلة',
    permission_to_name_client: 'إذن ذكر اسم العميل', legal_name_needs_confirmation: 'الاسم القانوني يحتاج تأكيداً', commerce_url: 'رابط حلول التجارة', delivery_url: 'رابط منصة التوصيل',
    solutions_url: 'رابط الحلول', plate_market_url: 'رابط سوق اللوحات', items: 'الأسئلة' };
  // The main detail fields shown first for each kind (the rest appear under «تفاصيل أخرى»).
  const KFIELDS = { testimonial: ['quote', 'author', 'role', 'company', 'permission'], statistic: ['value', 'label', 'label_en', 'as_of'], customer_logo: ['name', 'logo'],
    case_study: ['client', 'title', 'summary', 'summary_en', 'sector', 'link'], certification: ['name', 'issuer'], integration: ['name', 'text', 'text_en', 'logo'],
    pricing: ['plan', 'price', 'currency', 'period', 'features', 'note'], offer: ['price'], service: ['service', 'url'], product: [], company_profile: ['name', 'tagline', 'positioning', 'hq', 'website', 'services'],
    contact: ['email', 'phone', 'whatsapp', 'city', 'hours_ar', 'hours_en'], faq: ['items'] };
  const KLONG = new Set(['quote', 'summary', 'summary_en', 'text', 'text_en', 'note']);
  const kindSection = (k) => (KSECTIONS.find(s => s[3].includes(k)) || KSECTIONS[0]);
  const kbPreview = (e) => String(e.body || (e.data && (e.data.summary || e.data.text || e.data.label)) || '').replace(/\s+/g, ' ').trim();

  async function settingsKnowledge(main) {
    const [meta, list] = await Promise.all([api('GET', '/knowledge-meta'), api('GET', '/knowledge?status=all&limit=500')]);
    S.cache.kmeta = meta;
    const items = list.items || [];
    const canW = can('knowledge.write'); const canA = can('knowledge.approve');
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const f = { status: qs.get('status') || '', q: '' };
    const c = meta.counts || {};
    // 1. what this is, and where things stand
    main.appendChild(h('div', { class: 'card gd-status' },
      h('div', { class: 'gd-status-top' }, h('div', null, h('div', { class: 'small muted' }, 'قاعدة المعرفة التسويقية'), h('div', { class: 'gd-ver' }, `${num(items.length)} معلومة عن NX`),
        h('div', { class: 'small muted' }, 'يقرؤها المساعد قبل كتابة أي صفحة، مع دليل التصميم.')),
        h('div', { class: 'gd-counts' }, h('div', { class: 'gd-count kb-ok' }, h('b', null, num(c.approved || 0)), h('span', null, KST.approved)),
          h('div', { class: 'gd-count kb-wait' }, h('b', null, num(c.needs_confirmation || 0)), h('span', null, KST.needs_confirmation)),
          c.retired ? h('div', { class: 'gd-count off' }, h('b', null, num(c.retired)), h('span', null, KST.retired)) : null)),
      h('div', { class: 'kb-explain' },
        h('a', { class: 'kb-x', href: '#/settings/landing-guide' }, icon('clipboard-list'), h('span', null, h('b', null, 'دليل التصميم'), h('small', null, 'كيف يكتب المساعد ويصمم الصفحة: القواعد والأسلوب.'))),
        h('div', { class: 'kb-x on' }, icon('book'), h('span', null, h('b', null, 'قاعدة المعرفة (هنا)'), h('small', null, 'ماذا يقول عن NX: الخدمات والأعمال والأرقام والأسعار.')))),
      h('p', null, 'فقط المعلومات ', h('b', null, 'المعتمدة'), ' تُستخدم كحقائق في الصفحات. أي رقم أو سعر أو رأي عميل أو اسم عميل غير معتمد هنا لا يظهر في أي صفحة. المساعد يقترح معلومات جديدة، وتبقى بانتظار تأكيدك حتى تعتمدها.'),
      h('ul', { class: 'gd-legend small' }, Object.keys(KST).map(k => h('li', null, h('span', { class: 'kb-tag ' + k }, KST[k]), ' ', KST_HINT[k])))));
    // 2. filter bar
    const search = h('input', { type: 'search', placeholder: 'ابحث في العناوين والنصوص…', 'aria-label': 'بحث', oninput: (e) => { f.q = e.target.value.trim().toLowerCase(); draw(); } });
    const chips = h('div', { class: 'kb-chips', role: 'group', 'aria-label': 'تصفية حسب الحالة' });
    const drawChips = () => {
      clear(chips);
      [['', 'الكل', items.length], ['needs_confirmation', KST.needs_confirmation, c.needs_confirmation || 0], ['approved', KST.approved, c.approved || 0], ['retired', KST.retired, c.retired || 0]].forEach(([v, l, n]) =>
        chips.appendChild(h('button', { type: 'button', class: 'kb-chip' + (f.status === v ? ' on' : ''), 'aria-pressed': String(f.status === v), onclick: () => { f.status = v; drawChips(); draw(); } }, l, h('span', null, num(n)))));
    };
    drawChips();
    main.appendChild(h('div', { class: 'card kb-bar' }, chips, h('div', { class: 'kb-bar-r' }, search,
      canW ? h('button', { class: 'btn primary', type: 'button', onclick: () => kbEdit({}, meta) }, icon('plus'), 'إضافة معلومة') : null)));
    const jump = h('nav', { class: 'kb-jump', 'aria-label': 'أقسام المعرفة' });
    main.appendChild(jump);
    const box = h('div'); main.appendChild(box);
    const out = h('div'); main.prepend(out);
    const bulk = async (keys, status, label) => {
      if (!confirm(`${label} (${num(keys.length)})؟`)) return;
      const r = await act(() => api('POST', '/knowledge-bulk/status', { keys, status }), null, out);
      if (r) { toast(status === 'approved' ? `اعتُمدت ${num(r.changed)} معلومة` : 'حُفظ'); route(); }
    };
    const setSt = async (e, status, msg) => { if (await act(() => api('POST', `/knowledge/${encodeURIComponent(e.key)}/status`, { status }), msg, out)) route(); };

    function entryRow(e) {
      const prev = kbPreview(e);
      const more = h('div', { class: 'kb-more' });
      return h('article', { class: 'kb-e kb-' + e.status },
        h('div', { class: 'kb-e-main' },
          h('div', { class: 'kb-e-top' }, h('span', { class: 'kb-tag ' + e.status }, KST[e.status]), h('span', { class: 'kb-kind' }, KKIND[e.kind] || e.kind),
            e.lang ? h('span', { class: 'kb-kind' }, e.lang === 'ar' ? 'عربي' : 'English') : null),
          h('h3', { class: 'kb-e-t', dir: 'auto' }, e.title),
          prev ? h('p', { class: 'kb-e-p', dir: 'auto' }, prev.length > 220 ? prev.slice(0, 220) + '…' : prev) : null,
          h('div', { class: 'kb-e-meta small muted' },
            e.source ? h('span', null, 'المصدر: ', /^https?:\/\//.test(e.source) ? h('a', { href: e.source, target: '_blank', rel: 'noopener', class: 'ltr', dir: 'ltr' }, e.source.replace(/^https?:\/\//, '').slice(0, 60)) : h('bdi', null, e.source)) : h('span', { class: 'kb-warn' }, 'بلا مصدر'),
            e.status === 'approved' && e.approved_by ? h('span', null, 'اعتمدها ', h('bdi', null, e.approved_by), ' · ', h('bdi', null, fmtDate(e.approved_at))) : h('span', null, 'آخر تعديل ', h('bdi', null, fmtDate(e.updated_at)))),
          more),
        h('div', { class: 'kb-e-act' },
          canA && e.status !== 'approved' ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => setSt(e, 'approved', 'اعتُمدت') }, icon('check'), 'اعتماد') : null,
          canW ? h('button', { class: 'btn sm', type: 'button', onclick: () => kbEdit(e, meta) }, icon('pencil'), 'تعديل') : h('button', { class: 'btn sm', type: 'button', onclick: () => kbEdit(e, meta, true) }, icon('eye'), 'عرض'),
          h('button', { class: 'btn sm', type: 'button', onclick: () => kbHistory(e) }, icon('history'), 'السجل'),
          h('span', { class: 'kb-sp' }),
          canA && e.status === 'approved' ? h('button', { class: 'btn sm', type: 'button', title: 'تعود بانتظار التأكيد ولا تُستخدم حتى تعتمدها مجدداً', onclick: () => setSt(e, 'needs_confirmation', 'أُعيدت للمراجعة') }, icon('refresh'), 'إعادة للمراجعة') : null,
          canA && e.status !== 'retired' ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (confirm(`استبعاد «${e.title}»؟ لن يستخدمها المساعد ولن تظهر في الصفحات، وتبقى في السجل.`)) setSt(e, 'retired', 'استُبعدت'); } }, icon('eye-off'), 'استبعاد') : null));
    }
    function draw() {
      clear(box); clear(jump);
      const match = (e) => (!f.status || e.status === f.status) && (!f.q || [e.key, e.title, e.body, JSON.stringify(e.data || {})].join(' ').toLowerCase().includes(f.q));
      let shown = 0;
      KSECTIONS.forEach(([id, title, desc, kinds], si) => {
        const all = items.filter(e => kinds.includes(e.kind));
        const list = all.filter(match);
        if (!list.length) return;
        shown += list.length;
        const pending = all.filter(e => e.status === 'needs_confirmation');
        const ok = all.filter(e => e.status === 'approved').length;
        jump.appendChild(h('a', { href: '#kb-' + id, class: 'kb-jl', onclick: (ev) => { ev.preventDefault(); document.getElementById('kb-' + id).scrollIntoView({ behavior: 'smooth' }); } }, title, pending.length ? h('span', { class: 'kb-dot' }, num(pending.length)) : null));
        box.appendChild(h('section', { class: 'card gd-sec kb-sec', id: 'kb-' + id },
          h('div', { class: 'gd-sec-head' }, h('span', { class: 'gd-num' }, num(si + 1)), h('div', { class: 'kb-sec-t' }, h('h2', null, title), h('p', { class: 'small muted' }, desc)),
            h('div', { class: 'kb-sec-c small' }, h('span', { class: 'kb-tag approved' }, `${num(ok)} ${KST.approved}`), pending.length ? h('span', { class: 'kb-tag needs_confirmation' }, `${num(pending.length)} بالانتظار`) : null)),
          canA && pending.length ? h('div', { class: 'kb-sec-bulk' }, h('span', { class: 'small' }, `في هذا القسم ${num(pending.length)} معلومة بانتظار تأكيدك. راجعها، ثم اعتمدها دفعة واحدة إن كانت صحيحة.`),
            h('button', { class: 'btn sm primary', type: 'button', onclick: () => bulk(pending.map(e => e.key), 'approved', `اعتماد كل ما ينتظر في «${title}»`) }, icon('checks'), `اعتماد الكل (${num(pending.length)})`)) : null,
          h('div', { class: 'kb-list' }, list.map(entryRow)),
          canW ? h('button', { class: 'btn sm gd-add', type: 'button', onclick: () => kbEdit({ kind: kinds[0] }, meta) }, icon('plus'), `إضافة إلى «${title}»`) : null));
      });
      if (!shown) box.appendChild(h('div', { class: 'card muted' }, items.length ? 'لا نتائج بهذه التصفية.' : 'قاعدة المعرفة فارغة. أضف أول معلومة، أو اطلب من المساعد المنفّذ اقتراح معلومات من موقع nx.sa.'));
    }
    draw();
  }

  // One editor for every kind: plain fields, lists as one item per line, FAQ as question/answer pairs.
  function kbEdit(e, meta, readOnly) {
    const isNew = !e.key;
    const st = { key: e.key || '', kind: e.kind || 'service', lang: e.lang || '', title: e.title || '', body: e.body || '', source: e.source || '' };
    const orig = clone(e.data || {});
    const data = clone(orig);
    const ro = !!readOnly;
    const dataBox = h('div', { class: 'kb-data' });
    const schema = () => (meta.data_schemas || {})[st.kind] || null;
    const req = () => new Set((schema() && schema().required) || []);
    const lblOf = (k) => KLBL[k] || k.replace(/_/g, ' ');
    const setVal = (k, v) => { if (v === '' || v == null || (Array.isArray(v) && !v.length)) { if (orig[k] === null) data[k] = null; else delete data[k]; } else data[k] = v; };
    function input(k) {
      const v = data[k];
      if (k === 'items' && (Array.isArray(v) || st.kind === 'faq') && (!v || v.every(x => x && typeof x === 'object' && ('q' in x || 'a' in x)))) return qaEditor(k);
      if (typeof v === 'boolean') { const cb = h('input', { type: 'checkbox', checked: v, disabled: ro, onchange: (ev) => { data[k] = ev.target.checked; } }); return h('label', { class: 'check' }, cb, h('span', null, lblOf(k))); }
      if (v && typeof v === 'object' && !Array.isArray(v)) return fld(lblOf(k), h('pre', { class: 'gd-md ltr', dir: 'ltr' }, JSON.stringify(v, null, 2)), 'محفوظة كما هي (تُعدَّل عبر المساعد).');
      if (Array.isArray(v) && v.some(x => x && typeof x === 'object')) return fld(lblOf(k), h('pre', { class: 'gd-md ltr', dir: 'ltr' }, JSON.stringify(v, null, 2)), 'محفوظة كما هي (تُعدَّل عبر المساعد).');
      const isList = Array.isArray(v) || /\(سطر لكل/.test(KLBL[k] || '');
      const isNum = typeof v === 'number';
      const long = KLONG.has(k) || (typeof v === 'string' && v.length > 90);
      const ltr = /(_en$|^url$|link|logo|email|phone|whatsapp|website|_url$|^contact_page)/.test(k);
      const p = schema() && schema().properties && schema().properties[k];
      const attrs = { disabled: ro, dir: ltr ? 'ltr' : 'auto', maxlength: p && p.maxLength ? p.maxLength : undefined, class: ltr ? 'ltr' : undefined };
      let el;
      if (isList) el = h('textarea', { ...attrs, rows: Math.min(8, Math.max(3, (v || []).length + 1)), value: (v || []).join('\n'), oninput: (ev) => setVal(k, ev.target.value.split('\n').map(x => x.trim()).filter(Boolean)) });
      else if (long) el = h('textarea', { ...attrs, rows: 3, value: v == null ? '' : String(v), oninput: (ev) => setVal(k, ev.target.value) });
      else el = h('input', { ...attrs, type: isNum ? 'number' : 'text', value: v == null ? '' : String(v), oninput: (ev) => setVal(k, isNum && ev.target.value !== '' ? Number(ev.target.value) : ev.target.value) });
      const row = fld(lblOf(k), el, KLBL[k] ? null : h('span', { class: 'mono ltr' }, k), req().has(k));
      if (!ro && !KFIELDS[st.kind]?.includes(k) && !req().has(k)) row.appendChild(h('button', { class: 'btn sm gd-ib danger kb-rm', type: 'button', title: 'حذف هذا الحقل', 'aria-label': 'حذف هذا الحقل', onclick: () => { delete data[k]; drawData(); } }, icon('trash')));
      return row;
    }
    function qaEditor(k) {
      if (!Array.isArray(data[k])) data[k] = [];
      const arr = data[k];
      const wrap = h('div', { class: 'kb-qa' }, h('b', { class: 'small' }, 'الأسئلة والإجابات'));
      arr.forEach((it, i) => wrap.appendChild(h('div', { class: 'kb-qa-i' },
        h('input', { type: 'text', disabled: ro, value: it.q || '', placeholder: 'السؤال', 'aria-label': 'السؤال', dir: 'auto', oninput: (ev) => { it.q = ev.target.value; } }),
        h('textarea', { rows: 2, disabled: ro, value: it.a || '', placeholder: 'الإجابة', 'aria-label': 'الإجابة', dir: 'auto', oninput: (ev) => { it.a = ev.target.value; } }),
        ro ? null : h('button', { class: 'btn sm gd-ib danger', type: 'button', title: 'حذف السؤال', 'aria-label': 'حذف السؤال', onclick: () => { arr.splice(i, 1); drawData(); } }, icon('trash')))));
      if (!ro) wrap.appendChild(h('button', { class: 'btn sm gd-add', type: 'button', onclick: () => { arr.push({ q: '', a: '' }); drawData(); } }, icon('plus'), 'إضافة سؤال'));
      return wrap;
    }
    function drawData() {
      clear(dataBox);
      const main = [...new Set([...(KFIELDS[st.kind] || []), ...req()])];
      main.forEach(k => { if (!(k in data)) data[k] = k === 'items' ? [] : (KLBL[k] && /\(سطر لكل/.test(KLBL[k]) ? [] : ''); });
      if (main.length) dataBox.appendChild(h('div', { class: 'kb-fields' }, h('h3', { class: 'kb-h' }, 'تفاصيل ' + (KKIND[st.kind] || '')), main.map(input)));
      const rest = Object.keys(data).filter(k => !main.includes(k));
      const restBox = h('div', { class: 'kb-fields' }, h('h3', { class: 'kb-h' }, 'تفاصيل أخرى'), rest.map(input));
      if (!ro) {
        const nk = h('input', { type: 'text', class: 'ltr', dir: 'ltr', placeholder: 'field_name', pattern: '[a-z][a-z0-9_]*', 'aria-label': 'اسم الحقل بالإنجليزية' });
        restBox.appendChild(h('div', { class: 'row kb-addf' }, nk, h('button', { class: 'btn sm', type: 'button', onclick: () => { const k = nk.value.trim(); if (!/^[a-z][a-z0-9_]{0,40}$/.test(k)) { toast('اسم الحقل بالإنجليزية الصغيرة، مثل: launch_date', true); return; } if (!(k in data)) data[k] = ''; drawData(); } }, icon('plus'), 'إضافة حقل')));
      }
      if (rest.length || !ro) dataBox.appendChild(restBox);
    }
    // core fields
    const kindSel = h('select', { disabled: ro, onchange: (ev) => { st.kind = ev.target.value; drawData(); } }, KSECTIONS.map(([, t, , kinds]) => h('optgroup', { label: t }, kinds.map(k => h('option', { value: k }, KKIND[k])))));
    kindSel.value = st.kind;
    const langSel = h('select', { disabled: ro, onchange: (ev) => { st.lang = ev.target.value; } }, h('option', { value: '' }, 'اللغتين (أو بلا لغة)'), h('option', { value: 'ar' }, 'عربي فقط'), h('option', { value: 'en' }, 'English فقط'));
    langSel.value = st.lang;
    const keyIn = h('input', { type: 'text', class: 'ltr', dir: 'ltr', required: true, maxlength: 120, pattern: '[a-z0-9]+([._\\-][a-z0-9]+)*', placeholder: 'service.nx-connect', value: st.key, oninput: (ev) => { st.key = ev.target.value.trim(); } });
    const fit = (ta) => { if (!ta.isConnected) return; ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight + 2, 420)}px`; };
    const bodyTa = h('textarea', { rows: 5, disabled: ro, maxlength: 4000, dir: 'auto', value: st.body, class: 'kb-body', oninput: (ev) => { st.body = ev.target.value; fit(ev.target); } });
    const approve = h('input', { type: 'checkbox', checked: isNew ? false : e.status === 'approved' });
    const note = h('input', { type: 'text', maxlength: 300, placeholder: 'ما الذي غيّرته؟ (اختياري، يظهر في السجل)' });
    drawData();
    const body = [
      ro ? null : h('p', { class: 'small muted' }, 'اكتب كما تتكلم. ما تكتبه هنا يقرؤه المساعد حرفياً قبل كتابة أي صفحة.'),
      h('div', { class: 'kb-grid' }, fld('نوع المعلومة', kindSel, null, true), fld('اللغة', langSel)),
      fld('العنوان', h('input', { type: 'text', required: true, disabled: ro, maxlength: 200, dir: 'auto', value: st.title, oninput: (ev) => { st.title = ev.target.value; } }), 'جملة تلخص المعلومة، مثل: ملكية الكود للعميل بالكامل.', true),
      fld('النص الكامل', bodyTa, 'التفاصيل كما يجب أن يفهمها المساعد. لا تكتب أرقاماً أو وعوداً غير مؤكدة.'),
      dataBox,
      fld('المصدر', h('input', { type: 'text', disabled: ro, maxlength: 300, dir: 'auto', value: st.source, oninput: (ev) => { st.source = ev.target.value; } }), 'من أين جاءت؟ رابط صفحة، عقد، موافقة عميل…'),
      isNew ? fld('المعرّف', keyIn, 'بالإنجليزية الصغيرة، لا يتغير بعد الحفظ. يستخدمه المساعد للإشارة إلى المعلومة.', true) : h('p', { class: 'small muted' }, 'المعرّف: ', h('span', { class: 'mono ltr', dir: 'ltr' }, st.key)),
      ro ? null : (can('knowledge.approve') ? h('label', { class: 'check kb-approve' }, approve, h('span', null, h('b', null, 'معتمدة كحقيقة'), h('small', { class: 'muted' }, ' تحققت من صحتها، ويستخدمها المساعد في الصفحات فوراً. إن ألغيت التحديد تُحفظ بانتظار التأكيد.')))
        : h('p', { class: 'small muted' }, 'ستُحفظ بانتظار التأكيد حتى يعتمدها من يملك الصلاحية.')),
      ro ? null : fld('ملاحظة التعديل', note),
    ];
    requestAnimationFrame(() => fit(bodyTa));
    if (isNew && !st.key) { const pre = { company_profile: 'company', brand_guidelines: 'brand', case_study: 'case', statistic: 'stat', customer_logo: 'logo' }; keyIn.value = st.key = (pre[st.kind] || st.kind.replace(/_/g, '-')) + '.'; kindSel.addEventListener('change', () => { if (/^[a-z-]+\.$/.test(keyIn.value)) keyIn.value = st.key = (pre[st.kind] || st.kind.replace(/_/g, '-')) + '.'; }); }
    if (ro) return dialog(e.title, body, async () => true, 'إغلاق');
    const dlg = dialog(isNew ? 'معلومة جديدة' : 'تعديل معلومة', body, async () => {
      const clean = {};
      Object.entries(data).forEach(([k, v]) => {
        if (k === 'items' && Array.isArray(v)) { const q = v.filter(x => !(x && typeof x === 'object' && 'q' in x && !String(x.q || '').trim() && !String(x.a || '').trim())); if (q.length || orig[k]) clean[k] = q; return; }
        if (v === '' || (Array.isArray(v) && !v.length && !Array.isArray(orig[k]))) return;
        clean[k] = v;
      });
      const r = await api('POST', '/knowledge', { key: st.key, kind: st.kind, lang: st.lang || undefined, title: st.title, body: st.body || undefined, source: st.source || undefined, data: clean, approve: approve.checked, note: note.value || undefined });
      toast(r.status === 'approved' ? 'حُفظت ومعتمدة' : 'حُفظت بانتظار التأكيد'); route(); return r;
    }, 'حفظ');
    dlg.classList.add('kb-dlg');
    return dlg;
  }

  const KACT = { import: 'نقطة البداية', create: 'أُضيفت', update: 'عُدّلت', approved: 'اعتُمدت', needs_confirmation: 'أُعيدت للمراجعة', retired: 'استُبعدت', restore: 'استُرجعت' };
  async function kbHistory(e) {
    const x = await act(() => api('GET', `/knowledge/${encodeURIComponent(e.key)}/history`)); if (!x) return;
    const canRestore = can('knowledge.write');
    const view = (s) => h('div', { class: 'kb-snap' }, h('div', null, h('span', { class: 'kb-tag ' + s.status }, KST[s.status]), ' ', h('span', { class: 'kb-kind' }, KKIND[s.kind] || s.kind)),
      h('b', { dir: 'auto' }, s.title), s.body ? h('p', { class: 'small', dir: 'auto' }, s.body) : null,
      Object.keys(s.data || {}).length ? h('ul', { class: 'small kb-snap-d' }, Object.entries(s.data).map(([k, v]) => h('li', null, h('b', null, KLBL[k] || k, ': '), h('span', { dir: 'auto' }, Array.isArray(v) ? v.map(i => (i && typeof i === 'object' ? (i.q ? `${i.q} ← ${i.a || ''}` : JSON.stringify(i)) : i)).join('، ') : (v && typeof v === 'object' ? JSON.stringify(v) : String(v)))))) : null,
      s.source ? h('div', { class: 'small muted' }, 'المصدر: ', h('bdi', null, s.source)) : null);
    dialog(`سجل التغييرات: ${e.title}`, [
      h('p', { class: 'small muted' }, 'كل تعديل أو اعتماد أو استبعاد يُحفظ هنا ولا يُحذف. الاسترجاع يحفظ نسخة جديدة ولا يمسح ما قبلها.'),
      h('ol', { class: 'kb-hist' }, x.revisions.map((r, i) => h('li', null,
        h('div', { class: 'kb-hist-h' }, h('span', { class: 'gd-num' }, num(r.rev)), h('b', null, KACT[r.action] || r.action), h('span', { class: 'small muted' }, h('bdi', null, r.created_by), ' · ', h('bdi', null, fmtDate(r.created_at))),
          i === 0 ? h('span', { class: 'kb-tag approved' }, 'الحالية') : null),
        r.note ? h('div', { class: 'small muted' }, r.note) : null,
        h('details', null, h('summary', { class: 'small' }, 'عرض المحتوى'), view(r.snapshot),
          canRestore && i > 0 ? h('button', { class: 'btn sm', type: 'button', onclick: async () => {
            if (!confirm(`استرجاع النسخة ${r.rev}؟ تُحفظ كنسخة جديدة${r.snapshot.status === 'approved' && can('knowledge.approve') ? '' : '، بانتظار التأكيد'}.`)) return;
            if (await act(() => api('POST', `/knowledge/${encodeURIComponent(e.key)}/revisions/${r.rev}/restore`, {}), `استُرجعت النسخة ${r.rev}`)) { document.querySelectorAll('dialog').forEach(d => d.close()); route(); }
          } }, icon('refresh'), 'استرجاع هذه النسخة') : null)))),
    ], async () => true, 'إغلاق');
  }

  // ---------- media ----------
  async function viewMedia() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const kind = qs.get('kind') || '';
    const tab = qs.get('tab') === 'orphans' && can('settings.manage') ? 'orphans' : 'displayed';
    const fmtBytes = (b) => (b == null ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
    const main = shell('مكتبة الوسائط', can('media.write') ? [h('button', { class: 'btn primary', type: 'button', onclick: uploadDialog }, icon('upload'), 'رفع ملف'),
      h('button', { class: 'btn', type: 'button', onclick: mediaDialog }, icon('link'), 'تسجيل رابط')] : null);
    // Tabs (owner 6.100): displayed files first, orphans second with purpose.
    if (can('settings.manage')) main.appendChild(h('nav', { class: 'tabs', 'aria-label': 'أقسام مكتبة الوسائط' },
      h('a', { href: '#/media', class: tab === 'displayed' ? 'on' : '', 'aria-current': tab === 'displayed' ? 'page' : null }, 'الملفات المعروضة'),
      h('a', { href: '#/media?tab=orphans', class: tab === 'orphans' ? 'on' : '', 'aria-current': tab === 'orphans' ? 'page' : null }, 'الملفات اليتيمة')));
    const USAGE_AR = { landing: 'صفحة هبوط', site: 'صفحة أساسية', article: 'مقال', social: 'سوشال ميديا', knowledge: 'معرفة معتمدة', offers: 'صفحة العروض' };
    const usageTags = (m) => (m.usages && m.usages.length)
      ? h('div', { class: 'media-tags' }, m.usages.map(u =>
          h('span', { class: 'media-tag media-tag-' + u.type, title: u.ref || '' }, `${USAGE_AR[u.type] || u.type}: ${u.label}`)))
      : h('div', { class: 'media-tags' }, h('span', { class: 'media-tag media-tag-none' }, 'غير معروض حاليًا'));
    if (tab === 'displayed') {
      const list = await api('GET', '/media?limit=200' + (kind ? '&kind=' + kind : ''));
      main.appendChild(h('p', { class: 'small text-secondary' },
        'الملفات المعروضة أو المعتمدة في صفحات حية. الوسم على كل ملف يوضح أين يُعرض، والملفات غير المرتبطة بأي صفحة تنتقل إلى تبويب الملفات اليتيمة.'));
      main.appendChild(h('div', { class: 'nx-row chips' }, [['', 'الكل'], ['image', 'صور'], ['video', 'فيديو'], ['document', 'مستندات']].map(([k, l]) =>
        h('a', { class: 'btn sm' + (k === kind ? ' primary' : ''), href: '#/media' + (k ? '?kind=' + k : '') }, l))));
      if (!list.items.length) main.appendChild(h('div', { class: 'card' }, h('div', { class: 'empty' }, icon('photo'), h('span', null, 'لا توجد ملفات معروضة بعد. ارفع أول صورة لصفحات الهبوط.'))));
      main.appendChild(h('div', { class: 'media-grid' }, list.items.map(m => h('div', { class: 'card raw media-card' },
        h('div', { class: 'media-thumb' }, m.kind === 'image'
          ? h('img', { src: m.url, alt: m.alt_ar || m.alt_en || '', loading: 'lazy',
              onerror: (e) => { e.target.replaceWith(h('span', { class: 'small' }, 'الملف غير موجود على R2، راجع تبويب اليتيمة')); } })
          : m.kind === 'video' ? h('video', { src: m.url, preload: 'metadata', muted: true, playsinline: true })
          : icon('file-text')),
        h('div', { class: 'media-meta' }, h('div', { class: 'media-alt' }, m.alt_ar || m.alt_en || h('span', { class: 'text-secondary' }, 'بدون نص بديل')),
          usageTags(m),
          h('div', { class: 'small text-secondary' }, [m.width ? `${m.width}×${m.height}` : null, fmtBytes(m.bytes), fmtDate(m.created_at)].filter(Boolean).join(' · ')),
          h('div', { class: 'nx-row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => copy(m.url) }, icon('copy'), 'نسخ الرابط'),
            h('a', { class: 'btn sm', href: m.url, target: '_blank', rel: 'noopener' }, icon('external-link'))))))));
    } else {
      // Orphans: why they exist + deletion policy, stated plainly.
      const box = h('div', { class: 'card' }, h('h2', null, 'الملفات اليتيمة في R2'),
        h('p', { class: 'small' },
          'لماذا توجد؟ أثناء تطوير صفحة تُرفع صور وفيديوهات تجريبية وتُعرض في المسودة لاعتمادك. إن استُبدلت أو حُذف قسمها أو نُشرت الصفحة دونها صارت يتيمة: لا ترتبط بأي صفحة أو محتوى حي. هذا التبويب يجمعها مع السجلات المحذوفة سابقًا والملفات المفقودة من R2، حتى يبقى التخزين نظيفًا ولا تتراكم تجارب غير معتمدة.'),
        h('p', { class: 'small' },
          'سياسة الحذف: لا تحتاج حذفها بنفسك. اليتيم يُحذف تلقائيًا بعد 30 يومًا من صيرورته يتيمًا، ويصلك تنبيه قبل الحذف بسبعة أيام. يمكنك حذف أي ملف فورًا من هنا، أو الاحتفاظ به فيُستثنى من الحذف التلقائي. الملف المعروض في أي صفحة حية لا يُحذف أبدًا، والحديث محمي بفترة سماح 24 ساعة، وكل حذف مسجل في التدقيق.'));
      const body = h('div', null, h('p', { class: 'small muted' }, 'جارٍ الفحص…'));
      box.appendChild(body); main.appendChild(box);
      api('GET', '/media/orphans').then(rep => {
        clear(body);
        if (!rep.storage_ready) body.appendChild(h('p', { class: 'small' }, 'التخزين غير مهيأ، فلا يمكن فحص ملفات R2 غير المسجلة أو المفقودة.'));
        if (!rep.orphans.length) { body.appendChild(h('p', { class: 'small' }, 'لا ملفات يتيمة. R2 نظيف.')); return; }
        const checks = rep.orphans.map(o => {
          const c = h('input', { type: 'checkbox', disabled: !o.deletable ? true : null });
          return { o, c };
        });
        const stateOf = (o) => o.deleted ? 'محذوف سابقًا، سجل فقط'
          : o.missing ? (o.referenced ? 'مفقود من R2 لكنه مرتبط بصفحة، يحتاج إصلاحًا' : 'مفقود من R2')
          : o.retained_at ? 'محتفظ به، مستثنى من الحذف التلقائي'
          : o.auto_delete_at ? `حذف تلقائي بعد ${o.days_left} يوم`
          : o.registered ? 'مسجل' : 'غير مسجل';
        body.appendChild(h('p', { class: 'small' }, `${rep.orphans.length} ملفًا يتيمًا (${fmtBytes(rep.total_bytes)})، منها ${rep.deletable} قابلة للحذف الآن.`));
        body.appendChild(h('div', null, checks.map(({ o, c }) => h('label', { class: 'nx-row small media-orphan-row' }, c,
          h('span', { class: 'mono ltr' }, o.url.split('/').slice(-2).join('/')),
          h('span', { class: 'media-tag ' + (o.deleted || o.missing ? 'media-tag-missing' : 'media-tag-none') }, stateOf(o)),
          o.usages && o.usages.length ? usageTags(o) : null,
          h('span', { class: 'text-secondary' }, [fmtBytes(o.bytes), `${o.age_hours} ساعة`, o.deletable ? null : 'غير قابل للحذف الآن'].filter(Boolean).join(' · '))))));
        const selected = () => checks.filter(x => x.c.checked).map(x => x.o);
        body.appendChild(h('div', { class: 'nx-row' },
          h('button', { class: 'btn danger', type: 'button', onclick: async () => {
            const sel = selected();
            if (!sel.length) { toast('اختر ملفًا واحدًا على الأقل', true); return; }
            const reason = prompt('سبب الحذف (يُسجل في التدقيق):', 'تنظيف ملفات تجريبية غير معتمدة');
            if (!reason) return;
            if (!confirm(`حذف ${sel.length} ملفًا نهائيًا من R2؟ لا يمكن التراجع، والملفات المرتبطة بأي صفحة حية لن تُحذف.`)) return;
            const r = await act(() => api('POST', '/media/orphans/delete', { confirm: true, reason,
              ids: sel.filter(o => o.registered).map(o => o.id), keys: sel.filter(o => !o.registered).map(o => o.key) }), 'حُذفت الملفات اليتيمة');
            if (r) { toast(`حُذف ${r.deleted.length}، وتُخطي ${r.skipped.length}`); viewMedia(); }
          } }, icon('trash'), 'حذف المحدد الآن'),
          h('button', { class: 'btn', type: 'button', onclick: async () => {
            const sel = selected().filter(o => !o.deleted);
            if (!sel.length) { toast('اختر ملفًا يتيمًا واحدًا على الأقل للاحتفاظ به', true); return; }
            const r = await act(() => api('POST', '/media/orphans/keep', {
              ids: sel.filter(o => o.registered).map(o => o.id), keys: sel.filter(o => !o.registered).map(o => o.key) }), 'احتُفظ بالملفات المحددة');
            if (r) { toast(`احتُفظ بـ${r.kept.length} ملفًا، لن تُحذف تلقائيًا`); viewMedia(); }
          } }, icon('shield-check'), 'الاحتفاظ بالمحدد')));
      }).catch(e => { clear(body); body.appendChild(h('p', { class: 'small' }, 'تعذر فحص الملفات اليتيمة: ' + e.message)); });
    }
    function uploadDialog() {
      const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/avif,image/svg+xml,image/gif,video/mp4,video/webm,application/pdf', required: true });
      const altAr = h('input', { type: 'text', maxlength: 200, placeholder: 'وصف ما في الصورة لمن لا يراها' });
      const altEn = h('input', { type: 'text', class: 'ltr', maxlength: 200, placeholder: 'What the image shows' });
      const prev = h('div', { class: 'upload-prev' }, icon('photo'), h('span', null, 'اختر ملفاً (حتى 25 MB): JPG، PNG، WebP، AVIF، SVG، MP4، PDF'));
      const dims = {};
      file.addEventListener('change', () => {
        const f = file.files[0]; clear(prev); dims.width = dims.height = null;
        const info = h('div', { class: 'small text-secondary' });
        if (!f) return;
        if (f.type.startsWith('image/')) {
          const rd = new FileReader(); rd.onload = () => { const img = h('img', { src: rd.result, alt: '' }); img.onload = () => { dims.width = img.naturalWidth; dims.height = img.naturalHeight; info.textContent = `${f.name} · ${img.naturalWidth}×${img.naturalHeight} · ${Math.round(f.size / 1024)} KB`; }; prev.append(img, info); }; rd.readAsDataURL(f);
        } else prev.append(icon(f.type.startsWith('video') ? 'player-play' : 'file-text'), h('span', null, `${f.name} · ${Math.round(f.size / 1024)} KB`));
      });
      dialog('رفع ملف إلى التخزين (R2)', [prev, fld('الملف', file, null, true), h('div', { class: 'nx-grid2' }, fld('النص البديل (عربي)', altAr, 'إلزامي للصور: يقرؤه قارئ الشاشة ومحركات البحث'), fld('النص البديل (English)', altEn))],
        async () => {
          const f = file.files[0]; if (!f) throw new Error('اختر ملفاً');
          const q = new URLSearchParams({ filename: f.name, alt_ar: altAr.value, alt_en: altEn.value }); if (dims.width) { q.set('width', dims.width); q.set('height', dims.height); }
          const r = await fetch('/api/hub/media/upload?' + q, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
          const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
          if (!r.ok || j.ok === false) throw new ApiError(j, r.status);
          toast('رُفع الملف'); copy(j.url); viewMedia(); return j;
        }, 'رفع');
    }
    function mediaDialog() {
      const st = { kind: 'image' };
      const S4 = { type: 'object', required: ['url', 'kind'], properties: { url: { type: 'string', format: 'media', maxLength: 500 }, kind: { type: 'string', enum: ['image', 'video', 'document'] },
        alt_ar: { type: 'string', maxLength: 200 }, alt_en: { type: 'string', maxLength: 200 }, width: { type: 'integer', minimum: 1 }, height: { type: 'integer', minimum: 1 } } };
      dialog('تسجيل ملف موجود على التخزين (R2)', field(S4, 'media', () => st, (v) => { Object.keys(st).forEach(k => delete st[k]); Object.assign(st, v || {}); }),
        async () => { const r = await api('POST', '/media', st); toast('سُجّل الملف'); viewMedia(); return r; });
    }
  }

  // ---------- users ----------
  async function viewUsers() {
    dirtyCheck = null;
    const [list, roles] = await Promise.all([api('GET', '/users'), cached('roles', '/roles')]);
    const main = shell('المستخدمون والأدوار', [h('button', { class: 'btn primary', type: 'button', onclick: () => userDialog() }, icon('plus'), 'مستخدم جديد')]);
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['المستخدم', 'الأدوار', 'الحالة', 'أُنشئ', ''].map(t => h('th', null, t)))),
      h('tbody', null, list.items.map(u => h('tr', null, h('td', null, u.full_name, h('div', { class: 'mono' }, u.email), u.is_system ? h('span', { class: 'badge' }, 'حساب نظام') : null),
        h('td', null, u.roles.map(r => h('span', { class: 'badge' }, r)).reduce((a, b) => (a.length ? [...a, ' ', b] : [b]), [])),
        h('td', null, badge(u.status), ' ', u.mfa_enabled ? h('span', { class: 'badge bg-green-lt', title: 'التحقق بخطوتين مفعّل' }, icon('shield-check'), '2FA') : (u.is_system ? null : h('span', { class: 'badge bg-yellow-lt', title: 'التحقق بخطوتين غير مفعّل' }, 'بدون 2FA')),
          u.locked_until && new Date(u.locked_until) > new Date() ? h('span', { class: 'badge bg-red-lt' }, icon('lock'), 'مقفل مؤقتاً') : null),
        h('td', { class: 'small' }, fmtDate(u.created_at)),
        h('td', null, h('div', { class: 'nx-row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => userDialog(u) }, 'تعديل'),
          u.locked_until && new Date(u.locked_until) > new Date() ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await act(() => api('POST', `/users/${u.id}/unlock`), 'فُتح الحساب')) viewUsers(); } }, 'فتح القفل') : null,
          u.mfa_enabled && String(u.id) !== String(S.me.id) ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (confirm(`إعادة ضبط التحقق بخطوتين لـ ${u.email}؟ سيُطلب منه تفعيله من جديد وتنتهي جلساته.`) && await act(() => api('POST', `/users/${u.id}/reset-2fa`), 'أُعيد الضبط')) viewUsers(); } }, 'إعادة ضبط 2FA') : null)))))));
    main.appendChild(h('h2', null, 'الأدوار وصلاحياتها'));
    main.appendChild(h('table', null, h('tbody', null, roles.items.map(r => h('tr', null, h('td', null, h('strong', null, r.name), h('div', { class: 'mono' }, r.key)), h('td', { class: 'small' }, (r.permissions || []).join('، ')))))));
    function userDialog(u) {
      const name = h('input', { type: 'text', required: true, value: u ? u.full_name : '' });
      const email = h('input', { type: 'email', class: 'ltr', required: !u, value: u ? u.email : '', readonly: u ? true : null });
      const pw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, required: !u, placeholder: u ? 'اتركها فارغة بدون تغيير' : '' });
      const status = h('select', null, ['active', 'suspended', 'closed'].map(s => h('option', { value: s }, T.status[s])));
      if (u) status.value = ['active', 'suspended', 'closed'].includes(u.status) ? u.status : 'active';
      const checks = roles.items.map(r => { const cb = h('input', { type: 'checkbox', value: r.key, checked: u ? u.roles.includes(r.key) : false }); return [cb, h('label', { class: 'check' }, cb, h('span', null, `${r.name} (${r.key})`))]; });
      dialog(u ? 'تعديل مستخدم' : 'مستخدم جديد', [h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'البريد'), email),
        h('label', { class: 'f' }, h('span', null, 'كلمة المرور (10 أحرف على الأقل، ليست شائعة)'), pw), u ? h('label', { class: 'f' }, h('span', null, 'الحالة'), status) : null,
        h('fieldset', null, h('legend', null, 'الأدوار'), checks.map(c => c[1]))],
      async () => {
        const rolesSel = checks.filter(c => c[0].checked).map(c => c[0].value);
        const r = u ? await api('PATCH', `/users/${u.id}`, { full_name: name.value, status: status.value, roles: rolesSel, ...(pw.value ? { password: pw.value } : {}) })
          : await api('POST', '/users', { full_name: name.value, email: email.value, password: pw.value, roles: rolesSel });
        toast('حُفظ'); viewUsers(); return r;
      });
    }
  }

  // ---------- tokens ----------
  async function viewTokens() {
    dirtyCheck = null;
    const [list, usersList, roles] = await Promise.all([api('GET', '/api-tokens'), api('GET', '/users'), cached('roles', '/roles')]);
    const main = shell('مفاتيح MCP والـ API', [h('button', { class: 'btn primary', type: 'button', onclick: tokenDialog }, icon('plus'), 'مفتاح جديد')]);
    main.appendChild(h('p', { class: 'small muted' }, 'صلاحيات المفتاح = صلاحيات المستخدم المرتبط به مقيّدة بالنطاقات المختارة. وكيل الذكاء الاصطناعي لا يملك النشر أو أي صلاحية مالية إلا إذا أُضيفت صراحة.'));
    const out = h('div'); main.appendChild(out);
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['الاسم', 'المستخدم', 'النطاقات', 'آخر استخدام', 'الحالة', ''].map(t => h('th', null, t)))),
      h('tbody', null, list.items.map(t => h('tr', null, h('td', null, t.name), h('td', { class: 'mono' }, t.user_email), h('td', { class: 'small' }, t.scopes.length ? t.scopes.join('، ') : 'كل صلاحيات المستخدم'),
        h('td', { class: 'small' }, fmtDate(t.last_used_at)), h('td', null, t.revoked_at ? badge('retired') : t.expires_at && new Date(t.expires_at) < new Date() ? badge('expired') : badge('active')),
        h('td', null, !t.revoked_at ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (confirm(`إلغاء المفتاح ${t.name}؟ أي عميل يستخدمه سيتوقف.`) && await act(() => api('POST', `/tokens/${t.id}/revoke`), 'أُلغي', out)) viewTokens(); } }, 'إلغاء') : null))))));
    function tokenDialog() {
      const userSel = h('select', null, usersList.items.filter(u => u.status === 'active').map(u => h('option', { value: u.id }, `${u.full_name} — ${u.email}`)));
      const name = h('input', { type: 'text', required: true, placeholder: 'مثال: مساعد التسويق' });
      const exp = h('input', { type: 'datetime-local' });
      const perms = [...new Set(roles.items.flatMap(r => r.permissions || []))].sort();
      const checks = perms.map(p => { const cb = h('input', { type: 'checkbox', value: p }); return [cb, h('label', { class: 'check' }, cb, h('span', { class: 'mono' }, p))]; });
      dialog('مفتاح جديد', [h('label', { class: 'f' }, h('span', null, 'المستخدم'), userSel), h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'ينتهي في (اختياري)'), exp),
        h('fieldset', null, h('legend', null, 'النطاقات (فارغ = كل صلاحيات المستخدم)'), checks.map(c => c[1]))],
      async () => {
        const r = await api('POST', '/tokens', { user_id: Number(userSel.value), name: name.value, scopes: checks.filter(c => c[0].checked).map(c => c[0].value), expires_at: exp.value ? new Date(exp.value).toISOString() : null });
        await viewTokens();
        const shown = h('input', { type: 'text', class: 'ltr', readonly: true, value: r.token });
        dialog('انسخ المفتاح الآن', [h('p', null, 'لن يظهر المفتاح مرة أخرى. انسخ أحد الآتي:'), h('p', { class: 'small' }, h('b', null, 'رابط الموصل الكامل (جاهز بالمفتاح):')), copyRow(`${S.mcpUrl}/${r.token}`),
          h('p', { class: 'small' }, h('b', null, 'المفتاح وحده:')), shown], async () => true, 'تم');
        shown.select();
        return r;
      });
    }
  }

  // ---------- tracking ----------
  function statsBlock(st) {
    const ev = Object.fromEntries(st.events.map(e => [e.type, e.n]));
    const aff = Object.fromEntries(st.affiliate_touches.map(e => [e.outcome, e.n]));
    return h('div', null,
      h('div', { class: 'grid' }, [['زيارات (آخر ' + st.days + ' يوم)', st.visits], ['زوار فريدون', st.visitors], ['مشاهدات الصفحة', ev.page_view || 0], ['نقرات الأزرار', ev.cta_click || 0],
        ['نقرات الروابط المختصرة', ev.short_link_click || 0], ['إحالات مسوقين جديدة', aff.attributed || 0], ['زيارات آلية مستبعدة', st.bot_visits]].map(([k, v]) =>
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, k), h('div', { class: 'stat' }, v)))),
      st.sources.length ? h('div', { class: 'card' }, h('h3', null, 'المصادر'), h('table', null, h('tbody', null, st.sources.map(x => h('tr', null, h('td', null, x.source), h('td', null, x.visits)))))) : null,
      st.affiliate_touches.length ? h('div', { class: 'card' }, h('h3', null, 'لمسات المسوقين'), h('p', { class: 'small muted' }, 'attributed = إحالة جديدة · repeat = نفس المسوق (لا تمدد المدة) · kept_existing = مسوق آخر خلال المدة · invalid / bot / suspicious / opted_out = لا تُحتسب'),
        h('table', null, h('tbody', null, st.affiliate_touches.map(x => h('tr', null, h('td', { class: 'mono' }, x.outcome), h('td', null, x.n)))))) : null);
  }
  function linksTable(items) {
    return h('table', null, h('thead', null, h('tr', null, ['الرابط', 'الرابط المختصر', 'الوجهة', 'القناة / المسوق', 'نقرات', 'الحالة'].map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(l => h('tr', null, h('td', null, h('a', { href: `#/links/${l.id}` }, l.name)),
        h('td', null, h('span', { class: 'mono' }, l.short_url), ' ', h('button', { class: 'btn sm', type: 'button', onclick: () => copy(l.short_url) }, icon('copy'), 'نسخ')),
        h('td', { class: 'mono' }, l.destination), h('td', { class: 'small' }, l.channel || '—', l.affiliate_code ? h('div', { class: 'mono' }, l.affiliate_code) : null),
        h('td', null, `${l.human_clicks}`, h('div', { class: 'small muted' }, `${l.clicks - l.human_clicks} مستبعدة`)), h('td', null, badge(l.status === 'active' ? 'active' : l.status === 'paused' ? 'suspended' : 'archived'))))
        : h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'لا توجد روابط.'))));
  }
  async function copy(text) { try { await navigator.clipboard.writeText(text); toast('نُسخ'); } catch (_) { toast(text); } }
  // Channels → standard UTM source/medium (GA4 default channel grouping friendly).
  const CHANNELS = [
    ['linkedin', 'لينكدإن', 'linkedin', 'social'], ['x', 'إكس (تويتر)', 'x', 'social'], ['instagram', 'إنستقرام', 'instagram', 'social'],
    ['snapchat', 'سناب شات', 'snapchat', 'social'], ['tiktok', 'تيك توك', 'tiktok', 'social'], ['facebook', 'فيسبوك', 'facebook', 'social'],
    ['youtube', 'يوتيوب', 'youtube', 'video'], ['whatsapp', 'واتساب', 'whatsapp', 'messaging'], ['email', 'البريد / النشرة', 'newsletter', 'email'],
    ['sms', 'رسائل SMS', 'sms', 'sms'], ['google_ads', 'إعلانات Google', 'google', 'cpc'], ['meta_ads', 'إعلانات Meta (فيسبوك وإنستقرام)', 'meta', 'paid_social'],
    ['snapchat_ads', 'إعلانات سناب شات', 'snapchat', 'paid_social'], ['tiktok_ads', 'إعلانات تيك توك', 'tiktok', 'paid_social'], ['x_ads', 'إعلانات إكس', 'x', 'paid_social'],
    ['linkedin_ads', 'إعلانات لينكدإن', 'linkedin', 'paid_social'], ['affiliate', 'مسوق بالعمولة', 'affiliate', 'referral'], ['partner', 'شريك / موقع آخر', 'partner', 'referral'],
    ['qr', 'رمز QR / مطبوعات', 'qr', 'offline'], ['event', 'فعالية / معرض', 'event', 'offline'], ['other', 'أخرى', '', ''],
  ];
  const slugify = (v) => String(v || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
  // Secret field (owner 6.52), like the big platforms: a saved key shows as a filled, masked value;
  // the eye reveals it after the user confirms their password (audited, never cached in the page),
  // "تغيير" opens an empty field to type a new one (its own eye shows what you type). The wrapper's
  // .value is '' unless a new value was typed, so forms keep "empty = unchanged".
  function secretInput(meta, id, ph, revealFn) {
    const set = meta && meta.set;
    const inp = h('input', { type: 'password', class: 'ltr', autocomplete: 'off', spellcheck: 'false', placeholder: ph || '' });
    const shown = h('input', { type: 'text', class: 'ltr mono sec-shown', readonly: true, value: set ? `••••••••••••••••${meta.last4 || ''}` : '', 'aria-label': 'القيمة المحفوظة' });
    const wrap = h('div', { class: 'sec-field' + (set ? ' is-set' : ' is-new') });
    Object.defineProperty(wrap, 'value', { get: () => (wrap.classList.contains('is-new') ? inp.value.trim() : ''), configurable: true });
    let timer = null;
    const hide = () => { clearTimeout(timer); shown.value = `••••••••••••••••${meta.last4 || ''}`; eyeBtn.replaceChildren(icon('eye')); eyeBtn.title = 'إظهار'; shown.type = 'text'; wrap.classList.remove('revealed'); };
    const eyeBtn = h('button', { type: 'button', class: 'btn sm sec-btn', title: 'إظهار', 'aria-label': 'إظهار المفتاح', onclick: async (e) => {
      e.preventDefault();
      if (wrap.classList.contains('revealed')) return hide();
      const pw = await askPassword(); if (!pw) return;
      const r = await act(() => revealFn ? revealFn(pw) : api('POST', '/settings/secrets/reveal', { id, password: pw }));
      if (!r) return;
      shown.value = r.value; wrap.classList.add('revealed'); eyeBtn.replaceChildren(icon('eye-off')); eyeBtn.title = 'إخفاء';
      timer = setTimeout(hide, 60000);
    } }, icon('eye'));
    const copyBtn = h('button', { type: 'button', class: 'btn sm sec-btn sec-copy', title: 'نسخ', onclick: async (e) => { e.preventDefault(); try { await navigator.clipboard.writeText(shown.value); toast('نُسخ'); } catch (_) { shown.select(); } } }, icon('copy'));
    const typeEye = h('button', { type: 'button', class: 'btn sm sec-btn', title: 'إظهار ما تكتب', onclick: (e) => { e.preventDefault(); inp.type = inp.type === 'password' ? 'text' : 'password'; typeEye.replaceChildren(icon(inp.type === 'password' ? 'eye' : 'eye-off')); } }, icon('eye'));
    const changeBtn = h('button', { type: 'button', class: 'btn sm', onclick: (e) => { e.preventDefault(); hide(); wrap.classList.remove('is-set'); wrap.classList.add('is-new'); inp.focus(); } }, icon('pencil'), 'تغيير');
    const cancelBtn = h('button', { type: 'button', class: 'btn sm', onclick: (e) => { e.preventDefault(); inp.value = ''; wrap.classList.remove('is-new'); wrap.classList.add('is-set'); } }, 'إلغاء');
    wrap.append(
      set ? h('div', { class: 'sec-row sec-saved' }, h('span', { class: 'sec-badge' }, icon('lock'), ' محفوظ'), shown, eyeBtn, copyBtn, changeBtn) : '',
      h('div', { class: 'sec-row sec-edit' }, inp, typeEye, set ? cancelBtn : null));
    return wrap;
  }
  function askPassword() {
    return new Promise((resolve) => {
      const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
      let done = false;
      const dlg = dialog('تأكيد كلمة المرور', [h('p', { class: 'small muted' }, 'لإظهار مفتاح محفوظ أكّد كلمة مرور حسابك. يُسجَّل الإظهار في سجل التدقيق، ويُخفى المفتاح تلقائياً بعد دقيقة.'), fld('كلمة المرور', pw)],
        async () => { done = true; resolve(pw.value); return true; }, 'إظهار');
      const end = () => { if (!done) resolve(null); };
      if (dlg && dlg.addEventListener) dlg.addEventListener('close', end); else setTimeout(() => {}, 0);
      setTimeout(() => pw.focus(), 50);
    });
  }
  function fld(label, input, hint, req) { return h('label', { class: 'f' }, h('span', null, label, req ? h('b', { class: 'req', 'aria-hidden': 'true' }, ' *') : null), input, hint ? h('small', null, hint) : null); }
  // Destination picker (owner 6.57): choose a section (landing pages, home, services, solutions,
  // sectors, work, contact, legal, other public pages), then one of its pages, in Arabic or English;
  // or type any other nx.sa path. .value() is { page } for a landing page (keeps per-page stats) or
  // { destination } for any other path; .path() is the URL path for the preview.
  function destPicker(dest, pre = {}, onChange = () => {}) {
    const groups = dest.groups || [];
    const CUSTOM = '_custom';
    const preLang = /^\/(affiliate\/)?en\//.test(pre.path || '') ? 'en' : 'ar';
    const langOk = (p, l) => p.lang === l;
    const section = h('select', { required: true, 'aria-label': 'القسم' });
    const lang = h('select', { 'aria-label': 'لغة الصفحة' }, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
    const page = h('select', { required: true, 'aria-label': 'الصفحة' });
    const custom = h('input', { type: 'text', class: 'ltr', maxlength: 500, placeholder: '/ar/contact/', pattern: '/[^\\s]*', autocomplete: 'off', spellcheck: 'false' });
    const count = h('span');
    const fillSections = () => {
      const l = lang.value;
      const keep = section.value;
      section.replaceChildren(h('option', { value: '' }, 'اختر القسم…'),
        ...groups.map(g => { const n = g.pages.filter(p => langOk(p, l)).length; return h('option', { value: g.key, disabled: !n }, `${g.name} (${n})`); }),
        h('option', { value: CUSTOM }, 'رابط مخصص (مسار آخر في nx.sa)'));
      if (keep) section.value = keep;
    };
    const fillPages = () => {
      const g = groups.find(x => x.key === section.value);
      const list = g ? g.pages.filter(p => langOk(p, lang.value)) : [];
      const keep = page.value;
      page.replaceChildren(h('option', { value: '' }, g ? (list.length ? 'اختر الصفحة…' : 'لا توجد صفحات بهذه اللغة') : 'اختر القسم أولاً'),
        ...list.map(p => h('option', { value: p.path, title: p.path }, p.name)));
      page.disabled = !g || !list.length;
      if (keep && list.some(p => p.path === keep)) page.value = keep;
      hint();
    };
    // under the page: its path once chosen, else how many pages the section has
    const hint = () => {
      const g = groups.find(x => x.key === section.value);
      const n = g ? g.pages.filter(p => langOk(p, lang.value)).length : 0;
      count.textContent = page.value ? `nx.sa${page.value}` : (g ? (g.key === 'landing' ? 'صفحات /landing المنشورة فقط' : `${n} صفحة في هذا القسم`) : '');
      count.className = page.value ? 'ltr mono' : '';
    };
    const isCustom = () => section.value === CUSTOM;
    const pageRow = fld('الصفحة', page, count, true);
    const customRow = fld('المسار', custom, 'مسار داخل nx.sa يبدأ بـ / (لا روابط خارجية)', true);
    const sync = () => { pageRow.hidden = isCustom(); customRow.hidden = !isCustom(); page.required = !isCustom(); custom.required = isCustom(); };
    section.addEventListener('change', () => { page.value = ''; fillPages(); sync(); onChange(); });
    lang.addEventListener('change', () => { fillSections(); fillPages(); onChange(); });
    page.addEventListener('change', () => { hint(); onChange(); }); custom.addEventListener('input', onChange);
    // preselect: a landing slug, or an existing path
    const prePath = pre.page ? `/landing/${pre.page}/` : pre.path;
    const found = prePath && groups.find(g => g.pages.some(p => p.path === prePath));
    if (found) { const pg = found.pages.find(p => p.path === prePath); lang.value = pg.lang === 'en' ? 'en' : 'ar'; } else lang.value = preLang;
    fillSections();
    if (found) section.value = found.key; else if (prePath) { section.value = CUSTOM; custom.value = prePath; }
    fillPages(); if (found) page.value = prePath; hint(); sync();
    const selected = () => { const g = groups.find(x => x.key === section.value); return g && g.pages.find(p => p.path === page.value); };
    return {
      el: h('div', null, h('div', { class: 'dest-top' }, fld('القسم', section, null, true), fld('اللغة', lang)), pageRow, customRow),
      path: () => (isCustom() ? custom.value.trim() : page.value),
      value: () => { if (isCustom()) return { destination: custom.value.trim() }; const p = selected(); return p && p.page ? { page: p.page } : { destination: page.value }; },
      // default utm_campaign from the page: landing slug, else the path without the language
      campaignKey: () => { const p = selected(); if (p && p.page) return slugify(p.page); const v = isCustom() ? custom.value : page.value; return slugify(String(v || '').replace(/^\/(ar|en)\//, '/').replace(/^\/affiliate\/en\//, '/affiliate/')) || (v === '/' || v === '/ar/' || v === '/en/' ? 'home' : ''); },
      focus: () => section.focus(),
    };
  }
  async function linkDialog(pre = {}, onDone) {
    const [cfg, dests, affs] = await Promise.all([cached('trackingConfig', '/tracking/config'), api('GET', '/tracking/destinations'),
      can('affiliates.read') ? api('GET', '/affiliates?status=active').catch(() => ({ items: [] })) : Promise.resolve({ items: [] })]);
    const name = h('input', { type: 'text', required: true, maxlength: 160, placeholder: 'مثال: منشور لينكدإن - إطلاق نظام الشحن', autocomplete: 'off' });
    let refresh = () => {};
    const dp = destPicker(dests, { page: pre.page, path: pre.destination }, () => refresh());
    const channel = h('select', { required: true }, h('option', { value: '' }, 'اختر القناة…'), CHANNELS.map(([k, l]) => h('option', { value: k }, l)));
    const campaign = h('input', { type: 'text', class: 'ltr', maxlength: 100, pattern: '[a-z0-9_\\-]+', placeholder: 'shipping_launch_2026' });
    const aff = h('select', null, h('option', { value: '' }, 'بدون مسوق'), affs.items.filter(a => a.code).map(a => h('option', { value: a.code }, `${a.display_name} — ${a.code}`)));
    const exp = h('input', { type: 'date' });
    const src = h('input', { type: 'text', class: 'ltr', maxlength: 100 }); const med = h('input', { type: 'text', class: 'ltr', maxlength: 100 });
    const content = h('input', { type: 'text', class: 'ltr', maxlength: 100, placeholder: 'post_1, banner_a…' }); const term = h('input', { type: 'text', class: 'ltr', maxlength: 100 });
    const custom = cfg.parameters.filter(x => x.active).map(x => [x.key, h('input', { type: 'text', class: 'ltr', maxlength: 200 }), x.description]);
    const preview = h('div', { class: 'mono small preview', dir: 'ltr' });
    let campaignTouched = false; let srcTouched = false;
    if (pre.affiliate_code) aff.value = pre.affiliate_code;
    const params = () => {
      const o = {}; const set = (k, v) => { v = String(v || '').trim(); if (v) o[k] = v; };
      set('utm_source', src.value); set('utm_medium', med.value); set('utm_campaign', campaign.value); set('utm_content', content.value); set('utm_term', term.value);
      for (const [k, el] of custom) set(k, el.value);
      return o;
    };
    refresh = () => {
      const ch = CHANNELS.find(c => c[0] === channel.value);
      if (ch && !srcTouched) { src.value = ch[2]; med.value = ch[3]; }
      if (!campaignTouched) campaign.value = dp.campaignKey();
      const q = new URLSearchParams(params()); if (aff.value) q.set('ref', aff.value);
      const path = dp.path();
      preview.textContent = /^\/(?![\/\\])/.test(path) ? `${location.origin}${path}${q.toString() ? '?' + q : ''}` : '—';
    };
    channel.addEventListener('change', () => { srcTouched = false; refresh(); }); aff.addEventListener('change', refresh);
    campaign.addEventListener('input', () => { campaignTouched = true; refresh(); });
    for (const el of [src, med]) el.addEventListener('input', () => { srcTouched = true; refresh(); });
    for (const el of [content, term, ...custom.map(c => c[1])]) el.addEventListener('input', refresh);
    if (pre.channel) channel.value = pre.channel;
    refresh();
    const adv = h('details', { class: 'adv' }, h('summary', null, 'إعدادات متقدمة (UTM ومعاملات مخصصة)'),
      h('div', { class: 'grid2' }, fld('المصدر utm_source', src, 'يُعبأ تلقائياً من القناة'), fld('الوسيط utm_medium', med, 'يُعبأ تلقائياً من القناة'),
        fld('المحتوى utm_content', content, 'لتمييز منشورين أو إعلانين على نفس القناة'), fld('الكلمة utm_term', term, 'للإعلانات البحثية'),
        custom.map(([k, el, d]) => fld(k, el, d))));
    dialog('رابط تتبع جديد', [
      h('p', { class: 'small muted' }, 'ينشئ رابطاً مختصراً على nx.sa/go/… يوجّه لأي صفحة في الموقع (صفحة هبوط، قطاع، حل، خدمة…) مع معاملات التتبع. النقرات الآلية والمشبوهة لا تُحتسب.'),
      fld('اسم الرابط', name, 'اسم داخلي يساعدك تعرف الرابط في التقارير', true),
      h('fieldset', { class: 'dest-pick' }, h('legend', null, 'وجهة الرابط'), dp.el),
      h('div', { class: 'grid2' }, fld('القناة', channel, 'أين ستنشر الرابط', true), fld('اسم الحملة utm_campaign', campaign, 'بالإنجليزية الصغيرة وشرطة سفلية')),
      h('div', { class: 'grid2' }, fld('المسوق (اختياري)', aff, 'يُضاف كوده للرابط، ولا يتغير بعد الإنشاء'), fld('ينتهي في (اختياري)', exp, 'بعده يُحوَّل الزائر للصفحة بدون تتبع الحملة')),
      adv, h('div', { class: 'f' }, h('span', null, 'الرابط النهائي'), preview)],
    async () => {
      const ch = CHANNELS.find(c => c[0] === channel.value);
      const r = await api('POST', '/tracking/links', { name: name.value.trim(), ...dp.value(), channel: ch ? ch[0] : null, affiliate_code: aff.value || null,
        expires_at: exp.value ? new Date(exp.value + 'T23:59:59').toISOString() : null, params: params() });
      toast('أُنشئ الرابط: ' + r.short_url); if (onDone) onDone(r); else route(); return r;
    }, 'إنشاء الرابط');
    name.focus();
  }
  async function viewLinks() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/tracking/links?' + qs);
    const main = shell('روابط التتبع والروابط المختصرة', can('tracking.write') ? [h('button', { class: 'btn primary', type: 'button', onclick: () => linkDialog() }, icon('plus'), 'رابط جديد')] : null);
    main.appendChild(h('p', { class: 'small muted' }, 'كل رابط مختصر على nx.sa/go/… يوجّه لمسار داخل الموقع فقط، ويحافظ على معاملات UTM وكود المسوق. النقرات الآلية والمشبوهة لا تُحتسب.'));
    main.appendChild(linksTable(list.items));
    // open once: drop ?new so re-rendering the list after creating a link does not reopen the dialog
    if (qs.get('new') && can('tracking.write')) { history.replaceState(null, '', '#/links'); linkDialog(); }
  }
  async function viewLink(id) {
    dirtyCheck = null;
    const [l, st] = await Promise.all([api('GET', `/tracking/links/${id}`), api('GET', `/tracking/stats?link=${id}&days=90`)]);
    const out = h('div');
    const setStatus = async (status) => { if (await act(() => api('PATCH', `/tracking/links/${id}`, { status }), 'حُدّث', out)) viewLink(id); };
    const main = shell(l.name, can('tracking.write') ? [
      l.status !== 'active' ? h('button', { class: 'btn', type: 'button', onclick: () => setStatus('active') }, 'تفعيل') : h('button', { class: 'btn', type: 'button', onclick: () => setStatus('paused') }, 'إيقاف مؤقت'),
      l.status !== 'archived' ? h('button', { class: 'btn danger', type: 'button', onclick: () => confirm('أرشفة الرابط؟ سيرجع 404 لكن الإحصاءات تبقى.') && setStatus('archived') }, 'أرشفة') : null] : null);
    main.append(out, h('div', { class: 'card' }, h('div', null, 'الرابط المختصر: ', h('span', { class: 'mono' }, l.short_url), ' ', h('button', { class: 'btn sm', type: 'button', onclick: () => copy(l.short_url) }, icon('copy'), 'نسخ')),
      h('div', null, 'الوجهة: ', h('span', { class: 'mono' }, l.destination)), h('div', null, 'الحالة: ', badge(l.status === 'active' ? 'active' : l.status === 'paused' ? 'suspended' : 'archived')),
      l.affiliate_code ? h('div', null, 'المسوق: ', h('span', { class: 'mono' }, l.affiliate_code)) : null,
      Object.keys(l.params).length ? h('div', { class: 'mono small' }, new URLSearchParams(l.params).toString()) : null));
    if (can('tracking.write')) {
      const dests = await api('GET', '/tracking/destinations').catch(() => ({ groups: [] }));
      const dp = destPicker(dests, { path: l.destination });
      main.appendChild(h('div', { class: 'card dest-pick' }, h('h3', { class: 'card-title' }, 'تغيير الوجهة'), h('p', { class: 'small muted' }, 'يُحفظ سجل التغيير، وتبقى النقرات والإحصاءات السابقة محسوبة.'), dp.el,
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const path = dp.path(); if (!path) return toast('اختر الصفحة أولاً');
          if (path === l.destination) return toast('هذه هي الوجهة الحالية');
          if (await act(() => api('PATCH', `/tracking/links/${id}`, { destination: path }), 'حُدّثت الوجهة', out)) viewLink(id);
        } }, 'حفظ الوجهة'))));
    }
    main.appendChild(statsBlock(st));
    if (l.history.length) main.append(h('h2', null, 'سجل التغييرات'), h('table', null, h('tbody', null, l.history.map(x => h('tr', null, h('td', { class: 'small' }, fmtDate(x.changed_at)), h('td', { class: 'mono' }, x.changed_by),
      h('td', { class: 'mono small' }, `${x.before.destination} → ${x.after.destination}`, x.before.status !== x.after.status ? ` · ${x.before.status} → ${x.after.status}` : ''))))));
  }
  async function viewTracking() {
    dirtyCheck = null;
    S.cache.trackingConfig = null;
    const cfg = await cached('trackingConfig', '/tracking/config');
    const main = shell('إعدادات التتبع والإسناد');
    const cur = cfg.policies.find(p => p.is_current);
    const out = h('div');
    const days = h('input', { type: 'number', min: 1, max: 365, value: cur.window_days });
    const note = h('input', { type: 'text', placeholder: 'سبب التغيير (يُسجّل)' });
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'سياسة إسناد المسوقين'), out,
      h('p', null, `السياسة الحالية: الإصدار ${cur.version} · أول لمسة صحيحة (First Valid Touch) · ${cur.window_days} يوم.`),
      h('p', { class: 'small muted' }, 'تغيير المدة يُنشئ إصداراً جديداً يطبق على الإحالات الجديدة فقط. الإحالات القائمة تحتفظ بسياستها (لا أثر رجعي).'),
      can('settings.manage') ? h('div', { class: 'row' }, h('label', { class: 'f' }, h('span', null, 'مدة الإسناد بالأيام'), days), h('label', { class: 'f spacer' }, h('span', null, 'السبب'), note),
        h('button', { class: 'btn', type: 'button', onclick: async () => { if (Number(days.value) === cur.window_days) return toast('نفس المدة الحالية'); if (confirm(`إنشاء سياسة جديدة بمدة ${days.value} يوم للإحالات الجديدة؟`) && await act(() => api('POST', '/tracking/policy', { window_days: Number(days.value), note: note.value }), 'أُنشئت سياسة جديدة', out)) viewTracking(); } }, 'حفظ كإصدار جديد')) : null,
      h('table', null, h('thead', null, h('tr', null, ['الإصدار', 'المدة', 'بواسطة', 'التاريخ', 'ملاحظة'].map(t => h('th', null, t)))),
        h('tbody', null, cfg.policies.map(p => h('tr', null, h('td', null, p.version, p.is_current ? [' ', badge('active')] : null), h('td', null, p.window_days), h('td', { class: 'small' }, p.created_by), h('td', { class: 'small' }, fmtDate(p.created_at)), h('td', { class: 'small' }, p.note || '')))))));
    const st = clone(cfg.settings); const out2 = h('div');
    const S8 = { type: 'object', properties: { session_minutes: { type: 'integer', minimum: 5, maximum: 240, description: 'مدة عدم النشاط التي تنهي الزيارة' },
      suspicious_clicks_per_hour: { type: 'integer', minimum: 3, maximum: 1000, description: 'عدد نقرات نفس الكود من نفس الشبكة خلال ساعة قبل اعتبارها مشبوهة' },
      visitor_cookie_days: { type: 'integer', minimum: 30, maximum: 395, description: 'مدة ملف تعريف الزائر (first-party)' } } };
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'إعدادات التتبع'), out2, field(S8, 'settings', () => st, (v) => { Object.keys(st).forEach(k => delete st[k]); Object.assign(st, v || {}); }),
      can('settings.manage') ? h('button', { class: 'btn primary', type: 'button', onclick: () => act(() => api('PUT', '/tracking/settings', st), 'حُفظت', out2) }, 'حفظ') : null));
    const out3 = h('div');
    const key = h('input', { type: 'text', class: 'ltr', placeholder: 'مثال: ad_set' }); const desc = h('input', { type: 'text', placeholder: 'الوصف' });
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'معاملات تتبع مخصصة'), h('p', { class: 'small muted' }, `المعاملات القياسية مفعلة دائماً: ${[...cfg.standard_parameters.utm, ...cfg.standard_parameters.click_ids, 'ref'].join('، ')}. أي معامل آخر لا يُسجّل إلا إذا أضفته هنا.`), out3,
      h('table', null, h('tbody', null, cfg.parameters.map(p => h('tr', null, h('td', { class: 'mono' }, p.key), h('td', null, p.description || ''), h('td', null, p.active ? badge('active') : badge('retired')),
        h('td', null, p.active && can('tracking.write') ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (await act(() => api('POST', '/tracking/parameters', { action: 'deactivate', key: p.key }), 'أُوقف', out3)) viewTracking(); } }, 'إيقاف') : null))))),
      can('tracking.write') ? h('div', { class: 'row' }, key, desc, h('button', { class: 'btn', type: 'button', onclick: async () => { if (await act(() => api('POST', '/tracking/parameters', { action: 'upsert', key: key.value, description: desc.value }), 'أُضيف', out3)) viewTracking(); } }, 'إضافة')) : null));
    main.appendChild(h('div', { class: 'card small muted' }, 'الخصوصية: لا بصمة أجهزة. الزائر الذي يرفض التتبع (أو يرسل Global Privacy Control) لا يُعطى معرفاً ولا تُسجل له إحالة. حذف ملفات التعريف يجعله زائراً جديداً.'));
  }

  // ---------- settings ----------
  function copyRow(text) { return h('div', { class: 'copyrow' }, h('div', { class: 'mono' }, text), h('button', { class: 'btn sm', type: 'button', onclick: () => copy(text) }, icon('copy'), 'نسخ')); }
  async function viewSettings(key) {
    dirtyCheck = null;
    const items = settingsAllowed();
    if (!items.length) return shell('الإعدادات', null, h('p', { class: 'muted' }, 'لا تملك صلاحية أي قسم من الإعدادات.'));
    const sec = items.find(x => x[0] === key) || items[0];
    if (key === 'claude') { location.replace('#/ai'); return; }
    if (!key || sec[0] !== key) { location.replace(`#/settings/${sec[0]}`); return; }
    S.frame = sec[0];
    const inline = (fn) => async () => { const m = shell(sec[1]); await fn(m); };
    const fns = { general: inline(settingsGeneral), payments: inline(settingsPayments), leads: inline(settingsLeads), notifications: inline(settingsNotifications), email: inline(settingsEmail), storage: inline(settingsStorage), security: inline(settingsSecurity), 'landing-guide': inline(settingsGuide), knowledge: inline(settingsKnowledge), pricing: inline(settingsPricing),
      tokens: viewTokens, users: viewUsers, tracking: viewTracking, 'commission-rules': viewRules, integrations: viewIntegrations };
    await fns[sec[0]]();
  }
  // ---------------- Prices and packages (owner 6.71) ----------------
  // One record per priced service. The owner types the prices and they are live at once; Claude can only
  // propose a draft, shown here with "نشر المقترح" / "رفض". Pages show the live packages of the service
  // their pricing section names.
  const PR_ACT = { seed: 'الإعداد الأول', publish: 'نُشر', propose: 'مقترح', discard: 'رُفض المقترح', archive: 'أُرشف', activate: 'أُعيد تفعيله' };
  const groupPrice = (v) => { const d = String(v || '').replace(/[^0-9.]/g, ''); if (!d) return ''; const [a, b] = d.split('.'); return Number(a).toLocaleString('en-US') + (b ? '.' + b : ''); };
  function prPlanView(pl) {
    const price = pl.custom ? h('b', { class: 'pr-price' }, 'حسب النطاق')
      : h('b', { class: 'pr-price' }, pl.from ? h('small', null, 'يبدأ من ') : null, h('bdi', { class: 'ltr' }, pl.price), ' ', icon('riyal', 'pr-sar'), pl.period ? h('small', null, ' / ' + pl.period) : null);
    return h('div', { class: 'pr-plan' + (pl.highlight ? ' hi' : '') },
      pl.highlight ? h('span', { class: 'kb-tag approved pr-star' }, 'الموصى بها') : null,
      h('div', { class: 'pr-plan-n' }, pl.name), price,
      (pl.features || []).length ? h('ul', { class: 'pr-feats small' }, pl.features.slice(0, 5).map(f => h('li', { dir: 'auto' }, f)), pl.features.length > 5 ? h('li', { class: 'muted' }, `+ ${num(pl.features.length - 5)} ميزة أخرى`) : null) : null);
  }
  async function settingsPricing(main) {
    const list = await api('GET', '/pricing?status=all');
    const items = list.items || [];
    const canW = can('pricing.write'); const canP = can('pricing.publish');
    const out = h('div'); main.appendChild(out);
    main.appendChild(h('div', { class: 'card gd-status' },
      h('div', { class: 'gd-status-top' }, h('div', null, h('div', { class: 'small muted' }, 'الأسعار والباقات'), h('div', { class: 'gd-ver' }, `${num(items.length)} خدمة مسعّرة`),
        h('div', { class: 'small muted' }, 'لكل خدمة باقاتها، وأي صفحة فيها قسم أسعار تعرض باقات خدمتها من هنا.'))),
      h('p', null, canP ? 'اكتب السعر واحفظ، ويتحدث في كل الصفحات اللي تعرض هذي الخدمة مباشرة. ' : 'تعديلاتك تُحفظ كمقترح بانتظار من يملك صلاحية النشر. ',
        'المساعد لا ينشر الأسعار: يقترحها فقط، وتظهر هنا بانتظار نشرك أو رفضك. الأسعار غير شاملة ضريبة القيمة المضافة ما لم تذكر غير ذلك في الملاحظة.'),
      canW ? h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'button', onclick: () => prEdit(null) }, icon('plus'), 'خدمة جديدة')) : null));
    const call = async (fn, msg) => { if (await act(fn, msg, out)) route(); };
    for (const svc of items) {
      const v = svc.live || svc.draft || { plans: [] };
      const pages = svc.pages || [];
      main.appendChild(h('section', { class: 'card gd-sec pr-svc' + (svc.status === 'archived' ? ' off' : '') },
        h('div', { class: 'gd-sec-head' }, h('div', { class: 'kb-sec-t' }, h('h2', null, v.name || svc.key), h('p', { class: 'small muted' }, h('span', { class: 'mono ltr' }, svc.key),
          svc.published_at ? [' · آخر نشر ', h('bdi', null, fmtDate(svc.published_at)), svc.published_by ? [' بواسطة ', h('bdi', null, svc.published_by)] : null] : ' · لم تُنشر بعد')),
          h('div', { class: 'kb-sec-c small' }, svc.status === 'archived' ? h('span', { class: 'kb-tag retired' }, 'مؤرشفة') : svc.live ? h('span', { class: 'kb-tag approved' }, 'منشورة') : null,
            svc.draft ? h('span', { class: 'kb-tag needs_confirmation' }, 'مقترح بانتظار النشر') : null)),
        svc.draft ? h('div', { class: 'kb-sec-bulk pr-draft' },
          h('div', null, h('b', null, 'مقترح جديد'), h('span', { class: 'small' }, ' من ', h('bdi', null, svc.draft_by || '—'), ' · ', h('bdi', null, fmtDate(svc.draft_at)), '. لا يظهر في الصفحات حتى تنشره.'),
            h('div', { class: 'pr-plans' }, (svc.draft.plans || []).map(prPlanView))),
          canP ? h('div', { class: 'row' }, h('button', { class: 'btn sm primary', type: 'button', onclick: () => { if (confirm('نشر المقترح؟ يحل محل الأسعار الحالية في كل الصفحات.')) call(() => api('POST', `/pricing/${svc.key}/publish`), 'نُشرت الأسعار'); } }, icon('check'), 'نشر المقترح'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => prEdit(svc, true) }, icon('pencil'), 'عدّل ثم انشر'),
            h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (confirm('رفض المقترح؟ تبقى الأسعار الحالية كما هي.')) call(() => api('POST', `/pricing/${svc.key}/discard`), 'رُفض المقترح'); } }, icon('x'), 'رفض')) : null) : null,
        svc.live ? h('div', { class: 'pr-plans' }, (svc.live.plans || []).map(prPlanView)) : null,
        svc.live && svc.live.note ? h('p', { class: 'small muted' }, svc.live.note) : null,
        h('div', { class: 'pr-pages small' }, h('b', null, 'الصفحات اللي تعرضها: '), pages.length
          ? pages.map(p => h('a', { href: `#/pages/${p.id}`, class: 'pr-page' }, h('bdi', null, p.internal_name || p.slug), ' ', h('span', { class: 'muted' }, p.status === 'published' ? '(منشورة)' : '(مسودة)')))
          : h('span', { class: 'muted' }, 'لا توجد صفحة بعد. أضف قسم أسعار في أي صفحة واختر هذي الخدمة.')),
        h('div', { class: 'row' },
          canW ? h('button', { class: 'btn sm', type: 'button', onclick: () => prEdit(svc) }, icon('pencil'), canP ? 'تعديل الأسعار' : 'اقتراح تعديل') : null,
          h('button', { class: 'btn sm', type: 'button', onclick: () => prHistory(svc) }, icon('history'), 'السجل'),
          h('span', { class: 'kb-sp' }),
          canP && svc.live ? (svc.status === 'archived'
            ? h('button', { class: 'btn sm', type: 'button', onclick: () => call(() => api('POST', `/pricing/${svc.key}/status`, { status: 'active' }), 'أُعيد تفعيلها') }, icon('refresh'), 'إعادة تفعيل')
            : h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (confirm('أرشفة هذي الخدمة؟ ما تقدر تؤرشفها وفيه صفحة منشورة تعرض أسعارها.')) call(() => api('POST', `/pricing/${svc.key}/status`, { status: 'archived' }), 'أُرشفت'); } }, icon('eye-off'), 'أرشفة')) : null)));
    }
    if (!items.length) main.appendChild(h('div', { class: 'card muted' }, 'ما فيه خدمات مسعّرة بعد. أضف أول خدمة وباقاتها.'));
  }
  function prEdit(svc, fromDraft) {
    const base = clone((svc && ((fromDraft && svc.draft) || svc.live || svc.draft)) || { name: '', plans: [{ key: 'basic', name: '', price: '', from: true, features: [] }] });
    const st = { key: svc ? svc.key : '', name: base.name || '', name_en: base.name_en || '', note: base.note || '', note_en: base.note_en || '', plans: base.plans || [] };
    const box = h('div', { class: 'pr-ed' });
    const txt = (o, k, attrs = {}) => h('input', { type: 'text', value: o[k] || '', dir: /_en$/.test(k) ? 'ltr' : 'auto', oninput: (e) => { o[k] = e.target.value; }, ...attrs });
    const area = (o, k, rows, hint) => h('textarea', { rows, dir: /_en$/.test(k) ? 'ltr' : 'auto', placeholder: hint || '', value: Array.isArray(o[k]) ? o[k].join('\n') : (o[k] || ''),
      oninput: (e) => { o[k] = /features/.test(k) ? e.target.value.split('\n').map(x => x.trim()).filter(Boolean) : e.target.value; } });
    const chk = (o, k, label, after) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!o[k], onchange: (e) => { o[k] = e.target.checked; if (after) after(); } }), h('span', null, label));
    function draw() {
      clear(box);
      if (!svc) box.appendChild(fld('مفتاح الخدمة', txt(st, 'key', { class: 'ltr', dir: 'ltr', required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'booking-system' }), 'بالإنجليزية وبشرطات. تختاره الصفحات في قسم الأسعار.', true));
      box.appendChild(h('div', { class: 'grid2' }, fld('اسم الخدمة', txt(st, 'name', { required: true }), null, true), fld('الاسم بالإنجليزية', txt(st, 'name_en', { class: 'ltr' }))));
      box.appendChild(fld('ملاحظة تحت الباقات', area(st, 'note', 2, 'مثلاً: الأسعار غير شاملة ضريبة القيمة المضافة…')));
      st.plans.forEach((pl, i) => {
        const priceIn = h('input', { type: 'text', class: 'ltr', dir: 'ltr', inputmode: 'decimal', value: pl.price || '', disabled: !!pl.custom, placeholder: '5,900',
          oninput: (e) => { pl.price = e.target.value; }, onblur: (e) => { pl.price = groupPrice(e.target.value); e.target.value = pl.price; } });
        const move = (d) => { const j = i + d; if (j < 0 || j >= st.plans.length) return; [st.plans[i], st.plans[j]] = [st.plans[j], st.plans[i]]; draw(); };
        box.appendChild(h('fieldset', { class: 'pr-ed-plan' },
          h('legend', null, `الباقة ${num(i + 1)}`, h('span', { class: 'pr-ed-tools' },
            h('button', { class: 'btn sm gd-ib', type: 'button', title: 'لأعلى', 'aria-label': 'لأعلى', onclick: () => move(-1) }, icon('chevron-up')),
            h('button', { class: 'btn sm gd-ib', type: 'button', title: 'لأسفل', 'aria-label': 'لأسفل', onclick: () => move(1) }, icon('chevron-down')),
            st.plans.length > 1 ? h('button', { class: 'btn sm gd-ib danger', type: 'button', title: 'حذف الباقة', 'aria-label': 'حذف الباقة', onclick: () => { if (confirm('حذف هذي الباقة؟')) { st.plans.splice(i, 1); draw(); } } }, icon('trash')) : null)),
          h('div', { class: 'grid2' }, fld('اسم الباقة', txt(pl, 'name', { required: true }), null, true), fld('الاسم بالإنجليزية', txt(pl, 'name_en', { class: 'ltr' }))),
          h('div', { class: 'grid2' }, fld('السعر (ريال)', priceIn, pl.custom ? 'السعر حسب النطاق، يظهر بدون رقم.' : 'أرقام فقط، بدون الضريبة.'), fld('المدة (اختياري)', txt(pl, 'period', { placeholder: 'شهرياً' }))),
          h('div', { class: 'pr-ed-checks' }, chk(pl, 'from', 'يبدأ من'), chk(pl, 'custom', 'السعر حسب النطاق', draw),
            chk(pl, 'highlight', 'الباقة الموصى بها', () => { if (pl.highlight) st.plans.forEach(o => { if (o !== pl) o.highlight = false; }); draw(); })),
          fld('الميزات (سطر لكل ميزة)', area(pl, 'features', Math.min(12, Math.max(4, (pl.features || []).length + 1)))),
          h('details', null, h('summary', { class: 'small' }, 'بالإنجليزية وملاحظة الباقة'),
            fld('Features (one per line)', area(pl, 'features_en', 4)), fld('ملاحظة تحت الباقة', area(pl, 'note', 2)), fld('Note', area(pl, 'note_en', 2)))));
      });
      if (st.plans.length < 6) box.appendChild(h('button', { class: 'btn sm gd-add', type: 'button', onclick: () => { st.plans.push({ key: '', name: '', price: '', from: true, features: [] }); draw(); } }, icon('plus'), 'إضافة باقة'));
    }
    draw();
    const slug = (t, i) => (String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `plan-${i + 1}`).slice(0, 40);
    dialog(svc ? `أسعار «${st.name || svc.key}»` : 'خدمة مسعّرة جديدة', box, async () => {
      const used = new Set();
      const plans = st.plans.map((p, i) => { let k = p.key || slug(p.name_en, i); while (used.has(k)) k = `${k}-${i + 1}`; used.add(k);
        return { ...p, key: k, price: p.custom ? undefined : groupPrice(p.price) }; });
      const r = await api('POST', '/pricing', { key: st.key, name: st.name, name_en: st.name_en, note: st.note, note_en: st.note_en, plans });
      toast(r.draft && !canP ? 'حُفظ كمقترح بانتظار النشر' : 'حُفظت ونُشرت الأسعار');
      route();
      return r;
    }, can('pricing.publish') ? 'حفظ ونشر' : 'حفظ كمقترح');
  }
  async function prHistory(svc) {
    const r = await api('GET', `/pricing/${svc.key}/history`);
    const body = h('div', { class: 'kb-hist' }, (r.items || []).map(x => h('div', { class: 'kb-hist-i' },
      h('div', null, h('b', null, `#${num(x.rev)} ${PR_ACT[x.action] || x.action}`), ' ', h('span', { class: 'small muted' }, h('bdi', null, x.created_by), ' · ', h('bdi', null, fmtDate(x.created_at)))),
      x.snapshot ? h('div', { class: 'pr-plans sm' }, (x.snapshot.plans || []).map(prPlanView)) : null,
      x.snapshot && can('pricing.write') && x.action !== 'discard' ? h('button', { class: 'btn sm', type: 'button', onclick: async () => {
        if (!confirm(`استرجاع النسخة ${num(x.rev)}؟`)) return;
        if (await act(() => api('POST', '/pricing', { key: svc.key, ...x.snapshot }), 'استُرجعت')) { document.querySelector('dialog') && document.querySelector('dialog').close(); route(); }
      } }, icon('refresh'), 'استرجاع') : null)));
    dialog(`سجل «${(svc.live || svc.draft || {}).name || svc.key}»`, body, async () => true, 'إغلاق');
  }
  async function settingsSecurity(main) {
    const s = await api('GET', '/settings/security'); const p = s.policy; const out = h('div');
    const req2 = h('input', { type: 'checkbox', checked: p.require_2fa_admin });
    const idle = h('input', { type: 'number', min: s.limits.idle_minutes[0], max: s.limits.idle_minutes[1], value: p.idle_minutes, class: 'ltr' });
    const after = h('input', { type: 'number', min: s.limits.lock_after[0], max: s.limits.lock_after[1], value: p.lock_after, class: 'ltr' });
    const mins = h('input', { type: 'number', min: s.limits.lock_minutes[0], max: s.limits.lock_minutes[1], value: p.lock_minutes, class: 'ltr' });
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
      if (await act(() => api('PUT', '/settings/security', { require_2fa_admin: req2.checked, idle_minutes: idle.value, lock_after: after.value, lock_minutes: mins.value }), 'حُفظت سياسة الأمان', out)) route(); } },
      h('h2', null, 'الضوابط'), out,
      h('label', { class: 'check' }, req2, h('span', null, h('b', null, 'إلزام كل مستخدمي اللوحة بالتحقق بخطوتين'), h('div', { class: 'small text-secondary' }, 'من لم يفعّله يُحوَّل إلى صفحة التفعيل ولا يصل لأي شيء آخر حتى يفعّله. فعّله لحسابك أولاً.'))),
      h('div', { class: 'nx-grid2' }, fld('مهلة الخمول (بالدقائق)', idle, `تنتهي الجلسة بعد هذه المدة بلا نشاط. الافتراضي ${s.defaults.idle_minutes} (12 ساعة). الحد الأقصى المطلق للجلسة 14 يوماً.`),
        h('div')),
      h('div', { class: 'nx-grid2' }, fld('قفل الحساب بعد محاولات فاشلة', after, `الافتراضي ${s.defaults.lock_after}`), fld('مدة القفل الأولى (بالدقائق)', mins, `الافتراضي ${s.defaults.lock_minutes}. تتضاعف مع كل قفل تالٍ حتى 24 ساعة.`)),
      h('button', { class: 'btn primary', type: 'submit' }, 'حفظ')));
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'حمايات تعمل دائماً'),
      h('ul', { class: 'small mb-0' }, ['كلمات المرور مخزنة بخوارزمية bcrypt بكلفة 12، وتُرفض الكلمات الشائعة أو القصيرة.', 'الجلسة في كوكي محمي من السكربتات ومن الطلبات الخارجية، ويُخزَّن رمزها كبصمة SHA-256 فقط.',
        'حد لمحاولات الدخول لكل عنوان IP، وقفل مؤقت لكل حساب، وكل محاولة دخول ناجحة أو فاشلة في سجل التدقيق.', 'مفاتيح الدفع والبريد والتخزين ومفتاح Claude API مشفّرة بـ AES-256-GCM ولا تُعرض كاملة أبداً.',
        'سياسة أمان محتوى صارمة، ومنع عرض اللوحة داخل إطارات، وعدم تخزين ردود الـ API في أي ذاكرة مؤقتة.', 'التحقق من مصدر كل طلب تعديل، وفحص ملفات SVG المرفوعة من أي سكربت.'].map(t => h('li', null, ...bidiText(t))))));
  }
  /** Wraps Latin runs in <bdi> so mixed Arabic/English sentences keep their order. */
  const bidiText = (t) => String(t).split(/([A-Za-z][A-Za-z0-9 .\/-]*[A-Za-z0-9])/).map((x, i) => (i % 2 ? h('bdi', null, x) : x));
  async function viewAccount() {
    dirtyCheck = null;
    const d = await api('GET', '/account/security'); const m = d.mfa;
    const enrol = S.me.mfa && S.me.mfa.enrol_required;
    const main = shell('حسابي والأمان', null);
    if (enrol) main.appendChild(h('div', { class: 'msg notice' }, h('b', null, 'مطلوب تفعيل التحقق بخطوتين. '), 'سياسة الأمان تلزم كل مستخدمي اللوحة به. فعّله بالأسفل لتصل إلى بقية اللوحة.'));
    // two-factor
    const mfaOut = h('div');
    const mfaCard = h('div', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'التحقق بخطوتين (2FA)'), h('span', { class: 'spacer' }), badge(m.enabled ? 'active' : 'suspended')), mfaOut);
    if (m.enabled) {
      const pw = h('input', { type: 'password', autocomplete: 'current-password' }); const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, class: 'ltr', placeholder: '123456' });
      mfaCard.append(h('p', { class: 'small text-secondary' }, `مفعّل منذ ${fmtDate(m.enabled_at)}. رموز الاسترداد المتبقية: ${m.recovery_codes_left} من 10.`),
        h('div', { class: 'nx-grid2' }, fld('كلمة المرور', pw), fld('رمز من التطبيق', code)),
        h('div', { class: 'nx-row' },
          h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await act(() => api('POST', '/account/2fa/recovery-codes', { password: pw.value, code: code.value }), null, mfaOut); if (r) showCodes(r.recovery_codes); } }, 'رموز استرداد جديدة'),
          m.required ? null : h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('إيقاف التحقق بخطوتين يضعف حماية حسابك. متأكد؟') && await act(() => api('POST', '/account/2fa/disable', { password: pw.value, code: code.value }), 'أُوقف التحقق بخطوتين', mfaOut)) route(); } }, 'إيقاف')));
    } else {
      mfaCard.append(h('p', { class: 'small text-secondary' }, 'يحمي حسابك حتى لو تسرّبت كلمة المرور: يُطلب رمز من تطبيق مصادقة (Google Authenticator، Microsoft Authenticator، 1Password…) عند كل دخول.'),
        h('button', { class: 'btn primary', type: 'button', onclick: startSetup }, icon('shield-lock'), 'تفعيل التحقق بخطوتين'));
    }
    main.appendChild(mfaCard);
    async function startSetup() {
      const r = await act(() => api('POST', '/account/2fa/setup'), null, mfaOut); if (!r) return;
      const code = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, required: true, class: 'ltr code-input', placeholder: '123456' });
      dialog('تفعيل التحقق بخطوتين', [h('ol', { class: 'steps small' }, h('li', null, 'افتح تطبيق المصادقة في جوالك وامسح الرمز.'), h('li', null, 'أدخل الرمز المكوّن من 6 أرقام الذي يظهر في التطبيق.')),
        h('div', { class: 'qr-box' }, h('img', { src: r.qr, alt: 'رمز QR لإضافة الحساب إلى تطبيق المصادقة', width: 220, height: 220 })),
        h('details', { class: 'small' }, h('summary', null, 'لا تستطيع المسح؟ أدخل المفتاح يدوياً'), h('code', { class: 'ltr d-block mt-2 user-select-all' }, r.secret.replace(/(.{4})/g, '$1 ').trim())),
        fld('رمز التحقق', code)],
        async () => { const x = await api('POST', '/account/2fa/enable', { code: code.value.trim() }); S.me = (await api('GET', '/auth/me')).user; setTimeout(() => showCodes(x.recovery_codes, true), 50); return x; }, 'تفعيل');
    }
    function showCodes(codes, first) {
      const txt = codes.join('\n');
      dialog(first ? 'تم التفعيل: احفظ رموز الاسترداد' : 'رموز الاسترداد الجديدة', [h('div', { class: 'msg notice' }, 'كل رمز يُستخدم مرة واحدة للدخول إذا فقدت جوالك. احفظها في مكان آمن الآن: لن تظهر مرة أخرى. الرموز القديمة لم تعد تعمل.'),
        h('pre', { class: 'codes ltr user-select-all' }, txt), h('button', { class: 'btn', type: 'button', onclick: () => copy(txt) }, icon('copy'), 'نسخ')], async () => { route(); return {}; }, 'حفظتها');
    }
    // password
    const pOut = h('div');
    const cur = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    const nw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, required: true });
    const nw2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 10, required: true });
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
      if (nw.value !== nw2.value) { clear(pOut).appendChild(h('div', { class: 'msg err' }, 'كلمتا المرور غير متطابقتين')); return; }
      const r = await act(() => api('PUT', '/account/password', { current_password: cur.value, new_password: nw.value }), null, pOut);
      if (r) { toast(`تغيّرت كلمة المرور${r.other_sessions_ended ? ` وأُنهيت ${r.other_sessions_ended} جلسة أخرى` : ''}`); route(); } } },
      h('h2', null, 'كلمة المرور'), pOut, fld('كلمة المرور الحالية', cur),
      h('div', { class: 'nx-grid2' }, fld('الجديدة', nw, '10 أحرف على الأقل، ليست شائعة، ولا تحتوي اسم بريدك'), fld('تأكيد الجديدة', nw2)),
      h('button', { class: 'btn primary', type: 'submit' }, 'تغيير كلمة المرور')));
    // sessions
    const others = d.sessions.filter(x => !x.current).length;
    main.appendChild(h('div', { class: 'card raw' }, h('div', { class: 'card-header' }, h('h2', { class: 'card-title' }, 'الجلسات النشطة'), h('span', { class: 'spacer' }),
      others ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (await act(() => api('DELETE', '/account/sessions/others'), 'أُنهيت الجلسات الأخرى')) route(); } }, 'إنهاء كل الجلسات الأخرى') : null),
      h('table', null, h('thead', null, h('tr', null, ['الجهاز', 'آخر نشاط', 'بدأت', ''].map(t => h('th', null, t)))),
        h('tbody', null, d.sessions.map(x => h('tr', null, h('td', { class: 'small' }, uaLabel(x.ua), x.current ? h('span', { class: 'badge bg-green-lt ms-1' }, 'هذه الجلسة') : null),
          h('td', { class: 'small' }, fmtDate(x.last_seen_at)), h('td', { class: 'small' }, fmtDate(x.created_at)),
          h('td', null, x.current ? null : h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await act(() => api('DELETE', `/account/sessions/${x.id}`), 'أُنهيت الجلسة')) route(); } }, 'إنهاء'))))))));
  }
  function uaLabel(ua) {
    const u = String(ua || ''); if (!u) return 'غير معروف';
    const os = /iPhone|iPad/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Mac OS X/.test(u) ? 'macOS' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : '';
    const br = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'متصفح';
    return `${br}${os ? ' · ' + os : ''}`;
  }
  async function settingsEmail(main) {
    const s = await api('GET', '/settings/mail'); const out = h('div');
    const key = secretInput(s.api_key, 'mail.api_key', 're_...');
    const from = h('input', { type: 'text', class: 'ltr', value: s.from, placeholder: s.effective_from });
    const reply = h('input', { type: 'email', class: 'ltr', value: s.reply_to, placeholder: 'hello@nx.sa' });
    const st = s.status;
    // Domain not verified (owner 6.180): name the blocker and both remedies in
    // plain Arabic here, where the key lives — not only as Resend's raw line.
    const domErr = st.lastError && /The ([a-z0-9.-]+\.[a-z]{2,}) domain is not verified/i.exec(st.lastError.reason || '');
    const testBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const r = await busySend(testBtn, () => api('POST', '/settings/mail/test'), null, out);
      if (r) toast(r.ok ? `أُرسلت رسالة اختبار إلى ${r.to}${r.fallback ? ' (بمفتاح الخادم، لأن مفتاح الإعدادات مرفوض)' : ''}` : `فشل الإرسال: ${r.error}`, !r.ok);
    } }, icon('send'), 'إرسال رسالة اختبار');
    main.appendChild(h('div', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'حالة الإرسال'), h('span', { class: 'spacer' }), badge(st.configured ? 'active' : 'suspended')),
      h('p', { class: 'small text-secondary' }, st.configured ? `مفعّل ${st.source === 'env' ? '(من متغيرات الخادم)' : '(من هذه الصفحة)'} · أُرسل ${st.sent} · فشل ${st.failed}` : 'غير مفعّل: الإشعارات داخل اللوحة تعمل، ورسائل البريد (تنبيهات العملاء المحتملين، استعادة كلمة المرور للمسوقين) لا تُرسل.'),
      domErr ? h('div', { class: 'msg err' }, h('strong', null, `نطاق المرسل (${domErr[1]}) غير موثّق في حساب Resend صاحب المفتاح المستخدم، فكل إرسال منه يُرفض.`),
        h('div', { class: 'small' }, `الحل الأول: في حساب Resend نفسه صاحب المفتاح المحفوظ هنا، أضف النطاق ${domErr[1]} وانسخ سجلات DNS كما يعرضها Resend بالضبط إلى Cloudflare — سجل DKIM على resend._domainkey.${domErr[1]}، وسجلا SPF وMX على send.${domErr[1]} — ثم انتظر ظهور «Verified».`),
        h('div', { class: 'small' }, s.env_fallback ? 'الحل الثاني: احذف المفتاح المحفوظ هنا بزر «حذف المفتاح» أسفل هذه الصفحة، فيرجع الإرسال إلى مفتاح الخادم إن كان النطاق موثّقاً في حسابه. وحتى يُصلح أحد الحلين، أي إرسال يرفضه مفتاح الإعدادات لهذا السبب يُعاد تلقائياً مرة واحدة بمفتاح الخادم.' : 'الحل الثاني: الصق هنا مفتاحاً من حساب Resend الذي النطاق موثّق فيه.'),
        h('div', { class: 'small muted ltr' }, st.lastError.reason)) :
      st.lastError ? h('div', { class: 'msg err small' }, mailErrAr(st.lastError.reason)) : null));
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); if (await act(() => api('PUT', '/settings/mail', { api_key: key.value, from: from.value, reply_to: reply.value }), 'حُفظت', out)) route(); } },
      h('h2', null, 'مزوّد البريد: Resend'), out,
      h('ol', { class: 'steps small' }, h('li', null, 'أنشئ حساباً في Resend وأضف النطاق nx.sa وفعّل سجلات DNS التي يطلبها (SPF وDKIM).'), h('li', null, 'أنشئ مفتاح API بصلاحية الإرسال فقط والصقه هنا.'), h('li', null, 'احفظ، ثم اضغط «إرسال رسالة اختبار» لتصل إلى بريدك.')),
      fld('مفتاح Resend API', key, 'يُحفظ مشفّراً ولا يُعرض كاملاً'),
      h('div', { class: 'nx-grid2' }, fld('المرسل', from, 'مثال: NX Solutions <no-reply@nx.sa> (من نطاق موثّق في Resend)'), fld('الرد إلى (اختياري)', reply)),
      h('div', { class: 'nx-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'), testBtn,
        s.api_key.set ? h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('حذف مفتاح Resend؟') && await act(() => api('PUT', '/settings/mail', { clear_key: true }), 'حُذف', out)) route(); } }, 'حذف المفتاح') : null)));
    await settingsEmailCustomers(main, s);
  }
  // Customer messaging from the request page (owner 6.49): Resend sends from the customer sender,
  // replies come back through Resend Inbound (webhook email.received, Svix-signed) into the request.
  async function settingsEmailCustomers(main, s) {
    const out = h('div');
    const cf = h('input', { type: 'text', class: 'ltr', value: s.customer_from, placeholder: 'NX Solutions <hello@nx.sa>' });
    const ia = h('input', { type: 'email', class: 'ltr', value: s.inbound_address, placeholder: 'requests@<your-id>.resend.app' });
    const sec = secretInput(s.inbound_secret, 'mail.inbound_secret', 'whsec_...');
    const url = h('input', { type: 'text', class: 'ltr', value: s.inbound_webhook_url, readonly: true });
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
      if (await act(() => api('PUT', '/settings/mail', { customer_from: cf.value, inbound_address: ia.value, inbound_secret: sec.value || undefined }), 'حُفظت', out)) route(); } },
      h('div', { class: 'nx-row' }, h('h2', null, 'مراسلة العملاء من صفحة الطلب'), h('span', { class: 'spacer' }), badge(s.inbound_secret.set && s.inbound_address ? 'active' : 'pending', s.inbound_secret.set && s.inbound_address ? 'الردود تصل للوحة' : 'استقبال الردود غير مكتمل')), out,
      h('ol', { class: 'steps small' },
        h('li', null, 'المرسل للعملاء: عنوان من نطاق موثّق في Resend يظهر للعميل (مثال hello@nx.sa).'),
        h('li', null, 'في Resend ← Receiving: انسخ عنوان الاستقبال (ينتهي بـ resend.app أو نطاق استقبال أضفته) والصقه في «عنوان استقبال الردود». ردود العملاء تذهب إليه.'),
        h('li', null, 'في Resend ← Webhooks: أضف Webhook على الرابط أدناه واختر All events (الردود وحالة كل رسالة: وصول، فتح، ضغط، ارتداد)، ثم انسخ Signing secret (يبدأ بـ whsec_) والصقه هنا.')),
      h('div', { class: 'nx-grid2' }, fld('المرسل للعملاء', cf, 'إن تُرك فارغاً يُستخدم المرسل العام'), fld('عنوان استقبال الردود (Reply-To)', ia)),
      fld('رابط Webhook (انسخه إلى Resend)', url),
      fld('Signing secret للـ Webhook', sec, 'يُحفظ مشفّراً، ويُرفض أي رد غير موقّع'),
      h('div', { class: 'nx-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'),
        s.inbound_secret.set ? h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('حذف مفتاح توقيع الردود؟ لن تصل ردود العملاء بعدها.') && await act(() => api('PUT', '/settings/mail', { clear_inbound_secret: true }), 'حُذف', out)) route(); } }, 'حذف المفتاح') : null)));
    // every Resend webhook event, newest first (owner 6.52): proves the webhook works
    const evs = await api('GET', '/email-events?limit=25').catch(() => ({ items: [] }));
    main.appendChild(h('div', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'آخر أحداث البريد من Resend'), h('span', { class: 'spacer' }), badge(evs.items.length ? 'active' : 'pending', evs.items.length ? 'الـ Webhook يعمل' : 'لم يصل أي حدث بعد')),
      h('p', { class: 'small text-secondary' }, 'كل حدث يرسله Resend (إرسال، وصول، فتح، ضغط رابط، ارتداد، رد عميل...). أحداث رسائل الطلبات تظهر أيضاً داخل الطلب نفسه.'),
      evs.items.length ? h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, h('tr', null, ['الحدث', 'إلى / من', 'الموضوع', 'المصدر والروابط', 'الوقت'].map(x => h('th', null, x)))),
        h('tbody', null, evs.items.map(e => h('tr', null, h('td', null, h('span', { class: 'dl' + (/bounced|failed|complained|suppressed/.test(e.type) ? ' bad' : /delivery_delayed|scheduled/.test(e.type) ? ' warn' : /opened|clicked|received/.test(e.type) ? ' seen' : /delivered/.test(e.type) ? ' ok' : '') }, e.label)),
          h('td', { class: 'small mono' }, e.recipient || '—'),
          h('td', { class: 'small' }, e.subject || '—',
            e.link ? h('div', { class: 'small muted ltr' }, icon('external-link'), ' ', e.link) : null,
            e.reason ? h('div', { class: 'small text-danger' }, e.reason, e.bounce_type ? ` (${e.bounce_type})` : '') : null),
          h('td', { class: 'small' }, h('div', { class: e.source && e.source.startsWith('unmatched') ? 'muted' : null }, e.source_label || '—'),
            h('div', { class: 'em-ev-links' },
              e.lead ? h('a', { href: `#/leads/${e.lead.id}` }, e.lead.name || e.lead.ref_code) : null,
              e.request ? h('a', { class: 'mono', href: `#/requests/${e.request.id}` }, e.request.ref_code) : null,
              e.message ? h('a', { href: `#/emails/${e.message.key}` }, 'الرسالة') : null,
              e.campaign && e.campaign.kind !== 'single' ? h('a', { href: `#/emails/campaigns/${e.campaign.id}` }, e.campaign.name) : null)),
          h('td', { class: 'small nowrap' }, fmtDate(e.at)))))))
        : h('p', { class: 'small muted' }, 'بعد ضبط الـ Webhook أرسل رسالة اختبار، وستظهر أحداثها هنا خلال ثوانٍ.')));
    // New-request email notice (owner 6.90): the owner is notified by email, and the
    // recipients plus mail readiness are shown and editable here, never silent.
    const nr = await api('GET', '/notification-rules').catch(() => null);
    if (nr) {
      const rule = nr.rules.find(x => x.event_type === 'request.received' && x.channel === 'email') || { roles: ['super_admin', 'sales_agent'], emails: [], to_assigned: false, active: true };
      const no = h('div');
      const act1 = h('input', { type: 'checkbox', checked: rule.active });
      const extra = h('input', { type: 'text', class: 'ltr', value: (rule.emails || []).join(', '), placeholder: 'owner@nx.sa, sales@nx.sa' });
      main.appendChild(h('div', { class: 'card' },
        h('div', { class: 'nx-row' }, h('h2', null, 'تنبيه الطلب الجديد بالبريد'), h('span', { class: 'spacer' }),
          badge(nr.email.configured && rule.active ? 'active' : 'suspended', nr.email.configured && rule.active ? 'يعمل' : 'لا يصل بريد')), no,
        h('p', { class: 'small text-secondary' }, nr.email.configured
          ? `عند وصول طلب جديد يصلك بريد من ${nr.email.from || 'مرسل الشركة'} فيه تفاصيل الطلب ورابطه، إضافة إلى إشعار داخل اللوحة.`
          : 'إرسال البريد غير مضبوط بعد: تنبيه الطلب الجديد يظهر داخل اللوحة فقط ولا يصلك بريد. أضف مفتاح Resend في بطاقة مزود البريد أعلى هذه الصفحة ثم أرسل رسالة اختبار.'),
        h('p', { class: 'small text-secondary' }, 'المستلمون الأساسيون: أصحاب أدوار ', (rule.roles || []).join('، ') || 'لا أحد',
          '. أضف بريدك الشخصي في العناوين الإضافية إن أردت وصول التنبيه إليه مباشرة.'),
        h('label', { class: 'form-check' }, act1, h('span', { class: 'form-check-label' }, 'إرسال بريد عند وصول طلب جديد')),
        fld('عناوين إضافية تستلم التنبيه (افصل بينها بفاصلة)', extra),
        h('div', { class: 'nx-row' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            if (await act(() => api('PUT', '/notification-rules', { event_type: 'request.received', channel: 'email', active: act1.checked,
              to_assigned: !!rule.to_assigned, roles: rule.roles || [], emails: extra.value.split(/[\s,]+/).filter(Boolean) }), 'حُفظت إعدادات التنبيه', no)) route();
          } }, 'حفظ'),
          h('a', { class: 'btn', href: '#/settings/notifications' }, 'كل قواعد الإشعارات'))));
    }
  }
  async function settingsStorage(main) {
    const s = await api('GET', '/settings/storage'); const out = h('div');
    const f = { account_id: h('input', { type: 'text', class: 'ltr', value: s.account_id, placeholder: '32 حرفاً من لوحة Cloudflare' }), access_key_id: h('input', { type: 'text', class: 'ltr', value: s.access_key_id }),
      secret_access_key: secretInput(s.secret_access_key, 'storage.secret_access_key', ''),
      bucket: h('input', { type: 'text', class: 'ltr', value: s.bucket, placeholder: s.effective.bucket }), public_url: h('input', { type: 'url', class: 'ltr', value: s.public_url, placeholder: s.effective.public_url }), prefix: h('input', { type: 'text', class: 'ltr', value: s.prefix, placeholder: s.effective.prefix }) };
    main.appendChild(h('div', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'حالة التخزين'), h('span', { class: 'spacer' }), badge(s.effective.ready ? 'active' : 'suspended')),
      h('p', { class: 'small text-secondary' }, s.effective.ready ? `جاهز للرفع إلى ${s.effective.bucket} ← ${s.effective.public_url}/${s.effective.prefix}/ ${s.effective.source === 'env' ? '(مفاتيح من متغيرات الخادم)' : ''}` : 'غير مضبوط: لا يمكن رفع الملفات من مكتبة الوسائط حتى تضيف مفاتيح R2.')));
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); if (await act(() => api('PUT', '/settings/storage', Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]))), 'حُفظت', out)) route(); } },
      h('h2', null, 'Cloudflare R2 (نفس تخزين المدونة)'), out,
      h('ol', { class: 'steps small' }, h('li', null, 'في لوحة Cloudflare افتح ', h('bdi', null, 'R2 → Manage API tokens'), ' وأنشئ مفتاحاً بصلاحية ', h('bdi', null, 'Object Read & Write'), ' على حاوية الوسائط فقط.'), h('li', null, 'أو استخدم نفس مفاتيح المدونة. انسخ القيم الثلاث إلى الحقول أدناه: ', h('bdi', null, 'Account ID'), '، ', h('bdi', null, 'Access Key ID'), '، ', h('bdi', null, 'Secret Access Key'), '.'), h('li', null, 'احفظ ثم اضغط «اختبار الاتصال».')),
      h('div', { class: 'nx-grid2' }, fld('Account ID', f.account_id), fld('الحاوية (Bucket)', f.bucket, 'الافتراضي nx-media')),
      h('div', { class: 'nx-grid2' }, fld('Access Key ID', f.access_key_id), fld('Secret Access Key', f.secret_access_key, 'يُحفظ مشفّراً')),
      fld('الرابط العام للحاوية', f.public_url, 'اتركه فارغاً لاستخدام رابط المدونة نفسه: ' + s.effective.public_url + '. الروابط القديمة على media.nx.sa تُحوَّل إليه تلقائياً.'),
      fld('مجلد ملفات اللوحة', f.prefix, 'الافتراضي hub، فتكون الروابط ' + s.effective.public_url + '/hub/...'),
      h('div', { class: 'nx-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'),
        h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await act(() => api('POST', '/settings/storage/test'), null, out); if (r) toast(r.ok ? 'الاتصال بـ R2 يعمل' : `فشل الاتصال (HTTP ${r.status})`, !r.ok); } }, 'اختبار الاتصال'))));
  }
  async function settingsGeneral(main) {
    const s = await api('GET', '/settings/hub');
    const out = h('div');
    const wa = h('input', { type: 'text', class: 'ltr', inputmode: 'tel', value: s.hub_contact.whatsapp || '', placeholder: '9665XXXXXXXX', pattern: '9665[0-9]{8}' });
    const em = h('input', { type: 'email', class: 'ltr', value: s.hub_contact.email || '', placeholder: 'hello@nx.sa' });
    const ph = h('input', { type: 'text', class: 'ltr', inputmode: 'tel', value: s.hub_contact.phone || '', placeholder: '9665XXXXXXXX' });
    main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); act(() => api('PUT', '/settings/hub', { hub_contact: { whatsapp: wa.value.trim(), email: em.value.trim(), phone: ph.value.trim() } }), 'حُفظت', out); } },
      h('h2', null, 'بيانات التواصل المعتمدة'), h('p', { class: 'small muted' }, 'تُستخدم في أزرار صفحات الهبوط (واتساب، اتصال، بريد). زر واتساب لا يُنشر بدون رقم معتمد.'), out,
      h('div', { class: 'grid2' }, fld('رقم واتساب الأعمال', wa, 'بصيغة دولية بدون + أو أصفار، مثال 966570009449'), fld('رقم الاتصال', ph, 'اختياري، بنفس الصيغة')),
      fld('البريد الإلكتروني', em), h('button', { class: 'btn primary', type: 'submit' }, 'حفظ')));
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'بوابة الجودة'), h('p', null, `أقل تقييم تحريري مطلوب قبل نشر أي صفحة: ${s.hub_quality.threshold} من 100.`)));
  }
  // MCP connections for any third-party assistant (owner 6.79): one key per
  // connection (Muse, Claude, ChatGPT or custom), each with its own name,
  // permission preset, expiry and revocation, plus who runs scheduled work.
  const MCP_CLIENT_AR = { muse: 'Muse', claude: 'Claude', chatgpt: 'ChatGPT', custom: 'مساعد آخر', env: 'Claude' };
  const MCP_PRESET_AR = { full: 'كاملة (كل صلاحيات MCP agent)', content: 'المحتوى والمدونة والسوشال', landing: 'صفحات الهبوط والتسويق', read_only: 'قراءة فقط' };
  // Executor scope (owner 6.97): one shared, scannable block in both cards so
  // nobody mistakes scheduled-work execution for platform control.
  const executorScope = () => h('div', { class: 'exec-scope' },
    h('p', { class: 'small exec-scope-line' }, h('b', null, 'نطاق المنفّذ: '), 'يحدد من ينفّذ العمل المجدول فقط، ولا يمنح تحكماً بالمنصة.'),
    h('div', { class: 'exec-scope-cols' },
      h('div', null, h('span', { class: 'exec-scope-h ok' }, 'يشمل'),
        h('div', { class: 'row exec-scope-chips' }, ['مقالات المدونة', 'مشاركة المقالات', 'منشورات السوشال', 'طلبات «إنشاء الآن» ومنها صفحات الهبوط'].map(x => h('span', { class: 'ct-tag ok' }, x)))),
      h('div', null, h('span', { class: 'exec-scope-h bad' }, 'لا يشمل'),
        h('div', { class: 'row exec-scope-chips' }, ['الإعدادات', 'المستخدمون والمفاتيح', 'المالية', 'تغيير البيانات خارج صلاحيات الاتصال'].map(x => h('span', { class: 'ct-tag bad' }, x))))),
    h('p', { class: 'small muted' }, 'صلاحيات كل مساعد هي حزمة صلاحيات اتصال MCP الخاصة به، والتثبيت يقرر فقط من يستلم العمل المجدول.'));
  async function aiMcp(main, st) {
    const mcp = S.mcpUrl || 'https://nx.sa/mcp';
    main.appendChild(h('p', { class: 'small muted' }, 'اللوحة تستخدم معيار MCP المفتوح: أنشئ اتصالاً مستقلاً لكل مساعد، وكل اتصال له مفتاحه وصلاحياته وحالته، ويمكنك إيقافه وحده دون أن يتأثر غيره.'));
    if (!can('users.manage')) {
      main.appendChild(h('section', { class: 'card' }, h('h2', null, 'اتصالات MCP'), h('p', { class: 'small' }, 'إنشاء الاتصالات والمفاتيح عند مدير النظام، لأنها تحتاج صلاحية إدارة المستخدمين.')));
      const acts0 = await assistantActionsCard(); if (acts0) main.appendChild(acts0);
      return;
    }
    const box = h('div'); main.appendChild(box);
    const paint = async () => {
      const [k, conn] = await Promise.all([api('GET', '/mcp/connector-keys'), can('content.manage') ? api('GET', '/content/connections').catch(() => null) : null]);
      const out = h('div');
      const type = h('select', null, k.client_types.map(t => h('option', { value: t }, MCP_CLIENT_AR[t] || t)));
      const nm = h('input', { type: 'text', maxlength: 80, placeholder: 'مثال: فارس، Claude وليد، ChatGPT العمل' });
      const preset = h('select', null, k.permission_presets.map(x => h('option', { value: x }, MCP_PRESET_AR[x] || x)));
      const expiry = h('select', null, [['', 'بدون انتهاء'], ['30', '30 يوماً'], ['90', '90 يوماً'], ['180', '180 يوماً'], ['365', 'سنة']].map(([v, l]) => h('option', { value: v }, l)));
      const rot = h('input', { type: 'checkbox' });
      const how = h('p', { class: 'small muted' });
      const paintHow = () => { how.textContent = {
        muse: 'في Muse: الصق جزء المفتاح بعد ‎/mcp/‎ فقط في صفحة الإدخال الآمنة التي يجهزها لك، ولا ترسل الرابط كاملاً في المحادثة.',
        claude: 'في Claude: Settings ← Connectors ← Add custom connector، والصق رابط الموصل كاملاً باسم NX Admin Hub.',
        chatgpt: 'في ChatGPT: Plugins ثم زر الإضافة ثم Add custom MCP server، والصق رابط الموصل كاملاً. أدوات التعديل والنشر حسب باقتك.',
        custom: 'في أي مساعد يدعم MCP: أضف خادم MCP بعيداً (Streamable HTTP) برابط الموصل كاملاً، أو بالرابط الأساسي مع ترويسة Authorization: Bearer ثم المفتاح.',
      }[type.value]; };
      type.addEventListener('change', paintHow); paintHow();
      const scopeText = (t) => !t.scopes || !t.scopes.length ? 'كاملة' : `${num(t.scopes.length)} صلاحية`;
      const eligible = k.items.filter(t => t.active && (!t.scopes.length || t.scopes.includes('content.write')));
      const workerSel = h('select', null, h('option', { value: '' }, 'أي اتصال مؤهل (الأول الذي يمر)'),
        eligible.map(t => h('option', { value: String(t.id) }, `${t.name} (${MCP_CLIENT_AR[t.client_type] || t.client_type})`)));
      if (conn && conn.worker && conn.worker.token_id) workerSel.value = String(conn.worker.token_id);
      const pass = conn ? ctTimes(conn.worker.poll_times, 'مواعيد مرور المساعد المنفّذ', 'توقيت الرياض. هذه المواعيد موجودة في مكانين: مهمة مجدولة داخل حساب المساعد المنفّذ نفسه، ونسخة هنا تعرف بها اللوحة متى تنبهك إذا لم يحضر المساعد في موعده.') : null;
      const standby = conn ? ctTimes(conn.worker.standby_times || ['06:00', '18:00'], 'مواعيد فحص الاحتياط', 'توقيت الرياض. المساعد غير المثبّت يكتفي بفحص رخيص في هذه المواعيد، مرتين يومياً عادة، حتى يعود منفّذاً تلقائياً عند إعادة تثبيته دون هدر رصيده.') : null;
      const registry = (conn && conn.pass_registry) || [];
      const MODE_AR = { pinned: 'منفّذ', standby: 'احتياط', any_eligible: 'مؤهل' };
      const METHOD_AR = { instant: 'بدء فوري', scheduled: 'مرور مجدول', standby: 'فحص احتياط', pass: 'مرور مجدول' };
      const orderState = (e) => e.pending_order && !e.order_acknowledged_at
        ? badge('pending', e.pending_order === 'stop' ? 'أمر إيقاف بانتظار تأكيد الاستلام' : 'أمر تفعيل بانتظار تأكيد الاستلام')
        : e.pending_order === 'stop' ? badge('suspended', 'موقّف بأمر المنصة')
          : e.mode === 'standby' ? badge('scheduled', 'احتياط') : badge('active', 'مفعّل');
      const regRow = (e) => h('tr', null,
        h('td', null, e.name), h('td', null, MCP_CLIENT_AR[e.client_type] || e.client_type),
        h('td', null, badge(e.mode === 'pinned' ? 'active' : 'scheduled', MODE_AR[e.mode] || e.mode)),
        h('td', { class: 'small' }, METHOD_AR[e.method] || e.method),
        h('td', { class: 'small' }, (e.pass_times || []).join('، ')),
        h('td', { class: 'small' }, (e.standby_times || []).join('، ')),
        h('td', null, orderState(e),
          e.order_acknowledged_at ? h('div', { class: 'small muted' }, 'أكّد الاستلام: ', ctWhen(e.order_acknowledged_at)) : null),
        h('td', { class: 'small' }, e.last_checkin_at ? ctWhen(e.last_checkin_at) : 'لم يفحص بعد'),
        h('td', { class: 'small' }, e.last_claim_at ? ctWhen(e.last_claim_at) : 'لم يستلم بعد'));
      box.replaceChildren(
        h('section', { class: 'card' }, h('h2', null, 'إضافة اتصال MCP'),
          h('p', { class: 'small' }, 'كل مفتاح يعمل بهوية «MCP agent» لكن بصلاحيات الاتصال الذي تختاره: المالية قراءة فقط، والمستخدمون والمفاتيح واعتماد المعلومات تبقى عندك.'),
          h('div', { class: 'grid2' }, fld('نوع المساعد', type), fld('اسم الاتصال', nm, 'اسم يميّزه في القائمة وسجل التدقيق')),
          h('div', { class: 'grid2' }, fld('الصلاحيات', preset), fld('انتهاء المفتاح', expiry)),
          h('label', { class: 'check' }, rot, h('span', null, 'إلغاء مفاتيح نفس النوع السابقة (تدوير، لا يمس المساعدين الآخرين)')),
          how,
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            if (rot.checked && !confirm(`إلغاء مفاتيح «${MCP_CLIENT_AR[type.value]}» السابقة؟ أي ربط يستخدمها سيتوقف.`)) return;
            const r = await act(() => api('POST', '/mcp/connector-keys', { name: nm.value, client_type: type.value, permission_preset: preset.value,
              expires_days: expiry.value ? Number(expiry.value) : null, revoke_others: rot.checked }), null, out); if (!r) return;
            dialog(`رابط ${MCP_CLIENT_AR[r.client_type] || r.name} جاهز`, [
              h('p', null, 'انسخ الآن، فلن يظهر المفتاح مرة أخرى.'),
              h('p', { class: 'small' }, h('b', null, 'رابط الموصل الكامل:')), copyRow(r.connector_url),
              h('p', { class: 'small' }, h('b', null, 'المفتاح وحده (لمن يطلب جزء المفتاح فقط):')), copyRow(r.token),
              h('p', { class: 'small muted' }, 'الرابط فيه المفتاح، فعامله ككلمة مرور ولا تصوّره.')], async () => true, 'تم');
            paint(); } }, icon('key'), 'إنشاء الاتصال والمفتاح'), out),
        h('section', { class: 'card' }, h('h2', null, 'الاتصالات الحالية'),
          k.items.length ? h('div', { class: 'table-responsive' }, h('table', { class: 'table' },
            h('thead', null, h('tr', null, ['الاتصال', 'النوع', 'الصلاحيات', 'الحالة', 'أُنشئ', 'آخر استخدام', 'ينتهي', ''].map(x => h('th', null, x)))),
            h('tbody', null, k.items.flatMap(t => {
              // Unified row actions (owner, 2026-12-18): اختبار + تعديل +
              // إلغاء for every connection, Claude's env key included.
              const nmE = h('input', { type: 'text', maxlength: 80, value: t.name });
              const presetE = h('select', null, [...(t.permission_preset === 'custom' ? [['custom', 'مخصصة (الحالية)']] : []),
                ...k.permission_presets.map(x => [x, MCP_PRESET_AR[x] || x])].map(([v, l]) => h('option', { value: v }, l)));
              presetE.value = t.permission_preset || 'full';
              const expE = h('select', null, [['keep', t.expires_at ? `إبقاء الانتهاء الحالي (${fmtDate(t.expires_at)})` : 'بدون انتهاء (كما هو)'],
                ['', 'بدون انتهاء'], ['30', '30 يوماً من الآن'], ['90', '90 يوماً من الآن'], ['180', '180 يوماً من الآن'], ['365', 'سنة من الآن']]
                .map(([v, l]) => h('option', { value: v }, l)));
              const edit = h('tr', { hidden: true }, h('td', { colspan: 8 },
                h('p', { class: 'small muted' }, 'قيمة المفتاح نفسها لا تظهر ولا تُعدَّل، فهي محفوظة مجزأة. التعديل للاسم والصلاحيات والانتهاء فقط، ولتغيير المفتاح أنشئ اتصالاً جديداً مع التدوير.'),
                h('div', { class: 'grid2' }, fld('اسم الاتصال', nmE), fld('الصلاحيات', presetE)),
                fld('انتهاء المفتاح', expE),
                h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
                  const b = { name: nmE.value, permission_preset: presetE.value };
                  if (expE.value !== 'keep') b.expires_days = expE.value ? Number(expE.value) : null;
                  if (await act(() => api('POST', `/mcp/connector-keys/${t.id}`, b), 'حُفظ تعديل الاتصال', out)) paint(); } }, 'حفظ'))));
              const row = h('tr', null,
                h('td', null, t.name, t.from_env ? h('div', { class: 'small muted' }, 'من متغير MCP_TOKEN') : null),
                h('td', null, MCP_CLIENT_AR[t.client_type] || t.client_type),
                h('td', { class: 'small', title: (t.scopes || []).join('، ') }, scopeText(t)),
                h('td', null, badge(t.active ? 'active' : 'suspended', t.active ? 'فعّال' : (t.revoked_at ? 'ملغى' : 'منتهي'))),
                h('td', { class: 'small' }, fmtDate(t.created_at)),
                h('td', { class: 'small' }, t.last_used_at ? fmtDate(t.last_used_at) : 'لم يُستخدم'),
                h('td', { class: 'small' }, t.expires_at ? fmtDate(t.expires_at) : 'بدون انتهاء'),
                h('td', null, h('div', { class: 'row' },
                  h('button', { class: 'btn sm', type: 'button', onclick: async () => { const r = await act(() => api('POST', `/mcp/connector-keys/${t.id}/test`), null, out);
                    if (r) toast(r.ok ? `الاتصال فعّال: صلاحيات ${MCP_PRESET_AR[r.permission_preset] || r.permission_preset}${r.eligible ? '، مؤهل للعمل المجدول' : '، غير مؤهل للعمل المجدول'}` : (r.status === 'revoked' ? 'الاتصال ملغى' : 'الاتصال منتهي'), !r.ok); } }, icon('refresh'), 'اختبار'),
                  h('button', { class: 'btn sm', type: 'button', onclick: () => { edit.hidden = !edit.hidden; } }, 'تعديل'),
                  t.active ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { const warn = t.from_env
                      ? 'إلغاء اتصال Claude؟ هذا مفتاح MCP_TOKEN الأساسي: سيتوقف ربط Claude باللوحة فوراً ولن يعود بإعادة التشغيل، حتى تنشئ اتصال Claude جديداً من هنا أو تدوّر MCP_TOKEN في Coolify وتحدّث ربط Claude.'
                      : `إلغاء اتصال «${t.name}»؟ سيتوقف فوراً وحده دون غيره.`;
                    if (confirm(warn) && await act(() => api('POST', `/tokens/${t.id}/revoke`), 'أُلغي الاتصال', out)) paint(); } }, 'إلغاء') : null)));
              return [row, edit];
            }))))
            : h('p', { class: 'muted' }, 'لا توجد اتصالات بعد.')),
        conn ? h('section', { class: 'card' }, h('h2', null, 'المنفّذ والمرور'),
          executorScope(),
          h('p', { class: 'small muted' }, 'الإدارة هنا لأن المنفّذ اتصال MCP؛ وفي تبويب «المدونة والسوشال ميديا» ملخص فقط.'),
          fld('منفّذ العمل المجدول', workerSel, 'الاتصالات المؤهلة هي الفعّالة التي عندها صلاحية كتابة المحتوى.'),
          registry.length ? h('div', { class: 'table-responsive' }, h('table', { class: 'table' },
            h('thead', null, h('tr', null, ['المساعد', 'النوع', 'الوضع', 'الطريقة', 'مواعيد المرور', 'مواعيد الاحتياط', 'أمر المنصة', 'آخر فحص', 'آخر استلام'].map(x => h('th', null, x)))),
            h('tbody', null, registry.map(regRow))))
            : h('p', { class: 'muted small' }, 'لا توجد اتصالات مؤهلة بعد.'),
          pass.el, standby.el,
          h('details', null, h('summary', { class: 'small' }, 'كيف يعمل التبديل؟'),
            h('ul', { class: 'small' },
              h('li', null, 'عند تغيير المنفّذ تصدر اللوحة أمرين صريحين: للمساعد السابق «أنت موقّف، لا تكرر المرور حتى يتم تفعيلك»، وللجديد «أنت الآن مفعّل، عالج مرورك وفق مواعيدك المعتادة المخزنة».'),
              h('li', null, 'المساعد السابق يصير في وضع الاحتياط: يوقف مهمة مروره في حسابه عند وصول الأمر إليه، ولا يستهلك رصيده في مرور لا عمل فيه. إن أبقى فحص احتياط رخيصاً مرتين يومياً وصله أمر التفعيل عند إعادة تثبيته تلقائياً.'),
              h('li', null, 'المساعد الجديد إن كان رابط تشغيله مربوطاً وصله أمر التفعيل وبدأ فوراً. وإن لم يكن مربوطاً وصله الأمر عند فحصه القادم وعاد تلقائياً وفق مواعيده المخزنة، أو فعّل مهمة مروره في حسابه الآن خطوة واحدة ليبدأ فوراً.'),
              h('li', null, 'تسليم الأمر يكون عند فحص المساعد القادم أو فوراً عبر رابط تشغيله إن كان مربوطاً، ويؤكّد المساعد الاستلام في الفحص نفسه فيظهر وقته في الجدول. اللوحة لا تستطيع الدخول إلى حساب المزود وإيقاف مهمة فيه بنفسها، فالأمر يصل إلى المساعد وهو من يوقف مهمته.'))),
          h('details', null, h('summary', { class: 'small' }, 'نص مهمة المرور المجدول (ينسخ إلى مهمة كل مساعد، أياً كان)'),
            h('pre', { class: 'ct-body', dir: 'auto' }, AI_TASK),
            h('button', { class: 'btn primary sm', type: 'button', onclick: () => copy(AI_TASK) }, icon('copy'), 'نسخ النص')),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const before = conn.worker && conn.worker.token_id ? String(conn.worker.token_id) : '';
            if (workerSel.value !== before) {
              const prev = registry.find(e => String(e.connection_id) === before);
              const nextE = registry.find(e => String(e.connection_id) === workerSel.value);
              const lines = ['تأكيد تبديل المنفّذ:'];
              if (prev && nextE) lines.push(`سيصدر أمر إيقاف صريح إلى «${prev.name}»: أنت موقّف، لا تكرر المرور حتى يتم تفعيلك. يصله ${prev.instant_linked ? 'فوراً عبر رابط تشغيله' : 'عند فحصه القادم'}، فيوقف مهمة مروره في حسابه ويصير في وضع الاحتياط بفحص رخيص مرتين يومياً دون هدر رصيد.`);
              if (nextE) lines.push(`سيصدر أمر تفعيل صريح إلى «${nextE.name}»: أنت الآن مفعّل، عالج مرورك وفق مواعيدك المعتادة المخزنة. ${nextE.instant_linked ? 'رابط تشغيله مربوط، فيصله الأمر ويبدأ فوراً.' : 'يصله الأمر عند فحص الاحتياط القادم فيعود تلقائياً، أو فعّل مهمة مروره في حسابه الآن خطوة واحدة ليبدأ فوراً.'}`);
              if (!nextE) lines.push('سيُلغى التثبيت، وأي اتصال مؤهل يستلم العمل عند مروره القادم.');
              lines.push('اللوحة لا تدخل حساب المزود بنفسها: الأمر يصل إلى المساعد عند فحصه القادم أو فوراً عبر رابط تشغيله، وهو من يوقف مهمته أو يعيد تفعيلها.');
              if (!confirm(lines.join('\n\n'))) return;
            }
            const r = await act(() => api('PUT', '/content/connections', { worker: { token_id: workerSel.value ? Number(workerSel.value) : null, poll_times: pass.value(), standby_times: standby.value() } }), null, out);
            if (r) { toast(r.executor_change && r.executor_change.changed ? r.executor_change.resume : 'حُفظ المنفّذ والمرور.'); route(); }
          } }, 'حفظ المنفّذ والمرور'),
          h('p', { class: 'small muted' }, st.worker.last_pass_at ? ['آخر مرور: ', ctWhen(st.worker.last_pass_at)] : 'لم يُسجَّل مرور بعد.')) : null);
    };
    await paint();
    await ctConnections(main, ['claude']);
    await mcpCatalog(main);
    const acts = await assistantActionsCard(); if (acts) main.appendChild(acts);
  }
  async function aiApi(main, refresh) {
    const c = await api('GET', '/settings/claude' + (refresh ? '?refresh=1' : ''));
    const out = h('div');
    const en = h('input', { type: 'checkbox', checked: c.enabled });
    const key = secretInput(c.api_key, 'ai_claude.api_key', 'sk-ant-…');
    const MODEL_AR = { 'claude-opus-5-5': 'موصى به: أفضل توازن بين الجودة والتكلفة', 'claude-sonnet-5-5': 'أسرع وأقل تكلفة', 'claude-fable-5-2': 'الأعلى قدرة والأعلى تكلفة' };
    const EFF_AR = { low: 'منخفض (أسرع وأرخص)', medium: 'متوسط', high: 'عالٍ (موصى به)', xhigh: 'عالٍ جداً', max: 'أقصى (أبطأ وأغلى)' };
    const model = h('select', null, c.models.map(m => h('option', { value: m.id }, m.name + (MODEL_AR[m.id] ? ` (${MODEL_AR[m.id]})` : '')))); model.value = c.model;
    const eff = h('select', null, c.efforts.map(m => h('option', { value: m }, EFF_AR[m] || m))); eff.value = c.effort;
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
      const body = { enabled: en.checked, model: model.value, effort: eff.value }; if (key.value.trim()) body.api_key = key.value.trim();
      if (await act(() => api('PUT', '/settings/claude', body), 'حُفظت إعدادات Claude', out)) route(); } },
      h('div', { class: 'nx-row' }, h('h2', null, 'Claude API'), h('span', { class: 'spacer' }), h('span', { class: 'ct-tag ' + (c.enabled ? 'ok' : '') }, c.enabled ? 'مفعّل' : 'غير مفعّل')),
      h('p', null, 'هذا التبويب اختياري وخاص بـClaude وحده، ولا علاقة له باتصالات المساعدين أو بتنفيذ المحتوى المجدول. يتيح خيار «Claude API مباشرة» داخل زر «إنشاء بمساعدة مساعد» في صفحة الهبوط: تكتب وصفاً مختصراً للحملة، ويكتب Claude المسودة كاملة بنفس الأدوات والمعايير، ثم تراجعها وتنشرها أنت. وبدون هذا التبويب يذهب الطلب إلى المساعد المنفّذ عبر MCP.'),
      h('ol', { class: 'steps small' }, h('li', null, 'أنشئ مفتاحاً من ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Claude Console ← API Keys'), '.'),
        h('li', null, 'الصقه هنا واحفظ، ثم اضغط «اختبار الاتصال».'), h('li', null, 'التكلفة تُحتسب على حساب Claude Console حسب الاستخدام.')),
      out, h('label', { class: 'check' }, en, h('span', null, 'تفعيل Claude API في اللوحة')),
      fld('مفتاح Claude API', key, c.api_key.set ? 'المفتاح محفوظ ومشفّر، ولا يُعرض كاملاً أبداً.' : 'يُحفظ مشفّراً.'),
      h('div', { class: 'grid2' }, fld('النموذج', model, c.models_live ? `القائمة من Anthropic مباشرة، وأي نموذج جديد يظهر فيها تلقائياً. آخر تحديث ${RY(c.models_at, { hour: 'numeric', minute: '2-digit' })}.` : c.api_key.set ? `تعذر تحديث القائمة الآن: ${c.models_error}` : 'أضف المفتاح لتظهر كل النماذج المتاحة لحسابك.'), fld('مستوى التفكير', eff, 'الأعلى أدق وأبطأ وأغلى')),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'),
        c.api_key.set ? h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await act(() => api('POST', '/settings/claude/test', {}), null, out); if (r) toast(`الاتصال يعمل: ${r.name || r.model}`); } }, 'اختبار الاتصال') : null,
        c.api_key.set ? h('button', { class: 'btn', type: 'button', onclick: () => { location.hash = '#/ai?tab=api&refresh=1'; } }, icon('refresh'), 'تحديث النماذج') : null,
        c.api_key.set ? h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('حذف مفتاح Claude API وإيقاف الميزة؟') && await act(() => api('PUT', '/settings/claude', { clear_api_key: true, enabled: false }), 'حُذف المفتاح', out)) route(); } }, 'حذف المفتاح') : null),
      c.updated_by ? h('p', { class: 'small muted' }, `آخر تعديل: ${c.updated_by} · ${fmtDate(c.updated_at)}`) : null));
    const tk = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} مليون` : num(Math.round(n)));
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'استهلاك هذا الشهر من اللوحة'), c.usage_month.length ? h('div', { class: 'table-responsive' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, ['النموذج', 'المهام', 'رموز الإدخال', 'رموز الإخراج'].map(x => h('th', null, x)))), h('tbody', null, c.usage_month.map(u => h('tr', null, h('td', null, h('bdi', null, u.model)), h('td', null, num(u.jobs)), h('td', null, tk(u.input_tokens)), h('td', null, tk(u.output_tokens))))))) : h('p', { class: 'muted' }, 'لا يوجد استهلاك هذا الشهر.'),
      h('p', { class: 'small muted' }, 'يشمل ما بدأ من هذه اللوحة فقط. المبلغ والرصيد المتبقي في ', h('a', { href: 'https://console.anthropic.com/settings/billing', target: '_blank', rel: 'noopener' }, 'صفحة الفوترة في Claude Console'), '.')));
  }
  // ---------- landing design guide (owner 6.56) ----------
  // The owner's binding rules for every landing page: plain-language rules grouped in sections, each a
  // line with a level (إلزامي / موصى به / ممنوع) and an on/off switch. Every save is a new version.
  const GLV = { must: 'إلزامي', should: 'موصى به', never: 'ممنوع' };
  const GLV_HINT = { must: 'يجب تطبيقها في كل صفحة', should: 'تُطبَّق إلا لسبب يذكره المساعد في ملخصه', never: 'لا تحدث أبداً' };
  function guideChangeText(c) {
    if (!c || !Object.keys(c).length) return '—';
    const p = [];
    if (c.added && c.added.length) p.push(`أُضيفت ${num(c.added.length)} قاعدة`);
    if (c.edited && c.edited.length) p.push(`عُدّلت ${num(c.edited.length)}`);
    if (c.removed && c.removed.length) p.push(`حُذفت ${num(c.removed.length)}`);
    if (c.sections && c.sections.added && c.sections.added.length) p.push(`قسم جديد: ${c.sections.added.join('، ')}`);
    if (c.sections && c.sections.removed && c.sections.removed.length) p.push(`حُذف قسم: ${c.sections.removed.join('، ')}`);
    if (c.sections && c.sections.changed && c.sections.changed.length) p.push(`تعديل عنوان أو وصف: ${c.sections.changed.join('، ')}`);
    if (c.intro_changed) p.push('تعديل المقدمة');
    if (c.identity && c.identity.length) p.push(`قيم الهوية البصرية: ${num(c.identity.length)}`);
    if (c.form && c.form.length) p.push('معيار النموذج');
    if (!p.length && c.order_changed) p.push('إعادة ترتيب');
    return p.join(' · ') || '—';
  }
  function guideReadOnly(content) {
    return h('div', { class: 'gd-view' }, content.intro ? h('p', { class: 'gd-intro' }, content.intro) : null,
      content.sections.map((s, i) => h('div', { class: 'gd-vsec' }, h('h3', null, h('span', { class: 'gd-num' }, num(i + 1)), s.title), s.summary ? h('p', { class: 'small muted' }, s.summary) : null,
        h('ul', { class: 'gd-vlist' }, s.rules.map(r => h('li', { class: 'gd-lv-' + r.level + (r.on ? '' : ' gd-off') }, h('span', { class: 'gd-tag ' + r.level }, GLV[r.level]), h('span', null, r.text), r.on ? null : h('small', { class: 'muted' }, ' (معطّلة)')))))));
  }
  async function guideVersionDialog(v, current, editable) {
    const x = await act(() => api('GET', `/landing-guide/versions/${v.version}`)); if (!x) return;
    const c = v.changes || {};
    const list = (arr, label) => (arr && arr.length ? h('div', null, h('b', { class: 'small' }, label), h('ul', { class: 'small' }, arr.map(r => h('li', null, h('span', { class: 'gd-tag ' + r.level }, GLV[r.level]), ' ', r.text, h('span', { class: 'muted' }, ` (${r.section})`))))) : null);
    const body = [
      h('p', { class: 'small muted' }, v.version === 0 ? 'النسخة الأصلية المدمجة في المنصة.' : ['حُفظ بواسطة ', h('bdi', null, v.created_by), ' · ', h('bdi', null, fmtDate(v.created_at))], v.note ? h('span', null, ` · ${v.note}`) : null),
      v.version ? h('div', { class: 'gd-changes' }, list(c.added, 'قواعد أُضيفت'), list(c.edited, 'قواعد عُدّلت'), list(c.removed, 'قواعد حُذفت')) : null,
      guideReadOnly(x.content),
      h('details', null, h('summary', { class: 'small' }, 'النص الكامل كما يقرؤه المساعد'), h('pre', { class: 'gd-md', dir: 'auto' }, x.markdown)),
    ];
    if (editable && v.version !== current) {
      dialog(`الإصدار ${num(v.version)}`, body, async () => {
        if (!confirm(`استرجاع الإصدار ${v.version}؟ سيُحفظ كإصدار جديد، ويبقى كل ما قبله في السجل.`)) return null;
        const r = await api('POST', `/landing-guide/versions/${v.version}/restore`, {}); toast(`استُرجع الإصدار ${v.version}`); dirtyCheck = null; route(); return r;
      }, 'استرجاع هذا الإصدار');
    } else dialog(`الإصدار ${num(v.version)}`, body, async () => true, 'إغلاق');
  }
  // Visual identity (owner 6.61): the exact tokens of the campaign design system. Saved with the guide; they
  // generate /landing/_a/identity.css, so a change here changes every landing page, the /landing hub and /affiliate.
  const GD_GROUPS = [['هوية NX', ['brand', 'brand_2', 'accent', 'highlight', 'sky']], ['تدرج الأزرار والكلمة المميزة', ['grad_1', 'grad_2', 'grad_3']],
    ['النصوص والحدود', ['ink', 'ink_2', 'muted', 'line']], ['الخلفيات', ['canvas', 'surface', 'stage', 'stage_2']], ['ألوان الحالات', ['success', 'danger', 'warning']],
    ['أحجام العناوين والنص', ['h1_min', 'h1_max', 'h2_min', 'h2_max', 'body_size']], ['تباعد الأسطر', ['lh_h1_ar', 'lh_h2_ar', 'lh_body_ar', 'lh_h1_en', 'lh_body']], ['الاستدارة', ['radius', 'radius_sm']]];
  const GD_UNIT = { rem: 'rem', px: 'بكسل', '': '' };
  function guideIdentityCard(g, st, ro) {
    const T = new Map(g.tokens.map(t => [t.key, t]));
    st.identity = st.identity || clone(g.defaults.identity);
    const id = st.identity;
    // live preview: CSS custom properties set through the CSSOM (allowed by the panel CSP)
    const pv = h('div', { class: 'gd-pv', 'aria-hidden': 'true' },
      h('div', { class: 'gd-pv-stage' }, h('span', { class: 'gd-pv-eb' }, 'معاينة الهوية'), h('div', { class: 'gd-pv-h1' }, 'عنوان الواجهة ', h('span', { class: 'gd-pv-hl' }, 'بألوان NX')),
        h('p', null, 'هكذا تبدو العناوين والأزرار وبطاقة النموذج بالقيم الحالية.'), h('span', { class: 'gd-pv-btn' }, 'احجز العرض التوضيحي')),
      h('div', { class: 'gd-pv-card' }, h('div', { class: 'gd-pv-in' }, 'اسم العميل'), h('div', { class: 'gd-pv-in on' }, 'رقم الجوال'), h('div', { class: 'gd-pv-ok' }, h('span', null, '✓'), 'تم استلام طلبك')));
    const paint = () => { for (const t of g.tokens) pv.style.setProperty(t.css, t.kind === 'color' ? id[t.key] : id[t.key] + t.unit); };
    const input = (t) => {
      if (t.kind === 'color') {
        const txt = h('input', { type: 'text', class: 'ltr gd-hex', maxlength: 7, value: id[t.key], disabled: ro, 'aria-label': t.label });
        const pick = h('input', { type: 'color', class: 'gd-pick', value: id[t.key].toLowerCase(), disabled: ro, 'aria-label': t.label });
        pick.addEventListener('input', () => { id[t.key] = pick.value.toUpperCase(); txt.value = id[t.key]; paint(); });
        txt.addEventListener('input', () => { if (/^#[0-9a-f]{6}$/i.test(txt.value)) { id[t.key] = txt.value.toUpperCase(); pick.value = txt.value.toLowerCase(); paint(); } });
        return h('div', { class: 'gd-tok' }, h('div', { class: 'gd-tok-l' }, h('b', null, t.label), h('small', { class: 'muted mono' }, t.css)), h('div', { class: 'gd-tok-i' }, pick, txt));
      }
      const n = h('input', { type: 'number', class: 'ltr', step: t.unit === 'px' ? 1 : 0.01, min: t.min, max: t.max, value: id[t.key], disabled: ro, 'aria-label': t.label,
        oninput: (e) => { id[t.key] = e.target.value === '' ? '' : Number(e.target.value); paint(); } });
      return h('div', { class: 'gd-tok' }, h('div', { class: 'gd-tok-l' }, h('b', null, t.label), h('small', { class: 'muted' }, `من ${t.min} إلى ${t.max} ${GD_UNIT[t.unit]}`)), h('div', { class: 'gd-tok-i' }, n));
    };
    const card = h('section', { class: 'card gd-idc', id: 'gd-identity' },
      h('div', { class: 'gd-sec-head' }, h('span', { class: 'gd-num' }, icon('adjustments')), h('h2', { class: 'gd-title' }, 'الهوية البصرية: القيم الدقيقة')),
      h('p', { class: 'small muted' }, 'هذه القيم تبني تصميم كل صفحات الهبوط وصفحة /landing وصفحة المسوقين مباشرة، ويقرؤها المساعد كما هي. أي تعديل يُحفظ مع الدليل كإصدار جديد ويظهر في الصفحات المنشورة خلال دقائق. اللون الأصفر وما يشبهه مرفوض تلقائياً.'),
      h('div', { class: 'gd-idg' }, h('div', { class: 'gd-toks' }, GD_GROUPS.map(([label, keys]) => h('div', { class: 'gd-tgrp' }, h('h3', null, label), keys.map(k => input(T.get(k)))))), pv),
      ro ? null : h('button', { class: 'btn sm', type: 'button', onclick: () => { if (confirm('إرجاع كل القيم إلى قيم التصميم الأصلية؟ لن تُحفظ حتى تضغط «حفظ كإصدار جديد».')) { Object.assign(id, clone(g.defaults.identity)); const n = guideIdentityCard(g, st, ro); card.replaceWith(n); } } }, icon('refresh'), 'إرجاع القيم الأصلية'));
    paint();
    return card;
  }
  // Request / booking form standard (owner 6.61): checked by the platform when Claude creates or attaches a form and before publishing.
  function guideFormCard(g, st, ro) {
    st.form = st.form || clone(g.defaults.form);
    const f = st.form; const L = g.form_limits;
    const sw = (k, label, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f[k], disabled: ro, onchange: (e) => { f[k] = e.target.checked; if (k === 'email_required') emailTag.textContent = f[k] ? 'إلزامي' : 'اختياري'; } }),
      h('span', null, h('b', null, label), hint ? h('div', { class: 'small text-secondary' }, hint) : null));
    const num2 = (k, rng, label, hint) => fld(label, h('input', { type: 'number', class: 'ltr', min: rng[0], max: rng[1], value: f[k], disabled: ro, oninput: (e) => { f[k] = Number(e.target.value); } }), hint);
    const emailTag = h('span', { class: 'gd-tag must' }, f.email_required ? 'إلزامي' : 'اختياري');
    return h('section', { class: 'card gd-idc', id: 'gd-form' },
      h('div', { class: 'gd-sec-head' }, h('span', { class: 'gd-num' }, icon('forms')), h('h2', { class: 'gd-title' }, 'معيار نموذج الطلب أو الحجز')),
      h('p', { class: 'small muted' }, 'لكل صفحة هبوط نموذج خاص بها. المنصة تفحص كل نموذج بهذا المعيار: لا يستطيع المساعد إنشاء أو ربط نموذج مخالف، ولا تُنشر صفحة نموذجها مخالف. التفاصيل المكتوبة في قسم «نموذج الطلب أو الحجز» أدناه.'),
      h('h3', { class: 'gd-sub' }, 'الحقول الأساسية (أول النموذج وبهذا الترتيب)'),
      h('ol', { class: 'gd-base' }, g.base_fields.map(b => h('li', null, h('b', null, b.ar), h('small', { class: 'muted mono' }, b.key), b.key === 'email' ? emailTag : h('span', { class: 'gd-tag must' }, 'إلزامي')))),
      h('p', { class: 'small muted' }, 'ثم حقول مخصصة تناسب الخدمة، مثل نوع النشاط أو النظام الحالي أو عدد الفروع، وحقل «التفاصيل» الاختياري في الآخر.'),
      sw('email_required', 'البريد الإلكتروني إلزامي', 'إذا أوقفته يبقى حقل البريد في النموذج لكن اختيارياً.'),
      h('div', { class: 'nx-grid2' }, num2('min_custom_fields', L.min_custom, 'أقل عدد للحقول المخصصة', `من ${L.min_custom[0]} إلى ${L.min_custom[1]}.`), num2('max_fields', L.max_fields, 'أقصى عدد لكل الحقول', `من ${L.max_fields[0]} إلى ${L.max_fields[1]}. الأقل أفضل للتحويل.`)),
      sw('require_privacy_note', 'ملاحظة الخصوصية إلزامية تحت النموذج', 'سطر قصير برابط سياسة الخصوصية.'),
      h('h3', { class: 'gd-sub' }, 'تأكيد الإرسال'),
      h('div', { class: 'gd-done' }, h('span', { class: 'gd-done-ic' }, '✓'), h('b', null, 'تم استلام طلبك'), h('span', { class: 'small muted' }, 'رسالة النجاح الخاصة بالنموذج'), h('span', { class: 'gd-done-ref mono' }, 'رقم الطلب  NX-R-1042')),
      h('p', { class: 'small muted' }, 'مكوّن واحد لكل الصفحات، مأخوذ من أول صفحة هبوط (الربط مع فاتورة): علامة صح متحركة، عنوان، رسالة النجاح، رقم الطلب، داخل نفس بطاقة النموذج.'),
      h('div', { class: 'nx-row' }, sw('success_sound', 'صوت تنبيه عند نجاح الإرسال', 'نغمة قصيرة من ثلاث نوتات، بلا ملف صوتي.'),
        h('button', { class: 'btn sm', type: 'button', onclick: guideChime }, icon('player-play'), 'استمع للصوت')));
  }
  // the same chime as landing.js (Web Audio API)
  function guideChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)(); const now = ctx.currentTime;
      [[587.33, 0, 0.35], [880.00, 0.10, 0.45], [1174.66, 0.22, 0.55]].forEach(([fq, at, len]) => {
        const o = ctx.createOscillator(); const gn = ctx.createGain(); o.type = 'sine'; o.frequency.value = fq; o.connect(gn); gn.connect(ctx.destination);
        gn.gain.setValueAtTime(0, now + at); gn.gain.linearRampToValueAtTime(0.18, now + at + 0.02); gn.gain.exponentialRampToValueAtTime(0.001, now + at + len);
        o.start(now + at); o.stop(now + at + len);
      });
    } catch (e) { /* audio blocked */ }
  }
  async function settingsGuide(main) {
    const g = await api('GET', '/landing-guide');
    const ed = g.editable; const L = g.limits;
    const st = clone(g.content); const base = JSON.stringify(st);
    dirtyCheck = () => JSON.stringify(st) !== base;
    const s = g.stats;
    // 1. status and how it works
    main.appendChild(h('div', { class: 'card gd-status' },
      h('div', { class: 'gd-status-top' }, h('div', null, h('div', { class: 'small muted' }, 'الإصدار المعتمد الآن'), h('div', { class: 'gd-ver' }, `الإصدار ${num(g.version)}`),
        h('div', { class: 'small muted' }, g.builtin ? 'النسخة الأصلية: لم يُعدَّل الدليل بعد' : ['آخر تعديل: ', h('bdi', null, g.updated_by), ' · ', h('bdi', null, fmtDate(g.updated_at))])),
        h('div', { class: 'gd-counts' }, ['must', 'never', 'should'].map(k => h('div', { class: 'gd-count ' + k }, h('b', null, num(s[k])), h('span', null, GLV[k]))),
          s.rules > s.active ? h('div', { class: 'gd-count off' }, h('b', null, num(s.rules - s.active)), h('span', null, 'معطّلة')) : null)),
      h('p', null, 'هذا الدليل هو المرجع الوحيد لتصميم وكتابة صفحات الهبوط. أي مساعد متصل بالمنصة يقرؤه إلزامياً قبل إنشاء صفحة، وزر «إنشاء بمساعدة مساعد» داخل اللوحة يوجّه الطلب إلى المنفّذ المثبّت أو من تختاره. أي تعديل تحفظه يصل إلى المساعدين فوراً.'),
      h('ul', { class: 'gd-legend small' }, ['must', 'should', 'never'].map(k => h('li', null, h('span', { class: 'gd-tag ' + k }, GLV[k]), ' ', GLV_HINT[k]))),
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: async () => { const x = await act(() => api('GET', `/landing-guide/versions/${g.version}`)); if (x) dialog('ما يقرؤه المساعد الآن', [h('p', { class: 'small muted' }, 'القواعد المعطّلة لا تظهر للمساعد.'), h('pre', { class: 'gd-md', dir: 'auto' }, x.markdown)], async () => true, 'إغلاق'); } }, icon('eye'), 'معاينة ما يقرؤه المساعد'),
        h('a', { class: 'btn', href: '#gd-history', onclick: (e) => { e.preventDefault(); document.getElementById('gd-history').scrollIntoView({ behavior: 'smooth' }); } }, icon('history'), 'سجل الإصدارات'))));

    if (!ed) {
      main.appendChild(h('div', { class: 'card' }, h('p', { class: 'small muted' }, 'للعرض فقط: التعديل لمن يملك صلاحية إدارة الإعدادات.'), guideReadOnly(st)));
      main.appendChild(guideIdentityCard(g, st, true));
      main.appendChild(guideFormCard(g, st, true));
    } else {
      // 2. the editor: intro, then one card per section
      // grow each rule box to its text (CSSOM style, allowed by the panel CSP)
      const fit = (ta) => { if (!ta.isConnected) return; ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
      const intro = h('textarea', { rows: 3, class: 'gd-intro-ta', maxlength: L.intro, value: st.intro, oninput: (e) => { st.intro = e.target.value; fit(e.target); } });
      main.appendChild(h('div', { class: 'card' }, h('h2', null, 'المقدمة'), fld('ماذا يجب أن يعرف المساعد قبل أي شيء؟', intro, 'تظهر في أعلى الدليل.')));
      requestAnimationFrame(() => fit(intro));
      // 2b. the structured blocks (owner 6.61): exact identity values that build every page, and the request form standard
      main.appendChild(guideIdentityCard(g, st));
      main.appendChild(guideFormCard(g, st));
      const secsBox = h('div');
      const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; };
      const ib = (ic, label, fn, cls) => h('button', { class: 'btn sm gd-ib' + (cls ? ' ' + cls : ''), type: 'button', title: label, 'aria-label': label, onclick: fn }, icon(ic));
      const draw = (focus) => {
        clear(secsBox);
        st.sections.forEach((sec, si) => {
          const rulesBox = h('div', { class: 'gd-rules' });
          sec.rules.forEach((r, ri) => {
            const lv = h('select', { class: 'gd-lv', 'aria-label': 'نوع القاعدة', onchange: (e) => { r.level = e.target.value; row.className = `gd-rule gd-lv-${r.level}${r.on ? '' : ' gd-off'}`; } },
              Object.entries(GLV).map(([k, l]) => h('option', { value: k }, l))); lv.value = r.level;
            const ta = h('textarea', { rows: 2, maxlength: L.text, value: r.text, placeholder: 'اكتب القاعدة بجملة واضحة، مثل: لا تستخدم اللون الأصفر.', 'aria-label': 'نص القاعدة', oninput: (e) => { r.text = e.target.value; fit(e.target); } });
            const on = h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; row.className = `gd-rule gd-lv-${r.level}${r.on ? '' : ' gd-off'}`; } });
            const row = h('div', { class: `gd-rule gd-lv-${r.level}${r.on ? '' : ' gd-off'}` },
              h('div', { class: 'gd-rule-side' }, lv, h('label', { class: 'gd-on small' }, on, h('span', null, 'مفعّلة'))),
              ta,
              h('div', { class: 'gd-tools' }, ib('chevron-up', 'لأعلى', () => { if (move(sec.rules, ri, -1)) draw(); }), ib('chevron-down', 'لأسفل', () => { if (move(sec.rules, ri, 1)) draw(); }),
                ib('trash', 'حذف القاعدة', () => { if (!r.text.trim() || confirm(`حذف القاعدة؟\n\n${r.text}`)) { sec.rules.splice(ri, 1); draw(); } }, 'danger')));
            rulesBox.appendChild(row); requestAnimationFrame(() => fit(ta));
            if (focus && focus === r) setTimeout(() => ta.focus());
          });
          const title = h('input', { type: 'text', class: 'gd-title', maxlength: L.title, value: sec.title, 'aria-label': 'عنوان القسم', oninput: (e) => { sec.title = e.target.value; } });
          const sum = h('input', { type: 'text', maxlength: L.summary, value: sec.summary, placeholder: 'وصف قصير للقسم (اختياري)', 'aria-label': 'وصف القسم', oninput: (e) => { sec.summary = e.target.value; } });
          secsBox.appendChild(h('section', { class: 'card gd-sec' },
            h('div', { class: 'gd-sec-head' }, h('span', { class: 'gd-num' }, num(si + 1)), title,
              h('div', { class: 'gd-tools' }, ib('chevron-up', 'نقل القسم لأعلى', () => { if (move(st.sections, si, -1)) draw(); }), ib('chevron-down', 'نقل القسم لأسفل', () => { if (move(st.sections, si, 1)) draw(); }),
                ib('trash', 'حذف القسم', () => { if (confirm(`حذف قسم «${sec.title}» وكل قواعده (${sec.rules.length})؟ يمكنك استرجاعه لاحقاً من سجل الإصدارات.`)) { st.sections.splice(si, 1); draw(); } }, 'danger'))),
            sum, rulesBox,
            h('button', { class: 'btn sm gd-add', type: 'button', onclick: () => { const r = { id: '', level: 'must', text: '', on: true }; sec.rules.push(r); draw(r); } }, icon('plus'), 'إضافة قاعدة')));
          if (focus && focus === sec) setTimeout(() => title.focus());
        });
      };
      draw();
      main.appendChild(secsBox);
      addEventListener('resize', () => { fit(intro); secsBox.querySelectorAll('.gd-rule textarea').forEach(fit); });
      main.appendChild(h('button', { class: 'btn gd-add-sec', type: 'button', onclick: () => { const sec = { key: '', title: 'قسم جديد', summary: '', rules: [{ id: '', level: 'must', text: '', on: true }] }; st.sections.push(sec); draw(sec); } }, icon('plus'), 'إضافة قسم جديد'));
      // 3. sticky save bar
      const note = h('input', { type: 'text', maxlength: 300, placeholder: 'ما الذي غيّرته؟ (اختياري، يظهر في السجل)', 'aria-label': 'ملاحظة التعديل' });
      const out = h('div');
      // the save bar appears only while there are unsaved edits, so it never hides the page on a phone
      const bar = h('div', { class: 'gd-bar gd-idle', role: 'region', 'aria-label': 'حفظ التعديلات' });
      const syncBar = () => bar.classList.toggle('gd-idle', !(dirtyCheck && dirtyCheck()));
      main.addEventListener('input', syncBar); main.addEventListener('change', syncBar); main.addEventListener('click', () => setTimeout(syncBar));
      main.appendChild(add(bar, [out, h('div', { class: 'gd-bar-in' }, h('span', { class: 'gd-bar-t small' }, icon('alert-triangle'), 'تعديلات غير محفوظة'), note,
        h('button', { class: 'btn', type: 'button', onclick: () => { if (!dirtyCheck() || confirm('تجاهل كل التعديلات غير المحفوظة؟')) { dirtyCheck = null; route(); } } }, 'تراجع'),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          const r = await act(() => api('PUT', '/landing-guide', { content: st, note: note.value, expected_version: g.version }), null, out);
          if (r) { toast(`حُفظ الدليل: الإصدار ${r.version}، ويقرؤه المساعد من الآن`); dirtyCheck = null; route(); } } }, icon('check'), 'حفظ كإصدار جديد'))]));
      // 4. enforcement
      const enf = h('input', { type: 'checkbox', checked: g.settings.enforce });
      const hrs = h('input', { type: 'number', class: 'ltr', min: g.hours[0], max: g.hours[1], value: g.settings.read_valid_hours });
      const out2 = h('div');
      main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); await act(() => api('PUT', '/landing-guide/settings', { enforce: enf.checked, read_valid_hours: Number(hrs.value) }), 'حُفظ', out2); } },
        h('h2', null, 'الإلزام'), out2,
        h('label', { class: 'check' }, enf, h('span', null, h('b', null, 'منع إنشاء أي صفحة هبوط عبر MCP قبل قراءة الإصدار الحالي من الدليل'),
          h('div', { class: 'small text-secondary' }, 'إذا حاول المساعد الإنشاء دون قراءة الدليل يُرفض الطلب برسالة تطلب منه قراءته أولاً. يُنصح بإبقائه مفعّلاً.'))),
        h('div', { class: 'nx-grid2' }, fld('صلاحية القراءة (بالساعات)', hrs, `بعدها يجب على المساعد قراءة الدليل من جديد. الافتراضي 24، من ${g.hours[0]} إلى ${g.hours[1]}.`), h('div')),
        h('button', { class: 'btn primary', type: 'submit' }, 'حفظ')));
    }
    // 5. history
    const hist = await api('GET', '/landing-guide/versions');
    main.appendChild(h('div', { class: 'card raw', id: 'gd-history' }, h('div', { class: 'card-header' }, h('h2', { class: 'card-title' }, 'سجل الإصدارات')),
      h('div', { class: 'table-responsive' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'الإصدار'), h('th', null, 'متى ومن'), h('th', null, 'ما تغيّر'), h('th', null, ''))),
        h('tbody', null, hist.items.map(v => h('tr', null,
          h('td', null, h('b', null, num(v.version)), v.version === hist.current ? h('div', null, badge('active', 'المعتمد')) : null),
          h('td', { class: 'small' }, v.version === 0 ? 'مدمجة في المنصة' : [h('div', null, fmtDate(v.created_at)), h('div', { class: 'muted' }, v.created_by)]),
          h('td', { class: 'small' }, v.restored_from != null ? h('div', null, badge('scheduled', `استرجاع الإصدار ${v.restored_from}`)) : null, v.version ? guideChangeText(v.changes) : 'نقطة البداية', v.note && v.restored_from == null ? h('div', { class: 'muted' }, v.note) : null),
          h('td', null, h('button', { class: 'btn sm', type: 'button', onclick: () => guideVersionDialog(v, hist.current, ed) }, icon('eye'), ed && v.version !== hist.current ? 'عرض واسترجاع' : 'عرض'))))))),
      h('p', { class: 'small muted gd-foot' }, 'لا يُحذف أي إصدار. الاسترجاع يحفظ نسخة جديدة، وكل حفظ مسجّل في سجل التدقيق.')));
  }
  // What Claude can do through MCP: every permission, whether the default identity has it, and its tools.
  const PERM_AR = { 'commands.send': 'إرسال طلب حر من صفحة الأوامر', 'content.read': 'قراءة خطة المدونة والسوشال وتعليماتها وسجلها', 'content.write': 'تخطيط المحتوى وجدولته وتسليمه واقتراح التعليمات', 'content.approve': 'اعتماد المحتوى أو إعادته', 'content.manage': 'تعديل التعليمات المعتمدة وربط المنصات', 'pricing.read': 'قراءة أسعار الخدمات وباقاتها', 'pricing.write': 'اقتراح تعديل الأسعار والباقات', 'pricing.publish': 'نشر الأسعار في الصفحات',
    'site.read': 'قراءة صفحات الموقع ومسوداتها وسجل نسخها', 'site.write': 'استيراد صفحات الموقع وتعديل مسوداتها', 'site.publish': 'نشر صفحات الموقع', 'landing.read': 'قراءة صفحات الهبوط والمعاينة وفحص الجودة', 'landing.write': 'إنشاء وتعديل مسودات صفحات الهبوط', 'landing.publish': 'نشر وجدولة وإيقاف وأرشفة الصفحات، ونشر صفحة المسوقين',
    'hub.manage': 'صفحة /landing وتصنيفاتها والحملات المميزة', 'campaigns.read': 'قراءة الحملات', 'campaigns.write': 'إنشاء وتعديل الحملات', 'knowledge.read': 'قراءة معلومات الشركة المعتمدة',
    'knowledge.write': 'اقتراح معلومات جديدة (تنتظر اعتمادك)', 'knowledge.approve': 'اعتماد المعلومات كحقائق', 'media.write': 'تسجيل الصور والوسائط', 'tracking.read': 'قراءة روابط التتبع والإحصائيات',
    'tracking.write': 'إنشاء وتعديل روابط التتبع', 'forms.read': 'قراءة النماذج', 'forms.write': 'إنشاء وتعديل وأرشفة النماذج', 'leads.read': 'قراءة العملاء المحتملين', 'leads.write': 'تحديث العملاء المحتملين وتعيينهم وتسجيلهم',
    'customers.read': 'قراءة العملاء والفرص', 'customers.write': 'تحويل العميل المحتمل لعميل وتحديث الفرص', 'affiliates.read': 'قراءة المسوقين وصفحة البرنامج', 'affiliates.manage': 'قبول وإيقاف المسوقين، الأكواد، المجموعات، جمهور الصفحات',
    'referrals.read': 'قراءة الإحالات', 'referrals.manage': 'حسم نزاعات الإحالات', 'payments.read': 'قراءة المدفوعات', 'payments.record': 'تسجيل دفعة معلّقة', 'payments.confirm': 'تأكيد واسترداد المدفوعات',
    'commissions.read': 'قراءة العمولات والأرصدة', 'commissions.manage': 'قواعد العمولة', 'commissions.approve': 'اعتماد وعكس العمولات', 'commissions.pay': 'تسجيل صرف العمولات',
    'notifications.manage': 'قواعد الإشعارات', 'analytics.read': 'التحليلات والتقارير', 'integrations.manage': 'الـ Webhooks والتكاملات', 'settings.manage': 'الإعدادات غير السرية: التواصل، البكسلات، التتبع، العملاء المحتملين، برنامج المسوقين وصفحته وشروطه',
    'users.manage': 'المستخدمون والأدوار ومفاتيح الوصول', 'audit.read': 'سجل التدقيق' };
  async function mcpCatalog(main) {
    const cat = await api('GET', '/mcp-catalog');
    const on = cat.items.filter(p => p.ai_agent).length;
    const rows = cat.items.map(p => h('tr', null,
      h('td', null, h('div', null, PERM_AR[p.key] || p.description), h('div', { class: 'small muted ltr' }, p.key)),
      h('td', null, p.ai_agent ? badge('active', 'مسموح') : badge(p.is_financial ? 'suspended' : 'draft', p.is_financial ? 'مالي: لا' : 'لا')),
      h('td', { class: 'small' }, p.tools.length ? h('details', null, h('summary', null, `${p.tools.length} أداة`), h('ul', { class: 'small' }, p.tools.map(x => h('li', null, h('bdi', { class: 'mono' }, x.name), ' ', h('span', { class: 'muted ltr' }, x.description))))) : h('span', { class: 'muted' }, '—'))));
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'صلاحيات اتصالات MCP'),
      h('p', null, `فيه ${cat.tool_count} أداة. هوية «MCP agent» الافتراضية عندها ${on} صلاحية من ${cat.items.length}: يدير المحتوى والنشر وصفحة المسوقين والعملاء والمسوقين والإعدادات غير السرية.`),
      h('ul', { class: 'small' }, h('li', null, 'المالية للقراءة فقط: لا يسجّل ولا يؤكد مدفوعات، ولا يعتمد أو يصرف عمولات، ولا يغيّر قواعدها.'),
        h('li', null, 'تبقى عندك: المستخدمون ومفاتيح الوصول، واعتماد معلومات الشركة (حتى لا يعتمد المساعد ادعاءات كتبها بنفسه).'),
        h('li', null, 'لا توجد أداة MCP للمفاتيح السرية (البريد، التخزين، Tap، Claude API، سياسة الأمان).'),
        h('li', null, 'بوابة الجودة تمنع نشر أي صفحة فيها روابط مكسورة أو ادعاءات غير معتمدة، وكل عملية تُسجَّل في سجل التدقيق.')),
      h('details', null, h('summary', { class: 'small' }, 'عرض كل الصلاحيات والأدوات'), h('div', { class: 'table-responsive' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'الصلاحية'), h('th', null, 'الهوية الافتراضية'), h('th', null, 'الأدوات'))), h('tbody', null, rows))))));
  }
  async function settingsPayments(main) {
    const t = await api('GET', '/settings/tap');
    const out = h('div');
    const en = h('input', { type: 'checkbox', checked: t.enabled });
    let mode = t.mode;
    const modeBox = h('div', { class: 'mode', role: 'radiogroup', 'aria-label': 'بيئة الدفع' });
    const paintMode = () => modeBox.querySelectorAll('label').forEach(l => l.classList.toggle('on', l.dataset.m === mode));
    for (const [m, l] of [['test', 'تجريبية (Test)'], ['live', 'حقيقية (Live)']]) {
      const r = h('input', { type: 'radio', name: 'tapmode', value: m, checked: m === mode, onchange: () => { mode = m; paintMode(); } });
      const lab = h('label', null, r, l); lab.dataset.m = m; modeBox.appendChild(lab);
    }
    paintMode();
    const side = (m) => {
      const pk = h('input', { type: 'text', class: 'ltr', autocomplete: 'off', value: t[m].public_key, placeholder: `pk_${m}_…` });
      const sk = secretInput(t[m].secret_key, `tap.${m}.secret_key`, `sk_${m}_…`);
      return { pk, sk, el: h('fieldset', null, h('legend', null, m === 'test' ? 'مفاتيح البيئة التجريبية' : 'مفاتيح البيئة الحقيقية', ' ', t.ready[m] ? badge('ready') : null),
        h('div', { class: 'grid2' }, fld('المفتاح العام (Public key)', pk), fld('المفتاح السري (Secret key)', sk, 'يُحفظ مشفّراً ولا يُعرض كاملاً'))) };
    };
    const T1 = side('test'); const L1 = side('live');
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
      if (mode === 'live' && t.mode !== 'live' && !confirm('التحويل للبيئة الحقيقية يعني أن روابط الدفع الجديدة تخصم مبالغ حقيقية، وأن الدفعات المكتملة تُؤكَّد وتُحتسب عليها العمولات. متابعة؟')) return;
      const body = { enabled: en.checked, mode, test: { public_key: T1.pk.value.trim() }, live: { public_key: L1.pk.value.trim() } };
      if (T1.sk.value.trim()) body.test.secret_key = T1.sk.value.trim(); if (L1.sk.value.trim()) body.live.secret_key = L1.sk.value.trim();
      if (await act(() => api('PUT', '/settings/tap', body), 'حُفظت إعدادات Tap', out)) route(); } },
      h('div', { class: 'row' }, h('h2', null, 'بوابة الدفع Tap'), h('span', { class: 'spacer' }), t.enabled ? badge(t.mode) : badge('archived')),
      h('p', { class: 'small muted' }, 'تُنشئ من صفحة أي دفعة معلّقة رابط دفع Tap ترسله للعميل. تأكيد الدفع يأتي من Tap مباشرة (webhook موثّق بالتوقيع)، وليس من رجوع العميل للموقع.'),
      out, h('label', { class: 'check' }, en, h('span', null, 'تفعيل الدفع الإلكتروني عبر Tap')),
      h('div', { class: 'f' }, h('span', null, 'البيئة الحالية'), modeBox, h('small', null, 'التجريبية: بطاقات اختبار بدون خصم، والدفعة لا تُؤكَّد ولا تُحتسب عليها عمولة. الحقيقية: خصم فعلي وتأكيد تلقائي.')),
      T1.el, L1.el,
      h('details', { class: 'adv' }, h('summary', null, 'من أين أحصل على المفاتيح؟'), h('ol', { class: 'steps small' },
        h('li', null, 'ادخل لوحة Tap ← goSell / Developers ← API Keys.'), h('li', null, 'انسخ المفتاحين التجريبيين (pk_test و sk_test) وابدأ بهما.'),
        h('li', null, 'بعد اعتماد حسابك من Tap، انسخ المفتاحين الحقيقيين (pk_live و sk_live) وحوّل البيئة إلى «حقيقية».'),
        h('li', null, 'رابط الإشعارات يُرسل تلقائياً مع كل عملية، ولا يحتاج إعداداً في لوحة Tap. للعلم هو:'), copyRow(t.webhook_url),
        h('li', null, 'يعود العميل بعد الدفع إلى: ', h('span', { class: 'mono' }, t.return_url)))),
      h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'),
      t.updated_by ? h('p', { class: 'small muted' }, `آخر تعديل: ${t.updated_by} · ${fmtDate(t.updated_at)}`) : null));
    const fs = await api('GET', '/finance/settings').catch(() => null);
    if (fs) {
      const minS = h('input', { type: 'text', dir: 'ltr', inputmode: 'decimal', value: fs.min_success_payment }); const four = h('input', { type: 'checkbox', checked: !!fs.four_eyes });
      const cur = h('input', { type: 'text', dir: 'ltr', maxlength: 3, value: fs.default_currency }); const o3 = h('div');
      main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); act(() => api('PUT', '/finance/settings', { min_success_payment: minS.value || '0', four_eyes: four.checked, default_currency: cur.value.toUpperCase() }), 'حُفظت', o3); } },
        h('h2', null, 'قواعد المالية'), o3,
        h('div', { class: 'grid2' }, fld('أقل صافي دفعة يجعل الإحالة ناجحة', minS, '0 = أول دفعة مؤكدة غير صفرية'), fld('العملة الافتراضية', cur, 'رمز من 3 أحرف، مثل SAR')),
        h('label', { class: 'check' }, four, h('span', null, 'مبدأ الشخصين: من يسجّل الدفعة لا يؤكدها')),
        can('settings.manage') ? h('button', { class: 'btn primary', type: 'submit' }, 'حفظ') : null));
    }
  }
  async function settingsLeads(main) {
    if (!can('leads.read')) return main.appendChild(h('p', { class: 'muted' }, 'لا تملك صلاحية هذا القسم.'));
    const ls = await api('GET', '/leads/settings'); const out4 = h('div');
    const num = (k, min, max) => h('input', { type: 'number', min, max, value: ls[k] });
    const f = { max_submissions_per_10min: num('max_submissions_per_10min', 1, 100), min_fill_ms: num('min_fill_ms', 0, 30000), duplicate_window_days: num('duplicate_window_days', 1, 365), whatsapp_ref_days: num('whatsapp_ref_days', 1, 365) };
    main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); act(() => api('PUT', '/leads/settings', Object.fromEntries(Object.entries(f).map(([k, el]) => [k, Number(el.value)]))), 'حُفظت', out4); } },
      h('h2', null, 'استقبال العملاء المحتملين'), out4,
      h('div', { class: 'grid2' }, fld('أقصى إرسال من نفس الشبكة كل 10 دقائق', f.max_submissions_per_10min, 'حماية من الإرسال المتكرر'), fld('أقل وقت لتعبئة النموذج (ملّي ثانية)', f.min_fill_ms, 'الأسرع منه يُعتبر آلياً'),
        fld('مدة دمج المكرر (أيام)', f.duplicate_window_days, 'نفس البريد أو الجوال خلالها يُضاف للسجل المفتوح'), fld('عمر مرجع واتساب (أيام)', f.whatsapp_ref_days, 'عند تسجيل المحادثة يدوياً')),
      can('settings.manage') ? h('button', { class: 'btn primary', type: 'submit' }, 'حفظ') : null));
  }
  async function settingsNotifications(main) {
    if (!can('notifications.manage')) return main.appendChild(h('p', { class: 'muted' }, 'لا تملك صلاحية هذا القسم.'));
    {
      const nr = await api('GET', '/notification-rules');
      const roles = can('users.manage') ? ((await cached('roles', '/roles')).items || []) : ['super_admin', 'marketing_manager', 'marketing_editor', 'sales_agent', 'finance_manager', 'finance_viewer'].map(k => ({ key: k, name: k }));
      const EV = { 'request.received': 'طلب جديد من نموذج', 'request.reply': 'رد العميل على رسالة', 'request.stale': 'تذكير بمتابعة طلب', 'lead.stale': 'تذكير بمتابعة عميل محتمل', 'request.email_problem': 'رسالتنا للعميل لم تصل', 'lead.created': 'عميل محتمل جديد (يدوي)', 'lead.reply': 'رد العميل المحتمل على رسالة بريد', 'lead.email_problem': 'رسالتنا للعميل المحتمل لم تصل', 'lead.reminder': 'تذكير شخصي بمتابعة عميل محتمل', 'referral.registered': 'إحالة جديدة من مسوق', 'affiliate.registered': 'طلب انضمام مسوق جديد', 'command.done': 'اكتمل طلب من صفحة الأوامر', 'content.problem': 'مشكلة في تشغيل المحتوى أو نشره', 'content.review': 'محتوى ينتظر الاعتماد', 'executor.changed': 'تبديل منفّذ المحتوى', 'payment.recorded': 'دفعة جديدة', 'referral.successful': 'إحالة ناجحة', 'commission.created': 'عمولة جديدة', 'withdrawal.requested': 'طلب سحب جديد', 'withdrawal.approved': 'اعتماد طلب سحب', 'withdrawal.rejected': 'رفض طلب سحب', 'withdrawal.paid': 'صرف طلب سحب', 'withdrawal.cancelled': 'إلغاء طلب سحب', 'health.problem': 'مشكلة حالة المنصة', 'backup.problem': 'فشل النسخ الاحتياطي', 'media.orphan_expiring': 'ملف يتيم سيُحذف' };
      { // Automatic stale-reminder settings (owner 6.136): frequency, spacing, cap, off.
        const rs = nr.reminder_settings || { enabled: true, lead_idle_days: 7, request_new_business_days: 1, repeat_days: 1, max_reminders: 0 };
        const outR = h('div');
        const en = h('input', { type: 'checkbox', checked: rs.enabled !== false });
        const numR = (k, min, max) => h('input', { type: 'number', min, max, step: 1, value: rs[k] });
        const fR = { lead_idle_days: numR('lead_idle_days', 1, 365), request_new_business_days: numR('request_new_business_days', 1, 30),
          repeat_days: numR('repeat_days', 1, 365), max_reminders: numR('max_reminders', 0, 100) };
        main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault();
          act(() => api('PUT', '/notification-reminder-settings', { enabled: en.checked,
            ...Object.fromEntries(Object.entries(fR).map(([k, el]) => [k, Number(el.value)])) }), 'حُفظت إعدادات التذكير', outR); } },
          h('h2', null, 'تذكيرات المتابعة التلقائية'), outR,
          h('p', { class: 'small muted' }, 'يُفحص كل دقيقة في أيام العمل (الأحد إلى الخميس). العميل المحتمل المفتوح بلا حركة أطول من مدة الخمول، أو حان موعد متابعته، والطلب الذي بقي «جديد» أطول من أيام العمل المحددة أو حان موعد متابعته، يرفع تذكيرًا واحدًا في اليوم كحد أقصى، ويتكرر بفاصل التكرار حتى الحد الأقصى لكل فترة خمول أو موعد. يتوقف التذكير عند التعامل مع السجل أو إغلاقه أو حذفه أو أرشفته، وتُلغى تذكيراته الشخصية وموعد متابعته عند الحذف أو الأرشفة. التذكير الشخصي الذي تضعه بنفسك على عميل محتمل يصلك مرة واحدة في موعده ولا تشمله هذه الإعدادات، وقواعد الإشعارات بالأسفل تحدد القناة والمستلمين.'),
          h('label', { class: 'check' }, en, h('span', null, 'تفعيل تذكيرات المتابعة التلقائية')),
          h('div', { class: 'grid2' },
            fld('خمول العميل المحتمل قبل التذكير (أيام)', fR.lead_idle_days, 'بلا أي حركة على السجل'),
            fld('بقاء الطلب «جديد» قبل التذكير (أيام عمل)', fR.request_new_business_days, 'الأحد إلى الخميس'),
            fld('الفاصل بين تكرار التذكير (أيام)', fR.repeat_days, '1 = مرة كل يوم عمل كحد أقصى'),
            fld('الحد الأقصى للتذكيرات لكل فترة', fR.max_reminders, '0 = بلا حد أقصى')),
          h('button', { class: 'btn primary', type: 'submit' }, 'حفظ إعدادات التذكير')));
      }
      { // Health-alert controls (owner 6.175): interval, email cooldown, digest.
        const hs = nr.health_alert_settings || { health_interval_minutes: 30, health_email_enabled: true, health_cooldown_hours: 24, health_digest: true };
        const outH = h('div');
        const interval = h('input', { type: 'number', min: 5, max: 1440, step: 1, value: hs.health_interval_minutes });
        const cooldown = h('input', { type: 'number', min: 1, max: 720, step: 1, value: hs.health_cooldown_hours });
        const emailOn = h('input', { type: 'checkbox', checked: hs.health_email_enabled !== false });
        const digest = h('input', { type: 'checkbox', checked: hs.health_digest !== false });
        main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault();
          act(() => api('PUT', '/notification-health-settings', { health_interval_minutes: Number(interval.value),
            health_cooldown_hours: Number(cooldown.value), health_email_enabled: emailOn.checked, health_digest: digest.checked }),
            'حُفظت إعدادات تنبيه حالة المنصة', outH); } },
          h('h2', null, 'تنبيه حالة المنصة'), outH,
          h('p', { class: 'small muted' }, 'فحص الصحة خفيف ومحلي: نبض قاعدة البيانات وحالة الضبط المحفوظة، ولا يتصل بـBuffer أو المدونة، فكل 30 دقيقة صحي ولا يضغط شيئاً. التحكم في الإزعاج من البريد: فاصل التكرار والملخص المجمع. الإشعارات داخل اللوحة تستمر دائماً.'),
          h('div', { class: 'grid2' },
            fld('فاصل فحص الصحة (دقيقة)', interval, '5 إلى 1440. الافتراضي 30، ويُطبق دون إعادة تشغيل'),
            fld('فاصل تكرار بريد المشكلة نفسها (ساعة)', cooldown, '24 = مرة باليوم كحد أقصى. جرّب 6 أو 12 أو 72')),
          h('label', { class: 'check' }, digest, h('span', null, 'بريد مجمع واحد لكل المشاكل بدل بريد لكل مشكلة')),
          h('label', { class: 'check' }, emailOn, h('span', null, 'إرسال بريد تنبيه حالة المنصة')),
          h('button', { class: 'btn primary', type: 'submit' }, 'حفظ إعدادات تنبيه الصحة')));
      }
      const card = h('div', { class: 'card' }, h('h2', null, 'قواعد الإشعارات'),
        h('p', { class: 'small muted' }, 'لكل نوع إشعار قاعدة مستقلة: التفعيل، القناة (داخل اللوحة أو بريد)، الأدوار والمستلمون، ومستوى تفاصيل البريد (مفصّل يعرض كل البيانات، ومختصر يعرض العنوان والملخص وملاحظة مكان التفاصيل فقط). صيغة البريد موحدة بقالب الشركة وبلا زر؛ آخر البريد ملاحظة تسمي القسم والصفحة.'),

        h('p', { class: 'small muted' }, nr.email.configured ? `البريد مفعّل (المرسل: ${nr.email.from}).` : ['البريد غير مفعّل بعد: الإشعارات داخل اللوحة تعمل، ورسائل البريد تُسجّل كـ «تخطي». ', h('a', { href: '#/settings/email' }, 'فعّل البريد')]));
      for (const ev of nr.event_types) for (const ch of ['in_app', 'email']) {
        const r = nr.rules.find(x => x.event_type === ev && x.channel === ch) || { event_type: ev, channel: ch, roles: [], emails: [], to_assigned: false, active: false };
        const out5 = h('div');
        const act1 = h('input', { type: 'checkbox', checked: r.active });
        const toA = h('input', { type: 'checkbox', checked: r.to_assigned });
        const boxes = roles.filter(x => x.key !== 'affiliate' && x.key !== 'customer' && x.key !== 'ai_agent').map(x => ({ key: x.key, el: h('input', { type: 'checkbox', checked: r.roles.includes(x.key) }), name: x.name }));
        const emails = ch === 'email' ? h('input', { type: 'text', class: 'ltr', value: r.emails.join(', '), placeholder: 'sales@nx.sa, ...' }) : null;
        const detail = ch === 'email' ? h('select', null, h('option', { value: 'detailed', selected: (r.detail_level || 'detailed') === 'detailed' }, 'بريد مفصّل'), h('option', { value: 'summary', selected: r.detail_level === 'summary' }, 'بريد مختصر')) : null;
        card.appendChild(h('div', { class: 'rule' }, h('div', { class: 'row' }, h('strong', null, `${EV[ev] || ev} · ${ch === 'email' ? 'بريد' : 'داخل اللوحة'}`), h('span', { class: 'spacer' }), h('label', { class: 'check' }, act1, h('span', null, 'مفعّلة'))), out5,
          h('div', { class: 'row small' }, boxes.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.name))), h('label', { class: 'check' }, toA, h('span', null, 'المسؤول عن العميل'))),
          emails ? h('label', { class: 'f' }, h('span', null, 'عناوين إضافية'), emails) : null,
          detail ? h('label', { class: 'f' }, h('span', null, 'مستوى تفاصيل البريد'), detail) : null,
          h('button', { class: 'btn sm', type: 'button', onclick: () => act(() => api('PUT', '/notification-rules', { event_type: ev, channel: ch, active: act1.checked, to_assigned: toA.checked,
            roles: boxes.filter(b => b.el.checked).map(b => b.key), detail_level: detail ? detail.value : 'detailed', emails: emails ? emails.value.split(/[\s,]+/).filter(Boolean) : [] }), 'حُفظت القاعدة', out5) }, 'حفظ')));
      }
      if (nr.recent_emails.length) card.append(h('h3', null, 'آخر رسائل البريد'), h('table', null, h('tbody', null, nr.recent_emails.map(d => h('tr', null, h('td', { class: 'small' }, fmtDate(d.created_at)), h('td', { class: 'mono' }, d.recipient), h('td', null, d.type), h('td', null, d.status), h('td', { class: 'small muted' }, d.last_error || ''))))));
      main.appendChild(card);
    }
  }

  // ---------- affiliate program (M5, Spec §33–§38) ----------
  const CHL = { website: 'موقع إلكتروني', blog: 'مدونة', social_media: 'التواصل الاجتماعي', youtube: 'YouTube', podcast: 'بودكاست', email: 'بريد / نشرات', whatsapp: 'واتساب',
  community: 'مجتمعات رقمية', consulting: 'استشارات وعلاقات مهنية', events: 'فعاليات', paid_ads: 'إعلانات مدفوعة', other: 'أخرى' };
const chList = (a) => (a || []).map(c => CHL[c] || c).join('، ');
const SYS_REASON = { registered: 'تسجيل جديد', 'email verified': 'تأكيد البريد', 'auto-approved (program setting)': 'اعتماد تلقائي (حسب إعداد البرنامج)' };
const SYS_ACTOR = { 'public:register': 'المسوّق (التسجيل)', 'public:verify': 'المسوّق (رابط التأكيد)', 'system:auto-approve': 'النظام' };
const ACC = { individual: 'فرد', company: 'شركة', institution: 'مؤسسة' };

  // Shared partners/finance design layer (owner 6.124): Tremor-style KPI cards already
  // exist via kpi(); these add shadcn-like surfaces, Tabler icons, Recharts-style SVG-free
  // funnel/stacked bars and timelines in vanilla, inside the hub identity.
  const finNum = (v) => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
  const avatar = (name, sub) => h('span', { class: 'fin-person' }, h('span', { class: 'fin-avatar', 'aria-hidden': 'true' }, initials(name)),
    h('span', { class: 'fin-person-t' }, h('b', null, name || '—'), sub ? h('small', null, sub) : null));
  const finHero = (ic, title, sub, stats) => h('section', { class: 'fin-hero' },
    h('div', { class: 'fin-hero-ic' }, icon(ic)),
    h('div', { class: 'fin-hero-t' }, h('h2', null, title), h('p', null, sub)),
    stats && stats.length ? h('div', { class: 'fin-hero-stats' }, stats.filter(Boolean).map(([l, v]) =>
      h('div', null, h('small', null, l), h('b', null, v)))) : null);
  const finFunnel = (title, rows) => {
    const max = Math.max(1, ...rows.map(r => finNum(r[1])));
    return h('section', { class: 'card fin-panel' }, h('div', { class: 'fin-panel-h' }, icon('chart-bar'), h('h3', null, title)),
      rows.map(([l, v, note], i) => h('div', { class: 'fin-funnel-r' },
        h('span', { class: 'fin-funnel-l' }, l), h('span', { class: 'fin-bar' },
          h('i', { style: `width:${Math.max(v ? 4 : 0, Math.round(finNum(v) / max * 100))}%`, class: 'tone' + (i % 4) })),
        h('b', null, typeof v === 'number' ? num(v) : v), note ? h('small', null, note) : null)));
  };
  const finStack = (title, parts) => {
    const total = parts.reduce((a, x) => a + finNum(x[1]), 0);
    return h('section', { class: 'card fin-panel' }, h('div', { class: 'fin-panel-h' }, icon('report-analytics'), h('h3', null, title)),
      h('div', { class: 'fin-stack', role: 'img', 'aria-label': title },
        total ? parts.filter(x => finNum(x[1]) > 0).map((x, i) =>
          h('i', { class: 'tone' + (i % 5), style: `flex:${finNum(x[1])}`, title: `${x[0]}: ${x[2] || x[1]}` })) : h('i', { class: 'tone-empty', style: 'flex:1' })),
      h('div', { class: 'fin-legend' }, parts.map((x, i) =>
        h('span', null, h('i', { class: 'fin-dot tone' + (i % 5) }), x[0], ' ', h('b', null, x[2] || num(finNum(x[1])))))));
  };
  const finSection = (title, ic, ...body) => h('section', { class: 'card raw fin-section' },
    h('div', { class: 'card-header fin-section-h' }, icon(ic), h('h3', { class: 'card-title' }, title)), ...body);
  const finTimeline = (items) => h('ol', { class: 'fin-timeline' }, items.length ? items.map(x =>
    h('li', null, h('span', { class: 'fin-tl-dot' }, icon(x.ic || 'circle-check')),
      h('div', null, h('b', null, x.title), x.sub ? h('p', null, x.sub) : null,
        h('small', null, [x.at ? fmtDate(x.at) : '', x.actor || ''].filter(Boolean).join(' · '))))) :
    h('li', { class: 'muted' }, 'لا أحداث بعد.'));

  async function viewAffiliates() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/affiliates?' + qs);
    const main = shell('المسوقون بالعمولة', [h('a', { class: 'btn', href: '/affiliate/', target: '_blank', rel: 'noopener' }, 'فتح صفحة /affiliate')]);
    const clicks = list.items.reduce((a, x) => a + finNum(x.clicks), 0);
    const refs = list.items.reduce((a, x) => a + finNum(x.referrals), 0);
    const pending = finNum(list.counts.pending_approval) + finNum(list.counts.pending_verification);
    main.appendChild(finHero('users-group', 'شركاء يبيعون معك، وأداؤهم أمامك',
      'راجع طلبات الانضمام، تابع النقرات والإحالات، وادخل ملف أي مسوق لترى عقده وعمولاته وخطه الزمني.',
      [['نشط', num(list.counts.active || 0)], ['بانتظار إجراء', num(pending)], ['إحالات', num(refs)]]));
    main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
      kpi({ ic: 'users-group', title: 'مسوقون نشطون', value: num(list.counts.active || 0), href: '#/affiliates?status=active',
        rows: [['بانتظار الموافقة', num(list.counts.pending_approval || 0), list.counts.pending_approval ? 'warn' : ''],
          ['بانتظار تأكيد البريد', num(list.counts.pending_verification || 0)]] }),
      kpi({ ic: 'click', title: 'نقرات الروابط', value: num(clicks), foot: 'للمعروضين في القائمة الحالية' }),
      kpi({ ic: 'arrows-split-2', title: 'إحالات مسجلة', value: num(refs), href: '#/referrals',
        rows: [['تحويل النقرة إلى إحالة', clicks ? Math.round(refs / clicks * 1000) / 10 + '%' : '—']] }),
      kpi({ ic: 'alert-triangle', title: 'يحتاج قرارك', value: num(pending), tone: pending ? 'warn' : '',
        foot: pending ? 'طلبات لم تُحسم بعد' : 'لا طلبات معلقة' })));
    main.appendChild(finFunnel('قمع شركاء التسويق', [['نقرات', clicks], ['إحالات', refs],
      ['مسوقون نشطون', finNum(list.counts.active)]]));
    main.appendChild(filterChips([['', 'الكل'], ['pending_approval', 'بانتظار الموافقة'], ['pending_verification', 'بانتظار تأكيد البريد'], ['active', 'نشط'], ['suspended', 'موقوف'], ['rejected', 'مرفوض'], ['closed', 'مغلق']]
      .map(([v, l]) => ({ label: l, active: (qs.get('status') || '') === v, href: '#/affiliates' + (v ? '?status=' + v : ''),
        count: v && list.counts[v] != null ? list.counts[v] : null })), 'تصفية المسوقين حسب الحالة'));
    const q = h('input', { type: 'search', placeholder: 'بحث بالاسم أو البريد أو الكود', value: qs.get('q') || '' });
    main.appendChild(h('form', { class: 'card row', onsubmit: (e) => { e.preventDefault(); const n = new URLSearchParams(qs); if (q.value) n.set('q', q.value); else n.delete('q'); location.hash = '#/affiliates?' + n; } }, h('span', { class: 'spacer' }, q), h('button', { class: 'btn', type: 'submit' }, 'بحث')));
    main.appendChild(finSection('المسوقون', 'users-group', sortableTable(h('table', { class: 'cards' }, h('thead', null, h('tr', null, ['المسوق', 'الكود', 'النوع', 'القنوات', 'النقرات', 'الإحالات', 'التحويل', 'الحالة', 'التسجيل'].map(t => h('th', null, t)))),
      h('tbody', null, list.items.length ? list.items.map(a => h('tr', null,
        h('td', { 'data-label': 'المسوق' }, h('a', { href: `#/affiliates/${a.id}`, class: 'fin-person-link' }, avatar(a.display_name, a.email || ''))),
        h('td', { 'data-label': 'الكود' }, a.code ? h('span', { class: 'fin-code mono' }, a.code) : '—'),
        h('td', { 'data-label': 'النوع' }, ACC[a.account_type] || a.account_type),
        h('td', { 'data-label': 'القنوات', class: 'small' }, chList(a.channels) || '—'),
        h('td', { 'data-label': 'النقرات', 'data-sort-value': a.clicks || 0 }, num(a.clicks)), h('td', { 'data-label': 'الإحالات', 'data-sort-value': a.referrals || 0 }, num(a.referrals)),
        h('td', { 'data-label': 'التحويل', 'data-sort-value': a.clicks ? a.referrals / a.clicks : -1 }, a.clicks ? Math.round(a.referrals / a.clicks * 1000) / 10 + '%' : '—'),
        h('td', { 'data-label': 'الحالة' }, badge(a.status)), h('td', { 'data-label': 'التسجيل', class: 'small', 'data-sort-value': a.created_at || '' }, fmtDate(a.created_at)))) :
        h('tr', null, h('td', { colspan: 9, class: 'muted' }, 'لا يوجد مسوقون بهذا الفرز. شارك صفحة برنامج التسويق بالعمولة لبدء استقبال الطلبات.')))), { label: 'المسوقين' })));
  }
  async function viewAffiliate(id) {
    dirtyCheck = null;
    const a = await api('GET', `/affiliates/${id}`);
    const out = h('div');
    const reload = () => viewAffiliate(id);
    const setStatus = async (status, needReason, label) => {
      const reason = needReason ? prompt(`سبب ${label} (يُسجّل ويُرسل للمسوق):`) : (prompt(`ملاحظة (اختياري) لـ ${label}:`) || undefined);
      if (needReason && !reason) return;
      if (await act(() => api('POST', `/affiliates/${id}/status`, { status, reason }), 'حُدّثت الحالة', out)) reload();
    };
    const T2 = { pending_verification: [['pending_approval', 'اعتبار البريد مؤكدا', false], ['rejected', 'رفض', true]], pending_approval: [['active', 'موافقة وتفعيل', false], ['rejected', 'رفض', true]],
      active: [['suspended', 'إيقاف', true], ['closed', 'إغلاق', true]], suspended: [['active', 'إعادة تفعيل', false], ['closed', 'إغلاق', true]], rejected: [['active', 'موافقة وتفعيل', false], ['closed', 'إغلاق', true]], closed: [] };
    const main = shell(`${a.display_name}`, can('affiliates.manage') ? (T2[a.status] || []).map(([s, l, r]) => h('button', { class: 'btn' + (s === 'active' ? ' primary' : r ? ' danger' : ''), type: 'button', onclick: () => setStatus(s, r, l) }, l)) : null);
    main.appendChild(out);
    main.appendChild(finHero('user-check', a.display_name,
      `${ACC[a.account_type] || a.account_type}${a.company_name ? ' · ' + a.company_name : ''} · ${a.country || '—'} · كود ${a.code || 'يُنشأ عند الموافقة'}`,
      [['نقرات ٩٠ يومًا', num(a.stats.clicks)], ['إحالات ناجحة', num(a.stats.successful_referrals)],
       ['التحويل', a.stats.conversion_rate + '%']]));
    main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
      kpi({ ic: 'click', title: 'النقرات (٩٠ يومًا)', value: num(a.stats.clicks),
        rows: [['زوار فريدون', num(a.stats.unique_visitors)], ['ضمن الإسناد الآن', num(a.stats.active_attributions)]] }),
      kpi({ ic: 'users', title: 'عملاء مهتمون', value: num(a.stats.interested_leads) }),
      kpi({ ic: 'circle-check', title: 'إحالات ناجحة', value: num(a.stats.successful_referrals),
        rows: [['نسبة التحويل', a.stats.conversion_rate + '%', 'good']] }),
      kpi({ ic: 'file-text', title: 'العقد والشروط', value: a.terms_version || '—', unit: a.terms_version ? 'إصدار الشروط' : null,
        foot: a.terms_accepted_at ? 'قُبلت ' + fmtDate(a.terms_accepted_at) : 'لم تُقبل بعد' })));
    main.appendChild(finFunnel('رحلة إحالات هذا المسوق', [['نقرات', a.stats.clicks],
      ['زوار فريدون', a.stats.unique_visitors], ['عملاء مهتمون', a.stats.interested_leads],
      ['إحالات ناجحة', a.stats.successful_referrals]]));
    main.appendChild(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', null, 'بيانات المسوق'), h('div', null, 'الحالة: ', badge(a.status), a.status_reason ? h('span', { class: 'small muted' }, ` · ${a.status_reason}`) : null),
        h('div', null, 'البريد: ', h('span', { class: 'mono' }, a.email || '—'), a.email_verified ? ' ✓' : ' (غير مؤكد)'), h('div', null, 'الجوال: ', h('span', { class: 'mono' }, a.phone || '—')),
        h('div', null, 'النوع: ', ACC[a.account_type] || a.account_type, a.company_name ? ` · ${a.company_name}` : ''), h('div', null, 'الدولة: ', a.country || '—'),
        h('div', null, 'القنوات: ', chList(a.channels) || '—'), a.website ? h('div', null, 'الموقع: ', h('a', { href: a.website, target: '_blank', rel: 'noopener noreferrer', class: 'mono' }, a.website)) : null,
        (a.social_profiles || []).length ? h('div', null, 'الحسابات: ', a.social_profiles.map(u => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', class: 'mono small' }, u + ' '))) : null,
        a.experience ? h('p', { class: 'pre small' }, a.experience) : null,
        h('div', { class: 'small muted' }, `الشروط المقبولة: الإصدار ${a.terms_version || '—'} · ${fmtDate(a.terms_accepted_at)}`)),
      h('div', { class: 'card' }, h('h2', null, 'الكود والأداء'),
        h('div', null, 'الكود الحالي: ', h('strong', { class: 'mono' }, a.code || '— (يُنشأ عند الموافقة)')),
        a.codes.length > 1 ? h('div', { class: 'small' }, 'أكواد سابقة: ', a.codes.filter(c => c.status !== 'active').map(c => h('span', null, h('span', { class: 'mono' }, c.code), ` (${c.status === 'alias' ? 'ما زال يعمل' : 'متوقف'}) `,
          c.status === 'alias' && can('affiliates.manage') ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (confirm(`إيقاف الكود القديم ${c.code}؟ الروابط المنشورة به لن تُنسب بعد الآن.`) && await act(() => api('POST', `/affiliates/${id}/retire-code`, { code: c.code }), 'أُوقف', out)) reload(); } }, 'إيقاف') : null))) : null,
        a.status === 'active' && can('affiliates.manage') ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { const c = prompt('الكود الجديد (يبقى القديم يعمل للروابط المنشورة):', a.code); if (c && c !== a.code && await act(() => api('POST', `/affiliates/${id}/code`, { code: c }), 'تغيّر الكود', out)) reload(); } }, 'تغيير الكود') : null,
        h('div', { class: 'grid', style: null }, [['النقرات (90 يوما)', a.stats.clicks], ['زوار فريدون', a.stats.unique_visitors], ['ضمن الإسناد الآن', a.stats.active_attributions], ['عملاء مهتمون', a.stats.interested_leads], ['ناجحة', a.stats.successful_referrals], ['التحويل', a.stats.conversion_rate + '%']]
          .map(([l, v]) => h('div', null, h('div', { class: 'small muted' }, l), h('div', { class: 'stat' }, v)))),
        Object.keys(a.touch_outcomes).length ? h('div', { class: 'small muted' }, 'نتائج النقرات: ', Object.entries(a.touch_outcomes).map(([k, v]) => `${TOUCH_AR[k] || k}: ${v}`).join(' · ')) : null)));
    if (a.pages.length) main.appendChild(finFunnel('الأداء حسب صفحة الهبوط',
      a.pages.map(p => [`/landing/${p.slug}/`, p.clicks, `${num(p.leads)} عميل مهتم`])));
    main.append(h('h2', null, 'الإحالات'), referralsTable(a.referrals.map(r => ({ ...r, affiliate_name: a.display_name, affiliate_id: a.id }))));
    if (can('commissions.read')) {
      const fin = await api('GET', `/affiliates/${id}/finance`);
      const coms = await api('GET', `/commissions?affiliate=${id}`);
      main.append(h('h2', null, 'العمولات والأرصدة'), fin.balances.length ? h('div', { class: 'grid' }, fin.balances.flatMap(b => [['معلّقة', b.pending], ['معتمدة', b.approved], ['مستحقة الصرف', b.payable], ['مدفوعة', b.paid], ['معكوسة', b.reversed]]
        .map(([l, v]) => h('div', { class: 'card' }, h('div', { class: 'muted small' }, l), h('div', { class: 'stat' }, money(v, b.currency)))))) : h('p', { class: 'muted' }, 'لا توجد حركات مالية بعد.'),
      coms.items.length ? commissionsTable(coms.items) : null);
    }
    if (a.status === 'closed' && can('commissions.read')) {
      // Final settlement (6.126 backend, surfaced 6.127): staff create the
      // withdrawal on the closed marketer's behalf; approval/payment stay separate.
      const fin2 = await api('GET', `/affiliates/${id}/finance`).catch(() => null);
      const payable = fin2 ? fin2.balances.filter(b => finNum(b.payable) > 0) : [];
      main.appendChild(h('div', { class: 'card' }, h('h2', null, icon('wallet'), ' تسوية رصيد مسوق مغلق'),
        h('p', { class: 'small muted' }, payable.length
          ? 'لهذا المسوق المغلق رصيد مستحق الصرف. أنشئ طلب سحب نيابة عنه ببياناته البنكية المسجلة، وسيمر بالاعتماد والتحويل كخطوات منفصلة في «الصرف والسحب». الحد الأدنى للسحب لا ينطبق على التسوية النهائية.'
          : 'لا يوجد رصيد مستحق الصرف لهذا المسوق المغلق حاليًا، فلا حاجة لطلب سحب.'),
        payable.length ? h('div', { class: 'row' }, payable.map(b => h('span', { class: 'badge payable' }, 'مستحق: ', money(b.payable, b.currency)))) : null,
        payable.length && can('commissions.approve') ? h('button', { class: 'btn primary', type: 'button',
          onclick: () => adminWithdrawalDialog(a, payable, out, reload) }, icon('cash'), 'إنشاء طلب سحب نيابة عنه') : null));
    }
    main.appendChild(finSection('الخط الزمني للحالة', 'history', h('div', { class: 'fin-pad' },
      finTimeline(a.history.map(x => ({ at: x.at, ic: x.to_status === 'active' ? 'circle-check' : 'clock',
        title: (x.from_status ? `${T.status[x.from_status] || x.from_status} ← ` : '') + (T.status[x.to_status] || x.to_status),
        sub: SYS_REASON[x.reason] || x.reason || '', actor: SYS_ACTOR[x.actor_label] || x.actor_label || '' }))))));
  }
  function adminWithdrawalDialog(a, payable, out, reload) {
    const cur = h('select', null, payable.map(b => h('option', { value: b.currency }, `${b.currency} — مستحق ${b.payable}`)));
    cur.value = payable[0].currency;
    const reason = h('textarea', { required: true, rows: 3, placeholder: 'سبب إنشاء الطلب نيابة عن المسوق المغلق (يُسجّل في التدقيق)' });
    dialog('إنشاء طلب سحب لمسوق مغلق', [
      h('p', { class: 'small muted' }, `سيُنشأ طلب سحب بكل العمولات المستحقة الصرف بعملة الاختيار لصالح ${a.display_name}، ببياناته البنكية المسجلة. الاعتماد والتحويل خطوتان منفصلتان بعد ذلك في «الصرف والسحب»، ولا يُصرف شيء من هنا مباشرة.`),
      h('label', { class: 'f' }, h('span', null, 'العملة والرصيد المستحق'), cur),
      h('label', { class: 'f' }, h('span', null, 'السبب *'), reason)],
    async () => {
      if (!reason.value.trim()) { toast('سبب إنشاء الطلب إلزامي', true); return null; }
      const x = await api('POST', `/affiliates/${a.id}/withdrawals`, { reason: reason.value.trim(), currency: cur.value });
      toast('أُنشئ طلب السحب، وينتظر الاعتماد في «الصرف والسحب»');
      if (reload) reload();
      return x;
    }, 'إنشاء الطلب');
  }
  function referralsTable(items) {
    return sortableTable(h('table', null, h('thead', null, h('tr', null, ['الإحالة', 'المسوق', 'العميل المحتمل', 'الصفحة', 'الحالة', 'التاريخ', ''].map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(r => h('tr', null, h('td', { class: 'mono' }, `R-${String(r.id).padStart(5, '0')}`), h('td', null, h('a', { href: `#/affiliates/${r.affiliate_id}` }, r.affiliate_name)),
        h('td', null, h('a', { class: 'mono', href: `#/leads/${r.lead_id}` }, r.lead_ref), r.interest ? h('div', { class: 'small muted' }, r.interest) : null), h('td', { class: 'mono small' }, r.page_slug ? `/landing/${r.page_slug}/` : '—'),
        h('td', null, badge(r.status), r.status === 'awaiting_payment' ? h('div', { class: 'small muted' }, 'صدرت فاتورة، وبانتظار تحصيل الدفعة لتأكيد النجاح') : null,
          r.status_reason ? h('div', { class: 'small muted' }, r.status_reason) : null), h('td', { class: 'small', 'data-sort-value': r.created_at || '' }, fmtDate(r.created_at)),
        h('td', null, can('referrals.manage') && !['successful', 'reversed', 'awaiting_payment'].includes(r.status) ? h('button', { class: 'btn sm', type: 'button', onclick: () => reviewDialog(r) }, 'مراجعة') : null))) : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا توجد إحالات.')))), { label: 'الإحالات' });
  }
  function reviewDialog(r) {
    const st = h('select', null, ['interested_lead', 'qualified', 'in_progress', 'rejected', 'cancelled'].map(s => h('option', { value: s }, T.status[s])));
    st.value = ['interested_lead', 'qualified', 'in_progress'].includes(r.status) ? r.status : 'qualified';
    const reason = h('textarea', { required: true, placeholder: 'السبب (يُسجّل في سجل العميل والتدقيق)' });
    dialog(`مراجعة الإحالة R-${String(r.id).padStart(5, '0')}`, [h('p', { class: 'small muted' }, 'الإحالة لا تصبح ناجحة من هنا: النجاح يتطلب دفعة مؤكدة (وحدة المدفوعات).'),
      h('label', { class: 'f' }, h('span', null, 'الحالة'), st), h('label', { class: 'f' }, h('span', null, 'السبب'), reason)],
    async () => { const x = await api('POST', `/referrals/${r.id}/review`, { status: st.value, reason: reason.value }); toast('حُفظت المراجعة'); route(); return x; });
  }
  async function viewReferrals() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/referrals?' + qs);
    const main = shell('الإحالات');
    const byStatus = (st) => list.items.filter(r => r.status === st).length;
    main.appendChild(finHero('arrows-split-2', 'كل إحالة مثبتة لصاحبها',
      'من اهتمام العميل خلال مدة الإسناد إلى الدفعة المؤكدة، بلا نزاع على صاحب الإحالة.',
      [['إجمالي المعروض', num(list.items.length)], ['قيد المراجعة', num(byStatus('under_review'))],
       ['ناجحة', num(byStatus('successful'))]]));
    main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
      kpi({ ic: 'alert-triangle', title: 'قيد المراجعة', value: num(byStatus('under_review')), href: '#/referrals?status=under_review',
        tone: byStatus('under_review') ? 'warn' : '', foot: 'تحتاج حسمًا منك' }),
      kpi({ ic: 'users', title: 'عملاء مهتمون ومؤهلون', value: num(byStatus('interested_lead') + byStatus('qualified')) }),
      kpi({ ic: 'trending-up', title: 'قيد التنفيذ وبانتظار الدفع', value: num(byStatus('in_progress') + byStatus('awaiting_payment')) }),
      kpi({ ic: 'circle-check', title: 'ناجحة بدفعة مؤكدة', value: num(byStatus('successful')) })));
    main.appendChild(finFunnel('قمع الإحالات المعروضة', [['مهتم', byStatus('interested_lead')],
      ['مؤهل', byStatus('qualified')], ['قيد التنفيذ', byStatus('in_progress')],
      ['بانتظار الدفع', byStatus('awaiting_payment')], ['ناجحة', byStatus('successful')]]));
    main.appendChild(filterChips([['', 'الكل'], ['under_review', 'قيد المراجعة'], ['interested_lead', 'عميل مهتم'], ['qualified', 'مؤهل'], ['in_progress', 'قيد التنفيذ'], ['awaiting_payment', 'بانتظار الدفع'], ['successful', 'ناجحة'], ['rejected', 'مرفوضة']]
      .map(([v, l]) => ({ label: l, active: (qs.get('status') || '') === v, href: '#/referrals' + (v ? '?status=' + v : '') })), 'تصفية الإحالات حسب الحالة'));
    main.appendChild(h('p', { class: 'small muted' }, 'تُنشأ الإحالة عندما يسجّل العميل اهتمامه خلال مدة الإسناد، وتثبت للمسوق. الإحالات قيد المراجعة تشمل العملاء الحاليين والإحالة الذاتية المحتملة والمسوقين غير النشطين.'));
    const rq = h('input', { type: 'search', placeholder: 'تصفية فورية بالمسوق أو العميل أو الصفحة' });
    const rSlot = h('div'); const drawRefs = () => { clear(rSlot); const qv = rq.value.trim();
      rSlot.appendChild(referralsTable(qv ? list.items.filter(r =>
        JSON.stringify(r).toLowerCase().includes(qv.toLowerCase())) : list.items)); };
    rq.addEventListener('input', drawRefs); drawRefs();
    main.appendChild(h('div', { class: 'card row fin-toolbar' }, icon('search'), h('span', { class: 'spacer' }, rq)));
    main.appendChild(finSection('الإحالات', 'arrows-split-2', rSlot));
  }
  async function viewProgram() {
    const pr = await api('GET', '/affiliate-program');
    const out = h('div');
    const st = clone(pr.settings);
    const page = clone(pr.page || {});
    dirtyCheck = null;
    const main = shell('إعدادات برنامج التسويق بالعمولة', [h('a', { class: 'btn', href: '/affiliate/', target: '_blank', rel: 'noopener' }, 'معاينة /affiliate')]);
    main.appendChild(out);
    main.appendChild(finHero('award', 'برنامج التسويق بالعمولة',
      'سياسة الموافقة ونصوص الصفحة العامة والشروط والعقد الإلكتروني ومجموعات المسوقين، من مكان واحد.',
      [['سياسة الموافقة', st.approval_mode === 'auto' ? 'تلقائية' : 'يدوية'],
       ['إصدار الشروط', (pr.terms.find(x => x.is_current) || {}).version || '—']]));
    const ap = await api('GET', '/affiliate-page');
    if (ap.draft) {
      const dOut = h('div');
      main.appendChild(h('div', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'مسودة جديدة لصفحة /affiliate'), h('span', { class: 'spacer' }), badge('draft')),
        h('p', { class: 'small' }, `آخر تعديل: ${ap.draft.updated_by} · ${fmtDate(ap.draft.updated_at)}. المسودة لا تظهر للزوار حتى تنشرها.`), dOut,
        h('div', { class: 'nx-row' },
          h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await act(() => api('POST', '/affiliate-page/draft/preview', {}), null, dOut); if (r) window.open(r.preview_url.ar, '_blank', 'noopener'); } }, 'معاينة المسودة'),
          can('landing.publish') && can('settings.manage') ? h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (confirm('نشر المسودة واستبدال الصفحة الحالية؟') && await act(() => api('POST', '/affiliate-page/draft/publish'), 'نُشرت الصفحة', dOut)) viewProgram(); } }, 'نشر') : null,
          can('settings.manage') ? h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('حذف المسودة؟') && await act(() => api('DELETE', '/affiliate-page/draft'), 'حُذفت المسودة', dOut)) viewProgram(); } }, 'حذف المسودة') : null)));
    }
    const mode = h('select', null, h('option', { value: 'manual' }, 'موافقة يدوية (افتراضي)'), h('option', { value: 'auto' }, 'موافقة تلقائية بعد تأكيد البريد')); mode.value = st.approval_mode;
    const maxLinks = h('input', { type: 'number', min: 1, max: 1000, value: st.max_links_per_affiliate || 100 });
    const types = Object.entries(ACC).map(([k, l]) => ({ k, el: h('input', { type: 'checkbox', checked: st.allow_account_types.includes(k) }), l }));
    const LANGS = { type: 'object', properties: {
      hero_headline: { type: 'string', maxLength: 110, description: 'يترك فارغا لاستخدام النص الافتراضي' }, hero_subheadline: { type: 'string', maxLength: 320, description: '{days} تُستبدل بمدة الإسناد الحالية' },
      commission_text: { type: 'string', maxLength: 600, description: 'سياسة العمولة المعتمدة كما تظهر للعامة. اتركه فارغا حتى تعتمدها الإدارة (لا أرقام غير معتمدة).' },
      payout_text: { type: 'string', maxLength: 600, description: 'مواعيد وطريقة الصرف المعتمدة. فارغ حتى الاعتماد.' },
      extra_faq: { type: 'array', maxItems: 6, items: { type: 'object', required: ['q', 'a'], properties: { q: { type: 'string', maxLength: 200 }, a: { type: 'string', maxLength: 800 } } } } } };
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'التسجيل والموافقة'),
      h('label', { class: 'f' }, h('span', null, 'سياسة الموافقة على الطلبات'), mode),
      h('label', { class: 'f' }, h('span', null, 'أقصى عدد للروابط المختصرة النشطة لكل مسوّق'), maxLinks),
      h('div', { class: 'row' }, h('span', null, 'أنواع الحسابات المسموحة:'), types.map(x => h('label', { class: 'check' }, x.el, h('span', null, x.l)))),
      h('h2', null, 'نصوص صفحة /affiliate'), h('p', { class: 'small muted' }, 'قواعد الإسناد (مدة الأيام، متى تنجح الإحالة، منع الاحتيال) تأتي من إعدادات النظام الفعلية تلقائيا. التحكم الكامل بالصفحة (نصوص كل قسم، الترتيب، الإخفاء، أقسام إضافية، SEO) متاح عبر المساعد من خلال MCP، والحفظ هنا يطبَّق على الصفحة المنشورة مباشرة.'),
      field({ type: 'object', properties: { ar: LANGS, en: LANGS } }, 'page', () => page, (v) => { Object.keys(page).forEach(k => delete page[k]); Object.assign(page, v || {}); }),
      can('settings.manage') ? h('button', { class: 'btn primary', type: 'button', onclick: () => act(() => api('PUT', '/affiliate-program', { approval_mode: mode.value, max_links_per_affiliate: Number(maxLinks.value), allow_account_types: types.filter(x => x.el.checked).map(x => x.k), page }), 'حُفظت الإعدادات', out) }, 'حفظ') : null));
    const cur = pr.terms.find(x => x.is_current);
    const nextV = cur && /^\d+$/.test(cur.version) ? String(Number(cur.version) + 1) : '';
    const v = h('input', { type: 'text', class: 'ltr', placeholder: 'مثال: 2', value: nextV }); const ar = h('textarea', { rows: 14 }); const en = h('textarea', { rows: 14, class: 'ltr' });
    const cAr = h('textarea', { rows: 18 }); const cEn = h('textarea', { rows: 18, class: 'ltr' });
    if (cur) { ar.value = cur.lang_ar; en.value = cur.lang_en; }
    cAr.value = (cur && cur.contract_ar) || (pr.contract_defaults || {}).ar || '';
    cEn.value = (cur && cur.contract_en) || (pr.contract_defaults || {}).en || '';
    const out2 = h('div');
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'شروط التسويق بالعمولة والعقد الإلكتروني'), h('p', { class: 'small muted' }, `الإصدار الحالي: ${cur ? cur.version : '—'}. الشروط والعقد حزمة قانونية واحدة بإصدار واحد: عدّل هنا ثم انشر كإصدار جديد، فينعكس تلقائيًا في صفحة الشروط الظاهرة في الموقع وفي عقد كل مسوّق جديد، ويُطلب من المسوقين الحاليين إعادة التوقيع. العقود الموقعة سابقًا تحتفظ بلقطتها كاملة ولا تتغير أبدًا.`),
      h('div', { class: 'nx-row' }, h('a', { class: 'btn sm', href: '/affiliate/terms/', target: '_blank', rel: 'noopener' }, 'معاينة صفحة الشروط العربية'), h('a', { class: 'btn sm', href: '/affiliate/en/terms/', target: '_blank', rel: 'noopener' }, 'Preview English terms')), out2,
      h('label', { class: 'f' }, h('span', null, 'رقم الإصدار الجديد'), v),
      h('h3', null, 'أولًا: شروط برنامج التسويق بالعمولة'), h('p', { class: 'small muted' }, 'تظهر في صفحة الشروط بالموقع، وتُرفق ملحقًا داخل العقد الموقع. كل بند عنوان في سطر ثم نصه، ويفصل بين البنود سطر فارغ.'),
      h('label', { class: 'f' }, h('span', null, 'نص الشروط العربي'), ar), h('label', { class: 'f' }, h('span', null, 'English terms text'), en),
      h('h3', null, 'ثانيًا: نص عقد اتفاقية التسويق بالعمولة'), h('p', { class: 'small muted' }, 'صيغة العقد بين الشركة طرفًا أول والمسوّق طرفًا ثانيًا، وليست نسخًا من الشروط. كل بند عنوان في سطر ثم نصه، ويفصل بين البنود سطر فارغ. تظهر بيانات الطرفين وتاريخ التوقيع والاعتماد آليًا في صدر العقد وخاتمته.'),
      h('p', { class: 'small muted' }, 'رموز اختيارية داخل النص تُستبدل آليًا عند العرض والتوقيع: ', h('span', { class: 'mono' }, '{{company_name}} {{marketer_name}} {{marketer_code}} {{nationality}} {{id_type}} {{id_number}} {{signed_date}} {{terms_version}}')),
      h('label', { class: 'f' }, h('span', null, 'نص العقد العربي'), cAr), h('label', { class: 'f' }, h('span', null, 'English contract text'), cEn),
      can('settings.manage') ? h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (confirm(`نشر الإصدار ${v.value} من الشروط والعقد؟ العقود الموقعة لن تتغير.`) && await act(() => api('POST', '/affiliate-program/terms', { version: v.value, lang_ar: ar.value, lang_en: en.value, contract_ar: cAr.value, contract_en: cEn.value }), 'نُشر الإصدار', out2)) viewProgram(); } }, 'نشر الشروط والعقد كإصدار جديد') : null,
      h('table', null, h('tbody', null, pr.terms.map(x => h('tr', null, h('td', null, `v${x.version}`, x.is_current ? [' ', badge('active')] : null), h('td', { class: 'small' }, fmtDate(x.created_at)), h('td', { class: 'mono small' }, x.created_by || '')))))));
    // groups (§38): used by commission rules and per-page audience
    const [groups, affs] = await Promise.all([api('GET', '/affiliate-groups'), api('GET', '/affiliates?status=active')]);
    const groupDialog = (g) => {
      const name = h('input', { required: true, value: g ? g.name : '' }); const key = h('input', { required: true, class: 'ltr', value: g ? g.key : '', placeholder: 'vip-partners', readonly: !!g });
      const boxes = affs.items.map(a => ({ id: a.id, el: h('input', { type: 'checkbox', checked: !!g && g.members.includes(a.id) }), l: `${a.display_name} (${a.code || '—'})` }));
      dialog(g ? `مجموعة: ${g.name}` : 'مجموعة مسوقين جديدة', [h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'المعرّف'), key),
        h('div', null, h('div', { class: 'small muted' }, 'الأعضاء (المسوقون النشطون)'), boxes.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.l))))],
      async () => { const x = await api('PUT', '/affiliate-groups', { key: key.value, name: name.value, members: boxes.filter(b => b.el.checked).map(b => b.id) }); toast('حُفظت المجموعة'); viewProgram(); return x; });
    };
    main.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', null, 'مجموعات المسوقين'), h('span', { class: 'spacer' }),
      can('affiliates.manage') ? h('button', { class: 'btn', type: 'button', onclick: () => groupDialog(null) }, icon('plus'), 'مجموعة') : null),
      h('p', { class: 'small muted' }, 'استخدم المجموعات لقصر صفحة على مسوقين محددين (من تبويب التتبع في الصفحة) أو لقاعدة عمولة خاصة.'),
      groups.items.length ? h('table', null, h('tbody', null, groups.items.map(g => h('tr', null, h('td', null, g.name), h('td', { class: 'mono small' }, g.key), h('td', null, `${g.members.length} مسوق`),
        h('td', null, can('affiliates.manage') ? h('button', { class: 'btn sm', type: 'button', onclick: () => groupDialog(g) }, 'تعديل') : null))))) : h('p', { class: 'muted' }, 'لا توجد مجموعات.')));
  }

  // ---------- requests / leads / customers lifecycle (owner 6.90) ----------
  // One lifecycle in three sections: a request is one form submission, a lead is the
  // person behind one or more requests, a customer exists only after conversion.
  const PRIO = { high: 'عالية', normal: 'عادية', low: 'منخفضة' };
  const CUST_ST = { active: 'نشط', inactive: 'سابق، غير نشط', blocked: 'محظور' };
  const fmtDay = (v) => (v ? new Date(v).toLocaleDateString('ar-SA-u-nu-latn', { dateStyle: 'medium' }) : '—');
  const lcHow = (sections) => h('details', { class: 'adv ct-how' }, h('summary', null, icon('info-circle'), ' كيف يعمل هذا القسم؟'),
    sections.map(([title, lines]) => h('div', { class: 'ct-how-s' }, h('b', null, title), h('ul', null, lines.map(l => h('li', null, l))))));
  const LC_DEFS = [
    'الطلب: كل إرسال نموذج واحد، برقمه الخاص NX-R، وحالته ومسؤوله ومراسلاته. طلبات الشخص نفسه متعددة.',
    'العميل المحتمل: الشخص نفسه، برقمه NX-L. ينشأ تلقائياً مع أول طلب، وطلباته التالية تنضم إلى سجله نفسه عند تطابق الجوال أو البريد.',
    'العميل: لا يوجد إلا بعد تحويل عميل محتمل، وعندها تُنشأ له فرصة تجارية. لا يتحول أحد إلى عميل تلقائياً.'];
  const LC_DELETE = [
    'الحذف هنا حذف ناعم: يختفي السجل من القوائم والإحصاءات، ويبقى في «المحذوفات» 90 يومًا للاستعادة، وبعدها تُخفى بياناته الشخصية نهائيًا ولا يمكن استعادته.',
    'الحذف متاح لصاحب صلاحية الإعدادات فقط، ويتطلب سبباً، ويُسجل في سجل التدقيق.',
    'لا تُرسل أي نسخة إلى نظام خارجي، فالحذف والاستعادة داخل المنصة فقط.'];
  const prioBadge = (pr) => (pr && pr !== 'normal' ? h('span', { class: 'badge ' + (pr === 'high' ? 'rq-stale' : 'closed') }, 'أولوية ' + PRIO[pr]) : null);
  const followBadge = (x) => (x.next_follow_up_at
    ? h('div', null, h('span', { class: 'badge ' + (x.follow_up_overdue ? 'rq-stale' : 'open') }, icon('bell'), x.follow_up_overdue ? ' متابعة مستحقة ' : ' متابعة ', fmtDay(x.next_follow_up_at)))
    : null);
  const deletedBanner = (x, restoreUrl, backHash) => h('div', { class: 'rq-alert in' }, icon('trash'),
    h('b', null, `هذا السجل محذوف منذ ${fmtDate(x.deleted_at)}${x.deleted_by ? ' بواسطة ' + x.deleted_by : ''}.`),
    x.delete_reason ? ` السبب: ${x.delete_reason}.` : '', ' لا يظهر في القوائم ولا الإحصاءات. يبقى قابلًا للاستعادة 90 يومًا من حذفه، ثم تُخفى بياناته الشخصية نهائيًا.',
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn sm primary', type: 'button', onclick: async () => { if (await act(() => api('POST', restoreUrl), 'استُعيد السجل')) route(); } }, 'استعادة'),
    h('a', { class: 'btn sm', href: backHash }, 'المحذوفات'));
  function deleteCard(title, lines, url, backHash, opts = {}) {
    if (!can('settings.manage')) return null;
    const reason = h('input', { type: 'text', placeholder: 'سبب الحذف (إلزامي)', maxlength: 500 });
    const out = h('div');
    return h('div', { class: opts.bare ? 'ld-delete' : 'card' }, h(opts.bare ? 'h4' : 'h3', null, icon('trash'), ' ', title), out,
      h('ul', { class: 'small muted' }, lines.map(l => h('li', null, l))), reason,
      h('button', { class: 'btn danger w-100', type: 'button', onclick: () => {
        if (!reason.value.trim()) { toast('اكتب سبب الحذف أولاً', true); return; }
        dialog(title, [h('p', null, 'الحذف للسجل الخاطئ أو المزعج أو التجريبي، وهو لصاحب صلاحية الإعدادات فقط. إن كان السجل صحيحاً لكنه منتهٍ أو متوقف، فالأرشفة أنسب: قابلة للتراجع ويعود السجل بطلب جديد.'), h('p', null, 'سيختفي السجل من القوائم والإحصاءات، ويمكن استعادته من المحذوفات خلال 90 يومًا، وبعدها تُخفى بياناته الشخصية نهائيًا. السبب: ', h('b', null, reason.value.trim()))],
          async () => { const r = await api('POST', url, { reason: reason.value.trim() }); toast('حُذف السجل'); location.hash = backHash; return r; }, 'تأكيد الحذف');
      } }, 'حذف السجل'));
  }
  const trashChip = (base, qs) => {
    if (!can('settings.manage')) return null;
    const on = qs.get('deleted') === '1';
    const q = new URLSearchParams(); if (!on) q.set('deleted', '1');
    return h('a', { class: 'btn sm' + (on ? ' primary' : ''), href: base + (q.toString() ? '?' + q : '') }, icon('trash'), on ? ' الخروج من المحذوفات' : ' المحذوفات');
  };
  const archivedChip = (qs, count) => {
    const on = qs.get('archived') === '1';
    return h('a', { class: 'btn sm' + (on ? ' primary' : ''), href: on ? '#/leads' : '#/leads?archived=1&view=list' },
      icon('history'), on ? ' الخروج من المؤرشفة' : ` المؤرشفة${count != null ? ` (${num(count)})` : ''}`);
  };
  const LC_ARCHIVE = [
    'الأرشفة هي الخيار المعتاد للسجل المنتهي أو المتوقف أو المكرر الذي عولج: يخرج من اللوحة وقوائم العمل والمؤشرات والتذكيرات، ويبقى تاريخه كاملاً في «المؤرشفة».',
    'الأرشفة قابلة للتراجع في أي وقت من ملف السجل، وتتطلب سبباً يُسجل في الخط الزمني وسجل التدقيق، ومتاحة لمن له صلاحية العمل على العملاء المحتملين.',
    'إن أرسل العميل المؤرشف طلباً جديداً عاد سجله تلقائياً إلى المتابعة بملاحظة «أُعيد تفعيله بطلب جديد»، فلا يضيع تاريخه ولا ينشأ سجل مكرر بجانبه.',
    'الحذف مختلف: لصاحب صلاحية الإعدادات فقط، وللسجل الخاطئ أو المزعج أو التجريبي، ويبقى في «المحذوفات» 90 يومًا للاستعادة ثم تُخفى بياناته الشخصية نهائيًا.'];
  const followUpCard = (x, patchUrl, reload, out) => {
    const at = h('input', { type: 'date', value: x.next_follow_up_at ? new Date(new Date(x.next_follow_up_at).getTime() + 3 * 3600e3).toISOString().slice(0, 10) : '' });
    return h('div', { class: 'card' }, h('h3', null, icon('bell'), ' موعد المتابعة القادمة'),
      h('p', { class: 'small muted' }, x.next_follow_up_at ? (x.follow_up_overdue ? `الموعد الحالي ${fmtDay(x.next_follow_up_at)} وقد حان.` : `الموعد الحالي ${fmtDay(x.next_follow_up_at)}.`) : 'لا موعد محدد. عند حلول الموعد يصلك تذكير مرة في اليوم.'),
      at,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (await act(() => api('PATCH', patchUrl, { next_follow_up_at: at.value ? at.value + 'T09:00:00+03:00' : null }), 'حُفظ موعد المتابعة', out)) reload(); } }, 'حفظ الموعد'),
        x.next_follow_up_at ? h('button', { class: 'btn', type: 'button', onclick: async () => { if (await act(() => api('PATCH', patchUrl, { next_follow_up_at: null }), 'أُلغي موعد المتابعة', out)) reload(); } }, 'إلغاء الموعد') : null));
  };
  // ---------- CRM pipeline (إدارة العملاء المحتملين) ----------
  // Seven stages in order; the hint under each column is the exit criterion:
  // what must be true before the record moves to the next stage.
  const CRM_STAGES = [
    { key: 'new', label: 'جديد', icon: 'inbox', hint: 'يخرج عند أول تواصل موثق معه' },
    { key: 'contacted', label: 'تم التواصل', icon: 'phone', hint: 'يخرج عند التأكد من الحاجة والجدية' },
    { key: 'qualified', label: 'مؤهل', icon: 'user-check', hint: 'يخرج عند إرسال عرض السعر' },
    { key: 'proposal', label: 'عرض سعر', icon: 'receipt', hint: 'يخرج عند مناقشة السعر أو الشروط' },
    { key: 'negotiation', label: 'تفاوض', icon: 'arrows-exchange', hint: 'يخرج عند الاتفاق أو الرفض الصريح' },
    { key: 'converted', label: 'تحوّل إلى عميل', icon: 'circle-check', hint: 'اتفاق منجز وفرصة تجارية مفتوحة' },
    { key: 'lost', label: 'خسارة', icon: 'circle-x', hint: 'سبب الخسارة مسجل للمراجعة' },
  ];
  const CRM_STAGE = Object.fromEntries(CRM_STAGES.map(s => [s.key, s]));
  const CRM_CHANNEL = { call: ['اتصال', 'phone'], meeting: ['اجتماع', 'users'], whatsapp: ['واتساب', 'brand-whatsapp'], email: ['بريد', 'mail'] };
  const crmStageLabel = (s) => (CRM_STAGE[s] ? CRM_STAGE[s].label : T.status[s] || s);
  const crmDays = (v) => (v ? Math.max(0, Math.floor((Date.now() - new Date(v).getTime()) / 86400e3)) : null);
  const crmDaysText = (d) => (d == null ? '' : d === 0 ? 'اليوم' : d === 1 ? 'منذ يوم' : d === 2 ? 'منذ يومين' : d <= 10 ? `منذ ${d} أيام` : `منذ ${d} يوماً`);
  const crmInitials = (l) => initials(l.assigned_name || String(l.assigned_email || '').split('@')[0].replace(/[._-]+/g, ' '));
  const crmSugDiff = (l) => !!(l.priority_suggestion && l.priority_suggestion.suggested && l.priority_suggestion.suggested !== (l.priority || 'normal'));
  const crmPrioBadge = (l) => h('span', { class: 'crm-prio ' + (l.priority || 'normal'), title: crmSugDiff(l) ? `الأولوية المقترحة: ${PRIO[l.priority_suggestion.suggested] || l.priority_suggestion.suggested}` : null },
    icon('flag-3'), 'أولوية ' + (PRIO[l.priority] || PRIO.normal),
    crmSugDiff(l) ? h('span', { class: 'crm-sug-dot', 'aria-label': 'توجد أولوية مقترحة مختلفة' }) : null);
  const crmDueBadge = (l) => {
    const at = l.next_reminder_at || l.next_follow_up_at;
    if (!at) return null;
    const over = new Date(at) <= new Date();
    return h('span', { class: 'crm-due' + (over ? ' over' : '') }, icon('bell'), over ? 'متابعة مستحقة ' : 'متابعة ', fmtDay(at));
  };

  // Moving a record between stages. Converted and lost are not plain status
  // changes: conversion creates the customer and opportunity (with a value),
  // and a loss must carry its reason.
  function crmConvertDialog(lead, onDone, onCancel) {
    if (!can('customers.write')) { toast('التحويل إلى عميل يحتاج صلاحية العملاء', true); if (onCancel) onCancel(); return; }
    const title = h('input', { type: 'text', maxlength: 200, placeholder: 'عنوان الفرصة التجارية (اختياري)', value: lead.interest || '' });
    const value = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'قيمة الفرصة المتوقعة', value: lead.expected_value == null ? '' : lead.expected_value });
    let done = false;
    const dlg = dialog('تحويل إلى عميل', [
      h('p', null, 'سيُنشأ سجل عميل وفرصة تجارية مفتوحة لـ', h('b', null, lead.name || lead.company || lead.ref_code), '، ويخرج من مراحل المتابعة. تأكد أن الاتفاق تم فعلاً.'),
      h('label', { class: 'f' }, h('span', null, 'عنوان الفرصة التجارية'), title),
      h('label', { class: 'f' }, h('span', null, 'قيمة الفرصة'), value, h('small', null, 'بالريال. اتركها فارغة إن لم تُحدد القيمة بعد.')),
    ], async () => {
      const r = await api('POST', `/leads/${lead.id}/convert`, { title: title.value.trim() || undefined, value: value.value === '' ? undefined : Number(value.value) });
      done = true; toast('تم التحويل إلى عميل'); if (onDone) onDone(); return r;
    }, 'تحويل وإنشاء فرصة');
    dlg.addEventListener('close', () => { if (!done && onCancel) onCancel(); });
  }
  function crmLostDialog(lead, onDone, onCancel) {
    const reason = h('textarea', { rows: 3, maxlength: 500, placeholder: 'مثال: اختار منافساً، أو السعر أعلى من ميزانيته، أو تأجل المشروع' });
    let done = false;
    const dlg = dialog('إغلاق كخسارة', [
      h('p', null, 'سيُغلق سجل ', h('b', null, lead.name || lead.company || lead.ref_code), ' كخسارة. سبب الخسارة إلزامي، وهو ما تراجعه لاحقاً لتعرف أين تتعثر الصفقات.'),
      h('label', { class: 'f' }, h('span', null, 'سبب الخسارة *'), reason),
    ], async () => {
      if (!reason.value.trim()) throw new Error('اكتب سبب الخسارة أولاً');
      const r = await api('PATCH', `/leads/${lead.id}`, { status: 'lost', reason: reason.value.trim() });
      done = true; toast('أُغلق السجل كخسارة'); if (onDone) onDone(); return r;
    }, 'إغلاق كخسارة');
    dlg.addEventListener('close', () => { if (!done && onCancel) onCancel(); });
    reason.focus();
  }
  async function crmMove(lead, stage, onDone, onCancel) {
    if (!stage || stage === lead.status) { if (onCancel) onCancel(); return; }
    if (stage === 'converted') return crmConvertDialog(lead, onDone, onCancel);
    if (stage === 'lost') return crmLostDialog(lead, onDone, onCancel);
    const r = await act(() => api('PATCH', `/leads/${lead.id}`, { status: stage }), `نُقل إلى مرحلة «${crmStageLabel(stage)}»`);
    if (r) { if (onDone) onDone(); } else if (onCancel) onCancel();
  }

  let crmDrag = null;
  function crmCard(l, onDone) {
    const writable = can('leads.write') && l.status !== 'converted' && !l.deleted_at && !l.merged_into_id;
    const sel = h('select', { class: 'crm-card-stage', 'aria-label': `نقل ${l.name || l.ref_code} إلى مرحلة أخرى`,
      onchange: () => crmMove(l, sel.value, onDone, () => { sel.value = l.status; }) },
      CRM_STAGE[l.status] ? null : h('option', { value: l.status }, crmStageLabel(l.status)),
      CRM_STAGES.map(s => h('option', { value: s.key }, s.label)));
    sel.value = l.status;
    const age = crmDays(l.stage_changed_at || l.updated_at || l.created_at);
    const card = h('article', { class: 'crm-card' + (l.is_stale ? ' stale' : ''), tabindex: 0, role: 'link',
      'aria-label': `فتح ملف ${l.name || l.company || l.ref_code}`,
      onclick: (e) => { if (!e.target.closest('a,select,button,input')) location.hash = `#/leads/${l.id}`; },
      onkeydown: (e) => { if (e.key === 'Enter' && e.target === card) location.hash = `#/leads/${l.id}`; } },
      h('div', { class: 'crm-card-top' },
        h('a', { class: 'crm-card-name', href: `#/leads/${l.id}` }, l.name || l.company || l.email || l.phone || 'بدون اسم'),
        l.assigned_email || l.assigned_name ? h('span', { class: 'crm-av', title: 'المسؤول: ' + (l.assigned_name || l.assigned_email) }, crmInitials(l)) : null),
      l.name && l.company ? h('div', { class: 'crm-card-co' }, icon('building'), l.company) : null,
      l.interest ? h('div', { class: 'crm-card-interest' }, l.interest) : null,
      l.next_step ? h('div', { class: 'crm-card-next' }, icon('target'), h('span', null, l.next_step)) : null,
      h('div', { class: 'crm-card-chips' },
        h('span', { class: 'crm-src ' + (l.source || '') }, T.source[l.source] || l.source || 'مصدر غير معروف'),
        crmPrioBadge(l),
        l.is_fresh ? h('span', { class: 'crm-fresh' }, 'وصل حديثاً') : null,
        crmDueBadge(l),
        l.is_stale && !l.follow_up_overdue ? h('span', { class: 'crm-stale-badge' }, icon('hourglass'), 'راكد بلا حركة') : null),
      h('div', { class: 'crm-card-foot' },
        l.expected_value != null && l.expected_value !== '' ? h('span', { class: 'crm-card-value' }, moneyEl(l.expected_value)) : h('span', { class: 'crm-card-value none' }, 'بلا قيمة متوقعة'),
        h('span', { class: 'crm-card-age', title: 'المدة في هذه المرحلة' }, icon('clock'), crmDaysText(age))),
      writable ? h('label', { class: 'crm-card-move' }, h('span', null, 'نقل إلى'), sel) : null);
    if (writable) {
      card.draggable = true;
      card.addEventListener('dragstart', (e) => {
        crmDrag = l; card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', String(l.id)); } catch (_) { /* بعض المتصفحات ترفض خارج السحب */ }
      });
      card.addEventListener('dragend', () => { crmDrag = null; card.classList.remove('dragging'); document.querySelectorAll('.crm-col.over').forEach(c => c.classList.remove('over')); });
    }
    return card;
  }
  function crmBoard(data, onDone) {
    const byKey = Object.fromEntries(((data && data.stages) || []).map(s => [s.stage, s]));
    const board = h('div', { class: 'crm-board', role: 'region', 'aria-label': 'لوحة مراحل العملاء المحتملين' });
    for (const st of CRM_STAGES) {
      const col = byKey[st.key] || { count: 0, value: 0, items: [] };
      const items = col.items || [];
      const value = col.value != null ? col.value : items.reduce((a, l) => a + (Number(l.expected_value) || 0), 0);
      const cards = h('div', { class: 'crm-col-cards' },
        items.length ? items.map(l => crmCard(l, onDone)) : h('div', { class: 'crm-col-empty' }, 'لا سجلات في هذه المرحلة'));
      const column = h('section', { class: 'crm-col crm-col-' + st.key, 'aria-label': `مرحلة ${st.label}` },
        h('header', { class: 'crm-col-head' },
          h('div', { class: 'crm-col-title' }, h('span', { class: 'crm-col-dot' }), icon(st.icon), h('b', null, st.label),
            h('span', { class: 'crm-col-count' }, num(col.count != null ? col.count : items.length))),
          h('div', { class: 'crm-col-value' }, value ? moneyEl(value) : 'بلا قيمة متوقعة'),
          h('p', { class: 'crm-col-hint' }, st.hint)),
        cards);
      if (can('leads.write')) {
        column.addEventListener('dragover', (e) => { if (!crmDrag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; column.classList.add('over'); });
        column.addEventListener('dragleave', (e) => { if (!column.contains(e.relatedTarget)) column.classList.remove('over'); });
        column.addEventListener('drop', (e) => {
          e.preventDefault(); column.classList.remove('over');
          const lead = crmDrag; crmDrag = null;
          if (lead) crmMove(lead, st.key, onDone);
        });
      }
      board.appendChild(column);
    }
    return h('div', { class: 'crm-board-wrap' }, board,
      h('p', { class: 'small muted crm-board-note' }, 'اسحب البطاقة بين الأعمدة لنقلها، أو استخدم قائمة «نقل إلى» داخل البطاقة. النقل إلى «تحوّل إلى عميل» يفتح التحويل مع قيمة الفرصة، والنقل إلى «خسارة» يطلب سببها.'));
  }

  const crmHours = (v) => {
    if (v == null || isNaN(Number(v))) return 'لا بيانات بعد';
    const n = Number(v);
    return n < 1 ? `${Math.max(1, Math.round(n * 60))} دقيقة` : n < 48 ? `${Math.round(n * 10) / 10} ساعة` : `${Math.round(n / 24 * 10) / 10} يوم`;
  };
  const crmPct = (v) => (v == null || isNaN(Number(v)) ? '' : `${Math.round((Number(v) <= 1 ? Number(v) * 100 : Number(v)) * 10) / 10}%`);
  function crmMetrics(m) {
    if (!m) return null;
    const funnel = (m.funnel || []).filter(f => CRM_STAGE[f.stage]);
    const max = Math.max(1, ...funnel.map(f => Number(f.reached) || 0));
    const fr = m.first_response || {};
    const won = (m.won_by_source || []).map(w => ({ source: w.source, n: w.n != null ? w.n : w.count })).sort((a, b) => (b.n || 0) - (a.n || 0)).slice(0, 4);
    const pipeValue = m.open_pipeline_value != null ? m.open_pipeline_value : m.pipeline_value;
    const frN = fr.count != null ? fr.count : fr.n;
    const anyData = funnel.some(f => f.reached) || frN || won.length || pipeValue || m.stale_count;
    const tile = (ic, label, value, sub) => h('div', { class: 'crm-metric' },
      h('span', { class: 'crm-metric-ic' }, icon(ic)),
      h('div', null, h('small', null, label), h('b', null, value), sub ? h('span', { class: 'crm-metric-sub' }, sub) : null));
    return h('section', { class: 'card crm-metrics', 'aria-label': 'مؤشرات العملاء المحتملين' },
      h('div', { class: 'crm-metrics-head' }, h('h3', null, icon('chart-bar'), ' مؤشرات المتابعة'),
        h('span', { class: 'small muted' }, `آخر ${num(m.days || 90)} يوماً`)),
      anyData ? h('div', { class: 'crm-metrics-grid' },
        h('div', { class: 'crm-funnel' }, h('small', { class: 'crm-metric-label' }, 'القمع: كم سجلاً بلغ كل مرحلة'),
          funnel.length ? funnel.map(f => h('div', { class: 'crm-funnel-row' },
            h('span', { class: 'crm-funnel-stage' }, crmStageLabel(f.stage)),
            h('span', { class: 'crm-funnel-bar' }, h('i', { style: `width:${Math.max(2, Math.round((Number(f.reached) || 0) / max * 100))}%` })),
            h('b', null, num(f.reached || 0)),
            (f.conversion_from_prev != null || f.conversion_from_previous != null) ? h('span', { class: 'crm-funnel-conv', title: 'نسبة الانتقال من المرحلة السابقة' }, crmPct(f.conversion_from_prev != null ? f.conversion_from_prev : f.conversion_from_previous)) : h('span', { class: 'crm-funnel-conv' }, '')))
            : h('p', { class: 'small muted' }, 'لا بيانات قمع بعد.')),
        h('div', { class: 'crm-metrics-tiles' },
          tile('clock', 'أول رد على العميل', frN ? crmHours(fr.avg_hours) : 'لا بيانات بعد',
            frN ? `الوسيط ${crmHours(fr.median_hours)} من ${num(frN)} سجلاً` : 'يُحتسب من أول تواصل موثق'),
          tile('wallet', 'قيمة خط الأنابيب المفتوح', pipeValue ? moneyEl(pipeValue) : 'بلا قيمة متوقعة', 'مجموع القيم المتوقعة للسجلات قيد المتابعة'),
          tile('hourglass', 'سجلات راكدة تحتاج حركة', num(m.stale_count || 0), m.stale_count ? 'صفّها من «راكد يحتاج متابعة» في المرشحات' : 'لا سجلات راكدة الآن'),
          h('div', { class: 'crm-metric' }, h('span', { class: 'crm-metric-ic' }, icon('target')),
            h('div', null, h('small', null, 'أنجح المصادر في التحويل'),
              won.length ? h('div', { class: 'crm-won' }, won.map(w => h('span', { class: 'crm-src ' + (w.source || '') }, `${T.source[w.source] || w.source} · ${num(w.n)}`)))
                : h('b', null, 'لا تحويلات بعد')))))
        : h('p', { class: 'small muted crm-metrics-empty' }, 'لا بيانات كافية بعد لعرض المؤشرات. تظهر هنا تلقائياً مع أول السجلات والتواصل الموثق والتحويلات.'));
  }

  // ----- lead profile cards -----
  function crmStepper(l, reload) {
    const cur = CRM_STAGES.findIndex(s => s.key === l.status);
    const writable = can('leads.write') && l.status !== 'converted' && !l.deleted_at && !l.merged_into_id;
    const age = crmDays(l.stage_changed_at || l.updated_at || l.created_at);
    return h('section', { class: 'card crm-stepper-card', 'aria-label': 'مرحلة المتابعة' },
      h('div', { class: 'crm-stepper-head' }, h('h3', null, icon('route'), ' مرحلة المتابعة'),
        h('span', { class: 'small muted' }, cur >= 0 ? `في مرحلة «${CRM_STAGES[cur].label}» ${crmDaysText(age)}` : `الحالة الحالية: ${crmStageLabel(l.status)}`)),
      h('ol', { class: 'crm-stepper' }, CRM_STAGES.map((s, i) => {
        const state = i === cur ? 'current' : (cur >= 0 && l.status !== 'lost' && i < cur ? 'done' : '');
        const inner = [h('span', { class: 'crm-step-dot' }, icon(state === 'done' ? 'check' : s.icon)), h('span', { class: 'crm-step-label' }, s.label)];
        return h('li', { class: 'crm-step ' + state + ' crm-step-' + s.key },
          writable && i !== cur
            ? h('button', { type: 'button', class: 'crm-step-btn', title: `نقل إلى مرحلة ${s.label}`, onclick: () => crmMove(l, s.key, reload) }, inner)
            : h('span', { class: 'crm-step-btn static', 'aria-current': i === cur ? 'step' : null }, inner));
      })),
      cur >= 0 ? h('p', { class: 'small muted crm-stepper-hint' }, CRM_STAGES[cur].hint, writable ? '. اضغط أي مرحلة لنقل السجل إليها.' : '.') : null,
      l.status === 'lost' && l.lost_reason ? h('div', { class: 'crm-lost-reason' }, icon('info-circle'), h('span', null, h('b', null, 'سبب الخسارة: '), l.lost_reason)) : null);
  }
  function crmNextStepCard(l, reload, out) {
    const step = h('textarea', { rows: 2, maxlength: 500, placeholder: 'مثال: إرسال عرض سعر الموقع الذكي مع باقة الحضور، ومتابعته إن لم يرد خلال يومين' });
    step.value = l.next_step || '';
    const at = h('input', { type: 'date', value: l.next_follow_up_at ? new Date(new Date(l.next_follow_up_at).getTime() + 3 * 3600e3).toISOString().slice(0, 10) : '' });
    const overdue = l.next_follow_up_at && new Date(l.next_follow_up_at) <= new Date();
    return h('section', { class: 'card crm-next-card' + (overdue ? ' is-overdue' : ''), 'aria-label': 'الخطوة التالية، التزام تجاه العميل' },
      h('div', { class: 'crm-card-head' }, h('span', { class: 'crm-card-ic next' }, icon('target')),
        h('div', null, h('h3', null, 'الخطوة التالية'), h('p', { class: 'crm-card-sub' }, 'التزام واحد تجاه العميل: ماذا ستفعل له، ومتى؟')),
        h('span', { class: 'crm-card-tag next' }, overdue ? 'حان موعدها' : 'خطة المتابعة')),
      l.next_step ? h('p', { class: 'crm-next-now' }, l.next_step, l.next_follow_up_at ? h('small', null, `${overdue ? 'كان موعدها' : 'موعدها'} ${fmtDate(l.next_follow_up_at)}`) : null)
        : h('p', { class: 'crm-next-empty' }, icon('alert-triangle'), ' لا خطوة محددة بعد. حدد إجراءً واحداً وموعداً حتى لا يركد السجل، وسيُنبهك النظام إن تأخر.'),
      h('label', { class: 'f' }, h('span', null, 'الإجراء الذي التزمت به للعميل'), step),
      h('label', { class: 'f' }, h('span', null, 'موعد تنفيذ الالتزام'), at),
      h('button', { class: 'btn primary w-100', type: 'button', onclick: async () => {
        if (await act(() => api('PATCH', `/leads/${l.id}`, { next_step: step.value.trim() || null, next_follow_up_at: at.value ? at.value + 'T09:00:00+03:00' : null }), 'حُفظت الخطوة التالية', out)) reload();
      } }, 'حفظ الخطوة والموعد'));
  }
  function crmRemindersCard(l, reload, out) {
    const reminders = (l.reminders || []).slice().sort((a, b) => (a.done_at ? 1 : 0) - (b.done_at ? 1 : 0) || new Date(a.due_at) - new Date(b.due_at));
    const body = h('input', { type: 'text', maxlength: 300, placeholder: 'مثال: ذكرني بمراجعة عقده نهاية الشهر' });
    const due = h('input', { type: 'datetime-local' });
    const patch = async (r, payload, msg) => { if (await act(() => api('PATCH', `/leads/${l.id}/reminders/${r.id}`, payload), msg, out)) reload(); };
    return h('section', { class: 'card crm-reminders-card', 'aria-label': 'التذكيرات، منبهات شخصية لك' },
      h('div', { class: 'crm-card-head' }, h('span', { class: 'crm-card-ic remind' }, icon('bell')),
        h('div', null, h('h3', null, 'تذكيراتي'), h('p', { class: 'crm-card-sub' }, 'منبهات شخصية لك أنت، ويمكن أن تكون عدة. لا تغير خطة العميل ولا مرحلته.')),
        h('span', { class: 'crm-card-tag remind' }, 'منبه لك')),
      reminders.length ? h('ul', { class: 'crm-reminders' }, reminders.map(r => {
        const over = !r.done_at && new Date(r.due_at) <= new Date();
        return h('li', { class: 'crm-reminder' + (r.done_at ? ' done' : over ? ' over' : '') },
          h('span', { class: 'crm-reminder-ic' }, icon(r.done_at ? 'circle-check' : 'bell')),
          h('div', { class: 'crm-reminder-b' }, h('b', null, r.body || 'تذكير بالمتابعة'),
            h('small', null, r.done_at ? `أُنجز ${fmtDate(r.done_at)}` : `${over ? 'مستحق منذ' : 'يستحق'} ${fmtDate(r.due_at)}${r.created_by ? ' · أنشأه ' + r.created_by : ''}`)),
          !r.done_at && can('leads.write') ? h('span', { class: 'crm-reminder-a' },
            h('button', { class: 'btn sm', type: 'button', title: 'تأجيل يوماً واحداً', onclick: () => patch(r, { snooze_days: 1 }, 'أُجّل التذكير يوماً') }, 'تأجيل يوم'),
            h('button', { class: 'btn sm primary', type: 'button', onclick: () => patch(r, { done: true }, 'أُنجز التذكير') }, icon('check'), 'تم')) : null);
      })) : h('p', { class: 'small muted' }, 'لا منبهات بعد. أضف منبهاً لنفسك، مثل: ذكرني قبل اجتماعه بيوم.'),
      can('leads.write') ? h('div', { class: 'crm-reminder-add' },
        h('label', { class: 'f' }, h('span', null, 'منبه جديد لنفسي'), body),
        h('label', { class: 'f' }, h('span', null, 'موعد المنبه'), due),
        h('button', { class: 'btn w-100', type: 'button', onclick: async () => {
          if (!due.value) { toast('حدد موعد التذكير أولاً', true); return; }
          if (await act(() => api('POST', `/leads/${l.id}/reminders`, { due_at: new Date(due.value).toISOString(), body: body.value.trim() || undefined }), 'أُضيف التذكير', out)) reload();
        } }, icon('plus'), 'إضافة تذكير')) : null);
  }
  function crmEventCard(l, reload, out) {
    const channel = h('select', null, Object.entries(CRM_CHANNEL).map(([k, [label]]) => h('option', { value: k }, label)));
    const outcome = h('input', { type: 'text', maxlength: 200, placeholder: 'النتيجة، مثال: طلب عرض سعر مفصلاً' });
    const body = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'تفاصيل التواصل وما اتُّفق عليه' });
    return h('div', { class: 'card crm-event-card' }, h('h3', null, icon('messages'), ' تسجيل تواصل'),
      h('p', { class: 'small muted' }, 'وثّق كل مكالمة واجتماع ورسالة هنا. التوثيق هو ما يبني الخط الزمني ويُحتسب في سرعة أول رد.'),
      h('label', { class: 'f' }, h('span', null, 'القناة'), channel),
      h('label', { class: 'f' }, h('span', null, 'النتيجة'), outcome),
      h('label', { class: 'f' }, h('span', null, 'التفاصيل'), body),
      h('button', { class: 'btn primary w-100', type: 'button', onclick: async () => {
        if (!outcome.value.trim() && !body.value.trim()) { toast('اكتب نتيجة التواصل أو تفاصيله أولاً', true); return; }
        if (await act(() => api('POST', `/leads/${l.id}/events`, { channel: channel.value, outcome: outcome.value.trim() || undefined, body: body.value.trim() || undefined }), 'سُجّل التواصل', out)) reload();
      } }, 'تسجيل التواصل'));
  }
  function crmSuggestionBox(l, reload, out) {
    const sug = l.priority_suggestion;
    if (!sug || !sug.suggested) return null;
    const differs = sug.suggested !== (l.priority || 'normal');
    return h('div', { class: 'crm-suggestion' },
      h('div', { class: 'crm-suggestion-h' }, icon('sparkles'), h('b', null, `الأولوية المقترحة: ${PRIO[sug.suggested] || sug.suggested}`)),
      (sug.reasons || []).length ? h('ul', null, sug.reasons.map(r => h('li', null, r))) : null,
      differs ? h('button', { class: 'btn sm primary', type: 'button', onclick: async () => {
        if (await act(() => api('PATCH', `/leads/${l.id}`, { priority: sug.suggested }), 'طُبّقت الأولوية المقترحة', out)) reload();
      } }, 'تطبيق المقترح') : h('p', { class: 'small muted' }, 'الأولوية الحالية مطابقة للمقترح.'));
  }
  function crmEditCard(l, reload, out) {
    const f = {
      name: h('input', { type: 'text', maxlength: 160, value: l.name || '' }),
      company: h('input', { type: 'text', maxlength: 160, value: l.company || '' }),
      email: h('input', { type: 'email', maxlength: 160, class: 'ltr', value: l.email || '' }),
      phone: h('input', { type: 'tel', maxlength: 20, class: 'ltr', value: l.phone || '' }),
      interest: h('input', { type: 'text', maxlength: 160, value: l.interest || '' }),
      expected_value: h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', value: l.expected_value == null ? '' : l.expected_value }),
    };
    const row = (label, el) => h('label', { class: 'f' }, h('span', null, label), el);
    return h('div', { class: 'card' }, h('h3', null, icon('pencil'), ' بيانات التواصل والقيمة'),
      row('الاسم', f.name), row('الشركة', f.company), row('البريد الإلكتروني', f.email), row('الجوال', f.phone),
      row('الاهتمام أو الخدمة المطلوبة', f.interest), row('القيمة المتوقعة بالريال', f.expected_value),
      h('button', { class: 'btn w-100', type: 'button', onclick: async () => {
        const payload = { name: f.name.value.trim() || null, company: f.company.value.trim() || null, email: f.email.value.trim() || null,
          phone: f.phone.value.trim() || null, interest: f.interest.value.trim() || null,
          expected_value: f.expected_value.value === '' ? null : Number(f.expected_value.value) };
        if (await act(() => api('PATCH', `/leads/${l.id}`, payload), 'حُفظت البيانات', out)) reload();
      } }, 'حفظ البيانات'));
  }
  const crmCopy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('نُسخت المسودة، راجعها قبل الإرسال'); return; } catch (_) { /* بديل للمتصفحات القديمة */ }
    const ta = h('textarea', { class: 'crm-copy-fallback' }); ta.value = text; document.body.appendChild(ta);
    ta.select(); try { document.execCommand('copy'); toast('نُسخت المسودة، راجعها قبل الإرسال'); } catch (_) { toast('تعذر النسخ التلقائي، انسخ النص يدوياً', true); }
    ta.remove();
  };
  function crmDraftsCard(l) {
    const box = h('div', { class: 'crm-drafts' }, h('p', { class: 'small muted' }, 'جار تحميل المسودات...'));
    api('GET', `/leads/${l.id}/drafts`).then(r => {
      clear(box);
      const drafts = (r && r.drafts) || [];
      if (!drafts.length) { box.appendChild(h('p', { class: 'small muted' }, 'لا مسودات مقترحة لهذا السجل حالياً.')); return; }
      for (const d of drafts) {
        box.appendChild(h('div', { class: 'crm-draft' },
          h('div', { class: 'crm-draft-h' }, h('b', null, d.title || 'مسودة'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => crmCopy(d.body || '') }, icon('copy'), 'نسخ')),
          h('p', { class: 'pre' }, d.body || '')));
      }
    }).catch(() => { clear(box); box.appendChild(h('p', { class: 'small muted' }, 'تعذر تحميل المسودات الآن.')); });
    return h('div', { class: 'card' }, h('h3', null, icon('note'), ' مسودات رسائل مقترحة'),
      h('p', { class: 'small muted' }, 'مسودات للمراجعة والنسخ فقط، ولا يُرسل أي شيء تلقائياً. عدّل النص بما يناسب العميل ثم أرسله بنفسك من القناة المناسبة.'),
      box);
  }
  function crmTimeline(l, p) {
    const items = [];
    for (const a of l.activities || []) {
      if (a.kind === 'reminder' && (l.reminders || []).length) continue; // التذكيرات تظهر من قائمتها أدناه
      const ch = a.data && CRM_CHANNEL[a.data.channel];
      const emEv = a.data && a.data.email_event;
      items.push({ at: a.at, kind: a.kind, icon: emEv ? ({ 'email.delivered': 'checks', 'email.opened': 'mail-opened', 'email.clicked': 'hand-click' }[emEv] || 'mail') : ch ? ch[1] : a.kind === 'note' ? 'note' : a.kind === 'status' ? 'arrows-exchange'
          : a.kind === 'assign' ? 'user-check' : a.kind === 'event' ? 'messages' : a.kind === 'reminder' ? 'bell'
          : a.kind === 'customer' || a.kind === 'opportunity' ? 'circle-check' : a.kind === 'duplicate' ? 'copy'
          : a.kind === 'referral' ? 'arrows-split-2' : a.kind === 'whatsapp' ? 'brand-whatsapp' : a.kind === 'created' ? 'inbox' : 'point',
        title: emEv ? 'حالة البريد' : a.kind === 'event' && ch ? `تواصل عبر ${ch[0]}` : KIND[a.kind] || a.kind,
        meta: a.actor || 'النظام',
        body: [a.kind === 'status' && a.data ? `${crmStageLabel(a.data.from)} ← ${crmStageLabel(a.data.to)}` : null,
          a.data && a.data.outcome ? `النتيجة: ${a.data.outcome}` : null, a.body].filter(Boolean).join('\n') });
    }
    for (const r of p.requests || []) items.push({ at: r.created_at, kind: 'request', icon: 'inbox',
      title: `طلب جديد: ${r.type || 'طلب من الموقع'}`, meta: r.ref_code, body: r.message || '', href: `#/requests/${r.id}` });
    for (const r of l.reminders || []) items.push({ at: r.due_at, kind: 'reminder', icon: r.done_at ? 'circle-check' : 'bell',
      title: r.done_at ? 'تذكير أُنجز' : 'تذكير بالمتابعة', meta: r.done_at ? `أُنجز ${fmtDate(r.done_at)}` : (new Date(r.due_at) <= new Date() ? 'مستحق الآن' : 'قادم'),
      body: r.body || '' });
    items.sort((a, b) => new Date(b.at) - new Date(a.at));
    if (!items.length) return h('div', { class: 'card small muted' }, 'لا نشاط مسجل بعد. سجّل أول تواصل من بطاقة «تسجيل تواصل» ليبدأ الخط الزمني.');
    return h('div', { class: 'card' }, h('ol', { class: 'rq-tl rq-scroll crm-timeline' }, items.map(it =>
      h('li', { class: 'rq-ev crm-ev-' + it.kind }, h('span', { class: 'rq-ev-ic' }, icon(it.icon)),
        h('div', null, h('div', null, it.href ? h('a', { href: it.href }, h('b', null, it.title)) : h('b', null, it.title),
            ' ', h('span', { class: 'small muted' }, `${fmtDate(it.at)}${it.meta ? ' · ' + it.meta : ''}`)),
          it.body ? h('div', { class: 'pre' + (it.kind === 'note' ? ' rq-note' : '') }, it.body) : null)))));
  }

  // ---------- leads list and board ----------
  function leadsTable(items, { enhance = false } = {}) {
    const tbl = h('table', null, h('thead', null, h('tr', null, ['المرجع', 'الاسم', 'المصدر', 'مرحلة المتابعة', 'المسوق', 'المسؤول', 'التاريخ'].map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(l => h('tr', null,
        h('td', null, h('a', { href: `#/leads/${l.id}`, class: 'mono' }, l.ref_code),
          l.deleted_at ? h('div', null, h('span', { class: 'badge spam' }, 'محذوف')) : null,
          l.archived_at ? h('div', null, h('span', { class: 'badge ld-archived-badge' }, icon('history'), ' مؤرشف')) : null),
        h('td', null, l.name || 'غير محدد', l.company ? h('div', { class: 'small muted' }, l.company) : null,
          l.next_step ? h('div', { class: 'small crm-table-next' }, icon('target'), ' ', l.next_step) : null,
          l.is_fresh ? h('div', null, h('span', { class: 'badge rq-new' }, 'وصل حديثاً')) : null),
        h('td', null, T.source[l.source] || l.source, l.page_slug ? h('div', { class: 'small muted mono' }, `/landing/${l.page_slug}/`) : null),
        h('td', null, badge(l.status), crmSugDiff(l) || (l.priority && l.priority !== 'normal') ? h('div', null, crmPrioBadge(l)) : null, followBadge(l),
          l.expected_value != null && l.expected_value !== '' ? h('div', { class: 'small' }, moneyEl(l.expected_value)) : null,
          l.is_stale && !l.follow_up_overdue ? h('div', null, h('span', { class: 'badge rq-stale' }, icon('bell'), ' راكد بلا حركة')) : null),
        h('td', { class: 'small' }, l.affiliate_name ? [l.affiliate_name, h('div', null, badge(l.referral_status))] : 'بدون مسوق'),
        h('td', { class: 'small' }, l.assigned_name || l.assigned_email || 'بدون مسؤول'),
        h('td', { class: 'small', 'data-sort-value': l.created_at || '' }, fmtDate(l.created_at)))) : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا يوجد عملاء محتملون بهذه التصفية.'))));
    return enhance ? sortableTable(tbl, { filter: true, label: 'العملاء المحتملين' }) : tbl;
  }
  async function viewLeads() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const deleted = qs.get('deleted') === '1';
    const archived = !deleted && qs.get('archived') === '1';
    const view = deleted || archived || qs.get('view') === 'list' ? 'list' : 'board';
    const [people, metrics] = await Promise.all([
      cached('assignees', '/leads/assignees').catch(() => []),
      deleted || archived ? Promise.resolve(null) : api('GET', '/leads/metrics?days=90').catch(() => null),
    ]);
    let list = null; let board = null;
    if (view === 'board') {
      const bq = new URLSearchParams();
      for (const k of ['q', 'source', 'priority', 'assigned', 'followup']) if (qs.get(k)) bq.set(k, qs.get(k));
      board = await api('GET', '/leads/board' + (bq.toString() ? '?' + bq : ''));
    } else {
      list = await api('GET', '/leads?' + qs);
    }
    const main = shell('إدارة العملاء المحتملين', [
      can('leads.write') ? h('button', { class: 'btn primary', type: 'button', onclick: () => manualLeadDialog() }, icon('plus'), 'تسجيل عميل محتمل') : null,
      h('a', { class: 'btn', href: '/api/hub/leads/export.csv?' + qs, download: '' }, 'تصدير CSV')]);
    main.append(lcHow([
      ['الطلب والعميل المحتمل والعميل', LC_DEFS],
      ['مراحل المتابعة السبع', [
        'اللوحة هي العرض الافتراضي: كل عمود مرحلة، وكل بطاقة سجل. اسحب البطاقة بين الأعمدة أو استخدم قائمة «نقل إلى» داخلها.',
        'المراحل: جديد، ثم تم التواصل، ثم مؤهل، ثم عرض سعر، ثم تفاوض، وبعدها التحويل إلى عميل أو الإغلاق خسارة بسبب مسجل.',
        'تحت عنوان كل عمود معيار الخروج منه: ما يجب أن يتحقق قبل نقل السجل إلى المرحلة التالية، ومجموع القيم المتوقعة في العمود.',
        'لكل سجل خطوة تالية وموعدها، وتذكيرات، وسجل تواصل موثق. السجل بلا خطوة تالية أو بلا حركة يظهر راكداً في اللوحة والمؤشرات.',
        'الأولوية يدوية، وقد يقترح النظام أولوية مختلفة تظهر كنقطة على البطاقة مع أسبابها في ملف السجل، وتطبيقها قرارك.',
        'طلب جديد من شخص معروف ينضم إلى سجله القائم ولا ينشئ سجلاً مكرراً، والتسجيل اليدوي ينبهك عند وجود سجل مطابق قبل الإنشاء.',
        'إن وجد سجلان للشخص نفسه، ادمجهما من ملف أحدهما: تنتقل الطلبات إلى السجل الباقي ويختفي المكرر من القوائم.',
        'نقرة واتساب ليست عميلاً محتملاً: سجل المحادثة يدوياً برقم المرجع الظاهر في رسالة العميل.']],
      ['الأرشفة والحذف', LC_ARCHIVE.concat(LC_DELETE)]]));
    const metricsEl = crmMetrics(metrics);
    if (metricsEl) main.appendChild(metricsEl);
    const toggleHref = (v) => { const q = new URLSearchParams(qs); q.delete('offset'); if (v === 'board') q.delete('archived'); q.set('view', v); return '#/leads?' + q; };
    const archivedCount = list ? list.archived_count : board ? board.archived_count : null;
    const toggle = h('div', { class: 'crm-toggle', role: 'group', 'aria-label': 'طريقة العرض' },
      h('a', { class: 'crm-toggle-a' + (view === 'board' ? ' on' : ''), href: toggleHref('board'), 'aria-current': view === 'board' ? 'page' : null }, icon('layout-grid'), 'اللوحة'),
      h('a', { class: 'crm-toggle-a' + (view === 'list' ? ' on' : ''), href: toggleHref('list'), 'aria-current': view === 'list' ? 'page' : null }, icon('list-details'), 'القائمة'));
    const chips = view === 'list' ? h('div', { class: 'row' }, [['', 'الكل عدا المزعج'], ['open', 'قيد المتابعة'], ['new', 'جديد'], ['contacted', 'تم التواصل'], ['qualified', 'مؤهل'], ['proposal', 'عرض سعر'], ['negotiation', 'تفاوض'], ['converted', 'تحوّل إلى عميل'], ['lost', 'خسارة'], ['unqualified', 'غير مناسب'], ['spam', 'مزعج، غير حقيقي']]
      .map(([v, l]) => { const q = new URLSearchParams(qs); q.delete('offset'); q.set('view', 'list'); if (v) q.set('status', v); else q.delete('status');
        const n = v && list.counts[v] != null ? ` (${list.counts[v]})` : '';
        return h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/leads?' + q }, l + n); })
      .concat([archivedChip(qs, archivedCount), trashChip('#/leads', qs)])) : h('div', { class: 'row' }, archivedChip(qs, archivedCount), trashChip('#/leads', qs));
    const q = h('input', { type: 'search', placeholder: 'بحث بالاسم أو البريد أو الجوال أو المرجع', value: qs.get('q') || '' });
    const src = h('select', null, h('option', { value: '' }, 'كل المصادر'), Object.entries(T.source).map(([k, v]) => h('option', { value: k }, v)));
    src.value = qs.get('source') || '';
    const asg = h('select', null, h('option', { value: '' }, 'كل المسؤولين'), h('option', { value: 'me' }, 'المسندة لي'), h('option', { value: 'none' }, 'بدون مسؤول'),
      (people || []).map(u => h('option', { value: u.id }, u.name || u.email)));
    asg.value = qs.get('assigned') || '';
    const aff = h('select', null, h('option', { value: '' }, 'الكل'), h('option', { value: 'yes' }, 'عن طريق مسوق'));
    aff.value = qs.get('affiliate') || '';
    const prio = h('select', null, h('option', { value: '' }, 'كل الأولويات'), Object.entries(PRIO).map(([k, v]) => h('option', { value: k }, 'أولوية ' + v)));
    prio.value = qs.get('priority') || '';
    const fol = h('select', null, h('option', { value: '' }, 'كل المتابعات'), h('option', { value: 'due' }, 'متابعة مستحقة'), h('option', { value: 'stale' }, 'راكد يحتاج متابعة'));
    fol.value = qs.get('followup') || '';
    const srt = h('select', null, h('option', { value: '' }, 'الأحدث أولاً'), h('option', { value: 'priority' }, 'الأولوية أولاً'));
    srt.value = qs.get('sort') || '';
    const from = h('input', { type: 'date', value: qs.get('from') || '' }); const to = h('input', { type: 'date', value: qs.get('to') || '' });
    main.append(h('div', { class: 'crm-viewbar' }, toggle, chips));
    main.append(h('form', { class: 'card row filters', onsubmit: (e) => { e.preventDefault();
      const n = new URLSearchParams(Object.entries({ view, status: qs.get('status') || '', deleted: qs.get('deleted') || '', archived: qs.get('archived') || '', q: q.value, source: src.value, assigned: asg.value, affiliate: aff.value, priority: prio.value, followup: fol.value, sort: srt.value, from: from.value, to: to.value }).filter(([, v]) => v));
      location.hash = '#/leads?' + n; } },
      h('span', { class: 'spacer' }, q), src, asg, view === 'list' ? aff : null, prio, fol,
      view === 'list' ? [srt, from, to] : null, h('button', { class: 'btn', type: 'submit' }, 'تصفية')));
    if (view === 'board') {
      const total = (board.stages || []).reduce((a, s) => a + (Number(s.count) || 0), 0);
      main.append(h('p', { class: 'small muted' }, `${num(total)} سجل في اللوحة بمراحلها السبع.`), crmBoard(board, () => viewLeads()));
    } else {
      main.append(h('p', { class: 'small muted' }, deleted ? `${list.total} سجل محذوف. افتح السجل لاستعادته.` : archived ? `${list.total} سجل مؤرشف. افتح السجل لإخراجه من الأرشيف، أو اتركه: يعود تلقائياً إن تواصل العميل من جديد.` : `${list.total} نتيجة.`), leadsTable(list.items, { enhance: true }));
      const off = Number(qs.get('offset') || 0);
      if (list.total > off + list.items.length) { const n = new URLSearchParams(qs); n.set('offset', off + 50); main.appendChild(h('a', { class: 'btn', href: '#/leads?' + n }, 'التالي')); }
    }
  }
  // ---------- site requests (owner 6.34): the site's project request form, with its answers and the referral code ----------
  const RQ = {
    service: { launch: 'تطوير المنصات والأنظمة', grow: 'تحديث الأنظمة القائمة', auto: 'أتمتة العمليات', connect: 'الربط الحكومي والامتثال', scale: 'الجاهزية للاستثمار والتوسع', unsure: 'غير متأكد' },
    sector: { fintech: 'تقنية مالية', proptech: 'عقارات', healthtech: 'صحة', insurtech: 'تأمين', ecommerce: 'تجارة إلكترونية', ondemand: 'حسب الطلب', logistics: 'لوجستيات', other: 'قطاع آخر' },
    stage: { pre: 'قبل الإطلاق', live: 'منصة قائمة', invest: 'تحضير لاستثمار' },
    time: { morning: 'صباحاً', noon: 'ظهراً', afternoon: 'عصراً', evening: 'مساءً', any: 'أي وقت' },
    code: { referral_review: ['إحالة قيد المراجعة', 'under_review'], matched_existing: ['يطابق رابط المسوق', 'approved'], other_affiliate: ['لمسوق آخر (الإحالة لصاحب أول زيارة)', 'pending'], invalid: ['كود غير صالح', 'rejected'], not_tracked: ['لم يُحتسب', 'closed'] },
  };
  const rqLabel = (k, v) => (v ? (RQ[k][v] || v) : '—');
  // ---------- requests inbox (owner 6.49): every form, its source, status, notes and the email conversation ----------
  const RS = { new: 'جديد', in_progress: 'قيد المتابعة', replied: 'تم الرد', waiting: 'بانتظار العميل', done: 'مكتمل', closed: 'مغلق', spam: 'مزعج' };
  const rsBadge = (s) => h('span', { class: 'badge rq-' + s }, RS[s] || s);
  const RQ_EV = { received: ['وصل الطلب', 'inbox'], note: ['ملاحظة داخلية', 'note'], status: ['تغيير الحالة', 'arrows-exchange'], assign: ['إسناد', 'user-check'],
    email_out: ['رسالة للعميل', 'send'], email_in: ['رد من العميل', 'mail-opened'], crm: ['نسخة خارجية سابقة', 'cloud-upload'], email_event: ['حالة البريد', 'checks'],
    reminder: ['تذكير بالمتابعة', 'bell'], follow_up: ['موعد المتابعة', 'bell'], delete: ['حُذف الطلب', 'trash'], restore: ['استُعيد الطلب', 'history'] };
  const ago = (v) => { if (!v) return ''; const m = Math.round((Date.now() - new Date(v)) / 60000);
    return m < 1 ? 'الآن' : m < 60 ? `قبل ${m} دقيقة` : m < 1440 ? `قبل ${Math.round(m / 60)} ساعة` : `قبل ${Math.round(m / 1440)} يوم`; };
  const srcChip = (s) => h('span', { class: 'rq-src ' + s.kind }, icon(s.kind === 'landing' ? 'rocket' : 'world'), s.label);
  // Spam false-positive release (owner 6.126 backend, surfaced 6.127): normal
  // intake creates/links the lead; no retroactive attribution is claimed.
  function releaseSpamBtn(r, after) {
    if (r.status !== 'spam' || r.deleted_at || !can('leads.write')) return null;
    return h('button', { class: 'btn sm', type: 'button', onclick: (e) => { e.stopPropagation();
      dialog('تحرير طلب من المزعج', [h('p', null, 'سيُعامل هذا الطلب كطلب حقيقي: ينشأ سجل عميل محتمل أو ينضم إلى سجل قائم بنفس البريد أو الجوال، ويظهر في قائمة الطلبات كطلب جديد.'),
        h('p', { class: 'small muted' }, 'لا يُنسب الطلب بأثر رجعي إلى أي مسوق؛ الإسناد يبدأ من التواصل التالي فقط.')],
      async () => { const x = await api('POST', `/requests/${r.ref_code}/release-spam`, {});
        toast('حُرّر الطلب من المزعج وأصبح طلبًا جديدًا'); if (after) after(); return x; }, 'تحرير الطلب'); } },
      icon('inbox'), 'ليس مزعجًا — تحرير');
  }
  async function viewRequests() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const [list, st] = await Promise.all([api('GET', '/requests?' + qs), api('GET', '/requests/stats?days=30')]);
    const main = shell('الطلبات', [h('a', { class: 'btn', href: '/api/hub/leads/export.csv', download: '' }, 'تصدير CSV')]);
    main.append(lcHow([
      ['الطلب والعميل المحتمل والعميل', LC_DEFS],
      ['من أين تأتي الطلبات؟', [
        'كل طلب يصل من أي نموذج: صفحات الهبوط ونموذج «ابدأ مشروعك» وصفحة «تواصل معنا» وطلبات المنتجات.',
        'طلب الشخص المعروف ينضم إلى سجل عميله المحتمل القائم عند تطابق الجوال أو البريد، ويبقى طلباً مستقلاً برقمه وحالته ومراسلاته.',
        'داخل الطلب تجد مصدره وحملته وبيانات التتبع، ورابطاً إلى ملف العميل المحتمل، وإلى العميل إن كان محولاً.',
        'الطلبات المزعجة الآلية لا تنشئ عميلاً محتملاً ولا تظهر إلا عند تصفية «مزعج».']],
      ['المتابعة والتنبيه', [
        'طلب جديد بلا رد بعد يوم عمل يصلك عنه تذكير مرة في اليوم، وموعد المتابعة الذي تحدده بنفسك يرسل تذكيراً عند حلوله.',
        'تنبيه الطلب الجديد يصلك بالبريد وداخل اللوحة. المستلمون وحالة البريد ظاهرون أسفل هذا الشرح، وضبطهم من الإعدادات ثم البريد الإلكتروني.']],
      ['الحذف والاستعادة', [...LC_DELETE, 'حذف طلب لا يمس العميل المحتمل ولا العميل ولا طلباتهما الأخرى.']]]));
    const nt = st.notify || {};
    if (!nt.mail_configured || !nt.rule_active || !(nt.recipients || []).length) {
      main.append(h('div', { class: 'rq-alert in' }, icon('mail'), h('b', null, 'تنبيه الطلب الجديد بالبريد غير مكتمل: '),
        !nt.mail_configured ? 'إرسال البريد غير مضبوط، فالتنبيه داخل اللوحة فقط ولا يصلك بريد. '
          : !nt.rule_active ? 'قاعدة تنبيه الطلب الجديد بالبريد متوقفة. ' : 'لا يوجد مستلم للتنبيه. ',
        h('a', { href: '#/settings/email' }, 'اضبطه من الإعدادات ثم البريد الإلكتروني')));
    } else {
      main.append(h('p', { class: 'small muted' }, icon('mail'), ` تنبيه الطلب الجديد يصل بالبريد إلى: ${nt.recipients.join('، ')}. تغيير المستلمين من `, h('a', { href: '#/settings/email' }, 'الإعدادات ثم البريد الإلكتروني'), '.'));
    }
    main.append(h('div', { class: 'kpi-grid rq-kpis' }, [
      kpi({ title: 'طلبات آخر 30 يوماً', ic: 'inbox', value: num(st.total), rows: [['جديدة بانتظار أول رد', num(st.new)], ['متأخرة بلا رد (أكثر من يوم عمل)', num(st.stale || 0)], ['قيد المتابعة', num(st.working)], ['مكتملة', num(st.done)], ['مفتوحة الآن (كل الفترات)', num(st.open)]] }),
      kpi({ title: 'طلبات صفحات الهبوط (30 يوماً)', ic: 'route', value: num(st.from_landing), rows: [['من الموقع', num(st.total - st.from_landing)], ['من عملاء سابقين', num(st.known)]] }),
      kpi({ title: 'حسب النموذج (30 يوماً)', ic: 'forms', value: num(st.by_form.length), rows: st.by_form.slice(0, 4).map(x => [x.name, num(x.n)]) }),
    ]));
    const chip = (v, l) => { const q = new URLSearchParams(qs); q.delete('offset'); q.delete('unread'); if (v) q.set('status', v); else q.delete('status');
      return h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/requests?' + q }, l); };
    const uq = new URLSearchParams(); uq.set('unread', '1');
    if (st.unread_replies) main.append(h('a', { class: 'rq-alert', href: '#/requests?' + uq }, icon('mail-opened'), h('b', null, st.unread_replies === 1 ? 'رد جديد من عميل لم يُقرأ بعد' : `${num(st.unread_replies)} ردود جديدة من العملاء لم تُقرأ بعد`), h('span', { class: 'spacer' }), 'عرضها ←'));
    if (st.stale && qs.get('age') !== 'stale') main.append(h('a', { class: 'rq-alert', href: '#/requests?age=stale' }, icon('bell'), h('b', null, st.stale === 1 ? 'طلب جديد واحد مر عليه أكثر من يوم عمل دون رد' : `${num(st.stale)} طلبات جديدة مر عليها أكثر من يوم عمل دون رد`), h('span', { class: 'spacer' }), 'عرضها ←'));
    if (st.followups_due && qs.get('followup') !== 'due') main.append(h('a', { class: 'rq-alert', href: '#/requests?followup=due' }, icon('bell'), h('b', null, st.followups_due === 1 ? 'موعد متابعة طلب واحد قد حان' : `مواعيد متابعة ${num(st.followups_due)} طلبات قد حانت`), h('span', { class: 'spacer' }), 'عرضها ←'));
    main.append(h('div', { class: 'row rq-chips' }, h('a', { class: 'btn sm' + (qs.get('unread') ? ' primary' : ''), href: '#/requests?' + uq }, icon('mail-opened'), ` ردود جديدة (${num(st.unread_replies || 0)})`),
      chip('', 'الكل'), chip('open', 'المفتوحة'), Object.entries(RS).map(([k, l]) => chip(k, l)), trashChip('#/requests', qs)));
    const q = h('input', { type: 'search', placeholder: 'بحث بالاسم أو الشركة أو البريد أو الجوال أو رقم الطلب', value: qs.get('q') || '' });
    const form = h('select', null, h('option', { value: '' }, 'كل النماذج'), list.forms.map(f => h('option', { value: f.key }, `${f.name} (${f.n})`)));
    form.value = qs.get('form') || '';
    const src = h('select', null, h('option', { value: '' }, 'كل المصادر'), h('option', { value: 'landing' }, 'صفحات الهبوط'), h('option', { value: 'site' }, 'الموقع'));
    src.value = qs.get('source') || '';
    const asg = h('select', null, h('option', { value: '' }, 'كل المسؤولين'), h('option', { value: 'me' }, 'المسندة لي'), h('option', { value: 'none' }, 'بدون مسؤول'));
    asg.value = qs.get('assigned') || '';
    const age = h('select', null, h('option', { value: '' }, 'كل الأعمار'), h('option', { value: 'today' }, 'وصلت اليوم'),
      h('option', { value: 'week' }, 'آخر 7 أيام'), h('option', { value: 'older' }, 'أقدم من 7 أيام'),
      h('option', { value: 'stale' }, 'متأخرة بلا رد (جديدة منذ أكثر من يوم عمل)'));
    age.value = qs.get('age') || '';
    main.append(h('form', { class: 'card row filters rq-filters', onsubmit: (e) => { e.preventDefault();
      const n = new URLSearchParams(Object.entries({ status: qs.get('status') || '', q: q.value, form: form.value, source: src.value, assigned: asg.value, age: age.value }).filter(([, v]) => v));
      location.hash = '#/requests?' + n; } }, h('span', { class: 'spacer' }, q), form, src, asg, age, h('button', { class: 'btn', type: 'submit' }, 'تصفية')));
    const picked = new Set();
    if (can('leads.write') && qs.get('deleted') !== '1' && list.items.length) {
      const bulkOut = h('div');
      const bulkSt = h('select', null, h('option', { value: '' }, 'تغيير الحالة إلى'), Object.entries(RS).map(([k, l]) => h('option', { value: k }, l)));
      const people = await cached('assignees', '/leads/assignees').catch(() => []);
      const bulkAsg = h('select', null, h('option', { value: '' }, 'إسناد إلى'), h('option', { value: 'none' }, 'بدون مسؤول'), people.map(u => h('option', { value: u.id }, u.name ? `${u.name} (${u.email})` : u.email)));
      main.append(bulkOut, h('div', { class: 'card row rq-bulk' }, h('b', null, 'إجراء جماعي على المحدد:'), bulkSt, bulkAsg,
        h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!picked.size) { toast('حدد طلباً واحداً على الأقل', true); return; }
          const body = { ids: [...picked] };
          if (bulkSt.value) body.status = bulkSt.value;
          if (bulkAsg.value) body.assigned_to = bulkAsg.value === 'none' ? null : Number(bulkAsg.value);
          if (!body.status && body.assigned_to === undefined) { toast('اختر حالة أو مسؤولاً', true); return; }
          if (await act(() => api('POST', '/requests/bulk', body), 'طُبق على الطلبات المحددة', bulkOut)) route();
        } }, 'تطبيق')));
    }
    main.append(h('div', { class: 'table-wrap rq-table-wrap' }, sortableTable(h('table', { class: 'rq-table cards' },
      h('thead', null, h('tr', null, ['', 'الطلب', 'العميل', 'نوع الطلب', 'من أين', 'الحالة والمتابعة', 'الوقت'].map(t => h('th', null, t)))),
      h('tbody', null, list.items.length ? list.items.map(r => h('tr', { class: r.reply_unread_at ? 'rq-replied-row' : r.status === 'new' ? 'rq-unread' : null, onclick: (e) => { if (r.status !== 'spam' && !e.target.closest('a') && !e.target.closest('input') && !e.target.closest('button')) location.hash = `#/requests/${r.id}`; } },
        h('td', { 'data-label': 'تحديد' }, can('leads.write') && qs.get('deleted') !== '1' ? h('input', { type: 'checkbox', 'aria-label': 'تحديد الطلب ' + r.ref_code, onchange: (e) => { if (e.target.checked) picked.add(r.id); else picked.delete(r.id); } }) : null),
        h('td', { 'data-label': 'الطلب' }, h('a', { href: `#/requests/${r.id}`, class: 'mono nowrap' }, r.ref_code),
          r.deleted_at ? h('div', null, h('span', { class: 'badge spam' }, 'محذوف')) : null,
          r.reply_unread_at ? h('div', null, h('span', { class: 'rq-newreply' }, icon('mail-opened'), ' رد جديد'), h('div', { class: 'small muted' }, ago(r.reply_unread_at)))
            : r.replies_in ? h('div', { class: 'small rq-reply' }, icon('mail-opened'), ` ${r.replies_in} رد`) : null),
        h('td', { 'data-label': 'العميل' }, h('div', { class: 'rq-who' }, h('span', { class: 'rq-av' }, initials(r.customer.name)),
          h('div', null, h('b', null, r.customer.name || '—'), r.customer.company ? h('div', { class: 'small muted' }, r.customer.company) : null,
            r.known_customer ? h('div', null, h('span', { class: 'badge open' }, 'عميل سابق')) : null))),
        h('td', { 'data-label': 'نوع الطلب' }, h('div', null, r.type), r.message ? h('div', { class: 'small muted rq-snip' }, r.message) : null),
        h('td', { 'data-label': 'من أين' }, srcChip(r.source), h('div', { class: 'small muted' }, r.source.title)),
        h('td', { 'data-label': 'الحالة والمتابعة' }, rsBadge(r.status), (() => { const b = releaseSpamBtn(r, () => route()); return b ? h('div', { class: 'nx-spam-rel' }, b) : null; })(), r.follow_up_due ? h('div', null, h('span', { class: 'badge rq-stale' }, icon('bell'), ' متأخر بلا رد')) : null, followBadge(r),
          r.assigned_email ? h('div', { class: 'small muted' }, r.assigned_email) : null),
        h('td', { class: 'small nowrap', 'data-label': 'الوقت', 'data-sort-value': r.created_at || '' }, fmtDate(r.created_at), h('div', { class: 'muted' }, ago(r.created_at)))))
        : h('tr', null, h('td', { colspan: 7, class: 'muted' }, qs.get('deleted') === '1' ? 'لا طلبات محذوفة.' : 'لا توجد طلبات بهذه التصفية.')))), { label: 'الطلبات' })));
    const off = Number(qs.get('offset') || 0);
    if (list.total > off + list.items.length) { const n = new URLSearchParams(qs); n.set('offset', off + 50); main.appendChild(h('a', { class: 'btn', href: '#/requests?' + n }, 'التالي')); }
  }
  // ---------- visit card on the request page (owner 6.50) ----------
  const dur = (s) => { if (s == null) return '—'; s = Math.round(s); if (s < 60) return `${s} ث`; const m = Math.floor(s / 60);
    if (m < 60) return `${m} د${s % 60 ? ` ${s % 60} ث` : ''}`; const hh = Math.floor(m / 60); return hh < 48 ? `${hh} س ${m % 60} د` : `${Math.floor(hh / 24)} يوم`; };
  const RDEV = { mobile: ['جوال', 'device-mobile'], tablet: ['جهاز لوحي', 'device-tablet'], desktop: ['كمبيوتر', 'device-desktop'] };
  const EVL = { page_view: 'فتح الصفحة', cta_click: 'ضغط زر', whatsapp_click: 'ضغط واتساب', scroll_depth: 'قرأ حتى', form_start: 'بدأ تعبئة النموذج', form_submit: 'أرسل النموذج' };
  function visitCard(r) {
    const v = r.visit || {}; const s = v.session || {}; const d = v.device || {};
    const hasCtx = (v.pages || []).length || v.visit || v.visitor;
    const card = h('div', { class: 'card rq-visit' }, h('h3', null, icon('route-2'), ' زيارة العميل ورحلته في الموقع'));
    const before = s.secs_before_submit != null ? s.secs_before_submit : v.visit ? v.visit.secs_before_submit : null;
    const pagesN = (v.pages || []).length || (v.events || []).filter(e => e.type === 'page_view').length;
    const tile = (ic, label, value, sub) => h('div', { class: 'rq-tile' }, h('span', { class: 'rq-tile-ic' }, icon(ic)), h('div', null, h('small', null, label), h('b', null, value), sub ? h('em', null, sub) : null));
    card.appendChild(h('div', { class: 'rq-tiles' },
      tile('hourglass', 'في الموقع قبل الإرسال', dur(before), s.active_secs ? `منها ${dur(s.active_secs)} قراءة فعلية` : null),
      tile('file-text', 'صفحات تصفحها', pagesN ? num(pagesN) : '—', 'في هذه الجلسة'),
      tile('repeat', 'عدد زياراته', v.visitor ? num(v.visitor.visits) : '—', v.visitor && v.visitor.visits > 1 ? 'زار الموقع من قبل' : v.visitor ? 'أول زيارة' : null),
      tile('calendar-event', 'أول زيارة', v.visitor ? fmtDate(v.visitor.first_seen_at).split('،')[0] : '—', v.visitor ? (v.visitor.days_since_first ? `قبل الطلب بـ ${v.visitor.days_since_first} يوم` : 'في نفس اليوم') : null)));
    const vi = v.visit || {}; const utm = vi.utm || {};
    const row = (k, val) => (val ? [h('dt', null, k), h('dd', null, val)] : null);
    const dv = RDEV[d.type] || ['غير معروف', 'device-desktop'];
    card.appendChild(h('div', { class: 'rq-visit-cols' },
      h('div', { class: 'rq-visit-box' }, h('h4', null, icon('flag-3'), ' من أين جاء'),
        h('div', { class: 'rq-channel ' + ((v.channel || {}).kind || 'direct') }, (v.channel || {}).label || 'غير معروف'),
        h('dl', { class: 'rq-kv' },
          row('صفحة الدخول', s.landing || vi.landing_path),
          row('أرسل الطلب من', v.submitted_on),
          row('قسم النموذج في الصفحة', r.source_section), row('آخر زر ضغطه قبل النموذج', r.source_cta),
          row('الموقع المُحيل', s.referrer_host || vi.referrer_host),
          row('المصدر (utm_source)', utm.utm_source), row('الوسيلة (utm_medium)', utm.utm_medium), row('الحملة (utm_campaign)', utm.utm_campaign), row('المحتوى (utm_content)', utm.utm_content), row('الكلمة (utm_term)', utm.utm_term),
          row('رابط التتبع', vi.link ? `${vi.link.name} (${vi.link.code})` : null),
          row('معرّف إعلان', (vi.click_ids || []).join('، ')),
          row('بداية الجلسة', s.started_at ? fmtDate(s.started_at) : vi.started_at ? fmtDate(vi.started_at) : null))),
      h('div', { class: 'rq-visit-box' }, h('h4', null, icon(dv[1]), ' الجهاز'),
        h('div', { class: 'rq-dev' }, h('span', { class: 'rq-dev-ic' }, icon(dv[1])), h('div', null, h('b', null, dv[0]), h('div', { class: 'small' }, [d.os, d.browser].filter(Boolean).join(' · ') || '—'))),
        h('dl', { class: 'rq-kv' },
          row('داخل تطبيق', d.in_app),
          row('مقاس الشاشة', d.screen ? h('span', { class: 'ltr mono' }, d.screen) : null),
          row('نافذة المتصفح', d.viewport ? h('span', { class: 'ltr mono' }, d.viewport) : null),
          row('لغة المتصفح', v.lang ? h('span', { class: 'ltr' }, v.lang) : null),
          row('المنطقة الزمنية', v.tz ? h('span', { class: 'ltr' }, v.tz) : null)))));
    // the trail: session pages (time on each) or, for older requests, the tracked events
    const trail = h('ol', { class: 'rq-trail' });
    const max = Math.max(1, ...(v.pages || []).map(p => p.secs || 0));
    // newest first (owner 6.53): the page the request was sent from leads the list
    if ((v.pages || []).length) v.pages.map((p, i) => [p, i]).reverse().forEach(([p, i]) => { const last = i === v.pages.length - 1;
      trail.appendChild(h('li', { class: last ? 'on' : null },
        h('div', { class: 'rq-trail-h' }, h('b', null, p.title || p.path), last ? h('span', { class: 'badge rq-new' }, 'أرسل الطلب من هنا') : null, h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, dur(p.secs))),
        h('div', { class: 'small muted ltr' }, p.path),
        h('progress', { class: 'rq-bar', max, value: p.secs || 0 }))); });
    else (v.events || []).slice().reverse().forEach(e => trail.appendChild(h('li', { class: e.type === 'form_submit' ? 'on' : null },
      h('div', { class: 'rq-trail-h' }, h('b', null, EVL[e.type] || e.type, e.type === 'scroll_depth' && e.depth ? ` ${e.depth}%` : '', e.label && e.type !== 'scroll_depth' ? `: ${e.label}` : ''), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, fmtDate(e.at))),
      e.path ? h('div', { class: 'small muted ltr' }, e.path) : null)));
    if (trail.childNodes.length) card.append(h('h4', { class: 'rq-trail-t' }, icon('hand-click'), ' الصفحات التي تصفحها (الأحدث أولاً)'), h('div', { class: 'rq-scroll' }, trail));
    if (!hasCtx) card.appendChild(h('p', { class: 'small muted' }, 'لا تتوفر بيانات تصفح لهذا الطلب: إما أنه وصل قبل تفعيل هذه الميزة، أو أن العميل رفض التتبع في المتصفح. بيانات الجهاز تظهر للطلبات الجديدة.'));
    return card;
  }
  // delivery story of an email we sent (owner 6.52), from Resend webhook events
  // ---------- email center (owner 6.55): every customer email, its delivery story, and new sends ----------
  const EMK = [['sent', 'المرسلة', 'send'], ['delivered', 'وصلت', 'checks'], ['opened', 'فُتحت', 'mail-opened'], ['clicked', 'ضغطوا رابطاً', 'hand-click'],
    ['replies', 'ردود العملاء', 'message-2'], ['delayed', 'تأخر تسليمها', 'clock'], ['bounced', 'ارتدّت', 'mail-x'], ['complained', 'شكاوى', 'alert-triangle'],
    ['suppressed', 'محظورة لدى Resend', 'circle-x'], ['scheduled', 'جُدولت', 'calendar'], ['failed', 'فشل إرسالها', 'mail-x'], ['unsubscribed', 'ألغوا الاشتراك', 'circle-x']];
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const EM_KIND = { single: 'عميل محدد', segment: 'فئة', all: 'كل العملاء' };
  function emailRow(m) {
    return h('a', { class: 'em-row', href: `#/emails/${m.key}` },
      h('span', { class: 'rq-av' }, initials(m.name || m.to)),
      h('div', { class: 'em-row-main' },
        h('div', { class: 'em-row-top' }, h('b', null, m.name || m.to), h('span', { class: 'small muted mono' }, m.to), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, fmtDate(m.at))),
        h('div', { class: 'em-row-subj' }, m.subject,
          m.request ? h('span', { class: 'em-src req' }, icon('inbox'), ' ', m.request.ref_code) : m.campaign && m.campaign.kind !== 'single' ? h('span', { class: 'em-src camp' }, icon('speakerphone'), ' ', m.campaign.name) : h('span', { class: 'em-src' }, icon('mail'), ' رسالة مباشرة')),
        m.status === 'failed' && !(m.delivery || {}).bounced ? h('div', { class: 'rq-dl' }, h('span', { class: 'dl bad', title: m.error || '' }, icon('mail-x'), ' لم تُرسل')) : m.status === 'skipped' ? h('div', { class: 'rq-dl' }, h('span', { class: 'dl warn' }, icon('circle-x'), ' لم تُرسل: ألغى الاشتراك')) : m.status === 'queued' ? h('div', { class: 'rq-dl' }, h('span', { class: 'dl' }, icon('clock'), ' في الطابور')) : deliveryChips(m)));
  }
  async function viewEmails() {
    dirtyCheck = null;
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const days = qs.get('days') || '30'; const state = qs.get('state') || ''; const tab = qs.get('tab') || 'messages';
    const go = (k, v) => { const q = new URLSearchParams(location.hash.split('?')[1] || ''); if (v) q.set(k, v); else q.delete(k); location.hash = '#/emails?' + q.toString(); };
    const [o, list, camps] = await Promise.all([api('GET', `/emails/overview?days=${days}`), api('GET', `/emails?limit=100${state ? '&state=' + state : ''}`), api('GET', '/emails/campaigns')]);
    const main = shell('المراسلات بالبريد', [can('leads.write') ? h('a', { class: 'btn primary', href: '#/emails/new' }, icon('send'), 'رسالة جديدة') : null]);
    const per = h('select', { class: 'em-per', onchange: (e) => go('days', e.target.value) }, [['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوماً'], ['90', 'آخر 90 يوماً'], ['365', 'آخر سنة']].map(([v, l]) => h('option', { value: v, selected: v === days }, l)));
    const T0 = o.totals;
    const sub = { sent: 'رسائل الحملات والطلبات', delivered: pct(T0.delivered, T0.sent) + ' من المرسلة', opened: pct(T0.opened, T0.delivered || T0.sent) + ` · ${num(T0.opens)} مرة فتح`,
      clicked: pct(T0.clicked, T0.opened) + ' ممن فتحوا', replies: 'ردود على الطلبات ومركز المراسلات', delayed: 'تأخرت ولو وصلت بعدها', bounced: pct(T0.bounced, T0.sent) + ' من المرسلة',
      complained: 'علّموا الرسالة كمزعجة', suppressed: 'العنوان في قائمة حظر Resend', scheduled: 'جُدولت لدى Resend قبل إرسالها', failed: 'لم يقبلها Resend أو فشل تسليمها', unsubscribed: 'من رابط الإلغاء أو الشكوى' };
    main.appendChild(h('section', { class: 'em-hero' },
      h('div', { class: 'em-hero-h' }, h('div', null, h('small', null, 'أداء البريد'), h('h2', null, `${num(T0.sent)} رسالة · فتح ${pct(T0.opened, T0.delivered || T0.sent)}`)), h('span', { class: 'spacer' }), per),
      h('div', { class: 'em-kpis' }, EMK.map(([k, l, ic]) => h('div', { class: 'em-kpi' + (['bounced', 'complained', 'suppressed', 'failed'].includes(k) && T0[k] ? ' bad' : k === 'delayed' && T0[k] ? ' warn' : '') },
        h('span', { class: 'em-kpi-ic' }, icon(ic)), h('small', null, l), h('b', null, num(T0[k] || 0)), h('em', null, sub[k])))),
      o.daily.length ? h('div', { class: 'em-chart' }, h('small', null, 'آخر 14 يوماً: المرسلة والمفتوحة'), h('div', { class: 'em-bars' }, (() => { const mx = Math.max(1, ...o.daily.map(d => d.sent));
        return o.daily.map(d => h('div', { class: 'em-bar', title: `${d.day}: ${d.sent} مرسلة · ${d.opened} مفتوحة` }, h('progress', { class: 'em-b-s', max: mx, value: d.sent }), h('progress', { class: 'em-b-o', max: mx, value: d.opened }), h('span', null, d.day.slice(8)))); })())) : null));
    const tabs = h('div', { class: 'tabs cp-tabs' }, [['messages', 'الرسائل', list.total], ['campaigns', 'الحملات الجماعية', camps.items.length]].map(([k, l, n]) =>
      h('button', { type: 'button', class: tab === k ? 'on' : null, onclick: () => go('tab', k === 'messages' ? '' : k) }, l, h('span', { class: 'cp-n' }, num(n)))));
    main.appendChild(tabs);
    if (tab === 'campaigns') {
      main.appendChild(camps.items.length ? h('div', { class: 'em-camps' }, camps.items.map(c => h('a', { class: 'card em-camp', href: `#/emails/campaigns/${c.id}` },
        h('div', { class: 'row' }, h('b', null, c.name), h('span', { class: 'spacer' }), h('span', { class: 'badge' }, EM_KIND[c.kind])),
        h('div', { class: 'small muted' }, `${fmtDate(c.created_at)} · ${c.created_by} · ${num(c.recipients)} مستلم`),
        h('div', { class: 'em-camp-k' }, [['أُرسلت', c.stats.sent], ['وصلت', pct(c.stats.delivered, c.stats.sent)], ['فُتحت', pct(c.stats.opened, c.stats.delivered || c.stats.sent)], ['ضغطوا', pct(c.stats.clicked, c.stats.opened)],
          ['ارتدّت', c.stats.bounced], ['تأخرت', c.stats.delayed], ['محظورة', c.stats.suppressed], ['جُدولت', c.stats.scheduled]]
          .map(([k, v]) => h('div', null, h('small', null, k), h('b', null, typeof v === 'number' ? num(v) : v))))))) : h('div', { class: 'card' }, emptyState('speakerphone', 'لا توجد حملات جماعية بعد', 'ابدأ من «رسالة جديدة» واختر فئة أو كل العملاء، وستمر بمراجعة المسودة قبل الإرسال.', can('leads.write') ? h('a', { class: 'btn primary sm', href: '#/emails/new' }, icon('send'), 'رسالة جديدة') : null)));
      return;
    }
    main.appendChild(filterChips([['', 'الكل'], ['delivered', 'وصلت'], ['opened', 'فُتحت'], ['unopened', 'لم تُفتح'], ['clicked', 'ضغطوا رابطاً'], ['delayed', 'تأخر تسليمها'],
      ['bounced', 'ارتدّت أو فشلت'], ['complained', 'شكاوى'], ['suppressed', 'محظورة لدى Resend'], ['scheduled', 'جُدولت']]
      .map(([k, l]) => ({ label: l, active: state === k, onClick: () => go('state', k) })), 'تصفية الرسائل حسب حالة التسليم'));
    main.appendChild(list.items.length ? h('div', { class: 'card em-list' }, list.items.map(emailRow))
      : h('div', { class: 'card' }, emptyState('mail', 'لا توجد رسائل هنا', state ? 'لا رسائل بهذه الحالة في الفترة المعروضة. جرّب تصفية أخرى.' : 'عندما ترسل رسالة من مركز المراسلات تظهر هنا مع حالة تسليمها وفتحها.')));
  }
  async function viewEmailCampaign(id) {
    dirtyCheck = null;
    const [c, list] = await Promise.all([api('GET', `/emails/campaigns/${id}`), api('GET', `/emails?campaign=${id}&limit=200`)]);
    const main = shell(c.name, [h('a', { class: 'btn', href: '#/emails?tab=campaigns' }, icon('arrow-right'), 'كل الحملات')]);
    const s = c.stats;
    main.appendChild(h('section', { class: 'em-hero' },
      h('div', { class: 'em-hero-h' }, h('div', null, h('small', null, `${EM_KIND[c.kind]} · ${fmtDate(c.created_at)} · ${c.created_by}`), h('h2', null, c.subject)), h('span', { class: 'spacer' }),
        h('span', { class: 'badge' }, c.status === 'sending' ? `قيد الإرسال · بقي ${num(s.queued)}` : c.status === 'sent' ? 'اكتمل الإرسال' : 'فشل الإرسال')),
      h('div', { class: 'em-kpis' }, [['المستلمون', c.recipients, 'users'], ['أُرسلت', s.sent, 'send'], ['وصلت', s.delivered, 'checks', pct(s.delivered, s.sent)], ['فُتحت', s.opened, 'mail-opened', pct(s.opened, s.delivered || s.sent)],
        ['ضغطوا', s.clicked, 'hand-click', pct(s.clicked, s.opened)], ['تأخر تسليمها', s.delayed, 'clock'], ['ارتدّت', s.bounced, 'mail-x'], ['شكاوى', s.complained, 'alert-triangle'],
        ['محظورة لدى Resend', s.suppressed, 'circle-x'], ['جُدولت', s.scheduled, 'calendar'], ['فشل إرسالها', s.failed, 'mail-x'], ['تُخطّوا (ألغوا الاشتراك)', s.skipped, 'circle-x']]
        .map(([l, v, ic, sub]) => h('div', { class: 'em-kpi' }, h('span', { class: 'em-kpi-ic' }, icon(ic)), h('small', null, l), h('b', null, num(v || 0)), sub ? h('em', null, sub) : null)))));
    main.appendChild(h('div', { class: 'card' }, h('h3', null, icon('mail'), ' نص الرسالة'), h('div', { class: 'pre em-body' }, c.body), c.cta ? h('div', { class: 'small muted' }, 'زر: ', c.cta.label, ' · ', h('span', { class: 'ltr' }, c.cta.url)) : null));
    main.appendChild(h('h3', null, 'المستلمون'), h('div', { class: 'card em-list rq-scroll' }, list.items.map(emailRow)));
  }
  async function viewEmail(key) {
    dirtyCheck = null;
    const m = await api('GET', `/emails/${key}`);
    const L = m.lead; const d = m.delivery || {};
    const main = shell('تفاصيل الرسالة', [h('a', { class: 'btn', href: '#/emails' }, icon('arrow-right'), 'كل الرسائل')]);
    const state = d.suppressed_at ? ['bad', 'محظورة لدى Resend'] : d.bounced || m.status === 'failed' ? ['bad', 'لم تصل'] : d.complained_at ? ['bad', 'علّمها كمزعجة'] : d.clicked_at ? ['ok', 'ضغط رابطاً'] : d.opened_at ? ['ok', 'فتحها العميل'] : d.delivered_at ? ['ok', 'وصلت'] : d.delayed_at ? ['', 'تأخر التسليم'] : d.scheduled_at && !d.sent_at ? ['', 'مجدولة لدى Resend'] : m.status === 'queued' ? ['', 'في الطابور'] : ['', 'أُرسلت'];
    main.appendChild(h('section', { class: 'rq-hero em-mhero' },
      h('div', { class: 'rq-hero-top' }, h('span', { class: 'rq-av lg' }, icon('mail')),
        h('div', { class: 'rq-hero-id' }, h('div', { class: 'rq-hero-ref' }, m.request ? `رد على الطلب ${m.request.ref_code}` : m.campaign && m.campaign.kind !== 'single' ? `حملة: ${m.campaign.name}` : 'رسالة مباشرة من مركز المراسلات'), h('h2', null, m.subject)),
        h('span', { class: 'spacer' }), h('span', { class: 'badge em-state ' + state[0] }, state[1])),
      h('div', { class: 'rq-hero-meta' },
        h('div', null, h('small', null, 'إلى'), h('span', { class: 'ltr mono' }, m.to)), h('div', null, h('small', null, 'أرسلها'), h('span', null, m.by || '—')),
        h('div', null, h('small', null, 'وقت الإرسال'), h('span', null, fmtDate(m.at))), h('div', null, h('small', null, 'ردود بعدها'), h('span', null, m.request ? num(m.replies) : '—')))));
    const left = h('div', { class: 'rq-main' }); const right = h('aside', { class: 'rq-side' });
    main.appendChild(h('div', { class: 'rq-layout' }, left, right));
    // tracking tiles
    const tm = (v) => (v ? fmtDate(v) : '—');
    left.appendChild(h('div', { class: 'card' }, h('h3', null, icon('route-2'), ' تتبع الرسالة'),
      h('div', { class: 'rq-tiles em-track' },
        h('div', { class: 'rq-tile' }, h('span', { class: 'rq-tile-ic' }, icon('checks')), h('div', null, h('small', null, 'الوصول'), h('b', null, d.delivered_at ? 'وصلت' : d.bounced ? 'ارتدّت' : '—'), h('em', null, tm(d.delivered_at || (d.bounced && d.bounced.at))))),
        h('div', { class: 'rq-tile' }, h('span', { class: 'rq-tile-ic' }, icon('mail-opened')), h('div', null, h('small', null, 'مرات الفتح'), h('b', null, num(d.opens || 0)), h('em', null, d.opened_at ? 'أول فتح ' + tm(d.opened_at) : 'لم تُفتح بعد'))),
        h('div', { class: 'rq-tile' }, h('span', { class: 'rq-tile-ic' }, icon('hand-click')), h('div', null, h('small', null, 'روابط ضغطها'), h('b', null, num((d.clicks || []).length)), h('em', null, d.clicked_at ? 'أول ضغطة ' + tm(d.clicked_at) : '—'))),
        h('div', { class: 'rq-tile' }, h('span', { class: 'rq-tile-ic' }, icon('alert-triangle')), h('div', null, h('small', null, 'مشاكل'), h('b', null, d.suppressed_at ? 'محظورة لدى Resend' : d.bounced ? 'ارتداد' : d.complained_at ? 'شكوى' : d.failed ? 'فشل' : d.delayed_at ? 'تأخير' + (d.delivered_at ? ' ثم وصلت' : '') : d.scheduled_at && !d.sent_at ? 'مجدولة' : 'لا يوجد'),
          h('em', null, (d.bounced && d.bounced.message) || (d.failed && d.failed.reason) || mailErrAr(m.error) || '')))),
      (d.clicks || []).length ? h('div', { class: 'em-links' }, h('small', null, 'الروابط التي ضغطها'), d.clicks.map(c => h('div', { class: 'em-link' }, icon('external-link'), h('a', { class: 'ltr', href: c.link, target: '_blank', rel: 'noopener' }, c.link), h('span', { class: 'small muted' }, tm(c.at))))) : null));
    const EV = { 'email.sent': ['أُرسلت من Resend', 'send'], 'email.delivered': ['وصلت إلى بريد العميل', 'checks'], 'email.opened': ['فتح الرسالة', 'mail-opened'], 'email.clicked': ['ضغط رابطاً', 'hand-click'],
      'email.bounced': ['ارتدّت', 'mail-x'], 'email.complained': ['علّمها كمزعجة', 'alert-triangle'], 'email.delivery_delayed': ['تأخر التسليم', 'clock'], 'email.failed': ['فشل الإرسال', 'mail-x'], 'email.suppressed': ['محظور لدى Resend', 'circle-x'], 'email.scheduled': ['جُدولت', 'calendar'] };
    left.appendChild(h('div', { class: 'card' }, h('h3', null, icon('history'), ' كل الأحداث'),
      m.events.length ? h('ol', { class: 'rq-tl rq-scroll' }, m.events.slice().reverse().map(e => { const k = EV[e.type] || [e.type, 'point'];
        return h('li', { class: 'rq-ev em-ev-' + e.type.split('.')[1] }, h('span', { class: 'rq-ev-ic' }, icon(k[1])),
          h('div', null, h('div', null, h('b', null, k[0]), ' ', h('span', { class: 'small muted' }, fmtDate(e.at))),
            e.link ? h('div', { class: 'small ltr' }, e.link) : null, e.reason ? h('div', { class: 'small text-danger' }, e.reason) : null, e.ua ? h('div', { class: 'small muted ltr' }, e.ua) : null)); }))
        : h('p', { class: 'small muted' }, m.provider_id ? 'لم تصل أحداث من Resend بعد. تأكد أن Webhook مفعّل على All events.' : 'هذه الرسالة لم تُسلّم إلى Resend.')));
    left.appendChild(h('div', { class: 'card' }, h('h3', null, icon('eye'), ' الرسالة كما وصلت للعميل'), h('iframe', { class: 'em-frame', src: `/api/hub/emails/${key}/html`, title: 'معاينة الرسالة', sandbox: 'allow-same-origin' })));
    // customer card
    if (L) right.appendChild(h('div', { class: 'card em-cust' },
      h('div', { class: 'em-cust-h' }, h('span', { class: 'rq-av lg' }, initials(L.name)), h('div', null, h('b', null, L.name || L.email), L.company ? h('div', { class: 'small muted' }, L.company) : null)),
      h('dl', { class: 'rq-kv' }, [['الملف', h('a', { class: 'mono', href: `#/leads/${L.id}` }, L.ref_code)], ['الحالة', badge(L.status)], ['البريد', h('span', { class: 'ltr mono' }, L.email || '—')], ['الجوال', L.phone ? h('a', { class: 'ltr mono', href: 'tel:' + L.phone }, L.phone) : '—'],
        ['الطلبات', num(L.requests)], ['أول تواصل', fmtDate(L.created_at).split('،')[0]]].flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      L.unsubscribed_at ? h('div', { class: 'msg err small' }, `ألغى الاشتراك ${ago(L.unsubscribed_at)}: لا تصله الحملات الجماعية.`) : null,
      h('div', { class: 'em-cust-a' }, h('a', { class: 'btn w-100', href: `#/leads/${L.id}` }, icon('user-search'), 'ملف العميل'),
        can('leads.write') && L.email ? h('a', { class: 'btn primary w-100', href: `#/emails/new?lead=${L.id}` }, icon('send'), 'رسالة جديدة له') : null)));
    right.appendChild(h('div', { class: 'card' }, h('h3', null, 'تفاصيل الإرسال'),
      h('dl', { class: 'rq-kv' }, [['المصدر', m.request ? h('a', { href: `#/requests/${m.request.id}` }, `طلب ${m.request.ref_code}`) : m.campaign && m.campaign.kind !== 'single' ? h('a', { href: `#/emails/campaigns/${m.campaign.id}` }, m.campaign.name) : 'رسالة مباشرة'],
        ['آخر حدث', m.last_event ? (EV[m.last_event] || [m.last_event])[0] : '—'], ['معرّف Resend', m.provider_id ? h('span', { class: 'mono small ltr' }, m.provider_id) : '—']].flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]))));
  }
  async function viewEmailNew() {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    const main = shell('رسالة جديدة', [h('a', { class: 'btn', href: '#/emails' }, icon('arrow-right'), 'المراسلات')]);
    const v = { kind: qs.get('lead') ? 'single' : 'segment', lead_id: qs.get('lead') ? Number(qs.get('lead')) : null, statuses: [], lang: 'ar' };
    const out = h('div'); const count = h('div', { class: 'em-count' }); const frame = h('iframe', { class: 'em-frame', title: 'معاينة', sandbox: 'allow-same-origin' });
    const subj = h('input', { type: 'text', maxlength: 180, placeholder: 'عنوان الرسالة' });
    const body = h('textarea', { rows: 10, placeholder: 'مرحباً {{name}}،\n\nاكتب رسالتك هنا. كل سطر فارغ يبدأ فقرة جديدة.' });
    const ctaL = h('input', { type: 'text', maxlength: 60, placeholder: 'نص الزر (اختياري)' }); const ctaU = h('input', { type: 'url', class: 'ltr', placeholder: 'https://nx.sa/...' });
    const lang = h('select', null, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
    let tm = null;
    const refresh = () => { clearTimeout(tm); tm = setTimeout(async () => {
      const q = new URLSearchParams({ subject: subj.value, body: body.value, lang: lang.value, kind: v.kind, cta_label: ctaL.value, cta_url: ctaU.value });
      frame.src = '/api/hub/emails/preview?' + q.toString();
      const a = new URLSearchParams({ kind: v.kind }); if (v.kind === 'single') a.set('lead_id', v.lead_id || 0);
      if (v.kind === 'segment') { if (v.statuses.length) a.set('statuses', v.statuses.join(',')); ['source', 'converted', 'from', 'to'].forEach(k => { if (v[k]) a.set(k, v[k]); }); }
      clear(count);
      if (v.kind === 'single' && !v.lead_id) { count.append('اختر العميل أولاً.'); return; }
      try { const r = await api('GET', '/emails/audience?' + a.toString()); v.count = r.count;
        count.append(...[h('b', null, num(r.count)), ' مستلم', r.sample.length && v.kind !== 'single' ? h('div', { class: 'small muted' }, 'منهم: ', r.sample.map(x => x.name || x.email).join('، ')) : null,
          v.kind !== 'single' && r.opted_out ? h('div', { class: 'small muted' }, `لا يشمل ${num(r.opted_out)} ألغوا الاشتراك.`) : null].filter(Boolean));
      } catch (e) { v.count = 0; count.append(h('span', { class: 'text-danger' }, e.message)); }
    }, 350); };
    [subj, body, ctaL, ctaU].forEach(x => x.addEventListener('input', refresh)); lang.addEventListener('change', refresh);
    // audience
    const audBox = h('div');
    const seg = h('div', { class: 'em-seg' }, [['single', 'عميل محدد', 'user-search'], ['segment', 'فئة من العملاء', 'filter'], ['all', 'كل العملاء', 'users']].map(([k, l, ic]) =>
      h('button', { type: 'button', class: v.kind === k ? 'on' : null, 'data-k': k, onclick: () => { v.kind = k; [...seg.children].forEach(b => b.classList.toggle('on', b.dataset.k === k)); drawAud(); refresh(); } }, icon(ic), l)));
    const drawAud = async () => {
      clear(audBox);
      if (v.kind === 'single') {
        const pick = h('div', { class: 'em-pick' }); const q = h('input', { type: 'search', placeholder: 'ابحث بالاسم أو البريد أو الجوال' });
        const showChosen = async () => { clear(pick); if (!v.lead_id) return; try { const l = await api('GET', `/leads/${v.lead_id}`); pick.append(h('div', { class: 'em-chosen' }, h('span', { class: 'rq-av' }, initials(l.name)), h('div', null, h('b', null, l.name || '—'), h('div', { class: 'small mono' }, l.email || 'بدون بريد')))); } catch (_) {} };
        let t2 = null; q.addEventListener('input', () => { clearTimeout(t2); t2 = setTimeout(async () => { if (q.value.trim().length < 2) return; const r = await api('GET', `/leads?q=${encodeURIComponent(q.value.trim())}&limit=8`); clear(pick);
          r.items.filter(x => x.email).forEach(x => pick.append(h('button', { type: 'button', class: 'em-opt', onclick: () => { v.lead_id = x.id; q.value = ''; showChosen(); refresh(); } }, h('b', null, x.name || x.email), ' ', h('span', { class: 'small mono muted' }, x.email)))); }, 300); });
        audBox.append(q, pick); showChosen();
      } else if (v.kind === 'segment') {
        const ST = ['new', 'contacted', 'qualified', 'unqualified', 'converted', 'lost'];
        audBox.append(h('div', { class: 'small muted' }, 'حالة العميل'), h('div', { class: 'em-chips' }, ST.map(s => h('button', { type: 'button', class: 'chip' + (v.statuses.includes(s) ? ' on' : ''), onclick: (e) => { v.statuses = v.statuses.includes(s) ? v.statuses.filter(x => x !== s) : [...v.statuses, s]; e.target.classList.toggle('on'); refresh(); } }, T.status[s] || s))),
          h('div', { class: 'grid2' },
            h('label', { class: 'f' }, h('span', null, 'المصدر'), h('select', { onchange: (e) => { v.source = e.target.value; refresh(); } }, h('option', { value: '' }, 'الكل'), Object.entries(T.source).map(([k, l]) => h('option', { value: k }, l)))),
            h('label', { class: 'f' }, h('span', null, 'تحول لعميل'), h('select', { onchange: (e) => { v.converted = e.target.value; refresh(); } }, h('option', { value: '' }, 'الكل'), h('option', { value: 'yes' }, 'نعم'), h('option', { value: 'no' }, 'لا'))),
            h('label', { class: 'f' }, h('span', null, 'سجّل من تاريخ'), h('input', { type: 'date', onchange: (e) => { v.from = e.target.value; refresh(); } })),
            h('label', { class: 'f' }, h('span', null, 'إلى تاريخ'), h('input', { type: 'date', onchange: (e) => { v.to = e.target.value; refresh(); } }))));
      } else audBox.append(h('p', { class: 'small muted' }, 'كل من ترك بريداً، عدا من ألغى الاشتراك أو صُنّف مزعجاً. الرسائل الجماعية فيها رابط إلغاء اشتراك تلقائياً.'));
    };
    // Email draft review (owner 6.128): sending always passes through a
    // review step — recipient summary, editable subject/body synced back to
    // the compose form, and a live preview panel — then the existing
    // POST /emails send. Nothing is sent from the compose form directly.
    const sendBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => {
      if (!subj.value.trim() || !body.value.trim()) { toast('اكتب العنوان ونص الرسالة', true); return; }
      if (!v.count) { toast('لا يوجد مستلمون لهذا الاختيار', true); return; }
      const dSubj = h('input', { type: 'text', maxlength: 180, value: subj.value, 'aria-label': 'عنوان المسودة' });
      const dBody = h('textarea', { rows: 9, value: body.value, 'aria-label': 'نص المسودة' });
      const dFrame = h('iframe', { class: 'em-frame nx-draft-frame', title: 'معاينة المسودة', sandbox: 'allow-same-origin' });
      let dtm = null;
      const paintDraft = () => { clearTimeout(dtm); dtm = setTimeout(() => {
        const q = new URLSearchParams({ subject: dSubj.value, body: dBody.value, lang: lang.value, kind: v.kind, cta_label: ctaL.value, cta_url: ctaU.value });
        dFrame.src = '/api/hub/emails/preview?' + q.toString();
      }, 250); };
      const sync = () => { subj.value = dSubj.value; body.value = dBody.value; refresh(); paintDraft(); };
      dSubj.addEventListener('input', sync); dBody.addEventListener('input', sync); paintDraft();
      const who = v.kind === 'single' ? 'عميل واحد محدد' : v.kind === 'segment' ? 'فئة من العملاء' : 'كل العملاء';
      const dOut = h('div');
      const dlg = dialog('مراجعة المسودة قبل الإرسال', [dOut,
        h('div', { class: 'nx-draft-meta' }, icon('users'),
          h('span', null, h('b', null, `${num(v.count)} مستلم`), ` · ${who} · ${lang.value === 'ar' ? 'العربية' : 'English'}`),
          v.kind !== 'single' ? h('span', { class: 'small muted' }, 'لا يمكن التراجع بعد الإرسال، ومن ألغوا الاشتراك مستبعدون تلقائياً.') : null),
        h('div', { class: 'nx-draft-grid' },
          h('div', { class: 'nx-draft-edit' },
            h('label', { class: 'f' }, h('span', null, 'العنوان'), dSubj),
            h('label', { class: 'f' }, h('span', null, 'النص'), dBody,
              h('small', null, 'أي تعديل هنا ينعكس في نموذج الرسالة والمعاينة فوراً، ولا يُرسل شيء حتى تضغط «إرسال الآن».'))),
          h('div', { class: 'nx-draft-prev' }, h('h3', null, icon('eye'), ' معاينة كما تصل للعميل'), dFrame)),
      ], async () => {
        if (!dSubj.value.trim() || !dBody.value.trim()) { toast('اكتب العنوان ونص الرسالة', true); return null; }
        const payload = { kind: v.kind, lead_id: v.lead_id, subject: dSubj.value, body: dBody.value, lang: lang.value, statuses: v.statuses, source: v.source, converted: v.converted, from: v.from, to: v.to,
          cta: ctaU.value ? { url: ctaU.value, label: ctaL.value } : undefined };
        // Error beside the draft inside this dialog (not the page slot behind
        // it), busy state on «إرسال الآن», draft preserved on failure.
        const okBtn = dlg.querySelector('.dlg-foot button[type="submit"]');
        sendBtn.disabled = true;
        const r = await busySend(okBtn, () => api('POST', '/emails', payload), v.kind === 'single' ? 'أُرسلت الرسالة' : 'بدأ الإرسال', dOut);
        if (r) location.hash = r.single ? `#/emails/e${r.single}` : `#/emails/campaigns/${r.id}`; else sendBtn.disabled = false;
        return r;
      }, 'إرسال الآن');
      dlg.classList.add('wide');
    } }, icon('send'), 'مراجعة وإرسال');
    main.appendChild(out);
    main.appendChild(h('div', { class: 'em-compose' },
      h('div', { class: 'em-form' },
        h('div', { class: 'card' }, h('h3', null, icon('users'), ' إلى من؟'), seg, audBox, count),
        h('div', { class: 'card' }, h('h3', null, icon('mail'), ' الرسالة'),
          h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'العنوان'), subj), h('label', { class: 'f' }, h('span', null, 'اللغة'), lang)),
          h('label', { class: 'f' }, h('span', null, 'النص'), body, h('small', null, 'اكتب {{name}} ليظهر اسم كل عميل. الرد على الرسالة يصل لبريد الاستقبال في الإعدادات.')),
          h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'زر في الرسالة (اختياري)'), ctaL), h('label', { class: 'f' }, h('span', null, 'رابط الزر'), ctaU)),
          h('div', { class: 'row' }, h('span', { class: 'spacer' }), sendBtn))),
      h('div', { class: 'em-preview card' }, h('h3', null, icon('eye'), ' معاينة كما تصل للعميل'), frame)));
    drawAud(); refresh();
  }
  function deliveryChips(m) {
    const d = m.delivery || {}; const t = (v) => new Date(v).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
    const chips = [];
    if (d.bounced) chips.push(h('span', { class: 'dl bad', title: d.bounced.message || '' }, icon('mail-x'), ' ارتدّت', d.bounced.type ? ` (${d.bounced.type})` : ''));
    if (d.failed) chips.push(h('span', { class: 'dl bad', title: d.failed.reason || '' }, icon('mail-x'), ' فشل الإرسال'));
    if (d.suppressed_at) chips.push(h('span', { class: 'dl bad' }, icon('mail-x'), ' محظور لدى Resend'));
    if (d.complained_at) chips.push(h('span', { class: 'dl bad' }, icon('alert-triangle'), ' علّمها كمزعجة'));
    if (d.delayed_at && !d.delivered_at) chips.push(h('span', { class: 'dl warn' }, icon('clock'), ' تأخر التسليم'));
    if (d.scheduled_at && !d.sent_at && !d.delivered_at) chips.push(h('span', { class: 'dl' }, icon('calendar'), ' مجدولة لدى Resend'));
    if (!chips.length || d.delivered_at) {
      if (d.delivered_at) chips.push(h('span', { class: 'dl ok', title: t(d.delivered_at) }, icon('checks'), ' وصلت ', h('em', null, t(d.delivered_at))));
      else if (d.sent_at || m.status === 'sent') chips.push(h('span', { class: 'dl' }, icon('check'), ' أُرسلت'));
      if (d.opened_at) chips.push(h('span', { class: 'dl seen', title: t(d.opened_at) }, icon('eye'), ' فتحها ', h('em', null, t(d.opened_at)), d.opens > 1 ? ` · ${d.opens} مرات` : ''));
      (d.clicks || []).forEach(c => chips.push(h('span', { class: 'dl seen', title: c.link }, icon('external-link'), ' ضغط: ', h('bdi', { class: 'ltr' }, String(c.link || '').replace(/^https?:\/\//, '').slice(0, 40)))));
    }
    return h('div', { class: 'rq-dl' }, chips);
  }
  async function viewRequest(id) {
    dirtyCheck = null;
    const r = await api('GET', `/requests/${id}`);
    const reload = () => viewRequest(id);
    if (r.reply_unread_at) api('POST', `/requests/${id}/seen`).catch(() => {});
    const out = h('div');
    const c = r.customer;
    const main = shell(`طلب ${r.ref_code}`, [h('a', { class: 'btn', href: '#/requests' }, icon('arrow-right'), 'كل الطلبات')]);
    main.appendChild(out);
    if (r.deleted_at) main.appendChild(deletedBanner(r, `/requests/${id}/restore`, '#/requests?deleted=1'));
    // hero card: who, what, where from, when, status
    const hero = h('section', { class: 'rq-hero' },
      h('div', { class: 'rq-hero-top' },
        h('span', { class: 'rq-av lg' }, initials(c.name)),
        h('div', { class: 'rq-hero-id' }, h('div', { class: 'rq-hero-ref mono' }, r.ref_code), h('h2', null, c.name || 'عميل بدون اسم'),
          c.company ? h('div', { class: 'rq-hero-co' }, icon('building'), ' ', c.company) : null),
        h('span', { class: 'spacer' }), rsBadge(r.status)),
      h('div', { class: 'rq-hero-type' }, h('small', null, 'نوع الطلب'), h('b', null, r.type)),
      h('div', { class: 'rq-hero-meta' },
        h('div', null, h('small', null, 'من أين'), h('span', null, srcChip(r.source), ' ', r.source.path ? h('a', { href: r.source.path, target: '_blank', rel: 'noopener' }, r.source.title) : r.source.title),
          r.visit && r.visit.channel ? h('em', { class: 'rq-hero-ch' }, r.visit.channel.label) : null),
        h('div', null, h('small', null, 'النموذج'), h('span', null, r.form.name)),
        h('div', null, h('small', null, 'وقت الإرسال'), h('span', null, fmtDate(r.created_at), h('em', null, ' · ', ago(r.created_at)))),
        h('div', null, h('small', null, 'المسؤول'), h('span', null, r.assigned_email || 'بدون مسؤول'))),
      h('div', { class: 'rq-hero-contact' },
        c.phone ? h('a', { class: 'rq-pill', href: 'tel:' + c.phone }, icon('phone'), h('span', { class: 'ltr mono' }, c.phone)) : null,
        c.phone ? h('a', { class: 'rq-pill wa', href: 'https://wa.me/' + c.phone.replace(/[^\d]/g, ''), target: '_blank', rel: 'noopener' }, icon('brand-whatsapp'), 'واتساب') : null,
        c.email ? h('a', { class: 'rq-pill', href: 'mailto:' + c.email }, icon('mail'), h('span', { class: 'mono' }, c.email)) : null,
        r.lead && !r.lead.deleted ? h('a', { class: 'rq-pill', href: `#/leads/${r.lead.id}` }, icon('user-search'), 'العميل المحتمل ', h('span', { class: 'mono' }, r.lead.ref_code), ' · ', T.status[r.lead.status] || r.lead.status)
          : r.lead ? h('span', { class: 'rq-pill' }, icon('user-search'), 'العميل المحتمل ', h('span', { class: 'mono' }, r.lead.ref_code), ' (محذوف)') : null,
        r.linked_customer && !r.linked_customer.deleted ? h('a', { class: 'rq-pill', href: `#/customers/${r.linked_customer.id}` }, icon('user-check'), 'العميل: ', r.linked_customer.name || ('#' + r.linked_customer.id), ' · ', CUST_ST[r.linked_customer.status] || r.linked_customer.status)
          : r.linked_customer ? h('span', { class: 'rq-pill' }, icon('user-check'), 'عميل محذوف') : null),
      r.known_customer ? h('div', { class: 'rq-hero-note' }, icon('info-circle'), ' هذا الشخص تواصل معنا من قبل، فأضيف الطلب إلى سجل عميله المحتمل القائم ولم ينشأ سجل مكرر.') : null,
      followBadge(r) ? h('div', { class: 'rq-hero-note' }, followBadge(r)) : null);
    main.appendChild(hero);
    if (r.reply_unread_at) main.appendChild(h('div', { class: 'rq-alert in' }, icon('mail-opened'), h('b', null, `رد جديد من العميل ${ago(r.reply_unread_at)}.`), ' تجده في المراسلات أدناه، واكتب ردك من نفس المكان.'));
    const left = h('div', { class: 'rq-main' }); const right = h('aside', { class: 'rq-side' });
    main.appendChild(h('div', { class: 'rq-layout' }, left, right));
    // the customer's message and answers
    if (r.message) left.appendChild(h('div', { class: 'card rq-msg' }, h('h3', null, icon('message-2'), ' رسالة العميل'), h('blockquote', { class: 'pre' }, r.message)));
    const ans = r.answers.filter(a => !['name', 'email', 'phone', 'company', 'message'].includes(a.key));
    if (ans.length) left.appendChild(h('div', { class: 'card' }, h('h3', null, icon('list-details'), ' تفاصيل الطلب'),
      h('dl', { class: 'rq-ans' }, ans.map(a => [h('dt', null, a.label), h('dd', { class: 'pre' }, a.value)]))));
    left.appendChild(visitCard(r));
    // the email conversation
    const conv = h('div', { class: 'card rq-conv' }, h('h3', null, icon('mail'), ' المراسلات مع العميل'));
    if (!r.messages.length) conv.appendChild(h('p', { class: 'small muted' }, 'لا توجد رسائل بعد. أي رسالة ترسلها من هنا تصل للعميل من بريد الشركة، ورده يظهر هنا تلقائياً.'));
    const lastIn = r.messages.filter(m => m.direction === 'in').pop();
    const thread = h('div', { class: 'rq-scroll rq-thread' }); if (r.messages.length) conv.appendChild(thread);
    for (const m of r.messages) thread.appendChild(h('div', { class: 'rq-bubble ' + m.direction + (m.status === 'failed' ? ' failed' : '') + (r.reply_unread_at && m === lastIn ? ' fresh' : '') },
      h('div', { class: 'rq-bub-h' }, h('b', null, m.direction === 'in' ? (c.name || m.from) : (m.by || 'NX')), h('span', { class: 'muted small' }, fmtDate(m.at)),
        m.status === 'failed' ? h('span', { class: 'badge failed' }, 'لم تُرسل') : null),
      m.subject ? h('div', { class: 'small muted' }, m.subject) : null,
      h('div', { class: 'pre' }, m.body || ''), m.error ? h('div', { class: 'small text-danger' }, mailErrAr(m.error)) : null,
      m.direction === 'out' ? deliveryChips(m) : null));
    if (can('leads.write')) {
      if (r.can_email) {
        const subj = h('input', { type: 'text', placeholder: 'الموضوع (اختياري)', value: '' });
        const body = h('textarea', { rows: 5, placeholder: `اكتب ردك على ${c.name || 'العميل'}...` });
        const sendOut = h('div');
        const sendBtn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          if (!body.value.trim()) { toast('اكتب نص الرسالة', true); body.focus(); return; }
          if (await busySend(sendBtn, () => api('POST', `/requests/${id}/email`, { subject: subj.value || undefined, body: body.value }), 'أُرسلت الرسالة', sendOut)) reload();
        } }, icon('send'), 'إرسال للعميل');
        conv.appendChild(h('div', { class: 'rq-compose' }, h('div', { class: 'small muted' }, 'إلى: ', h('span', { class: 'mono' }, c.email), ' · رقم الطلب يضاف للموضوع تلقائياً'), subj, body, sendOut,
          h('div', { class: 'row' }, h('span', { class: 'spacer' }), sendBtn)));
      } else conv.appendChild(h('div', { class: 'msg info small' }, c.email ? 'لإرسال الرسائل أضف مفتاح Resend في الإعدادات ← البريد.' : 'العميل لم يترك بريداً إلكترونياً. تواصل معه بالجوال أو واتساب.'));
    }
    left.appendChild(conv);
    requestAnimationFrame(() => { thread.scrollTop = thread.scrollHeight; });
    // timeline
    left.appendChild(h('div', { class: 'card' }, h('h3', null, icon('history'), ' سجل الطلب'),
      h('ol', { class: 'rq-tl rq-scroll' }, r.events.slice().reverse().map(ev => { const k = RQ_EV[ev.kind] || [ev.kind, 'point'];
        return h('li', { class: 'rq-ev rq-ev-' + ev.kind }, h('span', { class: 'rq-ev-ic' }, icon(k[1])),
          h('div', null, h('div', null, h('b', null, k[0]), ' ', h('span', { class: 'small muted' }, `${fmtDate(ev.at)} · ${ev.actor || 'system'}`)),
            ev.kind === 'status' && ev.data ? h('div', { class: 'small' }, `${RS[ev.data.from] || ev.data.from} ← ${RS[ev.data.to] || ev.data.to}`) : null,
            ev.kind === 'assign' ? h('div', { class: 'small' }, ev.data && ev.data.to ? 'أُسند لمستخدم' : 'أُزيل المسؤول') : null,
            ev.body ? h('div', { class: 'pre' + (ev.kind === 'note' ? ' rq-note' : '') }, ev.body) : null)); }))));
    // side: status, assignee, internal note, attribution, other requests
    if (can('leads.write')) {
      const st = h('select', null, Object.entries(RS).map(([k, l]) => h('option', { value: k }, l))); st.value = r.status;
      const why = h('input', { type: 'text', placeholder: 'سبب التغيير (اختياري)' });
      right.appendChild(h('div', { class: 'card' }, h('h3', null, 'حالة الطلب'), st, why,
        h('button', { class: 'btn primary w-100', type: 'button', onclick: async () => { if (await act(() => api('PATCH', `/requests/${id}`, { status: st.value, note: why.value || undefined }), 'حُدّثت الحالة', out)) reload(); } }, 'حفظ الحالة')));
      const people = await cached('assignees', '/leads/assignees');
      const asg = h('select', null, h('option', { value: '' }, 'بدون مسؤول'), people.map(u => h('option', { value: u.id }, u.name ? `${u.name} (${u.email})` : u.email)));
      asg.value = r.assigned_to || '';
      right.appendChild(h('div', { class: 'card' }, h('h3', null, 'المسؤول'), asg,
        h('button', { class: 'btn w-100', type: 'button', onclick: async () => { if (await act(() => api('PATCH', `/requests/${id}`, { assigned_to: asg.value ? Number(asg.value) : null }), 'حُدّث المسؤول', out)) reload(); } }, 'إسناد')));
      const note = h('textarea', { rows: 3, placeholder: 'ملاحظة داخلية لا يراها العميل' });
      right.appendChild(h('div', { class: 'card rq-notecard' }, h('h3', null, icon('lock'), ' ملاحظة داخلية'), note,
        h('button', { class: 'btn w-100', type: 'button', onclick: async () => { if (!note.value.trim()) return; if (await act(() => api('POST', `/requests/${id}/notes`, { body: note.value }), 'أُضيفت الملاحظة', out)) reload(); } }, 'إضافة ملاحظة')));
    }
    if (can('leads.write') && !r.deleted_at) right.appendChild(followUpCard(r, `/requests/${id}`, reload, out));
    const utmRows = Object.entries(r.utm || {});
    right.appendChild(h('div', { class: 'card' }, h('h3', null, 'المصدر والحملة'),
      h('div', { class: 'small' }, srcChip(r.source), ' ', r.source.path ? h('a', { href: r.source.path, target: '_blank', rel: 'noopener' }, r.source.title) : r.source.title),
      r.source.path ? h('div', { class: 'small muted ltr' }, r.source.path) : null,
      utmRows.length ? h('dl', { class: 'rq-kv' }, utmRows.flatMap(([k, v]) => [h('dt', null, k), h('dd', { class: 'ltr' }, v)]))
        : h('div', { class: 'small muted' }, 'لا بيانات حملة (UTM) مع هذا الطلب.'),
      r.referrer_host ? h('div', { class: 'small muted' }, 'الموقع المحيل: ', h('span', { class: 'ltr' }, r.referrer_host)) : null));
    const at = r.attribution || {};
    right.appendChild(h('div', { class: 'card' }, h('h3', null, 'الإحالة والتتبع'),
      h('div', { class: 'small' }, 'المسوق: ', r.affiliate_name || 'بدون مسوق'),
      at.entered_code ? h('div', { class: 'small' }, 'كود أدخله العميل: ', h('span', { class: 'mono' }, at.entered_code), ' ', RQ.code[at.entered_code_result] ? badge(RQ.code[at.entered_code_result][1], RQ.code[at.entered_code_result][0]) : null) : null,
      h('div', { class: 'small muted' }, 'أول مصدر: ', h('span', { class: 'mono' }, touchText(at.first_touch))),
      h('div', { class: 'small muted' }, 'آخر مصدر: ', h('span', { class: 'mono' }, touchText(at.last_touch)))));
    if (r.other_requests.length || (r.person_requests || []).length) right.appendChild(h('div', { class: 'card' },
      h('h3', null, icon('info-circle'), ' طلبات أخرى لنفس الشخص'),
      h('p', { class: 'small muted' }, r.other_requests.length ? 'هذا الطلب ضمن سجل عميل محتمل له طلبات أخرى. راجعها قبل الرد حتى لا يتكرر التواصل.' : 'وجدنا طلبات بنفس البريد أو الجوال في سجلات أخرى. راجعها، وادمج السجلات من ملف العميل المحتمل إن كانت لشخص واحد.'),
      h('div', { class: 'rq-scroll sm' },
        r.other_requests.map(o => h('a', { class: 'rq-other', href: `#/requests/${o.id}` }, h('span', { class: 'mono' }, o.ref_code), rsBadge(o.status), h('small', { class: 'muted' }, `${o.form_name} · ${fmtDate(o.created_at)}`))),
        (r.person_requests || []).map(o => h('a', { class: 'rq-other', href: `#/requests/${o.id}` }, h('span', { class: 'mono' }, o.ref_code), rsBadge(o.status), h('small', { class: 'muted' }, `${o.form_name} · سجل ${o.lead_ref || ''} · ${fmtDate(o.created_at)}`))))));
    if (!r.deleted_at) { const dc = deleteCard('حذف هذا الطلب', ['يختفي الطلب من القوائم والإحصاءات ويمكن استعادته من المحذوفات.', 'إن كان هذا آخر طلب حي للعميل المحتمل أُرشف تلقائيًا واختفى من قائمة العملاء المحتملين وقمعهم، واستعادة الطلب تعيده. العميل المرتبط وذو المال أو الإحالة الحية لا يُخفى.', 'الحذف داخل المنصة فقط، ولا توجد نسخة خارجية تُحذف أو تُزامن.'], `/requests/${id}/delete`, '#/requests?deleted=1');
      if (dc) right.appendChild(dc); }
  }
  function manualLeadDialog() {
    const info = h('div', { class: 'small' });
    const ref = h('input', { type: 'text', class: 'ltr', placeholder: 'NX-WA-XXXXXX' });
    const check = h('button', { class: 'btn sm', type: 'button', onclick: async () => {
      clear(info);
      const r = await act(() => api('GET', '/interaction-refs/' + encodeURIComponent(ref.value.trim())), null, info);
      if (!r) return;
      info.append(h('div', { class: 'msg ' + (r.lead_id ? 'err' : 'ok') }, `نقرة بتاريخ ${fmtDate(r.clicked_at)}`, r.page_slug ? ` من /landing/${r.page_slug}/` : '',
        r.affiliate ? ` · المسوق: ${r.affiliate.name} (${r.affiliate.within_window ? 'داخل مدة الإسناد' : 'خارج مدة الإسناد'})` : ' · بدون مسوق',
        r.lead_id ? ` · مرتبط مسبقاً بعميل #${r.lead_id}` : ''));
    } }, 'تحقق من المرجع');
    const f = {
      source: h('select', null, [['whatsapp', 'واتساب'], ['phone', 'اتصال'], ['email', 'بريد'], ['referral', 'إحالة'], ['event', 'فعالية'], ['manual', 'يدوي']]
        .map(([k, v]) => h('option', { value: k }, v))),
      priority: h('select', null, Object.entries(PRIO).map(([k, v]) => h('option', { value: k }, 'أولوية ' + v))),
      name: h('input', { type: 'text', maxlength: 160 }),
      company: h('input', { type: 'text', maxlength: 160 }),
      phone: h('input', { type: 'tel', maxlength: 20, class: 'ltr' }),
      email: h('input', { type: 'email', maxlength: 160, class: 'ltr' }),
      interest: h('input', { type: 'text', maxlength: 160, placeholder: 'الخدمة أو المنتج المطلوب' }),
      expected_value: h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'بالريال' }),
      next_step: h('input', { type: 'text', maxlength: 500, placeholder: 'مثال: إرسال عرض السعر غداً' }),
      message: h('textarea', { rows: 3, maxlength: 2000, placeholder: 'ما طلبه العميل بكلماته' }),
      notes: h('textarea', { rows: 2, maxlength: 2000, placeholder: 'ملاحظة داخلية لا يراها العميل' }),
    };
    f.priority.value = 'normal';
    const row = (label, el, hint) => h('label', { class: 'f' }, h('span', null, label), el, hint ? h('small', null, hint) : null);
    const collect = () => {
      const v = { source: f.source.value, priority: f.priority.value };
      for (const k of ['name', 'company', 'phone', 'email', 'interest', 'next_step', 'message', 'notes']) if (f[k].value.trim()) v[k] = f[k].value.trim();
      if (f.expected_value.value !== '') v.expected_value = Number(f.expected_value.value);
      if (ref.value.trim()) v.ref_code = ref.value.trim();
      return v;
    };
    const create = async (v) => {
      const r = await api('POST', '/leads', v);
      toast(r.duplicate ? 'أُضيف للسجل القائم لأن البيانات مطابقة' : 'سُجّل العميل المحتمل');
      location.hash = `#/leads/${r.id}`;
      return r;
    };
    const dlg = dialog('تسجيل عميل محتمل يدوياً', [
      h('label', { class: 'f' }, h('span', null, 'رقم المرجع من رسالة العميل (اختياري)'), h('div', { class: 'row' }, h('span', { class: 'spacer' }, ref), check), h('small', null, 'يربط المحادثة بالصفحة والمسوق إن كانت النقرة داخل مدة الإسناد.')), info,
      h('div', { class: 'grid2' }, row('المصدر', f.source), row('الأولوية', f.priority), row('الاسم', f.name), row('الشركة', f.company),
        row('الجوال', f.phone), row('البريد الإلكتروني', f.email), row('الاهتمام', f.interest), row('القيمة المتوقعة', f.expected_value)),
      row('الخطوة التالية', f.next_step), row('رسالة العميل أو تفاصيل الطلب', f.message), row('ملاحظات داخلية', f.notes),
    ], async () => {
      const v = collect();
      if (v.email || v.phone) {
        const dup = await api('POST', '/leads/check-duplicate', { email: v.email, phone: v.phone }).catch(() => null);
        const matches = (dup && dup.matches) || [];
        if (matches.length) {
          // Keep this dialog open underneath: cancelling the warning returns to the form as filled.
          const dupDlg = dialog('يوجد سجل مطابق', [
            h('p', null, 'وجدنا سجلات بنفس البريد أو الجوال. الأفضل فتح السجل القائم ومتابعته بدل إنشاء سجل مكرر ينقسم معه تاريخ التواصل.'),
            h('div', { class: 'crm-dup-list' }, matches.map(m => h('div', { class: 'crm-dup' },
              h('div', null, h('b', null, m.name || 'بدون اسم'), ' ', h('span', { class: 'mono small' }, m.ref_code), ' ', badge(m.status),
                h('div', { class: 'small muted' }, `${m.match === 'email' ? 'نفس البريد' : m.match === 'phone' ? 'نفس الجوال' : 'بريد وجوال مطابقان'} · سُجّل ${fmtDate(m.created_at)}`)),
              h('a', { class: 'btn sm primary', href: `#/leads/${m.id}`, onclick: () => { dupDlg.close(); dlg.close(); } }, 'فتح السجل القائم')))),
          ], async () => { const r = await create({ ...v, force_new: true }); dlg.close(); return r; }, 'إنشاء سجل جديد رغم التكرار');
          return undefined;
        }
      }
      return create(v);
    }, 'تسجيل');
  }
  const KIND = { created: 'تسجيل', note: 'ملاحظة', status: 'تغيير الحالة', assign: 'إسناد', duplicate: 'تكرار', customer: 'عميل', opportunity: 'فرصة تجارية', referral: 'إحالة', whatsapp: 'واتساب', event: 'تواصل', reminder: 'تذكير', follow_up: 'موعد المتابعة', priority: 'الأولوية', convert: 'تحويل إلى عميل', lost: 'خسارة', next_step: 'الخطوة التالية' };
  const touchText = (t) => (t ? Object.entries(t).filter(([, x]) => x && typeof x !== 'object').map(([k, x]) => `${k}=${x}`).join(' · ') || '—' : '—');
  // Lead detail (owner 6.53 profile; redesigned owner 6.93): header with the
  // primary actions, work in the main column (stage stepper, next step, contact
  // log and reminders, tabs, drafts), information in the side column (record
  // facts, edit, management, duplicates, note, archive and delete last).
  async function viewLead(id) {
    dirtyCheck = null;
    const [l, p] = await Promise.all([api('GET', `/leads/${id}`), api('GET', `/leads/${id}/profile`)]);
    const out = h('div');
    const reload = () => viewLead(id);
    const writable = can('leads.write') && !l.deleted_at && !l.merged_into_id;
    const archived = !!l.archived_at && !l.deleted_at;
    const canConvert = writable && !archived && can('customers.write') && l.status !== 'converted' && l.status !== 'spam';
    let eventCard = null;
    const goLogContact = () => {
      if (!eventCard) return;
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      eventCard.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      const field = eventCard.querySelector('select, input, textarea');
      if (field) field.focus({ preventScroll: true });
    };
    const unarchive = async () => { if (await act(() => api('POST', `/leads/${id}/unarchive`), 'أُخرج السجل من الأرشيف', out)) reload(); };
    const main = shell(`ملف العميل ${l.ref_code}`, [
      archived && can('leads.write') ? h('button', { class: 'btn primary', type: 'button', onclick: unarchive }, icon('repeat'), 'إخراج من الأرشيف') : null,
      writable && !archived ? h('button', { class: 'btn primary', type: 'button', onclick: goLogContact }, icon('messages'), 'تسجيل تواصل') : null,
      canConvert ? h('button', { class: 'btn primary ld-convert', type: 'button', onclick: () => crmConvertDialog(l, reload) }, icon('circle-check'), 'تحويل إلى عميل') : null,
      can('leads.write') && l.email ? h('a', { class: 'btn', href: `#/emails/new?lead=${l.id}` }, icon('send'), 'مراسلة بالبريد') : null,
      h('a', { class: 'btn', href: archived ? '#/leads?archived=1&view=list' : '#/leads' }, icon('arrow-right'), archived ? 'المؤرشفة' : 'إدارة العملاء المحتملين')]);
    main.appendChild(out);
    if (l.deleted_at) main.appendChild(deletedBanner(l, `/leads/${id}/restore`, '#/leads?deleted=1'));
    if (archived) main.appendChild(h('div', { class: 'rq-alert in ld-archived-banner' }, icon('history'),
      h('b', null, `هذا السجل مؤرشف منذ ${fmtDate(l.archived_at)}${l.archived_by ? ' بواسطة ' + l.archived_by : ''}.`),
      l.archive_reason ? ` السبب: ${l.archive_reason}.` : '',
      ' لا يظهر في اللوحة ولا القوائم ولا المؤشرات، ويعود تلقائياً إلى المتابعة إن تواصل العميل من جديد.',
      h('span', { class: 'spacer' }),
      can('leads.write') ? h('button', { class: 'btn sm primary', type: 'button', onclick: unarchive }, 'إخراج من الأرشيف') : null,
      h('a', { class: 'btn sm', href: '#/leads?archived=1&view=list' }, 'المؤرشفة')));
    if (l.merged_into_id) main.appendChild(h('div', { class: 'rq-alert in' }, icon('info-circle'),
      h('b', null, 'هذا السجل مدمج في سجل آخر، فلا يظهر في القوائم. '),
      h('a', { href: `#/leads/${l.merged_into_id}` }, 'فتح السجل الباقي')));
    const last = p.requests[0]; const dev = last && last.visit ? last.visit.device || {} : {};
    const lastAt = [l.updated_at, ...(p.messages.map(m => m.at)), ...(p.visits.map(v => v.last_activity_at))].filter(Boolean).sort().pop();
    const ownerName = l.assigned_name || l.assigned_email || 'بدون مسؤول';
    const nextDue = l.next_follow_up_at ? fmtDay(l.next_follow_up_at) : null;
    const sumItem = (label, value, sub) => h('div', { class: 'ld-sum-item' }, h('small', null, label), h('span', null, value), sub ? h('em', null, sub) : null);
    main.appendChild(h('section', { class: 'rq-hero cp-hero ld-hero' },
      h('div', { class: 'rq-hero-top' },
        h('span', { class: 'rq-av lg' }, initials(l.name)),
        h('div', { class: 'rq-hero-id' }, h('div', { class: 'rq-hero-ref mono' }, l.ref_code),
          h('h2', null, l.name || l.email || l.phone || 'عميل بدون اسم'),
          l.company ? h('div', { class: 'rq-hero-co' }, icon('building'), ' ', l.company) : null),
        h('span', { class: 'spacer' }),
        h('div', { class: 'ld-hero-badges' }, badge(l.status),
          archived ? h('span', { class: 'badge ld-archived-badge' }, icon('history'), ' مؤرشف') : null,
          crmPrioBadge(l))),
      l.interest ? h('div', { class: 'rq-hero-type' }, h('small', null, 'مهتم بـ'), h('b', null, l.interest)) : null,
      h('div', { class: 'ld-summary' },
        sumItem('المسؤول', ownerName, null),
        sumItem('الخطوة التالية', l.next_step || 'غير محددة', nextDue ? (l.follow_up_overdue ? `موعدها ${nextDue} وقد حان` : `موعدها ${nextDue}`) : 'لا موعد محدد'),
        sumItem('القيمة المتوقعة', l.expected_value != null && l.expected_value !== '' ? moneyEl(l.expected_value) : 'غير محددة', null),
        sumItem('الطلبات والمراسلات', `${num(p.requests.length)} طلب · ${num(p.messages.length)} رسالة`, last ? `آخر طلب ${ago(last.created_at)}` : null),
        sumItem('أول تواصل', fmtDate(l.created_at).split('،')[0], T.source[l.source] || l.source),
        sumItem('آخر نشاط', lastAt ? ago(lastAt) : '—', p.visits[0] ? `آخر زيارة ${ago(p.visits[0].started_at)}` : null)),
      h('div', { class: 'rq-hero-contact' },
        l.phone ? h('a', { class: 'rq-pill', href: 'tel:' + l.phone }, icon('phone'), h('span', { class: 'ltr mono' }, l.phone)) : null,
        l.phone ? h('a', { class: 'rq-pill wa', href: 'https://wa.me/' + l.phone.replace(/[^\d]/g, ''), target: '_blank', rel: 'noopener' }, icon('brand-whatsapp'), 'واتساب') : null,
        l.email ? h('a', { class: 'rq-pill', href: 'mailto:' + l.email }, icon('mail'), h('span', { class: 'mono' }, l.email)) : null,
        dev.type ? h('span', { class: 'rq-pill' }, icon((RDEV[dev.type] || [])[1] || 'device-desktop'), (RDEV[dev.type] || ['جهاز'])[0], dev.os ? ` · ${dev.os}` : '') : null,
        followBadge(l),
        l.is_fresh ? h('span', { class: 'badge rq-new' }, 'وصل حديثاً') : null,
        l.customer_id && !l.customer_deleted ? h('a', { class: 'rq-pill', href: `#/customers/${l.customer_id}` }, icon('user-check'), 'العميل: ', l.customer_name || ('#' + l.customer_id), l.customer_status ? ' · ' + (CUST_ST[l.customer_status] || l.customer_status) : '')
          : l.customer_id ? h('span', { class: 'rq-pill' }, icon('user-check'), 'عميل محذوف') : null)));
    const left = h('div', { class: 'rq-main ld-main' }); const right = h('aside', { class: 'rq-side ld-side', 'aria-label': 'معلومات السجل' });
    main.appendChild(h('div', { class: 'rq-layout ld-layout' }, left, right));
    // ----- main column: stage, next step, contact log and reminders, tabs, drafts -----
    left.appendChild(crmStepper(l, reload));
    if (writable) {
      eventCard = crmEventCard(l, reload, out);
      left.append(crmNextStepCard(l, reload, out),
        h('div', { class: 'ld-work' }, eventCard, crmRemindersCard(l, reload, out)));
    }
    const panes = {}; const bar = h('div', { class: 'tabs cp-tabs', role: 'tablist' }); const box = h('div');
    const tab = (key, label, n, build) => { panes[key] = build;
      bar.appendChild(h('button', { type: 'button', role: 'tab', 'data-k': key, onclick: () => show(key) }, label, n != null ? h('span', { class: 'cp-n' }, num(n)) : null)); };
    const show = (key) => { [...bar.children].forEach(b => b.classList.toggle('on', b.dataset.k === key)); clear(box); box.appendChild(panes[key]()); };
    tab('timeline', 'الخط الزمني', null, () => crmTimeline(l, p));
    tab('requests', 'الطلبات', p.requests.length, () => {
      if (!p.requests.length) return h('div', { class: 'card small muted' }, 'لا توجد طلبات من نماذج الموقع لهذا العميل. سُجّل من ', T.source[l.source] || l.source, '.');
      return h('div', null, p.requests.map((r, i) => {
        const d = (r.visit || {}).device || {};
        const ans = r.answers.filter(a => !['name', 'email', 'phone', 'company', 'message'].includes(a.key));
        return h('details', { class: 'card cp-req', open: i === 0 ? '' : null },
          h('summary', null, h('span', { class: 'mono cp-ref' }, r.ref_code), h('b', null, r.type), rsBadge(r.status),
            r.reply_unread_at ? h('span', { class: 'badge rq-new' }, 'رد جديد') : null, h('span', { class: 'spacer' }),
            h('span', { class: 'small muted' }, [r.visit && r.visit.channel ? r.visit.channel.label : null, RDEV[d.type] ? RDEV[d.type][0] : null, fmtDate(r.created_at)].filter(Boolean).join(' · '))),
          h('div', { class: 'cp-req-body' },
            h('div', { class: 'row' }, h('span', { class: 'small muted' }, 'النموذج: ', r.form.name, ' · من: ', r.source.title), h('span', { class: 'spacer' }),
              h('a', { class: 'btn sm', href: `#/requests/${r.id}` }, 'فتح صفحة الطلب', icon('arrow-left'))),
            r.message ? h('div', { class: 'rq-msg' }, h('h3', null, icon('message-2'), ' رسالة العميل'), h('blockquote', { class: 'pre' }, r.message)) : null,
            ans.length ? h('div', null, h('h3', null, icon('list-details'), ' تفاصيل الطلب'), h('dl', { class: 'rq-ans' }, ans.map(a => [h('dt', null, a.label), h('dd', { class: 'pre' }, a.value)]))) : null,
            visitCard(r),
            r.messages.length ? h('div', { class: 'small muted' }, icon('mail'), ` ${num(r.messages.length)} رسالة في هذا الطلب، تجدها في تبويب المراسلات.`) : null));
      }));
    });
    tab('messages', 'المراسلات', p.messages.length, () => {
      const c = h('div', { class: 'card rq-conv' });
      if (!p.messages.length) { c.appendChild(h('p', { class: 'small muted' }, 'لا توجد مراسلات بالبريد بعد. راسل العميل من صفحة أي طلب، ورده يظهر هنا وفي الطلب.')); return c; }
      const th = h('div', { class: 'rq-scroll rq-thread' }); c.appendChild(th);
      p.messages.slice().reverse().forEach(m => th.appendChild(h('div', { class: 'rq-bubble ' + m.direction + (m.status === 'failed' ? ' failed' : '') },
        h('div', { class: 'rq-bub-h' }, h('b', null, m.direction === 'in' ? (l.name || m.from) : (m.by || 'NX')), h('span', { class: 'muted small' }, fmtDate(m.at)),
          m.request ? h('a', { class: 'badge cp-refb mono', href: `#/requests/${m.request.id}` }, m.request.ref_code) : h('span', { class: 'badge cp-refb' }, 'مركز المراسلات'),
          m.key ? h('a', { class: 'small', href: `#/emails/${m.key}` }, 'تتبع الرسالة') : null, m.status === 'failed' ? h('span', { class: 'badge failed' }, 'لم تُرسل') : null),
        m.subject ? h('div', { class: 'small muted' }, m.subject) : null, h('div', { class: 'pre' }, m.body || ''),
        m.direction === 'out' ? deliveryChips(m) : null)));
      requestAnimationFrame(() => { th.scrollTop = th.scrollHeight; });
      return c;
    });
    tab('visits', 'الزيارات', p.visits.length, () => {
      if (!p.visits.length) return h('div', { class: 'card small muted' }, 'لا توجد زيارات مسجلة (الزائر رفض التتبع أو سُجّل يدوياً).');
      return h('div', { class: 'card' }, h('div', { class: 'rq-scroll' }, h('ol', { class: 'cp-visits' }, p.visits.map(v => { const dv = RDEV[v.device.type] || ['جهاز', 'device-desktop'];
        return h('li', null, h('span', { class: 'rq-ev-ic' }, icon(dv[1])),
          h('div', null, h('div', null, h('b', null, fmtDate(v.started_at)), ' ', h('span', { class: 'rq-channel ' + v.channel.kind }, v.channel.label)),
            h('div', { class: 'small muted' }, [v.landing_path ? h('span', { class: 'ltr' }, v.landing_path) : null, ` · ${num(v.views || 0)} صفحة · ${dur(v.secs)} · ${dv[0]}${v.device.os ? ' ' + v.device.os : ''}`]))); }))));
    });
    tab('log', 'السجل', null, () => h('div', { class: 'card' }, h('ol', { class: 'rq-tl rq-scroll' }, l.activities.slice().reverse().map(a =>
      h('li', { class: 'rq-ev' }, h('span', { class: 'rq-ev-ic' }, icon(a.kind === 'note' ? 'note' : a.kind === 'status' ? 'arrows-exchange' : a.kind === 'event' ? 'messages' : a.kind === 'reminder' ? 'bell' : 'point')),
        h('div', null, h('div', null, h('b', null, KIND[a.kind] || a.kind), ' ', h('span', { class: 'small muted' }, `${fmtDate(a.at)} · ${a.actor || 'system'}`)),
          a.kind === 'status' && a.data ? h('div', { class: 'small' }, `${crmStageLabel(a.data.from)} ← ${crmStageLabel(a.data.to)}`) : null,
          a.body ? h('div', { class: 'pre' + (a.kind === 'note' ? ' rq-note' : '') }, a.body) : null))))));
    if (l.opportunities.length) tab('opps', 'الفرص التجارية', l.opportunities.length, () => h('div', { class: 'card' }, h('table', null, h('tbody', null, l.opportunities.map(o =>
      h('tr', null, h('td', { class: 'mono' }, `#${o.id}`), h('td', null, o.title), h('td', null, badge(o.status)),
        h('td', null, o.value != null ? moneyEl(o.value) : '—'), h('td', { class: 'small' }, fmtDate(o.created_at))))))));
    left.append(bar, box); show('timeline');
    if (!l.deleted_at && !l.merged_into_id) left.appendChild(crmDraftsCard(l));
    // ----- side column: information first, then management, archive last -----
    const kv = (label, value) => (value == null || value === '' ? null
      : h('div', { class: 'ld-kv' }, h('dt', null, label), h('dd', null, value)));
    right.appendChild(h('div', { class: 'card ld-info' }, h('h3', null, icon('id-badge-2'), ' معلومات السجل'),
      h('dl', { class: 'ld-kvs' },
        kv('الاسم', l.name), kv('الشركة', l.company),
        kv('الجوال', l.phone ? h('a', { href: 'tel:' + l.phone, class: 'ltr mono' }, l.phone) : null),
        kv('البريد الإلكتروني', l.email ? h('a', { href: 'mailto:' + l.email, class: 'mono ld-break' }, l.email) : null),
        kv('الاهتمام أو الخدمة', l.interest),
        kv('المصدر', T.source[l.source] || l.source),
        kv('صفحة الهبوط', l.page_slug ? h('a', { class: 'ltr', href: `/landing/${l.page_slug}/`, target: '_blank', rel: 'noopener' }, `/landing/${l.page_slug}/`) : null),
        kv('المسوق والإحالة', l.referral
          ? h('span', null, l.referral.affiliate_name, ' ', badge(l.referral.status),
              h('span', { class: 'small muted ld-block' }, `مثبتة منذ ${fmtDate(l.referral.locked_at)} · سياسة الإسناد v${l.referral.policy_version}`))
          : 'بدون مسوق'),
        kv('كود أدخله العميل', l.entered_code
          ? h('span', null, h('span', { class: 'mono' }, l.entered_code), ' ',
              RQ.code[l.entered_code_result] ? badge(RQ.code[l.entered_code_result][1], RQ.code[l.entered_code_result][0]) : null) : null),
        kv('أول مصدر', h('span', { class: 'mono small ld-break' }, touchText(l.first_touch))),
        kv('آخر مصدر', h('span', { class: 'mono small ld-break' }, touchText(l.last_touch))),
        kv('مرجع واتساب', l.interaction_refs.length ? l.interaction_refs.map(r => h('span', { class: 'mono' }, r.code + ' ')) : null),
        kv('العميل المرتبط', l.customer_id && !l.customer_deleted
          ? h('a', { href: `#/customers/${l.customer_id}` }, (l.customer_name || ('#' + l.customer_id)) + (l.customer_status ? ' · ' + (CUST_ST[l.customer_status] || l.customer_status) : ''))
          : l.customer_id ? 'عميل محذوف' : 'لا يوجد بعد، ينشأ عند التحويل'),
        kv('الطلبات', p.requests.length
          ? h('button', { class: 'ld-linkbtn', type: 'button', onclick: () => { show('requests'); bar.scrollIntoView({ block: 'center' }); } }, `${num(p.requests.length)} طلب، آخرها ${ago(p.requests[0].created_at)}`)
          : 'لا طلبات من نماذج الموقع'),
        kv('الفرص التجارية', l.opportunities.length
          ? l.opportunities.map(o => h('span', { class: 'ld-block' }, `#${o.id} ${o.title} `, badge(o.status), o.value != null ? h('span', null, ' ', moneyEl(o.value)) : null))
          : 'لا فرص بعد'),
        kv('سُجّل', `${fmtDate(l.created_at)}${l.created_by ? ' · ' + l.created_by : ''}`),
        kv('الأرشفة', archived ? `${fmtDate(l.archived_at)}${l.archived_by ? ' · ' + l.archived_by : ''}${l.archive_reason ? ' · ' + l.archive_reason : ''}` : null))));
    if (writable) right.appendChild(crmEditCard(l, reload, out));
    if (can('leads.write') && !l.deleted_at && !l.merged_into_id) {
      const people = await cached('assignees', '/leads/assignees');
      const asg = h('select', null, h('option', { value: '' }, 'بدون مسؤول'), people.map(u => h('option', { value: u.id }, u.name ? `${u.name} (${u.email})` : u.email)));
      asg.value = l.assigned_to || '';
      const prio = h('select', null, Object.entries(PRIO).map(([k, v]) => h('option', { value: k }, 'أولوية ' + v)));
      prio.value = l.priority || 'normal';
      const closeBtn = (status, label, explain) => (l.status === status || l.status === 'converted' || l.deleted_at || l.merged_into_id ? null
        : h('button', { class: 'btn sm', type: 'button', onclick: () => {
            if (status === 'lost') return crmLostDialog(l, reload);
            return dialog(label, [h('p', null, explain)], async () => {
              const r = await api('PATCH', `/leads/${id}`, { status }); toast('أُغلق السجل'); reload(); return r;
            }, label);
          } }, label));
      right.appendChild(h('div', { class: 'card ld-manage' }, h('h3', null, icon('adjustments'), ' الإدارة'),
        h('label', { class: 'f' }, h('span', null, 'المسؤول'), asg),
        crmSuggestionBox(l, reload, out),
        h('label', { class: 'f' }, h('span', null, 'الأولوية'), prio),
        h('button', { class: 'btn w-100', type: 'button', onclick: async () => {
          if (await act(() => api('PATCH', `/leads/${id}`, { assigned_to: asg.value ? Number(asg.value) : null, priority: prio.value }), 'حُفظت الإدارة', out)) reload();
        } }, 'حفظ المسؤول والأولوية'),
        l.status !== 'converted' && !l.deleted_at && !l.merged_into_id ? h('div', { class: 'ld-close' },
          h('h4', null, 'إغلاق السجل'),
          h('p', { class: 'small muted' }, 'المراحل المفتوحة من شريط المراحل في الأعلى. الإغلاق هنا لما لا يظهر فيه:'),
          h('div', { class: 'ld-close-btns' },
            closeBtn('lost', 'إغلاق كخسارة'),
            closeBtn('unqualified', 'غير مناسب', 'سيُغلق السجل كغير مناسب لخدماتنا، وتُرفض إحالته إن وجدت. يمكنك إعادته لاحقاً من شريط المراحل، أو أرشفته لإخراجه من قوائم العمل.'),
            closeBtn('spam', 'مزعج، غير حقيقي', 'سيُغلق السجل كمزعج غير حقيقي ويختفي من القوائم الافتراضية، وتُرفض إحالته إن وجدت. إن كان سجلاً خاطئاً تماماً فالحذف في بطاقة «الأرشفة والحذف» أنسب.')))
          : null));
    }
    if (writable && (l.duplicate_candidates || []).length) {
      right.appendChild(h('div', { class: 'card' }, h('h3', null, icon('info-circle'), ' سجلات مكررة محتملة'),
        h('p', { class: 'small muted' }, 'سجلات بنفس البريد أو الجوال. إن كانت للشخص نفسه، ادمجها في هذا السجل: تنتقل طلباتها إليه ويختفي المكرر من القوائم، وتبقى ملاحظة الدمج في السجلين.'),
        l.duplicate_candidates.map(d => h('div', { class: 'row' },
          h('a', { class: 'mono', href: `#/leads/${d.id}` }, d.ref_code), badge(d.status),
          h('small', { class: 'muted' }, (d.match === 'email' ? 'نفس البريد' : 'نفس الجوال') + ' · ' + fmtDate(d.created_at)),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn sm', type: 'button', onclick: () => dialog('دمج السجل المكرر', [h('p', null, `سيُدمج ${d.ref_code} في هذا السجل ${l.ref_code}، وتنتقل طلباته إليه. لا يمكن التراجع من الواجهة.`)],
            async () => { const r = await api('POST', `/leads/${d.id}/merge`, { into: l.id }); toast('دُمج السجل المكرر'); reload(); return r; }, 'دمج') }, 'دمج في هذا السجل')))));
    }
    if (l.related.length) right.appendChild(h('div', { class: 'card' }, h('h3', null, icon('link'), ' سجلات مرتبطة'),
      h('div', { class: 'rq-scroll sm' }, l.related.map(r => h('a', { class: 'rq-other', href: `#/leads/${r.id}` }, h('span', { class: 'mono' }, r.ref_code), badge(r.status), h('small', { class: 'muted' }, fmtDate(r.created_at)))))));
    if (can('leads.write')) {
      const note = h('textarea', { rows: 3, placeholder: 'ملاحظة داخلية لا يراها العميل' });
      right.appendChild(h('div', { class: 'card rq-notecard' }, h('h3', null, icon('lock'), ' ملاحظة داخلية'), note,
        h('button', { class: 'btn w-100', type: 'button', onclick: async () => { if (!note.value.trim()) return; if (await act(() => api('POST', `/leads/${id}/notes`, { body: note.value }), 'أُضيفت الملاحظة', out)) reload(); } }, 'إضافة ملاحظة')));
    }
    // archive and delete, last: archive is the reversible default, delete is owner-only
    const archReason = h('input', { type: 'text', placeholder: 'سبب الأرشفة (إلزامي)، مثال: توقف المشروع', maxlength: 500 });
    const archCard = h('div', { class: 'card ld-archive' }, h('h3', null, icon('history'), ' الأرشفة والحذف'),
      h('p', { class: 'small muted' }, 'الأرشفة هي الخيار المعتاد للسجل المنتهي أو المتوقف: يخرج من اللوحة والقوائم والمؤشرات والتذكيرات، ويبقى تاريخه كاملاً، ويعود تلقائياً إن تواصل العميل من جديد. الحذف لصاحب صلاحية الإعدادات فقط، للسجل الخاطئ أو المزعج أو التجريبي.'),
      archived
        ? h('button', { class: 'btn primary w-100', type: 'button', onclick: unarchive }, icon('repeat'), 'إخراج من الأرشيف')
        : can('leads.write') && !l.deleted_at && !l.merged_into_id ? h('div', null, archReason,
            h('button', { class: 'btn w-100', type: 'button', onclick: () => {
              if (!archReason.value.trim()) { toast('اكتب سبب الأرشفة أولاً', true); return; }
              dialog('أرشفة هذا السجل', [
                h('p', null, 'سيخرج السجل من اللوحة وقوائم العمل والمؤشرات والتذكيرات، ويبقى في «المؤرشفة» بتاريخه كاملاً. الأرشفة قابلة للتراجع في أي وقت، ويعود السجل تلقائياً إلى المتابعة إن أرسل العميل طلباً جديداً.'),
                h('p', null, 'السبب: ', h('b', null, archReason.value.trim()))],
                async () => { const r = await api('POST', `/leads/${id}/archive`, { reason: archReason.value.trim() }); toast('أُرشف السجل'); reload(); return r; }, 'أرشفة');
            } }, icon('history'), 'أرشفة السجل')) : null);
    if (!l.deleted_at) {
      const dc = deleteCard('حذف هذا العميل المحتمل', ['يختفي من قوائم العملاء المحتملين وإحصاءاتهم ويمكن استعادته من المحذوفات.', 'إن كان المقصود إخراجه من العمل اليومي فقط فالأرشفة أنسب: قابلة للتراجع ويعود بطلب جديد.', 'طلباته تبقى في قسم الطلبات كما هي.', 'إن كان محولاً إلى عميل، فالعميل لا يُحذف معه.', 'الحذف داخل المنصة فقط، ولا توجد نسخة خارجية تُحذف أو تُزامن.'], `/leads/${id}/delete`, '#/leads?deleted=1', { bare: true });
      if (dc) archCard.appendChild(dc);
    }
    right.appendChild(archCard);
  }

  // ---------- forms (M4, Spec §45) ----------
  // ---------- main site pages (owner 6.28, D-22) ----------
  // Every page of nx.sa by section. A page is imported once (its content becomes blocks of the
  // site's own markup), edited as a draft (here or through MCP), previewed privately and published.
  async function viewSite() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const sec = qs.get('section') || '';
    const d = await api('GET', '/site/pages');
    const main = shell('صفحات الموقع', null);
    main.appendChild(h('p', { class: 'small muted' }, 'كل صفحات nx.sa مقسّمة حسب أقسام الموقع. الصفحة تُستورد مرة واحدة فتصبح أقساماً قابلة للتعديل بنفس تصميم الموقع، وتُعدَّل كمسودة من هنا أو عبر MCP، ثم تُعاين وتُنشر. تبقى الصفحة الثابتة الحالية هي المعروضة للزوار حتى يُوجَّه مسارها إلى المنصة.'));
    const SIC = { home: 'home', services: 'layout-grid', solutions: 'bolt', sectors: 'building-store', work: 'award', contact: 'mail', legal: 'shield-check' };
    main.appendChild(h('div', { class: 'kpi-grid' }, d.sections.map(x => kpi({ title: x.name, ic: SIC[x.key] || 'file-text', value: num(x.pages), href: sec === x.key ? '#/site' : `#/site?section=${x.key}`,
      tone: sec === x.key ? 'active' : '', rows: [['مستوردة', num(x.imported)], ['منشورة', num(x.published)]] }))));
    const rows = d.pages.filter(p => !sec || p.section === sec);
    const name = Object.fromEntries(d.sections.map(x => [x.key, x.name]));
    const importBtn = (p) => h('button', { class: 'btn sm', type: 'button', onclick: async (e) => {
      e.target.disabled = true;
      const r = await act(() => api('POST', '/site/pages/import', { path: p.path }), 'استُوردت الصفحة كمسودة');
      if (r) location.hash = `#/site/${r.id}`; else e.target.disabled = false;
    } }, 'استيراد');
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['الصفحة', 'المسار', 'القسم', 'اللغة', 'الحالة', 'آخر تعديل', ''].map(t => h('th', null, t)))),
      h('tbody', null, rows.map(p => h('tr', null,
        h('td', null, p.id ? h('a', { href: `#/site/${p.id}` }, p.name) : p.name),
        h('td', { class: 'mono ltr' }, h('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.path)),
        h('td', null, name[p.section] || p.section), h('td', null, T.lang[p.lang] || p.lang), h('td', null, badge(p.status)),
        h('td', { class: 'small' }, p.updated_at ? fmtDate(p.updated_at) : '—'),
        h('td', null, h('div', { class: 'row' },
          p.id ? h('a', { class: 'btn sm', href: `#/site/${p.id}` }, 'فتح') : (can('site.write') && !['redirected', 'gone'].includes(p.status) ? importBtn(p) : null),
          ['redirected', 'gone'].includes(p.status)
            ? (can('site.publish') ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (confirm(`استعادة ${p.path}؟ يزول ${p.redirect_to ? 'التحويل 301' : '410'} وتعود الصفحة كما كانت.`) && await act(() => api('POST', '/site/pages/restore-path', { path: p.path }), 'استُعيدت الصفحة')) viewSite(); } }, 'استعادة') : null)
            : (can('site.publish') ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => {
                const rf = redirectField();
                dialog('أرشفة الصفحة', [h('p', null, 'ستختفي ', h('b', { class: 'ltr' }, p.path), ' عن الزوار، ويُزال عرضها من صفحة العروض ولوحة المسوقين إن وُجد.'), rf.el], async () => {
                  const r = await api('POST', '/site/pages/archive', { path: p.path, redirect_to: rf.value() });
                  toast(r.redirect && r.redirect.to_path ? `أُرشفت، والرابط يحوّل 301 إلى ${r.redirect.to_path}` : 'أُرشفت، والرابط يرجع 410');
                  viewSite(); return r;
                }, 'أرشفة');
              } }, 'أرشفة') : null),
          (S.me.roles || []).includes('super_admin') && !['redirected', 'gone'].includes(p.status) ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => {
            const pathIn = h('input', { type: 'text', class: 'ltr', required: true, placeholder: p.path });
            const reasonIn = h('input', { type: 'text', required: true, placeholder: 'سبب الحذف (يُسجّل في التدقيق)' });
            const rf = redirectField();
            dialog('حذف الصفحة نهائيًا', [
              h('p', null, 'سيُحذف سجل ', h('b', { class: 'ltr' }, p.path), ' المستورد وإصداراته وعرضه نهائيًا. يبقى الرابط يجيب بالبديل المختار أو 410 حتى بعد الحذف.'),
              h('label', { class: 'f' }, h('span', null, `اكتب مسار الصفحة للتأكيد: ${p.path}`), pathIn),
              h('label', { class: 'f' }, h('span', null, 'سبب الحذف'), reasonIn), rf.el,
            ], async () => {
              const r = await api('POST', '/site/pages/delete', { path: p.path, confirm_path: pathIn.value.trim(), reason: reasonIn.value.trim(), redirect_to: rf.value() });
              toast('حُذفت الصفحة نهائيًا'); viewSite(); return r;
            }, 'حذف نهائي');
          } }, 'حذف نهائي') : null)))))));
  }
  async function viewSitePage(id) {
    const p = await api('GET', `/site/pages/${id}`);
    const out = h('div');
    const doc = p.doc;
    const state = { head: clone(doc.head), blocks: {} };
    const initial = JSON.stringify(state.head);
    dirtyCheck = () => JSON.stringify(state.head) !== initial || Object.keys(state.blocks).length > 0;
    const reload = () => { dirtyCheck = null; viewSitePage(id); };
    const preview = async () => { const r = await act(() => api('POST', `/site/pages/${id}/preview`, {}), null, out); if (r) window.open(r.preview_url, '_blank', 'noopener'); };
    const main = shell(`صفحة الموقع: ${p.name}`, [
      h('button', { class: 'btn', type: 'button', onclick: preview }, icon('eye'), 'معاينة المسودة'),
      h('a', { class: 'btn', href: p.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'الصفحة الحالية'),
      can('site.publish') && p.status !== 'published' ? h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        if (dirtyCheck && dirtyCheck()) { toast('احفظ التعديلات أولاً', true); return; }
        if (confirm('نشر المسودة كنسخة حية لهذه الصفحة؟') && await act(() => api('POST', `/site/pages/${id}/publish`, {}), 'نُشرت الصفحة', out)) reload();
      } }, 'نشر') : null]);
    main.append(out, h('p', { class: 'small muted' }, h('span', { class: 'ltr mono' }, p.path), ' · ', badge(p.status), ` · الإصدار ${p.version}`,
      p.live_version ? ` · المنشور ${p.live_version} (${fmtDate(p.published_at)})` : '', ` · آخر تعديل ${fmtDate(p.updated_at)} ${p.updated_by ? '· ' + p.updated_by : ''}`));
    if (p.status === 'changed' && can('site.write')) main.appendChild(h('p', { class: 'msg info' }, 'في المسودة تعديلات لم تُنشر بعد. ',
      h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (confirm('التراجع عن كل تعديلات المسودة والعودة للنسخة المنشورة؟') && await act(() => api('POST', `/site/pages/${id}/discard`), 'أُعيدت المسودة للنسخة المنشورة', out)) reload(); } }, 'تجاهل التعديلات')));
    // head (SEO and sharing)
    const HEAD = [['title', 'عنوان الصفحة (title)'], ['description', 'الوصف (meta description)', true], ['keywords', 'الكلمات المفتاحية'], ['og_title', 'عنوان المشاركة'],
      ['og_description', 'وصف المشاركة', true], ['og_image', 'صورة المشاركة (رابط https)'], ['twitter_title', 'عنوان X'], ['twitter_description', 'وصف X', true]];
    const headCard = h('div', { class: 'card' }, h('h2', null, 'العنوان والوصف ومحركات البحث'), HEAD.map(([k, label, long]) => {
      const inp = h(long ? 'textarea' : 'input', { type: 'text', rows: 2, value: state.head[k] || '', oninput: () => { if (inp.value) state.head[k] = inp.value; else delete state.head[k]; } });
      if (long) inp.value = state.head[k] || '';
      return h('label', { class: 'f' }, h('span', null, label), inp);
    }), h('p', { class: 'small muted' }, `بيانات منظّمة (JSON-LD): ${(state.head.jsonld || []).map(o => o['@type']).join('، ') || 'لا يوجد'}`),
    can('site.write') ? h('button', { class: 'btn primary', type: 'button', onclick: async () => {
      const head = { ...state.head }; for (const k of HEAD.map(x => x[0])) if (!(k in head)) head[k] = null;
      if (await act(() => api('PUT', `/site/pages/${id}`, { expected_version: p.version, head }), 'حُفظت المسودة', out)) reload();
    } }, 'حفظ') : null);
    main.appendChild(headCard);
    // blocks
    const blocksCard = h('div', { class: 'card' }, h('h2', null, `أقسام الصفحة (${doc.blocks.length})`),
      h('p', { class: 'small muted' }, 'كل قسم مكتوب بتصميم الموقع نفسه (nx.css). التعديل هنا للفريق التقني، والأسهل أن تطلب التعديل من المساعد عبر MCP. لا تُقبل السكربتات ولا الأحداث المضمّنة (onclick) ولا الإطارات.'),
      doc.blocks.map((b, i) => {
        const ta = h('textarea', { class: 'ltr mono', rows: 14, oninput: () => { state.blocks[b.id] = ta.value; } }); ta.value = b.html;
        const body = h('div', { class: 'd-none' }, ta, can('site.write') ? h('div', { class: 'row' },
          h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
            if (await act(() => api('PUT', `/site/pages/${id}`, { expected_version: p.version, operations: [{ op: 'update_block', id: b.id, html: ta.value }] }), 'حُفظ القسم', out)) reload();
          } }, 'حفظ القسم'),
          i > 0 ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await act(() => api('PUT', `/site/pages/${id}`, { expected_version: p.version, operations: [{ op: 'move_block', id: b.id, before: doc.blocks[i - 1].id }] }), 'نُقل القسم', out)) reload(); } }, 'لأعلى') : null,
          i < doc.blocks.length - 1 ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (await act(() => api('PUT', `/site/pages/${id}`, { expected_version: p.version, operations: [{ op: 'move_block', id: b.id, after: doc.blocks[i + 1].id }] }), 'نُقل القسم', out)) reload(); } }, 'لأسفل') : null,
          h('button', { class: 'btn danger sm', type: 'button', onclick: async () => { if (confirm(`حذف القسم «${b.label}» من المسودة؟`) && await act(() => api('PUT', `/site/pages/${id}`, { expected_version: p.version, operations: [{ op: 'remove_block', id: b.id }] }), 'حُذف القسم من المسودة', out)) reload(); } }, 'حذف')) : null);
        return h('div', { class: 'row rule' }, h('span', { class: 'badge' }, String(i + 1)), h('b', null, b.label), h('span', { class: 'small muted mono ltr' }, b.id),
          h('span', { class: 'spacer' }), h('button', { class: 'btn sm', type: 'button', onclick: () => body.classList.toggle('d-none') }, 'عرض الكود'), body);
      }));
    main.appendChild(blocksCard);
    // revisions
    const revs = await api('GET', `/site/pages/${id}/revisions`);
    const KIND = { import: 'استيراد', save: 'حفظ', publish: 'نشر', restore: 'استعادة' };
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'سجل النسخ'), h('table', null, h('thead', null, h('tr', null, ['الإصدار', 'النوع', 'بواسطة', 'ملاحظة', 'التاريخ', ''].map(t => h('th', null, t)))),
      h('tbody', null, revs.revisions.map(r => h('tr', null, h('td', null, String(r.version)), h('td', null, KIND[r.kind] || r.kind), h('td', { class: 'small' }, r.actor || '—'), h('td', { class: 'small' }, r.note || ''),
        h('td', { class: 'small' }, fmtDate(r.created_at)),
        h('td', null, can('site.write') && r.version !== p.version ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (confirm(`استعادة الإصدار ${r.version} إلى المسودة؟`) && await act(() => api('POST', `/site/pages/${id}/restore`, { revision_id: r.id }), 'استُعيد الإصدار إلى المسودة', out)) reload(); } }, 'استعادة') : null)))))));
  }

  async function viewForms() {
    dirtyCheck = null;
    const list = await api('GET', '/forms');
    const main = shell('النماذج', can('forms.write') ? [h('button', { class: 'btn primary', type: 'button', onclick: () => {
      const key = h('input', { type: 'text', class: 'ltr', required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'demo-request' });
      const name = h('input', { type: 'text', required: true });
      const lang = h('select', null, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
      dialog('نموذج جديد', [h('label', { class: 'f' }, h('span', null, 'المفتاح'), key, h('small', null, 'يُستخدم في قسم lead_form داخل الصفحة.')), h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'اللغة'), lang)],
        async () => {
          const ar = lang.value === 'ar';
          const r = await api('POST', '/forms', { key: key.value, name: name.value, lang: lang.value, fields: [
            // the NX request form standard (landing design guide): name, phone, email first, then the page's own fields
            { key: 'name', type: 'text', label: ar ? 'الاسم' : 'Name', required: true, width: 'half' },
            { key: 'phone', type: 'phone', label: ar ? 'رقم الجوال' : 'Mobile number', required: true, width: 'half', placeholder: '05XXXXXXXX' },
            { key: 'email', type: 'email', label: ar ? 'البريد الإلكتروني' : 'Email', required: true, width: 'full' },
            { key: 'company', type: 'text', label: ar ? 'اسم المنشأة' : 'Business name', width: 'half' }],
            settings: { submit_label: ar ? 'أرسل الطلب' : 'Send the request', success_message: ar ? 'وصلنا طلبك. سيتواصل معك مختص من NX خلال يوم عمل.' : 'We have your request. An NX specialist will contact you within one business day.', interest: name.value } });
          location.hash = `#/forms/${r.key}`; return r;
        }, 'إنشاء');
    } }, icon('plus'), 'نموذج جديد')] : null);
    main.appendChild(h('p', { class: 'small muted' }, 'النموذج يُربط بصفحة الهبوط عبر قسم «نموذج تسجيل» (lead_form). كل إرسال يُحفظ في قاعدة البيانات أولاً ثم يُنشئ عميلاً محتملاً ويثبت إحالة المسوق.'));
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['النموذج', 'المفتاح', 'اللغة', 'الحقول', 'الإرسالات', 'الحالة', 'آخر تعديل'].map(t => h('th', null, t)))),
      h('tbody', null, list.items.length ? list.items.map(f => h('tr', null, h('td', null, h('a', { href: `#/forms/${f.key}` }, f.name)), h('td', { class: 'mono' }, f.key), h('td', null, T.lang[f.lang]),
        h('td', null, f.fields.length), h('td', null, f.submissions), h('td', null, badge(f.status)), h('td', { class: 'small' }, fmtDate(f.updated_at)))) : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا توجد نماذج بعد.')))));
  }
  async function viewForm(key) {
    const [f, meta] = await Promise.all([api('GET', `/forms/${key}`), cached('formsMeta', '/forms')]);
    const out = h('div');
    const state = { name: f.name, lang: f.lang, fields: clone(f.fields), settings: clone(f.settings || {}) };
    const initial = JSON.stringify(state);
    dirtyCheck = () => JSON.stringify(state) !== initial;
    const save = async () => { const r = await act(() => api('PUT', `/forms/${key}`, { ...state, expected_version: f.version }), 'حُفظ النموذج (إصدار جديد)', out); if (r) { dirtyCheck = null; S.cache.formsMeta = null; viewForm(key); } };
    const main = shell(`النموذج: ${f.name}`, can('forms.write') ? [
      h('button', { class: 'btn primary', type: 'button', onclick: save }, 'حفظ'),
      f.status === 'active' ? h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (confirm('أرشفة النموذج؟ سيختفي من الصفحات التي تستخدمه.') && await act(() => api('POST', `/forms/${key}/archive`), 'أُرشف', out)) { dirtyCheck = null; viewForm(key); } } }, 'أرشفة') : null] : null);
    main.append(out, h('p', { class: 'small muted' }, `المفتاح ${f.key} · الإصدار ${f.version} · `, badge(f.status), ' · حقول name و email و phone و company و message و interest تملأ بيانات العميل المحتمل مباشرة، وأي حقل آخر يُحفظ مع الإرسال. نماذج صفحات الهبوط تبدأ بالاسم والجوال والبريد ثم حقول تناسب الخدمة.'));
    // NX request form standard (landing design guide, owner 6.61): what this form still misses before a landing page can use it
    if (f.landing_standard) main.appendChild(f.landing_standard.ok
      ? h('div', { class: 'msg ok' }, icon('check'), ' يطابق معيار نموذج الطلب في دليل تصميم صفحات الهبوط.')
      : h('div', { class: 'notice' }, h('b', null, 'لا يطابق معيار نموذج الطلب بعد'), h('span', { class: 'small' }, ' (لن تُنشر صفحة هبوط بهذا النموذج حتى يُصحَّح):'),
        h('ul', { class: 'small' }, f.landing_standard.issues_ar.map(t => h('li', null, t))), h('a', { class: 'small', href: '#/settings/landing-guide' }, 'المعيار في دليل التصميم')));
    const name = h('input', { type: 'text', value: state.name, oninput: () => { state.name = name.value; } });
    const lang = h('select', { onchange: () => { state.lang = lang.value; } }, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English')); lang.value = state.lang;
    main.appendChild(h('div', { class: 'card' }, h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'اللغة'), lang)));
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'الحقول'), field({ type: 'array', maxItems: 30, items: meta.field_schema }, 'fields', () => state.fields, (v) => { state.fields = v || []; })));
    main.appendChild(h('div', { class: 'card' }, h('h2', null, 'بعد الإرسال'), field(meta.settings_schema, 'settings', () => state.settings, (v) => { state.settings = v || {}; })));
  }

  // ---------- notifications (M4, Spec §51) ----------
  async function viewNotifications() {
    dirtyCheck = null;
    const n = await api('GET', '/notifications');
    const main = shell('الإشعارات', n.unread ? [h('button', { class: 'btn', type: 'button', onclick: async () => { if (await act(() => api('POST', '/notifications/read', { all: true }))) viewNotifications(); } }, 'تعليم الكل كمقروء')] : null);
    main.appendChild(n.items.length ? h('div', { class: 'card timeline' }, n.items.map(x => h('div', { class: 'tl' + (x.read ? '' : ' unread') },
      h('a', { href: x.link ? x.link.replace(/^\/admin\//, '') : '#/', onclick: () => { if (!x.read) api('POST', '/notifications/read', { ids: [x.id] }).catch(() => {}); } }, h('strong', null, x.title)),
      x.body ? h('div', { class: 'small' }, x.body) : null, h('div', { class: 'small muted' }, fmtDate(x.created_at))))) : h('p', { class: 'muted' }, 'لا توجد إشعارات.'));
  }

  // ---------- audit ----------

  // ---------------- payments & commissions (M6, Spec §47–§50) ----------------
  const LEDGER_AR = { earned: 'استحقاق', approved: 'اعتماد', payable: 'استحقاق الصرف', paid: 'صرف', reversed: 'عكس', adjusted: 'تعديل' };
  const PAY_ACT = { gateway_link: 'رابط دفع إلكتروني', gateway_test_captured: 'دفع تجريبي مكتمل (بدون تأكيد)', gateway_failed: 'فشل الدفع الإلكتروني', gateway_mismatch: 'مبلغ الدفع لا يطابق', recorded: 'تسجيل', edited: 'تعديل', confirmed: 'تأكيد', processed: 'معالجة الإحالة والعمولة', failed: 'فشل', refund: 'استرداد', reversal: 'عكس' };
  const METHOD = { bank_transfer: 'تحويل بنكي', payment_gateway: 'بوابة دفع', card: 'بطاقة', other: 'أخرى' };
  const money = moneyEl;
  const comRef = (c) => h('a', { class: 'mono', href: `#/commissions/${c.id}` }, c.ref);
  function paymentsTable(items, { enhance = false } = {}) {
    const tbl = h('table', null, h('thead', null, h('tr', null, ['الدفعة', 'العميل', 'المبلغ', 'الصافي المؤهل', 'الطريقة', 'التاريخ', 'الحالة', 'المسوق'].map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(p => h('tr', null, h('td', null, h('a', { class: 'mono', href: `#/payments/${p.id}` }, p.ref)),
        h('td', null, p.customer_name, p.opportunity_title ? h('div', { class: 'small muted' }, p.opportunity_title) : null), h('td', { 'data-sort-value': p.amount }, money(p.amount, p.currency)),
        h('td', { 'data-sort-value': p.net_after_refunds }, money(p.net_after_refunds, p.currency)), h('td', { class: 'small' }, METHOD[p.method] || p.method), h('td', { class: 'small', 'data-sort-value': p.paid_at || '' }, p.paid_at),
        h('td', null, badge(p.status)), h('td', null, p.affiliate_name ? h('a', { href: `#/affiliates/${p.affiliate_id}` }, p.affiliate_name) : '—'))) : h('tr', null, h('td', { colspan: 8, class: 'muted' }, 'لا توجد دفعات.'))));
    return enhance ? sortableTable(tbl, { filter: true, label: 'المدفوعات' }) : tbl;
  }
  async function paymentDialog() {
    const out = { customer: null };
    const q = h('input', { type: 'search', placeholder: 'ابحث عن العميل بالاسم أو الشركة أو البريد' });
    const res = h('div'); const opp = h('select', null, h('option', { value: '' }, 'اختر الفرصة التجارية'));
    const prods = await api('GET', '/products').catch(() => ({ items: [] }));
    const prod = h('select', null, h('option', { value: '' }, '— بدون —'), prods.items.map(p => h('option', { value: p.id }, p.name_ar || p.slug)));
    const f = { amount: h('input', { required: true, inputmode: 'decimal', placeholder: '1150.00', dir: 'ltr' }), tax: h('input', { inputmode: 'decimal', placeholder: '150.00', dir: 'ltr' }),
      net: h('input', { inputmode: 'decimal', placeholder: 'تلقائي: المبلغ ناقص الضريبة', dir: 'ltr' }), paid: h('input', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }),
      method: h('select', null, Object.entries(METHOD).map(([k, l]) => h('option', { value: k }, l))), ext: h('input', { dir: 'ltr', placeholder: 'رقم العملية لدى البنك/البوابة' }),
      inv: h('input', { dir: 'ltr' }), provider: h('input', { dir: 'ltr', value: 'manual' }), notes: h('textarea') };
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
      const r = await api('GET', '/payments/customer-lookup?q=' + encodeURIComponent(q.value)); clear(res);
      res.appendChild(h('div', { class: 'row' }, r.items.map(c => h('button', { class: 'btn sm' + (out.customer === c.id ? ' primary' : ''), type: 'button', onclick: () => {
        out.customer = c.id; clear(opp).appendChild(h('option', { value: '' }, 'اختر الفرصة التجارية'));
        c.opportunities.forEach(o => opp.appendChild(h('option', { value: o.id }, `${o.title} (${T.status[o.status] || o.status})`)));
        if (c.opportunities.length === 1) opp.value = String(c.opportunities[0].id);
        Array.from(res.querySelectorAll('button')).forEach(b => b.classList.remove('btn-primary')); }}, c.name + (c.company_name ? ` · ${c.company_name}` : '')))));
      if (!r.items.length) res.appendChild(h('p', { class: 'small muted' }, 'لا يوجد عميل بهذا الاسم. حوّل العميل المحتمل إلى عميل أولا من صندوق العملاء المحتملين.'));
    }, 250); });
    dialog('تسجيل دفعة', [h('p', { class: 'small muted' }, 'تُسجّل الدفعة معلّقة. لا تنجح الإحالة ولا تُحتسب عمولة إلا بعد تأكيدها من مستخدم مالي.'),
      h('label', { class: 'f' }, h('span', null, 'العميل'), q), res, h('label', { class: 'f' }, h('span', null, 'الفرصة التجارية (مطلوبة للتأكيد)'), opp),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'المبلغ المدفوع'), f.amount), h('label', { class: 'f' }, h('span', null, 'ضريبة القيمة المضافة'), f.tax)),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'الصافي المؤهل للعمولة'), f.net), h('label', { class: 'f' }, h('span', null, 'تاريخ الدفع'), f.paid)),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'طريقة الدفع'), f.method), h('label', { class: 'f' }, h('span', null, 'المنتج / الخدمة'), prod)),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'المرجع الخارجي'), f.ext), h('label', { class: 'f' }, h('span', null, 'رقم الفاتورة'), f.inv)),
      h('label', { class: 'f' }, h('span', null, 'مزود الدفع (manual للتسجيل اليدوي)'), f.provider), h('label', { class: 'f' }, h('span', null, 'ملاحظات داخلية'), f.notes)],
    async () => {
      if (!out.customer) throw Object.assign(new Error('اختر العميل أولا'), { status: 400 });
      const x = await api('POST', '/payments', { customer_id: out.customer, opportunity_id: opp.value ? Number(opp.value) : undefined, product_id: prod.value ? Number(prod.value) : undefined,
        amount: f.amount.value, tax_amount: f.tax.value || undefined, eligible_net_amount: f.net.value || undefined, paid_at: f.paid.value, method: f.method.value,
        external_reference: f.ext.value || undefined, invoice_ref: f.inv.value || undefined, provider: f.provider.value || 'manual', notes: f.notes.value || undefined });
      location.hash = `#/payments/${x.id}`; return x;
    }, 'تسجيل');
  }
  // ---------- invoices & accounting (owner 6.109) ----------
  const INV_STATUS = { issued: 'صادرة', partially_paid: 'مدفوعة جزئيًا', paid: 'مدفوعة', void: 'ملغاة' };
  const ENTRY_AR = { invoice_issued: 'إصدار فاتورة', payment_received: 'تحصيل دفعة', refund: 'استرداد', invoice_void: 'إلغاء فاتورة', commission_earned: 'استحقاق عمولة' };
  const invBadge = (s) => badge(s, INV_STATUS[s] || s);
  const invProgress = (i) => {
    const pct = Number(i.total) > 0 ? Math.min(100, Math.round(Number(i.collected) / Number(i.total) * 100)) : 0;
    return h('div', { class: 'inv-progress', title: `${pct}%` }, h('span', { style: `width:${pct}%` }), h('small', null, `${pct}%`));
  };
  async function invoiceDialog(preset = {}) {
    const out = { customer: preset.customer_id || null, opportunity: preset.opportunity_id || null };
    const q = h('input', { type: 'search', placeholder: 'ابحث عن العميل بالاسم أو الشركة أو البريد', value: preset.customer_name || '' });
    const res = h('div'); const opp = h('select', null, h('option', { value: '' }, 'اختر الفرصة التجارية'));
    const f = { number: h('input', { dir: 'ltr', placeholder: 'رقم الفاتورة كما صدرت للعميل (اختياري)' }),
      subtotal: h('input', { required: true, inputmode: 'decimal', placeholder: '10000.00', dir: 'ltr' }),
      vatRate: h('input', { inputmode: 'decimal', value: '15', dir: 'ltr' }),
      issued: h('input', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }),
      due: h('input', { type: 'date' }), notes: h('textarea') };
    const preview = h('p', { class: 'notice' }, 'أدخل قيمة الصفقة قبل الضريبة ليظهر الإجمالي.');
    const upd = () => { const sub = Number(f.subtotal.value) || 0; const rate = Number(f.vatRate.value) || 0;
      preview.textContent = sub > 0 ? `قيمة الصفقة ${sub.toLocaleString('en')} + ضريبة ${rate}% = الإجمالي ${(sub * (1 + rate / 100)).toLocaleString('en', { maximumFractionDigits: 2 })}` : 'أدخل قيمة الصفقة قبل الضريبة ليظهر الإجمالي.'; };
    f.subtotal.addEventListener('input', upd); f.vatRate.addEventListener('input', upd);
    const pickCustomer = (c) => { out.customer = c.id; clear(opp).appendChild(h('option', { value: '' }, 'اختر الفرصة التجارية'));
      (c.opportunities || []).forEach(o => opp.appendChild(h('option', { value: o.id }, `${o.title} (${T.status[o.status] || o.status})`)));
      if (preset.opportunity_id) opp.value = String(preset.opportunity_id);
      else if ((c.opportunities || []).length === 1) opp.value = String(c.opportunities[0].id); };
    if (preset.customer_id) {
      const r = await api('GET', '/payments/customer-lookup?q=' + encodeURIComponent(preset.customer_name || '')).catch(() => ({ items: [] }));
      const c = r.items.find(x => x.id === preset.customer_id) || { id: preset.customer_id, opportunities: preset.opportunity_id ? [{ id: preset.opportunity_id, title: preset.opportunity_title || 'الفرصة', status: 'open' }] : [] };
      pickCustomer(c);
    }
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
      const r = await api('GET', '/payments/customer-lookup?q=' + encodeURIComponent(q.value)); clear(res);
      res.appendChild(h('div', { class: 'row' }, r.items.map(c => h('button', { class: 'btn sm' + (out.customer === c.id ? ' primary' : ''), type: 'button',
        onclick: () => { pickCustomer(c); Array.from(res.querySelectorAll('button')).forEach(b => b.classList.remove('primary')); } },
        c.name + (c.company_name ? ` · ${c.company_name}` : '')))));
      if (!r.items.length) res.appendChild(h('p', { class: 'small muted' }, 'لا يوجد عميل بهذا الاسم. حوّل العميل المحتمل إلى عميل أولًا.'));
    }, 250); });
    dialog('إصدار فاتورة / تسجيل قيمة صفقة', [
      h('p', { class: 'small muted' }, 'الفاتورة هي سجل الصفقة: قيمة قبل الضريبة وضريبة وإجمالي، ويُسجّل قيدها المحاسبي فور الإصدار. كل دفعة تُحصّل عليها لاحقًا تُرصد عمولة المسوق على صافيها إن وجدت إحالة.'),
      h('label', { class: 'f' }, h('span', null, 'العميل'), q), res,
      h('label', { class: 'f' }, h('span', null, 'الفرصة التجارية (تربط الإحالة والعمولة)'), opp),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'قيمة الصفقة قبل الضريبة'), f.subtotal),
        h('label', { class: 'f' }, h('span', null, 'نسبة ضريبة القيمة المضافة %'), f.vatRate)),
      preview,
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'رقم الفاتورة'), f.number),
        h('label', { class: 'f' }, h('span', null, 'تاريخ الإصدار'), f.issued)),
      h('label', { class: 'f' }, h('span', null, 'تاريخ الاستحقاق (اختياري)'), f.due),
      h('label', { class: 'f' }, h('span', null, 'ملاحظات'), f.notes)],
    async () => {
      if (!out.customer) throw Object.assign(new Error('اختر العميل أولًا'), { status: 400 });
      const x = await api('POST', '/invoices', { customer_id: out.customer, opportunity_id: opp.value ? Number(opp.value) : undefined,
        lead_id: preset.lead_id || undefined, number: f.number.value || undefined, subtotal: f.subtotal.value,
        vat_rate: f.vatRate.value === '' ? undefined : Number(f.vatRate.value), issued_at: f.issued.value,
        due_at: f.due.value || undefined, notes: f.notes.value || undefined });
      location.hash = `#/invoices/${x.id}`; return x;
    }, 'إصدار الفاتورة');
  }
  function instalmentDialog(inv) {
    const f = { amount: h('input', { required: true, inputmode: 'decimal', dir: 'ltr', value: inv.outstanding }),
      paid: h('input', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }),
      method: h('select', null, Object.entries(METHOD).map(([k, l]) => h('option', { value: k }, l))),
      ext: h('input', { dir: 'ltr', placeholder: 'رقم عملية التحويل' }),
      confirm: h('input', { type: 'checkbox', checked: can('payments.confirm') }) };
    dialog(`تسجيل دفعة على ${inv.number || inv.ref}`, [
      h('p', { class: 'small muted' }, `المتبقي ${inv.outstanding} ${inv.currency}. تُحسب حصة الضريبة تلقائيًا بنسبة الفاتورة، وتُرصد عمولة المسوق على الصافي المحصّل عند التأكيد.`),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'المبلغ المحصّل'), f.amount),
        h('label', { class: 'f' }, h('span', null, 'تاريخ التحصيل'), f.paid)),
      h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'طريقة الدفع'), f.method),
        h('label', { class: 'f' }, h('span', null, 'مرجع التحويل'), f.ext)),
      can('payments.confirm') ? h('label', { class: 'check' }, f.confirm, h('span', null, 'تأكيد التحصيل الآن ورصد العمولة')) : null],
    async () => {
      const x = await api('POST', `/invoices/${inv.id}/payments`, { amount: f.amount.value, paid_at: f.paid.value,
        method: f.method.value, external_reference: f.ext.value || undefined, confirm: f.confirm.checked });
      toast(x.confirmed ? 'سُجّلت الدفعة وأُكّدت' : 'سُجّلت الدفعة بانتظار التأكيد'); route(); return x;
    }, 'تسجيل الدفعة');
  }
  async function viewInvoices() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const tab = qs.get('tab') || 'invoices';
    const main = shell('الفواتير والقيود', can('payments.record') ? h('button', { class: 'btn primary', type: 'button', onclick: () => invoiceDialog() }, icon('plus'), 'إصدار فاتورة') : null);
    main.appendChild(h('nav', { class: 'tabs', 'aria-label': 'أقسام الفواتير' },
      [['invoices', 'الفواتير'], ['entries', 'القيود المحاسبية']].map(([k, l]) =>
        h('a', { class: tab === k ? 'on' : '', href: '#/invoices' + (k === 'entries' ? '?tab=entries' : '') }, l))));
    if (tab === 'entries') {
      const list = await api('GET', '/accounting-entries');
      const debit = list.items.reduce((a, e) => a + finNum(e.amount), 0);
      main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
        kpi({ ic: 'book', title: 'قيود مسجلة', value: num(list.items.length), foot: 'لا تُعدّل ولا تُحذف، والعكس بقيد مقابل' }),
        kpi({ ic: 'arrows-exchange', title: 'إجمالي حركة القيود', value: money(debit, (list.items[0] || {}).currency || 'SAR') })));
      main.appendChild(sortableTable(h('table', null, h('thead', null, h('tr', null, ['التاريخ', 'القيد', 'مدين', 'دائن', 'المبلغ', 'الفاتورة', 'البيان'].map(t => h('th', null, t)))),
        h('tbody', null, list.items.length ? list.items.map(e => h('tr', null, h('td', { class: 'small' }, e.entry_date),
          h('td', null, ENTRY_AR[e.entry_type] || e.entry_type), h('td', { class: 'small' }, e.debit_account), h('td', { class: 'small' }, e.credit_account),
          h('td', { 'data-sort-value': e.amount }, money(e.amount, e.currency)),
          h('td', null, e.invoice_id ? h('a', { class: 'mono', href: `#/invoices/${e.invoice_id}` }, e.invoice_number || e.invoice_ref) : '—'),
          h('td', { class: 'small muted' }, e.memo || ''))) : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا قيود بعد.')))), { filter: true, label: 'القيود المحاسبية' }));
      return;
    }
    const list = await api('GET', '/invoices?' + qs);
    (list.totals || []).forEach(t => {
      const rate = finNum(t.invoiced) ? Math.round(finNum(t.collected) / finNum(t.invoiced) * 100) : 0;
      main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
        kpi({ ic: 'receipt', title: 'إجمالي المفوتر', value: money(t.invoiced, t.currency),
          rows: [['ضريبة القيمة المضافة', money(t.vat, t.currency)]] }),
        kpi({ ic: 'circle-check', title: 'المحصّل', value: money(t.collected, t.currency),
          rows: [['نسبة التحصيل', rate + '%', 'good']] }),
        kpi({ ic: 'clock', title: 'المتبقي للتحصيل', value: money(t.outstanding, t.currency),
          tone: finNum(t.outstanding) ? 'warn' : '' })));
      main.appendChild(finStack('تقدم التحصيل', [['محصّل', t.collected, money(t.collected, t.currency)],
        ['متبقٍ', t.outstanding, money(t.outstanding, t.currency)]]));
    });
    main.appendChild(h('div', { class: 'row' }, [['', 'الكل'], ['issued', 'صادرة'], ['partially_paid', 'مدفوعة جزئيًا'], ['paid', 'مدفوعة'], ['void', 'ملغاة']]
      .map(([v, l]) => h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/invoices' + (v ? '?status=' + v : '') }, l))));
    main.appendChild(sortableTable(h('table', null, h('thead', null, h('tr', null, ['الفاتورة', 'العميل', 'الإجمالي', 'المحصّل', 'المتبقي', 'التحصيل', 'الإصدار', 'الحالة', 'المسوق'].map(t => h('th', null, t)))),
      h('tbody', null, list.items.length ? list.items.map(i => h('tr', null,
        h('td', null, h('a', { class: 'mono', href: `#/invoices/${i.id}` }, i.number || i.ref), i.number ? h('div', { class: 'small muted mono' }, i.ref) : null),
        h('td', null, i.customer_name, i.opportunity_title ? h('div', { class: 'small muted' }, i.opportunity_title) : null),
        h('td', { 'data-sort-value': i.total }, money(i.total, i.currency)), h('td', { 'data-sort-value': i.collected }, money(i.collected, i.currency)), h('td', { 'data-sort-value': i.outstanding }, money(i.outstanding, i.currency)),
        h('td', { 'data-sort-value': finNum(i.total) ? finNum(i.collected) / finNum(i.total) : 0 }, invProgress(i)), h('td', { class: 'small', 'data-sort-value': i.issued_at || '' }, i.issued_at), h('td', null, invBadge(i.status)),
        h('td', null, i.affiliate_name || '—'))) : h('tr', null, h('td', { colspan: 9, class: 'muted' }, 'لا فواتير بعد. أصدر أول فاتورة من قيمة صفقة متفق عليها.')))), { filter: true, label: 'الفواتير' }));
  }
  async function viewInvoice(id) {
    dirtyCheck = null;
    const inv = await api('GET', `/invoices/${id}`);
    const acts = [];
    if (inv.status !== 'void' && Number(inv.outstanding) > 0 && can('payments.record')) {
      acts.push(h('button', { class: 'btn primary', type: 'button', onclick: () => instalmentDialog(inv) }, icon('plus'), 'تسجيل دفعة محصّلة'));
    }
    if (inv.status !== 'void' && can('payments.confirm')) {
      acts.push(h('button', { class: 'btn danger', type: 'button', onclick: () => {
        const reason = h('textarea', { required: true });
        dialog('إلغاء الفاتورة', [h('p', { class: 'small muted' }, 'يُسجّل قيد عكسي وتبقى الفاتورة في السجل ملغاة. لا يمكن إلغاء فاتورة حُصّل منها مبلغ قبل استرداده.'),
          h('label', { class: 'f' }, h('span', null, 'السبب'), reason)],
        async () => { const x = await api('POST', `/invoices/${inv.id}/void`, { reason: reason.value }); toast('أُلغيت الفاتورة'); route(); return x; }, 'إلغاء الفاتورة');
      } }, 'إلغاء الفاتورة'));
    }
    const main = shell(`الفاتورة ${inv.number || inv.ref}`, acts);
    const stat = (label, v, sub) => h('div', { class: 'card' }, h('div', { class: 'muted small' }, label), h('div', { class: 'stat' }, v), sub ? h('div', { class: 'small muted' }, sub) : null);
    main.appendChild(h('div', { class: 'grid' },
      stat('قيمة الصفقة قبل الضريبة', money(inv.subtotal, inv.currency)),
      stat('ضريبة القيمة المضافة', money(inv.vat_amount, inv.currency)),
      stat('الإجمالي', money(inv.total, inv.currency)),
      stat('المحصّل', money(inv.collected, inv.currency), `المتبقي ${inv.outstanding} ${inv.currency}`)));
    main.appendChild(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', null, 'بيانات الفاتورة'),
        h('div', null, 'الحالة: ', invBadge(inv.status)), invProgress(inv),
        h('div', null, `العميل: ${inv.customer_name}${inv.company_name ? ` · ${inv.company_name}` : ''}`),
        h('div', null, `الفرصة: ${inv.opportunity_title || '—'}`),
        inv.lead_id ? h('div', null, 'العميل المحتمل: ', h('a', { href: `#/leads/${inv.lead_id}` }, inv.lead_ref || 'فتح')) : null,
        h('div', null, `الإصدار: ${inv.issued_at}${inv.due_at ? ` · الاستحقاق: ${inv.due_at}` : ''}`),
        inv.affiliate_name ? h('div', null, `المسوق صاحب الإحالة: ${inv.affiliate_name}`) : h('div', { class: 'small muted' }, 'لا إحالة مسوق على هذه الصفقة.'),
        inv.void_reason ? h('p', { class: 'notice' }, `سبب الإلغاء: ${inv.void_reason}`) : null,
        inv.notes ? h('p', { class: 'small' }, inv.notes) : null),
      h('div', { class: 'card' }, h('h2', null, 'العمولات المرصودة'),
        inv.commissions && inv.commissions.length ? inv.commissions.map(c => h('div', null, comRef(c), ' · ',
          c.amount == null ? 'تحتاج قاعدة' : money(c.amount, c.currency), ' · ', badge(c.status),
          h('div', { class: 'small muted' }, `على دفعة ${c.payment_ref} · أساس ${c.base_amount} ${c.currency}`)))
          : h('p', { class: 'small muted' }, 'تُرصد العمولة عند تأكيد كل دفعة محصّلة إن وجدت إحالة وقاعدة عمولة نشطة.'))));
    main.appendChild(h('h2', null, 'الدفعات على الفاتورة'));
    main.appendChild(paymentsTable(inv.payments || []));
    main.appendChild(h('h2', null, 'القيود المحاسبية'));
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['التاريخ', 'القيد', 'مدين', 'دائن', 'المبلغ', 'البيان'].map(t => h('th', null, t)))),
      h('tbody', null, inv.accounting_entries.length ? inv.accounting_entries.map(e => h('tr', null, h('td', { class: 'small' }, e.entry_date),
        h('td', null, ENTRY_AR[e.entry_type] || e.entry_type), h('td', { class: 'small' }, e.debit_account), h('td', { class: 'small' }, e.credit_account),
        h('td', null, money(e.amount, e.currency)), h('td', { class: 'small muted' }, e.memo || '')))
        : h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'لا قيود.')))));
  }
  async function viewPayments() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const [list, ov] = await Promise.all([api('GET', '/payments?' + qs), api('GET', '/finance/overview')]);
    const main = shell('المدفوعات', can('payments.record') ? h('button', { class: 'btn primary', type: 'button', onclick: paymentDialog }, icon('plus'), 'تسجيل دفعة') : null);
    main.appendChild(finHero('credit-card', 'دفعات العملاء، مؤكدة قبل أي عمولة',
      'الدفعة المعلقة لا تنجح إحالة ولا ترصد عمولة؛ التأكيد وحده يحرّك المنظومة.',
      [['بانتظار التأكيد', num(ov.payments.pending)], ['مؤكدة', num(ov.payments.confirmed)]]));
    main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
      kpi({ ic: 'clock', title: 'بانتظار التأكيد', value: num(ov.payments.pending), href: '#/payments?status=pending',
        tone: ov.payments.pending ? 'warn' : '' }),
      kpi({ ic: 'circle-check', title: 'دفعات مؤكدة', value: num(ov.payments.confirmed), href: '#/payments?status=confirmed' }),
      ...(list.totals || []).map(t => kpi({ ic: 'cash', title: 'إجمالي المؤكد', value: money(t.confirmed || '0', t.currency) }))));
    const payBy = (st) => list.items.filter(x => x.status === st).length;
    main.appendChild(finStack('حالات الدفعات المعروضة', [['معلقة', payBy('pending')], ['مؤكدة', payBy('confirmed')],
      ['مستردة', payBy('refunded') + payBy('partially_refunded')], ['معكوسة/فاشلة', payBy('reversed') + payBy('failed')]]));
    main.appendChild(h('div', { class: 'row' }, [['', 'الكل'], ['pending', 'معلّقة'], ['confirmed', 'مؤكدة'], ['partially_refunded', 'مستردة جزئيا'], ['refunded', 'مستردة'], ['reversed', 'معكوسة'], ['failed', 'فاشلة']]
      .map(([v, l]) => h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/payments' + (v ? '?status=' + v : '') }, l))));
    main.appendChild(paymentsTable(list.items, { enhance: true }));
  }
  async function viewPayment(id) {
    dirtyCheck = null;
    const p = await api('GET', `/payments/${id}`);
    const out = h('div');
    const reasonDlg = (title, path, extra = [], body = () => ({})) => { const reason = h('textarea', { required: true });
      dialog(title, [...extra, h('label', { class: 'f' }, h('span', null, 'السبب'), reason)], async () => { const x = await api('POST', path, { ...body(), reason: reason.value }); toast('تم'); route(); return x; }); };
    const acts = [];
    if (p.status === 'pending' && can('payments.confirm')) {
      acts.push(h('button', { class: 'btn primary', type: 'button', onclick: () => act(async () => { const x = await api('POST', `/payments/${p.id}/confirm`, {}); route(); return x; }, 'تم تأكيد الدفعة', out) }, 'تأكيد الدفعة'));
      acts.push(h('button', { class: 'btn danger', type: 'button', onclick: () => reasonDlg('تسجيل فشل الدفعة', `/payments/${p.id}/fail`) }, 'لم تصل'));
    }
    if (['confirmed', 'partially_refunded'].includes(p.status) && can('payments.confirm')) {
      const amt = h('input', { inputmode: 'decimal', dir: 'ltr', placeholder: 'فارغ = كامل المتبقي' }); const ext = h('input', { dir: 'ltr' });
      acts.push(h('button', { class: 'btn', type: 'button', onclick: () => reasonDlg('استرداد', `/payments/${p.id}/refund`, [h('label', { class: 'f' }, h('span', null, 'المبلغ المسترد'), amt), h('label', { class: 'f' }, h('span', null, 'مرجع الاسترداد'), ext)],
        () => ({ amount: amt.value || undefined, external_reference: ext.value || undefined })) }, 'استرداد'));
      acts.push(h('button', { class: 'btn danger', type: 'button', onclick: () => reasonDlg('عكس الدفعة بالكامل', `/payments/${p.id}/refund`, [h('p', { class: 'small muted' }, 'مثل رد المبلغ من البنك. تُعكس العمولة المرتبطة بحركة في السجل المالي.')], () => ({ kind: 'reversal' })) }, 'عكس'));
    }
    if (p.status === 'pending' && can('payments.record')) {
      acts.unshift(h('button', { class: 'btn', type: 'button', onclick: async () => {
        const lang = h('select', null, h('option', { value: 'ar' }, 'عربي'), h('option', { value: 'en' }, 'English'));
        dialog('رابط دفع Tap', [h('p', null, 'ينشئ رابط دفع آمن على Tap بمبلغ ', money(p.amount, p.currency), ` باسم ${p.customer_name}. ترسله للعميل، وعند اكتمال الدفع تتأكد الدفعة تلقائياً.`),
          fld('لغة صفحة الرجوع', lang)], async () => {
          const r = await api('POST', `/payments/${p.id}/tap-charge`, { lang: lang.value });
          dialog(r.mode === 'live' ? 'رابط الدفع جاهز' : 'رابط دفع تجريبي جاهز', [r.mode === 'test' ? h('p', { class: 'notice' }, 'البيئة تجريبية: لن يُخصم مبلغ ولن تُؤكَّد الدفعة.') : null,
            h('p', null, 'أرسل هذا الرابط للعميل:'), copyRow(r.payment_url)], async () => { route(); return true; }, 'تم');
          return r;
        }, 'إنشاء الرابط');
      } }, 'رابط دفع Tap'));
    }
    const main = shell(`الدفعة ${p.ref}`, acts);
    main.appendChild(out);
    const gc = await api('GET', `/payments/${p.id}/gateway-charges`).catch(() => ({ items: [] }));
    if (gc.items.length) main.appendChild(h('div', { class: 'card' }, h('h2', null, 'روابط الدفع الإلكتروني'),
      h('table', null, h('thead', null, h('tr', null, ['التاريخ', 'البيئة', 'الحالة', 'المبلغ', 'الرابط'].map(x => h('th', null, x)))),
        h('tbody', null, gc.items.map(c => h('tr', null, h('td', { class: 'small' }, fmtDate(c.created_at)), h('td', null, badge(c.mode)), h('td', { class: 'mono' }, c.status),
          h('td', null, money(c.amount, c.currency)), h('td', null, c.status === 'INITIATED' ? h('button', { class: 'btn sm', type: 'button', onclick: () => copy(c.payment_url) }, 'نسخ الرابط') : h('span', { class: 'mono small' }, c.charge_id))))))));
    if (p.status === 'pending' && !p.opportunity_id) main.appendChild(h('p', { class: 'notice' }, 'اربط الدفعة بفرصة تجارية قبل تأكيدها.'));
    main.appendChild(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', null, 'بيانات الدفعة'),
        h('div', null, 'الحالة: ', badge(p.status), ' ', badge(p.verification_status)), h('div', null, 'المبلغ: ', money(p.amount, p.currency), ' · الضريبة: ', money(p.tax_amount, p.currency)),
        h('div', null, 'الصافي المؤهل: ', money(p.eligible_net_amount, p.currency), ' · بعد الاسترداد: ', money(p.net_after_refunds, p.currency)), p.refunded_amount !== '0.00' ? h('div', null, 'المسترد: ', money(p.refunded_amount, p.currency)) : null,
        h('div', null, `الطريقة: ${METHOD[p.method] || p.method} · المزود: `, h('span', { class: 'mono' }, p.provider)), p.external_reference ? h('div', null, 'المرجع الخارجي: ', h('span', { class: 'mono' }, p.external_reference)) : null,
        p.invoice_ref ? h('div', null, 'الفاتورة: ', h('span', { class: 'mono' }, p.invoice_ref)) : null, h('div', null, `تاريخ الدفع: ${p.paid_at}`), p.product_name ? h('div', null, `المنتج: ${p.product_name}`) : null,
        h('div', { class: 'small muted' }, `سجّلها ${p.recorded_by}${p.verified_by ? ` · أكدها ${p.verified_by} ${fmtDate(p.verified_at)}` : ''}`), p.notes ? h('p', { class: 'small' }, p.notes) : null),
      h('div', { class: 'card' }, h('h2', null, 'الربط والعمولة'),
        h('div', null, `العميل: ${p.customer_name}${p.company_name ? ` · ${p.company_name}` : ''}`), h('div', null, `الفرصة: ${p.opportunity_title || '—'}`),
        p.lead_id ? h('div', null, 'العميل المحتمل: ', h('a', { href: `#/leads/${p.lead_id}` }, 'فتح')) : null,
        p.referral_id ? h('div', null, `الإحالة: R-${String(p.referral_id).padStart(5, '0')} · `, badge(p.referral_status), ' · ', h('a', { href: `#/affiliates/${p.affiliate_id}` }, p.affiliate_name)) : h('div', { class: 'muted' }, 'لا توجد إحالة مسوّق على هذه الصفقة.'),
        p.commission ? h('div', null, 'العمولة: ', comRef(p.commission), ' · ', p.commission.amount == null ? 'تحتاج قاعدة' : money(p.commission.amount, p.currency), ' · ', badge(p.commission.status),
          p.commission.status_reason ? h('div', { class: 'small muted' }, p.commission.status_reason) : null) : null)));
    if (p.refunds.length) main.append(h('h2', null, 'الاستردادات'), h('table', null, h('tbody', null, p.refunds.map(r => h('tr', null, h('td', { class: 'small' }, fmtDate(r.created_at)), h('td', null, r.kind === 'reversal' ? 'عكس' : 'استرداد'),
      h('td', null, money(r.amount, p.currency)), h('td', { class: 'small' }, 'من الصافي: ', money(r.eligible_net_amount, p.currency)), h('td', { class: 'small' }, r.reason), h('td', { class: 'mono small' }, r.recorded_by))))));
    main.append(h('h2', null, 'سجل الدفعة'), h('table', null, h('tbody', null, p.history.map(x => h('tr', null, h('td', { class: 'small' }, fmtDate(x.at)), h('td', null, PAY_ACT[x.action] || x.action),
      h('td', null, x.to_status ? badge(x.to_status) : ''), h('td', { class: 'small mono' }, JSON.stringify(x.detail)), h('td', { class: 'mono small' }, x.actor_label))))));
  }
  function commissionsTable(items, { pick, actions, enhance = false } = {}) {
    const tbl = h('table', null, h('thead', null, h('tr', null, [pick ? '' : null, 'العمولة', 'المسوق', 'الدفعة', 'الأساس', 'العمولة', 'الحالة', 'موعد الاستحقاق', '', actions ? 'التحكم بالصرف' : null].filter(x => x !== null).map(t => h('th', null, t)))),
      h('tbody', null, items.length ? items.map(c => h('tr', null, pick ? h('td', null, pick(c)) : null, h('td', null, comRef(c)), h('td', null, h('a', { href: `#/affiliates/${c.affiliate_id}` }, c.affiliate_name)),
        h('td', null, h('a', { class: 'mono', href: `#/payments/${c.payment_id}` }, c.payment_ref)), h('td', { 'data-sort-value': c.base_amount }, money(c.base_amount, c.currency)), h('td', { 'data-sort-value': c.amount == null ? '' : c.amount }, c.amount == null ? h('span', { class: 'muted' }, 'تحتاج قاعدة') : money(c.amount, c.currency)),
        h('td', null, badge(c.status), c.status_reason ? h('div', { class: 'small muted' }, c.status_reason) : null), h('td', { class: 'small', 'data-sort-value': c.paid_date || c.hold_until || '' }, c.paid_date ? `صُرفت ${c.paid_date}` : (c.hold_until || '—')),
        h('td', { class: 'small' }, c.rule ? c.rule.name : ''), actions ? h('td', null, holdBtn(c)) : null)) : h('tr', null, h('td', { colspan: 9, class: 'muted' }, 'لا توجد عمولات.'))));
    return enhance ? sortableTable(tbl, { filter: true, label: 'العمولات' }) : tbl;
  }
  async function viewCommissions() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/commissions?' + qs);
    const main = shell('العمولات');
    const comSum = (sts) => list.items.filter(c => sts.includes(c.status)).reduce((a, c) => a + finNum(c.amount), 0);
    const comCur = (list.items[0] || {}).currency || 'SAR';
    main.appendChild(finHero('coins', 'عمولات على المحصّل فعليًا فقط',
      'اعتماد، فترة انتظار، استحقاق صرف، إيقاف مؤقت أو عكس، وكل حركة في سجل مالي لا يُعدّل.',
      [['مستحقة الصرف', money(comSum(['payable']), comCur)], ['مدفوعة', money(comSum(['paid']), comCur)]]));
    main.appendChild(h('div', { class: 'kpi-grid fin-kpis' },
      kpi({ ic: 'alert-triangle', title: 'تحتاج مراجعة أو اعتمادًا', value: money(comSum(['under_review', 'pending']), comCur),
        href: '#/commissions?status=pending', tone: comSum(['under_review', 'pending']) ? 'warn' : '' }),
      kpi({ ic: 'clock', title: 'معتمدة في فترة الانتظار', value: money(comSum(['approved']), comCur) }),
      kpi({ ic: 'cash', title: 'مستحقة الصرف', value: money(comSum(['payable']), comCur), href: '#/payouts' }),
      kpi({ ic: 'circle-check', title: 'مدفوعة', value: money(comSum(['paid']), comCur),
        rows: [['معكوسة', money(comSum(['reversed']), comCur)]] })));
    main.appendChild(finStack('توزيع العمولات المعروضة', [['مراجعة/اعتماد', comSum(['under_review', 'pending'])],
      ['انتظار', comSum(['approved'])], ['مستحقة', comSum(['payable'])], ['مدفوعة', comSum(['paid'])],
      ['معكوسة', comSum(['reversed'])]]));
    main.appendChild(h('div', { class: 'row' }, [['', 'الكل'], ['under_review', 'تحتاج مراجعة'], ['pending', 'بانتظار الاعتماد'], ['approved', 'معتمدة (فترة الانتظار)'], ['payable', 'مستحقة الصرف'], ['paid', 'مدفوعة'], ['reversed', 'معكوسة']]
      .map(([v, l]) => h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/commissions' + (v ? '?status=' + v : '') }, l))));
    main.appendChild(h('p', { class: 'small muted' }, 'تُنشأ العمولة تلقائيا عند تأكيد دفعة مرتبطة بإحالة ناجحة، على الصافي المدفوع فعليا وحسب قاعدة معتمدة. الأرصدة تُحسب من السجل المالي ولا تُعدّل مباشرة.'));
    main.appendChild(commissionsTable(list.items, { actions: true, enhance: true }));
  }
  async function viewCommission(id) {
    dirtyCheck = null;
    const c = await api('GET', `/commissions/${id}`);
    const out = h('div'); const acts = [];
    const withReason = (title, path, extra = [], body = () => ({})) => { const reason = h('textarea', { required: true });
      dialog(title, [...extra, h('label', { class: 'f' }, h('span', null, 'السبب'), reason)], async () => { const x = await api('POST', path, { ...body(), reason: reason.value }); toast('تم'); route(); return x; }); };
    if (can('commissions.approve')) {
      if (c.amount == null && c.status === 'under_review') acts.push(h('button', { class: 'btn primary', type: 'button', onclick: () => act(async () => { const x = await api('POST', `/commissions/${c.id}/recalculate`); route(); return x; }, 'أعيد الاحتساب', out) }, 'إعادة الاحتساب بالقواعد الحالية'));
      if (c.amount != null && ['pending', 'under_review'].includes(c.status)) acts.push(h('button', { class: 'btn primary', type: 'button', onclick: () => act(async () => { const x = await api('POST', `/commissions/${c.id}/approve`, {}); route(); return x; }, 'اعتُمدت العمولة', out) }, 'اعتماد'));
      if (c.amount != null && c.status !== 'reversed') { const d = h('input', { dir: 'ltr', placeholder: '-25.00 أو 10' });
        acts.push(h('button', { class: 'btn', type: 'button', onclick: () => withReason('تعديل العمولة', `/commissions/${c.id}/adjust`, [h('label', { class: 'f' }, h('span', null, 'مقدار التعديل (+/-)'), d)], () => ({ delta: d.value })) }, 'تعديل')); }
      if (!['reversed', 'paid'].includes(c.status)) acts.push(h('button', { class: 'btn danger', type: 'button', onclick: () => withReason('عكس العمولة', `/commissions/${c.id}/reverse`) }, 'عكس'));
      const hb = holdBtn(c); if (hb) acts.push(hb);
    }
    const main = shell(`العمولة ${c.ref}`, acts);
    main.appendChild(out);
    main.appendChild(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('h2', null, 'العمولة'), h('div', null, 'الحالة: ', badge(c.status), isHeld(c) ? [' ', h('span', { class: 'badge on_hold' }, 'موقوفة مؤقتًا عن الصرف')] : null), c.hold_reason ? h('div', { class: 'small muted' }, `سبب الإيقاف: ${c.hold_reason}`) : null, c.status_reason ? h('div', { class: 'small muted' }, c.status_reason) : null,
        h('div', null, 'المبلغ: ', c.amount == null ? 'تحتاج قاعدة عمولة' : money(c.amount, c.currency)), h('div', null, 'الأساس (الصافي المدفوع): ', money(c.base_amount, c.currency)),
        h('div', null, `المسوق: `, h('a', { href: `#/affiliates/${c.affiliate_id}` }, c.affiliate_name), ` · الإحالة ${c.referral_ref}`),
        h('div', null, 'الدفعة: ', h('a', { class: 'mono', href: `#/payments/${c.payment_id}` }, c.payment_ref), ` (${c.payment_date})`),
        h('div', null, `نهاية فترة الانتظار: ${c.hold_until || '—'}`), c.approved_by ? h('div', { class: 'small muted' }, `اعتمدها ${c.approved_by} ${fmtDate(c.approved_at)}`) : null,
        c.payout_ref ? h('div', null, `صُرفت في ${c.paid_date} (${c.payout_ref})`) : null),
      h('div', { class: 'card' }, h('h2', null, 'القاعدة المطبّقة (نسخة مجمّدة)'), c.rule_snapshot ? [h('div', null, c.rule_snapshot.name),
        h('div', null, c.rule_snapshot.kind === 'percentage' ? `${Number(c.rule_snapshot.rate)}% من الصافي` : ['مبلغ ثابت ', money(c.rule_snapshot.fixed_amount, c.rule_snapshot.currency)]),
        h('div', { class: 'small muted' }, `تُطبّق على: ${c.rule_snapshot.applies_to === 'first_payment' ? 'أول دفعة فقط' : 'كل الدفعات'} · حد أدنى ${c.rule_snapshot.min_payment} · انتظار ${c.rule_snapshot.holding_days} يوما`)]
        : h('p', { class: 'muted' }, 'لا توجد قاعدة معتمدة تنطبق على هذه الدفعة. أنشئ قاعدة وفعّلها، ثم أعد الاحتساب.'))));
    main.append(h('h2', null, 'السجل المالي'), h('table', null, h('thead', null, h('tr', null, ['التاريخ', 'الحركة', 'معلّق', 'معتمد', 'مستحق', 'مدفوع', 'معكوس', 'السبب', 'بواسطة'].map(t => h('th', null, t)))),
      h('tbody', null, c.ledger.map(l => h('tr', null, h('td', { class: 'small' }, fmtDate(l.at)), h('td', null, LEDGER_AR[l.entry_type] || l.entry_type), ...['pending_delta', 'approved_delta', 'payable_delta', 'paid_delta', 'reversed_delta'].map(k => h('td', { class: 'mono small' }, l[k] === '0.00' ? '' : l[k])),
        h('td', { class: 'small' }, l.reason || ''), h('td', { class: 'mono small' }, l.actor_label))))));
  }
  async function viewRules() {
    dirtyCheck = null;
    const [list, affs, prods] = await Promise.all([api('GET', '/commission-rules'), api('GET', '/affiliates?status=active').catch(() => ({ items: [] })), api('GET', '/products').catch(() => ({ items: [] }))]);
    const groups = await api('GET', '/affiliate-groups').catch(() => ({ items: [] }));
    const pages = can('landing.read') ? await api('GET', '/landing/pages?status=published').catch(() => ({ items: [] })) : { items: [] };
    const ruleDialog = (r) => {
      const v = r || {};
      const kind = h('select', null, h('option', { value: 'percentage' }, 'نسبة من الصافي المدفوع'), h('option', { value: 'fixed' }, 'مبلغ ثابت')); kind.value = v.kind || 'percentage';
      const sel = (items, val, lab) => { const s = h('select', null, h('option', { value: '' }, '— الكل —'), items.map(x => h('option', { value: x.id }, lab(x)))); s.value = val ? String(val) : ''; return s; };
      const f = { name: h('input', { required: true, value: v.name || '' }), rate: h('input', { dir: 'ltr', inputmode: 'decimal', value: v.rate ? String(Number(v.rate)) : '' }), fixed: h('input', { dir: 'ltr', inputmode: 'decimal', value: v.fixed_amount || '' }),
        currency: h('input', { dir: 'ltr', value: v.currency || 'SAR', maxlength: 3 }), aff: sel(affs.items, v.profile_id, a => `${a.display_name} (${a.code || '—'})`), grp: sel(groups.items, v.group_id, g => g.name),
        page: sel(pages.items || [], v.page_id, p => p.internal_name || p.slug), prod: sel(prods.items, v.product_id, p => p.name_ar || p.slug),
        applies: h('select', null, h('option', { value: 'all_payments' }, 'كل الدفعات المؤكدة (أقساط)'), h('option', { value: 'first_payment' }, 'أول دفعة مؤهلة فقط')),
        min: h('input', { dir: 'ltr', inputmode: 'decimal', value: v.min_payment || '0' }), hold: h('input', { type: 'number', min: 0, max: 365, value: v.holding_days == null ? 30 : v.holding_days }),
        approval: h('select', null, h('option', { value: 'manual' }, 'اعتماد يدوي'), h('option', { value: 'auto_after_hold' }, 'اعتماد تلقائي بعد فترة الانتظار')),
        from: h('input', { type: 'date', value: v.effective_from ? String(v.effective_from).slice(0, 10) : new Date().toISOString().slice(0, 10) }), until: h('input', { type: 'date', value: v.effective_until ? String(v.effective_until).slice(0, 10) : '' }),
        note: h('input', { value: v.public_note || '', placeholder: 'ما يراه المسوق في مكتبة التسويق (اختياري)' }) };
      f.applies.value = v.applies_to || 'all_payments'; f.approval.value = v.approval || 'manual';
      const rateRow = h('label', { class: 'f' }, h('span', null, 'النسبة %'), f.rate); const fixedRow = h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'المبلغ الثابت'), f.fixed), h('label', { class: 'f' }, h('span', null, 'العملة'), f.currency));
      const sync = () => { rateRow.hidden = kind.value !== 'percentage'; fixedRow.hidden = kind.value !== 'fixed'; }; kind.addEventListener('change', sync); sync();
      const active = v.status === 'active';
      dialog(r ? `قاعدة: ${v.name}` : 'قاعدة عمولة جديدة', [
        active ? h('p', { class: 'notice' }, 'القاعدة النشطة لا تتغير شروطها حتى تبقى العمولات السابقة صحيحة. يمكن تعديل تاريخ الانتهاء والنص الظاهر للمسوقين فقط. لشروط جديدة أنشئ قاعدة جديدة.') :
          h('p', { class: 'small muted' }, 'تُحفظ القاعدة مسودة، ولا تُطبّق إلا بعد تفعيلها. الأولوية: مسوق محدد ثم مجموعة ثم صفحة ثم منتج ثم القاعدة العامة.'),
        h('label', { class: 'f' }, h('span', null, 'الاسم'), f.name), h('label', { class: 'f' }, h('span', null, 'النوع'), kind), rateRow, fixedRow,
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'مسوق محدد'), f.aff), h('label', { class: 'f' }, h('span', null, 'مجموعة مسوقين'), f.grp)),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'صفحة محددة'), f.page), h('label', { class: 'f' }, h('span', null, 'منتج / خدمة'), f.prod)),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'تُطبّق على'), f.applies), h('label', { class: 'f' }, h('span', null, 'أقل دفعة مؤهلة'), f.min)),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'فترة الانتظار (أيام) قبل الاستحقاق'), f.hold), h('label', { class: 'f' }, h('span', null, 'الاعتماد'), f.approval)),
        h('div', { class: 'grid2' }, h('label', { class: 'f' }, h('span', null, 'تبدأ من'), f.from), h('label', { class: 'f' }, h('span', null, 'تنتهي في (اختياري)'), f.until)),
        h('label', { class: 'f' }, h('span', null, 'نص للمسوقين'), f.note)],
      async () => {
        const body = active ? { effective_until: f.until.value || null, public_note: f.note.value } : { name: f.name.value, kind: kind.value, rate: kind.value === 'percentage' ? f.rate.value : undefined,
          fixed_amount: kind.value === 'fixed' ? f.fixed.value : undefined, currency: f.currency.value.toUpperCase(), profile_id: f.aff.value ? Number(f.aff.value) : null, group_id: f.grp.value ? Number(f.grp.value) : null,
          page_id: f.page.value ? Number(f.page.value) : null, product_id: f.prod.value ? Number(f.prod.value) : null, applies_to: f.applies.value, min_payment: f.min.value || '0',
          holding_days: Number(f.hold.value), approval: f.approval.value, effective_from: f.from.value, effective_until: f.until.value || null, public_note: f.note.value };
        const x = r ? await api('PATCH', `/commission-rules/${r.id}`, body) : await api('POST', '/commission-rules', body);
        toast('حُفظت القاعدة'); route(); return x;
      });
    };
    const main = shell('قواعد العمولة', can('commissions.manage') ? h('button', { class: 'btn primary', type: 'button', onclick: () => ruleDialog(null) }, icon('plus'), 'قاعدة جديدة') : null);
    main.appendChild(h('p', { class: 'small muted' }, 'لا توجد نسبة افتراضية. تُحتسب العمولة فقط بقاعدة نشطة تنطبق على المسوق والصفحة والمنتج في تاريخ الدفع، على الصافي المدفوع فعليا بعد استبعاد الضريبة والمبالغ المستردة.'));
    if (!list.items.some(r => r.status === 'active')) main.appendChild(h('p', { class: 'notice' }, 'لا توجد قاعدة عمولة نشطة: الإحالات الناجحة ستظهر بعمولة "تحتاج قاعدة" حتى تُفعّل قاعدة.'));
    main.appendChild(h('table', null, h('thead', null, h('tr', null, ['القاعدة', 'الشروط', 'النطاق', 'السريان', 'الحالة', 'عمولات', ''].map(t => h('th', null, t)))),
      h('tbody', null, list.items.length ? list.items.map(r => h('tr', null, h('td', null, r.name), h('td', { class: 'small' }, r.summary, h('div', { class: 'muted' }, `${r.applies_to === 'first_payment' ? 'أول دفعة' : 'كل الدفعات'} · انتظار ${r.holding_days} يوما · ${r.approval === 'manual' ? 'اعتماد يدوي' : 'اعتماد تلقائي'}`)),
        h('td', { class: 'small' }, [r.affiliate_name && `مسوق: ${r.affiliate_name}`, r.group_name && `مجموعة: ${r.group_name}`, r.page_slug && `صفحة: ${r.page_slug}`, r.campaign_name && `حملة: ${r.campaign_name}`, r.product_name && `منتج: ${r.product_name}`].filter(Boolean).join(' · ') || 'عامة'),
        h('td', { class: 'small' }, `${String(r.effective_from).slice(0, 10)} ← ${r.effective_until ? String(r.effective_until).slice(0, 10) : 'مفتوح'}`), h('td', null, badge(r.status)), h('td', null, r.commissions),
        h('td', null, can('commissions.manage') && r.status !== 'archived' ? h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => ruleDialog(r) }, 'تعديل'),
          r.status === 'draft' ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => act(async () => { const x = await api('POST', `/commission-rules/${r.id}/status`, { status: 'active' }); route(); return x; }, 'فُعّلت القاعدة') }, 'تفعيل') : null,
          h('button', { class: 'btn sm', type: 'button', onclick: () => act(async () => { const x = await api('POST', `/commission-rules/${r.id}/status`, { status: 'archived' }); route(); return x; }, 'أُرشفت القاعدة') }, 'أرشفة')) : null)))
        : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا توجد قواعد بعد.')))));
  }
  // Commission hold/release (payout control): a held commission cannot be withdrawn or paid
  // until released. Shapes are read defensively (status or a held flag/reason).
  const isHeld = (c) => !!c && (c.status === 'on_hold' || c.status === 'held' || c.held === true || c.on_hold === true || !!c.hold_reason);
  function holdBtn(c, after) {
    if (!can('commissions.approve') && !can('commissions.pay') && !can('commissions.manage')) return null;
    if (['paid', 'reversed'].includes(c.status)) return null;
    const held = isHeld(c);
    return h('button', { class: 'btn sm' + (held ? ' primary' : ''), type: 'button', onclick: () => {
      const reason = h('textarea', { required: !held, placeholder: held ? 'سبب الإفراج (اختياري)' : 'سبب الإيقاف المؤقت، يظهر في سجل العمولة' });
      dialog(held ? `إفراج عن العمولة ${c.ref || ''}` : `إيقاف العمولة ${c.ref || ''} مؤقتًا`, [
        h('p', { class: 'small muted' }, held
          ? 'تعود العمولة إلى حالتها السابقة وتصبح قابلة للسحب والصرف من جديد.'
          : 'العمولة الموقوفة لا تدخل طلبات السحب ولا تُصرف حتى تفرج عنها. لا يتغير مبلغها ولا حالتها المالية.'),
        c.hold_reason ? h('p', { class: 'notice' }, `سبب الإيقاف الحالي: ${c.hold_reason}`) : null,
        h('label', { class: 'f' }, h('span', null, 'السبب'), reason),
      ], async () => {
        const x = await api('POST', `/commissions/${c.id}/${held ? 'release' : 'hold'}`, { reason: reason.value || undefined });
        toast(held ? 'أُفرج عن العمولة' : 'أُوقفت العمولة مؤقتًا');
        if (after) after(); else route();
        return x;
      }, held ? 'إفراج' : 'إيقاف مؤقت');
    } }, icon(held ? 'circle-check' : 'clock'), held ? 'إفراج' : 'إيقاف مؤقت');
  }
  // الصرف والسحب: affiliate statements (revenue + commission states per marketer),
  // withdrawal requests with approve/reject/pay control, direct manual payout, payout history.
  // New endpoints are read defensively: any of them may be absent, the rest still renders.
  async function viewPayouts() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const [wdRes, stRes, list, payable] = await Promise.all([
      api('GET', '/withdrawals' + (qs.get('status') ? '?status=' + encodeURIComponent(qs.get('status')) : '')).catch(e => ({ __err: e, items: [] })),
      api('GET', '/affiliate-statements').catch(() => null),
      api('GET', '/payouts').catch(() => ({ items: [] })),
      api('GET', '/commissions?status=payable').catch(() => ({ items: [] })),
    ]);
    const main = shell('الصرف والسحب');
    const pick = (o, keys) => { if (!o) return undefined; for (const k of keys) if (o[k] != null) return o[k]; return undefined; };
    const n = (v) => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };
    const WD = { pending: 'بانتظار المراجعة', requested: 'بانتظار المراجعة', approved: 'معتمد، بانتظار التحويل',
      processing: 'قيد التحويل', paid: 'تم التحويل', rejected: 'مرفوض', cancelled: 'ملغي', canceled: 'ملغي' };
    const wdItems = (wdRes && (wdRes.items || wdRes.withdrawals || wdRes.requests)) || [];
    const stItems = (stRes && (stRes.items || stRes.affiliates || stRes.statements || stRes.rows)) || [];
    const stTotals = (stRes && (stRes.totals || stRes.summary || stRes.total)) || {};
    const sumOf = (keys) => {
      const t = pick(stTotals, keys);
      if (t != null) return n(t);
      return stItems.reduce((a, s) => a + n(pick(s, keys)), 0);
    };
    const currency = pick(stTotals, ['currency']) || (stItems[0] && stItems[0].currency) || 'SAR';
    const revenue = sumOf(['revenue', 'total_revenue', 'attributed_revenue', 'collected', 'gross_revenue', 'sales']);
    const earned = sumOf(['commissions_total', 'total_commissions', 'earned', 'commissions', 'commission_total']);
    const payableSum = sumOf(['payable', 'available', 'due']) ||
      (payable.items || []).reduce((a, c) => a + n(c.amount), 0);
    const paidSum = sumOf(['paid', 'paid_total', 'total_paid']) ||
      (list.items || []).reduce((a, p) => a + n(p.amount), 0);
    const pendingWd = wdItems.filter(w => ['pending', 'requested'].includes(w.status));
    const pendingWdSum = pendingWd.reduce((a, w) => a + n(pick(w, ['amount', 'total', 'total_amount'])), 0);
    main.appendChild(finHero('wallet', 'الصرف والسحب بلا صرف مزدوج',
      'كشوف المسوقين وطلبات السحب والتحويلات: راجع واعتمد، حوّل من البنك، وسجّل المرجع. لا تحويلات آلية.',
      [['طلبات بانتظار المراجعة', num(pendingWd.length)], ['مستحق الصرف', money(payableSum, currency)]]));
    main.appendChild(h('div', { class: 'kpi-grid wd-kpis' },
      kpi({ ic: 'trending-up', title: 'إيرادات منسوبة للمسوقين', value: money(revenue, currency),
        foot: 'من دفعات مؤكدة مرتبطة بإحالات', rows: [['مسوقون في الكشف', num(stItems.length)]] }),
      kpi({ ic: 'coins', title: 'عمولات مستحقة الصرف', value: money(payableSum, currency), href: '#/commissions?status=payable',
        rows: [['إجمالي العمولات المحتسبة', money(earned, currency)],
          ['بانتظار الاعتماد', money(sumOf(['pending', 'under_review']), currency), 'warn']] }),
      kpi({ ic: 'cash', title: 'مدفوعة للمسوقين', value: money(paidSum, currency),
        rows: [['عمليات صرف مسجلة', num((list.items || []).length)]] }),
      kpi({ ic: 'clock', title: 'طلبات سحب بانتظار المراجعة', value: num(pendingWd.length),
        rows: [['قيمتها', money(pendingWdSum, currency), pendingWd.length ? 'warn' : ''],
          ['كل الطلبات', num(wdItems.length)]] })));

    // ---- withdrawal requests ----
    const wdSlot = h('div');
    let wdFilter = qs.get('status') || '';
    const canReview = can('commissions.approve') || can('commissions.pay') || can('commissions.manage');
    const canPay = can('commissions.pay') || can('commissions.manage');
    const wdDialog = (w, kind) => {
      const amount = pick(w, ['amount', 'total', 'total_amount']);
      const ref = h('input', { dir: 'ltr', required: kind === 'pay', placeholder: 'رقم التحويل البنكي' });
      const date = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10) });
      const reason = h('textarea', { required: kind === 'reject',
        placeholder: kind === 'reject' ? 'سبب الرفض، يصل إلى المسوق' : 'ملاحظة (اختياري)' });
      const titles = { approve: 'اعتماد طلب السحب', reject: 'رفض طلب السحب', pay: 'تسجيل تحويل طلب السحب' };
      dialog(titles[kind], [
        h('p', null, `${pick(w, ['affiliate_name', 'display_name', 'name']) || 'مسوق'} · `, money(amount, w.currency || currency),
          w.commission_ids || w.commissions ? ` · ${(w.commission_ids || w.commissions).length} عمولة` : ''),
        kind === 'pay' ? h('p', { class: 'small muted' }, 'حوّل المبلغ من البنك أولًا إلى حساب المسوق المسجل، ثم سجّل المرجع هنا. تُعلَّم عمولات الطلب مدفوعة.') : null,
        kind === 'reject' ? h('p', { class: 'small muted' }, 'تعود عمولات الطلب إلى رصيد المسوق المتاح، ويمكنه طلب سحبها لاحقًا.') : null,
        kind === 'pay' ? h('label', { class: 'f' }, h('span', null, 'مرجع التحويل البنكي'), ref) : null,
        kind === 'pay' ? h('label', { class: 'f' }, h('span', null, 'تاريخ التحويل'), date) : null,
        h('label', { class: 'f' }, h('span', null, kind === 'reject' ? 'سبب الرفض' : 'السبب / ملاحظة'), reason),
      ], async () => {
        const body = kind === 'pay'
          ? { reference: ref.value, paid_at: date.value, reason: reason.value || undefined }
          : { reason: reason.value || undefined };
        const x = await api('POST', `/withdrawals/${w.id}/${kind}`, body);
        toast(kind === 'approve' ? 'اعتُمد طلب السحب' : kind === 'reject' ? 'رُفض طلب السحب' : 'سُجّل التحويل');
        route();
        return x;
      }, kind === 'approve' ? 'اعتماد' : kind === 'reject' ? 'رفض الطلب' : 'تسجيل التحويل');
    };
    const drawWithdrawals = (items, err) => {
      clear(wdSlot);
      if (err) {
        wdSlot.appendChild(h('p', { class: 'notice' }, `طلبات السحب غير متاحة حاليًا (${err.message}). يبقى الصرف اليدوي المباشر في الأسفل متاحًا.`));
        return;
      }
      if (!items.length) {
        wdSlot.appendChild(emptyState('wallet', wdFilter ? 'لا طلبات بهذه الحالة' : 'لا طلبات سحب بعد',
          'عندما يطلب مسوق سحب عمولاته المستحقة يظهر طلبه هنا للمراجعة والاعتماد والتحويل، ويظهر أيضاً في صندوق قرارات النظرة العامة.'));
        return;
      }
      wdSlot.appendChild(sortableTable(h('table', { class: 'cards' }, h('thead', null, h('tr', null,
        ['الطلب', 'المسوق', 'المبلغ', 'عمولات', 'بيانات الصرف', 'تاريخ الطلب', 'الحالة', ''].map(t => h('th', null, t)))),
        h('tbody', null, items.map(w => {
          const pd = w.payout_details || w.payout || {};
          const ben = pick(w, ['beneficiary_name']) || pd.beneficiary_name;
          const bank = pick(w, ['bank_name']) || pd.bank_name;
          const last4 = pick(w, ['iban_last4']) || pd.iban_last4;
          const masked = pick(w, ['iban_masked']) || pd.iban_masked || (last4 ? `•••• ${last4}` : null);
          const acts = [];
          if (canReview && ['pending', 'requested'].includes(w.status)) {
            acts.push(h('button', { class: 'btn sm primary', type: 'button', onclick: () => wdDialog(w, 'approve') }, icon('circle-check'), 'اعتماد'));
            acts.push(h('button', { class: 'btn sm danger', type: 'button', onclick: () => wdDialog(w, 'reject') }, icon('x'), 'رفض'));
          }
          if (canPay && ['approved', 'processing'].includes(w.status))
            acts.push(h('button', { class: 'btn sm primary', type: 'button', onclick: () => wdDialog(w, 'pay') }, icon('cash'), 'تسجيل التحويل'));
          const reason = pick(w, ['reason', 'rejection_reason', 'status_reason']);
          const paidAt = pick(w, ['paid_at', 'paid_date']);
          const payRef = pick(w, ['payout_ref', 'payment_reference', 'reference']);
          return h('tr', null,
            h('td', { 'data-label': 'الطلب', class: 'mono' }, pick(w, ['ref', 'code']) || `#${w.id}`),
            h('td', { 'data-label': 'المسوق' }, w.affiliate_id
              ? h('a', { href: `#/affiliates/${w.affiliate_id}` }, pick(w, ['affiliate_name', 'display_name', 'name']) || `#${w.affiliate_id}`)
              : (pick(w, ['affiliate_name', 'display_name', 'name']) || '—'),
              pick(w, ['affiliate_code', 'code']) && w.affiliate_id ? h('div', { class: 'small muted mono' }, pick(w, ['affiliate_code'])) : null),
            h('td', { 'data-label': 'المبلغ' }, money(pick(w, ['amount', 'total', 'total_amount']), w.currency || currency)),
            h('td', { 'data-label': 'عمولات' }, num(pick(w, ['commissions_count', 'commission_count']) ??
              ((w.commission_ids || w.commissions || []).length || '—'))),
            h('td', { 'data-label': 'بيانات الصرف', class: 'small' }, ben || bank || masked
              ? [ben, bank, masked].filter(Boolean).join(' · ') : h('span', { class: 'muted' }, 'غير مسجلة')),
            h('td', { 'data-label': 'تاريخ الطلب', class: 'small' }, fmtDate(pick(w, ['created_at', 'requested_at', 'date']))),
            h('td', { 'data-label': 'الحالة' }, h('span', { class: 'badge ' + w.status }, WD[w.status] || w.status),
              reason ? h('div', { class: 'small muted' }, reason) : null,
              paidAt ? h('div', { class: 'small muted' }, `حُوّل ${String(paidAt).slice(0, 10)}${payRef ? ' · ' + payRef : ''}`) : null),
            h('td', null, acts.length ? h('div', { class: 'row wd-acts' }, acts) : null));
        }))), { label: 'طلبات السحب' }));
    };
    const chips = h('div', { class: 'row wd-chips' },
      [['', 'الكل'], ['pending', 'بانتظار المراجعة'], ['approved', 'معتمدة'], ['paid', 'تم تحويلها'], ['rejected', 'مرفوضة'], ['cancelled', 'ملغاة']]
        .map(([v, l]) => {
          const b = h('button', { type: 'button', class: 'btn sm' + (wdFilter === v ? ' primary' : ''), onclick: async () => {
            wdFilter = v;
            chips.querySelectorAll('.btn').forEach(x => x.classList.remove('btn-primary'));
            b.classList.add('btn-primary');
            clear(wdSlot).appendChild(h('p', { class: 'small muted' }, 'جار التحميل…'));
            const r = await api('GET', '/withdrawals' + (v ? '?status=' + v : ''))
              .catch(e => ({ __err: e, items: [] }));
            drawWithdrawals((r && (r.items || r.withdrawals || r.requests)) || [], r && r.__err);
          } }, l);
          return b;
        }));
    main.append(h('div', { class: 'card raw wd-card' },
      h('div', { class: 'card-header' }, icon('wallet'), h('h3', { class: 'card-title' }, 'طلبات السحب'),
        h('span', { class: 'spacer' }), chips),
      h('div', { class: 'card-body' }, wdSlot)));
    drawWithdrawals(wdItems, wdRes && wdRes.__err);

    // ---- affiliate statements ----
    if (stItems.length) {
      const cell = (s, keys) => { const v = pick(s, keys); return v == null ? '—' : money(v, s.currency || currency); };
      main.append(h('div', { class: 'card raw wd-card' },
        h('div', { class: 'card-header' }, icon('receipt'), h('h3', { class: 'card-title' }, 'كشوف المسوقين'),
          h('span', { class: 'spacer' }), h('span', { class: 'small text-secondary' }, 'الإيرادات والعمولات بحالاتها لكل مسوق')),
        h('table', { class: 'cards' }, h('thead', null, h('tr', null,
          ['المسوق', 'إحالات ناجحة', 'إيرادات منسوبة', 'بانتظار الاعتماد', 'معتمدة', 'متاحة للسحب', 'مدفوعة', 'مرفوضة / معكوسة']
            .map(t => h('th', null, t)))),
          h('tbody', null, stItems.map(s => h('tr', null,
            h('td', { 'data-label': 'المسوق' }, pick(s, ['affiliate_id', 'id'])
              ? h('a', { href: `#/affiliates/${pick(s, ['affiliate_id', 'id'])}` }, pick(s, ['affiliate_name', 'display_name', 'name']) || '—')
              : (pick(s, ['affiliate_name', 'display_name', 'name']) || '—'),
              pick(s, ['affiliate_code', 'code']) ? h('div', { class: 'small muted mono' }, pick(s, ['affiliate_code', 'code'])) : null),
            h('td', { 'data-label': 'إحالات ناجحة' }, num(pick(s, ['successful_referrals', 'referrals_successful', 'successful']) ?? '—')),
            h('td', { 'data-label': 'إيرادات منسوبة' }, cell(s, ['revenue', 'total_revenue', 'attributed_revenue', 'collected'])),
            h('td', { 'data-label': 'بانتظار الاعتماد' }, cell(s, ['pending', 'under_review'])),
            h('td', { 'data-label': 'معتمدة' }, cell(s, ['approved'])),
            h('td', { 'data-label': 'متاحة للسحب' }, h('b', null, cell(s, ['payable', 'available', 'due']))),
            h('td', { 'data-label': 'مدفوعة' }, cell(s, ['paid'])),
            h('td', { 'data-label': 'مرفوضة / معكوسة' }, cell(s, ['rejected', 'reversed']))))))));
    }

    // ---- direct manual payout (no withdrawal request) ----
    if (can('commissions.pay') && (payable.items || []).length) {
      const byAff = {}; payable.items.forEach(c => { (byAff[c.affiliate_id] = byAff[c.affiliate_id] || []).push(c); });
      const manual = h('details', { class: 'card wd-manual', open: !wdItems.length ? true : null },
        h('summary', null, icon('cash'), h('b', null, 'صرف يدوي مباشر'), h('span', { class: 'small muted' }, 'عمولات مستحقة لم تدخل طلب سحب')));
      for (const cs of Object.values(byAff)) {
        const picked = new Set(cs.map(c => c.id));
        const pickCb = (c) => { const cb = h('input', { type: 'checkbox', checked: true }); cb.addEventListener('change', () => { cb.checked ? picked.add(c.id) : picked.delete(c.id); }); return cb; };
        const ref = h('input', { dir: 'ltr', placeholder: 'رقم التحويل البنكي', required: true });
        const date = h('input', { type: 'date', value: new Date().toISOString().slice(0, 10) });
        const slot = h('div');
        manual.appendChild(h('div', { class: 'wd-manual-aff' }, h('h3', null, cs[0].affiliate_name),
          commissionsTable(cs, { pick: pickCb }), slot,
          h('div', { class: 'row' }, ref, date, h('button', { class: 'btn primary', type: 'button',
            onclick: () => act(async () => { const x = await api('POST', '/payouts', { commission_ids: [...picked], reference: ref.value, paid_at: date.value }); route(); return x; }, 'سُجّل الصرف', slot) }, 'تسجيل الصرف'))));
      }
      main.appendChild(manual);
    }
    main.append(h('h2', null, 'عمليات الصرف المسجلة'), h('table', { class: 'cards' },
      h('thead', null, h('tr', null, ['المرجع', 'المسوق', 'المبلغ', 'التحويل', 'التاريخ', 'عمولات', 'بواسطة'].map(t => h('th', null, t)))),
      h('tbody', null, (list.items || []).length ? list.items.map(p => h('tr', null,
        h('td', { 'data-label': 'المرجع', class: 'mono' }, p.ref),
        h('td', { 'data-label': 'المسوق' }, h('a', { href: `#/affiliates/${p.affiliate_id}` }, p.affiliate_name)),
        h('td', { 'data-label': 'المبلغ' }, money(p.amount, p.currency)),
        h('td', { 'data-label': 'التحويل', class: 'mono small' }, p.reference),
        h('td', { 'data-label': 'التاريخ', class: 'small' }, p.paid_at),
        h('td', { 'data-label': 'عمولات' }, p.commissions),
        h('td', { 'data-label': 'بواسطة', class: 'mono small' }, p.recorded_by)))
        : h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا توجد عمليات صرف بعد.')))));
  }
  // audit actions in words (journey test); the raw code stays under it for searching
  const AUD_E = { auth: 'الحساب', user: 'مستخدم', payment: 'دفعة', payout: 'صرف', lead: 'عميل محتمل', request: 'طلب', affiliate: 'مسوق', affiliate_group: 'مجموعة مسوقين', commission: 'عمولة', commission_rule: 'قاعدة عمولة',
    landing_page: 'صفحة هبوط', landing: 'صفحة هبوط', landing_hub: 'واجهة الصفحات', landing_category: 'تصنيف', site: 'صفحة موقع', form: 'نموذج', tracking_link: 'رابط تتبع', settings: 'الإعدادات', api_token: 'مفتاح وصول',
    webhook: 'Webhook', notification_rule: 'قاعدة إشعار', opportunity: 'فرصة', referral: 'إحالة', media: 'وسائط', attribution_policy: 'سياسة الإسناد', customer: 'عميل',
    content_guide: 'تعليمات المحتوى', content_item: 'عنصر محتوى', content_run: 'تشغيل محتوى', content_stream: 'قسم محتوى', content: 'محتوى', withdrawal: 'طلب سحب',
    invoice: 'فاتورة', knowledge_entry: 'عنصر معرفة', email_campaign: 'حملة بريد', campaign: 'حملة', ai_job: 'مهمة ذكاء اصطناعي', db_backup: 'نسخة احتياطية',
    affiliate_contract: 'عقد مسوق', affiliate_terms: 'شروط التسويق بالعمولة', blog_key: 'مفتاح مدونة', landing_guide: 'دليل صفحات الهبوط', media_asset: 'ملف وسائط',
    pricing_service: 'خدمة تسعير', compliance_item: 'سجل امتثال', tender_opportunity: 'فرصة مناقصة', tender_settings: 'تعليمات بحث المناقصات', setting: 'إعداد', site_page: 'صفحة موقع', tracking_parameter: 'معامل تتبع', webhook_endpoint: 'Webhook' };
  const AUD_V = { login: 'تسجيل دخول', logout: 'تسجيل خروج', confirm: 'تأكيد', record: 'تسجيل', convert: 'تحويل لعميل', update: 'تعديل', create: 'إنشاء', status: 'تغيير الحالة', publish: 'نشر', email: 'رسالة للعميل',
    note: 'ملاحظة', save: 'حفظ', delete: 'حذف', approve: 'اعتماد', reverse: 'عكس', adjust: 'تعديل مبلغ', recalculate: 'إعادة احتساب', review: 'مراجعة', fail: 'فشل', archive: 'أرشفة', upsert: 'حفظ', revoke: 'إلغاء',
    secret_reveal: 'كشف مفتاح', secret_reveal_denied: 'محاولة كشف مفتاح مرفوضة', password_change: 'تغيير كلمة المرور', mfa_enable: 'تفعيل التحقق بخطوتين', mfa_disable: 'إيقاف التحقق بخطوتين', unlock: 'فك القفل',
    sessions_end: 'إنهاء الجلسات', code_change: 'تغيير الكود', code_retire: 'إيقاف كود', page_publish: 'نشر الصفحة', page_update: 'تعديل الصفحة', page_import: 'استيراد الصفحة', page_load: 'تحميل مسودة', page_restore: 'استعادة نسخة', duplicate: 'نسخ', rollback: 'استرجاع' };
  function auditLabel(code) { const [e, v] = String(code || '').split('.'); return AUD_V[v] ? `${AUD_V[v]} · ${AUD_E[e] || e}` : code; }
  function auditTable(items) {
    return h('table', null, h('thead', null, h('tr', null, ['الوقت', 'المنفذ', 'القناة', 'الإجراء', 'العنصر'].map(t => h('th', null, t)))),
      h('tbody', null, items.map(a => h('tr', null, h('td', { class: 'small' }, fmtDate(a.at)), h('td', { class: 'mono' }, a.actor_label || '—'), h('td', null, a.channel),
        h('td', null, auditLabel(a.action), h('div', { class: 'mono small muted' }, a.action)), h('td', { class: 'small' }, a.entity_type ? `${AUD_E[a.entity_type] || a.entity_type} #${a.entity_id}` : '—',
          a.after || a.before ? h('details', null, h('summary', null, 'التفاصيل'), h('pre', { class: 'mono' }, JSON.stringify({ before: a.before, after: a.after, meta: a.meta }, null, 2))) : null)))));
  }
  async function viewAudit() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/audit?' + qs);
    const main = shell('سجل التدقيق');
    const type = h('input', { type: 'text', class: 'ltr', placeholder: 'entity_type مثل landing_page', value: qs.get('entity_type') || '' });
    const eid = h('input', { type: 'text', class: 'ltr', placeholder: 'entity_id', value: qs.get('entity_id') || '' });
    main.appendChild(h('form', { class: 'card row', onsubmit: (e) => { e.preventDefault(); location.hash = '#/audit?' + new URLSearchParams(Object.entries({ entity_type: type.value, entity_id: eid.value }).filter(([, v]) => v)); } }, type, eid, h('button', { class: 'btn', type: 'submit' }, 'تصفية')));
    main.appendChild(h('p', { class: 'small muted' }, 'السجل للإضافة فقط ولا يمكن تعديله أو حذفه. يظهر آخر 200 حدث، كل حدث بسطر واحد يفتح على تفاصيله.'));
    // Tool-call cards (6.128) with a channel filter over the loaded events;
    // the entity_type/entity_id server filter above is untouched.
    const slot = h('div'); let channel = '';
    const paintAudit = () => {
      const items = (list.items || []).filter(a => !channel || a.channel === channel);
      clear(slot).append(
        filterChips([['', 'الكل'], ['mcp', 'إجراءات المساعدين'], ['admin', 'اللوحة'], ['system', 'النظام'], ['api', 'API']]
          .map(([v, l]) => ({ label: l, active: channel === v,
            count: v ? (list.items || []).filter(a => a.channel === v).length : (list.items || []).length,
            onClick: () => { channel = v; paintAudit(); } })), 'تصفية سجل التدقيق حسب القناة'),
        items.length ? h('div', { class: 'nx-tools' }, items.map(toolCallCard))
          : emptyState('history', 'لا أحداث بهذه التصفية', 'جرّب قناة أخرى، أو امسح تصفية العنصر في الأعلى.'));
    };
    paintAudit(); main.appendChild(slot);
  }

  // ---------------- M7: analytics, campaigns, customers, integrations ----------------
  const NOTE_AR = { exclusions: 'الزيارات الآلية والطلبات المزعجة والمكررة مستبعدة، وكل عميل محتمل يُحسب مرة واحدة.',
    collected_money: 'المبالغ هي المحصّل فعلا: الدفعات المؤكدة ناقص المسترد، حسب تاريخ الدفع. لا تُخلط بقيمة عقود.',
    attribution_models: 'تقارير الصفحة والمصدر تنسب العميل المحتمل لمكان تحويله. تقارير المسوقين تعتمد الإحالة المقفلة (أول لمسة صحيحة خلال 90 يوما).',
    product_payments_only: 'فلتر المنتج يطبَّق على المدفوعات فقط، لأن الزيارات والعملاء المحتملين غير مرتبطين بمنتج.' };
  const pctTxt = (v) => (v == null ? '—' : `${v}%`);
  const BY = { page: 'صفحة الهبوط', source: 'المصدر', device: 'الجهاز', affiliate: 'المسوق', campaign: 'الحملة', day: 'اليوم' };
  const DEV = { mobile: 'جوال', desktop: 'كمبيوتر', tablet: 'جهاز لوحي' };
  function filtersForm(qs, base, extra = []) {
    const from = h('input', { type: 'date', value: qs.get('from') || '' }); const to = h('input', { type: 'date', value: qs.get('to') || '' });
    return h('form', { class: 'card row', onsubmit: (e) => { e.preventDefault();
      const p = new URLSearchParams(qs); for (const [k, el] of [['from', from], ['to', to], ...extra]) { if (el.value) p.set(k, el.value); else p.delete(k); }
      location.hash = base + '?' + p; } },
    h('label', { class: 'f' }, h('span', null, 'من'), from), h('label', { class: 'f' }, h('span', null, 'إلى'), to),
    extra.map(([k, el, label]) => h('label', { class: 'f' }, h('span', null, label), el)), h('button', { class: 'btn', type: 'submit' }, 'تطبيق'));
  }
  function funnelBlock(f) {
    const stat = (k, v, sub) => h('div', { class: 'card' }, h('div', { class: 'muted small' }, k), h('div', { class: 'stat' }, v), sub ? h('div', { class: 'small muted' }, sub) : null);
    const m = f.money.find(x => x.currency === 'SAR') || f.money[0];
    const steps = [['زوار فريدون', f.traffic.unique_visitors], ['نقرات الأزرار', f.traffic.cta_clicks], ['بدء تعبئة نموذج', f.traffic.form_starts], ['عملاء محتملون', f.leads.leads],
      ['مؤهلون', f.leads.qualified], ['عملاء', f.leads.customers], ['دفعات مؤكدة', m ? m.payments : 0]];
    const top = Math.max(1, ...steps.map(s => s[1]));
    return h('div', null,
      h('div', { class: 'grid' }, stat('الزيارات', f.traffic.visits, `${f.traffic.unique_visitors} زائر فريد`), stat('عملاء محتملون', f.leads.leads, `نموذج ${f.leads.form_leads} · واتساب ${f.leads.whatsapp_leads}`),
        stat('تحويل الزائر لعميل محتمل', pctTxt(f.rates.visitor_to_lead)), stat('عملاء', f.leads.customers, `إحالات ناجحة ${f.leads.successful_referrals}`),
        stat('المحصّل', m ? money(m.collected, m.currency) : '—', m ? ['الصافي المؤهل ', money(m.net_collected, m.currency)] : 'لا دفعات مؤكدة في الفترة'),
        f.commissions ? stat('العمولات', f.commissions.length ? f.commissions.map((c, i) => [i ? ' · ' : null, money(c.due, c.currency)]) : '—', f.commissions.length ? ['مدفوعة ', f.commissions.map((c, i) => [i ? ' · ' : null, money(c.paid, c.currency)])] : null) : null,
        f.roi ? stat('العائد على الحملة', pctTxt(f.roi.roi_percent), ['التكلفة ', money(f.roi.cost, f.roi.currency)]) : null),
      h('div', { class: 'card' }, h('h2', null, 'مؤشرات التحويل'), h('p', { class: 'small muted' }, 'الخطوات بوحدات مختلفة (زوار، نقرات، أشخاص، دفعات) فلا تُقرأ كقمع متسلسل واحد.'), h('table', { class: 'funnel' }, h('tbody', null, steps.map(([k, v]) => h('tr', null, h('th', null, k),
        h('td', { class: 'barcell' }, h('progress', { class: 'bar', value: v, max: top, 'aria-label': k })), h('td', { class: 'num' }, v))))),
        h('div', { class: 'grid small' }, [['نقر الأزرار من المشاهدات', pctTxt(f.rates.cta_click_rate)], ['ترك النموذج بعد البدء', pctTxt(f.rates.form_abandonment)], ['عميل محتمل ← مؤهل', pctTxt(f.rates.lead_to_qualified)],
          ['عميل محتمل ← عميل', pctTxt(f.rates.lead_to_customer)], ['الإيراد لكل زائر', (f.rates.revenue_per_visitor ? money(f.rates.revenue_per_visitor) : '—')], ['الإيراد لكل عميل محتمل', (f.rates.revenue_per_lead ? money(f.rates.revenue_per_lead) : '—')],
          ['تكلفة اكتساب العميل عبر المسوقين', (f.rates.affiliate_acquisition_cost ? money(f.rates.affiliate_acquisition_cost) : '—')]].map(([k, v]) => h('div', null, h('span', { class: 'muted' }, k + ': '), v)))),
      h('ul', { class: 'small muted' }, (f.note_codes || []).map(c => h('li', null, NOTE_AR[c]))));
  }
  function breakdownTable(b) {
    const hasCom = b.items.some(i => i.commissions !== undefined); const hasCost = b.by === 'campaign'; const hasCollected = b.items.some(i => i.collected != null);
    const lbl = (i) => b.by === 'page' && !i.key ? h('span', { class: 'muted' }, 'صفحات الموقع والمدونة (خارج /landing)') : b.by === 'device' ? (DEV[i.label] || i.label) : b.by === 'page' && i.key ? h('a', { href: `#/pages/${i.key}` }, i.label) : b.by === 'affiliate' && i.key ? h('a', { href: `#/affiliates/${i.key}` }, i.label)
      : b.by === 'campaign' && i.key ? h('a', { href: `#/campaigns/${i.key}` }, i.label) : i.label === 'direct' ? 'مباشر' : i.label;
    return h('table', null, h('thead', null, h('tr', null, [BY[b.by], 'زيارات', 'زوار', 'عملاء محتملون', 'تحويل', 'عملاء', ...(hasCollected ? ['المحصّل'] : []), ...(hasCom ? ['العمولات'] : []), ...(hasCost ? ['التكلفة'] : [])].map(t => h('th', null, t)))),
      h('tbody', null, b.items.length ? b.items.map(i => h('tr', null, h('td', null, lbl(i)), h('td', null, i.visits), h('td', null, i.unique_visitors), h('td', null, i.leads), h('td', null, pctTxt(i.visitor_to_lead)),
        h('td', null, i.customers), hasCollected ? h('td', null, i.collected == null ? '—' : money(i.collected)) : null, hasCom ? h('td', null, i.commissions == null ? '—' : money(i.commissions)) : null, hasCost ? h('td', null, i.cost == null ? '—' : money(i.cost)) : null))
        : h('tr', null, h('td', { colspan: 9, class: 'muted' }, 'لا توجد بيانات في هذه الفترة.'))));
  }
  // ---------------- Analytics 360 (owner 6.58) ----------------
  // One request (/analytics/overview) feeds every tab; a click on any page, source, campaign, device or
  // country adds it as a filter (drill-down). Filters, period and tab live in the URL hash, so a view can be shared.
  const CH = { direct: ['مباشر', 'arrow-up-right'], organic: ['بحث طبيعي', 'search'], ai: ['مساعدات الذكاء الاصطناعي', 'sparkles'], social: ['تواصل اجتماعي', 'messages'],
    email: ['بريد إلكتروني', 'mail'], paid: ['إعلانات مدفوعة', 'speakerphone'], campaign: ['حملات UTM أخرى', 'target'], affiliate: ['المسوقون', 'users-group'], referral: ['مواقع محيلة', 'link'] };
  const KINDS = { site: 'صفحات الموقع', landing: 'صفحات الهبوط', affiliate: 'صفحة المسوقين', blog: 'المدونة' };
  const FIL_AR = { source: 'المصدر', medium: 'الوسيط', campaign: 'الحملة', content: 'المحتوى', term: 'الكلمة', channel: 'القناة', path: 'صفحة تمت زيارتها', entry: 'صفحة الدخول',
    device: 'الجهاز', country: 'الدولة', kind: 'نوع الصفحة', lang: 'اللغة', visitor: 'زائر' };
  const AN_TABS = [['overview', 'نظرة شاملة', 'layout-dashboard'], ['pages', 'الصفحات', 'file-text'], ['sources', 'المصادر والحملات', 'target'], ['visits', 'الزيارات لحظة بلحظة', 'route'],
    ['audience', 'الجمهور والأجهزة', 'users'], ['conversion', 'القمع والتحويل', 'filter']];
  const AN_KEYS = ['from', 'to', 'compare', 'source', 'medium', 'campaign', 'content', 'term', 'channel', 'path', 'entry', 'device', 'country', 'kind', 'lang', 'visitor'];
  const regionAr = (() => { try { return new Intl.DisplayNames(['ar'], { type: 'region' }); } catch (_) { return null; } })();
  const countryName = (c) => (!c || c === '(none)' ? 'غير معروفة' : (regionAr && regionAr.of(c)) || c);
  const flag = (c) => (c && /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map(x => 0x1F1A5 + x.charCodeAt(0))) + ' ' : '');
  const fmtDur = (s) => { if (s == null || !(s > 0)) return '—'; s = Math.round(s); if (s < 60) return `${s} ث`; const m = Math.floor(s / 60); if (m < 60) return `${m} د ${s % 60 ? (s % 60) + ' ث' : ''}`.trim(); return `${Math.floor(m / 60)} س ${m % 60} د`; };
  const noneTxt = (v) => (v == null || v === '(none)' || v === '' ? '—' : v);
  const srcTxt = (s) => (s === 'direct' ? 'مباشر' : s);
  const anHash = (qs, patch) => { const p = new URLSearchParams(qs); for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') p.delete(k); else p.set(k, v); } return '#/analytics?' + p; };
  // a value that drills down: click = filter by it
  const drill = (qs, key, value, text, cls) => h('a', { class: 'drill' + (cls ? ' ' + cls : ''), href: anHash(qs, { [key]: value }), title: `تصفية حسب ${FIL_AR[key] || key}` }, text);
  function trendPill(now, prev, invert) {
    if (prev == null || (now == null)) return null;
    if (!prev && !now) return null;
    const p = prev ? Math.round(((now - prev) / prev) * 100) : null;
    const good = invert ? now <= prev : now >= prev;
    return h('span', { class: 'kpi-trend ' + (good ? 'up' : 'down'), title: `الفترة السابقة: ${typeof prev === 'number' ? num(prev) : prev}` }, icon(now >= prev ? 'trending-up' : 'trending-down'), p == null ? 'جديد' : `${p > 0 ? '+' : ''}${p}%`);
  }
  function anKpi({ title, ic, value, now, prev, invert, rows, foot }) {
    const card = kpi({ title, ic, value, rows, foot });
    const tr = trendPill(now, prev, invert); if (tr) card.querySelector('.kpi-top').appendChild(tr);
    return card;
  }
  // Horizontal bar list: label (drillable), value, share of the top value. One hue (magnitude).
  const shareTxt = (v, sum) => { const x = sum ? v / sum * 100 : 0; return x > 0 && x < 1 ? '<1%' : (x < 10 ? x.toFixed(1) : String(Math.round(x))) + '%'; };
  function barList(items, { max, value = (i) => i.visits, label, sub, total } = {}) {
    const top = max || Math.max(1, ...items.map(value));
    const sum = total || items.reduce((a, i) => a + value(i), 0);
    if (!items.length) return h('div', { class: 'empty an-empty' }, icon('database'), h('span', null, 'لا توجد بيانات في هذه الفترة'));
    return h('ul', { class: 'an-bars' }, items.map(i => h('li', null,
      h('div', { class: 'an-bar-t' }, h('span', { class: 'an-bar-l' }, label(i), sub ? h('small', null, sub(i)) : null), h('b', null, num(value(i)), sum ? h('small', null, ` ${shareTxt(value(i), sum)}`) : null)),
      h('progress', { class: 'an-bar', value: value(i), max: top, 'aria-label': String(value(i)) }))));
  }
  const card = (title, ic, body, extra) => h('div', { class: 'card raw an-card' }, h('div', { class: 'card-header' }, ic ? h('span', { class: 'an-ic' }, icon(ic)) : null, h('h3', { class: 'card-title' }, title), h('span', { class: 'spacer' }), extra || null), h('div', { class: 'card-body' }, body));
  // Line chart of one measure per day; the previous period (same length) is drawn dashed on the same axis.
  function lineChart(series, key, label, withPrev) {
    const W = 760, H = 210, padT = 16, padB = 26, padX = 8, n = series.length;
    const vals = series.map(d => d[key]); const prev = withPrev ? series.map(d => d.prev_visits) : [];
    const max = Math.max(1, ...vals, ...prev.filter(v => v != null));
    const x = (i) => n === 1 ? W / 2 : W - padX - i * ((W - 2 * padX) / (n - 1));   // RTL: newest on the left
    const y = (v) => padT + (H - padT - padB) * (1 - v / max);
    const mk = (t, a) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart an-line', role: 'img', 'aria-label': label });
    [0, 0.5, 1].forEach(f => { svg.appendChild(mk('line', { x1: 0, x2: W, y1: y(max * f), y2: y(max * f), class: 'grid-l' }));
      const t = mk('text', { x: W - 2, y: y(max * f) - 4, class: 'ax', 'text-anchor': 'start' }); t.textContent = num(Math.round(max * f)); svg.appendChild(t); });
    const path = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v || 0).toFixed(1)}`).join(' ');
    if (withPrev && prev.some(v => v != null)) svg.appendChild(mk('path', { d: path(prev), class: 'ln prev' }));
    svg.appendChild(mk('path', { d: `${path(vals)} L${x(n - 1).toFixed(1)},${H - padB} L${x(0).toFixed(1)},${H - padB} Z`, class: 'area' }));
    svg.appendChild(mk('path', { d: path(vals), class: 'ln' }));
    const step = Math.ceil(n / 8);
    series.forEach((d, i) => {
      const g = mk('g', { class: 'pt-g' });
      const bw = n === 1 ? W : (W - 2 * padX) / (n - 1);
      g.appendChild(mk('rect', { x: x(i) - bw / 2, y: 0, width: bw, height: H - padB, class: 'hit' }));
      g.appendChild(mk('line', { x1: x(i), x2: x(i), y1: padT, y2: H - padB, class: 'xh' }));
      g.appendChild(mk('circle', { cx: x(i), cy: y(d[key] || 0), r: 4.5, class: 'dot' }));
      const t = mk('title', {}); t.textContent = `${d.day}: ${num(d[key])} ${label}${withPrev && d.prev_visits != null ? ` · الفترة السابقة (${d.prev_day}): ${num(d.prev_visits)}` : ''}`; g.appendChild(t);
      if (i % step === 0) { const tx = mk('text', { x: x(i), y: H - 8, class: 'ax' }); tx.textContent = d.day.slice(8) + '/' + d.day.slice(5, 7); g.appendChild(tx); }
      svg.appendChild(g);
    });
    return svg;
  }
  // Day × hour heatmap (Riyadh time), one hue: darker = more visits.
  function heatmap(cells) {
    const DAYS = ['الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
    const m = new Map(cells.map(c => [`${c.dow}-${c.hour}`, c.visits])); const max = Math.max(1, ...cells.map(c => c.visits));
    const cw = 26, ch = 22, lx = 62, W = lx + 24 * cw, H = 7 * ch + 22;
    const mk = (t, a) => { const e = document.createElementNS(SVGNS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart an-heat', role: 'img', 'aria-label': 'الزيارات حسب اليوم والساعة' });
    DAYS.forEach((d, r) => { const t = mk('text', { x: W - 4, y: r * ch + 15, class: 'ax', 'text-anchor': 'start' }); t.textContent = d; svg.appendChild(t);
      for (let hr = 0; hr < 24; hr++) { const v = m.get(`${r + 1}-${hr}`) || 0;
        const rc = mk('rect', { x: W - lx - (hr + 1) * cw + 2, y: r * ch + 2, width: cw - 3, height: ch - 3, rx: 4, class: 'cell' + (v ? '' : ' zero'), 'fill-opacity': v ? (0.15 + 0.85 * v / max).toFixed(2) : 1 });
        const t2 = mk('title', {}); t2.textContent = `${d} ${String(hr).padStart(2, '0')}:00 · ${num(v)} زيارة`; rc.appendChild(t2); svg.appendChild(rc); } });
    for (let hr = 0; hr < 24; hr += 3) { const t = mk('text', { x: W - lx - hr * cw - cw / 2, y: H - 4, class: 'ax' }); t.textContent = String(hr).padStart(2, '0'); svg.appendChild(t); }
    return svg;
  }
  function csvButton(name, head, rows) {
    return h('button', { class: 'btn sm', type: 'button', title: 'تنزيل CSV', onclick: () => {
      const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const blob = new Blob(['﻿' + [head, ...rows].map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `nx-${name}.csv` }); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    } }, icon('download'), 'CSV');
  }
  const pageCell = (qs, p, label) => h('div', { class: 'an-page' }, drill(qs, 'path', p, label || p, 'an-page-l'),
    h('span', { class: 'an-path' }, label && label !== p ? h('bdi', null, p) : null, h('a', { href: p, target: '_blank', rel: 'noopener', title: 'فتح الصفحة', class: 'an-open' }, icon('external-link'))));
  const kindBadge = (k) => h('span', { class: 'badge an-kind ' + k }, KINDS[k] || k);
  const chBadge = (k) => h('span', { class: 'an-ch ' + k }, icon((CH[k] || [])[1] || 'point'), (CH[k] || [k])[0]);

  function anToolbar(qs, d) {
    const presets = [['today', 'اليوم', 0], ['7', '7 أيام', 6], ['30', '30 يوماً', 29], ['90', '90 يوماً', 89], ['365', '12 شهراً', 364]];
    const riyadhToday = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
    const minus = (n) => new Date(Date.parse(riyadhToday) - n * 864e5).toISOString().slice(0, 10);
    const on = (n) => d.range.to === riyadhToday && d.range.from === minus(n);
    const from = h('input', { type: 'date', value: d.range.from, 'aria-label': 'من' }); const to = h('input', { type: 'date', value: d.range.to, 'aria-label': 'إلى' });
    const cmp = h('input', { type: 'checkbox', checked: qs.get('compare') !== 'none', onchange: () => { location.hash = anHash(qs, { compare: cmp.checked ? '' : 'none' }); } });
    const sel = (key, opts, all) => { const s = h('select', { 'aria-label': FIL_AR[key], onchange: () => { location.hash = anHash(qs, { [key]: s.value }); } },
      h('option', { value: '' }, all), opts.map(([v, l]) => h('option', { value: v, selected: qs.get(key) === v }, l))); return s; };
    return h('div', { class: 'an-toolbar card raw' },
      h('div', { class: 'an-presets', role: 'group', 'aria-label': 'الفترة' }, presets.map(([k, l, n]) => h('a', { class: 'chip' + (on(n) ? ' on' : ''), href: anHash(qs, { from: minus(n), to: riyadhToday }) }, l))),
      h('form', { class: 'an-range', onsubmit: (e) => { e.preventDefault(); location.hash = anHash(qs, { from: from.value, to: to.value }); } },
        icon('calendar'), from, h('span', { class: 'text-secondary' }, '←'), to, h('button', { class: 'btn sm', type: 'submit' }, 'تطبيق')),
      h('label', { class: 'an-cmp' }, cmp, h('span', null, 'مقارنة بالفترة السابقة')),
      h('div', { class: 'an-sels' }, sel('channel', Object.entries(CH).map(([k, [l]]) => [k, l]), 'كل القنوات'), sel('kind', Object.entries(KINDS), 'كل الصفحات'),
        sel('device', Object.entries(DEV), 'كل الأجهزة'), sel('lang', [['ar', 'العربية'], ['en', 'English']], 'كل اللغات')));
  }
  function anChips(qs, d) {
    const act = Object.entries(d.filters || {});
    if (!act.length) return null;
    const show = (k, v) => k === 'channel' ? (CH[v] || [v])[0] : k === 'kind' ? KINDS[v] || v : k === 'device' ? DEV[v] || v : k === 'country' ? countryName(v) : k === 'lang' ? T.lang[v] || v : k === 'visitor' ? v.slice(0, 8) : v === '(none)' ? '—' : srcTxt(v);
    return h('div', { class: 'an-chips' }, icon('filter'), act.map(([k, v]) => h('a', { class: 'an-chip', href: anHash(qs, { [k]: '' }), title: 'إزالة الفلتر' }, h('small', null, FIL_AR[k] || k), h('bdi', null, show(k, v)), icon('x'))),
      h('a', { class: 'btn sm', href: anHash(new URLSearchParams([...qs].filter(([k]) => ['from', 'to', 'compare', 'tab'].includes(k))), {}) }, 'مسح الكل'));
  }
  function anKpis(d) {
    const k = d.kpis; const p = d.previous || {};
    const has = !!d.previous;
    const mob = (d.devices.find(x => x.key === 'mobile') || {}).visits || 0;
    return h('div', { class: 'kpi-grid an-kpis' },
      anKpi({ title: 'الزيارات', ic: 'chart-bar', value: num(k.visits), now: k.visits, prev: has ? p.visits : null,
        rows: [['زوار فريدون', num(k.visitors)], ['أول ظهور لهم في الفترة', num(k.new_visitors)], ['معروفون من قبلها', num(k.returning_visitors)], ['من الجوال', k.visits ? `${Math.round(mob / k.visits * 100)}%` : '—']] }),
      anKpi({ title: 'مشاهدات الصفحات', ic: 'eye', value: num(k.page_views), now: k.page_views, prev: has ? p.page_views : null,
        rows: [['صفحات لكل زيارة', k.pages_per_visit == null ? '—' : String(k.pages_per_visit)], ['متوسط مدة الجلسة المقاسة', fmtDur(k.avg_duration_seconds)],
          ['معدل الارتداد', pctTxt(k.bounce_rate), k.bounce_rate > 70 ? 'warn' : '']] }),
      anKpi({ title: 'التفاعل', ic: 'hand-click', value: num(k.cta_clicks + k.whatsapp_clicks + k.form_starts + k.form_submits), foot: 'نقرات وأفعال داخل الصفحات',
        now: k.cta_clicks + k.whatsapp_clicks + k.form_starts + k.form_submits, prev: has ? p.cta_clicks + p.whatsapp_clicks + p.form_starts + p.form_submits : null,
        rows: [['نقرات الأزرار', num(k.cta_clicks)], ['نقرات واتساب', num(k.whatsapp_clicks)], ['بدء تعبئة نموذج', num(k.form_starts)], ['إرسال نموذج', num(k.form_submits), k.form_submits ? 'good' : '']] }),
      anKpi({ title: 'العملاء المحتملون', ic: 'user-search', value: num(k.leads), now: k.leads, prev: has ? p.leads : null,
        rows: [['زائر ← عميل محتمل', pctTxt(k.visitor_to_lead), k.visitor_to_lead ? 'good' : ''], ['من النماذج', num(k.form_leads)], ['من واتساب', num(k.whatsapp_leads)], ['عبر المسوقين (قد يتداخل)', num(k.affiliate_leads)], ['منهم مؤهلون', num(k.qualified)]] }),
      anKpi({ title: 'العملاء والمحصّل', ic: 'wallet', value: moneyEl(k.collected, k.currency || 'SAR'), foot: 'المحصّل فعلاً في الفترة', now: Number(k.collected) || 0, prev: has ? Number(p.collected) || 0 : null,
        rows: [['تحوّلوا لعملاء', num(k.customers), k.customers ? 'good' : ''], ['دفعات/طلبات مدفوعة', num(k.payments)], ['عميل محتمل ← عميل', pctTxt(k.lead_to_customer)]] }));
  }
  function anTrend(d) {
    const metrics = [['visits', 'الزيارات', 'زيارة'], ['visitors', 'الزوار', 'زائر'], ['page_views', 'المشاهدات', 'مشاهدة'], ['leads', 'العملاء المحتملون', 'عميل محتمل']];
    const box = h('div', { class: 'an-chart-box' }); let cur = 'visits';
    const legend = h('div', { class: 'an-legend' });
    const draw = () => { clear(box); const m = metrics.find(x => x[0] === cur); const withPrev = cur === 'visits' && !!d.compare_range;
      box.appendChild(lineChart(d.series, cur, m[2], withPrev));
      add(clear(legend), [h('span', { class: 'lg cur' }, `${d.range.from} ← ${d.range.to}`), withPrev ? h('span', { class: 'lg prev' }, `الفترة السابقة ${d.compare_range.from} ← ${d.compare_range.to}`) : (d.compare_range ? h('span', { class: 'lg prev' }, 'المقارنة بالفترة السابقة متاحة لقياس الزيارات') : null)]);
      seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === cur)); };
    const seg = h('div', { class: 'an-seg', role: 'group' }, metrics.map(([k, l]) => h('button', { type: 'button', 'data-k': k, onclick: () => { cur = k; draw(); } }, l)));
    draw();
    return card('الاتجاه اليومي', 'trending-up', [legend, box], seg);
  }
  function anChannels(qs, d, limit) {
    const total = d.channels.reduce((a, c) => a + c.visits, 0);
    return card('القنوات', 'arrows-split-2', barList(d.channels.slice(0, limit || 20), { total, label: (c) => drill(qs, 'channel', c.key, chBadge(c.key)),
      sub: (c) => `${num(c.visitors)} زائر · ${num(c.leads)} عميل محتمل` }));
  }
  function anTopPages(qs, d, limit) {
    return card('أكثر الصفحات زيارة', 'file-text', barList(d.pages.slice(0, limit), { value: (p) => p.views, total: d.kpis.page_views || undefined, label: (p) => pageCell(qs, p.path, p.label),
      sub: (p) => `${num(p.visitors)} زائر · دخول ${num(p.entries)}${p.leads ? ` · ${num(p.leads)} عميل محتمل` : ''}` }), h('a', { class: 'btn sm', href: anHash(qs, { tab: 'pages' }) }, 'كل الصفحات', icon('chevron-left')));
  }
  function anTopSources(qs, d, limit) {
    const by = new Map(); for (const s of d.sources) { const k = s.source; const o = by.get(k) || { source: k, visits: 0, visitors: 0, leads: 0, combos: 0 }; o.visits += s.visits; o.visitors += s.visitors; o.leads += s.leads; o.combos++; by.set(k, o); }
    const items = [...by.values()].sort((a, b) => b.visits - a.visits).slice(0, limit);
    return card('أهم المصادر', 'target', barList(items, { total: d.kpis.visits || undefined, label: (s) => drill(qs, 'source', s.source, h('bdi', null, srcTxt(s.source))),
      sub: (s) => `${num(s.leads)} عميل محتمل${s.combos > 1 ? ` · ${s.combos} صيغ تتبع` : ''}` }), h('a', { class: 'btn sm', href: anHash(qs, { tab: 'sources' }) }, 'التفاصيل', icon('chevron-left')));
  }
  // One visit card everywhere a visit is shown (owner 6.182): overview
  // «آخر الزيارات», the live visits tab and its load-more all render this
  // card, so the highlighted «رحلة الزائر» button (same shape and place as
  // Orbit: card side column, start-aligned on mobile) opens the same
  // journey dialog from every visit that carries a visitor id.
  function anVisitCard(qs, v) {
    const u = v.utm || {};
    const tags = [u.medium && ['medium', u.medium], u.campaign && ['campaign', u.campaign], u.content && ['content', u.content], u.term && ['term', u.term]].filter(Boolean);
    const actions = Object.entries(v.actions || {}).filter(([k]) => ['cta_click', 'whatsapp_click', 'form_start', 'form_submit', 'short_link_click', 'outbound_click', 'scroll_depth'].includes(k));
    const ACT = { cta_click: 'نقرة زر', whatsapp_click: 'واتساب', form_start: 'بدء نموذج', form_submit: 'إرسال نموذج', short_link_click: 'رابط مختصر', outbound_click: 'خروج لرابط', scroll_depth: 'تمرير' };
    return h('li', { class: 'an-visit' },
      h('div', { class: 'an-v-time' }, h('b', null, ago(v.started_at)), h('small', null, fmtDate(v.started_at))),
      h('div', { class: 'an-v-main' },
        h('div', { class: 'an-v-src' }, chBadge(v.channel), drill(qs, 'source', v.source, h('bdi', { class: 'an-v-s' }, srcTxt(v.source))),
          tags.map(([k, val]) => drill(qs, k, val, h('span', { class: 'an-tag' }, h('small', null, FIL_AR[k]), h('bdi', null, val)))),
          v.affiliate_code ? h('span', { class: 'an-tag aff' }, h('small', null, 'كود مسوق'), h('bdi', null, v.affiliate_code)) : null,
          v.link_code ? h('span', { class: 'an-tag' }, h('small', null, 'رابط تتبع'), h('bdi', null, '/go/' + v.link_code)) : null),
        h('ol', { class: 'an-trail' }, (() => { const folded = []; for (const pg of v.pages) { const last = folded[folded.length - 1]; if (last && last.path === pg.path) last.n++; else folded.push({ ...pg, n: 1 }); }
          return [...folded.slice(0, 12).map((p, i) => h('li', { class: i === 0 ? 'entry' : '' }, drill(qs, 'path', p.path, h('span', null, (p.label || p.path) + (p.n > 1 ? ` ×${p.n}` : ''))), p.label && p.label !== p.path ? h('small', null, h('bdi', null, p.path)) : null)),
            folded.length > 12 ? h('li', { class: 'more' }, `+${folded.length - 12}`) : null]; })()),
        h('div', { class: 'an-v-meta' },
          h('span', null, icon('clock'), fmtDur(v.duration_seconds)), h('span', null, icon('file-text'), `${num(v.page_count)} مشاهدة`),
          h('span', null, icon(v.device === 'mobile' ? 'device-mobile' : v.device === 'tablet' ? 'device-tablet' : 'device-desktop'), `${DEV[v.device] || v.device} · ${v.browser === 'Other' ? 'متصفح آخر' : v.browser} · ${v.os === 'Other' ? 'نظام آخر' : v.os}`),
          v.country ? h('span', null, flag(v.country), countryName(v.country), v.city ? ` · ${v.city}` : '') : null,
          h('span', { class: v.returning ? 'ret' : 'new' }, v.returning ? 'زائر عائد' : 'زائر جديد'),
          actions.map(([k, n]) => h('span', { class: 'act' }, icon('hand-click'), `${ACT[k]} ×${n}`)),
          (v.leads || []).map(l => l.id ? h('a', { class: 'lead', href: `#/leads/${l.id}` }, icon('user-check'), `عميل محتمل #${l.id}`) : h('span', { class: 'lead' }, icon('user-check'), 'أصبح عميلاً محتملاً')))),
      v.visitor_id ? h('button', { class: 'btn sm an-v-btn', type: 'button', onclick: () => journeyDialog(v.visitor_id) }, icon('route-2'), 'رحلة الزائر') : null);
  }
  async function journeyDialog(id) {
    const body = h('div', { class: 'an-journey' }, h('p', { class: 'muted' }, 'جار التحميل…'));
    const dlg = dialog('رحلة الزائر', body, async () => true, 'إغلاق');
    dlg.classList.add('wide'); const cancel = dlg.querySelector('.dlg-foot .btn:not(.btn-primary)'); if (cancel) cancel.remove();
    const EV = { cta_click: 'نقر زر', scroll_depth: 'تمرير', form_start: 'بدأ نموذج', form_submit: 'أرسل نموذج', whatsapp_click: 'نقر واتساب', short_link_click: 'فتح رابط مختصر', outbound_click: 'خرج لرابط' };
    const dur = (s) => (s == null ? '—' : fmtDur(s));
    const tm = (at) => new Date(at).toLocaleTimeString('ar-SA-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
    const sessionCard = (v) => h('li', null,
      h('div', { class: 'an-j-v' }, h('b', null, fmtDate(v.started_at)), chBadge(v.channel),
        h('bdi', { class: 'mono small' }, [srcTxt(v.source), v.utm.medium, v.utm.campaign, v.utm.content].filter(Boolean).join(' / ')),
        h('span', { class: 'small muted' }, `${dur(v.duration_seconds)} · ${num(v.page_count)} مشاهدة · ${DEV[v.device] || v.device}${v.country ? ' · ' + flag(v.country) + countryName(v.country) : ''}${v.city ? ' · ' + v.city : ''}`)),
      h('ol', { class: 'an-j-pages' }, v.pages.map(p => h('li', null,
        h('span', { class: 'tm' }, tm(p.at)),
        h('b', null, p.label || p.path), ' ',
        h('bdi', { class: 'mono small' }, p.path),
        p.count > 1 ? h('span', { class: 'an-tag' }, `×${num(p.count)}`) : null))),
      v.events.length ? h('ul', { class: 'an-j-ev' }, v.events.map(e => h('li', { class: e.type },
        h('span', { class: 'tm' }, tm(e.at)), h('span', null, EV[e.type] || e.type),
        e.path ? h('bdi', { class: 'mono small' }, ' ' + e.path) : null,
        e.detail ? h('span', { class: 'small muted' }, ' · ' + e.detail) : null))) : null);
    try {
      const j = await api('GET', `/analytics/visitors/${id}`);
      const c = j.counters; const s = j.summary;
      const info = (k, v) => (v ? h('div', { class: 'an-j-info' }, h('small', null, k), h('b', null, v)) : null);
      const list = h('ol', { class: 'an-j-visits' }, j.visits.map(sessionCard));
      let offset = j.visits.length;
      const more = h('button', { class: 'btn', type: 'button', onclick: async () => {
        more.disabled = true;
        try {
          const r = await api('GET', `/analytics/visitors/${id}?limit=20&offset=${offset}`);
          r.visits.forEach(v => list.appendChild(sessionCard(v)));
          offset += r.visits.length; more.hidden = !r.pagination.has_more;
        } catch (e) { body.appendChild(errBox(e)); }
        more.disabled = false;
      } }, icon('refresh'), 'عرض جلسات أقدم');
      more.hidden = !j.pagination.has_more;
      add(clear(body), [
        h('div', { class: 'an-j-summary' },
          h('div', { class: 'an-j-total' },
            h('small', null, 'إجمالي الزيارات'),
            h('b', { class: 'an-j-total-n' }, num(c.total)),
            h('div', { class: 'an-j-break' },
              h('span', null, 'اليوم ', h('b', null, num(c.today))),
              h('span', null, 'آخر 7 أيام ', h('b', null, num(c.last_7_days))),
              h('span', null, 'آخر 30 يومًا ', h('b', null, num(c.last_30_days))),
              h('span', null, 'آخر 90 يومًا ', h('b', null, num(c.last_90_days))))),
          h('div', { class: 'an-j-infos' },
            info('المصدر الأخير', [srcTxt(s.source), s.campaign].filter(Boolean).join(' / ')),
            info('القناة', (CH[s.channel] || [s.channel])[0]),
            info('الجهاز', [DEV[s.device] || s.device, s.browser, s.os].filter(Boolean).join(' · ')),
            info('الموقع', s.country ? flag(s.country) + countryName(s.country) + (s.city ? ' · ' + s.city : '') : null),
            info('اللغة', s.language === 'ar' ? 'العربية' : s.language === 'en' ? 'English' : null),
            info('مشاهدات الصفحات', num(c.page_views)),
            info('أيام نشطة', num(c.active_days)),
            info('أول ظهور', fmtDate(j.visitor.first_seen_at)),
            info('آخر ظهور', fmtDate(j.visitor.last_seen_at)),
            info('المعرّف', j.visitor.id.slice(0, 8)),
            info('النوع', s.returning ? 'زائر عائد' : 'زائر جديد'))),
        j.leads.length ? h('div', { class: 'msg ok' }, 'تحوّل إلى عميل محتمل: ', j.leads.map((l, i) => [i ? '، ' : null, h('a', { href: `#/leads/${l.id}`, onclick: () => dlg.close() }, `#${l.id}`), ` (${T.status[l.status] || l.status})`]),
          s.customer_id ? [' · ', h('a', { href: `#/customers/${s.customer_id}`, onclick: () => dlg.close() }, `عميل #${s.customer_id}`)] : null) : null,
        h('h4', { class: 'an-j-h' }, 'الجلسات من الأحدث'),
        list,
        h('div', { class: 'an-more' }, more)]);
    } catch (e) { clear(body).appendChild(errBox(e)); }
  }
  async function visitsFeed(qs, d, first) {
    const list = h('ol', { class: 'an-visits' }, first.map(v => anVisitCard(qs, v)));
    let next = first.length >= 12 ? first[first.length - 1].id : null;
    const more = h('button', { class: 'btn', type: 'button', onclick: async () => {
      more.disabled = true;
      const p = new URLSearchParams([...qs].filter(([k]) => AN_KEYS.includes(k))); p.set('limit', '30'); if (next) p.set('before', next);
      const r = await act(() => api('GET', '/analytics/visits?' + p));
      if (r) { r.items.forEach(v => list.appendChild(anVisitCard(qs, v))); next = r.next_before; }
      more.disabled = false; more.hidden = !next;
    } }, icon('refresh'), 'عرض المزيد');
    more.hidden = !next;
    return h('div', null, first.length ? list : h('div', { class: 'empty an-empty' }, icon('route'), h('span', null, 'لا زيارات في هذه الفترة')), h('div', { class: 'an-more' }, more));
  }
  function pagesTab(qs, d) {
    const q = h('input', { type: 'search', placeholder: 'ابحث في الصفحات أو الروابط…', 'aria-label': 'بحث' });
    let kind = '';
    const tbody = h('tbody');
    const draw = () => { clear(tbody); const t = q.value.trim().toLowerCase();
      const rows = d.pages.filter(p => (!kind || p.kind === kind) && (!t || p.path.toLowerCase().includes(t) || String(p.label || '').toLowerCase().includes(t)));
      rows.forEach(p => tbody.appendChild(h('tr', null, h('td', null, pageCell(qs, p.path, p.label)), h('td', null, kindBadge(p.kind)), h('td', { class: 'num' }, num(p.views)),
        h('td', { class: 'num' }, num(p.visitors)), h('td', { class: 'num' }, num(p.entries)), h('td', { class: 'num' }, p.leads ? h('b', { class: 'text-success' }, num(p.leads)) : num(0)), h('td', { class: 'small' }, p.last_at ? ago(p.last_at) : '—'))));
      if (!rows.length) tbody.appendChild(h('tr', null, h('td', { colspan: 7, class: 'muted' }, 'لا نتائج.')));
      segK.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === kind)); };
    const counts = d.pages.reduce((a, p) => { a[p.kind] = (a[p.kind] || 0) + 1; return a; }, {});
    const segK = h('div', { class: 'an-seg' }, [['', `الكل (${d.pages.length})`], ...Object.entries(KINDS).filter(([k]) => counts[k]).map(([k, l]) => [k, `${l} (${counts[k]})`])].map(([k, l]) =>
      h('button', { type: 'button', 'data-k': k, onclick: () => { kind = k; draw(); } }, l)));
    q.addEventListener('input', draw); draw();
    const csv = csvButton('pages', ['الرابط', 'العنوان', 'النوع', 'مشاهدات', 'زوار', 'زيارات بدأت منها', 'عملاء رأوها في الفترة'], d.pages.map(p => [p.path, p.label, KINDS[p.kind] || p.kind, p.views, p.visitors, p.entries, p.leads]));
    const ent = d.entry_pages;
    return [card(d.truncated && d.truncated.pages ? 'أعلى 200 صفحة زيارة' : 'كل الصفحات التي تمت زيارتها', 'file-text', [h('div', { class: 'an-filterbar' }, segK, q),
      h('table', null, h('thead', null, h('tr', null, ['الصفحة والرابط', 'النوع', 'مشاهدات', 'زوار', 'زيارات بدأت منها', 'عملاء رأوها في الفترة', 'آخر زيارة'].map(x => h('th', null, x)))), tbody)], csv),
    card(d.truncated && d.truncated.entry_pages ? 'صفحات الدخول (أعلى 100)' : 'صفحات الدخول', 'arrow-up-right', h('table', null, h('thead', null, h('tr', null, ['الصفحة', 'زيارات بدأت منها', 'ارتداد', 'متوسط مدة الجلسة المقاسة', 'عملاء من زياراتها في الفترة'].map(x => h('th', null, x)))),
      h('tbody', null, ent.map(p => h('tr', null, h('td', null, h('div', { class: 'an-page' }, drill(qs, 'entry', p.path, p.label || p.path, 'an-page-l'), p.label && p.label !== p.path ? h('span', { class: 'an-path' }, h('bdi', null, p.path)) : null)),
        h('td', { class: 'num' }, num(p.visits)), h('td', null, pctTxt(p.bounce_rate)), h('td', null, fmtDur(p.avg_duration)), h('td', { class: 'num' }, num(p.leads)))))),
    csvButton('entry-pages', ['الرابط', 'زيارات بدأت منها', 'معدل الارتداد %', 'متوسط مدة الجلسة المقاسة (ث)', 'عملاء من زياراتها في الفترة'], ent.map(p => [p.path, p.visits, p.bounce_rate, p.avg_duration, p.leads])))];
  }
  function sourcesTab(qs, d) {
    // tree: source → medium → campaign → content (utm_term shown on the leaf)
    const tree = new Map();
    const node = (m, k) => { if (!m.has(k)) m.set(k, { k, visits: 0, visitors: 0, leads: 0, page_views: 0, kids: new Map(), rows: [] }); return m.get(k); };
    for (const s of d.sources) { const path = [s.source, s.medium, s.campaign, s.content]; let m = tree; let n;
      for (const k of path) { n = node(m, k); n.visits += s.visits; n.visitors += s.visitors; n.leads += s.leads; n.page_views += s.page_views; m = n.kids; } n.rows.push(s); }
    const LV = [['source', 'المصدر'], ['medium', 'الوسيط'], ['campaign', 'الحملة'], ['content', 'المحتوى']];
    const visitsLink = (p) => h('a', { class: 'btn sm', href: anHash(qs, { ...p, tab: 'visits' }) }, icon('route'), 'الزيارات');
    const render = (m, depth, prefix, keepName) => [...m.values()].sort((a, b) => b.visits - a.visits).map(n => {
      const patch = { ...prefix, [LV[depth][0]]: n.k };
      const stats = h('span', { class: 'an-tree-s' }, h('span', null, h('b', null, num(n.visits)), ' زيارة'), h('span', null, h('b', null, shareTxt(n.visits, d.kpis.visits)), ' من الزيارات'), h('span', null, h('b', null, num(n.page_views)), ' مشاهدة'),
        h('span', { class: n.leads ? 'good' : '' }, h('b', null, num(n.leads)), ' عميل محتمل'));
      const name = keepName || h('span', { class: 'an-tree-n' }, h('small', null, LV[depth][1]), h('bdi', null, depth === 0 ? srcTxt(n.k) : noneTxt(n.k)));
      if (depth === 3) return h('div', { class: 'an-tree-leaf' }, name, stats,
        h('div', { class: 'an-tree-x' }, n.rows.map(r => [r.term !== '(none)' ? h('span', { class: 'an-tag' }, h('small', null, 'الكلمة'), h('bdi', null, r.term)) : null,
          r.top_entry ? h('span', { class: 'an-tag' }, h('small', null, 'صفحة الدخول'), h('bdi', null, r.top_entry)) : null, h('span', { class: 'small muted' }, 'آخر زيارة ' + ago(r.last_at))]),
        h('a', { class: 'btn sm', href: anHash(qs, patch) }, icon('filter'), 'تصفية'), visitsLink(patch)));
      const only = n.kids.size === 1 ? [...n.kids.values()][0] : null;
      if (only && only.k === '(none)') return render(n.kids, depth + 1, patch, name);
      return h('details', { class: 'an-tree d' + depth, open: depth === 0 && m.size <= 3 ? true : null }, h('summary', null, icon('chevron-left', 'an-caret'), name, stats,
        h('a', { class: 'btn sm', href: anHash(qs, patch), onclick: (e) => e.stopPropagation() }, icon('filter'), 'تصفية')), h('div', { class: 'an-tree-kids' }, render(n.kids, depth + 1, patch)));
    });
    const totalCh = d.channels.reduce((a, c) => a + c.visits, 0);
    // Owner 6.181: first referral (commission basis, unchanged) beside the
    // analytics-only last source before purchase. Plain Arabic, no jargon.
    const pa = d.purchase_attribution || { rows: [], totals: { purchases: 0, with_referral: 0, with_last_visit: 0, source_changed: 0 } };
    const srcLine = (source, medium, campaign) => {
      if (!source || source === '(unknown)') return 'غير مسجل';
      const parts = [srcTxt(source), noneTxt(medium), noneTxt(campaign)].filter(x => x && x !== '—');
      return parts.join(' · ');
    };
    const attrCard = card('أول إحالة وآخر مصدر قبل الشراء', 'target', [
      h('p', { class: 'small muted an-attr-note' }, 'العمولة تبقى لأول إحالة صحيحة خلال 90 يومًا كما هي تمامًا، وهذه القراءة لا تغيّرها ولا تغيّر إسنادها. ',
        h('b', null, '«آخر مصدر قبل الشراء» للتحليل فقط'), ': آخر زيارة مسجلة للزائر نفسه في يوم الشراء أو قبله، عشان تعرف وش اللي رجّعه قبل ما يشتري. تاريخ الشراء مسجل باليوم فقط، فما ندّعي ترتيبًا داخل اليوم نفسه، واللي ما له زيارة مسجلة يظهر «غير مسجل» بلا تخمين.'),
      pa.rows.length ? h('table', { class: 'cards an-attr' }, h('thead', null, h('tr', null,
        ['أول إحالة (أساس العمولة)', 'آخر مصدر قبل الشراء (تحليل فقط)', 'مشتريات مؤكدة', 'المحصّل', 'رجع من مصدر مختلف'].map(x => h('th', null, x)))),
        h('tbody', null, pa.rows.map(r => h('tr', null,
          h('td', { 'data-label': 'أول إحالة (أساس العمولة)' }, h('div', { class: 'an-attr-cell' },
            h('b', null, r.first_affiliate_name || 'بدون مسوق'),
            r.first_code ? h('span', { class: 'an-tag aff' }, h('bdi', null, r.first_code)) : null,
            h('small', null, h('bdi', null, srcLine(r.first_source, r.first_medium, r.first_campaign))))),
          h('td', { 'data-label': 'آخر مصدر قبل الشراء (تحليل فقط)' }, h('div', { class: 'an-attr-cell' },
            h('b', null, h('bdi', null, srcLine(r.last_source, r.last_medium, r.last_campaign))))),
          h('td', { 'data-label': 'مشتريات مؤكدة', class: 'num' }, num(r.purchases)),
          h('td', { 'data-label': 'المحصّل', class: 'num' }, moneyEl(r.collected, r.currency)),
          h('td', { 'data-label': 'رجع من مصدر مختلف', class: 'num' }, num(r.source_changed))))))
        : h('div', { class: 'empty an-empty' }, icon('database'), h('span', null, 'لا مشتريات مؤكدة في هذه الفترة')),
      pa.rows.length ? h('p', { class: 'small muted' },
        `في الفترة: ${num(pa.totals.purchases)} عملية شراء مؤكدة، منها ${num(pa.totals.with_referral)} بأول إحالة مسوق، و${num(pa.totals.with_last_visit)} لها زيارة مسجلة قبل الشراء، و${num(pa.totals.source_changed)} رجع صاحبها من مصدر أو حملة مختلفة عن أول إحالة.` +
        (pa.truncated ? ' تظهر أعلى 50 مجموعة فقط.' : '')) : null,
      pa.rows.length ? csvButton('first-last-source', ['أول إحالة (المسوق)', 'كود أول إحالة', 'مصدر أول إحالة', 'وسيط أول إحالة', 'حملة أول إحالة', 'آخر مصدر قبل الشراء (تحليل فقط)', 'وسيط آخر مصدر', 'حملة آخر مصدر', 'مشتريات مؤكدة', 'المحصّل', 'العملة', 'رجع من مصدر مختلف'],
        pa.rows.map(r => [r.first_affiliate_name || 'بدون مسوق', r.first_code, srcLine(r.first_source), noneTxt(r.first_medium), noneTxt(r.first_campaign), srcLine(r.last_source), noneTxt(r.last_medium), noneTxt(r.last_campaign), r.purchases, r.collected, r.currency, r.source_changed])) : null,
    ]);
    return [h('div', { class: 'nx-grid2' }, card('القنوات', 'arrows-split-2', h('table', null, h('thead', null, h('tr', null, ['القناة', 'زيارات', 'الحصة', 'زوار', 'عملاء محتملون', 'تحويل'].map(x => h('th', null, x)))),
      h('tbody', null, d.channels.map(c => h('tr', null, h('td', null, drill(qs, 'channel', c.key, chBadge(c.key))), h('td', { class: 'num' }, num(c.visits)), h('td', null, pctTxt(totalCh ? Math.round(c.visits / totalCh * 1000) / 10 : null)),
        h('td', { class: 'num' }, num(c.visitors)), h('td', { class: 'num' }, num(c.leads)), h('td', null, pctTxt(c.visitors ? Math.round(c.leads / c.visitors * 1000) / 10 : null))))))),
    card('المواقع المحيلة', 'link', [barList(d.referrers.slice(0, 15), { total: d.referrers.reduce((a, r) => a + r.visits, 0) || undefined, label: (r) => h('bdi', null, r.host), sub: (r) => `${num(r.visitors)} زائر` }), h('p', { class: 'small muted' }, 'الموقع الذي جاء منه الزائر فعليًا؛ قد يختلف عن مصدر الحملة، لذلك لا يُستخدم كفلتر مصدر.')])),
    attrCard,
    card('المصادر والحملات بالتفصيل', 'target', [h('p', { class: 'small muted' }, 'افتح أي مصدر لترى الوسيط ثم الحملة ثم المحتوى، مع صفحة الدخول وعدد الزيارات والعملاء المحتملين في كل مستوى.' + (d.truncated && d.truncated.sources ? ' تظهر أعلى 300 صيغة تتبع فقط.' : '')),
      d.sources.length ? h('div', { class: 'an-tree-root' }, render(tree, 0, {})) : h('div', { class: 'empty an-empty' }, icon('database'), h('span', null, 'لا مصادر في هذه الفترة'))],
    csvButton('sources', ['المصدر', 'الوسيط', 'الحملة', 'المحتوى', 'الكلمة', 'زيارات', 'زوار', 'مشاهدات', 'عملاء محتملون في الفترة', 'أهم صفحة دخول'], d.sources.map(s => [srcTxt(s.source), noneTxt(s.medium), noneTxt(s.campaign), noneTxt(s.content), noneTxt(s.term), s.visits, s.visitors, s.page_views, s.leads, s.top_entry])))];
  }
  function audienceTab(qs, d) {
    const k = d.kpis;
    const LANG = { ar: 'العربية', en: 'English', other: 'أخرى' };
    return [h('div', { class: 'nx-grid3' },
      card('الأجهزة (زيارات)', 'device-mobile', barList(d.devices, { label: (x) => drill(qs, 'device', x.key, DEV[x.key] || x.key) })),
      card('أول ظهور ومعروفون من قبل (زوار)', 'repeat', barList([{ key: 'new', visits: k.new_visitors }, { key: 'ret', visits: k.returning_visitors }], { label: (x) => x.key === 'new' ? 'أول ظهور لهم في الفترة' : 'معروفون من قبلها' })),
      card('لغة الصفحات (زيارات)', 'language', barList(d.languages, { label: (x) => x.key === 'other' ? LANG.other : drill(qs, 'lang', x.key, LANG[x.key] || x.key) })),
      card('المتصفحات (زيارات)', 'world', barList(d.browsers, { label: (x) => x.key === 'Other' ? 'أخرى' : x.key })),
      card('أنظمة التشغيل (زيارات)', 'device-desktop', barList(d.os, { label: (x) => x.key === 'Other' ? 'أخرى' : x.key })),
      card('الدول (زيارات)', 'flag-3', barList(d.countries.slice(0, 12), { total: d.kpis.visits || undefined, label: (x) => drill(qs, 'country', x.key, flag(x.key) + countryName(x.key)), sub: (x) => `${num(x.visitors)} زائر` }))),
    h('div', { class: 'nx-grid2' }, card('المدن (زيارات)', 'building', barList(d.cities.slice(0, 15), { total: d.kpis.visits || undefined, label: (x) => `${flag(x.country)}${x.key}` })),
      card('أوقات الزيارة (بتوقيت الرياض)', 'clock', heatmap(d.heatmap)))];
  }
  async function conversionTab(qs, d) {
    const by = qs.get('by') || 'page';
    const base = { from: d.range.from, to: d.range.to }; if (qs.get('source')) base.source = qs.get('source');
    const [fun, br] = await Promise.all([api('GET', '/analytics/funnel?' + new URLSearchParams(base)), api('GET', '/analytics/breakdown?' + new URLSearchParams({ ...base, by }))]);
    return [h('p', { class: 'small muted' }, 'القمع يربط الزيارات بالعملاء المحتملين ثم العملاء والمدفوعات المؤكدة، ويطبَّق عليه فلتر الفترة والمصدر فقط.'), funnelBlock(fun),
      h('div', { class: 'card raw an-card' }, h('div', { class: 'card-header' }, h('h3', { class: 'card-title' }, 'مقارنة حسب'), h('span', { class: 'spacer' }),
        h('div', { class: 'an-seg' }, Object.entries(BY).map(([k, l]) => h('a', { class: k === by ? 'on' : '', href: anHash(qs, { by: k }) }, l)))), h('div', { class: 'card-body' }, breakdownTable(br)))];
  }
  async function viewAnalytics() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const tab = AN_TABS.some(t => t[0] === qs.get('tab')) ? qs.get('tab') : 'overview';
    const f = Object.fromEntries([...qs].filter(([k]) => AN_KEYS.includes(k)));
    const d = await api('GET', '/analytics/overview?' + new URLSearchParams(f));
    const live = d.recent[0];
    const main = shell('التحليلات', [live ? h('span', { class: 'an-live' }, h('i'), 'آخر زيارة ', ago(live.started_at)) : null,
      h('a', { class: 'btn', href: anHash(qs, {}), title: 'تحديث', onclick: (e) => { e.preventDefault(); route(); } }, icon('refresh'), 'تحديث')]);
    main.querySelector('.page-pretitle').textContent = `نظرة 360° على nx.sa · ${d.range.from} إلى ${d.range.to} · بتوقيت الرياض`;
    main.append(anToolbar(qs, d), anChips(qs, d) || '', anKpis(d),
      h('nav', { class: 'tabs an-tabs', role: 'tablist' }, AN_TABS.map(([k, l, ic]) => h('a', { class: k === tab ? 'on' : '', role: 'tab', 'aria-selected': k === tab ? 'true' : 'false', href: anHash(qs, { tab: k === 'overview' ? '' : k }) }, icon(ic), l))));
    const body = h('div', { class: 'an-body' }); main.appendChild(body);
    if (tab === 'overview' && !d.kpis.visits) body.append(card('لا زيارات في هذه الفترة', 'route',
      h('p', { class: 'muted' }, 'شارك رابط صفحتك أو غيّر الفترة/الفلاتر؛ عند وصول أول زيارة ستظهر هنا القنوات والصفحات والمصادر.')));
    else if (tab === 'overview') body.append(
      h('div', { class: 'an-split' }, anTrend(d), anChannels(qs, d, 9)),
      h('div', { class: 'nx-grid2' }, anTopPages(qs, d, 8), anTopSources(qs, d, 8)),
      h('div', { class: 'an-split rev' }, card('آخر الزيارات', 'route', [h('p', { class: 'small muted' }, 'اضغط «رحلة الزائر» في أي زيارة لترى كل زياراته وأفعاله في نافذة واحدة.'),
        await visitsFeed(qs, d, d.recent.slice(0, 6))], h('a', { class: 'btn sm', href: anHash(qs, { tab: 'visits' }) }, 'كل الزيارات', icon('chevron-left'))),
        h('div', null, card('الأجهزة (زيارات)', 'device-mobile', barList(d.devices, { label: (x) => drill(qs, 'device', x.key, DEV[x.key] || x.key) })),
          card('الدول (زيارات)', 'flag-3', barList(d.countries.slice(0, 6), { total: d.kpis.visits || undefined, label: (x) => drill(qs, 'country', x.key, flag(x.key) + countryName(x.key)) })))));
    else if (tab === 'pages') body.append(...pagesTab(qs, d));
    else if (tab === 'sources') body.append(...sourcesTab(qs, d));
    else if (tab === 'visits') body.append(card('الزيارات لحظة بلحظة', 'route', [h('p', { class: 'small muted' }, 'كل زيارة بمصدرها وحملتها والصفحات التي تنقل بينها بالترتيب. اضغط أي قيمة لتصفية التقرير بها، أو «رحلة الزائر» لكل زياراته وأفعاله.'),
      await visitsFeed(qs, d, d.recent)]));
    else if (tab === 'audience') body.append(...audienceTab(qs, d));
    else if (tab === 'conversion') body.append(...(await conversionTab(qs, d)));
    body.appendChild(h('ul', { class: 'small muted an-notes' }, (d.notes || []).map(n => h('li', null, n))));
  }
  async function pageAnalyticsBlock(id) {
    const [fun, eng] = await Promise.all([api('GET', `/analytics/funnel?page=${id}`), api('GET', `/analytics/page?page=${id}`)]);
    const t = (head, rows) => h('table', null, h('thead', null, h('tr', null, head.map(x => h('th', null, x)))), h('tbody', null, rows.length ? rows : h('tr', null, h('td', { colspan: head.length, class: 'muted' }, 'لا بيانات بعد.'))));
    return h('div', null, h('h2', null, 'أداء الصفحة (آخر 30 يوما)'), funnelBlock(fun),
      h('div', { class: 'grid2' },
        h('div', { class: 'card' }, h('h3', null, 'عمق التمرير'), t(['وصل إلى', 'زيارات'], eng.scroll_depth.map(s => h('tr', null, h('td', null, s.depth + '%'), h('td', null, s.visits))))),
        h('div', { class: 'card' }, h('h3', null, 'نقرات الأزرار'), t(['الزر', 'الهدف', 'نقرات'], eng.cta_clicks.map(c => h('tr', null, h('td', null, c.cta || '—'), h('td', { class: 'mono' }, c.goal || '—'), h('td', null, c.clicks))))),
        h('div', { class: 'card' }, h('h3', null, 'المواقع المحيلة'), t(['المصدر', 'زيارات'], eng.referrers.map(r => h('tr', null, h('td', { class: 'mono' }, r.referrer === 'direct' ? 'مباشر' : r.referrer), h('td', null, r.visits))))),
        h('div', { class: 'card' }, h('h3', null, 'حملات UTM'), t(['source', 'medium', 'campaign', 'زيارات'], eng.utm.map(u => h('tr', null, h('td', { class: 'mono' }, u.source), h('td', { class: 'mono' }, u.medium), h('td', { class: 'mono' }, u.campaign), h('td', null, u.visits)))))),
      h('a', { class: 'btn sm', href: `#/analytics?page=${id}` }, 'فتح في التحليلات'));
  }

  // Landing page performance (owner 6.83): each published page with its visits, form requests,
  // conversion rate and top sources. Pages without recorded data say so plainly.
  async function viewLandingPerformance() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const f = {}; for (const k of ['from', 'to']) if (qs.get(k)) f[k] = qs.get(k);
    const d = await api('GET', '/analytics/landing-performance?' + new URLSearchParams(f));
    const main = shell('أداء صفحات الهبوط');
    main.querySelector('.page-pretitle').textContent = `الزيارات وطلبات النموذج ونسبة التحويل لكل صفحة منشورة · ${d.range.from} إلى ${d.range.to}`;
    const rate = (v) => (v == null ? h('span', { class: 'muted' }, 'لا بيانات بعد') : `${v}%`);
    const srcLabel = (s) => (s.source === 'direct' ? 'مباشر' : s.source === 'unknown' ? 'غير مسجل' : s.source);
    const srcCell = (i) => (i.sources.length
      ? h('ul', { class: 'small', style: 'margin:0;padding-inline-start:1.1rem' }, i.sources.map(s => h('li', null,
        h('bdi', null, srcLabel(s)),
        s.medium || s.campaign ? h('span', { class: 'muted mono' }, ` (${[s.medium, s.campaign].filter(Boolean).join(' / ')})`) : null,
        h('span', { class: 'muted' }, `: ${num(s.visits)} زيارة، ${num(s.submissions)} طلب`))))
      : h('span', { class: 'muted' }, 'لا بيانات بعد'));
    main.append(filtersForm(qs, '#/landing-performance'),
      h('div', { class: 'grid' },
        kpi({ title: 'صفحات منشورة', ic: 'file-text', value: num(d.totals.pages), foot: d.totals.pages ? `${num(d.totals.pages_with_data)} منها لديها بيانات في الفترة` : 'لا توجد صفحات منشورة بعد' }),
        kpi({ title: 'زيارات صفحات الهبوط', ic: 'chart-bar', value: num(d.totals.visits), foot: `${num(d.totals.page_views)} مشاهدة` }),
        kpi({ title: 'طلبات النموذج', ic: 'inbox', value: num(d.totals.submissions), href: '#/requests' }),
        kpi({ title: 'نسبة التحويل العامة', ic: 'target', value: d.totals.conversion_rate == null ? '—' : `${d.totals.conversion_rate}%`, foot: d.totals.conversion_rate == null ? 'لا بيانات بعد' : 'طلبات النموذج مقسومة على الزيارات' })),
      h('div', { class: 'card' },
        d.items.length ? h('table', null,
          h('thead', null, h('tr', null, ['الصفحة', 'زيارات', 'مشاهدات', 'طلبات النموذج', 'نسبة التحويل', 'أبرز المصادر'].map(t => h('th', null, t)))),
          h('tbody', null, d.items.map(i => h('tr', null,
            h('td', null, h('a', { href: `#/pages/${i.id}` }, i.name || i.slug),
              h('div', { class: 'small muted mono', dir: 'ltr', style: 'text-align:end' }, i.path),
              i.has_data ? null : h('div', { class: 'small muted' }, 'لا بيانات بعد في هذه الفترة')),
            h('td', { class: 'num' }, num(i.visits)), h('td', { class: 'num' }, num(i.page_views)),
            h('td', { class: 'num' }, num(i.submissions),
              i.spam_submissions ? h('div', { class: 'small muted' }, `منها ${num(i.spam_submissions)} مزعجة مستبعدة`) : null),
            h('td', null, rate(i.conversion_rate)), h('td', null, srcCell(i))))))
          : h('div', { class: 'empty' }, icon('file-text'), h('span', null, 'لا توجد صفحات هبوط منشورة بعد.'))),
      h('ul', { class: 'small muted' },
        h('li', null, 'الزيارة جلسة واحدة شاهدت الصفحة، والمشاهدات تعد كل عرض للصفحة. الزيارات الآلية مستبعدة.'),
        h('li', null, 'طلبات النموذج هي الطلبات المحفوظة من نموذج الصفحة، والطلبات المزعجة تظهر منفصلة ولا تدخل في نسبة التحويل.'),
        h('li', null, 'المصدر يؤخذ من معاملات UTM أولا، ثم من الموقع المحيل. الصفحة التي لا زيارات مسجلة لها لا نسبة تحويل لها، وتظهر عبارة «لا بيانات بعد» بدلا من رقم غير حقيقي.'),
        h('li', null, 'قد تتجاوز نسبة التحويل 100% في فترة قصيرة إذا أرسل طلب من الصفحة دون أن تسجل مشاهدتها، كأن يمنع المتصفح التتبع.')));
  }

  const CSTAT = { draft: 'مسودة', active: 'نشطة', paused: 'متوقفة', ended: 'منتهية' };
  async function campaignDialog(c) {
    const pages = await api('GET', '/landing/pages').catch(() => ({ items: [] }));
    const prods = await api('GET', '/products').catch(() => ({ items: [] }));
    const sel = new Set((c && c.pages || []).map(p => p.id)); const selP = new Set((c && c.products || []).map(p => Number(p.id)));
    const f = { name: h('input', { required: true, maxlength: 160, value: c ? c.name : '' }), slug: h('input', { required: !c, disabled: !!c, class: 'ltr', pattern: '[a-z0-9]+(-[a-z0-9]+)*', value: c ? c.slug : '' }),
      objective: h('textarea', { maxlength: 500 }, c && c.objective || ''), status: h('select', null, Object.entries(CSTAT).map(([k, l]) => h('option', { value: k, selected: c && c.status === k }, l))),
      starts: h('input', { type: 'date', value: c && c.starts_at ? c.starts_at.slice(0, 10) : '' }), ends: h('input', { type: 'date', value: c && c.ends_at ? c.ends_at.slice(0, 10) : '' }),
      cost: h('input', { dir: 'ltr', inputmode: 'decimal', placeholder: 'الإنفاق الفعلي فقط', value: c && c.cost_amount || '' }) };
    const pb = pages.items.map(p => ({ id: p.id, el: h('input', { type: 'checkbox', checked: sel.has(p.id) }), label: `${p.internal_name || p.slug} (${p.lang})` }));
    const prb = prods.items.map(p => ({ id: Number(p.id), el: h('input', { type: 'checkbox', checked: selP.has(Number(p.id)) }), label: p.name_ar || p.slug }));
    dialog(c ? 'تعديل الحملة' : 'حملة جديدة', [h('label', { class: 'f' }, h('span', null, 'الاسم'), f.name), h('label', { class: 'f' }, h('span', null, 'المعرّف (slug)'), f.slug),
      h('label', { class: 'f' }, h('span', null, 'الهدف'), f.objective), h('div', { class: 'row' }, h('label', { class: 'f' }, h('span', null, 'الحالة'), f.status),
        h('label', { class: 'f' }, h('span', null, 'تبدأ'), f.starts), h('label', { class: 'f' }, h('span', null, 'تنتهي'), f.ends)),
      h('label', { class: 'f' }, h('span', null, 'التكلفة (', sar(), ')'), f.cost, h('small', null, 'تُستخدم لحساب العائد. اتركها فارغة إن لم يكن هناك إنفاق مسجل.')),
      h('fieldset', null, h('legend', null, 'صفحات الهبوط'), pb.length ? pb.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.label))) : h('p', { class: 'muted small' }, 'لا صفحات.')),
      prb.length ? h('fieldset', null, h('legend', null, 'المنتجات'), prb.map(b => h('label', { class: 'check' }, b.el, h('span', null, b.label)))) : null],
    async () => { const body = { name: f.name.value, objective: f.objective.value, status: f.status.value, starts_at: f.starts.value || null, ends_at: f.ends.value || null, cost_amount: f.cost.value || null,
      page_ids: pb.filter(b => b.el.checked).map(b => b.id), product_ids: prb.filter(b => b.el.checked).map(b => b.id) };
      const r = c ? await api('PUT', `/campaigns/${c.id}`, body) : await api('POST', '/campaigns', { ...body, slug: f.slug.value });
      toast('حُفظت الحملة'); location.hash = `#/campaigns/${r.id}`; route(); return r; });
  }
  async function viewCampaigns() {
    dirtyCheck = null;
    const list = await api('GET', '/campaigns');
    const main = shell('الحملات', can('campaigns.write') ? h('button', { class: 'btn primary', type: 'button', onclick: () => campaignDialog(null) }, icon('plus'), 'حملة جديدة') : null);
    main.append(h('p', { class: 'small muted' }, 'الحملة تجمع صفحات الهبوط والمنتجات حول هدف وفترة. أدخل التكلفة الفعلية ليُحسب العائد.'),
      h('table', null, h('thead', null, h('tr', null, ['الحملة', 'الحالة', 'الفترة', 'الصفحات', 'التكلفة'].map(t => h('th', null, t)))),
        h('tbody', null, list.items.length ? list.items.map(c => h('tr', null, h('td', null, h('a', { href: `#/campaigns/${c.id}` }, c.name), h('div', { class: 'small muted mono' }, c.slug)),
          h('td', null, h('span', { class: 'badge ' + c.status }, CSTAT[c.status])), h('td', { class: 'small' }, `${c.starts_at ? c.starts_at.slice(0, 10) : '—'} ← ${c.ends_at ? c.ends_at.slice(0, 10) : '—'}`),
          h('td', null, c.pages), h('td', null, c.cost_amount ? money(c.cost_amount, c.currency) : '—'))) : h('tr', null, h('td', { colspan: 5, class: 'muted' }, 'لا توجد حملات.')))));
  }
  async function viewCampaign(id) {
    dirtyCheck = null;
    const c = await api('GET', `/campaigns/${id}`);
    const main = shell(`الحملة: ${c.name}`, can('campaigns.write') ? h('button', { class: 'btn', type: 'button', onclick: () => campaignDialog(c) }, 'تعديل') : null);
    main.append(h('div', { class: 'card' }, h('div', null, 'الحالة: ', h('span', { class: 'badge ' + c.status }, CSTAT[c.status])), c.objective ? h('p', null, c.objective) : null,
      h('div', { class: 'small muted' }, `الفترة: ${c.starts_at ? c.starts_at.slice(0, 10) : '—'} ← ${c.ends_at ? c.ends_at.slice(0, 10) : '—'} · التكلفة: `, c.cost_amount ? money(c.cost_amount, c.currency) : 'غير مسجلة'),
      h('div', null, 'الصفحات: ', c.pages.length ? c.pages.map((p, i) => [i ? '، ' : '', h('a', { href: `#/pages/${p.id}` }, p.internal_name || p.slug)]) : '—'),
      c.products.length ? h('div', null, 'المنتجات: ', c.products.map(p => p.name_ar || p.slug).join('، ')) : null));
    if (can('analytics.read')) {
      const from = c.starts_at ? c.starts_at.slice(0, 10) : undefined;
      const fun = await api('GET', '/analytics/funnel?' + new URLSearchParams({ campaign: c.id, ...(from ? { from } : {}) }));
      main.append(h('h2', null, 'الأداء'), funnelBlock(fun), h('a', { class: 'btn sm', href: `#/analytics?campaign=${c.id}&by=page` }, 'تفاصيل حسب الصفحة'));
    }
  }

  async function viewCustomers() {
    dirtyCheck = null;
    const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
    const list = await api('GET', '/customers?' + qs);
    const main = shell('العملاء');
    main.append(lcHow([
      ['الطلب والعميل المحتمل والعميل', LC_DEFS],
      ['كيف يصل العميل إلى هنا؟', [
        'من ملف العميل المحتمل بزر «تحويل إلى عميل»، فيُنشأ سجل العميل وفرصة تجارية مفتوحة معاً.',
        'طلب جديد من عميل قائم ينضم إلى سجل عميله المحتمل، ويظهر في سجل طلبات العميل هنا، ولا ينشئ عميلاً جديداً.',
        'حالة العميل: نشط، أو سابق غير نشط، أو محظور. تعديل بيانات التواصل والملاحظات من صفحة العميل.']],
      ['الحذف والاستعادة', [...LC_DELETE, 'حذف عميل لا يحذف عملاءه المحتملين ولا طلباتهم، ويُمنع إن كانت له فرصة مفتوحة أو دفعة قائمة.']]]));
    const chip = (v, l) => { const q2 = new URLSearchParams(qs); if (v) q2.set('status', v); else q2.delete('status');
      const n = v && list.counts && list.counts[v] != null ? ` (${list.counts[v]})` : '';
      return h('a', { class: 'btn sm' + ((qs.get('status') || '') === v ? ' primary' : ''), href: '#/customers?' + q2 }, l + n); };
    main.append(h('div', { class: 'row' }, chip('', 'كل العملاء'), Object.entries(CUST_ST).map(([k, v]) => chip(k, v)), trashChip('#/customers', qs)));
    const q = h('input', { type: 'search', placeholder: 'اسم، شركة، بريد أو جوال', value: qs.get('q') || '' });
    main.append(h('form', { class: 'card row', onsubmit: (e) => { e.preventDefault();
        const n = new URLSearchParams(Object.entries({ q: q.value, status: qs.get('status') || '', deleted: qs.get('deleted') || '' }).filter(([, v]) => v));
        location.hash = '#/customers' + (n.toString() ? '?' + n : ''); } }, q, h('button', { class: 'btn', type: 'submit' }, 'بحث')),
      h('p', { class: 'small muted' }, qs.get('deleted') === '1' ? 'العملاء المحذوفون. افتح العميل لاستعادته.' : 'العملاء يُنشأون فقط بتحويل عميل محتمل من قسم العملاء المحتملين.'),
      sortableTable(h('table', null, h('thead', null, h('tr', null, ['العميل', 'الحالة', 'التواصل', 'الفرص والطلبات', 'المسوق', 'أُضيف'].map(t => h('th', null, t)))),
        h('tbody', null, list.items.length ? list.items.map(c => h('tr', null, h('td', null, h('a', { href: `#/customers/${c.id}` }, c.name), c.company_name ? h('div', { class: 'small muted' }, c.company_name) : null,
            c.deleted_at ? h('div', null, h('span', { class: 'badge spam' }, 'محذوف')) : null),
          h('td', null, badge(c.status, CUST_ST[c.status] || c.status)),
          h('td', { class: 'small ltr' }, c.email || '', c.phone ? h('div', null, c.phone) : null),
          h('td', null, `${c.open_opportunities} فرصة مفتوحة / ${c.opportunities}`, h('div', { class: 'small muted' }, `${num(c.requests || 0)} طلب`)),
          h('td', null, c.affiliate_name || '—'), h('td', { class: 'small', 'data-sort-value': c.created_at || '' }, fmtDate(c.created_at)))) : h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'لا يوجد عملاء بهذه التصفية.')))), { filter: true, label: 'العملاء' }));
  }
  const TOUCH_AR = { attributed: 'نُسبت له', repeat: 'تكرار لنفس المسوق', kept_existing: 'بقيت لمسوق سابق', invalid: 'غير صالحة', bot: 'آلية', suspicious: 'مشبوهة', opted_out: 'رفض التتبع' };
  async function viewCustomer(id) {
    dirtyCheck = null;
    const c = await api('GET', `/customers/${id}`);
    const liveLead = c.leads.find(l => !l.deleted && !l.merged);
    const main = shell(`العميل: ${c.name}`, [h('a', { class: 'btn', href: '#/customers' }, icon('arrow-right'), 'كل العملاء'),
      can('payments.record') && !c.deleted_at ? h('button', { class: 'btn', type: 'button', onclick: () => invoiceDialog({ customer_id: c.id, customer_name: c.name, opportunity_id: c.opportunities.length === 1 ? c.opportunities[0].id : null, lead_id: liveLead ? liveLead.id : null }) }, icon('receipt'), 'إصدار فاتورة') : null,
      liveLead ? h('a', { class: 'btn primary', href: `#/leads/${liveLead.id}` }, icon('user-search'), 'الملف الكامل: الطلبات والمراسلات والزيارات') : null]);
    const out = h('div');
    main.appendChild(out);
    if (c.deleted_at) main.appendChild(deletedBanner(c, `/customers/${id}/restore`, '#/customers?deleted=1'));
    main.appendChild(h('div', { class: 'card' },
      h('div', { class: 'row' }, badge(c.status, CUST_ST[c.status] || c.status), h('span', { class: 'small muted' }, c.kind === 'company' ? 'منشأة' : 'شخص')),
      c.company_name ? h('div', null, `الشركة: ${c.company_name}`) : null,
      h('div', { class: 'ltr' }, c.email || '', c.phone ? ` · ${c.phone}` : ''),
      h('div', { class: 'small muted' }, `أُضيف ${fmtDate(c.created_at)}`),
      c.notes ? h('div', { class: 'pre rq-note' }, c.notes) : null));
    if (can('customers.write') && !c.deleted_at) {
      const nm = h('input', { type: 'text', value: c.name || '', maxlength: 160 });
      const co = h('input', { type: 'text', value: c.company_name || '', maxlength: 160 });
      const em = h('input', { type: 'email', class: 'ltr', value: c.email || '' });
      const ph = h('input', { type: 'tel', class: 'ltr', value: c.phone || '', placeholder: '05XXXXXXXX' });
      const kd = h('select', null, h('option', { value: 'person' }, 'شخص'), h('option', { value: 'company' }, 'منشأة')); kd.value = c.kind;
      const stt = h('select', null, Object.entries(CUST_ST).map(([k, v]) => h('option', { value: k }, v))); stt.value = c.status;
      const nt = h('textarea', { rows: 3, placeholder: 'ملاحظات داخلية عن العميل', value: c.notes || '' });
      const fld2 = (label, el) => h('label', { class: 'f' }, h('span', null, label), el);
      main.appendChild(h('div', { class: 'card' }, h('h3', null, 'تعديل بيانات العميل وحالته'),
        h('div', { class: 'nx-grid2' }, fld2('الاسم', nm), fld2('الشركة', co), fld2('البريد الإلكتروني', em), fld2('الجوال', ph), fld2('النوع', kd), fld2('الحالة', stt)),
        fld2('ملاحظات', nt),
        h('button', { class: 'btn primary', type: 'button', onclick: async () => {
          if (await act(() => api('PATCH', `/customers/${id}`, { name: nm.value, company_name: co.value, email: em.value, phone: ph.value, kind: kd.value, status: stt.value, notes: nt.value }), 'حُفظت بيانات العميل', out)) route();
        } }, 'حفظ التعديلات')));
    }
    main.append(h('h2', null, 'الفرص التجارية'),
      h('table', null, h('thead', null, h('tr', null, ['الفرصة', 'الحالة', 'العميل المحتمل', 'الإحالة'].map(t => h('th', null, t)))),
        h('tbody', null, c.opportunities.length ? c.opportunities.map(o => {
          const st = h('select', { disabled: !can('customers.write') }, ['open', 'won', 'lost'].map(x => h('option', { value: x, selected: o.status === x }, T.status[x])));
          st.addEventListener('change', () => act(() => api('POST', `/opportunities/${o.id}/status`, { status: st.value }), 'حُدّثت الحالة', out));
          return h('tr', null, h('td', null, o.title || `#${o.id}`, o.interest ? h('div', { class: 'small muted' }, o.interest) : null), h('td', null, st),
            h('td', null, o.lead_id ? h('a', { class: 'mono', href: `#/leads/${o.lead_id}` }, o.lead_ref) : '—'),
            h('td', null, o.referral_id ? [badge(o.referral_status), ' ', o.affiliate_id ? h('a', { href: `#/affiliates/${o.affiliate_id}` }, o.affiliate_name) : null] : '—'));
        }) : h('tr', null, h('td', { colspan: 4, class: 'muted' }, 'لا فرص.')))),
      h('p', { class: 'small muted' }, 'ربح الفرصة أو خسارتها نتيجة مبيعات فقط. الإحالة تصبح ناجحة بتأكيد الدفعة، لا بتغيير حالة الفرصة.'),
      ...(c.payments ? [h('h2', null, 'المدفوعات'), h('table', null, h('tbody', null, c.payments.length ? c.payments.map(pay => h('tr', null, h('td', null, h('a', { class: 'mono', href: `#/payments/${pay.id}` }, pay.ref)),
        h('td', null, money(pay.amount, pay.currency)), h('td', null, badge(pay.status)), h('td', { class: 'small' }, String(pay.paid_at || '').slice(0, 10)))) : h('tr', null, h('td', { class: 'muted' }, 'لا دفعات.'))))] : []),
      h('h2', null, 'سجل الطلبات'),
      h('p', { class: 'small muted' }, 'كل طلبات هذا العميل عبر سجلاته كعميل محتمل، بما فيها طلبات سجل محذوف. الطلب المحذوف وحده لا يظهر.'),
      h('table', null, h('thead', null, h('tr', null, ['الطلب', 'النموذج', 'الحالة', 'العميل المحتمل', 'التاريخ'].map(t => h('th', null, t)))),
        h('tbody', null, (c.requests || []).length ? c.requests.map(r => h('tr', null,
          h('td', null, h('a', { class: 'mono', href: `#/requests/${r.id}` }, r.ref_code)),
          h('td', null, r.form_name), h('td', null, rsBadge(r.status)),
          h('td', null, r.lead_deleted ? h('span', { class: 'mono small' }, r.lead_ref + ' (محذوف)') : h('a', { class: 'mono', href: `#/leads/${r.lead_id}` }, r.lead_ref)),
          h('td', { class: 'small' }, fmtDate(r.created_at)))) : h('tr', null, h('td', { colspan: 5, class: 'muted' }, 'لا طلبات مسجلة لهذا العميل.')))),
      h('h2', null, 'المراسلات بالبريد'),
      h('div', { class: 'card rq-conv', id: 'cust-mail' }, h('p', { class: 'small muted' }, liveLead ? 'جار تحميل مراسلات العميل وردوده وحالة كل رسالة...' : 'لا ملف عميل محتمل حي مرتبط، فلا مراسلات لعرضها هنا.')),
      h('h2', null, 'العملاء المحتملون المرتبطون'),
      h('ul', null, c.leads.map(l => h('li', null,
        l.deleted || l.merged ? h('span', { class: 'mono' }, l.ref_code) : h('a', { class: 'mono', href: `#/leads/${l.id}` }, l.ref_code),
        ' ', badge(l.status), l.deleted ? h('span', { class: 'badge spam' }, 'محذوف') : null, l.merged ? h('span', { class: 'badge closed' }, 'مدمج') : null,
        ' ', T.source[l.source] || l.source, ' · ', fmtDate(l.created_at)))));
    if (liveLead) api('GET', `/leads/${liveLead.id}/profile`).then(p => {
      const box = document.getElementById('cust-mail'); if (!box) return; clear(box);
      if (!p.messages.length) { box.appendChild(h('p', { class: 'small muted' }, 'لا مراسلات بالبريد بعد. الرسائل المرسلة للعميل وردوده تظهر هنا وفي ملفه.')); return; }
      const th = h('div', { class: 'rq-scroll rq-thread' }); box.appendChild(th);
      p.messages.slice().reverse().forEach(m => th.appendChild(h('div', { class: 'rq-bubble ' + m.direction + (m.status === 'failed' ? ' failed' : '') },
        h('div', { class: 'rq-bub-h' }, h('b', null, m.direction === 'in' ? (c.name || m.from) : (m.by || 'NX')), h('span', { class: 'muted small' }, fmtDate(m.at)),
          m.request ? h('a', { class: 'badge cp-refb mono', href: `#/requests/${m.request.id}` }, m.request.ref_code) : h('span', { class: 'badge cp-refb' }, 'مركز المراسلات'),
          m.key ? h('a', { class: 'small', href: `#/emails/${m.key}` }, 'تتبع الرسالة') : null, m.status === 'failed' ? h('span', { class: 'badge failed' }, 'لم تُرسل') : null),
        m.subject ? h('div', { class: 'small muted' }, m.subject) : null, h('div', { class: 'pre' }, m.body || ''),
        m.direction === 'out' ? deliveryChips(m) : null)));
      th.scrollTop = th.scrollHeight;
    }).catch(() => { const box = document.getElementById('cust-mail'); if (box) { clear(box); box.appendChild(h('p', { class: 'small muted' }, 'تعذر تحميل المراسلات الآن. افتح الملف الكامل لعرضها.')); } });
    if (!c.deleted_at) { const dc = deleteCard('حذف هذا العميل', ['يختفي من قائمة العملاء ويمكن استعادته من المحذوفات.', 'لا يحذف عملاءه المحتملين ولا طلباتهم، وتبقى سجلاتهم كما هي.', 'يُمنع الحذف إن كانت له فرصة مفتوحة أو دفعة قائمة.', 'الحذف داخل المنصة فقط، ولا توجد نسخة خارجية تُحذف أو تُزامن.'], `/customers/${id}/delete`, '#/customers?deleted=1');
      if (dc) main.appendChild(dc); }
  }

  const EVT_AR = { 'lead.created': 'عميل محتمل جديد', 'referral.registered': 'إحالة جديدة', 'referral.successful': 'إحالة ناجحة', 'affiliate.registered': 'تسجيل مسوق', 'affiliate.approved': 'اعتماد مسوق',
    'affiliate.reactivated': 'إعادة تفعيل مسوق', 'affiliate.suspended': 'إيقاف مسوق', 'affiliate.rejected': 'رفض مسوق', 'affiliate.closed': 'إغلاق حساب مسوق', 'payment.recorded': 'تسجيل دفعة',
    'commission.created': 'إنشاء عمولة', 'payout.recorded': 'صرف عمولة', 'landing_page.published': 'نشر صفحة هبوط', 'campaign.activated': 'تفعيل حملة', 'campaign.expired': 'انتهاء حملة' };
  function webhookDialog(ep, events) {
    const name = h('input', { required: true, maxlength: 120, value: ep ? ep.name : '' }); const url = h('input', { required: true, type: 'url', class: 'ltr', placeholder: 'https://…', value: ep ? ep.url : '' });
    const active = h('input', { type: 'checkbox', checked: ep ? ep.active : true }); const rotate = h('input', { type: 'checkbox' });
    const boxes = events.map(e => ({ e, el: h('input', { type: 'checkbox', checked: ep ? ep.events.includes(e) : false }) }));
    dialog(ep ? 'تعديل Webhook' : 'Webhook جديد', [h('label', { class: 'f' }, h('span', null, 'الاسم'), name), h('label', { class: 'f' }, h('span', null, 'رابط الاستقبال (https فقط)'), url),
      h('fieldset', null, h('legend', null, 'الأحداث'), boxes.map(b => h('label', { class: 'check' }, b.el, h('span', null, `${EVT_AR[b.e] || b.e} `, h('span', { class: 'mono small' }, b.e))))),
      h('label', { class: 'check' }, active, h('span', null, 'مفعّل')), ep ? h('label', { class: 'check' }, rotate, h('span', null, 'توليد مفتاح توقيع جديد')) : null],
    async () => { const body = { name: name.value, url: url.value, active: active.checked, events: boxes.filter(b => b.el.checked).map(b => b.e), ...(rotate.checked ? { rotate_secret: true } : {}) };
      const r = ep ? await api('PUT', `/integrations/webhooks/${ep.id}`, body) : await api('POST', '/integrations/webhooks', body);
      if (r.secret) dialog('مفتاح التوقيع', [h('p', null, 'انسخ المفتاح الآن. لن يظهر مرة أخرى.'), h('div', { class: 'msg ok mono' }, r.secret), h('button', { class: 'btn sm', type: 'button', onclick: () => copy(r.secret) }, icon('copy'), 'نسخ')], async () => true, 'تم');
      route(); return r; });
  }
  async function viewIntegrations() {
    dirtyCheck = null;
    const list = await api('GET', '/integrations/webhooks');
    const main = shell('التكاملات', h('button', { class: 'btn primary', type: 'button', onclick: () => webhookDialog(null, list.events) }, icon('plus'), 'Webhook'));
    const out = h('div');
    main.append(out, h('div', { class: 'card' }, h('h2', null, 'Webhooks الصادرة'),
      h('p', { class: 'small muted' }, 'ترسل اللوحة كل حدث مختار إلى رابطك (CRM، Google Sheets عبر Zapier/Make، أنظمة داخلية) بعد حفظ العملية. كل طلب موقّع: X-NX-Signature: t=…,v1=HMAC-SHA256 للنص "t.body" بمفتاحك. الرسائل تحمل المعرّفات فقط بدون بيانات تواصل العميل، ومعرّف الحدث في X-NX-Delivery لمنع التكرار. الفشل يُعاد تلقائيا.'),
      h('table', null, h('thead', null, h('tr', null, ['الاسم', 'الرابط', 'الأحداث', 'أُرسل / فشل', 'الحالة', ''].map(t => h('th', null, t)))),
        h('tbody', null, list.items.length ? list.items.map(ep => h('tr', null, h('td', null, ep.name), h('td', { class: 'mono small' }, ep.url), h('td', { class: 'small' }, ep.events.map(e => EVT_AR[e] || e).join('، ')),
          h('td', null, `${ep.sent} / ${ep.failed}`), h('td', null, badge(ep.active ? 'active' : 'suspended')),
          h('td', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: async () => { const r = await act(() => api('POST', `/integrations/webhooks/${ep.id}/test`), null, out);
              if (r) toast(r.ok ? `وصل (HTTP ${r.response_code})` : `فشل: ${r.error}`, !r.ok); } }, 'اختبار'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => webhookDialog(ep, list.events) }, 'تعديل'),
            h('button', { class: 'btn sm', type: 'button', onclick: async () => { const d = await act(() => api('GET', `/integrations/webhooks/${ep.id}/deliveries`), null, out); if (!d) return;
              dialog(`آخر الإرسالات: ${ep.name}`, h('table', null, h('tbody', null, d.items.length ? d.items.map(x => h('tr', null, h('td', { class: 'mono small' }, x.event_type), h('td', null, badge(x.status === 'sent' ? 'confirmed' : x.status === 'failed' ? 'failed' : 'pending')),
                h('td', { class: 'small' }, `${x.attempts} محاولة${x.response_code ? ` · HTTP ${x.response_code}` : ''}`), h('td', { class: 'small muted' }, x.last_error || fmtDate(x.sent_at)))) : h('tr', null, h('td', { class: 'muted' }, 'لا إرسالات بعد.')))), async () => true, 'إغلاق'); } }, 'السجل'),
            h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (window.confirm('حذف هذا الـ Webhook؟')) act(async () => { const x = await api('DELETE', `/integrations/webhooks/${ep.id}`); route(); return x; }, 'حُذف', out); } }, 'حذف'))))
          : h('tr', null, h('td', { colspan: 6, class: 'muted' }, 'لا يوجد Webhooks.'))))));
    if (can('settings.manage')) main.appendChild(await pixelsCard());
  }
  const PIXELS = [['ga4', 'Google Analytics 4', 'G-XXXXXXXXXX'], ['gtm', 'Google Tag Manager', 'GTM-XXXXXXX'], ['meta', 'Meta Pixel', '1234567890'], ['tiktok', 'TikTok Pixel', 'CXXXXXXXXXXXX'],
    ['snapchat', 'Snap Pixel', 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'], ['x', 'X (Twitter) Pixel', 'o1234'], ['linkedin', 'LinkedIn Insight Tag', '1234567'],
    ['google_verification', 'Google Search Console (رمز التحقق من وسم meta)', 'abc123...'], ['bing_verification', 'Bing Webmaster Tools (رمز msvalidate.01)', '32 حرفاً ورقماً']];
  async function pixelsCard() {
    const px = await api('GET', '/settings/pixels'); const out = h('div');
    const inputs = PIXELS.map(([k, label, ph]) => [k, h('input', { class: 'ltr', placeholder: ph, value: px[k] || '' }), label]);
    return h('div', { class: 'card' }, h('h2', null, 'التتبّع والتحقق من محركات البحث'),
      h('p', { class: 'small muted' }, 'تعمل في صفحات الموقع المنشورة من اللوحة وصفحات /landing. أدوات Google (GA4 وTag Manager) تعمل بوضع الموافقة: لا ملفات ارتباط قبل موافقة الزائر. بكسلات الإعلانات لا تُحمَّل إلا بعد موافقته. عند إرسال نموذج يُرسل حدث Lead لكل أداة مفعّلة. رموز التحقق تُضاف وسم meta في صفحات الموقع، والصق الرمز فقط (قيمة content). اترك الحقل فارغاً لتعطيله.'),
      out, inputs.map(([, el, label]) => h('label', { class: 'f' }, h('span', null, label), el)),
      h('button', { class: 'btn primary', type: 'button', onclick: () => act(() => api('PUT', '/settings/pixels', Object.fromEntries(inputs.map(([k, el]) => [k, el.value.trim()]))), 'حُفظت البكسلات', out) }, 'حفظ'));
  }

  // ==================== content engine: blog and social (owner 6.74) ====================
  // Two pages, each with its own tabs (the owner asked for settings as a tab of the page they control).
  const CT_ST = { planned: ['في الخطة', ''], in_progress: ['قيد الكتابة', 'info'], changes: ['يُعاد تعديله', 'warn'], review: ['ينتظر اعتمادك', 'warn'], approved: ['جاهز في الطابور', 'info'], sending: ['يُرسل الآن', 'info'], scheduled: ['مجدول', 'ok'], published: ['منشور', 'done'], failed: ['فشل', 'bad'], cancelled: ['ملغى', ''] };
  const CT_RUN = { queued: ['بانتظار المنفّذ', 'info'], fired: ['بدأ المنفّذ', 'info'], claimed: ['يعمل الآن', 'info'], done: ['اكتمل', 'ok'], skipped: ['لا يوجد عمل', ''], failed: ['لم يُنجز', 'bad'], missed: ['لم يكتمل في وقته', 'bad'] };
  const CT_CH = { twitter: ['إكس', 'x'], instagram: ['إنستقرام', 'photo'], tiktok: ['تيك توك', 'player-play'], linkedin: ['لينكدإن', 'building'], facebook: ['فيسبوك', 'users'], threads: ['ثريدز', 'message-2'] };
  const CT_CAT = { 'digital-transformation': 'التحول الرقمي', fintech: 'التقنية المالية', 'government-integration': 'الربط الحكومي', compliance: 'الامتثال وحماية البيانات', ecommerce: 'التجارة الإلكترونية', automation: 'الأتمتة', 'customer-experience': 'تجربة العملاء', logistics: 'اللوجستيات والنقل', 'business-growth': 'نمو الأعمال', 'tech-news': 'أخبار التقنية' };
  const CT_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const ctTag = (m, s) => h('span', { class: 'ct-tag ' + ((m[s] || [])[1] || '') }, (m[s] || [s])[0]);
  const ctChan = (c) => h('span', { class: 'ct-chan ' + c }, icon((CT_CH[c] || [])[1] || 'world'), (CT_CH[c] || [c])[0]);
  const RY = (v, o) => new Date(v).toLocaleString('ar-SA-u-nu-latn-ca-gregory', { timeZone: 'Asia/Riyadh', ...o });
  const ctWhen = (v) => (v ? h('bdi', null, RY(v, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })) : '—');
  const ctTime = (v) => h('bdi', { class: 'ct-time' }, RY(v, { hour: 'numeric', minute: '2-digit' }));
  const ctDay = (v) => new Date(new Date(v).getTime() + 3 * 3600e3).toISOString().slice(0, 10);
  const ctDayName = (d) => { const t = ctDay(Date.now()); const n = Math.round((Date.parse(d) - Date.parse(t)) / 864e5); const full = RY(`${d}T12:00:00+03:00`, { weekday: 'long', day: 'numeric', month: 'long' }); return n === 0 ? `اليوم، ${full}` : n === 1 ? `غداً، ${full}` : n === -1 ? `أمس، ${full}` : full; };
  // Date and time are always typed and read as Riyadh time, wherever the browser is.
  const ctLocal = (v) => (v ? new Date(new Date(v).getTime() + 3 * 3600e3).toISOString().slice(0, 16) : '');
  const ctIso = (v) => (v ? `${v}:00+03:00` : null);
  const ctAct = async (fn, msg) => { const r = await act(fn, msg); if (r) route(); return r; };
  const ctBtn = (ic, label, onclick, cls) => h('button', { class: 'btn sm ' + (cls || ''), type: 'button', onclick }, icon(ic), label);

  function ctTabs(base, tabs, cur) { return h('nav', { class: 'tabs', 'aria-label': 'أقسام الصفحة' }, tabs.map(([k, l, n]) => h('a', { href: k ? `${base}?tab=${k}` : base, class: k === cur ? 'on' : '', 'aria-current': k === cur ? 'page' : null }, l, n ? h('span', { class: 'ct-n' }, num(n)) : null))); }

  // «كيف يعمل هذا القسم؟» collapsible explanation per content page (owner, 2026-12-18):
  // professional, collapsed by default so daily work stays uncluttered.
  const ctHow = (sections) => h('details', { class: 'adv ct-how' }, h('summary', null, icon('info-circle'), ' كيف يعمل هذا القسم؟'),
    sections.map(([title, lines]) => h('div', { class: 'ct-how-s' }, h('b', null, title), h('ul', null, lines.map(l => h('li', null, l))))));
  const ctHowBlog = () => ctHow([
    ['الجدولة والتنفيذ', [
      'تُنشأ تشغيلة المدونة يومياً 05:37 بتوقيت الرياض، ويستلمها المساعد المنفّذ عند مروره المجدول، ثم يكتب المقال ويسلّمه.',
      'المنفّذ هو المساعد المثبّت في «الذكاء الاصطناعي والربط» ← اتصالات MCP، ويمكن تغييره من هناك في أي وقت.']],
    ['من أين تأتي المواضيع؟', [
      'من خطة المواضيع المحفوظة في اللوحة، وتظهر في هذه الصفحة وفي تقويم المحتوى، ويأخذ المنفّذ أقدم موضوع مخطط أولاً.',
      'إذا انتهت الخطة، يختار المنفّذ موضوعاً يبحث عنه أصحاب الأعمال في السعودية، يتحقق منه ببحث الويب، ولا يكرر مقالاً موجوداً، ويذكر اختياره في تقرير التشغيلة.',
      'لإضافة موضوع أو تعديله: زر إضافة موضوع في هذه الصفحة أو من تقويم المحتوى.']],
    ['الكتابة والنشر', [
      'يكتب المنفّذ المقال بالعربية والإنجليزية وفق الدليل التحريري المحفوظ في تبويب التعليمات، ويحفظ المسودتين في تطبيق المدونة ثم يسلّمهما عبر اللوحة.',
      'النشر تلقائي 08:00 دون مراجعة حسب الإعداد الحالي، ويمكن تغيير الاعتماد والمواعيد من تبويب الإعدادات.',
      'زر «اكتب مقالاً الآن» يطلب تشغيلة فورية من المنفّذ المثبّت بعد رسالة تأكيد تسمّيه، مع إمكان اختيار مساعد آخر لهذه المرة.']],
    ['إذا توقف المنفّذ', [
      'تبقى التشغيلة منتظرة حتى تنتهي مهلة التنبيه فتُغلق فائتة ويصلك إشعار، والموضوع يبقى في الخطة ولا يضيع.',
      'الحل تغيير المنفّذ المثبّت إلى مساعد يعمل، أو تركه لأي اتصال مؤهل يستلم العمل أولاً. المقالات المجدولة فعلاً تُنشر في موعدها حتى دون منفّذ.']]]);
  const ctHowShare = () => ctHow([
    ['ماذا يفعل هذا القسم؟', [
      'يشارك مقالات المدونة المنشورة على إنستغرام وإكس وتيك توك عبر Buffer، مقالاً واحداً في كل تشغيلة بالترتيب.',
      'التشغيلتان يومياً 10:55 و18:55 بتوقيت الرياض، ويستلمهما المساعد المنفّذ عند مروره المجدول ويجهز نصوص المشاركة وتصاميمها وفق تعليمات هذا القسم المحفوظة في تبويب التعليمات.']],
    ['الجدولة والاستبعاد', [
      'تُجدول المنشورات في Buffer بفاصل لا يقل عن 30 دقيقة عن غيرها حتى لا تتزاحم مع منشورات السوشال ميديا.',
      'يمكن استبعاد مقال من المشاركة من قائمة المقالات أسفل هذه الصفحة، ويظهر المقال التالي في الدور أعلى القائمة.',
      'زر «شارك المقال التالي» يطلب تشغيلة فورية من المنفّذ المثبّت بعد رسالة تأكيد تسمّيه، مع إمكان اختيار مساعد آخر لهذه المرة.']],
    ['إذا توقف المنفّذ', [
      'لا تُجهز مشاركات جديدة حتى يعود منفّذ، وما جُدول في Buffer يخرج في موعده. تغيير المنفّذ المثبّت من «الذكاء الاصطناعي والربط» ← اتصالات MCP.']]]);
  const ctHowSocial = () => ctHow([
    ['من يختار المواضيع؟', [
      'من خطة مواضيع السوشال في هذه الصفحة أولاً: الموضوع المستحق في يومه أو قبله، أو الذي بلا موعد، يُنفَّذ قبل ابتكار موضوع جديد، مع الالتزام بقنواته وركيزته وزاويته. الموضوع بلا قنوات محددة يصلح لأي قناة، وبعد تنفيذه يخرج من الخطة.',
      'إذا لم تغطِّ الخطة كل الأوقات، يبتكر المساعد المنفّذ الباقي كل ليلة داخل إطار دليل المحتوى المحفوظ في تبويب التعليمات.',
      'لإضافة موضوع أو تعديله أو حذفه: قسم خطة مواضيع السوشال في هذه الصفحة، أو تقويم المحتوى حيث تظهر المواضيع المؤرخة في أيامها وغير المؤرخة تحت «مواضيع بلا موعد».',
      'الإطار يشمل ركائز المحتوى ونسبها الأسبوعية، وقاعدة 80% قيمة صافية مقابل 20% كحد أقصى لذكر NX دون إعلانات، وتدوير حلول NX وخدماتها دون تكرار الحل نفسه خلال سبعة أيام.']],
    ['الجدولة والنشر', [
      'التشغيلة ليلية 23:10 بتوقيت الرياض، يستلمها المنفّذ عند مروره ويجهز منشورات الأيام الثلاثة التالية ويجدولها في Buffer، بحد أقصى عشرة منشورات مجدولة لكل قناة.',
      'ثلاثة منشورات يومياً لكل قناة: إكس 07:45 و13:15 و21:30 أيام العمل و13:30 و17:00 و21:30 في نهاية الأسبوع، إنستغرام 13:00 و17:00 و21:00، تيك توك 17:00 و20:30 و22:30 فيديوهات عمودية فقط.',
      'التصميم والصياغة وفق الهوية البصرية وقواعد كل منصة وبوابة الجودة في الدليل، والمنشورات المجدولة والمنشورة تظهر في هذه الصفحة وفي تقويم المحتوى.']],
    ['إذا توقف المنفّذ', [
      'لا تُجهز منشورات جديدة، وما جُدول في Buffer يخرج في موعده حتى تنفد الجدولة. تغيير المنفّذ المثبّت من «الذكاء الاصطناعي والربط» ← اتصالات MCP، وزر «جهّز محتوى الآن» يطلب تشغيلة فورية منه بعد تأكيد يسمّيه.']]]);
  const ctHowCalendar = () => ctHow([
    ['ماذا يعرض التقويم؟', [
      'صورة واحدة لكل أقسام المحتوى: مواضيع المدونة والسوشال المخططة، والمقالات المجدولة والمنشورة، ومنشورات السوشال ومشاركة المقالات بحالاتها، ومنها ما ينتظر اعتمادك.',
      'الموضوع المخطط ليس محتوى مجدولاً: هو فكرة في خطة المدونة أو السوشال تنتظر يومها وينفّذها المساعد المنفّذ أولاً، أما المجدول فمحتوى جاهز بموعد نشر محدد في المدونة أو Buffer. المواضيع بلا موعد أو التي فات موعدها تظهر تحت التقويم في «مواضيع بلا موعد».']],
    ['كيف يعمل التنفيذ؟', [
      'اللوحة تنشئ التشغيلات في مواعيدها ولا تكتب بنفسها؛ المساعد المنفّذ المثبّت يستلمها عند مروره المجدول وينفذها وفق التعليمات المحفوظة في تبويب التعليمات بكل قسم.',
      'المدونة يومياً 05:37 وتنشر 08:00، ومشاركة المقالات 10:55 و18:55، والسوشال 23:10 يجهز جدول ثلاثة أيام قادمة. كل المواعيد بتوقيت الرياض.']],
    ['إذا توقف المنفّذ', [
      'تبقى التشغيلة منتظرة ثم تُغلق فائتة مع إشعار، ومواضيع المدونة والسوشال تبقى في الخطة ولا تضيع. الحل تغيير المنفّذ المثبّت من «الذكاء الاصطناعي والربط» ← اتصالات MCP أو تركه لأي اتصال مؤهل.',
      'ما جُدول فعلاً في المدونة أو Buffer يُنشر في موعده حتى لو توقف كل المساعدين. إعدادات كل قسم وتعليماته في صفحته: المدونة والسوشال ميديا من القائمة الجانبية.']]]);

  function ctStrip(s, o, slim) {
    const last = s.last_run; const ready = (s.counts.scheduled || 0) + (s.counts.approved || 0); const run = last && ['queued', 'fired', 'claimed'].includes(last.status);
    return h('div', { class: 'kpi-grid ct-kpi' + (slim ? ' slim' : '') },
      kpi({ title: 'التشغيل القادم', ic: 'clock', value: s.enabled ? (s.next_run_at ? RY(s.next_run_at, { hour: 'numeric', minute: '2-digit' }) : '—') : 'متوقف', small: !s.enabled, foot: s.enabled ? (s.next_run_at ? ctDayName(ctDay(s.next_run_at)) : 'لا توجد مواعيد') : 'شغّله من الإعدادات', tone: s.enabled ? '' : 'attn' }),
      kpi({ title: 'ينتظر اعتمادك', ic: 'checks', value: num(s.counts.review || 0), tone: s.counts.review ? 'attn' : '', foot: s.counts.review ? 'لن يُنشر قبل موافقتك' : 'لا شيء الآن' }),
      kpi({ title: 'جاهز ومجدول', ic: 'calendar', value: num(ready), foot: s.key === 'blog_social' ? `منشور: ${num(s.counts.published || 0)}` : `في الخطة: ${num((s.counts.planned || 0) + (s.counts.changes || 0))} موضوع` }),
      kpi({ title: run ? 'التشغيل الحالي' : 'آخر تشغيل', ic: 'history', value: last ? (CT_RUN[last.status] || [last.status])[0] : 'لم يعمل بعد', small: true, foot: last ? RY(last.created_at, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '', tone: last && ['failed', 'missed'].includes(last.status) ? 'attn' : '' }));
  }

  // Executor chooser for run-now/create buttons (owner 6.81): the pinned executor is the
  // default and is named explicitly; another eligible connection can take this run only.
  function executorChooser(o) {
    const list = (o && o.executors) || [];
    const pinned = o && o.worker && o.worker.connection_id ? Number(o.worker.connection_id) : null;
    const sel = h('select', null, list.map(e => h('option', { value: String(e.connection_id) },
      `${e.name} (${MCP_CLIENT_AR[e.client_type] || e.client_type})${Number(e.connection_id) === pinned ? '، المنفّذ المثبّت' : ''}`)));
    if (pinned && list.some(e => Number(e.connection_id) === pinned)) sel.value = String(pinned);
    const pinnedName = pinned ? ((list.find(e => Number(e.connection_id) === pinned) || {}).name || (o.worker && o.worker.name)) : null;
    const methodEl = h('p', { class: 'small' });
    const paintMethod = () => { const e = list.find(x => Number(x.connection_id) === Number(sel.value));
      methodEl.textContent = e && e.method === 'instant'
        ? `سيبدأ «${e.name}» فوراً عبر رابط التشغيل المربوط به.`
        : `سينتظر التنفيذ مرور «${e ? e.name : 'المساعد المنفّذ'}» المجدول القادم${o && o.next_pass ? `: ${RY(o.next_pass, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}` : ''}، لأنه لا رابط تشغيل مربوطاً به.`; };
    sel.addEventListener('change', paintMethod); paintMethod();
    const node = h('div', null,
      h('p', { class: 'small' }, pinnedName
        ? `سيتم التواصل مع المنفّذ المثبّت «${pinnedName}» لتنفيذ هذا الطلب. يمكنك اختيار مساعد آخر لهذا الطلب فقط من القائمة.`
        : 'لا يوجد منفّذ مثبّت حالياً. اختر المساعد الذي سيتم التواصل معه لتنفيذ هذا الطلب.'),
      list.length ? fld('المساعد المنفّذ', sel) : h('p', { class: 'msg err' }, 'لا يوجد اتصال مساعد مؤهل لتنفيذ العمل. أنشئ اتصالاً بصلاحية كتابة المحتوى أولاً.'),
      methodEl,
      h('p', { class: 'small muted' }, 'لتغيير المنفّذ المثبّت دائماً: «الذكاء الاصطناعي والربط» ← اتصالات MCP ← بطاقة «المنفّذ والمرور»، وربط رابط التشغيل من بطاقة «البدء الفوري» في الصفحة نفسها.'));
    return { node, list, value: () => (sel.value ? Number(sel.value) : null),
      name: () => { const e = list.find(x => Number(x.connection_id) === Number(sel.value)); return e ? e.name : null; } };
  }
  function ctActions(s, label, o) {
    const busy = s.last_run && ['queued', 'fired', 'claimed'].includes(s.last_run.status);
    return [h('button', { class: 'btn', type: 'button', onclick: async () => { const r = await act(() => api('POST', '/content/sync')); if (r) { toast(r.ok ? 'تم التحديث من المدونة والسوشال ميديا' : r.error, !r.ok); route(); } } }, icon('refresh'), 'تحديث'),
      can('content.write') ? h('button', { class: 'btn primary', type: 'button', disabled: busy || s.setup.length > 0, title: s.setup.length ? 'أكمل الإعداد أولاً' : null, onclick: () => {
        const ch = executorChooser(o);
        dialog(label, [ch.node], async () => {
          if (!ch.list.length) return null;
          const r = await api('POST', `/content/streams/${s.key}/run`, { token_id: ch.value() });
          toast(r.starts === 'now' ? `بدأ «${(r.executor && r.executor.name) || 'المساعد المنفّذ'}» التنفيذ الآن` : `سُجِّل الطلب لدى «${(r.executor && r.executor.name) || ch.name() || 'المساعد المنفّذ'}» وينفّذه عند مروره المجدول القادم`);
          route(); return r;
        }, 'تأكيد التنفيذ');
      } }, icon('bolt'), busy ? (s.last_run.status === 'queued' ? 'بانتظار المنفّذ' : 'يعمل الآن') : label) : null];
  }
  const ctSyncNote = (o) => (o.sync_error ? h('div', { class: 'notice' }, `تعذر التحديث: ${o.sync_error}`) : null);

  // ==================== article editor (owner 6.77) ====================
  // The article is a list of blocks. Each block keeps its own Markdown, and only a block that was touched is written again,
  // so opening and saving never changes the rest. A block the visual editor cannot show exactly is edited as text.
  const AE_LI = /^([-*+]|\d+[.)])\s+/; let aeId = 0;
  function aeSplit(md) {
    const L = String(md || '').replace(/\r\n/g, '\n').split('\n'); const out = []; let buf = []; let fence = null; const push = () => { if (buf.length) out.push(buf.join('\n').replace(/\s+$/, '')); buf = []; };
    L.forEach((l, i) => {
      const f = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(l);
      if (fence) { buf.push(l); if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) { fence = null; push(); } return; }
      if (f) { push(); fence = f[1]; buf.push(l); return; }
      if (!l.trim()) { const n = L.slice(i + 1).find(x => x.trim()); if (buf.length && AE_LI.test(buf[0]) && n !== undefined && (/^\s{2,}\S/.test(n) || AE_LI.test(n))) buf.push(l); else push(); return; }
      if (/^#{1,6}\s/.test(l)) { push(); out.push(l.trim()); return; } buf.push(l); });
    push(); return out;
  }
  const AE_IMG = /^!\[([^\]]*)\]\(\s*([^\s)"<>]+)(?:\s+"([^"]*)")?\s*\)$/; const AE_VID = /^https?:\/\/\S+\.(mp4|webm)(\?\S*)?(\s+https?:\/\/\S+)?$/i; const AE_YT = /^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\/\S+$/;
  function aeType(raw) {
    const L = raw.split('\n'); if (/^\s{0,3}(`{3,}|~{3,})/.test(raw)) return 'raw'; if (L.length === 1 && /^#{2,4}\s+\S|^#{2,4}\s*$/.test(raw)) return 'heading'; if (AE_IMG.test(raw)) return 'image'; if (AE_VID.test(raw) || AE_YT.test(raw)) return 'video'; if (/^(-{3,}|\*{3,}|_{3,})$/.test(raw)) return 'hr';
    if (L.length > 1 && L.every(l => /^\s*\|.*\|\s*$/.test(l)) && /^\s*\|[\s:|-]+\|\s*$/.test(L[1])) return 'table'; if (L.every(l => AE_LI.test(l)) && new Set(L.map(l => /^\d/.test(l))).size === 1) return 'list'; if (L.every(l => /^>\s?/.test(l))) return 'quote';
    return /^\s*<|^#|^\s{4}/.test(raw) || L.some(l => AE_LI.test(l) || /^>|^\s*\|/.test(l)) ? 'raw' : 'text';
  }
  function aeIn(text) { // inline Markdown → nodes
    const f = document.createDocumentFragment(); const re = /\\([*`])|\*\*(?=\S)([^*]+?)\*\*|\*(?=\S)([^*]+?)\*|`([^`]+)`|\[([^\[\]]*)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"([^"]*)")?\)|&lt;/g; let at = 0; let m;
    while ((m = re.exec(text))) { if (m.index > at) f.append(text.slice(at, m.index)); at = re.lastIndex;
      if (m[1]) f.append(m[1]); else if (m[2]) f.append(h('strong', null, aeIn(m[2]))); else if (m[3]) f.append(h('em', null, aeIn(m[3]))); else if (m[4]) f.append(h('code', null, m[4])); else if (m[6]) f.append(h('a', { href: m[6], title: m[7] }, aeIn(m[5]))); else f.append('<'); }
    if (at < text.length) f.append(text.slice(at)); return f;
  }
  function aeOut(node) { // nodes → inline Markdown
    let o = ''; const wrap = (t, x) => { const a = /^(\s*)([\s\S]*?)(\s*)$/.exec(x); return a[2] ? `${a[1]}${t}${a[2]}${t}${a[3]}` : x; };
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { o += n.data.replace(/\u00a0/g, ' ').replace(/[*`]/g, '\\$&').replace(/<(?=[a-zA-Z/!?])/g, '&lt;'); continue; } if (n.nodeType !== 1) continue; const x = n.tagName === 'CODE' ? '' : aeOut(n);
      if (n.tagName === 'BR') o += '\n'; else if (['STRONG', 'B'].includes(n.tagName)) o += wrap('**', x); else if (['EM', 'I'].includes(n.tagName)) o += wrap('*', x); else if (n.tagName === 'CODE') o += `\`${n.textContent}\``; else if (n.tagName === 'A' && n.getAttribute('href')) o += x.trim() ? `[${x}](${n.getAttribute('href')}${n.title ? ` "${n.title}"` : ''})` : x; else o += (n.tagName === 'DIV' || n.tagName === 'P') && o ? `\n${x}` : x;
    } return o;
  }
  const aeExact = (t) => { const d = document.createElement('div'); d.append(aeIn(t)); return aeOut(d) === t; };
  const aeCells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());
  const aeLine = (x) => x.replace(/\s*\n\s*/g, ' ').trim();
  const aeSafe = (x) => x.replace(/^(#{1,6}\s|[-+]\s|>|\|)/, '\\$1').replace(/^(\d+)([.)]\s)/, '$1\\$2');

  async function uploadMedia(f, alt) {
    const q = new URLSearchParams({ filename: f.name, alt_ar: alt || '', alt_en: alt || '' });
    if (f.type.startsWith('image/')) { const url = await new Promise((r) => { const x = new FileReader(); x.onload = () => r(x.result); x.readAsDataURL(f); }); await new Promise((r) => { const i = new Image(); i.onload = () => { q.set('width', i.naturalWidth); q.set('height', i.naturalHeight); r(); }; i.onerror = r; i.src = url; }); }
    const r = await fetch('/api/hub/media/upload?' + q, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f }); const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` })); if (!r.ok || j.ok === false) throw new ApiError(j, r.status); return j;
  }
  /** Pick a file from the library or upload one → done({ url, alt }). */
  function pickMedia(kind, done) {
    const grid = h('div', { class: 'ae-pick' }, h('p', { class: 'muted small' }, 'جارٍ التحميل…')); const alt = h('input', { type: 'text', maxlength: 200, placeholder: kind === 'image' ? 'وصف قصير لما في الصورة' : 'وصف قصير للفيديو' }); const file = h('input', { type: 'file', accept: kind === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm' });
    const take = (x) => { dlg.close(); done(x); };
    const dlg = dialog(kind === 'image' ? 'اختر صورة' : 'اختر فيديو', [can('media.write') ? h('div', { class: 'ae-up' }, h('div', { class: 'nx-grid2' }, fld('رفع ملف جديد', file), fld('الوصف (النص البديل)', alt, 'يقرؤه قارئ الشاشة ومحركات البحث')), ctBtn('upload', 'رفع واستخدام', async () => { const f = file.files[0]; if (!f) { toast('اختر ملفاً أولاً', true); return; } if (kind === 'image' && !alt.value.trim()) { toast('اكتب وصف الصورة', true); alt.focus(); return; } const r = await act(() => uploadMedia(f, alt.value.trim()), 'رُفع الملف'); if (r) take({ url: r.url, alt: alt.value.trim() }); }, 'primary')) : null, grid], async () => true, 'إغلاق');
    api('GET', `/media?kind=${kind}&limit=60`).then(r => grid.replaceChildren(...(r.items.length ? r.items.map(m => h('button', { type: 'button', class: 'ae-pk', title: m.alt_ar || '', onclick: () => take({ url: m.url, alt: m.alt_ar || m.alt_en || '' }) }, kind === 'image' ? h('img', { src: m.url, alt: m.alt_ar || '', loading: 'lazy' }) : h('span', null, icon('player-play'), m.alt_ar || m.url.split('/').pop()))) : [h('p', { class: 'muted small' }, 'المكتبة فارغة. ارفع أول ملف.')]))).catch(() => grid.replaceChildren(h('p', { class: 'muted small' }, 'المكتبة غير متاحة لحسابك.')));
  }
  function ctNewArticle() {
    const t = h('input', { type: 'text', required: true, maxlength: 200, placeholder: 'كيف تختار بوابة دفع لمتجرك؟' }); const s = h('input', { type: 'text', class: 'ltr', dir: 'ltr', required: true, maxlength: 80, pattern: '[a-z0-9]+(-[a-z0-9]+)*', placeholder: 'payment-gateway-guide' }); const c = h('select', { required: true }, h('option', { value: '' }, 'اختر'), Object.entries(CT_CAT).map(([k, v]) => h('option', { value: k }, v)));
    dialog('مقال جديد أكتبه بنفسي', [fld('العنوان', t, null, true), fld('الرابط بالإنجليزية', s, 'كلمات إنجليزية بينها شرطة. يظهر في عنوان الصفحة ولا يُفضّل تغييره بعد النشر.', true), fld('التصنيف', c, null, true)], async () => { const r = await api('POST', '/content/articles', { title: t.value, slug: s.value, category: c.value }); location.hash = `#/content/article/${r.slug}`; return r; }, 'ابدأ الكتابة');
  }
  const AE_MISS = { description: 'الوصف في قوقل', summary: 'الملخص', cover: 'صورة الغلاف', text: 'نص المقال' };

  async function viewArticle(slug) {
    dirtyCheck = null; let st = await api('GET', `/content/articles/${slug}`); const qs = new URLSearchParams(location.hash.split('?')[1] || ''); let lang = qs.get('lang') === 'en' ? 'en' : st.langs.ar ? 'ar' : 'en';
    const main = shell('محرر المقال', [h('a', { class: 'btn', href: '#/content/blog' }, icon('arrow-right'), 'المدونة')]); main.classList.add('ct-page', 'ae'); const W = {}; // W[lang] = working copy
    const load = (l, src) => { const v = src || st.langs[l] || { fields: { title: '', category: (st.langs.ar || st.langs.en).fields.category, cover: (st.langs.ar || st.langs.en).fields.cover }, body: '' }; W[l] = { f: clone(v.fields), b: aeSplit(v.body).map(raw => ({ id: ++aeId, raw })) }; return W[l]; };
    const body = (w) => w.b.map(x => x.raw).filter(x => x.trim()).join('\n\n'); const snap = (w) => JSON.stringify([w.f, body(w)]); for (const l of ['ar', 'en']) { load(l); W[l].saved = snap(W[l]); }
    const dirty = (l) => snap(W[l]) !== W[l].saved; dirtyCheck = () => dirty('ar') || dirty('en'); const key = (l) => `nxart:${slug}:${l}`; const keep = (fn, d) => { try { return fn(); } catch (_) { return d; } };
    const ro = !st.can_write || st.busy || false; const hist = []; let focus = null; let timer = null;
    const root = h('div'); main.appendChild(root); const w = () => W[lang]; const cur = () => st.langs[lang]; const published = () => cur() && cur().status === 'published'; const locked = () => ro || (published() && !st.can_publish);

    // ---- what is still missing, counted while writing ----
    const checks = () => { const f = w().f; const t = body(w()); const r = st.rules; const links = [...t.matchAll(/\]\((https?:\/\/[^)\s]+|\/[^)\s]+)/g)].map(m => m[1]).filter(u => !u.startsWith(st.media_url)); const inside = links.filter(u => u.startsWith('/') || /^https:\/\/(www\.)?nx\.sa\//.test(u)); const imgs = [...t.matchAll(/!\[([^\]]*)\]\(/g)]; const words = t.replace(/[#>*_`|-]/g, ' ').split(/\s+/).filter(Boolean).length; const all = [f.title, f.description, f.summary, ...(f.takeaways || []), ...(f.faq || []).flatMap(x => [x.q, x.a]), t].join('\n'); const bad = (r.forbidden_words || []).find(x => x && all.toLowerCase().includes(x.toLowerCase())); const dl = (f.description || '').length;
      return [[f.title && f.title.length <= 70, `العنوان واضح وأقل من 70 حرفاً (${num((f.title || '').length)})`], [dl >= 110 && dl <= 170, `وصف قوقل بين 110 و170 حرفاً (${num(dl)})`], [!!f.summary, 'ملخص يجيب عن السؤال الرئيسي'], [f.cover && f.coverAlt, 'غلاف مع وصفه'], [words >= r.min_words, `${num(r.min_words)} كلمة على الأقل (${num(words)})`], [imgs.length >= 2 && imgs.every(m => m[1].trim()), `صورتان داخل المقال مع وصفهما (${num(imgs.length)})`], [new Set(links.filter(u => !inside.includes(u))).size >= r.min_sources, `مصادر خارجية: ${num(r.min_sources)} على الأقل`], [inside.length >= 2, `رابطان لصفحات الموقع (${num(inside.length)})`], [(f.takeaways || []).length >= 3, 'ثلاث نقاط رئيسية'], [(f.faq || []).length >= 3, 'ثلاثة أسئلة شائعة'], [!/[–—]/.test(all) && !bad, bad ? `احذف العبارة الممنوعة: ${bad}` : 'بدون شرطات طويلة']]; };
    const scoreBox = h('div'); const bar = h('div', { class: 'ae-bar' });
    const paintScore = () => { const c = checks(); const ok = c.filter(x => x[0]).length; const p = Math.round(ok / c.length * 100); const svg = cdRing({}, ok === c.length ? 'circle-check' : 'clipboard-list'); const ring = document.createElementNS(SVGNS, 'circle'); for (const [k, v] of Object.entries({ cx: 20, cy: 20, r: 17, fill: 'none', pathLength: 100, class: 'fg', 'stroke-dasharray': 100, 'stroke-dashoffset': 100 - p, transform: 'rotate(-90 20 20)' })) ring.setAttribute(k, String(v)); svg.firstChild.appendChild(ring);
      const left = c.filter(x => !x[0]); scoreBox.replaceChildren(h('div', { class: 'ae-score' }, svg, h('div', null, h('b', null, ok === c.length ? 'المقال جاهز' : `الجاهزية ${num(p)}%`), h('span', { class: 'small muted' }, left.length ? `بقي ${num(left.length)} من ${num(c.length)}` : 'كل الفحوصات مكتملة'))), ...(left.length ? [h('ul', { class: 'ae-checks' }, left.map(x => h('li', null, icon('point'), x[1])))] : [])); };
    const changed = () => { paintBar(); clearTimeout(timer); timer = setTimeout(() => { paintScore(); if (dirty(lang)) keep(() => localStorage.setItem(key(lang), JSON.stringify({ at: Date.now(), base: cur() ? cur().base : null, f: w().f, body: body(w()) }))); else keep(() => localStorage.removeItem(key(lang))); }, 500); };
    const mark = () => { const s = JSON.stringify([w().f, w().b.map(x => x.raw)]); if (hist[hist.length - 1] !== s) { hist.push(s); if (hist.length > 60) hist.shift(); } };
    const undo = () => { const now = JSON.stringify([w().f, w().b.map(x => x.raw)]); let s = hist.pop(); while (s === now) s = hist.pop(); if (!s) { toast('لا يوجد ما يُتراجع عنه'); return; } const [f, b] = JSON.parse(s); w().f = f; w().b = b.map(raw => ({ id: ++aeId, raw })); draw(); };

    // ---- blocks ----
    const doc = h('div', { class: 'ae-doc' });
    const edit = (tag, cls, md, save, o = {}) => { const el = h(tag, { class: `ae-e ${cls || ''}`, contenteditable: locked() ? null : 'true', role: 'textbox', 'data-ph': o.ph, 'aria-label': o.label || o.ph || 'نص' }); el.append(aeIn(md)); let first = true;
      el.addEventListener('focus', () => { first = true; }); el.addEventListener('beforeinput', () => { if (first) { mark(); first = false; } }); el.addEventListener('input', () => { if (!el.textContent.trim() && !el.querySelector('br')) clear(el); save(aeOut(el)); changed(); }); el.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
      el.addEventListener('paste', (e) => { e.preventDefault(); const t = e.clipboardData.getData('text/plain').replace(/\r\n/g, '\n'); const parts = t.split(/\n{2,}/).map(x => x.trim()).filter(Boolean); document.execCommand('insertText', false, o.split ? (parts[0] || '') : t.replace(/\s*\n\s*/g, ' ')); if (o.split && parts.length > 1) { mark(); const i = w().b.indexOf(o.block); w().b.splice(i + 1, 0, ...parts.slice(1).map(x => ({ id: ++aeId, raw: aeSafe(x.replace(/[*`]/g, '\\$&').replace(/<(?=[a-zA-Z/!?])/g, '&lt;')) }))); drawDoc(); changed(); } });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && o.enter) { e.preventDefault(); o.enter(el); } else if (e.key === 'Enter' && e.shiftKey && o.split) { e.preventDefault(); document.execCommand('insertLineBreak'); } else if (e.key === 'Backspace' && o.split && !el.textContent) { e.preventDefault(); drop(o.block, true); } }); return el; };
    const tail = (el) => { const s = window.getSelection(); if (!s.rangeCount) return ''; const r = s.getRangeAt(0); r.deleteContents(); const e = document.createRange(); e.selectNodeContents(el); e.setStart(r.endContainer, r.endOffset); const d = document.createElement('div'); d.append(e.extractContents()); return aeOut(d).trim(); };
    const insert = (raws, after) => { mark(); const at = after ? w().b.indexOf(after) + 1 : focus && w().b.includes(focus) ? w().b.indexOf(focus) + 1 : w().b.length; const nb = raws.map(raw => ({ id: ++aeId, raw })); w().b.splice(at, 0, ...nb); drawDoc(nb[0]); changed(); };
    const drop = (b, back) => { mark(); const i = w().b.indexOf(b); w().b.splice(i, 1); drawDoc(back && i ? w().b[i - 1] : null, true); changed(); };
    const shift = (b, d) => { const i = w().b.indexOf(b); if (i + d < 0 || i + d >= w().b.length) return; mark(); w().b.splice(i, 1); w().b.splice(i + d, 0, b); drawDoc(b); changed(); };
    const rawBox = (b, why) => { const t = h('textarea', { class: 'ae-raw', rows: Math.min(18, b.raw.split('\n').length + 1), dir: 'auto', value: b.raw, readonly: locked(), onfocus: mark, oninput: () => { b.raw = t.value; changed(); } }); return h('div', null, h('p', { class: 'small muted' }, why || 'تنسيق خاص، يُعدَّل كنص.'), t); };
    const blockBody = (b) => { const t = b.kind || aeType(b.raw); const set = (v) => { b.raw = v; };
      if (t === 'heading') { const m = /^(#{2,4})\s*(.*)$/.exec(b.raw); let lv = m[1]; if (!aeExact(m[2])) return rawBox(b); const el = edit(`h${lv.length}`, '', m[2], (x) => set(`${lv} ${aeLine(x)}`), { ph: lv.length === 2 ? 'عنوان رئيسي' : 'عنوان فرعي', enter: () => insert([''], b) }); return el; }
      if (t === 'text') { if (!aeExact(b.raw)) return rawBox(b, 'فقرة فيها تنسيق خاص، تُعدَّل كنص.'); return edit('p', '', b.raw, (x) => set(aeSafe(x.trim())), { ph: 'اكتب هنا…', split: true, block: b, enter: (el) => { mark(); const rest = tail(el); set(aeSafe(aeOut(el).trim())); insert([rest ? aeSafe(rest) : ''], b); } }); }
      if (t === 'quote') { const x = b.raw.split('\n').map(l => l.replace(/^>\s?/, '')).join('\n'); if (!aeExact(x)) return rawBox(b); return edit('blockquote', '', x, (v) => set(v.trim().split('\n').map(l => `> ${l}`.trim()).join('\n')), { ph: 'اقتباس', enter: () => insert([''], b) }); }
      if (t === 'list') { const L = b.raw.split('\n'); const num1 = /^\d/.test(L[0]); const mk = num1 ? null : L[0][0]; const its = L.map(l => l.replace(AE_LI, '')); if (!its.every(aeExact)) return rawBox(b); const box = h(num1 ? 'ol' : 'ul', { class: 'ae-list' }); const write = () => { b.raw = [...box.children].map((li, i) => `${num1 ? `${i + 1}.` : mk} ${aeLine(aeOut(li.firstChild))}`).join('\n'); };
        const row = (md) => { const li = h('li'); const el = edit('div', '', md, write, { ph: 'نقطة', enter: (x) => { if (!x.textContent.trim()) { mark(); if (box.children.length > 1) { li.remove(); write(); } insert([''], b); return; } mark(); const n = row(tail(x)); li.after(n); write(); changed(); n.firstChild.focus(); } }); el.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !el.textContent && box.children.length > 1) { e.preventDefault(); mark(); const p = li.previousElementSibling || li.nextElementSibling; li.remove(); write(); changed(); p.firstChild.focus(); } }); li.append(el); return li; }; its.forEach(x => box.append(row(x))); return box; }
      if (t === 'table') { let R = b.raw.split('\n').map(aeCells); const n = R[0].length; if (!R.every(r => r.length === n) || !R.flat().every(aeExact)) return rawBox(b, 'جدول بتنسيق خاص، يُعدَّل كنص.'); let sep = R[1]; const line = b.raw.split('\n')[1]; R = [R[0], ...R.slice(2)]; const box = h('div', { class: 'ae-tbl' }); let at = [0, 0]; const write = () => { const row = (r) => `| ${r.join(' | ')} |`; b.raw = [row(R[0]), sep.join() === aeCells(line).join() ? line : row(sep), ...R.slice(1).map(row)].join('\n'); };
        const paint = () => box.replaceChildren(h('table', null, h('tbody', null, R.map((r, i) => h('tr', null, r.map((c, j) => { const el = edit(i ? 'td' : 'th', '', c, (x) => { R[i][j] = aeLine(x).replace(/(?<!\\)\|/g, '\\|'); write(); }, { ph: i ? '' : 'عنوان', label: `صف ${i + 1} عمود ${j + 1}` }); el.addEventListener('focus', () => { at = [i, j]; }); return el; }))))), ...(locked() ? [] : [h('div', { class: 'row ae-tools' }, [['plus', 'صف', () => R.splice(at[0] + 1, 0, sep.map(() => ''))], ['plus', 'عمود', () => { R.forEach(r => r.splice(at[1] + 1, 0, '')); sep.splice(at[1] + 1, 0, '---'); }], ['x', 'حذف الصف', () => { if (at[0] && R.length > 2) R.splice(at[0], 1); else toast('لا يمكن حذف هذا الصف', true); }], ['x', 'حذف العمود', () => { if (sep.length > 2) { R.forEach(r => r.splice(at[1], 1)); sep.splice(at[1], 1); at[1] = 0; } else toast('أقل عدد عمودان', true); }]].map(([ic, l, fn]) => ctBtn(ic, l, () => { mark(); fn(); write(); paint(); changed(); })))])); paint(); return box; }
      if (t === 'image') { let [, alt, url, cap] = AE_IMG.exec(b.raw); const clean = (x) => x.replace(/[\[\]"]/g, '').trim(); const write = () => { b.raw = `![${clean(alt)}](${url}${cap && clean(cap) ? ` "${clean(cap)}"` : ''})`; }; const img = h('img', { src: url, alt, loading: 'lazy' }); const i1 = h('input', { type: 'text', value: alt, placeholder: 'وصف الصورة لمن لا يراها', disabled: locked(), onfocus: mark, oninput: () => { alt = i1.value; write(); changed(); } }); const i2 = h('input', { type: 'text', value: cap || '', placeholder: 'تعليق يظهر تحت الصورة (اختياري)', disabled: locked(), onfocus: mark, oninput: () => { cap = i2.value; write(); changed(); } });
        return h('figure', { class: 'ae-fig' }, img, locked() ? null : ctBtn('photo', 'استبدال', () => pickMedia('image', (m) => { mark(); url = m.url; if (m.alt) { alt = m.alt; i1.value = alt; } img.src = url; write(); changed(); })), h('div', { class: 'nx-grid2' }, i1, i2)); }
      if (t === 'video') { const u = b.raw.split(/\s+/)[0]; return h('div', { class: 'ae-fig' }, AE_VID.test(b.raw) ? h('video', { src: u, controls: true, preload: 'metadata' }) : h('a', { class: 'ae-yt', href: u, target: '_blank', rel: 'noopener' }, icon('player-play'), 'فيديو يوتيوب: ', h('bdi', null, u))); }
      if (t === 'hr') return h('hr'); return rawBox(b);
    };
    const blockEl = (b) => h('div', { class: 'ae-b', 'data-id': b.id, onfocusin: () => { focus = b; } }, locked() ? null : h('div', { class: 'ae-ctl' }, [['chevron-up', 'تحريك لأعلى', () => shift(b, -1)], ['chevron-down', 'تحريك لأسفل', () => shift(b, 1)], ['trash', 'حذف', () => drop(b)]].map(([ic, l, fn]) => h('button', { type: 'button', title: l, 'aria-label': l, onclick: fn }, icon(ic)))), blockBody(b));
    const drawDoc = (to, end) => { if (!w().b.length) w().b.push({ id: ++aeId, raw: '' }); doc.replaceChildren(...w().b.map(blockEl)); if (to) { const el = doc.querySelector(`[data-id="${to.id}"] [contenteditable],[data-id="${to.id}"] textarea,[data-id="${to.id}"] input`); if (el) { el.focus(); if (end && el.isContentEditable) { const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } } } };

    // ---- toolbar ----
    const inText = () => { const s = window.getSelection(); const n = s.rangeCount && s.anchorNode; const el = n && (n.nodeType === 1 ? n : n.parentElement); return el && el.closest('.ae-e') && doc.contains(el) ? el : null; };
    const cmd = (c) => { if (!inText()) { toast('حدد النص أولاً', true); return; } document.execCommand(c); };
    const linkIt = () => { const el = inText(); const s = window.getSelection(); const a = el && el.closest('a'); if (!el || (s.isCollapsed && !a)) { toast('حدد الكلمات التي تريد ربطها', true); return; } const r = s.getRangeAt(0).cloneRange(); if (a) r.selectNodeContents(a); const host = el.closest('.ae-e');
      const u = h('input', { type: 'text', class: 'ltr', dir: 'ltr', value: a ? a.getAttribute('href') : '', placeholder: `https://… أو /${lang}/services/` }); const back = () => { host.focus(); s.removeAllRanges(); s.addRange(r); };
      const d = dialog('رابط', [fld('العنوان', u, 'صفحة من موقعك تبدأ بـ / أو رابط كامل لمصدر خارجي. اتركه فارغاً لإزالة الرابط.')], async () => { const v = u.value.trim(); if (v && !/^(https?:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]*|#\S+|mailto:\S+)$/i.test(v)) throw new Error('اكتب رابطاً كاملاً يبدأ بـ https:// أو صفحة تبدأ بـ /'); d.addEventListener('close', () => { back(); mark(); if (v) document.execCommand('createLink', false, v); else document.execCommand('unlink'); host.dispatchEvent(new Event('input')); }, { once: true }); return true; }, 'حفظ الرابط'); u.focus(); };
    const tools = () => h('div', { class: 'ae-tb', role: 'toolbar', 'aria-label': 'أدوات التحرير' }, [['عريض', 'B', () => cmd('bold')], ['مائل', 'I', () => cmd('italic')]].map(([l, x, fn]) => h('button', { type: 'button', title: l, 'aria-label': l, class: 'ae-t' + x, onmousedown: (e) => e.preventDefault(), onclick: fn }, x)), h('button', { type: 'button', title: 'رابط', 'aria-label': 'رابط', onmousedown: (e) => e.preventDefault(), onclick: linkIt }, icon('link')), h('i', { class: 'ae-sep' }),
      [['plus', 'فقرة', () => insert([''])], ['tag', 'عنوان', () => insert(['## '])], ['photo', 'صورة', () => pickMedia('image', (m) => insert([`![${(m.alt || '').replace(/[\[\]"]/g, '')}](${m.url})`]))], ['list-details', 'قائمة', () => insert(['- '])], ['layout-grid', 'جدول', () => insert(['| البند | التفاصيل |\n| --- | --- |\n|  |  |\n|  |  |'])], ['message-2', 'اقتباس', () => insert(['> '])], ['player-play', 'فيديو', () => pickMedia('video', (m) => insert([m.url]))]].map(([ic, l, fn]) => h('button', { type: 'button', onclick: fn }, icon(ic), h('span', null, l))), h('span', { class: 'spacer' }), h('button', { type: 'button', onclick: undo }, icon('history'), h('span', null, 'تراجع')));

    // ---- save, preview, publish ----
    const reload = async (r) => { st = r; const other = lang === 'ar' ? 'en' : 'ar'; const held = dirty(other) ? W[other] : null; load(lang); W[lang].saved = snap(W[lang]); keep(() => localStorage.removeItem(key(lang))); if (!held) { load(other); W[other].saved = snap(W[other]); } draw(); };
    const save = async () => { const r = await act(() => api('PUT', `/content/articles/${slug}/${lang}`, { base: cur() ? cur().base : null, fields: w().f, body: body(w()) }), null); if (!r) return false; const live = cur() && cur().live; await reload(r); toast(live ? 'حُفظ وظهر في الموقع' : 'حُفظ'); return true; };
    const saveAsk = () => (cur() && cur().live && !confirm('المقال منشور، وسيظهر التعديل للزوار مباشرة. النسخة الحالية تبقى في النسخ السابقة. متابعة؟') ? false : save());
    const preview = async () => { const t = window.open('', '_blank'); const r = await act(() => api('POST', `/content/articles/${slug}/${lang}/preview`, { fields: w().f, body: body(w()) })); if (!r) { if (t) t.close(); return; } if (t) { t.opener = null; t.location = r.url; } else location.assign(r.url); };
    const publish = () => { const now = h('input', { type: 'radio', name: 'pw', checked: true }); const later = h('input', { type: 'radio', name: 'pw' }); const at = h('input', { type: 'datetime-local', value: ctLocal((st.item && st.item.publish_at && new Date(st.item.publish_at) > new Date() && st.item.publish_at) || `${ctDay(Date.now() + 864e5)}T${st.rules.publish_time}:00+03:00`), onfocus: () => { later.checked = true; } }); const left = checks().filter(x => !x[0]); const ls = ['ar', 'en'].filter(l => st.langs[l] || dirty(l));
      dialog('نشر المقال', [left.length ? h('div', { class: 'notice' }, h('b', null, `بقي ${num(left.length)} من فحوصات الجاهزية`), h('ul', { class: 'small' }, left.slice(0, 5).map(x => h('li', null, x[1])))) : null, h('p', { class: 'small muted' }, ls.length === 2 ? 'تُنشر النسختان العربية والإنجليزية معاً.' : `تُنشر النسخة ${ls[0] === 'ar' ? 'العربية' : 'الإنجليزية'} فقط، لأن الأخرى غير موجودة.`), h('label', { class: 'check' }, now, h('span', null, 'الآن')), h('label', { class: 'check' }, later, h('span', null, 'في موعد محدد (توقيت الرياض)')), at], async () => {
        for (const l of ['ar', 'en']) if (dirty(l)) { const keepLang = lang; lang = l; const okSave = await save(); lang = keepLang; if (!okSave) throw new Error('احفظ التعديلات أولاً'); }
        try { const r = await api('POST', `/content/articles/${slug}/publish`, later.checked ? { publish_at: ctIso(at.value) } : {}); toast(later.checked ? 'جُدول المقال' : 'نُشر المقال'); await reload(r); return r; } catch (e) { if (e.code === 'incomplete') throw new Error(`أكمل أولاً: ${(e.details || []).map(x => { const [l, k] = x.split('.'); return `${AE_MISS[k] || k} (${l === 'ar' ? 'العربي' : 'الإنجليزي'})`; }).join('، ')}`); throw e; } }, 'نشر'); };
    const useCopy = (l, x) => { mark(); lang = l; const keepF = W[l].f; const s = W[l].saved; load(l, { fields: { ...keepF, ...x.fields }, body: x.body }); W[l].saved = s; draw(); changed(); };
    const versions = async () => { const r = await act(() => api('GET', `/content/articles/${slug}/${lang}/versions`)); if (!r) return; const l = lang; const when = (v) => { const m = /^(\d{4})-?(\d\d)-?(\d\d)T(\d\d)-?(\d\d)/.exec(v.version); return m ? RY(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z`, { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }) : v.version; };
      const d = dialog('النسخ السابقة', r.items.length ? h('div', { class: 'ct-list' }, r.items.map(v => { const box = h('div', { class: 'ct-run-b' }); return h('details', { class: 'ct-run', ontoggle: async (e) => { if (!e.target.open || box.firstChild) return; box.append('جارٍ التحميل…'); const x = await act(() => api('GET', `/content/articles/${slug}/${l}/versions/${v.version}`)); if (!x) return; box.replaceChildren(h('p', { class: 'small muted' }, 'الأخضر موجود في تلك النسخة، والأحمر موجود الآن.'), ctDiff(body(W[l]), x.body), ctBtn('repeat', 'استخدم هذه النسخة', () => { d.close(); useCopy(l, x); toast('صارت في المحرر. راجعها ثم احفظ'); }, 'primary')); } }, h('summary', null, h('b', null, h('bdi', null, when(v)))), box); })) : h('p', { class: 'muted' }, 'تظهر هنا نسخة من المقال قبل كل حفظ.'), async () => true, 'إغلاق'); };
    const ask = () => { const missing = !cur(); const t = h('textarea', { rows: 4, dir: 'rtl', value: missing ? `اكتب النسخة ${lang === 'en' ? 'الإنجليزية' : 'العربية'} من المقال بأسلوب أصلي، وليس ترجمة حرفية.` : '', placeholder: 'مثال: قصّر المقدمة، وأضف مثالاً لمتجر صغير.' }); if (dirty(lang)) { toast('احفظ تعديلاتك أولاً حتى يعمل المساعد المنفّذ عليها', true); return; }
      dialog('اطلب من المساعد المنفّذ تعديلاً', [h('p', { class: 'small muted' }, 'يرجع لك كاقتراح تقارنه بالحالي، ولا يتغير المقال إلا إذا قبلته وحفظته.'), fld('وش تبغى يتعدل؟', t, null, true)], async () => { await api('POST', '/commands', { kind: 'edit', slug, text: t.value, langs: [lang] }); toast('وصل طلبك'); await reload(await api('GET', `/content/articles/${slug}`)); return true; }, 'إرسال'); };
    const proposal = () => { const p = st.proposal; const d = dialog('اقتراح المساعد المنفّذ', [h('p', { class: 'small muted' }, `طلبك: ${p.asked}`), p.edits.map(e => h('section', { class: 'ae-prop' }, h('h3', null, e.lang === 'ar' ? 'النسخة العربية' : 'النسخة الإنجليزية'), e.summary ? h('p', null, e.summary) : null, st.langs[e.lang] && e.base !== st.langs[e.lang].base ? h('div', { class: 'notice' }, 'المقال تغيّر بعد هذا الاقتراح. قارن جيداً قبل القبول.') : null, Object.entries(e.fields).map(([k, v]) => h('p', { class: 'small' }, h('b', null, `${({ title: 'العنوان', description: 'وصف قوقل', summary: 'الملخص', takeaways: 'النقاط الرئيسية', faq: 'الأسئلة الشائعة', tags: 'الوسوم', category: 'التصنيف', coverAlt: 'وصف الغلاف', cta: 'الدعوة للتواصل' })[k] || k}: `), h('span', { dir: 'auto' }, typeof v === 'string' ? v : JSON.stringify(v)))), ctDiff(st.langs[e.lang] ? st.langs[e.lang].body : '', e.body))),
      h('div', { class: 'row' }, ctBtn('check', 'قبول في المحرر', async () => { if (p.edits.some(e => dirty(e.lang)) && !confirm('عندك تعديلات غير محفوظة ستُستبدل. متابعة؟')) return; if (!await act(() => api('POST', `/content/articles/${slug}/proposals/${p.run_id}/decide`, { accept: true }))) return; d.close(); st.proposal = null; p.edits.forEach(e => useCopy(e.lang, e)); toast('صار في المحرر. راجعه ثم احفظ'); }, 'primary'), ctBtn('x', 'رفض', async () => { if (await act(() => api('POST', `/content/articles/${slug}/proposals/${p.run_id}/decide`, { accept: false }), 'رُفض الاقتراح')) { d.close(); st.proposal = null; draw(); } }))], async () => true, 'إغلاق'); };

    // ---- page ----
    function paintBar() { const c = cur(); const sch = c && c.status === 'published' && !c.live; const d = dirty(lang);
      clear(bar); add(bar, [h('div', { class: 'ae-langs', role: 'tablist' }, [['ar', 'العربي'], ['en', 'English']].map(([l, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(l === lang), class: l === lang ? 'on' : '', onclick: () => { if (l !== lang) { lang = l; hist.length = 0; focus = null; draw(); } } }, t, st.langs[l] ? null : h('small', null, 'غير موجود'), dirty(l) ? h('i', { class: 'ae-dot', title: 'غير محفوظ' }) : null))),
        h('span', { class: 'ct-tag ' + (c && c.live ? 'ok' : sch ? 'info' : 'warn') }, !c ? 'لم تُكتب' : c.live ? 'منشور' : sch ? 'مجدول' : 'مسودة'), sch ? cdChip(c.date) : null, h('span', { class: 'small muted ae-state' }, d ? 'تعديلات غير محفوظة' : c ? 'محفوظ' : ''), h('span', { class: 'spacer' }),
        h('div', { class: 'ae-acts' }, c ? h('button', { class: 'btn', type: 'button', onclick: versions }, icon('history'), h('span', null, 'النسخ')) : null, st.can_write ? h('button', { class: 'btn', type: 'button', onclick: preview }, icon('eye'), h('span', null, 'معاينة')) : null, locked() ? null : h('button', { class: 'btn' + (c && c.live ? ' primary' : ''), type: 'button', disabled: !d, onclick: saveAsk }, icon('check'), c && c.live ? 'حفظ ونشر التعديل' : 'حفظ'), st.can_publish && !ro && (!c || !c.live) ? h('button', { class: 'btn primary', type: 'button', onclick: publish }, icon('send'), sch ? 'تغيير الموعد' : 'نشر') : null)]); }
    const side = () => { const f = w().f; const dis = locked(); const inp = (k, tag, o = {}) => { const el = h(tag, { ...(tag === 'input' ? { type: 'text' } : {}), dir: lang === 'ar' ? 'rtl' : 'ltr', disabled: dis, value: f[k] || '', ...o, onfocus: mark, oninput: () => { f[k] = el.value; changed(); if (o.then) o.then(); } }); return el; }; const card = (t, ...k) => h('section', { class: 'card ae-card' }, h('h2', null, t), k);
      const gT = h('b'); const gD = h('p'); const goog = () => { gT.textContent = f.title || 'العنوان'; gD.textContent = f.description || 'الوصف يظهر هنا.'; }; const cov = h('div', { class: 'ae-cover' }); const covP = () => cov.replaceChildren(f.cover ? h('img', { src: f.cover, alt: f.coverAlt || '' }) : h('span', { class: 'muted small' }, 'لا يوجد غلاف. المقاس المناسب 1200×630'), ...(dis ? [] : [ctBtn('photo', f.cover ? 'استبدال' : 'اختيار غلاف', () => pickMedia('image', (m) => { mark(); f.cover = m.url; if (m.alt) f.coverAlt = m.alt; changed(); drawSide(); }))]));
      const rows = (k, make, empty, label) => { const box = h('div', { class: 'ae-rows' }); const p = () => box.replaceChildren(...(f[k] || []).map((x, i) => h('div', { class: 'ae-row' }, make(x, i), dis ? null : h('button', { type: 'button', class: 'btn sm', 'aria-label': 'حذف', onclick: () => { mark(); f[k].splice(i, 1); p(); changed(); } }, icon('x')))), ...(dis ? [] : [ctBtn('plus', label, () => { mark(); f[k] = [...(f[k] || []), clone(empty)]; p(); changed(); const e = box.querySelectorAll('textarea,input'); if (e.length) e[e.length - 1].focus(); })])); p(); return box; }; const L1 = (get, set, o = {}) => { const el = h('textarea', { rows: o.rows || 2, dir: lang === 'ar' ? 'rtl' : 'ltr', disabled: dis, placeholder: o.ph, value: get(), onfocus: mark, oninput: () => { set(el.value); changed(); } }); return el; };
      const cat = h('select', { disabled: dis, onchange: () => { mark(); f.category = cat.value; changed(); } }, Object.entries(CT_CAT).map(([k, v]) => h('option', { value: k }, v))); cat.value = f.category; const tags = h('input', { type: 'text', dir: lang === 'ar' ? 'rtl' : 'ltr', disabled: dis, value: (f.tags || []).join('، '), oninput: () => { f.tags = tags.value.split(/[،,]/).map(x => x.trim()).filter(Boolean); changed(); } }); const ctaV = (k) => { const el = h('input', { type: 'text', disabled: dis, dir: k === 'href' ? 'ltr' : lang === 'ar' ? 'rtl' : 'ltr', value: (f.cta || {})[k] || '', oninput: () => { f.cta = { ...(f.cta || {}), [k]: el.value }; if (!Object.values(f.cta).some(Boolean)) f.cta = null; changed(); } }); return el; };
      covP(); goog(); const asking = st.asking ? h('p', { class: 'small muted' }, `طلبك رقم ${num(st.asking)} عند المساعد المنفّذ. `, h('a', { href: '#/commands' }, 'متابعته')) : null;
      return [h('section', { class: 'card ae-card' }, scoreBox), st.can_write && !st.busy ? h('section', { class: 'card ae-card ae-ai' }, h('h2', null, icon('sparkles'), 'مساعدة المساعد المنفّذ'), st.proposal ? [h('p', null, 'فيه اقتراح جاهز ينتظر مراجعتك.'), ctBtn('eye', 'راجع الاقتراح', proposal, 'primary')] : asking || [h('p', { class: 'small muted' }, 'اختيارية. ترجع لك كاقتراح، وأنت تقرر.'), ctBtn('sparkles', cur() ? 'اطلب تعديلاً' : 'اطلب كتابة هذه النسخة', ask)]) : null,
        card('الغلاف', cov, fld('وصف الغلاف', inp('coverAlt', 'input'))), card('الظهور في قوقل', h('div', { class: 'ae-goog', dir: lang === 'ar' ? 'rtl' : 'ltr' }, h('small', { dir: 'ltr' }, `nx.sa › ${lang} › blog › ${slug}`), gT, gD), fld('الوصف', inp('description', 'textarea', { rows: 3, then: goog }), 'بين 110 و170 حرفاً.')),
        card('النقاط الرئيسية', rows('takeaways', (x, i) => L1(() => f.takeaways[i], (v) => { f.takeaways[i] = v; }), '', 'نقطة')), card('الأسئلة الشائعة', rows('faq', (x, i) => h('div', { class: 'ae-qa' }, L1(() => f.faq[i].q, (v) => { f.faq[i].q = v; }, { rows: 1, ph: 'السؤال' }), L1(() => f.faq[i].a, (v) => { f.faq[i].a = v; }, { rows: 3, ph: 'الجواب' })), { q: '', a: '' }, 'سؤال')), card('التصنيف والوسوم', fld('التصنيف', cat), fld('الوسوم', tags, 'افصل بينها بفاصلة.')),
        h('details', { class: 'card ae-card' }, h('summary', null, 'الدعوة للتواصل آخر المقال'), h('p', { class: 'small muted' }, 'اتركها فارغة لاستخدام النص المعتاد.'), fld('العنوان', ctaV('title')), fld('النص', ctaV('text')), fld('نص الزر', ctaV('label')), fld('رابط الزر', ctaV('href'))),
        st.can_publish && published() && !ro ? h('section', { class: 'card ae-card' }, h('h2', null, 'سحب المقال'), h('p', { class: 'small muted' }, 'يختفي من الموقع باللغتين ويرجع مسودة، ولا يُحذف شيء.'), ctBtn('eye-off', 'سحب من الموقع', async () => { if (!confirm('سحب المقال من الموقع؟ لن يراه الزوار حتى تنشره مرة أخرى.')) return; const r = await act(() => api('POST', `/content/articles/${slug}/withdraw`), 'سُحب المقال'); if (r) reload(r); }, 'danger')) : null]; };
    const sideBox = h('aside', { class: 'ae-side' }); const drawSide = () => { const s = h('div'); add(s, side()); sideBox.replaceChildren(...s.childNodes); paintScore(); };
    function draw() { const f = w().f; const d = lang === 'ar' ? 'rtl' : 'ltr'; const auto = (el) => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }; const one = (k, cls, ph) => { const el = h('textarea', { class: cls, rows: 1, dir: d, placeholder: ph, 'aria-label': ph, disabled: locked(), value: f[k] || '', onfocus: mark, oninput: () => { f[k] = el.value.replace(/\n/g, ' '); auto(el); changed(); const g = sideBox.querySelector('.ae-goog b'); if (k === 'title' && g) g.textContent = f.title; } }); requestAnimationFrame(() => auto(el)); return el; };
      const back = keep(() => JSON.parse(localStorage.getItem(key(lang)) || 'null'), null); const same = back && JSON.stringify([back.f, back.body]) !== snap(w()) && !dirty(lang);
      drawDoc(); doc.dir = d; paintBar();
      root.replaceChildren(bar, ...[st.busy ? h('div', { class: 'notice' }, 'المساعد المنفّذ يكتب هذا المقال الآن، فالتعديل متوقف حتى ينتهي.') : published() && !st.can_publish ? h('div', { class: 'notice' }, 'المقال منشور. تعديله يحتاج صلاحية اعتماد المحتوى.') : null, st.item && st.item.note ? h('div', { class: 'notice' }, `ملاحظة المراجعة: ${st.item.note}`) : null,
        st.proposal ? h('div', { class: 'ae-note' }, icon('sparkles'), h('b', null, 'اقتراح المساعد المنفّذ جاهز'), h('span', { class: 'spacer' }), ctBtn('eye', 'راجعه', proposal, 'primary')) : null, same && !locked() ? h('div', { class: 'ae-note' }, icon('history'), h('span', null, 'عندك تعديلات لم تُحفظ من ', h('bdi', null, RY(back.at, { weekday: 'long', hour: 'numeric', minute: '2-digit' }))), h('span', { class: 'spacer' }), ctBtn('repeat', 'استرجاعها', () => useCopy(lang, { fields: back.f, body: back.body }), 'primary'), ctBtn('x', 'تجاهل', () => { keep(() => localStorage.removeItem(key(lang))); draw(); })) : null].filter(Boolean),
        h('div', { class: 'ae-grid' }, h('div', { class: 'ae-paper' }, locked() ? null : tools(), h('div', { class: 'ae-page', dir: d }, one('title', 'ae-title', 'عنوان المقال'), h('div', { class: 'ae-sum' }, h('small', null, lang === 'ar' ? 'باختصار' : 'In short'), one('summary', '', 'جملتان أو ثلاث تجيب عن سؤال المقال مباشرة')), doc, locked() ? null : h('button', { type: 'button', class: 'ae-more', onclick: () => insert([''], w().b[w().b.length - 1]) }, icon('plus'), 'أضف فقرة'))), sideBox)); drawSide(); }
    main.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!locked() && dirty(lang)) saveAsk(); } }); draw();
  }

  // ==================== countdowns (owner 6.78) ====================
  // One clock for the whole panel, set by the server's time, updates every element that counts down.
  let cdSkew = 0; let cdAgain = 0;
  const cdParts = (ms) => { const t = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(t / 86400), Math.floor(t / 3600) % 24, Math.floor(t / 60) % 60, t % 60]; };
  const cdShort = (ms) => { const [d, hr, m] = cdParts(ms); return d ? `${num(d)} ي ${num(hr)} س` : hr ? `${num(hr)} س ${num(m)} د` : `${num(Math.max(1, m))} د`; };
  const cdPaint = (el) => {
    const left = new Date(el.dataset.at) - (Date.now() + cdSkew);
    if (el.dataset.cd === 'chip') { el.lastChild.textContent = left > 0 ? cdShort(left) : 'الآن'; el.classList.toggle('soon', left < 36e5); return; }
    if (el.dataset.cd === 'ring') { const full = new Date(el.dataset.at) - new Date(el.dataset.from); const p = full > 0 ? Math.min(1, Math.max(0, 1 - left / full)) : 0; el.setAttribute('stroke-dashoffset', String(100 - Math.round(p * 1000) / 10)); return; }
    const v = cdParts(left); el.classList.toggle('now', left <= 0); el.querySelectorAll('b').forEach((b, i) => { const x = String(v[i]).padStart(2, '0'); if (b.textContent !== x) b.textContent = x; }); el.firstChild.hidden = !v[0];
    if (left < -9e4 && Date.now() > cdAgain && !document.hidden && !document.querySelector('dialog')) { cdAgain = Date.now() + 12e4; route(); } // it went out: show what is next
  };
  setInterval(() => document.querySelectorAll('[data-cd]').forEach(cdPaint), 1000);
  const cdMake = (el) => { cdPaint(el); return el; };
  const cdChip = (at) => (at && new Date(at) > Date.now() + cdSkew ? cdMake(h('span', { class: 'cd-chip', 'data-cd': 'chip', 'data-at': at, title: 'الوقت المتبقي للنشر' }, icon('hourglass'), h('bdi', null, ''))) : null);
  const cdClock = (at) => cdMake(h('div', { class: 'cd-clock', 'data-cd': 'clock', 'data-at': at, role: 'timer', 'aria-label': `النشر ${RY(at, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}` }, ['يوم', 'ساعة', 'دقيقة', 'ثانية'].map(l => h('span', { class: 'cd-u' }, h('b', null, '00'), h('small', null, l)))));
  function cdRing(f, ic) {
    const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 40 40'); svg.setAttribute('class', 'cd-ring'); svg.setAttribute('aria-hidden', 'true');
    const arc = (cls, a) => { const c = document.createElementNS(SVGNS, 'circle'); for (const [k, v] of Object.entries({ cx: 20, cy: 20, r: 17, fill: 'none', pathLength: 100, class: cls, ...a })) c.setAttribute(k, String(v)); svg.appendChild(c); return c; };
    arc('bg', {}); if (f.at) { const c = arc('fg', { 'stroke-dasharray': 100, 'stroke-dashoffset': 100, transform: 'rotate(-90 20 20)' }); c.dataset.cd = 'ring'; c.dataset.at = f.at; c.dataset.from = f.prev_at || new Date(Date.now() - 864e5).toISOString(); cdPaint(c); }
    return h('span', { class: 'cd-ringbox' }, svg, icon(ic));
  }
  const CD_FLOW = { blog: ['مقال الموقع', 'book', '#/content/blog'], blog_social: ['مشاركة المقالات', 'repeat', '#/content/blog?tab=social'], social: ['السوشال ميديا', 'device-mobile', '#/content/social'] };
  const cdOpen = (it, href) => { if (it && it.kind === 'post') api('GET', `/content/items?kind=post&limit=500&from=${ctDay(it.publish_at)}&to=${ctDay(it.publish_at)}`).then(r => { const p = r.items.find(x => x.id === it.id); if (p) ctPostDialog(p); }).catch(() => {}); else location.hash = href; };
  function cdTile(f, title, ic, href) {
    const it = f.item; const what = { off: 'متوقف في اللوحة', empty: 'لا يوجد شيء مجدول' }[f.state];
    return h('button', { type: 'button', class: `cd-tile cd-${f.state}`, onclick: () => cdOpen(it, href) }, cdRing(f, ic), h('span', { class: 'cd-tile-b' }, h('span', { class: 'cd-tile-t' }, title, f.state === 'expected' ? h('small', null, 'متوقع') : null), f.at ? h('span', { class: 'cd-mini' }, cdChip(f.at), h('bdi', null, RY(f.at, { weekday: 'long', hour: 'numeric', minute: '2-digit' }))) : h('span', { class: 'cd-mini' }, what), it ? h('span', { class: 'cd-tile-x', dir: 'auto' }, it.title || it.text) : null));
  }
  const cdTiles = (list) => h('div', { class: 'cd-tiles' }, list);
  const cdFlows = (n, keys) => cdTiles(keys.map(k => cdTile(n.flows[k], ...CD_FLOW[k])));
  const cdChannels = (n) => cdTiles(Object.entries(n.channels).map(([c, f]) => cdTile(f, (CT_CH[c] || [c])[0], (CT_CH[c] || [])[1] || 'world', '#/content/social')));
  async function cdNext() { const n = await api('GET', '/content/next'); cdSkew = new Date(n.now) - Date.now(); return n; }
  /** The publishing room: the very next thing with its clock, every section beside it, and how steady the last four weeks were. */
  function cdRoom(n) {
    const all = Object.entries(n.flows).filter(([, f]) => f.at).sort((a, b) => a[1].at.localeCompare(b[1].at)); const top = all[0]; const f = top && top[1]; const it = f && f.item; const m = it && it.media && it.media[0]; const img = it && (it.cover || (m && m.type === 'image' && m.url)); const max = Math.max(1, ...n.pulse.days.map(d => d.n));
    return h('section', { class: 'cd-room' }, h('div', { class: 'cd-hero' }, f ? [h('div', { class: 'cd-hero-b' }, h('span', { class: 'cd-live' }, h('i', { 'aria-hidden': 'true' }), f.state === 'expected' ? 'النشر القادم (متوقع)' : 'النشر القادم'), cdClock(f.at),
      h('button', { type: 'button', class: 'cd-hero-t', dir: 'auto', onclick: () => cdOpen(it, CD_FLOW[top[0]][2]) }, (it && (it.title || it.text)) || 'موضوع يختاره المنفّذ'), h('span', { class: 'cd-hero-m' }, icon(it && it.channel ? (CT_CH[it.channel] || [])[1] || 'world' : CD_FLOW[top[0]][1]), it && it.channel ? (CT_CH[it.channel] || [it.channel])[0] : CD_FLOW[top[0]][0], ' · ', ctWhen(f.at))), img ? h('img', { class: 'cd-hero-i', src: img, alt: '' }) : null]
      : h('div', { class: 'cd-hero-b' }, h('span', { class: 'cd-live off' }, h('i', { 'aria-hidden': 'true' }), 'لا يوجد نشر مجدول'), h('p', { class: 'cd-hero-m' }, 'أضف موضوعاً أو منشوراً ويبدأ العد التنازلي هنا.'))),
      cdFlows(n, ['blog', 'blog_social', 'social']),
      h('div', { class: 'cd-pulse' }, h('div', null, h('b', null, num(n.pulse.streak)), h('span', null, 'أيام نشر متتالية')), h('div', null, h('b', null, num(n.pulse.week)), h('span', null, 'منشور آخر 7 أيام')),
        h('div', { class: 'cd-heat', role: 'img', 'aria-label': 'عدد المنشور يومياً آخر 28 يوماً' }, h('span', null, 'آخر 28 يوماً'), n.pulse.days.map(d => h('i', { class: `l${d.n ? Math.max(1, Math.ceil(d.n / max * 4)) : 0}`, title: `${RY(`${d.day}T12:00:00+03:00`, { day: 'numeric', month: 'short' })}: ${d.n}` })))));
  }

  // ==================== content calendar (owner 6.77) ====================
  // Blog and social in one picture. Dragging moves the day and keeps the hour; a tap opens the item, so phones do the same from its dialog.
  async function viewCalendar() {
    const qs = new URLSearchParams(location.hash.split('?')[1] || ''); const month = qs.get('view') === 'month'; const only = qs.get('only') || ''; const today = ctDay(Date.now());
    const add1 = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10); const sunday = (d) => add1(d, -new Date(`${d}T00:00:00Z`).getUTCDay());
    const base = /^\d{4}-\d{2}-\d{2}$/.test(qs.get('d') || '') ? qs.get('d') : today; const first = month ? `${base.slice(0, 8)}01` : sunday(base);
    const nextMonth = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 1)).toISOString().slice(0, 10); const from = month ? sunday(first) : first; const to = month ? add1(sunday(add1(nextMonth, -1)), 6) : add1(first, 6);
    const prev = month ? add1(first, -1) : add1(first, -7); const next = month ? nextMonth : add1(first, 7);
    const link = (o) => { const p = new URLSearchParams(); const v = { view: month ? 'month' : '', only, d: base, ...o }; for (const [k, x] of Object.entries(v)) if (x && !(k === 'd' && x === today)) p.set(k, x); return `#/content/calendar${String(p) ? `?${p}` : ''}`; };
    const [c, o, nx] = await Promise.all([api('GET', `/content/calendar?from=${from}&to=${to}`), api('GET', '/content/overview'), cdNext()]); const write = can('content.write');
    const main = shell('تقويم المحتوى', [write ? h('button', { class: 'btn primary', type: 'button', onclick: () => addOn(null) }, icon('plus'), 'إضافة') : null]); main.classList.add('ct-page');
    const show = (x) => !only || (only === 'blog' ? x.kind === 'article' : x.channel === only || (((x.data || {}).channels || []).includes(only)) || (x.status === 'planned' && x.stream === 'social' && !(((x.data || {}).channels || []).length))); const when = (x) => x.publish_at || x.expected_at;
    const range = month ? RY(`${first}T12:00:00+03:00`, { month: 'long', year: 'numeric' }) : `${RY(`${from}T12:00:00+03:00`, { day: 'numeric', month: 'long' })} إلى ${RY(`${to}T12:00:00+03:00`, { day: 'numeric', month: 'long' })}`;
    add(main, [ctSyncNote(o), cdRoom(nx), ctHowCalendar(), h('div', { class: 'cal-bar' }, h('div', { class: 'cal-nav' }, h('a', { class: 'btn sm', href: link({ d: prev }), 'aria-label': 'السابق' }, icon('chevron-right')), h('a', { class: 'btn sm', href: link({ d: today }) }, 'اليوم'), h('a', { class: 'btn sm', href: link({ d: next }), 'aria-label': 'التالي' }, icon('chevron-left')), h('b', { class: 'cal-range' }, range)), h('span', { class: 'spacer' }),
      h('div', { class: 'an-seg' }, h('a', { href: link({ view: '' }), class: month ? '' : 'on' }, 'أسبوع'), h('a', { href: link({ view: 'month' }), class: month ? 'on' : '' }, 'شهر'))),
      h('div', { class: 'row ct-filter' }, h('div', { class: 'an-seg cal-only' }, [['', 'الكل'], ['blog', 'المدونة'], ...o.channels.map(x => [x.service, (CT_CH[x.service] || [x.service])[0]])].map(([k, l]) => h('a', { href: link({ only: k }), class: only === k ? 'on' : '' }, l))))]);
    const off = o.streams.filter(s => !s.enabled && (!only || (only === 'blog' ? s.key === 'blog' : s.key === 'social'))); if (off.length) main.appendChild(h('p', { class: 'small muted' }, `النشر التلقائي متوقف في اللوحة لـ: ${off.map(s => ({ blog: 'كتابة المقالات', blog_social: 'نشر المقالات في السوشال', social: 'محتوى السوشال ميديا' })[s.key]).join('، ')}.`));

    const open = (x) => (x.stream === 'social' && x.status === 'planned' ? (write ? ctSocialTopic(x, null, o.channels.map(c => c.service)) : null) : x.kind === 'post' ? ctPostDialog(x) : x.slug && x.status !== 'in_progress' ? (location.hash = `#/content/article/${x.slug}`) : ['planned', 'changes'].includes(x.status) && write ? ctTopic(x) : (location.hash = '#/content/blog'));
    const movable = (x) => write && (x.kind === 'article' ? ['planned', 'changes', 'scheduled'] : ['planned', 'review', 'approved', 'scheduled']).includes(x.status);
    let held = null;
    const moveTo = async (x, d) => {
      if (!x || d === x.day) return; if (d < today) { toast('اختر يوماً قادماً', true); return; }
      const planOnly = !x.publish_at && (x.kind === 'article' || x.status === 'planned'); const iso = x.publish_at ? `${d}T${ctLocal(x.publish_at).slice(11)}:00+03:00` : null;
      if (iso && new Date(iso) < Date.now()) { toast('هذا الوقت فات اليوم. افتح المحتوى واختر وقتاً قادماً', true); return; }
      const near = x.kind === 'post' && c.items.find(y => y.kind === 'post' && y.id !== x.id && y.channel === x.channel && y.publish_at && Math.abs(new Date(y.publish_at) - new Date(iso)) < Math.max(1, c.min_gap_minutes) * 60e3);
      if (near && !confirm('فيه منشور قريب من هذا الوقت في نفس القناة. تنقله مع ذلك؟')) return;
      if (await act(() => api('PATCH', `/content/items/${x.id}`, planOnly ? { planned_for: d } : { publish_at: iso }), `نُقل إلى ${ctDayName(d)}`)) route();
    };
    const card = (x, small) => h('button', { type: 'button', class: `cal-c ${x.kind === 'article' ? 'art' : ''} st-${x.status}${movable(x) ? ' mv' : ''}`, draggable: movable(x) ? 'true' : null, title: x.title || x.text || '', onclick: () => open(x),
      ondragstart: (e) => { held = x; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(x.id)); main.classList.add('cal-drag'); }, ondragend: () => { held = null; main.classList.remove('cal-drag'); } },
      h('span', { class: 'cal-h' }, icon(x.kind === 'article' ? 'book' : x.status === 'planned' ? 'device-mobile' : (CT_CH[x.channel] || [])[1] || 'world'), when(x) ? h('bdi', null, RY(when(x), { hour: 'numeric', minute: '2-digit' })) : null, small ? null : ctTag(CT_ST, x.status)), !small && ['scheduled', 'approved'].includes(x.status) ? cdChip(x.publish_at) : null, !small && x.kind === 'post' && (ctMedia(x)[0] || {}).type === 'image' ? h('img', { class: 'cal-img', src: ctMedia(x)[0].url, alt: '', loading: 'lazy' }) : null, h('span', { class: 'cal-t', dir: 'auto' }, x.title || x.text || 'موضوع يختاره المنفّذ'), !small && x.stream === 'social' && x.status === 'planned' ? h('span', { class: 'small muted' }, ((x.data || {}).channels || []).length ? x.data.channels.map(c => (CT_CH[c] || [c])[0]).join('، ') : 'كل القنوات', (x.data || {}).pillar ? ` · ${x.data.pillar}` : '') : null);
    const freeBtn = (f) => h('a', { class: 'cal-free', href: `#/commands?kind=social&ch=${f.channel}&at=${encodeURIComponent(f.publish_at)}`, title: 'وقت فاضي. اطلب له منشوراً' }, icon('plus'), ctTime(f.publish_at), (CT_CH[f.channel] || [f.channel])[0]);
    const grid = h('div', { class: 'cal ' + (month ? 'month' : 'week') });
    if (month) CT_DAYS.forEach(n => grid.appendChild(h('div', { class: 'cal-dow' }, n)));
    for (let d = from; d <= to; d = add1(d, 1)) { const day = d;
      const its = c.items.filter(x => x.day === day && show(x)).sort((a, b) => String(when(a)).localeCompare(String(when(b)))); const free = month ? [] : c.free.filter(f => f.publish_at.startsWith(day) && (!only || f.channel === only)); const max = month ? 3 : 99;
      const cell = h('section', { class: 'cal-d' + (day === today ? ' today' : '') + (day < today ? ' past' : '') + (month && day.slice(0, 7) !== first.slice(0, 7) ? ' out' : ''), 'aria-label': ctDayName(day),
        ondragover: (e) => { if (held && day >= today) { e.preventDefault(); cell.classList.add('over'); } }, ondragleave: (e) => { if (!cell.contains(e.relatedTarget)) cell.classList.remove('over'); }, ondrop: (e) => { e.preventDefault(); cell.classList.remove('over'); moveTo(held, day); } },
        h('header', null, month ? h('b', null, num(Number(day.slice(8)))) : [h('b', null, CT_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]), h('span', { class: 'cal-num' }, num(Number(day.slice(8))))], h('span', { class: 'spacer' }), write && day >= today ? h('button', { type: 'button', class: 'cal-add', 'aria-label': `إضافة في ${ctDayName(day)}`, onclick: () => addOn(day) }, icon('plus')) : null),
        its.slice(0, max).map(x => card(x, month)), its.length > max ? h('a', { class: 'small', href: link({ view: '', d: day }) }, `+${num(its.length - max)}`) : null,
        free.length ? (its.length ? h('details', { class: 'cal-fr' }, h('summary', null, `أوقات فاضية: ${num(free.length)}`), free.map(freeBtn)) : free.map(freeBtn)) : null, !its.length && !free.length && !month ? h('p', { class: 'small muted cal-none' }, 'لا يوجد محتوى') : null);
      grid.appendChild(cell); }
    main.appendChild(grid);
    if (write) main.appendChild(h('p', { class: 'small muted cal-tip' }, 'اسحب أي محتوى إلى يوم آخر لنقله، ويبقى على نفس الساعة. أو افتحه لتعديله.'));
    const loose = c.loose.filter(show); if (loose.length) main.appendChild(h('section', { class: 'card' }, h('h2', null, 'مواضيع بلا موعد'), h('p', { class: 'small muted' }, 'مواضيع المدونة والسوشال التي بلا تاريخ أو فات تاريخها. ينفّذها المساعد المنفّذ بعد المواضيع المؤرخة. اسحبها إلى يوم في التقويم، أو افتحها وحدد التاريخ.'), h('div', { class: 'cal-loose' }, loose.map(x => card({ ...x, day: null }, false)))));

    function addOn(d) {
      const go = (fn) => () => { const dl = document.querySelector('dialog'); if (dl) dl.close(); fn(); }; const at = d ? `&at=${encodeURIComponent(`${d}T17:00:00+03:00`)}` : '';
      dialog(d ? `إضافة في ${ctDayName(d)}` : 'إضافة محتوى', h('div', { class: 'cal-menu' }, [['book', 'موضوع مقال', 'يُضاف للخطة ويكتبه المساعد المنفّذ في يومه', () => ctTopic(null, d)], ['pencil', 'مقال أكتبه بنفسي', 'يفتح المحرر مباشرة', ctNewArticle], ['device-mobile', 'موضوع سوشال في الخطة', 'يُنفَّذ في يومه قبل ابتكار موضوع جديد', () => ctSocialTopic(null, d, o.channels.map(c => c.service))], ['bolt', 'منشور أو فيديو الآن', 'تصف الفكرة ويجهزها المساعد المنفّذ لهذا الطلب', () => { location.hash = `#/commands?kind=social${at}`; }]].map(([ic, t, s, fn]) => h('button', { type: 'button', class: 'cmd-kind', onclick: go(fn) }, icon(ic), h('b', null, t), h('small', null, s)))), async () => true, 'إغلاق');
    }
    return null;
  }

  // ---------- page 1: the blog ----------
  async function viewContentBlog() {
    const tab = new URLSearchParams(location.hash.split('?')[1] || '').get('tab') || ''; const o = await api('GET', '/content/overview'); const S1 = Object.fromEntries(o.streams.map(s => [s.key, s])); const s = tab === 'social' ? S1.blog_social : S1.blog;
    const main = shell('المدونة', ctActions(s, tab === 'social' ? 'شارك المقال التالي' : 'اكتب مقالاً الآن', o)); main.classList.add('ct-page');
    const nx = ['', 'social'].includes(tab) ? await cdNext() : null;
    add(main, [ctSyncNote(o), nx ? cdFlows(nx, ['blog', 'blog_social']) : null, ctStrip(s, o, !!nx), tab === '' ? ctHowBlog() : tab === 'social' ? ctHowShare() : null, ctTabs('#/content/blog', [['', 'المقالات', S1.blog.counts.review], ['social', 'النشر في السوشال', S1.blog_social.counts.review], ['guides', 'التعليمات', o.guides_waiting.filter(k => k.startsWith('blog')).length], ['runs', 'السجل'], ['settings', 'الإعدادات']], tab)]);
    if (tab === 'social') return ctShare(main, s, o);
    if (tab === 'guides') return ctGuides(main, ['blog-guide', 'blog-run', 'blog-social-run'], o);
    if (tab === 'runs') return ctRuns(main, 'blog,blog_social');
    if (tab === 'settings') { if (can('content.write')) { ctStream(main, S1.blog, o); } if (can('content.manage')) main.appendChild(h('section', { class: 'card' }, h('div', { class: 'nx-row' }, h('div', null, h('h2', null, 'الربط'), h('p', { class: 'small muted' }, 'اتصالات المساعدين والمدونة والسوشال ميديا تُدار من صفحة واحدة، ومعها حالة كل ربط.')), h('span', { class: 'spacer' }), h('a', { class: 'btn', href: '#/ai' }, icon('plug'), 'فتح صفحة الربط')))); return null; }
    const it = (await api('GET', '/content/items?kind=article&limit=500')).items; const by = (...st) => it.filter(x => st.includes(x.status));
    for (const x of by('review')) main.appendChild(ctReviewArticle(x));
    const plan = [...by('in_progress'), ...by('scheduled'), ...by('changes', 'planned')];
    main.appendChild(h('section', { class: 'card' }, h('div', { class: 'nx-row' }, h('h2', null, 'الخطة والمجدول'), h('span', { class: 'spacer' }), can('content.write') ? [ctBtn('pencil', 'أكتب مقالاً بنفسي', ctNewArticle), ctBtn('plus', 'إضافة موضوع', () => ctTopic(), 'primary')] : null),
      plan.length ? h('div', { class: 'ct-list' }, plan.map(ctArticleRow)) : h('p', { class: 'muted' }, 'الخطة فارغة. أضف مواضيع، وإلا اختار المساعد المنفّذ موضوعاً مناسباً بنفسه.')));
    const pub = by('published').sort((a, b) => String(b.publish_at).localeCompare(String(a.publish_at)));
    main.appendChild(h('section', { class: 'card' }, h('h2', null, `المنشور (${num(pub.length)})`), pub.length ? h('div', { class: 'ct-list' }, pub.slice(0, 30).map(ctArticleRow)) : h('p', { class: 'muted' }, 'تظهر هنا مقالات المدونة بعد ربطها من الإعدادات.')));
    return null;
  }
  function ctReviewArticle(x) {
    const p = (x.data || {}).preview || {}; const site = S.site || '';
    const mine = (x.data || {}).manual; return h('section', { class: 'card ct-review' }, x.data.cover ? h('img', { src: x.data.cover, alt: '', loading: 'lazy' }) : null, h('div', null, mine ? h('span', { class: 'ct-tag' }, 'مسودة كتبتها بنفسك') : ctTag(CT_ST, 'review'), h('h2', null, x.title), h('p', { class: 'small muted' }, CT_CAT[x.data.category] || x.data.category || '', x.publish_at ? [' · موعد النشر: ', ctWhen(x.publish_at)] : null), x.error ? h('div', { class: 'msg err small' }, x.error) : null,
      h('div', { class: 'row' }, x.slug ? h('a', { class: 'btn sm', href: `#/content/article/${x.slug}` }, icon('pencil'), 'تعديل') : null, ['ar', 'en'].map(l => (p[l] ? h('a', { class: 'btn sm', href: p[l].startsWith('http') ? p[l] : site + p[l], target: '_blank', rel: 'noopener' }, icon('eye'), l === 'ar' ? 'معاينة العربي' : 'معاينة الإنجليزي') : null)),
        can('content.approve') && !mine ? [ctBtn('check', 'اعتماد', () => { if (confirm('اعتماد المقال؟ يُنشر في موعده، أو الآن إذا فات موعده.')) ctAct(() => api('POST', `/content/items/${x.id}/approve`), 'اعتُمد المقال'); }, 'primary'), ctBtn('repeat', 'إعادة بملاحظة', () => ctReturn(x))] : null)));
  }
  function ctReturn(x) {
    const t = h('textarea', { rows: 4, required: true, placeholder: 'مثلاً: المقدمة طويلة، وأضف مثالاً لمتجر صغير.' });
    dialog(x.kind === 'article' ? 'إعادة المقال بملاحظة' : 'رفض المنشور', [h('p', { class: 'small muted' }, x.kind === 'article' ? 'يعدّله المساعد المنفّذ في التشغيل القادم حسب ملاحظتك.' : 'لن يُنشر، وتتفرغ خانته.'), fld('الملاحظة', t, null, true)], async () => { const r = await api('POST', `/content/items/${x.id}/return`, { note: t.value }); route(); return r; }, 'إرسال');
  }
  function ctArticleRow(x) {
    const d = x.data || {}; const canEdit = can('content.write') && ['planned', 'changes', 'scheduled'].includes(x.status);
    const date = x.publish_at ? RY(x.publish_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : x.planned_for ? RY(`${x.planned_for}T12:00:00+03:00`, { day: 'numeric', month: 'short' }) : 'بلا تاريخ';
    return h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-d' }, h('bdi', null, date)), h('div', { class: 'ct-row-m' }, h('b', null, x.title || 'موضوع يختاره المنفّذ'), h('div', { class: 'small muted' }, [CT_CAT[d.category] || d.category, d.keyword].filter(Boolean).join(' · ')), x.note ? h('div', { class: 'small ct-note' }, `ملاحظتك: ${x.note}`) : null, x.error ? h('div', { class: 'small ct-err' }, x.error) : null),
      x.status === 'scheduled' ? cdChip(x.publish_at) : null, ctTag(CT_ST, x.status), h('div', { class: 'row ct-row-a' }, x.status === 'published' && x.url ? h('a', { class: 'btn sm', href: x.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'فتح') : null,
        x.slug && ['scheduled', 'published', 'changes'].includes(x.status) ? h('a', { class: 'btn sm', href: `#/content/article/${x.slug}`, title: 'تعديل المقال', 'aria-label': `تعديل المقال ${x.title}` }, icon('pencil')) : null,
        canEdit && !(x.slug && x.status === 'changes') ? h('button', { class: 'btn sm', type: 'button', title: x.status === 'scheduled' ? 'تغيير الموعد' : 'تعديل الموضوع', 'aria-label': `${x.status === 'scheduled' ? 'تغيير موعد' : 'تعديل'} ${x.title}`, onclick: () => ctTopic(x) }, icon(x.status === 'scheduled' ? 'clock' : 'pencil')) : null,
        canEdit ? h('button', { class: 'btn sm danger', type: 'button', title: 'حذف من الخطة', 'aria-label': `حذف ${x.title}`, onclick: () => { if (confirm(x.status === 'scheduled' ? 'إلغاء النشر؟ يرجع المقال مسودة في المدونة.' : 'حذف الموضوع من الخطة؟')) ctAct(() => api('POST', `/content/items/${x.id}/cancel`), 'أُلغي'); } }, icon('trash')) : null));
  }
  function ctTopic(x, onDay) {
    const d = (x && x.data) || {}; const sched = x && x.status === 'scheduled'; const i = (v, a) => h('input', { type: 'text', value: v || '', ...a }); const f = { title: i(x && x.title, { required: true }), title_en: i(d.title_en, { class: 'ltr', dir: 'ltr' }), keyword: i(d.keyword), internal_link: i(d.internal_link, { class: 'ltr', dir: 'ltr', placeholder: '/services/connect/' }) };
    const cat = h('select', null, h('option', { value: '' }, 'اختر'), Object.entries(CT_CAT).map(([k, v]) => h('option', { value: k }, v))); cat.value = CT_CAT[d.category] ? d.category : (Object.entries(CT_CAT).find(e => e[1] === d.category) || [''])[0];
    const angle = h('textarea', { rows: 3, value: d.angle || '' }); const day = h('input', { type: 'date', value: (x && x.planned_for) || onDay || '' }); const at = h('input', { type: 'datetime-local', value: ctLocal(x && x.publish_at) });
    const body = sched ? [h('p', { class: 'small muted' }, 'المقال جاهز ومجدول في المدونة. تغيير الوقت هنا يغيّره هناك مباشرة.'), fld('موعد النشر (توقيت الرياض)', at, null, true)]
      : [fld('العنوان', f.title, null, true), h('div', { class: 'grid2' }, fld('الكلمة المفتاحية', f.keyword), fld('التصنيف', cat)), fld('الزاوية ولماذا الآن', angle), h('div', { class: 'grid2' }, fld('تاريخ الكتابة', day, 'الأقرب تاريخاً يُكتب أولاً.'), fld('موعد نشر خاص (اختياري)', at, 'اتركه فارغاً ليُنشر في الموعد اليومي.')),
        h('div', { class: 'grid2' }, fld('العنوان بالإنجليزية', f.title_en), fld('صفحة داخلية يُربط بها', f.internal_link))];
    dialog(x ? (sched ? x.title : 'تعديل الموضوع') : 'موضوع جديد', body, async () => {
      const b = sched ? { publish_at: ctIso(at.value) } : { title: f.title.value, title_en: f.title_en.value, keyword: f.keyword.value, internal_link: f.internal_link.value, category: cat.value, angle: angle.value, planned_for: day.value || null, publish_at: ctIso(at.value) };
      const r = x ? await api('PATCH', `/content/items/${x.id}`, b) : await api('POST', '/content/topics', b); toast('حُفظ'); route(); return r; }, 'حفظ');
  }
  async function ctShare(main, s, o) {
    const [posts, arts] = await Promise.all([api('GET', '/content/items?stream=blog_social&kind=post&limit=500&order=desc'), api('GET', '/content/items?kind=article&status=published&limit=500&order=desc')]); const ex = new Set(s.settings.excluded_slugs);
    const wait = posts.items.filter(p => p.status === 'review'); if (wait.length) main.appendChild(h('section', { class: 'card' }, h('h2', null, 'تنتظر اعتمادك'), h('div', { class: 'ct-posts' }, wait.map(ctPost))));
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'المقالات وحالة مشاركتها'), h('p', { class: 'small muted' }, o.next_share ? `التالي في الدور: ${o.next_share.title}` : 'كل المقالات المتاحة تمت مشاركتها.'),
      h('div', { class: 'ct-list' }, arts.items.map(a => { const mine = posts.items.filter(p => p.slug === a.slug && p.status !== 'cancelled'); const off = ex.has(a.slug); const before = a.data.shared_before;
        return h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-d' }, h('bdi', null, RY(a.publish_at, { day: 'numeric', month: 'short' }))), h('div', { class: 'ct-row-m' }, h('b', null, a.title), h('div', { class: 'row ct-chips' }, mine.map(p => h('button', { class: 'ct-chipbtn', type: 'button', onclick: () => ctPostDialog(p) }, ctChan(p.channel), ctTag(CT_ST, p.status))))),
          mine.length ? null : h('span', { class: 'ct-tag' }, off ? 'مستبعد' : before ? 'شُورك سابقاً' : 'في الانتظار'),
          !mine.length && can('content.write') ? h('div', { class: 'row ct-row-a' }, h('button', { class: 'btn sm', type: 'button', onclick: () => ctAct(() => api('PUT', '/content/streams/blog_social', { settings: { excluded_slugs: off ? [...ex].filter(y => y !== a.slug) : [...ex, a.slug] } }), off ? 'رجع للدور' : 'استُبعد') }, off ? 'إرجاع للدور' : 'استبعاد')) : null); }))));
    if (can('content.write')) ctStream(main, s, o);
  }

  // ---------- page 2: social media ----------
  async function viewContentSocial() {
    const qs = new URLSearchParams(location.hash.split('?')[1] || ''); const tab = qs.get('tab') || ''; const o = await api('GET', '/content/overview'); const s = o.streams.find(x => x.key === 'social');
    const main = shell('السوشال ميديا', ctActions(s, 'جهّز محتوى الآن', o)); main.classList.add('ct-page');
    const nx = tab ? null : await cdNext();
    add(main, [ctSyncNote(o), nx ? cdChannels(nx) : null, ctStrip(s, o, !!nx), tab === '' ? ctHowSocial() : null, ctTabs('#/content/social', [['', 'الجدول', s.counts.review], ['guides', 'التعليمات', o.guides_waiting.filter(k => k.startsWith('social')).length], ['runs', 'السجل'], ['settings', 'الإعدادات']], tab)]);
    if (tab === 'guides') return ctGuides(main, ['social-playbook', 'social-run'], o);
    if (tab === 'runs') return ctRuns(main, 'social');
    if (tab === 'settings') { if (can('content.write')) ctStream(main, s, o); if (can('content.manage')) main.appendChild(h('section', { class: 'card' }, h('div', { class: 'nx-row' }, h('div', null, h('h2', null, 'الربط'), h('p', { class: 'small muted' }, 'اتصالات المساعدين والمدونة والسوشال ميديا تُدار من صفحة واحدة، ومعها حالة كل ربط.')), h('span', { class: 'spacer' }), h('a', { class: 'btn', href: '#/ai' }, icon('plug'), 'فتح صفحة الربط')))); return null; }
    const past = qs.get('when') === 'past'; const ch = qs.get('ch') || ''; const today = ctDay(Date.now()); const link = (w, c) => { const p = new URLSearchParams(); if (w) p.set('when', 'past'); if (c) p.set('ch', c); return `#/content/social${String(p) ? `?${p}` : ''}`; };
    const back = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); const r = await api('GET', `/content/items?kind=post&limit=500${past ? `&order=desc&from=${back}&to=${today}` : `&from=${today}`}${ch ? `&channel=${ch}` : ''}`);
    if (!past) main.appendChild(ctSocialPlan((await api('GET', '/content/items?stream=social&kind=post&status=planned&limit=500')).items, o));
    const list = r.items.filter(p => p.status !== 'cancelled' && p.status !== 'planned' && (past ? new Date(p.publish_at) < Date.now() : p.status !== 'published' && (new Date(p.publish_at) >= Date.now() - 36e5 || p.status === 'failed')));
    main.appendChild(h('div', { class: 'row ct-filter' }, h('div', { class: 'an-seg' }, h('a', { href: link(false, ch), class: past ? '' : 'on' }, 'القادم'), h('a', { href: link(true, ch), class: past ? 'on' : '' }, 'آخر 14 يوماً')), h('div', { class: 'an-seg' }, h('a', { href: link(past, ''), class: ch ? '' : 'on' }, 'كل القنوات'), o.channels.map(c => h('a', { href: link(past, c.service), class: ch === c.service ? 'on' : '' }, (CT_CH[c.service] || [c.service])[0]))), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, o.synced_at ? ['آخر تحديث من Buffer: ', ctTime(o.synced_at)] : '')));
    if (!list.length) { main.appendChild(h('div', { class: 'card muted' }, !o.channels.length ? ['لم يُربط Buffer بعد. ', h('a', { href: '#/content/social?tab=settings' }, 'اربطه من الإعدادات')] : past ? 'لا توجد منشورات في هذه الفترة.' : 'لا يوجد محتوى مجدول. يظهر هنا كل منشور مع وقت إرساله، بما فيها ما يُضاف في Buffer مباشرة.')); return null; }
    const days = [...new Set(list.map(p => ctDay(p.publish_at)))];
    for (const d of days) { const ps = list.filter(p => ctDay(p.publish_at) === d); main.appendChild(h('section', { class: 'ct-day' }, h('h2', null, ctDayName(d), h('span', { class: 'ct-n' }, num(ps.length))), h('div', { class: 'ct-posts' }, ps.map(ctPost)))); }
    return null;
  }
  const ctMedia = (p) => [...(p.media || []), ...((p.data || {}).thread || []).flatMap(t => t.media || [])];
  function ctThumb(p) { const m = ctMedia(p)[0]; const img = m && (m.type === 'image' ? m.url : m.thumbnail); return img ? h('img', { class: 'ct-thumb', src: img, alt: '', loading: 'lazy' }) : m ? h('span', { class: 'ct-thumb ct-vid' }, icon('player-play')) : h('span', { class: 'ct-thumb' }, icon('message-2')); }
  function ctPost(p) {
    return h('button', { class: 'ct-post', type: 'button', onclick: () => ctPostDialog(p) }, ctThumb(p), h('span', { class: 'ct-post-b' }, h('span', { class: 'row' }, ctTime(p.publish_at), ctChan(p.channel), ctTag(CT_ST, p.status), ['scheduled', 'approved'].includes(p.status) ? cdChip(p.publish_at) : null, p.slug ? h('span', { class: 'ct-tag' }, 'مقال') : null, p.origin === 'import' ? h('span', { class: 'ct-tag' }, 'من Buffer') : null), h('span', { class: 'ct-text', dir: 'auto' }, p.text || p.title), p.error ? h('span', { class: 'small ct-err' }, p.error) : null));
  }
  // Planned social topics: ideas the executor makes before inventing new ones.
  function ctSocialTopic(x, onDay, services) {
    const d = (x && x.data) || {}; const list = services && services.length ? services : Object.keys(CT_CH);
    const title = h('input', { type: 'text', required: true, maxlength: 300, value: (x && x.title) || '', placeholder: 'الفكرة باختصار، مثل: خطأ يكلف المتجر مبيعاته' });
    const day = h('input', { type: 'date', value: (x && x.planned_for) || onDay || '' });
    const pillar = h('input', { type: 'text', maxlength: 200, value: d.pillar || '', placeholder: 'ركيزة المحتوى كما في الدليل' });
    const angle = h('textarea', { rows: 3, value: d.angle || '', placeholder: 'الزاوية: ما النقطة التي يركز عليها المنشور؟' });
    const boxes = list.map(c => { const box = h('input', { type: 'checkbox', value: c, checked: (d.channels || []).includes(c) }); return { c, box, el: h('label', { class: 'check' }, box, h('span', null, (CT_CH[c] || [c])[0])) }; });
    const body = [fld('الموضوع أو الفكرة', title, null, true), h('div', { class: 'grid2' }, fld('التاريخ المخطط', day, 'اتركه فارغاً ليُنفَّذ بعد المواضيع المؤرخة.'), fld('الركيزة', pillar)),
      h('div', { class: 'f' }, h('span', null, 'القنوات'), h('div', { class: 'row ct-chips' }, boxes.map(b => b.el)), h('small', null, 'بدون اختيار يعني كل القنوات.')),
      fld('الزاوية', angle),
      x && can('content.write') ? h('div', { class: 'row' }, h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (confirm('حذف الموضوع من خطة السوشال؟')) ctAct(async () => { const r = await api('POST', `/content/items/${x.id}/cancel`); const dl = document.querySelector('dialog'); if (dl) dl.close(); return r; }, 'حُذف من الخطة'); } }, icon('trash'), 'حذف من الخطة')) : null];
    dialog(x ? 'تعديل موضوع السوشال' : 'موضوع سوشال جديد', body, async () => {
      const b = { title: title.value, planned_for: day.value || null, channels: boxes.filter(b2 => b2.box.checked).map(b2 => b2.c), pillar: pillar.value, angle: angle.value };
      const r = x ? await api('PATCH', `/content/items/${x.id}`, b) : await api('POST', '/content/social-topics', b); toast('حُفظ'); route(); return r; }, 'حفظ');
  }
  function ctSocialPlan(items, o) {
    const services = o.channels.map(c => c.service); const write = can('content.write');
    const row = (x) => { const d = x.data || {}; const chans = (d.channels || []).length ? d.channels.map(c => (CT_CH[c] || [c])[0]).join('، ') : 'كل القنوات';
      return h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-d' }, h('bdi', null, x.planned_for ? RY(`${x.planned_for}T12:00:00+03:00`, { day: 'numeric', month: 'short' }) : 'بلا موعد')),
        h('div', { class: 'ct-row-m' }, h('b', null, x.title), h('div', { class: 'small muted' }, [chans, d.pillar].filter(Boolean).join(' · ')), d.angle ? h('div', { class: 'small muted' }, d.angle) : null),
        ctTag(CT_ST, x.status),
        write ? h('div', { class: 'row ct-row-a' },
          h('button', { class: 'btn sm', type: 'button', title: 'تعديل الموضوع', 'aria-label': `تعديل ${x.title}`, onclick: () => ctSocialTopic(x, null, services) }, icon('pencil')),
          h('button', { class: 'btn sm danger', type: 'button', title: 'حذف من الخطة', 'aria-label': `حذف ${x.title}`, onclick: () => { if (confirm('حذف الموضوع من خطة السوشال؟')) ctAct(() => api('POST', `/content/items/${x.id}/cancel`), 'حُذف من الخطة'); } }, icon('trash'))) : null); };
    return h('section', { class: 'card' }, h('div', { class: 'nx-row' }, h('div', null, h('h2', null, 'خطة مواضيع السوشال'),
      h('p', { class: 'small muted' }, 'ينفّذ المساعد المنفّذ هذه المواضيع أولاً في أيامها، قبل ابتكار مواضيع جديدة. تظهر أيضاً في تقويم المحتوى.')),
      h('span', { class: 'spacer' }), write ? ctBtn('plus', 'إضافة موضوع', () => ctSocialTopic(null, null, services), 'primary') : null),
      items.length ? h('div', { class: 'ct-list' }, items.map(row)) : h('p', { class: 'muted' }, 'الخطة فارغة. أضف مواضيع، وإلا ابتكر المساعد المنفّذ مواضيع كل ليلة وفق الدليل.'));
  }
  function ctPostDialog(p) {
    const d = p.data || {}; const media = ctMedia(p); const edit = can('content.write') && ['review', 'approved', 'scheduled'].includes(p.status); const thread = (d.thread || []).length > 0;
    const t = h('textarea', { rows: 8, dir: 'auto', value: p.text || '', readonly: !edit || thread }); const at = h('input', { type: 'datetime-local', value: ctLocal(p.publish_at), disabled: !edit });
    const go = (path, msg, body) => async () => { if (await act(() => api('POST', `/content/items/${p.id}/${path}`, body || {}), msg)) { const dl = document.querySelector('dialog'); if (dl) dl.close(); route(); } };
    const body = h('div', null, h('div', { class: 'row' }, ctChan(p.channel), ctTag(CT_ST, p.status), p.url ? h('a', { class: 'btn sm', href: p.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'فتح المنشور') : null), p.error ? h('div', { class: 'msg err small' }, p.error) : null,
      media.length ? h('div', { class: 'ct-media' }, media.map(m => (m.type === 'video' ? h('video', { src: m.url, poster: m.thumbnail || undefined, controls: true, preload: 'metadata' }) : h('a', { href: m.url, target: '_blank', rel: 'noopener' }, h('img', { src: m.url, alt: m.alt || '', loading: 'lazy' }))))) : null,
      thread ? h('ol', { class: 'ct-thread' }, d.thread.map(x => h('li', { dir: 'auto' }, x.text))) : fld('النص', t), fld('وقت الإرسال (توقيت الرياض)', at, p.status === 'scheduled' ? 'أي تعديل ينعكس في Buffer مباشرة.' : null), d.concept ? h('p', { class: 'small muted' }, `الفكرة: ${d.concept}${d.sound ? ` · الصوت: ${d.sound}` : ''}`) : null,
      h('div', { class: 'row' }, p.status === 'review' && can('content.approve') ? [h('button', { class: 'btn sm primary', type: 'button', onclick: go('approve', 'اعتُمد المنشور') }, icon('check'), 'اعتماد'), h('button', { class: 'btn sm', type: 'button', onclick: () => ctReturn(p) }, icon('x'), 'رفض')] : null,
        p.status === 'failed' && can('content.approve') ? h('button', { class: 'btn sm primary', type: 'button', onclick: () => { if (confirm('تأكدت من الحساب أن المنشور لم يُنشر؟ ستُرسل نسخة جديدة.')) go('retry', 'سيُرسل خلال دقائق')(); } }, icon('refresh'), 'إعادة الإرسال') : null,
        edit || p.status === 'failed' ? h('button', { class: 'btn sm danger', type: 'button', onclick: () => { if (confirm('إلغاء المنشور؟')) go('cancel', 'أُلغي المنشور')(); } }, icon('trash'), 'إلغاء المنشور') : null));
    dialog('المنشور', body, async () => { if (!edit) return true; const b = {}; if (!thread && t.value.trim() !== (p.text || '').trim()) b.text = t.value; if (ctLocal(p.publish_at) !== at.value) b.publish_at = ctIso(at.value); if (!Object.keys(b).length) return true; const r = await api('PATCH', `/content/items/${p.id}`, b); toast('حُفظ'); route(); return r; }, edit ? 'حفظ' : 'إغلاق');
  }

  // ---------- shared tabs: run log, instructions, settings ----------
  async function ctRuns(main, streams) {
    const r = await api('GET', `/content/runs?stream=${streams}`); const name = { blog: 'كتابة مقال', blog_social: 'مشاركة مقال', social: 'محتوى السوشال' }; const why = { schedule: 'تلقائي', manual: 'من اللوحة', chat: 'من الشات' };
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'سجل التشغيل'), r.items.length ? h('div', { class: 'ct-list' }, r.items.map(x => h('details', { class: 'ct-run' }, h('summary', null, h('span', { class: 'ct-row-d' }, h('bdi', null, RY(x.created_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))), h('b', null, name[x.stream]), h('span', { class: 'small muted' }, why[x.origin]), h('span', { class: 'spacer' }), ctTag(CT_RUN, x.status)),
      h('div', { class: 'ct-run-b' }, x.fire_error ? h('div', { class: 'msg err small' }, `بدء التنفيذ الفوري: ${x.fire_error}`) : null, x.error && x.error !== x.report ? h('div', { class: 'msg err small' }, x.error === 'not finished in time' ? 'لم تصل نتيجة قبل وقت التنبيه.' : x.error) : null, x.report ? h('p', { class: 'ct-report', dir: 'auto' }, x.report) : null,
        h('div', { class: 'row' }, x.session_url ? h('a', { class: 'btn sm', href: x.session_url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'جلسة التنفيذ') : null, ['queued', 'fired', 'claimed'].includes(x.status) && can('content.write') ? ctBtn('x', 'إيقاف', () => { if (confirm('إيقاف هذا التشغيل؟')) ctAct(() => api('POST', `/content/runs/${x.id}/stop`), 'أُوقف'); }, 'danger') : null))))) : h('p', { class: 'muted' }, 'لم يعمل بعد.')));
  }
  // Line diff (longest common subsequence) so a proposal shows exactly what changes.
  function ctDiff(a, b) {
    const A = String(a || '').split('\n'); const B = String(b || '').split('\n'); let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++; let ea = A.length; let eb = B.length; while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
    const x = A.slice(s, ea); const y = B.slice(s, eb); const out = []; const same = (n) => { if (n) out.push(['', `${num(n)} سطر بدون تغيير`, 'gap']); }; same(s);
    if (x.length * y.length > 4e6) { x.forEach(l => out.push(['-', l])); y.forEach(l => out.push(['+', l])); } else {
      const w = y.length + 1; const T = new Uint16Array((x.length + 1) * w); for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) T[i * w + j] = x[i] === y[j] ? T[(i + 1) * w + j + 1] + 1 : Math.max(T[(i + 1) * w + j], T[i * w + j + 1]);
      let i = 0; let j = 0; while (i < x.length || j < y.length) { if (i < x.length && j < y.length && x[i] === y[j]) { out.push(['', x[i]]); i++; j++; } else if (j >= y.length || (i < x.length && T[(i + 1) * w + j] >= T[i * w + j + 1])) out.push(['-', x[i++]]); else out.push(['+', y[j++]]); } }
    same(A.length - ea); return h('div', { class: 'ct-diff', dir: 'auto' }, out.map(([k, l, g]) => h('div', { class: g || (k === '+' ? 'add' : k === '-' ? 'del' : '') }, l || ' ')));
  }
  // Plain explanations next to the settings they explain (owner 6.76).
  const ctNote = (title, ...lines) => h('div', { class: 'ct-help' }, h('span', { class: 'ct-help-i' }, icon('info-circle')), h('div', null, h('b', null, title), h('ul', null, lines.filter(Boolean).map(l => h('li', null, l)))));
  const ctHm = (t) => RY(`2026-01-01T${t}:00+03:00`, { hour: 'numeric', minute: '2-digit' });
  /** How the times of a section work together, with an example from its own saved settings. */
  function ctTimesNote(s, o) {
    const c = s.settings; const run = c.run_times[0]; const times = o.claude.pass_times; const nextDay = !o.claude.linked && !times.some(t => t >= run); const pass = o.claude.linked ? run : (times.find(t => t >= run) || times[0]);
    const go = `يبدأ التجهيز ${ctHm(pass)}${nextDay ? ' من اليوم التالي' : ''}`;
    const example = s.key === 'blog' ? (nextDay || pass >= c.publish_time ? `${go}، وهذا بعد وقت النشر ${ctHm(c.publish_time)}، فينزل المقال مباشرة بعد ما يكتمل.` : `${go}، وينزل المقال ${ctHm(c.publish_time)}.`) : s.key === 'social' ? `${go}، وتنزل المنشورات في أوقات كل قناة المكتوبة تحت.` : `${go}، وتنزل المنشورات بعده في أقرب وقت فاضي.`;
    return ctNote('كيف تعمل المواعيد؟', [h('b', null, 'وقت التجهيز: '), 'متى يبدأ المساعد المنفّذ العمل. ليس وقت النشر.'],
      [h('b', null, 'وقت النشر: '), s.key === 'blog_social' ? 'تختاره اللوحة: أقرب وقت فاضي لكل قناة بعد ما تجهز المنشورات.' : 'تحدده اللوحة وتلتزم به، حتى لو جهز المحتوى قبله بساعات.'], [h('b', null, 'مثال بإعداداتك المحفوظة: '), example],
      'أي تعديل هنا يُطبق من التشغيل القادم، ولا تحتاج تغيير شيء عند المساعد المنفّذ. المجدول من قبل لا يتغير وقته إلا إذا عدّلته من صفحته.',
      !o.claude.linked && can('content.manage') ? ['المساعد المنفّذ يمر على اللوحة الساعة ', times.map(ctHm).join('، '), '. هذه الأوقات وحدها محفوظة عند المنفّذ أيضاً، وتُعدَّل في المكانين. ', h('a', { href: '#/ai?tab=claude' }, 'التفاصيل')] : null);
  }
  async function ctGuides(main, keys, o) {
    const all = (await api('GET', '/content/guides')).items; const edit = can('content.manage');
    const names = { blog: 'كتابة المقالات', blog_social: 'نشر المقالات في السوشال', social: 'محتوى السوشال ميديا' }; const off = o.streams.filter(s => !s.enabled && (keys.includes('social-run') ? s.key === 'social' : s.key !== 'social')).map(s => names[s.key]);
    main.appendChild(ctNote('كيف تعمل التعليمات؟', 'مكانها هذه الصفحة فقط. يقرأ المساعد المنفّذ آخر نسخة معتمدة كاملة قبل كل عمل، فلا تحتاج تغيير شيء فيه.', 'التعديل يُطبق من التشغيل القادم. المكتوب قبله لا يتغير.', 'كل حفظ إصدار جديد، وتقدر ترجع لأي إصدار سابق.',
      off.length ? h('b', null, `متوقف الآن في اللوحة: ${off.join('، ')}. أي تعديل على تعليماته يُحفظ، ويُطبق في العمل التلقائي بعد تشغيل القسم من الإعدادات.`) : null));
    for (const k of keys) { const g = all.find(x => x.key === k);
      main.appendChild(h('section', { class: 'card' }, h('div', { class: 'nx-row' }, h('div', null, h('h2', null, g.title), h('p', { class: 'small muted' }, g.version ? [`الإصدار ${num(g.version)} · `, h('bdi', null, fmtDate(g.updated_at)), g.note ? ` · ${g.note}` : ''] : 'لم تُضف بعد', g.shared ? ' · مشترك مع قسم مشاركة المقالات' : '')), h('span', { class: 'spacer' }),
        g.version ? ctBtn('history', 'الإصدارات', () => ctVersions(g)) : null, edit ? ctBtn('pencil', g.version ? 'تعديل' : 'إضافة', () => ctGuideEdit(g), 'primary') : null),
        g.draft ? h('div', { class: 'ct-draft' }, h('b', null, 'تعديل مقترح من الشات'), h('p', { class: 'small muted' }, h('bdi', null, fmtDate(g.draft.at)), g.draft.note ? ` · ${g.draft.note}` : '', ` · ${num(g.draft.body.length)} حرف · بصمة النص `, h('bdi', { class: 'mono' }, g.draft.sha256.slice(0, 12))), g.version ? ctDiff(g.body, g.draft.body) : h('pre', { class: 'ct-body', dir: 'auto' }, g.draft.body),
          edit ? h('div', { class: 'row' }, ctBtn('check', 'اعتماد ونشر', () => { if (confirm('اعتماد هذا النص؟ يُطبق من التشغيل القادم.')) ctAct(() => api('POST', `/content/guides/${k}/decide`, { accept: true, expected_sha256: g.draft.sha256 }), 'اعتُمد الإصدار الجديد'); }, 'primary'), ctBtn('x', 'رفض', () => { if (confirm('رفض المقترح؟')) ctAct(() => api('POST', `/content/guides/${k}/decide`, { accept: false }), 'رُفض المقترح'); })) : null) : null,
        g.version ? h('details', null, h('summary', { class: 'small' }, 'عرض النص الحالي'), h('pre', { class: 'ct-body', dir: 'auto' }, g.body)) : null)); }
  }
  function ctGuideEdit(g) {
    const t = h('textarea', { rows: 22, dir: 'auto', class: 'ct-edit', value: g.body || '', required: true }); const n = h('input', { type: 'text', maxlength: 300, placeholder: 'مثلاً: منع اللون الذهبي في الأغلفة' });
    dialog(g.title, [t, fld('ماذا غيّرت؟', n)], async () => { const r = await api('PUT', `/content/guides/${g.key}`, { body: t.value, note: n.value, expected_version: g.version }); toast('حُفظ كإصدار جديد'); route(); return r; }, 'حفظ كإصدار جديد');
  }
  async function ctVersions(g) {
    const r = await api('GET', `/content/guides/${g.key}/versions`);
    dialog(`إصدارات «${g.title}»`, h('div', { class: 'ct-list' }, r.items.map((v, i) => h('details', { class: 'ct-run' }, h('summary', null, h('b', null, `الإصدار ${num(v.version)}`), h('span', { class: 'small muted' }, h('bdi', null, fmtDate(v.created_at)), v.note ? ` · ${v.note}` : ''), h('span', { class: 'spacer' }), v.version === g.version ? h('span', { class: 'ct-tag ok' }, 'الحالي') : null), r.items[i + 1] ? ctDiff(r.items[i + 1].body, v.body) : h('pre', { class: 'ct-body', dir: 'auto' }, v.body),
      v.version !== g.version && can('content.manage') ? ctBtn('refresh', 'استرجاع هذا الإصدار', async () => { if (confirm(`استرجاع الإصدار ${v.version}؟`) && await act(() => api('POST', `/content/guides/${g.key}/restore`, { version: v.version }), 'استُرجع')) { const d = document.querySelector('dialog'); if (d) d.close(); route(); } }) : null))), async () => true, 'إغلاق');
  }
  function ctTimes(list, label, hint, onChange) {
    const st = [...list]; const box = h('div', { class: 'ct-times' });
    const draw = () => { clear(box); st.forEach((t, i) => box.appendChild(h('span', { class: 'ct-timebox' }, h('input', { type: 'time', value: t, required: true, 'aria-label': label, onchange: (e) => { st[i] = e.target.value; if (onChange) onChange(st.filter(Boolean)); } }), h('button', { type: 'button', class: 'btn sm', 'aria-label': 'حذف الوقت', onclick: () => { st.splice(i, 1); draw(); if (onChange) onChange(st.filter(Boolean)); } }, icon('x'))))); box.appendChild(ctBtn('plus', 'وقت', () => { st.push('12:00'); draw(); if (onChange) onChange(st.filter(Boolean)); })); }; draw();
    return { el: h('div', { class: 'f' }, h('span', null, label), box, hint ? h('small', null, hint) : null), value: () => st.filter(Boolean) };
  }
  // On/off, timing, approval and checks of one section.
  function ctStream(main, s, o) {
    const c = s.settings; const name = { blog: 'كتابة المقالات', blog_social: 'نشر المقالات في السوشال', social: 'محتوى السوشال ميديا' }[s.key]; const put = (b, m) => ctAct(() => api('PUT', `/content/streams/${s.key}`, b), m); const manage = can('content.manage');
    main.appendChild(h('section', { class: 'card ct-switch' + (s.enabled ? ' on' : '') }, h('div', { class: 'nx-row' }, h('div', null, h('h2', null, `${name}: ${s.enabled ? 'يعمل تلقائياً' : 'متوقف'}`), h('p', { class: 'small muted' }, s.enabled ? ['التشغيل القادم: ', ctWhen(s.next_run_at)] : 'لن يبدأ شيء تلقائياً، ولن تُرسل المنشورات الجاهزة لهذا القسم.')), h('span', { class: 'spacer' }),
      h('button', { class: 'btn ' + (s.enabled ? 'danger' : 'primary'), type: 'button', disabled: !s.enabled && s.setup.length > 0, onclick: () => { if (confirm(s.enabled ? 'إيقاف التشغيل الآلي؟' : 'تشغيل القسم آلياً؟ إذا كانت مهمة قديمة عند أي مساعد تنشر نفس المحتوى فأوقفها أولاً حتى لا يتكرر.')) put({ enabled: !s.enabled }, s.enabled ? 'أُوقف' : 'يعمل الآن'); } }, s.enabled ? 'إيقاف' : 'تشغيل')),
      s.setup.length ? h('div', { class: 'ct-setup' }, h('b', null, 'أكمل هذه الخطوات أولاً:'), h('ul', null, s.setup.map(x => h('li', null, x.text)))) : null));
    main.appendChild(ctTimesNote(s, o));
    const days = CT_DAYS.map((d, i) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: i, checked: c.days.includes(i) }), h('span', null, d))); const runs = ctTimes(c.run_times, s.key === 'blog' ? 'متى يبدأ المساعد المنفّذ الكتابة؟' : 'متى يبدأ المساعد المنفّذ التجهيز؟', o.claude.linked ? 'توقيت الرياض. يبدأ في الوقت المحدد بفارق دقيقة تقريباً.' : 'توقيت الرياض. ينفّذه المساعد المنفّذ في أول مرور بعد هذا الوقت. وقت النشر نفسه دقيق ولا يتأثر.');
    const n = (k, min, max) => h('input', { type: 'number', min, max, value: c[k], required: true }); const alert = n('alert_after_minutes', 15, 720); const missMail = h('input', { type: 'checkbox', checked: c.missed_email_enabled !== false }); const missCool = n('missed_email_cooldown_hours', 1, 720); if (c.missed_email_cooldown_hours == null) missCool.value = 24; const pub = s.key === 'blog' ? h('input', { type: 'time', value: c.publish_time, required: true }) : null; const gap = s.key !== 'blog' ? n('min_gap_minutes', 0, 240) : null; const hor = s.key === 'social' ? n('horizon_days', 1, 14) : null;
    const slots = s.key === 'social' ? o.channels.map(ch => { const v = c.slots[ch.service] || { week: [], weekend: [] }; return { k: ch.service, w: ctTimes(v.week, 'الأحد إلى الخميس'), e: ctTimes(v.weekend, 'الجمعة والسبت') }; }) : [];
    main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); const b = { days: days.map(l => l.querySelector('input')).filter(i => i.checked).map(i => Number(i.value)), run_times: runs.value(), alert_after_minutes: Number(alert.value), missed_email_enabled: missMail.checked, missed_email_cooldown_hours: Number(missCool.value) }; if (pub) b.publish_time = pub.value; if (gap) b.min_gap_minutes = Number(gap.value); if (hor) b.horizon_days = Number(hor.value);
      if (slots.length) b.slots = { ...c.slots, ...Object.fromEntries(slots.map(x => [x.k, { week: x.w.value(), weekend: x.e.value() }])) }; put({ settings: b }, 'حُفظت المواعيد'); } }, h('h2', null, 'المواعيد'), h('div', { class: 'f' }, h('span', null, 'الأيام'), h('div', { class: 'row ct-days' }, days)), runs.el,
      slots.length ? h('div', null, h('h3', null, 'أوقات النشر لكل قناة'), slots.map(x => h('fieldset', { class: 'ct-slot' }, h('legend', null, ctChan(x.k)), x.w.el, x.e.el))) : null,
      h('div', { class: 'grid2' }, pub ? fld('وقت نشر المقال', pub, 'إذا اكتمل بعد هذا الوقت يُنشر مباشرة.') : null, hor ? fld('كم يوماً يجهّز مقدماً؟', hor) : null, gap ? fld('أقل فاصل بين منشورين في القناة (دقيقة)', gap) : null, fld('نبّهني إذا لم يكتمل خلال (دقيقة)', alert, 'تنبيه في اللوحة دائماً، وبالبريد حسب الضبط التالي.'), fld('فاصل تكرار بريد الفوات (ساعة)', missCool, '24 = بريد فوات واحد باليوم لهذا القسم كحد أقصى')), h('label', { class: 'check' }, missMail, h('span', null, 'إرسال بريد عند فوات تشغيلة أو فشلها في هذا القسم')), h('button', { class: 'btn primary', type: 'submit' }, 'حفظ المواعيد')));
    if (!manage) return;
    const mode = h('select', null, h('option', { value: 'auto' }, 'ينشر تلقائياً بعد اجتياز الفحص'), h('option', { value: 'review' }, 'ينتظر اعتمادي دائماً')); mode.value = c.review; const chat = h('input', { type: 'checkbox', checked: c.chat_approval }); const fw = h('textarea', { rows: 2, value: (c.forbidden_words || []).join('\n') });
    const cats = s.key === 'blog' ? Object.entries(CT_CAT).map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: k, checked: c.review_categories.includes(k) }), h('span', null, l))) : []; const mw = s.key === 'blog' ? n('min_words', 100, 5000) : null; const ms = s.key === 'blog' ? n('min_sources', 0, 20) : null;
    const sz = c.sizes ? o.channels.flatMap(ch => ['image', 'video'].map(t => ({ ch: ch.service, t, i: h('input', { type: 'text', class: 'ltr', dir: 'ltr', pattern: '[0-9]{3,4}x[0-9]{3,4}', value: ((c.sizes[ch.service] || {})[t]) || '' }) }))) : [];
    main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); const b = { review: mode.value, chat_approval: chat.checked, forbidden_words: fw.value.split('\n').map(x => x.trim()).filter(Boolean) }; if (mw) Object.assign(b, { min_words: Number(mw.value), min_sources: Number(ms.value), review_categories: cats.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value) });
      if (sz.length) { b.sizes = clone(c.sizes); for (const x of sz) { b.sizes[x.ch] = b.sizes[x.ch] || {}; if (x.i.value) b.sizes[x.ch][x.t] = x.i.value; else delete b.sizes[x.ch][x.t]; } } put({ settings: b }, 'حُفظت القواعد'); } }, h('h2', null, 'الاعتماد والفحص'), fld('قبل النشر', mode),
      cats.length ? h('div', { class: 'f' }, h('span', null, 'تصنيفات تنتظر اعتمادي دائماً'), h('div', { class: 'row ct-days' }, cats), h('small', null, 'ننصح بها لمقالات الأنظمة والامتثال.')) : null, h('label', { class: 'check' }, chat, h('span', null, 'اسمح بالاعتماد من الشات عندما أطلبه')),
      sz.length ? h('div', null, h('h3', null, 'المقاسات الملزمة'), h('p', { class: 'small muted' }, 'تقيس اللوحة كل ملف بنفسها وترفض أي مقاس مختلف.'), h('div', { class: 'nx-grid' }, sz.map(x => fld(`${(CT_CH[x.ch] || [x.ch])[0]}: ${x.t === 'image' ? 'صورة' : 'فيديو'}`, x.i)))) : null,
      mw ? h('div', { class: 'grid2' }, fld('أقل عدد كلمات', mw), fld('أقل عدد مصادر خارجية', ms)) : null, fld('كلمات ممنوعة (كلمة في كل سطر)', fw, 'أي محتوى يحويها يُرفض آلياً. الشرطة الطويلة ممنوعة دائماً.'), h('button', { class: 'btn primary', type: 'submit' }, 'حفظ القواعد')));
  }
  async function ctConnections(main, which) {
    const c = await api('GET', '/content/connections'); const put = (b, m) => ctAct(() => api('PUT', '/content/connections', b), m); const state = (ok) => h('span', { class: 'ct-tag ' + (ok ? 'ok' : 'warn') }, ok ? 'مربوط' : 'غير مربوط');
    if (which.includes('blog') && which.includes('buffer')) {
      // Executor summary (owner 6.96): management stays with MCP connections
      // because the executor is an MCP connection governing commands and
      // landing requests too; this tab shows who runs blog/social work.
      const reg = c.pass_registry || [];
      const pinned = reg.find(e => e.mode === 'pinned');
      const pending = reg.filter(e => e.pending_order && !e.order_acknowledged_at).length;
      main.appendChild(h('section', { class: 'card' },
        h('div', { class: 'nx-row' }, h('h2', null, 'المنفّذ والمرور'), h('span', { class: 'spacer' }),
          h('span', { class: 'ct-tag ' + (pinned ? 'ok' : 'info') }, pinned ? 'منفّذ مثبّت' : 'أي اتصال مؤهل')),
        h('p', { class: 'small' }, pinned
          ? ['المساعد المنفّذ الحالي للمدونة والسوشال وكل العمل المجدول: ', h('b', null, pinned.name), ` (${MCP_CLIENT_AR[pinned.client_type] || pinned.client_type})، ومواعيد مروره: ${(pinned.pass_times || []).join('، ')} بتوقيت الرياض.`]
          : 'لا يوجد منفّذ مثبّت: أول اتصال MCP مؤهل يمر يستلم عمل المدونة والسوشال وكل العمل المجدول.'),
        executorScope(),
        pending ? h('p', { class: 'small' }, `أوامر منصة بانتظار تأكيد الاستلام: ${num(pending)}. تصل عند فحص المساعد القادم أو فوراً عبر رابط تشغيله.`) : null,
        h('p', { class: 'small muted' }, 'الإدارة في اتصالات MCP؛ هنا ملخص فقط.'),
        h('a', { class: 'btn', href: '#/ai?tab=mcp' }, icon('plug'), 'إدارة المنفّذ والمرور في اتصالات MCP')));
    }
    const test = (w) => ctBtn('refresh', 'اختبار', async () => { const r = await act(() => api('POST', `/content/connections/${w}/test`)); if (r) toast(r.ok ? 'الاتصال يعمل' : r.error, !r.ok); });
    if (which.includes('buffer')) { const k = secretInput(c.buffer.api_key, 'content.buffer.api_key', ''); const lim = h('input', { type: 'number', min: 1, max: 2000, value: c.buffer.queue_limit }); const boxes = c.buffer.channels.map(x => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: x.id, checked: x.enabled }), h('span', null, ctChan(x.service), ' ', h('bdi', null, x.name), x.disconnected ? h('span', { class: 'ct-err' }, ' (مفصول في Buffer)') : null)));
      // Sync settings (owner 6.178): Buffer's free plan caps API calls at 3,000 per rolling
      // 30 days for the whole account, separate from the 10-queued-per-channel limit.
      const sy = c.buffer.sync || { enabled: true, times: ['08:00', '14:00', '19:30', '23:40'], monthly_budget: 2400, pause_hours: 12, publish_probe_hours: 1, estimated_monthly_calls: 120, calls_30d: 0 };
      const syncOn = h('input', { type: 'checkbox', checked: sy.enabled !== false });
      const estimate = h('b', null, num((sy.times || []).length * 30));
      const syncTimes = ctTimes(sy.times || [], 'أوقات المزامنة التلقائية (توقيت الرياض)', null, (list) => { estimate.textContent = num(list.length * 30); });
      const budget = h('input', { type: 'number', min: 100, max: 100000, value: sy.monthly_budget, required: true });
      const pauseH = h('input', { type: 'number', min: 1, max: 72, value: sy.pause_hours, required: true });
      const probeH = h('input', { type: 'number', min: 0, max: 12, value: sy.publish_probe_hours == null ? 1 : sy.publish_probe_hours, required: true });
      const syncStatus = [
        h('p', { class: 'small' }, ['طلبات اللوحة إلى Buffer آخر 30 يوم: ', h('b', null, num(sy.calls_30d || 0)), ` من حدك الشهري للمزامنة التلقائية (${num(sy.monthly_budget)}). هذا عدّ اللوحة وحدها؛ حد Buffer نفسه 3,000 طلب لكل الحساب وكل ربطاته.`]),
        sy.last_sync_at ? h('p', { class: 'small' }, ['آخر مزامنة ناجحة: ', h('bdi', null, fmtDate(sy.last_sync_at))]) : h('p', { class: 'small' }, 'لم تتم مزامنة ناجحة بعد.'),
        sy.paused ? h('p', { class: 'small ct-err' }, ['المزامنة موقّفة الآن: Buffer رد بحد الطلبات، فلا مزامنة تلقائية حتى ', h('bdi', null, fmtDate(sy.paused_until)), '. المنشورات المجدولة داخل Buffer تخرج في مواعيدها، والجاهزة في اللوحة تنتظر.',
          sy.next_publish_probe_at ? [' تجربة النشر القادمة في ', h('bdi', null, fmtDate(sy.next_publish_probe_at)), ' إن كان منشور معتمد منتظرًا؛ إن نجحت عاد النشر طبيعيًا، وإن رد Buffer بالحد تجدد الإيقاف.'] : ' لا تجربة نشر أثناء هذا الإيقاف.',
          ' زر «اختبار» أو مزامنة يدوية يجرب مرة واحدة قبلها.']) : null,
        !sy.paused && sy.budget_reached ? h('p', { class: 'small ct-err' }, 'المزامنة التلقائية موقّفة لأن طلبات اللوحة وصلت حدك الشهري. النشر مستمر، والمزامنة اليدوية تعمل، وتعود التلقائية كلما تحررت طلبات قديمة من نافذة 30 يوم.') : null];
      main.appendChild(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); const b = { queue_limit: Number(lim.value), sync: { enabled: syncOn.checked, times: syncTimes.value(), monthly_budget: Number(budget.value), pause_hours: Number(pauseH.value), publish_probe_hours: Number(probeH.value) } }; if (k.value) b.api_key = k.value; else if (boxes.length) b.enabled = boxes.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value); put({ buffer: b }, 'حُفظ ربط Buffer'); } }, h('div', { class: 'nx-row' }, h('h2', null, 'Buffer'), h('span', { class: 'spacer' }), state(c.buffer.api_key.set && boxes.length)), h('p', { class: 'small muted' }, 'أنشئ مفتاح API من إعدادات حسابك في Buffer والصقه هنا. منه تنشر اللوحة وتعرض المجدول.'), fld('مفتاح Buffer', k, 'يُحفظ مشفّراً'),
        boxes.length ? h('div', { class: 'f' }, h('span', null, `القنوات المفعّلة${c.buffer.organization ? ` (${c.buffer.organization})` : ''}`), h('div', { class: 'ct-chs' }, boxes)) : null, fld('حد المنشورات المجدولة لكل قناة في باقتك', lim, 'الباقي ينتظر في طابور اللوحة ويُرسل تلقائياً عند توفر مكان أو عند موعده.'),
        h('h3', null, 'مزامنة Buffer وحماية حد الطلبات'),
        h('p', { class: 'small' }, 'المزامنة تقرأ من Buffer ما نُشر وما تغيّر هناك. كل مزامنة طلب واحد، فالأوقات الأربعة الافتراضية تكلف نحو 120 طلبًا بالشهر بدل آلاف. أوقاتها بعد موجات النشر: صباحًا وظهرًا ومساءً وآخر الليل.'),
        h('label', { class: 'check' }, syncOn, h('span', null, 'المزامنة التلقائية تعمل')),
        syncTimes.el,
        h('p', { class: 'small' }, ['تقدير طلبات المزامنة بالشهر بهذه الأوقات: ', estimate, ' طلبًا (عدد الأوقات × 30، طلب واحد لكل مزامنة).']),
        h('div', { class: 'grid2' },
          fld('حد طلبات اللوحة الشهري للمزامنة التلقائية', budget, 'عند بلوغه تقف المزامنة التلقائية وحدها، والنشر والمزامنة اليدوية يستمران. الافتراضي 2,400 من حد Buffer البالغ 3,000.'),
          fld('مدة إيقاف المزامنة بعد رد Buffer بحد الطلبات (ساعة)', pauseH, 'خلالها لا مزامنة تلقائية، حتى لا تحرق اللوحة ما يتحرر من الحد. الافتراضي 12 ساعة.'),
          fld('تجربة النشر أثناء الإيقاف كل (ساعة)', probeH, 'أثناء الإيقاف تجرّب اللوحة نشر منشور معتمد واحد منتظر كل هذه المدة، ولا تجرّب إلا إن كان منشور منتظرًا فعلًا. إن نجحت التجربة عاد النشر طبيعيًا، وإن رد Buffer بالحد تجدد الإيقاف. صفر يعني إيقافًا كاملًا بلا تجربة. الافتراضي ساعة.')),
        syncStatus,
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'), c.buffer.api_key.set ? [test('buffer'), ctBtn('refresh', 'تحديث القنوات', () => put({ buffer: { refresh: true } }, 'حُدّثت القنوات'))] : null))); }
    if (which.includes('blog')) {
      // Blog keys per assistant (owner 6.80): Claude's existing connector key
      // is the table's first row (untouched), assistant keys follow it.
      const card = h('section', { class: 'card' }); main.appendChild(card);
      const paintBlog = async () => {
        const bk = await api('GET', '/content/blog-keys').catch(() => ({ client_types: ['muse', 'claude', 'chatgpt', 'custom'], items: [] }));
        const out = h('div');
        const type = h('select', null, bk.client_types.map(t => h('option', { value: t }, MCP_CLIENT_AR[t] || t)));
        const nm = h('input', { type: 'text', maxlength: 80, placeholder: 'مثال: فارس، ChatGPT العمل' });
        const expiry = h('select', null, [['', 'بدون انتهاء'], ['30', '30 يوماً'], ['90', '90 يوماً'], ['180', '180 يوماً'], ['365', 'سنة']].map(([v, l]) => h('option', { value: v }, l)));
        const addForm = h('div', { hidden: true },
          h('div', { class: 'grid2' }, fld('نوع المساعد', type), fld('اسم المفتاح', nm, 'اسم يميّزه في القائمة وسجل التدقيق')),
          fld('انتهاء المفتاح', expiry),
          h('p', { class: 'small muted' }, 'المفتاح الجديد مستقل تماماً: إلغاؤه أو انتهاؤه لا يمس مفتاح Claude ولا غيره.'),
          h('button', { class: 'btn primary', type: 'button', onclick: async () => {
            const r = await act(() => api('POST', '/content/blog-keys', { name: nm.value, client_type: type.value,
              expires_days: expiry.value ? Number(expiry.value) : null }), null, out); if (!r) return;
            dialog(`مفتاح مدونة ${MCP_CLIENT_AR[r.client_type] || r.name} جاهز`, [
              h('p', null, 'انسخ الآن. القيمة محفوظة مشفّرة أيضاً، وتقدر تظهرها لاحقاً من صف المفتاح بعد تأكيد كلمة المرور.'),
              h('p', { class: 'small' }, h('b', null, 'رابط موصل المدونة الكامل:')), copyRow(r.connector_url),
              h('p', { class: 'small' }, h('b', null, 'المفتاح وحده (لمن يطلب جزء المفتاح فقط):')), copyRow(r.token),
              h('p', { class: 'small muted' }, 'أو أرسله ترويسة Authorization: Bearer مع الرابط الأساسي https://blog.nx.sa/mcp. الرابط فيه المفتاح، فعامله ككلمة مرور ولا تصوّره.')], async () => true, 'تم');
            paintBlog(); } }, icon('key'), 'إنشاء المفتاح'));
        const k = secretInput(c.blog.token, 'content.blog.token', 'https://blog.nx.sa/mcp/...');
        // Claude's existing key is the table's first row (owner, 2026-12-18):
        // same save/test/reveal behavior, reachable from the row, and never
        // revocable like an assistant key.
        const claudeEdit = h('tr', { hidden: true }, h('td', { colspan: 7 },
          h('p', { class: 'small muted' }, 'رابط موصل المدونة نفسه المستخدم في Claude، وهو مفتاح المدونة الأساسي. منه تفحص اللوحة المقالات وتنشرها، ولا يتأثر بإضافة مفاتيح المساعدين أو إلغائها.'),
          h('form', { onsubmit: (e) => { e.preventDefault(); if (k.value) put({ blog: { token: k.value } }, 'حُفظ ربط المدونة'); } },
            fld('رابط الموصل أو مفتاحه', k, 'يُحفظ مشفّراً'),
            h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ')))));
        const claudeRow = h('tr', null,
          h('td', null, 'Claude', h('div', { class: 'small muted' }, 'مفتاح المدونة الأساسي')),
          h('td', null, 'Claude'),
          h('td', null, badge(c.blog.token.set ? 'active' : 'suspended', c.blog.token.set ? 'مربوط' : 'غير مربوط')),
          h('td', { class: 'small' }, '—'),
          h('td', { class: 'small' }, c.blog.checked_at ? fmtDate(c.blog.checked_at) : '—'),
          h('td', { class: 'small' }, 'بدون انتهاء'),
          h('td', null, h('div', { class: 'row' },
            c.blog.token.set ? test('blog') : null,
            h('button', { class: 'btn sm', type: 'button', onclick: () => { claudeEdit.hidden = !claudeEdit.hidden; } }, 'تعديل'))));
        card.replaceChildren(
          h('div', { class: 'nx-row' }, h('h2', null, 'المدونة'), h('span', { class: 'spacer' }),
            h('button', { class: 'btn', type: 'button', onclick: () => { addForm.hidden = !addForm.hidden; } }, icon('plus'), 'إضافة مفتاح مساعد آخر'),
            state(c.blog.token.set)),
          addForm, out,
          h('h3', null, 'مفاتيح المساعدين'),
          h('div', { class: 'table-responsive' }, h('table', { class: 'table' },
            h('thead', null, h('tr', null, ['المفتاح', 'النوع', 'الحالة', 'أُنشئ', 'آخر استخدام', 'ينتهي', ''].map(x => h('th', null, x)))),
            h('tbody', null, claudeRow, claudeEdit, bk.items.flatMap(t => {
              // Same row treatment as Claude's key (owner, 2026-12-18):
              // اختبار + تعديل alongside إلغاء, and the key value itself
              // can be revealed (password-confirmed) and replaced.
              const nmE = h('input', { type: 'text', maxlength: 80, value: t.name });
              const expE = h('select', null, [['keep', t.expires_at ? `إبقاء الانتهاء الحالي (${fmtDate(t.expires_at)})` : 'بدون انتهاء (كما هو)'],
                ['', 'بدون انتهاء'], ['30', '30 يوماً من الآن'], ['90', '90 يوماً من الآن'], ['180', '180 يوماً من الآن'], ['365', 'سنة من الآن']]
                .map(([v, l]) => h('option', { value: v }, l)));
              const valE = secretInput(t.value, null, 'https://blog.nx.sa/mcp/nxb_…',
                (pw) => api('POST', `/content/blog-keys/${t.id}/reveal`, { password: pw }));
              const edit = h('tr', { hidden: true }, h('td', { colspan: 7 },
                h('p', { class: 'small muted' }, t.value && t.value.set
                  ? 'المفتاح محفوظ مشفّراً: العين تظهره بعد تأكيد كلمة المرور، و«تغيير» يستبدل قيمته فيعمل الجديد ويتوقف القديم.'
                  : 'هذا المفتاح أُنشئ قبل حفظ القيم مشفّرة، فلا قيمة محفوظة لإظهارها. ألصق قيمة المفتاح الحالية مرة واحدة لحفظها مشفرة وإظهارها لاحقًا، أو الصق قيمة جديدة لاستبداله.'),
                fld('رابط الموصل أو مفتاحه', valE, 'يُحفظ مشفّراً'),
                h('div', { class: 'grid2' }, fld('اسم المفتاح', nmE), fld('انتهاء المفتاح', expE)),
                h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
                  const b = { name: nmE.value }; if (expE.value !== 'keep') b.expires_days = expE.value ? Number(expE.value) : null;
                  if (valE.value) b.token = valE.value;
                  if (await act(() => api('POST', `/content/blog-keys/${t.id}`, b), 'حُفظ تعديل المفتاح', out)) paintBlog(); } }, 'حفظ'))));
              const row = h('tr', null,
                h('td', null, t.name),
                h('td', null, MCP_CLIENT_AR[t.client_type] || t.client_type),
                h('td', null, badge(t.active ? 'active' : 'suspended', t.active ? 'فعّال' : (t.revoked_at ? 'ملغى' : 'منتهي'))),
                h('td', { class: 'small' }, fmtDate(t.created_at)),
                h('td', { class: 'small' }, t.last_used_at ? fmtDate(t.last_used_at) : 'لم يُستخدم'),
                h('td', { class: 'small' }, t.expires_at ? fmtDate(t.expires_at) : 'بدون انتهاء'),
                h('td', null, h('div', { class: 'row' },
                  h('button', { class: 'btn sm', type: 'button', onclick: async () => { const r = await act(() => api('POST', `/content/blog-keys/${t.id}/test`), null, out);
                    if (r) toast(r.ok ? 'المفتاح فعّال ويعمل' : (r.status === 'revoked' ? 'المفتاح ملغى' : 'المفتاح منتهي'), !r.ok); } }, icon('refresh'), 'اختبار'),
                  h('button', { class: 'btn sm', type: 'button', onclick: () => { edit.hidden = !edit.hidden; } }, 'تعديل'),
                  t.active ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => { if (confirm(`إلغاء مفتاح مدونة «${t.name}»؟ سيتوقف وحده دون غيره.`) && await act(() => api('POST', `/content/blog-keys/${t.id}/revoke`), 'أُلغي المفتاح', out)) paintBlog(); } }, 'إلغاء') : null)));
              return [row, edit];
            })))),
          ...(bk.items.length ? [] : [h('p', { class: 'muted' }, 'لا مفاتيح مساعدين آخرين بعد. أضف مفتاحاً من الزر أعلاه.')]));
      };
      await paintBlog();
    }
    if (which.includes('claude')) {
      const pass = ctTimes(c.worker.poll_times || c.claude.poll_times, 'مواعيد مرور المساعد المنفّذ', 'توقيت الرياض. هي نفس مواعيد بطاقة المنفّذ في الأعلى، ونسختها هنا للتنبيه فقط.');
      const card = h('section', { class: 'card' });
      const paintInstant = () => {
        const rows = (c.instant_starts || []).flatMap(t => {
          const u = h('input', { type: 'url', class: 'ltr', dir: 'ltr', value: t.url || '', placeholder: 'https://provider.example/trigger/...' });
          const k = secretInput(t.secret, null, 'رمز التشغيل عند المزود');
          const noTrigger = ['muse', 'chatgpt'].includes(t.client_type);
          const edit = h('tr', { hidden: true }, h('td', { colspan: 4 },
            noTrigger ? h('p', { class: 'small muted' }, 'هذا المزود لا يوفر اليوم نداءً خارجياً لبدء جلسة، فطريقته المرور المجدول. الحقلان متاحان هنا، فإذا فتح المزود النداء مستقبلاً أدخل رابطه ورمزه فيعمل البدء الفوري دون تعديل جديد.') : null,
            fld('رابط التشغيل', u, 'عنوان بدء الجلسة عند مزود المساعد، ويجب أن يبدأ بـ https'),
            fld('الرمز', k, 'سر التحقق أن النداء صادر من هذه اللوحة، ويُحفظ مشفّراً ولا يظهر بعد الحفظ'),
            h('div', { class: 'row' }, h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
              const b = { url: u.value }; if (k.value) b.secret = k.value;
              const r = await act(() => api('POST', `/content/instant-starts/${t.connection_id}`, b), 'حُفظ ربط البدء الفوري');
              if (r) { Object.assign(t, r); paintInstant(); } } }, 'حفظ'))));
          const row = h('tr', null,
            h('td', null, t.name),
            h('td', null, MCP_CLIENT_AR[t.client_type] || t.client_type),
            h('td', null, badge(t.linked ? 'active' : 'info', t.linked ? 'رابط تشغيل مربوط' : 'المرور المجدول')),
            h('td', null, h('div', { class: 'row' },
              t.linked ? h('button', { class: 'btn sm', type: 'button', onclick: async () => { const r = await act(() => api('POST', `/content/instant-starts/${t.connection_id}/test`));
                if (r) toast(r.ok ? 'وصل النداء إلى المزود وبدأت جلسة اختبار' : `تعذر النداء: ${r.error}`, !r.ok); } }, icon('refresh'), 'اختبار') : null,
              h('button', { class: 'btn sm', type: 'button', onclick: () => { edit.hidden = !edit.hidden; } }, 'تعديل'),
              t.linked ? h('button', { class: 'btn sm danger', type: 'button', onclick: async () => {
                if (confirm(`إزالة ربط البدء الفوري عن «${t.name}»؟ سيعود إلى المرور المجدول وحده.`) && await act(() => api('POST', `/content/instant-starts/${t.connection_id}/remove`), 'أُزيل الربط')) { t.linked = false; t.url = ''; t.secret = { set: false }; paintInstant(); } } }, 'إزالة الربط') : null)));
          return [row, edit];
        });
        card.replaceChildren(
          h('div', { class: 'nx-row' }, h('h2', null, 'البدء الفوري (اختياري)'), h('span', { class: 'spacer' }),
            h('span', { class: 'ct-tag ' + ((c.instant_starts || []).some(t => t.linked) || c.claude.linked ? 'ok' : 'info') },
              (c.instant_starts || []).some(t => t.linked) || c.claude.linked ? 'بدء فوري مربوط' : 'مرور مجدول')),
          ctNote('اتجاه معاكس للموصلات أعلى الصفحة',
            'الموصلات في البطاقات الأعلى تعني أن المساعد يتصل باللوحة بمفتاحه ليقرأ وينفذ. هذه البطاقة عكسها تماماً: اللوحة هي التي تنادي مزود المساعد عبر رابط التشغيل والرمز ليبدأ فوراً.',
            'متى تحتاجه؟ فقط إذا أردت بدءاً في اللحظة نفسها عند ضغط زر إنشاء الآن أو حلول تشغيلة مجدولة، بدل انتظار مرور المنفّذ المجدول. يعمل مع أي مزود يقبل نداءً خارجياً لبدء جلسة، مثل Claude، ومن لا يوفر النداء اليوم يبقى على مروره المجدول.',
            'تركه فارغاً لا يعطّل شيئاً: تبقى التشغيلات منتظرة مرور المنفّذ المثبّت في موعده. والمنفّذ واحد مثبّت للعمل المجدول، ويمكن اختيار مساعد آخر لطلب واحد من رسالة التأكيد، ويتبع البدء الفوري المساعد المختار.',
            'رابط التشغيل عنوان بدء الجلسة عند المزود، والرمز سر التحقق أن النداء صادر من هذه اللوحة. في Claude تأتي بهما من مهمة ذات مشغّل API، وفي غيره من إعدادات النداء الخارجي عند مزوده.'),
          ctNote('مواعيد المرور موجودة في مكانين',
            'المكان الأول مهمة مجدولة داخل حساب المساعد المنفّذ نفسه، واسمها عندك أنت، مثل مهمة NX content worker في Claude أو مهمة المرور في Muse. هذه المهمة هي الأصل، ولا تتغير من اللوحة.',
            'المكان الثاني النسخة المحفوظة هنا، وتعرف بها اللوحة متى تنبهك إذا لم يحضر المساعد المنفّذ في موعده.',
            'لتغيير المواعيد: عدّل أولاً مهمة المساعد المجدولة في حسابه، ثم عدّل المواعيد هنا لتطابقها تماماً.',
            'مهمة مرور كل مساعد تسجّل مرورها بأداة register_executor_pass وتبدأ بأداة get_executor_status: أمر الإيقاف يعني إيقاف مهمة المرور في حساب المساعد فوراً وعدم تكرار المرور حتى أمر التفعيل، وأمر التفعيل يعني إعادة تشغيل المواعيد المعتادة المخزنة. اللوحة لا تستطيع إيقاف مهمة داخل حساب مساعد آخر، فالأمر يصله عند فحصه القادم أو فوراً عبر رابط تشغيله وهو من ينفّذه.',
            'في الغالب لا تحتاج إلى تغييرها. المرور وقت تجهيز واستلام للعمل، أما النشر فيتبع مواعيد كل قسم.'),
          h('form', { onsubmit: (e) => { e.preventDefault(); put({ worker: { poll_times: pass.value() } }, 'حُفظت مواعيد المرور'); } }, pass.el, h('button', { class: 'btn', type: 'submit' }, 'حفظ المواعيد')),
          h('h3', null, 'روابط تشغيل المساعدين'),
          h('p', { class: 'small muted' }, 'لكل اتصال مساعد طريقته: رابط تشغيل مربوط فيبدأ فوراً، أو المرور المجدول فيبدأ عند مروره القادم. الربط القديم الخاص بـ Claude ما زال يعمل احتياطاً ما لم يربط رابطاً في صفه هنا.'),
          h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
            h('thead', null, h('tr', null, ['المساعد', 'النوع', 'الطريقة', ''].map(x => h('th', null, x)))),
            h('tbody', null, rows))));
      };
      paintInstant(); main.appendChild(card);
    }
  }

  // ==================== Commands and connections (owner 6.75) ====================
  const AI_TASK = 'You are a content worker of NX Solutions. Once, and whenever your schedule changes, register your pass with register_executor_pass on the NX Admin Hub connector: method scheduled with your pass_times, or standby with your standby_times (HH:MM, Asia/Riyadh).\nAt every pass FIRST call get_executor_status on the NX Admin Hub connector, before anything else. If command.order is stop, disable your own scheduled pass task immediately and do not pass again until a START order; a separate cheap standby check twice a day may stay only so START can reach you. If command.order is start, re-enable or resume your usual pass schedule stored in the registry. If mode is standby, stop immediately, do no work and read no instructions; check again only at your standby times.\nOnly in mode active call claim_content_run. If this session started with a routine-fire-payload block holding "NX content run <id>", pass that number as run_id. If claimed is false, stop. Otherwise follow the returned steps exactly, using the instructions the Hub gives you.\nAfter complete_content_run, call claim_content_run again, and stop when claimed is false.\nThe Hub checks, schedules and publishes; never publish through another connector. Write to the owner in Arabic.';
  const CMD_KIND = { article: ['مقال للمدونة', 'book', 'يكتبه بالعربي والإنجليزي ثم ينشره'], social: ['منشور أو فيديو', 'device-mobile', 'لقناة واحدة أو أكثر'], share: ['مشاركة مقال', 'repeat', 'يحوّل مقالاً منشوراً إلى منشورات'], edit: ['تعديل مقال', 'pencil', ''], free: ['طلب حر', 'messages', 'أي شيء من صلاحيات المساعد المنفّذ في اللوحة'] };
  const CMD_IDEAS = [['مواضيع مقالات جديدة', 'اقترح 10 مواضيع مقالات يبحث عنها أصحاب الأعمال في السعودية، غير المكتوب والمخطط له، مع الكلمة المفتاحية لكل موضوع.'], ['ملخص أداء الموقع', 'لخّص أداء الموقع آخر 7 أيام مقارنة بما قبلها، وأعطني أهم ثلاث ملاحظات.'], ['مقالات تحتاج تحديثاً', 'راجع مقالات المدونة المنشورة واقترح المقالات التي تحتاج تحديثاً ولماذا.'], ['مسودة صفحة هبوط', 'اكتب مسودة صفحة هبوط لخدمة أحددها هنا: ']];
  let cmdPoll = null;
  async function viewCommands() {
    clearInterval(cmdPoll); let d = await api('GET', '/commands'); const main = shell('الأوامر'); main.classList.add('ct-page');
    const kinds = Object.keys(CMD_KIND).filter(k => k !== 'edit' && (k !== 'free' || d.can_free)); const pre = new URLSearchParams(location.hash.split('?')[1] || ''); let kind = kinds.includes(pre.get('kind')) ? pre.get('kind') : kinds[0]; const box = h('div'); const pick = h('div', { class: 'cmd-kinds', role: 'radiogroup', 'aria-label': 'نوع الطلب' }); const list = h('section', { class: 'card' });
    const exName = (d.executor && d.executor.name) || 'المساعد المنفّذ';
    const start = () => (d.starts_now ? `يبدأ «${exName}» مباشرة بعد الإرسال.` : `يبدأ عند مرور «${exName}» القادم: ${RY(d.next_pass, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}. ويمكنك بدءه فوراً من زر «ابدأه الآن» بعد الإرسال.`);
    const draw = () => {
      pick.replaceChildren(...kinds.map(k => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === kind), class: 'cmd-kind' + (k === kind ? ' on' : ''), onclick: () => { kind = k; draw(); } }, icon(CMD_KIND[k][1]), h('b', null, CMD_KIND[k][0]), h('small', null, CMD_KIND[k][2]))));
      const gaps = d.setup[kind] || []; if (gaps.length) { box.replaceChildren(h('div', { class: 'ct-setup' }, h('b', null, 'أكمل هذه الخطوات أولاً:'), h('ul', null, gaps.map(g => h('li', null, g.text))), h('a', { class: 'btn sm', href: '#/ai' }, icon('plug'), 'فتح صفحة الربط'))); return; }
      const out = h('div'); const hint = { article: 'مثال: كيف تختار بوابة دفع لمتجرك؟ ركّز على الرسوم ووقت التسوية.', social: 'مثال: فيديو قصير عن أهمية تجديد السجل التجاري قبل انتهائه.', share: 'اختياري. مثال: ركّز على قسم الأسئلة الشائعة.', free: 'اكتب المطلوب بوضوح، وسيصلك الرد هنا.' }[kind];
      const text = h('textarea', { rows: kind === 'free' ? 5 : 4, dir: 'rtl', maxlength: 4000, required: kind !== 'share', placeholder: hint }); const when = h('input', { type: 'datetime-local', value: ctLocal(pre.get('at')) });
      const chs = d.channels.map(c => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: c.service, checked: !pre.get('ch') || pre.get('ch') === c.service }), h('span', null, ctChan(c.service)))); const media = h('select', null, h('option', { value: 'auto' }, 'يختار الأنسب للفكرة'), h('option', { value: 'image' }, 'صورة'), h('option', { value: 'video' }, 'فيديو'));
      const art = h('select', null, d.articles.map(a => h('option', { value: a.slug }, a.title)));
      box.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); const b = { kind, text: text.value };
        if (['article', 'social'].includes(kind) && when.value) b.publish_at = ctIso(when.value); if (kind === 'share') b.slug = art.value;
        if (kind === 'social') { b.channels = chs.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value); b.media = media.value; if (!b.channels.length) { toast('اختر قناة واحدة على الأقل', true); return; } }
        if (await act(() => api('POST', '/commands', b), 'وصل طلبك', out)) { text.value = ''; when.value = ''; await load(); list.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } },
        out, kind === 'share' ? fld('المقال', art) : null, kind === 'free' ? h('div', { class: 'cmd-ideas' }, CMD_IDEAS.map(([l, i]) => h('button', { type: 'button', class: 'btn sm', onclick: () => { text.value = i; text.focus(); } }, l))) : null,
        fld({ article: 'موضوع المقال وما تريد التركيز عليه', social: 'فكرة المنشور', share: 'ملاحظة على المشاركة', free: 'ما الذي تريده من المساعد المنفّذ؟' }[kind], text), kind === 'social' ? h('div', { class: 'f' }, h('span', null, 'القنوات'), h('div', { class: 'row ct-days' }, chs)) : null,
        ['article', 'social'].includes(kind) ? h('div', { class: 'grid2' }, kind === 'social' ? fld('نوع المحتوى', media) : null, fld('وقت النشر (توقيت الرياض)', when, 'اتركه فارغاً لينشر فور جهوزه.')) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, icon('send'), 'إرسال الطلب'), h('span', { class: 'small muted' }, start()))));
    };
    if (d.can_send) { main.appendChild(h('section', { class: 'card' }, h('h2', null, 'طلب جديد'), h('p', { class: 'small muted' }, 'ينفّذه المساعد المنفّذ بالتعليمات المعتمدة نفسها وفحص اللوحة، وتصلك النتيجة في هذه الصفحة.'), pick, box)); draw(); }
    const open = ['queued', 'fired', 'claimed'];
    const item = (x) => { const q = x.request; const live = open.includes(x.status); const go = `نفّذ الآن الطلب رقم ${x.id} من NX Admin Hub (claim_content_run) واتبع خطواته.`;
      return h('details', { class: 'ct-run', open: live || x === d.items[0], 'data-id': x.id }, h('summary', null, h('span', { class: 'ct-row-d' }, h('bdi', null, RY(x.created_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))), h('b', { class: 'cmd-t', dir: 'auto' }, (q.title || q.text).split('\n')[0].slice(0, 110)), h('span', { class: 'small muted' }, CMD_KIND[q.kind][0]), h('span', { class: 'spacer' }), ctTag(x.status === 'cancelled' ? { cancelled: ['ملغى', ''] } : CT_RUN, x.status)),
        h('div', { class: 'ct-run-b' }, q.text && q.text !== q.title && q.text.includes('\n') ? h('p', { class: 'ct-report small muted', dir: 'auto' }, q.text) : null, x.status === 'queued' ? h('p', { class: 'small' }, start()) : null, x.fire_error && live ? h('div', { class: 'msg err small' }, `تعذر البدء الفوري: ${x.fire_error}`) : null,
          x.status === 'missed' ? h('div', { class: 'msg err small' }, 'لم تصل نتيجة قبل وقت التنبيه. تأكد من حالة الربط ثم أعد الطلب.') : x.status === 'failed' && x.error && x.error !== x.report ? h('div', { class: 'msg err small', dir: 'auto' }, x.error) : null,
          x.results.length ? h('div', { class: 'ct-list' }, x.results.map(m => h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-m' }, h('b', { dir: 'auto' }, m.title), h('span', { class: 'row' }, m.channel ? ctChan(m.channel) : null, ctTag(CT_ST, m.status), m.publish_at && ['approved', 'scheduled', 'published'].includes(m.status) ? h('span', { class: 'small muted' }, ctWhen(m.publish_at)) : null)), h('div', { class: 'row ct-row-a' }, m.status === 'review' ? h('a', { class: 'btn sm primary', href: m.kind === 'article' ? '#/content/blog' : '#/content/social' }, 'راجعه') : null, m.url && ['published'].includes(m.status) ? h('a', { class: 'btn sm', href: m.url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'فتح') : null)))) : null,
          x.report ? h('p', { class: 'ct-report', dir: 'auto' }, x.report) : null,
          h('div', { class: 'row' }, q.kind === 'edit' ? h('a', { class: 'btn sm' + (x.status === 'done' ? ' primary' : ''), href: `#/content/article/${q.slug}` }, icon('pencil'), x.status === 'done' ? 'راجع الاقتراح' : 'فتح المقال') : null, x.session_url ? h('a', { class: 'btn sm', href: x.session_url, target: '_blank', rel: 'noopener' }, icon('external-link'), 'جلسة التنفيذ') : null, x.status === 'queued' && d.can_send ? ctBtn('player-play', 'ابدأه الآن', () => dialog('ابدأ الطلب الآن', [h('p', null, 'انسخ هذا السطر والصقه في أي محادثة مساعد مربوطة باللوحة، ويبدأ فوراً. ولن يتكرر عند المرور القادم.'), h('div', { class: 'cmd-go' }, copyRow(go))], async () => true, 'تم')) : null,
            live && d.can_send ? ctBtn('x', 'إلغاء', async () => { if (confirm('إلغاء هذا الطلب؟') && await act(() => api('POST', `/commands/${x.id}/cancel`), 'أُلغي الطلب')) load(); }, 'danger') : null,
            !live && d.can_send && (q.kind !== 'free' || d.can_free) ? ctBtn('repeat', 'أعد الطلب', async () => { if (!confirm('إرسال الطلب نفسه مرة أخرى؟')) return; const { by, publish_at, ...b } = q; if (await act(() => api('POST', '/commands', b), 'وصل طلبك')) load(); }) : null))); };
    const paint = () => { const was = new Set([...list.querySelectorAll('details[open]')].map(x => x.dataset.id)); const first = !list.firstChild; list.replaceChildren(h('div', { class: 'nx-row' }, h('h2', null, 'طلباتك من المساعد المنفّذ'), h('span', { class: 'spacer' }), ctBtn('refresh', 'تحديث', () => load())), d.items.length ? h('div', { class: 'ct-list' }, d.items.map(item)) : h('p', { class: 'muted' }, 'لا توجد طلبات بعد. أرسل أول طلب من الأعلى.'));
      if (!first) list.querySelectorAll('details').forEach(x => { if (was.has(x.dataset.id)) x.open = true; }); };
    const load = async () => { d = await api('GET', '/commands'); paint(); }; main.appendChild(list); paint();
    cmdPoll = setInterval(() => { if (!list.isConnected) { clearInterval(cmdPoll); return; } if (!document.hidden && d.items.some(x => open.includes(x.status))) load().catch(() => {}); }, 20000);
  }


  /* Public MCP connector settings (owner 6.170): «مساعدك التقني من NX» —
   * the customer-facing connector, separate from assistant connections. */
  async function aiPublicMcp(main) {
    const d = await api('GET', '/settings/public-mcp');
    const cfg = d.settings; const st = d.stats;
    const TOOL_AR = { list_services: 'استعراض الخدمات', list_sectors: 'استعراض القطاعات', list_offers: 'استعراض العروض',
      get_offer: 'تفاصيل عرض', compare_offers: 'مقارنة العروض', search_site: 'بحث الموقع العام',
      ask_and_recommend: 'اسأل واقترح من القطاعات والعروض والمدونة', start_request: 'بدء نموذج الطلب',
      submit_request: 'إرسال الطلب بعد موافقة العميل', track_request: 'متابعة الطلب برقمه ورمزه' };
    const inp = (v, dir) => h('input', { value: v || '', ...(dir ? { dir } : {}) });
    const area = (v, dir) => { const t = h('textarea', { rows: 3, ...(dir ? { dir } : {}) }); t.value = v || ''; return t; };
    const numInp = (v, min, max) => h('input', { type: 'number', value: v, min, max });
    const check = (label, on) => { const c = h('input', { type: 'checkbox', checked: !!on });
      return { el: h('label', { class: 'check' }, c, h('span', null, label)), c }; };
    const enabled = check('الموصّل مفعّل ويستقبل العملاء', cfg.enabled);
    const showPrices = check('إظهار الأسعار المعلنة في البطاقات', cfg.show_prices);
    const showReferral = check('سؤال كود إحالة المسوّق في نموذج الطلب', cfg.show_referral);
    const nameAr = inp(cfg.name_ar), nameEn = inp(cfg.name_en, 'ltr');
    const descAr = area(cfg.description_ar), descEn = area(cfg.description_en, 'ltr');
    const respAr = inp(cfg.response_time_ar), respEn = inp(cfg.response_time_en, 'ltr');
    const iconPath = inp(cfg.icon_path, 'ltr');
    const readLimit = numInp(cfg.read_limit_per_min, 10, 1000), writeLimit = numInp(cfg.write_limit_per_min, 1, 200);
    const maxReq = numInp(cfg.max_requests_10min, 1, 20), spamLinks = numInp(cfg.spam_link_threshold, 1, 10);
    const toolChecks = d.tools.map(t => ({ t, ...check(TOOL_AR[t] || t, cfg.tools_enabled.includes(t)) }));
    const stat = (label, v) => h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-m' }, h('b', null, label)), h('b', null, v));
    main.appendChild(h('section', { class: 'card ct-switch' + (cfg.enabled ? ' on' : '') },
      h('div', { class: 'nx-row' }, h('img', { src: cfg.icon_path, alt: cfg.name_ar, width: 56, height: 56, style: 'border-radius:14px' }), h('h2', null, cfg.name_ar), h('span', { class: 'spacer' }),
        h('span', { class: 'ct-tag ' + (cfg.enabled ? 'ok' : 'bad') }, cfg.enabled ? 'يعمل' : 'متوقف')),
      h('p', { class: 'small muted' }, 'الموصّل العام اللي يضيفه العميل في Muse أو ChatGPT أو Claude كمساعده التقني. يستعرض الخدمات والقطاعات والعروض والمدونة، ويقترح، ويستقبل طلبًا يظهر في «الطلبات» بمصدر وكيل ذكاء اصطناعي وعلامة غير موثّق. لا يصل لأي بيانات لوحة داخلية.'),
      h('div', { class: 'ct-list' },
        stat('طلبات وصلت عبر الموصّل', num(st.total)),
        stat('آخر ٧ أيام', num(st.last_7d) + ' طلب · ' + num(st.sessions_7d) + ' جلسة نموذج'),
        stat('آخر ٣٠ يومًا', num(st.last_30d)),
        stat('طلبات سبام محجوبة', num(st.spam)),
        stat('آخر طلب', st.last_at ? ctWhen(st.last_at) : 'لا يوجد بعد'),
        stat('رابط الموصّل', 'nx.sa/mcp/public'))));
    const out = h('div');
    main.appendChild(h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault();
        const body = { enabled: enabled.c.checked, show_prices: showPrices.c.checked, show_referral: showReferral.c.checked,
          name_ar: nameAr.value, name_en: nameEn.value, description_ar: descAr.value, description_en: descEn.value,
          response_time_ar: respAr.value, response_time_en: respEn.value, icon_path: iconPath.value,
          read_limit_per_min: +readLimit.value, write_limit_per_min: +writeLimit.value,
          max_requests_10min: +maxReq.value, spam_link_threshold: +spamLinks.value,
          tools_enabled: toolChecks.filter(x => x.c.checked).map(x => x.t) };
        if (await act(() => api('PUT', '/settings/public-mcp', body), 'حُفظت إعدادات مساعدك التقني وسرت على الموصّل', out)) route(); } },
      h('h2', null, 'إعدادات الموصّل'), out, enabled.el,
      h('div', { class: 'grid2' }, fld('اسم الأداة بالعربي', nameAr), fld('اسم الأداة بالإنجليزي', nameEn)),
      fld('وصف الأداة بالعربي', descAr, 'يشرح للعميل والوكيل وش تسوي الأداة بالضبط'),
      fld('وصف الأداة بالإنجليزي', descEn),
      fld('أيقونة الموصّل', iconPath, 'مسار ثابت على موقعنا، يظهر في الأدلة بعد النشر: nx.sa' + (cfg.icon_path || '')),
      h('h3', null, 'الأدوات المفعلة'),
      h('p', { class: 'small muted' }, 'قائمة مغلقة فقط. إيقاف أداة يخفيها من الموصّل فورًا.'),
      ...toolChecks.map(x => x.el),
      h('h3', null, 'الحدود والسبام'),
      h('div', { class: 'grid2' },
        fld('حد الاستعراض بالدقيقة لكل عنوان', readLimit),
        fld('حد الكتابة بالدقيقة لكل عنوان', writeLimit),
        fld('أقصى طلبات من عنوان واحد كل ١٠ دقائق', maxReq),
        fld('روابط في نص الطلب تعتبره سبام', spamLinks)),
      h('h3', null, 'تجربة العميل'),
      fld('وقت الرد المعلن في بطاقة التأكيد بالعربي', respAr),
      fld('وقت الرد المعلن بالإنجليزي', respEn),
      showPrices.el, showReferral.el,
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ الإعدادات'))));
  }

  async function viewAi() {
    const p = new URLSearchParams(location.hash.split('?')[1] || ''); const tab = p.get('tab') || ''; const st = await api('GET', '/content/status'); const main = shell('الذكاء الاصطناعي والربط'); main.classList.add('ct-page');
    main.appendChild(ctTabs('#/ai', [['', 'الحالة'], ['mcp', 'اتصالات MCP'], ['platforms', 'المدونة والسوشال ميديا'], ...(can('settings.manage') ? [['public-mcp', 'مساعدك التقني'], ['api', 'Claude API']] : [])], ['claude', 'other'].includes(tab) ? 'mcp' : tab));
    if (['mcp', 'claude', 'other'].includes(tab)) return aiMcp(main, st);
    if (tab === 'platforms') { main.appendChild(h('p', { class: 'small muted' }, 'هذا تبويب المدونة والسوشال ميديا: اللوحة هي التي تنشر المقالات والمنشورات، لذلك تحتاج إلى مفتاح المدونة ومفتاح Buffer، وBuffer هنا أداة النشر في قنوات السوشال لا قسم مستقل. لكل مساعد مفتاح مدونة مستقل يظهر في الجدول، ومفتاح Buffer واحد للنشر. الصق المفتاح واحفظ ثم اضغط «اختبار».')); return ctConnections(main, ['blog', 'buffer']); }
    if (tab === 'public-mcp' && can('settings.manage')) return aiPublicMcp(main);
    if (tab === 'api' && can('settings.manage')) return aiApi(main, p.get('refresh') === '1');
    // Status: one sentence that says if anything needs the person, then every link with its own fix.
    const w = st.worker; const tag = { ok: ['يعمل', 'ok'], warn: ['يحتاج انتباهك', 'warn'], todo: ['لم يُربط بعد', 'bad'], wait: ['بانتظار أول مرور', 'info'], off: ['اختياري', ''] };
    const rows = [
      ['key', 'key', 'اتصالات MCP', st.key.active ? (st.key.last_used_at ? [`${num(st.key.active)} اتصال فعّال، آخر استخدام: `, ctWhen(st.key.last_used_at)] : 'أُنشئ اتصال ولم يُستخدم بعد. أضف رابطه في المساعد.') : 'بدون اتصال لا يصل أي مساعد إلى اللوحة.', 'mcp', 'إدارة الاتصالات'],
      ['worker', 'clock', 'مرور منفّذ العمل المجدول', w.state === 'warn' ? ['لم يمر في موعده أو منفّذه غير مؤهل. آخر مرور: ', ctWhen(w.last_pass_at), '. تأكد من اختيار المنفّذ ومهمته المجدولة.'] : w.last_pass_at ? ['آخر مرور: ', ctWhen(w.last_pass_at), ' · القادم: ', ctWhen(w.next_pass)] : ['يُسجَّل عند المرور القادم: ', ctWhen(w.next_pass)], 'mcp', 'المنفّذ والمرور'],
      ['blog', 'book', 'المدونة', st.blog.state === 'ok' ? 'تفحص اللوحة المقالات وتنشرها.' : 'أضف مفتاح المدونة الأساسي أو مفاتيح المساعدين.', 'platforms', 'الإعداد', 'blog'],
      ['buffer', 'device-mobile', 'Buffer وقنوات السوشال', st.buffer.channels.length ? st.buffer.channels.map(c => h('span', { class: 'ai-ch' }, ctChan(c.service), c.disconnected ? h('span', { class: 'ct-err' }, ' مفصولة في Buffer') : null)) : 'أضف مفتاح Buffer واختر القنوات.', 'platforms', 'الإعداد', 'buffer'],
      ['guides', 'clipboard-list', 'التعليمات المعتمدة', `${num(st.guides.live)} من ${num(st.guides.total)} معتمدة${st.guides.waiting ? `، وتعديلات تنتظر اعتمادك: ${num(st.guides.waiting)}` : ''}`, '#/content/blog?tab=guides', 'فتح التعليمات'],
      ['storage', 'cloud-upload', 'تخزين الصور والفيديو', st.storage.state === 'ok' ? 'Cloudflare R2 جاهز.' : 'أضف مفاتيح Cloudflare R2.', can('settings.manage') ? '#/settings/storage' : null, 'الإعداد'],
      ['api', 'bolt', 'Claude API', st.api.state === 'ok' ? ['مفعّل لإنشاء صفحات الهبوط من اللوحة، بنموذج ', h('bdi', null, st.api.model)] : 'اختياري وخاص بـClaude. المدونة والسوشال والأوامر تعمل عبر اتصالات المساعدين بدونه.', can('settings.manage') ? 'api' : null, 'الإعداد']];
    const need = rows.filter(([k]) => ['todo', 'warn'].includes(st[k].state)).length; const wait = w.state === 'wait'; const bad = need || st.sync.error;
    const test = (x) => ctBtn('refresh', 'اختبار', async () => { const r = await act(() => api('POST', `/content/connections/${x}/test`)); if (r) toast(r.ok ? 'الاتصال يعمل' : r.error, !r.ok); });
    main.appendChild(h('section', { class: 'card ct-switch' + (bad ? '' : ' on') }, h('div', { class: 'ai-sum' }, h('span', { class: 'ai-sum-i ' + (bad ? 'warn' : 'ok') }, icon(bad ? 'alert-triangle' : 'circle-check')), h('div', null, h('h2', null, need ? `عناصر تحتاج انتباهك: ${num(need)}` : st.sync.error ? 'تعذر التحديث من إحدى المنصات' : 'كل شيء مربوط'), h('p', { class: 'small muted' }, st.sync.error || (bad ? 'ابدأ من أول عنصر عليه تنبيه، وبجانبه زر الحل.' : wait ? 'بقي أن يُسجَّل أول مرور لمنفّذ العمل المجدول، ويظهر تلقائياً.' : 'لا يوجد شيء مطلوب منك الآن.'))))));
    main.appendChild(h('section', { class: 'card' }, h('div', { class: 'ct-list' }, rows.map(([k, ic, t, d, to, label, tst]) => h('div', { class: 'ct-row ai-row' }, h('span', { class: 'ai-ic' }, icon(ic)), h('div', { class: 'ct-row-m' }, h('b', null, t), h('span', { class: 'small muted' }, d)), ctTag(tag, st[k].state), h('div', { class: 'row ct-row-a' }, tst && st[k].state !== 'todo' ? test(tst) : null, to ? h('a', { class: 'btn sm' + (st[k].state === 'todo' ? ' primary' : ''), href: to.startsWith('#') ? to : `#/ai?tab=${to}` }, label) : null))))));
    const name = { blog: ['كتابة المقالات', '#/content/blog?tab=settings'], blog_social: ['نشر المقالات في السوشال', '#/content/blog?tab=settings'], social: ['محتوى السوشال ميديا', '#/content/social?tab=settings'] };
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'الأقسام الآلية'), h('p', { class: 'small muted' }, 'تشغيلها ومواعيدها من إعدادات كل قسم. أي تعديل يُطبق من التشغيل القادم، ولا تحتاج تغيير شيء عند المساعد المنفّذ.'), h('div', { class: 'ct-list' }, st.streams.map(x => h('div', { class: 'ct-row' }, h('div', { class: 'ct-row-m' }, h('b', null, name[x.key][0])), h('span', { class: 'ct-tag ' + (x.enabled ? 'ok' : '') }, x.enabled ? 'يعمل' : 'متوقف'), h('div', { class: 'row ct-row-a' }, h('a', { class: 'btn sm', href: x.key === 'blog_social' ? '#/content/blog?tab=social' : name[x.key][1] }, 'فتح')))))));
  }

  // «حالة المنصة» (owner 6.84): database, storage, Buffer, blog, last run per
  // stream and last errors, in plain words. Facts come from GET /health.
  async function viewHealth() {
    const s = await api('GET', '/health');
    const main = shell('حالة المنصة', [h('button', { type: 'button', class: 'btn', onclick: () => route() }, icon('refresh'), 'تحديث الفحص')]);
    main.classList.add('ct-page');
    const tag = { ok: ['سليم', 'ok'], warn: ['يحتاج انتباهك', 'warn'], bad: ['فيه مشكلة', 'bad'], todo: ['لم يُضبط بعد', 'warn'] };
    const up = s.uptime_seconds >= 86400 ? `${num(Math.floor(s.uptime_seconds / 86400))} يوم`
      : s.uptime_seconds >= 3600 ? `${num(Math.floor(s.uptime_seconds / 3600))} ساعة` : `${num(Math.max(1, Math.floor(s.uptime_seconds / 60)))} دقيقة`;
    const bad = s.checks.filter(c => c.state === 'bad').length;
    const warn = s.checks.filter(c => ['warn', 'todo'].includes(c.state)).length;
    main.appendChild(h('section', { class: 'card ct-switch' + (s.overall === 'ok' ? ' on' : '') },
      h('div', { class: 'ai-sum' }, h('span', { class: 'ai-sum-i ' + (s.overall === 'ok' ? 'ok' : 'warn') }, icon(s.overall === 'ok' ? 'circle-check' : 'alert-triangle')),
        h('div', null, h('h2', null, bad ? `مشكلات تحتاج إصلاحاً: ${num(bad)}` : warn ? `عناصر تحتاج انتباهك: ${num(warn)}` : 'كل شيء سليم'),
          h('p', { class: 'small muted' }, `إصدار اللوحة ${s.version}، وتعمل منذ ${up} دون توقف. آخر فحص: `, ctWhen(s.checked_at), '.')))));
    const icons = { db: 'database', migrations: 'history', storage: 'cloud-upload', buffer: 'device-mobile', blog: 'book', sync: 'refresh', backup: 'database' };
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'الفحوصات'),
      h('div', { class: 'ct-list' }, s.checks.map(c => h('div', { class: 'ct-row ai-row' },
        h('span', { class: 'ai-ic' }, icon(icons[c.key] || (c.key.startsWith('stream:') ? 'clock' : 'info-circle'))),
        h('div', { class: 'ct-row-m' }, h('b', null, c.label), h('span', { class: 'small muted' }, c.detail),
          c.key === 'buffer' && s.buffer && s.buffer.channels.length
            ? h('span', null, s.buffer.channels.map(ch => h('span', { class: 'ai-ch' }, ctChan(ch.service), ch.disconnected ? h('span', { class: 'ct-err' }, ' مفصولة') : null))) : null),
        ctTag(tag, c.state))))));
    const runLine = (label, r) => r ? [label, ctTag(CT_RUN, r.status), ' ', ctWhen(r.finished_at || r.created_at), r.error ? h('span', { class: 'small ct-err' }, ` ${r.error}`) : null] : `${label} لا توجد بعد.`;
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'آخر تشغيلة في كل قسم'),
      h('div', { class: 'ct-list' }, s.streams.map(x => h('div', { class: 'ct-row' },
        h('div', { class: 'ct-row-m' }, h('b', null, x.label),
          h('span', { class: 'small muted' }, runLine('آخر تشغيلة: ', x.last_run)),
          h('span', { class: 'small muted' }, x.last_done ? ['آخر تشغيلة مكتملة: ', ctWhen(x.last_done.finished_at || x.last_done.created_at)] : 'لا توجد تشغيلة مكتملة بعد.')),
        h('span', { class: 'ct-tag ' + (x.enabled ? 'ok' : '') }, x.enabled ? 'يعمل' : 'متوقف'))))));
    main.appendChild(h('section', { class: 'card' }, h('h2', null, 'آخر الأخطاء'),
      s.errors.length ? h('div', { class: 'ct-list' }, s.errors.map(e => h('div', { class: 'ct-row' },
        h('div', { class: 'ct-row-m' }, h('b', null, e.title || e.label),
          h('span', { class: 'small muted' }, e.label, e.channel ? [' · ', ctChan(e.channel)] : null, ' · ', ctWhen(e.at)),
          h('span', { class: 'small ct-err' }, e.error)))))
        : h('p', { class: 'small muted' }, 'لا توجد أخطاء مسجلة في التشغيلات أو المنشورات.')));

    // «النسخ الاحتياطي» (owner 6.85): daily pg_dump to a private R2 bucket.
    // Admin only (settings.manage): status, manual run, enable and retention.
    if (can('settings.manage')) {
      const b = await api('GET', '/backup').catch(() => null);
      if (b) {
        const out = h('div');
        const size = (n) => n == null ? 'غير معروف' : n >= 1048576 ? `${num(Math.round(n / 104857.6) / 10)} ميغابايت` : `${num(Math.max(1, Math.round(n / 1024)))} كيلوبايت`;
        const stAr = { success: 'ناجحة', failed: 'فاشلة', running: 'جارية الآن', pruned: 'حُذفت بعد انتهاء مدة الحفظ' };
        const en = h('input', { type: 'checkbox', checked: b.settings.enabled });
        const ret = h('input', { type: 'number', class: 'ltr', min: 1, max: 90, value: b.settings.retention });
        const bucket = h('input', { type: 'text', class: 'ltr', value: b.settings.bucket, placeholder: 'nx-backups' });
        const prefix = h('input', { type: 'text', class: 'ltr', value: b.settings.prefix, placeholder: 'db-backups' });
        const last = b.last_success;
        main.appendChild(h('section', { class: 'card' },
          h('div', { class: 'nx-row' }, h('h2', null, 'النسخ الاحتياطي'), h('span', { class: 'spacer' }),
            badge(b.configured.ready && b.settings.enabled ? 'active' : 'suspended', !b.settings.enabled ? 'متوقف' : b.configured.ready ? 'يعمل يومياً' : 'غير مكتمل الضبط')), out,
          h('p', { class: 'small text-secondary' }, 'نسخة يومية من قاعدة البيانات في الثالثة والنصف فجراً بتوقيت الرياض، مضغوطة ومحفوظة في حاوية R2 خاصة لا رابط عام لها. تُحذف النسخ الأقدم من عدد الحفظ تلقائياً.'),
          h('p', { class: 'small' }, last
            ? ['آخر نسخة ناجحة: ', ctWhen(last.finished_at || last.started_at), `، الحجم ${size(last.bytes)}، الحالة ${stAr[last.status] || last.status}.`]
            : 'لا توجد نسخة ناجحة بعد.'),
          b.last && b.last.status === 'failed' ? h('p', { class: 'small ct-err' }, `آخر محاولة فشلت: ${b.last.error || ''}`) : null,
          !b.configured.ready ? h('p', { class: 'small ct-err' }, 'الضبط غير مكتمل: أنشئ حاوية R2 خاصة للنسخ، وامنح مفتاح R2 صلاحية الكتابة عليها، ثم اكتب اسمها أدناه واحفظ واضغط «نسخ الآن» للتجربة.') : null,
          b.configured.same_as_media_bucket ? h('p', { class: 'small ct-err' }, 'تنبيه: حاوية النسخ هي نفسها حاوية الوسائط العامة. استخدم حاوية خاصة منفصلة للنسخ.') : null,
          h('form', { onsubmit: async (e) => { e.preventDefault(); if (await act(() => api('PUT', '/backup/settings', { enabled: en.checked, retention: Number(ret.value), bucket: bucket.value.trim(), prefix: prefix.value.trim() }), 'حُفظت إعدادات النسخ الاحتياطي', out)) route(); } },
            h('label', { class: 'form-check' }, en, h('span', { class: 'form-check-label' }, 'تشغيل النسخ الاحتياطي اليومي')),
            h('div', { class: 'nx-grid2' }, fld('عدد النسخ المحفوظة', ret, 'الافتراضي 14 نسخة، أي أسبوعان'), fld('حاوية R2 الخاصة (Bucket)', bucket, 'حاوية منفصلة عن حاوية الوسائط، دون رابط عام')),
            fld('مجلد النسخ داخل الحاوية', prefix, 'الافتراضي db-backups'),
            h('div', { class: 'nx-row' }, h('button', { class: 'btn primary', type: 'submit' }, 'حفظ'),
              h('button', { class: 'btn', type: 'button', onclick: async () => { if (!confirm('بدء نسخة احتياطية الآن؟')) return; const r = await act(() => api('POST', '/backup/run'), null, out); if (r) { toast(r.status === 'success' ? 'اكتملت النسخة الاحتياطية بنجاح' : `فشلت النسخة: ${r.error || ''}`, r.status !== 'success'); route(); } } }, 'نسخ الآن'))),
          b.recent.length ? h('div', { class: 'ct-list' }, b.recent.slice(0, 5).map(r => h('div', { class: 'ct-row' },
            h('div', { class: 'ct-row-m' }, h('b', null, stAr[r.status] || r.status),
              h('span', { class: 'small muted' }, r.trigger === 'manual' ? 'يدوية' : 'يومية مجدولة', ' · ', ctWhen(r.started_at), r.bytes != null ? ` · ${size(r.bytes)}` : '', r.error ? h('span', { class: 'ct-err' }, ` · ${r.error}`) : null))))) : null));
      }
    }
    { const a = s.alerts || {}; const st = a.settings || {};
      main.appendChild(h('p', { class: 'small muted' },
        `تُفحص هذه العناصر عند بدء الخدمة وكل ${num(st.health_interval_minutes || 30)} دقيقة. `,
        st.health_email_enabled === false ? 'بريد تنبيه الصحة موقوف، والإشعارات داخل اللوحة مستمرة. '
          : `بريد المشكلة نفسها يتكرر كل ${num(st.health_cooldown_hours || 24)} ساعة كحد أقصى${st.health_digest === false ? '' : '، والمشاكل المتزامنة تصل في بريد مجمع واحد'}. `,
        a.last_email_at ? ['آخر بريد صحة أُرسل: ', ctWhen(a.last_email_at), '. '] : '',
        h('a', { href: '#/settings/notifications' }, 'ضبط فاصل الفحص والبريد من الإعدادات ← الإشعارات'))); }
  }
  route();
})();
