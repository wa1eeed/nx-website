# NX BUSINESS HUB
## Master Project Specification & Implementation Directive

جميع المتطلبات الواردة في هذا المستند تعتبر مواصفات مشروع واحد متكامل، وليست مشروعين منفصلين. هذا المستند هو المرجع التنفيذي الموحد للمشروع.

### الرؤية النهائية للمشروع

المطلوب تطوير Backend ومنظومة إدارة وتشغيل مركزية للموقع الرسمي لشركة NX Solutions تحت اسم داخلي NX Business Hub. المنظومة ليست منتج SaaS مستقلا، وليست مجرد محرك صفحات هبوط، وإنما البنية التحتية الأساسية لإدارة مختلف أقسام ووظائف الموقع الرسمي الحالية والمستقبلية.

تبدأ المرحلة الحالية بالوحدات التالية: Central Administration Dashboard، Landing Page Engine، Campaign Management، Affiliate Marketing Program، Affiliate Portal، Tracking & Attribution Engine، Dynamic Forms، Lead Management، Basic Customer & Opportunity Management، Payment Records، Referral Management، Commission Management، Analytics، Notifications، API & Webhooks، MCP Integration.

جهز البنية لإضافة إدارة الطلبات والمدفوعات الإلكترونية والفواتير والاشتراكات والعقود وعروض الأسعار وبوابة العملاء والتواصل وخدمة العملاء وإدارة محتوى الموقع. لا تنفذ الوحدات المستقبلية الآن، ولكن أسس البنية لإضافتها دون إعادة بناء المشروع أو تكرار البيانات أو منطق الأعمال.

### Public Website Structure

حافظ على الموقع الرسمي الحالي والمدونة وجميع وظائفهما. اعتمد `https://www.nx.sa/landing` كمركز صفحات الهبوط، و`https://www.nx.sa/landing/{slug}` لكل صفحة منشورة. ادعم النطاقين `landing.nx.sa` و`www.landing.nx.sa` بالتوجيه إلى المسار الأساسي وفق المواصفات. استبدل التنفيذ الحالي لبرنامج التسويق بالعمولة على `https://nx.sa/affiliate` بالكامل بالبرنامج الجديد المدمج أصليا في NX Business Hub، مع المحافظة على نفس الرابط العام ودعم المسارات الخاصة بالتسجيل وتسجيل الدخول ولوحة المسوق. افحص وترحل الحسابات والبيانات والأكواد والإحالات والمستحقات القائمة إن وجدت قبل إزالة التنفيذ القديم.

### Unified Management

Backend مركزي ومنطق أعمال موحد. تتعامل الواجهات العامة ولوحة الإدارة ولوحة المسوقين وMCP وAPIs مع نفس الخدمات والبيانات والصلاحيات. لا تنشئ Backend منفصلا لكل وحدة دون ضرورة. أعد استخدام لوحة الإدارة والمصادقة وقاعدة البيانات والخدمات الموجودة متى كانت مناسبة بعد الفحص.

### Affiliate Marketing Integration

كل مسوق معتمد يحصل على كود إحالة فريد. جميع صفحات الهبوط العامة والمنشورة والمؤهلة للتسويق بالعمولة تظهر تلقائيا داخل لوحة المسوق مع رابط خاص لكل صفحة يحمل كوده. مدة التتبع الافتراضية 90 يوما. عند تواصل العميل بصورة مؤكدة خلال فترة الإحالة الصالحة يسجل كعميل مهتم وتثبت الإحالة على الفرصة التجارية. لا تعتبر الإحالة ناجحة إلا بعد تسجيل واعتماد دفعة مالية فعلية ومؤهلة. تحتسب العمولة وفقا للقواعد المعتمدة والمبالغ المحصلة فعليا.

### Specification Preservation & Implementation Instructions

جميع معايير صناعة المحتوى والتصميم والإخراج التسويقي وCRO وSales Funnels وSEO وAEO وGEO وMCP والأداء والأمان والجودة في الجزء الأول إلزامية، وكذلك متطلبات البنية المركزية ولوحات التحكم والتسويق بالعمولة والتتبع والعملاء والمدفوعات والعمولات في الجزء الثاني ضمن مراحل التنفيذ المحددة. لا تستبعد متطلبات بسبب كثرتها. وحد التكرار دون فقدان المضمون. عند التعارض تعتمد هذه الرؤية والجزء الثاني في البنية والنطاق والأعمال والتسويق بالعمولة والمدفوعات.

اقرأ كامل المستند قبل التنفيذ. افحص المشروع الحالي، وأعد Master Implementation Plan وRequirements Traceability Matrix تربط كل متطلب بمعرف ووحدة ومرحلة واختبار قبول وحالة تنفيذ. وثق القرارات وقواعد الأعمال والبيانات وAPIs وMCP والصلاحيات. نفذ واختبر في Staging مع حفظ استقرار الموقع والمدونة. لا تعتبر Mock Data أو الواجهات الشكلية تنفيذا نهائيا. لا تستخدم AI API في وظائف يمكن تنفيذها برمجيا. لا تحذف بيانات أو تنشر على Production أو تغير DNS أو تنفذ عمليات مالية حقيقية دون تفويض. في النهاية راجع جميع البنود وقدم تقريرا بالتنفيذ والاختبارات والقيود والتأجيلات والإعدادات والتفويضات اللازمة.

---

# PART I — NX Campaign Engine
## AI-Powered Landing Pages & Conversion Marketing System

أريد منك تطوير وتنفيذ منظومة متكاملة لإنشاء وإدارة ونشر صفحات الهبوط التسويقية داخل موقع NX Solutions، بالاستفادة من نفس المنهجية والبنية التحتية التي اعتمدناها سابقا في تطوير المدونة وربطها مع MCP.

المشروع ليس مجرد إضافة قسم Landing Pages إلى الموقع، وإنما بناء محرك تسويقي وبيعي ذكي يمكن تشغيله وإدارته بالكامل من خلال نماذج الذكاء الاصطناعي عبر MCP، إضافة إلى الإدارة اليدوية المحددة في الجزء الثاني.

## 01 — الدور والخبرات المطلوبة منك

تعامل مع المشروع باعتبارك فريقا متكاملا من أفضل الخبراء العالميين في المجالات التالية:

- Senior Software Architecture
- AI-Native Product Engineering
- MCP Architecture
- Conversion Rate Optimization (CRO)
- Direct Response Copywriting
- Behavioral Psychology
- Digital Marketing Strategy
- Sales Funnel Engineering
- Growth Marketing
- Premium UI/UX Design
- Landing Page Design
- Technical SEO
- Answer Engine Optimization (AEO)
- Generative Engine Optimization (GEO)
- Marketing Analytics & Attribution

أريد أن تكون جودة المنظومة والصفحات الناتجة عنها منافسة لأفضل الممارسات التي تعتمدها كبرى شركات التقنية والتسويق العالمية. لا أريد تنفيذا تقليديا أو تصاميم نمطية تبدو وكأنها مولدة بالذكاء الاصطناعي.

## 02 — الهدف الاستراتيجي

تحويل موقع NX Solutions إلى أصل تسويقي وبيعي رقمي قابل للتوسع، بحيث نستطيع إطلاق صفحات تسويقية لأي منتج أو خدمة أو عرض أو حملة أو قطاع مستهدف من خلال إعطاء أمر باللغة الطبيعية إلى Claude أو أي نموذج ذكاء اصطناعي متصل عبر MCP.

يجب أن يستطيع النظام تحقيق الأهداف التالية:

- إنشاء صفحات تسويقية احترافية دون تدخل برمجي في كل مرة.
- تحويل الزوار إلى عملاء محتملين وصفقات فعلية.
- استقبال زيارات الحملات الإعلانية والسوشال ميديا.
- استقطاب زيارات عضوية من محركات البحث.
- تحسين فرص ظهور منتجاتنا وخدماتنا في إجابات منصات الذكاء الاصطناعي.
- قياس أداء الحملات وتحسينها بصورة مستمرة.
- بناء مكتبة متنامية من الأصول التسويقية الرقمية المملوكة للشركة.

معيار النجاح الأساسي ليس جمال الصفحة فقط، وإنما قدرتها على تحقيق نتائج تجارية قابلة للقياس.

## 03 — دراسة المشروع الحالي قبل التنفيذ

ابدأ بفحص المشروع الحالي بصورة شاملة، بما يشمل:

- Architecture
- Technology Stack
- Database Schema
- Blog System
- MCP Server
- Authentication & Authorization
- Media Management
- Storage & CDN
- Existing APIs
- Design System
- SEO Infrastructure
- Analytics
- Existing Integrations
- Deployment Architecture
- Existing Documentation

افهم بالتحديد كيف قمنا ببناء المدونة وربطها مع MCP وكيف يتم إنشاء المحتوى ونشره وإدارته. أعد استخدام المكونات والبنية التحتية والخدمات الموجودة متى كانت مناسبة، ولا تكرر بناء وظائف موجودة بالفعل. لا تغير البنية الحالية أو تضف تبعيات وتقنيات جديدة دون مبرر هندسي واضح. حافظ على استقرار الموقع والمدونة وجميع الخدمات الحالية.

## 04 — بنية الروابط والنطاقات

تكون الصفحة الرئيسية لمنظومة صفحات الهبوط على الرابط:

https://www.nx.sa/landing

مع دعم النطاقات التالية:

https://landing.nx.sa

https://www.landing.nx.sa

وتكون لكل صفحة تسويقية روابط مستقلة، مثل:

- https://www.nx.sa/landing/logistics-management-system
- https://www.nx.sa/landing/insurance-broker-platform
- https://www.nx.sa/landing/marketplace-solutions
- https://www.nx.sa/landing/open-banking-solutions

اعتمد مسار الموقع الرئيسي كعنوان Canonical أساسي للأرشفة، وقم بتوجيه النطاقات الفرعية إليه باستخدام Permanent Redirect مع المحافظة على مسارات الصفحات ومعلمات UTM والإحالة. يجب أن يكون هناك مصدر واحد للمحتوى، وعدم إنشاء نسخ متكررة من الصفحات أو قواعد البيانات. يجب ألا يتطلب إنشاء صفحة جديدة أو تعديلها أو نشرها إعادة بناء المشروع أو إعادة نشره برمجيا.

## 05 — Landing Pages Hub

قم بتصميم صفحة رئيسية احترافية تجمع جميع صفحات الهبوط العامة والمنشورة، بطريقة مشابهة لمفهوم الصفحة الرئيسية للمدونة، ولكن بهوية وتجربة تسويقية مستقلة.

يجب أن تتضمن:

- Hero Section احترافي.
- عنوانا رئيسيا قويا.
- وصفا تعريفيا وتسويقيا مدروسا.
- عرض الصفحات على هيئة بطاقات احترافية.
- صورة غلاف لكل صفحة.
- عنوان الصفحة ووصفها المختصر.
- نوع الحملة وتصنيفها.
- CTA مناسب لكل بطاقة.
- الحملات المميزة Featured Campaigns.
- التصنيفات والفلاتر.
- البحث داخل الصفحات.
- ترتيب الصفحات حسب الأولوية أو التاريخ.
- روابط داخلية ذات قيمة تسويقية وعضوية.
- Pagination قابلة للزحف والأرشفة.

عند نشر أي صفحة هبوط عامة من خلال MCP، يجب أن تظهر تلقائيا في الصفحة الرئيسية. يجب دعم إمكانية إنشاء صفحات غير مدرجة Unlisted لا تظهر في الصفحة الرئيسية، ولكن يمكن الوصول إليها من خلال روابطها المباشرة. افصل بين إعدادات ظهور الصفحة داخل الصفحة الرئيسية وإعدادات السماح بأرشفتها في محركات البحث. يجب ألا تكون الصفحة الرئيسية مجرد أرشيف للصفحات، بل صفحة تسويقية قوية بحد ذاتها، تستهدف اكتشاف منتجات الشركة وخدماتها وحلولها وعروضها التجارية.

## 06 — Dynamic Landing Page Builder

لا تعتمد على قالب ثابت وموحد لجميع صفحات الهبوط. قم بتطوير محرك ديناميكي قائم على Modular Component-Based Architecture بحيث يستطيع الذكاء الاصطناعي بناء كل صفحة من مجموعة مكونات تسويقية وتصميمية مستقلة، والتحكم في خصائصها وترتيبها وطريقة إخراجها.

يجب أن يستطيع الذكاء الاصطناعي التحكم في:

- Page Structure
- Section Selection
- Section Ordering
- Layout Variants
- Typography
- Color Schemes
- Background Styles
- Visual Hierarchy
- Media Placement
- CTA Placement
- Content Alignment
- Spacing & Density
- Navigation Visibility
- Form Placement
- Responsive Behavior
- Animation & Microinteractions

استخدم Structured Content Schemas ومكونات آمنة وقابلة لإعادة الاستخدام. لا تسمح بحقن أكواد JavaScript أو HTML أو CSS غير مقيدة. يجب أن يوازن النظام بين الحرية الإبداعية للذكاء الاصطناعي والمحافظة على جودة التصميم والأمان والهوية البصرية. لا أريد أن تكون جميع الصفحات متشابهة مع اختلاف النصوص فقط.

