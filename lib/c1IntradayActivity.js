import {reconcileC1ActualAccountFills} from './c1AccountLedger';
import {buildC1SaleAttributionHold} from './c1SaleAttributionHold';
import {c1CashAccountingForAccount} from './c1BrokerCashJournal';
import {c1CashAccountingDecisionContinued,reconcileC1FinancialIntraday,reconcileC1FinancialCurrentBooks,c1CashAccountingPlanIdentity} from './c1CashAccounting';
import {easternMarketClock,marketExecutionState,marketSessionDistance,marketSessionCloseMinutes} from './marketSession';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {c1AccountHoldingExplanation} from './c1AccountDecision';
import {c1AccountCashAvailability,assertC1NewBuyCash,C1_PURCHASE_FUNDING_POLICY} from './c1BrokerageCash';
import {capC1ExecutionCash} from './c1ExecutionCashAuthority';
import {c1RecentMomentumNeedsReview} from './c1RecentMomentumLivePolicy';
import {isC1CurrentAdditionalCapacityOrder} from './c1AdditionalSwingCapacity';
import {c1CapturedInitialSwingStop} from './c1SwingStopPolicy';
import {assertC1AccountingFillTime} from './c1IssuedTradeLog';
import {assertC1FirstSourceFillTime} from './c1WeeklyDispatch';
import {C1_STOCK_MOMENTUM_EXIT,c1StockMomentumExitApplies,buildC1StockMomentumReviews,applyC1StockMomentumOrders} from './c1StockMomentumExit';

const clone=x=>JSON.parse(JSON.stringify(x));
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const accepted=(plan,fills,now)=>reconcileC1ActualAccountFills({plan,fills,observedAt:now.toISOString()});

function financialRecordingPlan({activity,plan,account,decision}){
 if(!activity||!account||JSON.stringify(activity.plan.openingBooks)===JSON.stringify(plan.openingBooks))return plan;
 const context=c1CashAccountingForAccount(account),continued=c1CashAccountingDecisionContinued(decision);
 if(!context||!continued||activity.plan.cashAccounting)return plan;
 const identity=c1CashAccountingPlanIdentity(context),now=new Date(plan.observedAt),
  originalResult=reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:now.toISOString()}),
  current=reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting:context,activity,originalResult,now});
 if(JSON.stringify(plan.cashAccounting)!==JSON.stringify(identity)||JSON.stringify(plan.openingBooks)!==JSON.stringify(current.books))
  throw new Error('The financial opening plan does not match the approved cash history');
 // Transitional, already-recorded activity retains its original raw opening
 // evidence. Only the current financial authority supplied the new orders.
 // Future complete financial plans keep their own strict opening-book proof.
 const copy={...plan,openingBooks:clone(activity.plan.openingBooks),recordingFinancialView:identity};
 delete copy.cashAccounting;
 return copy;
}
export const C1_OWNER_EXIT_REASON='owner-discretionary-exit';

function withOwnerExitOrders(plan,ticket,currentBooks,recordedFills=[]){
 if(ticket?.recordingReason!==C1_OWNER_EXIT_REASON)return plan;
 if(ticket.side!=='sell')throw new Error('Only a completed sale of owned shares can be recorded as another broker trade');
 const copy=clone(plan),existing=new Set(copy.orders.filter(o=>o.reason===C1_OWNER_EXIT_REASON).map(o=>o.sleeve+':'+o.symbol));
 for(const [sleeve,book] of Object.entries(currentBooks||copy.openingBooks)){
  const held=book.positions[ticket.symbol]?.shares||0,key=sleeve+':'+ticket.symbol;
  if(currentBooks&&held>0&&existing.has(key)){
   const order=copy.orders.find(order=>order.reason===C1_OWNER_EXIT_REASON&&order.sleeve===sleeve&&order.symbol===ticket.symbol);
   const filled=recordedFills.filter(fill=>fill.orderId===order.id).reduce((sum,fill)=>sum+fill.shares,0);
   order.shares=Math.max(order.shares,filled+held);
  }
  if(held>0&&!existing.has(key))copy.orders.push({id:`owner-exit:${sleeve}:${copy.date}:${ticket.symbol}`,date:copy.date,sleeve,symbol:ticket.symbol,side:'sell',shares:held,reason:C1_OWNER_EXIT_REASON,recordingOnly:true,executable:false});
 }
 return copy;
}

