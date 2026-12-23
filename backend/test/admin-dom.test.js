'use strict';
/* DOM simulation for the admin panel (owner 6.127): boots admin.js against a
 * minimal DOM + mocked /api/hub (no database, no live sends) and exercises
 * the overview, command palette, stacked toasts, sortable/filterable tables,
 * donut charts, spam release, money-guard messaging, awaiting_payment and
 * the closed-marketer withdrawal. Run directly: node test/admin-dom.test.js
 * (it exits explicitly because toast timers would otherwise hold the loop). */
'use strict';
const fs = require('fs'); const vm = require('vm'); const assert = require('node:assert/strict');
class Node { constructor(){ this.parentNode=null; } }
class TextNode extends Node { constructor(t){ super(); this.nodeType=3; this.textContent=String(t); } }
function matchSimple(el, sel){
  if(!(el instanceof Element)) return false;
  sel=sel.trim();
  const not=sel.match(/:not\(([^)]+)\)/); if(not){ if(matchSimple(el,not[1])) return false; sel=sel.replace(not[0],''); }
  const parts=sel.match(/(^[a-zA-Z][\w-]*)|(\.[\w-]+)|(#[\w-]+)|(\[[^\]]+\])/g)||[];
  if(parts.join('')!==sel) return false;
  for(const p of parts){
    if(p[0]==='.') { if(!el.classList.contains(p.slice(1))) return false; }
    else if(p[0]==='#') { if(el.id!==p.slice(1)) return false; }
    else if(p[0]==='['){ const m=p.slice(1,-1).match(/^([\w-]+)(?:="([^"]*)")?$/); if(!m) return false;
      if(!el.hasAttribute(m[1])) return false; if(m[2]!=null && el.getAttribute(m[1])!==m[2]) return false; }
    else if(el.tagName!==p.toUpperCase()) return false;
  }
  return true;
}
function matchSel(el, sel){
  return sel.split(',').some(one=>{
    const seq=one.trim().split(/\s+/); let cur=el;
    if(!matchSimple(el,seq[seq.length-1])) return false;
    for(let i=seq.length-2;i>=0;i--){ let found=null;
      for(let n=cur;n;n=n.parentNode){ if(matchSimple(n,seq[i])){ found=n; break; } }
      if(!found) return false; cur=found.parentNode; }
    return true;
  });
}
class Element extends Node {
  constructor(tag){ super(); this.tagName=String(tag).toUpperCase(); this.nodeType=1;
    this.childNodes=[]; this.attributes={}; this.dataset={}; this.style={}; this._listeners={};
    this._classes=new Set(); this.value=''; this.checked=false; this.disabled=false; this.hidden=false; this.open=false;
    this.scrollTop=0; this.scrollLeft=0; this.scrollWidth=0; this.clientWidth=0; this.scrollHeight=0;
    const self=this;
    this.classList={ add:(...c)=>{c.forEach(x=>x&&self._classes.add(x));}, remove:(...c)=>{c.forEach(x=>self._classes.delete(x));},
      toggle:(c,f)=>{ const on=f==null?!self._classes.has(c):!!f; on?self._classes.add(c):self._classes.delete(c); return on; },
      contains:(c)=>self._classes.has(c) };
  }
  get className(){ return [...this._classes].join(' '); }
  set className(v){ this._classes=new Set(String(v||'').split(/\s+/).filter(Boolean)); }
  get id(){ return this.attributes.id||''; } set id(v){ this.attributes.id=String(v); }
  get children(){ return this.childNodes.filter(n=>n instanceof Element); }
  get firstChild(){ return this.childNodes[0]||null; }
  get textContent(){ return this.childNodes.map(n=>n.textContent).join(''); }
  set textContent(v){ this.childNodes=[]; if(v!==''&&v!=null){ const t=new TextNode(v); t.parentNode=this; this.childNodes.push(t);} }
  setAttribute(k,v){ this.attributes[k]=String(v);
    if(k==='class') this.className=v;
    if(k==='hidden') this.hidden=true;
    if(k==='open') this.open=true;
    if(k.startsWith('data-')){ const key=k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()); this.dataset[key]=String(v); }
    if(k==='value') this.value=String(v);
  }
  getAttribute(k){ return k in this.attributes?this.attributes[k]:null; }
  hasAttribute(k){ return k in this.attributes; }
  removeAttribute(k){ delete this.attributes[k]; if(k==='hidden')this.hidden=false; if(k==='open')this.open=false; }
  appendChild(n){ if(n.parentNode) n.parentNode.childNodes=n.parentNode.childNodes.filter(x=>x!==n);
    n.parentNode=this; this.childNodes.push(n); return n; }
  insertBefore(n,ref){ if(n.parentNode) n.parentNode.childNodes=n.parentNode.childNodes.filter(x=>x!==n);
    n.parentNode=this; const i=ref?this.childNodes.indexOf(ref):-1;
    if(i<0) this.childNodes.push(n); else this.childNodes.splice(i,0,n); return n; }
  append(...ns){ for(const n of ns.flat(Infinity)){ if(n==null||n===false) continue;
    this.appendChild(n instanceof Node?n:new TextNode(n)); } }
  replaceChildren(...ns){ this.childNodes=[]; this.append(...ns); }
  replaceWith(n){ if(this.parentNode){ const i=this.parentNode.childNodes.indexOf(this); if(n.parentNode)n.parentNode.childNodes=n.parentNode.childNodes.filter(x=>x!==n); n.parentNode=this.parentNode; this.parentNode.childNodes[i]=n; this.parentNode=null; } }
  removeChild(n){ this.childNodes=this.childNodes.filter(x=>x!==n); n.parentNode=null; return n; }
  remove(){ if(this.parentNode){ this.parentNode.childNodes=this.parentNode.childNodes.filter(x=>x!==this); this.parentNode=null; } }
  contains(n){ for(let x=n;x;x=x.parentNode) if(x===this) return true; return false; }
  closest(sel){ for(let x=this;x;x=x.parentNode) if(matchSel(x,sel)) return x; return null; }
  querySelectorAll(sel){ const out=[]; const walk=(n)=>{ for(const c of n.childNodes||[]){ if(c instanceof Element){ if(matchSel(c,sel)) out.push(c); walk(c);} } };
    walk(this); return out; }
  querySelector(sel){ return this.querySelectorAll(sel)[0]||null; }
  addEventListener(t,fn){ (this._listeners[t]=this._listeners[t]||[]).push(fn); }
  removeEventListener(){}
  dispatch(t,ev={}){ ev.type=t; ev.target=ev.target||this; ev.preventDefault=ev.preventDefault||(()=>{ev.defaultPrevented=true;});
    ev.stopPropagation=ev.stopPropagation||(()=>{ev._stop=true;});
    let n=this; while(n){ for(const fn of [...(n._listeners&&n._listeners[t]||[])]) fn(ev); if(ev._stop) break; n=n.parentNode; }
    if(!ev._stop && document._listeners[t]) for(const fn of [...document._listeners[t]]) fn(ev);
    return ev; }
  click(){ this.dispatch('click',{}); }
  focus(){ document.activeElement=this; }
  select(){}
  scrollIntoView(){}
  getBoundingClientRect(){ return {top:0,bottom:100,left:0,right:100,width:100,height:100}; }
  showModal(){ this.open=true; this.setAttribute('open',''); }
  close(){ this.open=false; this.removeAttribute('open'); this.dispatch('close',{}); }
}
const document={ _listeners:{}, title:'', activeElement:null,
  createElement:(t)=>new Element(t), createElementNS:(ns,t)=>new Element(t), createTextNode:(t)=>new TextNode(t),
  addEventListener(t,fn){ (this._listeners[t]=this._listeners[t]||[]).push(fn); },
  dispatch(t,ev={}){ ev.type=t; ev.target=ev.target||this; ev.preventDefault=ev.preventDefault||(()=>{ev.defaultPrevented=true;});
    ev.stopPropagation=ev.stopPropagation||(()=>{}); for(const fn of [...(this._listeners[t]||[])]) fn(ev); return ev; },
  getElementById(id){ return this.documentElement.querySelectorAll('#'+id)[0]||null; },
  querySelector(sel){ return this.documentElement.querySelector(sel); },
  querySelectorAll(sel){ return this.documentElement.querySelectorAll(sel); },
  contains(n){ return this.documentElement.contains(n); },
};
document.documentElement=new Element('html'); document.body=new Element('body');
document.documentElement.appendChild(document.body);
const app=new Element('div'); app.id='app'; document.body.appendChild(app);
document.activeElement=document.body;

