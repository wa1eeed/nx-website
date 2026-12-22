'use strict';
/* Social Intelligence Center core (owner 6.163).
   One service for admin UI, MCP (/mcp and /mcp/verify) and REST.
   Free-only: every Monid run sends maxCost=0; catalog price must be $0.
   Quota: reserve in a transaction (advisory lock) -> external call ->
   commit on real result, release on failure/empty/429. Cache and
   idempotency never consume quota. */
const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { pool, tx } = require('../../db/pool');
const { HttpError } = require('../../lib/http');
const { requirePerm, can } = require('../../core/actor');
const secrets = require('../../core/secrets');
const { audit } = require('../../core/audit');
const { CATALOG, PLATFORMS } = require('./catalog');

const DEFAULTS = {
  allocations: { tiktok:35, youtube:25, instagram:20, reddit:10, linkedin:10 },
  urgent_reserve_pct: 5, borrowing: true,
  limits: { social_hour:50, social_day:200, sft_day:300, linkedin_each_day:30,
    people_each_day:30, people_min:3, web_search_min:30, web_search_hour:500,
    web_fetch_urls_min:150, web_fetch_urls_day:1000, defi_min:30, defi_day:500 },
  cache_ttl_hours: { search:6, profile:24, posts:6, comments:6, transcript:168, web:6, defi:1, people:24, other:6 },
  agent_daily_caps: {}, retention_days: 365,
};
const SOCIAL = ['tiktok','youtube','instagram','reddit','linkedin'];
const ref = (p) => p + crypto.randomBytes(5).toString('hex').toUpperCase();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const stable = (v) => Array.isArray(v) ? v.map(stable) : v && typeof v==='object'
  ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])) : v;
const isEmpty = (v) => v==null || v==='' || (Array.isArray(v)&&!v.length) ||
  (typeof v==='object' && !Object.keys(v).length) ||
  (typeof v==='object' && ['results','items','videos','posts','comments','data'].some(k=>Array.isArray(v[k])&&!v[k].length) &&
   !Object.values(v).some(x=>Array.isArray(x)&&x.length));
let fetchImpl = (...a)=>fetch(...a);
const _setFetchForTest = (f)=>{ fetchImpl=f; };

