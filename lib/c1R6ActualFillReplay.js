import {currentC1WeeklyContext,c1WeeklyPolicyApplies,c1WeeklySourceApplies} from './c1WeeklyDispatch';
import {c1ReplayNonCashHoldings} from './c1NonCashAdoption';
import {c1ReplayCashFlowEvents,c1ReplayOpeningCashFlowEvents,c1HasCashFlowReplay} from './c1CashFlowReplay';
import {marketSessionDistance} from './marketSession';
import {c1CapturedInitialSwingStop} from './c1SwingStopPolicy';
import {createHash as weeklyPhaseCreateHash} from 'node:crypto';
function createC1R6ReplayModule(context){
// Generated prospective R6 policy; see tools/generate-c1-r6-native.cjs.






// These full exits may be replayed from privately reconciled saved-plan
// authority even after a later policy changes the hypothetical current queue.
const rankSaleReasons=new Set(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration',
  'recent-momentum-deterioration','recent-momentum-profit-protection','r6-trend-invalidation','r6-reserve-requalification','r6-first-close-exit','r6-first-week-reversal']);
const reconciledRankFills=new WeakSet(),reconciledIdentity=new WeakMap();
const reconciledProjectionFills=new WeakSet(),projectionIdentity=new WeakMap();
const reconciledAccountFills=new WeakMap();
const brokeragePurchases=new WeakMap(),capacityPurchases=new WeakMap(),initialStopPurchases=new WeakMap();
function markC1InitialSwingStopPurchase(fill,date,order){
 const pct=c1CapturedInitialSwingStop(order);
 if(fill?.side==='buy'&&pct!==null)initialStopPurchases.set(fill,{date,identity:identity(fill),pct});
 return fill;
}
function markC1AdditionalCapacityPurchase(fill,date){
 if(fill?.side==='buy')capacityPurchases.set(fill,{date,identity:identity(fill)});
 return fill;
}
const identity=fill=>JSON.stringify([fill.id,fill.orderId,fill.symbol,fill.side,fill.reason,fill.shares,fill.price,fill.fee,fill.executedAt,fill.targetShares]);
// Only the ledger calls this after reconciling a server-captured funded plan.
// A serialized brokerageFunded flag cannot authorize a historical cash debit.
function markC1BrokerageFundedPurchase(fill,date){
 if(fill?.side==='buy')brokeragePurchases.set(fill,{date,identity:identity(fill)});
 return fill;
}
// Called only after the account ledger reconciles the original saved order and
// posted economics. No serialized/client flag carries this private capability.
function markC1ReconciledRankSale(fill,canonicalRecordDate){
  if(fill?.side==='sell'&&rankSaleReasons.has(fill.reason)&&typeof canonicalRecordDate==='string'){
    reconciledRankFills.add(fill);reconciledIdentity.set(fill,{identity:identity(fill),date:canonicalRecordDate});
  }
  return fill;
}

// The caller has reconciled this exact fill against its saved server plan and
// original opening books. This non-serializable capability applies only to
// already executed projection facts, never an order target or future quantity.
function markC1ReconciledProjectionFill(fill,date,sourceSignal){
  reconciledProjectionFills.add(fill);
  projectionIdentity.set(fill,{identity:JSON.stringify(fill),date,
    sourceSignal:sourceSignal?JSON.parse(JSON.stringify(sourceSignal)):null});
  return fill;
}

// The account ledger alone marks these after matching the original server
// order and conserving actual cash/ownership. Individual executions preserve
// same-session zero/reentry cycles; a serialized flag grants no authority.
function markC1ReconciledAccountFill(fill,date,sourceSignal){
 reconciledAccountFills.set(fill,{date,identity:identity(fill),sourceSignal:sourceSignal?JSON.parse(JSON.stringify(sourceSignal)):null});
 return fill;
}