const PERMS=['content.read','content.write','content.manage','content.approve','site.read','site.write','site.publish','landing.read','landing.write','landing.publish','hub.manage','media.write','leads.read','leads.write','customers.read','customers.write','forms.read','forms.write','tracking.read','tracking.write','campaigns.read','campaigns.write','analytics.read','affiliates.read','affiliates.manage','referrals.read','referrals.manage','payments.read','payments.record','payments.confirm','commissions.read','commissions.approve','commissions.pay','commissions.manage','audit.read','settings.manage','notifications.manage','users.manage','knowledge.read','knowledge.write','knowledge.approve','pricing.read','pricing.write','pricing.publish','integrations.manage','verify.read','verify.run','verify.people','verify.manage','verify.watch','compliance.read','compliance.write','tenders.read','tenders.write','tenders.manage'];
const calls=[];
let spamReleased=false;
const decided={guide:false,marketer:false,withdrawal:false,referral:false};
const series=Array.from({length:14},(_,i)=>({day:`2026-12-${String(i+1).padStart(2,'0')}`,visits:10+i,leads:i%5}));
async function fetchMock(url,opts={}){
  const method=opts.method||'GET'; calls.push({method,url,body:opts.body?JSON.parse(opts.body):undefined});
  const path=url.replace('/api/hub','');
  const ok=(j)=>({ok:true,status:200,json:async()=>({ok:true,...j})});
  const err=(status,j)=>({ok:false,status,json:async()=>({ok:false,...j})});
  if(path==='/auth/me') return ok({user:{name:'Waleed Al Harbi',email:'w@example.com',roles:['super_admin'],permissions:PERMS},site_url:'https://nx.sa',mcp_url:''});
  if(path==='/overview') return ok({traffic:{visits:300,prev:250,visitors:200,landing:120,campaign:40},
    leads:{month:30,prev:20,new:3,unassigned:1,qualified:5,converted:2},
    finance:{month:[{collected:'5000',gross:'5500',currency:'SAR',n:4}],payments:{pending:1},pending_amount:'900',
      commissions:{under_review:2,pending:1},commission_amounts:{payable:'700',approved:'300',under_review:'200',pending:'100',paid:'1000'}},
    affiliates:{active:9,pending:1,suspended:1,referrals:{open:4,successful:6}},
    pages:[{status:'published',n:12},{status:'draft',n:3},{status:'archived',n:1}],knowledge_pending:0,series,
    compliance:{total:3,by_category:{records:1,subscriptions:1,obligations:1},expired:0,urgent:1,soon:0,ok:2,no_date:0,health:'urgent',
      next_expiry:{id:1,title:'نطاق nx.sa',category:'subscriptions',expiry_date:'2027-01-12',days_remaining:20,urgency:'urgent'},
      urgent_items:[{id:1,title:'نطاق nx.sa',category:'subscriptions',expiry_date:'2027-01-12',days_remaining:20,urgency:'urgent'}]},
    recent_leads:[{id:5,ref_code:'NX-L-5',name:'سارة العمري',company:'شركة سارة',interest:'منصة',source:'form',status:'new',created_at:'2026-12-20T08:00:00Z'}],recent_pages:[{id:9,slug:'technology-partner',internal_name:'شريكك التقني',status:'published',lang:'ar',page_type:'offer',visibility:'public',featured:true,featured_rank:1,updated_at:'2026-12-20T09:00:00Z'}],recent_activity:[
      {id:2,at:new Date(Date.now()-3600e3).toISOString(),actor_label:'Fares (w@example.com)',channel:'mcp',action:'landing_page.publish',entity_type:'landing_page',entity_id:'9'},
      {id:1,at:new Date(Date.now()-2*864e5).toISOString(),actor_label:'w@example.com',channel:'admin',action:'lead.update',entity_type:'lead',entity_id:'3'}]});
  if(path.startsWith('/media?')) return ok({items:[{id:1,kind:'image',url:'https://example.com/a.png',alt_ar:'صورة تجريبية',width:1200,height:800,bytes:204800,created_at:'2026-12-20T08:00:00Z',usages:[{type:'landing',label:'شريكك التقني',ref:'/landing/technology-partner/'}]}]});
  if(path.startsWith('/content/next')) return err(500,{error:'nope'});
  if(path==='/requests/attention') return ok({new:0,unread_replies:0});
  if(path==='/tenders/attention') return ok({unread:2});
  if(path==='/tenders/read-all') return ok({marked:2,unread:0});
  if(path==='/tenders/7/read') return ok({item:{id:7,read_at:'2026-12-24T08:00:00Z',unread:false},unread:1});
  if(path==='/tenders/executor') return ok({executor:{enabled:true,cadence:'daily',interval_hours:24,effective_interval_hours:24,last_run_at:null,last_found:null,last_added:null,last_summary:'',last_by:null,last_sources_checked:[],next_due_at:null,due_now:true,overdue:false,pending_request:null}});
  if(path==='/tenders/source-links') return ok({source_links:(opts.body?JSON.parse(opts.body):{}).source_links||[],source_links_is_default:false});
  if(path==='/tenders/executor/request') return ok({executor:{enabled:true,cadence:'custom',interval_hours:6,due_now:true,pending_request:{requested_at:'2026-12-24T09:00:00Z',requested_by:'w@example.com',note:''}}});
  if(path==='/tenders/executor/request/cancel') return ok({cancelled:true,executor:{due_now:false,pending_request:null}});
  if(path.startsWith('/notifications')) return ok({unread:0});
  if(path.startsWith('/requests/stats')) return ok({total:5,new:1,stale:0,working:2,done:1,open:3,from_landing:3,known:1,by_form:[{name:'ابدأ مشروعك',n:5}],unread_replies:0,followups_due:0,notify:{mail_configured:true,rule_active:true,recipients:['w@example.com']}});
  if(path.startsWith('/requests?')) return ok({total:spamReleased?0:1,forms:[],items:spamReleased?[]:[{id:11,ref_code:'NX-R-11',status:'spam',created_at:'2026-12-19T10:00:00Z',type:'طلب مشروع',message:'مرحبًا',customer:{name:'عميل حقيقي',company:'شركة',email:'c@example.com',phone:'0555'},source:{kind:'landing',label:'صفحة هبوط',title:'عرض'},lead:null,assigned_email:null,replies_in:0}]});
  if(path==='/requests/NX-R-11/release-spam'){ spamReleased=true; return ok({id:11,status:'new'}); }
  if(path.startsWith('/customers?')) return ok({counts:{active:3},items:[
    {id:1,name:'سارة',company_name:'أ',status:'active',email:'s@x.com',phone:'1',open_opportunities:1,opportunities:2,requests:3,affiliate_name:null,created_at:'2026-12-01T00:00:00Z'},
    {id:2,name:'أحمد',company_name:'ب',status:'active',email:'a@x.com',phone:'2',open_opportunities:0,opportunities:1,requests:1,affiliate_name:'مسوق',created_at:'2026-12-03T00:00:00Z'},
    {id:3,name:'محمد',company_name:'ج',status:'inactive',email:'m@x.com',phone:'3',open_opportunities:2,opportunities:4,requests:5,affiliate_name:null,created_at:'2026-12-02T00:00:00Z'}]});
  if(path==='/content/guides') return ok({items:decided.guide?[]:[{key:'blog-run',title:'تعليمات كتابة المقالات',version:3,draft:{body:'نص مقترح',sha256:'abc123',note:'تشديد الأسلوب',by:'Fares',at:'2026-12-20T08:00:00Z'}}]});
  if(path==='/content/guides/blog-run/decide'){ decided.guide=true; return ok({items:[]}); }
  if(path.startsWith('/affiliates?status=pending_approval')) return ok({items:decided.marketer?[]:[{id:21,display_name:'مسوق جديد',email:'n@x.com',status:'pending_approval',created_at:'2026-12-19T09:00:00Z'}],counts:{}});
  if(path.startsWith('/affiliates?status=pending_verification')) return ok({items:[],counts:{}});
  if(path==='/affiliates/21/status'){ decided.marketer=true; return ok({id:21,status:'active'}); }
  if(path.startsWith('/withdrawals?status=pending')) return ok({items:decided.withdrawal?[]:[{id:31,ref:'WD-31',affiliate_id:7,affiliate_name:'مسوق مغلق',amount:'250.00',currency:'SAR',commissions_count:2,created_at:'2026-12-19T10:00:00Z'}]});
  if(path==='/withdrawals/31/approve'){ decided.withdrawal=true; return ok({id:31,status:'approved'}); }
  if(path.startsWith('/referrals?status=under_review')) return ok({items:decided.referral?[]:[{id:6,affiliate_id:7,affiliate_name:'مسوق مغلق',lead_id:10,lead_ref:'NX-L-10',interest:'منصة',page_slug:'offer',status:'under_review',status_reason:null,created_at:'2026-12-19T11:00:00Z'}]});
  if(path==='/referrals/6/review'){ decided.referral=true; return ok({id:6,status:'qualified'}); }
  if(path.startsWith('/audit')) return ok({items:[
    {id:2,at:'2026-12-20T09:00:00Z',actor_label:'Fares (w@example.com)',channel:'mcp',action:'landing_page.publish',entity_type:'landing_page',entity_id:'9',before:{status:'draft'},after:{status:'published'},meta:{}},
    {id:1,at:'2026-12-20T08:00:00Z',actor_label:'w@example.com',channel:'admin',action:'lead.update',entity_type:'lead',entity_id:'3',before:null,after:{status:'qualified'},meta:{}}]});
  if(path.startsWith('/emails/audience')) return ok({count:3,sample:[{name:'سارة',email:'s@x.com'}],opted_out:1});
  if(path==='/emails') return ok({id:44});
  if(path.startsWith('/referrals')) return ok({items:[{id:5,affiliate_id:7,affiliate_name:'مسوق مغلق',lead_id:9,lead_ref:'NX-L-9',interest:'منصة',page_slug:'offer',status:'awaiting_payment',status_reason:null,created_at:'2026-12-18T00:00:00Z'}]});
  if(path==='/affiliates/7') return ok({id:7,display_name:'مسوق مغلق',email:'m@x.com',phone:'055',account_type:'individual',company_name:null,country:'SA',code:'M7',codes:[{code:'M7',status:'active'}],channels:[],website:null,social_profiles:[],experience:null,terms_version:'2',terms_accepted_at:'2026-12-01T00:00:00Z',status:'closed',status_reason:'إغلاق',stats:{clicks:10,unique_visitors:8,active_attributions:0,interested_leads:2,successful_referrals:1,conversion_rate:10},touch_outcomes:{},pages:[],referrals:[],history:[{at:'2026-12-10T00:00:00Z',from_status:'active',to_status:'closed',reason:'',actor_label:'admin'}]});
  if(path==='/affiliates/7/finance') return ok({balances:[{currency:'SAR',pending:'0',approved:'0',payable:'450.00',paid:'100',reversed:'0'}]});
  if(path.startsWith('/commissions?')) return ok({items:[]});
  if(path==='/affiliates/7/withdrawals') return ok({id:99,ref:'WD-99',status:'pending',amount:'450.00',currency:'SAR'});
  if(path==='/verify/overview') return ok({monid_key:{set:true,last4:'1234'},catalog:{checked_at:'2026-12-22T10:00:00Z'},
    config:{allocations:{tiktok:35,youtube:25,instagram:20,reddit:10,linkedin:10},borrowing:true},alerts:[],
    buckets:{social_day:{used:12,limit:200,remaining:188},social_hour:{used:3,limit:50,remaining:47},sft_day:{used:15,limit:300,remaining:285}},
    platforms:{tiktok:{label:'TikTok',ar:'تيك توك',used_today:12,allocation:70,remaining_allocation:58,pct_of_allocation:17,last_run:null},
      youtube:{label:'YouTube',ar:'يوتيوب',used_today:0,allocation:50,remaining_allocation:50,pct_of_allocation:0,last_run:null}},
    recent_results:[{id:9,ref:'VE-TEST',platform:'tiktok',title:'فيديو رائج',summary:'وصف',source_url:'https://example.com/v',fetched_at:'2026-12-22T10:00:00Z',
      normalized:{item_count:20,cover:'https://img.example/c.jpg',metrics:{views:1200000,likes:84500,comments:3200},
        items:[{title:'فيديو رائج',image:'https://img.example/c.jpg',author:'NX',handle:'nx',metrics:{views:1200000,likes:84500,comments:3200}}]}}],
    recent_runs:[{id:1,provider:'sft',endpoint:'/free/tiktok/search',platform:'tiktok',operation:'TikTok Search',status:'committed',quota_units:1,actor_label:'Waleed',created_at:'2026-12-22T10:00:00Z'}],
    investigations:[{id:1,ref:'VI-TEST',title:'ادعاء',status:'completed',created_at:'2026-12-22T10:00:00Z',verdict:{confidence_pct:72,unverified:'حدود الثقة',supporting:[{platform:'tiktok'}]}}],
    watchlists:[]});
  if(path==='/verify/catalog') return ok({total:2,items:[
    {provider:'sft',endpoint:'/free/tiktok/search',display_name:'TikTok Search',platform:'tiktok',enabled:true,instructions_ar:'بحث',limits_text:'50/hour'},
    {provider:'tinyfish',endpoint:'/free/search',display_name:'Web Search',platform:'web',enabled:true,instructions_ar:'ويب',limits_text:'30/min'}]});
  if(path==='/compliance') return ok({total:2,items:[{id:2,category:'subscriptions',item_type:'أدوات ذكاء اصطناعي',title:'اشتراك مساعد برمجة',issuer:'مزود حر',plan:'Team — مقعدان',reference_number:'',issue_date:null,expiry_date:'2027-02-01',reminder_days:14,amount:'99',currency:'SAR',billing_cycle:'monthly',status:'active',responsible:'',url:'',document_url:'',notes:'',auto_renew:true,days_remaining:40,urgency:'soon'},{id:1,category:'records',item_type:'سجل تجاري',title:'السجل التجاري',issuer:'وزارة التجارة',reference_number:'CR-1',issue_date:'2026-01-01',expiry_date:'2027-01-12',reminder_days:45,amount:null,currency:'SAR',billing_cycle:'',status:'active',responsible:'',url:'',document_url:'',notes:'',auto_renew:false,days_remaining:20,urgency:'urgent'}],
    summary:{total:2,by_category:{records:1,subscriptions:1,obligations:0},expired:0,urgent:1,soon:1,ok:0,no_date:0,health:'urgent',next_expiry:{id:1,title:'السجل التجاري',category:'records',expiry_date:'2027-01-12',days_remaining:20,urgency:'urgent'},urgent_items:[{id:1,title:'السجل التجاري',category:'records',expiry_date:'2027-01-12',days_remaining:20,urgency:'urgent'}]}});
  if(path==='/tenders') return ok({total:2,summary:{total:2,unread:2,today:1,week:2,month:2,newest:{id:8,title:'شراء مباشر لخدمة سحابية',entity:'جمعية أهلية',source:'تنافُس',tender_type:'direct_purchase',fit_score:60,status:'new',read_at:null,unread:true,created_at:'2026-12-24T08:00:00Z'}},sources:['اعتماد','تنافُس'],regions:['الرياض','جدة'],entities:['جهة حكومية','جمعية أهلية'],counts:{new:2},closing_soon:1,items:[{id:8,title:'شراء مباشر لخدمة سحابية',entity:'جمعية أهلية',source:'تنافُس',external_ref:'N-1',source_url:'https://tanafos.sa/x',tender_type:'direct_purchase',activity:'تقنية المعلومات',region:'جدة',description:'فرصة غير ربحية',scope:'',requirements:[],documents:[],eligibility:'',published_at:null,questions_deadline:null,submission_deadline:'2026-12-27T08:00:00Z',opening_at:null,document_price:null,estimated_value:null,currency:'SAR',fit_score:60,score_reasons:[],risks:[],next_step:'',status:'new',read_at:null,unread:true,days_to_deadline:3,deadline_urgency:'urgent',created_at:'2026-12-24T08:00:00Z',updated_at:'2026-12-20T08:00:00Z'},{id:7,title:'تطوير منصة رقمية',entity:'جهة حكومية',source:'اعتماد',external_ref:'T-100',source_url:'https://example.com/t/100',tender_type:'competition',activity:'تقنية المعلومات',region:'الرياض',description:'وصف الفرصة',scope:'نطاق العمل',requirements:['سجل تجاري ساري'],documents:['كراسة الشروط'],eligibility:'شركات تقنية',published_at:'2026-12-20T08:00:00Z',questions_deadline:null,submission_deadline:'2027-01-05T08:00:00Z',opening_at:null,document_price:'500',estimated_value:'900000',currency:'SAR',fit_score:82,score_reasons:['يطابق نشاط NX'],risks:['موعد ضيق'],next_step:'شراء الوثائق',status:'new',read_at:null,unread:true,days_to_deadline:13,deadline_urgency:'soon',created_at:'2026-12-20T08:00:00Z',updated_at:'2026-12-20T08:00:00Z'}]});
  if(path==='/tenders/7') return ok({item:{id:7,title:'تطوير منصة رقمية',entity:'جهة حكومية',source:'اعتماد',external_ref:'T-100',source_url:'https://example.com/t/100',tender_type:'competition',activity:'تقنية المعلومات',region:'الرياض',description:'وصف الفرصة',scope:'نطاق العمل',requirements:['سجل تجاري ساري'],documents:['كراسة الشروط'],eligibility:'شركات تقنية',published_at:'2026-12-20T08:00:00Z',questions_deadline:null,submission_deadline:'2027-01-05T08:00:00Z',opening_at:null,document_price:'500',estimated_value:'900000',currency:'SAR',fit_score:82,score_reasons:['يطابق نشاط NX'],risks:['موعد ضيق'],next_step:'شراء الوثائق',status:'new',read_at:null,unread:true,days_to_deadline:13,deadline_urgency:'soon',created_at:'2026-12-20T08:00:00Z',updated_at:'2026-12-20T08:00:00Z'},
    notes:[{id:3,tender_id:7,body:'ملاحظة المالك',author:'w@example.com',created_at:'2026-12-21T08:00:00Z'}]});
  if(path==='/tenders/settings') return ok({settings:{is_default:true,instructions:'ابحث في اعتماد وتنافُس (tanafos.sa) عن تقنية المعلومات والاتصالات والشراء المباشر دون تكرار',include_keywords:['منصة رقمية'],exclude_keywords:[],activities:[],regions:[],sources:['منصة اعتماد','منصة تنافُس tanafos.sa (منافسات القطاع غير الربحي)'],min_estimated_value:null,max_estimated_value:null,min_days_to_deadline:7,scoring_guidance:'',exclusions:'',required_output_fields:[],updated_at:'2026-12-21T08:00:00Z',updated_by:'w@example.com',source_links_is_default:true,source_links:[{name:'منصة اعتماد',url:'https://tenders.etimad.sa',enabled:true,note:'منافسات الجهات الحكومية'},{name:'منصة تنافُس',url:'https://tanafos.sa',enabled:true,note:'منافسات القطاع غير الربحي'},{name:'منصة فرصة',url:'https://forsah.sa',enabled:false,note:''}],executor:{enabled:true,cadence:'custom',interval_hours:6,effective_interval_hours:6,last_run_at:'2026-12-24T05:00:00Z',last_found:11,last_added:4,last_summary:'أربع فرص جديدة',last_by:'agent',last_sources_checked:['منصة اعتماد','منصة تنافُس'],next_due_at:'2026-12-24T11:00:00Z',due_now:true,overdue:true,pending_request:null,updated_at:'2026-12-23T08:00:00Z',updated_by:'w@example.com'}}});
  return err(404,{error:'not mocked '+path});
}
const listeners={};
const location={hash:'#/',origin:'https://nx.sa',replace(h){this.hash=h;}};
const ctx={console,setTimeout,clearTimeout,setInterval,clearInterval,document,location,Node,Element,
  history:{state:null,replaceState(s){this.state=s;}},navigator:{clipboard:{writeText:async()=>{}}},
  sessionStorage:{getItem:()=>null,setItem:()=>{}},
  localStorage:{_m:{'nx-admin-last-visit:w@example.com':String(Date.now()-864e5)},getItem(k){return this._m[k]??null;},setItem(k,v){this._m[k]=String(v);},removeItem(k){delete this._m[k];}},
  MutationObserver:class{observe(){}disconnect(){}},requestAnimationFrame:(cb)=>cb(),
  fetch:fetchMock,confirm:()=>true,prompt:()=>'سبب',URL,URLSearchParams,Blob:class{},Intl,Date,Math,JSON,
  addEventListener(t,fn){(listeners[t]=listeners[t]||[]).push(fn);},
  dispatch(t,ev={}){ev.preventDefault=ev.preventDefault||(()=>{});for(const fn of listeners[t]||[])fn(ev);},
  innerHeight:900,scrollY:0,scrollTo(){},open(){},matchMedia:()=>({matches:false})};
