import {c1NonCashEvents,applyC1NonCashBooks,markC1NonCashReplay,c1NonCashHoldingHistory} from './c1NonCashAdoption';
import {simulatePointInTimePortfolio} from './c1RecentMomentumAccountSimulator';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {marketSessionDistance,easternMarketClock,latestCompletedMarketSessionDay} from './marketSession';
import {c1HistoricalPriceEvidence,withC1HistoricalPriceEvidence} from './c1AccountSeed';
import {reconstructC1LegacyOrderIdentity} from './c1LegacyOrderIdentity';
import {markC1ReconciledRankSale,markC1BrokerageFundedPurchase,markC1AdditionalCapacityPurchase,markC1InitialSwingStopPurchase,markC1ReconciledAccountFill} from './c1ActualFillReplay';
import {C1_PURCHASE_FUNDING_POLICY} from './c1BrokerageCash';
import {isC1AdditionalCapacityOrder} from './c1AdditionalSwingCapacity';
import {c1CapturedInitialSwingStop} from './c1SwingStopPolicy';
import {buildC1AccountPolicy,c1AccountPolicyNextSession,c1AccountPolicyApplies} from './c1AccountPolicy';
import {captureC1OperationalRiskLiquidation} from './c1OperationalRiskEpoch';
import {createC1CashAccountingBridge,c1OriginalCashAccountingPlan,advanceC1CashAccountingBridge,deriveC1CashAccounting} from './c1CashAccounting';

const clone=value=>JSON.parse(JSON.stringify(value));
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const whole=value=>{const n=Math.round(value);if(Math.abs(value-n)>1e-7||!Number.isSafeInteger(n)||n<0)throw new Error('Whole-share sleeve ownership required');return n;};
const ids=['base','cooldown15','sector40'];
const ownerExitReason='owner-discretionary-exit';
const completedAddReason='owner-confirmed-completed-add';
const issuedBuyReason='recorded-issued-buy';

// A factual purchase-date correction changes the adopted lifecycle date, not
// the immutable broker execution's ownership, basis or cash evidence.
function accountEconomics(books){
  return JSON.stringify(ids.map(id=>({cash:books[id]?.cash,positions:Object.entries(books[id]?.positions||{}).sort(([a],[b])=>a.localeCompare(b)).map(([symbol,p])=>[symbol,p.shares,p.avgCost])})));
}

function applyCashReconciliations(books,reconciliations=[],signedAccounting=false){
  if(!Array.isArray(reconciliations)||reconciliations.length>100)throw new Error('Invalid cash reconciliation history');
  const next=clone(books);
  let priorRevision=0;
  for(const event of reconciliations){
    if(event?.contract!=='c1-broker-cash-reconciliation-v1'||!Number.isSafeInteger(event.revision)||event.revision<=priorRevision||
      !Number.isFinite(event.amount)||Math.abs(Math.round(event.amount*100)-event.amount*100)>1e-7||
      !Number.isFinite(event.balanceBefore)||!Number.isFinite(event.balanceAfter)||Math.abs(event.balanceBefore+event.amount-event.balanceAfter)>1e-7||
      typeof event.recordedAt!=='string'||!Number.isFinite(Date.parse(event.recordedAt))||event.source!=='broker-statement-balance')throw new Error('Invalid cash reconciliation event');
    const total=ids.reduce((sum,id)=>sum+next[id].cash,0);
    let allocated=0;
    ids.forEach((id,index)=>{
      const amount=index===ids.length-1?event.amount-allocated:event.amount*(total?next[id].cash/total:({base:.25,cooldown15:.5,sector40:.25}[id]));
      next[id].cash+=amount;allocated+=amount;
      if(!signedAccounting&&next[id].cash<-.000001)throw new Error('Cash reconciliation exceeds the recorded account balance');
    });
    priorRevision=event.revision;
  }
  return next;
}

