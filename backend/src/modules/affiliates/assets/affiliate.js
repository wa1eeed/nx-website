/* NX affiliate portal (Spec §35–§37). Vanilla JS, DOM built with textContent only. */
(function () {
  'use strict';
  var root = document.getElementById('aff');
  if (!root) return;
  var VIEW = root.getAttribute('data-view');
  var L = root.getAttribute('data-lang') === 'en' ? 'en' : 'ar';
  var EN = L === 'en';
  var q = EN ? '?lang=en' : '';
  function t(ar, en) { return EN ? en : ar; }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, k) {
    if (k == null || k === false) return;
    if (Array.isArray(k)) { k.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function api(method, path, body) {
    return fetch('/api/aff' + path, { method: method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.ok === false) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; e.code = j.code; e.details = j.details; throw e; } return j; }); });
  }
  var fmt = function (d) { return d ? new Date(d).toLocaleDateString(EN ? 'en-GB' : 'ar-SA-u-nu-latn', { dateStyle: 'medium' }) : '—'; };
  var STATUS = {
    interested_lead: t('عميل مهتم', 'Interested lead'), under_review: t('قيد المراجعة', 'Under review'), qualified: t('مؤهل', 'Qualified'), in_progress: t('قيد التنفيذ', 'In progress'),
    awaiting_payment: t('بانتظار الدفع', 'Awaiting payment'), successful: t('ناجحة', 'Successful'), rejected: t('مرفوضة', 'Rejected'), cancelled: t('ملغاة', 'Cancelled'), reversed: t('معكوسة', 'Reversed'),
    pending_approval: t('طلبك قيد المراجعة', 'Application under review'), active: t('نشط', 'Active'), suspended: t('موقوف', 'Suspended') };
  var CSTATUS = { pending: t('بانتظار الاعتماد', 'Pending approval'), under_review: t('قيد المراجعة', 'Under review'), approved: t('معتمدة (فترة الانتظار)', 'Approved (holding period)'),
    payable: t('مستحقة الصرف', 'Payable'), paid: t('مدفوعة', 'Paid'), reversed: t('معكوسة', 'Reversed'), adjusted: t('معدّلة', 'Adjusted') };
  var CH = { website: t('موقع إلكتروني', 'Website'), blog: t('مدونة', 'Blog'), social_media: t('التواصل الاجتماعي', 'Social media'), youtube: 'YouTube', podcast: t('بودكاست', 'Podcast'),
    email: t('بريد / نشرات', 'Email / newsletters'), whatsapp: t('واتساب', 'WhatsApp'), community: t('مجتمعات رقمية', 'Online communities'), consulting: t('استشارات وعلاقات مهنية', 'Consulting / network'),
    events: t('فعاليات', 'Events'), paid_ads: t('إعلانات مدفوعة', 'Paid ads'), other: t('أخرى', 'Other') };
  var TYPES = { individual: t('فرد', 'Individual'), company: t('شركة', 'Company'), institution: t('مؤسسة / جهة', 'Institution') };

  function brand() {
    return h('header', { class: 'aff-top' }, h('a', { href: EN ? '/affiliate/en/' : '/affiliate/', class: 'aff-logo' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions', width: 92, height: 50 })),
      h('a', { class: 'aff-lang', href: location.pathname + (EN ? '' : '?lang=en') }, EN ? 'العربية' : 'English'));
  }
  function errBox(slot, e) {
    clear(slot);
    slot.appendChild(h('div', { class: 'aff-msg bad', role: 'alert' }, e.message));
  }
  function fieldErrors(form, e) {
    form.querySelectorAll('.aff-f').forEach(function (f) { f.classList.remove('bad'); var s = f.querySelector('.aff-err'); if (s) s.textContent = ''; });
    var f = e.details && e.details.fields; if (!f) return;
    Object.keys(f).forEach(function (k) { var w = form.querySelector('[data-k="' + k + '"]'); if (w) { w.classList.add('bad'); w.querySelector('.aff-err').textContent = f[k]; } });
  }
  function input(k, label, attrs, help) {
    var el = attrs && attrs.tag === 'textarea' ? h('textarea', Object.assign({ name: k, id: 'a-' + k }, attrs, { tag: null })) : h('input', Object.assign({ name: k, id: 'a-' + k, type: 'text' }, attrs || {}));
    return h('div', { class: 'aff-f', 'data-k': k }, h('label', { for: 'a-' + k }, label), el, help ? h('small', null, help) : null, h('small', { class: 'aff-err', role: 'alert' }));
  }
  function card(title) { var c = h('div', { class: 'aff-card' }); if (title) c.appendChild(h('h1', null, title)); return c; }
  function page() { clear(root); if (!document.getElementById('bar')) root.appendChild(brand()); var m = h('main', { class: 'aff-main', id: 'main' }); root.appendChild(m); return m; }

  // ---------------- account pages: split layout in the campaign design system (owner 6.24) ----------------
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgIcon(d, cls) { var s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', cls || 'lpx-ai');
    d.split('|').forEach(function (x) { var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', x); s.appendChild(p); }); return s; }
  var IC = { check: 'M5 12.5l4.2 4.2L19 7', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1|M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z|M9.5 9.5h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4|M12 7.5v1.5|M12 15.5V17', chart: 'M4 19h16|M7 16v-5|M12 16V7|M17 16v-3',
    eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z|M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', mail: 'M3 6h18v12H3z|M3 7l9 6 9-6', arrow: 'M5 12h14|M13 6l6 6-6 6',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M4 20a8 8 0 0 1 16 0', building: 'M4 20V5l8-2v17|M12 8h8v12|M7 8h2|M7 12h2|M7 16h2|M15 12h2|M15 16h2', bank: 'M3 9l9-5 9 5|M5 10v7|M9.5 10v7|M14.5 10v7|M19 10v7|M3 20h18' };
  function authPage(kind, attributionDays) {
    clear(root);
    var other = location.pathname + (EN ? '' : '?lang=en');
    var A = {
      register: [t('برنامج شركاء NX', 'NX Partner Program'), t('حوّل معارفك إلى ', 'Turn your network into '), t('عمولات حقيقية', 'real commissions'),
        t('قدّم في ثلاث خطوات قصيرة. بعد تأكيد بريدك تفتح لوحتك مباشرة، وفيها كل عرض جاهز للمشاركة برابطك الخاص.', 'Apply in three short steps. Once you confirm your email your dashboard opens straight away, with every offer ready to share through your own link.')],
      login: [t('بوابة المسوّقين', 'Partner portal'), t('روابطك وعمولاتك ', 'Your links and commissions '), t('في مكان واحد', 'in one place'),
        t('ادخل لتنسخ روابط العروض، وتتابع النقرات والإحالات والعمولات أولًا بأول.', 'Sign in to copy offer links and follow your clicks, referrals and commissions as they happen.')] };
    var a = A[kind] || A.login;
    var perks = [[IC.coin, t('عمولة عن كل عميل تحيله ويدفع، على المبلغ المحصّل فعلًا', 'A commission on every referred client who pays, on the amount actually collected')],
      [IC.link, t('رابط تتبّع خاص لكل عرض، مع رسائل جاهزة للمشاركة', 'Your own tracked link for every offer, with ready-to-share posts')],
      [IC.chart, attributionDays ? t('تُنسب لك الإحالة ' + attributionDays + ' يومًا من أول زيارة', 'Referrals credited to you for ' + attributionDays + ' days from the first visit') : t('لوحة تعرض نقراتك وإحالاتك وعمولاتك', 'A dashboard with your clicks, referrals and commissions')]];
    var side = h('aside', { class: 'lpx-auth-side' },
      h('div', { class: 'lpx-auth-side-top' }, h('a', { href: EN ? '/affiliate/en/' : '/affiliate/', class: 'lpx-auth-logo', 'aria-label': 'NX Solutions' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions', width: 110, height: 60 }))),
      h('div', { class: 'lpx-auth-pitch' }, h('p', { class: 'eyebrow' }, a[0]), h('h2', null, a[1], h('span', { class: 'lpx-hl' }, a[2])), h('p', { class: 'lpx-auth-lead' }, a[3]),
        h('ul', { class: 'lpx-auth-perks' }, perks.map(function (p) { return h('li', null, svgIcon(p[0]), h('span', null, p[1])); }))),
      h('div', { class: 'lpx-auth-card', 'aria-hidden': 'true' },
        h('div', { class: 'lpx-auth-card-top' }, h('span', { class: 'lpx-auth-chip' }, svgIcon(IC.link), t('رابطك الخاص', 'Your link')), h('span', { class: 'lpx-auth-live' }, t('نشط', 'Live'))),
        h('div', { class: 'lpx-auth-url', dir: 'ltr' }, 'nx.sa/landing/', h('b', null, 'offer'), '?ref=', h('b', null, 'NX-A•••')),
        h('div', { class: 'lpx-auth-bars' }, [t('نقرات', 'Clicks'), t('إحالات', 'Referrals'), t('عمولات', 'Commissions')].map(function (x, i) { return h('div', { class: 'lpx-auth-bar b' + i }, h('span', null, x), h('i')); })),
        h('p', { class: 'lpx-auth-card-note' }, t('مثال توضيحي', 'Illustration'))));
    var main = h('main', { class: 'lpx-auth-main', id: 'main' },
      h('div', { class: 'lpx-auth-top' }, h('a', { href: EN ? '/affiliate/en/' : '/affiliate/', class: 'lpx-auth-logo lpx-auth-logo-m', 'aria-label': 'NX Solutions' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions', width: 92, height: 50 })),
        h('a', { class: 'lpx-auth-lang', href: other }, EN ? 'العربية' : 'English')));
    var panel = h('div', { class: 'lpx-auth-panel' }); main.appendChild(panel);
    root.appendChild(h('div', { class: 'lpx-auth-grid' + (kind === 'register' ? ' is-register' : '') }, side, main));
    return panel;
  }
  function authHead(panel, title, sub) { panel.appendChild(h('h1', { class: 'lpx-auth-h' }, title)); if (sub) panel.appendChild(h('p', { class: 'lpx-auth-sub' }, sub)); }
  function pwField(k, label, auto, help) {
    var f = input(k, label, { type: 'password', autocomplete: auto, required: true, minlength: 10 }, help);
    var inp = f.querySelector('input');
    var eye = h('button', { type: 'button', class: 'lpx-pw-eye', 'aria-label': t('إظهار كلمة المرور', 'Show password'), 'aria-pressed': 'false' }, svgIcon(IC.eye));
    eye.addEventListener('click', function () { var on = inp.type === 'password'; inp.type = on ? 'text' : 'password'; eye.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    var wrapI = h('div', { class: 'lpx-pw' }); inp.parentNode.insertBefore(wrapI, inp); wrapI.appendChild(inp); wrapI.appendChild(eye);
    return f;
  }
  function strength(pw) {
    var s = 0; if (pw.length >= 10) s++; if (pw.length >= 14) s++; if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++;
    return pw.length < 10 ? Math.min(s, 1) : Math.min(s, 4);
  }

  // country names in the page language (Intl), flags from the ISO code
  var regionName = (function () { try { var dn = new Intl.DisplayNames([EN ? 'en' : 'ar'], { type: 'region' }); return function (iso) { try { return dn.of(iso) || iso; } catch (e) { return iso; } }; } catch (e) { return function (iso) { return iso; }; } })();
  var flag = function (iso) { return String.fromCodePoint.apply(null, iso.split('').map(function (ch) { return 0x1F1A5 + ch.charCodeAt(0); })); };
  var TOP = ['SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'EG', 'JO'];
  function sortCountries(list) {
    var top = TOP.map(function (iso) { return list.filter(function (c) { return c.iso === iso; })[0]; }).filter(Boolean);
    var rest = list.filter(function (c) { return TOP.indexOf(c.iso) < 0; }).sort(function (a, b) { return regionName(a.iso).localeCompare(regionName(b.iso), EN ? 'en' : 'ar'); });
    return top.concat(rest);
  }
  // Arabic names for the cities the IP lookup returns most often (it returns English names)
  var CITY_AR = { Riyadh: 'الرياض', Jeddah: 'جدة', Mecca: 'مكة المكرمة', Medina: 'المدينة المنورة', Dammam: 'الدمام', 'Al Khobar': 'الخبر', Khobar: 'الخبر', Dhahran: 'الظهران', Taif: 'الطائف', Tabuk: 'تبوك', Abha: 'أبها',
    Buraydah: 'بريدة', 'Ha\'il': 'حائل', Hail: 'حائل', Jazan: 'جازان', Najran: 'نجران', 'Al Jubayl': 'الجبيل', Jubail: 'الجبيل', 'Al Hufuf': 'الأحساء', 'Khamis Mushait': 'خميس مشيط',
    Dubai: 'دبي', 'Abu Dhabi': 'أبوظبي', Sharjah: 'الشارقة', 'Kuwait City': 'الكويت', Doha: 'الدوحة', Manama: 'المنامة', Muscat: 'مسقط', Cairo: 'القاهرة', Amman: 'عمّان' };

  // ---------------- register: 3-step wizard + onboarding ----------------
  var DRAFT_KEY = 'nx_aff_apply';
  function viewRegister() {
    api('GET', '/options').then(function (opt) { registerWizard(opt); }).catch(function (e) { var p = authPage('register'); errBox(p, e); });
  }
  function registerWizard(opt) {
    var panel = authPage('register', opt.attribution_days);
    var draft = {}; try { draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}') || {}; } catch (e) { draft = {}; }
    var STEPS = [t('حسابك', 'Your account'), t('نشاطك التسويقي', 'How you market'), t('المراجعة والموافقة', 'Review & accept')];
    var FIELD_STEP = { full_name: 0, email: 0, phone: 0, phone_country: 0, password: 0, country: 1, city: 1, account_type: 1, company_name: 1, channels: 1, website: 1, social_profiles: 1, experience: 1, country: 1, accept_terms: 2, accept_privacy: 2 };
    var step = 0;
    var bar = h('ol', { class: 'lpx-wiz-steps' }, STEPS.map(function (s, i) { return h('li', null, h('span', { class: 'lpx-wiz-n' }, String(i + 1)), h('span', { class: 'lpx-wiz-l' }, s)); }));
    var prog = h('div', { class: 'lpx-wiz-prog', 'aria-hidden': 'true' }, h('span'));
    var title = h('h1', { class: 'lpx-auth-h' }); var sub = h('p', { class: 'lpx-auth-sub' });
    panel.appendChild(bar); panel.appendChild(prog); panel.appendChild(title); panel.appendChild(sub);
    var form = h('form', { class: 'aff-form lpx-wiz', novalidate: true });
    // step 1
    var pw = pwField('password', t('كلمة المرور', 'Password'), 'new-password', t('عشرة أحرف على الأقل، ويُفضّل مزج الحروف والأرقام والرموز', 'At least 10 characters; mix letters, numbers and symbols'));
    var meter = h('div', { class: 'lpx-pw-meter s0', 'aria-live': 'polite' }, h('div', { class: 'lpx-pw-track' }, h('i'), h('i'), h('i'), h('i')), h('span'));
    pw.insertBefore(meter, pw.querySelector('small'));
    var LV = [t('ضعيفة', 'Weak'), t('مقبولة', 'Fair'), t('جيدة', 'Good'), t('قوية', 'Strong'), t('قوية جدًا', 'Very strong')];
    pw.querySelector('input').addEventListener('input', function (e) { var v = e.target.value; var s = v ? strength(v) : 0; meter.className = 'lpx-pw-meter s' + (v ? s : 0) + (v ? ' on' : ''); meter.querySelector('span').textContent = v ? LV[s] : ''; });
    var COUNTRIES = sortCountries(opt.countries || [{ iso: 'SA', dial: '966' }]);
    var geoIso = opt.geo && opt.geo.country && COUNTRIES.some(function (c) { return c.iso === opt.geo.country; }) ? opt.geo.country : 'SA';
    var dialSel = h('select', { name: 'phone_country', id: 'a-phone_country', class: 'lpx-dial', 'aria-label': t('مفتاح الدولة', 'Country code'), autocomplete: 'tel-country-code' },
      COUNTRIES.map(function (c) { return h('option', { value: c.iso }, flag(c.iso) + ' +' + c.dial + '  ' + regionName(c.iso)); }));
    dialSel.value = draft.phone_country || geoIso;
    var dialShow = h('span', { class: 'lpx-dial-show', 'aria-hidden': 'true' });
    var syncDial = function () { var c = COUNTRIES.filter(function (x) { return x.iso === dialSel.value; })[0] || COUNTRIES[0]; dialShow.textContent = flag(c.iso) + ' +' + c.dial; };
    dialSel.addEventListener('change', syncDial); syncDial();
    var phoneInp = h('input', { name: 'phone', id: 'a-phone', type: 'tel', inputmode: 'tel', autocomplete: 'tel-national', required: true, dir: 'ltr', placeholder: geoIso === 'SA' ? '5X XXX XXXX' : '', value: draft.phone });
    var phoneField = h('div', { class: 'aff-f', 'data-k': 'phone' }, h('label', { for: 'a-phone' }, t('رقم الجوال', 'Mobile number')),
      h('div', { class: 'lpx-phone', dir: 'ltr' }, h('div', { class: 'lpx-dial-wrap' }, dialShow, dialSel), phoneInp), h('small', { class: 'aff-err', role: 'alert' }));
    var s1 = h('div', { class: 'lpx-wiz-step' },
      input('full_name', t('الاسم الكامل', 'Full name'), { autocomplete: 'name', required: true, value: draft.full_name }),
      phoneField,
      input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'email', required: true, dir: 'ltr', placeholder: 'name@example.com', value: draft.email }, t('نرسل إليه رابط التأكيد، ومنه تفتح لوحتك.', 'We send the confirmation link here; it opens your dashboard.')),
      pw);
    // step 2
    var TYPE_IC = { individual: IC.user, company: IC.building, institution: IC.bank };
    var TYPE_D = { individual: t('تسوّق باسمك الشخصي', 'You market under your own name'), company: t('شركة أو وكالة تسويق', 'A company or marketing agency'), institution: t('جهة أو مؤسسة غير ربحية', 'An organisation or non-profit') };
    var types = h('fieldset', { class: 'aff-f lpx-opts', 'data-k': 'account_type' }, h('legend', null, t('نوع الحساب', 'Account type')),
      h('div', { class: 'lpx-opts-row' }, opt.account_types.map(function (x, i) {
        return h('label', { class: 'lpx-opt' }, h('input', { type: 'radio', name: 'account_type', value: x, checked: draft.account_type ? draft.account_type === x : i === 0 }), svgIcon(TYPE_IC[x] || IC.user), h('b', null, TYPES[x]), h('small', null, TYPE_D[x] || ''));
      })), h('small', { class: 'aff-err', role: 'alert' }));
    var company = input('company_name', t('اسم الشركة أو الجهة', 'Company / organisation name'), { autocomplete: 'organization', value: draft.company_name });
    var chans = h('fieldset', { class: 'aff-f lpx-chipset', 'data-k': 'channels' }, h('legend', null, t('أين تسوّق؟ اختر كل ما ينطبق', 'Where do you market? Pick all that apply')),
      h('div', { class: 'lpx-chipset-row' }, opt.channels.map(function (x) { return h('label', { class: 'lpx-chip' }, h('input', { type: 'checkbox', name: 'channels', value: x, checked: (draft.channels || []).indexOf(x) >= 0 }), h('span', null, CH[x])); })),
      h('small', { class: 'aff-err', role: 'alert' }));
    var more = h('details', { class: 'lpx-more' + (draft.website || draft.social_profiles || draft.experience ? '' : '') }, h('summary', null, t('أضف روابطك وخبرتك (اختياري، يسرّع المراجعة)', 'Add your links and experience (optional, speeds up review)')),
      input('website', t('موقعك الإلكتروني', 'Your website'), { type: 'url', dir: 'ltr', placeholder: 'https://', value: draft.website }),
      input('social_profiles', t('روابط حساباتك، رابط في كل سطر', 'Your profile links, one per line'), { tag: 'textarea', rows: 2, dir: 'ltr', placeholder: 'https://', value: draft.social_profiles }),
      input('experience', t('حدّثنا باختصار عن جمهورك وخبرتك', 'Tell us briefly about your audience and experience'), { tag: 'textarea', rows: 3, value: draft.experience }));
    if (draft.website || draft.social_profiles || draft.experience) more.open = true;
    var countrySel = h('select', { name: 'country', id: 'a-country', autocomplete: 'country' }, COUNTRIES.map(function (c) { return h('option', { value: c.iso }, flag(c.iso) + '  ' + regionName(c.iso)); }));
    countrySel.value = draft.country || geoIso;
    var geoCity = opt.geo && opt.geo.city && opt.geo.country === countrySel.value ? (EN ? opt.geo.city : (CITY_AR[opt.geo.city] || '')) : '';
    var where = h('div', { class: 'lpx-grid2' },
      h('div', { class: 'aff-f', 'data-k': 'country' }, h('label', { for: 'a-country' }, t('الدولة', 'Country')), countrySel, h('small', { class: 'aff-err', role: 'alert' })),
      input('city', t('المدينة', 'City'), { autocomplete: 'address-level2', required: true, value: draft.city || geoCity }));
    var s2 = h('div', { class: 'lpx-wiz-step' }, where, types, company, chans, more);
    var syncType = function () { var v = (form.querySelector('input[name=account_type]:checked') || {}).value; company.hidden = !v || v === 'individual'; };
    types.addEventListener('change', syncType);
    // step 3
    var review = h('div', { class: 'lpx-review' });
    var s3 = h('div', { class: 'lpx-wiz-step' }, review,
      h('div', { class: 'aff-f aff-check lpx-check', 'data-k': 'accept_terms' }, h('label', null, h('input', { type: 'checkbox', name: 'accept_terms' }), h('span', null, t('قرأت ', 'I have read and accept the '), h('a', { href: EN ? '/affiliate/en/terms/' : '/affiliate/terms/', target: '_blank', rel: 'noopener' }, t('شروط البرنامج', 'program terms')), t(' وأوافق عليها', ''))), h('small', { class: 'aff-err' })),
      h('div', { class: 'aff-f aff-check lpx-check', 'data-k': 'accept_privacy' }, h('label', null, h('input', { type: 'checkbox', name: 'accept_privacy' }), h('span', null, t('أوافق على ', 'I accept the '), h('a', { href: '/' + L + '/legal/privacy/', target: '_blank', rel: 'noopener' }, t('سياسة الخصوصية', 'privacy policy')))), h('small', { class: 'aff-err' })));
    var steps = [s1, s2, s3];
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var back = h('button', { type: 'button', class: 'btn btn-ghost lpx-wiz-back' }, t('رجوع', 'Back'));
    var next = h('button', { type: 'submit', class: 'btn btn-primary lpx-wiz-next' });
    steps.forEach(function (s) { form.appendChild(s); });
    form.appendChild(slot);
    form.appendChild(h('div', { class: 'lpx-wiz-nav' }, back, next));
    panel.appendChild(form);
    panel.appendChild(h('p', { class: 'aff-alt lpx-auth-alt' }, t('لديك حساب؟ ', 'Already have an account? '), h('a', { href: '/affiliate/login' + q }, t('سجّل الدخول', 'Sign in'))));
    var HEAD = [[t('أنشئ حسابك', 'Create your account'), t('بياناتك الأساسية للتواصل وتسجيل الدخول.', 'Your basic details for contact and sign-in.')],
      [t('كيف تسوّق؟', 'How do you market?'), t('يساعدنا هذا على مراجعة طلبك بسرعة واقتراح العروض المناسبة لجمهورك.', 'This helps us review your application quickly and suggest offers that fit your audience.')],
      [t('راجع طلبك وأرسله', 'Review and send'), t('تأكد من بياناتك، ثم وافق على الشروط لإرسال الطلب.', 'Check your details, then accept the terms to send your application.')]];
    function data() {
      var fd = new FormData(form); var b = { lang: L, channels: fd.getAll('channels') };
      ['full_name', 'email', 'phone', 'phone_country', 'password', 'account_type', 'company_name', 'country', 'city', 'website', 'experience'].forEach(function (k) { b[k] = String(fd.get(k) || '').trim(); });
      b.password = String(fd.get('password') || '');
      b.social_profiles = String(fd.get('social_profiles') || '');
      b.accept_terms = !!fd.get('accept_terms'); b.accept_privacy = !!fd.get('accept_privacy');
      return b;
    }
    function save() { var b = data(); delete b.password; delete b.accept_terms; delete b.accept_privacy; try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(b)); } catch (e) { /* private mode */ } }
    form.addEventListener('input', save); form.addEventListener('change', save);
    // a field's error clears as soon as it is edited
    var unmark = function (ev) { var w = ev.target.closest && ev.target.closest('.aff-f'); if (w && w.classList.contains('bad')) { w.classList.remove('bad'); var e = w.querySelector('.aff-err'); if (e) e.textContent = ''; } };
    form.addEventListener('input', unmark); form.addEventListener('change', unmark);
    function setErr(k, msg) { var w = form.querySelector('[data-k="' + k + '"]'); if (!w) return; w.classList.add('bad'); var e = w.querySelector('.aff-err'); if (e) e.textContent = msg; }
    function clearErr() { form.querySelectorAll('.aff-f').forEach(function (f) { f.classList.remove('bad'); var s = f.querySelector('.aff-err'); if (s) s.textContent = ''; }); clear(slot); }
    function check(i) {
      var b = data(); var bad = {};
      if (i === 0) {
        if (b.full_name.length < 3) bad.full_name = t('أدخل اسمك الكامل', 'Enter your full name');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.email)) bad.email = t('أدخل بريدًا إلكترونيًا صحيحًا', 'Enter a valid email');
        var ph = b.phone.replace(/[\s()-]/g, ''); if (!/^\+?\d{6,15}$/.test(ph)) bad.phone = t('أدخل رقم جوالك بعد مفتاح الدولة', 'Enter your mobile number after the country code');
        if (b.password.length < 10) bad.password = t('عشرة أحرف على الأقل', 'At least 10 characters');
      } else if (i === 1) {
        if (!b.country) bad.country = t('اختر دولتك', 'Choose your country');
        if (b.city.length < 2) bad.city = t('أدخل مدينتك', 'Enter your city');
        if (!b.account_type) bad.account_type = t('اختر نوع الحساب', 'Choose an account type');
        if (b.account_type && b.account_type !== 'individual' && !b.company_name) bad.company_name = t('أدخل اسم الجهة', 'Enter the organisation name');
        if (!b.channels.length) bad.channels = t('اختر قناة واحدة على الأقل', 'Pick at least one channel');
        if (b.website && !/^https:\/\/\S+\.\S+/.test(b.website)) { bad.website = t('استخدم رابطًا كاملًا يبدأ بـ https://', 'Use a full https:// address'); more.open = true; }
      } else {
        if (!b.accept_terms) bad.accept_terms = t('يلزم قبول شروط البرنامج', 'Please accept the program terms');
        if (!b.accept_privacy) bad.accept_privacy = t('يلزم قبول سياسة الخصوصية', 'Please accept the privacy policy');
      }
      Object.keys(bad).forEach(function (k) { setErr(k, bad[k]); });
      var first = Object.keys(bad)[0]; if (first) { var el = form.querySelector('[name="' + first + '"]'); if (el) el.focus(); }
      return !first;
    }
    function renderReview() {
      var b = data(); clear(review);
      var rows = [[0, t('الاسم', 'Name'), b.full_name], [0, t('البريد', 'Email'), b.email, true], [0, t('الجوال', 'Mobile'), '+' + ((COUNTRIES.filter(function (c) { return c.iso === b.phone_country; })[0] || {}).dial || '') + ' ' + b.phone, true],
        [1, t('الموقع الجغرافي', 'Location'), regionName(b.country) + (b.city ? '، ' + b.city : '')],
        [1, t('نوع الحساب', 'Account type'), TYPES[b.account_type] + (b.company_name && b.account_type !== 'individual' ? ' · ' + b.company_name : '')],
        [1, t('القنوات', 'Channels'), b.channels.map(function (c) { return CH[c]; }).join(EN ? ', ' : '، ')]];
      if (b.website) rows.push([1, t('الموقع', 'Website'), b.website, true]);
      review.appendChild(h('dl', null, rows.map(function (r) {
        var ed = h('button', { type: 'button', class: 'lpx-edit' }, t('تعديل', 'Edit')); ed.addEventListener('click', function () { go(r[0]); });
        return h('div', { class: 'lpx-review-row' }, h('dt', null, r[1]), h('dd', r[3] ? { dir: 'ltr' } : null, r[2] || '—'), ed);
      })));
    }
    function go(i) {
      step = i; clearErr();
      steps.forEach(function (s, j) { s.hidden = j !== i; });
      Array.prototype.forEach.call(bar.children, function (li, j) { li.className = j < i ? 'done' : j === i ? 'on' : ''; if (j === i) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
      prog.className = 'lpx-wiz-prog p' + i;
      title.textContent = HEAD[i][0]; sub.textContent = HEAD[i][1];
      back.hidden = i === 0;
      next.textContent = ''; next.appendChild(document.createTextNode(i === 2 ? t('أرسل الطلب', 'Send application') : t('التالي', 'Next'))); next.appendChild(svgIcon(IC.arrow, 'lpx-ai lp-ic-arrow'));
      if (i === 1) syncType();
      if (i === 2) renderReview();
      var f = steps[i].querySelector('input:not([type=hidden]),textarea'); if (f && i > 0 && document.activeElement !== f) { try { f.focus({ preventScroll: true }); } catch (e) { /* old browsers */ } }
      panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    back.addEventListener('click', function () { if (step > 0) go(step - 1); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); clearErr();
      if (!check(step)) return;
      if (step < 2) { go(step + 1); return; }
      var b = data(); next.disabled = true; next.classList.add('is-busy');
      api('POST', '/register', b).then(function () {
        try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
        onboarding(panel, b.email, opt.approval_mode === 'auto');
      }).catch(function (e) {
        next.disabled = false; next.classList.remove('is-busy');
        var f = e.details && e.details.fields;
        if (f) { var first = Object.keys(f).sort(function (x, y) { return (FIELD_STEP[x] || 0) - (FIELD_STEP[y] || 0); })[0]; go(FIELD_STEP[first] || 0); Object.keys(f).forEach(function (k) { setErr(k, f[k]); }); }
        errBox(slot, e);
      });
    });
    go(0);
  }
  // after sending: what happens next, with the confirmation step highlighted
  function onboarding(panel, email, auto) {
    clear(panel);
    panel.appendChild(h('div', { class: 'lpx-onb-badge' }, svgIcon(IC.mail)));
    authHead(panel, t('خطوة أخيرة: أكّد بريدك', 'One last step: confirm your email'), null);
    panel.appendChild(h('p', { class: 'lpx-auth-sub' }, t('أرسلنا رابط التأكيد إلى ', 'We sent a confirmation link to '), h('strong', { dir: 'ltr' }, email), t('. اضغط الرابط وتفتح لوحتك مباشرة، دون تسجيل دخول.', '. Click it and your dashboard opens straight away, no sign-in needed.')));
    panel.appendChild(timeline(1, null, auto));
    var dom = (email.split('@')[1] || '').toLowerCase();
    var box = /gmail\.com$/.test(dom) ? ['Gmail', 'https://mail.google.com/'] : /(outlook|hotmail|live)\./.test(dom) ? ['Outlook', 'https://outlook.live.com/mail/'] : null;
    var note = h('div', { class: 'lpx-wiz-slot' });
    var resend = h('button', { type: 'button', class: 'btn btn-ghost' }, t('أعد إرسال الرابط', 'Resend the link'));
    resend.addEventListener('click', function () {
      resend.disabled = true;
      api('POST', '/resend', { email: email, lang: L }).then(function () {
        clear(note).appendChild(h('div', { class: 'aff-msg' }, t('أرسلنا رابطًا جديدًا. الروابط السابقة تبقى صالحة 48 ساعة.', 'A new link is on its way. Earlier links stay valid for 48 hours.')));
        var n = 60; var tick = setInterval(function () { n--; resend.textContent = t('أعد الإرسال بعد ', 'Resend in ') + n + t(' ث', 's'); if (n <= 0) { clearInterval(tick); resend.disabled = false; resend.textContent = t('أعد إرسال الرابط', 'Resend the link'); } }, 1000);
      }).catch(function (e) { resend.disabled = false; errBox(note, e); });
    });
    panel.appendChild(h('div', { class: 'lp-ctas lpx-onb-ctas' }, box ? h('a', { class: 'btn btn-primary', href: box[1], target: '_blank', rel: 'noopener' }, t('افتح ', 'Open ') + box[0], svgIcon(IC.arrow, 'lpx-ai lp-ic-arrow')) : null, resend));
    panel.appendChild(note);
    panel.appendChild(h('p', { class: 'aff-alt lpx-auth-alt' }, t('لم تصلك الرسالة خلال دقائق؟ راجع مجلد الرسائل غير المرغوبة، أو أعد الإرسال.', 'No email after a few minutes? Check your spam folder, or resend.')));
  }
  // the four onboarding milestones; `at` is the current one (0-based)
  function timeline(at, status, auto) {
    var items = auto ? [[t('استلمنا طلبك', 'Application received'), t('بياناتك محفوظة لدينا', 'Your details are saved')],
      [t('تأكيد البريد', 'Confirm your email'), t('من الرابط المرسل إليك', 'Using the link we sent you')],
      [t('انطلق', 'Go live'), t('كودك وروابط العروض جاهزة في لوحتك فور التأكيد', 'Your code and offer links are ready in your dashboard right after')]] : [[t('استلمنا طلبك', 'Application received'), t('بياناتك محفوظة لدينا', 'Your details are saved')],
      [t('تأكيد البريد', 'Confirm your email'), t('من الرابط المرسل إليك', 'Using the link we sent you')],
      [t('مراجعة الفريق', 'Team review'), t('نراجع الطلب ونبلغك بالقرار بالبريد', 'We review it and email you the decision')],
      [t('انطلق', 'Go live'), t('كودك وروابط العروض جاهزة في لوحتك', 'Your code and offer links are ready in your dashboard')]];
    return h('ol', { class: 'lpx-onb' + (status ? ' is-' + status : '') }, items.map(function (x, i) {
      return h('li', { class: i < at ? 'done' : i === at ? 'on' : '' }, h('span', { class: 'lpx-onb-dot' }, i < at ? svgIcon(IC.check) : String(i + 1)), h('div', null, h('b', null, x[0]), h('small', null, x[1])));
    }));
  }

  // ---------------- login / forgot / reset / verify ----------------
  function viewLogin() {
    var p = authPage('login'); authHead(p, t('أهلًا بعودتك', 'Welcome back'), t('سجّل الدخول إلى لوحة المسوّق.', 'Sign in to your partner dashboard.'));
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var form = h('form', { class: 'aff-form' },
      input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'username', required: true, dir: 'ltr' }),
      pwField('password', t('كلمة المرور', 'Password'), 'current-password'), slot,
      h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('دخول', 'Sign in'), svgIcon(IC.arrow, 'lpx-ai lp-ic-arrow')),
      h('p', { class: 'aff-alt lpx-auth-alt' }, h('a', { href: '/affiliate/forgot' + q }, t('نسيت كلمة المرور؟', 'Forgot your password?')), ' · ', h('a', { href: '/affiliate/register' + q }, t('قدّم على البرنامج', 'Apply to the program'))));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(form);
      api('POST', '/login', { email: fd.get('email'), password: fd.get('password') }).then(function (r) { location.href = '/affiliate/dashboard' + (r.lang === 'en' ? '?lang=en' : ''); })
        .catch(function (e) {
          if (e.code === 'email_unverified') {
            e.message = t('أكّد بريدك الإلكتروني أولًا من الرابط المرسل إليك.', 'Confirm your email first using the link we sent you.');
            errBox(slot, e);
            var rs = h('button', { type: 'button', class: 'btn btn-ghost' }, t('أرسل رابط التأكيد مجددًا', 'Send the confirmation link again'));
            rs.addEventListener('click', function () { rs.disabled = true; api('POST', '/resend', { email: fd.get('email'), lang: L }).then(function () { rs.textContent = t('أُرسل ✓', 'Sent ✓'); }); });
            slot.appendChild(rs); return;
          }
          if (e.status === 401) e.message = t('البريد أو كلمة المرور غير صحيحة.', 'Wrong email or password.'); if (e.code === 'inactive') e.message = t('الحساب غير مفعّل.', 'This account is not active.'); errBox(slot, e);
        });
    });
    p.appendChild(form);
  }
  function viewForgot() {
    var p = authPage('login'); authHead(p, t('استعادة كلمة المرور', 'Forgot your password?'), t('أدخل بريدك ونرسل لك رابطًا لاختيار كلمة مرور جديدة.', 'Enter your email and we will send you a link to choose a new password.'));
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var form = h('form', { class: 'aff-form' }, input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', required: true, dir: 'ltr' }), slot, h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('أرسل رابط الاستعادة', 'Send reset link')),
      h('p', { class: 'aff-alt lpx-auth-alt' }, h('a', { href: '/affiliate/login' + q }, t('العودة لتسجيل الدخول', 'Back to sign in'))));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('POST', '/forgot', { email: new FormData(form).get('email'), lang: L }).then(function () { clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('إذا كان البريد مسجلًا لدينا ستصلك رسالة خلال دقائق.', 'If this email is registered, a message will arrive in a few minutes.'))); }).catch(function (e) { errBox(slot, e); });
    });
    p.appendChild(form);
  }
  function viewReset() {
    var p = authPage('login'); authHead(p, t('اختر كلمة مرور جديدة', 'Choose a new password'), null);
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var form = h('form', { class: 'aff-form' }, pwField('password', t('كلمة المرور الجديدة', 'New password'), 'new-password', t('عشرة أحرف على الأقل', 'At least 10 characters')), slot, h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('حفظ', 'Save')));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('POST', '/reset', { token: root.getAttribute('data-token'), password: new FormData(form).get('password') }).then(function () {
        clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('تم تغيير كلمة المرور. ', 'Your password was changed. '), h('a', { href: '/affiliate/login' + q }, t('سجّل الدخول', 'Sign in'))));
      }).catch(function (e) { errBox(slot, e); });
    });
    p.appendChild(form);
  }
  function viewVerify() {
    var p = authPage('login'); authHead(p, t('رابط التأكيد غير صالح أو منتهي', 'This confirmation link is invalid or has expired'), t('ربما استُخدم من قبل. إن كان بريدك مؤكدًا فسجّل الدخول، أو اطلب رابطًا جديدًا.', 'It may have been used already. If your email is confirmed, sign in; otherwise request a new link.'));
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var form = h('form', { class: 'aff-form' }, input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', required: true, dir: 'ltr' }), slot,
      h('div', { class: 'lp-ctas' }, h('button', { class: 'btn btn-primary', type: 'submit' }, t('أرسل رابطًا جديدًا', 'Send a new link')), h('a', { class: 'btn btn-ghost', href: '/affiliate/login' + q }, t('تسجيل الدخول', 'Sign in'))));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('POST', '/resend', { email: new FormData(form).get('email'), lang: L }).then(function () { clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('إذا كان الطلب بانتظار التأكيد فسيصلك رابط جديد خلال دقائق.', 'If the application is waiting for confirmation, a new link will arrive in a few minutes.'))); }).catch(function (e) { errBox(slot, e); });
    });
    p.appendChild(form);
  }

  // ---------------- dashboard ----------------
  var ME = null;
  function copy(text, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = t('نُسخ ✓', 'Copied ✓'); setTimeout(function () { btn.textContent = o; }, 1500); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt('', text); }); else prompt('', text);
  }
  // phones show table rows as cards: repeat each column header beside its value
  function labelCells(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('table.aff-table'), function (tb) {
      var heads = Array.prototype.map.call(tb.querySelectorAll('thead th'), function (th) { return th.textContent; });
      Array.prototype.forEach.call(tb.querySelectorAll('tbody tr'), function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (heads[i]) td.setAttribute('data-label', heads[i]); }); });
    });
  }
  new MutationObserver(function () { labelCells(); }).observe(document.documentElement, { childList: true, subtree: true });
  // Saudi riyal: the official SAMA symbol drawn as SVG, placed after the amount.
  const RIYAL_D = 'M0,0M750,1119 C730,1163,716,1211,711,1262 C711,1262,1136,1172,1136,1172 C1156,1127,1169,1079,1174,1028 C1174,1028,750,1119,750,1119Z M1136,901 C1136,901,1136,901,1136,901 C1156,857,1169,809,1174,758 C1174,758,843,828,843,828 C843,828,843,693,843,693 C843,693,1136,631,1136,631 C1156,587,1169,538,1174,488 C1174,488,843,558,843,558 C843,558,843,72,843,72 C793,100,748,138,711,183 C711,183,711,586,711,586 C711,586,579,614,579,614 C579,614,579,6,579,6 C528,34,483,72,447,117 C447,117,447,642,447,642 C447,642,151,705,151,705 C131,750,117,798,112,849 C112,849,447,777,447,777 C447,777,447,948,447,948 C447,948,88,1024,88,1024 C68,1068,55,1117,50,1167 C50,1167,425,1088,425,1088 C456,1081,482,1063,499,1038 C499,1038,568,936,568,936 C568,936,568,936,568,936 C575,926,579,913,579,899 C579,899,579,749,579,749 C579,749,711,721,711,721 C711,721,711,992,711,992 C711,992,1136,901,1136,901Z ';
  function money(v, c) {
    const cur = String(c || 'SAR').toUpperCase(); const [i, d] = String(v).split('.');
    const txt = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d && !/^0+$/.test(d) ? '.' + d : '');
    const wrap = h('span', { class: 'aff-money' }, h('bdi', null, txt));
    if (cur !== 'SAR') { wrap.appendChild(document.createTextNode(' ' + cur)); return wrap; }
    const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '40 0 1150 1270'); svg.setAttribute('class', 'aff-sar');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'ريال سعودي'); const path = document.createElementNS(ns, 'path'); path.setAttribute('d', RIYAL_D); path.setAttribute('fill', 'currentColor'); svg.appendChild(path);
    wrap.appendChild(svg); return wrap;
  }
  function stat(label, value, hint) { return h('div', { class: 'aff-stat' }, h('div', { class: 'aff-stat-l' }, label), h('div', { class: 'aff-stat-v' }, value), hint ? h('small', null, hint) : null); }
  function viewDashboard() {
    api('GET', '/me').then(function (me) {
      ME = me;
      if (me.lang && me.lang !== L && !/lang=/.test(location.search)) { location.replace('/affiliate/dashboard' + (me.lang === 'en' ? '?lang=en' : '')); return; }
      var m = page();
      var tabs = [['overview', t('نظرة عامة', 'Overview')], ['library', t('الحلول المتاحة للتسويق', 'Solutions to promote')], ['referrals', t('إحالاتي', 'My referrals')], ['commissions', t('عمولاتي', 'My commissions')], ['account', t('حسابي', 'Account')]];
      var cur = (location.hash || '#overview').slice(1);
      if (!tabs.some(function (x) { return x[0] === cur; })) cur = 'overview';
      var head = h('div', { class: 'aff-head' }, h('div', null, h('h1', null, t('مرحبا ', 'Hello ') + me.display_name), me.code ? h('p', null, t('كود الإحالة: ', 'Referral code: '), h('strong', { class: 'aff-code', dir: 'ltr' }, me.code)) : null),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: function () { api('POST', '/logout').then(function () { location.href = '/affiliate/login' + q; }); } }, t('تسجيل الخروج', 'Sign out')));
      m.appendChild(head);
      var welcome = /[?&]welcome=1/.test(location.search);
      if (me.status === 'pending_approval' || (welcome && me.status === 'active')) m.appendChild(welcomePanel(me, welcome));
      else if (me.status === 'suspended') m.appendChild(h('div', { class: 'aff-msg bad' }, t('حسابك موقوف حاليا: لا تُنسب زيارات جديدة لروابطك، وتبقى إحالاتك السابقة ظاهرة هنا.', 'Your account is suspended: new visits through your links are not attributed; your past referrals remain visible.')));
      if (me.needs_terms) m.appendChild(h('div', { class: 'aff-msg' }, t('صدر إصدار جديد من شروط البرنامج. ', 'A new version of the program terms was published. '),
        h('a', { href: EN ? '/affiliate/en/terms/' : '/affiliate/terms/', target: '_blank' }, t('اقرأها', 'Read it')), ' ',
        h('button', { class: 'btn btn-ghost aff-sm', type: 'button', onclick: function () { api('PATCH', '/profile', { accept_terms: true }).then(function () { location.reload(); }); } }, t('أوافق', 'I accept'))));
      var nav = h('nav', { class: 'aff-tabs', role: 'tablist' }, tabs.map(function (x) { return h('a', { href: '#' + x[0], role: 'tab', 'aria-selected': x[0] === cur ? 'true' : 'false', class: x[0] === cur ? 'on' : null }, x[1]); }));
      var body = h('div', { class: 'aff-body' });
      m.appendChild(nav); m.appendChild(body);
      ({ overview: tabOverview, library: tabLibrary, referrals: tabReferrals, commissions: tabCommissions, account: tabAccount })[cur](body);
    }).catch(function (e) { if (e.status === 401) location.href = '/affiliate/login' + q; else errBox(page(), e); });
  }
  window.addEventListener('hashchange', function () { if (VIEW === 'dashboard') viewDashboard(); });
  // onboarding panel on the dashboard (owner 6.24): where the application stands and what to do next
  function welcomePanel(me, fresh) {
    var active = me.status === 'active';
    var box = h('section', { class: 'aff-onb-card' + (active ? ' is-active' : '') });
    box.appendChild(h('p', { class: 'aff-onb-k' }, fresh ? t('تم تأكيد بريدك ✓', 'Email confirmed ✓') : t('حالة طلبك', 'Your application')));
    box.appendChild(h('h2', null, active ? t('حسابك مفعّل، وروابطك جاهزة', 'Your account is active and your links are ready') : t('طلبك الآن لدى فريقنا للمراجعة', 'Your application is now with our team')));
    box.appendChild(h('p', null, active
      ? t('كود الإحالة الخاص بك ', 'Your referral code is ') : t('نراجع الطلب ونرسل لك القرار بالبريد. حتى ذلك الحين استكشف العروض وجهّز جمهورك؛ روابطك تظهر هنا فور الموافقة.', 'We review it and email you the decision. Meanwhile, explore the offers and prepare your audience; your links appear here as soon as you are approved.'),
      active && me.code ? h('strong', { class: 'aff-code', dir: 'ltr' }, me.code) : null));
    box.appendChild(active ? timeline(3, null, true) : timeline(2));
    box.appendChild(h('div', { class: 'aff-onb-ctas' }, h('a', { class: 'btn btn-primary', href: '#library' }, active ? t('انسخ رابطك الأول', 'Copy your first link') : t('استكشف العروض المتاحة', 'Explore the offers')),
      h('a', { class: 'btn btn-ghost', href: EN ? '/affiliate/en/' : '/affiliate/' }, t('كيف يعمل البرنامج', 'How the program works'))));
    return box;
  }

  function tabOverview(body) {
    var days = h('select', { 'aria-label': t('المدة', 'Period') }, [[30, t('آخر 30 يوما', 'Last 30 days')], [90, t('آخر 90 يوما', 'Last 90 days')], [365, t('آخر سنة', 'Last year')]].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    days.value = '90';
    var out = h('div');
    var load = function () {
      api('GET', '/overview?days=' + days.value).then(function (o) {
        var s = o.stats; clear(out);
        out.appendChild(h('div', { class: 'aff-stats' },
          stat(t('النقرات', 'Clicks'), s.clicks), stat(t('زوار فريدون', 'Unique visitors'), s.unique_visitors),
          stat(t('زوار ضمن مدة الإسناد الآن', 'Visitors in attribution now'), s.active_attributions),
          stat(t('عملاء مهتمون', 'Interested leads'), s.interested_leads), stat(t('إحالات قيد التنفيذ', 'Referrals in progress'), s.referrals_in_progress),
          stat(t('إحالات ناجحة', 'Successful referrals'), s.successful_referrals), stat(t('نسبة التحويل', 'Conversion rate'), s.conversion_rate + '%', t('عملاء مهتمون ÷ زوار فريدون', 'interested leads ÷ unique visitors'))));
        (s.commissions || []).forEach(function (b) {
          out.appendChild(h('div', { class: 'aff-stats' }, stat(t('عمولات معلّقة', 'Pending commissions'), money(b.pending, b.currency)), stat(t('معتمدة', 'Approved'), money(b.approved, b.currency)),
            stat(t('مستحقة الصرف', 'Payable'), money(b.payable, b.currency)), stat(t('مدفوعة', 'Paid'), money(b.paid, b.currency))));
        });
        out.appendChild(h('p', { class: 'aff-note' }, t('تُحتسب العمولة فقط بعد دفعة مؤكدة من العميل، على الصافي المدفوع فعليا. التفاصيل في تبويب عمولاتي.', 'A commission is calculated only after a confirmed customer payment, on the net amount actually paid. Details are in My commissions.')));
        if (o.pages.length) out.appendChild(h('table', { class: 'aff-table' }, h('thead', null, h('tr', null, h('th', null, t('الصفحة', 'Page')), h('th', null, t('النقرات', 'Clicks')), h('th', null, t('عملاء مهتمون', 'Leads')))),
          h('tbody', null, o.pages.map(function (p) { return h('tr', null, h('td', null, p.title), h('td', null, p.clicks), h('td', null, p.leads)); }))));
      }).catch(function (e) { errBox(out, e); });
    };
    days.addEventListener('change', load);
    body.appendChild(h('div', { class: 'aff-row' }, days)); body.appendChild(out); load();
    if (ME.status === 'active' && ME.code) body.appendChild(refLinks());
  }
  // General referral links (journey test): any nx.sa page with ?ref=CODE is attributed to the marketer,
  // so the overview offers ready links to the main pages and a field for any other page of the site.
  function refLinks() {
    var base = location.origin, pre = EN ? '/en' : '/ar';
    var mk = function (path) { var u = new URL(path || '/', base); u.searchParams.set('ref', ME.code); return u.href; };
    var row = function (label, path) {
      var url = mk(path); var cp = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('نسخ', 'Copy'));
      cp.addEventListener('click', function () { copy(url, cp); });
      return h('tr', null, h('td', null, label), h('td', { dir: 'ltr', class: 'aff-mono' }, url.replace(/^https?:\/\//, '')), h('td', null, cp));
    };
    var box = h('section', { class: 'aff-reflinks' }, h('h3', null, t('روابط الإحالة العامة', 'General referral links')),
      h('p', { class: 'aff-note' }, t('أي صفحة في nx.sa تضيف لها ?ref=' + ME.code + ' تُنسب زياراتها لك لمدة الإسناد. استخدم روابط العروض في تبويب الحلول المتاحة للتسويق للحملات المخصصة.', 'Any nx.sa page with ?ref=' + ME.code + ' is attributed to you for the attribution window. Use the offer links in Solutions to promote for focused campaigns.')));
    var tb = h('tbody', null, row(t('الصفحة الرئيسية', 'Home page'), pre + '/'), row(t('الخدمات', 'Services'), pre + '/services/'), row(t('القطاعات', 'Sectors'), pre + '/sectors/'),
      row(t('الحلول', 'Solutions'), pre + '/solutions/'), row(t('العروض', 'Offers'), '/landing/'), row(t('تواصل معنا', 'Contact'), pre + '/contact/'));
    box.appendChild(h('table', { class: 'aff-table' }, tb));
    var inp = h('input', { type: 'url', dir: 'ltr', placeholder: base + pre + '/sectors/booking/', 'aria-label': t('رابط أي صفحة من الموقع', 'Any page on the site') });
    var res = h('div');
    var go = h('button', { class: 'btn btn-primary aff-sm', type: 'button' }, t('أنشئ رابطي', 'Make my link'));
    go.addEventListener('click', function () {
      clear(res); var u;
      try { u = new URL(inp.value.trim() || pre + '/', base); } catch (e) { u = null; }
      if (!u || u.origin !== base) { res.appendChild(h('div', { class: 'aff-msg bad' }, t('ضع رابط صفحة من ' + location.host + ' فقط.', 'Use a page on ' + location.host + ' only.'))); return; }
      var url = mk(u.pathname + u.search); var cp = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('نسخ', 'Copy'));
      cp.addEventListener('click', function () { copy(url, cp); });
      res.appendChild(h('div', { class: 'aff-row' }, h('code', { dir: 'ltr', class: 'aff-mono' }, url), cp));
    });
    box.appendChild(h('div', { class: 'aff-row' }, inp, go)); box.appendChild(res);
    return box;
  }
  // Self-service short links (nx.sa/go/XXXX) per page and channel; own links only.
  function linksBox(slot) {
    slot.textContent = '';
    if (ME.status !== 'active') return;
    api('GET', '/links').then(function (r) {
      if (!r.items.length) return;
      slot.appendChild(h('h3', null, t('روابطي المختصرة', 'My short links')));
      slot.appendChild(h('table', { class: 'aff-table' }, h('thead', null, h('tr', null, [t('الرابط', 'Link'), t('الاسم', 'Name'), t('النقرات', 'Clicks'), t('الحالة', 'Status'), ''].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, r.items.map(function (l) {
          var cp = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('نسخ', 'Copy')); cp.addEventListener('click', function () { copy(l.short_url, cp); });
          var tg = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, l.status === 'active' ? t('إيقاف', 'Pause') : t('تفعيل', 'Resume'));
          tg.addEventListener('click', function () { tg.disabled = true; api('PATCH', '/links/' + l.id, { status: l.status === 'active' ? 'paused' : 'active' }).then(function () { linksBox(slot); }).catch(function (e) { tg.disabled = false; errBox(slot, e); }); });
          return h('tr', null, h('td', { dir: 'ltr', class: 'aff-mono' }, l.short_url.replace(/^https?:\/\//, '')), h('td', null, l.name), h('td', null, l.human_clicks),
            h('td', null, l.status === 'active' ? t('يعمل', 'Active') : t('موقوف', 'Paused')), h('td', null, h('div', { class: 'aff-row' }, cp, tg)));
        }))));
    }).catch(function (e) { errBox(slot, e); });
  }
  function shortLinkForm(p, onDone) {
    var sel = h('select', { 'aria-label': t('القناة', 'Channel') }, h('option', { value: '' }, t('القناة (اختياري)', 'Channel (optional)')),
      Object.keys(CH).map(function (k) { return h('option', { value: k }, CH[k]); }));
    var btn = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('إنشاء رابط مختصر', 'Create short link'));
    var out = h('div');
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('POST', '/links', { page_id: p.page_id, channel: sel.value || undefined }).then(function (l) {
        btn.disabled = false; out.textContent = '';
        var cp = h('button', { class: 'btn btn-primary aff-sm', type: 'button' }, t('نسخ', 'Copy')); cp.addEventListener('click', function () { copy(l.short_url, cp); });
        out.appendChild(h('div', { class: 'aff-row' }, h('input', { class: 'aff-link', readonly: true, value: l.short_url, dir: 'ltr', onfocus: function (e) { e.target.select(); } }), cp));
        onDone();
      }).catch(function (e) { btn.disabled = false; errBox(out, e); });
    });
    return h('div', null, h('div', { class: 'aff-row' }, sel, btn), out);
  }
  function tabLibrary(body) {
    var linksSlot = h('div', { class: 'aff-links' });
    body.appendChild(linksSlot); linksBox(linksSlot);
    api('GET', '/library').then(function (r) {
      if (!r.items.length) { body.appendChild(h('p', null, t('لا توجد عروض متاحة للتسويق حاليا. يظهر هنا كل عرض جديد تلقائيا فور نشره.', 'No offers are open to affiliates right now. Every new offer appears here automatically when published.'))); return; }
      if (!r.affiliate_link_ready && ME.status !== 'active') body.appendChild(h('p', { class: 'aff-note' }, t('تظهر روابطك الخاصة بعد تفعيل حسابك.', 'Your personal links appear once your account is active.')));
      body.appendChild(h('div', { class: 'aff-lib' }, r.items.map(function (p) {
        var link = p.affiliate_link;
        var share = link && navigator.share ? h('button', { class: 'btn btn-ghost aff-sm', type: 'button', onclick: function () { navigator.share({ title: p.title, url: link }).catch(function () {}); } }, t('مشاركة', 'Share')) : null;
        var cp = link ? h('button', { class: 'btn btn-primary aff-sm', type: 'button' }, t('نسخ الرابط', 'Copy link')) : null;
        if (cp) cp.addEventListener('click', function () { copy(link, cp); });
        return h('article', { class: 'aff-item' },
          p.cover ? h('img', { src: p.cover, alt: p.cover_alt || '', loading: 'lazy', width: 1200, height: 630 }) : h('div', { class: 'aff-ph' }),
          h('div', { class: 'aff-item-b' },
            h('p', { class: 'aff-meta' }, [p.category, p.campaign_type, p.lang === 'en' ? 'EN' : 'AR'].filter(Boolean).join(' · ')),
            h('h3', null, p.title), h('p', null, p.summary),
            p.audience ? h('p', { class: 'aff-aud' }, h('b', null, t('الفئة المستهدفة: ', 'Who it is for: ')), p.audience) : null,
            p.marketing_notes ? h('p', { class: 'aff-notes' }, p.marketing_notes) : null,
            h('p', { class: 'aff-commission' }, t('العمولة: ', 'Commission: ') + (p.commission || t('تُعلن في لوحتك عند اعتمادها', 'shown here once set'))),
            p.terms ? h('p', { class: 'aff-note' }, p.terms) : null,
            p.eligible_until || p.expires_at ? h('p', { class: 'aff-note' }, t('متاحة حتى ', 'Open until ') + fmt(p.eligible_until || p.expires_at)) : null,
            link ? h('input', { class: 'aff-link', readonly: true, value: link, dir: 'ltr', 'aria-label': t('رابطك الخاص', 'Your link'), onfocus: function (e) { e.target.select(); } }) : null,
            h('div', { class: 'aff-row' }, cp, share, h('a', { class: 'btn btn-ghost aff-sm', href: p.preview_url, target: '_blank', rel: 'noopener' }, t('معاينة', 'Preview'))),
            link ? shortLinkForm(p, function () { linksBox(linksSlot); }) : null,
            kitBox(p),
            h('p', { class: 'aff-note' }, t('آخر 90 يوما: ', 'Last 90 days: ') + p.stats.clicks + t(' نقرة · ', ' clicks · ') + p.stats.leads + t(' عميل مهتم', ' leads'))));
      })));
    }).catch(function (e) { errBox(body, e); });
  }
  // Ready-made posts (with the partner's link already inside) and downloadable creatives.
  function kitBox(p) {
    var k = p.share_kit, as = p.assets || [];
    if (!k && !as.length) return null;
    var CH = [['whatsapp', t('واتساب', 'WhatsApp')], ['x', 'X'], ['linkedin', 'LinkedIn'], ['instagram', t('إنستغرام / سناب', 'Instagram / Snap')], ['email_body', t('البريد', 'Email')]];
    var box = h('details', { class: 'aff-kit' }, h('summary', null, t('حزمة التسويق الجاهزة', 'Ready-made marketing kit')));
    if (k) CH.forEach(function (c) {
      var text = k[c[0]]; if (!text) return;
      var cp = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('نسخ النص', 'Copy text'));
      cp.addEventListener('click', function () { copy(c[0] === 'email_body' && k.email_subject ? k.email_subject + '\n\n' + text : text, cp); });
      var open = c[0] === 'whatsapp' ? h('a', { class: 'btn btn-primary aff-sm', href: 'https://wa.me/?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener' }, t('أرسل عبر واتساب', 'Send on WhatsApp'))
        : c[0] === 'x' ? h('a', { class: 'btn btn-primary aff-sm', href: 'https://x.com/intent/post?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener' }, t('انشر على X', 'Post on X'))
        : c[0] === 'linkedin' && p.affiliate_link ? h('a', { class: 'btn btn-primary aff-sm', href: 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(p.affiliate_link), target: '_blank', rel: 'noopener' }, t('شارك على LinkedIn', 'Share on LinkedIn')) : null;
      box.appendChild(h('div', { class: 'aff-kit-i' }, h('p', { class: 'aff-meta' }, c[1]), h('pre', { class: 'aff-kit-t', dir: 'auto' }, text), h('div', { class: 'aff-row' }, cp, open)));
    });
    if (as.length) box.appendChild(h('div', { class: 'aff-kit-i' }, h('p', { class: 'aff-meta' }, t('تصاميم وفيديو للتحميل', 'Creatives to download')),
      h('div', { class: 'aff-row' }, as.map(function (a) { return h('a', { class: 'btn btn-ghost aff-sm', href: a.src, target: '_blank', rel: 'noopener', download: '' }, (a.kind === 'video' ? '▶ ' : '') + a.label); }))));
    return box;
  }
  function tabReferrals(body) {
    api('GET', '/referrals').then(function (r) {
      body.appendChild(h('p', { class: 'aff-note' }, t('لحماية خصوصية العملاء نعرض اسما مختصرا وحالة الإحالة فقط. الإحالة تنجح بعد تسجيل دفعة مؤكدة من العميل.', 'To protect customer privacy we show a shortened name and the referral status only. A referral succeeds once a confirmed payment is recorded.')));
      if (!r.items.length) { body.appendChild(h('p', null, t('لا توجد إحالات بعد.', 'No referrals yet.'))); return; }
      body.appendChild(h('table', { class: 'aff-table' }, h('thead', null, h('tr', null, [t('المرجع', 'Reference'), t('العميل', 'Customer'), t('الاهتمام', 'Interest'), t('الصفحة', 'Page'), t('الحالة', 'Status'), t('التاريخ', 'Date')].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, r.items.map(function (x) { return h('tr', null, h('td', { dir: 'ltr' }, x.reference), h('td', null, x.customer), h('td', null, x.interest || '—'), h('td', null, x.page_title || '—'), h('td', null, h('span', { class: 'aff-badge ' + x.status }, STATUS[x.status] || x.status)), h('td', null, fmt(x.created_at))); }))));
    }).catch(function (e) { errBox(body, e); });
  }
  function tabCommissions(body) {
    api('GET', '/commissions').then(function (r) {
      body.appendChild(h('p', { class: 'aff-note' }, t('مراحل العمولة: تُسجّل عند تأكيد دفعة العميل، ثم تعتمدها الإدارة، ثم تصبح مستحقة الصرف بعد فترة الانتظار، ثم تُصرف بتحويل بنكي. إذا استُرد مبلغ من العميل تُعدّل العمولة بنفس النسبة.',
        'Commission stages: recorded when the customer payment is confirmed, approved by NX, payable after the holding period, then paid by bank transfer. If the customer gets a refund, the commission is adjusted in proportion.')));
      r.balances.forEach(function (b) {
        body.appendChild(h('div', { class: 'aff-stats' }, stat(t('معلّقة', 'Pending'), money(b.pending, b.currency)), stat(t('معتمدة', 'Approved'), money(b.approved, b.currency)),
          stat(t('مستحقة الصرف', 'Payable'), money(b.payable, b.currency)), stat(t('مدفوعة', 'Paid'), money(b.paid, b.currency)), stat(t('معكوسة', 'Reversed'), money(b.reversed, b.currency))));
      });
      if (!r.items.length) { body.appendChild(h('p', null, t('لا توجد عمولات بعد. تظهر هنا عند تأكيد أول دفعة من عميل أحلته.', 'No commissions yet. They appear here once a customer you referred makes a confirmed payment.'))); return; }
      body.appendChild(h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' }, h('thead', null, h('tr', null, [t('المرجع', 'Reference'), t('الإحالة', 'Referral'), t('المنتج', 'Product'), t('النوع', 'Type'), t('المبلغ', 'Amount'), t('الحالة', 'Status'), t('موعد الاستحقاق', 'Payable from'), t('تاريخ الصرف', 'Paid on')].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, r.items.map(function (c) {
          return h('tr', null, h('td', { dir: 'ltr' }, c.ref), h('td', { dir: 'ltr' }, c.referral_ref), h('td', null, c.product || '—'),
            h('td', null, c.type === 'percentage' ? Number(c.rate) + '%' : c.type === 'fixed' ? t('مبلغ ثابت', 'Fixed') : '—'),
            h('td', null, c.amount == null ? t('قيد الإعداد', 'Being set up') : money(c.amount, c.currency)),
            h('td', null, h('span', { class: 'aff-badge ' + c.status }, CSTATUS[c.status] || c.status), c.reason ? h('div', { class: 'aff-note' }, c.reason) : null),
            h('td', null, c.expected_payable ? fmt(c.expected_payable) : '—'), h('td', null, c.paid_date ? fmt(c.paid_date) + (c.payout_ref ? ' · ' + c.payout_ref : '') : '—'));
        })))));
    }).catch(function (e) { errBox(body, e); });
  }
  function tabAccount(body) {
    var slot = h('div');
    var chans = h('fieldset', { class: 'aff-f aff-chips' }, h('legend', null, t('قنوات التسويق', 'Marketing channels')), Object.keys(CH).map(function (x) { return h('label', null, h('input', { type: 'checkbox', name: 'channels', value: x, checked: ME.channels.indexOf(x) >= 0 }), ' ' + CH[x]); }));
    var form = h('form', { class: 'aff-form' },
      h('p', null, t('البريد: ', 'Email: '), h('strong', { dir: 'ltr' }, ME.email), ' · ', t('نوع الحساب: ', 'Account type: '), TYPES[ME.account_type]),
      input('phone', t('رقم الجوال', 'Mobile number'), { type: 'tel', value: ME.phone, dir: 'ltr' }),
      input('website', t('الموقع الإلكتروني', 'Website'), { type: 'url', value: ME.website || '', dir: 'ltr' }),
      input('social_profiles', t('روابط حساباتك', 'Profile links'), { tag: 'textarea', rows: 2, dir: 'ltr', value: (ME.social_profiles || []).join('\n') }),
      chans,
      h('div', { class: 'aff-f' }, h('label', { for: 'a-lang' }, t('لغة الرسائل واللوحة', 'Language of emails and dashboard')), h('select', { id: 'a-lang', name: 'lang', value: ME.lang }, h('option', { value: 'ar' }, 'العربية'), h('option', { value: 'en' }, 'English'))),
      slot, h('button', { class: 'btn btn-primary', type: 'submit' }, t('حفظ', 'Save')));
    form.querySelector('#a-lang').value = ME.lang;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(form);
      api('PATCH', '/profile', { phone: fd.get('phone'), website: fd.get('website'), social_profiles: String(fd.get('social_profiles') || '').split(/\s+/).filter(Boolean), channels: fd.getAll('channels'), lang: fd.get('lang') })
        .then(function (me) { ME = me; clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('حُفظت التغييرات.', 'Saved.'))); }).catch(function (e) { errBox(slot, e); });
    });
    var slot2 = h('div');
    var pw = h('form', { class: 'aff-form' }, h('h2', null, t('تغيير كلمة المرور', 'Change password')),
      input('current', t('كلمة المرور الحالية', 'Current password'), { type: 'password', autocomplete: 'current-password' }),
      input('password', t('كلمة المرور الجديدة', 'New password'), { type: 'password', autocomplete: 'new-password', minlength: 10 }), slot2,
      h('button', { class: 'btn btn-ghost', type: 'submit' }, t('تغيير', 'Change')));
    pw.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(pw);
      api('POST', '/password', { current: fd.get('current'), password: fd.get('password') }).then(function () { pw.reset(); clear(slot2).appendChild(h('div', { class: 'aff-msg' }, t('تم تغيير كلمة المرور.', 'Password changed.'))); }).catch(function (e) { errBox(slot2, e); });
    });
    body.appendChild(h('div', { class: 'aff-card' }, form)); body.appendChild(h('div', { class: 'aff-card' }, pw));
    body.appendChild(h('p', { class: 'aff-note' }, t('بيانات صرف المستحقات تُطلب لاحقا عند وجود عمولة مستحقة الصرف.', 'Payout details are requested later, once a commission is due for payout.')));
  }

  ({ register: viewRegister, login: viewLogin, forgot: viewForgot, reset: viewReset, verify: viewVerify, dashboard: viewDashboard })[VIEW]();
})();