// A broker sale is an accounting fact, not a new purchase recommendation.
// This plan may also be augmented with a confirmed owner exit below.
export function c1RecordedExitPlan({continued,now=new Date(),stockMomentumReviews,historySessions,sessions}={}){
 const day=easternMarketClock(now)?.key;
 if(!marketExecutionState(now).isOpen||marketSessionDistance(continued.sourceSessionDate,day)!==1)return null;
 const orders=[];
 for(const [sleeve,run] of Object.entries(continued.sleeves)){
  const seen=new Set();
  for(const exit of run.pendingDecisions.filter(o=>o.side==='sell')){
   const held=continued.books[sleeve].positions[exit.symbol];
   if(!held?.shares||seen.has(exit.symbol))continue;
   seen.add(exit.symbol);
   orders.push({id:`recorded-exit:${sleeve}:${day}:${exit.symbol}`,date:day,sleeve,symbol:exit.symbol,side:'sell',shares:held.shares,reason:exit.reason,executable:false});
  }
  // Existing owned-share stops remain recordable when Buy opening collection
  // fails. This is conditional accounting authority, never a claimed order,
  // trigger, submission or fill. The owner must enter actual Schwab execution.
  for(const position of run.openPositions||[]){
   const held=continued.books[sleeve].positions[position.symbol];
   if(seen.has(position.symbol)||!held?.shares||!positive(position.stopPrice))continue;
   orders.push({id:`recorded-exit:${sleeve}:${day}:stop:${position.symbol}`,date:day,sleeve,symbol:position.symbol,side:'sell',shares:held.shares,
    estimatedPrice:position.stopPrice,reason:'initial-stop',condition:'stop-triggered',executable:false});
  }
 }
 const reviews=stockMomentumReviews||buildC1StockMomentumReviews({accountPolicy:continued.accountPolicy,sessions:sessions||[],historySessions:historySessions||sessions||[],sourceSessionDate:continued.sourceSessionDate,runs:continued.sleeves});
 const expanded=applyC1StockMomentumOrders({orders,books:continued.books,reviews,date:day,recordingOnly:true});
 return {contract:'c1-actual-account-opening-plan-v1',recordingOnly:true,providerVerified:false,executable:false,...(Object.values(continued.books).some(book=>book.cash<0)?{purchaseFundingPolicy:C1_PURCHASE_FUNDING_POLICY}:{}),sourceSessionDate:continued.sourceSessionDate,date:day,observedAt:now.toISOString(),openingBooks:clone(continued.books),orders:expanded.orders,...(reviews?{stockMomentumReviews:reviews}:{})};
}

// Upgrade only prospective exit authority in an already opened trade session.
// Original targets remain archived; every posted fill/ticket/order ID and its
// actual economics stay byte-identical. Retired orders authorize no more than
// their already filled quantity. New orders cover only actual remaining shares.
export function rebaseC1StockMomentumExitActivity({activity,plan,account,decision,now=new Date()}={}){
 if(!activity||!c1StockMomentumExitApplies(plan?.date)||!(plan.providerVerified===true||plan.recordingOnly===true))return {activity,plan};
 const candidates=plan.orders.filter(order=>order.side==='sell'&&!order.condition&&order.stockMomentumExit?.contract===C1_STOCK_MOMENTUM_EXIT&&
  plan.stockMomentumReviews?.[order.symbol]?.confirmed===true&&plan.stockMomentumReviews[order.symbol].episodeId===order.stockMomentumExit.episodeId);
 if(!candidates.length)return {activity,plan};
 plan=financialRecordingPlan({activity,plan,account,decision});
 if(activity.date!==plan.date||activity.plan.sourceSessionDate!==plan.sourceSessionDate||JSON.stringify(activity.plan.openingBooks)!==JSON.stringify(plan.openingBooks))
  throw new Error('Stock momentum exit upgrade requires unchanged original opening balances');
 const actual=accepted(activity.plan,activity.fills,now),copy=clone(activity.plan);let changed=false;
 const replacements=new Map();
 for(const order of candidates){
  const held=actual.books[order.sleeve]?.positions[order.symbol]?.shares||0;
  if(!held){replacements.set(order.id,null);continue;}
  const existing=actual.outstanding.find(row=>row.symbol===order.symbol&&row.sleeve===order.sleeve&&row.side==='sell'&&!row.condition&&
   row.stockMomentumExit?.episodeId===order.stockMomentumExit.episodeId&&row.shares>=held);
  if(existing){const original=copy.orders.find(row=>row.id===existing.id);replacements.set(order.id,{...order,id:existing.id,shares:original.shares,reason:original.reason});continue;}
  const originalOrders=copy.orders;
  if(!copy.stockMomentumPriorOrders)copy.stockMomentumPriorOrders=clone(activity.plan.orders);
  copy.orders=originalOrders.flatMap(row=>{
   if(row.symbol!==order.symbol||row.sleeve!==order.sleeve||row.side!=='sell')return [row];
   const filled=activity.fills.filter(fill=>fill.orderId===row.id).reduce((sum,fill)=>sum+fill.shares,0);
   return filled?[{...row,shares:filled}]:[];
  });
  const next={...order,id:`${order.sleeve}:${plan.date}:stock-momentum-remainder:${order.symbol}:${order.stockMomentumExit.episodeId}`,shares:held};
  copy.orders.push(next);replacements.set(order.id,next);changed=true;
 }
 const nextPlan={...plan,orders:plan.orders.flatMap(order=>replacements.has(order.id)?replacements.get(order.id)?[replacements.get(order.id)]:[]:[order])};
 if(!changed)return {activity,plan:nextPlan};
 if(plan.recordingOnly)Object.assign(copy,{recordingOnly:true,providerVerified:false,executable:false});
 copy.stockMomentumReviews=plan.stockMomentumReviews;
 accepted(copy,activity.fills,now);
 return {activity:{...activity,plan:copy},plan:nextPlan};
}