export function c1ReplayRecordingEvidence(plan,record){
  const evidence=record.recordingEvidence;
  const recordedOrders=evidence?.orders?.filter(o=>o.reason===ownerExitReason||o.reason===completedAddReason||o.reason===issuedBuyReason||o.postExitReplacement===true)||[];
  if(!recordedOrders.length)return plan;
  if(evidence.date!==plan.date||evidence.sourceSessionDate!==plan.sourceSessionDate||accountEconomics(evidence.openingBooks)!==accountEconomics(plan.openingBooks))throw new Error('Recorded owner exit evidence does not match the reconstructed account');
  const sequentialOwnerEvidence=c1AccountPolicyApplies(plan.date)&&Array.isArray(record.fills)&&record.fills.length>0;
  if(sequentialOwnerEvidence){
    const observedAt=record.fills.reduce((latest,fill)=>Date.parse(fill.executedAt)>Date.parse(latest)?fill.executedAt:latest,record.fills[0].executedAt);
    reconcileC1ActualAccountFills({plan:evidence,fills:record.fills,observedAt});
  }
  const orders=[...plan.orders],idsSeen=new Set(orders.map(o=>o.id));
  for(const order of recordedOrders){
    const held=plan.openingBooks[order.sleeve]?.positions[order.symbol]?.shares,ownerExit=order.reason===ownerExitReason,completedAdd=order.reason===completedAddReason;
    const acquired=sequentialOwnerEvidence?record.fills.filter(fill=>fill.side==='buy'&&fill.symbol===order.symbol&&evidence.orders.find(original=>original.id===fill.orderId)?.sleeve===order.sleeve).reduce((sum,fill)=>sum+fill.shares,0):0;
    const ownerCapacityVerified=sequentialOwnerEvidence?order.shares<=(held||0)+acquired:order.shares===held;
    if(completedAdd||order.reason===issuedBuyReason){
      const posted=(record.fills||[]).filter(fill=>fill.orderId===order.id);
      if(order.side!=='buy'||order.recordingOnly!==true||order.executable!==false||(completedAdd&&!(held>0))||!posted.length||
        posted.reduce((sum,fill)=>sum+fill.shares,0)!==order.shares)throw new Error('Invalid completed addition accounting evidence');
      for(const fill of posted){
        const earlier=record.fills.filter(row=>row.id!==fill.id&&Date.parse(row.executedAt)<=Date.parse(fill.executedAt));
        const atExecution=reconcileC1ActualAccountFills({plan:evidence,fills:earlier,observedAt:fill.executedAt});
        if(completedAdd&&!(atExecution.books[order.sleeve]?.positions[order.symbol]?.shares>0))throw new Error('Completed addition lost its existing allocation at execution');
      }
    }
    if(!ids.includes(order.sleeve)||!Number.isSafeInteger(order.shares)||order.shares<=0||(ownerExit?(order.side!=='sell'||order.recordingOnly!==true||!ownerCapacityVerified):(!['buy','sell'].includes(order.side)||(order.side==='buy'&&['MSTR','SCHW'].includes(order.symbol))||!positive(order.estimatedPrice))))throw new Error('Invalid recorded owner exit evidence');
    if(idsSeen.has(order.id)){
      const index=orders.findIndex(o=>o.id===order.id),existing=orders[index];
      if(existing.symbol===order.symbol&&existing.side===order.side&&existing.sleeve===order.sleeve&&existing.reason===order.reason)continue;
      // Numeric model-order IDs were historically based on queue position.
      // A later authorized strategy repair can legitimately assign that old
      // ID to a different hypothetical order. The immutable, broker-filled
      // replacement evidence must win for its completed session; ownership,
      // cash, quantity, price, fee and execution time still replay unchanged.
      if(order.postExitReplacement!==true)throw new Error('Recorded replacement order identity changed');
      orders.splice(index,1,clone(order));
      continue;
    }
    orders.push(clone(order));idsSeen.add(order.id);
  }
  return {...plan,orders};
}