async function ensureCatalog(db=pool){
  for(const c of CATALOG) await db.query(
   `INSERT INTO verify_catalog(provider,endpoint,display_name,description,platform,grp,limits_text,price_usd,instructions_ar)
    VALUES($1,$2,$3,$4,$5,$6,$7,0,$8) ON CONFLICT(provider,endpoint) DO UPDATE SET
    display_name=EXCLUDED.display_name,platform=EXCLUDED.platform,grp=EXCLUDED.grp,
    limits_text=EXCLUDED.limits_text,instructions_ar=EXCLUDED.instructions_ar`,
   [c.provider,c.endpoint,c.name,c.ar,c.platform,c.grp,c.limits,c.ar]);
}
async function settings(db=pool){
  const {rows}=await db.query('SELECT * FROM verify_settings WHERE id=1');
  const r=rows[0]||{config:{}};
  const cfg={...DEFAULTS,...(r.config||{}),
    allocations:{...DEFAULTS.allocations,...((r.config||{}).allocations||{})},
    limits:{...DEFAULTS.limits,...((r.config||{}).limits||{})},
    cache_ttl_hours:{...DEFAULTS.cache_ttl_hours,...((r.config||{}).cache_ttl_hours||{})}};
  return {row:r,cfg,keySet:!!r.monid_key_sealed,keyLast4:secrets.describe(r.monid_key_sealed).last4};
}
const dayStart=()=>{const d=new Date();d.setUTCHours(0,0,0,0);return d;};
const hourStart=()=>{const d=new Date();d.setUTCMinutes(0,0,0);return d;};
const minStart=()=>{const d=new Date();d.setUTCSeconds(0,0);return d;};
async function used(db, where, since){
  const {rows}=await db.query(`SELECT COALESCE(SUM(quota_units),0)::int n FROM verify_runs
    WHERE status IN ('reserved','committed') AND created_at>=$1 ${where}`,[since]);
  return rows[0].n;
}
async function quota(db=pool){
  const {cfg,row,keySet,keyLast4}=await settings(db);
  const [sd,sh,sft,webH,webM,fetchD,fetchM,defiD,defiM]=await Promise.all([
    used(db,`AND grp='social'`,dayStart()),used(db,`AND grp='social'`,hourStart()),
    used(db,`AND provider='sft'`,dayStart()),used(db,`AND endpoint='/free/search' AND provider='tinyfish'`,hourStart()),
    used(db,`AND endpoint='/free/search' AND provider='tinyfish'`,minStart()),
    used(db,`AND endpoint='/free/fetch'`,dayStart()),used(db,`AND endpoint='/free/fetch'`,minStart()),
    used(db,`AND grp='defi'`,dayStart()),used(db,`AND grp='defi'`,minStart())]);
  const platforms={};
  for(const p of Object.keys(PLATFORMS)){
    const u=await used(db,`AND platform='${p}'`,dayStart());
    const alloc=SOCIAL.includes(p)?Math.floor(cfg.limits.social_day*(cfg.allocations[p]||0)/100):null;
    platforms[p]={label:PLATFORMS[p].label,ar:PLATFORMS[p].ar,used_today:u,allocation:alloc,
      remaining_allocation:alloc==null?null:Math.max(0,alloc-u),
      pct_of_allocation:alloc?Math.round(u/alloc*100):null,
      last_run:(await db.query('SELECT created_at,status FROM verify_runs WHERE platform=$1 ORDER BY id DESC LIMIT 1',[p])).rows[0]||null};
  }
  const reset=new Date(dayStart().getTime()+864e5);
  return {config:cfg,monid_key:{set:keySet,last4:keyLast4},
    catalog:{checked_at:row.catalog_checked_at,status:row.catalog_status,free_endpoints:CATALOG.length},
    provider_blocked_until:row.provider_blocked_until,provider_block_reason:row.provider_block_reason,
    reset_at_utc:reset.toISOString(),reset_at_riyadh:new Date(reset.getTime()+3*3600e3).toISOString().replace('Z','+03:00'),
    buckets:{
      social_day:{used:sd,limit:cfg.limits.social_day,remaining:Math.max(0,cfg.limits.social_day-sd)},
      social_hour:{used:sh,limit:cfg.limits.social_hour,remaining:Math.max(0,cfg.limits.social_hour-sh)},
      sft_day:{used:sft,limit:cfg.limits.sft_day,remaining:Math.max(0,cfg.limits.sft_day-sft)},
      web_search_hour:{used:webH,limit:cfg.limits.web_search_hour,remaining:Math.max(0,cfg.limits.web_search_hour-webH)},
      web_search_min:{used:webM,limit:cfg.limits.web_search_min,remaining:Math.max(0,cfg.limits.web_search_min-webM)},
      web_fetch_day:{used:fetchD,limit:cfg.limits.web_fetch_urls_day,remaining:Math.max(0,cfg.limits.web_fetch_urls_day-fetchD)},
      defi_day:{used:defiD,limit:cfg.limits.defi_day,remaining:Math.max(0,cfg.limits.defi_day-defiD)},
      defi_min:{used:defiM,limit:cfg.limits.defi_min,remaining:Math.max(0,cfg.limits.defi_min-defiM)}},
    platforms,
    alerts:[...(sd/cfg.limits.social_day>=.8?['حصة التواصل اليومية تجاوزت 80%']:[]),
      ...(sh/cfg.limits.social_hour>=.8?['حصة التواصل لهذه الساعة تجاوزت 80%']:[]),
      ...(!keySet?['مفتاح Monid غير مضبوط بعد: أدخله المالك من صفحة المركز']:[])]};
}
async function overview(actor){requirePerm(actor,'verify.read');await ensureCatalog();
  const q=await quota();
  const [results,runs,inv,watch]=await Promise.all([
    pool.query('SELECT id,ref,platform,grp,endpoint,provider,title,summary,source_url,normalized,payload,fetched_at FROM verify_results ORDER BY id DESC LIMIT 50'),
    pool.query(`SELECT id,ref,provider,endpoint,platform,grp,operation,status,quota_units,borrowed_from,actor_label,channel,error_code,created_at,completed_at,result_id FROM verify_runs ORDER BY id DESC LIMIT 30`),
    pool.query('SELECT * FROM verify_investigations ORDER BY id DESC LIMIT 20'),
    pool.query('SELECT * FROM verify_watchlists ORDER BY id DESC LIMIT 20')]);
  return {ok:true,...q,recent_results:results.rows.map(renormalizeRow),recent_runs:runs.rows,investigations:inv.rows,watchlists:watch.rows,
    mcp_url:'/mcp/verify',rest_url:'/api/hub/verify'};}
async function catalog(actor){requirePerm(actor,'verify.read');await ensureCatalog();
  const {rows}=await pool.query('SELECT provider,endpoint,display_name,description,platform,grp,limits_text,price_usd::float price_usd,enabled,permanent,instructions_ar,input_schema,checked_at FROM verify_catalog ORDER BY grp,platform,endpoint');
  return {ok:true,total:rows.length,items:rows};}
async function saveSettings(actor,body={}){
  requirePerm(actor,'verify.manage');
  const {cfg}=await settings(); const next={...cfg};
  if(body.allocations){const a={...cfg.allocations,...body.allocations};
    for(const k of SOCIAL){a[k]=Number(a[k]);if(!Number.isFinite(a[k])||a[k]<0||a[k]>100)throw new HttpError(400,`نسبة ${k} غير صالحة`,'bad_allocation');}
    const sum=SOCIAL.reduce((s,k)=>s+a[k],0); if(Math.round(sum)!==100)throw new HttpError(400,`مجموع النسب يجب أن يكون 100% (الحالي ${sum}%)`,'bad_allocation');
    next.allocations=a;}
  if(body.limits)next.limits={...cfg.limits,...Object.fromEntries(Object.entries(body.limits).map(([k,v])=>[k,Math.max(0,Number(v)||0)]))};
  if(body.cache_ttl_hours)next.cache_ttl_hours={...cfg.cache_ttl_hours,...body.cache_ttl_hours};
  if(body.agent_daily_caps)next.agent_daily_caps=body.agent_daily_caps;
  for(const k of ['urgent_reserve_pct','retention_days'])if(body[k]!=null)next[k]=Math.max(0,Number(body[k])||0);
  if(body.borrowing!=null)next.borrowing=!!body.borrowing;
  await tx(async db=>{await db.query('UPDATE verify_settings SET config=$1,updated_at=now(),updated_by=$2 WHERE id=1',[next,actor.label]);
    await audit(db,actor,'verify.settings',{entityType:'verify',entityId:1,after:{allocations:next.allocations,borrowing:next.borrowing}});});
  return overview(actor);}
