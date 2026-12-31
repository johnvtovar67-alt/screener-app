import {readC1CurrentEventEvidence} from './c1CurrentEventEvidence';
import {currentC1WeeklyContext,bindC1WeeklyOpening,admitC1WeeklyOpening,recordC1WeeklyPriorOrdinarySale} from './c1WeeklyDispatch';
import {reviewC1OpeningPriceRevisions,verifiedC1OpeningPriceBasis,c1OpeningRevisionSources} from './c1OpeningPriceReview';
import {c1IntradayEntryRecheck,rebaseC1UnfilledEntryPlan,recordC1IntradayActivity,c1IntradayRemainingPlan,c1RecordedExitPlan,rebaseC1RecordedExitActivity,rebaseC1StockMomentumExitActivity} from './c1IntradayActivity';
import {buildC1ManualRecommendations,C1_MANUAL_RECOMMENDATION_VALIDITY_MS} from './c1ManualRecommendations';
import {applyC1OpeningPlan} from './c1AccountDecision';
import {c1AccountBook,assertC1AccountRevisionCoverage} from './c1AccountInput';
import {c1AccountReviewBook} from './c1HeldRankReview';
import {continueC1ActualAccount,reconcileC1ActualAccountFills,c1CompletionPolicy,c1CompletionRules} from './c1AccountLedger';
import {capC1ExecutionCash,c1ExecutionRecordingPlan} from './c1ExecutionCashAuthority';
import {capR6RecoveryExecution} from './c1R6RecoveryExecution';
import {planC1ContinuedAccountOpening,replanC1IntradayAccountOpening,c1HasFinancialRecordedSales} from './c1AccountExecution';
import {projectC1AccountSession,c1AccountProjectionOpeningSymbols} from './c1AccountProjection';
import {withC1HistoricalPriceEvidence} from './c1AccountSeed';
import {deriveC1CompletedAccount,deriveC1AccountAnalysis} from './c1AccountService';
import {easternMarketClock,marketExecutionState,marketSessionCloseMinutes,latestCompletedMarketSessionDay} from './marketSession';
import {withC1RecentMomentumIntradayAdvisories,readC1VerifiedIntradayQuote} from './c1RecentMomentumLivePolicy';
import {buildC1PurchaseDiagnostics,unavailableC1PurchaseDiagnostics} from './c1PurchaseDiagnostics';
import {C1_NEW_SWING_STOP_POLICY} from './c1SwingStopPolicy';
import {applyC1AccountActionsToPlan,c1AccountPolicyActive} from './c1AccountActions';
import {c1AccountCashAvailability} from './c1BrokerageCash';
import {c1CashAccountingForAccount} from './c1BrokerCashJournal';
import {c1CashAccountingPlanIdentity,c1CashAccountingDecisionContinued,markC1CashAccountingDecision,reconcileC1FinancialIntraday,reconcileC1FinancialCurrentBooks} from './c1CashAccounting';
import {buildR6TemporaryQqqReview,r6TemporaryQqqAllocationLoss} from './r6TemporaryQqq';
import {nextC1PolicySession} from './c1AccountStockCooldown';
import {discoverR6MissedBuyCandidates} from './r6MissedBuyEvidence';
import {createR6MissedBuySecondChanceIntent} from './r6MissedBuySecondChance';
// Only these categories may enter production logs. Provider text, symbols and
// account contents stay out even when an upstream exception includes them.
function openingFailureCategory(error){
 const membership=['UNCONFIRMED_CHANGE','REPLACEMENT_SECTOR','ACCOUNT_EVIDENCE_MISSING','PORTFOLIO_POSITION','REQUIRED_OPENING_INPUT','WEEKLY_TARGET_OR_SOURCE','SLEEVE_OWNERSHIP','TODAY_ACTIVITY','ISSUED_ORDER'];
 if(membership.includes(error?.openingMembershipHold))return 'INDEX_'+error.openingMembershipHold;
 const message=String(error?.message||'');
 const checks=[['Fresh opening quote missing','QUOTE_FRESHNESS'],['Index membership changed','INDEX_CHANGED'],
  ['Index sector classification','SECTOR_CHANGED'],['Account sector classification','ACCOUNT_SECTOR_CHANGED'],
  ['Adjusted account price basis','PRICE_BASIS'],['Adjusted price revision','PRICE_REVISION'],
  ['Price revision requires review','PRICE_COMPARISON'],['Opening market-data','PROVIDER_RESPONSE'],
  ['Full dated-universe','SCAN_INCOMPLETE'],['A current regular-session','SESSION_CLOCK']];
 return checks.find(([prefix])=>message.startsWith(prefix))?.[1]||'OTHER_OPENING_CHECK';
}
const positiveStop=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;

