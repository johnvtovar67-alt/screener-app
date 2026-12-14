import {marketSessionDistance,easternMarketClock} from './marketSession';
import {hasC1WeeklyRecordedSales} from './c1WeeklyDispatch';
import {withC1HistoricalPriceEvidence} from './c1AccountSeed';
import {continueC1ActualAccount,reconcileC1ActualAccountFills,c1AccountBooks,c1CompletionRules} from './c1AccountLedger';
import {projectC1AccountSession} from './c1AccountProjection';
import {markC1ReconciledProjectionFill,markC1BrokerageFundedPurchase,markC1AdditionalCapacityPurchase,markC1InitialSwingStopPurchase} from './c1ActualFillReplay';
import {C1_PURCHASE_FUNDING_POLICY} from './c1BrokerageCash';
import {isC1AdditionalCapacityOrder,C1_ADDITIONAL_SWING_CAPACITY} from './c1AdditionalSwingCapacity';
import {buildC1AccountPolicy} from './c1AccountPolicy';
import {reconcileC1FinancialIntraday,reconcileC1FinancialCurrentBooks,c1CashAccountingPlanIdentity} from './c1CashAccounting';

const clone=value=>JSON.parse(JSON.stringify(value));
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const ids=['base','cooldown15','sector40'];
const ownerExitReason='owner-discretionary-exit';

// First-opening plan from actual opening balances. Opening prices and current
// membership still need server provenance before this can carry live authority.
export function planC1ActualAccountOpening({adoption,baseline,opening,observedAt,historySessions,cashAccounting}={}) {
  if(adoption?.nonCashHoldings?.length||cashAccounting){
    if(baseline?.date!==adoption.sourceSessionDate)throw new Error('Use full continued account records after non-cash adoption');
    return planC1ContinuedAccountOpening({adoption,sessions:[baseline],records:[],opening,observedAt,historySessions,cashAccounting});
  }
  return planFromHistory({adoption,baseline,opening,observedAt,books:c1AccountBooks(adoption),sessions:[baseline],historySessions,replay:null});
}
function planFromHistory(input){
  const {adoption,baseline,opening,observedAt,sessions}=input,clock=easternMarketClock(new Date(observedAt));
  if(!baseline||sessions[0]?.date!==adoption.sourceSessionDate||!opening||marketSessionDistance(baseline.date,opening.date)!==1||!clock?.isSessionDay||clock.key!==opening.date||clock.minutes<570)throw new Error('The next observed market opening is required');
  return projectC1AccountSession(input);
}

export function c1ProjectionFills(activity,adoption,acceptedFills,baseline){
  const bySleeve=Object.fromEntries(ids.map(id=>[id,[]]));
  const signals=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(signal=>[signal.symbol,signal]));
  for(const fill of acceptedFills){
    const order=activity.plan.orders.find(o=>o.id===fill.orderId),scale=adoption.seeds[order?.sleeve]?.actualDollarsPerModelDollar;
    if(!order||!positive(scale))throw new Error('Recorded intraday fill lost its C1 sleeve evidence');
    const originalTarget=Number.isFinite(order.targetShares)?order.targetShares:
      order.side==='buy'?(activity.plan.openingBooks[order.sleeve].positions[fill.symbol]?.shares||0)+order.shares:null;
    const normalized={id:fill.id,orderId:fill.orderId,executedAt:fill.executedAt,symbol:fill.symbol,side:fill.side,reason:order.reason,shares:fill.shares/scale,price:fill.price,fee:fill.fee/scale,...(Number.isFinite(originalTarget)?{targetShares:originalTarget/scale}:{})};
    if(activity.plan.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY)markC1BrokerageFundedPurchase(normalized,activity.date);
    if(isC1AdditionalCapacityOrder(activity.plan,order))markC1AdditionalCapacityPurchase(normalized,activity.date);
    markC1InitialSwingStopPurchase(normalized,activity.date,order);
    bySleeve[order.sleeve].push(markC1ReconciledProjectionFill(normalized,activity.date,signals.get(fill.symbol)));
  }
  return bySleeve;
}