## 07 — أنواع صفحات الهبوط

يجب أن تدعم المنظومة إنشاء أنواع متعددة من الصفحات، تشمل على الأقل:

- Product Landing Pages
- SaaS Landing Pages
- Service Landing Pages
- Direct Sales Pages
- Promotional Offer Pages
- Lead Generation Pages
- Industry-Specific Landing Pages
- Paid Advertising Landing Pages
- Product Launch Pages
- Demo Booking Pages
- Consultation Booking Pages
- Comparison Pages
- Partnership Pages
- Waitlist Pages
- Event & Webinar Pages
- Limited-Time Campaigns

يجب أن يختار الذكاء الاصطناعي الاستراتيجية والتصميم والمحتوى المناسب لكل نوع، بدلا من فرض هيكلة واحدة على جميع الصفحات.

## 08 — مكتبة المكونات التسويقية

قم ببناء مكتبة متكاملة من المكونات التي يستطيع الذكاء الاصطناعي استخدامها عند تكوين الصفحات.

### Attention & Hook Components

- Hero Section
- Announcement Bar
- Powerful Headline
- Supporting Subheadline
- Unique Value Proposition
- Product Showcase
- Video Hero
- Split Hero
- Problem-Oriented Hero
- Offer-Oriented Hero

### Persuasion Components

- Customer Pain Points
- Problem & Solution
- Benefits Grid
- Features Grid
- Business Outcomes
- Before & After
- How It Works
- Product Screenshots
- Product Demonstration
- Industry Use Cases
- Comparison Tables
- Interactive Product Showcase
- ROI Calculator
- Cost Saving Calculator

### Trust Components

- Verified Testimonials
- Customer Logos
- Case Studies
- Verified Statistics
- Social Proof
- Security & Compliance
- Certifications
- Integrations
- Objection Handling
- FAQ

### Conversion Components

- Primary CTA
- Secondary CTA
- Sticky Mobile CTA
- Pricing Cards
- Offer Section
- Lead Capture Form
- Multi-Step Form
- WhatsApp CTA
- Book a Demo
- Request a Quote
- Book a Consultation
- Free Trial
- Final CTA
- Thank You Page

وفر Design Variants متعددة للمكونات المهمة حتى يستطيع الذكاء الاصطناعي اختيار الإخراج المناسب لطبيعة الحملة. لا تستخدم جميع المكونات في كل صفحة. استخدم فقط ما يخدم الرحلة التسويقية والهدف التجاري.

## 09 — Marketing Intelligence Framework

قبل إنشاء أي صفحة، يجب على الذكاء الاصطناعي إعداد Campaign Strategy داخلية تتضمن:

- Campaign Objective
- Ideal Customer Profile (ICP)
- Buyer Persona
- Target Industry
- Customer Pain Points
- Desired Outcomes
- Customer Awareness Level
- Buying Motivation
- Buying Objections
- Search Intent
- Traffic Source
- Competitive Alternatives
- Unique Selling Proposition
- Value Proposition
- Offer Strategy
- Available Proof & Evidence
- Primary Conversion Goal
- Secondary Conversion Goal
- Recommended Page Structure
- Recommended Copywriting Framework
- Visual Art Direction

يجب أن تكون هذه الاستراتيجية هي الأساس الذي يتم بناء الصفحة عليه.

### Customer Awareness Levels

راع مستوى وعي العميل وفقا للمراحل التالية:

- Unaware
- Problem Aware
- Solution Aware
- Product Aware
- Most Aware

لا تخاطب عميلا لا يدرك مشكلته بنفس الطريقة التي تخاطب بها عميلا يبحث عن سعر منتج محدد.

راع أيضا مرحلة العميل داخل Sales Funnel:

- TOFU
- MOFU
- BOFU

يجب أن تتغير الرسالة التسويقية وطول الصفحة ونوعية CTA بحسب مرحلة العميل ونية الشراء ومصدر الزيارة.

## 10 — World-Class Copywriting Standards

أريد أن تعتمد صناعة المحتوى على أفضل الممارسات العالمية في كتابة صفحات البيع والتسويق المباشر.

استخدم الأطر التالية بحسب ملاءمتها:

- AIDA — Attention, Interest, Desire, Action
- PAS — Problem, Agitate, Solution
- FAB — Features, Advantages, Benefits
- BAB — Before, After, Bridge
- Jobs to Be Done
- Direct Response Copywriting
- Outcome-Based Selling
- Value Proposition Design
- Storytelling
- Objection Handling
- Customer-Centric Messaging

لا تطبق الأطر بصورة آلية أو تكرر نفس التسلسل والأسلوب في جميع الصفحات.

### القواعد الإلزامية للمحتوى

- ابدأ بعنوان Hook قوي وواضح ومحدد.
- اجعل الزائر يفهم ماذا نقدم ولمن وما القيمة خلال الثواني الأولى.
- ركز على النتائج التي سيحصل عليها العميل وليس مجرد المميزات.
- حول المميزات التقنية إلى فوائد ونتائج تجارية.
- خاطب احتياجات العميل الحقيقية.
- قدم أسبابا مقنعة لاتخاذ القرار.
- وضح القيمة الفريدة مقارنة بالبدائل عندما تتوفر معلومات موثوقة.
- عالج الاعتراضات قبل طلب اتخاذ القرار.
- استخدم لغة طبيعية وتجارية احترافية.
- تجنب العبارات العامة والمستهلكة والحشو.
- تجنب الأسلوب النمطي الشائع في المحتوى المولد بالذكاء الاصطناعي.
- راع الثقافة التجارية والسلوك الشرائي في السوق السعودي.
- اجعل المحتوى قابلا للمسح البصري Scannable.
- استخدم عناوين فرعية ذكية وفقرات مختصرة.
- حدد طول الصفحة بناء على تعقيد العرض ودرجة وعي العميل.
- حافظ على الاتساق بين الإعلان ومحتوى الصفحة.
- لا تختلق عملاء أو شهادات أو أرقاما أو إحصائيات أو إنجازات أو شراكات.
- لا تستخدم ادعاءات غير قابلة للتحقق.
- لا تستخدم الندرة أو الاستعجال إلا إذا كانا حقيقيين.

لا أريد محتوى يشرح الخدمة فقط، وإنما محتوى مدروسا يجعل العميل يفهم قيمتها ويرغب في الحصول عليها ويتخذ الخطوة التالية.

## 11 — High-Converting Sales Funnel Architecture

تعامل مع كل صفحة باعتبارها رحلة بيعية متكاملة. يمكن أن تتضمن الرحلة، بحسب طبيعة الحملة:

1. Attention
2. Relevance
3. Problem Recognition
4. Interest
5. Desire
6. Value Demonstration
7. Trust Building
8. Objection Handling
9. Decision
10. Conversion

يجب أن يخدم كل قسم في الصفحة وظيفة تسويقية واضحة. لا تضف أقساما لمجرد ملء الصفحة أو إطالتها. احذف أي عنصر لا يخدم الإقناع أو الفهم أو الثقة أو التحويل أو حاجة الزائر المعلوماتية. طبق Message Match بين الإعلان والصفحة والعرض والـ CTA. ادعم اختلاف الهيكلة بين الحملات المدفوعة والزيارات العضوية وحملات إعادة الاستهداف والعملاء القادمين من التسويق المباشر.

## 12 — Conversion Rate Optimization (CRO)

حدد لكل صفحة هدف تحويل أساسي واضح Primary Conversion Goal. مثل:

- Request a Quote
- Book a Demo
- Book a Consultation
- WhatsApp Inquiry
- Lead Submission
- Free Trial
- Registration
- Subscription
- Purchase

طبق أفضل ممارسات تحسين التحويل، بما يشمل:

- Above-the-Fold Value Proposition.
- Primary CTA Above the Fold.
- Clear Visual Hierarchy.
- Minimal Distractions.
- Low-Friction Forms.
- Strategic CTA Placement.
- Mobile-First Conversion Experience.
- Relevant Trust Signals.
- Objection Reduction.
- Clear Offer Presentation.
- Clear Next Steps.
- Transparent Pricing عند ملاءمتها.
- Contextual CTA Copy.
- Sticky Mobile CTA عند ملاءمته.
- Conversion-Focused Thank You Pages.

يجب ألا يكون CTA مجرد زر عام مثل Contact Us إذا كان بإمكاننا استخدام دعوة أكثر تحديدا ووضوحا. على سبيل المثال:

- اطلب عرض سعر لنظام شركتك
- احجز عرضا توضيحيا للمنصة
- اكتشف كيف يمكن أتمتة عمليات شركتك
- ابدأ تجربتك المجانية
- ناقش احتياجات مشروعك مع فريقنا

اختر CTA وفقا للعرض والهدف والجمهور، وليس بناء على قالب ثابت. لا تفترض وجود معدل تحويل مضمون، وإنما ابن النظام بحيث نستطيع قياس التحويلات وتحسينها بناء على البيانات الفعلية.

## 13 — Premium Visual Design & Art Direction

أريد أن تكون جودة التصميم والإخراج البصري بمستوى أفضل شركات التقنية العالمية.

اعتمد المبادئ التالية:

- Premium Visual Experience
- Conversion-Focused Design
- Editorial Design Quality
- Strong Visual Hierarchy
- Modern Typography
- Strategic White Space
- High-Quality Visual Assets
- Professional Product Presentation
- Visual Storytelling
- Consistent Brand Identity
- Responsive Design
- Mobile-First Experience
- Accessibility
- WCAG 2.2 AA

استخدم الهوية البصرية الرسمية الحالية لشركة NX Solutions، بما يشمل الشعار والألوان والخطوط المعتمدة. ادعم اللغة العربية RTL واللغة الإنجليزية LTR بصورة أصلية. يجب أن يحدد الذكاء الاصطناعي Art Direction لكل حملة قبل تصميمها. على سبيل المثال:

- Enterprise Corporate
- Premium SaaS
- Minimalist Technology
- Modern Editorial
- Product-Led Design
- Bold Promotional
- Industry-Specific Professional
- Data-Driven Design
- Cinematic Technology

لا تجعل جميع الصفحات تستخدم نفس الخلفيات والتخطيطات والأيقونات والأقسام والتدرجات اللونية. تجنب الإفراط في:

- Gradients
- Glassmorphism
- Generic AI Illustrations
- Excessive Animations
- Decorative Elements
- Repetitive Cards
- Generic Stock Photography

استخدم صور المنتجات الفعلية وواجهاتها وأصول الشركة المعتمدة متى كانت متوفرة. يجب أن يخدم التصميم الرسالة التسويقية وليس العكس.

## 14 — Advanced SEO Architecture

طبق أفضل الممارسات التقنية والتحريرية الحديثة لمحركات البحث على الصفحة الرئيسية وجميع الصفحات المؤهلة للأرشفة.

يشمل ذلك:

- Server-Side Rendering أو Pre-Rendering المناسب للبنية الحالية.
- Crawlable HTML.
- Semantic HTML5.
- Dynamic Meta Titles.
- Dynamic Meta Descriptions.
- Unique H1.
- Semantic Heading Hierarchy.
- SEO-Friendly Slugs.
- Canonical URLs.
- Dynamic XML Sitemap.
- Robots.txt.
- Index / Noindex Controls.
- Internal Linking.
- Breadcrumbs.
- Image Alt Text.
- Open Graph.
- Social Sharing Metadata.
- JSON-LD Structured Data.
- Hreflang عند توفر نسخ لغوية متكافئة.
- Redirect Management.
- Google Search Console Readiness.
- Core Web Vitals.
- Orphan Pages Prevention.
- Duplicate Content Prevention.
- Keyword Cannibalization Prevention.

ادعم Structured Data المناسبة للمحتوى الفعلي، مثل:

- Organization
- WebPage
- CollectionPage
- ItemList
- Service
- SoftwareApplication
- Product
- Offer
- BreadcrumbList
- FAQPage عند ملاءمتها

لا تستخدم Schema Markup غير مطابق للمحتوى الظاهر.

### SEO Content Strategy

قبل إنشاء صفحة قابلة للأرشفة، حدد:

- Primary Keyword
- Secondary Keywords
- Semantic Keywords
- Long-Tail Keywords
- Commercial Search Intent
- Transactional Search Intent
- Relevant Search Queries
- Related Topics
- Internal Linking Opportunities
- Existing Content Overlap
- Unique Content Value

لا تستخدم Keyword Stuffing. لا تنشئ صفحات متعددة متشابهة تستهدف اختلافات طفيفة في الكلمات المفتاحية. عند توفر أدوات البحث، استخدم بيانات حقيقية بدلا من اختلاق أحجام البحث أو مؤشرات المنافسة. يجب أن تتناسب استراتيجية SEO مع الهدف التجاري للصفحة دون إضعاف قدرتها على التحويل.