ctx.window=ctx; ctx.globalThis=ctx;
vm.createContext(ctx);
let src=fs.readFileSync(require('path').join(__dirname,'../src/admin/public/admin.js'),'utf8');
src=src.replace(/\n  route\(\);\n\}\)\(\);/, '\n  window.__nx={toast,sortableTable,donutChart,openPalette,closePalette,errBox,act,arNorm,emptyState,filterChips,toolCallCard};\n  route();\n})();');
assert.ok(src.includes('__nx'));
vm.runInContext(src,ctx);
const tick=async(n=6)=>{for(let i=0;i<n;i++)await new Promise(r=>setTimeout(r,0));};
const findText=(txt)=>document.querySelectorAll('button').find(b=>b.textContent.includes(txt))
  ||document.querySelectorAll('a').find(b=>b.textContent.includes(txt));
(async()=>{
  await tick(10);
  // boot regression + overview preserved + donuts additive
  assert.ok(app.textContent.includes('نظرة عامة')||app.textContent.includes('صباح الخير')||app.textContent.includes('مساء الخير'),'overview booted');
  assert.ok(app.textContent.includes('الزيارات اليومية'),'existing overview chart kept');
  assert.ok(app.textContent.includes('توزيع صفحات الهبوط حسب الحالة'),'pages donut');
  assert.ok(app.textContent.includes('توزيع مبالغ العمولات'),'commission donut');
  const segs=document.querySelectorAll('.nx-donut-seg'); assert.ok(segs.length>=6,'donut segments '+segs.length);
  assert.ok(document.querySelector('.tb-cmdk'),'palette topbar button');
  // bold redesign (6.129): overview carries the stage; hero chip names it
  assert.ok(document.querySelector('.main.nx-bold.nx-sec-overview'),'bold overview stage');
  assert.ok(document.querySelector('.nx-hero .nx-hero-chip'),'bold hero chip');
  assert.ok(document.querySelector('.layout.nx-bold-layout'),'bold layout shell');
  // bold recent cards (6.131): rich rows, not plain tables
  const recent=document.querySelectorAll('.nx-recent'); assert.equal(recent.length,2,'two recent cards');
  assert.ok(recent[0].textContent.includes('آخر العملاء المحتملين')&&recent[0].textContent.includes('سارة العمري'),'recent leads card');
  assert.ok(recent[1].textContent.includes('آخر الصفحات')&&recent[1].textContent.includes('شريكك التقني')&&recent[1].textContent.includes('مميزة'),'recent pages card');
  assert.ok(document.querySelector('.nx-recent-leads .nx-recent-r').getAttribute('href')==='#/leads/5','lead row links to record');
  assert.ok(document.querySelector('.nx-recent-pages .nx-recent-r').getAttribute('href')==='#/pages/9','page row links to record');
  console.log('boot+overview+donuts ok, segments',segs.length);

  // change summary since last visit (6.128): seeded yesterday, 1 recent
  // assistant activity + pending counts from the overview payload
  const change=document.querySelector('.nx-change'); assert.ok(change,'change summary banner');
  assert.ok(change.textContent.includes('منذ آخر زيارة'),'change summary title');
  assert.ok(change.textContent.includes('إجراء مساعد'),'assistant count in summary: '+change.textContent);
  change.querySelector('.nx-change-x').click();
  assert.ok(!document.querySelector('.nx-change'),'change summary dismissible');
  console.log('change summary ok');

  // Decision Inbox (6.128): four groups, quick actions on existing endpoints
  const inbox=document.querySelector('.nx-inbox'); assert.ok(inbox,'decision inbox section');
  for(const t of ['صندوق القرارات','مقترحات التعليمات','مسوقون بانتظار القرار','طلبات سحب بانتظار المراجعة','إحالات قيد المراجعة','تعليمات كتابة المقالات','مسوق جديد','WD-31','R-00006'])
    assert.ok(inbox.textContent.includes(t),'inbox shows '+t);
  assert.ok(document.querySelectorAll('.nx-filter-chips .nx-chip').length>=5,'inbox filter chips');
  const inboxBtn=(txt)=>document.querySelector('.nx-inbox').querySelectorAll('button').find(b=>b.textContent.trim()===txt);
  inboxBtn('اعتماد ونشر').click(); await tick(10);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/content/guides/blog-run/decide')&&c.body.accept===true&&c.body.expected_sha256==='abc123'),'guide decide with sha');
  inboxBtn('موافقة وتفعيل').click(); await tick(10);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/affiliates/21/status')&&c.body.status==='active'),'marketer approve');
  inboxBtn('اعتماد').click(); await tick(10);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/withdrawals/31/approve')),'withdrawal approve');
  inboxBtn('مراجعة').click(); await tick(3);
  const rdlg=document.querySelectorAll('dialog').find(d=>d.open); assert.ok(rdlg,'referral review dialog from inbox');
  rdlg.querySelector('textarea').value='تم التحقق من العميل'; rdlg.querySelector('select').value='qualified';
  rdlg.querySelector('form').dispatch('submit',{}); await tick(14);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/referrals/6/review')&&c.body.status==='qualified'&&c.body.reason==='تم التحقق من العميل'),'referral review');
  assert.ok(document.querySelector('.nx-inbox').textContent.includes('لا قرارات تنتظر'),'inbox empty state after decisions');
  assert.ok(document.querySelector('.nx-inbox .nx-empty'),'emptyState rendered');
  console.log('decision inbox ok');

  // palette: Ctrl+K, Arabic-normalized search, keyboard nav, Enter to spam list
  document.dispatch('keydown',{key:'k',ctrlKey:true});
  const pal=document.querySelector('.nx-cmdk-backdrop'); assert.ok(pal&&!pal.hidden,'palette open');
  const input=document.querySelector('.nx-cmdk-in');
  input.value='مزعجه'; input.dispatch('input',{});
  let rows=document.querySelectorAll('.nx-cmdk-r');
  assert.ok(rows.some(r=>r.textContent.includes('طلبات مزعجة')),'palette finds spam action: '+rows.map(r=>r.textContent).join('|'));
  input.dispatch('keydown',{key:'ArrowDown'}); input.dispatch('keydown',{key:'ArrowUp'});
  input.dispatch('keydown',{key:'Enter'});
  assert.equal(location.hash,'#/requests?status=spam');
  assert.ok(pal.hidden,'palette closed after pick');
  ctx.dispatch('hashchange',{}); await tick(10);
  const rel=findText('ليس مزعجًا — تحرير'); assert.ok(rel,'spam release button');
  rel.click(); await tick(3);
  const dlg=document.querySelector('dialog'); assert.ok(dlg&&dlg.open,'release confirm dialog');
  const form=dlg.querySelector('form'); form.dispatch('submit',{}); await tick(10);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/requests/NX-R-11/release-spam')),'release-spam called');
  assert.ok(document.querySelector('.nx-toasts').textContent.includes('حُرّر الطلب'),'spam toast');
  console.log('palette+spam ok');

  // toasts stack cap + dismiss
  for(let i=0;i<6;i++) ctx.__nx.toast('تنبيه '+i);
  let toasts=document.querySelectorAll('.nx-toast'); assert.equal(toasts.length,4,'toast cap 4');
  toasts[0].querySelector('.nx-toast-x').click(); await new Promise(r=>setTimeout(r,220));
  assert.equal(document.querySelectorAll('.nx-toast').length,3,'toast dismiss');
  console.log('toasts ok');

  // money-guard messaging
  const slot=document.createElement('div'); document.body.appendChild(slot);
  const e=new Error('this lead carries money (2 invoice(s))'); e.code='money_attached'; e.status=409;
  await ctx.__nx.act(async()=>{throw e;},null,slot);
  assert.ok(slot.textContent.includes('توجد أموال مرتبطة'),'arabic guard in slot');
  assert.ok(slot.textContent.includes('this lead carries money'),'server detail kept');
  assert.ok(document.querySelector('.nx-toasts').textContent.includes('توجد أموال مرتبطة'),'guard toast augments slot');
  console.log('money guard ok');

  // customers sortable/filterable, server list preserved
  location.hash='#/customers'; ctx.dispatch('hashchange',{}); await tick(10);
  let names=()=>document.querySelectorAll('tbody tr').filter(r=>!r.hidden).map(r=>r.children[0].children[0].textContent.trim());
  assert.deepEqual(names(),['سارة','أحمد','محمد'],'original order');
  const nameBtn=document.querySelectorAll('.nx-sort-btn').find(b=>b.textContent.includes('الاسم')||b.textContent.includes('العميل'));
  nameBtn.click(); const asc=names(); nameBtn.click(); const desc=names(); nameBtn.click();
  assert.deepEqual(names(),['سارة','أحمد','محمد'],'third click restores');
  assert.notDeepEqual(asc,desc,'asc != desc');
  const q=document.querySelector('.nx-tbl-q'); assert.ok(q,'filter input');
  q.value='احمد'; q.dispatch('input',{}); assert.deepEqual(names(),['أحمد'],'arabic-normalized filter');
  q.value='لا يوجد'; q.dispatch('input',{});
  assert.ok(document.querySelector('.nx-no-match')&&!document.querySelector('.nx-no-match').hidden,'no-match row');
  console.log('sort/filter ok',asc,desc);

  // referrals awaiting_payment
  location.hash='#/referrals'; ctx.dispatch('hashchange',{}); await tick(10);
  assert.ok(app.textContent.includes('بانتظار الدفع'),'awaiting label');
  assert.ok(app.textContent.includes('صدرت فاتورة'),'awaiting explanation');
  assert.ok(document.querySelectorAll('a').some(a=>a.getAttribute('href')==='#/referrals?status=awaiting_payment'),'awaiting chip');
  console.log('referrals ok');

  // closed marketer admin withdrawal
  location.hash='#/affiliates/7'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('تسوية رصيد مسوق مغلق'),'settlement card: '+app.textContent.slice(0,400));
  const wb=findText('إنشاء طلب سحب نيابة عنه'); assert.ok(wb,'create withdrawal button');
  wb.click(); await tick(3);
  const dlg2=document.querySelectorAll('dialog').find(d=>d.open); assert.ok(dlg2,'withdrawal dialog');
  const reason=dlg2.querySelector('textarea'); reason.value='تسوية نهائية بعد الإغلاق';
  dlg2.querySelector('form').dispatch('submit',{}); await tick(12);
  const wd=calls.find(c=>c.method==='POST'&&c.url.includes('/affiliates/7/withdrawals'));
  assert.ok(wd,'withdrawal POST'); assert.equal(wd.body.reason,'تسوية نهائية بعد الإغلاق'); assert.equal(wd.body.currency,'SAR');
  console.log('closed withdrawal ok',JSON.stringify(wd.body));
  // audit tool-call cards + channel filter chips + empty state (6.128)
  location.hash='#/audit'; ctx.dispatch('hashchange',{}); await tick(10);
  let tools=document.querySelectorAll('.nx-tool'); assert.equal(tools.length,2,'tool cards for audit rows');
  assert.ok(tools[0].textContent.includes('Fares'),'tool card actor');
  assert.ok(tools[0].textContent.includes('landing_page.publish'),'tool card raw action in details');
  assert.ok(tools[0].classList.contains('is-assistant'),'assistant card marked');
  document.querySelectorAll('.nx-chip').find(b=>b.textContent.includes('إجراءات المساعدين')).click(); await tick(3);
  tools=document.querySelectorAll('.nx-tool'); assert.equal(tools.length,1,'channel filter keeps mcp only');
  document.querySelectorAll('.nx-chip').find(b=>b.textContent.includes('النظام')).click(); await tick(3);
  assert.ok(document.querySelector('.nx-empty'),'audit empty state');
  console.log('audit tool cards ok');

  // email draft review (6.128): compose -> review/edit -> preview -> send
  location.hash='#/emails/new'; ctx.dispatch('hashchange',{}); await tick(10);
  const subj=document.querySelectorAll('input').find(i=>i.getAttribute('placeholder')==='عنوان الرسالة');
  const bodyEl=document.querySelectorAll('textarea').find(t=>(t.getAttribute('placeholder')||'').includes('اكتب رسالتك'));
  subj.value='عرض خاص'; subj.dispatch('input',{}); bodyEl.value='مرحباً {{name}}'; bodyEl.dispatch('input',{});
  await new Promise(r=>setTimeout(r,450)); // audience count debounce
  findText('مراجعة وإرسال').click(); await tick(3);
  const edlg=document.querySelectorAll('dialog').find(d=>d.open); assert.ok(edlg,'draft review dialog');
  assert.ok(edlg.textContent.includes('مراجعة المسودة قبل الإرسال'),'draft review title');
  assert.ok(edlg.textContent.includes('3 مستلم'),'draft recipient summary: '+edlg.textContent.slice(0,200));
  assert.ok(edlg.querySelector('.nx-draft-frame'),'draft preview panel');
  const dBody=edlg.querySelectorAll('textarea')[0]; dBody.value='نص معدّل في المراجعة'; dBody.dispatch('input',{});
  assert.equal(bodyEl.value,'نص معدّل في المراجعة','draft edits sync back to compose');
  edlg.querySelector('form').dispatch('submit',{}); await tick(10);
  const sent=calls.find(c=>c.method==='POST'&&c.url.endsWith('/emails'));
  assert.ok(sent,'existing send API called'); assert.equal(sent.body.body,'نص معدّل في المراجعة'); assert.equal(sent.body.subject,'عرض خاص');
  assert.equal(location.hash,'#/emails/campaigns/44','navigates to campaign after send');
  console.log('email draft review ok');
  // bold media library (6.131)
  location.hash='#/media'; ctx.dispatch('hashchange',{}); await tick(10);
  assert.ok(document.querySelector('.main.nx-bold.nx-sec-media'),'bold media stage');
  assert.ok(document.querySelector('.nx-hero .nx-hero-chip').textContent.includes('مكتبة الوسائط'),'media hero chip');
  assert.ok(app.textContent.includes('صورة تجريبية')&&app.textContent.includes('صفحة هبوط: شريكك التقني'),'media card + usage tag');
  console.log('bold media ok');
  // Social Intelligence Center visual redesign (6.164): cards, charts, console
  location.hash='#/verification-center'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('تحقق ورصد عبر المنصات، ونتائج بصرية بالأدلة'),'si hero');
  assert.ok(app.textContent.includes('كيف تتحقق؟')||app.textContent.includes('اختر واكتب'),'si how-to steps');
  assert.ok(app.textContent.includes('وحدة العمليات'),'si operations console');
  assert.ok(document.querySelectorAll('.si-tool').length>=2,'si tool picker');
  assert.ok(document.querySelector('.si-result'),'si visual result card');
  assert.ok(app.textContent.includes('1.2M')&&app.textContent.includes('مشاهدة'),'si metric chips');
  assert.ok(document.querySelector('.si-chart'),'si engagement chart');
  assert.ok(document.querySelector('.si-gauge'),'si confidence gauge');
  assert.ok(app.textContent.includes('سجل العمليات والتدقيق'),'si audit timeline');
  console.log('social intel visual ok');
  // company: compliance & tenders (6.170) — overview banner + pages + detail
  location.hash='#/'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(document.querySelector('.co-banner.is-alert'),'compliance alert banner on overview');
  assert.ok(app.textContent.includes('شارفت على الانتهاء')&&app.textContent.includes('نطاق nx.sa'),'banner names the urgent item');
  location.hash='#/compliance'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('الامتثال والتشغيل')&&app.textContent.includes('السجلات والتراخيص')&&app.textContent.includes('العقود والالتزامات'),'compliance tabs');
  assert.ok(document.querySelector('.co-card'),'compliance countdown card');
  assert.ok(document.querySelector('.co-stage'),'compliance hero stage');
  assert.ok(app.textContent.includes('السجل التجاري'),'compliance record rendered');
  location.hash='#/compliance?tab=subscriptions'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('اشتراك مساعد برمجة')&&app.textContent.includes('Team — مقعدان'),'free subscription with plan rendered');
  assert.ok(app.textContent.includes('إضافة اشتراك سريعة')&&app.textContent.includes('أدوات ذكاء اصطناعي'),'free subscription templates');
  location.hash='#/tenders'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('فرص المناقصات')&&app.textContent.includes('تطوير منصة رقمية'),'tender card');
  assert.ok(document.querySelector('.co-score'),'tender fit score');
  assert.ok(document.querySelector('.co-stage')&&app.textContent.includes('شراء مباشر لخدمة سحابية'),'tender stage + direct purchase card');
  for(const l of ['نوع الفرصة','المدينة / المنطقة','الجهة','المصدر / المنصة','موعد الإغلاق','درجة الملاءمة','المقروء'])
    assert.ok(app.textContent.includes(l),'tender filter '+l);
  // 6.173: latest banner (today/week/month + newest title/entity), unread
  // cards, sidebar badge like orders, mark-all button
  assert.ok(document.querySelector('.co-tbanner.has-unread'),'latest opportunities banner');
  for(const l of ['أحدث الفرص','اليوم','هذا الأسبوع','هذا الشهر','جمعية أهلية','غير مقروءة','تعليم الكل كمقروء'])
    assert.ok(app.textContent.includes(l),'tender banner '+l);
  assert.ok(document.querySelectorAll('a.co-tender.is-unread').length===2,'unread tender cards distinguished');
  const navBadge=document.querySelector('[data-nav="#/tenders"] .snav-count');
  assert.ok(navBadge&&navBadge.textContent.includes('2'),'sidebar unread badge beside tenders');
  location.hash='#/tenders/7'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('نطاق العمل')&&app.textContent.includes('المتطلبات')&&app.textContent.includes('الجدول الزمني'),'tender detail sections');
  assert.ok(app.textContent.includes('ملاحظة المالك')&&app.textContent.includes('حذف الفرصة'),'tender notes + delete');
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/tenders/7/read')),'opening details marks read');
  assert.ok(app.textContent.includes('مقروءة'),'detail shows read state after opening');
  location.hash='#/tenders?tab=settings'; ctx.dispatch('hashchange',{}); await tick(12);
  assert.ok(app.textContent.includes('تعليمات بحث الفرص')&&app.textContent.includes('get_tender_search_instructions'),'tender settings tab');
  assert.ok(app.textContent.includes('تعليمات افتراضية جاهزة')&&app.textContent.includes('تنافُس'),'default instructions note with Tanafos');
  assert.ok(document.querySelector('.co-executor'),'executor pass card in settings');
  for(const l of ['إعدادات المنفذ ومروره','وتيرة التحديث','يومي','أسبوعي','مخصص','كل كم ساعة؟','آخر مرور','نتيجة آخر مرور','المرور القادم','مستحق الآن','حفظ إعدادات المنفذ'])
    assert.ok(app.textContent.includes(l),'executor card '+l);
  // 6.174: source links card (defaults, cumulative copy, toggle/add/delete)
  // + executor pass request button and last-pass sources
  assert.ok(document.querySelector('.co-sources'),'source links card in settings');
  for(const l of ['مصادر البحث — روابط المواقع','منصة اعتماد','منصة فرصة','افتراضي','معطّل','إضافة مصدر',
    'تراكمية لا بديلة','كل مصدر مفعّل','مصادر آخر مرور','اطلب مرور المنفذ الآن','لا توقظ المساعد لحظياً'])
    assert.ok(app.textContent.includes(l),'sources/request '+l);
  assert.ok(document.querySelectorAll('.co-src').length===3,'three source rows');
  const tg=document.querySelector('.co-src .form-check-input');
  tg.checked=false; tg.dispatch('change',{}); await tick(10);
  let put=calls.filter(c=>c.method==='PUT'&&c.url.includes('/tenders/source-links')).pop();
  assert.ok(put&&put.body.source_links[0].enabled===false,'toggle saves explicit list');
  findText('إضافة مصدر').click(); await tick(5);
  const dlgSrc=document.querySelector('dialog');
  assert.ok(dlgSrc&&dlgSrc.textContent.includes('إضافة مصدر بحث'),'add source dialog');
  const urlIn=dlgSrc.querySelectorAll('input').find(i=>i.getAttribute('type')==='url');
  urlIn.value='https://chamber.example.sa/tenders';
  dlgSrc.querySelector('form').dispatch('submit',{}); await tick(10);
  put=calls.filter(c=>c.method==='PUT'&&c.url.includes('/tenders/source-links')).pop();
  assert.ok(put&&put.body.source_links.length===4
    &&put.body.source_links[3].url.includes('chamber.example.sa'),'add source saves new link');
  const delBtn=document.querySelectorAll('button').find(b=>b.getAttribute('aria-label')==='حذف المصدر');
  delBtn.click(); await tick(5);
  const delDlg=document.querySelectorAll('dialog').pop();
  assert.ok(delDlg&&delDlg.textContent.includes('حذف مصدر البحث'),'delete source confirm');
  delDlg.querySelector('form').dispatch('submit',{}); await tick(10);
  put=calls.filter(c=>c.method==='PUT'&&c.url.includes('/tenders/source-links')).pop();
  assert.ok(put&&put.body.source_links.length===2,'delete source saves shorter explicit list');
  findText('اطلب مرور المنفذ الآن').click(); await tick(10);
  assert.ok(calls.some(c=>c.method==='POST'&&c.url.includes('/tenders/executor/request')),'pass request posted');
  console.log('company compliance+tenders ok');
  console.log('ALL DOM SIM OK'); process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
