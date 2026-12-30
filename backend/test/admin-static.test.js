'use strict';
/* Static checks on the control panel script (no browser needed). admin.js is one closure, so two
 * function declarations with the same name silently replace each other: the later one wins
 * everywhere. That broke the request page in v1 of analytics 360 (two `visitCard`, owner 6.58). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');

test('admin.js parses', () => { assert.doesNotThrow(() => new Function(SRC)); });

test('admin.js has no duplicate function names in the same scope level', () => {
  // top-level helpers of the panel closure are indented by exactly two spaces
  const names = [...SRC.matchAll(/^ {2}(?:async )?function ([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  assert.deepEqual(dup, [], `duplicate function declarations: ${dup.join(', ')}`);
});

test('sidebar: marketing directly above marketing partners, renamed section (owner 6.95)', () => {
  const nav = SRC.slice(SRC.indexOf('const NAV = ['), SRC.indexOf('const SETTINGS = ['));
  const groups = [...nav.matchAll(/^\s{4}\['([^']+)',/gm)].map(m => m[1]);
  assert.deepEqual(groups, ['المحتوى', 'المبيعات', 'التسويق', 'شركاء التسويق', 'المالية', 'الشركة', 'النظام']);
  assert.doesNotMatch(nav, /\['الشركاء',/, 'old partners section name is gone');
  // routes unchanged
  for (const r of ['#/links', '#/campaigns', '#/analytics', '#/landing-performance', '#/affiliates', '#/referrals', '#/affiliate-program']) {
    assert.ok(nav.includes(`'${r}'`), `route ${r} kept`);
  }
});

test('lead detail: work in the main column, information in the side column, archive last (owner 6.93)', () => {
  const lead = SRC.slice(SRC.indexOf('async function viewLead(id)'), SRC.indexOf('// ---------- forms (M4'));
  assert.match(lead, /تسجيل تواصل/, 'primary log-contact action in the header');
  assert.match(lead, /goLogContact/, 'header action scrolls to the contact form');
  assert.match(lead, /تحويل إلى عميل/, 'convert is a header action');
  assert.ok(lead.indexOf('crmStepper') < lead.indexOf('crmNextStepCard'), 'stepper then next step in the main column');
  assert.ok(lead.indexOf('crmEventCard') < lead.indexOf("tab('timeline'"), 'contact log before the tabs');
  assert.ok(lead.indexOf("tab('timeline'") < lead.indexOf('crmDraftsCard'), 'drafts after the tabs in the main column');
  assert.ok(lead.indexOf('معلومات السجل') < lead.indexOf("' الإدارة'"), 'information before management in the side column');
  assert.ok(lead.indexOf("' الإدارة'") < lead.lastIndexOf("' الأرشفة والحذف'"), 'archive and delete last');
  assert.match(lead, /إغلاق السجل/, 'close actions live in the management card');
  assert.doesNotMatch(lead, /حفظ الحالة/, 'no duplicate stage select card');
  assert.match(SRC, /archivedChip/, 'archived filter chip on the leads page');
  assert.match(SRC, /الأرشفة والحذف/, 'how-it-works explains archive vs delete');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.match(css, /\.ld-layout\{grid-template-columns:minmax\(0,1fr\) 340px\}/);
  assert.match(css, /@media \(max-width:992px\)\{[^}]*\.ld-layout\{grid-template-columns:minmax\(0,1fr\)\}/s, 'side stacks below main');
  assert.match(css, /\.ld-layout \.btn:focus-visible/, 'focus-visible on lead detail controls');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\s*\.ld-layout/, 'reduced motion respected');
  assert.match(css, /\.crm-stepper\{min-width:0\}/, 'stepper fits a phone without horizontal scroll');
});

test('AI settings: blog and social media tab, executor summary there, management with MCP (owner 6.96)', () => {
  assert.match(SRC, /\['platforms', 'المدونة والسوشال ميديا'\]/, 'tab renamed, route key stable');
  assert.doesNotMatch(SRC, /المدونة وBuffer/, 'old tab name gone from the panel');
  assert.match(SRC, /المساعد المنفّذ الحالي للمدونة والسوشال/, 'executor summary on the blog/social tab');
  assert.match(SRC, /إدارة المنفّذ والمرور في اتصالات MCP/, 'summary links back to MCP management');
  assert.match(SRC, /الإدارة هنا لأن المنفّذ اتصال MCP/, 'MCP card explains why management stays there');
});

test('executor scope: shared يشمل/لا يشمل block in both cards, no platform-control confusion (owner 6.97)', () => {
  assert.match(SRC, /يحدد من ينفّذ العمل المجدول فقط، ولا يمنح تحكماً بالمنصة/, 'scope line');
  for (const x of ['مقالات المدونة', 'مشاركة المقالات', 'منشورات السوشال', 'طلبات «إنشاء الآن» ومنها صفحات الهبوط',
    'الإعدادات', 'المستخدمون والمفاتيح', 'المالية', 'تغيير البيانات خارج صلاحيات الاتصال',
    'صلاحيات كل مساعد هي حزمة صلاحيات اتصال MCP الخاصة به']) {
    assert.ok(SRC.includes(x), `scope wording: ${x}`);
  }
  assert.equal((SRC.match(/executorScope\(\)/g) || []).length, 2, 'scope block used in summary and management cards');
  assert.match(SRC, /الإدارة في اتصالات MCP؛ هنا ملخص فقط/, 'summary card is summary only');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.match(css, /\.exec-scope-cols\{display:grid/, 'scope columns styled');
});

test('media library: displayed tab first, orphan tab explained, usage tags, deletion policy (owner 6.100)', () => {
  const iDisp = SRC.indexOf("'الملفات المعروضة'");
  const iOrph = SRC.indexOf("'الملفات اليتيمة'");
  assert.ok(iDisp > 0 && iOrph > iDisp, 'displayed tab before orphan tab');
  assert.match(SRC, /#\/media\?tab=orphans/, 'orphan tab route');
  assert.match(SRC, /لماذا توجد؟/, 'orphan purpose explained');
  assert.match(SRC, /يُحذف تلقائيًا بعد 30 يومًا/, 'scheduled deletion policy stated');
  assert.match(SRC, /تنبيه قبل الحذف بسبعة أيام/, 'owner notice stated');
  assert.match(SRC, /الاحتفاظ بالمحدد/, 'keep action present');
  for (const x of ['صفحة هبوط', 'صفحة أساسية', 'مقال', 'سوشال ميديا']) assert.ok(SRC.includes(x), `usage tag: ${x}`);
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.match(css, /\.media-tag\{/, 'usage tags styled');
});

test('affiliate offers: strict language filter, product-page detail (owner 6.114)', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8');
  assert.doesNotThrow(() => new Function(js), 'affiliate.js parses');
  // root cause guard: display:flex on .aff-item must never beat [hidden] again
  assert.match(css, /\.aff-item\[hidden\][^{]*\{display:none !important\}/, 'hidden guard beats flex');
  const offers = js.slice(js.indexOf('function tabOffers'), js.indexOf('function tabOfferDetail'));
  // owner 6.122 superseded the client-side filter: the header pill is the only switch and the
  // library is fetched strictly in the portal language, so no langFilter/OFFER_LANG_KEY remains
  assert.match(offers, /api\('GET', '\/library\?lang=' \+ L\)/, 'offers fetched in portal language only');
  assert.doesNotMatch(js, /langFilter|OFFER_LANG_KEY|storedOfferLang/, 'no separate offers language switch');
  assert.doesNotMatch(offers, /\.hidden =/, 'cards re-rendered, not hidden-toggled');
  const detail = js.slice(js.indexOf('function tabOfferDetail'), js.indexOf('function tabReferrals'));
  for (const marker of ['aff-od-hero', 'aff-od-rail', 'aff-od-comm', 'sharePanel(p)', 'aff-od-journey']) {
    assert.ok(detail.includes(marker), `detail has ${marker}`);
  }
  assert.match(js, /function sharePanel\(p\)/, 'channel-tabbed share texts');
  assert.match(js, /r\.pairs\[id\]/, 'deep link converts via the library pairs map (owner 6.122)');
  // owner 6.116: texts/materials/contract must be discoverable, never silently absent
  for (const marker of ['aff-od-jump', 'aff-od-texts', 'aff-od-materials', 'aff-account-contract', 'aff-contract-banner']) {
    assert.ok(js.includes(marker), `discoverability marker ${marker}`);
  }
  const pub = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/public.js'), 'utf8');
  assert.match(pub, /content fingerprint/, 'affiliate asset version is a content fingerprint');
});

test('affiliate account tabs with missing-data alerts (owner 6.121)', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8');
  // one completeness source of truth feeding tabs, sidebar and banner
  for (const marker of ['function accountMissing(me)', 'function accountMissingTotal(me)', 'function missingBadge(count)',
    'function contractBanner()', 'aff-acct-tabs', 'aff-acct-progress', 'aff-tab-alert', 'aff-contract-banner',
    "'#account/contract'", 'accountTab', 'refreshAccountState()']) {
    assert.ok(js.includes(marker), `account tabs marker ${marker}`);
  }
  assert.match(js, /payout_details_set \? \[\] :/, 'bank missing from payout flag');
  assert.match(js, /contract_signed && !me\.needs_terms/, 'contract missing until signed current version');
  assert.match(css, /body\.aff-dash-on \.aff-tab-alert\{[^}]*background:#D92D20/, 'red alert badge');
  assert.match(css, /body\.aff-dash-on \.aff-contract-banner\{/, 'overview contract banner styled');
  const overview = js.slice(js.indexOf('function tabOverview'), js.indexOf('function tabOffers'));
  assert.match(overview, /contractBanner\(\)/, 'banner shown on overview');
});

test('affiliate portal sections never hidden by site CSS (owner 6.117)', () => {
  // The dashboard shell loads the main site stylesheet (nx.css) before
  // affiliate.css. nx.css reuses aff-* names for the public program page,
  // including `.aff-panel{display:none}` and `.aff-msg{display:none}`, which
  // hid every portal section card live (account details, contract, offer
  // texts/materials). The portal stylesheet must explicitly outrank them.
  const site = fs.readFileSync(path.join(__dirname, '../../assets/css/nx.css'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.js'), 'utf8');
  for (const cls of ['aff-panel', 'aff-msg']) {
    if (new RegExp(`\\.${cls}\\{[^}]*display:none`).test(site)) {
      assert.match(css, new RegExp(`body\\.aff-dash-on \\.${cls}\\{display:(block|flex)`),
        `portal .${cls} explicitly displayed over site CSS`);
    }
  }
  assert.match(css, /body\.aff-dash-on \[hidden\]\{display:none !important\}/, 'hidden sign form stays hidden until opened');
  // account page renders details + bank + contract; offer detail renders tabs + materials
  const account = js.slice(js.indexOf('function tabAccount'), js.indexOf('function contractSection'));
  for (const marker of ['معلوماتي الشخصية', 'بياناتي البنكية', 'contractSection(panels.contract', 'aff-info']) {
    assert.ok(account.includes(marker), `account has ${marker}`);
  }
  assert.match(js, /signBtn\.addEventListener\('click'/, 'contract sign button opens the form');
  // owner 6.119: ten-character ID, full reflection, success state, PDF, annex
  for (const marker of ['maxlength: 10', "counter.textContent = numIn.value.length + '/10'", 'values.id_number = numIn.value',
    'تم تفعيل العقد وتوقيعه بنجاح', 'aff-contract-success', 'تحميل العقد PDF', 'ملحق العقد: شروط برنامج التسويق بالعمولة',
    'تاريخ التوقيع والاعتماد', 'signForm.remove(); signBtn.remove();']) {
    assert.ok(js.includes(marker), `contract refinement marker ${marker}`);
  }
  assert.doesNotMatch(js, /ينعكس في العقد مقنعًا|Reflected masked/, 'id is no longer masked in own contract');
  const adminJs = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  for (const marker of ['نص عقد اتفاقية التسويق بالعمولة', 'contract_ar: cAr.value', '{{signed_date}}', 'العقود الموقعة سابقًا تحتفظ بلقطتها']) {
    assert.ok(adminJs.includes(marker), `admin contract editor marker ${marker}`);
  }
  const detail = js.slice(js.indexOf('function tabOfferDetail'), js.indexOf('function tabReferrals'));
  for (const marker of ['aff-od-main', 'aff-od-rail', 'sharePanel(p)', 'aff-assets', 'aff-od-grid']) {
    assert.ok(detail.includes(marker), `offer detail has ${marker}`);
  }
});

test('affiliate program page: open offers carousel with images + browse-all (owner 6.118)', () => {
  const page = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/page.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/page.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '../src/modules/landing/assets/landing.js'), 'utf8');
  assert.match(page, /lpx-aff-offers" data-lpx-feat/, 'carousel uses the hub scroll-snap engine');
  assert.match(page, /lpx-feat-track" id="lpx-aff-offers-track"/, 'carousel track');
  assert.match(page, /data-feat-prev/, 'previous arrow');
  assert.match(page, /data-feat-next/, 'next arrow');
  assert.match(page, /data-feat-dot/, 'dots');
  assert.match(page, /تصفح جميع العروض/, 'Arabic browse-all button');
  assert.match(page, /Browse all offers/, 'English browse-all button');
  assert.match(page, /lpx-aff-offers-all/, 'browse-all below the carousel');
  assert.match(page, /card\.cover.*social.*image|image: \(p\.card && p\.card\.cover\)/, 'offer image from card cover or social image');
  assert.match(css, /\.lpx-aff-offers\.is-js \.lpx-feat-nav\{display:flex\}/, 'arrows revealed by JS');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.lpx-aff-offers/, 'reduced motion respected');
  assert.match(js, /data-lpx-feat/, 'carousel behaviour wired');
});

test('email all-events surfaces (owner 6.123): KPIs, filters, campaign stats, recent-event links, customer chips', () => {
  for (const k of ['delayed', 'suppressed', 'scheduled']) {
    assert.ok(SRC.includes(`['${k}',`), `overview KPI tile ${k}`);
    assert.ok(SRC.includes(`['${k}', '`), `message filter ${k}`);
    assert.ok(SRC.includes(`c.stats.${k}`), `campaign card stat ${k}`);
    assert.ok(SRC.includes(`s.${k}`), `campaign detail stat ${k}`);
  }
  assert.ok(SRC.includes("['delivered', 'وصلت']"), 'delivered filter');
  assert.match(SRC, /ردود على الطلبات ومركز المراسلات/, 'replies KPI covers lead replies too');
  // settings recent events: source label + lead/request/message/campaign links + detail, no team-notice assumption
  assert.match(SRC, /e\.source_label/, 'recent events show their source');
  assert.match(SRC, /#\/emails\/\$\{e\.message\.key\}/, 'recent events link to the message');
  assert.match(SRC, /e\.lead \? h\('a', \{ href: `#\/leads\//, 'recent events link to the lead');
  assert.doesNotMatch(SRC, /'إشعار للفريق'/, 'unmatched events are not labelled team notices');
  // scheduled chip + lead timeline email-event title
  assert.match(SRC, /مجدولة لدى Resend/, 'scheduled delivery chip');
  assert.match(SRC, /emEv \? 'حالة البريد'/, 'lead timeline titles email events');
  // customer correspondence already renders delivery chips (verified, owner 6.123)
  const cust = SRC.slice(SRC.indexOf('async function viewCustomer(id)'), SRC.indexOf('const EVT_AR'));
  assert.match(cust, /المراسلات بالبريد/, 'customer correspondence card');
  assert.match(cust, /m\.direction === 'out' \? deliveryChips\(m\)/, 'customer correspondence shows delivery chips');
});

test('partners & finance design layer (owner 6.124): heroes, KPIs, funnels, stacks, timeline', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  for (const fn of ['finHero', 'finFunnel', 'finStack', 'finSection', 'finTimeline', 'avatar']) {
    assert.match(SRC, new RegExp('const ' + fn + ' ='), fn + ' helper exists');
  }
  for (const view of ['viewAffiliates', 'viewAffiliate', 'viewReferrals', 'viewProgram',
    'viewInvoices', 'viewPayments', 'viewCommissions', 'viewPayouts']) {
    const body = SRC.slice(SRC.indexOf('async function ' + view), SRC.indexOf('async function ', SRC.indexOf('async function ' + view) + 10));
    assert.match(body, /finHero|finFunnel|finStack|kpi\(/, view + ' uses the design layer');
  }
  assert.match(SRC, /قمع شركاء التسويق/, 'marketers funnel');
  assert.match(SRC, /رحلة إحالات هذا المسوق/, 'marketer detail funnel');
  assert.match(SRC, /الخط الزمني للحالة/, 'marketer status timeline');
  assert.match(SRC, /تصفية فورية بالمسوق/, 'referrals instant filter');
  assert.match(SRC, /تقدم التحصيل/, 'invoice collection stack');
  assert.match(SRC, /توزيع العمولات المعروضة/, 'commissions distribution stack');
  for (const cls of ['.fin-hero{', '.fin-funnel-r{', '.fin-stack{', '.fin-timeline{', '.fin-avatar{']) {
    assert.ok(css.includes(cls), cls + ' styled');
  }
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.fin-bar i/, 'reduced motion respected');
});

test('boot regression (owner 6.124 fix): shell initials helper is declared under the name its callers use', () => {
  // Renaming initials -> finInitials broke baseShell (topbar avatar) with a
  // ReferenceError on every route, leaving the panel on «جار التحميل…».
  assert.match(SRC, /const initials = \(n\) =>/, 'initials helper declared');
  assert.doesNotMatch(SRC, /finInitials/, 'no orphaned rename remains');
  const calls = (SRC.match(/\binitials\(/g) || []).length;
  assert.ok(calls >= 8, `initials callers present (${calls})`);
});

test('admin UX layer (owner 6.127): palette, stacked toasts, sortable tables, donuts, Phase 1 surfacing', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../src/admin/public/index.html'), 'utf8');
  // asset version bump per repo pattern
  assert.match(html, /admin.js\?v=70/); assert.match(html, /admin\.css\?v=54/);
  // command palette: Ctrl/Cmd+K, permission-filtered pages/settings/actions, RTL-aware keys
  for (const m of ['function openPalette()', 'function paletteItems()', 'nx-cmdk-backdrop', 'tb-cmdk',
    "e.ctrlKey || e.metaKey", "'ArrowDown'", "'ArrowUp'", 'aria-activedescendant', 'طلبات مزعجة للمراجعة والتحرير',
    'إحالات بانتظار الدفع']) assert.ok(SRC.includes(m), `palette marker ${m}`);
  assert.match(SRC, /allowed\(perm\)/, 'palette pages respect permissions');
  assert.match(SRC, /dialog\[open\]/, 'palette never opens under a modal');
  // stacked toasts augment, never replace page notices
  for (const m of ['nx-toasts', 'box.children.length >= 4', 'nx-toast-x', 'mouseenter']) assert.ok(SRC.includes(m), `toast marker ${m}`);
  assert.doesNotMatch(SRC, /querySelectorAll\('\.nx-toast'\)\.forEach\(t => t\.remove\(\)\)/, 'old replace-all toast is gone');
  // generic opt-in sortable/filterable tables on key lists, server filters kept
  for (const m of ['function sortableTable(table', 'aria-sort', 'nx-no-match', 'data-sort-value',
    "{ filter: true, label: 'العملاء' }", "label: 'الفواتير'", "label: 'المدفوعات'",
    "label: 'العمولات'", "label: 'الطلبات'", "label: 'المسوقين'", "label: 'الإحالات'", "label: 'طلبات السحب'"])
    assert.ok(SRC.includes(m), `table marker ${m}`);
  // donut charts additive on overview + analytics
  for (const m of ['function donutChart(parts', 'توزيع صفحات الهبوط حسب الحالة', 'توزيع مبالغ العمولات',
    'حصة القنوات من الزيارات', 'حصة الأجهزة من الزيارات', 'nx-donut-seg']) assert.ok(SRC.includes(m), `chart marker ${m}`);
  // Phase 1 (6.126) UI surfacing
  for (const m of ['releaseSpamBtn', '/release-spam', 'ليس مزعجًا — تحرير', 'adminWithdrawalDialog',
    '/withdrawals`', 'إنشاء طلب سحب نيابة عنه', 'تسوية رصيد مسوق مغلق', "money_attached:", "on_hold:",
    "['awaiting_payment', 'بانتظار الدفع']", 'صدرت فاتورة، وبانتظار تحصيل الدفعة'])
    assert.ok(SRC.includes(m), `phase1 marker ${m}`);
  assert.match(SRC, /can\('commissions\.approve'\)/, 'admin withdrawal gated by approve permission');
  assert.match(SRC, /can\('leads\.write'\)/, 'spam release gated by leads.write');
  // CSS: scoped new classes, [hidden] always wins, dark palette readable, reduced motion
  assert.match(css, /\.nx-cmdk-backdrop\[hidden\],\.nx-sortable tbody tr\[hidden\][^{]*\{display:none!important\}/, 'hidden guard');
  assert.match(css, /\.nx-cmdk\{[^}]*background:#0E2B50;color:#F2F7FF/, 'dark palette readable');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.nx-toasts/, 'reduced motion respected');
  // preservation: liked overview/blog/calendar/creative surfaces untouched in structure
  for (const m of ['الزيارات اليومية', 'العملاء المحتملون يومياً', "['#/content/calendar', 'تقويم المحتوى'",
    "['#/content/blog', 'المدونة'", 'finHero', 'finFunnel', 'قمع شركاء التسويق', 'تقدم التحصيل'])
    assert.ok(SRC.includes(m), `preserved marker ${m}`);
});

test('affectui-inspired layer (owner 6.128): decision inbox, tool cards, draft review, change summary, empty states, filter chips', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // Decision Inbox: four groups, existing endpoints only, exact write permissions
  for (const m of ['function decisionInbox()', 'صندوق القرارات', "api('GET', '/content/guides')",
    '/content/guides/${g.key}/decide', 'expected_sha256: g.draft.sha256',
    "'/affiliates?status=pending_approval'", "'/affiliates?status=pending_verification'",
    '/affiliates/${m.id}/status', "'/withdrawals?status=pending'",
    '/withdrawals/${w.id}/approve', '/withdrawals/${w.id}/reject',
    "'/referrals?status=under_review'", 'reviewDialog(r)',
    "can('content.manage')", "can('affiliates.manage')", "can('commissions.approve')", "can('referrals.manage')",
    'لا قرارات تنتظر']) assert.ok(SRC.includes(m), `inbox marker ${m}`);
  // no invented decision endpoints
  assert.doesNotMatch(SRC, /\/decisions\b|decision-inbox\//, 'no invented inbox API');
  // Tool Call Card in audit + MCP connections, assistant channel marked
  for (const m of ['function toolCallCard(a)', 'function assistantActionsCard()', 'آخر إجراءات المساعدين',
    "a.channel === 'mcp'", 'nx-tool', 'CHANNEL_AR', "api('GET', '/audit')"]) assert.ok(SRC.includes(m), `tool marker ${m}`);
  assert.ok((SRC.match(/assistantActionsCard\(\)/g) || []).length >= 3, 'assistant card wired into both MCP branches');
  // Email draft review before the existing send, preview panel, sync back
  for (const m of ['مراجعة المسودة قبل الإرسال', 'مراجعة وإرسال', 'إرسال الآن', 'nx-draft-frame',
    '/api/hub/emails/preview?', "api('POST', '/emails', payload)"]) assert.ok(SRC.includes(m), `draft marker ${m}`);
  // Change summary: per-user localStorage baseline, dismissible, overview data
  for (const m of ['function changeSummary(o)', 'nx-admin-last-visit:', 'منذ آخر زيارة', 'nx-change-x',
    'o.recent_activity']) assert.ok(SRC.includes(m), `change marker ${m}`);
  // Reusable empty states + filter chips, applied without changing server filters
  for (const m of ['function emptyState(ic, title, sub, action)', 'function filterChips(items, label)',
    'nx-empty', 'nx-filter-chips', 'لا توجد حملات جماعية بعد', 'لا توجد رسائل هنا',
    "href: '#/affiliates' + (v ? '?status=' + v : '')", "href: '#/referrals' + (v ? '?status=' + v : '')",
    "go('state', k)"]) assert.ok(SRC.includes(m), `empty/chip marker ${m}`);
  for (const cls of ['.nx-empty{', '.nx-filter-chips{', '.nx-chip.on{', '.nx-inbox-r{', '.nx-tool>summary{',
    '.nx-tool.is-assistant{', '.nx-change{', '.nx-draft-grid{']) assert.ok(css.includes(cls), cls + ' styled');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.nx-chip/, 'reduced motion respected');
  assert.match(css, /\.nx-chip:focus-visible/, 'focus-visible on chips');
  // preservation: liked overview/blog/calendar/creative structure still present
  for (const m of ['الزيارات اليومية', "['#/content/calendar', 'تقويم المحتوى'", "['#/content/blog', 'المدونة'",
    'finHero', 'قمع شركاء التسويق', 'auditTable(o.recent_activity.slice(0, 8))'])
    assert.ok(SRC.includes(m), `preserved marker ${m}`);
});

test('bold redesign (owner 6.129): scoped stage, content section excluded', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  for (const m of ['BOLD_SECTIONS', 'boldSection(cur)', 'nx-hero-chip', 'nx-hero-orbs', 'nx-bold-layout'])
    assert.ok(SRC.includes(m), `bold marker ${m}`);
  for (const sec of ['overview', 'sales', 'marketing', 'partners', 'finance', 'system', 'media'])
    assert.ok(SRC.includes(`'${sec}'`), `section ${sec} in scope`);
  // content section must never enter the bold map
  const map = SRC.slice(SRC.indexOf('const BOLD_SECTIONS'), SRC.indexOf('const boldSection'));
  for (const banned of ['content/calendar', 'content/blog', 'content/social', '#/site', 'viewCalendar', 'viewContentBlog'])
    assert.ok(!map.includes(banned), `content route ${banned} excluded from bold scope`);
  for (const cls of ['.main.nx-bold .nx-hero{', '.main.nx-bold .kpi::before{', '.main.nx-bold .table thead th{',
    '.nx-bold-layout .snav-a.on{', '.main.nx-bold .tabs button.on', '.nx-sec-finance{', '.nx-sec-partners{'])
    assert.ok(css.includes(cls), cls + ' styled');
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.main\.nx-bold/, 'reduced motion respected');
  // no unscoped hero/table restyle leaks into content pages
  assert.doesNotMatch(css, /^\.nx-hero\{/m, 'hero is scoped under .main.nx-bold');
  // media library bold by owner request (6.131); recent overview cards rich rows
  assert.ok(map.includes("'media'"), 'media in bold scope');
  for (const m of ['nx-recent-', "'leads'", "'pages'", 'آخر العملاء المحتملين', 'آخر الصفحات', 'nx-recent-av'])
    assert.ok(SRC.includes(m), `recent marker ${m}`);
  for (const cls of ['.nx-bold-layout.nx-sec-media{', '.main.nx-bold .media-card:hover{', '.main.nx-bold .nx-recent-r:hover{', '.main.nx-bold .nx-recent-h{'])
    assert.ok(css.includes(cls), cls + ' styled');
});

test('bold marketer portal (owner 6.131): all sections, auth, contract preserved', () => {
  const ajs = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.js'), 'utf8');
  const acss = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8');
  assert.ok(ajs.includes("'aff-bold', 'aff-sec-' + cur"), 'section accent class set per route');
  assert.ok(ajs.includes("aff-lang-pill"), 'language switch preserved');
  assert.ok(ajs.includes('#account/contract'), 'contract flow preserved');
  for (const sec of ['overview', 'offers', 'links', 'referrals', 'wallet', 'account'])
    assert.ok(acss.includes(`body.aff-dash-on.aff-sec-${sec}`) || sec === 'overview', `portal section ${sec} accent`);
  for (const cls of ['body.aff-dash-on .aff-kpi::before{', 'body.aff-dash-on .aff-item:hover{',
    'body.aff-dash-on .aff-od-hero{', 'body.aff-dash-on .aff-wallet-hero{',
    'body.aff-dash-on .aff-acct-tab.on{', 'body.aff-dash-on .aff-contract-doc{',
    'body.aff-dash-on .aff-table th{', '.lpx-auth .lpx-auth-panel{'])
    assert.ok(acss.includes(cls), cls + ' styled');
  // print contract untouched by bold layer
  assert.ok(!acss.slice(acss.indexOf('bold marketer portal')).includes('aff-print{'), 'print contract not restyled');
  assert.match(acss, /prefers-reduced-motion:reduce\)\{body\.aff-dash-on/, 'reduced motion respected');
});

test('bold contrast (owner 6.132): no pale text on any bold surface', () => {
  const lum = (h) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  const acss = fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8');
  // every text-bearing bold gradient stop must carry white text at WCAG AA
  for (const [name, sheet, re] of [['admin', css, /--nx-bold-[ab]:(#[0-9A-Fa-f]{6})/g],
                                   ['portal', acss, /--aff-[ab]:(#[0-9A-Fa-f]{6})/g]]) {
    const stops = [...sheet.matchAll(re)].map(m => m[1]);
    assert.ok(stops.length >= 10, `${name} bold stops found`);
    for (const stop of stops) assert.ok(ratio('#FFFFFF', stop) >= 4.5, `${name} white on ${stop} = ${ratio('#FFFFFF', stop).toFixed(2)}`);
  }
  // muted on light, near-white on dark, badge text on badge tints
  for (const [fg, bg] of [['#475569', '#F4F6FA'], ['#475569', '#FFFFFF'], ['#2F4159', '#EAF1FA'],
    ['#B9CFEA', '#0B2545'], ['#DCE9F7', '#0B2545'], ['#D6E9FF', '#0B2545'], ['#EAF3FE', '#12325E'],
    ['#14532D', '#E4F5EC'], ['#7C2D12', '#FFF3DC'], ['#1E3A8A', '#E8EEF6'], ['#7F1D1D', '#FDECEA'],
    ['#52657A', '#FFFFFF'], ['#C9DDF2', '#081A38']])
    assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  assert.match(css, /bold contrast correction \(owner 6\.132\)/);
  assert.match(acss, /bold contrast correction \(owner 6\.132\)/);
  assert.match(css, /\.nx-bold-layout\{--nx-muted:#475569/);
  assert.match(acss, /body\.aff-dash-on\{--nx-muted:#475569/);
});

test('tracked-link card computed contrast (owner 6.133): live CSS order, exact classes', () => {
  // Live dashboard order: site nx.css first, affiliate.css second.
  const sheets = [fs.readFileSync(path.join(__dirname, '../../assets/css/nx.css'), 'utf8'),
    fs.readFileSync(path.join(__dirname, '../src/modules/affiliates/assets/affiliate.css'), 'utf8')]
    .map(s => s.replace(/\/\*[\s\S]*?\*\//g, ''));
  const rules = [];
  sheets.forEach(sheet => {
    for (const m of sheet.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
      const decls = {};
      for (const d of m[2].split(';')) {
        const i = d.indexOf(':'); if (i < 0) continue;
        decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
      }
      for (const sel of m[1].split(',').map(s => s.trim()).filter(Boolean))
        rules.push({ sel, decls, order: rules.length });
    }
  });
  const compound = (el, part) => {
    if (/::|:hover|:focus|:active/.test(part)) return false;
    const nots = [...part.matchAll(/:not\(\.([\w-]+)\)/g)].map(x => x[1]);
    if (nots.some(c => el.classes.includes(c))) return false;
    if (part.includes(':last-child') && !el.lastChild) return false;
    const clean = part.replace(/:not\([^)]+\)/g, '').replace(/:last-child/g, '');
    const tag = clean.match(/^[a-zA-Z][\w-]*/);
    if (tag && el.tag !== tag[0].toLowerCase()) return false;
    return [...clean.matchAll(/\.([\w-]+)/g)].every(x => el.classes.includes(x[1]));
  };
  const matches = (chain, sel) => {
    const parts = sel.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
    let idx = chain.length - 1;
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i] === '>') continue;
      if (i === parts.length - 1) { if (!compound(chain[idx], parts[i])) return false; idx--; continue; }
      let found = -1;
      for (let j = idx; j >= 0; j--) if (compound(chain[j], parts[i])) { found = j; break; }
      if (found < 0) return false;
      idx = found - 1;
    }
    return true;
  };
  const specificity = sel => [(sel.match(/\.[\w-]+/g) || []).length,
    (sel.match(/(^|\s|>) *[a-zA-Z][\w-]*/g) || []).length];
  const computed = (chain, prop) => {
    let best = null;
    for (const r of rules) {
      if (!(prop in r.decls) || !matches(chain, r.sel)) continue;
      const important = /!important/.test(r.decls[prop]) ? 1 : 0;
      const key = [important, ...specificity(r.sel), r.order];
      if (!best || key.join(',') > best.key.join(',')) best = { key, value: r.decls[prop].replace(/\s*!important$/, '') };
    }
    return best && best.value;
  };
  const el = (tag, classes = [], lastChild = false) => ({ tag, classes, lastChild });
  const body = el('body', ['aff-dash-on', 'aff-sec-links']);
  const banner = el('section', ['aff-code-banner']);
  const bannerT = el('div', ['aff-code-banner-t']);
  const bannerA = el('div', ['aff-code-banner-a']);
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const stops = computed([body, banner], 'background').match(/#[0-9A-Fa-f]{6}/g);
  assert.ok(stops && stops.length >= 2, 'banner background stops computed');
  const texts = [
    ['kicker', [body, banner, bannerT, el('p', ['aff-code-k'])]],
    ['heading', [body, banner, bannerT, el('h2')]],
    ['code', [body, banner, bannerT, el('h2'), el('span', ['aff-code-big'])]],
    ['copy', [body, banner, bannerT, el('p')]],
    ['tip', [body, banner, bannerT, el('div', ['aff-tip'], true), el('p', [], true)]],
    ['share', [body, banner, bannerA, el('div', ['aff-row']),
      el('a', ['btn', 'btn-ghost', 'aff-sm', 'aff-on-dark'])]],
    ['copy code', [body, banner, bannerA, el('div', ['aff-row']),
      el('button', ['btn', 'btn-ghost', 'aff-sm'], true)]],
  ];
  for (const [name, chain] of texts) {
    const fg = computed(chain, 'color');
    assert.match(fg || '', /^#[0-9A-Fa-f]{6}$/, `${name} computed colour ${fg}`);
    const own = (computed(chain, 'background') || '').match(/#[0-9A-Fa-f]{6}/g);
    for (const bg of own || stops)
      assert.ok(ratio(fg, bg) >= 4.5, `${name} ${fg} on ${own ? 'own' : 'banner'} stop ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  }
  // Light portal cards audited the same way: small copy on white.
  for (const [name, chain] of [
    ['share meta', [body, el('div', ['aff-panel']), el('span', ['aff-share-meta'])]],
    ['offer stat', [body, el('div', ['aff-od-stats']), el('div', ['aff-od-statgrid']), el('div'), el('small')]],
    ['journey', [body, el('div', ['aff-od-journey']), el('li'), el('small')]],
    ['crumb', [body, el('nav', ['aff-crumb']), el('span')]],
  ]) {
    const fg = computed(chain, 'color');
    assert.ok(ratio(fg, '#FFFFFF') >= 4.5, `${name} ${fg} on white = ${ratio(fg, '#FFFFFF').toFixed(2)}`);
  }
});

test('page title alignment (owner 6.134): bold titles at inline start, content pages untouched', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // scoped to the bold stage only: blog / content calendar / social keep
  // their existing (correct) head, with no global page-head alignment rule
  assert.match(css, /\.main\.nx-bold \.nx-hero\{justify-content:flex-start;text-align:start\}/);
  assert.match(css, /\.main\.nx-bold \.nx-hero-t\{margin-inline-end:auto;text-align:start\}/);
  assert.match(css, /\.main\.nx-bold \.nx-hero \.page-pretitle,\.main\.nx-bold \.nx-hero \.page-title\{text-align:start\}/);
  assert.match(css, /\.main\.nx-bold \.nx-hero \.actions\{margin-inline-start:auto\}/, 'actions stay at the opposite end');
  assert.doesNotMatch(css, /^\.page-head\{[^}]*text-align:center/m, 'no centred page head');
  assert.doesNotMatch(css, /^\.nx-hero-t\{/m, 'title block rule stays bold-scoped');
  const map = SRC.slice(SRC.indexOf('const BOLD_SECTIONS'), SRC.indexOf('const boldSection'));
  for (const r of ['blog', 'social', 'calendar']) assert.ok(!map.includes(r), `${r} stays outside the bold scope`);
});

test('stale reminder settings in notification settings (owner 6.136)', () => {
  for (const m of ['تذكيرات المتابعة التلقائية', 'خمول العميل المحتمل قبل التذكير (أيام)',
    'بقاء الطلب «جديد» قبل التذكير (أيام عمل)', 'الفاصل بين تكرار التذكير (أيام)',
    'الحد الأقصى للتذكيرات لكل فترة', '/notification-reminder-settings', 'reminder_settings'])
    assert.ok(SRC.includes(m), `reminder settings marker ${m}`);
});

test('KPI cards (owner 6.138): number-only headline, frameless brand icon', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.ok(SRC.includes("title: 'طلبات صفحات الهبوط (30 يوماً)', ic: 'route', value: num(st.from_landing)"), 'landing requests card is number only');
  assert.ok(!SRC.includes('من صفحات الهبوط`'), 'no giant bold label in KPI value');
  assert.match(css, /\.kpi-unit\{font-size:\.82rem;font-weight:500/);
  assert.match(css, /\.kpi-ic\{[^}]*background:none;border:0;box-shadow:none;color:var\(--nx-brand\)\}/);
  assert.match(css, /\.main\.nx-bold \.kpi-ic\{[^}]*background:none;box-shadow:none\}/);
  assert.doesNotMatch(css, /\.kpi-ic\{[^}]*linear-gradient/);
});

test('email counters (owner 6.139): light cards, computed contrast, dark-surface sweep', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  const lum = (h) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // exact counter elements on their exact card backgrounds
  for (const [fg, bg] of [['#2F4159', '#FFFFFF'], ['#0B2545', '#FFFFFF'], ['#475569', '#FFFFFF'],
    ['#144272', '#FFFFFF'], ['#7F1D1D', '#FEF2F2'], ['#475569', '#FEF2F2'],
    ['#92400E', '#FFFBEB'], ['#475569', '#FFFBEB'],
    ['#D6E9FF', '#144272'], ['#FFFFFF', '#144272'], ['#D6E9FF', '#0B2545']])
    assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  assert.match(css, /\.em-kpi\{[^}]*background:#fff;color:#0B2545/);
  assert.match(css, /\.em-kpi small\{[^}]*color:#2F4159/);
  assert.match(css, /\.em-kpi em\{[^}]*color:#475569/);
  assert.match(css, /\.em-kpi-ic\{[^}]*color:#144272;background:transparent;border:0;box-shadow:none\}/);
  // the 6.132 override must never force dark text onto dark surfaces again
  assert.doesNotMatch(css, /\.em-chart small\{opacity:1;color:#2F4159\}/);
  assert.doesNotMatch(css, /\.ld-sum-item (small|em)[^{]*\{[^}]*color:#2F4159/);
  assert.match(css, /\.main\.nx-bold \.ld-sum-item small,\.main\.nx-bold \.ld-sum-item em\{opacity:1;color:#D6E9FF\}/);
});

test('requests page responsive (owner 6.140): wrap scroll on web, labelled cards on mobile', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // table opts into the shared mobile-card pattern with a label per cell
  assert.ok(SRC.includes("class: 'rq-table cards'"), 'requests table uses cards pattern');
  for (const l of ['تحديد', 'الطلب', 'العميل', 'نوع الطلب', 'من أين', 'الحالة والمتابعة', 'الوقت'])
    assert.ok(SRC.includes(`'data-label': '${l}'`), `cell label ${l}`);
  for (const c of ['kpi-grid rq-kpis', 'row rq-chips', 'filters rq-filters', 'card row rq-bulk', 'table-wrap rq-table-wrap'])
    assert.ok(SRC.includes(c), `responsive hook ${c}`);
  // web widths: page never scrolls sideways, the wrap does
  assert.match(css, /\.table-wrap\{max-width:100%;overflow-x:auto/);
  assert.match(css, /\.rq-table\{min-width:920px;width:100%\}/);
  assert.match(css, /\.rq-kpis\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}/);
  assert.match(css, /@media\(max-width:1180px\)\{\.rq-kpis\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  // mobile: single-column KPIs, scrollable chips, stacked labelled cards
  const mobile = css.slice(css.indexOf('@media(max-width:860px){\n  .rq-kpis'));
  assert.match(mobile, /\.rq-kpis\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(mobile, /\.rq-chips\{flex-wrap:nowrap;overflow-x:auto/);
  assert.match(mobile, /table\.rq-table\.cards td\{display:grid;grid-template-columns:7\.25rem minmax\(0,1fr\)/);
  assert.match(mobile, /\.rq-table\{[^}]*min-width:0|table\.rq-table\.cards\{[^}]*min-width:0/);
  assert.match(css, /@media\(max-width:420px\)/);
});

test('offer service name + compact marketer cards (owner 6.141)', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
  // dedicated field: migration, admin edit, MCP, service default
  assert.match(read('../src/db/migrations/058_landing_service_name.sql'), /ADD COLUMN IF NOT EXISTS service_name/);
  assert.match(read('../src/db/migrations/058_landing_service_name.sql'), /الربط مع الفوترة الإلكترونية وZATCA/);
  assert.ok(SRC.includes("service_name: 'اسم الخدمة (عنوان بطاقة العرض)'"), 'admin label');
  assert.ok(SRC.includes('service_name: page.service_name'), 'admin settings field');
  const svc = read('../src/modules/landing/service.js');
  assert.match(svc, /defaultServiceName/);
  assert.match(svc, /تأسيس الكيان الرقمي ومواقع الشركات/);
  assert.match(read('../src/mcp/tools.js'), /service_name: \{ type: 'string', description: 'Offer\/service name/);
  // card titles use service name, never hero headline
  const pub = read('../src/modules/landing/public.js');
  assert.match(pub, /COALESCE\(NULLIF\(btrim\(service_name\),''\), internal_name\) AS title/);
  assert.doesNotMatch(pub, /hero' LIMIT 1\), internal_name\) AS title/);
  const aff = read('../src/modules/affiliates/service.js');
  assert.match(aff, /title: r\.service_name \|\| r\.internal_name/);
  assert.doesNotMatch(aff, /title: \(hero && hero\.props && hero\.props\.headline\)/);
  // compact card (owner 6.149): offer image plus the five contents, no summary/clicks
  const js = read('../src/modules/affiliates/assets/affiliate.js');
  const card = js.slice(js.indexOf('function offerCard(p)'), js.indexOf('// One language switch only'));
  for (const k of ['aff-offer-img', 'p.cover', 'aff-offer-name', 'aff-offer-comm', 'aff-offer-note', 'aff-offer-refs', 'تفاصيل العرض'])
    assert.ok(card.includes(k), `card has ${k}`);
  for (const k of ['aff-item-sum', 'نقرة', 'رابطك يعمل'])
    assert.ok(!card.includes(k), `card excludes ${k}`);
  const css = read('../src/modules/affiliates/assets/affiliate.css');
  assert.match(css, /\.aff-lib\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,250px\),1fr\)\)/);
  assert.match(css, /\.aff-offer-name\{[^}]*color:#0B2545/);
  assert.match(css, /\.aff-offer-note\{[^}]*color:#475569/);
  assert.match(css, /\.aff-offer-img\{[^}]*aspect-ratio:1200\/630[^}]*object-fit:cover/);
});

test('offer-card edits reflect immediately (owner 6.143)', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');
  const svc = read('../src/modules/landing/service.js');
  // card/affiliate/summary sync into published snapshot on save, draft sections do not
  assert.match(svc, /snapshot = \{ \.\.\.snapshot, card: doc\.card \|\| \{\}, affiliate: doc\.affiliate \|\| \{\} \}/);
  assert.match(svc, /published_snapshot=\$16/);
  assert.doesNotMatch(svc, /snapshot = \{ \.\.\.snapshot, sections/);
  // no browser/shared-cache staleness on offers hub or affiliate program page
  assert.match(read('../src/modules/landing/public.js'), /'Cache-Control': 'no-cache'/);
  assert.match(read('../src/modules/affiliates/public.js'), /'Cache-Control': 'no-cache'/);
  assert.ok(SRC.includes('تظهر فورًا في صفحة العروض ولوحة المسوقين'), 'admin explains immediacy');
});

test('site offers live in the landing pages section, not hub/categories (owner 6.153)', () => {
  const pages = SRC.slice(SRC.indexOf('async function viewPages()'), SRC.indexOf('function dialog(title'));
  const hub = SRC.slice(SRC.indexOf('async function viewHub()'), SRC.indexOf('// ---------- marketing knowledge base'));
  assert.match(pages, /await siteOffersSection\(main, can\('hub\.manage'\)\)/, 'site offers rendered under صفحات الهبوط');
  assert.doesNotMatch(hub, /siteOffersSection/, 'site offers removed from واجهة الصفحات والتصنيفات');
  const section = SRC.slice(SRC.indexOf('async function siteOffersSection'), SRC.indexOf('async function viewHub()'));
  assert.doesNotMatch(section, /viewHub\(\)/, 'save/delete refresh stays in landing pages section');
  assert.match(section, /viewPages\(\)/, 'save/delete refresh returns to landing pages');
});

test('company section: compliance & tenders nav, routes, overview banner (owner 6.170)', () => {
  assert.match(SRC, /\['الشركة', \[\['#\/compliance', 'الامتثال والتشغيل', 'shield-check', 'compliance\.read'\], \['#\/tenders', 'فرص المناقصات', 'target', 'tenders\.read'\]\]\]/);
  assert.match(SRC, /\[\/\^#\\\/compliance\$\/, viewCompliance\]/);
  assert.ok(SRC.includes('viewTender]'), 'tender detail route');
  assert.ok(SRC.includes('viewTender]'), 'tender detail route');
  assert.match(SRC, /o\.compliance\) main\.appendChild\(coComplianceBanner\(o\.compliance\)\)/, 'overview banner wired');
  for (const t of ['السجلات والتراخيص', 'الاشتراكات', 'العقود والالتزامات', 'سجل تجاري', 'شهادة زكاة', 'منصة اعتماد']) {
    assert.ok(SRC.includes(t), `compliance tab/template ${t}`);
  }
  assert.match(SRC, /get_tender_search_instructions/, 'settings tab names the MCP tool');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.match(css, /\.co-banner\.is-alert\{/, 'alert banner style');
  assert.match(css, /\.co-page \.form-control[^}]*min-height:44px/, '44px fields');
});

test('company pages mobile formatting (owner 6.172)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // root fix: Tabler .card is column flex; the filter bar must be a row or
  // fields shrink to content width and flex-basis becomes a tall height
  assert.match(css, /\.co-filterbar\{flex-direction:row\}/, 'filter bar row direction');
  // mobile block: grid tabs (no cut-off scroll strip), paired filter fields,
  // equal stage tiles, full-row card titles, 44px+ targets, 16px inputs
  const m = css.slice(css.indexOf('company pages mobile (owner 6.172)'));
  assert.match(m, /@media \(max-width:720px\)/, 'mobile breakpoint');
  assert.match(m, /\.co-page \.tabs\{display:grid/, 'tabs grid on mobile');
  assert.match(m, /\.co-filterbar\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'paired filter fields');
  assert.match(m, /\.co-f-grow[^{]*\{grid-column:1\/-1\}/, 'search full row');
  assert.match(m, /\.co-stage-tiles\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, 'equal stage tiles');
  assert.match(m, /\.co-tender-t\{flex:1 1 100%\}/, 'tender title full row');
  assert.match(m, /\.co-card-a \.btn\{[^}]*min-height:44px/, 'card actions 44px');
  assert.match(m, /\.co-form input[^{]*\{font-size:16px\}/, 'no focus zoom');
  assert.match(m, /\.dlg-foot \.btn\{min-height:48px\}/, 'dialog actions 48px');
  assert.match(m, /@media \(max-width:420px\)/, 'small-phone breakpoint');
});

test('tender executor pass, unread badge, latest banner (owner 6.173)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  // sidebar badge reuses the orders snav-count pattern, fed by attention
  assert.match(SRC, /api\('GET', '\/tenders\/attention'\)\.then\(a => \{ if \(!tenderBadgeLocal\) setTenderBadge\(a\.unread\); \}\)/, 'tenders attention badge fetch');
  assert.match(SRC, /data-nav="#\/tenders"[^]*snav-count hot/, 'badge beside tenders nav');
  assert.match(css, /\.snav-count\.hot\{/, 'hot badge style shared with orders');
  // banner + mark all + unread cards
  assert.ok(SRC.includes('coTenderBanner(data.summary, canWrite)'), 'banner on tenders page');
  for (const t of ['أحدث الفرص', 'هذا الأسبوع', 'هذا الشهر', 'تعليم الكل كمقروء', '/tenders/read-all', 'غير مقروءة']) {
    assert.ok(SRC.includes(t), `banner/read ${t}`);
  }
  assert.match(css, /\.co-tbanner\{/, 'banner style');
  assert.match(css, /a\.co-tender\.is-unread\{/, 'unread card distinction');
  assert.match(SRC, /api\('POST', `\/tenders\/\$\{it\.id\}\/read`\)/, 'opening details marks read');
  // executor card in settings tab
  for (const t of ['إعدادات المنفذ ومروره', 'وتيرة التحديث', 'كل كم ساعة؟', 'آخر مرور', 'نتيجة آخر مرور',
    'المرور القادم', 'مستحق الآن', '/tenders/executor', 'حفظ إعدادات المنفذ']) {
    assert.ok(SRC.includes(t), `executor card ${t}`);
  }
  // mobile: banner stats 3-col grid, full-width mark-all, 44px
  const m = css.slice(css.indexOf('tender executor pass, read state, latest banner (owner 6.173)'));
  assert.match(m, /@media \(max-width:720px\)/, 'mobile breakpoint');
  assert.match(m, /\.co-tbanner-stats\{width:100%;display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/, 'banner stats grid');
  assert.match(m, /\.co-tbanner-read\{width:100%;justify-content:center\}/, 'mark-all full width');
  assert.match(m, /\.co-tbanner-read\{[^}]*min-height:44px/, 'mark-all 44px');
  // overview payload carries the tender summary (unread badge count source)
  const routes = fs.readFileSync(path.join(__dirname, '../src/core/routes/admin.js'), 'utf8');
  assert.match(routes, /out\.tenders = await CO\.tenderSummary\(a\)/, 'overview tender summary');
  assert.match(routes, /router\.get\('\/tenders\/attention'/, 'attention route');
  assert.match(routes, /router\.post\('\/tenders\/read-all'/, 'read-all route before :id');
});

test('tender source links + executor pass request (owner 6.174)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  for (const t of ['مصادر البحث — روابط المواقع', 'إضافة مصدر', 'تراكمية لا بديلة', 'كل مصدر مفعّل',
    '/tenders/source-links', 'coSourceLinksCard', 'اطلب مرور المنفذ الآن', '/tenders/executor/request',
    'إلغاء طلب المرور', 'طلب مرور بانتظار المنفذ', 'لا توقظ المساعد لحظياً', 'مصادر آخر مرور']) {
    assert.ok(SRC.includes(t), `source links/request ${t}`);
  }
  const m = css.slice(css.indexOf('tender source links + executor pass request (owner 6.174)'));
  assert.match(m, /\.co-src-btn\{[^}]*min-height:44px/, 'source actions 44px');
  assert.match(m, /\.co-src-tg\{[^}]*min-height:44px/, 'source toggle 44px');
  assert.match(m, /@media \(max-width:720px\)/, 'mobile breakpoint');
  assert.match(m, /\.co-src\{flex-wrap:wrap/, 'source rows wrap on mobile');
  assert.match(m, /\.co-reqrow \.btn\{width:100%/, 'request button full width on mobile');
  const routes = fs.readFileSync(path.join(__dirname, '../src/core/routes/admin.js'), 'utf8');
  assert.match(routes, /router\.put\('\/tenders\/source-links'/, 'source-links route');
  assert.match(routes, /router\.post\('\/tenders\/executor\/request'/, 'executor request route');
  assert.match(routes, /router\.post\('\/tenders\/executor\/request\/cancel'/, 'executor request cancel route');
});

test('notification controls (owner 6.175)', () => {
  for (const t of ['تنبيه حالة المنصة', 'فاصل فحص الصحة (دقيقة)', 'فاصل تكرار بريد المشكلة نفسها (ساعة)',
    'بريد مجمع واحد لكل المشاكل', '/notification-health-settings',
    'فاصل تكرار بريد الفوات (ساعة)', 'إرسال بريد عند فوات تشغيلة',
    'ضبط فاصل الفحص والبريد من الإعدادات']) {
    assert.ok(SRC.includes(t), `notification controls ${t}`);
  }
  const routes = fs.readFileSync(path.join(__dirname, '../src/core/routes/admin.js'), 'utf8');
  assert.match(routes, /router\.put\('\/notification-health-settings'/, 'health settings route');
});

test('mail sending UX (owner 6.180): busy button, inline error beside compose, draft kept, domain remedy in settings', () => {
  for (const m of ['async function busySend(btn, fn, okMsg, slot)', 'جارٍ الإرسال…', 'aria-busy',
    'toastError: true', 'function mailErrAr(text)',
    "busySend(sendBtn, () => api('POST', `/requests/${id}/email`", 'const sendOut = h(\'div\')',
    "busySend(okBtn, () => api('POST', '/emails', payload)", 'const dOut = h(\'div\')',
    "busySend(testBtn, () => api('POST', '/settings/mail/test')",
    'غير موثّق في حساب Resend صاحب المفتاح المستخدم', 'send.${domErr[1]}', 'حذف المفتاح'])
    assert.ok(SRC.includes(m), `mail UX marker ${m}`);
  // the dead-button bug: disabling the click target (often the icon) is gone from the request compose
  assert.doesNotMatch(SRC, /e\.target\.disabled = true;\s*\n\s*if \(await act\(\(\) => api\('POST', `\/requests/, 'request compose no longer disables the click target');
});

test('login card (owner 6.181): centred card, no side banner, visible auth errors, busy guard', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '../src/admin/public/index.html'), 'utf8');
  assert.ok(!js.includes('login-side') && !css.includes('.login-side'), 'side banner removed');
  assert.match(js, /loginShell/);
  assert.match(js, /login-card/);
  assert.match(css, /\.login-card\{[^}]*max-width:420px/);
  assert.match(css, /\.login input\{[^}]*min-height:50px;font-size:16px/);
  assert.match(js, /البريد الإلكتروني أو كلمة المرور غير صحيحة/);
  assert.match(js, /جارٍ تسجيل الدخول/);
  assert.match(js, /إظهار كلمة المرور/);
  assert.match(html, /admin\.js\?v=70/);
  assert.match(html, /admin\.css\?v=54/);
});

test('blog key edit row on phones (owner 6.182): full-width fields stack, no squeezed columns', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.css'), 'utf8');
  assert.match(js, /!td\.hasAttribute\('colspan'\)/);
  assert.match(css, /table\.cards td\[colspan\]\{display:block;text-align:start\}/);
  assert.match(css, /table\.cards td\[colspan\]>\*\{width:100%;min-width:0\}/);
  assert.match(css, /table\.cards td\[colspan\] \.grid2\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('blog connector in connectors tab (owner 6.183): named, separated from platform keys', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/admin/public/admin.js'), 'utf8');
  assert.match(js, /h\('h2', null, 'موصل المدونة'\)/);
  assert.match(js, /\['platforms', 'السوشال ميديا'\]/);
  assert.match(js, /return ctConnections\(main, \['buffer'\]\);/);
  assert.match(js, /if \(can\('content\.manage'\)\) await ctConnections\(main, \['blog'\]\);/);
  assert.ok(js.includes('مفتاح المنصة لا يعمل في المدونة، ومفتاح المدونة لا يعمل في المنصة'));
  assert.ok(!js.includes("ctConnections(main, ['blog', 'buffer'])"), 'blog card no longer in social tab');
});