async function saveKey(actor,body={}){
  requirePerm(actor,'verify.manage');
  if(!actor.roles.includes('super_admin'))throw new HttpError(403,'مفتاح Monid يدخله مالك النظام فقط','forbidden');
  const key=String(body.key||'').trim();
  await tx(async db=>{await db.query('UPDATE verify_settings SET monid_key_sealed=$1,updated_at=now(),updated_by=$2 WHERE id=1',
    [key?secrets.seal(key):null,actor.label]);
    await audit(db,actor,key?'verify.key_set':'verify.key_cleared',{entityType:'verify',entityId:1});});
  return {ok:true,monid_key:{set:!!key,last4:key?key.slice(-4):null}};}
async function syncCatalog(actor){
  requirePerm(actor,'verify.manage'); await ensureCatalog();
  let items=[],cursor=null;
  try{do{const u='https://api.monid.ai/public/v1/endpoints?tags=free&limit=100'+(cursor?`&cursor=${encodeURIComponent(cursor)}`:'');
    const r=await fetchImpl(u,{signal:AbortSignal.timeout(15000)}); if(!r.ok)throw new Error('registry '+r.status);
    const j=await r.json(); items.push(...(j.items||[])); cursor=j.cursor||null;}while(cursor);
  }catch(e){await pool.query(`UPDATE verify_settings SET catalog_checked_at=now(),catalog_status=$1 WHERE id=1`,['error: '+e.message]);
    throw new HttpError(502,'تعذر فحص كتالوج Monid الحي: '+e.message,'catalog_unavailable');}
  const live=new Map(items.map(x=>[x.provider+' '+x.endpoint,x]));
  await tx(async db=>{
    for(const c of CATALOG){const x=live.get(c.provider+' '+c.endpoint);
      const price=x&&x.price&&x.price.amount?Number(x.price.amount.value):null;
      await db.query(`UPDATE verify_catalog SET price_usd=$3,enabled=$4,limits_text=COALESCE($5,limits_text),checked_at=now()
        WHERE provider=$1 AND endpoint=$2`,[c.provider,c.endpoint,price==null?0:price,!!x&&price===0,x&&x.offer?x.offer.limits:null]);}
    // register any new free endpoint (disabled until classified by owner code review)
    for(const x of items){const price=Number(x.price&&x.price.amount&&x.price.amount.value);
      if(price!==0)continue;
      await db.query(`INSERT INTO verify_catalog(provider,endpoint,display_name,description,platform,grp,limits_text,price_usd,enabled,permanent,instructions_ar)
        VALUES($1,$2,$3,$4,'web','web',$5,0,false,true,'أداة مجانية جديدة بانتظار تصنيفها قبل التفعيل.')
        ON CONFLICT(provider,endpoint) DO NOTHING`,
        [x.provider,x.endpoint,x.displayName||x.endpoint,x.displayDescription||'',x.offer?x.offer.limits:'']);}
    await db.query(`UPDATE verify_settings SET catalog_checked_at=now(),catalog_status='ok' WHERE id=1`);
    await audit(db,actor,'verify.catalog_sync',{entityType:'verify',entityId:1,meta:{free:items.length}});});
  return {ok:true,free_endpoints:items.length,checked_at:new Date().toISOString(),
    providers:Object.fromEntries([...new Set(items.map(x=>x.provider))].map(p=>[p,items.filter(x=>x.provider===p).length]))};}
function findTool(provider,endpoint){
  const c=CATALOG.find(x=>x.provider===provider&&x.endpoint===endpoint);
  if(!c)throw new HttpError(400,'أداة غير مسجلة في الكتالوج المجاني','unknown_tool'); return c;}
function ttlHours(cfg,c,input){
  const t=cfg.cache_ttl_hours;
  if(c.grp==='defi')return t.defi; if(c.grp==='people')return t.people;
  if(/search/.test(c.endpoint))return t.search; if(/profile|channel$|user|enrich/.test(c.endpoint))return t.profile;
  if(/transcript/.test(c.endpoint))return t.transcript; if(/comments/.test(c.endpoint))return t.comments;
  if(/posts|videos|reels/.test(c.endpoint))return t.posts; if(c.grp==='web')return t.web; return t.other;}