// Resolve accounting-only identities against the real observed opening plan.
// Never alter quantities, prices, fees, times, or original sleeve ownership.
export function rebaseC1RecordedExitActivity({activity,plan,account,decision,now=new Date()}={}){
 if(!activity?.plan.recordingOnly)return activity;
 plan=financialRecordingPlan({activity,plan,account,decision});
 if(activity.date!==plan.date||activity.plan.sourceSessionDate!==plan.sourceSessionDate)throw new Error('Recorded exit session does not match the observed plan');
 if(JSON.stringify(activity.plan.openingBooks)!==JSON.stringify(plan.openingBooks))throw new Error('Recorded exit opening balances changed');
 const accountingOrder=order=>[C1_OWNER_EXIT_REASON,'owner-confirmed-completed-add','recorded-issued-buy'].includes(order?.reason);
 const ownerOrders=activity.plan.orders.filter(accountingOrder),target={...plan,orders:[...plan.orders,...ownerOrders.filter(o=>!plan.orders.some(p=>p.id===o.id))]};
 const fills=activity.fills.map(fill=>{
  const original=activity.plan.orders.find(o=>o.id===fill.orderId);
  if(accountingOrder(original))return fill;
  const matches=plan.orders.filter(o=>(original?.condition?o.condition===original.condition:!o.condition)&&o.side==='sell'&&o.sleeve===original?.sleeve&&o.symbol===fill.symbol&&o.reason===original.reason);
  if(matches.length!==1)throw new Error('Recorded exit cannot yet be matched to the observed plan');
  return {...fill,orderId:matches[0].id};
 });
 accepted(target,fills,now);
 return {...activity,recordingEvidence:activity.plan,plan:clone(target),fills};
}

