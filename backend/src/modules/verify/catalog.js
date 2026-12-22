'use strict';
/* Live-checked 2026-12-22 against Monid public registry: 56 free endpoints.
   Runtime catalog sync re-checks price; anything not $0 is disabled. */
const S = (platform, endpoint, name, ar) => ({ provider:'sft', endpoint:`/free/${endpoint}`, platform, grp:'social', name, ar,
  limits:'50/hour, 200/day shared social; 300/day all sft; resets 00:00 UTC' });
const CATALOG = [
 S('tiktok','tiktok/search','TikTok Search','ابحث بالكلمة والفترة والترتيب لاكتشاف الترند، حتى 20 فيديو.'),
 S('tiktok','tiktok/profile','TikTok Profile','ملف الحساب العام للحكم على الحضور.'),
 S('tiktok','tiktok/videos','TikTok Videos','أحدث فيديوهات الحساب ومؤشراتها.'),
 S('tiktok','tiktok/video','TikTok Video','تفاصيل فيديو واحد برابطه.'),
 S('tiktok','tiktok/comments','TikTok Comments','تعليقات الفيديو لفهم الجمهور.'),
 S('tiktok','tiktok/transcript','TikTok Transcript','التفريغ النصي لاستخراج الادعاءات والرسائل.'),
 S('youtube','youtube/search','YouTube Search','بحث الفيديوهات للاكتشاف.'),
 S('youtube','youtube/video','YouTube Video','تفاصيل فيديو ومؤشراته.'),
 S('youtube','youtube/channel','YouTube Channel','ملف القناة وسياق حجمها.'),
 S('youtube','youtube/channel-videos','YouTube Channel Videos','أحدث فيديوهات القناة.'),
 S('youtube','youtube/comments','YouTube Comments','تعليقات الفيديو وأسئلة الجمهور.'),
 S('youtube','youtube/transcript','YouTube Transcript','التفريغ النصي للاقتباس والتحقق.'),
 S('reddit','reddit/search','Reddit Search','بحث المنشورات عبر المجتمعات.'),
 S('reddit','reddit/subreddit-posts','Subreddit Posts','منشورات مجتمع للسياق.'),
 S('reddit','reddit/post','Reddit Post','قراءة منشور واحد.'),
 S('reddit','reddit/comments','Reddit Comments','تعليقات المنشور والاعتراضات والتجارب.'),
 S('reddit','reddit/user','Reddit User','ملف مستخدم عام عند الحاجة للسياق فقط.'),
 S('instagram','instagram/profile','Instagram Profile','ملف الحساب العام.'),
 S('instagram','instagram/posts','Instagram Posts','أحدث المنشورات والتفاعل.'),
 S('instagram','instagram/reels','Instagram Reels','أحدث الريلز والتفاعل.'),
 S('instagram','instagram/comments','Instagram Comments','تعليقات منشور وانطباع الجمهور.'),
 {provider:'sft',endpoint:'/free/linkedin/search',platform:'linkedin',grp:'social',name:'LinkedIn People Search',ar:'بحث أشخاص بالمنصب والشركة والموقع، حد 30/يوم.',limits:'30/day this tool; 50/hour, 200/day shared social; 300/day all sft'},
 {provider:'sft',endpoint:'/free/linkedin/enrich',platform:'linkedin',grp:'social',name:'LinkedIn Enrich',ar:'قراءة ملف عام مختار بعناية، حد 30/يوم.',limits:'30/day this tool; 50/hour, 200/day shared social; 300/day all sft'},
 {provider:'sft',endpoint:'/free/people/search-by-description',platform:'people',grp:'people',name:'People Search by Description',ar:'بيانات مهنية عامة فقط، بعد تضييق المرشحين، صلاحية مقيدة وتدقيق كامل.',limits:'3/min, 30/day this tool; 300/day all sft'},
 {provider:'sft',endpoint:'/free/people/enrich',platform:'people',grp:'people',name:'People Enrich',ar:'إثراء مهني عام مقيد ومُدقق، لا بيانات حساسة.',limits:'3/min, 30/day this tool; 300/day all sft'},
 {provider:'tinyfish',endpoint:'/free/search',platform:'web',grp:'web',name:'TinyFish Web Search',ar:'تحقق متقاطع ومصادر رسمية وأخبار وصفحات شركات.',limits:'30/min, 500/hour'},
 {provider:'tinyfish',endpoint:'/free/fetch',platform:'web',grp:'web',name:'TinyFish Fetch',ar:'قراءة صفحات مختارة فقط حتى 10 روابط، مع حماية SSRF.',limits:'150 URLs/min, 1000 URLs/day'},
];
const DEFI = ['v2/chains','summary/fees/{protocol}','chart/{coins}','overview/options','prices/historical/{timestamp}/{coins}',
'v2/historicalChainTvl','stablecoin/{asset}','block/{chain}/{timestamp}','tvl/{protocol}','overview/dexs/{chain}',
'stablecoinchains','v2/historicalChainTvl/{chain}','protocol/{protocol}','percentage/{coins}','stablecoins',
'summary/options/{protocol}','prices/current/{coins}','batchHistorical','stablecoinprices','overview/open-interest',
'stablecoincharts/all','prices/first/{coins}','overview/fees','overview/fees/{chain}','overview/dexs',
'stablecoincharts/{chain}','overview/options/{chain}','protocols','summary/dexs/{protocol}'];
for (const e of DEFI) CATALOG.push({provider:'defillama',endpoint:`/free/${e}`,platform:'defi',grp:'defi',
  name:`DefiLlama ${e}`,ar:'لقطة رصد مالي بطابع زمني، ليست نصيحة استثمارية.',limits:'30/min, 500/day'});
const PLATFORMS = {
 tiktok:{label:'TikTok',ar:'تيك توك'},youtube:{label:'YouTube',ar:'يوتيوب'},instagram:{label:'Instagram',ar:'إنستغرام'},
 reddit:{label:'Reddit',ar:'ريديت'},linkedin:{label:'LinkedIn',ar:'لينكدإن'},people:{label:'People',ar:'الأشخاص'},
 web:{label:'Web',ar:'الويب'},defi:{label:'DeFi',ar:'الرصد المالي'}};
module.exports = { CATALOG, PLATFORMS };
