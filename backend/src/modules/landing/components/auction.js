'use strict';
/* Auction platform showcase (owner 6.150, 2026-12-22): realistic illustrative
 * simulations cloned from the plate-market solution page — live auction hero,
 * scrolling showcase rail, market/account/deal/wallet/admin screens, rules,
 * plate geometries and revenue calculator. This is the standing standard for
 * offer-page animation: a real product screen, not a wireframe. All figures
 * are illustrative examples, never customer data or results. Server-rendered
 * and readable without JS; landing.js adds the live behaviour. */
const S = require('./shared');
const { T, RICH, HEADING, list, head, esc, inline, icon } = S;

const L = (ctx) => ctx.lang === 'en';
const tx = (ctx, ar, en) => (L(ctx) ? en : ar);

// Saudi plate, drawn as the platform draws it: recessed cells, detached Arabic
// letters, Latin row, emblem block. Simplified geometry, same visual language.
function plate(ar, latin, digits, cls = '') {
  return `<svg class="lp-plate ${cls}" viewBox="0 0 460 120" role="img" aria-label="${esc(ar)} ${esc(digits)}">
<defs><linearGradient id="lppl-${esc(latin)}${esc(digits)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E8ECF1"/></linearGradient></defs>
<rect x="3" y="3" width="454" height="114" rx="14" fill="url(#lppl-${esc(latin)}${esc(digits)})" stroke="#0A1A2F" stroke-width="5"/>
<rect x="14" y="14" width="196" height="42" rx="6" fill="#F4F6F9" stroke="#C9D2DE"/><rect x="220" y="14" width="150" height="42" rx="6" fill="#F4F6F9" stroke="#C9D2DE"/>
<rect x="14" y="64" width="196" height="42" rx="6" fill="#F4F6F9" stroke="#C9D2DE"/><rect x="220" y="64" width="150" height="42" rx="6" fill="#F4F6F9" stroke="#C9D2DE"/>
<rect x="380" y="14" width="66" height="92" rx="6" fill="#144272"/>
<text x="112" y="47" text-anchor="middle" font-size="30" font-weight="700" fill="#0A1A2F">${esc(ar)}</text>
<text x="295" y="47" text-anchor="middle" font-size="30" font-weight="700" fill="#0A1A2F">${esc(digits)}</text>
<text x="112" y="97" text-anchor="middle" font-size="26" font-weight="700" letter-spacing="6" fill="#0A1A2F">${esc(latin)}</text>
<text x="295" y="97" text-anchor="middle" font-size="26" font-weight="700" letter-spacing="4" fill="#0A1A2F">${esc(digits)}</text>
<text x="413" y="52" text-anchor="middle" font-size="15" font-weight="700" fill="#fff">السعودية</text>
<text x="413" y="78" text-anchor="middle" font-size="16" font-weight="700" letter-spacing="2" fill="#fff">KSA</text></svg>`;
}

function auctionBoard(p, ctx) {
  const en = L(ctx);
  return `<figure class="lp-auc-hero" data-lp-auc-hero data-bid="148000" data-step="2500" data-secs="277"
  data-cur="${en ? 'SAR' : 'ريال'}" data-lead="${en ? 'Your bid is highest' : 'مزايدتك هي الأعلى'}"
  data-out="${en ? 'You were outbid' : 'تجاوزك مزايد'}" data-ext="${en ? 'Extended 30s' : 'مدد ٣٠ ثانية'}"
  aria-label="${esc(p.visual_title || tx(ctx, 'مزاد مباشر توضيحي', 'Illustrative live auction'))}">
<div class="lp-auc-stage">${plate('ل و ح', 'LUJ', '2030')}<span class="lp-auc-toast" data-auc-toast hidden></span></div>
<div class="lp-auc-bar">
<span class="lp-auc-live"><i></i>${en ? 'Live auction' : 'مزاد مباشر'}</span>
<span class="lp-auc-clock mono" data-auc-clock>04:37</span>
<span class="lp-auc-bid"><small>${en ? 'Current bid' : 'المزايدة الحالية'}</small><b class="mono" data-auc-bid>148,000</b><small>${en ? 'SAR' : 'ريال'}</small></span>
<button type="button" class="lp-auc-go" data-auc-go disabled>${en ? 'You lead' : 'أنت الأعلى'}</button>
</div>
<figcaption>${esc(p.visual_title || tx(ctx, 'مزاد بعداد وتمديد · بيع مباشر · سوم مغلق · لوحة تحكم كاملة', 'Timed auction with extension · direct sale · sealed offers · full dashboard'))}</figcaption>
</figure>`;
}

