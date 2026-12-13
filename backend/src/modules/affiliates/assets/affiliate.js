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

  // ---------------- register ----------------
  function viewRegister() {
    var m = page();
    var c = card(t('التقديم على برنامج NX للتسويق بالعمولة', 'Apply to the NX affiliate program'));
    var slot = h('div');
    Promise.all([api('GET', '/options'), api('GET', '/terms')]).then(function (r) {
      var opt = r[0];
      var type = h('select', { name: 'account_type', id: 'a-account_type' }, opt.account_types.map(function (x) { return h('option', { value: x }, TYPES[x]); }));
      var company = input('company_name', t('اسم الشركة أو الجهة', 'Company / institution name'), { autocomplete: 'organization' });
      var sync = function () { company.hidden = type.value === 'individual'; };
      type.addEventListener('change', sync);
      var chans = h('fieldset', { class: 'aff-f aff-chips', 'data-k': 'channels' }, h('legend', null, t('قنوات التسويق التي تستخدمها', 'Your marketing channels')),
        opt.channels.map(function (x) { return h('label', null, h('input', { type: 'checkbox', name: 'channels', value: x }), ' ' + CH[x]); }), h('small', { class: 'aff-err', role: 'alert' }));
      var form = h('form', { class: 'aff-form', novalidate: true },
        input('full_name', t('الاسم الكامل', 'Full name'), { autocomplete: 'name', required: true }),
        input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'email', required: true, dir: 'ltr' }),
        input('phone', t('رقم الجوال', 'Mobile number'), { type: 'tel', autocomplete: 'tel', required: true, dir: 'ltr', placeholder: '05XXXXXXXX' }),
        input('password', t('كلمة المرور', 'Password'), { type: 'password', autocomplete: 'new-password', required: true, minlength: 10 }, t('عشرة أحرف على الأقل', 'At least 10 characters')),
        h('div', { class: 'aff-f', 'data-k': 'account_type' }, h('label', { for: 'a-account_type' }, t('نوع الحساب', 'Account type')), type, h('small', { class: 'aff-err' })),
        company,
        input('country', t('الدولة', 'Country'), { value: EN ? 'Saudi Arabia' : 'السعودية', autocomplete: 'country-name' }),
        chans,
        input('website', t('الموقع الإلكتروني (اختياري)', 'Website (optional)'), { type: 'url', dir: 'ltr', placeholder: 'https://' }),
        input('social_profiles', t('روابط حساباتك (اختياري، رابط في كل سطر)', 'Your profile links (optional, one per line)'), { tag: 'textarea', rows: 2, dir: 'ltr' }),
        input('experience', t('خبرتك في التسويق (اختياري)', 'Your marketing experience (optional)'), { tag: 'textarea', rows: 3 }),
        h('div', { class: 'aff-f aff-check', 'data-k': 'accept_terms' }, h('label', null, h('input', { type: 'checkbox', name: 'accept_terms' }), ' ', t('قرأت ', 'I accept the '), h('a', { href: EN ? '/affiliate/en/terms/' : '/affiliate/terms/', target: '_blank' }, t('شروط البرنامج', 'program terms')), t(' وأوافق عليها', '')), h('small', { class: 'aff-err' })),
        h('div', { class: 'aff-f aff-check', 'data-k': 'accept_privacy' }, h('label', null, h('input', { type: 'checkbox', name: 'accept_privacy' }), ' ', t('أوافق على ', 'I accept the '), h('a', { href: '/' + L + '/legal/privacy/', target: '_blank' }, t('سياسة الخصوصية', 'privacy policy'))), h('small', { class: 'aff-err' })),
        slot,
        h('button', { class: 'btn btn-primary', type: 'submit' }, t('إرسال الطلب', 'Send application')),
        h('p', { class: 'aff-alt' }, t('لديك حساب؟ ', 'Already have an account? '), h('a', { href: '/affiliate/login' + q }, t('تسجيل الدخول', 'Sign in'))));
      sync();
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var fd = new FormData(form); var body = { lang: L, channels: fd.getAll('channels') };
        ['full_name', 'email', 'phone', 'password', 'account_type', 'company_name', 'country', 'website', 'experience'].forEach(function (k) { body[k] = fd.get(k) || ''; });
        body.social_profiles = String(fd.get('social_profiles') || '').split(/\s+/).filter(Boolean);
        body.accept_terms = !!fd.get('accept_terms'); body.accept_privacy = !!fd.get('accept_privacy');
        var btn = form.querySelector('button[type=submit]'); btn.disabled = true; clear(slot);
        api('POST', '/register', body).then(function () {
          clear(c).appendChild(h('h1', null, t('تحقق من بريدك الإلكتروني', 'Check your email')));
          c.appendChild(h('p', null, t('أرسلنا رابط تأكيد إلى ', 'We sent a confirmation link to '), h('strong', { dir: 'ltr' }, body.email), t('. بعد التأكيد يصل طلبك لفريقنا للمراجعة.', '. Once confirmed, your application goes to our team for review.')));
        }).catch(function (e) { btn.disabled = false; errBox(slot, e); fieldErrors(form, e); });
      });
      c.appendChild(form);
    }).catch(function (e) { errBox(slot, e); c.appendChild(slot); });
    m.appendChild(c);
  }

  // ---------------- login / forgot / reset ----------------
  function viewLogin() {
    var m = page(); var c = card(t('دخول المسوقين', 'Affiliate sign in')); var slot = h('div');
    var form = h('form', { class: 'aff-form' },
      input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', autocomplete: 'username', required: true, dir: 'ltr' }),
      input('password', t('كلمة المرور', 'Password'), { type: 'password', autocomplete: 'current-password', required: true }), slot,
      h('button', { class: 'btn btn-primary', type: 'submit' }, t('دخول', 'Sign in')),
      h('p', { class: 'aff-alt' }, h('a', { href: '/affiliate/forgot' + q }, t('نسيت كلمة المرور؟', 'Forgot your password?')), ' · ', h('a', { href: '/affiliate/register' + q }, t('قدّم على البرنامج', 'Apply to the program'))));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var fd = new FormData(form);
      api('POST', '/login', { email: fd.get('email'), password: fd.get('password') }).then(function (r) { location.href = '/affiliate/dashboard' + (r.lang === 'en' ? '?lang=en' : ''); })
        .catch(function (e) { if (e.code === 'email_unverified') e.message = t('أكّد بريدك الإلكتروني أولا من الرابط المرسل إليك.', 'Confirm your email first using the link we sent you.'); if (e.status === 401) e.message = t('البريد أو كلمة المرور غير صحيحة.', 'Wrong email or password.'); if (e.code === 'inactive') e.message = t('الحساب غير مفعّل.', 'This account is not active.'); errBox(slot, e); });
    });
    c.appendChild(form); m.appendChild(c);
  }
  function viewForgot() {
    var m = page(); var c = card(t('استعادة كلمة المرور', 'Forgot your password?')); var slot = h('div');
    var form = h('form', { class: 'aff-form' }, input('email', t('البريد الإلكتروني', 'Email'), { type: 'email', required: true, dir: 'ltr' }), slot, h('button', { class: 'btn btn-primary', type: 'submit' }, t('إرسال رابط الاستعادة', 'Send reset link')));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('POST', '/forgot', { email: new FormData(form).get('email'), lang: L }).then(function () { clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('إذا كان البريد مسجلا لدينا ستصلك رسالة خلال دقائق.', 'If this email is registered, a message will arrive in a few minutes.'))); }).catch(function (e) { errBox(slot, e); });
    });
    c.appendChild(form); m.appendChild(c);
  }
  function viewReset() {
    var m = page(); var c = card(t('اختر كلمة مرور جديدة', 'Choose a new password')); var slot = h('div');
    var form = h('form', { class: 'aff-form' }, input('password', t('كلمة المرور الجديدة', 'New password'), { type: 'password', autocomplete: 'new-password', minlength: 10, required: true }, t('عشرة أحرف على الأقل', 'At least 10 characters')), slot, h('button', { class: 'btn btn-primary', type: 'submit' }, t('حفظ', 'Save')));
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      api('POST', '/reset', { token: root.getAttribute('data-token'), password: new FormData(form).get('password') }).then(function () {
        clear(slot).appendChild(h('div', { class: 'aff-msg' }, t('تم تغيير كلمة المرور. ', 'Your password was changed. '), h('a', { href: '/affiliate/login' + q }, t('سجّل الدخول', 'Sign in'))));
      }).catch(function (e) { errBox(slot, e); });
    });
    c.appendChild(form); m.appendChild(c);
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
      var tabs = [['overview', t('نظرة عامة', 'Overview')], ['library', t('مكتبة التسويق', 'Marketing library')], ['referrals', t('إحالاتي', 'My referrals')], ['commissions', t('عمولاتي', 'My commissions')], ['account', t('حسابي', 'Account')]];
      var cur = (location.hash || '#overview').slice(1);
      if (!tabs.some(function (x) { return x[0] === cur; })) cur = 'overview';
      var head = h('div', { class: 'aff-head' }, h('div', null, h('h1', null, t('مرحبا ', 'Hello ') + me.display_name), me.code ? h('p', null, t('كود الإحالة: ', 'Referral code: '), h('strong', { class: 'aff-code', dir: 'ltr' }, me.code)) : null),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: function () { api('POST', '/logout').then(function () { location.href = '/affiliate/login' + q; }); } }, t('تسجيل الخروج', 'Sign out')));
      m.appendChild(head);
      if (me.status !== 'active') m.appendChild(h('div', { class: 'aff-msg' + (me.status === 'suspended' ? ' bad' : '') }, me.status === 'pending_approval'
        ? t('طلبك قيد المراجعة. ستصلك رسالة عند الموافقة، وبعدها تظهر روابطك هنا.', 'Your application is under review. You will get an email once approved; your links appear here after that.')
        : t('حسابك موقوف حاليا: لا تُنسب زيارات جديدة لروابطك، وتبقى إحالاتك السابقة ظاهرة هنا.', 'Your account is suspended: new visits through your links are not attributed; your past referrals remain visible.')));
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
      if (!r.items.length) { body.appendChild(h('p', null, t('لا توجد حملات متاحة للتسويق حاليا. ستظهر الحملات هنا تلقائيا عند نشرها.', 'No campaigns are open to affiliates right now. They appear here automatically when published.'))); return; }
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
            p.marketing_notes ? h('p', { class: 'aff-notes' }, p.marketing_notes) : null,
            p.commission ? h('p', { class: 'aff-commission' }, t('العمولة: ', 'Commission: ') + p.commission) : null,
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

  ({ register: viewRegister, login: viewLogin, forgot: viewForgot, reset: viewReset, dashboard: viewDashboard })[VIEW]();
})();