// Aggregate broker fills are allocated to the existing sleeve orders, never
// to invented orders or modeled executions. The captured plan is immutable.
export function recordC1IntradayActivity({account,plan,ticket,expectedRevision,now=new Date()}={}){
 const prior=account.intradayActivity;
 const duplicate=prior?.tickets.find(t=>t.id===ticket?.id);
 if(duplicate){if(JSON.stringify(duplicate)!==JSON.stringify(ticket))throw new Error('Conflicting trade reference');return account;}
 if(account.revision!==expectedRevision)throw new Error('Account changed; reload before recording the trade');
 const time=new Date(ticket?.executedAt),clock=easternMarketClock(time);
 if(!ticket||typeof ticket.id!=='string'||!ticket.id||ticket.id.length>100||!['buy','sell'].includes(ticket.side)||(ticket.recordingReason!=null&&ticket.recordingReason!==C1_OWNER_EXIT_REASON)||!Number.isSafeInteger(ticket.shares)||ticket.shares<=0||!positive(ticket.price)||typeof ticket.fee!=='number'||!Number.isFinite(ticket.fee)||ticket.fee<0||!Number.isFinite(time.getTime())||time>now||!clock?.isSessionDay||clock.key!==plan?.date||clock.minutes<570||clock.minutes>=marketSessionCloseMinutes(clock.key)||easternMarketClock(now)?.key!==plan.date)throw new Error('Enter the actual regular-session trade quantity, price, fee and time');
 if(prior&&prior.date!==plan.date)throw new Error('Previous trade session has not finished reconciling');
 const sourcePlan=prior?.plan||plan,unified=plan.accountPolicy?.active===true&&plan.accountPolicy.version==='c1-account-policy-v2';
 const original=withOwnerExitOrders(sourcePlan,ticket,unified&&ticket.recordingReason===C1_OWNER_EXIT_REASON?accepted(sourcePlan,prior?.fills||[],now).books:null,prior?.fills||[]);
 if(original.sourceSessionDate!==plan.sourceSessionDate)throw new Error('Trade source session changed');
 const fills=clone(prior?.fills||[]),before=accepted(original,fills,now);
 const currentExits=[...(plan.activeExitSymbols||[]),...(plan.verifiedStopExits||[]).map(exit=>exit.symbol),...plan.orders.filter(order=>order.side==='sell'&&!order.condition&&order.shares>0).map(order=>order.symbol)];
 const authority=ticket.side==='buy'?capC1ExecutionCash({plan:{...original,openingBooks:before.books,orders:before.outstanding,
  ...(plan.accountExposure?{accountExposure:plan.accountExposure}:{})},account,strategyCash:before.actualCash,now,activeExitSymbols:currentExits}):null;
 if(authority&&!authority.brokerageCashCurrent)throw new Error(authority.brokerageCashReason);
 const authorized=authority?new Map(authority.orders.filter(order=>order.side==='buy').map(order=>[order.id,order.shares])):null;
 // Bind a completed sale to its displayed group before allocating it. A
 // conditional stop in another allocation cannot absorb a planned exit fill.
 const ownerExit=ticket.recordingReason===C1_OWNER_EXIT_REASON;
 let candidates=before.outstanding.filter(o=>o.symbol===ticket.symbol&&o.side===ticket.side&&(ownerExit?o.reason===C1_OWNER_EXIT_REASON:o.reason!==C1_OWNER_EXIT_REASON)).sort((a,b)=>Number(Boolean(a.condition))-Number(Boolean(b.condition)));
 const selection=ticket.saleSelection;
 if(selection!=null&&(ticket.side!=='sell'||ownerExit))throw new Error('A sale selection applies only to a planned C1 sale or stop-triggered sale');
 if(ticket.side==='sell'&&!ownerExit){
  const withheld=new Set(buildC1SaleAttributionHold({account,now})?.targets.map(target=>target.orderId)||[]);
  const unconditional=new Set(original.orders.filter(order=>order.side==='sell'&&!order.condition&&!withheld.has(order.id)).map(order=>order.symbol+':'+order.sleeve));
  const planned=candidates.filter(order=>!order.condition),stops=candidates.filter(order=>order.condition&&!unconditional.has(order.symbol+':'+order.sleeve));
  if(selection!=null){
   if(typeof selection!=='object'||Array.isArray(selection)||!['planned','stop'].includes(selection.kind)||
     Object.keys(selection).some(key=>!['kind','orderIds'].includes(key))||!Array.isArray(selection.orderIds)||!selection.orderIds.length||
     selection.orderIds.some(id=>typeof id!=='string'||!id)||new Set(selection.orderIds).size!==selection.orderIds.length)
    throw new Error('Reload C1 and select the completed planned sale or stop-triggered sale');
   const group=selection.kind==='planned'?planned:stops,ids=new Set(selection.orderIds);
   if(group.length!==ids.size||group.some(order=>!ids.has(order.id)))
    throw new Error('The selected sale orders changed; reload C1 and select the completed trade again');
   candidates=group;
  }else{
   if(planned.length&&stops.length)throw new Error('Reload C1 and select the completed planned sale or stop-triggered sale before recording it');
   candidates=planned.length?planned:stops;
  }
 }
 const usedSleeves=new Set(),capacities=[];
 for(const order of candidates){
  if(order.additionalCapacity===true&&!isC1CurrentAdditionalCapacityOrder(plan,order))throw new Error('Additional purchase no longer passes the current Buy verification');
  if(usedSleeves.has(order.sleeve))continue;
  const held=before.books[order.sleeve].positions[ticket.symbol]?.shares||0;
  const shares=ticket.side==='sell'?Math.min(order.shares,held):(authorized.get(order.id)||0);
  if(shares>0){capacities.push({order,shares});usedSleeves.add(order.sleeve);}
 }
 const total=capacities.reduce((n,c)=>n+c.shares,0);
 if(ticket.shares>total)throw new Error('Trade exceeds the remaining C1 quantity');
 let left=ticket.shares;
 const parts=capacities.map(c=>{const shares=Math.floor(ticket.shares*c.shares/total);left-=shares;return {...c,quantity:shares,remainder:ticket.shares*c.shares/total-shares};});
 for(const p of [...parts].sort((a,b)=>b.remainder-a.remainder)){if(left&&p.quantity<p.shares){p.quantity++;left--;}}
 assertC1FirstSourceFillTime({plan:original,ticket,orders:parts.filter(p=>p.quantity).map(p=>p.order)});
 const additions=parts.filter(p=>p.quantity).map(p=>({id:ticket.id+':'+p.order.sleeve,orderId:p.order.id,symbol:ticket.symbol,side:ticket.side,shares:p.quantity,price:ticket.price,fee:ticket.fee*p.quantity/ticket.shares,executedAt:time.toISOString()}));
 if(ticket.side==='buy')assertC1NewBuyCash({account,strategyCash:before.actualCash,fills:additions,now});
 fills.push(...additions);
 fills.sort((a,b)=>Date.parse(a.executedAt)-Date.parse(b.executedAt));
 accepted(original,fills,now);
 const ownerRecorded=original.orders.some(o=>o.reason===C1_OWNER_EXIT_REASON);
 const cashAuthorizations=ticket.side==='buy'?{...(prior?.cashAuthorizations||{}),[ticket.id]:{brokerageCash:clone(account.brokerageCash),recordedAt:now.toISOString()}}:prior?.cashAuthorizations;
 return {...account,revision:account.revision+1,intradayActivity:{...(prior?clone(prior):{}),date:original.date,openingObservedAt:original.observedAt,plan:clone(original),...(ownerRecorded?{recordingEvidence:clone(original)}:{}),...(cashAuthorizations?{cashAuthorizations}:{}),tickets:[...(prior?.tickets||[]),clone(ticket)],fills}};
}