// Consumes recorded executions only. An explicitly listed empty session means
// no orders filled; an omitted session must never become a simulated fill.
function createC1ActualFillReplay(input,seed,sessions) {
  if(input==null)return null;
  if(!seed||input.contract!=='c1-actual-fill-replay-v1'||!Array.isArray(input.sessions))throw new Error('Actual replay requires a seeded account and dated fill records');
  const after=sessions.filter(s=>s.date>seed.asOfSession),records=new Map(),used=new Set(),reconciledKeys=new Set(),projectionEvidence=new Map(),accountEvidence=new Map(),fundedKeys=new Set(),capacityKeys=new Set(),initialStopKeys=new Map();
  const weeklyPhaseEvidence=new Map();
  const normalize=(f,key,recordDate)=>{
    if(!f||typeof f.symbol!=='string'||!['buy','sell'].includes(f.side)||typeof f.reason!=='string'||![f.shares,f.price,f.fee].every(Number.isFinite)||f.shares<=0||f.price<=0||f.fee<0)throw new Error('Invalid normalized actual fill');
    if(f.side==='buy'&&['MSTR','SCHW'].includes(f.symbol))throw new Error('Excluded account purchase');
    const capability=reconciledIdentity.get(f);
    const funding=brokeragePurchases.get(f),capacity=capacityPurchases.get(f),initialStop=initialStopPurchases.get(f);
    if(initialStop?.date===recordDate&&initialStop.identity===identity(f))initialStopKeys.set(key,initialStop.pct);
    if(capacity?.date===recordDate&&capacity.identity===identity(f))capacityKeys.add(key);
    if(funding?.date===recordDate&&funding.identity===identity(f))fundedKeys.add(key);
    if(reconciledRankFills.has(f)&&capability?.identity===identity(f)&&capability.date===recordDate)reconciledKeys.add(key);
    const projection=projectionIdentity.get(f);
    if(recordDate===input.projectionDate&&reconciledProjectionFills.has(f)&&projection?.identity===JSON.stringify(f)&&projection.date===recordDate)
      projectionEvidence.set(key,projection);
    const completed=reconciledAccountFills.get(f);
    if(recordDate!==input.projectionDate&&completed?.date===recordDate&&completed.identity===identity(f))accountEvidence.set(key,completed);
    const weeklyPhase=__weeklyPrivateFillPhase.get(f);
    if(weeklyPhase?.date===recordDate&&weeklyPhase.identity===identity(f))weeklyPhaseEvidence.set(key,weeklyPhase);
    const {initialSwingStopPct:untrustedInitialStop,weeklyConfirmedSaleConsumption:untrustedWeeklyConfirmedSaleConsumption,...normalized}=f;
    return {...normalized,key};
  };
  for(const record of input.sessions){
    if(records.has(record.date)||!Array.isArray(record.fills))throw new Error('Duplicate or invalid execution session');
    records.set(record.date,record.fills.map((f,index)=>normalize(f,record.date+':'+index,record.date)));
  }
  if(input.projectionFills!=null&&(!input.projectionDate||!Array.isArray(input.projectionFills)))throw new Error('Projected actual fills require a projection date');
  const projected=(input.projectionFills||[]).map((f,index)=>normalize(f,'projection:'+index,input.projectionDate));
  let previous=seed.asOfSession;
  for(const session of after){
    if(marketSessionDistance(previous,session.date)!==1)throw new Error('Actual replay requires every market session');
    const projection=session.date===input.projectionDate;
    if(projection&&session!==after.at(-1))throw new Error('Only the last session can be projected');
    if(projection?records.has(session.date):!records.has(session.date))throw new Error('Missing or conflicting actual execution session');
    previous=session.date;
  }
  if([...records.keys()].some(date=>!after.some(s=>s.date===date)))throw new Error('Execution record is outside the replay window');
  const consumedCashEvents=new Set();
  const available=(date,symbol,side,reason)=>{
    const source=date===input.projectionDate?projected:records.get(date);
    return source?.filter(f=>!used.has(f.key)&&f.symbol===symbol&&f.side===side&&f.reason===reason)||[];
  };
  return {
    hasTrustedCashFlowReplay(){return c1HasCashFlowReplay(input,seed);},
    nonCashHoldings(date){return c1ReplayNonCashHoldings(input,date);},
    cashEvents(date){
      const events=c1ReplayCashFlowEvents(input,date).filter(event=>!consumedCashEvents.has(event.id));
      for(const event of events)consumedCashEvents.add(event.id);
      return events;
    },
    openingCashEvents(date){
      const events=c1ReplayOpeningCashFlowEvents(input,date).filter(event=>!consumedCashEvents.has(event.id));
      for(const event of events)consumedCashEvents.add(event.id);
      return events;
    },
    additionalCapacityAllowed(date,symbol,reason){
      return date===input.projectionDate&&input.additionalCapacitySymbols?.includes(symbol)===true||
        available(date,symbol,'buy',reason).some(fill=>capacityKeys.has(fill.key));
    },
    independentPurchaseFunding(date){return input.purchaseFundingIndependent===true&&date===input.projectionDate;},
    reconciledProjectionExecutions(date){
      if(date!==input.projectionDate)return [];
      return projected.filter(fill=>!used.has(fill.key)&&projectionEvidence.has(fill.key))
        .map(fill=>({...fill,keys:[fill.key],...(weeklyPhaseEvidence.has(fill.key)?{weeklyReplayPhase:weeklyPhaseEvidence.get(fill.key).phase,weeklyReplayPriority:weeklyPhaseEvidence.get(fill.key).priority,...(weeklyPhaseEvidence.get(fill.key).reference?{weeklyReplayIntent:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).reference)),weeklyConfirmedSaleConsumption:{date,sourceDate:weeklyPhaseEvidence.get(fill.key).sourceDate,sleeve:weeklyPhaseEvidence.get(fill.key).raw.sleeve,nativeShares:weeklyPhaseEvidence.get(fill.key).raw.shares,fillKey:fill.key,FSealSHA256:weeklyPhaseEvidence.get(fill.key).sealSHA256,intent:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).reference))}}:{}),...(weeklyPhaseEvidence.get(fill.key).buy?{weeklyReplayBuy:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).buy))}:{}),...(weeklyPhaseEvidence.get(fill.key).openingStop?{weeklyReplayOpeningStop:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).openingStop))}:{})}:{}),sourceSignal:projectionEvidence.get(fill.key).sourceSignal,...(initialStopKeys.has(fill.key)?{initialSwingStopPct:initialStopKeys.get(fill.key)}:{})}));
    },
    reconciledAccountExecutions(date){
      if(date===input.projectionDate)return [];
      return (records.get(date)||[]).filter(fill=>!used.has(fill.key)&&accountEvidence.has(fill.key))
        .sort((a,b)=>Date.parse(a.executedAt)-Date.parse(b.executedAt))
        .map(fill=>({...fill,keys:[fill.key],...(weeklyPhaseEvidence.has(fill.key)?{weeklyReplayPhase:weeklyPhaseEvidence.get(fill.key).phase,weeklyReplayPriority:weeklyPhaseEvidence.get(fill.key).priority,...(weeklyPhaseEvidence.get(fill.key).reference?{weeklyReplayIntent:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).reference)),weeklyConfirmedSaleConsumption:{date,sourceDate:weeklyPhaseEvidence.get(fill.key).sourceDate,sleeve:weeklyPhaseEvidence.get(fill.key).raw.sleeve,nativeShares:weeklyPhaseEvidence.get(fill.key).raw.shares,fillKey:fill.key,FSealSHA256:weeklyPhaseEvidence.get(fill.key).sealSHA256,intent:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).reference))}}:{}),...(weeklyPhaseEvidence.get(fill.key).buy?{weeklyReplayBuy:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).buy))}:{}),...(weeklyPhaseEvidence.get(fill.key).openingStop?{weeklyReplayOpeningStop:JSON.parse(JSON.stringify(weeklyPhaseEvidence.get(fill.key).openingStop))}:{})}:{}),sourceSignal:accountEvidence.get(fill.key).sourceSignal?JSON.parse(JSON.stringify(accountEvidence.get(fill.key).sourceSignal)):null,
          ...(fundedKeys.has(fill.key)?{brokerageFunded:true}:{}),...(initialStopKeys.has(fill.key)?{initialSwingStopPct:initialStopKeys.get(fill.key)}:{})}));
    },
    reconciledRankSales(date){
      if(date===input.projectionDate)return [];
      const pending=(records.get(date)||[]).filter(f=>!used.has(f.key)&&f.side==='sell'&&rankSaleReasons.has(f.reason));
      const groups=new Map();
      for(const fill of pending){const key=fill.symbol+':'+fill.reason;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(fill);}
      return [...groups.values()].filter(fills=>fills.every(f=>reconciledKeys.has(f.key))).map(fills=>({symbol:fills[0].symbol,reason:fills[0].reason}));
    },
    has(date,symbol,side,reason){return available(date,symbol,side,reason).length>0;},
    lookup(date,symbol,side,reason){
      if(date===input.projectionDate){if(!projected.length)return null;}
      else if(!records.has(date))throw new Error('Missing actual execution session');
      const matches=available(date,symbol,side,reason);
      if(!matches.length)return date===input.projectionDate?null:{shares:0,price:0,fee:0};
      const shares=matches.reduce((sum,f)=>sum+f.shares,0);
      return {...(initialStopKeys.get(matches[0].key)===10?{initialSwingStopPct:10}:{}),...(matches.every(f=>fundedKeys.has(f.key))?{brokerageFunded:true}:{}),...(matches.every(f=>Number.isFinite(f.targetShares)&&f.targetShares===matches[0].targetShares)?{targetShares:matches[0].targetShares}:{}),keys:matches.map(f=>f.key),shares,price:matches.reduce((sum,f)=>sum+f.shares*f.price,0)/shares,fee:matches.reduce((sum,f)=>sum+f.fee,0)};
    },
    commit(record){for(const key of record?.keys||[])used.add(key);},
    finish(){const unused=[...records.values(),projected].flat().find(f=>!used.has(f.key));if(unused)throw new Error('Actual fill could not be applied to its C1 decision ('+unused.symbol+' '+unused.side+' '+unused.reason+'); original account must be retained');}
  };
}



