import {c1IntradayDecision} from './c1IntradayActivity';
import {indexC1RecentMomentumHistory} from './c1RecentMomentumGate';
import {captureC1WeeklyCompletedAccount,bindC1WeeklyActualAccount,currentC1WeeklyContext} from './c1WeeklyDispatch';
import {buildC1MomentumEvidenceInputs} from './c1MomentumEvidenceInput';
import {classifyC1MomentumEvidence} from './c1MomentumEvidence';
import {buildC1StockScreenSnapshot} from './c1StockClassification';
import {c1AccountReviewBook} from './c1HeldRankReview';
import {recordC1PositionContext} from './c1PositionContext';
import {createC1ProspectiveSeeds,withC1HistoricalPriceEvidence} from './c1AccountSeed';
import {continueC1ActualAccount,reconcileC1ActualAccountFills,c1CompletionPolicy,c1CompletionRules} from './c1AccountLedger';
import {projectC1AccountSession} from './c1AccountProjection';
import {buildC1AccountDecision,c1AccountHoldingExplanation} from './c1AccountDecision';
import {latestCompletedMarketSessionDay,isUsMarketSessionDay} from './marketSession';
import {adoptLegacyC1Capital} from './c1LegacyCapitalAdoption';
import {c1AccountBook,assertC1AccountRevisionCoverage} from './c1AccountInput';
import {C1_BROKERAGE_CASH_SOURCE,isC1BrokerageCashBalance,assertC1NewBuyCash} from './c1BrokerageCash';
import {c1PublicationStatus} from './c1PublicationStatus';
import {buildC1AccountPolicy,c1AccountPolicyNextSession,c1AccountPolicyApplies} from './c1AccountPolicy';
import {buildC1StockMomentumReviews,withC1StockMomentumDecision} from './c1StockMomentumExit';
import {c1CashAccountingForAccount,c1BrokerCashJournalStatus} from './c1BrokerCashJournal';
import {markC1CashAccountingDecision,c1CashAccountingDecisionContinued,reconcileC1FinancialIntraday,reconcileC1FinancialCurrentBooks} from './c1CashAccounting';

function cashAccountingMetadata({account,continued,books=continued.books,book}){
 const sourceSessionDate=continued.sourceSessionDate,session=book.model.sessions.find(row=>row.date===sourceSessionDate);
 const marks=new Map((session?.prices||[]).map(row=>[row.symbol,row.close]));
 const allocations=Object.entries(continued.sleeves).map(([sleeve,run])=>{
  const scale=account.adoption.seeds[sleeve].actualDollarsPerModelDollar,raw=continued.recordedHistory?.sleeves?.[sleeve]?.accountRisk;
  const rawPeak=raw?.historicalHighWater??raw?.highWater,reference=run.accountRisk?.highWater;
  let equity=books[sleeve].cash;
  for(const [symbol,position]of Object.entries(books[sleeve].positions||{})){
   const mark=marks.get(symbol);if(!Number.isFinite(mark)||mark<=0){equity=null;break;}
   equity+=position.shares*mark;
  }
  const adjustedOperationalReference=Number.isFinite(reference)&&reference>0?reference*scale:null;
  return {sleeve,rawHistoricalPeak:Number.isFinite(rawPeak)?rawPeak*scale:null,adjustedOperationalReference,
   currentEquity:equity,currentDrawdownPct:equity!==null&&adjustedOperationalReference>0?100*(equity/adjustedOperationalReference-1):null};
 });
 return {contract:'c1-broker-cash-financial-decision-v1',reviewId:continued.cashAccounting.reviewId,
  sourceDigest:continued.cashAccounting.sourceDigest,sourceSessionDate,
  valuationBasis:'accepted-close-with-recorded-actual-ownership',originalRecordsPreserved:true,allocations};
}

