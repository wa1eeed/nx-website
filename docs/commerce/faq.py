# -*- coding: utf-8 -*-
"""أسئلة شائعة لكل حل تجارة — للزائر أولًا، ولمحرّكات الإجابة ثانيًا.

لماذا تُكتب هنا لا في صفحة منفصلة: محرّكات الإجابة (قوقل، و«شات جي بي تي»
و«جيميناي» وغيرها) تقتبس الجواب الذي يقع تحت سؤال مطابق لما يكتبه الباحث.
فالسؤال يُصاغ بلغة السائل لا بلغة التسويق، والجواب يبدأ بالإجابة في جملته
الأولى ثم يفصّل — لأن ما يُقتبس عادةً هو الجملة الأولى وحدها.

وكل جواب هنا مقيَّد بما تقوله الصفحة نفسها: لا مدد إطلاق ولا أسعار ولا اسم
مزوّد مدفوعات. ما لا نلتزم به على الصفحة لا نلتزم به هنا.

الشكل: FAQ[lang][slug] = [(سؤال، جواب), ...]  —  و'' للصفحة الجامعة.
"""

_SAMA_AR = "المدفوعات تُنفَّذ عبر مزوّد مدفوعات مرخّص من البنك المركزي السعودي"
_SAMA_EN = "Payments run through a payment provider licensed by the Saudi Central Bank"

