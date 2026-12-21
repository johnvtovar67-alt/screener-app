// Index evidence is append-only market data. No provider delta grants authority.
import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {INDEX_NOTICE_SEED as seed} from '../data/c1-index-announcements';

// Restricted HTML extraction. Unsupported markup cannot establish evidence.
const decodeText=s=>s.replace(/<[^>]*>/g,' ').replace(/&amp;/gi,'&').replace(/&nbsp;|&#160;/gi,' ').replace(/&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
function parse(html){
 if(typeof html!=='string'||html.length>5000000)throw Error('Invalid index announcement response');
 return {querySelectorAll(tag){
  const re=tag==='tr'?/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi:tag==='td'?/<td\b[^>]*>([\s\S]*?)<\/td>/gi:null;
  if(tag==='a')return [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi)].map(m=>({getAttribute:()=>m[1].replace(/&amp;/g,'&')}));
  if(!re)throw Error('Unsupported index announcement markup');
  return [...html.matchAll(re)].map(m=>({text:decodeText(m[1]),querySelectorAll:()=>parse(m[1]).querySelectorAll('td')}));
 }};
}
const archive='https://press.spglobal.com/index.php?s=2429';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const ticker=s=>typeof s==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(s);
const sector=s=>({'Healthcare':'Health Care','Health Care':'Health Care','Technology':'Information Technology','Consumer Cyclical':'Consumer Discretionary','Consumer Defensive':'Consumer Staples','Financial Services':'Financials','Basic Materials':'Materials','Communication Services':'Communication Services'}[s]||s);
export function validateIndexNotice(n){
 if(!n||n.index!=='sp500'||!day(n.announced)||!day(n.effective)||n.announced>n.effective||
  !/^https:\/\/press\.spglobal\.com\/\d{4}-\d\d-\d\d-[A-Za-z0-9-]+$/.test(n.url||'')||
  !Array.isArray(n.changes)||!n.changes.length||new Set(n.changes.map(c=>c.symbol)).size!==n.changes.length||
  n.changes.some(c=>!ticker(c.symbol)||!['add','remove','sector'].includes(c.action)||!c.sector||typeof c.sector!=='string'))
  throw new Error('Invalid authoritative index notice');
 return n;
}
// Parse only the published five/six-column S&P table. Unknown layouts fail closed.
export function parseIndexNotice(html,url){
 const root=parse(html), changes=[];let effective;
 const announced=url.match(/^https:\/\/press\.spglobal\.com\/(\d{4}-\d\d-\d\d)-/)?.[1];
 if(!day(announced))throw new Error('Invalid announcement URL');
 for(const tr of root.querySelectorAll('tr')){
  const cells=tr.querySelectorAll('td').map(c=>c.text.replace(/\s+/g,' ').trim());
  if(cells.length<6||cells[1]!=='S&P 500')continue;
  const time=Date.parse(cells[0]+' UTC'), action=({'Addition':'add','Deletion':'remove','Sector Change':'sector'})[cells[2]];
  if(!Number.isFinite(time)||!action||!ticker(cells[4])||!cells[5])throw new Error('Unrecognized index announcement row');
  const d=new Date(time).toISOString().slice(0,10);
  if(effective&&effective!==d)throw new Error('Multiple effective dates require separate evidence');
  effective=d;changes.push({symbol:cells[4],action,sector:sector(cells[5])});
 }
 if(!changes.length)throw new Error('Index announcement has no verified S&P 500 table');
 return validateIndexNotice({index:'sp500',announced,effective,url,changes});
}
// Public press archive pagination is bounded and verified. A partial or changed
// page cannot establish coverage. Persist source records separately from books.
export async function collectIndexNotices({now=new Date(),fetcher=fetch,lookbackDays=60,maxPages=30}={}){
 const cutoff=new Date(+now-lookbackDays*86400000).toISOString().slice(0,10),deadline=Date.now()+120000;
 async function read(url){
  // Some public archive links redirect to their canonical press URL. Follow
  // only same-origin HTTPS redirects, and keep body reads inside the deadline.
  let target=url;
  for(let hop=0;hop<=3;hop++){
   if(Date.now()>=deadline){const e=Error('Index announcement collection deadline exceeded');e.indexSourceCode='TIMEOUT';throw e;}
   let r,body;
   try{
    r=await fetcher(target,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(Math.max(1,Math.min(15000,deadline-Date.now())))});
    if([301,302,303,307,308].includes(r.status)){
     const location=r.headers?.get('location'),next=location&&new URL(location,target);
     if(!next||next.origin!=='https://press.spglobal.com'||next.username||next.password)throw Error('Invalid press redirect');
     target=next.href;continue;
    }
    if(r.ok)body=await r.text();
   }catch(error){
    const failure=Error('Index announcement request failed');
    failure.indexSourceCode=error?.name==='TimeoutError'||error?.name==='AbortError'?'TIMEOUT':'NETWORK';throw failure;
   }
   if(!r.ok){const failure=Error('Authoritative index announcements unavailable');failure.indexSourceCode='HTTP_'+r.status;throw failure;}
   if(typeof body!=='string'||body.length>5000000)throw Error('Invalid index announcement response');
   return body;
  }
  throw Error('Invalid index announcement redirect');
 }
 const urls=new Set();let covered=false;
 for(let page=0;page<maxPages;page++){
  const html=await read(archive+'&l=50&o='+page*50), root=parse(html);
  const links=root.querySelectorAll('a').map(a=>{try{return new URL(a.getAttribute('href')||'',archive).href;}catch{return '';}}).filter(h=>/^https:\/\/press\.spglobal\.com\/\d{4}-\d\d-\d\d-[A-Za-z0-9-]+$/.test(h));
  if(!links.length)throw new Error('Unrecognized index announcement archive');
  for(const url of links)if(url.slice(27,37)>=cutoff&&url.slice(27,37)<=now.toISOString().slice(0,10))urls.add(url);
  if(links.some(url=>url.slice(27,37)<cutoff)){covered=true;break;}
 }
 if(!covered)throw new Error('Index announcement archive coverage incomplete');
 const candidates=[...urls].filter(u=>/S-P-500/i.test(u)&&/Join|Removed|Replace|Addition|Deletion|Sector|Change/i.test(u));
 // Fetch independent publications in bounded parallel batches. A failed
 // candidate still invalidates coverage, so no partial set is published.
 const notices=[];
 for(let i=0;i<candidates.length;i+=4){
  const batch=await Promise.all(candidates.slice(i,i+4).map(async url=>parseIndexNotice(await read(url),url)));
  notices.push(...batch);
 }
 return notices;
}

