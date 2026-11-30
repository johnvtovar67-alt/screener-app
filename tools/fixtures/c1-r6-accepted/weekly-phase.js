import {createHash as weeklyPhaseCreateHash} from 'node:crypto';
// Only metadata attached AFTER the complete original saved-order reconciliation.
let __weeklyRegisteredPhaseDate=null,__weeklyNormalizationScales=null;
export function researchBindWeeklyPhaseScales(scales){
 if(__weeklyNormalizationScales||!scales||JSON.stringify(Object.keys(scales).sort())!==JSON.stringify(['base','cooldown15','sector40'].sort())||Object.values(scales).some(v=>!Number.isFinite(v)||v<=0))throw Error('Exact immutable original native scales required');
 __weeklyNormalizationScales={...scales};
}
const __weeklyRegisteredPhases=new Map(),__weeklyPrivateFillPhase=new WeakMap();
const __weeklyPhaseHash=value=>weeklyPhaseCreateHash('sha256').update(JSON.stringify(value)).digest('hex');
const __weeklyPhaseKey=(fill,date)=>JSON.stringify([date,fill.id,fill.orderId,fill.symbol,fill.side,fill.reason]);
const __weeklyPhaseNear=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=256*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b));
function __weeklyVerifyDigest(value){const {fingerprint,...body}=value||{};if(typeof fingerprint!=='string'||__weeklyPhaseHash(body)!==fingerprint)throw Error('Immutable F/D policy digest changed');}
export function researchRegisterWeeklyReconciledPlan({plan,fills}={}){
 const construction=plan?.researchFullWeeklyConstruction,seal=construction?.FSeal,d=construction?.DSeal;
 if(!seal)return;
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
   if(!buy||seal.review.reviewComplete!==true||!seal.review.targetSymbols.includes(order.symbol)||d?.positiveDIntentTickerBlocks.includes(order.symbol)||order.phase!==3||order.condition||!['Buy','Strong Buy'].includes(order.reason))throw Error('Fresh Buy conflicts with immutable source target or same-D exit');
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
   const oldZero=['delisting-outcome','universe-removal-zero-recovery','universe-removal'],oldOne=['recent-momentum-profit-protection','relative-strength-break','trend-relative-break','bounded-review-expiry','exit','reduce','trim'],stops=['initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'];
   const expectedPhase=order.side==='buy'?3:oldZero.includes(order.reason)?0:oldOne.includes(order.reason)?1:order.reason==='portfolio-drawdown-stop'?2:stops.includes(order.reason)?order.phase===1&&!order.condition?1:4:null;
   if(expectedPhase===null||expectedPhase!==order.phase)throw Error('Captured original protective phase/reason changed');
  }
  const replayPhase=order.phase===4&&!order.condition?2:order.phase,priority=order.reason==='portfolio-drawdown-stop'?0:order.fullWeeklyOpeningStopPriority||order.phase===4&&!order.condition?1:reference?2:0;
  const key=__weeklyPhaseKey({...fill,reason:order.reason},plan.date),tag={phase:replayPhase,capturedOriginalPhase:order.phase,priority,sourceDate:seal.sourceDate,sealSHA256:seal.fingerprint,reference,buy,openingStop,
   raw:{sleeve:order.sleeve,shares:fill.shares,price:fill.price,fee:fill.fee,executedAt:fill.executedAt,targetShares:Number.isFinite(order.targetShares)?order.targetShares:null}};
  const previous=__weeklyRegisteredPhases.get(key);
  if(previous){const stable=x=>({...x,raw:{...x.raw,price:null,fee:null}});if(JSON.stringify(stable(previous))!==JSON.stringify(stable(tag))||!__weeklyPhaseNear(previous.raw.price,tag.raw.price)||!__weeklyPhaseNear(previous.raw.fee,tag.raw.fee))throw Error('Captured financial fill identity changed before private marking');}
  __weeklyRegisteredPhases.set(key,tag);
 }
}
function __weeklyTagNormalizedFill(fill,date){
 const tag=__weeklyRegisteredPhases.get(__weeklyPhaseKey(fill,date));if(!tag)return;
 const raw=tag.raw,scale=__weeklyNormalizationScales?.[raw.sleeve];
 if(!(scale>0)||!__weeklyPhaseNear(fill.shares,raw.shares/scale)||!__weeklyPhaseNear(fill.price,raw.price)||!__weeklyPhaseNear(fill.fee,raw.fee/scale)||fill.executedAt!==raw.executedAt||(raw.targetShares!==null?!__weeklyPhaseNear(fill.targetShares,raw.targetShares/scale):Number.isFinite(fill.targetShares)))throw Error('Changed normalized fill cannot inherit private phase/intent authority');
 __weeklyPrivateFillPhase.set(fill,{date,identity:identity(fill),...tag});
}
const __weeklyOriginalMarkAccount=markC1ReconciledAccountFill;
markC1ReconciledAccountFill=function(fill,date,sourceSignal){const result=__weeklyOriginalMarkAccount(fill,date,sourceSignal);__weeklyTagNormalizedFill(fill,date);return result;};
const __weeklyOriginalMarkProjection=markC1ReconciledProjectionFill;
markC1ReconciledProjectionFill=function(fill,date,sourceSignal){const result=__weeklyOriginalMarkProjection(fill,date,sourceSignal);__weeklyTagNormalizedFill(fill,date);return result;};
