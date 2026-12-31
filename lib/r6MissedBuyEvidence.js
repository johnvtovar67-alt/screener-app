// Read-only candidate discovery from the server-retained checked-offer log.
// A retained offer is evidence of issuance, NOT evidence of nonexecution or
// current trading authority. Never use this module to authorize or record fills.
import {createHash} from 'node:crypto';
import {C1_R6_ENGINE,c1R6ScheduledF} from './c1WeeklyPolicy';
import {easternMarketClock,latestCompletedMarketSessionDay,marketSessionDistance,previousMarketSessionDay,isUsMarketSessionDay,marketExecutionState} from './marketSession';
import {nextC1PolicySession} from './c1AccountStockCooldown';
import {verifiedC1OpeningPriceBasis} from './c1OpeningPriceBasis';
import {c1WeeklyNativeQuoteValid} from './c1WeeklySource';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const isHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const whole=x=>Number.isSafeInteger(x)&&x>0;
const ticker=x=>typeof x==='string'&&/^[A-Z][A-Z0-9.\-]{0,14}$/.test(x)&&!['QQQ','SPY','CASH','SCHW','MSTR'].includes(x);
const validSession=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x&&isUsMarketSessionDay(x);
function fingerprintValid(object){
 if(!object||!isHash(object.fingerprint))return false;
 const {fingerprint,...body}=object;
 return hash(body)===fingerprint;
}
function nextOpening(formation){
 let d=formation;
 // Include the actual extra-review exceptions rather than add calendar days.
 for(let i=0;i<6;i++){d=nextC1PolicySession(d);if(c1R6ScheduledF(d))return nextC1PolicySession(d);}
 return null;
}
function validateEntry(entry,state){
 const p=entry?.recordingPlan,s=p?.researchFullWeeklyConstruction;
 if(entry?.contract!=='c1-issued-entry-log-v1'||entry.providerVerified!==true||p?.contract!=='c1-actual-account-opening-plan-v1'||
  p.recordingOnly!==true||p.executable!==false||p.providerVerified!==false||
  p.weeklyPolicy?.engine!==C1_R6_ENGINE||!validSession(entry.sourceSessionDate)||!validSession(entry.date)||
  !c1R6ScheduledF(entry.sourceSessionDate)||previousMarketSessionDay(entry.date)!==entry.sourceSessionDate||
  p.date!==entry.date||p.sourceSessionDate!==entry.sourceSessionDate||p.observedAt!==entry.issuedAt||
  !marketExecutionState(new Date(entry.issuedAt)).isOpen||easternMarketClock(new Date(entry.issuedAt))?.key!==entry.date||easternMarketClock(new Date(entry.validUntil))?.key!==entry.date||
  !(Date.parse(entry.issuedAt)<Date.parse(entry.validUntil))||entry.sourceReceipt?.observedAt!==entry.issuedAt||
  entry.sourceReceipt?.membershipCheckedTwice!==true||!verifiedC1OpeningPriceBasis(entry.sourceReceipt)||
  !Number.isSafeInteger(entry.accountRevision)||entry.accountRevision<0||!Array.isArray(entry.capacities)||!entry.capacities.length||
  !p.openingBooks||typeof p.openingBooks!=='object'||!s)return null;
 const retainedKey=JSON.stringify([entry.date,entry.sourceSessionDate,entry.accountRevision,entry.capacities.map(({order,filledBefore})=>[order?.id,order?.sleeve,order?.symbol,order?.reason,order?.shares,filledBefore])]);
 if(entry.key!==retainedKey)return null;
 const f=s.FSeal,d=s.DSeal;
 if(f?.contract!=='full-weekly-completed-F-seal-v1'||d?.contract!=='full-weekly-all-sleeve-D-seal-v1'||!fingerprintValid(f)||!fingerprintValid(d)||f.sourceDate!==entry.sourceSessionDate||f.openingDate!==entry.date||
  d.sourceDate!==f.sourceDate||d.openingDate!==f.openingDate||d.FSealSHA256!==f.fingerprint||f.review?.reviewComplete!==true||
  !Array.isArray(f.review.targetSymbols)||!Array.isArray(f.heldSymbols)||!Array.isArray(f.sleeves)||!Array.isArray(d.sleeves)||
  !Array.isArray(d.positiveDIntentTickerBlocks)||
  !state.FSeals?.some(row=>same(row,f))||!state.DSeals?.some(row=>same(row,d)))return null;
 const bindings=state.openingBindings?.filter(row=>row.openingDate===entry.date);
 if(bindings?.length!==1||bindings[0].DSealSHA256!==d.fingerprint||!isHash(bindings[0].sourceReceiptSHA256)||
  !isHash(bindings[0].nativeQuotesSHA256)||!Array.isArray(bindings[0].openingPrices)||!Array.isArray(bindings[0].openingNativeQuotes))return null;
 return {p,f,d,binding:bindings[0]};
}
function originalCandidate(entry,symbol,verified){
 const {p,f,d,binding}=verified;
 if(!ticker(symbol)||!f.review.targetSymbols.includes(symbol)||f.heldSymbols.includes(symbol)||
  f.review.q5?.reserve?.symbol===symbol||d.positiveDIntentTickerBlocks.includes(symbol)||
  entry.filledSymbolBefore?.[symbol]!==0||Object.values(p.openingBooks).some(book=>!book?.positions||Object.hasOwn(book.positions,symbol)))return null;
 const rows=entry.capacities.filter(row=>row?.order?.symbol===symbol),seen=new Set();
 if(!rows.length)return null;
 for(const {order,filledBefore} of rows){
  const proof=order.fullWeeklyPurchase,intent=proof?.FIntent,
   fSleeve=f.sleeves.find(row=>row.sleeve===order.sleeve),
   dSleeve=d.sleeves.find(row=>row.sleeve===order.sleeve);
  if(!order.id||seen.has(order.id)||!Object.hasOwn(p.openingBooks,order.sleeve)||order.side!=='buy'||order.date!==entry.date||
   order.condition||order.recordingOnly===true||!['Buy','Strong Buy'].includes(order.reason)||!whole(order.shares)||filledBefore!==0||
   !positive(order.estimatedPrice)||proof?.contract!=='fresh-full-weekly-D-buy-authority-v1'||proof.existingEpisodeId!==null||
   !fingerprintValid(intent)||intent.contract!=='fresh-full-weekly-F-intent-v1'||intent.sourceDate!==f.sourceDate||intent.openingDate!==f.openingDate||
   intent.symbol!==symbol||intent.sleeve!==order.sleeve||!fSleeve?.unsizedIntents?.some(row=>same(row,intent))||
   dSleeve?.contract!=='full-weekly-frozen-D-sleeve-target-v1'||!fingerprintValid(dSleeve)||dSleeve.status!=='KNOWN'||dSleeve.FSealSHA256!==f.fingerprint||
   proof.DReferenceSHA256!==dSleeve.fingerprint)return null;
  seen.add(order.id);
 }
 const prices=binding.openingPrices.filter(row=>Array.isArray(row)&&row[0]===symbol),quotes=binding.openingNativeQuotes.filter(row=>row.symbol===symbol);
 if(prices.length!==1||quotes.length!==1||!c1WeeklyNativeQuoteValid(quotes[0],entry.date)||
  quotes[0].nativeUnitsQualified!==true||!positive(prices[0][1])||prices[0][1]!==quotes[0].open)return null;
 const shares=rows.reduce((sum,row)=>sum+row.order.shares,0);
 if(!whole(shares))return null;
 return {symbol,sleeve:rows[0].order.sleeve,originalOrderIds:rows.map(row=>row.order.id),sourceDate:entry.sourceSessionDate,openingDate:entry.date,issuedAt:entry.issuedAt,
  originalOpeningPrice:prices[0][1],originalApprovedShares:shares,issuanceIdentity:hash([entry.key,entry.issuedAt,entry.sourceReceipt,symbol,rows]),
  nativeOpeningIdentity:hash([binding.DSealSHA256,quotes[0]]),formationIdentity:f.fingerprint};
}
const output=(status,reason,candidates=[])=>({contract:'r6-missed-buy-discovery-v1',status,reason,candidates,observationOnly:true,tradeAuthorized:false});
// Call ONLY with the decoded server-saved account and its current derived
// decision. Never feed client JSON or a generated carry record as proof.
// Absence of a recorded fill is not a broker-confirmed absence of a fill.
export function discoverR6MissedBuyCandidates({savedAccount,decision,now=new Date()}={}){
 const a=savedAccount,today=easternMarketClock(now)?.key,completed=latestCompletedMarketSessionDay(now),state=a?.weeklyState;
 if(a?.contract!=='c1-private-account-v1'||a.weeklyPolicy?.contract!==C1_R6_ENGINE||
  state?.contract!=='c1-r6-durable-account-state-v1'||!Number.isSafeInteger(a.revision)||
  decision?.current!==true||decision.revision!==a.revision||decision.sourceSessionDate!==completed||!Array.isArray(decision.positions)||
  !Array.isArray(a.records)||decision.positions.some(p=>!p||typeof p.symbol!=='string'||!Number.isSafeInteger(p.shares)||p.shares<0)||!validSession(today))return output('WAIT','Current saved R6 ownership and completed source are required.');
 if(!Array.isArray(a.issuedC1Entries)||!a.issuedC1Entries.length)return output('NONE','No retained originally checked purchase is available.');
 const {stateSHA256,...stateBody}=state;
 if(!isHash(stateSHA256)||hash(stateBody)!==stateSHA256||!Array.isArray(state.FSeals)||!Array.isArray(state.DSeals)||!Array.isArray(state.openingBindings))return output('WAIT','Original weekly source evidence is incomplete.');
 const candidates=new Map(),ambiguities=new Set(),activity=[...a.records,...(a.intradayActivity?[a.intradayActivity]:[])];
 if(activity.some(record=>!validSession(record?.date)||!Array.isArray(record.fills)))return output('WAIT','Saved activity evidence is incomplete.');
 for(const entry of a.issuedC1Entries){
  if(!validSession(entry?.date)||entry.date>=today||!validSession(entry.sourceSessionDate)||entry.accountRevision>a.revision)continue;
  const expiry=nextOpening(entry.sourceSessionDate),age=marketSessionDistance(entry.date,today);
  if(!expiry||today>=expiry||!Number.isSafeInteger(age)||age<1||age>4)continue;
  const proof=validateEntry(entry,state);
  if(!proof)continue;
  for(const symbol of new Set(entry.capacities.map(row=>row?.order?.symbol))){
   const c=originalCandidate(entry,symbol,proof);
   if(!c||decision.positions.some(position=>position.symbol===symbol&&position.shares!==0))continue;
   // Fail on any recorded transaction since the opening, including a fill
   // under another order ID or after the initial recommendation expired.
   if(activity.some(record=>record.date>=entry.date&&(!Array.isArray(record.fills)||record.fills.some(fill=>fill.symbol===symbol))))continue;
   const key=entry.date+':'+symbol;
   const old=candidates.get(key);
   if(old&&(old.nativeOpeningIdentity!==c.nativeOpeningIdentity||old.formationIdentity!==c.formationIdentity)){ambiguities.add(key);continue;}
   // Repeated snapshots must never combine quantities. Keep the first issued
   // snapshot (or the smaller quantity in an equal-timestamp tie).
   if(!old||c.issuedAt<old.issuedAt||c.issuedAt===old.issuedAt&&c.originalApprovedShares<old.originalApprovedShares)
    candidates.set(key,{...c,expiresAtOpening:expiry,ageSessions:age,status:'NEEDS_OWNER_CONFIRMATION',
     message:'Originally checked buy; no saved fill found. Confirm that nothing filled and no broker order is pending before any fresh review.'});
  }
 }
 const found=[...candidates].filter(([key])=>!ambiguities.has(key)).map(([,c])=>c);
 return output(found.length?'NEEDS_OWNER_CONFIRMATION':'NONE',found.length?'Prior checked offers require owner confirmation; no new purchase is authorized.':'No verifiable missed ordinary weekly purchase in the current review cycle.',found);
}
