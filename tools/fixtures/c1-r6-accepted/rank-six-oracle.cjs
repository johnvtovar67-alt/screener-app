'use strict';
// Independent selector readback: unchanged public-A oracle + original hard
// function. This file never imports the proposed selector or account engine.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {originalPublicA}=require('../c1-full-weekly-native-candidate-20261130/audit_full_weekly_entries_v4.cjs');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),IDS=['base','cooldown15','sector40'];
function independentRankSixF({frame,feature,nativeFrame,heldSymbols=[],configs,nativeQuoteValid,entrySignalPool,entrySignalQualifies,observedDollarVolume,sectorOf}){
 const base=originalPublicA(frame,feature,new Set(heldSymbols));assert.equal(nativeFrame.date,frame.date);
 const ordered=feature.rows.filter(r=>r.H60Allowed&&r.formation?.available&&r.originalMomentum.available).map(r=>({symbol:r.symbol,MOM:r.originalMomentum.value}));ordered.sort((a,b)=>b.MOM-a.MOM||(a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0));assert.equal(hash(ordered.map(r=>r.symbol)),base.orderDigest);
 const blocked=new Set(IDS.flatMap(s=>configs[s].blockedSymbols||[])),held=new Set(heldSymbols),quotes=new Map();for(const q of nativeFrame.prices){assert(!quotes.has(q.symbol));quotes.set(q.symbol,q);}
 const signals=Object.fromEntries(IDS.map(id=>[id,new Map(entrySignalPool(nativeFrame,configs[id]).map(r=>[r.symbol,r]))]));let unverified=0,rejected=0,staticBlocked=0;const eligible=[],heldUnknown=[];
 for(const row of ordered){
  if(blocked.has(row.symbol)){staticBlocked++;rejected++;continue;}
  const q=quotes.get(row.symbol),n=Boolean(q&&!['date','asOf'].some(k=>Object.hasOwn(q,k)&&(typeof q[k]!=='string'||q[k].slice(0,10)!==frame.date))&&['nativeQualified','nativeUnitsQualified','tradeObserved'].every(k=>q[k]===true)&&nativeQuoteValid(q,frame.date));
  let unknown=!n,hardAllowed=false,sector=null;const originals=IDS.map(id=>signals[id].get(row.symbol));
  if(originals.some(s=>!s)||originals.some(s=>hash(s)!==hash(originals[0])))unknown=true;
  else{
   const raw=originals[0];sector=sectorOf(raw);
   if(n){
    const anchor=raw.researchNativePrice;
    if(anchor!=null&&(!Number.isFinite(anchor)||anchor!==q.close))unknown=true;
    const input={...raw,researchNativePrice:q.close};
    for(const id of IDS){const c=configs[id],t=input.entryTiming||{},f=input.researchFactors||{};
     assert(c.researchSignalSource==='price-only'&&c.minimumResearchFactorCoverage===0&&c.requireEntryTimingPass===false&&c.requireTrendAlignment===false&&c.requireRelativeStrength===false);
     if(t.available!==true||c.requireLiquidityPass&&typeof t.liquidityPass!=='boolean'||Number.isFinite(c.minimumAverageDollarVolume)&&!Number.isFinite(observedDollarVolume(input))&&!(Number.isFinite(t.averageDollarVolume20)&&t.averageDollarVolume20>=0)||Number.isFinite(c.maxVolatility60Pct)&&(!Number.isFinite(f.volatility60Pct)||f.volatility60Pct<0))unknown=true;
    }
    hardAllowed=IDS.map(id=>entrySignalQualifies(input,configs[id])).every(Boolean);
   }
  }
  if(unknown){unverified++;if(held.has(row.symbol))heldUnknown.push(row.symbol);}
  else if(n&&hardAllowed)eligible.push({...row,sector});else rejected++;
 }
 const selected=[],used=new Set(),names=new Set(),retained=[];let skipped=0;
 for(const id of IDS)assert.equal(configs[id].rankedExitBuffer,6);
 const oneBased=new Map(eligible.map((r,i)=>[r.symbol,i+1])),priority=eligible.filter(r=>held.has(r.symbol)&&oneBased.get(r.symbol)<=6);
 for(const row of [...priority,...eligible]){if(selected.length===3)break;if(names.has(row.symbol))continue;if(used.has(row.sector)){skipped++;continue;}used.add(row.sector);names.add(row.symbol);selected.push(row);if(priority.includes(row))retained.push(row.symbol);}
 const complete=base.complete&&heldUnknown.length===0,targets=complete?selected:[];
 return {...base,retainedSymbols:complete?retained:[],eligibleHeldRanks:eligible.filter(r=>held.has(r.symbol)).map(r=>({symbol:r.symbol,rank:oneBased.get(r.symbol),sector:r.sector})),selectedTargetRanks:complete?selected.map(r=>({symbol:r.symbol,rank:oneBased.get(r.symbol),selection:retained.includes(r.symbol)?'F-held-within-rank-six':'original-full-eligible-traversal'})):[],complete,knownEmpty:complete&&selected.length===0&&unverified===0,targets,eligibleOrderSHA256:hash(eligible.map(r=>r.symbol)),knownEligiblePeers:eligible.length,unknownPeersWithheld:unverified,knownRejectedPeers:rejected,staticBlockedPeers:staticBlocked,sectorSkippedEligiblePeers:skipped,heldHardUnknownSymbols:[...new Set(heldUnknown)].sort()};
}
function verifyRankSixReview(review,input){
 const e=independentRankSixF(input);assert.equal(review.reviewComplete,e.complete);assert.equal(review.knownEmpty,e.knownEmpty);assert.deepEqual(review.targetSymbols,e.targets.map(r=>r.symbol));assert.deepEqual(review.targetRows.map(r=>r.MOM),e.targets.map(r=>r.MOM));assert.deepEqual(review.targetRows.map(r=>r.sector),e.targets.map(r=>r.sector));
 assert.equal(review.publicMOMOrderSHA256,e.orderDigest);assert.equal(review.publicFormationPeerCount,e.formationPeers);assert.equal(review.publicMOMPeerCount,e.MOMPeers);
 const f=review.feasibleConstruction;assert(f);for(const k of ['eligibleOrderSHA256','knownEligiblePeers','unknownPeersWithheld','knownRejectedPeers','staticBlockedPeers','sectorSkippedEligiblePeers'])assert.equal(f[k],e[k],k);
 const q=review.rankRetentionConstruction;assert(q&&q.enabled===true&&q.retentionRank===6&&q.oneBasedRanksBeforeSectorSelection===true&&q.nonRetainedHeldIncludedInFreshTraversal===true&&q.noDOutcomeInputs===true);assert.deepEqual(q.genuineCompletedFHeldSymbols,[...new Set(input.heldSymbols||[])].sort());assert.deepEqual(q.retainedSymbols,e.retainedSymbols);assert.deepEqual(q.eligibleHeldRanks,e.eligibleHeldRanks);assert.deepEqual(q.selectedTargetRanks,e.selectedTargetRanks);assert(f.originalComposedPredicateAndThresholdsUnchanged&&f.FNativeEntryCombinedFlagNotUsed&&f.FOnlyNativeCloseHardInput&&f.dynamicAccountStateNotUsed&&f.DPricesNotUsed&&f.futureSupportInventoryNotUsed);return e;
}
function verifyFirstFRankSix({seal,frame,nativeFrame,feature,configs,nativeQuoteValid,functions}){
 assert.equal(seal.sourceIndex,0);assert.equal(seal.sourceDate,frame.date);assert.equal(seal.review.sourceDate,frame.date);assert.deepEqual(seal.heldSymbols,[]);
 const expected=verifyRankSixReview(seal.review,{frame,nativeFrame,feature,configs,nativeQuoteValid,heldSymbols:[],...functions});
 return {passed:true,independentFirstFOnSameLoadedSource:true,sourceDate:frame.date,sourceIndex:0,sourceDomainSHA256:feature.sourceDomainSHA256,rawAOrderSHA256:expected.orderDigest,FEligibleOrderSHA256:expected.eligibleOrderSHA256,targetSymbols:expected.targets.map(r=>r.symbol),selectedSectors:expected.targets.map(r=>r.sector),eligiblePeers:expected.knownEligiblePeers,unknownPeersWithheld:expected.unknownPeersWithheld,extraLoaderCalls:0,oldTargetNamesForced:false};
}
module.exports={independentRankSixF,verifyRankSixReview,verifyFirstFRankSix};