FAQ = {
"ar": {

"": [
 ("ما هي حلول التجارة الذكية من NX؟",
  "هي حزمة بنى جاهزة للمدفوعات والأسواق الرقمية، كل واحدة مبنية لنموذج عمل محدّد: سوق متعدد البائعين، أو مدفوعات داخل منتجك، أو حجوزات، أو تحويل مستحقات، أو عمولات تسويق. تختار البنية التي تناسب نشاطك ونجهّزها باسمك."),
 ("ما الفرق بينها وبين بوابة دفع عادية؟",
  "بوابة الدفع تقبض المبلغ فقط. هذه الحلول تقرّر بعد القبض: من يأخذ كم، ومتى يُفرج عن المال، وكيف يُقسَّم بين أطراف الصفقة — وهو ما يحتاجه السوق متعدد الأطراف ولا تقدّمه البوابة وحدها."),
 ("هل الحلول جاهزة أم تُبنى من الصفر؟",
  "الاثنان معًا. بعضها يُجهَّز من منصة وقوالب جاهزة فيكون التنفيذ تهيئة وإعدادًا، وبعضها يُبنى حول متطلباتك حين تتجاوز متطلباتك الإعدادات الجاهزة. نحدّد أيّهما يناسبك بعد مراجعة متطلباتك."),
 ("هل المنصّة تحمل علامتنا التجارية؟",
  "نعم. الواجهات بهويتك وعلى نطاقك، ويتعامل عملاؤك مع اسم شركتك لا مع اسم NX."),
 ("كيف نعرف التكلفة ومدّة الإطلاق؟",
  f"بعد مراجعة متطلباتك. نطاق التجهيز وما يُربَط وموعد الإطلاق كلها تُحسم في مرحلة المراجعة، ولا نعطي رقمًا أو مدّة قبلها. و{_SAMA_AR}."),
],

"marketplace": [
 ("ما الفرق بين NX Marketplace Engine و NX Market Builder؟",
  "Engine يبدأ من متطلبات شركتك فيخصّص الواجهات وسير العمل والصلاحيات، و Builder يبدأ من منصة وقوالب جاهزة فيركّز التنفيذ على التهيئة والإعداد. اختر Engine حين تتجاوز متطلباتك ما تسمح به الإعدادات الجاهزة."),
 ("متى نعرف مدّة الإطلاق والتكلفة؟",
  "بعد مراجعة المتطلبات. ما يُخصَّص وما يُربَط ومتى نطلق تُحسم كلها بعد المراجعة، فلا نعطي مدّة ولا تكلفة قبل أن نعرف نطاق المشروع."),
 ("هل يمكن ربط السوق بأنظمتنا الحالية؟",
  "نعم، والتكاملات تُحدَّد وتُختبر ضمن نطاق المشروع. نراجع أنظمتك القائمة — مخزون أو محاسبة أو غيرها — ونتّفق على ما يُربَط قبل أن نبدأ."),
 ("هل يدعم صلاحيات مختلفة لكل دور في الفريق؟",
  "نعم. الصلاحيات جزء ممّا نخصّصه، فيكون لكل دور في فريق التشغيل ما يراه وما يستطيع تغييره."),
 ("هل يصلح إذا كان البائع يمرّ بمراجعة قبل اعتماده؟",
  "نعم، وهذا من أكثر ما يدفع الشركات إلى Engine. رحلات الاعتماد متعدّدة المراحل من الأشياء التي لا يسعها قالب جاهز فنخصّصها لك."),
],

"pay-for-saas": [
 ("ما معنى «مدفوعات داخل منتجك»؟",
  "أن يصير كل عميل من عملاء نظامك تاجرًا فرعيًا يستقبل مدفوعاته عبر منتجك، فتأخذ أنت حصة من كل عملية تمرّ. بدل أن يذهب عميلك لبوابة دفع منفصلة، يدفع عميله داخل نظامك."),
 ("ما نوع الأنظمة التي تناسبها؟",
  "الأنظمة التي يستقبل عملاؤها مدفوعات يوميًا: أنظمة حجز الصالونات، والعيادات، ونقاط البيع للمطاعم، وإدارة الأندية الرياضية وما شابهها."),
 ("كيف تربح شركتنا من هذا؟",
  "بثلاث طرق: حصة من كل عملية يدفعها عملاء عملائك، واشتراكات تُحصَّل تلقائيًا، وباقات رسوم تختلف بحسب حجم العميل."),
 ("هل نحتاج ترخيص مدفوعات لأنفسنا؟",
  f"لا. {_SAMA_AR}، وأنت تبني فوقه."),
 ("هل يحمل اسم شركتنا أم اسم مزوّد الدفع؟",
  "اسم شركتك. تجربة الدفع تحدث داخل منتجك وبهويتك."),
],

"services": [
 ("كيف يحمي النظام العميل ومقدّم الخدمة معًا؟",
  "يُحجز المبلغ على بطاقة العميل وقت الطلب ولا يُحصَّل إلا بعد أن يؤكّد اكتمال الخدمة. فالعميل لا يدفع مقابل عمل لم يتم، ومقدّم الخدمة يعرف أن المبلغ محجوز قبل أن يتحرّك."),
 ("ما الخدمات التي تناسبها هذه البنية؟",
  "الخدمات الميدانية التي تُنجَز ثم تُقبض: السباكة والكهرباء والتنظيف وصيانة التكييف وصيانة السيارات المتنقلة وما يشبهها."),
 ("كيف تربح المنصّة؟",
  "عمولة من كل خدمة مكتملة، واشتراكات مميّزة لمقدّمي الخدمة، ورسوم على الطلب العاجل أو خارج أوقات العمل."),
 ("ماذا لو لم تكتمل الخدمة؟",
  "لا يُحصَّل المبلغ. الحجز على البطاقة لا يتحوّل إلى تحصيل إلا بعد تأكيد الاكتمال."),
 ("هل تصلح لشركة تبدأ بمدينة واحدة؟",
  "نعم. البنية نفسها تعمل بمقدّم خدمة واحد أو بشبكة، والتوسّع يكون بإضافة المدن ومقدّمي الخدمة لا بتغيير النظام."),
],

"booking": [
 ("كيف تُطبَّق سياسة الإلغاء؟",
  "تلقائيًا وقت الإلغاء، بلا مراجعة يدوية. تكتب سياستك مرة — كم يُسترَد ومتى — فيحسب النظام المبلغ المسترد وينفّذه بنفسه."),
 ("ما الأنشطة التي تناسبها؟",
  "كل نشاط يبيع وقتًا أو مكانًا: الشاليهات والاستراحات، والعيادات، والملاعب، والصالونات، وتأجير السيارات، والتجارب السياحية."),
 ("متى يُحصَّل مبلغ الحجز؟",
  "يُحجز وقت الحجز ويُحصَّل وفق سياستك أنت. تحدّد أنت اللحظة التي يتحوّل فيها الحجز إلى تحصيل."),
 ("كيف تربح المنصّة؟",
  "عمولة من كل حجز، واشتراكات لمقدّمي الخدمة، ورسوم إلغاء بحسب السياسة المعلنة."),
 ("هل يمكن استرداد جزء من المبلغ؟",
  "نعم. الاسترداد الجزئي جزء من السياسة، ويُحسَب وينفَّذ آليًا عند الإلغاء."),
],

"payouts": [
 ("متى يستلم المندوب مستحقّاته؟",
  "متى شاء. يرى أرباحه لحظيًا ويطلب سحبها، وتتولّى البنية التحويل إلى حسابه البنكي بدل الكشوف الشهرية والتحويلات اليدوية."),
 ("ما الشركات التي تحتاج هذه البنية؟",
  "كل من يدفع لعدد كبير من الأفراد بشكل متكرّر: شركات التوصيل، والأساطيل، وشركات المندوبين، والعمالة المرنة."),
 ("ما قيمتها لشركتنا؟",
  "رسوم اختيارية على السحب الفوري، وولاء أعلى للمناديب لأن مستحقّاتهم واضحة ومتاحة، وتقارير دقيقة لكل مندوب ولكل مدينة."),
 ("هل تلغي الكشوف الشهرية؟",
  "نعم، هذا جوهرها. بدل كشف شهري وتحويل يدوي، يصير لكل مندوب رصيد حيّ وتحويل يبدأ بطلبه هو."),
 ("هل يحتاج المندوب حسابًا بنكيًا؟",
  "نعم، التحويل يذهب إلى حسابه البنكي."),
],

"affiliate": [
 ("كيف يُحتسب حقّ المسوّق؟",
  "بتتبّع مصدر كل عملية. لكل مسوّق رابطه، والنظام يتتبّع العملية حتى الدفع فتُوزَّع الأموال على المتجر والمسوّق والمنصّة في لحظة البيع لا بعدها."),
 ("متى يُدفع للمسوّق؟",
  "عند الدفع، لا في دورة صرف لاحقة. التوزيع يحدث مع العملية نفسها."),
 ("ما المتاجر التي تناسبها؟",
  "المتاجر التي يشتري منها الناس بالتوصية: الإلكترونيات، ومستحضرات التجميل، والأزياء، والمنتجات الرقمية."),
 ("كيف تربح المنصّة؟",
  "عمولة من كل عملية تمرّ عبر مسوّق، واشتراكات للمتاجر المشاركة، وباقات مميّزة للمسوّقين."),
 ("هل يمكن لكل متجر تحديد نسبته؟",
  "نعم، قواعد العمولة من الأشياء التي تُضبَط لكل متجر."),
],

"franchise": [
 ("كيف تصل رسوم الامتياز دون مطالبات؟",
  "تُقتطع من كل فاتورة لحظة دفعها. كل فرع حساب فرعي مستقل، وتُؤخذ رسوم الامتياز ومساهمة صندوق التسويق تلقائيًا قبل أن يصل الباقي للفرع — فلا تطالب فرعًا بشيء."),
 ("ما العلامات التي تناسبها؟",
  "العلامات ذات الامتيازات والمجموعات متعدّدة العلامات: المقاهي، والمطاعم السريعة، ومراكز التدريب، والصالونات."),
 ("هل لكل فرع حسابه المستقل؟",
  "نعم، كل فرع حساب فرعي مستقل تحت مظلّة دفع واحدة للعلامة."),
 ("كيف يُموَّل صندوق التسويق؟",
  "تلقائيًا، بمساهمة تُقتطع من كل فاتورة مثل رسوم الامتياز — فلا يعتمد على تحصيل شهري من الفروع."),
 ("ما القيمة للعلامة؟",
  "رسوم امتياز تُحصَّل لحظيًا دون مطالبات، وصندوق تسويق يُموَّل من نفسه، ورسوم امتياز شهرية باشتراك متكرّر."),
],

"logistics-pay": [
 ("متى يُحصَّل مبلغ الشحنة؟",
  "بعد إثبات التسليم. يُحجز وقت الطلب، ولا يُحصَّل ويُوزَّع إلا بعد أن يثبت التسليم."),
 ("على من يُوزَّع المبلغ؟",
  "على الناقل والسائق والشريك، كلٌّ بحصّته، في العملية نفسها لا في تسوية لاحقة."),
 ("هل يتحقّق النظام من الناقلين؟",
  "نعم، التحقّق من الناقلين جزء من البنية قبل أن تمرّ عليهم أموال."),
 ("هل يُدمج داخل نظام إدارة النقل لدينا؟",
  "نعم، هذا تصميمه: دمج الدفع داخل نظام إدارة النقل بدل أن يكون نظامًا جانبيًا."),
 ("كيف تربح المنصّة؟",
  "عمولة من كل شحنة، واشتراكات للناقلين والأساطيل، ورسوم الخدمات الإضافية والشحن العاجل."),
],

"experts": [
 ("كيف يجمع الخبير بين الاشتراك والعمولة؟",
  "الاثنان يعملان معًا: اشتراك شهري من الخبير، ونسبة من كل جلسة أو خدمة يبيعها. فللمنصّة دخل ثابت ودخل متغيّر في آنٍ واحد."),
 ("من تناسبهم هذه المنصّة؟",
  "من يبيع وقته أو خبرته: المستشارون، والمدرّبون الرياضيون، والمصمّمون، وصنّاع المحتوى."),
 ("كيف يستلم الخبير مستحقّاته؟",
  "لكل خبير رصيد واضح يُحوَّل إلى حسابه. الانضمام والتحقّق أولًا، ثم البيع، ثم تحويل المستحقّات."),
 ("هل يُتحقَّق من الخبراء قبل البيع؟",
  "نعم، الانضمام والتحقّق خطوة سابقة لأي بيع على المنصّة."),
 ("هل يمكن بيع باقات ترويج داخل المنصّة؟",
  "نعم، وهي أحد مصادر دخل المنصّة إلى جانب الاشتراك والعمولة."),
],

"market-builder": [
 ("ما الفرق بين Market Builder و Marketplace Engine؟",
  "Builder يبدأ من منصة وقوالب جاهزة فيكون التنفيذ تهيئة وإعدادًا، و Engine يبدأ من متطلبات شركتك فيخصّص الواجهات وسير العمل. اختر Builder إذا كانت القوالب والقدرات الجاهزة تلائم نشاطك."),
 ("ماذا نحصل عليه بالضبط؟",
  "الأساس التقني الذي يجمع بائعيك في سوق واحد: واجهة بهويتك، ونطاق خاص، وإدارة للبائعين والعمولات والأرصدة."),
 ("من يجهّز المنصّة؟",
  "فريق NX. نراجع ملاءمة الحل لنشاطك أولًا، ثم نحدّد نطاق التجهيز والإطلاق."),
 ("ما الذي يحدّد نطاق التجهيز؟",
  "القدرات المتاحة في المنصة والقوالب. ما تسمح به القوالب الجاهزة هو ما يُجهَّز، وما يتجاوزها ينتقل إلى Marketplace Engine."),
 ("هل السوق يحمل علامتنا؟",
  "نعم، واجهة بهويتك وعلى نطاق خاص بك."),
],

},
}