## 15 — AEO & GEO Strategy

أريد أن تكون الصفحات مهيأة للاكتشاف والفهم والاسترجاع والاستشهاد بها من خلال محركات البحث ومنصات الذكاء الاصطناعي، مثل:

- ChatGPT Search
- Google AI Search
- Gemini
- Perplexity
- Microsoft Copilot
- Claude Web Search

اعتمد أفضل الممارسات الموثقة والحديثة، بما يشمل:

- Answer-First Content
- Entity-Based SEO
- Semantic Content Architecture
- Clear Product Definitions
- Clear Service Definitions
- Natural Language Questions
- Question-Based Headings
- Concise Direct Answers
- Fact-Based Statements
- Original Insights
- Verifiable Information
- Consistent Brand Entity Information
- Topical Authority
- Structured Information
- Transparent Business Information
- Accurate Product Specifications
- Content Freshness
- Relevant Internal Links

يجب أن تكون العلاقة بين NX Solutions ومنتجاتها وخدماتها والقطاعات التي تستهدفها واضحة وقابلة للفهم آليا. ادعم إمكانية استرجاع المعلومات المهمة دون الحاجة إلى تنفيذ JavaScript معقد. راجع أحدث السياسات الرسمية الخاصة بزواحف محركات البحث ومنصات الذكاء الاصطناعي. افصل بين سياسات السماح بالزحف لأغراض البحث والاسترجاع وسياسات استخدام المحتوى لأغراض تدريب النماذج. لا تعتمد على ممارسات GEO وAEO غير المثبتة، ولا تدع أن أي إجراء يضمن ظهور الشركة داخل إجابات الذكاء الاصطناعي.

## 16 — Social Media & Campaign Sharing

نظرا لأن صفحات الهبوط ستكون وجهة رئيسية للحملات التسويقية التي نشاركها على السوشال ميديا، يجب أن تدعم كل صفحة:

- Custom Open Graph Title
- Custom Open Graph Description
- Custom Social Sharing Image
- X Card Metadata
- WhatsApp Link Preview
- LinkedIn Link Preview
- Facebook Link Preview
- Campaign Tracking URLs
- UTM Parameters

يجب أن يستطيع الذكاء الاصطناعي تخصيص بيانات المشاركة الاجتماعية لكل حملة. وفر آلية لإنشاء روابط تسويقية مستقلة بحسب القناة، مثل:

- X
- LinkedIn
- Instagram
- TikTok
- Snapchat
- WhatsApp
- Email
- Google Ads
- Direct Outreach

حافظ على معلمات التتبع عند إعادة توجيه الروابط.

## 17 — Performance & Technical Quality

استهدف تحقيق مؤشرات Core Web Vitals الجيدة:

- LCP ≤ 2.5 seconds
- INP ≤ 200 milliseconds
- CLS ≤ 0.1

على مستوى الشريحة المئوية 75 من الزيارات الفعلية عند توفر البيانات. استخدم التقنيات المناسبة للبنية الحالية، بما يشمل:

- Responsive Images
- WebP / AVIF
- Image Optimization
- CDN
- Caching
- Font Optimization
- Lazy Loading
- Minimal JavaScript
- Code Splitting
- Database Query Optimization

أعد استخدام نظام إدارة الوسائط والتخزين الحالي. لا تجعل المؤثرات البصرية أو كثرة المكونات تؤثر سلبا على سرعة تحميل الصفحة. يجب أن تعمل الصفحات بكفاءة على الهواتف المحمولة والاتصالات البطيئة.

## 18 — Lead Management & Sales Funnel Tracking

يجب أن يحتوي النظام على آلية مركزية لاستقبال وإدارة العملاء المحتملين القادمين من الحملات. ادعم:

- Dynamic Lead Forms
- Custom Form Fields
- Campaign ID
- Lead Source
- UTM Attribution
- Lead Status
- Lead Qualification
- Duplicate Detection
- Spam Protection
- Notifications
- Webhooks
- CRM Integration
- Conversion Tracking
- Sales Attribution

ادرس إمكانية التكامل مع نظام إدارة العملاء الحالي بدلا من إنشاء CRM مكرر. يجب أن نتمكن من معرفة الحملة التي جلبت العميل، والقناة التي جاء منها، والإجراء الذي اتخذه، وحالة العميل المحتمل، وهل أصبح عميلا مؤهلا، وهل تحول إلى صفقة، وقيمة الصفقة عند توفرها. طبق ضوابط حماية البيانات الشخصية والخصوصية والموافقات اللازمة وفقا للمتطلبات النظامية المعمول بها في المملكة العربية السعودية.

## 19 — Campaign Analytics & Attribution

يجب أن تحتوي كل صفحة على تحليلات أداء مستقلة. ادعم قياس:

- Page Views
- Unique Visitors
- Traffic Sources
- UTM Attribution
- Referrers
- Device Types
- Scroll Depth
- CTA Clicks
- WhatsApp Clicks
- Form Starts
- Form Submissions
- Form Abandonment
- Conversion Rate
- Qualified Leads
- Lead-to-Customer Rate
- Revenue Attribution

ادعم التكامل مع الأدوات التالية بحسب الحاجة والبنية الحالية:

- Google Analytics 4
- Google Tag Manager
- Meta Pixel
- X Pixel
- TikTok Pixel
- Snapchat Pixel
- LinkedIn Insight Tag
- Conversion APIs

افصل بين الضغط على CTA والتحويل الفعلي والعميل المؤهل والصفقة المكتملة. لا تعتبر الضغط على زر WhatsApp صفقة أو عميلا مؤكدا. طبق Event Deduplication عند الجمع بين تتبع المتصفح والتتبع من الخادم. يجب أن يستطيع الذكاء الاصطناعي قراءة نتائج الحملات عبر MCP ومقارنتها وتحليلها واقتراح تحسينات مبنية على البيانات.

## 20 — A/B Testing & Continuous Optimization

صمم البنية بحيث تدعم مستقبلا اختبار عناصر الصفحات المختلفة، بما يشمل:

- Headlines
- Hooks
- Hero Sections
- CTA Copy
- CTA Placement
- Page Layout
- Pricing Presentation
- Offers
- Lead Forms
- Social Proof Placement
- Page Length

يجب أن يدعم النظام:

- Control Variant
- Test Variants
- Traffic Allocation
- Conversion Goals
- Experiment Duration
- Statistical Analysis
- Experiment History

لا تعتبر أي نسخة فائزة بناء على نتائج مبكرة أو حجم عينة غير كاف. يجب أن تكون اختبارات التحويل قابلة للقياس والمراجعة. لا يلزم تنفيذ جميع وظائف الاختبار المتقدمة في المرحلة الأولى، ولكن يجب ألا تمنع البنية الأساسية إضافتها لاحقا.

## 21 — Campaign Lifecycle Management

يجب أن يدعم النظام الحالات التالية:

- Draft
- Scheduled
- Published
- Archived
- Expired

مع خصائص مستقلة للتحكم في:

- Public / Unlisted Visibility
- Index / Noindex
- Preview Access
- Featured Campaign
- Campaign Category
- Target Audience
- Campaign Objective
- Conversion Goal
- Publish Date
- Expiration Date
- Revision History
- Version Control
- Rollback
- Campaign Duplication
- Social Sharing Metadata
- Campaign Strategy
- A/B Variants

وفر Preview Links آمنة لمراجعة الصفحات قبل نشرها. ادعم الاحتفاظ بإصدارات الصفحات وإمكانية الرجوع إلى إصدار سابق دون التأثير على العملاء المحتملين والتحليلات التاريخية. عند انتهاء العرض، يجب تحديث حالة الصفحة ومحتواها وإعدادات ظهورها حسب استراتيجية الحملة. لا تستمر في عرض عروض منتهية وكأنها فعالة.

## 22 — MCP Integration

قم بتوسيع MCP Server الحالي بحيث يستطيع الذكاء الاصطناعي إدارة منظومة صفحات الهبوط دون الحاجة إلى الوصول المباشر إلى الكود أو قاعدة البيانات. وفر الأدوات التالية أو ما يعادلها بعد دراسة البنية الحالية.

### Campaign Management

- create_landing_page
- get_landing_page
- list_landing_pages
- search_landing_pages
- update_landing_page
- duplicate_landing_page
- preview_landing_page
- validate_landing_page
- publish_landing_page
- schedule_landing_page
- unpublish_landing_page
- archive_landing_page
- rollback_landing_page
- get_landing_page_revisions

### Content & Design Management

- list_landing_components
- get_component_schema
- add_landing_section
- update_landing_section
- reorder_landing_sections
- remove_landing_section
- update_landing_design
- update_campaign_strategy
- upload_campaign_media
- list_campaign_media
- update_landing_seo
- update_social_sharing_metadata

### Landing Hub Management

- get_landing_hub
- update_landing_hub
- manage_campaign_categories
- set_featured_campaign
- update_campaign_visibility
- reorder_featured_campaigns

### Analytics & Lead Management

- get_campaign_analytics
- compare_campaign_performance
- get_campaign_leads
- get_conversion_funnel
- generate_campaign_tracking_url
- get_traffic_sources
- get_campaign_revenue_attribution

### A/B Testing

- create_ab_test
- get_ab_test_results
- list_ab_tests
- stop_ab_test

صمم الأدوات بحيث تكون واضحة وسهلة الفهم لنماذج الذكاء الاصطناعي. طبق:

- Structured Input Schemas
- Structured Outputs
- Authentication
- Role-Based Authorization
- Scoped Permissions
- Input Validation
- Rate Limiting
- Idempotency
- Audit Logs
- Error Handling
- Pagination
- Optimistic Concurrency Control عند الحاجة

ادعم تنفيذ تحديثات متعددة على الصفحة دفعة واحدة لتقليل عدد استدعاءات MCP واستهلاك السياق والتوكنز. أعد استخدام آليات المصادقة والصلاحيات الحالية متى كانت مناسبة. يجب فصل صلاحيات إنشاء المسودات والتعديل عن صلاحيات النشر العام. يجب أن يلتزم كل نموذج ذكاء اصطناعي متصل بالمعايير المعتمدة بغض النظر عن النموذج أو التطبيق المستخدم.

## 23 — AI Marketing Knowledge Base

أريد أن يكون لدى الذكاء الاصطناعي إمكانية الوصول إلى المعلومات المعتمدة عن الشركة ومنتجاتها وخدماتها قبل إنشاء أي حملة. أعد استخدام مصادر المعلومات الحالية أو وفر Knowledge Resources مناسبة تتضمن:

- Company Profile
- Brand Guidelines
- Product Information
- Service Information
- Product Features
- Approved Pricing
- Approved Offers
- Supported Integrations
- Target Industries
- Customer Personas
- Approved Marketing Claims
- Verified Testimonials
- Case Studies
- Frequently Asked Questions
- Official Contact Information
- Approved Media Assets

اجعل هذه المعلومات متاحة للذكاء الاصطناعي عبر MCP Resources أو أدوات الاسترجاع المناسبة. يجب ألا يخترع الذكاء الاصطناعي معلومات عن منتجاتنا أو أسعارنا أو قدراتنا عند عدم توفرها. عند غياب معلومة جوهرية، يجب توضيح أنها تحتاج إلى تأكيد أو استبعادها من الصفحة.

## 24 — Intelligent Campaign Creation Workflow

أريد أن أتمكن مستقبلا من إعطاء Claude أمرا بسيطا مثل:

"أنشئ حملة تسويقية تستهدف شركات الشحن والطرود في السعودية لتسويق نظامنا اللوجستي، وجهز صفحة هبوط احترافية للنشر على X وLinkedIn وWhatsApp."

ثم يقوم الذكاء الاصطناعي وفق الصلاحيات والأدوات المتاحة بتنفيذ Workflow متكامل:

1. استرجاع معلومات الشركة والمنتج المعتمدة.
2. تحليل الجمهور المستهدف.
3. دراسة احتياجات العميل واعتراضاته.
4. تحليل نية البحث والمنافسة عند توفر أدوات البحث.
5. تحديد استراتيجية الحملة.
6. اختيار العرض والقيمة التجارية.
7. تحديد هدف التحويل.
8. اختيار الإطار التسويقي المناسب.
9. كتابة المحتوى التسويقي.
10. تحديد Art Direction.
11. اختيار مكونات الصفحة.
12. تكوين التصميم والهيكلة.
13. اختيار الوسائط المعتمدة.
14. إعداد CTA ونماذج التحويل.
15. إعداد SEO وAEO وGEO.
16. إعداد Social Sharing Metadata.
17. توليد روابط UTM.
18. التحقق من جودة المحتوى.
19. التحقق من سلامة الصفحة تقنيا.
20. إنشاء Preview.
21. نشر الصفحة عند توفر التفويض اللازم.
22. إرجاع الروابط النهائية.
23. إرجاع ملخص الحملة واستراتيجيتها وهدفها.