// Re-run the unchanged current-session queue with already-recorded fills. This
// can expose the next queued entry after an unplanned owner sale frees a slot.
export function c1HasFinancialRecordedSales({activity,cashAccounting}={}){
 if(!cashAccounting)return hasC1WeeklyRecordedSales(activity);
  c1CashAccountingPlanIdentity(cashAccounting);
  if(hasC1WeeklyRecordedSales(activity,true))return true;
  return Boolean(activity?.fills?.some(fill=>fill.side==='sell'&&activity.plan.orders.some(order=>
    order.id===fill.orderId&&order.side==='sell'&&!order.condition&&order.reason!==ownerExitReason)));
}
export function replanC1IntradayAccountOpening({adoption,sessions,historySessions,records,cashReconciliations,opening,observedAt,completionPolicy,activity,authorityPlan,accountPolicy,brokerageCashAvailable,cashAccounting}={}){
  const financialFacts=c1HasFinancialRecordedSales({activity,cashAccounting});
  if(!activity?.tickets?.some(t=>t.recordingReason===ownerExitReason)&&!financialFacts)return {activity,plan:authorityPlan};
  if(authorityPlan?.providerVerified!==true||activity.date!==authorityPlan.date||activity.plan.sourceSessionDate!==authorityPlan.sourceSessionDate)throw new Error('Verified current-session plan required after the recorded owner exit');
  adoption=withC1HistoricalPriceEvidence(adoption,historySessions||sessions,{historicalAdoption:true});
  const continued=continueC1ActualAccount({adoption,sessions,historySessions:historySessions||sessions,records,cashReconciliations,observedAt,cashAccounting});
  const originalResult=reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt});
  const actual=cashAccounting?reconcileC1FinancialIntraday({originalResult,effectiveOpeningBooks:continued.books,completedContinued:continued,cashAccounting,activity,now:new Date(observedAt)}):originalResult;
  const rules=c1CompletionRules([...records,{date:opening.date,completionPolicy}],adoption.sourceSessionDate),projectionFills=c1ProjectionFills(activity,adoption,actual.fills,sessions.at(-1));
  const facts=buildC1AccountPolicy({contract:'c1-private-account-v1',adoption,records,intradayActivity:activity,revision:accountPolicy?.accountRevision??authorityPlan.accountPolicy?.accountRevision},{date:opening.date,now:new Date(observedAt),cashAccounting});
  const currentPolicy={...(accountPolicy||continued.accountPolicy),...facts,operationalRiskReceipts:continued.accountPolicy?.operationalRiskReceipts};
  const remaining=planFromHistory({adoption,baseline:sessions.at(-1),opening,observedAt,books:actual.books,sessions,historySessions:historySessions||sessions,replay:continued.replay,projectionFills,accountCompletionRules:rules,
    accountPolicy:currentPolicy,brokerageCashAvailable,cashAccounting,financialContinued:continued,financialCurrent:actual,purchaseFundingIndependent:authorityPlan.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY,additionalSwingCapacity:authorityPlan.additionalSwingCapacity?.contract===C1_ADDITIONAL_SWING_CAPACITY,prospectiveSwingStopPolicy:authorityPlan.prospectiveSwingStopPolicy});
  const filledByOrder=new Map();
  for(const fill of actual.fills)filledByOrder.set(fill.orderId,(filledByOrder.get(fill.orderId)||0)+fill.shares);
  // Preserve the executed quantity under its original identity. Any unfilled
  // remainder needs a distinct, currently gated order from the new projection.
  const evidenceOrders=activity.plan.orders.filter(order=>filledByOrder.has(order.id))
    .map(order=>order.side==='buy'?{...order,shares:filledByOrder.get(order.id),
      ...(order.fullWeeklyPurchase?{}:{targetShares:Number.isFinite(order.targetShares)?order.targetShares:
        (activity.plan.openingBooks[order.sleeve].positions[order.symbol]?.shares||0)+order.shares})}:financialFacts?{...order,shares:filledByOrder.get(order.id)}:{...order});
  // Recording-only exits lack model phases. Restore the phase on the
  // reconciled copy only for exact protective orders from c1RecordedExitPlan.
  if(remaining.researchFullWeeklyConstruction?.FSeal&&activity.plan.recordingOnly){
    for(const order of evidenceOrders){
      if(order.side!=='sell'||order.phase!==undefined||order.executable!==false||order.date!==activity.date)continue;
      const prefix='recorded-exit:'+order.sleeve+':'+activity.date+':';
      if(order.id===prefix+'stop:'+order.symbol&&order.reason==='initial-stop'&&order.condition==='stop-triggered')order.phase=4;
      if(order.id===prefix+order.symbol&&!order.condition){
        if(order.reason==='portfolio-drawdown-stop')order.phase=2;
        if(['recent-momentum-profit-protection','initial-stop','invalidation-stop','ratcheted-stop','profit-trailing-stop'].includes(order.reason))order.phase=1;
      }
    }
  }
  const idsSeen=new Set(evidenceOrders.map(o=>o.id)),futureOrders=remaining.orders.map(order=>{
    let id=order.id;
    while(idsSeen.has(id))id='replacement:'+id+':'+order.symbol+':'+order.side;
    idsSeen.add(id);
    return {...order,id,postExitReplacement:true};
  });
  // A captured loss episode remains pending until its actual exit completes
  // and the normal next-opening receipt can authorize its one-use reference.
  // Corrected cash cannot cancel that recorded episode or reset it intraday.
  const pendingRisk=new Set(financialFacts?ids.filter(id=>{
    const risk=activity.plan.riskBySleeve?.[id];
    return positive(risk?.highWater)&&(risk.paused===true||risk.operationalRisk?.requiresLiquidationEpoch===true)&&
      activity.plan.orders.some(order=>order.sleeve===id&&order.side==='sell'&&!order.condition&&order.reason==='portfolio-drawdown-stop');
  }):[]);
  if(pendingRisk.size){
    const riskBySleeve=clone(remaining.riskBySleeve);
    for(const id of pendingRisk)riskBySleeve[id]={...riskBySleeve[id],paused:true,operationalRisk:{...riskBySleeve[id].operationalRisk,
      requiresLiquidationEpoch:true,purchaseRiskReady:false,status:'recorded-loss-exit-awaiting-next-eligible-opening'}};
    remaining.riskBySleeve=riskBySleeve;
    remaining.orders=remaining.orders.filter(order=>order.side!=='buy'||!pendingRisk.has(order.sleeve));
    for(const order of actual.outstanding.filter(order=>pendingRisk.has(order.sleeve)&&order.side==='sell'&&!order.condition&&order.reason==='portfolio-drawdown-stop')){
      const held=actual.books[order.sleeve].positions[order.symbol]?.shares||0;
      if(!held)continue;
      const shares=Math.min(order.shares,held),existing=futureOrders.find(row=>row.sleeve===order.sleeve&&row.symbol===order.symbol&&row.side==='sell'&&!row.condition);
      if(existing)existing.shares=Math.max(existing.shares,shares);
      else {let id=order.id;while(idsSeen.has(id))id='pending-recorded-loss:'+id;idsSeen.add(id);futureOrders.push({...order,id,shares});}
    }
    for(let i=futureOrders.length-1;i>=0;i--)if(futureOrders[i].side==='buy'&&pendingRisk.has(futureOrders[i].sleeve))futureOrders.splice(i,1);
  }
  const {cashAccounting:remainingCashAccounting,...recordingPlan}=remaining;
  const plan={...recordingPlan,...(activity.plan.cashAccounting?{cashAccounting:clone(activity.plan.cashAccounting)}:{}),providerVerified:true,sourceReceipt:clone(authorityPlan.sourceReceipt),quoteValidUntil:authorityPlan.quoteValidUntil,openingBooks:clone(activity.plan.openingBooks),orders:[...clone(evidenceOrders),...futureOrders]};
  if(financialFacts){if(activity.plan.riskBySleeve)plan.riskBySleeve=clone(activity.plan.riskBySleeve);else delete plan.riskBySleeve;}
  reconcileC1ActualAccountFills({plan,fills:activity.fills,observedAt});
  const nextActivity={...activity,...(financialFacts?{entryPlanEvidence:activity.entryPlanEvidence||clone(activity.plan)}:{}),plan:clone(plan),recordingEvidence:clone(plan)};
  const currentPlan=financialFacts?{...remaining,providerVerified:true,sourceReceipt:clone(authorityPlan.sourceReceipt),quoteValidUntil:authorityPlan.quoteValidUntil,
    openingBooks:actual.books,orders:[...clone(evidenceOrders),...futureOrders]}:plan;
  return {activity:nextActivity,plan:currentPlan};
}

