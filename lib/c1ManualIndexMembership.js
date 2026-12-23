import {createHash} from 'node:crypto';
import {get,put} from '@vercel/blob';
import {c1IndexSymbol,c1IndexSector} from './c1FmpIndexMembership';
import {fmpIndexReceiptHash} from './c1FmpIndexEvidence';
import {latestCompletedMarketSessionDay,marketExecutionState,marketSessionDistance} from './marketSession';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validDay=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const validSymbol=value=>typeof value==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(value);
const validCik=value=>typeof value==='string'&&/^\d{10}$/.test(value);
const sectors=new Set(['Communication Services','Consumer Discretionary','Consumer Staples','Energy','Financials','Health Care','Industrials','Information Technology','Materials','Real Estate','Utilities']);
const canonicalSector=value=>c1IndexSector(String(value||'').trim());
const sessionTarget=now=>{const state=marketExecutionState(now);return state.clock?.isSessionDay?state.clock.key:latestCompletedMarketSessionDay(now);};
const basePath=()=>process.env.VERCEL_ENV==='production'?'market/c1-index-manual-review-v1/production/':'market/c1-index-manual-review-v1/preview-'+(process.env.VERCEL_GIT_COMMIT_SHA||'local')+'/';
const fmpPath=()=>process.env.VERCEL_ENV==='production'?'market/c1-index-notices-v1/production/fmp-membership-v1/':'market/c1-index-notices-v1/preview-'+(process.env.VERCEL_GIT_COMMIT_SHA||'local')+'/fmp-membership-v1/';
const storage={
 async read(path){const r=await get(path,{access:'private',useCache:false});if(!r)return null;if(r.statusCode!==200||!r.blob?.etag)throw Error('Index evidence storage unavailable');return{etag:r.blob.etag,record:JSON.parse(await new Response(r.stream).text())};},
 async write(path,record,etag){return put(path,JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{}),contentType:'application/json',cacheControlMaxAge:0});}
};
const trustedHosts=new Set(['press.spglobal.com','spglobal.com','www.spglobal.com','sec.gov','www.sec.gov','ishares.com','www.ishares.com','ssga.com','www.ssga.com','vanguard.com','www.vanguard.com']);
function checkedUrl(value){let url;try{url=new URL(value);}catch{throw Error('Evidence URL is invalid');}if(url.protocol!=='https:'||url.username||url.password||url.port||!trustedHosts.has(url.hostname.toLowerCase()))throw Error('Evidence must come from an allowed official or independent source');return url;}
function cleanEvidence(rows,targetDate){
 if(!Array.isArray(rows)||rows.length>80)throw Error('Supply the supporting evidence records');
 return rows.map(row=>{
  const url=checkedUrl(row?.url),kind=String(row?.kind||''),publishedDate=String(row?.publishedDate||''),effectiveDate=String(row?.effectiveDate||'');
  if(!['sp500-constituents','sp500-change','security-identity','independent-corroboration'].includes(kind)||!validDay(publishedDate)||publishedDate>targetDate||!validDay(effectiveDate)||effectiveDate>targetDate)
   throw Error('Evidence type, publication date, or effective date is invalid');
  const host=url.hostname.toLowerCase();
  if(['sp500-constituents','sp500-change'].includes(kind)&&!['press.spglobal.com','spglobal.com','www.spglobal.com'].includes(host))throw Error('Membership evidence must be from S&P DJI');
  if(kind==='security-identity'&&!['sec.gov','www.sec.gov'].includes(host))throw Error('Security identity evidence must be from the SEC');
  if(kind==='independent-corroboration'&&!['ishares.com','www.ishares.com','ssga.com','www.ssga.com','vanguard.com','www.vanguard.com'].includes(host))throw Error('Independent corroboration must be from an official index-fund provider');
  const note=String(row?.note||'').trim();if(note.length>1000)throw Error('Evidence note is too long');
  return{url:url.href,kind,publishedDate,effectiveDate,note};
 });
}
function cleanMember(row,knownCik){
 const symbol=c1IndexSymbol(String(row?.symbol||row?.ticker||'').trim().toUpperCase()),name=String(row?.name||row?.companyName||'').trim(),sector=canonicalSector(row?.sector),cik=String(row?.cik||knownCik||'').padStart(10,'0');
 if(!validSymbol(symbol)||!name||name.length>200||!sectors.has(sector)||!validCik(cik))throw Error('Every constituent needs a valid symbol, security name, sector, and ten-digit CIK');
 return{symbol,name,sector,cik};
}
function cleanSnapshot(snapshot,targetDate,baselineMembers){
 if(!snapshot||snapshot.asOfDate!==targetDate||!validDay(snapshot.asOfDate)||!Array.isArray(snapshot.members)||snapshot.members.length<490||snapshot.members.length>520)
  throw Error('The authoritative snapshot must be complete and dated for the current market session');
 const sourceUrl=checkedUrl(snapshot.sourceUrl);
 if(!['press.spglobal.com','spglobal.com','www.spglobal.com'].includes(sourceUrl.hostname.toLowerCase()))throw Error('A current constituent snapshot must be from S&P DJI');
 const priorCik=new Map(baselineMembers.map(row=>[row.symbol,row.cik]));
 const members=snapshot.members.map(row=>cleanMember(row,priorCik.get(c1IndexSymbol(String(row?.symbol||row?.ticker||'').trim().toUpperCase())))).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 if(new Set(members.map(row=>row.symbol)).size!==members.length)throw Error('Snapshot contains duplicate security symbols');
 return{asOfDate:snapshot.asOfDate,sourceUrl:sourceUrl.href,members};
}
function loadBaseline(receipt){
 const {id,observedAt:rawObservedAt,...content}=receipt||{};
 if(!receipt||receipt.contract!=='c1-fmp-index-evidence-v1'||!Array.isArray(receipt.members)||fmpIndexReceiptHash(content)!==id)
  throw Error('The last FMP membership receipt is unavailable or invalid');
 const observedAt=String(rawObservedAt||''),observedMs=Date.parse(observedAt),date=latestCompletedMarketSessionDay(new Date(observedAt));
 if(!Number.isFinite(observedMs)||!date)throw Error('The last FMP membership date is invalid');
 const members=receipt.members.map(row=>({symbol:c1IndexSymbol(row.symbol),name:String(row.name||row.companyName||row.symbol),sector:canonicalSector(row.sector),cik:String(row.cik||'').padStart(10,'0')})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 if(members.length<490||members.length>520||members.some(row=>!validSymbol(row.symbol)||!row.name||!sectors.has(row.sector)||!validCik(row.cik))||new Set(members.map(row=>row.symbol)).size!==members.length)
  throw Error('The last FMP membership baseline is incomplete');
 return{id:receipt.id,observedAt,date,members,changes:receipt.changes||[]};
}
function readEvidenceForChange(row,evidence){
 const matched=evidence.find(item=>item.kind==='sp500-change'&&item.url===row.sourceUrl&&item.publishedDate===row.announcedDate&&item.effectiveDate===row.effectiveDate);
 if(!matched)throw Error('Each proposed change needs matching official S&P announcement evidence and effective date');
}
function secIdentityEvidence(row,evidence){
 const matched=evidence.find(item=>item.kind==='security-identity'&&item.url===row.identityUrl);
 if(!matched)throw Error('Added securities need matching SEC identity evidence');
 const url=checkedUrl(matched.url),cik=row.cik;
 const pathCik=url.pathname.match(/\/Archives\/edgar\/data\/(\d+)/i)?.[1],queryCik=url.searchParams.get('CIK');
 if((pathCik&&String(pathCik).replace(/^0+/, '')!==String(BigInt(cik)))||(queryCik&&String(queryCik).replace(/^0+/, '')!==String(BigInt(cik)))||(!pathCik&&!queryCik))
  throw Error('SEC identity evidence must identify the same CIK as the proposed security');
}
function hasSecIdentityEvidence(cik,evidence){
 const expected=String(BigInt(cik));
 return evidence.some(item=>{
  if(item.kind!=='security-identity')return false;
  const url=checkedUrl(item.url);if(!['sec.gov','www.sec.gov'].includes(url.hostname.toLowerCase()))return false;
  const pathCik=url.pathname.match(/\/Archives\/edgar\/data\/(\d+)/i)?.[1],queryCik=url.searchParams.get('CIK');
  return (pathCik&&String(pathCik).replace(/^0+/, '')===expected)||(queryCik&&String(queryCik).replace(/^0+/, '')===expected);
 });
}
function diffMembers(before,after){
 const prior=new Map(before.map(row=>[row.symbol,row])),current=new Map(after.map(row=>[row.symbol,row]));
 const additions=[...current.values()].filter(row=>!prior.has(row.symbol)).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 const removals=[...prior.values()].filter(row=>!current.has(row.symbol)).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 const sectorChanges=[...current.values()].filter(row=>prior.has(row.symbol)&&prior.get(row.symbol).sector!==row.sector).map(row=>({symbol:row.symbol,from:prior.get(row.symbol).sector,to:row.sector})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 if([...current.values()].some(row=>prior.has(row.symbol)&&prior.get(row.symbol).cik!==row.cik))throw Error('Security identity changed under an existing ticker; provide an explicitly documented delist-and-relist transition');
 return{additions,removals,sectorChanges};
}
function validTransitions(changes,baselineDate,targetDate,evidence){
 if(!Array.isArray(changes)||changes.length>80)throw Error('Supply complete official change evidence');
 const normalized=changes.map(input=>{
  const symbol=c1IndexSymbol(String(input?.symbol||'').trim().toUpperCase()),action=String(input?.action||''),effectiveDate=String(input?.effectiveDate||''),announcedDate=String(input?.announcedDate||''),sourceUrl=checkedUrl(input?.sourceUrl).href;
  if(!validSymbol(symbol)||!['add','remove','sector'].includes(action)||!validDay(effectiveDate)||!validDay(announcedDate)||effectiveDate<=baselineDate||effectiveDate>targetDate||announcedDate>effectiveDate)
   throw Error('A change has an invalid identity, action, or effective date');
  const sector=action==='remove'?null:canonicalSector(input?.sector);
  if(action!=='remove'&&!sectors.has(sector))throw Error('Addition or sector change needs a valid S&P sector');
  const name=action==='add'?String(input?.name||'').trim():undefined,cik=action==='add'?String(input?.cik||'').padStart(10,'0'):undefined,identityUrl=action==='add'?checkedUrl(input?.identityUrl).href:undefined;
  if(action==='add'&&(!name||name.length>200||!validCik(cik)))throw Error('Added security needs a name and ten-digit CIK');
  const row={symbol,action,sector,effectiveDate,announcedDate,sourceUrl,...(action==='add'?{name,cik,identityUrl}:{})};
  readEvidenceForChange(row,evidence);if(action==='add')secIdentityEvidence(row,evidence);
  return row;
 });
 if(new Set(normalized.map(row=>row.effectiveDate+'|'+row.symbol+'|'+row.action)).size!==normalized.length)throw Error('Conflicting duplicate index changes');
 return normalized;
}
function applyChanges(baseMembers,changes){
 const state=new Map(baseMembers.map(row=>[row.symbol,{...row}])),ordered=changes.map((row,index)=>({row,index})).sort((a,b)=>a.row.effectiveDate.localeCompare(b.row.effectiveDate)||a.index-b.index).map(item=>item.row);
 const seen=new Set();
 for(const row of ordered){
  const key=row.effectiveDate+'|'+row.symbol+'|'+row.action;if(seen.has(key))throw Error('Conflicting duplicate index changes');seen.add(key);
  const current=state.get(row.symbol);
  if(row.action==='remove'){if(!current)throw Error('Removal conflicts with the last verified membership');state.delete(row.symbol);continue;}
  if(row.action==='add'){if(current)throw Error('Addition conflicts with the last verified membership');state.set(row.symbol,{symbol:row.symbol,name:row.name,sector:row.sector,cik:row.cik});continue;}
  if(row.action==='sector'){if(!current)throw Error('Sector change refers to a nonmember');state.set(row.symbol,{...current,sector:row.sector});continue;}
  throw Error('Unsupported index change action');
 }
 return [...state.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
}
async function readFmpBaseline({store,path}){
 const head=await store.read(path+'head.json');if(!head||head.record?.contract!=='c1-fmp-index-head-v1'||!/^[a-f0-9]{64}$/.test(head.record.id||''))throw Error('No verified FMP membership baseline is available');
 const observation=await store.read(path+'observations/'+head.record.observationId+'.json');
 if(!observation||fmpIndexReceiptHash(observation.record)!==head.record.observationId||observation.record.id!==head.record.id||observation.record.observedAt!==head.record.observedAt)throw Error('FMP membership observation identity is invalid');
 const saved=await store.read(path+'data/'+head.record.id+'.json');if(!saved||fmpIndexReceiptHash(saved.record)!==head.record.id)throw Error('FMP membership evidence identity is invalid');
 return loadBaseline({...saved.record,id:head.record.id,observedAt:head.record.observedAt});
}
function netEvents(before,after,transitions,targetDate,snapshotUrl){
 const diff=diffMembers(before,after),effective=new Map();for(const change of transitions)effective.set(change.action+'|'+change.symbol,change.effectiveDate);
 return{
  events:[...diff.additions.map(row=>({date:effective.get('add|'+row.symbol)||targetDate,symbol:row.symbol,action:'add',...(snapshotUrl?{sourceUrl:snapshotUrl}:{})})),...diff.removals.map(row=>({date:effective.get('remove|'+row.symbol)||targetDate,symbol:row.symbol,action:'remove',...(snapshotUrl?{sourceUrl:snapshotUrl}:{})}))],
  profiles:after.map(row=>({symbol:row.symbol,sector:row.sector,observedAt:null}))
 };
}
function makeProposal({input,baseline,now,targetDate}){
 if(!validDay(targetDate)||sessionTarget(now)!==targetDate)throw Error('Review is not for the current market session');
 const age=marketSessionDistance(baseline.date,targetDate);if(age===null||age>10)throw Error('FMP baseline is too old for a safe manual update');
 if(input?.completenessAttested!==true)throw Error('Confirm that the supplied snapshot or change evidence covers the complete official membership interval from the last FMP verification through this market session');
 const evidence=cleanEvidence(input?.evidence,targetDate);
 let transitions,proposed,snapshotUrl=null;
 if(input?.snapshot){
  const snapshot=cleanSnapshot(input.snapshot,targetDate,baseline.members);
  if(!evidence.some(row=>row.kind==='sp500-constituents'&&row.url===snapshot.sourceUrl&&row.publishedDate===targetDate&&row.effectiveDate===targetDate))throw Error('Snapshot needs current, matching S&P source evidence');
  transitions=validTransitions(input.changes||[],baseline.date,targetDate,evidence);
  proposed=snapshot.members;snapshotUrl=snapshot.sourceUrl;
  diffMembers(baseline.members,proposed);
  if(transitions.length){const replayed=applyChanges(baseline.members,transitions);if(!sameMembers(replayed,proposed))throw Error('Change evidence conflicts with the current constituent snapshot');}
 }else{
  transitions=validTransitions(input?.changes,baseline.date,targetDate,evidence);
  if(!transitions.length)throw Error('Supply a current official snapshot or at least one official index change');
  proposed=applyChanges(baseline.members,transitions);
 }
 const diff=diffMembers(baseline.members,proposed);
 for(const row of diff.additions){
  if(input?.snapshot&&!transitions.length){
   if(!hasSecIdentityEvidence(row.cik,evidence))throw Error('Every new security in a current snapshot needs matching SEC identity evidence');
  }else if(!transitions.some(change=>change.action==='add'&&change.symbol===row.symbol))throw Error('Snapshot addition lacks effective-dated official evidence');
 }
 if(!input?.snapshot||transitions.length){
  for(const row of diff.removals)if(!transitions.some(change=>change.action==='remove'&&change.symbol===row.symbol))throw Error('Snapshot removal lacks effective-dated official evidence');
  for(const row of diff.sectorChanges)if(!transitions.some(change=>change.action==='sector'&&change.symbol===row.symbol&&change.sector===row.to))throw Error('Sector change lacks effective-dated official evidence');
 }
 if(proposed.length<490||proposed.length>520)throw Error('Verified membership is outside the accepted constituent-count range');
 const net=netEvents(baseline.members,proposed,transitions,targetDate,snapshotUrl);
 return{contract:'c1-index-manual-proposal-v1',createdAt:now.toISOString(),targetDate,baselineId:baseline.id,baselineDate:baseline.date,baselineObservedAt:baseline.observedAt,
  completenessAttestation:{confirmed:true,from:baseline.date,through:targetDate,at:now.toISOString()},
  mode:input?.snapshot?(transitions.length?'snapshot-and-changes':'snapshot'):'changes',snapshotAsOfDate:input?.snapshot?.asOfDate||null,snapshotSourceUrl:snapshotUrl,additions:diff.additions,removals:diff.removals,sectorChanges:diff.sectorChanges,
  transitions,evidence,members:proposed,events:net.events,profiles:net.profiles};
}
function sameMembers(a,b){return a.length===b.length&&a.every((row,i)=>row.symbol===b[i].symbol&&row.name===b[i].name&&row.sector===b[i].sector&&row.cik===b[i].cik);}
function headRecord(record){return record&&record.contract==='c1-index-manual-head-v1'&&typeof record.updatedAt==='string';}
function summaryRecord(record,id,extra={}){
 const {members,...summary}=record;return{...summary,id,memberCount:Array.isArray(members)?members.length:0,...extra};
}
export function createC1ManualIndexMembershipService({store=storage,path=basePath(),fmpStore=store,fmpEvidencePath=fmpPath(),clock=()=>new Date()}={}){
 const eligibleFailure=health=>typeof health?.code==='string'&&(/^HTTP_[45]\d\d$/.test(health.code)||['TIMEOUT','NETWORK','NOT_CONFIGURED','COVERAGE','ARCHIVE_FORMAT','SOURCE_FORMAT','PUBLIC_COLLECTION'].includes(health.code));
 async function state(){const head=await store.read(path+'head.json');if(!head)return{etag:null,record:{contract:'c1-index-manual-head-v1',updatedAt:null,pendingId:null,approvedId:null,lastDecisionId:null}};if(!headRecord(head.record))throw Error('Manual index review state is invalid');return head;}
 async function putImmutable(id,record){const key=path+'records/'+id+'.json';try{await store.write(key,record);}catch(error){const old=await store.read(key);if(!old||digest(old.record)!==id)throw error;}}
 async function status(){
  const now=clock(),targetDate=sessionTarget(now),head=await state();let baseline=null,failure=null;
  try{baseline=await readFmpBaseline({store:fmpStore,path:fmpEvidencePath});}catch(error){failure=String(error?.message||'FMP receipt unavailable');}
  const healthRow=await fmpStore.read(fmpEvidencePath+'health.json').catch(()=>null),health=healthRow?.record;
  let pending=null,approved=null;
  if(head.record.pendingId){const saved=await store.read(path+'records/'+head.record.pendingId+'.json');if(saved&&digest(saved.record)===head.record.pendingId)pending=summaryRecord(saved.record,head.record.pendingId);}
  if(head.record.approvedId){const saved=await store.read(path+'records/'+head.record.approvedId+'.json');if(saved&&digest(saved.record)===head.record.approvedId&&saved.record.contract==='c1-index-manual-decision-v1'&&saved.record.action==='approved'){
   const proposal=await store.read(path+'records/'+saved.record.proposalId+'.json');if(proposal&&digest(proposal.record)===saved.record.proposalId)approved=summaryRecord(proposal.record,saved.record.proposalId,{approvedAt:saved.record.at,approvalId:head.record.approvedId,active:proposal.record.targetDate===targetDate&&health?.contract==='c1-index-notice-health-v1'&&health.status==='failed'&&Number.isFinite(Date.parse(health.at))&&sessionTarget(new Date(health.at))===targetDate&&eligibleFailure(health)});
  }}
  const history=[];let cursor=head.record.lastDecisionId;
  for(let i=0;i<20&&cursor;i++){
   const saved=await store.read(path+'records/'+cursor+'.json');if(!saved||digest(saved.record)!==cursor)break;
   history.push({...saved.record,id:cursor});cursor=saved.record.previousDecisionId||null;
  }
  return{targetDate,lastVerifiedMembershipDate:baseline?.date||null,lastFmpObservedAt:baseline?.observedAt||null,lastFmpReceiptId:baseline?.id||null,baselineUnavailableReason:failure,
   automationFailure:health?.contract==='c1-index-notice-health-v1'&&health.status==='failed'&&Number.isFinite(Date.parse(health.at))&&sessionTarget(new Date(health.at))===targetDate?{at:health.at,code:health.code||'UNKNOWN',source:health.sourceKind||null}:null,
   pending,approved,manualFallbackActive:!!approved?.active,history};
 }
 async function requireAutomationFailure(targetDate){
  const row=await fmpStore.read(fmpEvidencePath+'health.json'),health=row?.record,at=Date.parse(health?.at);
  if(health?.contract!=='c1-index-notice-health-v1'||health.status!=='failed'||!Number.isFinite(at)||sessionTarget(new Date(at))!==targetDate||!eligibleFailure(health))
   throw Error('Automated FMP membership verification has not failed for this market session. Reload status and retry after the recorded provider failure.');
  return health;
 }
 async function propose(input){
  const now=clock(),targetDate=sessionTarget(now);await requireAutomationFailure(targetDate);const baseline=await readFmpBaseline({store:fmpStore,path:fmpEvidencePath});
  const record=makeProposal({input,baseline,now,targetDate}),id=digest(record),current=await state();
  await putImmutable(id,record);
  const next={contract:'c1-index-manual-head-v1',updatedAt:now.toISOString(),pendingId:id,approvedId:null,lastDecisionId:current.record.lastDecisionId||null};
  await store.write(path+'head.json',next,current.etag);return{...record,id};
 }
 async function decide({proposalId,decision}){
  const now=clock(),targetDate=sessionTarget(now),current=await state();
  if(!['approve','reject'].includes(decision)||proposalId!==current.record.pendingId)throw Error('The pending membership proposal changed; reload before deciding');
  const saved=await store.read(path+'records/'+proposalId+'.json');if(!saved||digest(saved.record)!==proposalId||saved.record.contract!=='c1-index-manual-proposal-v1')throw Error('Pending proposal identity is invalid');
  const proposal=saved.record;
  if(decision==='approve'){
   if(proposal.targetDate!==targetDate)throw Error('Proposal is stale for the current market session');
   await requireAutomationFailure(targetDate);
   const baseline=await readFmpBaseline({store:fmpStore,path:fmpEvidencePath});if(baseline.id!==proposal.baselineId)throw Error('A newer FMP receipt conflicts with this proposal. Reconcile against the new receipt.');
  }
  const record={contract:'c1-index-manual-decision-v1',proposalId,action:decision==='approve'?'approved':'rejected',at:now.toISOString(),scope:'index-membership-only',previousDecisionId:current.record.lastDecisionId||null},id=digest(record);await putImmutable(id,record);
  const next={contract:'c1-index-manual-head-v1',updatedAt:now.toISOString(),pendingId:null,approvedId:decision==='approve'?id:null,lastDecisionId:id};
  await store.write(path+'head.json',next,current.etag);return{...record,id};
 }
 async function readApproved({now=clock(),targetDate=sessionTarget(now),compareMembers}={}){
  const head=await state(),decisionId=head.record.approvedId;if(!decisionId)return null;
  const saved=await store.read(path+'records/'+decisionId+'.json');if(!saved||digest(saved.record)!==decisionId||saved.record.contract!=='c1-index-manual-decision-v1'||saved.record.action!=='approved')throw Error('Manual approval identity is invalid');
  const proposalRow=await store.read(path+'records/'+saved.record.proposalId+'.json');if(!proposalRow||digest(proposalRow.record)!==saved.record.proposalId)throw Error('Approved proposal identity is invalid');
  const proposal=proposalRow.record;if(proposal.contract!=='c1-index-manual-proposal-v1'||proposal.targetDate!==targetDate||!Array.isArray(proposal.members))return null;
  await requireAutomationFailure(targetDate);
  const baseline=await readFmpBaseline({store:fmpStore,path:fmpEvidencePath});if(baseline.id!==proposal.baselineId)return null;
  if(compareMembers){
   const expected=proposal.members.map(row=>({symbol:c1IndexSymbol(row.symbol),sector:canonicalSector(row.sector)})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
   const actual=compareMembers.map(row=>({symbol:c1IndexSymbol(row.symbol),sector:canonicalSector(row.sector)})).sort((a,b)=>a.symbol.localeCompare(b.symbol));
   if(expected.length!==actual.length||expected.some((row,i)=>row.symbol!==actual[i].symbol||row.sector!==actual[i].sector))throw Error('FMP membership conflicts with the owner-confirmed snapshot');
  }
  return{contract:'c1-owner-verified-index-membership-v1',verifiedAt:saved.record.at,targetDate,baselineId:baseline.id,mode:proposal.mode,
   snapshotAsOfDate:proposal.snapshotAsOfDate||null,snapshotSourceUrl:proposal.snapshotSourceUrl||null,
   members:proposal.members.map(row=>({symbol:row.symbol,name:row.name,sector:row.sector,cik:row.cik})),transitions:proposal.transitions,
   events:proposal.events,profiles:proposal.profiles,priorFmpChanges:baseline.changes,sourceEvidence:proposal.evidence,approvalId:decisionId,proposalId:saved.record.proposalId};
 }
 return{status,propose,decide,readApproved};
}
const defaultService=()=>createC1ManualIndexMembershipService();
export async function readC1ManualIndexReviewStatus(){return defaultService().status();}
export async function proposeC1ManualIndexReview(input){return defaultService().propose(input);}
export async function decideC1ManualIndexReview(input){return defaultService().decide(input);}
export async function readApprovedC1ManualMembership(options={}){return defaultService().readApproved(options);}
export function c1ManualIndexTargetDate(now){return sessionTarget(now);}