يجب أن تتم هذه العملية دون الحاجة إلى تعديل الكود أو إعادة نشر المشروع. لا تقيد المنظومة بـ Claude فقط. اجعلها قابلة للاستخدام من أي عميل MCP متوافق ومصرح له.

## 25 — Landing Page Quality Gate

قم بتطوير Quality Assurance Framework إلزامي قبل نشر أي صفحة. يجب تقييم كل صفحة من 100 نقطة وفق المعايير التالية:

| المعيار | النقاط |
|---|---:|
| قوة العرض والقيمة التجارية | 15 |
| قوة Hook والعناوين | 10 |
| ملاءمة الجمهور المستهدف | 10 |
| جودة المحتوى والإقناع | 15 |
| التصميم والإخراج البصري | 10 |
| CTA وتجربة التحويل | 15 |
| الثقة ومعالجة الاعتراضات | 10 |
| SEO وAEO وGEO | 10 |
| الأداء وتجربة الجوال | 5 |
| الإجمالي | 100 |

استهدف الحصول على تقييم لا يقل عن 85/100 قبل النشر. يجب أن يتضمن تقرير التقييم:

- Overall Quality Score
- Individual Category Scores
- Critical Issues
- Improvement Opportunities
- Recommended Changes
- Validation Results
- Publishing Readiness

افصل بين التقييم التحريري الذي يقوم به الذكاء الاصطناعي والفحوصات التقنية التي يمكن التحقق منها برمجيا. يجب منع النشر عند وجود أخطاء جوهرية مثل:

- Broken Links
- Invalid Forms
- Missing Conversion Goal
- Broken CTA
- Unsupported Marketing Claims
- Critical Accessibility Issues
- Security Issues
- Incorrect Canonical Configuration
- Critical Rendering Issues

لا تتجاوز الأخطاء الجوهرية حتى لو حصلت الصفحة على تقييم مرتفع. درجة الجودة مؤشر داخلي وليست ضمانا لمعدل التحويل.

## 26 — Permanent AI Instructions & Documentation

هذه نقطة أساسية في المشروع. لا أريد أن تظل المعايير التسويقية والتصميمية والتحريرية المذكورة في هذا الطلب محصورة داخل هذه المحادثة. قم بتحويلها إلى منظومة تعليمات دائمة ومهيكلة داخل المشروع.

أنشئ ملفات توثيق متخصصة، مثل:

- LANDING_PAGE_ARCHITECTURE.md
- LANDING_PAGE_COMPONENTS.md
- LANDING_PAGE_DESIGN_SYSTEM.md
- MARKETING_PLAYBOOK.md
- CAMPAIGN_STRATEGY_STANDARDS.md
- COPYWRITING_STANDARDS.md
- ART_DIRECTION_STANDARDS.md
- CRO_STANDARDS.md
- SALES_FUNNEL_STANDARDS.md
- SEO_AEO_GEO_STANDARDS.md
- SOCIAL_SHARING_STANDARDS.md
- CAMPAIGN_ANALYTICS.md
- MCP_LANDING_TOOLS.md
- LANDING_PAGE_QUALITY_CHECKLIST.md
- LANDING_PAGE_PUBLISHING_WORKFLOW.md

قم بتحديث CLAUDE.md للإشارة إلى هذه الملفات. وفر MCP Resources وMCP Prompts المناسبة، بحيث يستطيع أي نموذج ذكاء اصطناعي متصل بالنظام استرجاع التعليمات والمعايير اللازمة قبل إنشاء أو تعديل أي صفحة. ادعم إصدار المعايير وتحديثها مستقبلا دون الحاجة إلى تغيير المنظومة كاملة. يجب أن تصبح هذه الملفات بمثابة دستور تسويقي وتصميمي وهندسي دائم للمشروع.

## 27 — Security & Architecture Principles

التزم بالمبادئ التالية:

- Separation of Concerns
- Single Source of Truth
- Modular Architecture
- Secure by Design
- Privacy by Design
- API-First
- MCP-Compatible
- Maintainability
- Extensibility
- Scalability
- Backward Compatibility
- Observability
- Cost Efficiency

لا تسمح للذكاء الاصطناعي بالوصول المباشر غير المقيد إلى قاعدة البيانات. لا تسمح بتنفيذ أكواد غير موثوقة داخل الصفحات. طبق ضوابط حماية النماذج والملفات والوسائط وأدوات النشر. لا تجعل الذكاء الاصطناعي عنصرا مطلوبا لتشغيل الصفحة عند زيارة المستخدم. يجب أن يكون الذكاء الاصطناعي مسؤولا عن صناعة المحتوى والتكوين والإدارة والتحليل، بينما يتولى النظام البرمجي عمليات العرض والنشر والتخزين والتتبع والتحويلات. لا تستخدم AI API داخل الموقع للوظائف التي يمكن تنفيذها برمجيا بكفاءة. تجنب إضافة تكاليف تشغيلية غير ضرورية أو الارتباط غير الضروري بمزود ذكاء اصطناعي محدد.

## 28 — Implementation Roadmap

### Phase 1 — Core Marketing Infrastructure

ابدأ بتنفيذ:

- Landing Pages Hub
- Dynamic Landing Page Builder
- Core Component Library
- Content & Campaign Database
- Campaign Lifecycle Management
- Preview & Publishing
- MCP Integration
- Marketing Knowledge Resources
- SEO Infrastructure
- Social Sharing
- Lead Capture
- Basic Campaign Analytics
- UTM Tracking
- Quality Gate
- Permanent AI Instructions
- Documentation

هذه المرحلة تشمل أيضا الوحدات الإلزامية المحددة في القسم 60 من الجزء الثاني.

### Phase 2 — Advanced Marketing Intelligence

بعد استقرار المرحلة الأولى، انتقل إلى:

- Advanced Analytics
- CRM Integration
- Qualified Lead Tracking المتقدم (أما التأهيل الأساسي ففي المرحلة الأولى)
- Revenue Attribution المتقدم
- A/B Testing
- Advanced Interactive Components
- ROI Calculators
- Conversion APIs
- AI-Assisted Campaign Optimization

لا تبالغ في تعقيد المرحلة الأولى. صمم البنية بحيث تكون قابلة للتوسع مستقبلا، ولكن لا تنفذ خصائص غير ضرورية على حساب سرعة إطلاق النظام واستقراره. المنظومة حاليا لإدارة موقع شركة NX Solutions، وليست منتج SaaS متعدد المستأجرين. لا تضف تعقيدات Multi-Tenancy في هذه المرحلة.

## 29 — Testing & Acceptance Criteria

قبل اعتبار المرحلة الأولى مكتملة، تحقق عمليا من السيناريوهات التالية:

- إنشاء صفحة كاملة عبر MCP دون تعديل الكود.
- إنشاء أكثر من صفحة بتصاميم وهياكل مختلفة.
- تعديل المحتوى وترتيب الأقسام عبر MCP.
- إنشاء معاينة آمنة.
- نشر الصفحة وإرجاع رابطها.
- ظهور الصفحة العامة تلقائيا داخل Landing Hub.
- عدم ظهور الصفحات Unlisted داخل الصفحة الرئيسية.
- عمل النطاقات وإعادة التوجيه بشكل صحيح.
- الحفاظ على UTM Parameters.
- عمل Canonical وMeta Tags وStructured Data.
- تحديث Sitemap عند النشر أو الإزالة.
- عمل بيانات المشاركة الاجتماعية.
- عمل جميع أزرار CTA.
- استقبال النماذج وتسجيل العملاء المحتملين.
- تسجيل أحداث التحويل والتحليلات.
- سلامة العرض على الجوال والكمبيوتر.
- سلامة RTL وLTR.
- سلامة الصلاحيات وأدوات MCP.
- إمكانية الرجوع إلى إصدار سابق من الصفحة.
- عدم التأثير على الموقع والمدونة الحالية.
- عدم الحاجة إلى Redeployment عند إنشاء أو تعديل صفحة.

اختبر التنفيذ في بيئة Staging قبل نقله إلى Production.

## 30 — Final Execution Instructions (Part I)

ابدأ الآن بدراسة المشروع الحالي وفهم بنيته وتوثيقه، بعد قراءة الجزء الثاني أيضا. بعد ذلك:

1. حدد المكونات والخدمات التي يمكن إعادة استخدامها.
2. حدد الفجوات والوظائف التي تحتاج إلى تطوير.
3. ضع Architecture Design احترافيا.
4. صمم Database Schema المناسبة.
5. صمم Component System.
6. حدد MCP Tools وResources وPrompts.
7. حدد خطة التنفيذ ومراحلها.
8. نفذ المرحلة الأولى الموحدة.
9. اختبر جميع الوظائف.
10. عالج الأخطاء والمشكلات المكتشفة.
11. وثق المنظومة بصورة كاملة.
12. قدم تقريرا نهائيا يوضح ما تم تنفيذه وما تم اختباره وما يحتاج إلى إعداد خارجي أو تفويض إضافي.

لا تكتف بتقديم شرح نظري أو خطة مقترحة فقط، بل قم بالتنفيذ الفعلي ضمن صلاحيات البيئة المتاحة. اتخذ القرارات الهندسية المناسبة بصورة مستقلة بناء على البنية الحالية وأفضل الممارسات، ووثق القرارات المهمة وأسبابها. راجع أحدث الوثائق والمعايير الرسمية ذات الصلة عند اتخاذ القرارات التقنية والتسويقية، ولا تعتمد على ممارسات قديمة أو افتراضات غير موثوقة. لا تنشر تغييرات على Production أو تعدل إعدادات DNS أو تنفذ إجراءات خارجية غير مصرح بها.

الهدف النهائي هو بناء منظومة تسويقية وبيعية ذكية، تستطيع من خلالها NX Solutions إنشاء وإطلاق وإدارة وتحسين صفحات تسويقية عالمية المستوى باستخدام الذكاء الاصطناعي عبر MCP، بأقل تكلفة تشغيلية ممكنة، وبأعلى مستوى من الجودة والأمان والقابلية للتوسع.

---
# PART II — NX Business Hub
## Architecture Extension — Affiliate Marketing, Attribution, Lead Management & Business Infrastructure

هذا الجزء مكمل للجزء الأول الخاص بتطوير NX Campaign Engine، وليس بديلا عنه. يجب اعتماد جميع المتطلبات والمعايير الهندسية والتسويقية والتصميمية والتحريرية الواردة في الجزء الأول، بالإضافة إلى المتطلبات التالية، ودمجها في خطة تنفيذ واحدة قبل البدء بتصميم البنية وقاعدة البيانات. في حال وجود تعارض تعتمد المتطلبات الأحدث فيما يتعلق بنطاق المشروع والبنية الإدارية والتجارية والتسويق بالعمولة والتتبع والمدفوعات.

## 31 — Updated Project Vision

بعد إعادة دراسة الرؤية المستقبلية للمشروع، أريد ألا تقتصر المنظومة على كونها Landing Page Engine أو Campaign Management System.

أريد تأسيس بنية تحتية مركزية لإدارة الموقع الرسمي والعمليات التجارية والتسويقية لشركة NX Solutions تحت اسم داخلي:

**NX Business Hub**

على أن يكون NX Campaign Engine أحد الوحدات الأساسية داخل هذه المنظومة.

ستتم إضافة العديد من الوحدات مستقبلا، بما يشمل:

- Customer Management
- Customer Portal
- Orders Management
- Affiliate Management
- Campaign Management
- Lead Management
- Sales Management
- Payment Management
- Billing & Invoicing
- Subscription Management
- Quotations & Proposals
- Contracts Management
- Customer Communication
- Customer Support
- Notifications Center
- Business Analytics
- Website Content Management
- AI & MCP Management

لا أطلب تنفيذ جميع هذه الوحدات حاليا. المطلوب تأسيس Modular Architecture تسمح بإضافتها لاحقا دون إعادة بناء المشروع أو تكرار قواعد البيانات أو إنشاء أنظمة معزولة يصعب ربطها.

المرحلة الحالية تركز على صفحات الهبوط والحملات التسويقية وإدارة العملاء المحتملين والتسويق بالعمولة والتتبع وتسجيل المدفوعات اللازمة لإثبات نجاح الإحالات. اعتمد Modular Monolith أو البنية المناسبة للمشروع الحالي، وتجنب التعقيدات غير الضرورية مثل Microservices في هذه المرحلة ما لم توجد حاجة هندسية فعلية.

## 32 — Central Administration Dashboard

يجب ألا يكون MCP الوسيلة الوحيدة لإدارة النظام. أريد لوحة تحكم إدارية مركزية احترافية تتيح للإدارة التحكم في جميع الوظائف الأساسية يدويا، بالإضافة إلى إمكانية التحكم فيها من خلال Claude أو أي نموذج ذكاء اصطناعي متصل عبر MCP. أعد استخدام لوحة إدارة الموقع الحالية متى كانت مناسبة.

تتضمن لوحة التحكم الأقسام التالية:

- Overview
- Landing Pages
- Campaigns
- Tracking Links
- Forms
- Leads
- Customers
- Affiliates
- Affiliate Applications
- Referrals
- Commissions
- Payment Records
- Analytics
- Media Library
- Notifications
- Integrations
- Users & Permissions
- Settings
- Audit Logs