export function adoptC1Account({portfolio,capitalRecord,book,holdingCoverage,now=new Date(),prospectiveLegacyAdoptionConfirmed=false}={}) {
 book=c1AccountBook(book,holdingCoverage);
 const baseline=book.model.sessions.at(-1);
 if(book.universe!=='sp500'||baseline.date!==latestCompletedMarketSessionDay(now))throw new Error('Current observed S&P 500 input required');
 let capitalHistory=null;
 if(prospectiveLegacyAdoptionConfirmed===true){
  const prospective=adoptLegacyC1Capital({portfolio,record:capitalRecord,confirmed:true,asOfSession:baseline.date});
  capitalRecord=prospective.capitalRecord;capitalHistory=prospective.receipt;
 }
 const adoption=createC1ProspectiveSeeds({portfolio,baseline,capitalRecord,adoptionConfirmed:true});
 if(capitalHistory)adoption.capitalHistory=capitalHistory;
 return {contract:'c1-private-account-v1',revision:0,adoption,records:[],...(holdingCoverage?{holdingCoverage:JSON.parse(JSON.stringify(holdingCoverage))}:{}),sourceHashes:[{date:baseline.date,hash:book.captures.find(c=>c.sessionDate===baseline.date)?.hash}],createdAt:now.toISOString()};
}
export function evaluateC1Account({account,book,now=new Date(),onCompletedReplay}={}) {
 bindC1WeeklyActualAccount(account);
 if(account?.contract!=='c1-private-account-v1'||book?.universe!=='sp500')throw new Error('Stored C1 account and S&P input required');
 book=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
 const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate;
 assertC1AccountRevisionCoverage(book,account,through);
 const sessions=book.model.sessions.filter(s=>s.date>=account.adoption.sourceSessionDate&&s.date<=through);
 for(const accepted of account.sourceHashes){if(!accepted.hash||book.captures.find(c=>c.sessionDate===accepted.date)?.hash!==accepted.hash)throw new Error('An accepted account input changed; original account retained');}
 const cashAccounting=c1CashAccountingForAccount(account);
 const continued=continueC1ActualAccount({adoption:account.adoption,sessions,historySessions:book.model.sessions,records:account.records,cashReconciliations:account.cashReconciliations,observedAt:now,cashAccounting});
 // The recorder uses these exact pre-overlay books. Hand them to this
 // synchronous caller only, before the display policy is attached below.
 if(onCompletedReplay)onCompletedReplay({account,continued,policy:continued.accountPolicy,sessions,historySessions:book.model.sessions,cashAccounting});
 const policyDate=c1AccountPolicyNextSession(sessions.at(-1).date);
 const accountPolicy=c1AccountPolicyApplies(policyDate)?{...buildC1AccountPolicy(account,{date:policyDate,now,cashAccounting}),
  operationalRiskReceipts:continued.operationalRiskReceipts||{},activeExitSymbols:continued.accountPolicy?.activeExitSymbols||[]}:null;
 if(accountPolicy)continued.accountPolicy=accountPolicy;
 const sourceHash=book.captures.find(c=>c.sessionDate===sessions.at(-1).date)?.hash;
 let stockScreen=null;
 const history=book.model.sessions.filter(s=>s.date<=through),weekly=currentC1WeeklyContext();
 if(weekly?.completedMomentumIndex)indexC1RecentMomentumHistory(history,weekly.completedMomentumIndex);
 try{stockScreen=buildC1StockScreenSnapshot(sessions.at(-1),now,history,accountPolicy);}catch(error){
  if(error?.code==='C1_SCAN_INCOMPLETE'){
   stockScreen={contract:'c1-stock-screen-v1',sourceSessionDate:sessions.at(-1).date,candidates:[],scan:error.scan,status:'incomplete',unavailableReason:error.message};
  }else{
  // Preserve the frozen <3-candidate fallback, not unexpected analysis failures.
  const message=error?.message;
  if(typeof message!=='string'||!/^C1 production snapshot has insufficient qualified candidates \([0-2]\/3\)$/.test(message))throw error;
  stockScreen={contract:'c1-stock-screen-v1',sourceSessionDate:sessions.at(-1).date,candidates:[]};
  }
 }
 const stockMomentumReviews=buildC1StockMomentumReviews({accountPolicy,sessions,historySessions:book.model.sessions,sourceSessionDate:through,runs:continued.sleeves});
 const decision=withC1StockMomentumDecision(buildC1AccountDecision({continued,sourceHash,revision:account.revision,now,positionContext:account.positionContext,
  brokerageCash:account.brokerageCash,records:account.records,intradayActivity:account.intradayActivity,brokerCashAuthority:Boolean(cashAccounting)}),stockMomentumReviews);
 const selectionIncomplete=stockScreen?.scan?.complete===false;
 if(selectionIncomplete){decision.opportunities=[];decision.selectionComplete=false;decision.selectionScan=stockScreen.scan;}
 const latest=book.model.sessions.at(-1).date,required=latestCompletedMarketSessionDay(now);
 const publicationStatus=c1PublicationStatus({sourceSessionDate:latest,analysisSessionDate:through,now});
 const updateReason=decision.current?null:publicationStatus.message;
 const view={stockScreen,...decision,...(accountPolicy?{accountPolicy}:{}),updateReason,publicationStatus,
  positions:decision.positions.map(p=>{
   const hit=p.exits.some(e=>e.reason==='initial-stop')?sessions.flatMap(s=>{
    const bar=s.prices.find(r=>r.symbol===p.symbol);
    return p.stops.filter(stop=>Number.isFinite(bar?.low)&&bar.low<=stop.price&&s.date>=p.openedAt)
     .map(stop=>({date:s.date,low:bar.low,stop:stop.price}));
   })[0]:null;
   const row={...p,...(hit?{stopTriggerEvidence:hit}:{})};
   const momentumEvidence=classifyC1MomentumEvidence({position:row,
    input:buildC1MomentumEvidenceInputs({position:row,sessions}),current:decision.current,sourceSessionDate:through});
   return {...row,reason:decision.current?c1AccountHoldingExplanation(row,through):updateReason,momentumEvidence};
  }),
  ...(account.adoption.capitalHistory?{capitalHistory:account.adoption.capitalHistory}:{})};
 if(cashAccounting){
  view.cashAccountingStatus=c1BrokerCashJournalStatus(account);
  view.cashAccounting=cashAccountingMetadata({account,continued,book});
  view.financialOpeningBooks=continued.books;
  view.recordedHistory={sourceSessionDate:continued.sourceSessionDate,originalRecordsPreserved:true,
   allocations:view.cashAccounting.allocations.map(({sleeve,rawHistoricalPeak})=>({sleeve,rawHistoricalPeak}))};
  markC1CashAccountingDecision(view,continued);
 }
 return view;
}