// Correct broker-reported price, fee or time without changing the transaction
// identity, side, symbol, quantity or sleeve allocation.
export function correctC1IntradayTradeDetails({account,ticketId,price,fee,executedAt,expectedRevision,now=new Date()}={}){
 if(account?.revision!==expectedRevision)throw new Error('Account changed; reload before correcting the trade');
 const activity=account?.intradayActivity,ticket=activity?.tickets?.find(row=>row.id===ticketId);
 if(!ticket)throw new Error('Saved trade not found; reload before correcting it');
 const time=new Date(executedAt),clock=easternMarketClock(time);
 if(!positive(price)||typeof fee!=='number'||!Number.isFinite(fee)||fee<0)throw new Error('Enter the actual execution price and fee');
 if(!Number.isFinite(time.getTime())||time>now||!clock?.isSessionDay||clock.key!==activity.date||clock.minutes<570||clock.minutes>=marketSessionCloseMinutes(clock.key))throw new Error('Enter the actual regular-session execution time');
 const tickets=activity.tickets.map(row=>row.id===ticketId?{...row,price,fee,executedAt:time.toISOString()}:clone(row));
 // Ticket references may contain colons. Only the final allocation suffix
 // belongs to the fill ID. A prefix can identify another ticket's fills.
 const fillIds=new Set(Object.keys(activity.plan.openingBooks).map(sleeve=>ticketId+':'+sleeve));
 const parts=activity.fills.filter(fill=>fillIds.has(fill.id));
 if(parts.reduce((sum,fill)=>sum+fill.shares,0)!==ticket.shares||
    parts.some(fill=>fill.symbol!==ticket.symbol||fill.side!==ticket.side))
  throw new Error('Saved trade allocations do not match this ticket');
 const fills=activity.fills.map(fill=>fillIds.has(fill.id)?{...fill,price,fee:fee*fill.shares/ticket.shares,executedAt:time.toISOString()}:clone(fill)).sort((a,b)=>Date.parse(a.executedAt)-Date.parse(b.executedAt));
 assertC1FirstSourceFillTime({plan:activity.plan,ticket:tickets.find(row=>row.id===ticketId),orders:parts.map(fill=>activity.plan.orders.find(order=>order.id===fill.orderId)).filter(Boolean)});
 accepted(activity.plan,fills,now);
 if(['owner-confirmed-completed-add','recorded-issued-buy'].includes(ticket.recordingReason))
  assertC1AccountingFillTime({account,plan:activity.plan,ticket:tickets.find(row=>row.id===ticketId),fills});
 if(ticket.side==='buy'&&ticket.recordingReason!=='owner-confirmed-completed-add'){
  const authorization=activity.cashAuthorizations?.[ticketId],increased=price*ticket.shares+fee>ticket.price*ticket.shares+ticket.fee+1e-7;
  if(authorization||increased){
   const cutoff=Math.min(Date.parse(ticket.executedAt),time.getTime());
   const actual=accepted(activity.plan,fills,now);
   for(const buy of tickets.filter(row=>row.side==='buy'&&row.recordingReason!=='owner-confirmed-completed-add'&&(row.id===ticketId||Date.parse(row.executedAt)>=cutoff))){
    const ids=new Set(Object.keys(activity.plan.openingBooks).map(sleeve=>buy.id+':'+sleeve));
    const candidate=fills.filter(fill=>ids.has(fill.id)),otherFills=fills.filter(fill=>!ids.has(fill.id));
    const saved=activity.cashAuthorizations?.[buy.id]||authorization;
    // Each purchase retains its own broker observation. A newer observation
    // can include external cash activity and already includes earlier fills.
    const comparison={...account,...(saved?{brokerageCash:saved.brokerageCash}:{}),intradayActivity:{...activity,fills:otherFills}};
    const strategyBefore=actual.actualCash+candidate.reduce((sum,fill)=>sum+fill.shares*fill.price+fill.fee,0);
    assertC1NewBuyCash({account:comparison,strategyCash:strategyBefore,fills:candidate,now});
   }
  }
 }
 return {...account,revision:account.revision+1,intradayActivity:{...clone(activity),tickets,fills}};
}