function withFinancialDecision(decision,fields){
 const next={...decision,...fields},continued=c1CashAccountingDecisionContinued(decision);
 return continued?markC1CashAccountingDecision(next,continued):next;
}
function nextR6ReviewOpeningDate({context,sourceSessionDate,openingDate}={}){
 if(!context||typeof context.isScheduled!=='function'||!/^\d{4}-\d{2}-\d{2}$/.test(sourceSessionDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(openingDate||''))return null;
 let cursor=sourceSessionDate;
 try{for(let index=0;index<260;index++){
  if(context.isScheduled(cursor)){
   const candidate=nextC1PolicySession(cursor);
   if(candidate>=openingDate)return candidate;
  }
  cursor=nextC1PolicySession(cursor);
 }}catch{return null;}
 return null;
}
// A standing stop is not an instruction to sell now. Before disregarding
// that conditional row for QQQ priority, require the same verified current
// quote used by the stock-stop review and a qualified same-session native
// opening/day-low above the exact stop. Missing, touched, unknown or active
// risk continues to block new temporary QQQ. Never remove a stock order.
export function r6TemporaryQqqStockPriority({manualRecommendations,decision,openingPlan,opening,now=new Date()}={}){
 const orders=manualRecommendations?.orders,stockReviewReady=manualRecommendations?.status==='ready'&&openingPlan?.providerVerified===true&&Array.isArray(orders);
 const activeExit=Boolean(decision?.activeExitSymbols?.length||openingPlan?.activeExitSymbols?.length||openingPlan?.verifiedStopExits?.length);
 function unresolvedSale(order){
  if(order.side!=='sell')return false;
  if(order.condition!=='stop-triggered'||!positiveStop(order.estimatedPrice)||!stockReviewReady)return true;
  const quote=readC1VerifiedIntradayQuote({opening,symbol:order.symbol,sourceSessionDate:decision?.sourceSessionDate,
   current:decision?.current===true,now,priceBasisVerified:verifiedC1OpeningPriceBasis(openingPlan.sourceReceipt)});
  const prices=(opening?.prices||[]).filter(row=>row.symbol===order.symbol),native=(opening?.nativeQuotes||[]).filter(row=>row.symbol===order.symbol);
  const q=native.length===1?native[0]:null,stamp=Date.parse(q?.sourceObservedAt);
  return !(quote&&prices.length===1&&q?.nativeQualified===true&&q.nativeUnitsQualified===true&&q.tradeObserved===true&&
   q.date===opening.date&&q.asOf===opening.date&&Number.isFinite(stamp)&&stamp<=now.getTime()&&now.getTime()-stamp<=120000&&
   q.close===quote.price&&q.open===prices[0].open&&positiveStop(q.low)&&q.low<=Math.min(q.open,q.close)&&
   q.open>order.estimatedPrice&&q.low>order.estimatedPrice&&quote.price>order.estimatedPrice);
 }
 const stockSalesOutstanding=activeExit||Boolean(orders?.some(unresolvedSale));
 return {stockSalesOutstanding,stockActionsOutstanding:stockSalesOutstanding||Boolean(orders?.some(order=>order.side==='buy'&&order.shares>0)),stockReviewReady};
}
function financialContinuationForActivity({account,book,decision,now}){
 const cashAccounting=c1CashAccountingForAccount(account);if(!cashAccounting)return null;
 const source=account.intradayActivity?.plan.sourceSessionDate,retained=c1CashAccountingDecisionContinued(decision);
 if(retained?.sourceSessionDate===source)return retained;
 const input=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
 const sessions=input.model.sessions.filter(session=>session.date>=account.adoption.sourceSessionDate&&session.date<=source);
 return continueC1ActualAccount({adoption:account.adoption,sessions,historySessions:input.model.sessions,
  records:account.records.filter(record=>record.date<=source),cashReconciliations:account.cashReconciliations,observedAt:now,cashAccounting});
}

// Current events withdraw only unfilled capital authority. Evidence stays on
// the transient opening response and is never copied into accounting records.
function currentEventCapitalReview({plan,opening,now}){
 if(!plan||!opening)return plan;
 const risks=Array.isArray(opening.currentEventEvidence)?opening.currentEventEvidence:[];
 const state=symbol=>{const found=risks.filter(r=>r?.symbol===symbol);return readC1CurrentEventEvidence(found.length===1?found[0]:null,now);};
 const blocked=(plan.orders||[]).filter(order=>order.side==='buy'&&state(order.symbol)!=='VERIFIED_CLEAR');
 if(!blocked.length)return plan;
 return {...plan,orders:plan.orders.filter(order=>!blocked.includes(order)),projectedBooks:null,
  entryReviews:[...(plan.entryReviews||[]),...blocked.map(order=>({sleeve:order.sleeve,symbol:order.symbol,
   reason:state(order.symbol)==='VERIFIED_BLOCKED'?'current-material-event-block':'event-verification-unavailable',source:'current-event-verification'}))]};
}

// Current risk can withdraw future capital without replaying a hypothetical
// current price as an opening fill. Standing stops retain their original
// conditional identity, and unexecuted sales never supply cash or position slots.
function currentStopCapitalReview({decision,plan,opening,now}){
 if(!plan||!opening)return {plan,blockedSymbols:new Set()};
 plan=applyC1AccountActionsToPlan(plan,{accountPolicy:plan.accountPolicy||decision.accountPolicy,positions:decision.positions,
  activeExitSymbols:decision.activeExitSymbols||[],decisionId:decision.decisionId+':'+plan.observedAt});
 plan=currentEventCapitalReview({plan,opening,now});
 const priceBasisVerified=verifiedC1OpeningPriceBasis(plan.sourceReceipt),stops=new Map();
 const add=(symbol,price)=>{
  if(typeof price!=='number'||!Number.isFinite(price)||price<=0)return;
  if(!stops.has(symbol))stops.set(symbol,[]);
  stops.get(symbol).push(price);
 };
 for(const position of decision.positions||[])for(const stop of position.stops||[])add(position.symbol,stop.price);
 for(const order of plan.orders||[])if(order.side==='sell'&&order.condition==='stop-triggered')add(order.symbol,order.estimatedPrice);
 const blockedSymbols=new Set(),verifiedPrices=new Map();
 for(const [symbol,levels] of stops){
  const quote=readC1VerifiedIntradayQuote({opening:{...opening,receipt:plan.sourceReceipt},symbol,
   sourceSessionDate:decision.sourceSessionDate,current:decision.current===true,now,priceBasisVerified});
  if(quote&&levels.some(stop=>quote.price<=stop)){blockedSymbols.add(symbol);verifiedPrices.set(symbol,quote.price);}
 }
 if(c1AccountPolicyActive(plan.accountPolicy)&&blockedSymbols.size){
  const verifiedStopExits=decision.positions.filter(position=>blockedSymbols.has(position.symbol)).map(position=>{
   const allocationBreakdown=position.stops.filter(stop=>positiveStop(stop.price)&&verifiedPrices.get(position.symbol)<=stop.price&&Number.isSafeInteger(stop.shares)&&stop.shares>0)
    .map(stop=>({sleeve:stop.sleeve,shares:stop.shares,reason:'verified-current-stop',estimatedPrice:verifiedPrices.get(position.symbol)}));
   return {symbol:position.symbol,shares:allocationBreakdown.reduce((sum,exit)=>sum+exit.shares,0),reason:'verified-current-stop',allocationBreakdown};
  }).filter(exit=>exit.shares>0);
  plan=applyC1AccountActionsToPlan({...plan,verifiedStopExits},{accountPolicy:plan.accountPolicy,positions:decision.positions,decisionId:decision.decisionId+':'+plan.observedAt,activeExitSymbols:verifiedStopExits.map(exit=>exit.symbol)});
 }
 const blocked=(plan.orders||[]).filter(order=>order.side==='buy'&&blockedSymbols.has(order.symbol));
 if(!blocked.length)return {plan,blockedSymbols};
 // capC1ExecutionCash reconstructs projected ownership from these permitted
 // orders. Clearing only the disposable projection avoids retaining a removed
 // hypothetical purchase; actual opening books and saved activity are intact.
 return {blockedSymbols,plan:{...plan,orders:plan.orders.filter(order=>order.side!=='buy'||!blockedSymbols.has(order.symbol)),
  projectedBooks:null,entryReviews:[...(plan.entryReviews||[]),...blocked.map(order=>({sleeve:order.sleeve,
   symbol:order.symbol,reason:'existing-stop-or-exit',source:'verified-intraday-stop'}))]}};
}

export function pendingC1AccountSession({account,book,now=new Date()}={}) {
 book=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
 const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate;
 const all=book.model.sessions.filter(s=>s.date>=account.adoption.sourceSessionDate),index=all.findIndex(s=>s.date===through);
 if(index<0||index===all.length-1)return null;
 assertC1AccountRevisionCoverage(book,account,all[index+1].date);
 const openingObservedAt=book.captures.find(c=>c.sessionDate===all[index+1].date)?.observedAt;
 const adoption=withC1HistoricalPriceEvidence(account.adoption,book.model.sessions,{historicalAdoption:true}),sessions=all.slice(0,index+1),opening={...all[index+1],...(account.intradayActivity?.plan.entryRecheck?{entryRecheck:account.intradayActivity.plan.entryRecheck}:{})};
 const cashAccounting=c1CashAccountingForAccount(account);
 const continued=continueC1ActualAccount({adoption,sessions,historySessions:book.model.sessions,records:account.records,cashReconciliations:account.cashReconciliations,observedAt:now,cashAccounting});
 const activity=account.intradayActivity?.date===opening.date?account.intradayActivity:null;
 const financialCurrent=cashAccounting?reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting,now:new Date(openingObservedAt),activity,
  originalResult:activity?reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:openingObservedAt}):undefined}):null;
 const plan=projectC1AccountSession({adoption,baseline:sessions.at(-1),opening,observedAt:openingObservedAt,books:financialCurrent?.books||continued.books,sessions,historySessions:book.model.sessions,replay:continued.replay,accountCompletionRules:c1CompletionRules([...account.records,{date:opening.date,completionPolicy:c1CompletionPolicy(account.positionContext)}],adoption.sourceSessionDate),
  cashAccounting,financialContinued:continued,financialCurrent,purchaseFundingIndependent:account.records.some(record=>record.executionEvidence?.purchaseFundingPolicy==='brokerage-cash-only-v1')});
 return {date:all[index+1].date,openingObservedAt,plan,revision:account.revision};
}

