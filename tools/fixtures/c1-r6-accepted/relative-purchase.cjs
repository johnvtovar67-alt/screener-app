// Negative purchase masks only. No scores, prices, targets, exits or cash math.
const fs=require('node:fs'),crypto=require('node:crypto');
const ORIGINAL='/workspace/private-research/c1-monday-multiple-scenarios-20261128/entry_only_masks.cjs';
const ORIGINAL_SHA='d10e45197f439f1c1f5f2548405da496a5147ebeff711c597b581f7608ec59cf';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
if(sha(fs.readFileSync(ORIGINAL))!==ORIGINAL_SHA)throw Error('Original canonical whole-account ownership guard changed');
const {heldFromBooks}=require(ORIGINAL);
const HORIZONS=Object.freeze({positiveRelative20:20,positiveRelative60:60});
const STALE=['stale','staleFallback','staleVerification','clientSnapshotFallback','dataFeedSnapshotStale'];
const copy=structuredClone,finite=x=>typeof x==='number'&&Number.isFinite(x);
function sourceSignal(frame,symbol){
 // This hypothesis consumes PUBLIC source timing only. A held name outside
 // membership stays unknown even if an auxiliary holding row has numbers.
 if(!frame.universeSymbols.includes(symbol))return null;
 for(const field of ['signals','positionSignals']){
  const rows=(frame[field]||[]).filter(r=>r.symbol===symbol);
  if(rows.length)return rows.length===1?{row:rows[0],field}:null;
 }return null;
}
function freshAt(value,date,decisionAt){
 if(!value||typeof value!=='object'||STALE.some(k=>value[k]===true)||value.current===false||value.freshness?.stale===true)return false;
 for(const k of ['date','asOf','sourceSessionDate'])if(Object.hasOwn(value,k)&&value[k]!=null&&(typeof value[k]!=='string'||value[k].slice(0,10)!==date))return false;
 for(const k of ['availableAt','marketAvailableAt'])if(Object.hasOwn(value,k)&&(typeof value[k]!=='string'||!value[k].trim()||!Number.isFinite(Date.parse(value[k]))||Date.parse(value[k])>Date.parse(decisionAt)))return false;
 return true;
}
function relativeFacts({frame,symbol,horizon}={}){
 const chosen=sourceSignal(frame,symbol),signal=chosen?.row,timing=signal?.entryTiming||signal?.recommendation?.entryTiming;
 const date=frame.date,keys={stock:`stockReturn${horizon}`,spy:`spyReturn${horizon}`,qqq:`qqqReturn${horizon}`,alphaSpy:`alpha${horizon}VsSpy`,alphaQqq:`alpha${horizon}VsQqq`};
 const values=Object.fromEntries(Object.entries(keys).map(([key,field])=>[key,finite(timing?.[field])?timing[field]:null]));
 const allFinite=Object.values(keys).every(key=>finite(timing?.[key]));
 const arithmeticIdentity=allFinite&&timing[keys.alphaSpy]===timing[keys.stock]-timing[keys.spy]&&timing[keys.alphaQqq]===timing[keys.stock]-timing[keys.qqq];
 const sourceFresh=freshAt(signal,date,frame.decisionAt),timingFresh=freshAt(timing,date,frame.decisionAt);
 const symbolMatches=Boolean(timing&&!Object.hasOwn(timing,'symbol')||timing?.symbol===symbol);
 const available=Boolean(timing?.available===true&&timing?.relativeStrengthVerified===true&&timing?.asOf===date&&symbolMatches&&sourceFresh&&timingFresh&&allFinite&&arithmeticIdentity);
 const allowed=available&&values.alphaSpy>0&&values.alphaQqq>0;
 return {symbol,sourceDate:date,horizonSessions:horizon,signalField:chosen?.field||null,available,allowed,
  reason:allowed?null:available?`research-benchmark-relative${horizon}-not-positive`:`research-benchmark-relative${horizon}-evidence-unavailable`,
  timingAvailable:timing?.available===true,relativeStrengthVerified:timing?.relativeStrengthVerified===true,timingAsOf:typeof timing?.asOf==='string'?timing.asOf:null,
  sourceFresh,timingFresh,symbolMatches,allFinite,arithmeticIdentity,fields:keys,values,
  units:'Original simple trailing return PERCENT values; alphas are PERCENTAGE-POINT stock-minus-benchmark differences',
  dateProvenance:'Original accepted compiler F context and explicit signal/timing checks; no new independent benchmark-history receipt'};
}
function createRelativePurchaseMask({scenario,sourceLoader,historyTR}={}){
 if(!Object.hasOwn(HORIZONS,scenario))throw Error('Only the two fixed purchase horizons are allowed');
 const horizon=HORIZONS[scenario];if(!sourceLoader||!Array.isArray(historyTR))throw Error('One fixed20/60 purchase scenario and original accepted source required');
 const identity=sourceLoader.identity();if(identity.sourceCommit!=='41a8a08c85081f91319bd4b8140f404b4e59352f')throw Error('Original accepted source loader required');
 const {marketSessionDistance}=sourceLoader.load('lib/marketSession.js');
 const dates=new Map();for(let i=0;i<historyTR.length;i++){const frame=historyTR[i];if(dates.has(frame.date)||i&&frame.date<=historyTR[i-1].date)throw Error('Unique ordered original source frames required');dates.set(frame.date,frame);}
 function forReview({sourceDate,openingDate,phase,books,bookOrigin,sourceFrame}={}){
  if(!['R1','R2'].includes(phase)||!(sourceDate<openingDate)||marketSessionDistance(sourceDate,openingDate)!==1||bookOrigin!==(phase==='R1'?'canonical-before-books':'canonical-confirmed-R1-activityFacts.books'))throw Error('Exact prior completed close/current confirmed review boundary required');
  const original=dates.get(sourceDate),frame=sourceFrame||original;
  if(!original||frame?.date!==sourceDate||frame.decisionAt!==original.decisionAt||!Number.isFinite(Date.parse(frame.decisionAt))||frame.decisionAt.slice(0,10)!==sourceDate||!Array.isArray(frame.universeSymbols)||!Array.isArray(frame.positionSignals))throw Error('Genuine accepted same-F source frame required');
  for(const field of ['universeSymbols','signals','positionSignals'])if(frame[field]!==original[field])throw Error('Original public source arrays must remain unchanged; only genuine pure-held auxiliary context may be added');
  const held=heldFromBooks(books),symbols=[...new Set([...frame.universeSymbols,...held])].sort(),blocks={},evidence=[];
  if(new Set(frame.universeSymbols).size!==frame.universeSymbols.length)throw Error('Unique original intended member labels required');
  for(const symbol of symbols){const facts=relativeFacts({frame,symbol,horizon});evidence.push({...facts,currentlyHeld:held.has(symbol)});if(!facts.allowed)blocks[symbol]=facts.reason;}
  return {blocks,receipt:{contract:'benchmark-relative-all-purchase-restriction-v1',scenario,phase,openingDate,sourceDate,horizonSessions:horizon,
   scopeApplied:'ALL Buy and Add purchases, including held completion Adds; original targets remain pending and unchanged',
   bookOrigin,heldSymbols:[...held].sort(),sourceFactsSHA256:sha(JSON.stringify(evidence)),purchaseEvidence:copy(evidence),withheldSymbols:Object.keys(blocks).sort(),
   originalRankingAndExitRulesChanged:false,originalPurchaseGatesRetained:true,originalTargetsRewritten:false,futureOpeningCloseRead:false}};
 }
 return {forReview,identity:()=>({contract:'fixed-benchmark-relative-all-purchase-negative-mask-v1',scenario,horizonSessions:horizon,originalSourceCommit:identity.sourceCommit,
  sourceTimingFields:'Original accepted entryTiming; relativeStrengthVerified is availability only, not positivity',allBuyAddPurchasesRestricted:true,rankingExitOrTargetViewsChanged:false})};
}
module.exports={createRelativePurchaseMask,relativeFacts,heldFromBooks,sourceSignal,freshAt,HORIZONS,ORIGINAL,ORIGINAL_SHA};
