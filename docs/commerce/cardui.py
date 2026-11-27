# -*- coding: utf-8 -*-
"""اللابتوب الصغير على طرف كل كرت في /solutions/.

لكل حل: شاشة لابتوب مائلة مقصوصة بحافة الكرت، داخلها **نظامه هو** —
شريط علوي وقائمة جانبية بأسماء شاشاته الحقيقية وجدول أو رسم بمحتوى واقعي —
وحولها ثلاثة إشعارات تتناوب.

الواجهة تُرسم بمقاس ٤٨٠×٣٠٠ بخطّ مقروء ثم تُصغَّر بـ transform إلى مقاس
الشاشة. هكذا تبدو كلقطة حقيقية مصغَّرة، لا كأشكال مجرّدة، ويبقى تحريرها
ممكنًا بمقاس إنساني.

تمرّ من هنا كروت التجارة المولّدة (solutions_index.py) والكرتان المكتوبان
يدويًا معًا، فلا تفترق النسختان.
"""

# ── لبنات الواجهة ──────────────────────────────────────────────────────

def _nav(*items):
    """القائمة الجانبية؛ أول عنصر هو النشط."""
    return ''.join(
        f'<span class="{"on" if i == 0 else ""}">{t}</span>' for i, t in enumerate(items))


def _kpi(*cells):
    return ('<span class="ux-k">'
            + ''.join(f'<span><em>{lbl}</em><b>{val}</b></span>' for lbl, val in cells)
            + '</span>')


def _table(head, rows):
    th = ''.join(f'<span class="c{i+1}">{h}</span>' for i, h in enumerate(head))
    out = [f'<span class="ux-th">{th}</span>']
    for cells, chip in rows:
        tds = ''.join(f'<span class="c{i+1}">{c}</span>' for i, c in enumerate(cells))
        cl, txt = chip
        out.append(f'<span class="ux-tr">{tds}<span class="ux-c {cl}">{txt}</span></span>')
    return f'<span class="ux-t">{"".join(out)}</span>'


def _chart(*heights):
    bars = ''.join(
        f'<i class="g" style="--h:{h[1:]}"></i>' if str(h).startswith('g') else f'<i style="--h:{h}"></i>'
        for h in heights)
    return f'<span class="ux-ch">{bars}</span>'


def _split(widths, labels):
    seg = ''.join(f'<i style="--w:{w}"></i>' for w in widths)
    lg = ''.join(f'<span><i></i>{l}</span>' for l in labels)
    return f'<span class="ux-sp">{seg}</span><span class="ux-lg">{lg}</span>'


def _cal(n, filled, hot=(), dim=()):
    out, k = [], 0
    for i in range(n):
        cls = 'h' if i in hot else ('f' if i in filled else ('d' if i in dim else ''))
        style = ''
        if cls in ('f', 'h'):
            style = f' style="--i:{k}"'
            k += 1
        out.append(f'<i class="{cls}"{style}></i>')
    return f'<span class="ux-cal">{"".join(out)}</span>'


def _steps(*items):
    out, k = [], 0
    for txt, done in items:
        style = ''
        if done:
            style = f' style="--i:{k}"'
            k += 1
        out.append(f'<span class="{"f" if done else ""}"{style}>{txt}</span>')
    return f'<span class="ux-ck">{"".join(out)}</span>'


def _head(title, note=''):
    e = f'<em>{note}</em>' if note else ''
    return f'<span class="ux-h">{title}{e}</span>'


PLATE_IMG = ('<img src="/assets/images/plate-market-plate.svg?v=118" alt="" '
             'width="930" height="200" loading="lazy" decoding="async">')