export function planC1ContinuedAccountOpening({adoption,sessions,historySessions,records,cashReconciliations,opening,observedAt,completionPolicy,purchaseFundingIndependent=false,additionalSwingCapacity=false,prospectiveSwingStopPolicy=null,accountPolicy,brokerageCashAvailable,cashAccounting,currentActivity}={}) {
  adoption=withC1HistoricalPriceEvidence(adoption,historySessions||sessions,{historicalAdoption:true});
  const continued=continueC1ActualAccount({adoption,sessions,historySessions:historySessions||sessions,records,cashReconciliations,observedAt,cashAccounting});
  const financialCurrent=cashAccounting?reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting,now:new Date(observedAt),activity:currentActivity,
    originalResult:currentActivity?reconcileC1ActualAccountFills({plan:currentActivity.plan,fills:currentActivity.fills,observedAt}):undefined}):null;
  return planFromHistory({adoption,baseline:sessions.at(-1),opening,observedAt,books:financialCurrent?.books||continued.books,sessions,historySessions:historySessions||sessions,replay:continued.replay,accountPolicy:accountPolicy||continued.accountPolicy,brokerageCashAvailable,cashAccounting,financialContinued:continued,financialCurrent,accountCompletionRules:c1CompletionRules([...records,{date:opening.date,completionPolicy}],adoption.sourceSessionDate),purchaseFundingIndependent,additionalSwingCapacity,prospectiveSwingStopPolicy});
}