يجب أن تتعامل لوحة التحكم وMCP مع نفس Backend Services وBusiness Logic وقاعدة البيانات والصلاحيات. أي إجراء يتم عبر MCP يجب أن يظهر مباشرة داخل لوحة التحكم، وأي تعديل إداري يجب أن يكون قابلا للاسترجاع عبر MCP وفقا للصلاحيات. لا تنشئ نظامين منفصلين للإدارة. يجب أن تستمر المنظومة في العمل بصورة طبيعية حتى في حال عدم استخدام MCP أو الذكاء الاصطناعي.

### Landing Page Administration

يجب أن يكون بالإمكان إدارة كل صفحة من خلال تبويبات تشمل:

- Content
- Design & Layout
- Components
- Conversion Goals
- CTA Settings
- Forms
- SEO
- Social Sharing
- Tracking
- Affiliate Settings
- Notifications
- Analytics
- Revisions
- Publishing Settings

وفر محررا عمليا للأقسام والمحتوى وخصائص التصميم مع Live Preview. لا يلزم تطوير محرر Drag & Drop معقد في المرحلة الأولى، ولكن يجب توفير قدرة إدارية كافية لإنشاء وتعديل وإدارة الصفحات دون الرجوع إلى الكود أو الاعتماد الإجباري على الذكاء الاصطناعي.

## 33 — Existing Affiliate Program Replacement

لدينا حاليا برنامج للتسويق بالعمولة موجود داخل الموقع على الرابط:

https://nx.sa/affiliate

قم بفحص النظام الحالي بالكامل، بما يشمل:

- Public Affiliate Page
- Registration Process
- Existing Affiliate Accounts
- Existing Referral Codes
- Database Structure
- Existing Authentication
- Existing Commission Rules
- Existing Referral Records
- Existing Integrations

أريد إلغاء التنفيذ القديم واستبداله بمنظومة تسويق بالعمولة متكاملة تعمل بصورة أصلية داخل NX Business Hub.

حافظ على الرابط العام الحالي:

https://www.nx.sa/affiliate

ولكن أعد تصميم الصفحة وبناء وظائف التسجيل والتعريف بالبرنامج بما يتوافق مع النظام الجديد.

لا تحذف البيانات التاريخية أو حسابات المسوقين أو الإحالات أو المستحقات السابقة دون دراسة وترحيل آمن. إذا كانت هناك حسابات أو أكواد إحالة أو روابط فعالة بالفعل، اعمل على ترحيلها والمحافظة على استمراريتها متى كان ذلك ممكنا، ووثق أي تعارض أو إجراء يحتاج إلى موافقة إدارية.

قم بإعداد Database Migration وBackup وRollback Plan قبل إزالة التنفيذ القديم. المطلوب استبدال المنظومة القديمة، وليس فقدان البيانات أو الحقوق الناتجة عنها.

## 34 — Public Affiliate Program Page

أعد بناء الصفحة العامة لبرنامج التسويق بالعمولة كصفحة تسويقية عالية الجودة، وفقا لنفس معايير CRO وCopywriting وUI/UX وSEO وAEO وGEO المعتمدة في الجزء الأول.

توضح الصفحة:

- فكرة البرنامج.
- آلية الانضمام.
- آلية التسويق لمنتجات وخدمات NX Solutions.
- كيفية الحصول على روابط الإحالة.
- مدة التتبع البالغة 90 يوما.
- كيفية احتساب الإحالات.
- متى تعتبر الإحالة ناجحة.
- شروط استحقاق العمولات وصرفها.
- أنواع المنتجات والخدمات المتاحة للتسويق.
- مزايا لوحة تحكم المسوقين.
- الأسئلة الشائعة.
- شروط وأحكام البرنامج.
- سياسة الخصوصية.
- CTA واضح للتسجيل أو تسجيل الدخول.

لا تضع نسب عمولات أو مواعيد صرف أو وعودا مالية غير معتمدة من الإدارة. اجعل المعلومات التجارية قابلة للإدارة والتحديث من لوحة التحكم.

## 35 — Affiliate Registration & Onboarding

أنشئ نظام تسجيل متكامل للمسوقين بالعمولة. يدعم التسجيل للأفراد والشركات والمؤسسات حسب سياسة البرنامج.

يمكن أن تتضمن البيانات:

- Full Name
- Email Address
- Mobile Number
- Account Type
- Company Name عند الحاجة
- Country
- Marketing Channels
- Website عند توفره
- Social Media Profiles
- Marketing Experience عند الحاجة
- Terms & Conditions Acceptance
- Privacy Policy Acceptance

لا تجمع بيانات الهوية أو الحسابات البنكية بصورة إلزامية عند التسجيل الأولي ما لم تكن هناك حاجة فعلية لذلك. يمكن استكمال بيانات التحقق والمستحقات المالية لاحقا عند الحاجة لصرف العمولات.

ادعم:

- Email Verification
- Secure Authentication
- Password Reset
- Account Activation
- Application Review
- Administrative Approval
- Account Suspension
- Account Reactivation
- Terms Version Tracking

تكون حالات المسوق:

- Pending Verification
- Pending Approval
- Active
- Suspended
- Rejected
- Closed

وفر إعدادا إداريا يتيح الاختيار بين الموافقة اليدوية والموافقة التلقائية على التسجيلات المستوفية للشروط. اعتمد الموافقة اليدوية كإعداد ابتدائي إلى أن تحدد الإدارة سياستها. أعد استخدام نظام المصادقة وإدارة المستخدمين الحالي إن كان مناسبا، مع فصل الأدوار والصلاحيات بين الإدارة والمسوقين والعملاء المستقبليين.

## 36 — Unique Affiliate Identity & Referral Code

يجب تخصيص Affiliate ID داخلي ثابت لكل مسوق، بالإضافة إلى Affiliate Referral Code فريد وغير مكرر.

على سبيل المثال: NX-A1048

يجب أن يكون الكود:

- فريدا.
- قابلا للاستخدام في جميع صفحات الهبوط.
- غير مرتبط بمنتج واحد.
- غير متضمن لبيانات شخصية.
- غير قابل للتلاعب بما يؤثر على ملكية الإحالة.
- قابلا للاستخدام في الروابط المختصرة.
- قابلا للتكامل مستقبلا مع المنتجات وصفحات التسجيل والدفع.

افصل بين Affiliate ID الداخلي والكود العام الذي تتم مشاركته. إذا تم تغيير الكود إداريا، يجب تحديد سلوك الأكواد القديمة والمحافظة على الروابط المنشورة والإحالات السابقة قدر الإمكان. لا تستخدم كود الإحالة العام كوسيلة مصادقة أو إثبات صلاحية.

## 37 — Affiliate Portal

أنشئ بوابة خاصة بالمسوقين بالعمولة، بتصميم احترافي ومتجاوب مع الجوال والكمبيوتر، تدعم العربية والإنجليزية.

يمكن استخدام مسار مثل:

https://www.nx.sa/affiliate/dashboard

ومساري `/affiliate/register` و`/affiliate/login` أو المسارات المناسبة لبنية المصادقة الحالية.

تتضمن البوابة الأقسام التالية:

### Overview

تعرض للمسوق:

- Affiliate Code
- Total Clicks
- Unique Visitors
- Active Referrals
- Interested Leads
- Successful Referrals
- Conversion Rate
- Pending Commissions
- Approved Commissions
- Payable Commissions
- Paid Commissions
- Reversed Commissions

### Marketing Library

هذا القسم أساسي في المشروع. يجب عرض جميع صفحات الهبوط العامة والمنشورة والفعالة والمتاحة للتسويق بالعمولة بصورة تلقائية.

تظهر كل صفحة على هيئة بطاقة تحتوي على:

- Landing Page Title
- Cover Image
- Short Marketing Description
- Product or Service Name
- Category
- Commission Information عند اعتمادها
- Campaign Status
- Campaign Expiration Date عند توفره
- Preview Landing Page
- Personalized Affiliate Link
- Copy Link
- Share Link
- Marketing Assets عند توفرها
- Performance Statistics for this Page

عند إنشاء ونشر أي Landing Page جديدة عبر MCP، يجب أن تظهر تلقائيا في مكتبة التسويق الخاصة بجميع المسوقين المؤهلين. يجب توليد رابط مخصص لكل مسوق باستخدام كوده تلقائيا.

مثال:

- https://www.nx.sa/landing/logistics-management-system?ref=NX-A1048
- https://www.nx.sa/landing/insurance-broker-platform?ref=NX-A1048
- https://www.nx.sa/landing/marketplace-solutions?ref=NX-A1048

لا تنشئ نسخا مكررة من صفحات الهبوط لكل مسوق. جميع المسوقين يروجون للصفحة الأصلية نفسها، بينما يحدد Tracking Engine هوية المسوق ومصدر الإحالة.

### Referrals

تعرض الإحالات المرتبطة بالمسوق وحالاتها وتواريخها والمنتجات أو الخدمات محل الاهتمام. لا تكشف بيانات العملاء الشخصية أو وسائل اتصالهم أو تفاصيلهم التجارية الحساسة للمسوق دون وجود حاجة مشروعة وصلاحية معتمدة. استخدم معرفات الإحالة والبيانات المحدودة أو المخفية جزئيا حسب السياسة المعتمدة.

### Commissions

تعرض:

- Commission Reference
- Referral Reference
- Product or Service
- Commission Type
- Commission Amount
- Commission Status
- Calculation Date
- Approval Date
- Expected Payout Date عند توفره
- Paid Date
- Reversal or Adjustment Reason عند وجوده

### Analytics

تعرض للمسوق أداءه فقط، بما يشمل:

- Clicks by Landing Page
- Leads by Landing Page
- Successful Referrals
- Conversion Rates
- Traffic Sources عند توفرها
- Commission Performance
- Date Range Filters

### Account Settings

تشمل إدارة الحساب والملف الشخصي وقنوات التسويق والإشعارات وبيانات المستحقات عند الحاجة. لا تطور آلية صرف إلكترونية تلقائية في المرحلة الحالية، ولكن جهز البنية لإضافتها مستقبلا.

## 38 — Landing Page Affiliate Eligibility

يجب أن تكون جميع صفحات الهبوط العامة والمؤهلة للتسويق متاحة للمسوقين بصورة افتراضية.

مع توفير إعدادات مستقلة لكل صفحة وحملة، تشمل:

- Affiliate Enabled / Disabled
- Eligible Affiliates
- Affiliate Groups
- Commission Rule
- Campaign Eligibility Period
- Affiliate Visibility
- Marketing Assets
- Custom Affiliate Terms

يمكن للإدارة إيقاف التسويق بالعمولة لصفحة محددة دون إلغاء نشر الصفحة العامة. يمكن مستقبلا تخصيص حملات حصرية لمسوقين أو مجموعات محددة. يجب استبعاد الصفحات غير المنشورة والمنتهية والمؤرشفة وغير المصرح بتسويقها من مكتبة المسوقين تلقائيا. لا يؤدي تعطيل التسويق لصفحة إلى حذف الإحالات التاريخية أو العمولات المستحقة عنها.

يجب فصل:

- Landing Page
- Campaign
- Product / Service
- Affiliate Program
- Commission Rule

بحيث يمكن استخدام صفحة واحدة في عدة حملات، وتشغيل عدة صفحات لتسويق منتج واحد.

## 39 — Advanced Tracking Engine

قم ببناء محرك تتبع مركزي ومستقل يمكن استخدامه حاليا مع صفحات الهبوط ومستقبلا مع جميع أقسام موقع NX ومنتجاتها وخدماتها.

ادعم معلمات التتبع القياسية:

- utm_source
- utm_medium
- utm_campaign
- utm_content
- utm_term
- utm_id

وادعم معلمات الإحالات والتتبع الإضافية:

- ref
- affiliate_id عند الحاجة للتكامل
- sub_id
- click_id
- tracking_id
- gclid
- fbclid
- ttclid
- msclkid
- twclid

ادعم Custom Tracking Parameters قابلة للتعريف من لوحة التحكم وMCP باستخدام Allowlist واضحة. يجب توفير Tracking URL Builder داخل لوحة التحكم، بالإضافة إلى أدوات MCP لإنشاء روابط تتبع منفصلة حسب:

- Landing Page
- Campaign
- Affiliate
- Traffic Source
- Marketing Channel
- Advertisement
- Social Media Post
- Marketing Content

يجب الفصل بين Marketing Attribution وAffiliate Attribution. قد يأتي العميل عبر قناة تسويقية معينة ويكون مرتبطا في الوقت نفسه بمسوق بالعمولة. لا تسمح لمعلمات URL غير الموثوقة بتحديد استحقاق عمولة أو تعديل أي سجل مالي مباشرة. تحقق من صلاحية الأكواد والمعلمات وحالة المسوق والحملة داخل Backend. لا تخزن بيانات شخصية حساسة داخل روابط التتبع.