const item = { type: 'object', required: ['title'], properties: {
  label: T(50, 1), title: T(90, 2), text: RICH(300), value: T(50, 1), meta: T(90, 1),
  state: { type: 'string', enum: ['gold', 'green', 'sky', 'blue', 'red'] },
  points: list(RICH(160), 6, 0) } };

const screen = (route, who, body) => `<div class="lp-auc-screen"><div class="lp-auc-sbar"><span></span><code>${esc(route)}</code>${who ? `<em>${esc(who)}</em>` : ''}</div><div class="lp-auc-sbody">${body}</div></div>`;
const pill = (t, c = 'sky') => `<span class="lp-auc-pill lp-auc-${c}">${esc(t)}</span>`;
const rows = (items) => `<div class="lp-auc-rows">${items.map(i => `<div class="lp-auc-row"><div><h4>${esc(i.title)}</h4>${i.meta ? `<small class="mono">${esc(i.meta)}</small>` : ''}</div><p>${inline(i.text || '')}</p>${i.value ? `<b class="mono">${esc(i.value)}</b>` : ''}</div>`).join('')}</div>`;

function listingCard(i, ctx, n) {
  const en = L(ctx);
  const plates = [['ر ر', 'RR', '77'], ['ر ر ر', 'RRR', '7'], ['ح ح ح', 'HHH', '999'], ['س ه م', 'SHM', '2400']];
  const pl = plates[n % plates.length];
  return `<article class="lp-auc-lc">${plate(pl[0], pl[1], pl[2])}
<div class="lp-auc-lc-tags">${pill(i.label || i.title, i.state || 'gold')}${i.meta ? pill(i.meta, 'blue') : ''}</div>
<p class="lp-auc-lc-price"><small>${en ? 'Current' : 'الحالية'}</small><b class="mono">${esc(i.value || '')}</b><small>${en ? 'SAR' : 'ريال'}</small></p>
${i.text ? `<p class="lp-auc-lc-t">${inline(i.text)}</p>` : ''}
<span class="lp-auc-lc-go lp-auc-go-${i.state || 'gold'}">${en ? 'View listing' : 'عرض اللوحة'}</span></article>`;
}