// Derive completed ownership from verified daily inputs and immutable posted
// fills. These carry records are analysis inputs, never broker confirmations
// or durable account writes. Opening verification belongs to execution only.
export function deriveC1CompletedAccount(options={}) {
 return completedThrough(options,false);
}
function completedThrough({account,book,now=new Date(),beforeDate},evaluatingLast,statementPass=false) {
 if(account?.contract!=='c1-private-account-v1'||book?.universe!=='sp500')throw new Error('Stored C1 account and S&P input required');
 book=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
 const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate,limit=latestCompletedMarketSessionDay(now);
 const sessions=book.model.sessions.filter(s=>s.date>through&&s.date<=limit&&(!beforeDate||s.date<beforeDate));
 let derived=account;
 for(const session of sessions){
  const capture=book.captures.find(c=>c.sessionDate===session.date);
  if(!capture?.hash)throw new Error('Observed session input missing');
  const activity=derived.intradayActivity?.date===session.date?derived.intradayActivity:null;
  const record={date:session.date,openingObservedAt:activity?.openingObservedAt||capture.observedAt,complete:true,
   basis:activity?'recorded-intraday-fills':'recorded-holdings-carry-forward',fills:activity?.fills||[],
   completionPolicy:activity?.plan?.completionPolicy||c1CompletionPolicy(account.positionContext),
   ...(activity?{executionEvidence:activity.plan}:{}),
   ...(activity?.recordingEvidence?{recordingEvidence:activity.recordingEvidence}:{}),
   ...(activity?.plan?.entryRecheck?{entryRecheck:activity.plan.entryRecheck}:{}),
   ...(activity?.entryPlanEvidence?{entryPlanEvidence:activity.entryPlanEvidence}:{})};
  const {intradayActivity,...closed}=derived,current=activity?closed:derived;
  derived={...current,records:[...current.records,record],sourceHashes:[...current.sourceHashes,{date:record.date,hash:capture.hash}]};
  // A hydrated F already passed source/ledger validation. The caller is
  // about to evaluate this same last close in full. New F construction and
  // intermediate scheduled closes still run at their original boundaries.
  const weekly=evaluatingLast&&session===sessions.at(-1)&&currentC1WeeklyContext();
  // A statement pass immediately evaluates this exact completed account.
  // Its continuation calls captureCompleted before constructing the decision.
  // Keep intermediate closes in order and preserve preview suppression.
  if(weekly&&weekly.completedSourceDate===session.date&&(statementPass||
     (account.weeklyState?.FSeals?.at(-1)?.sourceDate===session.date&&
      !weekly.invalidatedFSources.size&&!weekly.unavailableFSources.size)))bindC1WeeklyActualAccount(derived);
  else captureC1WeeklyCompletedAccount(derived,book,now,evaluateC1Account);
 }
 return derived;
}