export function correctC1IntradayTradeTime({account,ticketId,executedAt,expectedRevision,now=new Date()}={}){
 const ticket=account?.intradayActivity?.tickets?.find(row=>row.id===ticketId);
 return correctC1IntradayTradeDetails({account,ticketId,price:ticket?.price,fee:ticket?.fee,executedAt,expectedRevision,now});
}

export function c1IntradayDecision({decision,activity,revision,account,now=new Date()}={}){
 if(!activity)return decision;
 const original=accepted(activity.plan,activity.fills,now),continued=c1CashAccountingDecisionContinued(decision),
  actual=continued?reconcileC1FinancialIntraday({originalResult:original,effectiveOpeningBooks:continued.books,
   completedContinued:continued,cashAccounting:c1CashAccountingForAccount(account),activity,now}):original,rows=new Map();
 for(const [sleeve,book] of Object.entries(actual.books))for(const [symbol,p] of Object.entries(book.positions)){
  const old=decision.positions.find(r=>r.symbol===symbol);
  if(!rows.has(symbol))rows.set(symbol,{...(old||{symbol,exits:[],reviewRules:[],action:'Hold'}),shares:0,totalCost:0,openedAt:p.openedAt,stops:[]});
  const row=rows.get(symbol);row.shares+=p.shares;row.totalCost+=p.shares*p.avgCost;row.openedAt=row.openedAt<p.openedAt?row.openedAt:p.openedAt;
  // Ownership is a lifecycle, not just a ticker. A full sale ends the old
  // stop/exit evidence; later same-session reentry uses its captured new plan.
  let held=activity.plan.openingBooks[sleeve].positions[symbol]?.shares||0;
  let retained=held>0,openingStopPct=C1_FROZEN_OPTIONS[sleeve].minimumInitialStopPct,openingCost=0,openingShares=0;
  for(const fill of actual.fills.filter(f=>f.symbol===symbol&&activity.plan.orders.find(o=>o.id===f.orderId)?.sleeve===sleeve)){
   if(fill.side==='sell'){
    if(!retained&&openingShares>0){openingCost*=Math.max(0,openingShares-fill.shares)/openingShares;openingShares=Math.max(0,openingShares-fill.shares);}
    held-=fill.shares;
    if(held===0){retained=false;openingCost=0;openingShares=0;}
   }else{
    if(held===0)openingStopPct=c1CapturedInitialSwingStop(activity.plan.orders.find(order=>order.id===fill.orderId))??C1_FROZEN_OPTIONS[sleeve].minimumInitialStopPct;
    if(!retained){openingCost+=fill.price*fill.shares;openingShares+=fill.shares;}
    held+=fill.shares;
   }
  }
  (row.retainedOpeningSleeves??=[]).push(...(retained?[sleeve]:[]));
  const priorStop=retained?old?.stops.find(s=>s.sleeve===sleeve)?.price:null;
  const entry=openingShares?openingCost/openingShares:p.avgCost;
  row.stops.push({sleeve,shares:p.shares,price:priorStop??entry*(1-openingStopPct/100)});
 }
 return {...decision,revision,decisionId:decision.decisionId+':fills:'+revision,...c1AccountCashAvailability({account:{...account,intradayActivity:activity},strategyCash:actual.actualCash,now}),
  positions:[...rows.values()].map(row=>{
   row.avgCost=row.totalCost/row.shares;
   const retained=new Set(row.retainedOpeningSleeves),owns=sleeve=>retained.has(sleeve)&&Boolean(actual.books[sleeve]?.positions[row.symbol]);
   delete row.retainedOpeningSleeves;
   row.exits=row.exits.filter(e=>owns(e.sleeve)).map(e=>({...e,shares:actual.books[e.sleeve].positions[row.symbol].shares}));
   row.reviewRules=(row.reviewRules||[]).filter(review=>owns(review.sleeve));
   if(row.recentMomentumReviews)row.recentMomentumReviews=row.recentMomentumReviews.filter(review=>owns(review.sleeve));
   row.action=decision.current?(row.exits.length?'Exit candidate':c1RecentMomentumNeedsReview(row)?'Review':'Hold'):'Refresh required';
   return {...row,reason:c1AccountHoldingExplanation(row,decision.sourceSessionDate)};
  })};
}