// Recover a replacement that was computed after an owner-recorded exit but
// was not durably attached to an older accounting-only activity record. This
// is retrospective only: the accepted completed-session opening reconstructs
// the same dated queue, and a later broker ticket must still report a fill
// executed during that regular session. No current recommendation is created.
export function recoverC1CompletedOwnerExitActivity({account,book,now=new Date()}={}) {
 const activity=account?.intradayActivity;
 if(!activity?.tickets?.some(t=>t.recordingReason==='owner-discretionary-exit')||activity.fills?.some(f=>f.side==='buy')||activity.plan?.orders?.some(o=>o.side==='buy'&&o.postExitReplacement===true))return null;
 if(activity.date!==latestCompletedMarketSessionDay(now))return null;
 const pending=pendingC1AccountSession({account,book,now});
 if(!pending||pending.date!==activity.date||pending.plan.sourceSessionDate!==activity.plan.sourceSessionDate)return null;
 const input=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
 const sessions=input.model.sessions.filter(s=>s.date>=account.adoption.sourceSessionDate&&s.date<activity.date),opening=input.model.sessions.find(s=>s.date===activity.date);
 if(!opening||sessions.at(-1)?.date!==activity.plan.sourceSessionDate)return null;
 const capture=book.captures.find(c=>c.sessionDate===activity.date);
 if(!capture?.hash||capture.observedAt!==pending.openingObservedAt)return null;
 const observedAt=new Date(Math.max(Date.parse(activity.openingObservedAt||activity.plan.observedAt),...activity.fills.map(fill=>Date.parse(fill.executedAt)))).toISOString();
 const authorityPlan={...pending.plan,observedAt,providerVerified:true,recoveryOnly:true,sourceReceipt:{contract:'c1-completed-session-opening-recovery-v1',sourceSessionDate:activity.plan.sourceSessionDate,date:activity.date,observedAt,completedInputObservedAt:capture.observedAt,sourceHash:capture.hash,completedSession:true,executable:false}};
 const recovered=replanC1IntradayAccountOpening({adoption:account.adoption,sessions,historySessions:input.model.sessions,records:account.records,cashReconciliations:account.cashReconciliations,opening,observedAt,completionPolicy:c1CompletionPolicy(account.positionContext),activity,authorityPlan,cashAccounting:c1CashAccountingForAccount(account)}).activity;
 if(!recovered.plan.orders.some(o=>o.side==='buy'&&o.postExitReplacement===true))return null;
 return recovered;
}