## 40 — Branded Short Links

أريد نظام روابط مختصرة تابع لنطاق الشركة.

مثل: https://nx.sa/go/A7K92

يمكن أن يرتبط الرابط بـ:

- Landing Page
- Campaign
- Affiliate
- UTM Parameters
- Custom Tracking Parameters
- Destination URL

يجب أن يستطيع المسوق إنشاء أو نسخ رابط مختصر خاص به لكل صفحة مسموح له بتسويقها. ويجب أن يستطيع مدير النظام أو Claude عبر MCP إنشاء روابط مختصرة للحملات التسويقية العادية.

ادعم:

- Unique Link Codes
- Click Tracking
- Destination Management
- Link Status
- Expiration Date
- Redirect History
- UTM Preservation
- Affiliate Code Preservation
- Analytics

طبق ضوابط منع Open Redirect وعدم السماح بإعادة التوجيه إلى نطاقات غير مصرح بها. عند تعديل وجهة الرابط، حافظ على البيانات التاريخية للزيارات والتحويلات. يجب ألا يتم احتساب زيارة الرابط المختصر وزيارة صفحة الهبوط الناتجة عنه باعتبارهما زيارتين مستقلتين لنفس النقرة.

## 41 — 90-Day Affiliate Attribution Window

هذه قاعدة تجارية أساسية في برنامج التسويق بالعمولة.

عند زيارة عميل لرابط صالح يحتوي على كود مسوق معتمد، يجب تسجيل الإحالة وتفعيل Attribution Window مدتها 90 يوما. اعتمد 90 يوما كمدة افتراضية مع إمكانية تعديلها إداريا مستقبلا.

يجب أن يدعم النظام:

- First-Party Visitor Identification
- First-Party Cookies أو الوسائل المناسبة المصرح بها
- Server-Side Attribution
- Session Tracking
- Affiliate Click Tracking
- Attribution Touchpoints
- Attribution Expiration
- Lead Attribution
- Authenticated User Attribution مستقبلا

يجب أن يستمر ارتباط الزائر بالمسوق خلال مدة التتبع حتى إذا عاد إلى الموقع بصورة مباشرة أو انتقل إلى صفحة أخرى أو وصل من محرك بحث، طالما أمكن التعرف عليه بصورة مشروعة وتقنية موثوقة. لا تجعل انتهاء جلسة المتصفح يؤدي تلقائيا إلى انتهاء صلاحية الإحالة.

لا تستخدم Device Fingerprinting أو وسائل للتحايل على خيارات الخصوصية ورفض التتبع. يجب مراعاة سياسة الخصوصية ومتطلبات حماية البيانات الشخصية في المملكة العربية السعودية. لا تقدم ضمانا بأن التتبع سيعمل عند حذف Cookies أو تغيير الجهاز أو رفض التتبع. وفر وسائل استعادة الإسناد الموثوقة عند توفر معرف عميل أو مرجع إحالة صالح، دون تخمين هوية الزائر.

## 42 — Affiliate Attribution Rules

اعتمد السياسة التالية افتراضيا:

**First Valid Affiliate Touch — 90 Days**

آلية العمل:

1. عند زيارة رابط مسوق صالح لأول مرة، يتم تسجيل الإحالة.
2. تبدأ فترة 90 يوما من تاريخ تسجيل هذه الإحالة.
3. خلال هذه الفترة، لا تؤدي زيارة رابط مسوق آخر إلى استبدال المسوق الأول تلقائيا.
4. لا تؤدي الزيارات المباشرة أو العضوية إلى حذف إحالة المسوق.
5. لا تؤدي النقرات المتكررة إلى تمديد مدة الإحالة بصورة غير محدودة.
6. عند انتهاء 90 يوما دون تسجيل عميل مهتم، تصبح الإحالة غير مؤهلة.
7. يمكن بدء فترة جديدة من خلال إحالة جديدة صالحة بعد انتهاء الفترة السابقة.
8. إذا سجل العميل طلبا أو تواصلا مؤكدا خلال الفترة، يتم تثبيت الإحالة على الفرصة التجارية الناتجة.
9. بعد تثبيت الإحالة، لا يؤدي انتهاء فترة 90 يوما إلى فقدان المسوق حقه في هذه الفرصة التجارية.
10. لا يؤدي تثبيت الإحالة على فرصة تجارية إلى منح المسوق تلقائيا عمولة على جميع مشتريات العميل المستقبلية.

مثال:

- اليوم الأول: زيارة رابط المسوق.
- اليوم السبعون: تسجيل طلب عرض سعر.
- اليوم المئة والعاشر: تسجيل دفعة مالية مؤكدة.

في هذه الحالة تعتبر الإحالة ناجحة رغم أن الدفع تم بعد 90 يوما، لأن العميل تم استقطابه وتسجيله خلال فترة الإحالة الصالحة.

يجب ألا يعتبر مجرد الضغط على رابط أو CTA عميلا مهتما مؤكدا. اجعل سياسة Attribution Model قابلة للتخصيص مستقبلا، مع دعم First Touch وLast Touch وقواعد أخرى عند الحاجة. يجب تسجيل نسخة السياسة المطبقة على الإحالة، بحيث لا تؤثر التعديلات المستقبلية بأثر رجعي على الحقوق القائمة دون إجراء إداري موثق. وفر إجراءات إدارية لمعالجة الحالات المتنازع عليها والعملاء الموجودين مسبقا والإحالات المتكررة والإحالات غير المؤهلة.

## 43 — Referral Lifecycle

افصل بين حالات النقرات والإحالات والعملاء المحتملين والفرص التجارية والمدفوعات والعمولات. لا تستخدم حالة واحدة لجميع هذه الكيانات.

### Click & Attribution Status

- Tracked
- Active
- Expired
- Invalid

### Referral Status

- Interested Lead
- Under Review
- Qualified
- In Progress
- Awaiting Payment
- Successful
- Rejected
- Cancelled
- Reversed

### Commission Status

- Pending
- Under Review
- Approved
- Payable
- Paid
- Reversed
- Adjusted

يجب أن يفهم المسوق الفرق بوضوح بين:

- زيارة الرابط.
- تسجيل عميل مهتم.
- تأهيل العميل.
- وجود فرصة تجارية.
- تسجيل عملية دفع.
- نجاح الإحالة.
- اعتماد العمولة.
- صرف العمولة.

لا تعتبر الإحالة ناجحة بمجرد تواصل العميل أو طلب عرض سعر أو توقيع عقد أو إصدار فاتورة.

**لا تصبح الإحالة Successful إلا بعد تسجيل دفعة مالية فعلية مؤكدة ومؤهلة وفقا لقواعد البرنامج، وربطها بالعميل والفرصة التجارية والإحالة.**

## 44 — Lead & Customer Management Foundation

قم ببناء Lead Management Module مركزي يخدم جميع صفحات الهبوط والحملات والإحالات.

عند تسجيل عميل محتمل، يجب حفظ:

- Lead ID
- Customer ID عند توفره
- Landing Page ID
- Campaign ID
- Affiliate ID عند وجود إحالة
- Referral ID
- Tracking Link ID
- Visitor / Session Reference
- Contact Details
- Requested Product or Service
- Form Submission
- First Touch Attribution
- Last Touch Attribution
- Affiliate Attribution
- Lead Status
- Assigned Sales Representative
- Created Date
- Activity History

ادعم:

- Lead Inbox
- Search & Filtering
- Lead Assignment
- Internal Notes
- Lead Qualification
- Status Management
- Duplicate Detection
- Customer Matching
- Opportunity Creation
- Activity Timeline
- Export
- Notifications

يجب أن يكون بالإمكان تحويل العميل المحتمل إلى Customer Record وإنشاء فرصة تجارية مرتبطة به دون فقدان تاريخ الإحالة والتتبع. افصل بين الشخص أو الشركة العميلة وبين الفرص التجارية والطلبات المختلفة. قد يكون لدينا عميل واحد مهتم بأكثر من منتج أو خدمة. لا تنشئ CRM ضخما في المرحلة الأولى، ولكن أسس الكيانات والعلاقات اللازمة لإضافة إدارة العملاء والمبيعات مستقبلا.

## 45 — Dynamic Forms & Conversion Actions

أريد Form Builder ديناميكيا يمكن التحكم فيه من لوحة الإدارة وMCP.

يجب أن يدعم:

- Text
- Email
- Phone
- Number
- Select
- Multi-Select
- Checkbox
- Radio
- Textarea
- Required / Optional Fields
- Field Validation
- Conditional Logic عند الحاجة
- Consent Fields
- Success Messages
- Thank You Pages

تستطيع كل صفحة استخدام نموذج خاص بها أو نموذج مشترك. يجب أن تدعم أزرار CTA الإجراءات التالية:

- Open Form
- Submit Lead
- Request Quotation
- Request Demo
- Request Callback
- Open WhatsApp
- Open Email
- Book Appointment
- Download Asset
- Redirect to Product
- Start Free Trial
- Redirect to Checkout مستقبلا

يجب تسجيل أحداث التفاعل وربطها بالحملة والصفحة وبيانات الإحالة.

عند إرسال النموذج بنجاح:

1. التحقق من البيانات.
2. حفظ الطلب في قاعدة البيانات.
3. إنشاء Lead أو ربطه بسجل قائم.
4. التحقق من Affiliate Attribution.
5. إنشاء أو تحديث الإحالة المرتبطة بالفرصة التجارية.
6. تسجيل Conversion Event.
7. إرسال الإشعارات.
8. إظهار رسالة نجاح أو Thank You Page للعميل.

لا تعتمد على إرسال البريد الإلكتروني وحده لحفظ الطلبات.

## 46 — WhatsApp & Communication Attribution

نظرا لأهمية WhatsApp في عملياتنا التسويقية داخل السوق السعودي، أريد دعم أزرار WhatsApp بصورة متقدمة.

عند الضغط على CTA الخاص بواتساب:

- تسجيل WhatsApp Click Event.
- ربطه بالصفحة والحملة والمسوق عند توفره.
- توليد Reference Code فريد للتفاعل.
- إمكانية إضافة المرجع إلى الرسالة المجهزة للعميل.
- فتح المحادثة باستخدام رقم الشركة المعتمد.

مثال للرسالة:

> السلام عليكم، أرغب في الاستفسار عن نظام إدارة شركات الشحن والطرود.
>
> رقم المرجع: NX-WA-1048

يجب أن يكون بالإمكان تسجيل عميل مهتم من محادثة WhatsApp بصورة يدوية من لوحة الإدارة باستخدام Reference Code، مع ربط العميل والإحالة والفرصة التجارية. لا تعتبر النقرة على WhatsApp دليلا على إرسال رسالة فعلية. عند توفر WhatsApp Business Platform مستقبلا، يجب أن تكون البنية قابلة لاستقبال Incoming Message Webhooks ومطابقة المحادثات مع مراجع التتبع. طبق نفس مبدأ التمييز بين النقرة والتواصل المؤكد مع أزرار الاتصال والبريد الإلكتروني والقنوات الأخرى. جهز البنية لإضافة Communication Center مستقبلا، ولكن لا تنفذ نظام مراسلات كاملا في المرحلة الحالية.

## 47 — Payment Records & Successful Referral Logic

هذه الوحدة ضرورية في المرحلة الأولى لضمان صحة نجاح الإحالات واستحقاق العمولات. لا أطلب حاليا بناء نظام محاسبي أو بوابة دفع متكاملة. أريد Payment Records Module يسمح للإدارة بتسجيل مدفوعات العملاء الفعلية والتحقق منها وربطها بالفرص التجارية.

يجب أن يتضمن سجل الدفعة:

- Payment ID
- Customer ID
- Opportunity ID
- Lead ID عند توفره
- Referral ID عند توفره
- Product / Service Reference
- Invoice Reference عند توفره
- External Payment Reference
- Payment Amount
- Currency
- Tax Amount عند توفره
- Eligible Net Amount
- Payment Method
- Payment Date
- Payment Status
- Verification Status
- Recorded By
- Verified By
- Internal Notes

ادعم تسجيل وسائل الدفع مثل:

- Bank Transfer
- Payment Gateway
- Card Payment
- Other Approved Payment Methods

تكون حالات الدفع منفصلة عن حالة الإحالة، مثل:

- Pending
- Confirmed
- Failed
- Partially Refunded
- Refunded
- Reversed

يجب ألا يؤدي تسجيل دفعة غير مؤكدة إلى نجاح الإحالة أو استحقاق العمولة.

عند تأكيد دفعة مالية مؤهلة:

1. التحقق من حالة الدفعة.
2. التحقق من ارتباطها بالعميل والفرصة التجارية.
3. التحقق من وجود إحالة مثبتة وصالحة.
4. التحقق من قواعد أهلية العمولة.
5. تحديث حالة الإحالة إلى Successful عند استيفاء الشروط.
6. احتساب العمولة عند وجود قاعدة عمولة معتمدة.
7. إنشاء Commission Record.
8. تسجيل العملية في Audit Log.
9. تحديث لوحة المسوق.
10. إرسال الإشعارات المناسبة.