def _stage(kind, notes, nav, main, find):
    nt = ''.join(f'<span class="pc-nt {cls}" style="--d:{i * 2.4:.1f}s">{txt}</span>'
                 for i, (cls, txt) in enumerate(notes))
    return (f'<span class="pc-ui" data-ui="{kind}" aria-hidden="true">{nt}'
            f'<span class="lap"><span class="lap-scr"><span class="scr"><span class="ux">'
            f'<span class="ux-top"><span class="ux-logo"></span>'
            f'<span class="ux-find">{find}</span><span class="ux-av"></span></span>'
            f'<span class="ux-body"><span class="ux-nav">{nav}</span>'
            f'<span class="ux-main">{main}</span></span>'
            f'</span></span></span><span class="lap-base"></span></span></span>')


# ── الاثنا عشر ─────────────────────────────────────────────────────────

def ui(slug, lang):
    ar = lang == 'ar'
    T = lambda a, e: a if ar else e
    R = T('﷼', 'SAR')
    FIND = T('ابحث…', 'Search…')

    if slug == 'plate-market':
        return _stage('auction', [
            ('b', T('مزايدة جديدة · ١٨٦٬٤٠٠ ﷼', 'New bid · SAR 186,400')),
            ('y', T('١٨ مزايدًا الآن', '18 bidders live')),
            ('', T('يغلق بعد ٢:٤١', 'Closes in 2:41')),
        ],
            _nav(T('المزادات', 'Auctions'), T('البيع المباشر', 'Direct sale'),
                 T('السوم', 'Offers'), T('المحفظة', 'Wallet'), T('التقارير', 'Reports')),
            _head(T('مزاد مباشر', 'Live auction'), T('يغلق ٢:٤١', 'ends 2:41'))
            + f'<span class="ux-pl">{PLATE_IMG}<span>'
              f'<em>{T("أعلى مزايدة", "Top bid")}</em>'
              f'<b>{T("١٨٦٬٤٠٠", "186,400")} {R}</b></span></span>'
            + _table([T('المزايد', 'Bidder'), T('الوقت', 'Time'), T('المبلغ', 'Amount')], [
                ((T('ف. الغامدي', 'F. Alghamdi'), T('٠٠:٠٤', '00:04'),
                  f'<b>{T("١٨٦٬٤٠٠", "186,400")}</b>'), ('ok', T('الأعلى', 'Leading'))),
                ((T('م. العتيبي', 'M. Alotaibi'), T('٠٠:٣١', '00:31'),
                  f'<b>{T("١٨٤٬٩٠٠", "184,900")}</b>'), ('go', T('مزايدة', 'Bid'))),
                ((T('س. الحربي', 'S. Alharbi'), T('٠١:١٢', '01:12'),
                  f'<b>{T("١٨١٬٠٠٠", "181,000")}</b>'), ('go', T('مزايدة', 'Bid'))),
                ((T('ن. الشمري', 'N. Alshammari'), T('٠٢:٤٠', '02:40'),
                  f'<b>{T("١٧٨٬٥٠٠", "178,500")}</b>'), ('go', T('مزايدة', 'Bid'))),
            ]), FIND)

    if slug == 'delivery':
        return _stage('track', [
            ('b', T('طلب جديد · عطور الريان', 'New order · Riyan Perfumes')),
            ('y', T('مُسح في مركز فرز الرياض', 'Scanned at Riyadh hub')),
            ('', T('سُلّم · تحصيل ٦٠٨ ﷼', 'Delivered · SAR 608 collected')),
        ],
            _nav(T('لوحة التحكّم', 'Dashboard'), T('الشحنات', 'Shipments'),
                 T('المناديب', 'Couriers'), T('مراكز الفرز', 'Hubs'), T('التحصيل', 'Collections')),
            _kpi((T('طلبات اليوم', 'Orders today'), T('٢٤٨', '248')),
                 (T('نجاح التسليم', 'Success'), T('٩٦٪', '96%')),
                 (T('قيد التحصيل', 'In COD'), T('٣١ ألف', '31k')))
            + _table([T('رقم التتبّع', 'Tracking'), T('الوجهة', 'To'), T('التحصيل', 'COD')], [
                (('LX26000000831', T('الرياض', 'Riyadh'), f'<b>{T("٦٠٨", "608")}</b>'),
                 ('ok', T('سُلّم', 'Delivered'))),
                (('LX26000001169', T('الدمام', 'Dammam'), f'<b>{T("٣٤٦", "346")}</b>'),
                 ('go', T('مع المندوب', 'With courier'))),
                (('LX26000000559', T('جدة', 'Jeddah'), '—'),
                 ('wait', T('على الرفوف', 'On shelf'))),
                (('LX26000000419', T('الدمام', 'Dammam'), f'<b>{T("١٧٥", "175")}</b>'),
                 ('bad', T('محاولة فاشلة', 'Attempt failed'))),
                (('LX26000000774', T('أبها', 'Abha'), '—'),
                 ('go', T('بين المراكز', 'In transit'))),
                (('LX26000000912', T('الرياض', 'Riyadh'), f'<b>{T("١٣٠", "130")}</b>'),
                 ('wait', T('بانتظار الاستلام', 'Awaiting pickup'))),
            ]), FIND)

    if slug == 'marketplace':
        return _stage('split', [
            ('b', T('طلب #4812 · ٤٥٠ ﷼', 'Order #4812 · SAR 450')),
            ('', T('البائع ٣٧٨ ﷼', 'Vendor SAR 378')),
            ('y', T('عمولة المنصة ٧٢ ﷼', 'Platform fee SAR 72')),
        ],
            _nav(T('الطلبات', 'Orders'), T('البائعون', 'Vendors'), T('المنتجات', 'Products'),
                 T('العمولات', 'Commissions'), T('التسويات', 'Settlements')),
            _head(T('طلب #4812', 'Order #4812'), T('٤٥٠ ﷼', 'SAR 450'))
            + _split(['84%', '16%'], [T('البائع ٣٧٨', 'Vendor 378'), T('المنصة ٧٢', 'Platform 72')])
            + _table([T('البائع', 'Vendor'), T('القطع', 'Items'), T('الصافي', 'Net')], [
                ((T('متجر أناقة', 'Anaqa Store'), T('٣', '3'), f'<b>{T("٢٤٦", "246")}</b>'),
                 ('ok', T('مدفوع', 'Paid'))),
                ((T('بوتيك لمار', 'Lamar Boutique'), T('١', '1'), f'<b>{T("١٣٢", "132")}</b>'),
                 ('go', T('قيد التسوية', 'Settling'))),
                ((T('مكتبة الرياض', 'Riyadh Books'), T('٢', '2'), f'<b>{T("٩٨", "98")}</b>'),
                 ('ok', T('مدفوع', 'Paid'))),
                ((T('عطور الريان', 'Riyan Perfumes'), T('١', '1'), f'<b>{T("٢١٤", "214")}</b>'),
                 ('ok', T('مدفوع', 'Paid'))),
                ((T('Khobar Fashion', 'Khobar Fashion'), T('٤', '4'), f'<b>{T("٥٢٠", "520")}</b>'),
                 ('wait', T('بانتظار الشحن', 'Awaiting ship'))),
            ]), FIND)

    if slug == 'pay-for-saas':
        return _stage('cols', [
            ('b', T('عملية داخل منتجك', 'Payment inside your product')),
            ('', T('حُصّلت ١٬٢٠٠ ﷼', 'SAR 1,200 captured')),
            ('y', T('عمولتك ٨٤ ﷼', 'Your cut SAR 84')),
        ],
            _nav(T('العمليات', 'Payments'), T('المفاتيح', 'API keys'), T('الويب هوك', 'Webhooks'),
                 T('العمولات', 'Revenue'), T('التقارير', 'Reports')),
            _kpi((T('عمليات اليوم', 'Today'), T('٣١٤', '314')),
                 (T('عمولتك', 'Your cut'), T('٣٬٨٤٠', '3,840')))
            + _chart('38%', '56%', '44%', '72%', 'g90%', '64%', '48%')
            + _table([T('العملية', 'Payment'), T('المتجر', 'Account'), T('المبلغ', 'Amount')], [
                (('pi_8f21c4', T('سدرة', 'Sidra'), f'<b>{T("١٬٢٠٠", "1,200")}</b>'),
                 ('ok', T('ناجحة', 'Succeeded'))),
                (('pi_8f21b7', T('نُهى', 'Nuha'), f'<b>{T("٣٤٠", "340")}</b>'),
                 ('ok', T('ناجحة', 'Succeeded'))),
                (('pi_8f219e', T('ديار', 'Diyar'), f'<b>{T("٨٩٠", "890")}</b>'),
                 ('bad', T('مرفوضة', 'Declined'))),
            ]), FIND)

    if slug == 'services':
        return _stage('escrow', [
            ('b', T('طلب خدمة #220', 'Service request #220')),
            ('y', T('المبلغ محجوز للضمان', 'Funds held in escrow')),
            ('', T('أُفرج عنه بعد الإنجاز', 'Released on completion')),
        ],
            _nav(T('الطلبات', 'Requests'), T('المزوّدون', 'Providers'),
                 T('الحجز الضامن', 'Escrow'), T('النزاعات', 'Disputes'), T('التقارير', 'Reports')),
            _head(T('طلبات تحت الضمان', 'Held in escrow'), T('٩ طلبات', '9 open'))
            + _table([T('الطلب', 'Request'), T('المزوّد', 'Provider'), T('المبلغ', 'Amount')], [
                (('#220', T('ورشة الديار', 'Diyar Works'), f'<b>{T("١٬٤٥٠", "1,450")}</b>'),
                 ('wait', T('محجوز', 'Held'))),
                (('#218', T('تقنية سدرة', 'Sidra Tech'), f'<b>{T("٨٠٠", "800")}</b>'),
                 ('ok', T('أُفرج عنه', 'Released'))),
                (('#214', T('مؤسسة نُهى', 'Nuha Est.'), f'<b>{T("٦٢٠", "620")}</b>'),
                 ('bad', T('نزاع', 'Disputed'))),
                (('#211', T('مكتب هندسي', 'Design Studio'), f'<b>{T("٢٬١٠٠", "2,100")}</b>'),
                 ('wait', T('محجوز', 'Held'))),
                (('#207', T('صيانة الخليج', 'Gulf Maint.'), f'<b>{T("٤٧٠", "470")}</b>'),
                 ('ok', T('أُفرج عنه', 'Released'))),
                (('#203', T('تنسيق حدائق', 'Landscaping'), f'<b>{T("١٬٣٠٠", "1,300")}</b>'),
                 ('ok', T('أُفرج عنه', 'Released'))),
            ]), FIND)

    if slug == 'booking':
        return _stage('cal', [
            ('b', T('حجز جديد · ٧:٣٠ م', 'New booking · 7:30 pm')),
            ('', T('تأكيد تلقائي للعميل', 'Customer auto-confirmed')),
            ('y', T('موعدان متاحان اليوم', '2 slots left today')),
        ],
            _nav(T('التقويم', 'Calendar'), T('الخدمات', 'Services'), T('الموظفون', 'Staff'),
                 T('سياسات الإلغاء', 'Cancellation'), T('العملاء', 'Customers')),
            _head(T('أسبوع ٢٧ نوفمبر', 'Week of 27 Nov'), T('٦ محجوزة', '6 booked'))
            + _cal(28, filled={2, 3, 8, 11, 16, 19, 24}, hot=(12,), dim=(0, 7, 14, 21))
            + _table([T('الموعد', 'Slot'), T('العميل', 'Customer'), T('المبلغ', 'Amount')], [
                ((T('٧:٣٠ م', '7:30 pm'), T('ر. المطيري', 'R. Almutairi'),
                  f'<b>{T("٢٨٠", "280")}</b>'), ('ok', T('مؤكَّد', 'Confirmed'))),
                ((T('٦:٠٠ م', '6:00 pm'), T('د. الفيصل', 'D. Alfaisal'),
                  f'<b>{T("٢٨٠", "280")}</b>'), ('ok', T('مؤكَّد', 'Confirmed'))),
                ((T('٤:١٥ م', '4:15 pm'), T('ن. القحطاني', 'N. Alqahtani'),
                  f'<b>{T("١٩٠", "190")}</b>'), ('go', T('بانتظار الدفع', 'Awaiting pay'))),
            ]), FIND)

    if slug == 'payouts':
        return _stage('payouts', [
            ('b', T('دفعة ١٢ مندوبًا', 'Batch of 12 couriers')),
            ('', T('فهد الغامدي ١٬٢٤٠ ﷼', 'Fahad Alghamdi SAR 1,240')),
            ('y', T('حُوِّلت الدفعة كاملة', 'Batch transferred')),
        ],
            _nav(T('الدفعات', 'Batches'), T('المستفيدون', 'Recipients'),
                 T('الحسابات البنكية', 'Bank accounts'), T('السجل', 'History')),
            _head(T('دفعة اليوم', "Today's batch"), T('١٢ مستفيدًا', '12 recipients'))
            + _table([T('المستفيد', 'Recipient'), T('الآيبان', 'IBAN'), T('المبلغ', 'Amount')], [
                ((T('فهد الغامدي', 'Fahad Alghamdi'), '••٤٧٢١' if ar else '••4721',
                  f'<b>{T("١٬٢٤٠", "1,240")}</b>'), ('ok', T('حُوِّل', 'Sent'))),
                ((T('نورة القحطاني', 'Noura Alqahtani'), '••٩٠٣٨' if ar else '••9038',
                  f'<b>{T("٨٦٠", "860")}</b>'), ('ok', T('حُوِّل', 'Sent'))),
                ((T('ريم المطيري', 'Reem Almutairi'), '••١١٥٤' if ar else '••1154',
                  f'<b>{T("٦٣٠", "630")}</b>'), ('go', T('قيد التحويل', 'Sending'))),
                ((T('ناصر العمري', 'Nasser Alamri'), '••٦٢٨٠' if ar else '••6280',
                  f'<b>{T("٥٩٠", "590")}</b>'), ('ok', T('حُوِّل', 'Sent'))),
                ((T('سارة الزهراني', 'Sara Alzahrani'), '••٣٣١٩' if ar else '••3319',
                  f'<b>{T("٤٤٠", "440")}</b>'), ('ok', T('حُوِّل', 'Sent'))),
                ((T('خالد السبيعي', 'Khaled Alsubaie'), '••٧٧٠٢' if ar else '••7702',
                  f'<b>{T("٣١٠", "310")}</b>'), ('go', T('قيد التحويل', 'Sending'))),
            ]), FIND)

    if slug == 'affiliate':
        return _stage('split', [
            ('b', T('بيعة بكود مسوّق · ٧٨٠ ﷼', 'Sale on a referral code · SAR 780')),
            ('', T('المسوّق ١٤٠ ﷼', 'Affiliate SAR 140')),
            ('y', T('المتجر ٥٤٦ ﷼', 'Merchant SAR 546')),
        ],
            _nav(T('المسوّقون', 'Affiliates'), T('الروابط', 'Links'), T('العمولات', 'Commissions'),
                 T('المدفوعات', 'Payouts'), T('التقارير', 'Reports')),
            _head(T('عملية #9174', 'Sale #9174'), T('٧٨٠ ﷼', 'SAR 780'))
            + _split(['70%', '18%', '12%'],
                     [T('المتجر', 'Merchant'), T('المسوّق', 'Affiliate'), T('المنصة', 'Platform')])
            + _table([T('المسوّق', 'Affiliate'), T('الكود', 'Code'), T('العمولة', 'Cut')], [
                ((T('م. الحارثي', 'M. Alharthi'), 'RM-204', f'<b>{T("١٤٠", "140")}</b>'),
                 ('ok', T('مستحقّة', 'Earned'))),
                ((T('س. الدوسري', 'S. Aldossari'), 'SD-087', f'<b>{T("٩٥", "95")}</b>'),
                 ('go', T('قيد الصرف', 'Pending'))),
                ((T('ل. الشهري', 'L. Alshehri'), 'LS-331', f'<b>{T("٢١٠", "210")}</b>'),
                 ('ok', T('مستحقّة', 'Earned'))),
                ((T('ع. القرني', 'A. Alqarni'), 'AQ-019', f'<b>{T("٦٨", "68")}</b>'),
                 ('ok', T('مستحقّة', 'Earned'))),
                ((T('ن. باوزير', 'N. Bawazir'), 'NB-540', f'<b>{T("١٢٤", "124")}</b>'),
                 ('go', T('قيد الصرف', 'Pending'))),
            ]), FIND)

    if slug == 'franchise':
        return _stage('cols', [
            ('b', T('فرع الرياض ٤٬٢٠٠ ﷼', 'Riyadh branch SAR 4,200')),
            ('', T('فرع جدة ٣٬١٥٠ ﷼', 'Jeddah branch SAR 3,150')),
            ('y', T('رسوم الامتياز ١٬١٠٢ ﷼', 'Franchise fees SAR 1,102')),
        ],
            _nav(T('الفروع', 'Branches'), T('الرسوم', 'Fees'), T('التسويات', 'Settlements'),
                 T('التقارير', 'Reports'), T('العقود', 'Agreements')),
            _kpi((T('الفروع', 'Branches'), T('٧', '7')),
                 (T('رسوم الشهر', 'Fees MTD'), T('١٬١٠٢', '1,102')))
            + _chart('70%', '52%', 'g86%', '41%', '63%', '58%')
            + _table([T('الفرع', 'Branch'), T('المبيعات', 'Sales'), T('الرسوم', 'Fee')], [
                ((T('الرياض — العليا', 'Riyadh — Olaya'), f'<b>{T("٤٬٢٠٠", "4,200")}</b>',
                  f'<b>{T("٢١٠", "210")}</b>'), ('ok', T('مُحصَّلة', 'Collected'))),
                ((T('جدة — الروضة', 'Jeddah — Rawdah'), f'<b>{T("٣٬١٥٠", "3,150")}</b>',
                  f'<b>{T("١٥٨", "158")}</b>'), ('ok', T('مُحصَّلة', 'Collected'))),
                ((T('الدمام — الشاطئ', 'Dammam — Shati'), f'<b>{T("٢٬٦٤٠", "2,640")}</b>',
                  f'<b>{T("١٣٢", "132")}</b>'), ('go', T('قيد التحصيل', 'Due'))),
                ((T('أبها — المنهل', 'Abha — Manhal'), f'<b>{T("١٬٩٨٠", "1,980")}</b>',
                  f'<b>{T("٩٩", "99")}</b>'), ('ok', T('مُحصَّلة', 'Collected'))),
            ]), FIND)

    if slug == 'logistics-pay':
        return _stage('split', [
            ('b', T('إثبات التسليم مؤكَّد', 'Proof of delivery confirmed')),
            ('', T('الناقل ٣٧٢ ﷼', 'Carrier SAR 372')),
            ('y', T('المتجر ١٥٦ ﷼', 'Merchant SAR 156')),
        ],
            _nav(T('الشحنات', 'Shipments'), T('إثبات التسليم', 'Proof of delivery'),
                 T('التوزيع', 'Allocation'), T('التسويات', 'Settlements')),
            _head(T('شحنة LX‑000377', 'Shipment LX‑000377'), T('٦٠٨ ﷼', 'SAR 608'))
            + _split(['62%', '26%', '12%'],
                     [T('الناقل', 'Carrier'), T('المتجر', 'Merchant'), T('المنصة', 'Platform')])
            + _table([T('الطرف', 'Party'), T('الحصة', 'Share'), T('المبلغ', 'Amount')], [
                ((T('ناقل الشرق', 'Sharq Carrier'), T('٦٢٪', '62%'),
                  f'<b>{T("٣٧٢", "372")}</b>'), ('ok', T('أُفرج', 'Released'))),
                ((T('متجر أناقة', 'Anaqa Store'), T('٢٦٪', '26%'),
                  f'<b>{T("١٥٦", "156")}</b>'), ('ok', T('أُفرج', 'Released'))),
                ((T('مركز الفرز', 'Sorting hub'), T('٨٪', '8%'),
                  f'<b>{T("٤٨", "48")}</b>'), ('ok', T('أُفرج', 'Released'))),
                ((T('المنصة', 'Platform'), T('٤٪', '4%'),
                  f'<b>{T("٣٢", "32")}</b>'), ('ok', T('أُفرج', 'Released'))),
            ]), FIND)

    if slug == 'experts':
        return _stage('cols', [
            ('b', T('اشتراك جديد · باقة شهرية', 'New subscription · monthly')),
            ('', T('جلسة استشارية · ٤٥٠ ﷼', 'Consulting session · SAR 450')),
            ('y', T('دخل الشهر ١٣٬٥٠٠ ﷼', 'This month SAR 13,500')),
        ],
            _nav(T('الخبراء', 'Experts'), T('الجلسات', 'Sessions'), T('الاشتراكات', 'Subscriptions'),
                 T('الأرباح', 'Earnings'), T('التقييمات', 'Reviews')),
            _kpi((T('اشتراكات', 'Subscriptions'), T('٨٬٤٠٠', '8,400')),
                 (T('عمليات', 'Transactions'), T('٥٬١٠٠', '5,100')))
            + _chart('46%', 'g74%', '58%', '88%', '52%', '66%')
            + _table([T('الخبير', 'Expert'), T('الجلسات', 'Sessions'), T('الأرباح', 'Earnings')], [
                ((T('د. هند العمري', 'Dr. Hind Alamri'), T('١٤', '14'),
                  f'<b>{T("٤٬٣٠٠", "4,300")}</b>'), ('ok', T('نشِط', 'Active'))),
                ((T('م. بدر الحجي', 'Badr Alhaji'), T('٩', '9'),
                  f'<b>{T("٢٬٧٥٠", "2,750")}</b>'), ('ok', T('نشِط', 'Active'))),
                ((T('أ. لينا صالح', 'Lina Saleh'), T('٦', '6'),
                  f'<b>{T("١٬٩٠٠", "1,900")}</b>'), ('go', T('جلسة قادمة', 'Upcoming'))),
                ((T('د. سامي رشاد', 'Dr. Sami Rashad'), T('٤', '4'),
                  f'<b>{T("١٬٢٠٠", "1,200")}</b>'), ('ok', T('نشِط', 'Active'))),
            ]), FIND)

    if slug == 'market-builder':
        return _stage('blocks', [
            ('b', T('المتجر جاهز', 'Storefront ready')),
            ('', T('المدفوعات مربوطة', 'Payments connected')),
            ('y', T('سوقك يعمل الآن', 'Your market is live')),
        ],
            _nav(T('الإعداد', 'Setup'), T('المتجر', 'Storefront'), T('المدفوعات', 'Payments'),
                 T('الشحن', 'Shipping'), T('الإطلاق', 'Go live')),
            _head(T('إعداد السوق', 'Market setup'), T('٤ من ٥', '4 of 5'))
            + _steps((T('هويتك ونطاقك', 'Brand and domain'), True),
                     (T('البائعون والعمولات', 'Vendors and fees'), True),
                     (T('بوابة المدفوعات', 'Payment gateway'), True),
                     (T('شركات الشحن', 'Shipping carriers'), True),
                     (T('الإطلاق للعموم', 'Public launch'), False)), FIND)

    raise KeyError(f'no card screen defined for {slug!r}')
