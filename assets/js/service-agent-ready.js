/* NX Agent-Ready service page behaviour (owner 2026-12-31).
   Hero agent-reception simulation (services/products toggle), chapter
   progress, registration tabs, mandate gauge, readiness quiz, sticky CTA
   and the scope-measuring request form. Data is illustrative.
   Reduced motion opens on the final readable state. */
(function () {
'use strict';
const LANG = document.documentElement.lang === 'en' ? 'en' : 'ar';
const DATA = { ar: {"locale": "ar-SA", "ui": {"play": "تشغيل", "pause": "إيقاف", "next": "الخطوة التالية", "restart": "إعادة", "currency": "ألف ريال", "within": "ضمن حد التفويض: ينفّذ الوكيل مباشرة، ويصل الإيصال لصاحب الحساب.", "above": "فوق حد التفويض: يتوقف التنفيذ وتذهب الموافقة لصاحب الحساب أولًا.", "quizIncomplete": "أجب عن الأسئلة الأربعة لتظهر نتيجتك.", "quizScore": "درجة جاهزيتك التقديرية: {s} من 8", "quizBands": ["جاهزية قوية. الباقي ضبط دقيق: حدود تفويض وسجل تدقيق وقياس لقناة الوكلاء. اطلب التقييم لنحدد الفجوات الصغيرة قبل أن تكبر.", "عندك أساس، لكن وكيل عميلك سيتعثر في منتصف الطريق. التجهيز الأساسي يغلق أغلب الفجوات.", "بابك مغلق أمام وكلاء العملاء اليوم، وكل طلب يصلهم يذهب لمنافس بابه مفتوح. ابدأ بفحص الجاهزية لنرسم الطريق."]}, "checks": {"svc": ["اكتشاف الخدمة وشروطها", "هوية الوكيل KYA", "العميل KYC أو منشأته KYB", "التفويض وحده", "عرض السعر والموعد", "موافقة صاحب الحساب", "تأكيد الحجز", "إيصال التدقيق"], "prod": ["اكتشاف المنتج والمخزون", "هوية الوكيل KYA", "العميل KYC أو منشأته KYB", "التفويض وحده", "الطلب والسعر النهائي", "موافقة صاحب الحساب", "الدفع والشحن", "إيصال التدقيق"]}, "steps": {"svc": [{"node": 0, "t": "الساعة الثانية فجرًا، ووكيل يعمل", "d": "مدير عمليات فوّض وكيله: «رتّب صيانة دورية لمبنانا وخذ أفضل عرض». الوكيل يبحث الآن، وفريقك نائم."}, {"node": 1, "t": "البوابة تسأل أولًا: من أنت؟", "d": "نتحقق من هوية الوكيل ومشغّله وتوقيعه الرقمي KYA، فلا يدخل منتحل باسم وكيل معروف."}, {"node": 1, "t": "ومن صاحب الطلب؟", "d": "نتحقق من العميل KYC إن كان فردًا، أو من منشأته KYB إن كان الطلب باسم شركة، عبر القنوات الرسمية أو مزودين مرخصين حسب القطاع."}, {"node": 1, "t": "وما حدود صلاحيته؟", "d": "التفويض مكتوب ومحدد: يطلب عروضًا ويحجز مواعيد حتى حد مالي معين، وينتهي بتاريخ معلوم، ويُلغى بضغطة من صاحبه."}, {"node": 2, "t": "خدمتك مفهومة من أول قراءة", "d": "الوكيل يقرأ خدمة الصيانة وشروطها ومواعيدها المتاحة بصيغة منظمة، فيصلك طلب مكتمل بدل رسالة ناقصة تحتاج ثلاث مكالمات."}, {"node": 3, "t": "تجاوز الحد؟ يتوقف ويسأل صاحبه", "d": "العرض أعلى من حد التفويض، فيتوقف الوكيل وتصل الموافقة إلى صاحب الحساب نفسه. لا التزام مالي دون علمه."}, {"node": 2, "t": "الحجز مؤكد، وفريقك يرى طلبًا جاهزًا", "d": "الموعد محجوز في نظامك، والبيانات كاملة، وفريقك يبدأ التنفيذ بدل جمع المعلومات."}, {"node": 4, "t": "وكل خطوة موثقة", "d": "إيصال تدقيق يجمع: من طلب، وبأي تفويض، ومن وافق، ومتى. إذا سأل أحد لاحقًا، الجواب موجود."}], "prod": [{"node": 0, "t": "وكيل مشتريات يقارن الموردين", "d": "مسؤول مشتريات فوّض وكيله: «اطلب 40 وحدة من الصنف المعتاد بأفضل سعر وتوصيل». الوكيل يقارن الآن بينك وبين منافسيك."}, {"node": 1, "t": "البوابة تسأل أولًا: من أنت؟", "d": "نتحقق من هوية الوكيل ومشغّله وتوقيعه الرقمي KYA، فلا يدخل منتحل باسم وكيل معروف."}, {"node": 1, "t": "ومن صاحب الطلب؟", "d": "نتحقق من العميل KYC إن كان فردًا، أو من منشأته KYB إن كان الطلب باسم شركة، عبر القنوات الرسمية أو مزودين مرخصين حسب القطاع."}, {"node": 1, "t": "وما حدود صلاحيته؟", "d": "التفويض مكتوب ومحدد: يطلب حتى كمية وقيمة معينة من أصناف محددة، وينتهي بتاريخ معلوم، ويُلغى بضغطة من صاحبه."}, {"node": 2, "t": "منتجك واضح: سعر ومخزون وشحن", "d": "الوكيل يقرأ السعر والمخزون الفعلي وموعد الشحن بصيغة منظمة، فيبني طلبًا صحيحًا من أول مرة."}, {"node": 3, "t": "تجاوز الحد؟ يتوقف ويسأل صاحبه", "d": "القيمة أعلى من حد التفويض، فيتوقف الوكيل وتصل الموافقة إلى صاحب الحساب نفسه. لا التزام مالي دون علمه."}, {"node": 2, "t": "الطلب مدفوع ومجدول للشحن", "d": "الدفع تم عبر قناة دفع جاهزة للوكلاء أو رابط دفع معتمد، والطلب دخل نظامك كأي طلب عميل موثّق."}, {"node": 4, "t": "وكل خطوة موثقة", "d": "إيصال تدقيق يجمع: من طلب، وبأي تفويض، ومن وافق، ومتى. إذا سأل أحد لاحقًا، الجواب موجود."}]}}, en: {"locale": "en-US", "ui": {"play": "Play", "pause": "Pause", "next": "Next step", "restart": "Restart", "currency": "thousand SAR", "within": "Within the mandate limit: the agent executes directly, and the receipt reaches the account owner.", "above": "Above the mandate limit: execution pauses and approval goes to the account owner first.", "quizIncomplete": "Answer all four questions to see your result.", "quizScore": "Your estimated readiness score: {s} of 8", "quizBands": ["Strong readiness. What remains is fine-tuning: mandate limits, audit trail, and measuring the agent channel. Request the assessment to find the small gaps before they grow.", "You have a foundation, but your customer's agent will stumble halfway. The basic setup closes most of the gaps.", "Your door is closed to customer agents today, and every request they carry goes to a competitor whose door is open. Start with the readiness assessment and we will map the route."]}, "checks": {"svc": ["Discover service and terms", "Agent identity KYA", "Customer KYC or business KYB", "Mandate and its limit", "Quote and appointment", "Account-owner approval", "Booking confirmed", "Audit receipt"], "prod": ["Discover product and stock", "Agent identity KYA", "Customer KYC or business KYB", "Mandate and its limit", "Order and final price", "Account-owner approval", "Payment and shipping", "Audit receipt"]}, "steps": {"svc": [{"node": 0, "t": "2 a.m., and an agent is at work", "d": "An operations manager told his agent: “Arrange recurring maintenance for our building and get the best offer.” The agent is searching now; your team is asleep."}, {"node": 1, "t": "The gateway asks first: who are you?", "d": "We verify the agent's identity, operator and digital signature (KYA), so an impostor cannot enter wearing a known agent's name."}, {"node": 1, "t": "And who is the customer?", "d": "We verify the individual customer (KYC) or their business (KYB), through official channels or licensed providers as your sector requires."}, {"node": 1, "t": "And what may it commit to?", "d": "The mandate is written and bounded: request quotes and book appointments up to a set value, expiring on a known date, revocable by its owner in one tap."}, {"node": 2, "t": "Your service, understood on first read", "d": "The agent reads your maintenance service, its terms and available times in structured form, so a complete request reaches you instead of a vague message needing three calls."}, {"node": 3, "t": "Over the limit? It stops and asks its owner", "d": "The quote exceeds the mandate limit, so the agent pauses and approval goes to the account owner. No financial commitment without their knowledge."}, {"node": 2, "t": "Booking confirmed, request ready to execute", "d": "The appointment is in your system with complete data. Your team starts delivering instead of collecting information."}, {"node": 4, "t": "And every step is documented", "d": "An audit receipt records who requested, under which mandate, who approved, and when. If anyone asks later, the answer exists."}], "prod": [{"node": 0, "t": "A procurement agent is comparing suppliers", "d": "A purchasing lead told his agent: “Order 40 units of the usual item at the best price and delivery.” The agent is comparing you with your competitors right now."}, {"node": 1, "t": "The gateway asks first: who are you?", "d": "We verify the agent's identity, operator and digital signature (KYA), so an impostor cannot enter wearing a known agent's name."}, {"node": 1, "t": "And who is the customer?", "d": "We verify the individual customer (KYC) or their business (KYB), through official channels or licensed providers as your sector requires."}, {"node": 1, "t": "And what may it commit to?", "d": "The mandate is written and bounded: order up to a set quantity and value of defined items, expiring on a known date, revocable by its owner in one tap."}, {"node": 2, "t": "Your product, clear: price, stock, shipping", "d": "The agent reads price, real stock and shipping time in structured form, and builds a correct order the first time."}, {"node": 3, "t": "Over the limit? It stops and asks its owner", "d": "The value exceeds the mandate limit, so the agent pauses and approval goes to the account owner. No financial commitment without their knowledge."}, {"node": 2, "t": "Order paid and scheduled to ship", "d": "Payment completes through an agent-ready channel or an approved payment link, and the order enters your system like any verified customer order."}, {"node": 4, "t": "And every step is documented", "d": "An audit receipt records who requested, under which mandate, who approved, and when. If anyone asks later, the answer exists."}]}} };

const D = DATA[LANG];
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* hero simulation: state machine, auto-plays in view, loops (nx-sim data-cycle pattern) */
let mode='svc', step=0, timer=null, userPaused=false, inView=false;
function logLine(s,i){
  const log=$('#log'); const div=document.createElement('div');
  const t='02:'+String(i*7).padStart(2,'0');
  div.innerHTML='<span class="t">'+t+'</span><span></span>';
  div.lastChild.textContent=s.t; log.appendChild(div);
  while(log.children.length>4) log.removeChild(log.firstChild);
}
function render(animate){
  const steps=D.steps[mode], s=steps[step];
  $$('.node').forEach((n,i)=>{
    n.classList.toggle('on', i===s.node);
    n.classList.toggle('done', i<s.node);
  });
  $$('.checks li').forEach((li,i)=>{
    li.classList.toggle('now', i===step);
    li.classList.toggle('done', i<step);
    li.querySelector('.tick').textContent = i<step ? '✓' : '';
  });
  const swap=$('#swap');
  const apply=()=>{ $('#detailTitle').textContent=s.t; $('#detailBody').textContent=s.d; swap.classList.remove('out'); };
  if(animate && !reduced){ swap.classList.add('out'); setTimeout(apply,240); } else apply();
  $('#count').textContent=(step+1)+' / '+steps.length;
  $('#statusText').textContent=D.checks[mode][step];
  const tok=$('#token'), fill=$('#fill'), pct=s.node/4;
  if(innerWidth<=900){ tok.style.top=(8+pct*84)+'%'; tok.style.insetInlineStart='31px';
    fill.style.height=(pct*100)+'%'; }
  else{ tok.style.insetInlineStart=(10+pct*80)+'%'; tok.style.top='31px';
    fill.style.width=(pct*100)+'%'; fill.style.height='100%'; }
  $('#toast').classList.toggle('show', step===steps.length-1);
  $('#playBtn').textContent = timer? D.ui.pause : D.ui.play;
}
function advance(){
  const steps=D.steps[mode];
  if(step>=steps.length-1){ step=0; $('#log').innerHTML=''; }
  else step++;
  logLine(steps[step],step); render(true);
}
function startTimer(){
  if(timer||reduced) return;
  timer=setInterval(advance,3000); render(false);
}
function stopTimer(){ if(timer){clearInterval(timer);timer=null;} render(false); }
$('#playBtn').addEventListener('click',()=>{
  if(timer){ userPaused=true; stopTimer(); }
  else{ userPaused=false;
    if(step>=D.steps[mode].length-1){ step=0; $('#log').innerHTML=''; logLine(D.steps[mode][0],0); }
    startTimer(); render(true); }
});
$('#nextBtn').addEventListener('click',()=>{ userPaused=true; stopTimer();
  step=Math.min(step+1,D.steps[mode].length-1); logLine(D.steps[mode][step],step); render(true); });
$('#restartBtn').addEventListener('click',()=>{ userPaused=true; stopTimer();
  step=0; $('#log').innerHTML=''; logLine(D.steps[mode][0],0); render(true); });
$$('.toggle button').forEach(b=>b.addEventListener('click',()=>{
  mode=b.dataset.mode; step=0; $('#log').innerHTML='';
  $$('.toggle button').forEach(x=>x.setAttribute('aria-pressed', x===b));
  $$('.checks li span.lbl').forEach((el,i)=>el.textContent=D.checks[mode][i]);
  logLine(D.steps[mode][0],0); render(true);
  if(!userPaused) startTimer();
}));
addEventListener('resize',()=>render(false));
if(reduced){ step=D.steps[mode].length-1;
  D.steps[mode].slice(-4).forEach((s,i)=>logLine(s,D.steps[mode].length-4+i)); }
else logLine(D.steps[mode][0],0);
render(false);
new IntersectionObserver(es=>es.forEach(e=>{
  inView=e.isIntersecting;
  if(inView && !userPaused) startTimer(); else if(!inView) stopTimer();
}),{threshold:.25}).observe($('#stage'));
/* reveal with stagger */
const io=new IntersectionObserver(es=>es.forEach(e=>{
  if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); }
}),{threshold:.12});
$$('.reveal,.scene,.receipt,.steps').forEach(el=>io.observe(el));
/* chapter nav + progress */
const secs=$$('[data-nav]'), links=$$('nav.chapters a');
addEventListener('scroll',()=>{
  const h=document.documentElement;
  $('#progress').style.width=(h.scrollTop/(h.scrollHeight-h.clientHeight)*100)+'%';
  let cur=null;
  secs.forEach(s=>{ if(s.getBoundingClientRect().top<170) cur=s.id; });
  links.forEach(a=>a.classList.toggle('on', a.getAttribute('href')==='#'+cur));
},{passive:true});
/* sticky cta after hero, hidden from the request form onward
   (related services + site footer included, so it never sits on the footer) */