function createC1R6PhaseHooks(context){

// Only metadata attached AFTER the complete original saved-order reconciliation.
let __weeklyRegisteredPhaseDate=null,__weeklyNormalizationScales=null;
function researchBindWeeklyPhaseScales(scales){
 if(__weeklyNormalizationScales||!scales||JSON.stringify(Object.keys(scales).sort())!==JSON.stringify(['base','cooldown15','sector40'].sort())||Object.values(scales).some(v=>!Number.isFinite(v)||v<=0))throw Error('Exact immutable original native scales required');
 __weeklyNormalizationScales={...scales};
}
const __weeklyRegisteredPhases=new Map(),__weeklyPrivateFillPhase=new WeakMap();
const __weeklyPhaseHash=value=>weeklyPhaseCreateHash('sha256').update(JSON.stringify(value)).digest('hex');
const __weeklyPhaseKey=(fill,date)=>JSON.stringify([date,fill.id,fill.orderId,fill.symbol,fill.side,fill.reason]);
const __weeklyPhaseNear=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=256*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
function __weeklyVerifyDigest(value){const {fingerprint,...body}=value||{};if(typeof fingerprint!=='string'||__weeklyPhaseHash(body)!==fingerprint)throw Error('Immutable F/D policy digest changed');}
function researchRegisterWeeklyReconciledPlan({plan,fills}={}){
 const construction=plan?.researchFullWeeklyConstruction,seal=construction?.FSeal,d=construction?.DSeal;
 if(!seal)return;context.verifyConstruction(plan);
 __weeklyVerifyDigest(seal);
 if(seal.contract!=='full-weekly-completed-F-seal-v1'||plan.date!==seal.openingDate||plan.sourceSessionDate!==seal.sourceDate||!Array.isArray(fills)||!Array.isArray(plan.orders))throw Error('Exact completed F/nextD captured source plan required');
 if(d){__weeklyVerifyDigest(d);if(d.contract!=='full-weekly-all-sleeve-D-seal-v1'||d.FSealSHA256!==seal.fingerprint||d.openingDate!==plan.date)throw Error('Same immutable post-risk D reference required');for(const row of d.sleeves)__weeklyVerifyDigest(row);}
 if(__weeklyRegisteredPhaseDate!==plan.date){__weeklyRegisteredPhaseDate=plan.date;__weeklyRegisteredPhases.clear();}
 for(const fill of fills){
  const matches=plan.orders.filter(row=>row.id===fill.orderId),order=matches.length===1?matches[0]:null;
  if(!order||fill.sleeve!==undefined&&fill.sleeve!==order.sleeve||order.symbol!==fill.symbol||order.side!==fill.side||!Number.isInteger(order.phase)||order.phase<0||order.phase>4)throw Error('Private phase tag needs exact reconciled captured order');
  const reference=order.fullWeeklySale||null,buy=order.fullWeeklyPurchase||null,openingStop=order.fullWeeklyOpeningStopSource||null;
  const own=d?.sleeves.find(row=>row.sleeve===order.sleeve);
  if(order.side==='buy'){
   if(!buy||seal.review.reviewComplete!==true||!seal.review.targetSymbols.includes(order.symbol)||d?.positiveDIntentTickerBlocks.includes(order.symbol)||order.phase!==3||order.condition||!context.verifiedWeeklyBuyReason(plan,order))throw Error('Fresh Buy conflicts with immutable source target or same-D exit');
   const original=seal.sleeves.find(row=>row.sleeve===order.sleeve)?.unsizedIntents.find(row=>row.symbol===order.symbol);
   if(!original||JSON.stringify(original)!==JSON.stringify(buy.FIntent)||own?.status!=='KNOWN'||buy.DReferenceSHA256!==own.fingerprint||buy.targetModelUnits!==own.vector.targetModelUnits[order.symbol])throw Error('Fresh Buy lost separate F intent/D target authority');
  }
  if(reference){
   __weeklyVerifyDigest(reference);
   const held=own?.ownedAfterMandatory.find(row=>row.symbol===order.symbol&&row.positionId===reference.positionId),selected=seal.review.targetSymbols.includes(order.symbol);
   const expected=held?(selected?Math.max(0,Math.floor(held.shares-own.vector.targetModelUnits[order.symbol])):held.shares):null;
   if(order.side!=='sell'||order.condition||order.phase!==2||!held||own.status!=='KNOWN'||reference.DReferenceSHA256!==own.fingerprint||reference.FSealSHA256!==seal.fingerprint||reference.requestedModelUnits!==expected||reference.reason!==(selected?'weekly-native-weight-trim':'weekly-target-departure')||order.reason!==reference.reason||reference.nativeRequestedAtReference!==Math.floor(expected*own.vector.nativeScale+1e-8)||reference.nativeRequestedAtReference<1)throw Error('Weekly sale lost exact post-risk D episode/target/quantity authority');
  }else if(order.fullWeeklyOpeningStopPriority){
   if(order.side!=='sell'||order.condition||order.phase!==2||!openingStop||!['initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'].includes(order.reason)||!(openingStop.open>0&&openingStop.stopPrice>0&&openingStop.open<=openingStop.stopPrice)||openingStop.symbol!==order.symbol||openingStop.openingDate!==plan.date||openingStop.sourceDate!==seal.sourceDate)throw Error('Opening stop requires original standing-stop source and genuine crossing');
  }else{
   const oldZero=['delisting-outcome','universe-removal-zero-recovery','universe-removal'],oldOne=['recent-momentum-profit-protection','r6-trend-invalidation','r6-reserve-requalification','r6-first-close-exit','r6-first-week-reversal','relative-strength-break','trend-relative-break','bounded-review-expiry','exit','reduce','trim'],stops=['initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'];
   const expectedPhase=order.side==='buy'?3:oldZero.includes(order.reason)?0:oldOne.includes(order.reason)?1:order.reason==='portfolio-drawdown-stop'?2:stops.includes(order.reason)?order.phase===1&&!order.condition?1:4:null;
   if(expectedPhase===null||expectedPhase!==order.phase)throw Error('Captured original protective phase/reason changed');
  }
  const replayPhase=order.phase===4&&!order.condition?2:order.phase,priority=order.reason==='portfolio-drawdown-stop'?0:order.fullWeeklyOpeningStopPriority||order.phase===4&&!order.condition?1:reference?2:0;
  const key=__weeklyPhaseKey({...fill,reason:order.reason},plan.date),tag={phase:replayPhase,capturedOriginalPhase:order.phase,priority,sourceDate:seal.sourceDate,sealSHA256:seal.fingerprint,reference,buy,openingStop,
   raw:{sleeve:order.sleeve,shares:fill.shares,price:fill.price,fee:fill.fee,executedAt:fill.executedAt,targetShares:Number.isFinite(order.targetShares)?order.targetShares:null,projectionTargetShares:context.projectionTargetForFill(plan,order,fill)}};
  const previous=__weeklyRegisteredPhases.get(key);
  if(previous){const stable=x=>({...x,raw:{...x.raw,price:null,fee:null}});if(JSON.stringify(stable(previous))!==JSON.stringify(stable(tag))||!__weeklyPhaseNear(previous.raw.price,tag.raw.price)||!__weeklyPhaseNear(previous.raw.fee,tag.raw.fee))throw Error('Captured financial fill identity changed before private marking');}
  __weeklyRegisteredPhases.set(key,tag);
 }
}
function __weeklyTagNormalizedFill(fill,date,projection=false){
 const tag=__weeklyRegisteredPhases.get(__weeklyPhaseKey(fill,date));if(!tag)return;
 const scale=__weeklyNormalizationScales?.[tag.raw.sleeve],raw={...tag.raw,targetShares:projection?tag.raw.projectionTargetShares:tag.raw.targetShares};
 if(!(scale>0)||!__weeklyPhaseNear(fill.shares,raw.shares/scale)||!__weeklyPhaseNear(fill.price,raw.price)||!__weeklyPhaseNear(fill.fee,raw.fee/scale)||fill.executedAt!==raw.executedAt||(raw.targetShares!==null?!__weeklyPhaseNear(fill.targetShares,raw.targetShares/scale):Number.isFinite(fill.targetShares)))throw Error('Changed normalized fill cannot inherit private phase/intent authority');
 __weeklyPrivateFillPhase.set(fill,{date,identity:identity(fill),...tag});
}

return {researchBindWeeklyPhaseScales,researchRegisterWeeklyReconciledPlan,privateFillPhase:__weeklyPrivateFillPhase,tagNormalized:__weeklyTagNormalizedFill};
}
function __c1R6Phase(){const context=currentC1WeeklyContext();if(!context)throw Error("Private weekly phase scope required");return context.phaseHooks||(context.phaseHooks=createC1R6PhaseHooks(context));}
const __weeklyPrivateFillPhase={get:fill=>__c1R6Phase().privateFillPhase.get(fill)};
function researchBindWeeklyPhaseScales(...args){return __c1R6Phase().researchBindWeeklyPhaseScales(...args);}
function researchRegisterWeeklyReconciledPlan(...args){return __c1R6Phase().researchRegisterWeeklyReconciledPlan(...args);}
const __weeklyOriginalMarkAccount=markC1ReconciledAccountFill;markC1ReconciledAccountFill=function(fill,date,signal){const result=__weeklyOriginalMarkAccount(fill,date,signal);__c1R6Phase().tagNormalized(fill,date);return result;};
const __weeklyOriginalMarkProjection=markC1ReconciledProjectionFill;markC1ReconciledProjectionFill=function(fill,date,signal){const result=__weeklyOriginalMarkProjection(fill,date,signal);__c1R6Phase().tagNormalized(fill,date,true);return result;};