function intradayView(account,plan,extra={}){
 const activity=account.intradayActivity;
 return {date:plan.date,revision:account.revision,plan:activity?.plan||plan,fills:activity?.fills||[],tickets:activity?.tickets||[],...extra};
}

// Historical entry evidence belongs to the explicit execution/recording path.
// Display analysis derives ownership without constructing these opening plans.
function completedTradeDates(account,book,now){
 const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate;
 const limit=latestCompletedMarketSessionDay(now);
 return book.model.sessions.filter(s=>s.date>through&&s.date<=limit&&s.date!==account.intradayActivity?.date).map(s=>s.date);
}
function completedTradeSession(account,book,now,date){
 const prior=deriveC1CompletedAccount({account,book,now,beforeDate:date});
 return pendingC1AccountSession({account:prior,book,now});
}
export function readC1CompletedTradeSession({account,book,now,date}){
 if(!completedTradeDates(account,book,now).includes(date))return null;
 return completedTradeSession(account,book,now,date);
}
function historyCanWait(account,decision,now){
 const weekly=currentC1WeeklyContext(),source=decision.sourceSessionDate;
 if(!decision.current||!weekly||source!==weekly.completedSourceDate||source!==latestCompletedMarketSessionDay(now)||
  weekly.invalidatedFSources.size||weekly.unavailableFSources.size)return false;
 const last=account.weeklyState?.FSeals?.at(-1);
 return last?.review?.reviewComplete===true&&(weekly.isScheduled(source)?last.sourceDate===source:last.sourceDate<source)&&/^[a-f0-9]{64}$/.test(last.fingerprint);
}

function r6MissedBuyServerEvidence({candidate,account,decision,opening,openingPlan,manualRecommendations,now}={}){
 const supplied=account?.weeklyState?.missedBuySecondChanceEvidence?.[candidate?.symbol]||
  openingPlan?.missedBuySecondChanceEvidence?.[candidate?.symbol]||
  decision?.missedBuySecondChanceEvidence?.[candidate?.symbol];
 if(!supplied||typeof supplied!=='object')return null;
 const openingRows=Array.isArray(opening?.prices)?opening.prices.filter(row=>row?.symbol===candidate.symbol):[];
 const nativeRows=Array.isArray(opening?.nativeQuotes)?opening.nativeQuotes.filter(row=>row?.symbol===candidate.symbol):[];
 const currentEvent=Array.isArray(opening?.currentEventEvidence)?opening.currentEventEvidence.filter(row=>row?.symbol===candidate.symbol):[];
 const required=['currentAccountComplete','zeroFillReconciled','noPendingOrders','cooldownClear','allocationRiskClear',
  'sectorIssuerLimitsClear','stockCapacityClear','noConfirmedExitConflict','noSameDayStockSales','noSameDayFundAction',
  'companyEventClear','indexMembershipCurrent','currentRiskReviewComplete','qqqBufferClear','coreImpactClear'];
 if(!Array.isArray(supplied.interveningDailyEvidence)||!supplied.interveningDailyEvidence.length||
    required.some(key=>supplied[key]!==true)||openingRows.length!==1||nativeRows.length!==1||
    openingPlan?.providerVerified!==true||openingPlan.date!==opening?.date||openingPlan.sourceSessionDate!==decision?.sourceSessionDate||
    !decision?.current||decision.revision!==account?.revision||currentEvent.length!==1)return null;
 const quote=nativeRows[0],price=openingRows[0],stamp=Date.parse(quote.sourceObservedAt);
 if(quote.date!==opening.date||quote.asOf!==opening.date||quote.nativeQualified!==true||quote.nativeUnitsQualified!==true||
    quote.tradeObserved!==true||!Number.isFinite(stamp)||stamp>now.getTime()||now.getTime()-stamp>120000||
    quote.open!==price.open||price.open!==price.observedPrice||!positiveStop(quote.low)||quote.low>Math.min(quote.open,quote.close))return null;
 const orders=Array.isArray(manualRecommendations?.orders)?manualRecommendations.orders:[];
 if(orders.some(order=>order.symbol===candidate.symbol&&order.shares>0))return null;
 return {contract:'r6-missed-buy-server-evidence-v1',complete:true,accountRevision:account.revision,symbol:candidate.symbol,
  session:opening.date,sourceSessionDate:decision.sourceSessionDate,currentQuoteFresh:true,currentEventClear:true,
  interveningDailyEvidence:supplied.interveningDailyEvidence,...Object.fromEntries(required.map(key=>[key,true])),
  allocation:supplied.allocation};
}
function buildR6MissedBuySecondChanceReview({account,decision,opening,openingPlan,manualRecommendations,now,confirmation}={}){
 const discovery=discoverR6MissedBuyCandidates({savedAccount:account,decision,now});
 if(discovery.status!=='NEEDS_OWNER_CONFIRMATION'||discovery.candidates.length!==1)
  return {...discovery,status:discovery.status==='NEEDS_OWNER_CONFIRMATION'?'WAIT':discovery.status,reason:discovery.candidates.length>1?'Multiple retained offers require a fresh bounded review; no second-chance intent was issued.':discovery.reason};
 const candidate=discovery.candidates[0],serverEvidence=r6MissedBuyServerEvidence({candidate,account,decision,opening,openingPlan,manualRecommendations,now});
 if(!serverEvidence)return {contract:'r6-missed-buy-second-chance-v1',status:'WAIT',reason:'The retained offer was found, but complete intervening rank/protection, current event, allocation and QQQ/Core evidence is unavailable. No second-chance intent was issued.',tradeAuthorized:false,observationOnly:true,candidate};
 const review=createR6MissedBuySecondChanceIntent({candidate,account,decision,opening,openingPlan,serverEvidence,confirmation,now});
 return {...review,discoveryStatus:discovery.status};
}