const prefix=()=>process.env.VERCEL_ENV==='production'?'market/c1-index-notices-v1/production/':'market/c1-index-notices-v1/preview-'+(process.env.VERCEL_GIT_COMMIT_SHA||'local')+'/';
const storage={
 async read(path){const r=await get(path,{access:'private',useCache:false});if(!r)return null;if(r.statusCode!==200||!r.blob?.etag)throw Error('Index evidence storage unavailable');return {etag:r.blob.etag,record:JSON.parse(await new Response(r.stream).text())};},
 async write(path,record,etag){return put(path,JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),contentType:'application/json',cacheControlMaxAge:0});}
};
async function publishIndexNotices({now=new Date(),collect=collectIndexNotices,store=storage,path=prefix()}={}){
 let incoming;
 try{incoming=(await collect({now})).map(validateIndexNotice);}
 catch(error){const failure=new Error('Index announcement collection unavailable');failure.indexStage='PUBLIC_COLLECTION';
  failure.indexSourceCode=/^(TIMEOUT|NETWORK|HTTP_[1-5][0-9]{2})$/.test(error?.indexSourceCode||'')?error.indexSourceCode:
   /coverage/.test(error?.message||'')?'COVERAGE':/archive/.test(error?.message||'')?'ARCHIVE_FORMAT':
   /announcement|notice/.test(error?.message||'')?'SOURCE_FORMAT':'UNKNOWN';throw failure;}

 let head;
 try{head=await store.read(path+'head.json');}
 catch(error){const failure=new Error('Index evidence storage unavailable');failure.indexStage='STORAGE_READ';throw failure;}
 let previous=[];
 if(head){
  const id=head.record.id;
  if(!/^[a-f0-9]{64}$/.test(id||''))throw Error('Index evidence identity invalid');
  const saved=await store.read(path+'records/'+id+'.json');
  if(!saved||hash(saved.record)!==id||saved.record.contract!=='c1-index-notices-v1')throw Error('Index evidence identity invalid');
  if(Date.parse(head.record.observedAt)>=+now)return {status:'superseded'};
  previous=saved.record.notices.map(validateIndexNotice);
 }
 // Retain verified announcements beyond the archive lookback, including
 // future effective changes. A changed source must be reviewed as a conflict.
 const byUrl=new Map(previous.map(n=>[n.url,n]));
 for(const n of incoming){
  const old=byUrl.get(n.url);
  if(old&&hash(old)!==hash(n))throw Error('Conflicting index notice revision');
  byUrl.set(n.url,n);
 }
 const notices=[...byUrl.values()];
 const record={contract:'c1-index-notices-v1',observedAt:now.toISOString(),notices};
 const id=hash(record),key=path+'records/'+id+'.json';
 try{await store.write(key,record);}catch(e){const old=await store.read(key);if(!old||hash(old.record)!==id)throw e;}
 try{await store.write(path+'head.json',{id,observedAt:record.observedAt},head?.etag);}catch(e){const latest=await store.read(path+'head.json');if(latest?.record.id!==id)throw e;}
 return {status:'published',count:notices.length};
}

