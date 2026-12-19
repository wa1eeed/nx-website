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
    attrs = Object.assign({}, attrs || {}); var icon = attrs.icon; delete attrs.icon;
    var el = attrs.tag === 'textarea' ? h('textarea', Object.assign({ name: k, id: 'a-' + k }, attrs, { tag: null })) : h('input', Object.assign({ name: k, id: 'a-' + k, type: 'text' }, attrs));
    var body = icon && typeof IC !== 'undefined' && IC[icon] ? h('div', { class: 'lpx-in' }, svgIcon(IC[icon], 'lpx-in-ic'), el) : el;
    return h('div', { class: 'aff-f', 'data-k': k }, h('label', { for: 'a-' + k }, label), body, help ? h('small', null, help) : null, h('small', { class: 'aff-err', role: 'alert' }));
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
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M4 20a8 8 0 0 1 16 0', building: 'M4 20V5l8-2v17|M12 8h8v12|M7 8h2|M7 12h2|M7 16h2|M15 12h2|M15 16h2', bank: 'M3 9l9-5 9 5|M5 10v7|M9.5 10v7|M14.5 10v7|M19 10v7|M3 20h18',
    lock: 'M6 11V8a6 6 0 0 1 12 0v3|M5 11h14v10H5z|M12 15v2.5', eyeOff: 'M3 3l18 18|M10.6 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.9A16.5 16.5 0 0 0 2 12s3.6 7 10 7c1.5 0 2.9-.4 4.1-1|M9.9 9.9a3 3 0 0 0 4.2 4.2',
    shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z|M9 12l2 2 4-4', wallet: 'M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2|M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z|M16.5 14h.01',
    send: 'M21 3L10 14|M21 3l-7 18-4-7-7-4z', users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M2.5 20a6.5 6.5 0 0 1 13 0' };
  function busy(btn, on) { if (!btn) return; btn.disabled = !!on; btn.classList.toggle('is-busy', !!on); if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy'); }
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
        h('ol', { class: 'lpx-auth-sim' }, [
          [IC.link, t('زيارة عبر رابطك', 'Visit through your link'), t('تُسجَّل النقرة', 'Click recorded')],
          [IC.users, t('العميل يطلب الخدمة', 'Client requests the service'), t('إحالة مقفلة لك', 'Referral locked to you')],
          [IC.coin, t('دفع مؤكد', 'Confirmed payment'), t('عمولة معتمدة', 'Commission approved')],
          [IC.wallet, t('محفظتك', 'Your wallet'), t('جاهزة لطلب السحب', 'Ready to withdraw')]
        ].map(function (x, i) { return h('li', { class: 's' + i }, h('span', { class: 'lpx-auth-sim-ic' }, svgIcon(x[0])), h('span', { class: 'lpx-auth-sim-tx' }, h('b', null, x[1]), h('small', null, x[2])), svgIcon(IC.check, 'lpx-auth-sim-ok')); })),
        h('p', { class: 'lpx-auth-card-note' }, t('مثال توضيحي لرحلة الإحالة حتى المحفظة', 'Illustration: referral journey to your wallet'))));
    var main = h('main', { class: 'lpx-auth-main', id: 'main' },
      h('div', { class: 'lpx-auth-top' }, h('a', { href: EN ? '/affiliate/en/' : '/affiliate/', class: 'lpx-auth-logo lpx-auth-logo-m', 'aria-label': 'NX Solutions' }, h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions', width: 92, height: 50 })),
        h('a', { class: 'lpx-auth-lang', href: other }, EN ? 'العربية' : 'English')));
    var panel = h('div', { class: 'lpx-auth-panel' }); main.appendChild(panel);
    panel.appendChild(h('div', { class: 'lpx-auth-strip', 'aria-hidden': 'true' },
      h('span', null, svgIcon(IC.link), t('رابط لكل عرض', 'Link per offer')),
      h('span', null, svgIcon(IC.coin), t('عمولة على المحصّل', 'Commission on collected')),
      h('span', null, svgIcon(IC.wallet), t('محفظة وسحب', 'Wallet & withdrawal'))));
    root.appendChild(h('div', { class: 'lpx-auth-grid' + (kind === 'register' ? ' is-register' : '') }, side, main));
    return panel;
  }
  function authHead(panel, title, sub) { panel.appendChild(h('h1', { class: 'lpx-auth-h' }, title)); if (sub) panel.appendChild(h('p', { class: 'lpx-auth-sub' }, sub)); }
  function pwField(k, label, auto, help) {
    var f = input(k, label, { type: 'password', autocomplete: auto, required: true, minlength: 10, icon: 'lock' }, help);
    var inp = f.querySelector('input');
    var eye = h('button', { type: 'button', class: 'lpx-pw-eye', 'aria-label': t('إظهار كلمة المرور', 'Show password'), 'aria-pressed': 'false' }, svgIcon(IC.eye));
    eye.addEventListener('click', function () {
      var on = inp.type === 'password'; inp.type = on ? 'text' : 'password';
      eye.setAttribute('aria-pressed', on ? 'true' : 'false');
      eye.setAttribute('aria-label', on ? t('إخفاء كلمة المرور', 'Hide password') : t('إظهار كلمة المرور', 'Show password'));
      clear(eye).appendChild(svgIcon(on ? IC.eyeOff : IC.eye)); inp.focus();
    });
    var wrapI = f.querySelector('.lpx-in'); wrapI.classList.add('lpx-pw'); wrapI.appendChild(eye);
    var caps = h('small', { class: 'lpx-caps', hidden: true }, t('تنبيه: مفتاح الأحرف الكبيرة مفعّل', 'Caps Lock is on'));
    f.insertBefore(caps, f.querySelector('.aff-err'));
    ['keydown', 'keyup'].forEach(function (ev) { inp.addEventListener(ev, function (e) { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); }); });
    inp.addEventListener('blur', function () { caps.hidden = true; });
    return f;
  }
  // shared strength meter (register + reset)
  function pwMeter(f) {
    var meter = h('div', { class: 'lpx-pw-meter s0', 'aria-live': 'polite' }, h('div', { class: 'lpx-pw-track' }, h('i'), h('i'), h('i'), h('i')), h('span'));
    f.insertBefore(meter, f.querySelector('small'));
    var LV = [t('ضعيفة', 'Weak'), t('مقبولة', 'Fair'), t('جيدة', 'Good'), t('قوية', 'Strong'), t('قوية جدًا', 'Very strong')];
    f.querySelector('input').addEventListener('input', function (e) { var v = e.target.value; var s = v ? strength(v) : 0; meter.className = 'lpx-pw-meter s' + (v ? s : 0) + (v ? ' on' : ''); meter.querySelector('span').textContent = v ? LV[s] : ''; });
    return meter;
  }
  // valid state on blur for the fields we can judge locally; aria-invalid mirrors .bad
  function wireValid(form) {
    var rules = { email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); },
      full_name: function (v) { return v.trim().length >= 3; },
      password: function (v) { return v.length >= 10; } };
    form.addEventListener('focusout', function (e) {
      var inp = e.target, w = inp.closest && inp.closest('.aff-f'); if (!w || !rules[inp.name]) return;
      var ok = !!inp.value && rules[inp.name](inp.value);
      w.classList.toggle('ok', ok); inp.setAttribute('aria-invalid', w.classList.contains('bad') ? 'true' : 'false');
    });
    form.addEventListener('input', function (e) { var w = e.target.closest && e.target.closest('.aff-f'); if (w) w.classList.remove('ok'); });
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
    pwMeter(pw);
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
      input('full_name', t('الاسم الكامل', 'Full name'), { autocomplete: 'name', required: true, value: draft.full_name, icon: 'user' }),
      phoneField,
      input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'email', required: true, dir: 'ltr', placeholder: 'name@example.com', value: draft.email, icon: 'mail' }, t('نرسل إليه رابط التأكيد، ومنه تفتح لوحتك.', 'We send the confirmation link here; it opens your dashboard.')),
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
    panel.appendChild(form); wireValid(form);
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
    var unmark = function (ev) { var w = ev.target.closest && ev.target.closest('.aff-f'); if (w && w.classList.contains('bad')) { w.classList.remove('bad'); ev.target.removeAttribute('aria-invalid'); var e = w.querySelector('.aff-err'); if (e) e.textContent = ''; } };
    form.addEventListener('input', unmark); form.addEventListener('change', unmark);
    function setErr(k, msg) { var w = form.querySelector('[data-k="' + k + '"]'); if (!w) return; w.classList.add('bad'); w.classList.remove('ok'); var inp = w.querySelector('input,select,textarea'); if (inp) inp.setAttribute('aria-invalid', 'true'); var e = w.querySelector('.aff-err'); if (e) e.textContent = msg; }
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
        toast(t('استلمنا طلبك، أكّد بريدك للانطلاق', 'Application received, confirm your email to go live')); onboarding(panel, b.email, opt.approval_mode === 'auto');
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
    var submit = h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('دخول', 'Sign in'), svgIcon(IC.arrow, 'lpx-ai lp-ic-arrow'));
    var form = h('form', { class: 'aff-form', novalidate: true },
      input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'username', required: true, dir: 'ltr', placeholder: 'name@example.com', icon: 'mail' }),
      pwField('password', t('كلمة المرور', 'Password'), 'current-password'), slot, submit,
      h('p', { class: 'lpx-auth-trust' }, svgIcon(IC.shield), t('جلسة آمنة ومحاولات دخول محمية من الإساءة', 'Secure session, sign-in attempts protected against abuse')),
      h('p', { class: 'aff-alt lpx-auth-alt' }, h('a', { href: '/affiliate/forgot' + q }, t('نسيت كلمة المرور؟', 'Forgot your password?')), ' · ', h('a', { href: '/affiliate/register' + q }, t('قدّم على البرنامج', 'Apply to the program'))));
    wireValid(form);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(form); clear(slot); busy(submit, true);
      api('POST', '/login', { email: fd.get('email'), password: fd.get('password') }).then(function (r) { toast(t('أهلًا بعودتك', 'Welcome back')); location.href = '/affiliate/dashboard' + (r.lang === 'en' ? '?lang=en' : ''); })
        .catch(function (e) { busy(submit, false);
          if (e.code === 'email_unverified') {
            e.message = t('أكّد بريدك الإلكتروني أولًا من الرابط المرسل إليك.', 'Confirm your email first using the link we sent you.');
            errBox(slot, e);
            var rs = h('button', { type: 'button', class: 'btn btn-ghost' }, t('أرسل رابط التأكيد مجددًا', 'Send the confirmation link again'));
            rs.addEventListener('click', function () { rs.disabled = true; api('POST', '/resend', { email: fd.get('email'), lang: L }).then(function () { rs.textContent = t('أُرسل ✓', 'Sent ✓'); toast(t('أرسلنا رابط التأكيد مجددًا', 'Confirmation link sent again')); }).catch(function (e2) { rs.disabled = false; errBox(slot, e2); }); });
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
    var submit = h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('أرسل رابط الاستعادة', 'Send reset link'), svgIcon(IC.send, 'lpx-ai'));
    var form = h('form', { class: 'aff-form', novalidate: true }, input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'email', required: true, dir: 'ltr', placeholder: 'name@example.com', icon: 'mail' }), slot, submit,
      h('p', { class: 'aff-alt lpx-auth-alt' }, h('a', { href: '/affiliate/login' + q }, t('العودة لتسجيل الدخول', 'Back to sign in'))));
    wireValid(form);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); busy(submit, true);
      api('POST', '/forgot', { email: new FormData(form).get('email'), lang: L }).then(function () { busy(submit, false); toast(t('إذا كان البريد مسجلًا ستصلك رسالة خلال دقائق', 'If registered, a message arrives in a few minutes')); clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('إذا كان البريد مسجلًا لدينا ستصلك رسالة خلال دقائق.', 'If this email is registered, a message will arrive in a few minutes.'))); }).catch(function (e) { busy(submit, false); errBox(slot, e); });
    });
    p.appendChild(form);
  }
  function viewReset() {
    var p = authPage('login'); authHead(p, t('اختر كلمة مرور جديدة', 'Choose a new password'), null);
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var pw = pwField('password', t('كلمة المرور الجديدة', 'New password'), 'new-password', t('عشرة أحرف على الأقل، ويُفضّل مزج الحروف والأرقام والرموز', 'At least 10 characters; mix letters, numbers and symbols'));
    pwMeter(pw);
    var submit = h('button', { class: 'btn btn-primary lpx-wide', type: 'submit' }, t('حفظ كلمة المرور', 'Save password'));
    var form = h('form', { class: 'aff-form', novalidate: true }, pw, slot, submit);
    wireValid(form);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); busy(submit, true);
      api('POST', '/reset', { token: root.getAttribute('data-token'), password: new FormData(form).get('password') }).then(function () {
        busy(submit, false); toast(t('تم تغيير كلمة المرور', 'Password changed'));
        clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('تم تغيير كلمة المرور. ', 'Your password was changed. '), h('a', { href: '/affiliate/login' + q }, t('سجّل الدخول', 'Sign in'))));
      }).catch(function (e) { busy(submit, false); errBox(slot, e); });
    });
    p.appendChild(form);
  }
  function viewVerify() {
    var p = authPage('login'); authHead(p, t('رابط التأكيد غير صالح أو منتهي', 'This confirmation link is invalid or has expired'), t('ربما استُخدم من قبل. إن كان بريدك مؤكدًا فسجّل الدخول، أو اطلب رابطًا جديدًا.', 'It may have been used already. If your email is confirmed, sign in; otherwise request a new link.'));
    var slot = h('div', { class: 'lpx-wiz-slot' });
    var submit = h('button', { class: 'btn btn-primary', type: 'submit' }, t('أرسل رابطًا جديدًا', 'Send a new link'));
    var form = h('form', { class: 'aff-form', novalidate: true }, input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'email', required: true, dir: 'ltr', placeholder: 'name@example.com', icon: 'mail' }), slot,
      h('div', { class: 'lp-ctas' }, submit, h('a', { class: 'btn btn-ghost', href: '/affiliate/login' + q }, t('تسجيل الدخول', 'Sign in'))));
    wireValid(form);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); busy(submit, true);
      api('POST', '/resend', { email: new FormData(form).get('email'), lang: L }).then(function () { busy(submit, false); toast(t('إذا كان الطلب بانتظار التأكيد فسيصلك رابط جديد', 'If waiting for confirmation, a new link is on its way')); clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('إذا كان الطلب بانتظار التأكيد فسيصلك رابط جديد خلال دقائق.', 'If the application is waiting for confirmation, a new link will arrive in a few minutes.'))); }).catch(function (e) { busy(submit, false); errBox(slot, e); });
    });
    p.appendChild(form);
  }

  // ---------------- dashboard: hub-style shell (sidebar, KPI cards, wallet) ----------------
  // Design language mirrors the admin hub (navy sidebar, brand blues, KPI cards, badges)
  // with vanilla adaptations of shadcn/Radix patterns, Tabler icons, Tremor KPI cards,
  // Recharts-style SVG charts, Sonner toasts, a cmdk-style palette and a Vaul-like bottom bar.
  var ME = null;
  Object.assign(IC, {
    home: 'M4 4h6v6H4z|M14 4h6v6h-6z|M4 14h6v6H4z|M14 14h6v6h-6z',
    gift: 'M4 10h16v4H4z|M6 14v7h12v-7|M12 10v11|M12 10a3 3 0 1 1 3-3c0 2-3 3-3 3z|M12 10a3 3 0 1 0-3-3c0 2 3 3 3 3z',
    users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M2.5 20a6.5 6.5 0 0 1 13 0|M16 4.5a3.5 3.5 0 0 1 0 6.6|M17.5 14.2A6.5 6.5 0 0 1 21.5 20',
    wallet: 'M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2|M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z|M16.5 14h.01',
    copy: 'M9 9h10v11H9z|M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
    share: 'M12 15V4|M7.5 8.5L12 4l4.5 4.5|M5 13v7h14v-7',
    search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12z|M20 20l-3.8-3.8',
    menu: 'M4 6h16|M4 12h16|M4 18h16', x: 'M6 6l12 12|M18 6L6 18',
    logout: 'M14 4H6v16h8|M10 12h11|M17 8l4 4-4 4',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 7v5l3 2',
    alert: 'M12 4L2.5 20h19z|M12 10v4|M12 17.5h.01',
    target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z|M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
    click: 'M9 9l10 3-4.5 1.5L13 18z|M5 3v3|M3 7h3|M7.5 4.5L6 3',
    trend: 'M4 17l6-6 4 4 6-7|M15 8h5v5',
    shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z|M9 12l2 2 4-4',
    send: 'M21 3L10 14|M21 3l-7 18-4-7-7-4z',
    coins: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z|M15 9a6 6 0 1 1-6 6|M9 6v6|M7 8h4',
    pause: 'M9 5v14|M15 5v14', play: 'M7 4l13 8-13 8z'
  });
  var WSTATUS = { pending: t('بانتظار المراجعة', 'Pending review'), requested: t('بانتظار المراجعة', 'Pending review'),
    approved: t('معتمد، بانتظار التحويل', 'Approved, awaiting transfer'), processing: t('قيد التحويل', 'Processing'),
    paid: t('تم التحويل', 'Paid'), rejected: t('مرفوض', 'Rejected'), cancelled: t('ملغي', 'Cancelled'), canceled: t('ملغي', 'Cancelled') };
  Object.assign(CSTATUS, { rejected: t('مرفوضة', 'Rejected'), on_hold: t('موقوفة مؤقتًا', 'On hold'), held: t('موقوفة مؤقتًا', 'On hold'),
    withdrawal_requested: t('ضمن طلب سحب', 'In a withdrawal request'), requested: t('ضمن طلب سحب', 'In a withdrawal request') });
  var n = function (v) { var x = parseFloat(v); return isNaN(x) ? 0 : x; };
  var numFmt = function (v) { return n(v).toLocaleString(EN ? 'en-GB' : 'ar-SA-u-nu-latn'); };
  var firstOf = function (o, keys) { if (!o) return undefined; for (var i = 0; i < keys.length; i++) if (o[keys[i]] != null) return o[keys[i]]; return undefined; };

  // Sonner-style stacked toasts (bottom corner, auto-dismiss, close button).
  function toast(msg, kind) {
    var box = document.querySelector('.aff-toasts');
    if (!box) { box = h('div', { class: 'aff-toasts', 'aria-live': 'polite' }); document.body.appendChild(box); }
    var el = h('div', { class: 'aff-toast ' + (kind || 'ok'), role: kind === 'bad' ? 'alert' : 'status' },
      svgIcon(kind === 'bad' ? IC.alert : IC.check, 'lpx-ai aff-toast-ic'), h('span', null, msg),
      h('button', { type: 'button', class: 'aff-toast-x', 'aria-label': t('إغلاق', 'Close'), onclick: function () { el.remove(); } }, svgIcon(IC.x, 'lpx-ai')));
    box.appendChild(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 300); }, kind === 'bad' ? 7000 : 3600);
  }
  function copy(text, btn) {
    var done = function () { toast(t('نُسخ إلى الحافظة', 'Copied to clipboard')); if (btn && btn.dataset && btn.dataset.swap) { var o = btn.textContent; btn.textContent = t('نُسخ ✓', 'Copied ✓'); setTimeout(function () { btn.textContent = o; }, 1500); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { prompt('', text); });
    else prompt('', text);
  }
  function shareLink(title, url) {
    if (navigator.share) { navigator.share({ title: title, url: url }).catch(function () {}); return; }
    copy(url);
  }
  function copyBtn(text, label, primary) {
    var b = h('button', { class: 'btn ' + (primary ? 'btn-primary' : 'btn-ghost') + ' aff-sm', type: 'button' }, svgIcon(IC.copy, 'lpx-ai aff-ic'), label || t('نسخ', 'Copy'));
    b.addEventListener('click', function () { copy(text, b); });
    return b;
  }
  function shareBtn(title, url, label) {
    var b = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, svgIcon(IC.share, 'lpx-ai aff-ic'), label || t('مشاركة', 'Share'));
    b.addEventListener('click', function () { shareLink(title, url); });
    return b;
  }
  function linkRow(url, title) {
    return h('div', { class: 'aff-linkrow' },
      h('input', { class: 'aff-link', readonly: true, value: url, dir: 'ltr', 'aria-label': t('رابطك الخاص', 'Your link'), onfocus: function (e) { e.target.select(); } }),
      copyBtn(url, t('نسخ الرابط', 'Copy link'), true), shareBtn(title || 'NX', url));
  }
  function badge(status, label) { return h('span', { class: 'aff-badge ' + status }, label || CSTATUS[status] || STATUS[status] || WSTATUS[status] || status); }
  function emptyState(ic, title, sub, action) {
    return h('div', { class: 'aff-empty' }, h('span', { class: 'aff-empty-ic' }, svgIcon(ic || IC.chart, 'lpx-ai')),
      h('b', null, title), sub ? h('p', null, sub) : null, action || null);
  }
  function skeleton(rows) {
    var s = h('div', { class: 'aff-skel', 'aria-hidden': 'true' });
    for (var i = 0; i < (rows || 3); i++) s.appendChild(h('i'));
    return s;
  }
  // Radix-dialog-style confirm (native <dialog>, bottom sheet on phones via CSS).
  function confirmDlg(title, body, okLabel, danger) {
    return new Promise(function (resolve) {
      if (!window.HTMLDialogElement) { resolve(window.confirm(title)); return; }
      var dlg = h('dialog', { class: 'aff-dlg' },
        h('div', { class: 'aff-dlg-head' }, h('h2', null, title),
          h('button', { type: 'button', class: 'aff-dlg-x', 'aria-label': t('إغلاق', 'Close'), onclick: function () { dlg.close(); } }, svgIcon(IC.x, 'lpx-ai'))),
        h('div', { class: 'aff-dlg-body' }, body),
        h('div', { class: 'aff-dlg-foot' },
          h('button', { type: 'button', class: 'btn btn-ghost', onclick: function () { dlg.close(); } }, t('إلغاء', 'Cancel')),
          h('button', { type: 'button', class: 'btn ' + (danger ? 'aff-btn-danger' : 'btn-primary'), onclick: function () { dlg.dataset.ok = '1'; dlg.close(); } }, okLabel || t('تأكيد', 'Confirm'))));
      dlg.addEventListener('close', function () { var ok = dlg.dataset.ok === '1'; dlg.remove(); resolve(ok); });
      document.body.appendChild(dlg); dlg.showModal();
    });
  }
  // phones show table rows as cards: repeat each column header beside its value
  function labelCells(rootEl) {
    Array.prototype.forEach.call((rootEl || document).querySelectorAll('table.aff-table'), function (tb) {
      var heads = Array.prototype.map.call(tb.querySelectorAll('thead th'), function (th) { return th.textContent; });
      Array.prototype.forEach.call(tb.querySelectorAll('tbody tr'), function (tr) { Array.prototype.forEach.call(tr.children, function (td, i) { if (heads[i]) td.setAttribute('data-label', heads[i]); }); });
    });
  }
  new MutationObserver(function () { labelCells(); }).observe(document.documentElement, { childList: true, subtree: true });
  // Saudi riyal: the official SAMA symbol drawn as SVG, placed after the amount.
  const RIYAL_D = 'M0,0M750,1119 C730,1163,716,1211,711,1262 C711,1262,1136,1172,1136,1172 C1156,1127,1169,1079,1174,1028 C1174,1028,750,1119,750,1119Z M1136,901 C1136,901,1136,901,1136,901 C1156,857,1169,809,1174,758 C1174,758,843,828,843,828 C843,828,843,693,843,693 C843,693,1136,631,1136,631 C1156,587,1169,538,1174,488 C1174,488,843,558,843,558 C843,558,843,72,843,72 C793,100,748,138,711,183 C711,183,711,586,711,586 C711,586,579,614,579,614 C579,614,579,6,579,6 C528,34,483,72,447,117 C447,117,447,642,447,642 C447,642,151,705,151,705 C131,750,117,798,112,849 C112,849,447,777,447,777 C447,777,447,948,447,948 C447,948,88,1024,88,1024 C68,1068,55,1117,50,1167 C50,1167,425,1088,425,1088 C456,1081,482,1063,499,1038 C499,1038,568,936,568,936 C568,936,568,936,568,936 C575,926,579,913,579,899 C579,899,579,749,579,749 C579,749,711,721,711,721 C711,721,711,992,711,992 C711,992,1136,901,1136,901Z ';
  function money(v, c) {
    const cur = String(c || 'SAR').toUpperCase(); const neg = n(v) < 0;
    const [i, d] = String(Math.abs(n(v)).toFixed(2)).split('.');
    const txt = (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d && !/^0+$/.test(d) ? '.' + d.replace(/0+$/, '') : '');
    const wrap = h('span', { class: 'aff-money' }, h('bdi', null, txt));
    if (cur !== 'SAR') { wrap.appendChild(document.createTextNode(' ' + cur)); return wrap; }
    const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '40 0 1150 1270'); svg.setAttribute('class', 'aff-sar');
    svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('ريال سعودي', 'Saudi riyal')); const path = document.createElementNS(ns, 'path'); path.setAttribute('d', RIYAL_D); path.setAttribute('fill', 'currentColor'); svg.appendChild(path);
    wrap.appendChild(svg); return wrap;
  }
  // Balances arrive in several shapes across endpoints; normalise defensively.
  function normBalances(x) {
    if (!x) return [];
    if (Array.isArray(x)) return x.filter(Boolean);
    if (Array.isArray(x.balances)) return x.balances;
    if (x.currency || x.pending != null || x.payable != null || x.paid != null || x.available != null) return [x];
    return Object.keys(x).filter(function (k) { return x[k] && typeof x[k] === 'object'; })
      .map(function (k) { var o = Object.assign({}, x[k]); if (!o.currency && /^[A-Z]{3}$/.test(k)) o.currency = k; return o; });
  }
  function pickBalance(list) {
    list = normBalances(list);
    return list.filter(function (b) { return String(b.currency || 'SAR').toUpperCase() === 'SAR'; })[0] || list[0] ||
      { currency: 'SAR', pending: 0, approved: 0, payable: 0, paid: 0, reversed: 0 };
  }
  function stateAmounts(b) {
    b = b || {};
    return {
      pending: n(b.pending) + n(b.under_review),
      approved: n(b.approved),
      payable: n(firstOf(b, ['payable', 'available', 'available_balance', 'balance', 'withdrawable'])),
      paid: n(b.paid),
      rejected: n(b.rejected) + n(b.reversed)
    };
  }
  function totalEarnings(wallet, b) {
    var e = wallet && wallet.earnings;
    var v = typeof e === 'number' || typeof e === 'string' ? n(e)
      : e ? n(firstOf(e, ['total', 'total_earnings', 'lifetime', 'earned', 'all'])) : 0;
    if (!v && e && typeof e === 'object') v = n(e.pending) + n(e.approved) + n(e.payable) + n(e.paid);
    if (!v) { var s = stateAmounts(b); v = s.pending + s.approved + s.payable + s.paid; }
    return v;
  }
  // Tremor-style KPI card: icon chip, headline value, breakdown rows, optional link.
  function kpi(o) {
    var el = h(o.href ? 'a' : 'div', { class: 'aff-kpi' + (o.tone ? ' tone-' + o.tone : ''), href: o.href || null },
      h('div', { class: 'aff-kpi-top' }, h('span', { class: 'aff-kpi-ic' }, svgIcon(o.ic || IC.chart, 'lpx-ai')),
        h('span', { class: 'aff-kpi-t' }, o.title), o.pill || null),
      h('div', { class: 'aff-kpi-v' }, o.value),
      o.foot ? h('div', { class: 'aff-kpi-foot' }, o.foot) : null,
      o.rows && o.rows.length ? h('div', { class: 'aff-kpi-rows' }, o.rows.filter(Boolean).map(function (r) {
        return h('div', { class: 'aff-kpi-r' + (r[2] ? ' ' + r[2] : '') }, h('span', null, r[0]), h('b', null, r[1]));
      })) : null);
    return el;
  }
  function sectionCard(title, sub, actions, body) {
    var sid = actions && actions.id; if (sid) actions = null;
    return h('section', { class: 'aff-panel', id: sid || null },
      h('div', { class: 'aff-panel-head' }, h('div', null, h('h2', null, title), sub ? h('p', null, sub) : null),
        actions ? h('div', { class: 'aff-row aff-panel-acts' }, actions) : null),
      h('div', { class: 'aff-panel-body' }, body));
  }
  function svgEl(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  // Recharts-style funnel: clicks -> visitors -> leads -> in progress -> successful.
  function funnelChart(steps) {
    var max = Math.max(1, Math.max.apply(null, steps.map(function (s) { return n(s[1]); })));
    return h('div', { class: 'aff-funnel' }, steps.map(function (s, i) {
      var pct = Math.max(n(s[1]) ? 4 : 0, Math.round(n(s[1]) / max * 100));
      var conv = i && n(steps[i - 1][1]) ? Math.round(n(s[1]) / n(steps[i - 1][1]) * 100) + '%' : null;
      return h('div', { class: 'aff-funnel-r' },
        h('span', { class: 'aff-funnel-l' }, s[0]),
        h('span', { class: 'aff-funnel-track' }, h('i', { class: 'f' + i, style: 'width:' + pct + '%' })),
        h('b', { class: 'aff-funnel-v' }, numFmt(s[1])),
        h('span', { class: 'aff-funnel-c' }, conv || ''));
    }));
  }
  // Commission states donut (SVG stroke segments) + legend.
  function donutChart(parts, centerLabel, centerValue, currency) {
    var total = parts.reduce(function (a, p) { return a + Math.max(0, n(p[1])); }, 0);
    var R = 52, C = 2 * Math.PI * R, off = 0;
    var svg = svgEl('svg', { viewBox: '0 0 140 140', class: 'aff-donut', role: 'img', 'aria-label': centerLabel });
    svg.appendChild(svgEl('circle', { cx: 70, cy: 70, r: R, class: 'aff-donut-bg' }));
    if (!total) svg.appendChild(svgEl('circle', { cx: 70, cy: 70, r: R, class: 'aff-donut-seg s-empty', 'stroke-dasharray': C + ' ' + C }));
    parts.forEach(function (p, i) {
      var v = Math.max(0, n(p[1])); if (!v || !total) return;
      var len = v / total * C;
      var seg = svgEl('circle', { cx: 70, cy: 70, r: R, class: 'aff-donut-seg s' + i,
        'stroke-dasharray': Math.max(0, len - 2) + ' ' + (C - len + 2), 'stroke-dashoffset': -off });
      seg.appendChild(svgEl('title', {}, p[0] + ': ' + v));
      svg.appendChild(seg); off += len;
    });
    var wrap = h('div', { class: 'aff-donut-wrap' },
      h('div', { class: 'aff-donut-box' }, svg,
        h('div', { class: 'aff-donut-center' }, h('small', null, centerLabel), h('b', null, centerValue))),
      h('ul', { class: 'aff-legend' }, parts.map(function (p, i) {
        return h('li', null, h('i', { class: 'dot s' + i }), h('span', null, p[0]), h('b', null, money(p[1], currency)));
      })));
    return wrap;
  }
  // Area chart when a daily series exists (defensive: several field names).
  function areaChart(series) {
    var pts = series.map(function (d) {
      return { day: String(firstOf(d, ['day', 'date', 'd']) || ''), v: n(firstOf(d, ['clicks', 'visits', 'value', 'n'])) };
    }).filter(function (p) { return p.day; });
    if (pts.length < 2) return null;
    var W = 560, H = 150, pad = 14, max = Math.max(1, Math.max.apply(null, pts.map(function (p) { return p.v; })));
    var X = function (i) { return EN ? pad + i * (W - 2 * pad) / (pts.length - 1) : W - pad - i * (W - 2 * pad) / (pts.length - 1); };
    var Y = function (v) { return H - 22 - (H - 44) * v / max; };
    var line = pts.map(function (p, i) { return X(i).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(' ');
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'aff-chart', role: 'img', 'aria-label': t('النقرات اليومية', 'Daily clicks') });
    [0, .5, 1].forEach(function (f) { svg.appendChild(svgEl('line', { x1: 0, x2: W, y1: Y(max * f), y2: Y(max * f), class: 'grid-l' })); });
    svg.appendChild(svgEl('polygon', { points: X(0) + ',' + (H - 22) + ' ' + line + ' ' + X(pts.length - 1) + ',' + (H - 22), class: 'aff-area' }));
    svg.appendChild(svgEl('polyline', { points: line, class: 'aff-line' }));
    pts.forEach(function (p, i) {
      var c = svgEl('circle', { cx: X(i), cy: Y(p.v), r: 3.5, class: 'aff-dot' });
      c.appendChild(svgEl('title', {}, p.day + ': ' + numFmt(p.v)));
      svg.appendChild(c);
      if (i % Math.ceil(pts.length / 7) === 0 || i === pts.length - 1)
        svg.appendChild(svgEl('text', { x: X(i), y: H - 6, class: 'ax' }, p.day.slice(8) + '/' + p.day.slice(5, 7)));
    });
    svg.appendChild(svgEl('text', { x: EN ? pad : W - pad, y: 12, class: 'ax', 'text-anchor': EN ? 'start' : 'end' }, numFmt(max)));
    return svg;
  }

  var NAV = [
    [t('الرئيسية', 'Main'), [['overview', t('نظرة عامة', 'Overview'), IC.home], ['offers', t('العروض', 'Offers'), IC.gift], ['links', t('روابطي', 'My links'), IC.link]]],
    [t('الأداء والمال', 'Performance & money'), [['referrals', t('إحالاتي', 'My referrals'), IC.users], ['wallet', t('المحفظة والسحب', 'Wallet & withdrawals'), IC.wallet]]],
    [t('الحساب', 'Account'), [['account', t('حسابي', 'Account'), IC.user]]]
  ];
  var TITLES = { overview: [t('نظرة عامة', 'Overview'), t('أداؤك وعمولاتك في لمحة', 'Your performance and commissions at a glance')],
    offers: [t('العروض المتاحة للتسويق', 'Offers to promote'), t('كل عرض برابط تتبّع خاص بك، جاهز للنسخ والمشاركة', 'Every offer with your own tracked link, ready to copy and share')],
    links: [t('روابطي', 'My links'), t('روابط الإحالة العامة والمختصرة وحالة كل رابط', 'General and short referral links, and the status of each')],
    referrals: [t('إحالاتي', 'My referrals'), t('حالة كل عميل وصل من روابطك', 'The status of every customer who came through your links')],
    wallet: [t('المحفظة والسحب', 'Wallet & withdrawals'), t('رصيدك وعمولاتك وطلبات السحب وبيانات الصرف', 'Your balance, commissions, withdrawal requests and payout details')],
    account: [t('حسابي', 'Account'), t('بياناتك وقنواتك وكلمة المرور', 'Your details, channels and password')] };
  var ALIAS = { library: 'offers', commissions: 'wallet' };


  // Account completeness (owner 6.121): one source of truth for the red
  // missing-data badges on the account tabs, the sidebar account item and
  // the overview contract banner. Security is always complete (a password
  // exists by definition); bank and contract are single completion tasks.
  function accountMissing(me) {
    me = me || {};
    var personal = [];
    if (!me.phone) personal.push(t('رقم الجوال', 'Mobile number'));
    if (!me.city) personal.push(t('المدينة', 'City'));
    if (!(me.channels || []).length) personal.push(t('قنوات التسويق', 'Marketing channels'));
    if (me.account_type && me.account_type !== 'individual' && !me.company_name)
      personal.push(t('اسم الجهة', 'Organisation name'));
    return {
      personal: personal,
      bank: me.payout_details_set ? [] : [t('البيانات البنكية', 'Bank details')],
      contract: (me.contract_signed && !me.needs_terms) ? []
        : [me.needs_terms ? t('توقيع إصدار العقد الجديد', 'Sign the new contract version')
                          : t('تفعيل وتوقيع العقد', 'Activate and sign the contract')],
      security: []
    };
  }
  function accountMissingTotal(me) {
    var m = accountMissing(me);
    return m.personal.length + m.bank.length + m.contract.length + m.security.length;
  }
  function missingBadge(count) {
    if (!count) return h('span', { class: 'aff-tab-ok', 'aria-hidden': 'true' }, svgIcon(IC.check, 'lpx-ai'));
    return h('span', { class: 'aff-tab-alert', role: 'img',
      'aria-label': t('بيانات ناقصة: ', 'Missing data: ') + count, title: t('بيانات ناقصة تحتاج إكمالها', 'Missing data to complete') },
      h('span', { 'aria-hidden': 'true' }, '!'), h('b', null, String(count)));
  }
  // Overview banner (owner 6.121): unsigned contract is the one blocker a
  // marketer must not miss; elegant navy banner straight to the contract tab.
  function contractBanner() {
    var m = accountMissing(ME);
    if (!m.contract.length) return null;
    return h('section', { class: 'aff-contract-banner', role: 'alert' },
      h('span', { class: 'aff-contract-banner-ic' }, svgIcon(IC.shield, 'lpx-ai')),
      h('div', { class: 'aff-contract-banner-t' },
        h('b', null, ME.needs_terms
          ? t('صدر إصدار جديد من عقد التسويق بالعمولة', 'A new version of the affiliate contract was published')
          : t('عقد التسويق بالعمولة بانتظار تفعيلك وتوقيعك', 'Your affiliate contract is awaiting activation and signing')),
        h('p', null, t('أكمل تفعيل وتوقيع عقدك الإلكتروني مع شركة ان اكس سوليوشنز حتى يكتمل ملفك وتستحق عمولاتك وتصرف بلا تأخير. التوقيع إلكتروني ويستغرق دقيقة واحدة.',
          'Complete activation and signing of your electronic contract with NX Solutions so your file is complete and commissions are earned and paid without delay. Signing is electronic and takes one minute.'))),
      h('a', { class: 'btn btn-primary aff-contract-banner-btn', href: '#account/contract' },
        svgIcon(IC.shield, 'lpx-ai aff-ic'), t('إكمال تفعيل وتوقيع العقد', 'Complete contract signing')));
  }

  function viewDashboard() {
    api('GET', '/me').then(function (me) {
      ME = me;
      if (me.lang && me.lang !== L && !/lang=/.test(location.search)) { location.replace('/affiliate/dashboard' + (me.lang === 'en' ? '?lang=en' : '')); return; }
      document.body.classList.add('aff-dash-on');
      var rawHash = (location.hash || '#overview').slice(1).split('?')[0];
      var offerId = rawHash.indexOf('offers/') === 0 ? decodeURIComponent(rawHash.slice(7)) : null;
      var accountTab = rawHash.indexOf('account/') === 0 ? rawHash.slice(8) : null;
      var cur = offerId ? 'offers' : accountTab ? 'account' : (ALIAS[rawHash] || rawHash);
      if (!TITLES[cur]) cur = 'overview';
      clear(root);
      var closeNav = function () { document.body.classList.remove('aff-nav-open'); };
      var nav = h('nav', { class: 'aff-snav', 'aria-label': t('القائمة الرئيسية', 'Main menu') });
      NAV.forEach(function (g) {
        nav.appendChild(h('div', { class: 'aff-snav-h' }, g[0]));
        g[1].forEach(function (x) {
          nav.appendChild(h('a', { href: '#' + x[0], class: 'aff-snav-a' + (x[0] === cur ? ' on' : ''),
            'aria-current': x[0] === cur ? 'page' : null, onclick: closeNav }, svgIcon(x[2], 'lpx-ai'), h('span', null, x[1]),
            x[0] === 'account' && accountMissingTotal(me) ? missingBadge(accountMissingTotal(me)) : null));
        });
      });
      var initials = String(me.display_name || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
      var side = h('aside', { class: 'aff-side', id: 'aff-side' },
        h('a', { class: 'aff-side-brand', href: EN ? '/affiliate/en/' : '/affiliate/' },
          h('img', { src: '/assets/images/logo.png', alt: 'NX Solutions' }), h('span', null, t('بوابة المسوّق', 'Partner portal'))),
        nav,
        me.code ? h('div', { class: 'aff-side-code' }, h('small', null, t('كود الإحالة', 'Referral code')),
          h('div', { class: 'aff-row' }, h('strong', { dir: 'ltr' }, me.code), copyBtn(me.code, t('نسخ', 'Copy')))) : null,
        h('div', { class: 'aff-side-foot' },
          h('div', { class: 'aff-user' }, h('span', { class: 'aff-avatar' }, initials),
            h('span', { class: 'aff-user-t' }, h('b', null, me.display_name), h('small', null, STATUS[me.status] || me.status))),
          h('button', { class: 'aff-logout', type: 'button', 'aria-label': t('تسجيل الخروج', 'Sign out'), title: t('تسجيل الخروج', 'Sign out'),
            onclick: function () { api('POST', '/logout').then(function () { location.href = '/affiliate/login' + q; }); } }, svgIcon(IC.logout, 'lpx-ai'))));
      var paletteBtn = h('button', { type: 'button', class: 'aff-cmdk-btn', onclick: openPalette },
        svgIcon(IC.search, 'lpx-ai'), h('span', null, t('بحث سريع', 'Quick search')), h('kbd', null, 'Ctrl K'));
      var top = h('header', { class: 'aff-topbar' },
        h('button', { type: 'button', class: 'aff-icon-btn aff-menu-btn', 'aria-label': t('فتح القائمة', 'Open menu'), 'aria-controls': 'aff-side',
          onclick: function () { document.body.classList.toggle('aff-nav-open'); } }, svgIcon(IC.menu, 'lpx-ai')),
        h('img', { src: '/assets/images/logo.png', alt: 'NX', class: 'aff-mlogo' }),
        h('div', { class: 'aff-page-head' }, h('h1', null, TITLES[cur][0]), h('p', null, TITLES[cur][1])),
        h('span', { class: 'aff-spacer' }), paletteBtn,
        h('a', { class: 'aff-lang-pill', href: location.pathname + (EN ? '' : '?lang=en') + location.hash }, EN ? 'العربية' : 'English'),
        h('span', { class: 'aff-avatar aff-avatar-top', title: me.display_name }, initials));
      var main = h('main', { class: 'aff-dmain', id: 'main' });
      var welcome = /[?&]welcome=1/.test(location.search);
      var welcomeSeen = false;
      try { welcomeSeen = localStorage.getItem('nx-aff-welcome-' + (me.code || me.id || '')) === '1'; } catch (e) {}
      if (me.status === 'pending_approval' || (welcome && me.status === 'active' && !welcomeSeen)) main.appendChild(welcomePanel(me, welcome));
      else if (me.status === 'suspended') main.appendChild(h('div', { class: 'aff-msg bad' }, t('حسابك موقوف حاليًا: لا تُنسب زيارات جديدة لروابطك، وتبقى إحالاتك السابقة ظاهرة هنا.', 'Your account is suspended: new visits through your links are not attributed; your past referrals remain visible.')));
      if (me.needs_terms) main.appendChild(h('div', { class: 'aff-msg' }, t('صدر إصدار جديد من شروط البرنامج. ', 'A new version of the program terms was published. '),
        h('a', { href: EN ? '/affiliate/en/terms/' : '/affiliate/terms/', target: '_blank' }, t('اقرأها', 'Read it')), ' ',
        h('button', { class: 'btn btn-ghost aff-sm', type: 'button', onclick: function () { api('PATCH', '/profile', { accept_terms: true }).then(function () { toast(t('سُجّلت موافقتك على الشروط', 'Your acceptance was recorded')); location.reload(); }); } }, t('أوافق', 'I accept'))));
      var body = h('div', { class: 'aff-body' });
      main.appendChild(body);
      var bottom = h('nav', { class: 'aff-bottomnav', 'aria-label': t('التنقل السريع', 'Quick navigation') },
        [['overview', t('نظرة عامة', 'Overview'), IC.home], ['offers', t('العروض', 'Offers'), IC.gift],
         ['links', t('روابطي', 'Links'), IC.link], ['wallet', t('المحفظة', 'Wallet'), IC.wallet],
         ['account', t('حسابي', 'Account'), IC.user]].map(function (x) {
          return h('a', { href: '#' + x[0], class: x[0] === cur ? 'on' : null, 'aria-current': x[0] === cur ? 'page' : null },
            svgIcon(x[2], 'lpx-ai'), h('span', null, x[1]),
            x[0] === 'account' && accountMissingTotal(me) ? missingBadge(accountMissingTotal(me)) : null);
        }));
      root.appendChild(h('div', { class: 'aff-layout' }, side,
        h('div', { class: 'aff-scrim', onclick: closeNav }),
        h('div', { class: 'aff-page' }, top, main), bottom));
      if (offerId) tabOfferDetail(body, offerId);
      else if (cur === 'account') tabAccount(body, accountTab);
      else ({ overview: tabOverview, offers: tabOffers, links: tabLinks, referrals: tabReferrals, wallet: tabWallet })[cur](body);
    }).catch(function (e) { if (e.status === 401) location.href = '/affiliate/login' + q; else { document.body.classList.add('aff-dash-on'); errBox(clear(root), e); } });
  }
  window.addEventListener('hashchange', function () { if (VIEW === 'dashboard') viewDashboard(); });
  // cmdk-style command palette: jump to any section or copy the code / general link.
  function openPalette() {
    if (document.querySelector('.aff-palette')) return;
    var items = [];
    NAV.forEach(function (g) { g[1].forEach(function (x) { items.push({ label: x[1], hint: g[0], ic: x[2], run: function () { location.hash = '#' + x[0]; } }); }); });
    if (ME && ME.code) {
      items.push({ label: t('نسخ كود الإحالة', 'Copy referral code'), hint: ME.code, ic: IC.copy, run: function () { copy(ME.code); } });
      items.push({ label: t('نسخ رابطي العام', 'Copy my general link'), hint: 'nx.sa', ic: IC.link,
        run: function () { copy(location.origin + (EN ? '/en/' : '/ar/') + '?ref=' + ME.code); } });
      items.push({ label: t('طلب سحب جديد', 'New withdrawal request'), hint: t('المحفظة', 'Wallet'), ic: IC.wallet, run: function () { location.hash = '#wallet'; } });
    }
    var list = h('div', { class: 'aff-palette-list', role: 'listbox' });
    var input = h('input', { type: 'search', placeholder: t('ابحث عن قسم أو إجراء…', 'Search sections and actions…'), 'aria-label': t('بحث سريع', 'Quick search') });
    var draw = function () {
      var qv = input.value.trim().toLowerCase(); clear(list);
      var shown = items.filter(function (x) { return !qv || (x.label + ' ' + x.hint).toLowerCase().indexOf(qv) >= 0; });
      if (!shown.length) list.appendChild(h('p', { class: 'aff-note aff-palette-none' }, t('لا نتائج مطابقة.', 'No matching results.')));
      shown.forEach(function (x) {
        list.appendChild(h('button', { type: 'button', class: 'aff-palette-item', role: 'option',
          onclick: function () { close(); x.run(); } }, svgIcon(x.ic, 'lpx-ai'), h('span', null, x.label), h('small', null, x.hint)));
      });
    };
    var overlay = h('div', { class: 'aff-palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('بحث سريع', 'Quick search') },
      h('div', { class: 'aff-palette-card' }, h('div', { class: 'aff-palette-head' }, svgIcon(IC.search, 'lpx-ai'), input,
        h('button', { type: 'button', class: 'aff-dlg-x', 'aria-label': t('إغلاق', 'Close'), onclick: function () { close(); } }, svgIcon(IC.x, 'lpx-ai'))), list));
    function close() { overlay.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) {
      if (e.key === 'Escape') close();
      if (e.key === 'Enter') { var f = list.querySelector('.aff-palette-item'); if (f) f.click(); }
    }
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    input.addEventListener('input', draw);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(overlay); draw(); input.focus();
  }
  if (!window.__affCmdk) {
    window.__affCmdk = true;
    document.addEventListener('keydown', function (e) {
      if (VIEW === 'dashboard' && (e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
    });
  }
  // onboarding panel on the dashboard (owner 6.24): where the application stands and what to do next
  function welcomePanel(me, fresh) {
    var active = me.status === 'active';
    var box = h('section', { class: 'aff-onb-card' + (active ? ' is-active' : '') });
    if (active) box.appendChild(h('button', { type: 'button', class: 'aff-onb-x', 'aria-label': t('إخفاء هذه البطاقة', 'Dismiss this card'),
      onclick: function () { try { localStorage.setItem('nx-aff-welcome-' + (me.code || me.id || ''), '1'); } catch (e) {}
        var u = new URL(location.href); u.searchParams.delete('welcome'); history.replaceState(null, '', u.pathname + u.search + u.hash); box.remove(); } }, svgIcon(IC.x, 'lpx-ai')));
    box.appendChild(h('p', { class: 'aff-onb-k' }, fresh ? t('تم تأكيد بريدك ✓', 'Email confirmed ✓') : t('حالة طلبك', 'Your application')));
    box.appendChild(h('h2', null, active ? t('حسابك مفعّل، وروابطك جاهزة', 'Your account is active and your links are ready') : t('طلبك الآن لدى فريقنا للمراجعة', 'Your application is now with our team')));
    box.appendChild(h('p', null, active
      ? t('كود الإحالة الخاص بك ', 'Your referral code is ') : t('نراجع الطلب ونرسل لك القرار بالبريد. حتى ذلك الحين استكشف العروض وجهّز جمهورك؛ روابطك تظهر هنا فور الموافقة.', 'We review it and email you the decision. Meanwhile, explore the offers and prepare your audience; your links appear here as soon as you are approved.'),
      active && me.code ? h('strong', { class: 'aff-code', dir: 'ltr' }, me.code) : null));
    box.appendChild(active ? timeline(3, null, true) : timeline(2));
    box.appendChild(h('div', { class: 'aff-onb-ctas' }, h('a', { class: 'btn btn-primary', href: '#offers' }, active ? t('انسخ رابطك الأول', 'Copy your first link') : t('استكشف العروض المتاحة', 'Explore the offers')),
      h('a', { class: 'btn btn-ghost', href: EN ? '/affiliate/en/' : '/affiliate/' }, t('كيف يعمل البرنامج', 'How the program works'))));
    return box;
  }
  function codeBanner() {
    if (!ME.code) return null;
    var url = location.origin + (EN ? '/en/' : '/ar/') + '?ref=' + encodeURIComponent(ME.code);
    var wa = 'https://wa.me/?text=' + encodeURIComponent(t('تعرّف على حلول NX: ', 'Discover NX solutions: ') + url);
    return h('section', { class: 'aff-code-banner' },
      h('div', { class: 'aff-code-banner-t' },
        h('p', { class: 'aff-code-k' }, svgIcon(IC.link, 'lpx-ai aff-ic'), t('رابطك العام المتتبَّع', 'Your tracked general link'),
          h('span', { class: 'aff-badge ' + ME.status }, STATUS[ME.status] || ME.status)),
        h('h2', null, t('كودك ', 'Your code '), h('span', { class: 'aff-code-big', dir: 'ltr' }, ME.code)),
        h('p', null, t('هذا رابطك العام لتسويق جميع صفحات موقعنا وخدماته ومنتجاته. أي زيارة تصل منه تُنسب إليك طوال مدة الإسناد، وإذا طلب عميلك أو حجز أي خدمة أو تواصل مع فريقنا عبر نماذج التواصل، حمل طلبه كود التتبع والإحالة الخاص بك تلقائيًا دون أن يكتب شيئًا.', 'This is your general link for marketing every page, service and product on our site. Visits through it are attributed to you for the attribution window, and if your customer requests or books any service or contacts our team through a form, their request carries your tracking and referral code automatically.')),
        h('div', { class: 'aff-tip' }, svgIcon(IC.target, 'lpx-ai aff-ic'),
          h('p', null, t('يُنصح دائمًا باستهداف العميل المحتمل بتزويده برابط مباشر للخدمة أو المنتج، فهذا يسهّل تحويل اهتمامه وتحقيق فرصة شرائه أو طلبه للخدمة. استخدم الروابط المخصصة لك ونصوص الاستهداف المجهزة لك في أسفل الصفحة داخل تفاصيل كل عرض.', 'Always target a prospect with a direct link to the service or product: it makes converting their interest into a purchase or service request far easier. Use your dedicated links and the ready targeting texts inside each offer below.')))),
      h('div', { class: 'aff-code-banner-a' }, linkRow(url, 'NX Solutions'),
        h('div', { class: 'aff-row' },
          h('a', { class: 'btn btn-ghost aff-sm aff-on-dark', href: wa, target: '_blank', rel: 'noopener' }, svgIcon(IC.send, 'lpx-ai aff-ic'), t('مشاركة عبر واتساب', 'Share on WhatsApp')),
          h('a', { class: 'btn btn-ghost aff-sm aff-on-dark', href: 'https://x.com/intent/post?text=' + encodeURIComponent(url), target: '_blank', rel: 'noopener' }, t('مشاركة على X', 'Share on X')),
          copyBtn(ME.code, t('نسخ الكود فقط', 'Copy code only')))));
  }

  function tabOverview(body) {
    var cb = contractBanner(); if (cb) body.appendChild(cb);
    var days = h('select', { 'aria-label': t('المدة', 'Period'), class: 'aff-select' },
      [[30, t('آخر 30 يومًا', 'Last 30 days')], [90, t('آخر 90 يومًا', 'Last 90 days')], [365, t('آخر سنة', 'Last year')]]
        .map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    days.value = '90';
    var out = h('div', null, skeleton(4));
    var load = function () {
      clear(out).appendChild(skeleton(4));
      Promise.all([api('GET', '/overview?days=' + days.value),
        api('GET', '/wallet').catch(function () { return null; })]).then(function (res) {
        var o = res[0], wallet = res[1], s = o.stats || {};
        var bal = pickBalance(wallet ? wallet.balances : s.commissions);
        var st = stateAmounts(bal);
        clear(out);
        out.appendChild(h('div', { class: 'aff-kpis' },
          kpi({ ic: IC.click, title: t('النقرات', 'Clicks'), value: numFmt(s.clicks), href: '#links',
            rows: [[t('زوار فريدون', 'Unique visitors'), numFmt(s.unique_visitors)],
              [t('ضمن مدة الإسناد الآن', 'In attribution now'), numFmt(s.active_attributions)]] }),
          kpi({ ic: IC.users, title: t('عملاء مهتمون', 'Interested leads'), value: numFmt(s.interested_leads), href: '#referrals',
            rows: [[t('قيد التنفيذ', 'In progress'), numFmt(s.referrals_in_progress)],
              [t('إحالات ناجحة', 'Successful referrals'), numFmt(s.successful_referrals), 'good']] }),
          kpi({ ic: IC.target, title: t('نسبة التحويل', 'Conversion rate'), value: n(s.conversion_rate) + '%',
            foot: t('عملاء مهتمون ÷ زوار فريدون', 'interested leads ÷ unique visitors'),
            rows: [[t('من النقرات إلى عميل مهتم', 'Click to lead'),
              s.clicks ? Math.round(n(s.interested_leads) / n(s.clicks) * 1000) / 10 + '%' : '—']] }),
          kpi({ ic: IC.wallet, title: t('المتاح للسحب', 'Available to withdraw'), value: money(st.payable, bal.currency), href: '#wallet', tone: 'glow',
            rows: [[t('إجمالي أرباحك', 'Total earnings'), money(totalEarnings(wallet, bal), bal.currency)],
              [t('مدفوعة لك', 'Paid to you'), money(st.paid, bal.currency), 'good']] })));
        var series = o.series || o.daily || s.series || s.daily;
        var chart = Array.isArray(series) ? areaChart(series) : null;
        var left = chart
          ? sectionCard(t('النقرات اليومية', 'Daily clicks'), t('حركة روابطك خلال المدة المختارة', 'Your link activity in the selected period'), null, chart)
          : sectionCard(t('قمع التحويل', 'Conversion funnel'), t('من النقرة حتى الإحالة الناجحة', 'From click to successful referral'), null,
              funnelChart([[t('النقرات', 'Clicks'), s.clicks], [t('زوار فريدون', 'Unique visitors'), s.unique_visitors],
                [t('عملاء مهتمون', 'Interested leads'), s.interested_leads], [t('قيد التنفيذ', 'In progress'), s.referrals_in_progress],
                [t('إحالات ناجحة', 'Successful referrals'), s.successful_referrals]]));
        var right = sectionCard(t('حالات العمولات', 'Commission states'), t('أين تقف أرباحك الآن', 'Where your earnings stand now'),
          h('a', { class: 'btn btn-ghost aff-sm', href: '#wallet' }, t('المحفظة', 'Wallet')),
          donutChart([[t('بانتظار الاعتماد', 'Pending'), st.pending], [t('معتمدة (فترة الانتظار)', 'Approved (holding)'), st.approved],
            [t('متاحة للسحب', 'Available'), st.payable], [t('مدفوعة', 'Paid'), st.paid], [t('مرفوضة / معكوسة', 'Rejected / reversed'), st.rejected]],
            t('إجمالي الأرباح', 'Total earnings'), money(totalEarnings(wallet, bal), bal.currency), bal.currency));
        out.appendChild(h('div', { class: 'aff-grid2' }, left, right));
        var pages = o.pages || [];
        if (pages.length) {
          var maxC = Math.max(1, Math.max.apply(null, pages.map(function (p) { return n(p.clicks); })));
          out.appendChild(sectionCard(t('أداء الصفحات', 'Page performance'), t('النقرات والعملاء المهتمون لكل صفحة', 'Clicks and leads per page'),
            h('a', { class: 'btn btn-ghost aff-sm', href: '#offers' }, t('العروض', 'Offers')),
            h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
              h('thead', null, h('tr', null, [t('الصفحة', 'Page'), t('النقرات', 'Clicks'), '', t('عملاء مهتمون', 'Leads')]
                .map(function (x) { return h('th', null, x); }))),
              h('tbody', null, pages.map(function (p) {
                return h('tr', null, h('td', null, p.title), h('td', null, numFmt(p.clicks)),
                  h('td', { class: 'aff-barcell' }, h('span', { class: 'aff-minibar' }, h('i', { style: 'width:' + Math.round(n(p.clicks) / maxC * 100) + '%' }))),
                  h('td', null, numFmt(p.leads)));
              }))))));
        } else {
          out.appendChild(sectionCard(t('ابدأ أول حملة', 'Start your first campaign'), null, null,
            emptyState(IC.gift, t('لا نقرات بعد في هذه المدة', 'No clicks yet in this period'),
              t('انسخ رابط أي عرض وشاركه مع جمهورك، وستظهر النقرات والإحالات هنا أولًا بأول.', 'Copy any offer link and share it with your audience; clicks and referrals will appear here as they happen.'),
              h('a', { class: 'btn btn-primary aff-sm', href: '#offers' }, t('تصفح العروض', 'Browse offers')))));
        }
        out.appendChild(h('p', { class: 'aff-note' }, t('تُحتسب العمولة فقط بعد دفعة مؤكدة من العميل، على الصافي المدفوع فعليًا. التفاصيل وطلب السحب في المحفظة.', 'A commission is calculated only after a confirmed customer payment, on the net amount actually paid. Details and withdrawals are in your wallet.')));
      }).catch(function (e) { clear(out); errBox(out, e); });
    };
    days.addEventListener('change', load);
    body.appendChild(h('div', { class: 'aff-toolbar' },
      h('p', { class: 'aff-toolbar-t' }, t('مرحبًا ', 'Hello '), h('b', null, ME.display_name)),
      h('span', { class: 'aff-spacer' }), days));
    body.appendChild(out); load();
  }
  // General referral links: any nx.sa page with ?ref=CODE is attributed to the marketer.
  function refLinks() {
    var base = location.origin, pre = EN ? '/en' : '/ar';
    var mk = function (path) { var u = new URL(path || '/', base); u.searchParams.set('ref', ME.code); return u.href; };
    var row = function (label, path) {
      var url = mk(path);
      return h('tr', null, h('td', null, label), h('td', { dir: 'ltr', class: 'aff-mono' }, url.replace(/^https?:\/\//, '')),
        h('td', null, h('span', { class: 'aff-badge active' }, t('يعمل', 'Live'))),
        h('td', null, h('div', { class: 'aff-row' }, copyBtn(url), shareBtn(label, url))));
    };
    var inp = h('input', { type: 'url', dir: 'ltr', placeholder: base + pre + '/sectors/booking/', 'aria-label': t('رابط أي صفحة من الموقع', 'Any page on the site') });
    var res = h('div');
    var go = h('button', { class: 'btn btn-primary aff-sm', type: 'button' }, svgIcon(IC.link, 'lpx-ai aff-ic'), t('أنشئ رابطي', 'Make my link'));
    go.addEventListener('click', function () {
      clear(res); var u;
      try { u = new URL(inp.value.trim() || pre + '/', base); } catch (e) { u = null; }
      if (!u || u.origin !== base) { toast(t('ضع رابط صفحة من ', 'Use a page on ') + location.host + t(' فقط.', ' only.'), 'bad'); return; }
      res.appendChild(linkRow(mk(u.pathname + u.search), 'NX'));
      toast(t('رابطك جاهز للنسخ والمشاركة', 'Your link is ready to copy and share'));
    });
    return sectionCard(t('روابط الإحالة العامة', 'General referral links'),
      t('أي صفحة في nx.sa تضيف لها ?ref=' + ME.code + ' تُنسب زياراتها إليك لمدة الإسناد. للحملات المخصصة استخدم روابط العروض.', 'Any nx.sa page with ?ref=' + ME.code + ' is attributed to you for the attribution window. Use offer links for focused campaigns.'),
      null,
      [h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
        h('thead', null, h('tr', null, [t('الصفحة', 'Page'), t('رابطك المتتبَّع', 'Your tracked link'), t('الحالة', 'Status'), '']
          .map(function (x) { return h('th', null, x); }))),
        h('tbody', null, row(t('الصفحة الرئيسية', 'Home page'), pre + '/'), row(t('الخدمات', 'Services'), pre + '/services/'),
          row(t('القطاعات', 'Sectors'), pre + '/sectors/'), row(t('الحلول', 'Solutions'), pre + '/solutions/'),
          row(t('العروض', 'Offers'), '/landing/'), row(t('تواصل معنا', 'Contact'), pre + '/contact/')))),
       h('div', { class: 'aff-makelink' }, h('label', null, t('رابط لأي صفحة أخرى من الموقع', 'A link for any other page on the site')),
         h('div', { class: 'aff-row' }, inp, go), res)]);
  }
  // Self-service short links (nx.sa/go/XXXX) per page and channel; own links only.
  function linksBox(slot) {
    clear(slot);
    if (ME.status !== 'active') {
      slot.appendChild(sectionCard(t('روابطي المختصرة', 'My short links'), null, null,
        emptyState(IC.link, t('تظهر روابطك بعد تفعيل حسابك', 'Your links appear once your account is active'), null)));
      return;
    }
    slot.appendChild(skeleton(2));
    api('GET', '/links').then(function (r) {
      clear(slot);
      var items = r.items || [];
      var bodyEl = items.length
        ? h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
            h('thead', null, h('tr', null, [t('الرابط المختصر', 'Short link'), t('الاسم', 'Name'), t('النقرات', 'Clicks'), t('الحالة', 'Status'), '']
              .map(function (x) { return h('th', null, x); }))),
            h('tbody', null, items.map(function (l) {
              var tg = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' },
                svgIcon(l.status === 'active' ? IC.pause : IC.play, 'lpx-ai aff-ic'), l.status === 'active' ? t('إيقاف', 'Pause') : t('تفعيل', 'Resume'));
              tg.addEventListener('click', function () {
                tg.disabled = true;
                api('PATCH', '/links/' + l.id, { status: l.status === 'active' ? 'paused' : 'active' })
                  .then(function () { toast(l.status === 'active' ? t('أُوقف الرابط', 'Link paused') : t('فُعّل الرابط', 'Link resumed')); linksBox(slot); })
                  .catch(function (e) { tg.disabled = false; toast(e.message, 'bad'); });
              });
              return h('tr', null, h('td', { dir: 'ltr', class: 'aff-mono' }, String(l.short_url || '').replace(/^https?:\/\//, '')),
                h('td', null, l.name || '—'), h('td', null, numFmt(l.human_clicks)),
                h('td', null, h('span', { class: 'aff-badge ' + (l.status === 'active' ? 'active' : 'paused') }, l.status === 'active' ? t('يعمل', 'Active') : t('موقوف', 'Paused'))),
                h('td', null, h('div', { class: 'aff-row' }, copyBtn(l.short_url), shareBtn(l.name || 'NX', l.short_url), tg)));
            }))))
        : emptyState(IC.link, t('لا روابط مختصرة بعد', 'No short links yet'),
            t('أنشئ رابطًا مختصرًا من أي عرض، وسيظهر هنا مع نقراته وحالته.', 'Create a short link from any offer; it will appear here with its clicks and status.'),
            h('a', { class: 'btn btn-primary aff-sm', href: '#offers' }, t('إلى العروض', 'Go to offers')));
      slot.appendChild(sectionCard(t('روابطي المختصرة', 'My short links'),
        t('رابط قصير لكل قناة، لتعرف من أين تأتي نقراتك', 'A short link per channel, so you know where clicks come from'), null, bodyEl));
    }).catch(function (e) { clear(slot); errBox(slot, e); });
  }
  function tabLinks(body) {
    var banner = codeBanner(); if (banner) body.appendChild(banner);
    if (ME.status === 'active' && ME.code) body.appendChild(refLinks());
    var slot = h('div', { class: 'aff-links' });
    body.appendChild(slot); linksBox(slot);
  }
  function shortLinkForm(p, onDone) {
    var sel = h('select', { 'aria-label': t('القناة', 'Channel'), class: 'aff-select' },
      h('option', { value: '' }, t('القناة (اختياري)', 'Channel (optional)')),
      Object.keys(CH).map(function (k) { return h('option', { value: k }, CH[k]); }));
    var btn = h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, svgIcon(IC.link, 'lpx-ai aff-ic'), t('إنشاء رابط مختصر', 'Create short link'));
    var out = h('div');
    btn.addEventListener('click', function () {
      btn.disabled = true;
      api('POST', '/links', { page_id: p.page_id, channel: sel.value || undefined }).then(function (l) {
        btn.disabled = false; clear(out);
        out.appendChild(linkRow(l.short_url, p.title));
        toast(t('أُنشئ رابطك المختصر', 'Your short link was created'));
        if (onDone) onDone();
      }).catch(function (e) { btn.disabled = false; toast(e.message, 'bad'); });
    });
    return h('div', { class: 'aff-shortform' }, h('div', { class: 'aff-row' }, sel, btn), out);
  }
  function offerCard(p) {
    var stats = p.stats || {};
    return h('article', { class: 'aff-item aff-item-compact', 'data-search': ((p.title || '') + ' ' + (p.summary || '') + ' ' + (p.category || '')).toLowerCase(), 'data-lang': p.lang || 'ar' },
      p.cover ? h('img', { src: p.cover, alt: p.cover_alt || '', loading: 'lazy', width: 1200, height: 630 }) : h('div', { class: 'aff-ph' }, svgIcon(IC.gift, 'lpx-ai')),
      h('div', { class: 'aff-item-b' },
        h('div', { class: 'aff-row aff-item-meta' },
          h('p', { class: 'aff-meta' }, [p.category, p.campaign_type].filter(Boolean).join(' · ')),
          h('span', { class: 'aff-spacer' }),
          h('span', { class: 'aff-badge ' + (p.affiliate_link ? 'active' : 'paused') }, p.affiliate_link ? t('رابطك يعمل', 'Your link is live') : t('بانتظار التفعيل', 'Awaiting activation'))),
        h('h3', null, p.title), h('p', { class: 'aff-item-sum' }, p.summary),
        h('div', { class: 'aff-offer-stats' },
          h('span', { class: 'aff-commission-pill' }, svgIcon(IC.coins, 'lpx-ai aff-ic'), t('العمولة: ', 'Commission: ') + (p.commission || t('تُعلن في لوحتك عند اعتمادها', 'shown here once set'))),
          h('span', null, svgIcon(IC.click, 'lpx-ai aff-ic'), numFmt(stats.clicks) + t(' نقرة', ' clicks')),
          h('span', null, svgIcon(IC.users, 'lpx-ai aff-ic'), numFmt(stats.leads) + t(' عميل مهتم', ' leads'))),
        h('a', { class: 'btn btn-primary aff-sm aff-offer-cta', href: '#offers/' + encodeURIComponent(p.slug || p.page_id) },
          svgIcon(IC.target, 'lpx-ai aff-ic'), t('سوّق هذه الخدمة', 'Market this service'))));
  }
  // Offers language filter (owner 6.114): strictly one language at a time.
  // Cards are re-rendered from the filtered list instead of toggled with the
  // `hidden` attribute: `.aff-item{display:flex}` overrode the UA
  // `[hidden]{display:none}` rule, so English cards stayed visible under the
  // Arabic filter. Choice persists; default is the portal language.
  var OFFER_LANG_KEY = 'nx-aff-offer-lang';
  function storedOfferLang() {
    try { var v = localStorage.getItem(OFFER_LANG_KEY); return v === 'ar' || v === 'en' ? v : null; } catch (e) { return null; }
  }
  function tabOffers(body) {
    var banner = codeBanner(); if (banner) body.appendChild(banner);
    var search = h('input', { type: 'search', class: 'aff-search', placeholder: t('ابحث في العروض…', 'Search offers…'), 'aria-label': t('ابحث في العروض', 'Search offers') });
    var langFilter = storedOfferLang() || (EN ? 'en' : 'ar');
    var items = null, ready = false;
    var langToggle = h('div', { class: 'aff-lang-toggle', role: 'group', 'aria-label': t('لغة العروض', 'Offer language') },
      [['ar', 'العربية'], ['en', 'English']].map(function (x) {
        var b = h('button', { type: 'button', class: 'aff-lang-opt' + (x[0] === langFilter ? ' on' : ''), 'data-lang-opt': x[0],
          'aria-pressed': x[0] === langFilter ? 'true' : 'false' }, x[1], h('span', { class: 'aff-lang-n' }));
        b.addEventListener('click', function () {
          if (langFilter === x[0]) return;
          langFilter = x[0];
          try { localStorage.setItem(OFFER_LANG_KEY, langFilter); } catch (e) {}
          draw();
        });
        return b;
      }));
    var grid = h('div', null, skeleton(3));
    body.appendChild(h('div', { class: 'aff-toolbar' }, h('div', { class: 'aff-search-wrap' }, svgIcon(IC.search, 'lpx-ai'), search),
      langToggle, h('span', { class: 'aff-spacer' }),
      h('a', { class: 'btn btn-ghost aff-sm', href: '#links' }, svgIcon(IC.link, 'lpx-ai aff-ic'), t('روابطي المختصرة', 'My short links'))));
    body.appendChild(grid);
    function draw() {
      langToggle.querySelectorAll('.aff-lang-opt').forEach(function (c) {
        var on = c.getAttribute('data-lang-opt') === langFilter;
        c.classList.toggle('on', on); c.setAttribute('aria-pressed', on ? 'true' : 'false');
        var nEl = c.querySelector('.aff-lang-n');
        if (nEl && items) nEl.textContent = numFmt(items.filter(function (p) { return (p.lang || 'ar') === c.getAttribute('data-lang-opt'); }).length);
      });
      if (!items) return;
      clear(grid);
      if (!items.length) {
        grid.appendChild(sectionCard(t('العروض', 'Offers'), null, null,
          emptyState(IC.gift, t('لا عروض متاحة للتسويق حاليًا', 'No offers are open to affiliates right now'),
            t('يظهر هنا كل عرض جديد تلقائيًا فور نشره.', 'Every new offer appears here automatically when published.'))));
        return;
      }
      if (!ready && ME.status !== 'active')
        grid.appendChild(h('div', { class: 'aff-msg' }, t('تظهر روابطك الخاصة بعد تفعيل حسابك.', 'Your personal links appear once your account is active.')));
      var qv = search.value.trim().toLowerCase();
      var shown = items.filter(function (p) {
        return (p.lang || 'ar') === langFilter &&
          (!qv || ((p.title || '') + ' ' + (p.summary || '') + ' ' + (p.category || '')).toLowerCase().indexOf(qv) >= 0);
      });
      if (!shown.length) {
        grid.appendChild(sectionCard(t('العروض', 'Offers'), null, null,
          emptyState(IC.gift,
            qv ? t('لا عروض مطابقة لبحثك في هذه اللغة.', 'No offers match your search in this language.')
              : (langFilter === 'ar' ? 'لا عروض عربية متاحة حاليًا.' : 'No English offers are available right now.'),
            t('بدّل لغة العروض من الأعلى لعرض النسخ الأخرى.', 'Switch the offer language above to see the other versions.'))));
        return;
      }
      grid.appendChild(h('div', { class: 'aff-lib' }, shown.map(offerCard)));
    }
    search.addEventListener('input', draw);
    api('GET', '/library').then(function (r) {
      items = r.items || []; ready = !!r.affiliate_link_ready; draw();
    }).catch(function (e) { clear(grid); errBox(grid, e); });
  }
  // Offer detail (owner 6.114): product-page layout — split hero (cover +
  // promise), sticky action rail (commission, your stats, copy link), tracked
  // link panel, channel-tabbed ready texts, materials, instructions and the
  // commission journey. Everything derives from the published landing page.
  function tabOfferDetail(body, id) {
    body.appendChild(h('nav', { class: 'aff-crumb', 'aria-label': t('مسار التنقل', 'Breadcrumb') },
      h('a', { href: '#offers' }, t('العروض', 'Offers')), h('span', { 'aria-hidden': 'true' }, EN ? '›' : '‹'),
      h('span', { class: 'aff-crumb-cur' }, t('تفاصيل العرض', 'Offer details'))));
    var slot = h('div', null, skeleton(3)); body.appendChild(slot);
    api('GET', '/library').then(function (r) {
      clear(slot);
      var p = (r.items || []).filter(function (x) { return String(x.slug) === id || String(x.page_id) === id; })[0];
      if (!p) { slot.appendChild(emptyState(IC.gift, t('هذا العرض غير متاح حاليًا', 'This offer is not available'), null,
        h('a', { class: 'btn btn-primary aff-sm', href: '#offers' }, t('تصفح العروض', 'Browse offers')))); return; }
      var link = p.affiliate_link, stats = p.stats || {};
      var clicks = n(stats.clicks), leads = n(stats.leads);
      var conv = clicks ? Math.round(leads / clicks * 1000) / 10 : null;
      var chips = [p.category, p.campaign_type].filter(Boolean).map(function (c) { return h('span', { class: 'aff-od-chip' }, c); });
      chips.push(h('span', { class: 'aff-od-chip lang' }, p.lang === 'en' ? 'English' : 'العربية'));
      chips.push(h('span', { class: 'aff-badge ' + (link ? 'active' : 'paused') },
        link ? t('رابطك يعمل', 'Your link is live') : t('بانتظار التفعيل', 'Awaiting activation')));
      slot.appendChild(h('section', { class: 'aff-od-hero' },
        h('div', { class: 'aff-od-hero-tx' },
          h('div', { class: 'aff-od-chips' }, chips),
          h('h2', null, p.title),
          p.summary ? h('p', { class: 'aff-od-sum' }, p.summary) : null,
          p.audience ? h('p', { class: 'aff-od-aud' }, svgIcon(IC.target, 'lpx-ai aff-ic'),
            h('span', null, h('b', null, t('الفئة المستهدفة: ', 'Who it is for: ')), p.audience)) : null,
          h('div', { class: 'aff-od-hero-acts' },
            link ? copyBtn(link, t('انسخ رابطك وابدأ', 'Copy your link and start'), true) : null,
            h('a', { class: 'btn btn-ghost aff-sm', href: p.preview_url, target: '_blank', rel: 'noopener' },
              svgIcon(IC.eye, 'lpx-ai aff-ic'), t('معاينة صفحة العرض', 'Preview the offer page')),
            p.pair_slug ? h('a', { class: 'btn btn-ghost aff-sm', href: '#offers/' + encodeURIComponent(p.pair_slug) },
              p.lang === 'en' ? 'النسخة العربية' : 'English version') : null)),
        h('div', { class: 'aff-od-hero-media' },
          p.cover ? h('img', { src: p.cover, alt: p.cover_alt || '', width: 1200, height: 630 })
            : h('div', { class: 'aff-ph' }, svgIcon(IC.gift, 'lpx-ai')))));
      var main = h('div', { class: 'aff-od-main' });
      var tools = [];
      if (link) {
        tools.push(linkRow(link, p.title),
          h('p', { class: 'aff-note aff-od-ognote' }, svgIcon(IC.shield, 'lpx-ai aff-ic'),
            t(' عند مشاركة هذا الرابط في واتساب أو منصات التواصل تظهر صورة العرض تلقائيًا مع العنوان والوصف، ويحمل أي طلب أو حجز أو نموذج تواصل من العميل كود إحالتك تلقائيًا طوال مدة الإسناد.',
              ' Sharing this link on WhatsApp or social platforms automatically shows the offer image with its title and description, and any request, booking or contact form from the customer carries your referral code automatically for the attribution window.')),
          h('details', { class: 'aff-od-short' },
            h('summary', null, t('إنشاء رابط مختصر لهذا العرض', 'Create a short link for this offer')),
            shortLinkForm(p, null)));
      } else tools.push(h('div', { class: 'aff-msg' }, t('تظهر روابطك الخاصة بعد تفعيل حسابك.', 'Your personal links appear once your account is active.')));
      main.appendChild(sectionCard(t('رابطك المتتبَّع لهذا العرض', 'Your tracked link for this offer'),
        t('رابط مباشر للخدمة يسهّل تحويل اهتمام العميل إلى طلب', 'A direct link to the service converts interest into requests more easily'), null, tools));
      var jump = h('nav', { class: 'aff-od-jump', 'aria-label': t('أقسام تفاصيل العرض', 'Offer detail sections') },
        [['aff-od-link', t('رابطك المتتبَّع', 'Your tracked link')], ['aff-od-texts', t('نصوص الاستهداف', 'Targeting texts')],
         ['aff-od-materials', t('المواد التسويقية', 'Marketing materials')], ['aff-od-guide', t('تعليمات التسويق', 'Instructions')]]
        .map(function (x) { var b = h('button', { type: 'button', class: 'aff-chip-btn' }, x[1]);
          b.addEventListener('click', function () { var el = document.getElementById(x[0]);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); return b; }));
      main.appendChild(jump);
      var kit = sharePanel(p);
      main.appendChild(kit || sectionCard(t('نصوص الاستهداف الجاهزة', 'Ready targeting texts'),
        t('نص يبيع لكل قناة ورابطك داخله', 'A selling text per channel with your link inside'), { id: 'aff-od-texts' },
        h('p', { class: 'aff-note' }, t('تظهر نصوص الاستهداف الجاهزة هنا فور تفعيل حسابك وصدور كود الإحالة الخاص بك.', 'Ready targeting texts appear here once your account is active and your referral code is issued.'))));
      var as = (p.assets || []).slice().sort(function (a, b) { return (a.kind === 'video' ? 0 : 1) - (b.kind === 'video' ? 0 : 1); });
      main.appendChild(as.length ? sectionCard(t('المواد التسويقية الجاهزة', 'Ready marketing materials'),
        t('فيديو وصور العرض للتحميل والمشاركة في محتواك', 'Offer video and images to download and share in your content'), { id: 'aff-od-materials' },
        h('div', { class: 'aff-assets' }, as.map(function (a) {
          return h('figure', { class: 'aff-asset' + (a.kind === 'video' ? ' wide' : '') },
            a.kind === 'video'
              ? h('video', { src: a.src, controls: true, preload: 'metadata', playsinline: true, poster: p.cover || null })
              : h('img', { src: a.src, alt: a.label, loading: 'lazy' }),
            h('figcaption', null, h('span', null, a.label),
              h('a', { class: 'btn btn-ghost aff-sm', href: a.src, target: '_blank', rel: 'noopener', download: '' }, t('تحميل', 'Download')),
              copyBtn(a.src, t('نسخ الرابط', 'Copy link'))));
        }))) : sectionCard(t('المواد التسويقية الجاهزة', 'Ready marketing materials'),
        t('فيديو وصور العرض للتحميل والمشاركة في محتواك', 'Offer video and images to download and share in your content'), { id: 'aff-od-materials' },
        h('p', { class: 'aff-note' }, t('لا مواد مرفقة بهذا العرض بعد؛ عند مشاركة رابطك تظهر صورة العرض تلقائيًا، ويمكنك معاينة صفحة العرض لالتقاط ما يناسب محتواك.', 'No materials attached to this offer yet; sharing your link shows the offer image automatically, and you can preview the offer page for content ideas.'))));
      var notes = String(p.marketing_notes || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
      var guide = notes.length ? notes : [
        t('شارك الرابط المباشر لهذا العرض مع جمهور يطابق الفئة المستهدفة، ولا تكتفِ بالرابط العام.', 'Share this offer\'s direct link with an audience matching who it is for; do not rely on the general link alone.'),
        t('استخدم النصوص الجاهزة أعلاه وعدّلها بصوتك، دون وعود أو أسعار غير معلنة في صفحة العرض.', 'Use the ready texts above in your own voice, without promises or prices not stated on the offer page.'),
        t('لا إزعاج ولا رسائل جماعية غير مرغوبة؛ الإحالة الذاتية والممارسات المضللة تلغي العمولة وفق الشروط.', 'No spam or unsolicited bulk messages; self-referral and misleading promotion void commission under the terms.')];
      var guideBody = [h('ol', { class: 'aff-od-guide' }, guide.map(function (g) {
        return h('li', null, h('span', { class: 'aff-od-guide-ic' }, svgIcon(IC.check, 'lpx-ai')), h('span', null, g));
      }))];
      if (p.terms) guideBody.push(h('p', { class: 'aff-note' }, p.terms));
      main.appendChild(sectionCard(t('تعليمات التسويق', 'Marketing instructions'),
        t('كيف تسوّق هذا العرض باحتراف وتحمي عمولتك', 'How to market this offer professionally and protect your commission'), { id: 'aff-od-guide' }, guideBody));
      var rail = h('aside', { class: 'aff-od-rail' },
        h('section', { class: 'aff-od-comm' },
          h('span', { class: 'aff-od-comm-k' }, svgIcon(IC.coins, 'lpx-ai aff-ic'), t('عمولتك من هذا العرض', 'Your commission on this offer')),
          h('b', { class: 'aff-od-comm-v' }, p.commission || t('تُعلن في لوحتك عند اعتمادها', 'Shown here once set')),
          h('p', null, t('تُرصد على المبلغ المحصّل فعليًا بعد تأكيد دفعة العميل، وتظهر في محفظتك.', 'Credited on the amount actually collected once the customer payment is confirmed, and shown in your wallet.')),
          link ? copyBtn(link, t('نسخ رابطك المتتبَّع', 'Copy your tracked link'), true) : null),
        h('section', { class: 'aff-od-stats' },
          h('h3', null, t('أداؤك على هذا العرض', 'Your performance on this offer')),
          h('div', { class: 'aff-od-statgrid' },
            h('div', null, h('b', null, numFmt(clicks)), h('small', null, t('نقرة', 'Clicks'))),
            h('div', null, h('b', null, numFmt(leads)), h('small', null, t('عميل مهتم', 'Leads'))),
            h('div', null, h('b', null, conv == null ? '—' : numFmt(conv) + '%'), h('small', null, t('نسبة التحويل', 'Conversion')))),
          (p.eligible_until || p.expires_at)
            ? h('p', { class: 'aff-note' }, svgIcon(IC.clock, 'lpx-ai aff-ic'), t(' متاحة للتسويق حتى ', ' Open to promote until ') + fmt(p.eligible_until || p.expires_at)) : null),
        h('section', { class: 'aff-od-journey' },
          h('h3', null, t('كيف تتحول مشاركتك إلى عمولة؟', 'How does sharing become commission?')),
          h('ol', null, [
            [IC.click, t('ينقر العميل رابطك', 'Customer clicks your link'), t('يُحفظ إسنادك طوال مدة الإسناد', 'Your attribution is kept for the window')],
            [IC.users, t('يطلب أو يحجز', 'Requests or books'), t('يحمل طلبه كود إحالتك تلقائيًا', 'Their request carries your code')],
            [IC.check, t('يدفع وتُؤكَّد الدفعة', 'Pays and it is confirmed'), t('هنا تنجح الإحالة', 'This is when the referral succeeds')],
            [IC.wallet, t('عمولتك في محفظتك', 'Commission in your wallet'), t('اطلب السحب متى بلغت الحد الأدنى', 'Withdraw once you reach the minimum')]
          ].map(function (s) {
            return h('li', null, h('span', { class: 'aff-od-j-ic' }, svgIcon(s[0], 'lpx-ai')),
              h('span', null, h('b', null, s[1]), h('small', null, s[2])));
          }))));
      slot.appendChild(h('div', { class: 'aff-od-grid' }, main, rail));
    }).catch(function (e) { clear(slot); errBox(slot, e); });
  }
  // Ready targeting texts as channel tabs (WhatsApp/Twitter-X/TikTok+Snap/Instagram/other):
  // editable, copyable with the marketer link inside, share actions update live.
  function sharePanel(p) {
    var k = p.share_kit;
    if (!k) return null;
    var CHS = [['whatsapp', t('واتساب', 'WhatsApp')], ['x', t('تويتر / X', 'Twitter / X')],
      ['tiktok_snap', t('تيك توك وسناب', 'TikTok & Snap')], ['instagram', t('إنستغرام', 'Instagram')],
      ['other', t('أخرى', 'Other')]]
      .filter(function (c) { return k[c[0]]; });
    if (!CHS.length) return null;
    var tabs = h('div', { class: 'aff-share-tabs', role: 'tablist', 'aria-label': t('قناة المشاركة', 'Share channel') });
    var pane = h('div', { class: 'aff-share-pane' });
    function draw(c) {
      tabs.querySelectorAll('.aff-share-tab').forEach(function (b) {
        var on = b.getAttribute('data-ch') === c[0];
        b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      clear(pane);
      var text = k[c[0]];
      var ta = h('textarea', { class: 'aff-kit-t', dir: 'auto', rows: Math.min(9, Math.max(4, text.split('\n').length + 1)), 'aria-label': c[1] });
      ta.value = text;
      var meta = h('span', { class: 'aff-share-meta' });
      var acts = h('span', { class: 'aff-row aff-share-acts' });
      var drawActs = function () {
        var v = ta.value;
        meta.textContent = c[0] === 'x' ? numFmt(v.length) + ' / 280' : '';
        meta.classList.toggle('over', c[0] === 'x' && v.length > 280);
        clear(acts);
        if (c[0] === 'whatsapp') acts.appendChild(h('a', { class: 'btn btn-primary aff-sm', href: 'https://wa.me/?text=' + encodeURIComponent(v), target: '_blank', rel: 'noopener' }, svgIcon(IC.send, 'lpx-ai aff-ic'), t('مشاركة في واتساب', 'Share on WhatsApp')));
        else if (c[0] === 'x') acts.appendChild(h('a', { class: 'btn btn-primary aff-sm', href: 'https://x.com/intent/post?text=' + encodeURIComponent(v), target: '_blank', rel: 'noopener' }, t('انشر على X', 'Post on X')));
        else if (c[0] === 'linkedin' && p.affiliate_link) acts.appendChild(h('a', { class: 'btn btn-primary aff-sm', href: 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(p.affiliate_link), target: '_blank', rel: 'noopener' }, t('شارك على LinkedIn', 'Share on LinkedIn')));
        else if (c[0] === 'email_body') acts.appendChild(h('a', { class: 'btn btn-primary aff-sm',
          href: 'mailto:?subject=' + encodeURIComponent(k.email_subject || p.title || '') + '&body=' + encodeURIComponent(v) },
          svgIcon(IC.mail, 'lpx-ai aff-ic'), t('إرسال بالبريد', 'Send by email')));
        var cp = copyBtn(v, t('نسخ النص مع رابطك', 'Copy text with your link'));
        cp.addEventListener('click', function () { copy(c[0] === 'email_body' && k.email_subject ? k.email_subject + '\n\n' + ta.value : ta.value, cp); }, true);
        acts.appendChild(cp);
      };
      ta.addEventListener('input', drawActs);
      if (c[0] === 'other' && (k.linkedin || k.email_body)) {
        var extra = h('div', { class: 'aff-share-extra' });
        if (k.linkedin) extra.appendChild(h('div', null, h('b', null, 'LinkedIn'),
          h('p', { class: 'aff-note' }, t('انسخ النص أعلاه أو شارك الرابط مباشرة، وتظهر صورة العرض تلقائيًا.', 'Copy the text above or share the link directly; the offer image appears automatically.')),
          p.affiliate_link ? h('a', { class: 'btn btn-ghost aff-sm', href: 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(p.affiliate_link), target: '_blank', rel: 'noopener' }, t('شارك على LinkedIn', 'Share on LinkedIn')) : null));
        if (k.email_body) extra.appendChild(h('div', null, h('b', null, t('البريد الإلكتروني', 'Email')),
          k.email_subject ? h('p', { class: 'aff-share-subj' }, h('b', null, t('الموضوع: ', 'Subject: ')), k.email_subject) : null,
          h('a', { class: 'btn btn-ghost aff-sm', href: 'mailto:?subject=' + encodeURIComponent(k.email_subject || p.title || '') + '&body=' + encodeURIComponent(k.email_body) }, svgIcon(IC.mail, 'lpx-ai aff-ic'), t('إرسال بالبريد', 'Send by email'))));
        pane.appendChild(extra);
      }
      if (c[0] === 'email_body' && k.email_subject)
        pane.appendChild(h('p', { class: 'aff-share-subj' }, h('b', null, t('الموضوع: ', 'Subject: ')), k.email_subject));
      pane.appendChild(ta);
      pane.appendChild(h('div', { class: 'aff-share-foot' }, acts, meta));
      drawActs();
    }
    CHS.forEach(function (c) {
      var b = h('button', { type: 'button', class: 'aff-share-tab', role: 'tab', 'data-ch': c[0] }, c[1]);
      b.addEventListener('click', function () { draw(c); });
      tabs.appendChild(b);
    });
    draw(CHS[0]);
    return sectionCard(t('نصوص الاستهداف الجاهزة', 'Ready targeting texts'),
      t('نص يبيع لكل قناة ورابطك داخله، عدّله بصوتك قبل النشر', 'A selling text per channel with your link inside; make it yours before posting'),
      { id: 'aff-od-texts' }, [tabs, pane]);
  }
  function tabReferrals(body) {
    body.appendChild(skeleton(3));
    api('GET', '/referrals').then(function (r) {
      clear(body);
      var items = r.items || [];
      var count = function (sts) { return items.filter(function (x) { return sts.indexOf(x.status) >= 0; }).length; };
      body.appendChild(h('div', { class: 'aff-kpis aff-kpis-4' },
        kpi({ ic: IC.users, title: t('كل الإحالات', 'All referrals'), value: numFmt(items.length) }),
        kpi({ ic: IC.clock, title: t('قيد المتابعة', 'In follow-up'), value: numFmt(count(['interested_lead', 'under_review', 'qualified', 'in_progress', 'awaiting_payment'])) }),
        kpi({ ic: IC.check, title: t('ناجحة', 'Successful'), value: numFmt(count(['successful'])), tone: 'good' }),
        kpi({ ic: IC.x, title: t('مرفوضة / ملغاة', 'Rejected / cancelled'), value: numFmt(count(['rejected', 'cancelled', 'reversed'])) })));
      var filter = 'all';
      var tableSlot = h('div');
      var chips = h('div', { class: 'aff-chips-row', role: 'tablist' },
        [['all', t('الكل', 'All')], ['open', t('قيد المتابعة', 'In follow-up')], ['successful', t('ناجحة', 'Successful')], ['closed', t('مغلقة', 'Closed')]]
          .map(function (x) {
            var b = h('button', { type: 'button', class: 'aff-chip-btn' + (x[0] === filter ? ' on' : ''), role: 'tab' }, x[1]);
            b.addEventListener('click', function () {
              filter = x[0];
              chips.querySelectorAll('.aff-chip-btn').forEach(function (c) { c.classList.toggle('on', c === b); });
              draw();
            });
            return b;
          }));
      function draw() {
        clear(tableSlot);
        var shown = items.filter(function (x) {
          return filter === 'all' ? true
            : filter === 'successful' ? x.status === 'successful'
            : filter === 'closed' ? ['rejected', 'cancelled', 'reversed'].indexOf(x.status) >= 0
            : ['rejected', 'cancelled', 'reversed', 'successful'].indexOf(x.status) < 0;
        });
        if (!shown.length) {
          tableSlot.appendChild(emptyState(IC.users, t('لا إحالات في هذا التصنيف', 'No referrals in this group'),
            t('شارك روابطك، وستظهر هنا كل إحالة وحالتها أولًا بأول.', 'Share your links and every referral will appear here with its status.'),
            h('a', { class: 'btn btn-primary aff-sm', href: '#offers' }, t('تصفح العروض', 'Browse offers'))));
          return;
        }
        tableSlot.appendChild(h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
          h('thead', null, h('tr', null, [t('المرجع', 'Reference'), t('العميل', 'Customer'), t('الاهتمام', 'Interest'), t('الصفحة', 'Page'), t('الحالة', 'Status'), t('التاريخ', 'Date')]
            .map(function (x) { return h('th', null, x); }))),
          h('tbody', null, shown.map(function (x) {
            return h('tr', null, h('td', { dir: 'ltr', class: 'aff-mono' }, x.reference), h('td', null, x.customer),
              h('td', null, x.interest || '—'), h('td', null, x.page_title || '—'),
              h('td', null, badge(x.status)), h('td', null, fmt(x.created_at)));
          })))));
      }
      body.appendChild(sectionCard(t('سجل الإحالات', 'Referral history'),
        t('لحماية خصوصية العملاء نعرض اسمًا مختصرًا وحالة الإحالة فقط. تنجح الإحالة بعد تسجيل دفعة مؤكدة من العميل.', 'To protect customer privacy we show a shortened name and the referral status only. A referral succeeds once a confirmed payment is recorded.'),
        chips, tableSlot));
      draw();
    }).catch(function (e) { clear(body); errBox(body, e); });
  }

  // ---------------- wallet ----------------
  function withdrawalRow(w, onChange) {
    var status = String(firstOf(w, ['status', 'state']) || 'pending');
    var amount = firstOf(w, ['amount', 'total', 'total_amount']);
    var ref = firstOf(w, ['ref', 'reference', 'code']) || (w.id != null ? '#' + w.id : '—');
    var when = firstOf(w, ['created_at', 'requested_at', 'request_date', 'date']);
    var paidAt = firstOf(w, ['paid_at', 'paid_date']);
    var payRef = firstOf(w, ['payout_ref', 'payment_reference', 'transfer_reference']);
    var reason = firstOf(w, ['reason', 'rejection_reason', 'status_reason', 'note']);
    var count = firstOf(w, ['commissions_count', 'commission_count']) ||
      (Array.isArray(w.commission_ids) ? w.commission_ids.length : Array.isArray(w.commissions) ? w.commissions.length : null);
    var canCancel = ['pending', 'requested'].indexOf(status) >= 0 && w.id != null;
    var cancel = canCancel ? h('button', { class: 'btn btn-ghost aff-sm', type: 'button' }, t('إلغاء الطلب', 'Cancel request')) : null;
    if (cancel) cancel.addEventListener('click', function () {
      confirmDlg(t('إلغاء طلب السحب؟', 'Cancel this withdrawal request?'),
        h('p', null, t('ستعود عمولات هذا الطلب إلى رصيدك المتاح، ويمكنك طلب سحبها لاحقًا.', 'The commissions in this request return to your available balance and can be withdrawn later.')),
        t('إلغاء الطلب', 'Cancel request'), true).then(function (ok) {
        if (!ok) return;
        cancel.disabled = true;
        api('POST', '/withdrawals/' + w.id + '/cancel', {})
          .then(function () { toast(t('أُلغي طلب السحب', 'Withdrawal request cancelled')); onChange(); })
          .catch(function (e) { cancel.disabled = false; toast(e.message, 'bad'); });
      });
    });
    return h('tr', null,
      h('td', { dir: 'ltr', class: 'aff-mono' }, ref),
      h('td', null, amount == null ? '—' : money(amount, w.currency)),
      h('td', null, count == null ? '—' : numFmt(count)),
      h('td', null, h('span', { class: 'aff-badge ' + status }, WSTATUS[status] || status),
        reason && status === 'rejected' ? h('div', { class: 'aff-note' }, reason) : null),
      h('td', null, fmt(when)),
      h('td', null, paidAt ? fmt(paidAt) + (payRef ? ' · ' + payRef : '') : '—'),
      h('td', null, cancel));
  }
  function tabWallet(body) {
    body.appendChild(skeleton(4));
    var load = function () {
      Promise.all([
        api('GET', '/wallet').catch(function (e) { return { __err: e }; }),
        api('GET', '/commissions').catch(function () { return null; })
      ]).then(function (res) {
        var wallet = res[0] && !res[0].__err ? res[0] : null;
        var coms = res[1] || {};
        if (!wallet && !res[1]) { clear(body); errBox(body, res[0].__err); return; }
        clear(body);
        var bal = pickBalance(wallet ? wallet.balances : coms.balances);
        var st = stateAmounts(bal);
        var currency = bal.currency || 'SAR';
        var items = (wallet && Array.isArray(wallet.commissions) && wallet.commissions.length ? wallet.commissions : coms.items) || [];
        var withdrawals = (wallet && (wallet.withdrawals || wallet.withdrawal_requests)) || [];
        var payout = (wallet && (wallet.payout_details || wallet.payout)) || null;
        var minRaw = wallet ? firstOf(wallet, ['min_withdrawal', 'minimum_withdrawal', 'min_amount']) : null;
        var minVal = minRaw && typeof minRaw === 'object' ? n(firstOf(minRaw, ['amount', 'value'])) : n(minRaw);
        var enabled = !wallet || wallet.withdrawals_enabled !== false;
        var payoutSet = !!(payout && (payout.set || payout.iban_last4 || payout.iban_masked || payout.beneficiary_name));

        // balance hero (Magic-UI style soft glow on the hub navy)
        var hero = h('section', { class: 'aff-wallet-hero' },
          h('div', { class: 'aff-wallet-hero-t' },
            h('p', { class: 'aff-code-k' }, svgIcon(IC.wallet, 'lpx-ai aff-ic'), t('رصيدك المتاح للسحب', 'Your available balance'),
              h('span', { class: 'aff-badge ' + (enabled ? 'active' : 'paused') }, enabled ? t('السحب متاح', 'Withdrawals open') : t('السحب متوقف مؤقتًا', 'Withdrawals paused'))),
            h('div', { class: 'aff-wallet-amount' }, money(st.payable, currency)),
            h('p', null, minVal ? t('الحد الأدنى لطلب السحب ', 'Minimum withdrawal ') : t('اطلب سحب عمولاتك المستحقة، ويصلك التحويل بعد مراجعة الطلب واعتماده.', 'Request a withdrawal of your due commissions; the transfer follows review and approval.'),
              minVal ? money(minVal, currency) : null)),
          h('div', { class: 'aff-wallet-hero-stats' },
            [[t('إجمالي الأرباح', 'Total earnings'), totalEarnings(wallet, bal)],
             [t('بانتظار الاعتماد', 'Pending approval'), st.pending],
             [t('معتمدة (فترة الانتظار)', 'Approved (holding)'), st.approved],
             [t('مدفوعة لك', 'Paid to you'), st.paid]].map(function (x) {
              return h('div', null, h('small', null, x[0]), h('b', null, money(x[1], currency)));
            })));
        body.appendChild(hero);
        if (!wallet) body.appendChild(h('div', { class: 'aff-msg' },
          t('نعرض أرصدتك من سجل العمولات. طلبات السحب وبيانات الصرف تظهر هنا فور تفعيلها لحسابك.', 'Showing balances from your commission record. Withdrawal requests and payout details appear here once enabled for your account.')));

        // commission states as selectable tiles (also filter the table below)
        var stateFilter = 'all';
        var tableSlot = h('div');
        var tiles = [['all', t('كل العمولات', 'All commissions'), totalEarnings(wallet, bal), IC.coins],
          ['pending', t('بانتظار الاعتماد', 'Pending'), st.pending, IC.clock],
          ['approved', t('معتمدة', 'Approved'), st.approved, IC.shield],
          ['payable', t('متاحة للسحب', 'Available'), st.payable, IC.wallet],
          ['paid', t('مدفوعة', 'Paid'), st.paid, IC.check],
          ['rejected', t('مرفوضة / معكوسة', 'Rejected / reversed'), st.rejected, IC.x]];
        var tileRow = h('div', { class: 'aff-state-tiles', role: 'tablist', 'aria-label': t('حالات العمولات', 'Commission states') },
          tiles.map(function (x) {
            var b = h('button', { type: 'button', class: 'aff-state-tile s-' + x[0] + (x[0] === stateFilter ? ' on' : ''), role: 'tab' },
              h('span', { class: 'aff-state-ic' }, svgIcon(x[3], 'lpx-ai')),
              h('span', { class: 'aff-state-l' }, x[1]), h('b', null, money(x[2], currency)));
            b.addEventListener('click', function () {
              stateFilter = x[0];
              tileRow.querySelectorAll('.aff-state-tile').forEach(function (c) { c.classList.toggle('on', c === b); });
              drawCommissions();
            });
            return b;
          }));
        body.appendChild(tileRow);

        // withdrawal request: pick payable commissions
        var payableItems = items.filter(function (c) {
          return c.status === 'payable' && !c.withdrawal_id && ['pending', 'approved', 'requested'].indexOf(c.withdrawal_status || '') < 0;
        });
        var picked = new Set(payableItems.map(function (c) { return c.id; }));
        var totalEl = h('b', null);
        var submit = h('button', { class: 'btn btn-primary', type: 'submit' }, svgIcon(IC.send, 'lpx-ai aff-ic'), t('إرسال طلب السحب', 'Send withdrawal request'));
        var hint = h('p', { class: 'aff-note' });
        var syncWithdraw = function () {
          var total = payableItems.filter(function (c) { return picked.has(c.id); })
            .reduce(function (a, c) { return a + n(c.amount); }, 0);
          clear(totalEl).appendChild(money(total, currency));
          var problem = !enabled ? t('طلبات السحب متوقفة مؤقتًا من الإدارة.', 'Withdrawal requests are temporarily paused by NX.')
            : wallet && payout && !payoutSet ? t('أضف بيانات الصرف أولًا في الأسفل، حتى نعرف إلى أي حساب نحوّل.', 'Add your payout details below first, so we know where to transfer.')
            : payableItems.length && !picked.size ? t('اختر عمولة واحدة على الأقل.', 'Select at least one commission.')
            : minVal && total < minVal ? t('المبلغ المختار أقل من الحد الأدنى للسحب.', 'The selected amount is below the minimum withdrawal.')
            : '';
          hint.textContent = problem;
          submit.disabled = !!problem || (!payableItems.length && st.payable <= 0);
        };
        var pickRows = payableItems.map(function (c) {
          var cb = h('input', { type: 'checkbox', checked: true, 'aria-label': t('اختيار العمولة ', 'Select commission ') + (c.ref || c.id) });
          cb.addEventListener('change', function () { if (cb.checked) picked.add(c.id); else picked.delete(c.id); syncWithdraw(); });
          return h('label', { class: 'aff-pick' }, cb,
            h('span', { class: 'aff-pick-t' }, h('b', { dir: 'ltr', class: 'aff-mono' }, c.ref || ('#' + c.id)),
              h('small', null, [c.product, c.referral_ref].filter(Boolean).join(' · ') || t('عمولة مستحقة', 'Due commission'))),
            h('b', null, money(c.amount, c.currency || currency)));
        });
        var selectAll = h('button', { type: 'button', class: 'btn btn-ghost aff-sm' }, t('اختيار الكل', 'Select all'));
        selectAll.addEventListener('click', function () {
          payableItems.forEach(function (c) { picked.add(c.id); });
          withdrawForm.querySelectorAll('.aff-pick input').forEach(function (cb) { cb.checked = true; });
          syncWithdraw();
        });
        var withdrawForm = h('form', { class: 'aff-form' },
          payableItems.length ? h('div', { class: 'aff-picks' }, pickRows)
            : emptyState(IC.wallet, st.payable > 0 ? t('رصيدك جاهز للسحب', 'Your balance is ready to withdraw') : t('لا عمولات متاحة للسحب بعد', 'No commissions available to withdraw yet'),
                st.payable > 0 ? t('أرسل الطلب وسنراجعه ونحوّل المبلغ إلى حسابك.', 'Send the request and we will review it and transfer the amount to your account.')
                  : t('تصبح العمولة متاحة بعد اعتمادها وانتهاء فترة الانتظار.', 'A commission becomes available after approval and the holding period.')),
          h('div', { class: 'aff-withdraw-foot' },
            h('span', null, t('إجمالي الطلب: ', 'Request total: '), totalEl),
            h('span', { class: 'aff-spacer' }), payableItems.length ? selectAll : null, submit),
          hint);
        withdrawForm.addEventListener('submit', function (ev) {
          ev.preventDefault();
          confirmDlg(t('إرسال طلب السحب؟', 'Send this withdrawal request?'),
            h('p', null, t('سنراجع الطلب ثم نحوّل ', 'We will review the request and transfer '),
              money(payableItems.filter(function (c) { return picked.has(c.id); }).reduce(function (a, c) { return a + n(c.amount); }, 0) || st.payable, currency),
              t(' إلى حسابك المسجل في بيانات الصرف.', ' to the account in your payout details.')),
            t('إرسال الطلب', 'Send request')).then(function (ok) {
            if (!ok) return;
            submit.disabled = true;
            var payload = picked.size ? { commission_ids: Array.from(picked) } : {};
            api('POST', '/withdrawals', payload)
              .then(function () { toast(t('أُرسل طلب السحب، وسنبلغك عند اعتماده وتحويله', 'Withdrawal requested; we will notify you on approval and transfer')); load(); })
              .catch(function (e) { submit.disabled = false; toast(e.message, 'bad'); });
          });
        });

        // payout details (masked once saved)
        var pd = payout || {};
        var ibanMasked = pd.iban_masked || (pd.iban_last4 ? '•••• •••• •••• ' + pd.iban_last4 : '');
        var pdForm = h('form', { class: 'aff-form', id: 'aff-payout-form' },
          payoutSet ? h('div', { class: 'aff-payout-current' }, svgIcon(IC.bank, 'lpx-ai'),
            h('div', null, h('b', null, pd.beneficiary_name || t('بيانات صرف محفوظة', 'Payout details saved')),
              h('small', null, [pd.bank_name, ibanMasked].filter(Boolean).join(' · '))),
            h('span', { class: 'aff-badge active' }, t('محفوظة', 'Saved'))) : null,
          input('beneficiary_name', t('اسم المستفيد (كما في الحساب البنكي)', 'Beneficiary name (as on the bank account)'),
            { autocomplete: 'name', required: true, value: pd.beneficiary_name || '' }),
          input('bank_name', t('اسم البنك', 'Bank name'), { autocomplete: 'organization', required: true, value: pd.bank_name || '' }),
          input('iban', t('رقم الآيبان IBAN', 'IBAN'),
            { dir: 'ltr', required: true, autocomplete: 'off', placeholder: ibanMasked || 'SA00 0000 0000 0000 0000 0000' },
            payoutSet ? t('لأمانك لا نعرض الآيبان كاملًا. أدخله كاملًا عند أي تعديل.', 'For your safety we never show the full IBAN. Enter it in full when making a change.')
              : t('يُستخدم فقط لتحويل عمولاتك، ويظهر لك لاحقًا مختصرًا.', 'Used only to transfer your commissions; shown to you later in masked form.')),
          h('button', { class: 'btn btn-primary', type: 'submit' }, svgIcon(IC.shield, 'lpx-ai aff-ic'),
            payoutSet ? t('تحديث بيانات الصرف', 'Update payout details') : t('حفظ بيانات الصرف', 'Save payout details')));
        var ibanInput = pdForm.querySelector('[name="iban"]');
        ibanInput.addEventListener('input', function () {
          var raw = ibanInput.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 34);
          ibanInput.value = raw.replace(/(.{4})/g, '$1 ').trim();
        });
        pdForm.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var fd = new FormData(pdForm);
          var iban = String(fd.get('iban') || '').replace(/\s+/g, '').toUpperCase();
          if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) { toast(t('تحقق من رقم الآيبان، يبدو غير مكتمل.', 'Check the IBAN; it looks incomplete.'), 'bad'); ibanInput.focus(); return; }
          var btn = pdForm.querySelector('button[type="submit"]'); btn.disabled = true;
          api('PUT', '/wallet/payout-details', { beneficiary_name: String(fd.get('beneficiary_name') || '').trim(),
            bank_name: String(fd.get('bank_name') || '').trim(), iban: iban })
            .then(function () { toast(t('حُفظت بيانات الصرف', 'Payout details saved')); load(); })
            .catch(function (e) { btn.disabled = false; fieldErrors(pdForm, e); toast(e.message, 'bad'); });
        });

        body.appendChild(h('div', { class: 'aff-grid2 aff-wallet-grid' },
          sectionCard(t('طلب سحب', 'Withdrawal request'),
            t('اختر العمولات المستحقة التي تريد سحبها الآن', 'Choose the due commissions to withdraw now'), null, withdrawForm),
          sectionCard(t('بيانات الصرف', 'Payout details'),
            t('الحساب الذي نحوّل إليه عمولاتك', 'The account we transfer your commissions to'), null, pdForm)));
        syncWithdraw();

        // withdrawal history
        body.appendChild(sectionCard(t('طلبات السحب', 'Withdrawal requests'),
          t('حالة كل طلب من الإرسال حتى التحويل', 'Each request from submission to transfer'), null,
          withdrawals.length
            ? h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
                h('thead', null, h('tr', null, [t('المرجع', 'Reference'), t('المبلغ', 'Amount'), t('عمولات', 'Commissions'), t('الحالة', 'Status'), t('تاريخ الطلب', 'Requested'), t('التحويل', 'Transfer'), '']
                  .map(function (x) { return h('th', null, x); }))),
                h('tbody', null, withdrawals.map(function (w) { return withdrawalRow(w, load); }))))
            : emptyState(IC.clock, t('لا طلبات سحب بعد', 'No withdrawal requests yet'),
                t('عند إرسال أول طلب سيظهر هنا وتتابع حالته حتى يصلك التحويل.', 'Your first request will appear here; follow it until the transfer arrives.'))));

        // full commission record
        function drawCommissions() {
          clear(tableSlot);
          var shown = items.filter(function (c) {
            if (stateFilter === 'all') return true;
            if (stateFilter === 'pending') return ['pending', 'under_review'].indexOf(c.status) >= 0;
            if (stateFilter === 'rejected') return ['rejected', 'reversed'].indexOf(c.status) >= 0;
            return c.status === stateFilter;
          });
          if (!shown.length) {
            tableSlot.appendChild(emptyState(IC.coins, t('لا عمولات في هذه الحالة', 'No commissions in this state'),
              t('تظهر العمولة هنا عند تأكيد أول دفعة من عميل أحلته، ثم تتقدم مراحلها حتى الصرف.', 'A commission appears here once a referred customer makes a confirmed payment, then moves through its stages to payout.')));
            return;
          }
          tableSlot.appendChild(h('div', { class: 'aff-scroll' }, h('table', { class: 'aff-table' },
            h('thead', null, h('tr', null, [t('المرجع', 'Reference'), t('الإحالة', 'Referral'), t('المنتج', 'Product'), t('النوع', 'Type'), t('المبلغ', 'Amount'), t('الحالة', 'Status'), t('موعد الاستحقاق', 'Payable from'), t('تاريخ الصرف', 'Paid on')]
              .map(function (x) { return h('th', null, x); }))),
            h('tbody', null, shown.map(function (c) {
              return h('tr', null, h('td', { dir: 'ltr', class: 'aff-mono' }, c.ref || ('#' + c.id)),
                h('td', { dir: 'ltr', class: 'aff-mono' }, c.referral_ref || '—'), h('td', null, c.product || '—', c.source_invoice ? h('div', { class: 'aff-note', dir: 'ltr' }, c.source_invoice + (c.source_payment_date ? ' · ' + c.source_payment_date : '')) : null),
                h('td', null, c.type === 'percentage' ? Number(c.rate) + '%' : c.type === 'fixed' ? t('مبلغ ثابت', 'Fixed') : '—'),
                h('td', null, c.amount == null ? t('قيد الإعداد', 'Being set up') : money(c.amount, c.currency || currency)),
                h('td', null, badge(c.status), c.reason || c.status_reason ? h('div', { class: 'aff-note' }, c.reason || c.status_reason) : null),
                h('td', null, c.expected_payable || c.hold_until ? fmt(c.expected_payable || c.hold_until) : '—'),
                h('td', null, c.paid_date ? fmt(c.paid_date) + (c.payout_ref ? ' · ' + c.payout_ref : '') : '—'));
            })))));
        }
        body.appendChild(sectionCard(t('سجل العمولات', 'Commission record'),
          t('مراحل العمولة: تُسجّل عند تأكيد دفعة العميل، ثم تعتمدها الإدارة، ثم تصبح متاحة للسحب بعد فترة الانتظار. إذا استُرد مبلغ من العميل تُعدّل العمولة بنفس النسبة.',
            'Stages: recorded when the customer payment is confirmed, approved by NX, then available after the holding period. Refunds adjust the commission in proportion.'),
          null, tableSlot));
        drawCommissions();
      });
    };
    load();
  }
  function tabAccount(body, initialTab) {
    var chans = h('fieldset', { class: 'aff-f aff-chips' }, h('legend', null, t('قنوات التسويق', 'Marketing channels')),
      Object.keys(CH).map(function (x) { return h('label', null, h('input', { type: 'checkbox', name: 'channels', value: x, checked: (ME.channels || []).indexOf(x) >= 0 }), ' ' + CH[x]); }));
    var form = h('form', { class: 'aff-form' },
      h('div', { class: 'aff-account-id' }, h('span', { class: 'aff-avatar' }, String(ME.display_name || '?').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase()),
        h('div', null, h('b', null, ME.display_name),
          h('small', { dir: 'ltr' }, ME.email),
          h('small', null, t('نوع الحساب: ', 'Account type: ') + (TYPES[ME.account_type] || ME.account_type) +
            (ME.code ? t(' · الكود: ', ' · Code: ') + ME.code : ''))),
        h('span', { class: 'aff-badge ' + ME.status }, STATUS[ME.status] || ME.status)),
      h('div', { class: 'lpx-grid2' },
        input('phone', t('رقم الجوال', 'Mobile number'), { type: 'tel', value: ME.phone, dir: 'ltr' }),
        input('website', t('الموقع الإلكتروني', 'Website'), { type: 'url', value: ME.website || '', dir: 'ltr' })),
      input('social_profiles', t('روابط حساباتك', 'Profile links'), { tag: 'textarea', rows: 2, dir: 'ltr', value: (ME.social_profiles || []).join('\n') }),
      chans,
      h('div', { class: 'aff-f' }, h('label', { for: 'a-lang' }, t('لغة الرسائل واللوحة', 'Language of emails and dashboard')),
        h('select', { id: 'a-lang', name: 'lang', class: 'aff-select' }, h('option', { value: 'ar' }, 'العربية'), h('option', { value: 'en' }, 'English'))),
      h('button', { class: 'btn btn-primary', type: 'submit' }, t('حفظ التغييرات', 'Save changes')));
    form.querySelector('#a-lang').value = ME.lang;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(form);
      api('PATCH', '/profile', { phone: fd.get('phone'), website: fd.get('website'),
        social_profiles: String(fd.get('social_profiles') || '').split(/\s+/).filter(Boolean),
        channels: fd.getAll('channels'), lang: fd.get('lang') })
        .then(function (me) { ME = Object.assign({}, ME, me); toast(t('حُفظت التغييرات', 'Changes saved')); refreshAccountState(); })
        .catch(function (e) { fieldErrors(form, e); toast(e.message, 'bad'); });
    });
    var pw = h('form', { class: 'aff-form' },
      input('current', t('كلمة المرور الحالية', 'Current password'), { type: 'password', autocomplete: 'current-password' }),
      input('password', t('كلمة المرور الجديدة', 'New password'), { type: 'password', autocomplete: 'new-password', minlength: 10 },
        t('عشرة أحرف على الأقل', 'At least 10 characters')),
      h('button', { class: 'btn btn-ghost', type: 'submit' }, t('تغيير كلمة المرور', 'Change password')));
    pw.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(pw);
      api('POST', '/password', { current: fd.get('current'), password: fd.get('password') })
        .then(function () { pw.reset(); toast(t('تم تغيير كلمة المرور', 'Password changed')); })
        .catch(function (e) { toast(e.message, 'bad'); });
    });
    var infoRows = [[t('الاسم', 'Name'), ME.display_name], [t('البريد الإلكتروني', 'Email'), ME.email],
      [t('رقم الجوال', 'Mobile'), ME.phone], [t('نوع الحساب', 'Account type'), TYPES[ME.account_type] || ME.account_type],
      [t('الجهة', 'Organisation'), ME.company_name], [t('الدولة', 'Country'), ME.country], [t('المدينة', 'City'), ME.city],
      [t('كود الإحالة', 'Referral code'), ME.code], [t('حالة الحساب', 'Account status'), STATUS[ME.status] || ME.status],
      [t('إصدار الشروط المقبول', 'Accepted terms version'), ME.terms_version]].filter(function (r) { return r[1]; });
    var bankForm = h('form', { class: 'aff-form' },
      h('p', { class: 'aff-note', id: 'aff-bank-cur' }, t('جار تحميل بياناتك البنكية…', 'Loading your bank details…')),
      input('beneficiary_name', t('اسم المستفيد', 'Beneficiary name'), { value: ME.display_name || '' }),
      input('bank_name', t('اسم البنك', 'Bank name'), {}),
      input('iban', t('رقم الآيبان', 'IBAN'), { dir: 'ltr', placeholder: 'SA00 0000 0000 0000 0000 0000' },
        t('يُحفظ مشفرًا ويظهر مقنعًا دائمًا', 'Stored encrypted and always shown masked')),
      h('button', { class: 'btn btn-primary', type: 'submit' }, t('حفظ البيانات البنكية', 'Save bank details')));
    bankForm.addEventListener('submit', function (ev) { ev.preventDefault(); var fd = new FormData(bankForm);
      api('PUT', '/wallet/payout-details', { beneficiary_name: fd.get('beneficiary_name'), bank_name: fd.get('bank_name'), iban: fd.get('iban') })
        .then(function () { ME.payout_details_set = true; toast(t('حُفظت البيانات البنكية', 'Bank details saved'));
          var cur = document.getElementById('aff-bank-cur');
          if (cur) cur.textContent = t('الحالي: ', 'Current: ') + fd.get('beneficiary_name') + ' · ' + fd.get('bank_name') + ' · ••••' + String(fd.get('iban') || '').replace(/\s+/g, '').slice(-4);
          var ib = bankForm.querySelector('[name="iban"]'); if (ib) { ib.value = ''; ib.placeholder = '••••' + String(fd.get('iban') || '').replace(/\s+/g, '').slice(-4); }
          refreshAccountState(); })
        .catch(function (e) { toast(e.message, 'bad'); }); });
    // Tabs with missing-data alerts (owner 6.121)
    var TABS = [
      ['personal', t('البيانات الشخصية', 'Personal details'), IC.user],
      ['bank', t('البيانات البنكية', 'Bank details'), IC.bank],
      ['contract', t('العقد', 'Contract'), IC.shield],
      ['security', t('الأمان', 'Security'), IC.lock]
    ];
    var panels = {};
    panels.personal = h('div', { class: 'aff-acct-panel', role: 'tabpanel', id: 'aff-acct-panel-personal', 'aria-labelledby': 'aff-acct-tab-personal', tabindex: '0' },
      sectionCard(t('معلوماتي الشخصية', 'My personal information'), t('البيانات التي سجلت بها في البرنامج', 'The details you registered with'), null,
        h('dl', { class: 'aff-info' }, infoRows.map(function (r) { return h('div', null, h('dt', null, r[0]), h('dd', null, String(r[1]))); }))),
      sectionCard(t('بياناتي', 'My details'), null, null, form));
    panels.bank = h('div', { class: 'aff-acct-panel', role: 'tabpanel', id: 'aff-acct-panel-bank', 'aria-labelledby': 'aff-acct-tab-bank', tabindex: '0' },
      sectionCard(t('بياناتي البنكية', 'My bank details'), t('الحساب الذي نحوّل إليه مستحقاتك وعمولاتك', 'The account we transfer your earnings to'), null, bankForm));
    panels.contract = h('div', { class: 'aff-acct-panel', role: 'tabpanel', id: 'aff-acct-panel-contract', 'aria-labelledby': 'aff-acct-tab-contract', tabindex: '0' });
    panels.security = h('div', { class: 'aff-acct-panel', role: 'tabpanel', id: 'aff-acct-panel-security', 'aria-labelledby': 'aff-acct-tab-security', tabindex: '0' },
      sectionCard(t('الأمان', 'Security'), t('كلمة مرور حسابك في بوابة المسوّق', 'Your partner portal password'), null, pw));
    var tabBtns = {};
    var progressFill = h('i', { class: 'aff-acct-progress-fill' });
    var progressText = h('span', { class: 'aff-acct-progress-t' });
    var missingChips = h('div', { class: 'aff-acct-missing' });
    var progressCard = h('section', { class: 'aff-acct-progress', 'aria-live': 'polite' },
      h('div', { class: 'aff-acct-progress-head' },
        h('b', null, t('اكتمال ملفك', 'Profile completeness')), progressText),
      h('div', { class: 'aff-acct-progress-bar', role: 'progressbar', 'aria-label': t('اكتمال ملفك', 'Profile completeness'),
        'aria-valuemin': '0', 'aria-valuemax': '100' }, progressFill),
      missingChips);
    var tablist = h('div', { class: 'aff-acct-tabs', role: 'tablist', 'aria-label': t('أقسام حسابي', 'Account sections') });
    var current = TABS.some(function (x) { return x[0] === initialTab; }) ? initialTab : 'personal';
    function selectTab(id, focus) {
      current = id;
      TABS.forEach(function (x) {
        var on = x[0] === id;
        tabBtns[x[0]].classList.toggle('on', on);
        tabBtns[x[0]].setAttribute('aria-selected', on ? 'true' : 'false');
        tabBtns[x[0]].tabIndex = on ? 0 : -1;
        panels[x[0]].hidden = !on;
      });
      try { history.replaceState(null, '', '#account/' + id); } catch (e) {}
      if (focus) tabBtns[id].focus();
    }
    TABS.forEach(function (x, i) {
      var b = h('button', { type: 'button', class: 'aff-acct-tab', role: 'tab', id: 'aff-acct-tab-' + x[0],
        'aria-controls': 'aff-acct-panel-' + x[0], 'data-tab': x[0],
        onclick: function () { selectTab(x[0]); } },
        svgIcon(x[2], 'lpx-ai aff-ic'), h('span', null, x[1]), h('span', { class: 'aff-acct-tab-badge' }));
      b.addEventListener('keydown', function (ev) {
        var dir = EN ? 1 : -1, next = null;
        if (ev.key === 'ArrowRight') next = (i + dir + TABS.length) % TABS.length;
        else if (ev.key === 'ArrowLeft') next = (i - dir + TABS.length) % TABS.length;
        else if (ev.key === 'Home') next = 0;
        else if (ev.key === 'End') next = TABS.length - 1;
        if (next != null) { ev.preventDefault(); selectTab(TABS[next][0], true); }
      });
      tabBtns[x[0]] = b; tablist.appendChild(b);
    });
    function refreshAccountState() {
      var m = accountMissing(ME);
      var total = 0, done = 0;
      // completion units: personal fields present, bank task, contract task
      var units = [['personal', 3 + (ME.account_type && ME.account_type !== 'individual' ? 1 : 0)], ['bank', 1], ['contract', 1]];
      units.forEach(function (u) { total += u[1]; done += u[1] - Math.min(u[1], m[u[0]].length); });
      var pct = total ? Math.round(done / total * 100) : 100;
      progressFill.style.width = pct + '%';
      progressCard.querySelector('.aff-acct-progress-bar').setAttribute('aria-valuenow', String(pct));
      var missingTotal = accountMissingTotal(ME);
      progressText.textContent = pct + '% · ' + (missingTotal
        ? t('تبقى ', 'Remaining: ') + missingTotal + t(' من النواقص لإكمال ملفك', ' item(s) to complete your profile')
        : t('ملفك مكتمل، أحسنت ✓', 'Your profile is complete ✓'));
      TABS.forEach(function (x) {
        var slot = tabBtns[x[0]].querySelector('.aff-acct-tab-badge');
        clear(slot); slot.appendChild(missingBadge(m[x[0]].length));
        tabBtns[x[0]].classList.toggle('has-missing', m[x[0]].length > 0);
      });
      clear(missingChips);
      TABS.forEach(function (x) {
        m[x[0]].forEach(function (label) {
          missingChips.appendChild(h('button', { type: 'button', class: 'aff-acct-chip',
            onclick: function () { selectTab(x[0]); panels[x[0]].scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
            h('span', { class: 'aff-tab-alert aff-tab-alert-sm', 'aria-hidden': 'true' }, '!'), label));
        });
      });
    }
    body.appendChild(progressCard);
    body.appendChild(tablist);
    TABS.forEach(function (x) { body.appendChild(panels[x[0]]); });
    selectTab(current);
    refreshAccountState();
    contractSection(panels.contract, function () { ME.contract_signed = true; ME.needs_terms = false; refreshAccountState(); });
  }

  // Electronic affiliate agreement (owner 6.113, refined 6.119): operative
  // agreement + annexed program terms, full ID reflection in the marketer's
  // own contract, animated success state, then print/download as PDF.
  function contractSection(body, onSigned) {
    var slot = h('div', { class: 'aff-contract-slot' }, skeleton(3));
    body.appendChild(sectionCard(t('عقد اتفاقية التسويق بالعمولة', 'Affiliate marketing agreement'),
      t('عقدك الإلكتروني مع شركة ان اكس سوليوشنز', 'Your electronic contract with NX Solutions'), { id: 'aff-account-contract' }, slot));
    Promise.all([api('GET', '/contract'), api('GET', '/options').catch(function () { return { countries: [] }; })]).then(function (res) {
      var d = res[0], countries = res[1].countries || [];
      var cur = bankCur(d); var bc = document.getElementById('aff-bank-cur'); if (bc) bc.textContent = cur;
      clear(slot);
      var signed = d.contract;
      var natName = function (iso) { try { return new Intl.DisplayNames([EN ? 'en' : 'ar'], { type: 'region' }).of(iso); } catch (e) { return iso; } };
      var IDT = { national_id: t('هوية وطنية', 'National ID'), iqama: t('إقامة', 'Iqama'), passport: t('جواز سفر', 'Passport') };
      var fmtDateTime = function (v) { return v ? new Date(v).toLocaleString(EN ? 'en-GB' : 'ar-SA-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' }) : '…………'; };
      var values = {
        company_name: EN ? d.company.name_en : d.company.name_ar,
        marketer_name: d.profile.display_name || '…………',
        marketer_code: d.profile.code || '…………',
        nationality: signed ? natName(signed.nationality) : '…………',
        id_type: signed ? IDT[signed.id_type] : '…………',
        id_number: signed ? signed.id_number : '…………',
        signed_date: signed ? fmtDateTime(signed.signed_at) : t('يُثبت آليًا عند التفعيل والتوقيع', 'Recorded automatically on activation and signing'),
        terms_version: signed ? signed.terms_version : (d.terms ? d.terms.version : '—')
      };
      function tokenText(str) {
        var out = []; var re = /\{\{(company_name|marketer_name|marketer_code|nationality|id_type|id_number|signed_date|terms_version)\}\}/g;
        var last = 0, m;
        while ((m = re.exec(String(str || ''))) !== null) {
          if (m.index > last) out.push(String(str).slice(last, m.index));
          out.push(h('span', { class: 'aff-contract-field', 'data-token': m[1], dir: m[1] === 'id_number' || m[1] === 'marketer_code' ? 'ltr' : null }, values[m[1]]));
          last = m.index + m[0].length;
        }
        if (last < String(str || '').length) out.push(String(str).slice(last));
        return out;
      }
      function clauseList(text) {
        return String(text || '').split(/\n\s*\n/).filter(Boolean).map(function (para, i) {
          var lines = para.split('\n'); var head = lines[0].replace(/^#+\s*/, '');
          return h('div', { class: 'aff-clause' }, h('span', { class: 'aff-clause-n' }, String(i + 1)),
            h('div', null, h('h4', null, tokenText(head)), lines.slice(1).map(function (l) { return h('p', null, tokenText(l.replace(/^[-*]\s*/, ''))); })));
        });
      }
      var snap = signed && signed.snapshot ? signed.snapshot : null;
      var agreementText = snap ? (EN ? snap.contract_en : snap.contract_ar)
        : (d.contract_text ? (EN ? d.contract_text.en : d.contract_text.ar) : '');
      var termsText = snap ? (EN ? snap.terms_en : snap.terms_ar)
        : (d.terms ? (EN ? d.terms.en : d.terms.ar) : '');
      var fNat = h('span', { class: 'aff-contract-field', 'data-token': 'nationality' }, values.nationality);
      var fType = h('span', { class: 'aff-contract-field', 'data-token': 'id_type' }, values.id_type);
      var fNum = h('span', { class: 'aff-contract-field', dir: 'ltr', 'data-token': 'id_number' }, values.id_number);
      var meta = h('p', { id: 'aff-contract-meta' });
      var execDate = h('span', { class: 'aff-contract-field', 'data-token': 'signed_date' }, values.signed_date);
      function refreshMeta() {
        meta.textContent = t('إصدار العقد والشروط ', 'Agreement and terms version ') + values.terms_version +
          (signed ? t(' · تاريخ التوقيع والاعتماد: ', ' · Signing and approval date: ') + fmtDateTime(signed.signed_at)
                  : t(' · بانتظار التفعيل والتوقيع', ' · Awaiting activation and signing'));
      }
      function refreshTokens() {
        slot.querySelectorAll('[data-token]').forEach(function (el) { el.textContent = values[el.getAttribute('data-token')]; });
        refreshMeta();
      }
      var doc = h('article', { class: 'aff-contract', id: 'aff-contract-doc' },
        h('header', { class: 'aff-contract-head' },
          h('img', { class: 'aff-contract-logo', src: '/assets/images/logo-white.png', alt: 'NX Solutions', onerror: function (e) { e.target.remove(); } }),
          h('div', null, h('h3', null, t('عقد اتفاقية التسويق بالعمولة', 'Affiliate Marketing Agreement')), meta)),
        h('div', { class: 'aff-parties' },
          h('div', { class: 'aff-party' }, h('span', { class: 'aff-party-k' }, t('الطرف الأول', 'First party')),
            h('b', null, EN ? d.company.name_en : d.company.name_ar),
            h('p', null, (EN ? d.company.city_en : d.company.city_ar) + ' · ' + d.company.site + ' · ' + d.company.email)),
          h('div', { class: 'aff-party' }, h('span', { class: 'aff-party-k' }, t('الطرف الثاني (المسوّق)', 'Second party (marketer)')),
            h('b', null, d.profile.display_name),
            h('p', null, [d.profile.email, d.profile.phone, d.profile.code ? t('كود الإحالة ', 'Code ') + d.profile.code : null].filter(Boolean).join(' · ')),
            h('p', null, t('الجنسية: ', 'Nationality: '), fNat, ' · ', t('نوع الهوية: ', 'ID type: '), fType, ' · ', t('رقم الهوية: ', 'ID number: '), fNum))),
        h('div', { class: 'aff-clauses' }, clauseList(agreementText)),
        h('div', { class: 'aff-contract-annex' },
          h('h3', null, t('ملحق العقد: شروط برنامج التسويق بالعمولة', 'Agreement annex: affiliate program terms')),
          h('p', null, t('الإصدار ', 'Version ') + values.terms_version + t('، وهو جزء لا يتجزأ من هذا العقد.', ', an integral part of this agreement.'))),
        h('div', { class: 'aff-clauses aff-clauses-annex' }, clauseList(termsText)),
        h('div', { class: 'aff-contract-exec' },
          h('div', null, h('span', null, t('الطرف الأول', 'First party')), h('b', null, EN ? d.company.name_en : d.company.name_ar),
            h('p', null, t('معتمد إلكترونيًا من نظام الشركة', 'Electronically approved by the company system'))),
          h('div', null, h('span', null, t('الطرف الثاني (المسوّق)', 'Second party (marketer)')), h('b', null, d.profile.display_name),
            h('p', null, t('رقم الهوية: ', 'ID number: '), h('span', { class: 'aff-contract-field', dir: 'ltr', 'data-token': 'id_number' }, values.id_number))),
          h('div', { class: 'aff-contract-exec-date' }, h('span', null, t('تاريخ التوقيع والاعتماد', 'Signing and approval date')), execDate)),
        h('footer', { class: 'aff-contract-foot' },
          h('p', { class: 'aff-contract-seal' }, svgIcon(IC.shield, 'lpx-ai aff-ic'),
            t('هذا العقد إلكتروني معتمد وصادر من موقع النظام الإلكتروني لشركة ان اكس سوليوشنز ولا يحتاج توقيع.',
              'This is a certified electronic contract issued from the NX Solutions electronic system website and requires no signature.')),
          h('p', null, (EN ? d.company.name_en : d.company.name_ar) + ' · ' + (EN ? d.company.city_en : d.company.city_ar) + ' · ' + d.company.site + ' · ' + d.company.email)));
      var successSlot = h('div', { class: 'aff-contract-success-slot', 'aria-live': 'polite' });
      var actions = h('div', { class: 'aff-row aff-contract-actions' });
      function updateJump() {
        var btn = document.getElementById('aff-contract-jump-btn');
        var txt = document.getElementById('aff-contract-jump-text');
        if (!btn || !signed) return;
        clear(btn); btn.appendChild(svgIcon(IC.shield, 'lpx-ai aff-ic'));
        btn.appendChild(document.createTextNode(t('عقد التسويق بالعمولة: مفعّل وموقّع', 'Affiliate contract: active and signed')));
        if (txt) txt.textContent = t('عقدك مفعّل وموقّع، ويمكنك تحميله PDF من قسم العقد. ', 'Your contract is active and signed; download it as PDF from the contract section. ');
      }
      function showSuccess() {
        clear(successSlot);
        successSlot.appendChild(h('div', { class: 'aff-contract-success', role: 'status' },
          h('span', { class: 'aff-contract-success-ic' }, svgIcon(IC.check)),
          h('div', null, h('b', null, t('تم تفعيل العقد وتوقيعه بنجاح', 'The contract has been activated and signed successfully')),
            h('p', null, t('اعتمد العقد إلكترونيًا بتاريخ ', 'Electronically approved on ') + fmtDateTime(signed.signed_at) +
              t('، وأصبح متاحًا للتحميل PDF. لم تعد هناك حاجة لأي إجراء توقيع إضافي.', '. It is now available to download as PDF, and no further signing action is needed.')))));
      }
      function renderActions() {
        clear(actions);
        if (signed) {
          actions.appendChild(h('span', { class: 'aff-badge active' }, t('العقد مفعّل وموقّع ✓', 'Contract active and signed ✓')));
          actions.appendChild(h('button', { class: 'btn btn-primary aff-sm', type: 'button', onclick: function () { printContract(doc); } },
            t('تحميل العقد PDF', 'Download contract PDF')));
          updateJump();
          return;
        }
        var signBtn = h('button', { class: 'btn btn-primary', type: 'button' }, svgIcon(IC.shield, 'lpx-ai aff-ic'), t('تفعيل وتوقيع العقد', 'Activate and sign the contract'));
        actions.appendChild(signBtn);
        var signForm = h('form', { class: 'aff-form aff-sign-form', hidden: true });
        var natSel = h('select', { name: 'nationality', class: 'aff-select' },
          [{ iso: 'SA' }].concat(countries.filter(function (c) { return c.iso !== 'SA'; })).map(function (c) {
            return h('option', { value: c.iso }, natName(c.iso)); }));
        natSel.value = 'SA';
        var typeSel = h('select', { name: 'id_type', class: 'aff-select' },
          Object.keys(IDT).map(function (k) { return h('option', { value: k }, IDT[k]); }));
        var numIn = h('input', { name: 'id_number', dir: 'ltr', autocomplete: 'off', maxlength: 10,
          inputmode: 'numeric', pattern: '[0-9]{10}', placeholder: '1xxxxxxxxx', 'aria-describedby': 'aff-id-help' });
        var counter = h('span', { class: 'aff-id-count', dir: 'ltr' }, '0/10');
        function sanitise() {
          var v = numIn.value.replace(/[\s-]/g, '');
          v = typeSel.value === 'passport' ? v.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : v.replace(/\D/g, '');
          numIn.value = v.slice(0, 10);
          counter.textContent = numIn.value.length + '/10';
        }
        function reflect() {
          sanitise();
          values.nationality = natName(natSel.value);
          values.id_type = IDT[typeSel.value];
          values.id_number = numIn.value || '…………';
          refreshTokens();
        }
        function tuneIdField() {
          var passport = typeSel.value === 'passport';
          numIn.setAttribute('inputmode', passport ? 'text' : 'numeric');
          numIn.setAttribute('pattern', passport ? '[A-Za-z0-9]{5,10}' : '[0-9]{10}');
          numIn.setAttribute('placeholder', passport ? 'A1234567' : (typeSel.value === 'iqama' ? '2xxxxxxxxx' : '1xxxxxxxxx'));
          reflect();
        }
        natSel.addEventListener('change', reflect);
        typeSel.addEventListener('change', tuneIdField);
        numIn.addEventListener('input', reflect);
        signForm.appendChild(h('div', { class: 'lpx-grid2' },
          h('div', { class: 'aff-f' }, h('label', null, t('الجنسية', 'Nationality')), natSel),
          h('div', { class: 'aff-f' }, h('label', null, t('نوع الهوية', 'ID type')), typeSel)));
        signForm.appendChild(h('div', { class: 'aff-f' }, h('label', null, t('رقم الهوية', 'ID number')),
          h('div', { class: 'aff-id-wrap' }, numIn, counter),
          h('small', { class: 'aff-note', id: 'aff-id-help' },
            t('عشر خانات كحد أقصى، ويظهر الرقم كما أدخلته داخل عقدك. يُحفظ مشفرًا في النظام.',
              'Ten characters maximum. The number appears exactly as entered in your contract and is stored encrypted.'))));
        var submit = h('button', { class: 'btn btn-primary', type: 'submit' }, t('تأكيد التفعيل والتوقيع', 'Confirm activation and signing'));
        signForm.appendChild(submit);
        signBtn.addEventListener('click', function () {
          signForm.hidden = false; signBtn.hidden = true; reflect();
          signForm.scrollIntoView({ behavior: 'smooth', block: 'center' }); numIn.focus();
        });
        signForm.addEventListener('submit', function (ev) {
          ev.preventDefault(); busy(submit, true);
          api('POST', '/contract/sign', { nationality: natSel.value, id_type: typeSel.value, id_number: numIn.value })
            .then(function (r) {
              signed = r.contract;
              values.nationality = natName(signed.nationality);
              values.id_type = IDT[signed.id_type];
              values.id_number = signed.id_number;
              values.signed_date = fmtDateTime(signed.signed_at);
              values.terms_version = signed.terms_version;
              refreshTokens();
              signForm.remove(); signBtn.remove();
              renderActions(); showSuccess(); if (onSigned) onSigned();
              toast(t('تم تفعيل العقد وتوقيعه بنجاح', 'The contract has been activated and signed successfully'));
              successSlot.scrollIntoView({ behavior: 'smooth', block: 'center' });
            })
            .catch(function (e) { busy(submit, false); toast(e.message, 'bad'); });
        });
        actions.appendChild(signForm);
      }
      refreshMeta();
      slot.appendChild(successSlot); slot.appendChild(actions); slot.appendChild(doc);
      renderActions();
    }).catch(function (e) { clear(slot); slot.appendChild(h('p', { class: 'aff-note' }, e.message)); });
    function bankCur(d) { return d.payout_details
      ? t('الحالي: ', 'Current: ') + d.payout_details.beneficiary_name + ' · ' + d.payout_details.bank_name + ' · ' + d.payout_details.iban_masked
      : t('لم تُدخل بياناتك البنكية بعد.', 'No bank details entered yet.'); }
    function printContract(doc) {
      var w = window.open('', '_blank'); if (!w) { window.print(); return; }
      w.document.write('<!doctype html><html lang="' + (EN ? 'en' : 'ar') + '" dir="' + (EN ? 'ltr' : 'rtl') + '"><head><meta charset="utf-8"><title>' +
        t('عقد اتفاقية التسويق بالعمولة - NX Solutions', 'Affiliate Marketing Agreement - NX Solutions') + '</title><link rel="stylesheet" href="/affiliate/_a/affiliate.css"></head><body class="aff-print">' +
        doc.outerHTML + '<script>window.onload=function(){window.print()}<\/script></body></html>');
      w.document.close();
    }
  }

  ({ register: viewRegister, login: viewLogin, forgot: viewForgot, reset: viewReset, verify: viewVerify, dashboard: viewDashboard })[VIEW]();
})();