ادعم Partial Payments وInstallments وRefunds دون تكرار احتساب العمولة. اعتمد مبدئيا نجاح الإحالة عند تأكيد أول دفعة مؤهلة غير صفرية، ما لم تحدد الإدارة حدا أدنى مختلفا في قواعد البرنامج. يجب أن تحتسب أي عمولة مرتبطة بالدفعات وفقا للمبالغ المدفوعة فعليا والقواعد المعتمدة، وليس إجمالي قيمة عقد لم يسدد. عند عدم وجود قاعدة عمولة معتمدة، لا تختلق نسبة مالية. أظهر أن الإحالة ناجحة وأن احتساب العمولة يحتاج إلى إعداد أو مراجعة.

## 48 — Future Payment Gateway Integration

صمم Payment Records Module بطريقة مستقلة عن مزود الدفع.

يجب أن تكون البنية قابلة مستقبلا للتكامل مع:

- Payment Gateways
- Payment Links
- Online Checkout
- Bank Transfers
- Invoicing Systems
- Subscription Billing
- External Accounting Systems

من خلال API وWebhooks وPayment Provider Adapters.

يجب دعم تسجيل External Transaction IDs والتحقق من توقيعات Webhooks ومنع تكرار معالجة المدفوعات. عند إضافة بوابة دفع مستقبلا، يجب أن يؤدي تأكيد الدفع من المصدر الموثوق إلى تشغيل نفس Business Logic المستخدمة عند تسجيل واعتماد دفعة يدويا. لا تنشئ مسارا مختلفا لاحتساب العمولات لكل وسيلة دفع. لا تعتمد على Client-Side Redirect أو صفحة نجاح الدفع كدليل نهائي على استلام المبلغ.

## 49 — Commission Management Engine

أنشئ Commission Engine مرنا وقابلا للتوسع.

يجب أن يدعم:

- Percentage-Based Commission
- Fixed Amount Commission
- Product-Specific Commission
- Service-Specific Commission
- Campaign-Specific Commission
- Affiliate-Specific Commission
- Commission Eligibility Rules
- Commission Approval
- Commission Reversal
- Commission Adjustments

جهز البنية لدعم مستقبلا:

- Qualified Lead Commission
- Recurring Commission
- Subscription Renewal Commission
- Tiered Commission
- Performance Bonuses
- Hybrid Commission Models

لكن في المرحلة الحالية، تعتمد الإحالة الناجحة والعمولة البيعية على الدفع الفعلي المؤكد، ولا تمنح عمولة لمجرد زيارة الرابط أو تسجيل عميل مهتم.

يجب أن تستطيع الإدارة تحديد:

- Commission Type
- Commission Rate
- Fixed Amount
- Eligible Product / Service
- Applicable Affiliate
- Applicable Campaign
- Effective Date
- Expiration Date
- Minimum Eligible Payment
- Commission Approval Rules
- Commission Holding Period
- Payout Eligibility

ضع قواعد أولوية واضحة عند وجود أكثر من قاعدة عمولة قابلة للتطبيق، ولا تسمح باحتساب أكثر من عمولة على نفس المبلغ دون وجود سياسة صريحة تسمح بذلك. يجب الاحتفاظ بـ Commission Rule Snapshot عند تثبيت الاستحقاق حتى لا تتغير قيمة العمولة التاريخية عند تعديل القواعد لاحقا. اعتمد مبدئيا احتساب العمولات على صافي المبلغ المؤهل المدفوع فعليا بعد استبعاد ضريبة القيمة المضافة والمبالغ المستردة، مع إمكانية تعريف استثناءات واضحة وفقا لسياسة الشركة. استخدم Decimal أو Money Types مناسبة، ولا تستخدم Floating Point في الحسابات المالية. لا تعتمد نسب عمولات افتراضية تجارية غير معتمدة.

## 50 — Affiliate Financial Ledger

أريد سجلا ماليا واضحا لجميع حركات عمولات المسوقين، وليس مجرد حقل Balance قابل للتعديل.

ادعم تسجيل:

- Commission Earned
- Commission Approved
- Commission Reversed
- Commission Adjusted
- Commission Paid
- Payout Reference

يجب أن تكون كل حركة مرتبطة بمرجع الإحالة والدفعة أو الإجراء الإداري المسبب لها.

احسب الأرصدة من السجلات المالية الموثوقة، مع فصل:

- Pending Balance
- Approved Balance
- Payable Balance
- Paid Amount
- Reversed Amount

لا تسمح بتعديل الأرصدة مباشرة دون حركة مالية موثقة. يجب ألا يتم حذف السجلات المالية التاريخية عند حدوث استرداد أو تعديل، بل إنشاء حركة عكسية أو تصحيحية مناسبة. في المرحلة الحالية، يكفي دعم تسجيل صرف العمولات يدويا بعد اعتمادها. لا تنفذ تحويلات مالية إلكترونية تلقائية أو Wallet System أو خدمات حفظ أموال للمسوقين في هذه المرحلة.

## 51 — Notifications & Communication Rules

أنشئ Notifications Engine مركزيا قابلا للاستخدام مع أقسام النظام الحالية والمستقبلية.

يدعم:

- Email Notifications
- In-App Notifications
- Notification Templates
- Notification Rules
- Recipient Management
- Delivery Logs
- Retry Mechanism

يمكن تخصيص المستلمين حسب:

- Landing Page
- Campaign
- Product
- Service
- Assigned Employee
- Event Type

الأحداث تشمل:

- Affiliate Registered
- Affiliate Approved
- Affiliate Rejected
- Lead Created
- Referral Registered
- Referral Qualified
- Payment Confirmed
- Referral Successful
- Commission Created
- Commission Approved
- Commission Paid
- Commission Reversed

يجب أن يتم حفظ العملية الأساسية في قاعدة البيانات أولا، ثم معالجة إرسال الإشعار بصورة موثوقة ومستقلة. لا يؤدي فشل إرسال البريد الإلكتروني إلى فقدان الطلب أو الإحالة أو الدفعة. وفر إمكانية التحكم في الإشعارات التي تصل للإدارة والمسوقين والعملاء. جهز النظام لدعم قنوات إضافية مستقبلا مثل WhatsApp وSMS وPush Notifications دون تنفيذها جميعا الآن.

## 52 — Affiliate Fraud Prevention & Security

طبق ضوابط أمنية مناسبة لحماية برنامج التسويق بالعمولة من التلاعب.

تشمل:

- Self-Referral Detection
- Duplicate Lead Detection
- Duplicate Conversion Prevention
- Duplicate Commission Prevention
- Invalid Referral Codes
- Suspicious Click Detection
- Bot Traffic Filtering
- Rate Limiting
- Spam Protection
- Cookie Stuffing Prevention
- Forced Redirect Prevention
- Payment Verification
- Refund Handling
- Suspicious Account Review

لا تعتبر جميع النقرات زيارات بشرية حقيقية. يجب تصنيف النقرات المشبوهة وعدم السماح لها بالتأثير على الاستحقاقات المالية دون تحقق.

يجب ألا يستطيع المسوق:

- الاطلاع على بيانات مسوق آخر.
- الاطلاع على بيانات العملاء الحساسة.
- تعديل حالة الإحالة.
- تسجيل دفعة مالية للعميل.
- اعتماد عمولته بنفسه.
- تعديل قاعدة العمولة الخاصة به.
- تغيير أرصدته.
- الاستحواذ على إحالات مثبتة لمسوق آخر.

طبق صلاحيات دقيقة على مستوى API وBackend وليس فقط إخفاء عناصر الواجهة.

## 53 — Event-Driven Business Architecture

أريد أن يكون النظام قابلا للتوسع عبر Domain Events موحدة.

أمثلة:

- landing_page.published
- landing_page.updated
- campaign.activated
- campaign.expired
- tracking_link.clicked
- affiliate.registered
- affiliate.approved
- affiliate.suspended
- referral.attributed
- referral.expired
- lead.created
- lead.qualified
- customer.created
- opportunity.created
- payment.recorded
- payment.confirmed
- payment.refunded
- referral.successful
- commission.created
- commission.approved
- commission.reversed
- commission.paid
- notification.sent

استخدم الآلية المناسبة للبنية الحالية لمعالجة الأحداث بشكل موثوق.

ادعم:

- Idempotent Event Handling
- Event IDs
- Retry Policies
- Delivery Logs
- Event Deduplication
- Transactional Outbox عند الحاجة
- Webhook Signatures
- Event Versioning

لا تشترط استخدام Message Broker أو خدمات بنية تحتية مكلفة إذا كان بالإمكان تنفيذ المعالجة الموثوقة باستخدام البنية الحالية. يجب أن تكون إضافة نظام دفع أو CRM أو خدمة خارجية مستقبلا ممكنة دون إعادة بناء منطق الإحالات والعمولات.

## 54 — Unified Analytics & Revenue Attribution

أريد نظام تحليلات موحدا يربط:

Traffic → Landing Page → Campaign → Affiliate → Lead → Customer → Opportunity → Payment → Commission

يجب أن نتمكن من معرفة:

- عدد الزيارات لكل صفحة.
- عدد الزيارات لكل حملة.
- عدد الزيارات لكل مسوق.
- عدد العملاء المهتمين.
- عدد العملاء المؤهلين.
- عدد الإحالات الناجحة.
- المبالغ المدفوعة فعليا.
- الإيرادات المنسوبة لكل حملة.
- الإيرادات المنسوبة لكل مسوق.
- العمولات المستحقة.
- العمولات المصروفة.
- المبالغ المستردة.
- معدل التحويل.
- Revenue per Lead.
- Revenue per Visitor.
- Affiliate Acquisition Cost.
- Campaign ROI عند توفر بيانات التكلفة.

يجب أن تكون جميع المؤشرات قابلة للتصفية حسب الفترة الزمنية والمنتج والخدمة والحملة والصفحة والمسوق ومصدر الزيارة. يجب ألا يتم احتساب الإيراد نفسه مرتين بسبب ارتباطه بالحملة والمسوق في الوقت نفسه. اعرض كل نموذج إسناد بصورة مستقلة وواضحة. افصل الإيرادات المتعاقد عليها عن المبالغ المحصلة فعليا.

## 55 — Affiliate SEO & Tracking URL Handling

يجب ألا تؤدي روابط التتبع أو روابط المسوقين إلى مشاكل Duplicate Content أو Keyword Cannibalization أو تضخم عدد الروابط المؤرشفة.

على سبيل المثال:

https://www.nx.sa/landing/logistics-management-system

هو الرابط الأساسي Canonical URL.

أما:

https://www.nx.sa/landing/logistics-management-system?ref=NX-A1048

فهو رابط تتبع لنفس الصفحة وليس صفحة مستقلة من ناحية المحتوى والأرشفة.

طبق:

- Canonical URL بدون معلمات التتبع.
- عدم إدراج روابط الإحالات داخل XML Sitemap.
- المحافظة على UTM وAffiliate Parameters أثناء عمليات إعادة التوجيه.
- عدم إنشاء صفحات مكررة لكل مسوق.
- عدم أرشفة صفحات لوحة المسوقين أو البيانات الداخلية.
- عدم السماح لمحركات البحث بالوصول إلى البيانات الخاصة.
- المحافظة على سرعة الصفحات عند تنفيذ التتبع.

يجب ألا يؤثر محرك التتبع أو معلمات URL على المحتوى الأساسي أو Social Sharing Metadata أو أداء CDN بصورة سلبية. تأكد من عدم تسريب بيانات التتبع الخاصة بزائر إلى زائر آخر بسبب التخزين المؤقت.

## 56 — Extended MCP Integration

بالإضافة إلى جميع أدوات MCP المذكورة في الجزء الأول، أريد توسيع القدرات الإدارية لتشمل الوحدات الجديدة.

وفر الأدوات التالية أو ما يعادلها وفق البنية النهائية.

### Forms Management

- create_form
- get_form
- update_form
- list_forms
- attach_form_to_landing_page
- update_conversion_action

### Tracking Management

- create_tracking_link
- create_short_link
- list_tracking_links
- update_tracking_link
- get_tracking_analytics
- manage_tracking_parameters
- get_attribution_report

### Affiliate Management

- list_affiliates
- get_affiliate
- list_affiliate_applications
- approve_affiliate
- suspend_affiliate
- get_affiliate_analytics
- generate_affiliate_link
- list_affiliate_campaigns
- update_landing_affiliate_settings

### Referrals & Leads

- list_referrals
- get_referral
- list_leads
- get_lead
- update_lead_status
- assign_lead
- add_lead_note
- create_manual_lead
- match_referral_reference
- get_customer_opportunities

### Payments & Commissions

- list_payment_records
- get_payment_record
- create_payment_record_draft
- get_referral_payment_history
- list_commissions
- get_commission
- get_affiliate_financial_summary
- list_commission_rules
- preview_commission_calculation

### Notifications