// This is downstream of completed-session Account Decision. It verifies an
// opening only when explicitly requested, never writes storage, and keeps its
// action overlay separate from the authoritative ownership analysis.
export async function prepareC1AccountExecution({account,book,now=new Date(),collectOpening,recordTicket,expectedRevision,includePurchaseDiagnostics=false,diagnosticCommit,deferTradeHistory=false,missedBuyConfirmation}={}){
 const savedAccount=account,marketClock=easternMarketClock(now);
 let analysis=deriveC1AccountAnalysis({account,book,now}),openingPlan=null,openingError=null,intradaySession=null,verifiedIntradayOpening=null;
 // Response-only evidence: retain what this request already uses. Never attach
 // it to an account, plan, activity or recording path, or run another review.
 const diagnosticContext=includePurchaseDiagnostics&&!recordTicket?{
  baseline:book.model.sessions.find(session=>session.date===analysis.decision.sourceSessionDate)||null,
  sourceBasis:'ACCEPTED_INDEX',sourceCapture:book.captures.find(capture=>capture.sessionDate===analysis.decision.sourceSessionDate)||null,
  decision:analysis.decision,requestedSymbols:null,collectionStatus:'NOT_ATTEMPTED',collectedOpening:null,
  requestObservedAt:now.toISOString()
 }:null;
 const afterClose=account.intradayActivity?.date===marketClock?.key&&marketClock.minutes>=marketSessionCloseMinutes(marketClock.key);
 if(afterClose){
  let activity=account.intradayActivity;
  try{activity=recoverC1CompletedOwnerExitActivity({account,book,now})||activity;}
  catch(error){if(recordTicket)throw error;openingError=String(error?.message||'Completed execution evidence unavailable').slice(0,200);}
  account={...account,intradayActivity:activity};
  if(recordTicket)account=recordC1IntradayActivity({account,plan:activity.plan,ticket:recordTicket,expectedRevision,now});
  intradaySession=intradayView(account,activity.plan,{afterClose:true});
  analysis=deriveC1AccountAnalysis({account,book,now});
 }else{
  account=analysis.account;
  if(analysis.decision.current&&marketExecutionState(now).isOpen){
   const input=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
   const historySessions=input.model.sessions,sessions=historySessions.filter(s=>s.date>=account.adoption.sourceSessionDate&&s.date<=analysis.decision.sourceSessionDate),baseline=sessions.at(-1);
   if(diagnosticContext){diagnosticContext.baseline=baseline;diagnosticContext.sourceBasis='REQUEST_ACCOUNT_BASELINE';}
   const continuation={adoption:account.adoption,sessions,historySessions,records:account.records,cashReconciliations:account.cashReconciliations,cashAccounting:c1CashAccountingForAccount(account),currentActivity:account.intradayActivity,completionPolicy:c1CompletionPolicy(account.positionContext),purchaseFundingIndependent:true,additionalSwingCapacity:true,prospectiveSwingStopPolicy:C1_NEW_SWING_STOP_POLICY,
    ...(c1AccountPolicyActive(analysis.decision.accountPolicy)?{accountPolicy:analysis.decision.accountPolicy,
      brokerageCashAvailable:c1AccountCashAvailability({account,strategyCash:analysis.decision.strategyCash??analysis.decision.actualCash,now}).executableCash}:{})};
   const initialAnalysis=analysis;
   let opening=null,openingReady=false;
   try{
    if(diagnosticContext){diagnosticContext.requestedSymbols=[...analysis.decision.requiredOpeningSymbols];diagnosticContext.collectionStatus='REQUESTED';}
    // The corrected-basis comparison can expose another queued name. Resolve
    // requirements with its exact immutable overlay and planner prior runs.
    const projectionSymbols=source=>{
     const adoption=withC1HistoricalPriceEvidence(account.adoption,historySessions,{historicalAdoption:true});
     const continued=continueC1ActualAccount({...continuation,adoption,sessions:source,observedAt:now});
     return c1AccountProjectionOpeningSymbols({...continuation,adoption,baseline:source.at(-1),sessions:source,replay:continued.replay,financialContinued:continued,
      accountCompletionRules:c1CompletionRules([...account.records,{date:marketClock.key,completionPolicy:continuation.completionPolicy}],adoption.sourceSessionDate)});
    };
    let originalSymbols;
    const resolveSymbols=opening=>{
     originalSymbols=originalSymbols||projectionSymbols(sessions);
     // This is only symbol discovery. With no price revisions, the second
     // projection would ask for exactly the same quotes. The full opening
     // validation, weekly construction and price comparison still run.
     const weekly=currentC1WeeklyContext();
     if(weekly && weekly.completedSourceDate===baseline.date &&
        Array.isArray(opening.priceBasisRevisions) && opening.priceBasisRevisions.length===0)
      return [...new Set([...analysis.decision.requiredOpeningSymbols,...originalSymbols])];
     const {revised}=c1OpeningRevisionSources({account,sessions,opening});
     return [...new Set([...analysis.decision.requiredOpeningSymbols,...originalSymbols,...projectionSymbols(revised)])];
    };
    const collected=await collectOpening({baseline,symbols:analysis.decision.requiredOpeningSymbols,now,allowPriceRevisionReview:true,resolveSymbols,
     ...(c1AccountPolicyActive(analysis.decision.accountPolicy)?{essentialSymbols:[...new Set(['SPY','QQQ',...analysis.decision.positions.map(position=>position.symbol),...(analysis.decision.activeExitSymbols||[])])]}:{})});
    if(diagnosticContext){diagnosticContext.collectedOpening=collected;diagnosticContext.collectionStatus=collected?'RETURNED':'NO_OBSERVATION';if(Array.isArray(collected?.prices))diagnosticContext.requestedSymbols=collected.prices.map(p=>p.symbol);}
    // Collection stamps its validated server completion time, which can be
    // later than the request clock. Provider timestamps never advance this
    // clock; retain the collector's existing bounded regular-session window.
    const completedAt=Date.parse(collected?.receipt?.observedAt),completedClock=easternMarketClock(new Date(completedAt));
    if(Number.isFinite(completedAt)&&completedAt>now.getTime()&&completedAt-now.getTime()<=120000&&
     completedClock?.key===easternMarketClock(now)?.key&&marketExecutionState(new Date(completedAt)).isOpen)now=new Date(completedAt);
    opening=collected?c1IntradayEntryRecheck({account,opening:{...collected,currentEventEvidence:Array.isArray(collected.currentEventEvidence)?collected.currentEventEvidence:[]},baseline,now}):null;
    if(opening){
     bindC1WeeklyOpening(opening);
     if(opening.scan)analysis={...analysis,decision:withFinancialDecision(analysis.decision,{scan:opening.scan})};
     openingReady=true;
     openingPlan=planC1ContinuedAccountOpening({...continuation,opening,observedAt:opening.receipt.observedAt});
     openingPlan={...openingPlan,providerVerified:true,sourceReceipt:opening.receipt,quoteValidUntil:new Date(Math.min(...opening.prices.map(p=>Date.parse(p.observedAt)+C1_MANUAL_RECOMMENDATION_VALIDITY_MS))).toISOString()};
     openingPlan=reviewC1OpeningPriceRevisions({account,sessions,historySessions,opening,plan:openingPlan,now,accountPolicy:continuation.accountPolicy,brokerageCashAvailable:continuation.brokerageCashAvailable});
     admitC1WeeklyOpening(openingPlan);
     verifiedIntradayOpening={...opening,receipt:openingPlan.sourceReceipt};
     openingPlan=currentStopCapitalReview({decision:analysis.decision,plan:openingPlan,opening:verifiedIntradayOpening,now}).plan;
     const replan=()=>{
      if(!account.intradayActivity?.tickets.some(t=>t.recordingReason==='owner-discretionary-exit')&&!c1HasFinancialRecordedSales({activity:account.intradayActivity,cashAccounting:continuation.cashAccounting}))return;
      const next=replanC1IntradayAccountOpening({...continuation,opening,observedAt:opening.receipt.observedAt,activity:account.intradayActivity,authorityPlan:openingPlan});
      account={...account,intradayActivity:next.activity};
      openingPlan=currentStopCapitalReview({decision:analysis.decision,plan:next.plan,opening:verifiedIntradayOpening,now}).plan;
     };
     if(recordTicket){const recorded=recordC1WeeklyPriorOrdinarySale({account,plan:openingPlan,ticket:recordTicket,expectedRevision,now,record:recordC1IntradayActivity});
      if(recorded){account=recorded;recordTicket=null;}}
     if(c1HasFinancialRecordedSales({activity:account.intradayActivity,cashAccounting:continuation.cashAccounting}))replan();
     else {
      if(account.intradayActivity){const upgraded=rebaseC1StockMomentumExitActivity({activity:account.intradayActivity,plan:openingPlan,account,decision:analysis.decision,now});account={...account,intradayActivity:upgraded.activity};openingPlan=upgraded.plan;}
      if(account.intradayActivity?.plan.recordingOnly&&!account.intradayActivity.plan.stockMomentumPriorOrders)account={...account,intradayActivity:rebaseC1RecordedExitActivity({activity:account.intradayActivity,plan:openingPlan,account,decision:analysis.decision,now})};
      if(account.intradayActivity&&!account.intradayActivity.plan.stockMomentumPriorOrders)account={...account,intradayActivity:rebaseC1UnfilledEntryPlan({activity:account.intradayActivity,plan:openingPlan,account,decision:analysis.decision,now})};
      replan();
     }
     if(recordTicket){
      const duplicate=account.intradayActivity?.tickets?.some(ticket=>ticket.id===recordTicket.id&&JSON.stringify(ticket)===JSON.stringify(recordTicket));
      if(recordTicket.side==='buy'&&!duplicate){
       const current=verifiedIntradayOpening.currentEventEvidence.filter(risk=>risk?.symbol===recordTicket.symbol);
       if(readC1CurrentEventEvidence(current.length===1?current[0]:null,now)!=='VERIFIED_CLEAR')
        throw new Error('Current corporate-event verification does not authorize a new purchase or addition.');
      }
      if(recordTicket.side==='buy'&&!duplicate&&currentStopCapitalReview({decision:analysis.decision,plan:openingPlan,opening:verifiedIntradayOpening,now}).blockedSymbols.has(recordTicket.symbol))
       throw new Error('A verified current price is at or below the existing C1 stop; no new purchase or addition is authorized.');
      account=recordC1IntradayActivity({account,plan:openingPlan,ticket:recordTicket,expectedRevision,now});replan();
     }
     // No fills or account changes can appear inside a completed off-cycle
     // request when the very same derived account is still in hand. An
     // in-session change or weekly construction always receives fresh analysis.
     const weekly=currentC1WeeklyContext();
     analysis=!recordTicket&&
      !account.intradayActivity&&account===initialAnalysis.account&&weekly?.completedSourceDate===baseline.date&&
      !weekly.isScheduled(baseline.date)&&marketClock.key>weekly.initialOpeningDate
      ?initialAnalysis:deriveC1AccountAnalysis({account,book,now});
     intradaySession=intradayView(account,openingPlan);
     if(account.intradayActivity)openingPlan=c1IntradayRemainingPlan({plan:openingPlan,activity:account.intradayActivity,opening,baseline,decision:analysis.decision,account,now});
     openingPlan=currentStopCapitalReview({decision:analysis.decision,plan:openingPlan,opening:verifiedIntradayOpening,now}).plan;
    }
   }catch(error){
    if(recordTicket&&openingReady)throw error;
    if(diagnosticContext?.collectionStatus==='REQUESTED')diagnosticContext.collectionStatus='FAILED';
     openingPlan=null;openingError=String(error?.message||'Opening plan unavailable').slice(0,200);
     if(error?.code==='C1_SCAN_INCOMPLETE')analysis={...analysis,decision:withFinancialDecision(analysis.decision,{scan:error.scan,opportunities:[],openingScanStatus:'incomplete'})};
    try{console.warn('C1_OPENING_UNAVAILABLE',JSON.stringify({code:'OPENING_REVIEW_UNAVAILABLE',stage:'opening-review',reason:openingFailureCategory(error)}));}catch{}
   }
   if(!intradaySession){
    const continued=continueC1ActualAccount({...continuation,observedAt:now});
    const current=continuation.cashAccounting?reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting:continuation.cashAccounting,now,
     activity:account.intradayActivity,originalResult:account.intradayActivity?reconcileC1ActualAccountFills({plan:account.intradayActivity.plan,fills:account.intradayActivity.fills,observedAt:now.toISOString()}):undefined}):null;
    const recordedExit=c1RecordedExitPlan({continued:current?{...continued,books:current.books}:continued,now,stockMomentumReviews:analysis.decision.stockMomentumReviews});
    const currentRecordingPlan=recordedExit&&continuation.cashAccounting?{...recordedExit,cashAccounting:c1CashAccountingPlanIdentity(continuation.cashAccounting)}:recordedExit;
    if(account.intradayActivity&&currentRecordingPlan){const upgraded=rebaseC1StockMomentumExitActivity({activity:account.intradayActivity,plan:currentRecordingPlan,account,decision:analysis.decision,now});account={...account,intradayActivity:upgraded.activity};}
    const recordingPlan=account.intradayActivity?.plan||currentRecordingPlan;
    if(recordingPlan){
     if(recordTicket){
      if(recordTicket.side!=='sell')throw new Error('New purchases require the current opening checks. A completed pending exit can still be recorded.');
      account=recordC1IntradayActivity({account,plan:recordingPlan,ticket:recordTicket,expectedRevision,now});
      analysis=deriveC1AccountAnalysis({account,book,now});
     }
     intradaySession=intradayView(account,recordingPlan,{sellOnly:true});
    }
   }
  }
 }
 if(recordTicket&&!intradaySession)throw new Error('Current-session prices are unavailable; the trade has not been saved. Retry during the regular session.');
 let pendingSessions=[],deferredTradeDates=[];
 try{
  const dates=completedTradeDates(savedAccount,book,now);
  // Build old entry forms when opened. The complete close and today's
  // ticket still replay above. Do not offer dates finalized by this write.
  if(deferTradeHistory&&historyCanWait(savedAccount,analysis.decision,now))
   deferredTradeDates=account.revision!==savedAccount.revision?completedTradeDates(account,book,now):dates;
  else pendingSessions=dates.map(date=>completedTradeSession(savedAccount,book,now,date)).filter(Boolean);
 }
 catch(error){if(recordTicket)throw error;openingError=String(error?.message||'Historical execution plan unavailable').slice(0,200);}
 const pendingSession=pendingSessions.at(-1)||null;
 const reviewedDecision=verifiedIntradayOpening?withC1RecentMomentumIntradayAdvisories(analysis.decision,verifiedIntradayOpening,now,
  {priceBasisVerified:verifiedC1OpeningPriceBasis(verifiedIntradayOpening.receipt)}):analysis.decision;
 const decision=verifiedIntradayOpening?.scan?{...reviewedDecision,scan:verifiedIntradayOpening.scan}:reviewedDecision;
 if(openingPlan)openingPlan=capC1ExecutionCash({plan:openingPlan,account,strategyCash:decision.strategyCash??decision.actualCash,now,decisionId:decision.decisionId,activeExitSymbols:decision.activeExitSymbols});
 if(openingPlan&&currentC1WeeklyContext())openingPlan=capR6RecoveryExecution({plan:openingPlan,opening:verifiedIntradayOpening,account,decision,now});
 if(intradaySession){
  const activity=account.intradayActivity;
  if(activity){
   const originalResult=reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:now.toISOString()});
   const continued=financialContinuationForActivity({account,book,decision:analysis.decision,now}),cashAccounting=c1CashAccountingForAccount(account);
   const actual=cashAccounting?reconcileC1FinancialIntraday({originalResult,effectiveOpeningBooks:continued?.books||analysis.decision.financialOpeningBooks,
    completedContinued:continued,cashAccounting,activity,now}):originalResult;
   const authorityPlan=openingPlan||capC1ExecutionCash({plan:{...activity.plan,openingBooks:actual.books,orders:actual.outstanding},account,strategyCash:actual.actualCash,now});
   intradaySession={...intradaySession,plan:c1ExecutionRecordingPlan({plan:activity.plan,authorityPlan,activity})};
  }else if(openingPlan)intradaySession={...intradaySession,plan:openingPlan};
 }
 const executionDecision=openingPlan?applyC1OpeningPlan(decision,openingPlan):decision;
 const financialContinued=c1CashAccountingDecisionContinued(analysis.decision);
 if(financialContinued){markC1CashAccountingDecision(decision,financialContinued);markC1CashAccountingDecision(executionDecision,financialContinued);}
 const eventExpiries=(openingPlan?.orders||[]).filter(order=>order.side==='buy').map(order=>{
  const risk=verifiedIntradayOpening?.currentEventEvidence?.find(row=>row.symbol===order.symbol);
  return readC1CurrentEventEvidence(risk,now)==='VERIFIED_CLEAR'?Date.parse(risk.eventVerification.expiresAt):NaN;
 });
 const eventValidUntil=eventExpiries.length&&eventExpiries.every(Number.isFinite)?new Date(Math.min(...eventExpiries)).toISOString():undefined;
 const manualRecommendations=buildC1ManualRecommendations({decision:executionDecision,pendingSession:decision.current?null:pendingSession,openingPlan,openingError,eventValidUntil,now});
 const unified=c1AccountPolicyActive(executionDecision.accountPolicy);
 const weeklyContext=currentC1WeeklyContext(),openingDate=easternMarketClock(now)?.key||null,
  qqqCloseSession=book?.model?.sessions?.find(session=>session.date===analysis.decision.sourceSessionDate),
  qqqClose=qqqCloseSession?.prices?.filter(row=>row.symbol==='QQQ'),qqqOpenRows=verifiedIntradayOpening?.prices?.filter(row=>row.symbol==='QQQ'),
  qqqOpen=qqqOpenRows?.length===1?qqqOpenRows[0]:null,
  qqqReview=weeklyContext?buildR6TemporaryQqqReview({account,decision:executionDecision,
   priorClose:qqqClose?.length===1?{date:qqqCloseSession.date,symbol:'QQQ',close:qqqClose[0].close,adjusted:qqqClose[0].adjusted}:null,
   openingQuote:qqqOpen?{symbol:'QQQ',date:verifiedIntradayOpening.date,open:qqqOpen.open,adjusted:qqqOpen.adjusted,
    observedAt:qqqOpen.observedAt,validUntil:openingPlan?.quoteValidUntil}:null,
   openingReceipt:verifiedIntradayOpening?.receipt,openingDate,
   nextReviewOpeningDate:nextR6ReviewOpeningDate({context:weeklyContext,sourceSessionDate:executionDecision.sourceSessionDate,openingDate}),
   now,...r6TemporaryQqqStockPriority({manualRecommendations,decision:executionDecision,openingPlan,opening:verifiedIntradayOpening,now}),
   allocationRiskEvidence:openingPlan?.providerVerified===true&&verifiedIntradayOpening?.prices?.length?
    r6TemporaryQqqAllocationLoss({ledger:account.r6TemporaryQqq,plan:openingPlan,sessions:book.model.sessions,
     currentPrices:Object.fromEntries(verifiedIntradayOpening.prices.map(row=>[row.symbol,row])),currentDate:openingDate}):null,
   coreOrReservedCash:0,
   // Stage one deploys a rollback target that can read, protect and record QQQ
   // exits. Stage 1 is live and verified before enabling new entries here.
   // Reverting this follow-up returns to the exit-capable Stage 1 release.
   newEntriesEnabled:true,
  }):null;
 const missedBuySecondChance=verifiedIntradayOpening&&openingPlan?buildR6MissedBuySecondChanceReview({account,decision,opening:verifiedIntradayOpening,openingPlan,manualRecommendations,now,confirmation:missedBuyConfirmation}):null;
 const view={account,decision:unified?executionDecision:decision,executionDecision,pendingSession,pendingSessions,intradaySession,openingPlan,openingError,manualRecommendations,
  ...(qqqReview?{r6TemporaryQqqReview:qqqReview}:{}),
  ...(missedBuySecondChance?{r6MissedBuySecondChance:missedBuySecondChance}:{}),
  ...(deferredTradeDates.length?{deferredTradeDates}:{}),
  ...(unified?{completedDecision:decision,actionVersion:executionDecision.actionVersion||executionDecision.decisionId}:{} )};
 if(diagnosticContext){
  const identity={requestObservedAt:diagnosticContext.requestObservedAt,observedAt:now.toISOString(),commit:diagnosticCommit,sourceSessionDate:diagnosticContext.decision.sourceSessionDate};
  try{view.purchaseDiagnostics=buildC1PurchaseDiagnostics({...diagnosticContext,...identity,plan:openingPlan,openingError,manualRecommendations,reconciliations:book.reconciliations});}
  catch{view.purchaseDiagnostics=unavailableC1PurchaseDiagnostics(identity);}
 }
 return view;
}