const stick=$('#stick'); let pastHero=false; const endZones=new Set();
const updStick=()=>stick.classList.toggle('show', pastHero && endZones.size===0);
new IntersectionObserver(e=>{pastHero=!e[0].isIntersecting;updStick();}).observe($('#top'));
const endIo=new IntersectionObserver(es=>es.forEach(e=>{
  if(e.isIntersecting) endZones.add(e.target); else endZones.delete(e.target);
  updStick();
}));
[$('#request'),$('#related'),$('#quizResult'),document.querySelector('footer')].forEach(el=>{ if(el) endIo.observe(el); });
/* registration tabs */
$$('.tabs button').forEach(b=>b.addEventListener('click',()=>{
  $$('.tabs button').forEach(x=>x.setAttribute('aria-selected', x===b));
  $$('.panel').forEach(p=>{
    const on=p.id===b.dataset.panel; p.hidden=!on;
    if(on){ p.classList.remove('show'); void p.offsetWidth; p.classList.add('show'); }
  });
}));
/* mandate gauge + one demo sweep in view */
const range=$('#amount'); let gaugeTouched=false;
function gauge(){
  const v=+range.value, limit=50;
  $('#amountOut').textContent=v.toLocaleString(D.locale)+' '+D.ui.currency;
  $('#meterFill').style.width=v+'%';
  $('#meter').classList.toggle('over', v>limit);
  const st=$('#gaugeState');
  if(v<=limit){ st.textContent=D.ui.within; st.className='state ok'; }
  else{ st.textContent=D.ui.above; st.className='state warn'; }
}
range.addEventListener('input',()=>{gaugeTouched=true;gauge();}); gauge();
new IntersectionObserver((es,obs)=>es.forEach(e=>{
  if(!e.isIntersecting) return; obs.disconnect();
  if(reduced||gaugeTouched) return;
  const seq=[35,55,72,58,35]; let i=0;
  const iv=setInterval(()=>{ if(gaugeTouched){clearInterval(iv);return;}
    range.value=seq[i++]; gauge(); if(i>=seq.length) clearInterval(iv); },650);
}),{threshold:.4}).observe($('#gauge'));
/* quiz with animated score */
$('#quizBtn').addEventListener('click',()=>{
  let score=0, answered=0;
  $$('.quiz fieldset').forEach(f=>{
    const c=f.querySelector('input:checked');
    if(c){answered++; score+=+c.value;}
  });
  const r=$('#quizResult'); r.classList.add('show');
  if(answered<4){ r.innerHTML='<b>'+D.ui.quizIncomplete+'</b>'; return; }
  const band = score>=7?0:score>=4?1:2;
  r.innerHTML='<b id="scoreNum"></b><div class="score-bar"><i id="scoreFill"></i></div><p>'+D.ui.quizBands[band]+'</p>';
  const num=$('#scoreNum');
  if(reduced){ num.textContent=D.ui.quizScore.replace('{s}',score); $('#scoreFill').style.width=(score/8*100)+'%'; return; }
  let t0=null;
  (function tick(t){ if(!t0)t0=t; const p=Math.min(1,(t-t0)/1000), e=1-Math.pow(1-p,3);
    num.textContent=D.ui.quizScore.replace('{s}',Math.round(score*e));
    if(p<1) requestAnimationFrame(tick); })(performance.now());
  requestAnimationFrame(()=>{ $('#scoreFill').style.width=(score/8*100)+'%'; });
});