function renderVariant(p, s, ctx) {
  const en = L(ctx); const items = p.items || [];
  switch (s.variant) {
    case 'rail': {
      const cells = items.map((i, n) => `<div class="lp-auc-cell"><p class="lp-auc-cell-h"><span class="mono">${String(n + 1).padStart(2, '0')}</span><i class="lp-auc-dot-${i.state || 'gold'}"></i>${esc(i.label || i.title)}</p>${listingCard(i, ctx, n)}</div>`).join('');
      return `<div class="lp-auc-rail" data-lp-auc-rail><button type="button" class="lp-auc-nav" data-auc-prev aria-label="${en ? 'Previous' : 'السابق'}">${icon('arrow')}</button>
<div class="lp-auc-track" data-auc-track tabindex="0">${cells}${cells}</div>
<button type="button" class="lp-auc-nav lp-auc-nav-next" data-auc-next aria-label="${en ? 'Next' : 'التالي'}">${icon('arrow')}</button></div>
<p class="lp-auc-legend"><span><i class="lp-auc-dot-gold"></i>${en ? 'Auction' : 'مزاد'}</span><span><i class="lp-auc-dot-green"></i>${en ? 'Direct sale' : 'بيع مباشر'}</span><span><i class="lp-auc-dot-sky"></i>${en ? 'Sealed offers' : 'سوم'}</span><span><i class="lp-auc-dot-blue"></i>${en ? 'Dashboard' : 'لوحة التحكم'}</span></p>`;
    }
    case 'market':
      return `<div class="lp-auc-grid2">${screen('/market', en ? 'Visitor · no sign-up' : 'زائر · بلا تسجيل',
        `<div class="lp-auc-filters">${items.slice(0, 4).map(i => pill(i.label || i.title, i.state || 'sky')).join('')}</div>
<div class="lp-auc-market">${items.slice(0, 3).map((i, n) => listingCard(i, ctx, n)).join('')}</div>`)}
${screen('/market/L26-00043', en ? 'Live listing' : 'لوحة مباشرة',
        `<div class="lp-auc-filters">${pill(en ? 'Live auction' : 'مزاد مباشر', 'red')}${pill(en ? '9 watching' : '9 يشاهدون الآن', 'sky')}${pill(en ? 'Reserve met' : 'بلغ السعر الاحتياطي', 'green')}</div>
${plate('ل و ح', 'LUJ', '2030')}
<p class="lp-auc-big"><small>${en ? 'Current bid' : 'المزايدة الحالية'}</small><b class="mono">148,000</b><small>${en ? 'SAR · next 150,000 · deposit 7,400 · commission 3,700' : 'ريال · التالية 150,000 · عربونك 7,400 · العمولة 3,700'}</small></p>
<div class="lp-auc-cd" data-lp-auc-cd="2:7:41:18">${['02', '07', '41', '18'].map((v, i) => `<span><b class="mono">${v}</b><small>${(en ? ['day', 'hour', 'min', 'sec'] : ['يوم', 'ساعة', 'دقيقة', 'ثانية'])[i]}</small></span>`).join('')}</div>
<div class="lp-auc-bidrow"><span class="mono">150,000 ${en ? 'SAR' : 'ريال'}</span><span class="lp-auc-go">${en ? 'Bid now' : 'زايد الآن'}</span></div>
<table class="lp-auc-tbl"><tbody>${[['س••• الق•••••', '148,000'], ['م••• الش•••', '142,000'], ['ع••• الد••••', '135,000']].map(r => `<tr><td>${r[0]}</td><td class="mono">${r[1]}</td></tr>`).join('')}</tbody></table>`)}</div>`;
    case 'account':
      return `<div class="lp-auc-grid2">${screen('/account', 'U26-00003',
        `<div class="lp-auc-kpis"><div class="lp-auc-kpi"><small>${en ? 'Wallet available' : 'المتاح في المحفظة'}</small><b class="mono">41,600</b><span>${en ? 'of 49,000 · held 7,400' : 'من 49,000، محجوز 7,400'}</span><span class="lp-auc-split"><i style="width:85%"></i><i style="width:15%"></i></span></div>
<div class="lp-auc-kpi"><small>${en ? 'My listings' : 'لوحاتي المعروضة'}</small><b class="mono">6</b><span>${en ? 'one draft unpublished' : 'منها مسودة واحدة لم تنشر'}</span></div></div>
<h4 class="lp-auc-h4">${en ? 'Needs your action' : 'يحتاج تصرفك'}</h4>
${rows(items.slice(0, 3))}`)}
<div>${rows(items.slice(3, 9))}</div></div>`;
    case 'deal':
      return screen('/account/purchases → S26-00012', en ? 'My purchases' : 'مشترياتي',
        `<p class="lp-auc-escrow"><b>${en ? 'Amount held in escrow by the platform' : 'المبلغ محجوز أمانة لدى المنصة'}</b><span class="mono">148,000 ${en ? 'SAR' : 'ريال'}</span></p>
<ol class="lp-auc-stations">${(en ? ['Order', 'Payment', 'Transfer', 'Confirm', 'Done'] : ['طلب', 'سداد', 'نقل', 'تأكيد', 'تمت']).map((t, i) => `<li class="${i < 2 ? 'is-done' : i === 2 ? 'is-now' : ''}"><i></i><b>${t}</b></li>`).join('')}</ol>
<p class="lp-auc-callout">${inline(items[0] ? items[0].text || items[0].title : '')}</p>
<table class="lp-auc-tbl">${items.slice(1, 6).map(i => `<tr><td>${esc(i.title)}</td><td class="mono">${esc(i.value || '')}</td></tr>`).join('')}</table>`);
    case 'wallet':
      return `<div class="lp-auc-grid2">${screen('/account/wallet', en ? 'Statement' : 'كشف الحساب',
        `<table class="lp-auc-tbl"><thead><tr><th>${en ? 'Entry' : 'البيان'}</th><th>${en ? 'Debit' : 'مدين'}</th><th>${en ? 'Credit' : 'دائن'}</th><th>${en ? 'Balance' : 'الرصيد'}</th></tr></thead>
<tbody>${items.slice(0, 4).map(i => `<tr><td>${esc(i.title)}</td><td class="mono lp-auc-deb">${esc(i.value || '')}</td><td class="mono lp-auc-cre">${esc(i.meta || '')}</td><td class="mono">${esc(i.label || '')}</td></tr>`).join('')}</tbody></table>`)}
<div>${rows(items.slice(4, 10))}</div></div>`;
    case 'admin':
      return `${screen('/admin', en ? 'Independent admin session' : 'جلسة إدارة مستقلة',
        `<div class="lp-auc-kpis">
<div class="lp-auc-kpi"><small>${en ? 'Held in trust now' : 'أمانة في يدك الآن'}</small><b class="mono">412,300</b><span>${en ? 'deal funds held' : 'مبالغ صفقات محبوسة'}</span><span class="lp-auc-split"><i style="width:83%"></i><i style="width:17%"></i></span><span class="mono">86,500 ${en ? 'deposits held' : 'عرابين محجوزة'}</span></div>
<div class="lp-auc-kpi"><small>${en ? 'Live auctions' : 'مزادات جارية'}</small><b class="mono">31</b><span>${en ? '4 ending within an hour' : '4 تنتهي خلال ساعة'}</span></div>
<div class="lp-auc-kpi"><small>${en ? 'Revenue, 7 days' : 'إيرادك في 7 أيام'}</small><b class="mono">28,940</b><span>+19%</span></div>
<div class="lp-auc-kpi"><small>${en ? 'Listings sold' : 'من المعروض يباع'}</small><b class="mono">34%</b><span>6.2 ${en ? 'bidders per auction' : 'مزايدين للمزاد الواحد'}</span></div></div>
<svg class="lp-auc-chart" viewBox="0 0 560 120" aria-hidden="true"><path d="M0 96 C70 88 110 60 170 66 S300 34 370 44 S500 14 560 20" fill="none" stroke="#144272" stroke-width="3"/><path d="M0 96 C70 88 110 60 170 66 S300 34 370 44 S500 14 560 20 L560 120 L0 120 Z" fill="rgba(44,116,179,.14)"/></svg>
<h4 class="lp-auc-h4">${en ? 'Awaiting your decision' : 'بانتظار قرارك'}</h4>
<table class="lp-auc-tbl">${items.slice(0, 3).map(i => `<tr><td class="mono">${esc(i.meta || '')}</td><td>${esc(i.title)}</td><td class="mono">${esc(i.value || '')}</td></tr>`).join('')}</table>`)}
<div class="lp-auc-paths">${items.slice(3, 15).map(i => `<p><code>${esc(i.meta || '')}</code><span><b>${esc(i.title)}</b>${i.text ? ` — ${inline(i.text)}` : ''}</span></p>`).join('')}</div>`;
    case 'rules':
      return `<div class="lp-auc-grid2">${screen('/admin/settings', en ? 'Auction rules' : 'قواعد المزاد',
        `<table class="lp-auc-tbl">${items.slice(0, 7).map(i => `<tr><td>${esc(i.title)}</td><td><b>${esc(i.value || '')}</b></td></tr>`).join('')}</table>
<p class="lp-auc-note">${en ? 'Deposit preview: 10,000 → 1,000 · 50,000 → 2,500 · 250,000 → 12,500' : 'معاينة العربون الآن: 10,000 ← 1,000 · 50,000 ← 2,500 · 250,000 ← 12,500'}</p>`)}
<div>${rows(items.slice(7, 13))}</div></div>`;
    case 'plates': {
      const geo = [['ر س م', 'RSM', '4040'], ['ص ع ى', 'SAE', '7171'], ['ح ح ح', 'HHH', '999'], ['ا ب ح', 'ABH', '1'], ['ق و ل', 'QWL', '22']];
      return `<div class="lp-auc-plates">${items.slice(0, 5).map((i, n) => `<figure class="${n < 3 ? 'is-wide' : ''}">${plate(geo[n][0], geo[n][1], geo[n][2])}<figcaption><b>${esc(i.title)}</b>${i.text ? `<span>${inline(i.text)}</span>` : ''}</figcaption></figure>`).join('')}</div>`;
    }
    case 'calculator':
      return `<div class="lp-auc-calc" data-lp-auc-calc>
<div><h3>${esc(items[0] ? items[0].title : '')}</h3><p>${inline(items[0] ? items[0].text || '' : '')}</p>
${[['deals', en ? 'Completed deals / month' : 'صفقات مكتملة في الشهر', 5, 300, 5, 40], ['avg', en ? 'Average plate value' : 'متوسط قيمة اللوحة', 5000, 300000, 5000, 45000], ['rate', en ? 'Commission rate' : 'نسبة العمولة', 0.5, 10, 0.5, 2.5]].map(f => `
<label class="lp-auc-field"><span>${f[1]}<b class="mono" data-auc-v="${f[0]}">${f[5]}</b></span>
<input type="range" data-auc-in="${f[0]}" min="${f[2]}" max="${f[3]}" step="${f[4]}" value="${f[5]}"></label>`).join('')}
<div class="lp-auc-seg" role="group" aria-label="${en ? 'Commission taken from' : 'تؤخذ من'}">
${[[1, en ? 'Seller' : 'البائع'], [1, en ? 'Buyer' : 'المشتري'], [2, en ? 'Both' : 'كليهما']].map((b, i) => `<button type="button" data-auc-side="${b[0]}" aria-pressed="${i === 2}">${b[1]}</button>`).join('')}</div></div>
<div class="lp-auc-out"><small>${en ? 'Expected monthly revenue' : 'إيراد شهري متوقع'}</small>
<b class="mono" data-auc-month>90,000</b><span>${en ? 'SAR' : 'ريال'}</span>
<p>${en ? 'Per year' : 'وفي السنة'} <b class="mono" data-auc-year>1,080,000</b> ${en ? 'SAR' : 'ريال'}</p>
<small>${en ? 'Estimate before VAT and costs. VAT is charged on your commission only.' : 'تقدير قبل الضريبة والمصاريف. الضريبة تحسب على عمولتك وحدها ولا تعد إيرادا لك.'}</small></div></div>`;
    default: return rows(items);
  }
}

function register(def) {
  def({
    type: 'auction_showcase', category: 'persuasion',
    variants: ['rail', 'market', 'account', 'deal', 'wallet', 'admin', 'rules', 'plates', 'calculator'],
    description: 'Realistic auction-platform simulation cloned from the plate-market solution page (owner 6.150 standing standard): rail = auto-scrolling showcase of listing/wallet/order/admin cards; market = visitor grid + live listing screen; account = wallet/alerts screen beside feature rows; deal = escrow stations + money table; wallet = ledger screen + rows; admin = dashboard KPIs/chart/decisions + admin paths; rules = settings table + security rows; plates = five Saudi plate geometries; calculator = revenue sliders. Figures are illustrative examples, labelled by note, never customer data.',
    schema: { type: 'object', required: ['items'], properties: { eyebrow: T(60), heading: HEADING, intro: RICH(400), note: T(160, 2), items: list(item, 15, 2) } },
    render: (p, s, ctx) => `<div class="wrap lp-auc">${head(p)}${renderVariant(p, s, ctx)}${p.note ? `<p class="lp-auc-note">${esc(p.note)}</p>` : ''}</div>`,
  });
}

module.exports = { register, auctionBoard, plate };
