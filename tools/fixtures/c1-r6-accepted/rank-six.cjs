'use strict';
// Only completed-F construction. No D prices, account or terminal support input.
const {reviewF:originalAReview}=require('../c1-full-weekly-native-candidate-20261130/full_weekly_signal_v3.cjs');
const crypto=require('node:crypto'),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const IDS=['base','cooldown15','sector40'];
function nativeFact(frame,symbol,nativeQuoteValid){
 const rows=frame.prices.filter(r=>r.symbol===symbol);if(rows.length>1)throw Error('Duplicate genuine F native symbol');
 const q=rows[0];if(!q)return {status:'UNKNOWN',allowed:false,reason:'F-native-row-missing'};
 if(['date','asOf'].some(k=>Object.hasOwn(q,k)&&(typeof q[k]!=='string'||q[k].slice(0,10)!==frame.date)))return {status:'UNKNOWN',allowed:false,reason:'F-native-date-contradiction'};
 const flags=['nativeQualified','nativeUnitsQualified','tradeObserved'];
 if(flags.some(k=>q[k]===false))return {status:'UNKNOWN',allowed:false,reason:'F-native-verification-or-observation-unqualified'};
 if(flags.some(k=>typeof q[k]!=='boolean'))return {status:'UNKNOWN',allowed:false,reason:'F-native-date-local-flag-missing'};
 if(!nativeQuoteValid(q,frame.date))return {status:'UNKNOWN',allowed:false,reason:'F-native-true-flags-with-invalid-OHLC-volume'};
 return {status:'KNOWN_TRUE',allowed:true,reason:null,close:q.close};
}
function hardFact(raw,quote,configs,entrySignalQualifies,observedDollarVolume){
 if(!raw||!quote.allowed)return {status:!raw?'UNKNOWN':'NOT_EVALUATED',allowed:false,reason:!raw?'F-native-source-signal-missing':null};
 // researchNativePrice can have a cached null from whole action-snapshot
 // availability. This declared F-only clone binds the minimum-price input to
 // the genuine date-local close; the original D signal/entry flag is untouched.
 if(raw.researchNativePrice!=null&&!Number.isFinite(raw.researchNativePrice))return {status:'UNKNOWN',allowed:false,reason:'F-malformed-cached-native-anchor'};
 if(Number.isFinite(raw.researchNativePrice)&&raw.researchNativePrice!==quote.close)return {status:'UNKNOWN',allowed:false,reason:'F-finite-native-anchor-contradiction'};
 const input={...raw,researchNativePrice:quote.close},timing=input.entryTiming||{},factors=input.researchFactors||{},missing=[];
 for(const id of IDS){const c=configs[id];if(!c||c.researchSignalSource!=='price-only'||c.minimumResearchFactorCoverage!==0||c.requireEntryTimingPass!==false||c.requireTrendAlignment!==false||c.requireRelativeStrength!==false)throw Error('Exact frozen hard-input profile required');
  if(timing.available!==true)missing.push(id+':entryTiming.available');
  if(c.requireLiquidityPass&&typeof timing.liquidityPass!=='boolean')missing.push(id+':liquidityPass');
  if(Number.isFinite(c.minimumAverageDollarVolume)&&!Number.isFinite(observedDollarVolume(input))&&!(Number.isFinite(timing.averageDollarVolume20)&&timing.averageDollarVolume20>=0))missing.push(id+':original-dollar-volume');
  if(Number.isFinite(c.maxVolatility60Pct)&&(!Number.isFinite(factors.volatility60Pct)||factors.volatility60Pct<0))missing.push(id+':volatility60Pct');
 }
 const allowedByConfig=Object.fromEntries(IDS.map(id=>[id,entrySignalQualifies(input,configs[id])]));
 return {status:missing.length?'UNKNOWN':Object.values(allowedByConfig).every(Boolean)?'KNOWN_TRUE':'KNOWN_FALSE',allowed:!missing.length&&Object.values(allowedByConfig).every(Boolean),reason:missing.length?'F-required-hard-facts-unavailable':null,missing:[...new Set(missing)],allowedByConfig,rawSignalSHA256:hash(raw),FOnlyHardInputSHA256:hash(input),nativeClose:quote.close};
}
function reviewRankSixF({frame,feature,heldSymbols=[],nativeFrame,configs,nativeQuoteValid,entrySignalPool,entrySignalQualifies,observedDollarVolume,sectorOf}){
 if(nativeFrame?.date!==frame?.date||!Array.isArray(nativeFrame.prices)||typeof nativeQuoteValid!=='function'||typeof entrySignalPool!=='function'||typeof entrySignalQualifies!=='function'||typeof observedDollarVolume!=='function'||typeof sectorOf!=='function')throw Error('Original genuine same-F native and hard-source capabilities required');
 const base=originalAReview({frame,feature,heldSymbols}),held=new Set(heldSymbols),blocked=new Set(IDS.flatMap(id=>configs[id].blockedSymbols||[]));
 const peers=feature.rows.filter(r=>r.H60Allowed&&r.formation?.available===true&&r.originalMomentum.available===true).map(r=>({symbol:r.symbol,MOM:r.originalMomentum.value})).sort((a,b)=>b.MOM-a.MOM||(a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0));
 if(hash(peers.map(r=>r.symbol))!==base.publicMOMOrderSHA256)throw Error('Unchanged original A/MOM order required before feasible filtering');
 const pools=Object.fromEntries(IDS.map(id=>[id,new Map(entrySignalPool(nativeFrame,configs[id]).map(r=>[r.symbol,r]))])),facts=[],unknown=[...base.unknownEvidence];
 for(const peer of peers){
  let n,h,sector=null;
  if(blocked.has(peer.symbol)){n={status:'NOT_EVALUATED',allowed:false};h={status:'KNOWN_FALSE',allowed:false,reason:'original-static-blocked-symbol'};}
  else{n=nativeFact(nativeFrame,peer.symbol,nativeQuoteValid);const signals=IDS.map(id=>pools[id].get(peer.symbol));
   if(signals.some(r=>!r)||signals.some(r=>hash(r)!==hash(signals[0])))h={status:'UNKNOWN',allowed:false,reason:'F-native-hard-signal-pool-unavailable-or-inconsistent'};
   else h=hardFact(signals[0],n,configs,entrySignalQualifies,observedDollarVolume);
   if(signals[0])sector=sectorOf(signals[0]);
   if(held.has(peer.symbol)&&(n.status==='UNKNOWN'||h.status==='UNKNOWN'))unknown.push({symbol:peer.symbol,reason:'held-F-hard-or-native-facts-unknown',nativeReason:n.reason,hardReason:h.reason,missing:h.missing||[]});
  }
  facts.push({...peer,native:n,hard:h,sector,staticBlocked:blocked.has(peer.symbol),eligible:n.allowed&&h.allowed});
 }
 const eligible=facts.filter(r=>r.eligible),selected=[],sectors=new Set(),selectedSymbols=new Set(),retainedSymbols=[];let sectorSkipped=0;
 for(const id of IDS)if(configs[id].rankedExitBuffer!==6)throw Error('Exact inherited rankedExitBuffer6 required');
 const ranked=eligible.map((r,index)=>({...r,eligibleRank:index+1})),retainedCandidates=ranked.filter(r=>held.has(r.symbol)&&r.eligibleRank<=6);
 function choose(row,retained){if(selected.length===3||selectedSymbols.has(row.symbol))return;if(sectors.has(row.sector)){sectorSkipped++;return;}selected.push(row);sectors.add(row.sector);selectedSymbols.add(row.symbol);if(retained)retainedSymbols.push(row.symbol);}
 for(const row of retainedCandidates)choose(row,true);
 for(const row of ranked)choose(row,false);
 const complete=unknown.length===0,unknownPeers=facts.filter(r=>r.native.status==='UNKNOWN'||r.hard.status==='UNKNOWN');
 const targetRows=complete?selected.map(r=>({symbol:r.symbol,MOM:r.MOM,sector:r.sector,FNativeEvidence:r.native,FHardEvidence:r.hard})):[];
 return {...base,contract:'F-known-feasible-rank-six-retention-weekly-review-v1',reviewComplete:complete,status:complete?'KNOWN':'UNKNOWN',knownEmpty:complete&&selected.length===0&&unknownPeers.length===0,targetRows,targetSymbols:targetRows.map(r=>r.symbol),unknownEvidence:unknown,
  rankRetentionConstruction:{contract:'genuine-F-held-rank-six-retention-v1',enabled:true,retentionRank:6,oneBasedRanksBeforeSectorSelection:true,genuineCompletedFHeldSymbols:[...held].sort(),eligibleHeldRanks:ranked.filter(r=>held.has(r.symbol)).map(r=>({symbol:r.symbol,rank:r.eligibleRank,sector:r.sector})),retainedSymbols:complete?retainedSymbols:[],selectedTargetRanks:complete?targetRows.map(r=>({symbol:r.symbol,rank:ranked.find(q=>q.symbol===r.symbol).eligibleRank,selection:retainedSymbols.includes(r.symbol)?'F-held-within-rank-six':'original-full-eligible-traversal'})):[],nonRetainedHeldIncludedInFreshTraversal:true,noDOutcomeInputs:true},
  feasibleConstruction:{contract:'F-only-original-hard-and-distinct-sector-construction-v1',originalAOrderSHA256:base.publicMOMOrderSHA256,eligibilityFactsSHA256:hash(facts),eligibleOrderSHA256:hash(eligible.map(r=>r.symbol)),originalAPeerCount:peers.length,knownEligiblePeers:eligible.length,unknownPeersWithheld:unknownPeers.length,knownRejectedPeers:facts.filter(r=>!r.eligible&&!unknownPeers.includes(r)).length,staticBlockedPeers:facts.filter(r=>r.staticBlocked).length,sectorSkippedEligiblePeers:sectorSkipped,selectedSectors:targetRows.map(r=>r.sector),witnesses:facts.filter(r=>!r.eligible).slice(0,8),originalComposedPredicateAndThresholdsUnchanged:true,FNativeEntryCombinedFlagNotUsed:true,FOnlyNativeCloseHardInput:true,dynamicAccountStateNotUsed:true,dynamicAccountStateNotUsedScope:'Eligibility excludes dynamic account permissions; retention uses only completed-F held membership',DPricesNotUsed:true,futureSupportInventoryNotUsed:true}};
}
module.exports={reviewRankSixF,nativeFact,hardFact};