export function c1CompletionPolicy(positionContext=[]){
  return {version:1,partialSymbols:positionContext.filter(p=>p.stage==='half').map(p=>p.symbol).sort()};
}
export function c1CompletionRules(records,sourceDate){
  return records.flatMap((record,index)=>{
    if(!record.completionPolicy)return [];
    const policy=record.completionPolicy;
    if(policy.version!==1||!Array.isArray(policy.partialSymbols)||policy.partialSymbols.some(s=>typeof s!=='string'||!/^[A-Z][A-Z0-9.-]{0,14}$/.test(s)))throw new Error('Invalid dated completion policy');
    return [{date:record.date,priorDate:index?records[index-1].date:sourceDate,partialSymbols:policy.partialSymbols}];
  });
}

export function c1AccountBooks(adoption) {
  if(adoption?.contract!=='c1-prospective-account-adoption-v1'||!adoption.seeds)throw new Error('Accepted prospective account required');
  const books={};
  for(const id of ids){
    const seed=adoption.seeds[id],scale=seed?.actualDollarsPerModelDollar;
    if(!positive(scale)||seed.sleeve!==id)throw new Error('Account unit conversion missing');
    books[id]={cash:seed.cash*scale,positions:Object.fromEntries(seed.positions.map(p=>[p.symbol,{shares:whole(p.shares*scale),avgCost:p.entryPrice,openedAt:p.openedAt}]))};
  }
  if(Math.abs(ids.reduce((sum,id)=>sum+books[id].cash,0)-adoption.actualCash)>1e-6)throw new Error('Opening account cash does not reconcile');
  return books;
}

// Actual posted economics, including partial fills, are conserved per sleeve.
// Unfilled orders remain outstanding; projected balances are never adopted.
export function reconcileC1ActualAccountFills({plan,fills,observedAt}={}) {
  if(plan?.contract!=='c1-actual-account-opening-plan-v1'||!Array.isArray(fills)||fills.length>10000)throw new Error('Account plan and actual fill records required');
  const now=new Date(observedAt);
  if(!Number.isFinite(now.getTime()))throw new Error('Valid reconciliation time required');
  const books=clone(plan.openingBooks),orders=new Map(plan.orders.map(o=>[o.id,o])),seen=new Map(),quantities=new Map();
  if(orders.size!==plan.orders.length)throw new Error('Duplicate account order');
  let lastTime=-Infinity;
  for(const fill of fills){
    if(typeof fill.id!=='string'||!fill.id||fill.id.length>200)throw new Error('Unique actual fill ID required');
    if(seen.has(fill.id)){if(JSON.stringify(seen.get(fill.id))!==JSON.stringify(fill))throw new Error('Conflicting actual fill ID');continue;}
    const order=orders.get(fill.orderId),time=new Date(fill.executedAt),clock=easternMarketClock(time);
    if(!order||order.symbol!==fill.symbol||order.side!==fill.side)throw new Error('Actual fill does not match an account order');
    c1CapturedInitialSwingStop(order);
    if(order.additionalCapacity===true&&!isC1AdditionalCapacityOrder(plan,order))throw new Error('Additional purchase lacks captured qualification evidence');
    if(!Number.isFinite(time.getTime())||time>now||time.getTime()<lastTime||clock?.key!==plan.date||clock.isSessionDay!==true||clock.minutes<570)throw new Error('Invalid actual execution time');
    if(!Number.isSafeInteger(fill.shares)||fill.shares<=0||!positive(fill.price)||typeof fill.fee!=='number'||!Number.isFinite(fill.fee)||fill.fee<0)throw new Error('Actual quantity, execution price and fee required');
    const filled=(quantities.get(order.id)||0)+fill.shares;
    if(filled>order.shares)throw new Error('Actual fills exceed the planned account order');
    const book=books[order.sleeve],position=book.positions[fill.symbol],delta=fill.side==='buy'?fill.shares:-fill.shares;
    const shares=(position?.shares||0)+delta,cash=book.cash-delta*fill.price-fill.fee;
    const independentlyFunded=plan.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY;
    if(shares<0||(!independentlyFunded&&cash< -1e-6))throw new Error('Actual fill oversells or exceeds its sleeve cash');
    // This is a signed historical accounting residual, not brokerage cash or
    // margin. Only an actual posted fill debits it; no transfer is fabricated.
    book.cash=independentlyFunded?cash:Math.max(0,cash);
    if(shares){
      const avgCost=fill.side==='buy'?((position?.shares||0)*(position?.avgCost||0)+fill.shares*fill.price+fill.fee)/shares:position.avgCost;
      book.positions[fill.symbol]={shares,avgCost,openedAt:position?.openedAt||plan.date};
    }else delete book.positions[fill.symbol];
    seen.set(fill.id,clone(fill));quantities.set(order.id,filled);lastTime=time.getTime();
  }
  const outstanding=plan.orders.map(o=>({...o,shares:Math.min(o.shares-(quantities.get(o.id)||0),o.condition==='stop-triggered'?(books[o.sleeve].positions[o.symbol]?.shares||0):Infinity)})).filter(o=>o.shares>0);
  return {contract:'c1-actual-account-fills-v1',status:outstanding.length?'partial':'recorded',date:plan.date,books,
    fills:[...seen.values()],outstanding,actualCash:ids.reduce((sum,id)=>sum+books[id].cash,0),
    executable:false,modelAdvanceAuthorized:false,brokerageVerified:false};
}