// Opportunities, Watch and Portfolio receive this one account decision. A
// still-open session can overlay posted economics without opening planning.
export function deriveC1AccountAnalysis({account,book,now=new Date(),onCompletedReplay,statementPass=false}={}) {
 bindC1WeeklyActualAccount(account);
 const completed=completedThrough({account,book,now},true,statementPass===true);
 const decision=evaluateC1Account({account:completed,book,now,onCompletedReplay});
 const current=withC1StockMomentumDecision(c1IntradayDecision({decision,activity:completed.intradayActivity,account:completed,revision:completed.revision,now}));
 const continued=c1CashAccountingDecisionContinued(decision);
 if(continued){
  if(completed.intradayActivity){
   const activity=completed.intradayActivity,originalResult=reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:now.toISOString()});
   const actual=reconcileC1FinancialIntraday({originalResult,effectiveOpeningBooks:continued.books,completedContinued:continued,
    cashAccounting:c1CashAccountingForAccount(completed),activity,now});
   const input=c1AccountReviewBook(c1AccountBook(book,completed.holdingCoverages||completed.holdingCoverage),completed.holdingRankReviews);
   current.cashAccounting=cashAccountingMetadata({account:completed,continued,books:actual.books,book:input});
  }else{
   const actual=reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting:c1CashAccountingForAccount(completed),now}),
    input=c1AccountReviewBook(c1AccountBook(book,completed.holdingCoverages||completed.holdingCoverage),completed.holdingRankReviews);
   current.financialOpeningBooks=actual.books;
   current.cashAccounting=cashAccountingMetadata({account:completed,continued,books:actual.books,book:input});
  }
  markC1CashAccountingDecision(current,continued);
 }
 return {account:completed,decision:current};
}
export function appendC1AccountSession({account,record,book,expectedRevision,now=new Date()}={}) {
 if(record?.executionEvidence)throw new Error('Completed execution evidence must come from saved server-recorded activity');
 if(account?.revision!==expectedRevision)throw new Error('Account changed; refresh before recording activity');
 const capture=book.captures.find(c=>c.sessionDate===record?.date);
 if(!capture)throw new Error('Observed session input missing');
 if(record.fills?.some(fill=>fill.side==='buy')){
  const before=evaluateC1Account({account,book,now});
  assertC1NewBuyCash({account,strategyCash:before.strategyCash,fills:record.fills,now});
 }
 if(record.fills?.length){
  // Existing unstamped history uses its pinned old order identities. A newly
  // submitted ordinary record must instead prove its current IDs and retain
  // the server-generated plan so it can never be mistaken for legacy history.
  const inputs=c1AccountReviewBook(c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),account.holdingRankReviews);
  const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate;
  const sessions=inputs.model.sessions.filter(session=>session.date>=account.adoption.sourceSessionDate&&session.date<=through);
  const cashAccounting=c1CashAccountingForAccount(account);
  const continued=continueC1ActualAccount({adoption:account.adoption,sessions,historySessions:inputs.model.sessions,records:account.records,cashReconciliations:account.cashReconciliations,observedAt:now,cashAccounting});
  const opening=inputs.model.sessions.find(session=>session.date===record.date);
  const adoption=withC1HistoricalPriceEvidence(account.adoption,inputs.model.sessions,{historicalAdoption:true});
  const observedAt=record.openingObservedAt||opening?.decisionAt,activity=account.intradayActivity?.date===record.date?account.intradayActivity:null,
   financialCurrent=cashAccounting?reconcileC1FinancialCurrentBooks({completedContinued:continued,cashAccounting,now:new Date(observedAt),activity,
    originalResult:activity?reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt}):undefined}):null;
  const plan=projectC1AccountSession({adoption,baseline:sessions.at(-1),opening,observedAt,
   books:financialCurrent?.books||continued.books,sessions,historySessions:inputs.model.sessions,replay:continued.replay,cashAccounting,financialContinued:continued,financialCurrent,accountCompletionRules:c1CompletionRules([...account.records,record],account.adoption.sourceSessionDate)});
  record={...record,executionEvidence:JSON.parse(JSON.stringify(plan))};
 }
 const next={...account,revision:account.revision+1,records:[...account.records,record],sourceHashes:[...account.sourceHashes,{date:record.date,hash:capture.hash}]};
 evaluateC1Account({account:next,book,now});
 return next;
}