async function assertPublicUrls(input){
  const urls=[]; const walk=v=>{if(typeof v==='string'&&/^https?:\/\//i.test(v))urls.push(v);
    else if(Array.isArray(v))v.forEach(walk); else if(v&&typeof v==='object')Object.values(v).forEach(walk);};
  walk(input);
  for(const s of urls){let u;try{u=new URL(s);}catch{throw new HttpError(400,'رابط غير صالح','bad_url');}
    const host=u.hostname.toLowerCase();
    if(host==='localhost'||host.endsWith('.local')||host.endsWith('.internal'))throw new HttpError(400,'روابط داخلية ممنوعة','ssrf');
    const ips=net.isIP(host)?[host]:(await dns.lookup(host,{all:true}).catch(()=>[])).map(x=>x.address);
    for(const ip of ips){if(/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc|fd|fe80)/i.test(ip))
      throw new HttpError(400,'روابط داخلية ممنوعة','ssrf');}}
  return urls;}
async function reserve(actor,c,input,opts){
  const units=c.endpoint==='/free/fetch'?Math.max(1,Math.min(10,(input.urls||input.url?[].concat(input.urls||input.url):[]).length||1)):1;
  const cacheKey=sha(c.provider+c.endpoint+JSON.stringify(stable(input)));
  return tx(async db=>{
    await db.query(`SELECT pg_advisory_xact_lock(hashtext('verify-quota'))`);
    if(opts.idempotency_key){const old=(await db.query('SELECT * FROM verify_runs WHERE idempotency_key=$1',[opts.idempotency_key])).rows[0];
      if(old)return {duplicate:old};}
    if(!opts.force_refresh){const hit=(await db.query(
      `SELECT r.*,res.ref result_ref FROM verify_runs r LEFT JOIN verify_results res ON res.id=r.result_id
       WHERE r.cache_key=$1 AND r.status='committed' AND r.expires_at>now() ORDER BY r.id DESC LIMIT 1`,[cacheKey])).rows[0];
      if(hit)return {cached:hit};}
    const {cfg,row}=await settings(db);
    if(row.provider_blocked_until&&new Date(row.provider_blocked_until)>new Date())
      throw new HttpError(429,'المزود مقيد حتى '+row.provider_blocked_until,'provider_blocked');
    const cap=cfg.agent_daily_caps&&cfg.agent_daily_caps[actor.label];
    if(cap!=null){const u=await used(db,`AND actor_label=${db.escapeLiteral?db.escapeLiteral(actor.label):"'"+String(actor.label).replace(/'/g,"''")+"'"}`,dayStart());
      if(u+units>Number(cap))throw new HttpError(429,'بلغ هذا الوكيل حصته اليومية','agent_cap');}
    const checks=[];
    if(c.grp==='social'){checks.push(['social_hour',`AND grp='social'`,hourStart(),cfg.limits.social_hour],
      ['social_day',`AND grp='social'`,dayStart(),cfg.limits.social_day]);}
    if(c.provider==='sft')checks.push(['sft_day',`AND provider='sft'`,dayStart(),cfg.limits.sft_day]);
    if(c.endpoint.startsWith('/free/linkedin/'))checks.push(['linkedin_tool',`AND endpoint='${c.endpoint}'`,dayStart(),cfg.limits.linkedin_each_day]);
    if(c.grp==='people'){checks.push(['people_tool',`AND endpoint='${c.endpoint}'`,dayStart(),cfg.limits.people_each_day],
      ['people_min',`AND endpoint='${c.endpoint}'`,minStart(),cfg.limits.people_min]);}
    if(c.endpoint==='/free/search'&&c.provider==='tinyfish'){checks.push(['web_min',`AND provider='tinyfish' AND endpoint='/free/search'`,minStart(),cfg.limits.web_search_min],
      ['web_hour',`AND provider='tinyfish' AND endpoint='/free/search'`,hourStart(),cfg.limits.web_search_hour]);}
    if(c.endpoint==='/free/fetch'){checks.push(['fetch_min',`AND endpoint='/free/fetch'`,minStart(),cfg.limits.web_fetch_urls_min],
      ['fetch_day',`AND endpoint='/free/fetch'`,dayStart(),cfg.limits.web_fetch_urls_day]);}
    if(c.grp==='defi'){checks.push(['defi_min',`AND grp='defi'`,minStart(),cfg.limits.defi_min],
      ['defi_day',`AND grp='defi'`,dayStart(),cfg.limits.defi_day]);}
    for(const [name,where,since,limit] of checks){const u=await used(db,where,since);
      if(u+units>limit)throw new HttpError(429,`بلغ حد ${name} (${limit})، يتجدد 03:00 فجرًا بتوقيت الرياض للحد اليومي`,'quota_exhausted');}
    let borrowed=null;
    if(SOCIAL.includes(c.platform)){
      const alloc=Math.floor(cfg.limits.social_day*(cfg.allocations[c.platform]||0)/100);
      const reserveUnits=Math.floor(cfg.limits.social_day*cfg.urgent_reserve_pct/100);
      const mine=await used(db,`AND platform='${c.platform}'`,dayStart());
      const socialUsed=await used(db,`AND grp='social'`,dayStart());
      const effective=opts.urgent&&actor.roles.includes('super_admin')?alloc+reserveUnits:alloc;
      if(mine+units>effective){
        if(!cfg.borrowing)throw new HttpError(429,`نفدت حصة ${c.platform} المخصصة (${alloc}) والاقتراض موقوف`,'allocation_exhausted');
        if(socialUsed+units>cfg.limits.social_day-reserveUnits&&!(opts.urgent&&actor.roles.includes('super_admin')))
          throw new HttpError(429,'المتبقي هو الاحتياطي العاجل للمالك فقط','urgent_reserve');
        const donor=SOCIAL.find(p=>p!==c.platform);
        borrowed='surplus:'+donor;
      }}
    const {rows}=await db.query(`INSERT INTO verify_runs(ref,idempotency_key,cache_key,provider,endpoint,platform,grp,operation,input,status,quota_units,borrowed_from,urgent,actor_type,actor_id,actor_label,channel,investigation_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'reserved',$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [ref('VR-'),opts.idempotency_key||null,cacheKey,c.provider,c.endpoint,c.platform,c.grp,opts.operation||c.name,
       input,units,borrowed,!!opts.urgent,actor.type,actor.id,actor.label,actor.channel,opts.investigation_id||null]);
    return {run:rows[0],cfg,cacheKey,units};});}
async function monidRun(key,c,input,idem){
  const base=(process.env.MONID_API_BASE||'https://api.monid.ai').replace(/\/$/,'');
  let r=await fetchImpl(base+'/v1/run',{method:'POST',
    headers:{authorization:'Bearer '+key,'content-type':'application/json','idempotency-key':idem||crypto.randomUUID()},
    body:JSON.stringify({provider:c.provider,endpoint:c.endpoint,maxCost:0,input}),
    signal:AbortSignal.timeout(30000)});
  let j=await r.json().catch(()=>({}));
  for(let i=0;r.status===202&&j.runId&&i<10;i++){await new Promise(s=>setTimeout(s,2000));
    r=await fetchImpl(base+'/v1/runs/'+encodeURIComponent(j.runId),
      {headers:{authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)});
    j=await r.json().catch(()=>({})); if(['COMPLETED','FAILED','BLOCKED'].includes(j.status))break;}
  return {http:r.status,body:j,retryAfter:r.headers&&r.headers.get?r.headers.get('retry-after'):null};}
/* Visual normalization (owner 6.164): results are cards, not text rows.
   Extract per-item media (cover/avatar), author, link, time and metrics
   from whatever shape the free provider returned, keep the raw payload
   untouched in verify_results.payload for audit. */
const numVal=(v)=>{ if(typeof v==='number'&&Number.isFinite(v))return v;
  if(typeof v==='string'){const m=v.trim().replace(/,/g,'').match(/^(-?[\d.]+)\s*([KMB])?$/i);
    if(m)return Math.round(parseFloat(m[1])*({K:1e3,M:1e6,B:1e9}[(m[2]||'').toUpperCase()]||1));}
  return null; };
const strVal=(o,ks)=>{for(const k of ks){const v=o&&o[k];
  if(typeof v==='string'&&v.trim())return v.trim().slice(0,600);
  if(typeof v==='number')return String(v);}return '';};
const deepStr=(o,paths)=>{for(const path of paths){let v=o;
  for(const k of path.split('.'))v=v&&typeof v==='object'?v[k]:undefined;
  if(typeof v==='string'&&/^https?:\/\//i.test(v))return v;}return '';};
const METRIC_KEYS={views:['views','view_count','viewCount','play_count','playCount','plays'],
  likes:['likes','like_count','likeCount','digg_count','diggCount','upvotes','score','favorite_count'],
  comments:['comments','comment_count','commentCount','num_comments'],
  shares:['shares','share_count','shareCount'],
  followers:['followers','follower_count','followerCount','subscribers','subscriber_count','subscriberCount'],
  following:['following','following_count','followingCount'],
  posts:['posts','post_count','media_count','mediaCount','video_count','videoCount'],
  tvl:['tvl','totalLiquidityUSD','total_liquidity_usd'],price:['price','price_usd','usd']};
function itemMetrics(o){const m={};if(!o||typeof o!=='object')return m;
  for(const [k,aliases] of Object.entries(METRIC_KEYS))
    for(const a of aliases){const v=numVal(o[a])??numVal(o.stats&&o.stats[a])??numVal(o.statistics&&o.statistics[a]);
      if(v!=null){m[k]=v;break;}}
  return m;}
const URL_RE=/^https?:\/\//i;
function findMedia(o,keyRe,depth=0,seen=new Set()){
  if(!o||typeof o!=='object'||depth>6||seen.has(o))return '';
  seen.add(o);
  for(const [k,v] of Object.entries(o)){
    if(typeof v==='string'&&URL_RE.test(v)&&keyRe.test(k))return v;
    if(Array.isArray(v)&&keyRe.test(k))for(const x of v){
      if(typeof x==='string'&&URL_RE.test(x))return x;
      const u=findMedia(x,/^(url|src|href)$/i,depth+1,seen); if(u)return u;}
    if(v&&typeof v==='object'&&keyRe.test(k)){
      const u=findMedia(v,/^(url|src|href|url_list|urls)$/i,depth+1,seen)||findMedia(v,keyRe,depth+1,seen); if(u)return u;}
  }
  for(const v of Object.values(o))if(v&&typeof v==='object'){
    const u=findMedia(v,keyRe,depth+1,seen); if(u)return u;}
  return '';}
function normalizeItem(o){
  if(!o||typeof o!=='object')return null;
  if(o.node&&typeof o.node==='object')o={...o.node,...o};
  const authorObj=o.author||o.channel||o.owner||o.user||o.account||{};
  const avatar=findMedia(o,/avatar|profile_?pic|profile_?image|channel_?image|owner_?image/i)||null;
  let image=findMedia(o,/cover|thumbnail|thumb|poster|preview_?image|display_?url|image_?url|image|photo|picture|media_?url|origin_?cover|dynamic_?cover|og_?image/i)||avatar;
  const video=findMedia(o,/video_?url|play_?url|play_?addr|download_?addr|download_?url|stream_?url|mp4|video_?file/i)||null;
  let url=deepStr(o,['url','link','permalink','share_url','shareUrl','web_url','canonical_url'])
    ||findMedia(o,/permalink|share_?url|web_?url|canonical/i)||null;
  const vid=strVal(o,['video_id','videoId','id']);
  if(!url&&vid&&/^[A-Za-z0-9_-]{11}$/.test(vid)&&(o.channel||o.channelTitle||o.viewCount!=null))url='https://www.youtube.com/watch?v='+vid;
  if(!image&&url){const m=url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
    if(m)image=`https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`;}
  const item={title:strVal(o,['title','name','desc','caption','headline','text','description','bio']),
    text:strVal(o,['text','desc','caption','description','snippet','summary','bio','selftext','body']),
    author:strVal(authorObj,['name','nickname','display_name','displayName','title'])||strVal(o,['author_name','channel_name','channelTitle','owner_name','nickname']),
    handle:(strVal(authorObj,['handle','username','unique_id','uniqueId','screen_name'])||strVal(o,['handle','username','unique_id','uniqueId','author_handle'])).replace(/^@/,'' ),
    image:image||null,video,avatar,url,
    published_at:strVal(o,['published_at','publishedAt','created_at','createdAt','create_time','timestamp','date','upload_date'])||null,
    duration:numVal(o.duration??o.duration_seconds??o.length_seconds??(o.video&&o.video.duration)),
    metrics:itemMetrics(o)};
  return (item.title||item.text||item.image||item.video||item.url||Object.keys(item.metrics).length)?item:null;}
function extractItems(output){
  if(Array.isArray(output))return output;
  if(!output||typeof output!=='object')return [];
  for(const k of ['results','items','videos','posts','reels','comments','data','chains','protocols','stablecoins','accounts','people','profiles','entries','hits','edges','nodes','list'])
    if(Array.isArray(output[k])&&output[k].length)return output[k];
  for(const v of Object.values(output))if(v&&typeof v==='object'){
    const r=extractItems(v); if(r.length&&!(r.length===1&&r[0]===v&&!v.title&&!v.text&&!v.name))return r;}
  return [output];}
function normalize(c,input,output){
  const raw=extractItems(output);
  const items=raw.map(normalizeItem).filter(Boolean).slice(0,50);
  const first=items[0]||{};
  const metrics={};
  for(const it of items)for(const [k,v] of Object.entries(it.metrics))
    metrics[k]=k==='followers'||k==='following'||k==='posts'?Math.max(metrics[k]||0,v):(metrics[k]||0)+v;
  return {title:first.title||c.name,
    summary:first.text||first.title||'',
    source_url:first.url||strVal(input,['url','link'])||null,
    item_count:raw.length,items,metrics,
    cover:(items.find(i=>i.image)||{}).image||null,video:(items.find(i=>i.video)||{}).video||null,
    avatar:(items.find(i=>i.avatar)||{}).avatar||null};}
function renormalizeRow(r){
  try{const out=r.payload&&(r.payload.output!==undefined?r.payload.output:r.payload);
    if(out){const n=normalize({name:r.title,platform:r.platform}, {}, out);
      if(n.items.length)r={...r,normalized:{...n,title:r.normalized?.title||n.title}};}}catch(_){}
  const {payload,...rest}=r; return rest;}
async function runTool(actor,{provider,endpoint,input={},operation,urgent,force_refresh,idempotency_key,investigation_id}={}){
  requirePerm(actor,'verify.run'); await ensureCatalog();
  const c=findTool(provider,endpoint);
  if(c.grp==='people')requirePerm(actor,'verify.people');
  const cat=(await pool.query('SELECT enabled,price_usd::float p FROM verify_catalog WHERE provider=$1 AND endpoint=$2',[provider,endpoint])).rows[0];
  if(!cat||!cat.enabled||cat.p!==0)throw new HttpError(403,'الأداة غير مفعلة أو لم يثبت أنها مجانية $0.00','not_free');
  if(c.endpoint==='/free/fetch')await assertPublicUrls(input);
  const res=await reserve(actor,c,input,{urgent,force_refresh,idempotency_key,investigation_id,operation});
  if(res.cached||res.duplicate){const old=res.cached||res.duplicate;
    const result=old.result_id?(await pool.query('SELECT * FROM verify_results WHERE id=$1',[old.result_id])).rows[0]:null;
    return {ok:true,cached:!!res.cached,duplicate:!!res.duplicate,quota_used:0,run:old,result,
      result_id:result?result.id:null,internal_url:result?`/admin/#/verification-center?result=${result.id}`:null,
      quota:await quota()};}
  const run=res.run;
  const {row}=await settings(); const key=secrets.open(row.monid_key_sealed)||process.env.MONID_API_KEY;
  const release=async(status,code,msg,providerStatus)=>{await pool.query(
    `UPDATE verify_runs SET status=$2,error_code=$3,error_message=$4,provider_status=$5,completed_at=now() WHERE id=$1`,
    [run.id,status,code,String(msg||'').slice(0,500),providerStatus||null]);};
  if(!key){await release('released','key_missing','Monid key not configured');
    throw new HttpError(503,'مفتاح Monid غير مضبوط: يدخله المالك من صفحة المركز عبر الحقل الآمن','key_missing');}
  let out;
  try{out=await monidRun(key,c,input,idempotency_key||run.ref);}
  catch(e){await release('released','provider_error',e.message);
    throw new HttpError(502,'تعذر الوصول إلى Monid، لم يُخصم من العداد','provider_error');}
  const b=out.body||{}; const pStatus=b.providerResponse&&b.providerResponse.httpStatus;
  const cost=b.billing&&b.billing.actualCost&&Number(b.billing.actualCost.value);
  if(cost>0){await release('released','cost_guard','Provider reported non-zero cost',pStatus);
    throw new HttpError(502,'أوقف حارس التكلفة العملية: ظهرت تكلفة غير صفرية','cost_guard');}
  if(out.http===429||pStatus===429){const until=new Date(Date.now()+(Number(out.retryAfter)||3600)*1000);
    await pool.query('UPDATE verify_settings SET provider_blocked_until=$1,provider_block_reason=$2 WHERE id=1',[until,'Monid 429']);
    await release('blocked','rate_limited','Monid rate limit',429);
    throw new HttpError(429,'المزود بلغ الحد، لم يُخصم من العداد، مقيد حتى '+until.toISOString(),'rate_limited');}
  if(out.http>=400||b.status==='FAILED'||b.status==='BLOCKED'||(pStatus&&pStatus>=400)){
    const empty=pStatus===404;
    await release(empty?'empty':'released',empty?'empty':'provider_error',
      (b.providerResponse&&b.providerResponse.error&&b.providerResponse.error.message)||b.message||('HTTP '+out.http),pStatus);
    if(empty)return {ok:true,empty:true,quota_used:0,run_id:run.id,quota:await quota()};
    throw new HttpError(502,'فشلت العملية عند المزود، لم يُخصم من العداد','provider_error');}
  const output=b.output!==undefined?b.output:b;
  if(isEmpty(output)||b.resultCount===0){await release('empty','empty','Empty result',pStatus);
    return {ok:true,empty:true,quota_used:0,run_id:run.id,quota:await quota()};}
  const norm=normalize(c,input,output); const ttl=ttlHours(res.cfg,c,input);
  const result=await tx(async db=>{
    const ins=await db.query(`INSERT INTO verify_results(ref,run_id,provider,endpoint,platform,grp,title,summary,source_url,payload,normalized,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [ref('VE-'),run.id,c.provider,c.endpoint,c.platform,c.grp,norm.title,norm.summary,norm.source_url,
       {output,provider_run_id:b.runId||null},norm,actor.label]);
    await db.query(`UPDATE verify_runs SET status='committed',result_id=$2,provider_run_id=$3,provider_status=$4,
      completed_at=now(),expires_at=now()+($5||' hours')::interval WHERE id=$1`,
      [run.id,ins.rows[0].id,b.runId||null,pStatus||out.http,String(ttl)]);
    await audit(db,actor,'verify.run',{entityType:'verify_result',entityId:ins.rows[0].id,
      meta:{provider:c.provider,endpoint:c.endpoint,platform:c.platform,borrowed_from:run.borrowed_from}});
    return ins.rows[0];});
  return {ok:true,cached:false,quota_used:run.quota_units,borrowed_from:run.borrowed_from,
    run_id:run.id,result_id:result.id,result,internal_url:`/admin/#/verification-center?result=${result.id}`,
    quota:await quota()};}
const inputFor=(kind,x)=>{const q=x.query||x.q||x.topic||x.claim||'';const h=x.handle||x.username||x.account||'';
  const u=x.url||x.link||'';
  return {...(x.input||{}),...(q?{query:q}:{}),...(h?{handle:String(h).replace(/^@/,''),username:String(h).replace(/^@/,''),account:h}:{}),
    ...(u?{url:u}:{}),...(x.limit?{limit:Math.min(20,Number(x.limit)||10)}:{}),
    ...(x.postedWithin?{postedWithin:x.postedWithin}:{}),...(x.sort?{sort:x.sort}:{})};};
function planClaim(x={}){
  const text=String(x.claim||x.query||x.url||''); const steps=[];
  const add=(provider,endpoint,why,input)=>steps.push({provider,endpoint,why,input:input||inputFor('search',x),quota:1});
  if(/tiktok\.com/i.test(text))add('sft','/free/tiktok/video','قراءة محتوى تيك توك',{url:text});
  else if(/youtube\.com|youtu\.be/i.test(text))add('sft','/free/youtube/video','قراءة فيديو يوتيوب',{url:text});
  else if(/instagram\.com/i.test(text))add('sft','/free/instagram/profile','ملف إنستغرام',{handle:text});
  else if(/reddit\.com/i.test(text))add('sft','/free/reddit/post','منشور ريديت',{url:text});
  else if(/linkedin\.com/i.test(text))add('sft','/free/linkedin/enrich','ملف لينكدإن عام',{url:text});
  else {add('sft','/free/tiktok/search','رصد تيك توك');add('sft','/free/youtube/search','رصد يوتيوب');
    add('sft','/free/reddit/search','نقاش ريديت');}
  add('tinyfish','/free/search','تحقق متقاطع من الويب والمصادر الرسمية');
  return {query:text,steps,total_quota:steps.length,
    note:'خطة معلنة قبل التنفيذ: كل خطوة طلب واحد عند نجاح نتيجة فعلية، والكاش والفشل والفارغ بلا خصم.'};}
async function verifyClaim(actor,x={}){
  requirePerm(actor,'verify.run'); const plan=planClaim(x);
  if(x.plan_only)return {ok:true,plan};
  const inv=(await pool.query(`INSERT INTO verify_investigations(ref,title,query,kind,created_by)
    VALUES($1,$2,$3,$4,$5) RETURNING *`,[ref('VI-'),String(x.title||plan.query).slice(0,200),plan.query,x.kind||'claim',actor.label])).rows[0];
  const evidence=[];let usedQuota=0;
  for(const s of plan.steps){try{const r=await runTool(actor,{...s,investigation_id:inv.id,
      idempotency_key:x.idempotency_key?x.idempotency_key+':'+s.endpoint:undefined});
      usedQuota+=r.quota_used||0; if(r.result)evidence.push(r.result);}catch(e){evidence.push({error:e.message,endpoint:s.endpoint});}}
  const ok=evidence.filter(e=>e.id); const platforms=[...new Set(ok.map(e=>e.platform))];
  const confidence=Math.min(90,ok.length*22+(platforms.length>1?18:0));
  const verdict={confidence_pct:confidence,factors:{successful_sources:ok.length,platforms,
      cross_checked:platforms.includes('web')},
    supporting:ok.map(e=>({result_id:e.id,platform:e.platform,title:e.title,source_url:e.source_url})),
    opposing:[],unverified:'بيانات التواصل وحدها ليست إثباتًا قطعيًا لحقيقة خارجية؛ الحكم يعرض الأدلة وحدودها.'};
  await pool.query('UPDATE verify_investigations SET verdict=$2,result_ids=$3,status=$4,updated_at=now() WHERE id=$1',
    [inv.id,verdict,JSON.stringify(ok.map(e=>e.id)),ok.length?'completed':'no_evidence']);
  return {ok:true,plan,investigation_id:inv.id,quota_used:usedQuota,evidence,verdict,quota:await quota()};}
async function getResult(actor,id){requirePerm(actor,'verify.read');
  const r=(await pool.query('SELECT * FROM verify_results WHERE id=$1 OR ref=$2',[Number(id)||0,String(id)])).rows[0];
  if(!r)throw new HttpError(404,'النتيجة غير موجودة','not_found'); return {ok:true,result:renormalizeRow(r)};}
async function listInvestigations(actor){requirePerm(actor,'verify.read');
  return {ok:true,items:(await pool.query('SELECT * FROM verify_investigations ORDER BY id DESC LIMIT 100')).rows};}
async function watchlists(actor,body,method){
  if(method==='GET'){requirePerm(actor,'verify.read');
    return {ok:true,items:(await pool.query('SELECT * FROM verify_watchlists ORDER BY id DESC')).rows};}
  requirePerm(actor,'verify.watch');
  if(method==='DELETE'){await pool.query('DELETE FROM verify_watchlists WHERE id=$1',[body.id]);return {ok:true};}
  const r=(await pool.query(`INSERT INTO verify_watchlists(name,kind,query,platforms,cadence,created_by,next_run_at)
    VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 day') RETURNING *`,
    [body.name||body.query,body.kind||'topic',body.query,JSON.stringify(body.platforms||[]),body.cadence||'daily',actor.label])).rows[0];
  return {ok:true,item:r};}
async function exportData(actor,kind='results'){
  requirePerm(actor,'verify.read');
  const table=kind==='runs'?'verify_runs':'verify_results';
  const rows=(await pool.query(`SELECT * FROM ${table} ORDER BY id DESC LIMIT 500`)).rows;
  return {ok:true,kind,items:rows};}
module.exports={overview,catalog,saveSettings,saveKey,syncCatalog,runTool,verifyClaim,planClaim,
  getResult,listInvestigations,watchlists,exportData,quota,ensureCatalog,_setFetchForTest,DEFAULTS,isEmpty,normalize};