// Rebuild from the immutable adoption and actual executions. All state inside
// the strategy (including age, stops and cooldowns) is replayed chronologically;
// it is never reset by re-normalizing today's equity into a new account.
export function continueC1ActualAccount({adoption,sessions,historySessions,records,cashReconciliations,observedAt,cashAccounting}={}) {
  const sourceAdoption=adoption,priceHistory=historySessions||sessions;
  adoption=withC1HistoricalPriceEvidence(adoption,priceHistory,{historicalAdoption:true});
  const nonCashEvents=c1NonCashEvents(adoption,priceHistory);
  let books=applyC1NonCashBooks(c1AccountBooks(adoption),nonCashEvents,adoption.sourceSessionDate);
  if(!Array.isArray(sessions)||!sessions.length||sessions[0]?.date!==adoption.sourceSessionDate||!Array.isArray(records)||records.length!==sessions.length-1)throw new Error('Complete account sessions and execution records required');
  const latest=latestCompletedMarketSessionDay(observedAt);
  if(!latest||sessions.at(-1).date>latest)throw new Error('Account continuation requires completed sessions');
  const financialBridge=cashAccounting?createC1CashAccountingBridge({context:cashAccounting,adoption,sessions,historySessions:priceHistory,cashReconciliations}):null;
  const replay=Object.fromEntries(ids.map(id=>[id,{contract:'c1-actual-fill-replay-v1',sessions:[]}]));
  const prospectivePolicyActive=c1AccountPolicyApplies(c1AccountPolicyNextSession(sessions.at(-1).date));
  const reconciledPolicyRecords=[],operationalRiskReceipts={},lastObservedRisk=new Map(),pendingRiskEpisodes=new Map();
  for(let i=1;i<sessions.length;i++){
    const session=sessions[i],record=records[i-1];
    if(record?.date!==session.date||record.complete!==true||marketSessionDistance(sessions[i-1].date,session.date)!==1)throw new Error('Confirm complete actual activity for each consecutive session');
    // Empty sessions retain actual ownership. Captured executions use their
    // immutable plan, never today's opening clock or a newly projected queue.
    // Older confirmed records lack that plan; their original numeric order IDs
    // still require deterministic dated reconstruction before fills can replay.
    const capturedPlan=record.executionEvidence||record.fills?.length&&c1ReplayRecordingEvidence(reconstructC1LegacyOrderIdentity({adoption,baseline:sessions[i-1],opening:{...session,...(record.entryRecheck?{entryRecheck:record.entryRecheck}:{})},record,observedAt,books,sessions:sessions.slice(0,i),replay,accountCompletionRules:c1CompletionRules(records.slice(0,i),adoption.sourceSessionDate)}),record);
    if(!Array.isArray(record.fills))throw new Error('Account actual fill records required');
    // Saved plans contain broker cash corrections already accepted before
    // their session. The strategy replay retains its original model units;
    // the same corrections are applied once to the returned accounting books.
    const signedAccounting=records.slice(0,i-1).some(row=>row.executionEvidence?.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY);
    const expectedBooks=record.executionEvidence?applyCashReconciliations(books,(cashReconciliations||[]).filter(event=>event.effectiveSessionDate<=sessions[i-1].date),signedAccounting):books;
    const bridged=financialBridge?c1OriginalCashAccountingPlan({bridge:financialBridge,plan:capturedPlan,originalExpectedBooks:expectedBooks}):{plan:capturedPlan,financial:false},plan=bridged.plan;
    if(plan&&(plan.contract!=='c1-actual-account-opening-plan-v1'||plan.date!==session.date||plan.sourceSessionDate!==sessions[i-1].date||accountEconomics(plan.openingBooks)!==accountEconomics(expectedBooks)))throw new Error('Recorded execution evidence does not match the completed account');
    if(plan)c1ReplayRecordingEvidence(plan,{recordingEvidence:plan,fills:record.fills});
    const accepted=plan?reconcileC1ActualAccountFills({plan:{...plan,openingBooks:books},fills:record.fills,observedAt}):{books,fills:[]};
    if(financialBridge)advanceC1CashAccountingBridge({bridge:financialBridge,day:{date:session.date,plan,capturedPlan,financial:bridged.financial,accepted}});
    reconciledPolicyRecords.push(plan?{...record,executionEvidence:plan}:record);
    if(plan&&prospectivePolicyActive&&!bridged.financial){
      for(const id of ids){
        const risk=plan.riskBySleeve?.[id],prior=lastObservedRisk.get(id);
        const sameDayPrior=record.entryPlanEvidence?.riskBySleeve?.[id];
        const documentedEpisode=risk?.operationalRisk?.requiresLiquidationEpoch===true;
        const exactTransition=risk?.paused===true&&(sameDayPrior?.paused===false||prior?.paused===false&&marketSessionDistance(prior.date,record.date)===1);
        // A morning plan can predate the actual owner-recorded liquidation.
        // When all held shares are actually sold, conserved net cash proves
        // the threshold without inventing an intraday market observation.
        const flat=Object.keys(accepted.books[id].positions).length===0;
        const verifiedFlatBreach=flat&&Object.keys(books[id].positions).length>0&&positive(risk?.highWater)&&accepted.books[id].cash<=risk.highWater*(1-C1_FROZEN_OPTIONS[id].portfolioDrawdownStopPct/100);
        if(risk?.paused===false&&!documentedEpisode&&!verifiedFlatBreach)pendingRiskEpisodes.delete(id);
        if(documentedEpisode||exactTransition||verifiedFlatBreach)pendingRiskEpisodes.set(id,{triggerDate:documentedEpisode?risk.operationalRisk.triggerDate:pendingRiskEpisodes.get(id)?.triggerDate||record.date});
        if((risk?.paused===true||verifiedFlatBreach)&&pendingRiskEpisodes.has(id)){
          const originalTriggerDate=pendingRiskEpisodes.get(id).triggerDate;
          const receipt=captureC1OperationalRiskLiquidation({allocation:id,triggerDate:originalTriggerDate,completedDate:record.date,historicalPeak:risk.highWater,
            openingBook:books[id],closingBook:accepted.books[id],fills:accepted.fills.filter(f=>plan.orders.find(o=>o.id===f.orderId)?.sleeve===id),orders:plan.orders.filter(o=>o.sleeve===id),risk,
            ...(flat?{observedRiskEquity:accepted.books[id].cash}:Number.isFinite(risk?.operationalRisk?.observedRiskEquity)?{observedRiskEquity:risk.operationalRisk.observedRiskEquity}:{})});
          if(receipt){(operationalRiskReceipts[id]||(operationalRiskReceipts[id]=[])).push(receipt);pendingRiskEpisodes.delete(id);}
        }
        if(risk)lastObservedRisk.set(id,{date:record.date,...risk});
      }
    }
    for(const id of ids){
      const scale=adoption.seeds[id].actualDollarsPerModelDollar;
      replay[id].sessions.push({date:session.date,fills:accepted.fills.filter(f=>plan.orders.find(o=>o.id===f.orderId).sleeve===id).map(f=>{
        const normalized=markC1ReconciledRankSale({...f,reason:plan.orders.find(o=>o.id===f.orderId).reason,shares:f.shares/scale,fee:f.fee/scale,...(Number.isFinite(plan.orders.find(o=>o.id===f.orderId).targetShares)?{targetShares:plan.orders.find(o=>o.id===f.orderId).targetShares/scale}:{})},session.date);
        if(isC1AdditionalCapacityOrder(plan,plan.orders.find(o=>o.id===f.orderId)))markC1AdditionalCapacityPurchase(normalized,session.date);
        markC1InitialSwingStopPurchase(normalized,session.date,plan.orders.find(o=>o.id===f.orderId));
        if(plan.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY)markC1BrokerageFundedPurchase(normalized,session.date);
        const sourceSignal=[...(sessions[i-1].positionSignals||[]),...(sessions[i-1].signals||[]),...(sessions[i-1].accountHoldingSignals||[])].find(row=>row.symbol===f.symbol)||null;
        return markC1ReconciledAccountFill(normalized,session.date,sourceSignal);
      })});
    }
    books=applyC1NonCashBooks(accepted.books,nonCashEvents,session.date);
  }
  let accountPolicy=buildC1AccountPolicy({contract:'c1-private-account-v1',adoption:sourceAdoption,records:reconciledPolicyRecords},{date:c1AccountPolicyNextSession(sessions.at(-1).date),now:new Date(observedAt)});
  accountPolicy={...accountPolicy,operationalRiskReceipts};
  if(accountPolicy.active)for(const id of ids)replay[id].accountPolicy=accountPolicy;
  const sleeves={};
  for(const id of ids){
    const seed=adoption.seeds[id],scale=seed.actualDollarsPerModelDollar;
    markC1NonCashReplay(replay[id],adoption,id,priceHistory);
    const run=simulatePointInTimePortfolio({sessions,recentMomentumHistorySessions:priceHistory},{...C1_FROZEN_OPTIONS[id],startDate:seed.asOfSession,endDate:sessions.at(-1).date,liquidateAtEnd:false,...(records.some(r=>r.completionPolicy)?{accountCompletionRules:c1CompletionRules(records,adoption.sourceSessionDate)}:{})},seed,replay[id]);
    if(Math.abs(run.actualCash*scale-books[id].cash)>1e-6)throw new Error('Continued strategy cash differs from actual fills');
    const held=new Map(run.openPositions.map(p=>[p.symbol,whole(p.shares*scale)]));
    if(held.size!==Object.keys(books[id].positions).length||Object.entries(books[id].positions).some(([symbol,p])=>held.get(symbol)!==p.shares))throw new Error('Continued strategy ownership differs from actual fills');
    sleeves[id]=run;
  }
  if(accountPolicy.active){
    const activeExitSymbols=[...new Set(ids.flatMap(id=>sleeves[id].pendingDecisions.filter(order=>order.side==='sell'&&!order.condition).map(order=>order.symbol)))].sort();
    accountPolicy={...accountPolicy,activeExitSymbols};
    for(const id of ids){
      replay[id].accountPolicy=accountPolicy;
      if(!activeExitSymbols.length)continue;
      const seed=adoption.seeds[id];
      sleeves[id]=simulatePointInTimePortfolio({sessions,recentMomentumHistorySessions:priceHistory},{...C1_FROZEN_OPTIONS[id],startDate:seed.asOfSession,endDate:sessions.at(-1).date,liquidateAtEnd:false,accountPolicy,
        ...(records.some(r=>r.completionPolicy)?{accountCompletionRules:c1CompletionRules(records,adoption.sourceSessionDate)}:{})},seed,replay[id]);
    }
  }
  const holdingRankings={};
  for(const id of ids)for(const position of sleeves[id].openPositions){
    if(position.rankVerified!==true)continue;
    const eligible=Number.isSafeInteger(position.lastC1Rank)&&position.lastC1Rank>0;
    const eligibleCount=Number.isSafeInteger(position.lastC1EligibleCount)&&position.lastC1EligibleCount>=0?position.lastC1EligibleCount:0;
    if(!holdingRankings[position.symbol])holdingRankings[position.symbol]={};
    holdingRankings[position.symbol][id]={
      rank:eligible?position.lastC1Rank:eligibleCount+1,
      eligible,
      eligibleCount,
      peerCount:eligibleCount,
      source:'authoritative-opportunities'
    };
  }
  books=applyCashReconciliations(books,cashReconciliations,records.some(row=>row.executionEvidence?.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY));
  const holdingPriceHistory={};
  for(const event of nonCashEvents.filter(e=>e.effectiveSessionDate<=sessions.at(-1).date))holdingPriceHistory.MRNA=c1NonCashHoldingHistory(event,priceHistory,sessions.at(-1).date);
  for(const position of Object.values(sourceAdoption.seeds).flatMap(seed=>seed.positions))if(!holdingPriceHistory[position.symbol])holdingPriceHistory[position.symbol]=c1HistoricalPriceEvidence(position,priceHistory,sessions.at(-1).date,{historicalAdoption:true});
  const original={contract:'c1-actual-account-continuation-v1',sourceSessionDate:sessions.at(-1).date,...(nonCashEvents.length?{nonCashAdoptions:nonCashEvents.filter(e=>e.effectiveSessionDate<=sessions.at(-1).date)}:{}),books,sleeves,replay,holdingRankings,holdingPriceHistory,
    ...(accountPolicy.active?{accountPolicy,operationalRiskReceipts}:{}),actualCash:ids.reduce((sum,id)=>sum+books[id].cash,0),actualFillsApplied:true,executable:false,providerVerified:false};
  return cashAccounting?deriveC1CashAccounting({context:cashAccounting,original,adoption,sessions,historySessions:priceHistory,cashReconciliations,
    completionRules:c1CompletionRules(records,adoption.sourceSessionDate),bridge:financialBridge,
    effectiveAccountPolicy:buildC1AccountPolicy({contract:'c1-private-account-v1',adoption:sourceAdoption,records:reconciledPolicyRecords},
      {date:c1AccountPolicyNextSession(sessions.at(-1).date),now:new Date(observedAt),cashAccounting})}):original;
}
// Prospective weekly dispatch. The complete preceding original source is retained.
import {c1WeeklyConsumer} from './c1WeeklyDispatch';
const __c1WeeklyOriginal_c1ReplayRecordingEvidence=c1ReplayRecordingEvidence;c1ReplayRecordingEvidence=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','c1ReplayRecordingEvidence');return next?next(...args):__c1WeeklyOriginal_c1ReplayRecordingEvidence(...args);};
const __c1WeeklyOriginal_c1CompletionPolicy=c1CompletionPolicy;c1CompletionPolicy=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','c1CompletionPolicy');return next?next(...args):__c1WeeklyOriginal_c1CompletionPolicy(...args);};
const __c1WeeklyOriginal_c1CompletionRules=c1CompletionRules;c1CompletionRules=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','c1CompletionRules');return next?next(...args):__c1WeeklyOriginal_c1CompletionRules(...args);};
const __c1WeeklyOriginal_c1AccountBooks=c1AccountBooks;c1AccountBooks=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','c1AccountBooks');return next?next(...args):__c1WeeklyOriginal_c1AccountBooks(...args);};
const __c1WeeklyOriginal_reconcileC1ActualAccountFills=reconcileC1ActualAccountFills;reconcileC1ActualAccountFills=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','reconcileC1ActualAccountFills');return next?next(...args):__c1WeeklyOriginal_reconcileC1ActualAccountFills(...args);};
const __c1WeeklyOriginal_continueC1ActualAccount=continueC1ActualAccount;continueC1ActualAccount=function(...args){const next=c1WeeklyConsumer('c1AccountLedger','continueC1ActualAccount');return next?next(...args):__c1WeeklyOriginal_continueC1ActualAccount(...args);};
