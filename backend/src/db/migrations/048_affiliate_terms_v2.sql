-- Affiliate program terms v2 (owner 6.107): comprehensive drafting covering
-- eligibility, attribution, prohibited promotion, payout holds/reversals,
-- taxes, termination, liability, brand/IP, PDPL privacy, Saudi governing law.
-- Only replaces the untouched baseline v1; owner-edited terms are never overridden.
-- Drafting note: owner/legal review recommended before relying on this text.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM affiliate_terms WHERE is_current AND version = '1') THEN
    INSERT INTO affiliate_terms(version, is_current, created_by, lang_ar, lang_en) VALUES ('2', false, 'system',
$ar$## 1. التعريفات وقبول الشروط
1.1 برنامج التسويق بالعمولة («البرنامج») تديره NX Solutions («NX» أو «نحن»)، ويتيح للمسوق المعتمد («المسوق») الترويج لعروض NX مقابل عمولة وفق هذه الشروط.
1.2 التسجيل في البرنامج أو الاستمرار فيه يعني قراءة هذه الشروط وقبولها كاملة. إن لم توافق عليها فلا تسجل ولا تستخدم روابط الإحالة.
1.3 لا ينشئ البرنامج علاقة عمل أو وكالة أو شراكة أو تمثيلا قانونيا بين المسوق وNX، ولا يحق للمسوق التعاقد أو التفاوض أو تقديم وعود باسم NX.
## 2. الأهلية والتسجيل
2.1 البرنامج مفتوح للأفراد البالغين والشركات والمؤسسات ذات السجل النظامي، بعد مراجعة الطلب والموافقة عليه، ولـ NX رفض أي طلب دون إبداء أسباب.
2.2 يلتزم المسوق بصحة بياناته وتحديثها، وبامتلاكه حق استخدام قنوات التسويق التي يسجلها. الحساب شخصي ولا يجوز بيعه أو نقله أو مشاركة بيانات الدخول.
2.3 يحصل كل مسوق معتمد على كود إحالة عام فريد للتعريف بالإحالة فقط، ولا يستخدم لتسجيل الدخول أو إثبات أي صلاحية.
## 3. الإحالة ونافذة النسبة
3.1 تنسب الإحالة لأول مسوق صالح يزور العميل صفحات NX عن طريقه، ولمدة تسعين (90) يوما من تلك الزيارة ما لم تعلن NX مدة مختلفة في لوحة المسوق. لا تمدد المدة بتكرار الزيارة، ولا تنتقل الإحالة لمسوق آخر خلالها.
3.2 إذا سجل العميل اهتمامه بنموذج أو محادثة مؤكدة خلال المدة، تثبت الإحالة للمسوق حتى إتمام الفرصة التجارية أو إغلاقها.
3.3 لا تعد الإحالة ناجحة بمجرد النقرة أو التواصل أو طلب عرض سعر أو توقيع عقد أو إصدار فاتورة، وإنما بعد تسجيل دفعة مالية فعلية مؤكدة ومؤهلة من العميل.
3.4 سجلات أنظمة NX هي المرجع في إثبات الزيارات والنسبة والتثبيت والدفعات، مع حق المسوق في طلب مراجعة قرار يخص إحالاته عبر قنوات الدعم.
## 4. العمولة واحتسابها
4.1 تحتسب العمولة وفق القواعد والنسب المعتمدة والمعلنة في لوحة المسوق وقت نجاح الإحالة، وعلى المبالغ المحصلة فعليا من العميل بعد استبعاد الضرائب والرسوم الحكومية والمبالغ المستردة.
4.2 لا تستحق عمولة عن إحالة ذاتية أو عن عميل قائم لدى NX قبل الإحالة أو عن صفقة ألغيت أو لم تحصل قيمتها.
4.3 تعكس العمولة أو تخصم من رصيد لاحق عند استرداد الدفعة أو إلغائها أو ردها من البنك أو اكتشاف احتيال أو مخالفة لهذه الشروط، ولو بعد صرفها.
## 5. الترويج المحظور
5.1 يحظر الإرسال المزعج (Spam) بأي وسيلة، والادعاءات المضللة أو غير الموثقة عن منتجات NX أو أسعارها أو نتائجها، وانتحال صفة NX أو موظفيها.
5.2 يحظر المزايدة على اسم NX أو علاماتها أو أسماء منتجاتها في الإعلانات المدفوعة، وشراء زيارات آلية أو مصطنعة، وحشو ملفات تعريف الارتباط، والتحويل القسري، وإخفاء رابط الإحالة أو تضليل الزائر عن طبيعته.
5.3 يحظر الترويج في قنوات أو محتوى مخالف لأنظمة المملكة أو مسيء أو مناف للآداب، واستهداف القاصرين، وتقديم حوافز نقدية للعملاء مقابل التسجيل دون موافقة كتابية من NX.
5.4 يلتزم المسوق بالإفصاح عن علاقته التجارية بـ NX متى تطلبت الأنظمة أو سياسات المنصات ذلك.
## 6. المحفظة والسحب والصرف
6.1 تظهر العمولات في محفظة المسوق بحالات واضحة: معلقة، معتمدة، متاحة للسحب، مدفوعة، أو مرفوضة/معكوسة مع بيان السبب.
6.2 يطلب السحب من الرصيد المتاح متى بلغ الحد الأدنى المعلن في اللوحة، ويصرف إلى حساب بنكي باسم المسوق نفسه بعد التحقق من بيانات الصرف. لا يصرف لطرف ثالث.
6.3 يحق لـ NX حجز عمولة مؤقتا للمراجعة أو التحقق من الاحتيال أو حتى انقضاء مدة الاسترداد، مع بيان سبب الحجز في المحفظة، ولا تصرف عمولة محجوزة قبل إطلاقها.
6.4 أخطاء الصرف الناتجة عن بيانات غير صحيحة قدمها المسوق يتحملها المسوق، ولا تلتزم NX بإعادة الصرف.
## 7. الضرائب والفوترة
7.1 المسوق مسؤول عن ضرائبه ورسومه والتزاماته النظامية عن عمولاته، وعن إصدار ما يلزم من فواتير أو مستندات تطلبها NX أو الأنظمة، بما فيها متطلبات ضريبة القيمة المضافة والفوترة الإلكترونية إن انطبقت عليه.
7.2 يحق لـ NX استقطاع أي مبالغ تفرض الأنظمة استقطاعها، وطلب مستندات الهوية أو السجل أو الرقم الضريبي قبل الصرف.
## 8. العلامة والملكية الفكرية
8.1 تبقى علامات NX وشعاراتها ومحتواها ملكا لها. يمنح المسوق ترخيصا محدودا غير حصري وقابلا للإلغاء لاستخدام المواد التسويقية التي توفرها NX كما هي، دون تعديل يغير معناها أو يوحي باعتماد NX لمحتوى المسوق.
8.2 لا يجوز تسجيل نطاق أو حساب أو اسم يوحي بأنه تابع لـ NX أو يقلد علامتها.
## 9. الخصوصية وحماية البيانات
9.1 لا تعرض للمسوق البيانات الشخصية للعملاء المحالين، ويرى حالات إحالاته وبيانات مختصرة فقط. يحظر على المسوق جمع بيانات عملاء NX أو استخدامها خارج البرنامج.
9.2 يعالج كل طرف البيانات الشخصية وفق نظام حماية البيانات الشخصية السعودي (PDPL) والأنظمة ذات العلاقة، ويتخذ التدابير الأمنية المناسبة لحمايتها.
## 10. الإيقاف والإنهاء
10.1 يحق لـ NX إيقاف الحساب أو إنهاؤه أو رفض إحالات عند مخالفة هذه الشروط أو الاشتباه بالاحتيال أو الإضرار بسمعتها، مع الاحتفاظ بسجل كامل للقرارات.
10.2 عند الإنهاء لمخالفة تسقط العمولات غير المصروفة الناشئة عن المخالفة، وتبقى العمولات المشروعة المتاحة قابلة للسحب وفق هذه الشروط ما لم تكن محل نزاع أو تحقيق.
10.3 يستطيع المسوق إنهاء مشاركته في أي وقت من لوحته أو بطلب كتابي، ولا يؤثر الإنهاء في إحالات ثبتت قبل تاريخه إلا وفق هذه الشروط.
## 11. المسؤولية والتعويض
11.1 يقدم البرنامج كما هو، ولا تضمن NX استمرار أي عرض أو نسبة عمولة أو حجم مبيعات. لا تتحمل NX مسؤولية خسائر غير مباشرة أو فوات أرباح يتحملها المسوق.
11.2 يعوض المسوق NX عن أي مطالبات أو غرامات أو أضرار تنشأ عن مخالفته هذه الشروط أو الأنظمة أو حقوق الغير.
11.3 في جميع الأحوال لا تتجاوز مسؤولية NX تجاه المسوق مجموع العمولات المدفوعة له خلال الاثني عشر شهرا السابقة لسبب المطالبة.
## 12. تعديل الشروط
12.1 قد تحدث هذه الشروط بإصدار جديد ينشر في هذه الصفحة ولوحة المسوق. يسري الإصدار الجديد على الإحالات الجديدة من تاريخ نشره، واستمرار المسوق في البرنامج بعد النشر قبول له.
## 13. القانون الحاكم والنزاعات
13.1 تخضع هذه الشروط لأنظمة المملكة العربية السعودية، وتختص محاكم مدينة الرياض بنظر أي نزاع ينشأ عنها، بعد محاولة حله وديا خلال ثلاثين يوما من إشعار كتابي.
13.2 إذا قضي ببطلان بند من هذه الشروط بقيت بقية البنود نافذة، ولا يعد سكوت NX عن مخالفة تنازلا عن حقها.$ar$,
$en$## 1. Definitions and acceptance
1.1 The affiliate program (the "Program") is operated by NX Solutions ("NX", "we") and lets an approved affiliate (the "Affiliate") promote NX offers for a commission under these terms.
1.2 Registering for or continuing in the Program means you have read and accept these terms in full. If you do not accept them, do not register or use referral links.
1.3 The Program creates no employment, agency, partnership or legal representation between the Affiliate and NX. The Affiliate may not contract, negotiate or make promises in NX's name.
## 2. Eligibility and registration
2.1 The Program is open to adults and to duly registered companies and institutions, after application review and approval. NX may decline any application without giving reasons.
2.2 The Affiliate must keep their details accurate and updated and must have the right to use the marketing channels they register. Accounts are personal and may not be sold, transferred or shared.
2.3 Every approved Affiliate receives a unique public referral code that identifies referrals only; it is never a login or proof of any permission.
## 3. Referrals and the attribution window
3.1 A referral belongs to the first valid Affiliate through whom the customer visits NX pages, for ninety (90) days from that visit unless NX publishes a different window in the affiliate dashboard. Repeat visits do not extend the window, and the referral does not move to another Affiliate during it.
3.2 If the customer registers interest through a form or a confirmed conversation within the window, the referral is locked to the Affiliate until the opportunity closes or is lost.
3.3 A referral is not successful because of a click, contact, a quotation request, a signed contract or an invoice, but only after an actual, confirmed and qualifying payment from the customer is recorded.
3.4 NX system records are the reference for visits, attribution, locking and payments. The Affiliate may request a review of any decision affecting their referrals through support channels.
## 4. Commission calculation
4.1 Commission follows the approved rules and rates published in the affiliate dashboard when the referral succeeds, calculated on amounts actually collected from the customer, excluding taxes, government fees and refunded amounts.
4.2 No commission is earned on self-referrals, on customers who were already NX customers before the referral, or on deals that are cancelled or never collected.
4.3 A commission is reversed or deducted from a later balance on refund, cancellation, chargeback, or discovery of fraud or a breach of these terms, even after it has been paid.
## 5. Prohibited promotion
5.1 Spam in any form, misleading or unsubstantiated claims about NX products, prices or results, and impersonating NX or its staff are prohibited.
5.2 Bidding on the NX name, trademarks or product names in paid advertising, buying automated or artificial traffic, cookie stuffing, forced redirects, and hiding or misrepresenting the nature of a referral link are prohibited.
5.3 Promotion through channels or content that violates Saudi regulations or public morals, targeting minors, and offering cash incentives to customers for registering without NX's written approval are prohibited.
5.4 The Affiliate must disclose their commercial relationship with NX wherever regulations or platform policies require it.
## 6. Wallet, withdrawal and payout
6.1 Commissions appear in the Affiliate wallet in clear states: pending, approved, available for withdrawal, paid, or rejected/reversed with the reason shown.
6.2 Withdrawal may be requested from the available balance once it reaches the minimum published in the dashboard, and is paid to a bank account in the Affiliate's own name after payout details are verified. No payment is made to third parties.
6.3 NX may hold a commission temporarily for review, fraud checks or until the refund period passes, with the hold reason shown in the wallet. Held commissions are not paid before release.
6.4 Payout errors caused by incorrect details supplied by the Affiliate are the Affiliate's responsibility; NX is not obliged to repeat the payout.
## 7. Taxes and invoicing
7.1 The Affiliate is responsible for their own taxes, fees and regulatory obligations on commissions, and for issuing any invoices or documents NX or the regulations require, including VAT and e-invoicing requirements where they apply.
7.2 NX may withhold amounts the regulations require it to withhold, and may request identity, registration or tax documents before payout.
## 8. Brand and intellectual property
8.1 NX trademarks, logos and content remain NX property. The Affiliate receives a limited, non-exclusive, revocable licence to use marketing materials NX provides, as provided, without changes that alter their meaning or imply NX endorsement of the Affiliate's content.
8.2 Registering a domain, account or name that implies affiliation with NX or imitates its brand is prohibited.
## 9. Privacy and data protection
9.1 Affiliates never see the personal data of referred customers; they see referral statuses and shortened details only. Collecting NX customer data or using it outside the Program is prohibited.
9.2 Each party processes personal data in accordance with the Saudi Personal Data Protection Law (PDPL) and related regulations, with appropriate security measures.
## 10. Suspension and termination
10.1 NX may suspend or terminate an account or reject referrals for breach of these terms, suspected fraud, or harm to its reputation, keeping a full record of decisions.
10.2 On termination for breach, unpaid commissions arising from the breach are forfeited. Legitimate available commissions remain withdrawable under these terms unless disputed or under investigation.
10.3 The Affiliate may end participation at any time from the dashboard or by written request. Termination does not affect referrals locked before its date except as these terms provide.
## 11. Liability and indemnity
11.1 The Program is provided as is. NX does not guarantee the continuation of any offer or commission rate, or any sales volume, and is not liable for indirect losses or lost profits of the Affiliate.
11.2 The Affiliate indemnifies NX against claims, fines and damages arising from their breach of these terms, the regulations, or third-party rights.
11.3 In all cases, NX's liability to the Affiliate is capped at the total commissions paid to them in the twelve months preceding the claim.
## 12. Changes to these terms
12.1 These terms may be updated in a new version published on this page and in the affiliate dashboard. The new version applies to new referrals from its publication date, and continued participation after publication is acceptance.
## 13. Governing law and disputes
13.1 These terms are governed by the laws of the Kingdom of Saudi Arabia. The courts of Riyadh have jurisdiction over any dispute, after a thirty-day attempt at amicable resolution from written notice.
13.2 If any clause is held invalid, the remaining clauses stay in force. NX's silence about a breach is not a waiver of its rights.$en$)
    ON CONFLICT (version) DO NOTHING;
    UPDATE affiliate_terms SET is_current = false WHERE is_current AND version = '1';
    UPDATE affiliate_terms SET is_current = true WHERE version = '2';
  END IF;
END $$;