// A factual date correction is not a purchase, sale or account reset. Replay
// must still reconcile every accepted actual fill before the change is saved.
export function correctC1AccountOpenedAt({account,symbol,openedAt,expectedRevision,book,now=new Date()}={}) {
 if(account?.revision!==expectedRevision)throw new Error('Account changed; refresh before correcting the date');
 if(typeof openedAt!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(openedAt)||!Number.isFinite(Date.parse(openedAt))||new Date(openedAt).toISOString().slice(0,10)!==openedAt||!isUsMarketSessionDay(openedAt)||openedAt>account.adoption.sourceSessionDate)throw new Error('A valid first-purchase date on or before account adoption is required');
 const original=Object.values(account.adoption.seeds).flatMap(s=>s.positions).filter(p=>p.symbol===symbol);
 if(!original.length)throw new Error('Only an adopted holding has an opening date to correct');
 if(original.every(p=>p.openedAt===openedAt))return account;
 const before=evaluateC1Account({account,book,now}),next=JSON.parse(JSON.stringify(account));
 for(const seed of Object.values(next.adoption.seeds))for(const position of seed.positions)if(position.symbol===symbol)position.openedAt=openedAt;
 next.revision++;
 next.corrections=[...(next.corrections||[]),{type:'first-purchase-date',symbol,previousDates:[...new Set(original.map(p=>p.openedAt))],openedAt,at:now.toISOString(),revision:next.revision}];
 const after=evaluateC1Account({account:next,book,now});
 const ownership=d=>JSON.stringify({cash:d.actualCash,positions:d.positions.map(p=>[p.symbol,p.shares,p.avgCost])});
 if(ownership(before)!==ownership(after))throw new Error('Date correction changed reconciled ownership; original account preserved');
 return next;
}

export function importC1PositionContext({account,context,expectedRevision,book,now=new Date()}={}){
 let next=recordC1PositionContext({account,context,expectedRevision,now});
 for(const position of next.positionContext){
  if(context.contract==='c1-position-stage-v1'||!position.purchases?.length)continue;
  next=correctC1AccountOpenedAt({account:next,symbol:position.symbol,openedAt:position.purchases[0].date,expectedRevision:next.revision,book,now});
 }
 evaluateC1Account({account:next,book,now});
 return next;
}

// Cash reconciliation records a broker-confirmed balance difference without
// rewriting any trade, fill, holding, cost basis, stop, or risk history.
export function reconcileC1BrokerCash({account,brokerCash,expectedRevision,book,now=new Date()}={}){
 if(account?.revision!==expectedRevision)throw new Error('Account changed; refresh before reconciling cash');
 if(typeof brokerCash!=='number'||!Number.isFinite(brokerCash)||brokerCash<0||Math.abs(Math.round(brokerCash*100)-brokerCash*100)>1e-7)throw new Error('Broker cash balance must be entered in cents');
 const before=evaluateC1Account({account,book,now}),amount=Math.round((brokerCash-before.actualCash)*100)/100;
 if(!amount)return account;
 if(Math.abs(amount)>5)throw new Error('Cash reconciliation above $5 requires transaction-level evidence');
 const revision=account.revision+1,event={contract:'c1-broker-cash-reconciliation-v1',revision,amount,balanceBefore:before.actualCash,balanceAfter:brokerCash,
  effectiveSessionDate:before.sourceSessionDate,recordedAt:now.toISOString(),source:'broker-statement-balance'};
 const next={...account,revision,cashReconciliations:[...(account.cashReconciliations||[]),event]};
 const after=evaluateC1Account({account:next,book,now});
 if(Math.abs(after.actualCash-brokerCash)>.000001)throw new Error('Cash reconciliation did not reach the broker balance');
 const ownership=value=>JSON.stringify(value.positions.map(p=>({symbol:p.symbol,shares:p.shares,avgCost:p.avgCost,openedAt:p.openedAt,stops:p.stops,highWatermark:p.highWatermark})));
 if(ownership(before)!==ownership(after))throw new Error('Cash reconciliation changed recorded holdings; original account preserved');
 return next;
}

// The spendable broker balance is portfolio metadata, not a strategy cash
// reconciliation. This mutation deliberately needs no market inputs or replay
// and preserves every existing account field except metadata and revision.
export function updateC1BrokerageCash({account,brokerageCash,expectedRevision,now=new Date()}={}){
 if(account?.contract!=='c1-private-account-v1'||!Number.isSafeInteger(account.revision))throw new Error('Stored C1 account required');
 if(account.revision!==expectedRevision)throw new Error('Account changed; refresh before updating brokerage cash');
 if(!isC1BrokerageCashBalance(brokerageCash))throw new Error('Brokerage cash must be a finite nonnegative balance entered in cents');
 if(!Number.isFinite(now.getTime()))throw new Error('Valid brokerage cash observation time required');
 return {...account,revision:account.revision+1,brokerageCash:{balance:Math.round(brokerageCash*100)/100,observedAt:now.toISOString(),source:C1_BROKERAGE_CASH_SOURCE}};
}