return {markC1InitialSwingStopPurchase,markC1AdditionalCapacityPurchase,markC1BrokerageFundedPurchase,markC1ReconciledRankSale,markC1ReconciledProjectionFill,markC1ReconciledAccountFill,createC1ActualFillReplay,researchBindWeeklyPhaseScales,researchRegisterWeeklyReconciledPlan};
}
function c1R6ReplayModule(){const context=currentC1WeeklyContext();if(!context)throw Error("Private weekly replay request required");return context.replayModule||(context.replayModule=createC1R6ReplayModule(context));}
export function markC1InitialSwingStopPurchase(...args){return c1R6ReplayModule().markC1InitialSwingStopPurchase(...args);}
export function markC1AdditionalCapacityPurchase(...args){return c1R6ReplayModule().markC1AdditionalCapacityPurchase(...args);}
export function markC1BrokerageFundedPurchase(...args){return c1R6ReplayModule().markC1BrokerageFundedPurchase(...args);}
export function markC1ReconciledRankSale(...args){return c1R6ReplayModule().markC1ReconciledRankSale(...args);}
export function markC1ReconciledProjectionFill(...args){return c1R6ReplayModule().markC1ReconciledProjectionFill(...args);}
export function markC1ReconciledAccountFill(...args){return c1R6ReplayModule().markC1ReconciledAccountFill(...args);}
export function createC1ActualFillReplay(...args){return c1R6ReplayModule().createC1ActualFillReplay(...args);}
export function researchBindWeeklyPhaseScales(...args){return c1R6ReplayModule().researchBindWeeklyPhaseScales(...args);}
export function researchRegisterWeeklyReconciledPlan(...args){return c1R6ReplayModule().researchRegisterWeeklyReconciledPlan(...args);}