// Keep the frozen opening selections and targets. After a recorded execution,
// use actual cash and fresh prices; unfilled sales cannot fund another purchase.
export function c1IntradayRemainingPlan({plan,activity,opening,baseline,decision,account,now=new Date()}={}){
 if(!activity)return plan;
 const original=accepted(activity.plan,activity.fills,now),continued=account?c1CashAccountingDecisionContinued(decision):null,
  actual=continued?reconcileC1FinancialIntraday({originalResult:original,effectiveOpeningBooks:continued.books,
   completedContinued:continued,cashAccounting:c1CashAccountingForAccount(account),activity,now}):original,
  books=clone(actual.books),prices=new Map(opening.prices.map(p=>[p.symbol,p.observedPrice||p.open]));
 const signals=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(s=>[s.symbol,s]));
 const orders=[],entryReviews=[...(plan.entryReviews||[])];
 const available=new Map(actual.outstanding.map(o=>[o.id,o.shares]));
 for(const order of plan.orders){
  let shares=Math.min(order.shares,available.get(order.id)||0);
  const book=books[order.sleeve];
  if(order.side==='sell'){
   shares=Math.min(shares,actual.books[order.sleeve].positions[order.symbol]?.shares||0);
   const recordedStop=order.condition==='stop-triggered'?decision.positions.find(p=>p.symbol===order.symbol)?.stops.find(stop=>stop.sleeve===order.sleeve)?.price:null;
   if(shares)orders.push({...order,shares,...(positive(recordedStop)?{estimatedPrice:recordedStop}:{})});
   continue;
  }
  if(!shares)continue;
  const price=prices.get(order.symbol),config=C1_FROZEN_OPTIONS[order.sleeve],signal=signals.get(order.symbol),reference=signal?.price??signal?.close;
  let reason=null;
  if(!positive(price)||!positive(reference))reason='missing-opening-price';
  else if((price/reference-1)*100>config.maxEntryGapPct)reason='entry-gap';
  const held=book.positions[order.symbol],sector=signal?.sector||'Other';
  if(!held&&Object.keys(book.positions).length>=config.maxPositions&&!isC1CurrentAdditionalCapacityOrder(plan,order))reason='position-limit';
  const sameSector=Object.entries(book.positions).filter(([symbol])=>(signals.get(symbol)?.sector||decision.positions.find(p=>p.symbol===symbol)?.sector||'Other')===sector);
  if(!held&&sameSector.length>=config.maxSectorPositions)reason='sector-position-limit';
  const equity=book.cash+Object.entries(book.positions).reduce((n,[symbol,p])=>n+p.shares*(prices.get(symbol)||0),0);
  const risk=plan.riskBySleeve?.[order.sleeve];
  const unified=plan.accountPolicy?.active===true&&plan.accountPolicy.version==='c1-account-policy-v2';
  if(unified&&risk?.operationalRisk?.purchaseRiskReady!==true)reason=risk?.operationalRisk?.decisionRequired?'operational-risk-baseline-decision-required':'operational-risk-evidence-required';
  else if((!unified&&risk?.paused)||(positive(risk?.highWater)&&equity<=risk.highWater*(1-config.portfolioDrawdownStopPct/100)))reason=unified?'portfolio-loss-exit-required':'portfolio-cooldown';
  if(Object.keys(book.positions).some(symbol=>!positive(prices.get(symbol))))reason='missing-opening-price';
  const exposure=sameSector.reduce((n,[symbol,p])=>n+p.shares*(prices.get(symbol)||0),0);
  if(!reason)shares=Math.min(shares,plan.purchaseFundingPolicy===C1_PURCHASE_FUNDING_POLICY?Infinity:Math.floor((book.cash+1e-8)/price),Math.floor(Math.max(0,equity*config.buyMaxPositionPct-(held?.shares||0)*price)/price+1e-9),Math.floor(Math.max(0,equity*config.maxSectorPct-exposure)/price+1e-9));
  if(reason||shares<=0){entryReviews.push({sleeve:order.sleeve,symbol:order.symbol,reason:reason||'cash-or-sizing-limit'});continue;}
  orders.push({...order,shares,estimatedPrice:price});book.cash-=shares*price;book.positions[order.symbol]={shares:(held?.shares||0)+shares};
 }
 return {...plan,orders,entryReviews,openingBooks:actual.books,projectedBooks:books};
}

