import {readC1CurrentEventEvidence} from './c1CurrentEventEvidence';
import {buildC1StockScreenSnapshot,classifyC1StockScreen} from './c1StockClassification';
import {easternMarketClock,marketExecutionState} from './marketSession';
import {c1FullUniverseSelectionApplies} from './c1QualifiedSelection';

export const C1_ADDITIONAL_SWING_CAPACITY='c1-qualified-swing-capacity-v1';
export const C1_MAX_SWING_POSITIONS=4;

// Reuse the existing three-name rating selection. Opening collection already
// verifies membership/adjusted anchors; its fresh observation supplies only the
// current quote field. Source event/liquidity/momentum rules are unchanged.
export function c1AdditionalSwingCapacity({baseline,historySessions,opening,observedAt,heldSymbols=[],maximumPositions=C1_MAX_SWING_POSITIONS,accountPolicy=null,accountActions=[]}={}){
 const now=new Date(observedAt),clock=easternMarketClock(now),signals=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(s=>[s.symbol,s]));
 let snapshot;
 try{snapshot=buildC1StockScreenSnapshot(baseline,now,historySessions||[baseline],accountPolicy);}
 catch(error){return {contract:C1_ADDITIONAL_SWING_CAPACITY,sourceSessionDate:baseline.date,symbols:[],reviews:[],unavailableReason:'Additional Swing qualification is unavailable: '+String(error.message).slice(0,160)};}
 const rows=(opening.prices||[]).map(p=>{
  const at=Date.parse(p.observedAt),qclock=easternMarketClock(p.observedAt),source=signals.get(p.symbol)||{},price=p.observedPrice;
  const fresh=marketExecutionState(now).isOpen&&qclock?.key===clock?.key&&qclock.minutes>=570&&Number.isFinite(at)&&at<=now.getTime()&&now.getTime()-at<=120000&&Number.isFinite(price)&&price>0;
  const expert=source.recommendation?.expertDecision||source.expertDecision||{};
  const current=Object.hasOwn(opening,'currentEventEvidence'),matches=Array.isArray(opening.currentEventEvidence)?opening.currentEventEvidence.filter(r=>r?.symbol===p.symbol):[],risk=matches.length===1?matches[0]:null;
  const state=current?readC1CurrentEventEvidence(risk,now):null;
  const event=current?(state==='UNVERIFIED'?{...(risk||{}),status:'Manual',blockNewCapital:true,checkComplete:false,manualCheckRequired:true}:risk):null;
  const verified={...expert,...(event?.reduceConviction?{strongBuyPass:false}:{}),metrics:{...(expert.metrics||{}),quoteFreshnessPass:fresh}};
  return {...source,symbol:p.symbol,price,expertDecision:verified,...(current?{eventRisk:event,preTradeCheck:event}:{}),...(source.recommendation?{recommendation:{...source.recommendation,expertDecision:verified,...(current?{eventRisk:event,preTradeCheck:event}:{})}}:{})};
 });
 const ratings=classifyC1StockScreen({snapshot,rows,current:true,accountPolicy,accountActions});
 const held=new Set(heldSymbols),room=Math.max(0,maximumPositions-held.size);
 let scan=snapshot.scan;
 if(snapshot.fullUniverseSelection){
  const prohibited=new Set([...(accountPolicy?.blockedSymbols||[]),...(accountPolicy?.activeExitSymbols||[]),
   ...accountActions.filter(action=>action.side==='sell'&&!action.conditional).map(action=>action.symbol)]);
  const supported=snapshot.candidates.filter(candidate=>!prohibited.has(candidate.symbol)&&
   (candidate.sourcePurchaseGate?.eligible===true||candidate.sourceTiming?.available!==true||/unavailable/i.test(candidate.sourcePurchaseGate?.reason||'')));
  const unverifiedHistorySymbols=supported.filter(candidate=>candidate.sourcePurchaseGate?.eligible!==true||candidate.recentMomentumGate?.available!==true).map(candidate=>candidate.symbol);
  const knownLimit=reason=>reason&&reason!=='account-exposure-unverified';
  const currentRequired=supported.filter(candidate=>candidate.recentMomentumGate?.available===true&&candidate.recentMomentumGate.entryAllowed===true&&
   !knownLimit(accountPolicy?.purchaseBlocks?.[candidate.symbol]));
  const missingQuoteSymbols=currentRequired.filter(candidate=>!rows.some(row=>row.symbol===candidate.symbol&&row.expertDecision?.metrics?.quoteFreshnessPass===true)).map(candidate=>candidate.symbol);
  const currentEvents=Array.isArray(opening.currentEventEvidence)?opening.currentEventEvidence:[];
  const unverifiedEventSymbols=currentRequired.filter(candidate=>{
   const evidence=currentEvents.filter(row=>row.symbol===candidate.symbol);
   return evidence.length!==1||readC1CurrentEventEvidence(evidence[0],now)==='UNVERIFIED';
  }).map(candidate=>candidate.symbol);
  const unverifiedAccountSymbols=currentRequired.filter(candidate=>accountPolicy?.purchaseBlocks?.[candidate.symbol]==='account-exposure-unverified').map(candidate=>candidate.symbol);
  const unverifiedSymbols=[...new Set([...unverifiedHistorySymbols,...missingQuoteSymbols,...unverifiedEventSymbols,...unverifiedAccountSymbols])];
  const accountEvidenceComplete=!(accountPolicy?.active&&(accountPolicy.complete===false||accountPolicy.purchaseEligibilityComplete===false));
  const evidenceComplete=scan.complete&&accountEvidenceComplete&&unverifiedSymbols.length===0;
  scan={...scan,sourceComplete:scan.complete,evidenceComplete,accountEvidenceComplete,unverifiedSymbols,missingQuoteSymbols,unverifiedEventSymbols,unverifiedHistorySymbols,unverifiedAccountSymbols,
   status:!scan.complete?'incomplete':evidenceComplete?'complete':'evidence-incomplete'};
 }
 return {contract:C1_ADDITIONAL_SWING_CAPACITY,sourceSessionDate:baseline.date,
  ...(snapshot.fullUniverseSelection?{scan,decisionId:accountPolicy?.decisionId||null,policyVersion:accountPolicy?.version||null}:{}),
  ...(snapshot.fullUniverseSelection?{eligibleSymbols:ratings.filter(r=>['Buy','Strong Buy'].includes(r.rating)).map(r=>r.symbol)}:{}),
  symbols:ratings.filter(r=>['Buy','Strong Buy'].includes(r.rating)&&!held.has(r.symbol)).slice(0,room).map(r=>r.symbol),
  reviews:ratings.map(r=>{
   const risk=Array.isArray(opening.currentEventEvidence)?opening.currentEventEvidence.find(x=>x?.symbol===r.symbol):null;
   const missing=Object.hasOwn(opening,'currentEventEvidence')&&r.screenReview.why==='A current material-event block prevents fresh capital.'&&readC1CurrentEventEvidence(risk,now)==='UNVERIFIED';
   const currentEventReason=snapshot.fullUniverseSelection&&/^(A current material-event block|Current event verification is incomplete)/.test(r.screenReview.why);
   const reason=currentEventReason?(readC1CurrentEventEvidence(risk,now)==='VERIFIED_BLOCKED'?'A current material-event block prevents fresh capital.':'Current event verification is incomplete; purchases remain paused.'):
    missing?'Current event verification is incomplete; purchases remain paused.':r.screenReview.why;
   return {symbol:r.symbol,rating:r.rating,reason,next:r.screenReview.next};
  })};
}