- list_notification_rules
- update_notification_rule
- update_notification_template
- get_notification_delivery_logs

يجب ألا يتمكن الذكاء الاصطناعي من تأكيد مدفوعات مالية أو اعتماد عمولات أو صرف مبالغ أو تعديل أرصدة دون صلاحيات مالية صريحة وإجراءات تحقق معتمدة. اعتمد Read-Only Access للبيانات المالية كإعداد آمن افتراضيا، مع إمكانية إنشاء مسودات للعمليات التي تحتاج إلى مراجعة بشرية. افصل صلاحيات الإدارة التسويقية عن الصلاحيات المالية. أي إجراء مالي حساس يجب أن يكون قابلا للمراجعة والتدقيق ومعرفة المستخدم المسؤول عنه.

## 57 — Unified Data Architecture

قم بتصميم قاعدة البيانات بحيث تخدم المشروع الحالي وتسمح بإضافة الوحدات المستقبلية دون تكرار البيانات.

ادرس الكيانات التالية وعلاقاتها:

### Core

- Users
- Roles
- Permissions
- Customers
- Customer Contacts
- Products
- Services

### Marketing

- Landing Pages
- Page Revisions
- Campaigns
- Campaign Products
- Tracking Links
- Tracking Parameters
- Media Assets

### Tracking

- Visitors
- Sessions
- Tracking Events
- Attribution Touchpoints
- Affiliate Clicks
- Attribution Records

### Sales

- Forms
- Form Submissions
- Leads
- Opportunities
- Lead Activities
- Conversion Events

### Affiliate

- Affiliate Profiles
- Affiliate Applications
- Affiliate Codes
- Affiliate Campaign Eligibility
- Referrals
- Commission Rules
- Commission Records
- Commission Ledger
- Payout Records

### Payments

- Payment Records
- Payment Allocations
- Payment References
- Refund Records

### Infrastructure

- Notification Rules
- Notification Templates
- Notification Deliveries
- Domain Events
- Webhook Deliveries
- Integration Settings
- Audit Logs

هذه قائمة Logical Entities مقترحة، وليست أمرا بإنشاء جدول مستقل لكل عنصر. أعد استخدام الكيانات الحالية وتجنب تكرار بيانات المنتجات والعملاء والمستخدمين بين الوحدات. يجب أن تكون العلاقات بين العملاء والفرص التجارية والدفعات والإحالات والعمولات واضحة وقابلة للتدقيق. طبق Foreign Keys وIndexes وUnique Constraints وDatabase Transactions حيثما يلزم. يجب أن تمنع البنية تكرار الإحالات والعمولات الناتجة عن إعادة معالجة نفس الحدث المالي.

## 58 — Future Customer Portal Readiness

سنضيف مستقبلا بوابة للعملاء يستطيعون من خلالها إدارة علاقتهم التجارية مع NX Solutions.

قد تتضمن:

- Customer Profile
- Orders & Order History
- Purchased Products
- Active Services
- Subscriptions
- Quotations
- Contracts
- Invoices
- Payment History
- Payment Links
- Outstanding Payments
- Support Tickets
- Communication History
- Project Updates
- Documents
- Notifications

لا تنفذ Customer Portal كاملا حاليا. لكن صمم Customer Identity وCustomer Records وPayment Records وAccess Control بطريقة تسمح بإضافة هذه الوظائف دون ترحيل جذري أو تكرار الحسابات. يجب أن يكون العميل الذي جاء من Landing Page قابلا للتحويل مستقبلا إلى حساب عميل داخل بوابة العملاء مع المحافظة على تاريخه التجاري والإحالات المرتبطة به.

## 59 — Permanent Documentation

قم بتحديث ملفات التوثيق السابقة وإضافة الوثائق التالية أو تنظيمها وفق Documentation Structure مناسبة:

- NX_BUSINESS_HUB_ARCHITECTURE.md
- BUSINESS_MODULES_ROADMAP.md
- ADMIN_PORTAL_ARCHITECTURE.md
- AFFILIATE_PROGRAM_ARCHITECTURE.md
- AFFILIATE_PORTAL.md
- AFFILIATE_ATTRIBUTION_RULES.md
- AFFILIATE_COMMISSION_RULES.md
- AFFILIATE_FINANCIAL_LEDGER.md
- TRACKING_ENGINE.md
- TRACKING_PARAMETER_STANDARDS.md
- LEAD_MANAGEMENT.md
- PAYMENT_RECORDS.md
- CONVERSION_ENGINE.md
- NOTIFICATION_ENGINE.md
- DOMAIN_EVENTS.md
- SECURITY_AND_PERMISSIONS.md
- FUTURE_CUSTOMER_PORTAL.md
- DATA_MIGRATION_PLAN.md
- REQUIREMENTS_TRACEABILITY_MATRIX.md

قم بتحديث CLAUDE.md للإشارة إلى التعليمات والمعايير المعتمدة. وفر MCP Resources وMCP Prompts ذات الصلة بحيث يفهم الذكاء الاصطناعي آلية النظام وقواعد الإحالات والعمولات والتتبع والصلاحيات.

وثق جميع القواعد التجارية بوضوح، خصوصا:

- 90-Day Attribution Window.
- First Valid Affiliate Touch.
- Lead Attribution Lock.
- Referral Success Conditions.
- Confirmed Payment Requirements.
- Commission Eligibility.
- Refund & Reversal Rules.
- Duplicate Prevention.
- Financial Approval Permissions.

لا تجعل هذه القواعد محصورة في تعليمات الذكاء الاصطناعي. يجب فرض القواعد التجارية الأساسية برمجيا داخل Backend Business Logic، بحيث لا يستطيع MCP أو لوحة التحكم تجاوزها دون إجراء مصرح به.

## 60 — Updated Implementation Scope

### Phase 1 — Business & Marketing Foundation

نفذ في المرحلة الحالية المتطلبات الأساسية الواردة في الجزء الأول، بالإضافة إلى:

- Central Administration Dashboard
- Affiliate Registration & Onboarding
- Affiliate Authentication & Permissions
- Affiliate Portal
- Dynamic Marketing Library
- Personalized Affiliate Links
- Branded Short Links
- Central Tracking Engine
- 90-Day Attribution
- Referral Lifecycle Management
- Dynamic Forms
- Lead Management
- Basic Customer & Opportunity Records
- Manual Payment Recording
- Payment Confirmation Workflow
- Successful Referral Logic
- Commission Management
- Affiliate Financial Ledger
- Manual Commission Payout Recording
- Email & In-App Notifications
- Basic Unified Analytics
- API & Webhook Foundation
- MCP Integration
- Security & Audit Logs
- Existing Affiliate System Migration
- Documentation

### Future Phases

جهز البنية لإضافة:

- Orders Management
- Customer Portal
- Online Checkout
- Payment Gateway Integration
- Automated Affiliate Payouts
- Advanced CRM
- Billing & Invoicing
- Subscription Management
- Quotations & Contracts
- WhatsApp Business Integration
- Customer Communication Center
- Customer Support
- Website Content Management
- Advanced Revenue Attribution
- Advanced A/B Testing
- AI-Assisted Sales Operations

لا تنفذ جميع وظائف المراحل المستقبلية الآن. المطلوب بناء أساس احترافي قابل للتوسع، وليس تضخيم نطاق المشروع الأولي.

## 61 — Mandatory End-to-End Acceptance Tests

قبل اعتبار المرحلة الأولى مكتملة، اختبر السيناريوهات التالية بصورة عملية.

### Affiliate Registration

- تسجيل مسوق جديد.
- التحقق من بيانات التسجيل.
- اعتماد الحساب.
- إنشاء كود إحالة فريد.
- تسجيل الدخول إلى لوحة المسوق.
- عدم الوصول إلى بيانات المسوقين الآخرين.

### Landing Page Integration

- إنشاء Landing Page جديدة عبر MCP.
- نشر الصفحة.
- ظهورها تلقائيا في مكتبة المسوقين المؤهلين.
- إنشاء رابط يحمل كود كل مسوق.
- عدم إنشاء نسخ مكررة من الصفحة.
- إزالة الصفحات المنتهية أو غير المؤهلة من المكتبة.

### Attribution

- زيارة رابط مسوق صالح.
- تسجيل الإحالة وبدء فترة 90 يوما.
- عودة العميل بصورة مباشرة.
- المحافظة على الإحالة عند الانتقال بين الصفحات.
- زيارة رابط مسوق آخر خلال المدة.
- تطبيق First Valid Affiliate Touch.
- انتهاء صلاحية الإحالة بعد 90 يوما دون تسجيل عميل.
- تسجيل عميل خلال مدة الإحالة وتثبيت الإسناد.
- عدم فقدان الإسناد عند الدفع بعد انتهاء 90 يوما.
- التعامل الصحيح مع رفض التتبع وحذف Cookies.

### Lead Conversion

- إرسال نموذج تواصل.
- حفظ العميل في قاعدة البيانات.
- ظهور العميل في لوحة الإدارة.
- ظهور إحالة مهتمة في لوحة المسوق.
- إرسال إشعار للإدارة.
- عدم كشف البيانات الشخصية غير المصرح بها للمسوق.
- عدم اعتبار ضغطات WhatsApp عملاء مؤكدين.
- ربط عميل WhatsApp يدويا عبر Reference Code.

### Payment & Commission

- تسجيل دفعة غير مؤكدة دون تحويل الإحالة إلى Successful.
- تأكيد دفعة مؤهلة.
- تحديث الإحالة إلى Successful.
- احتساب العمولة الصحيحة.
- تطبيق قاعدة العمولة المعتمدة.
- معالجة الدفعات الجزئية.
- معالجة الدفع المكرر دون تكرار العمولة.
- معالجة الاسترداد الجزئي والكامل.
- تسجيل اعتماد وصرف العمولة.
- مطابقة أرصدة المسوق مع السجل المالي.

### Integration & Security

- تنفيذ الوظائف المسموح بها عبر MCP.
- انعكاس تعديلات MCP في لوحة الإدارة.
- منع العمليات المالية غير المصرح بها.
- منع الوصول إلى بيانات المسوقين الآخرين.
- اختبار Webhook Deduplication.
- اختبار Audit Logs.
- اختبار النسخ الاحتياطي والترحيل والرجوع.
- عدم التأثير على الموقع والمدونة الحالية.
- سلامة SEO والروابط الأساسية.
- عدم تسريب بيانات الزوار عبر CDN أو Cache.

## 62 — Final Execution Directive

ادمج الجزء الأول والثاني في Master Implementation Plan واحدة قبل البدء بالتنفيذ. ابدأ بفحص المشروع الحالي والأنظمة الموجودة، خصوصا المدونة وMCP ونظام التسجيل بالعمولة الحالي.

حدد:

1. ما يمكن إعادة استخدامه.
2. ما يجب تطويره.
3. ما يجب استبداله.
4. ما يجب ترحيله من البيانات القديمة.
5. البنية المعمارية النهائية.
6. العلاقات بين الوحدات.
7. قاعدة البيانات.
8. قواعد الإحالات والعمولات.
9. الصلاحيات.
10. API Contracts.
11. MCP Tools.
12. مراحل التنفيذ والاختبارات.

لا تكتف بإنشاء واجهات شكلية أو بيانات Mock غير مرتبطة بالـ Backend. يجب أن تعمل جميع الوظائف المطلوبة في المرحلة الحالية فعليا مع قاعدة البيانات ومنطق الأعمال والصلاحيات والتحليلات.

حافظ على انخفاض التكلفة التشغيلية، وأعد استخدام البنية الموجودة، وتجنب الخدمات المدفوعة والتبعيات غير الضرورية. جميع عمليات التتبع والإحالات والنماذج والحسابات المالية والمدفوعات والإشعارات يجب تنفيذها برمجيا دون الحاجة إلى AI API. يستخدم الذكاء الاصطناعي فقط في المهام التي تحتاج إلى قدراته، مثل صناعة الحملات والمحتوى والتصميم والتحليل والتحسين.

نفذ واختبر العمل ضمن بيئة Staging، ولا تقم بحذف بيانات أو نشر تغييرات على Production أو تعديل DNS أو تنفيذ عمليات مالية حقيقية دون تفويض.

قدم في نهاية التنفيذ تقريرا يوضح:

- Implemented Features
- Architecture Decisions
- Database Changes
- Existing System Migration
- Admin Portal Capabilities
- Affiliate Portal Capabilities
- MCP Capabilities
- Attribution Rules
- Payment & Commission Workflow
- Test Results
- Security Validation
- Remaining Configuration
- Known Limitations
- Future Module Readiness

الهدف النهائي هو تأسيس NX Business Hub كمنظومة تجارية وتسويقية مركزية مملوكة لشركة NX Solutions، تبدأ بمحرك صفحات الهبوط والتسويق بالعمولة، وتصبح مستقبلا البنية الأساسية لإدارة الموقع الرسمي والطلبات والعملاء والمبيعات والمدفوعات والاشتراكات والتواصل والعمليات التجارية للشركة.

---

# End of Master Specification
