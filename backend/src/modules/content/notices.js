'use strict';
/* Arabic texts of the content engine notices (in-app and email, Spec §51). */
const { query } = require('../../db/pool');
const STREAM = { blog: 'مقال المدونة', blog_social: 'نشر المقالات في السوشال', social: 'محتوى السوشال ميديا', command: 'طلبك' };
const CH = { twitter: 'إكس', instagram: 'إنستقرام', tiktok: 'تيك توك', linkedin: 'لينكدإن', facebook: 'فيسبوك', threads: 'ثريدز' };
const page = (stream, tab) => (stream === 'command' ? '/admin/#/commands' : `/admin/#/content/${stream === 'social' ? 'social' : 'blog'}${tab ? `?tab=${tab}` : ''}`);

async function describe(type, p) {
  if (type === 'executor.changed' && p.executor_change) { const x = p.executor_change;
    return { title: x.current_name ? `صار المنفّذ المثبّت «${x.current_name}»` : 'أُلغي تثبيت المنفّذ',
      body: `${x.previous_name ? `المساعد السابق «${x.previous_name}» في وضع الاحتياط الآن. ` : ''}${x.resume || ''}${x.fire_error ? ` تعذر البدء الفوري: ${x.fire_error}` : ''}`.trim(),
      link: '/admin/#/ai?tab=mcp', extraEmails: [], badge: 'تبديل المنفّذ', cta: 'فتح بطاقة المنفّذ والمرور' }; }
  if (p.guide) { const G = require('./service').GUIDES; return { title: `تعديل مقترح على «${G[p.guide]}»`, body: 'راجع المقترح وقارنه بالنص الحالي ثم اعتمده أو ارفضه. لن يُطبق قبل اعتمادك.', link: page(/^social/.test(p.guide) ? 'social' : 'blog', 'guides'), extraEmails: [] }; }
  if (p.run_id) {
    const r = (await query('SELECT * FROM content_runs WHERE id=$1', [p.run_id])).rows[0]; if (!r) return null; const s = STREAM[r.stream];
    if (type === 'command.done') return { title: `اكتمل طلبك: ${((r.request || {}).title || (r.request || {}).text || '').split('\n')[0].slice(0, 80)}`, body: String(r.report || '').slice(0, 300), link: page('command'), extraEmails: [] };
    if (type === 'content.review') return { title: `منشورات جديدة تنتظر اعتمادك (${p.posts || ''})`, body: `${s}: راجعها قبل مواعيدها، فلن تُنشر بدون اعتماد.`, link: page(r.stream, r.stream === 'blog_social' ? 'social' : ''), extraEmails: [] };
    const what = { fire: ['تعذر البدء الفوري للمساعد المنفّذ', r.fire_error], missed: ['لم يكتمل في وقته', r.fire_error || 'لم تصل نتيجة قبل وقت التنبيه.'], failed: ['انتهى بدون إنجاز', r.error] }[p.what] || ['مشكلة', r.error];
    return { title: `${s}: ${what[0]}`, body: `${what[1] || ''} افتح السجل لمعرفة التفاصيل أو إعادة التشغيل.`.trim(), link: page(r.stream, 'runs'), extraEmails: [], badge: 'تنبيه المحتوى', cta: 'فتح السجل' };
  }
  if (p.item_id) {
    const it = (await query('SELECT * FROM content_items WHERE id=$1', [p.item_id])).rows[0]; if (!it) return null; const t = it.title || it.slug || '';
    if (type === 'content.review') return { title: `مقال ينتظر اعتمادك: ${t}`, body: 'اجتاز الفحص الآلي. راجع المعاينة ثم اعتمده أو أعده بملاحظة.', link: page('blog'), extraEmails: [] };
    if (p.what === 'article_not_live') return it.status === 'scheduled' ? { title: `مقال لم يظهر في موعده: ${t}`, body: 'المدونة لم تعرضه حتى الآن. تحقق من المدونة.', link: page('blog'), extraEmails: [], badge: 'تنبيه المحتوى' } : null;
    return { title: `منشور لم يُنشر على ${CH[it.channel] || it.channel}`, body: `${it.error || ''} · ${t}`, link: page(it.stream, it.stream === 'blog_social' ? 'social' : ''), extraEmails: [], badge: 'تنبيه المحتوى', cta: 'فتح المنشور' };
  }
  return null;
}
module.exports = { describe };