export function isC1AdditionalCapacityOrder(plan,order){
 const evidence=order?.additionalCapacityEvidence;
 return order?.side==='buy'&&order.additionalCapacity===true&&evidence?.contract===C1_ADDITIONAL_SWING_CAPACITY&&
  evidence.sourceSessionDate===plan?.sourceSessionDate&&evidence.symbol===order.symbol&&['Buy','Strong Buy'].includes(evidence.rating);
}

// Current permission may withdraw unfilled purchases without erasing the
// captured eligibility of an already executed fill retained during a replan.
export function isC1CurrentAdditionalCapacityOrder(plan,order){
 return isC1AdditionalCapacityOrder(plan,order)&&plan?.additionalSwingCapacity?.contract===C1_ADDITIONAL_SWING_CAPACITY&&
  plan.additionalSwingCapacity.sourceSessionDate===plan.sourceSessionDate&&(plan.additionalSwingCapacity.symbols.includes(order.symbol)||
   c1FullUniverseSelectionApplies(plan.sourceSessionDate)&&plan.additionalSwingCapacity.eligibleSymbols?.includes(order.symbol)&&
   Object.values(plan.openingBooks||{}).some(book=>book.positions?.[order.symbol]?.shares>0));
}

// Preserve ordinary orders' cash priority. Conditional stops stay after buys
// so their quantity is bounded by the same permitted projected ownership.
export function c1CapacityOrderPriority(orders=[]){
 if(!orders.some(o=>o.additionalCapacity===true))return orders;
 return [...orders.filter(o=>!o.condition&&o.additionalCapacity!==true),
  ...orders.filter(o=>!o.condition&&o.additionalCapacity===true),...orders.filter(o=>o.condition)];
}
// Prospective weekly dispatch. The complete preceding original source is retained.
import {c1WeeklyConsumer} from './c1WeeklyDispatch';
const __c1WeeklyOriginal_c1AdditionalSwingCapacity=c1AdditionalSwingCapacity;c1AdditionalSwingCapacity=function(...args){const next=c1WeeklyConsumer('c1AdditionalSwingCapacity','c1AdditionalSwingCapacity');return next?next(...args):__c1WeeklyOriginal_c1AdditionalSwingCapacity(...args);};
const __c1WeeklyOriginal_isC1AdditionalCapacityOrder=isC1AdditionalCapacityOrder;isC1AdditionalCapacityOrder=function(...args){const next=c1WeeklyConsumer('c1AdditionalSwingCapacity','isC1AdditionalCapacityOrder');return next?next(...args):__c1WeeklyOriginal_isC1AdditionalCapacityOrder(...args);};
const __c1WeeklyOriginal_isC1CurrentAdditionalCapacityOrder=isC1CurrentAdditionalCapacityOrder;isC1CurrentAdditionalCapacityOrder=function(...args){const next=c1WeeklyConsumer('c1AdditionalSwingCapacity','isC1CurrentAdditionalCapacityOrder');return next?next(...args):__c1WeeklyOriginal_isC1CurrentAdditionalCapacityOrder(...args);};
const __c1WeeklyOriginal_c1CapacityOrderPriority=c1CapacityOrderPriority;c1CapacityOrderPriority=function(...args){const next=c1WeeklyConsumer('c1AdditionalSwingCapacity','c1CapacityOrderPriority');return next?next(...args):__c1WeeklyOriginal_c1CapacityOrderPriority(...args);};