FAQ["en"] = {

"": [
 ("What are NX commerce solutions?",
  "They are ready payment and marketplace foundations, each built for one business model: a multi-vendor marketplace, payments inside your own product, bookings, payouts, or affiliate commissions. You pick the one that fits your business and we set it up under your brand."),
 ("How is this different from a payment gateway?",
  "A gateway only takes the money. These solutions decide what happens after it is taken: who gets how much, when the money is released, and how it splits between the parties in a deal — which is what a multi-party marketplace needs and a gateway alone does not provide."),
 ("Are the solutions ready-made or built from scratch?",
  "Both. Some are set up from a ready platform and templates, so the work is configuration; others are built around your requirements when those requirements go beyond what the settings allow. Which one suits you is decided after we review your requirements."),
 ("Does the platform carry our brand?",
  "Yes. The interfaces use your identity on your own domain, and your customers deal with your company rather than with NX."),
 ("How do we find out the cost and the launch date?",
  f"After your requirements are reviewed. Scope, integrations and the launch date are all settled in that review, and we do not quote a figure or a timeline before it. {_SAMA_EN}."),
],

"marketplace": [
 ("What is the difference between NX Marketplace Engine and NX Market Builder?",
  "Engine starts from your company's requirements and customises the interfaces, workflows and permissions; Builder starts from a ready platform and templates, so the work is configuration. Choose Engine when your requirements go beyond what ready settings allow."),
 ("When do we learn the timeline and the cost?",
  "After the requirements review. What gets customised, what gets integrated and when it launches are all settled afterwards, so we do not give a timeline or a cost before the scope is known."),
 ("Can the marketplace connect to our existing systems?",
  "Yes, and the integrations are defined and tested within the project scope. We review the systems you already run — inventory, accounting or others — and agree what gets connected before work starts."),
 ("Does it support different permissions per team role?",
  "Yes. Permissions are part of what we customise, so each role on your operations team sees and changes only what it should."),
 ("Does it work if a vendor needs approval before going live?",
  "Yes, and this is one of the main reasons companies choose Engine. Multi-stage approval journeys are exactly what a ready template cannot hold, so we build them for you."),
],

"pay-for-saas": [
 ("What does “payments inside your product” mean?",
  "It means every customer of your system becomes a sub-merchant taking payments through your product, and you earn a share of every transaction that passes. Instead of sending your customer to a separate gateway, their customer pays inside your system."),
 ("What kind of systems does it suit?",
  "Systems whose customers take payments every day: salon booking systems, clinics, restaurant point of sale, gym and club management and the like."),
 ("How does our company earn from it?",
  "Three ways: a share of every transaction your customers' customers pay, subscriptions collected automatically, and fee tiers that vary with customer size."),
 ("Do we need our own payment licence?",
  f"No. {_SAMA_EN}, and you build on top of it."),
 ("Does it carry our name or the payment provider's?",
  "Yours. The payment experience happens inside your product, under your identity."),
],

"services": [
 ("How does it protect the customer and the provider at the same time?",
  "The amount is held on the customer's card when the job is requested and is only captured once they confirm the work is done. The customer does not pay for work that did not happen, and the provider knows the money is held before they set out."),
 ("Which services does this suit?",
  "Field services that are completed and then paid: plumbing, electrical, cleaning, air-conditioning maintenance, mobile car servicing and similar."),
 ("How does the platform earn?",
  "A commission on every completed job, premium subscriptions for providers, and fees on urgent or out-of-hours requests."),
 ("What happens if the service is never completed?",
  "Nothing is captured. A hold on the card only becomes a charge after completion is confirmed."),
 ("Does it work for a company starting in one city?",
  "Yes. The same structure runs with a single provider or a whole network, and growth means adding cities and providers rather than changing the system."),
],

"booking": [
 ("How is the cancellation policy applied?",
  "Automatically at the moment of cancellation, with no manual review. You write your policy once — how much is refunded and when — and the system works out the refund and carries it out itself."),
 ("Which businesses does it suit?",
  "Any business selling time or space: chalets and rest houses, clinics, sports pitches, salons, car rental and tourism experiences."),
 ("When is the booking amount captured?",
  "It is held at the time of booking and captured according to your own policy. You decide the moment a hold becomes a charge."),
 ("How does the platform earn?",
  "A commission on every booking, subscriptions for providers, and cancellation fees under the published policy."),
 ("Can part of the amount be refunded?",
  "Yes. Partial refunds are part of the policy, calculated and carried out automatically on cancellation."),
],

"payouts": [
 ("When does a courier receive their earnings?",
  "Whenever they want. They see their earnings live and request a withdrawal, and the infrastructure handles the transfer to their bank account instead of monthly statements and manual transfers."),
 ("Which companies need this?",
  "Anyone paying a large number of individuals repeatedly: delivery companies, fleets, courier firms and flexible workforces."),
 ("What is the value to our company?",
  "Optional fees on instant withdrawal, stronger courier loyalty because their earnings are visible and available, and precise reporting per courier and per city."),
 ("Does it replace monthly statements?",
  "Yes, that is the point of it. Instead of a monthly statement and a manual transfer, every courier has a live balance and a transfer that starts with their own request."),
 ("Does the courier need a bank account?",
  "Yes, the transfer goes to their bank account."),
],

"affiliate": [
 ("How is the affiliate's share worked out?",
  "By tracking the source of every order. Each affiliate has their own link, and the system follows the order through to payment, so the money splits between merchant, affiliate and platform at the moment of sale rather than after it."),
 ("When does the affiliate get paid?",
  "At payment, not in a later payout cycle. The split happens with the transaction itself."),
 ("Which merchants does it suit?",
  "Merchants people buy from on a recommendation: electronics, cosmetics, fashion and digital products."),
 ("How does the platform earn?",
  "A commission on every order that comes through an affiliate, subscriptions for participating merchants, and premium tiers for affiliates."),
 ("Can each merchant set its own rate?",
  "Yes, commission rules are among the things configured per merchant."),
],

"franchise": [
 ("How do franchise fees arrive without chasing anyone?",
  "They are taken out of every invoice the moment it is paid. Each branch is its own sub-account, and the franchise fee and the marketing fund contribution come off automatically before the rest reaches the branch — so no branch is ever chased for them."),
 ("Which brands does it suit?",
  "Brands running franchises and multi-brand groups: coffee shops, quick-service restaurants, training centres and salons."),
 ("Does each branch have its own account?",
  "Yes, every branch is an independent sub-account under one payment umbrella for the brand."),
 ("How is the marketing fund financed?",
  "Automatically, by a contribution taken from each invoice just like the franchise fee — so it does not depend on collecting from branches monthly."),
 ("What is the value to the brand?",
  "Franchise fees collected instantly without chasing, a marketing fund that finances itself, and monthly franchise fees as recurring subscriptions."),
],

"logistics-pay": [
 ("When is the shipment amount captured?",
  "After proof of delivery. It is held at the time of the order and is only captured and split once delivery is proven."),
 ("Who does the money go to?",
  "To the carrier, the driver and the partner, each with their share, in the same transaction rather than in a later settlement."),
 ("Does the system verify carriers?",
  "Yes, carrier verification is part of the structure before any money passes through them."),
 ("Does it sit inside our transport management system?",
  "Yes, that is how it is designed: payment built into the transport management system rather than running alongside it."),
 ("How does the platform earn?",
  "A commission on every shipment, subscriptions for carriers and fleets, and fees on added services and express shipping."),
],

"experts": [
 ("How does an expert combine a subscription with a commission?",
  "Both run together: a monthly subscription from the expert, and a percentage of every session or service they sell. So the platform has fixed income and variable income at the same time."),
 ("Who is this platform for?",
  "Anyone selling their time or expertise: consultants, sports coaches, designers and content creators."),
 ("How does an expert receive what they are owed?",
  "Every expert has a clear balance that transfers to their account. Onboarding and verification first, then sales, then the payout."),
 ("Are experts verified before they can sell?",
  "Yes, onboarding and verification come before any sale on the platform."),
 ("Can promotion packages be sold inside the platform?",
  "Yes, and they are one of the platform's income streams alongside subscriptions and commission."),
],

"market-builder": [
 ("What is the difference between Market Builder and Marketplace Engine?",
  "Builder starts from a ready platform and templates, so the work is configuration; Engine starts from your company's requirements and customises the interfaces and workflows. Choose Builder when the ready templates and capabilities already suit your business."),
 ("What exactly do we get?",
  "The technical foundation that brings your vendors into one marketplace: an interface in your identity, your own domain, and management of vendors, commissions and balances."),
 ("Who sets the platform up?",
  "The NX team. We review whether the solution fits your business first, then define the scope of setup and launch."),
 ("What determines the scope of the setup?",
  "The capabilities available in the platform and its templates. What the ready templates allow is what gets set up; anything beyond that moves to Marketplace Engine."),
 ("Does the marketplace carry our brand?",
  "Yes, an interface in your identity on a domain of your own."),
],

}
