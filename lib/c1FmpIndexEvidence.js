import {createHash} from 'node:crypto';
import {fetchFmpResponse,readFmpJsonResponse,fmpApiKey} from './fmpTransport';
import {c1IndexSymbol,c1IndexSector,c1RequiredIndexProfiles,normalizeFmpIndexChanges,reconcileFmpIndexMembership} from './c1FmpIndexMembership';
import {easternMarketClock,latestCompletedMarketSessionDay} from './marketSession';

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validSymbol=s=>typeof s==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(s);
const validDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&
 Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const failure=code=>Object.assign(Error('FMP index evidence unavailable'),{indexSourceCode:code});

export async function collectFmpIndexEvidence({now=()=>new Date(),apiKey=fmpApiKey({allowLegacy:true}),fetcher=fetch,profileSymbols=[]}={}){
 if(!apiKey)throw failure('NOT_CONFIGURED');
 async function request(endpoint,params={}){
  let response;
  try{
   const url=new URL('https://financialmodelingprep.com/stable/'+endpoint);
   for(const [k,v]of Object.entries(params))url.searchParams.set(k,v);
   url.searchParams.set('apikey',apiKey);
   response=await fetchFmpResponse(url.toString(),{cache:'no-store',signal:AbortSignal.timeout(10000)},{fetcher});
  }catch{throw failure('NETWORK');}
  if(!response?.ok)throw failure(Number.isInteger(response?.status)?'HTTP_'+response.status:'NETWORK');
  let body;try{body=await readFmpJsonResponse(response);}catch{throw failure('SOURCE_FORMAT');}
  const rows=Array.isArray(body)?body:body?.historical;
  if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw failure('SOURCE_FORMAT');
  return rows;
 }
 const [current,history]=await Promise.all([request('sp500-constituent'),request('historical-sp500-constituent')]);
 if(current.length<490||current.length>520)throw failure('COVERAGE');
 const members=current.map(r=>({symbol:c1IndexSymbol(r?.symbol),sector:c1IndexSector(r?.sector),
  cik:/^\d{1,10}$/.test(String(r?.cik||''))?String(r.cik).padStart(10,'0'):null}))
  .sort((a,b)=>String(a.symbol).localeCompare(String(b.symbol)));
 if(members.some(r=>!validSymbol(r.symbol)||typeof r.sector!=='string'||!r.sector||!r.cik)||
  new Set(members.map(r=>r.symbol)).size!==members.length)throw failure('COVERAGE');
 const changes=history.map(r=>{
  if(!validDay(r?.date))throw failure('SOURCE_FORMAT');
  const tick=s=>validSymbol(s)?c1IndexSymbol(s):null;
  return {date:r.date,addedTicker:tick(r.addedTicker),removedTicker:tick(r.removedTicker),
   changeType:['addition','removal','replacement'].includes(r.changeType)?r.changeType:null};
 }).sort((a,b)=>a.date.localeCompare(b.date)||String(a.addedTicker).localeCompare(String(b.addedTicker))||
  String(a.removedTicker).localeCompare(String(b.removedTicker)));
 if(profileSymbols.length>30||profileSymbols.some(s=>!validSymbol(s)))throw failure('COVERAGE');
 const profiles=[];
 for(let i=0;i<profileSymbols.length;i+=4){
  const batch=await Promise.all(profileSymbols.slice(i,i+4).map(async s=>{
   const provider=({'BRK.B':'BRK-B','BF.B':'BF-B'}[s]||s);
   const rows=await request('profile',{symbol:provider}),r=rows[0],member=members.find(m=>m.symbol===s);
   if(rows.length!==1||c1IndexSymbol(r?.symbol)!==s||!member||c1IndexSector(r.sector)!==member.sector||
    (r.cik&&String(r.cik).padStart(10,'0')!==member.cik))throw failure('COVERAGE');
   return {symbol:s,sector:member.sector,observedAt:now().toISOString()};
  }));profiles.push(...batch);
 }
 const observedAt=now().toISOString();
 return {contract:'c1-fmp-index-evidence-v1',observedAt,members,changes,profiles,
  currentResponseSHA256:digest(current),historicalResponseSHA256:digest(history)};
}

export function reconcileCollectedFmpIndex({receipt,baseline,members,date,sealedBaseline,now=new Date(),formation=false}){
 const at=Date.parse(receipt?.observedAt),clock=easternMarketClock(now);
 if(receipt?.contract!=='c1-fmp-index-evidence-v1'||!Number.isFinite(at)||at>+now||+now-at>120000||
  !clock||date!==(formation?latestCompletedMarketSessionDay(now):clock.key)||!Array.isArray(receipt.members))throw failure('COVERAGE');
 const observed=new Map(receipt.members.map(r=>[r.symbol,r.sector]));
 if(observed.size!==members.length||members.some(r=>observed.get(c1IndexSymbol(r.symbol))!==c1IndexSector(r.sector)))
  throw failure('COVERAGE');
 const from=sealedBaseline?.date&&sealedBaseline.date<baseline.date?sealedBaseline.date:baseline.date;
 const events=normalizeFmpIndexChanges(receipt.changes,{from,to:date});
 const result=reconcileFmpIndexMembership({baseline,members,events,date,profiles:receipt.profiles,sealedBaseline,now,formation});
 result.evidence.push({source:'FMP membership receipt',observedAt:receipt.observedAt,
  currentResponseSHA256:receipt.currentResponseSHA256,historicalResponseSHA256:receipt.historicalResponseSHA256});
 return result;
}
export const requiredFmpIndexProfiles=c1RequiredIndexProfiles;
export const fmpIndexReceiptHash=digest;
