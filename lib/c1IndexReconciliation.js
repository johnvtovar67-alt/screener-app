// Index evidence is append-only market data. No provider delta grants authority.
import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {INDEX_NOTICE_SEED as seed} from '../data/c1-index-announcements';
import {collectFmpIndexEvidence,reconcileCollectedFmpIndex,fmpIndexReceiptHash,requiredFmpIndexProfiles} from './c1FmpIndexEvidence';
import {readApprovedC1ManualMembership,c1ManualIndexTargetDate} from './c1ManualIndexMembership';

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
const pressUrl=s=>/^https:\/\/press\.spglobal\.com\/\d{4}-\d\d-\d\d-[A-Za-z0-9-]+$/.test(s||'');
const wireUrl=s=>/^https:\/\/www\.prnewswire\.com\/news-releases\/[a-z0-9-]+-\d+\.html$/.test(s||'');
const sector=s=>({'Healthcare':'Health Care','Health Care':'Health Care','Technology':'Information Technology','Consumer Cyclical':'Consumer Discretionary','Consumer Defensive':'Consumer Staples','Financial Services':'Financials','Basic Materials':'Materials','Communication Services':'Communication Services'}[s]||s);
export function validateIndexNotice(n){
 if(!n||n.index!=='sp500'||!day(n.announced)||!day(n.effective)||n.announced>n.effective||
  !(pressUrl(n.url)||(wireUrl(n.url)&&n.source==='prnewswire-spdji'))||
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

// PR Newswire is an issuer-published distribution channel. Only a release
// attributed to S&P DJI, with a matching canonical URL and structured
// publication date, is accepted. The release table is still independently
// reconciled against the two live membership observations.
export function parseWireIndexNotice(html,url){
 if(!wireUrl(url)||typeof html!=='string'||html.length>5000000)throw Error('Invalid wire notice');
 const json=html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
 let meta;try{meta=JSON.parse(json);}catch{throw Error('Invalid wire identity');}
 const published=String(meta?.datePublished||''),publishedAt=new Date(published);
 const announced=Number.isFinite(+publishedAt)?new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',
  year:'numeric',month:'2-digit',day:'2-digit'}).format(publishedAt):'';
 const canonical=meta?.mainEntityOfPage?.['@id'];
 const issuer=/<h2\b[^>]*>\s*News provided by\s*<\/h2>\s*<a\b[^>]*href=["']\/news\/s%26p-dow-jones-indices\/["'][^>]*>\s*<strong>\s*S(?:&amp;|&)P Dow Jones Indices\b/i.test(html);
 const body=html.split(/<div\b[^>]*class=["']release-content["'][^>]*>/i)[1];
 const table=body?.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
 if(meta?.['@type']!=='NewsArticle'||canonical!==url||!issuer||!day(announced)||
    !Number.isFinite(Date.parse(published))||!table||!decodeText(table).includes('GICS Sector'))
  throw Error('Invalid wire identity or table');
 // Reuse the strict table parser with a synthetic date-bearing parser key.
 // Only the authenticated original wire URL is retained as source evidence.
 const n=parseIndexNotice(table,'https://press.spglobal.com/'+announced+'-Wire-Notice');
 return validateIndexNotice({...n,url,source:'prnewswire-spdji'});
}
// Public press archive pagination is bounded and verified. A partial or changed
// page cannot establish coverage. Persist source records separately from books.
export async function collectIndexNotices({now=new Date(),fetcher=fetch,lookbackDays=60,maxPages=30}={}){
 const cutoff=new Date(+now-lookbackDays*86400000).toISOString().slice(0,10),deadline=Date.now()+120000;
 const sourceKind=url=>url.startsWith('https://press.spglobal.com/')?'SP_PRESS':
  url.startsWith('https://www.prnewswire.com/news/')?'WIRE_ARCHIVE':
  url.startsWith('https://www.prnewswire.com/news-releases/')?'WIRE_RELEASE':'UNKNOWN';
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
    if(!next||next.origin!==new URL(url).origin||next.username||next.password)throw Error('Invalid press redirect');
     target=next.href;continue;
    }
    if(r.ok)body=await r.text();
   }catch(error){
    const failure=Error('Index announcement request failed');
    failure.indexSourceCode=error?.name==='TimeoutError'||error?.name==='AbortError'?'TIMEOUT':'NETWORK';
    failure.indexSourceKind=sourceKind(url);throw failure;
   }
   if(!r.ok){const failure=Error('Authoritative index announcements unavailable');failure.indexSourceCode='HTTP_'+r.status;failure.indexSourceKind=sourceKind(url);throw failure;}
   if(typeof body!=='string'||body.length>5000000)throw Error('Invalid index announcement response');
   return body;
  }
  throw Error('Invalid index announcement redirect');
 }
 async function press(first){
  const urls=new Set();let covered=false;
  for(let page=0;page<maxPages;page++){
   const html=page===0?first:await read(archive+'&l=50&o='+page*50),root=parse(html);
   const links=root.querySelectorAll('a').map(a=>{try{return new URL(a.getAttribute('href')||'',archive).href;}catch{return '';}}).filter(pressUrl);
   if(!links.length)throw new Error('Unrecognized index announcement archive');
   for(const url of links)if(url.slice(27,37)>=cutoff&&url.slice(27,37)<=now.toISOString().slice(0,10))urls.add(url);
   if(links.some(url=>url.slice(27,37)<cutoff)){covered=true;break;}
  }
  if(!covered)throw new Error('Index announcement archive coverage incomplete');
  return loadCandidates([...urls].filter(u=>/S-P-500/i.test(u)&&/Join|Removed|Replace|Addition|Deletion|Sector|Change/i.test(u)),parseIndexNotice);
 }
 async function loadCandidates(urls,parser){
  const notices=[];
  for(let i=0;i<urls.length;i+=4){
   const batch=await Promise.all(urls.slice(i,i+4).map(async url=>parser(await read(url),url)));
   notices.push(...batch);
  }
  return notices;
 }
 async function wire(){
  // PR Newswire's issuer archive is a separate public distribution channel.
  // Require its canonical page, contiguous dates, and a page crossing the
  // entire lookback. A truncated feed or partial page cannot establish coverage.
  const base='https://www.prnewswire.com/news/s%26p-dow-jones-indices/';
  const urls=new Set(),seen=new Set();let covered=false,previous=Infinity;
  for(let page=1;page<=maxPages;page++){
   const html=await read(base+'?page='+page+'&pagesize=25');
   const canonical=html.match(/<link\s+rel=["']canonical["']\s+href=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g,'&');
   if(canonical!==base+'?page='+page+'&pagesize=25')throw Error('Unrecognized wire archive');
   const cards=[...html.matchAll(/<a\b[^>]*class=["'][^"']*\bnewsreleaseconsolidatelink\b[^"']*["'][^>]*href=["'](\/news-releases\/[a-z0-9-]+-\d+\.html)["'][^>]*>([\s\S]*?)<\/a>/gi)];
   if(cards.length!==25)throw Error('Wire announcement archive coverage incomplete');
   let older=false;
   for(const card of cards){
    const title=decodeText(card[2]),dateText=title.match(/^([A-Z][a-z]{2} \d{2}, \d{4}), \d\d:\d\d ET/)?.[1];
    const ms=Date.parse(dateText||''),url='https://www.prnewswire.com'+card[1];
    if(!Number.isFinite(ms)||!wireUrl(url)||ms>previous||seen.has(url))throw Error('Unrecognized wire archive ordering');
    seen.add(url);
    previous=ms;const date=new Date(ms).toISOString().slice(0,10);
    if(date<cutoff){older=true;break;}
    if(date<=now.toISOString().slice(0,10)&&/S&P 500/i.test(title)&&/Join|Added|Replace|Removal|Changes|Sector|Rebalance/i.test(title))urls.add(url);
   }
   if(older){covered=true;break;}
  }
  if(!covered)throw Error('Wire announcement archive coverage incomplete');
  return loadCandidates([...urls],parseWireIndexNotice);
 }
 try{return await press(await read(archive+'&l=50&o=0'));}
 catch(error){
  // The publisher explicitly denied access. Do not retry or bypass the
  // restriction; use the separately published issuer distribution channel.
  if(error?.indexSourceCode!=='HTTP_403')throw error;
  return wire();
 }
}

const prefix=()=>process.env.VERCEL_ENV==='production'?'market/c1-index-notices-v1/production/':'market/c1-index-notices-v1/preview-'+(process.env.VERCEL_GIT_COMMIT_SHA||'local')+'/';
const storage={
 async read(path){const r=await get(path,{access:'private',useCache:false});if(!r)return null;if(r.statusCode!==200||!r.blob?.etag)throw Error('Index evidence storage unavailable');return {etag:r.blob.etag,record:JSON.parse(await new Response(r.stream).text())};},
 async write(path,record,etag){return put(path,JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),contentType:'application/json',cacheControlMaxAge:0});}
};
// New observations are stored independently of the historical announcement
// archive. Content and observation receipts are immutable; only the head moves.
const fmpReceipts=new WeakMap();
const fmpPath=()=>prefix()+'fmp-membership-v1/';
async function publishFmpMembership({now=new Date(),store=storage,path=fmpPath(),collect=collectFmpIndexEvidence,baseline,members,sealedBaseline}={}){
 const profileSymbols=baseline&&members?requiredFmpIndexProfiles([baseline,sealedBaseline],members):[];
 const receipt=await collect({now:()=>new Date(now),profileSymbols});
 const {observedAt,...content}=receipt,id=fmpIndexReceiptHash(content),key=path+'data/'+id+'.json';
 try{await store.write(key,content);}catch(error){
  const existing=await store.read(key);if(!existing||fmpIndexReceiptHash(existing.record)!==id)throw error;
 }
 const head=await store.read(path+'head.json');
 if(head&&Date.parse(head.record.observedAt)>+now)throw Error('Index evidence observation superseded');
 if(head){
  const previous=await store.read(path+'data/'+head.record.id+'.json');
  if(!previous||fmpIndexReceiptHash(previous.record)!==head.record.id)throw Error('Index evidence identity invalid');
  const ids=new Map(previous.record.members.map(r=>[r.symbol,BigInt(r.cik).toString()]));
  if(receipt.members.some(r=>ids.has(r.symbol)&&ids.get(r.symbol)!==BigInt(r.cik).toString()))
   throw Error('Index security identity changed without verified evidence');
 }
 const observation={contract:'c1-fmp-index-observation-v1',id,observedAt};
 const observationId=fmpIndexReceiptHash(observation),observationKey=path+'observations/'+observationId+'.json';
 try{await store.write(observationKey,observation);}catch(error){
  const saved=await store.read(observationKey);if(!saved||fmpIndexReceiptHash(saved.record)!==observationId)throw error;
 }
 try{await store.write(path+'head.json',{contract:'c1-fmp-index-head-v1',id,observedAt,observationId},head?.etag);}
 catch(error){const latest=await store.read(path+'head.json');if(latest?.record.id!==id)throw error;}
 try{await recordCollectionHealth({store,path,now});}catch{
  const health=await store.read(path+'health.json');
  if(health?.record?.status!=='success'||Date.parse(health.record.at)<+now)throw Error('Index evidence health unavailable');
 }
 return receipt;
}
async function refreshFmpMembership(){
 const now=new Date(),path=fmpPath();
 try{const receipt=await publishFmpMembership({now,path});return {status:'published',count:receipt.members.length};}
 catch(error){
  try{await recordCollectionHealth({store:storage,path,now,code:healthCode(error),sourceKind:error?.indexSourceKind});}catch{}
  throw error;
 }
}
// Formation uses the same source proof against the prior accepted session.
// Existing seals are never rewritten by this check.
export async function verifyC1FormationMembership({baseline,members,date,now=new Date()}){
 let receipt;
 try{receipt=await publishFmpMembership({now,baseline,members});}
 catch(error){
  try{await recordCollectionHealth({store:storage,path:fmpPath(),now,code:healthCode(error),sourceKind:error?.indexSourceKind});}catch{}
  if(!error?.indexSourceCode)throw error;
  const manual=await readApprovedC1ManualMembership({now,targetDate:c1ManualIndexTargetDate(now),compareMembers:members});
  if(!manual)throw error;
  receipt={contract:'c1-fmp-index-evidence-v1',observedAt:now.toISOString(),members:manual.members,changes:[],profiles:manual.profiles,
   currentResponseSHA256:manual.approvalId,historicalResponseSHA256:manual.proposalId,manualVerification:manual,manualBaselineId:manual.baselineId};
 }
 return reconcileCollectedFmpIndex({receipt,baseline,members,date,now,formation:true});
}
async function readFmpMembership({baseline,members,sealedBaseline,now=new Date()}={}){
 let receipt,manual=null;
 try{receipt=await publishFmpMembership({now,baseline,members,sealedBaseline});}
 catch(error){
  try{await recordCollectionHealth({store:storage,path:fmpPath(),now,code:healthCode(error),sourceKind:error?.indexSourceKind});}catch{}
  if(!error?.indexSourceCode)throw error;
  manual=await readApprovedC1ManualMembership({now,targetDate:c1ManualIndexTargetDate(now),compareMembers:members});
  if(!manual)throw error;
  receipt={contract:'c1-fmp-index-evidence-v1',observedAt:now.toISOString(),members:manual.members,changes:[],profiles:manual.profiles,
   currentResponseSHA256:manual.approvalId,historicalResponseSHA256:manual.proposalId,manualVerification:manual,manualBaselineId:manual.baselineId};
 }
 const handle=[];fmpReceipts.set(handle,{receipt,manual});return handle;
}
async function readFmpMembershipHealth({now=new Date(),store=storage,path=fmpPath()}={}){
 const result={contract:'c1-index-notice-health-v1',status:'unknown',lastSuccessAt:null,lastAttemptAt:null,failureCode:null,failureSource:null};
 try{
  const [head,health]=await Promise.all([store.read(path+'head.json'),store.read(path+'health.json')]);
  const h=health?.record,ha=Date.parse(h?.at),at=Date.parse(head?.record?.observedAt);
  if(Number.isFinite(ha)&&ha<=+now){result.lastAttemptAt=new Date(ha).toISOString();if(h.status==='failed'){result.failureCode=h.code;result.failureSource=h.sourceKind||null;}}
  if(head?.record?.contract!=='c1-fmp-index-head-v1'||!/^[a-f0-9]{64}$/.test(head.record.id||'')||
   !Number.isFinite(at)||at>+now)return result;
  const observation=await store.read(path+'observations/'+head.record.observationId+'.json');
  if(!observation||fmpIndexReceiptHash(observation.record)!==head.record.observationId||
   observation.record.id!==head.record.id||observation.record.observedAt!==head.record.observedAt)throw Error('Index observation identity invalid');
  const saved=await store.read(path+'data/'+head.record.id+'.json');
  if(!saved||fmpIndexReceiptHash(saved.record)!==head.record.id||saved.record.contract!=='c1-fmp-index-evidence-v1')
   throw Error('Invalid index receipt');
  result.lastSuccessAt=new Date(at).toISOString();
  result.status=+now-at>45*60000?'stale':result.failureCode&&ha>=at?'degraded':'healthy';
 }catch{result.status='unavailable';}
 return result;
}