/* scope-measuring request form -> NX Business Hub via window.NXLead
   (nx-form.js plumbing; the page hosts no generic onboarding form). */
const form = document.querySelector('[data-arx-form]');
if (form) {
  const note = form.querySelector('[data-arx-form-note]');
  const T = LANG === 'ar'
    ? { sending: 'جاري الإرسال…', ok: 'وصل طلبك. سنقيس حجم العمل عندك ونعود إليك بنطاق مكتوب وخطوة تالية واضحة.',
        err: 'تعذّر الإرسال الآن. جرّب مرة أخرى أو راسلنا على hello@nx.sa',
        req: 'أكمل الاسم والجوال والبريد الإلكتروني.', svc: 'NX Agent-Ready — طلب تقييم جاهزية' }
    : { sending: 'Sending…', ok: 'Request received. We will measure your scope of work and reply with a written scope and a clear next step.',
        err: 'Sending failed just now. Please retry or email hello@nx.sa',
        req: 'Please complete name, mobile and email.', svc: 'NX Agent-Ready — readiness assessment request' };
  const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const checked = name => [...form.querySelectorAll(`input[name="${name}"]:checked`)].map(x => x.value);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = val('fname'), phone = val('fphone'), email = val('femail');
    if (!name || !phone || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { note.textContent = T.req; return; }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true; note.textContent = T.sending;
    const lines = [T.svc,
      'company_type: ' + val('ftype'), 'catalogue_size: ' + val('fcatalog'),
      'current_systems: ' + checked('systems').join(', '),
      'monthly_volume: ' + val('fvolume'), 'agent_task: ' + val('ftask'),
      'verification_needs: ' + checked('verify').join(', ')];
    const details = val('fnotes');
    if (details) lines.push('details: ' + details);
    let ok = false;
    try {
      const api = window.NXLead;
      if (api && api.toPartners) {
        const payload = api.enrich ? api.enrich({ name, email, phone, company: val('fcompany'), details: lines.join('\n') })
                                   : { name, email, phone, company: val('fcompany'), details: lines.join('\n') };
        const r = await api.toPartners(Object.assign({}, payload, {
          service: 'agent-ready', note: lines.join('\n'),
          meta: { form: 'agent-ready', company_type: val('ftype'), catalogue_size: val('fcatalog'),
                  monthly_volume: val('fvolume'), agent_task: val('ftask') },
        }));
        ok = !r || r.ok !== false;
      }
    } catch (err) { ok = false; }
    note.textContent = ok ? T.ok : T.err;
    if (ok) form.reset(); else btn.disabled = false;
  });
}

})();