// Re-evaluate current entry gates before projecting purchases. The original
// observed opens remain intact; blocked, unfilled buys consume no slots or cash.
export function c1IntradayEntryRecheck({account,opening,baseline,now=new Date()}={}){
 const activity=account.intradayActivity;
 if(!activity||activity.date!==opening.date)return opening;
 if(activity.fills.some(f=>f.side==='buy'))return activity.plan.entryRecheck?{...opening,entryRecheck:clone(activity.plan.entryRecheck)}:opening;
 const references=new Map([...(baseline.positionSignals||[]),...(baseline.signals||[])].map(s=>[s.symbol,s.price??s.currentPrice??s.lastPrice??s.close]));
 const blocks=[];
 for(const p of opening.prices){
  const reference=references.get(p.symbol);
  if(!positive(reference)||!positive(p.observedPrice))continue;
  for(const [sleeve,config] of Object.entries(C1_FROZEN_OPTIONS))if((p.observedPrice/reference-1)*100>config.maxEntryGapPct)blocks.push({sleeve,symbol:p.symbol,reason:'entry-gap-limit',observedPrice:p.observedPrice,referencePrice:reference});
 }

 return {...opening,entryRecheck:{contract:'c1-intraday-entry-recheck-v1',date:opening.date,sourceSessionDate:baseline.date,observedAt:opening.receipt.observedAt,blocks}};
}

// Only unfilled purchase plans may be replaced. Already recorded sells retain
// their exact economics, sleeve attribution, and original plan evidence.
export function rebaseC1UnfilledEntryPlan({activity,plan,account,decision,now=new Date()}={}){
 if(!activity||activity.fills.some(f=>f.side==='buy')||!plan.entryRecheck)return activity;
 plan=financialRecordingPlan({activity,plan,account,decision});
 if(activity.date!==plan.date||activity.plan.sourceSessionDate!==plan.sourceSessionDate||JSON.stringify(activity.plan.openingBooks)!==JSON.stringify(plan.openingBooks))throw new Error('Refreshed entry plan changed recorded opening balances');
 const ownerOrders=activity.plan.orders.filter(o=>o.reason===C1_OWNER_EXIT_REASON),target={...plan,orders:[...plan.orders,...ownerOrders.filter(o=>!plan.orders.some(p=>p.id===o.id))]};
 const fills=activity.fills.map(fill=>{
  const original=activity.plan.orders.find(o=>o.id===fill.orderId);
  if(original?.reason===C1_OWNER_EXIT_REASON)return fill;
  const matches=plan.orders.filter(o=>o.side===fill.side&&o.sleeve===original?.sleeve&&o.symbol===fill.symbol&&o.reason===original.reason&&Boolean(o.condition)===Boolean(original.condition));
  if(matches.length!==1)throw new Error('Recorded sale cannot be matched to refreshed entries');
  return {...fill,orderId:matches[0].id};
 });
 const before=accepted(activity.plan,activity.fills,now),after=accepted(target,fills,now);
 if(JSON.stringify(before.books)!==JSON.stringify(after.books))throw new Error('Refreshed entries changed actual holdings or cash');
 return {...activity,entryPlanEvidence:activity.entryPlanEvidence||clone(activity.plan),plan:clone(target),fills};
}