// Operational telemetry is separate from the content-addressed authority.
// A failed telemetry write cannot authorize a notice or invalidate a receipt.
const healthCodes=new Set(['TIMEOUT','NETWORK','HTTP_403','HTTP_429','HTTP_500','HTTP_502',
 'HTTP_503','COVERAGE','ARCHIVE_FORMAT','SOURCE_FORMAT','PUBLIC_COLLECTION',
 'STORAGE_READ','EVIDENCE_PUBLICATION']);
function healthCode(error){
 const code=error?.indexSourceCode;
 if(typeof code==='string'&&(/^HTTP_[1-5][0-9]{2}$/.test(code)||healthCodes.has(code)))return code;
 return ['PUBLIC_COLLECTION','STORAGE_READ'].includes(error?.indexStage)?error.indexStage:'EVIDENCE_PUBLICATION';
}
async function recordCollectionHealth({store,path,now,code}){
 const key=path+'health.json',at=now.toISOString();
 const old=await store.read(key);
 if(old&&Date.parse(old.record.at)>=+now)return;
 await store.write(key,{contract:'c1-index-notice-health-v1',at,status:code?'failed':'success',
  ...(code?{code}:{})},old?.etag);
}
export async function refreshIndexNotices(options={}){
 const now=options.now||new Date(),store=options.store||storage,path=options.path||prefix();
 let code;
 try{return await publishIndexNotices({...options,now,store,path});}
 catch(error){code=healthCode(error);throw error;}
 finally{
  // Telemetry must never consume the producer's remaining execution budget.
  let timer;
  try{await Promise.race([recordCollectionHealth({store,path,now,code}),
   new Promise(resolve=>{timer=setTimeout(resolve,1500);})]);}catch{}
  finally{if(timer)clearTimeout(timer);}
 }
}
// Aggregate read-only health. This does not read portfolios or expose notices.
// 'healthy' requires an intact, recent authoritative receipt.
export async function readIndexNoticeHealth({now=new Date(),store=storage,path=prefix()}={}){
 const result={contract:'c1-index-notice-health-v1',status:'unknown',lastSuccessAt:null,
  lastAttemptAt:null,failureCode:null};
 try{
  const [head,health]=await Promise.all([store.read(path+'head.json'),store.read(path+'health.json')]);
  if(health?.record?.contract==='c1-index-notice-health-v1'){
   const h=health.record,at=Date.parse(h.at);
   if(Number.isFinite(at)&&at<=+now){
    result.lastAttemptAt=new Date(at).toISOString();
    if(h.status==='failed'&&typeof h.code==='string'&&(healthCodes.has(h.code)||/^HTTP_[1-5][0-9]{2}$/.test(h.code)))
     result.failureCode=h.code;
   }
  }
  if(head&&/^[a-f0-9]{64}$/.test(head.record?.id||'')){
   const saved=await store.read(path+'records/'+head.record.id+'.json');
   const at=Date.parse(saved?.record?.observedAt);
   if(saved&&hash(saved.record)===head.record.id&&saved.record.contract==='c1-index-notices-v1'&&
    Number.isFinite(at)&&at<=+now&&head.record.observedAt===saved.record.observedAt){
    result.lastSuccessAt=new Date(at).toISOString();
    result.status=+now-at>4*86400000?'stale':result.failureCode&&Date.parse(result.lastAttemptAt)>=at?'degraded':'healthy';
   }
  }
  if(result.status==='unknown'&&result.failureCode)result.status='unavailable';
 }catch{result.status='unavailable';}
 return result;
}
export async function readIndexNotices({now=new Date(),store=storage,path=prefix()}={}){
 let head;
 try{head=await store.read(path+'head.json');}
 catch(error){
  // An independently reviewed effective-session notice can still be matched
  // against the complete live membership. Unknown changes remain blocked.
  if(seed.some(n=>n.effective===now.toISOString().slice(0,10)))
   return seed.filter(n=>n.announced<=now.toISOString().slice(0,10)).map(validateIndexNotice);
  throw error;
 }
 // Seed consists of independently reviewed public source records, never a
 // date-specific exception. New changes require the same evidence contract.
 if(!head){
  // Bootstrap only for the independently verified effective session. Normal
  // operation requires a recent successful authoritative archive collection.
  if(!seed.some(n=>n.effective===now.toISOString().slice(0,10)))throw Error('Authoritative index evidence unavailable');
  return seed.filter(n=>n.announced<=now.toISOString().slice(0,10)).map(validateIndexNotice);
 }
 const observed=Date.parse(head.record.observedAt);
 if(!Number.isFinite(observed)||observed>+now||+now-observed>4*86400000)throw Error('Authoritative index evidence is stale');
 const id=head.record.id;if(!/^[a-f0-9]{64}$/.test(id||''))throw Error('Index evidence identity invalid');
 const saved=await store.read(path+'records/'+id+'.json');
 if(!saved||hash(saved.record)!==id||saved.record.contract!=='c1-index-notices-v1'||Date.parse(saved.record.observedAt)>+now)throw Error('Index evidence identity invalid');
 return [...seed,...saved.record.notices].filter(n=>n.announced<=now.toISOString().slice(0,10)).map(validateIndexNotice);
}
export function reconcileIndexMembership({baseline,members,notices,date}){
 const prior=new Set(baseline.universeSymbols), current=new Map(members.map(r=>[r.symbol,r.sector]));
 if(prior.size!==baseline.universeSymbols.length||current.size!==members.length)throw Error('Duplicate index membership');
 const added=[...current.keys()].filter(s=>!prior.has(s)).sort(),removed=[...prior].filter(s=>!current.has(s)).sort();
 const oldSectors=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(r=>[r.symbol,r.sector]));
 const reclassified=[...current].filter(([s,v])=>prior.has(s)&&oldSectors.has(s)&&sector(oldSectors.get(s))!==sector(v)).map(([s])=>s).sort();

 const relevant=notices.filter(n=>n.index==='sp500'&&n.effective>baseline.date&&n.effective<=date)
  .sort((a,b)=>a.effective.localeCompare(b.effective)||a.announced.localeCompare(b.announced));
 const state=new Map([...prior].map(s=>[s,oldSectors.has(s)?sector(oldSectors.get(s)):null]));
 const evidence=[],seen=new Map();
 for(const n of relevant){validateIndexNotice(n);
  for(const c of n.changes){
   const key=n.effective+':'+c.symbol,identity=c.action+':'+sector(c.sector);
   if(seen.has(key)){if(seen.get(key)!==identity)throw Error('Conflicting index notices');continue;}
   seen.set(key,identity);
   if(c.action==='add'){
    if(state.has(c.symbol))throw Error('Conflicting index notices');
    state.set(c.symbol,sector(c.sector));
   }else if(c.action==='remove'){
    if(!state.has(c.symbol)||(state.get(c.symbol)&&state.get(c.symbol)!==sector(c.sector)))throw Error('Conflicting index notices');
    state.delete(c.symbol);
   }else{
    if(!state.has(c.symbol))throw Error('Conflicting index notices');
    state.set(c.symbol,sector(c.sector));
   }
   evidence.push({symbol:c.symbol,url:n.url,effective:n.effective,announced:n.announced});
  }
 }
 if(state.size!==current.size||[...state].some(([s,v])=>!current.has(s)||(v&&v!==sector(current.get(s)))))
  throw Error('Index membership changed without matching authoritative evidence');
 return {added,removed,reclassified,sectors:Object.fromEntries([...current].filter(([s])=>added.includes(s)||reclassified.includes(s))),actions:removed.map(symbol=>({type:'universe-removal',symbol})),evidence};
}