async function publishIndexNotices({now=new Date(),collect=collectIndexNotices,store=storage,path=prefix()}={}){
 let incoming;
 try{incoming=(await collect({now})).map(validateIndexNotice);}
 catch(error){const failure=new Error('Index announcement collection unavailable');failure.indexStage='PUBLIC_COLLECTION';
  failure.indexSourceKind=['SP_PRESS','WIRE_ARCHIVE','WIRE_RELEASE'].includes(error?.indexSourceKind)?error.indexSourceKind:null;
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
const healthCodes=new Set(['TIMEOUT','NETWORK','NOT_CONFIGURED','HTTP_403','HTTP_429','HTTP_500','HTTP_502',
 'HTTP_503','COVERAGE','ARCHIVE_FORMAT','SOURCE_FORMAT','PUBLIC_COLLECTION',
 'STORAGE_READ','EVIDENCE_PUBLICATION']);
function healthCode(error){
 const code=error?.indexSourceCode;
 if(typeof code==='string'&&(/^HTTP_[1-5][0-9]{2}$/.test(code)||healthCodes.has(code)))return code;
 return ['PUBLIC_COLLECTION','STORAGE_READ'].includes(error?.indexStage)?error.indexStage:'EVIDENCE_PUBLICATION';
}
export async function recordC1FmpMembershipFailure({error,now=new Date()}={}){
 if(!error?.indexSourceCode)return false;
 await recordCollectionHealth({store:storage,path:fmpPath(),now,code:healthCode(error),sourceKind:error.indexSourceKind});return true;
}
async function recordCollectionHealth({store,path,now,code,sourceKind}){
 const key=path+'health.json',at=now.toISOString();
 const old=await store.read(key);
 if(old&&Date.parse(old.record.at)>=+now)return;
 await store.write(key,{contract:'c1-index-notice-health-v1',at,status:code?'failed':'success',
  ...(code?{code,...(sourceKind?{sourceKind}:{})}:{})},old?.etag);
}
export async function refreshIndexNotices(options={}){
 if(arguments.length===0)return refreshFmpMembership();
 const now=options.now||new Date(),store=options.store||storage,path=options.path||prefix();
 let code,sourceKind;
 try{return await publishIndexNotices({...options,now,store,path});}
 catch(error){code=healthCode(error);sourceKind=error?.indexSourceKind;throw error;}
 finally{
  // Telemetry must never consume the producer's remaining execution budget.
  let timer;
  try{await Promise.race([recordCollectionHealth({store,path,now,code,sourceKind}),
   new Promise(resolve=>{timer=setTimeout(resolve,1500);})]);}catch{}
  finally{if(timer)clearTimeout(timer);}
 }
}
// Aggregate read-only health. This does not read portfolios or expose notices.
// 'healthy' requires an intact, recent authoritative receipt.
export async function readIndexNoticeHealth({now=new Date(),store=storage,path=prefix()}={}){
 if(!arguments[0]?.store)return readFmpMembershipHealth({now});
 const result={contract:'c1-index-notice-health-v1',status:'unknown',lastSuccessAt:null,
  lastAttemptAt:null,failureCode:null,failureSource:null};
 try{
  const [head,health]=await Promise.all([store.read(path+'head.json'),store.read(path+'health.json')]);
  if(health?.record?.contract==='c1-index-notice-health-v1'){
   const h=health.record,at=Date.parse(h.at);
   if(Number.isFinite(at)&&at<=+now){
    result.lastAttemptAt=new Date(at).toISOString();
    if(h.status==='failed'&&typeof h.code==='string'&&(healthCodes.has(h.code)||/^HTTP_[1-5][0-9]{2}$/.test(h.code)))
     {result.failureCode=h.code;
      if(['SP_PRESS','WIRE_ARCHIVE','WIRE_RELEASE'].includes(h.sourceKind))result.failureSource=h.sourceKind;}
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
 if(arguments.length===0||arguments[0]?.providerEvidence)return readFmpMembership(arguments[0]);
 // A storage read failure cannot establish complete collection coverage.
 let health;try{health=await store.read(path+'health.json');}
 catch{throw Error('Authoritative index collection health unavailable');}
 const failedAt=health?.record?.contract==='c1-index-notice-health-v1'&&health.record.status==='failed'
  ?Date.parse(health.record.at):NaN;
 const knownFailure=Number.isFinite(failedAt)&&failedAt<=+now;
 const head=await store.read(path+'head.json');
 // Seed consists of independently reviewed public source records, never a
 // date-specific exception. New changes require the same evidence contract.
 if(!head){
  // Bootstrap only for the independently verified effective session. Normal
  // operation requires a recent successful authoritative archive collection.
  if(knownFailure)throw Error('Authoritative index collection failed after the last successful receipt');
  if(!seed.some(n=>n.effective===now.toISOString().slice(0,10)))throw Error('Authoritative index evidence unavailable');
  return seed.filter(n=>n.announced<=now.toISOString().slice(0,10)).map(validateIndexNotice);
 }
 const observed=Date.parse(head.record.observedAt);
 if(!Number.isFinite(observed)||observed>+now||+now-observed>4*86400000)throw Error('Authoritative index evidence is stale');
 const id=head.record.id;if(!/^[a-f0-9]{64}$/.test(id||''))throw Error('Index evidence identity invalid');
 const saved=await store.read(path+'records/'+id+'.json');
 if(!saved||hash(saved.record)!==id||saved.record.contract!=='c1-index-notices-v1'||
   saved.record.observedAt!==head.record.observedAt||Date.parse(saved.record.observedAt)>+now)
  throw Error('Index evidence identity invalid');
 // A known later collection failure cannot certify an unchanged provider
 // membership. Keep the old receipt readable for audit, while withholding
 // opening authority until a successful collection supersedes the failure.
 if(knownFailure&&failedAt>=observed)
  throw Error('Authoritative index collection failed after the last successful receipt');
 // A head without a corresponding successful health receipt can result
 // from an interrupted publication. It cannot establish current coverage.
 const healthAt=Date.parse(health?.record?.at);
 if(health?.record?.contract!=='c1-index-notice-health-v1'||health.record.status!=='success'||
   !Number.isFinite(healthAt)||healthAt<observed||healthAt>+now)
  throw Error('Authoritative index collection health unavailable');
 return [...seed,...saved.record.notices].filter(n=>n.announced<=now.toISOString().slice(0,10)).map(validateIndexNotice);
}
export function reconcileIndexMembership({baseline,members,notices,date,sealedBaseline}){
 if(fmpReceipts.has(notices)){
  const saved=fmpReceipts.get(notices);
  return reconcileCollectedFmpIndex({receipt:saved.receipt,baseline,members,date,sealedBaseline,now:new Date(saved.receipt.observedAt)});
 }
 const prior=new Set(baseline.universeSymbols), current=new Map(members.map(r=>[r.symbol,r.sector]));
 if(prior.size!==baseline.universeSymbols.length||current.size!==members.length)throw Error('Duplicate index membership');
 const added=[...current.keys()].filter(s=>!prior.has(s)).sort(),removed=[...prior].filter(s=>!current.has(s)).sort();
 const oldSectors=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(r=>[r.symbol,r.sector]));
 const reclassified=[...current].filter(([s,v])=>prior.has(s)&&oldSectors.has(s)&&sector(oldSectors.get(s))!==sector(v)).map(([s])=>s).sort();

 const relevant=notices.filter(n=>n.index==='sp500'&&n.effective>baseline.date&&n.effective<=date)
  .sort((a,b)=>a.effective.localeCompare(b.effective)||a.announced.localeCompare(b.announced));
 const state=new Map([...prior].map(s=>[s,oldSectors.has(s)?sector(oldSectors.get(s)):null]));
 const evidence=[],seen=new Map(),removedInWindow=new Set();
 for(const n of relevant){validateIndexNotice(n);
  for(const c of n.changes){
   const key=n.effective+':'+c.symbol,identity=c.action+':'+sector(c.sector);
   if(seen.has(key)){if(seen.get(key)!==identity)throw Error('Conflicting index notices');continue;}
   seen.set(key,identity);
   if(c.action==='add'){
    if(prior.has(c.symbol)&&removedInWindow.has(c.symbol))throw Error('Intervening index removal requires review');
    if(state.has(c.symbol))throw Error('Conflicting index notices');
    state.set(c.symbol,sector(c.sector));
   }else if(c.action==='remove'){
    if(!state.has(c.symbol)||(state.get(c.symbol)&&state.get(c.symbol)!==sector(c.sector)))throw Error('Conflicting index notices');
    state.delete(c.symbol);removedInWindow.add(c.symbol);
   }else{
    if(!state.has(c.symbol))throw Error('Conflicting index notices');
    state.set(c.symbol,sector(c.sector));
   }
   evidence.push({symbol:c.symbol,url:n.url,effective:n.effective,announced:n.announced});
  }
 }
 if(state.size!==current.size||[...state].some(([s,v])=>!current.has(s)||(v&&v!==sector(current.get(s)))))
  throw Error('Index membership changed without matching authoritative evidence');
 const result={added,removed,reclassified,sectors:Object.fromEntries([...current].filter(([s])=>added.includes(s)||reclassified.includes(s))),actions:removed.map(symbol=>({type:'universe-removal',symbol})),evidence};
 // A daily snapshot may already contain a membership change since the
 // immutable weekly selection. Verify both transitions so its removals
 // cannot disappear before the next account opening.
 if(sealedBaseline&&sealedBaseline.date<baseline.date){
  const sealed=reconcileIndexMembership({baseline:sealedBaseline,members,notices,date});
  for(const key of ['added','removed','reclassified'])
   result[key]=[...new Set([...result[key],...sealed[key]])].sort();
  result.reclassified=result.reclassified.filter(symbol=>!result.added.includes(symbol));
  result.sectors={...result.sectors,...sealed.sectors};
  result.actions=result.removed.map(symbol=>({type:'universe-removal',symbol}));
  result.evidence=[...new Map([...result.evidence,...sealed.evidence].map(row=>[JSON.stringify(row),row])).values()];
 }
 return result;
}
