import {compactC1OpeningResponse} from '../../lib/c1RefreshResponse';
import {currentC1WeeklyContext,c1WeeklyFinancialPreview} from '../../lib/c1WeeklyDispatch';
import {c1WeeklySourceReadiness} from '../../lib/c1WeeklySourceReadiness';
import {Buffer} from 'node:buffer';
import {withC1WeeklyAccountResponse,encodeC1WeeklyAccount,decodeC1WeeklyAccount,prepareC1WeeklyAccountSave,noteC1WeeklyAccountSaved} from '../../lib/c1WeeklyAccountBoundary';
import {appendC1NonCashAdoption} from '../../lib/c1NonCashAdoption';
import {reviewC1NonCashAdoption,verifyC1NonCashReceipts} from '../../lib/c1NonCashAdoptionReview';
import {createHash,randomUUID} from 'node:crypto';
import {c1AccountApiFailure,c1AccountDependency} from '../../lib/c1ApiErrors';
import {logC1AccountOperationalStatus} from '../../lib/c1AccountOperationalStatus';
import {c1AccountOperationalStatus} from '../../lib/c1AccountOperationalStatus';
import {signC1JourneyObservation} from '../../lib/c1JourneyObservation';
import {rejectUnauthorizedC1Owner} from '../../lib/c1OwnerAccess';
import {get,put} from '@vercel/blob';
import {readStoredC1DatedBook} from '../../lib/c1DatedBookStore';
import {saveC1AccountUpdate} from '../../lib/c1AccountSave';
import {collectC1HeldRankReviews} from '../../lib/c1HeldRankProvider';
import {c1AccountReviewBook} from '../../lib/c1HeldRankReview';
import {buildC1ManualRecommendations} from '../../lib/c1ManualRecommendations';
import {c1AccountBook} from '../../lib/c1AccountInput';
import {collectC1HoldingCoverage,missingC1HoldingPrices} from '../../lib/c1HoldingCoverage';
import {collectC1AccountOpening} from '../../lib/c1AccountOpeningProvider';
import {prepareC1AccountExecution,readC1CompletedTradeSession} from '../../lib/c1AccountExecutionView';
import {deriveC1CompletedAccount,deriveC1AccountAnalysis,importC1PositionContext,correctC1AccountOpenedAt,reconcileC1BrokerCash,updateC1BrokerageCash,adoptC1Account,evaluateC1Account,appendC1AccountSession} from '../../lib/c1AccountService';
import {recordC1IntradayActivity,correctC1IntradayTradeTime,correctC1IntradayTradeDetails} from '../../lib/c1IntradayActivity';
import {buildR6MissedBuySecondChanceRecordingPlan,validateR6MissedBuySecondChanceFill} from '../../lib/r6MissedBuySecondChanceRecord';
import {reviewC1SaleAttribution,correctC1SaleAttribution} from '../../lib/c1SaleAttributionRecovery';
import {applyC1SaleAttributionHold,assertC1SaleAttributionHold} from '../../lib/c1SaleAttributionHold';
import {applyC1ApprovedAccountRepair} from '../../lib/c1ApprovedAccountRepair';
import {reviewC1BrokerCashCorrection,confirmC1BrokerCashCorrection} from '../../lib/c1BrokerCashReviewService';
import {c1BrokerCashJournalStatus} from '../../lib/c1BrokerCashJournal';
import {c1AccountCashAvailability} from '../../lib/c1BrokerageCash';
import {recordC1CompletedAddRecovery,recordC1IssuedBuy,c1CompletedAddRecordingSession} from '../../lib/c1CompletedAddRecovery';
import {retainC1IssuedEntries,c1RetainedEntrySession,c1SessionWithIssuedTrades,c1RetainedTradeSessions} from '../../lib/c1IssuedTradeLog';
import {c1PartialMarketReview} from '../../lib/c1PartialMarketReview';
import {c1PartialAccountFacts} from '../../lib/c1PartialAccountFacts';
import {easternMarketClock,marketSessionCloseMinutes,latestCompletedMarketSessionDay} from '../../lib/marketSession';
import {c1CoreCashChangeTimes} from '../../lib/c1AccountPortfolio';
import {recordR6TemporaryQqqFill,r6TemporaryQqqPosition} from '../../lib/r6TemporaryQqq';

export const config={api:{bodyParser:{sizeLimit:'1mb'}},maxDuration:90};
// Conditional writes require the strong ETag of the identity representation.
const storage={
 async read(path){const r=await get(path,{access:'private',useCache:false,headers:{'accept-encoding':'identity'}});if(!r)return null;if(r.statusCode!==200||!r.blob?.etag)throw new Error('Account storage unavailable');return {record:JSON.parse(await new Response(r.stream).text()),etag:r.blob.etag};},
 async write(path,record,etag){return put(path,JSON.stringify(record),{access:'private',addRandomSuffix:false,allowOverwrite:Boolean(etag),...(etag?{ifMatch:etag}:{}),contentType:'application/json',cacheControlMaxAge:0});}
};

// Read the existing authorized portfolio; adoption never writes this object.
async function readAdoptionPortfolio(key){
 const path=`portfolio-sync/${createHash('sha256').update(key).digest('hex')}.json`;
 const r=await get(path,{access:'private',useCache:false,headers:{'accept-encoding':'identity'}});
 if(!r||r.statusCode!==200||!r.blob?.etag)throw new Error('Saved portfolio identity unavailable');
 return {...JSON.parse(await new Response(r.stream).text()),etag:r.blob.etag};
}

// A Core editor snapshot is a freshness signal, never a fabricated cash flow.
// Its timestamp is request-local so older, actually completed fills still use
// the brokerage evidence that was valid at their own execution time.
async function withCoreCashFreshness({account,key,readPortfolio}){
 if((!Array.isArray(account?.cashAccountingCorrections)||!account.cashAccountingCorrections.length)&&!account?.weeklyPolicy)return account;
 const portfolioRecord=await c1AccountDependency(async()=>{
  const record=await readPortfolio(key);
  if(!Array.isArray(record?.portfolio))throw new Error('Saved portfolio identity unavailable');
  return record;
 },'portfolio');
 currentC1WeeklyContext()?.observeMembershipPortfolio?.(portfolioRecord.portfolio);
 const changes=c1CoreCashChangeTimes(portfolioRecord);
 return changes.length?{...account,coreCashObservationRequired:changes}:withoutCoreCashFreshness(account);
}
function withoutCoreCashFreshness(account,original){
 if(!Object.hasOwn(account,'coreCashObservationRequired'))return account;
 const {coreCashObservationRequired,...record}=account;
 if(original&&Object.keys(record).length===Object.keys(original).length&&Object.keys(record).every(key=>record[key]===original[key]))return original;
 return record;
}
function withCoreCashDecision(decision,account,now){
 if(!account.coreCashObservationRequired)return decision;
 const {brokerageCashCurrent,executableCash,brokerageCashStatus,brokerageCashReason}=c1AccountCashAvailability({account,strategyCash:decision.strategyCash,now});
 if(brokerageCashStatus!=='Core-activity-review')return decision;
 return {...decision,brokerageCashCurrent,executableCash,brokerageCashStatus,brokerageCashReason};
}

function completedAnalysisView({account,book,now,holdingReviewError=null,analysis,replay}){
 if(!analysis)analysis=deriveC1AccountAnalysis({account,book,now,onCompletedReplay:value=>{replay=value;}});
 const decision=withCoreCashDecision(analysis.decision,account,now);
 const activity=account.intradayActivity,clock=easternMarketClock(now);
 const intradaySession=activity?.date===clock?.key?{date:activity.date,revision:account.revision,plan:activity.plan,fills:activity.fills||[],tickets:activity.tickets||[],...(activity.plan.recordingOnly?{sellOnly:true}:{}),...(clock.minutes>=marketSessionCloseMinutes(clock.key)?{afterClose:true}:{})}:null;
 const available=intradaySession||(clock?.key>='2026-11-16'?c1CompletedAddRecordingSession({account,book,now,replay}):null);
 const recording=account.issuedC1Entries?.length?c1SessionWithIssuedTrades(available||c1RetainedEntrySession({account,now}),account):available;
 const attributionReview=recording?reviewC1SaleAttribution({account,now}):null;
 if(attributionReview)recording.saleAttributionReview=attributionReview;
 return applyC1SaleAttributionHold({account,now,view:{decision,pendingSession:null,pendingSessions:[],intradaySession:recording,...(account.cashAccountingCorrections?{cashAccountingStatus:c1BrokerCashJournalStatus(account)}:{}),...(account.issuedC1Entries?.length?{retainedTradeSessions:c1RetainedTradeSessions({account,now})}:{}),openingPlan:null,openingError:null,manualRecommendations:buildC1ManualRecommendations({decision,now}),holdingReviewError}});
}

// Keep one server-issued recording receipt until the first sale transfers
// that exact plan into today's activity. This is never an order source for
// recommendations. Bind it to the completed account, not the browser.
function saleBasis(account){
 const {issuedC1WeeklySale,issuedC1Entries,weeklyState,weeklyPolicy,firstR6SourceAdmission,coreCashObservationRequired,...basis}=account;
 return createHash('sha256').update(JSON.stringify(basis)).digest('hex');
}
function retainWeeklySale(account,prepared){
 const context=currentC1WeeklyContext(),plan=prepared.intradaySession?.plan;
 if(!context||!plan||prepared.account.intradayActivity||prepared.manualRecommendations?.status!=='ready'||
    plan.providerVerified!==true||plan.recordingOnly||!plan.researchFullWeeklyConstruction?.FSeal||
    !plan.researchFullWeeklyConstruction.DSeal||plan.sourceSessionDate!==context.completedSourceDate||
    !context.admittedOpenings.has(plan.date)||!context.discretionAllowed(plan.date))return account;
 const sales=plan.orders.filter(o=>o.side==='sell'&&!o.condition&&o.fullWeeklySale&&o.shares>0);
 if(!sales.length||!sales.every(o=>prepared.manualRecommendations.orders.some(row=>row.id===o.id&&row.side==='sell'&&
    row.symbol===o.symbol&&row.sleeve===o.sleeve&&row.shares===o.shares&&row.fullWeeklySale)))return account;
 context.verifyConstruction(plan);
 const basis=saleBasis(prepared.account);
 const key=createHash('sha256').update(JSON.stringify([basis,plan.date,plan.researchFullWeeklyConstruction.DSeal.fingerprint,
  sales.map(o=>[o.id,o.symbol,o.sleeve,o.shares,o.reason])])).digest('hex');
 if(account.issuedC1WeeklySale?.key===key)return account;
 return {...account,issuedC1WeeklySale:{key,basis,plan}};
}

// An actual sale from the account's stored, already issued weekly plan can
// be booked without preparing another market opening. Never accept a plan
// or allocation from the request. The existing recorder validates ownership,
// remaining quantities, order IDs, execution time and the original fill split.
function savedWeeklySalePlan(plan,ticket,now){
 const context=currentC1WeeklyContext(),clock=easternMarketClock(now);
 if(!clock?.isSessionDay||clock.minutes<570||clock.minutes>=marketSessionCloseMinutes(clock.key))return null;
 if(!context||ticket?.side!=='sell'||ticket.recordingReason||ticket.saleSelection?.kind!=='planned'||
    plan?.date!==clock.key||!plan.researchFullWeeklyConstruction?.FSeal||
    plan?.providerVerified!==true||plan.recordingOnly||!plan.researchFullWeeklyConstruction?.DSeal||
    !context.admittedOpenings.has(plan.date)||!context.discretionAllowed(plan.date))return null;
 const ids=ticket.saleSelection.orderIds;
 if(!Array.isArray(ids)||!ids.length||!ids.every(id=>plan.orders.some(order=>order.id===id&&
    order.symbol===ticket.symbol&&order.side==='sell'&&!order.condition&&order.fullWeeklySale)))return null;
 context.verifyConstruction(plan);
 return plan;
}

function firstWeeklySale({account,book,now,ticket}){
 const receipt=account.issuedC1WeeklySale,day=easternMarketClock(now)?.key;
 if(!receipt||receipt.plan?.date!==day||account.intradayActivity?.date===day||
    receipt.plan.sourceSessionDate!==currentC1WeeklyContext()?.completedSourceDate)return null;
 const prefix=deriveC1CompletedAccount({account,book,now,beforeDate:day});
 if(prefix.intradayActivity||saleBasis(prefix)!==receipt.basis)return null;
 const {issuedC1WeeklySale,...current}=prefix;
 const plan=savedWeeklySalePlan(receipt.plan,ticket,now);
 return plan?{account:current,plan}:null;
}

// Reconstruct only the accounting choices that the saved-close form shows.
// An actual owner sale has no weekly instruction. A selected exit or stop
// must match our server plan, including its complete set of allocation IDs.
// Live weekly instructions still require their original verified authority.
function completedSaleSource({account,book,now,ticket}){
 const clock=easternMarketClock(now);
 if(!currentC1WeeklyContext()||ticket?.side!=='sell'||!clock?.isSessionDay||clock.minutes<570||
    clock.minutes>=marketSessionCloseMinutes(clock.key))return null;
 const owner=ticket.recordingReason==='owner-discretionary-exit';
 const ids=ticket.saleSelection?.orderIds;
 if(!owner&&(!Array.isArray(ids)||!ids.length||!ids.every(id=>typeof id==='string'&&(id.startsWith('recorded-exit:')||id.includes(':stock-momentum-exit:')))))return null;
 const prefix=deriveC1CompletedAccount({account,book,now,beforeDate:clock.key});
 const session=c1CompletedAddRecordingSession({account:prefix,book,now});
 if(!session||session.date!==clock.key||session.plan.recordingOnly!==true)return null;
 if(!owner&&!ids.every(id=>session.plan.orders.some(o=>o.id===id&&o.side==='sell'&&o.symbol===ticket.symbol)))return null;
 return {account:prefix,plan:session.plan};
}

// Missing daily holding prices must be verified before they can be displayed
// as a completed close. Display reads derive these supplements in memory.
async function verifyAccountHoldingPrices({account,book,now,collectHoldings,joinedOpening=false}){
 // With a recorded close at the tip there are no later holding prices to collect.
 // Full source and ownership validation still runs in the account analysis.
 const through=account.records?.at(-1)?.date||account.adoption?.sourceSessionDate;
 if(through&&through===book.model.sessions.at(-1)?.date&&book.model.sessions.every(session=>session.date<=through))return account;
 // When every possible recorded security already has its adjusted close, a
 // private replay solely to identify symbols for a price request is redundant.
 // The opening below still performs the complete account and source replay.
 const weekly=joinedOpening&&currentC1WeeklyContext();
 const confirmed=weekly&&account.weeklyState?.FSeals?.at(-1);
 if(confirmed&&!weekly.invalidatedFSources.size&&!weekly.unavailableFSources.size&&
    (!weekly.isScheduled(through)||account.weeklyState.FSeals.some(seal=>seal.sourceDate===through))&&
    (!weekly.isScheduled(weekly.completedSourceDate)||confirmed.sourceDate===weekly.completedSourceDate)){
  const symbols=new Set([
   ...Object.values(account.adoption.seeds).flatMap(seed=>seed.positions.map(row=>row.symbol)),
   ...(account.adoption.nonCashHoldings||[]).map(row=>row.original.symbol),
   ...account.records.flatMap(record=>(record.fills||[]).map(fill=>fill.symbol)),
   ...(account.intradayActivity?.fills||[]).map(fill=>fill.symbol)
  ]);
  const possible=[...symbols].map(symbol=>({symbol,role:'Swing',shares:1}));
  if(possible.length<=100&&book.model.sessions.filter(s=>s.date>through).every(s=>!missingC1HoldingPrices(possible,s).length))return account;
 }
 const previous=evaluateC1Account({account,book,now});
 for(const next of book.model.sessions.filter(s=>s.date>previous.sourceSessionDate)){
  if(!missingC1HoldingPrices(previous.positions.map(p=>({...p,role:'Swing'})),next).length)continue;
  const existing=account.holdingCoverages||[account.holdingCoverage].filter(Boolean);
  if(existing.some(c=>c.sourceSessionDate===next.date))continue;
  const supplement=await collectHoldings({portfolio:previous.positions.map(p=>({...p,role:'Swing'})),baseline:next,now});
  if(supplement.rows.some(r=>r.status!=='verified')){
   const error=new Error('Next-session holding prices or classifications unavailable');
   error.unavailableHoldings=supplement.rows.filter(row=>row.status!=='verified').map(row=>row.symbol);
   throw error;
  }
  account={...account,holdingCoverages:[...existing,supplement]};
  c1AccountBook(book,account.holdingCoverages);
 }
 return account;
}

// This explicit input refresh persists verified private prices and ranks.
async function refreshAccountInputs({account,book,now,collectHoldings,collectRanks}){
 account=await verifyAccountHoldingPrices({account,book,now,collectHoldings});
 return reviewAccountHoldings({account,book,now,collectRanks});
}

async function reviewAccountHoldings({account,book,now,collectRanks}){
 const reviewedAccount=account,analysis=deriveC1AccountAnalysis({account,book,now});
 const {decision}=analysis,through=decision.sourceSessionDate;
 const input=c1AccountBook(book,account.holdingCoverages||account.holdingCoverage),baseline=input.model.sessions.find(s=>s.date===through);
 const reviews=account.holdingRankReviews||[],existing=reviews.find(r=>r.sourceSessionDate===through);
 const symbols=decision.positions.filter(p=>p.inheritedRiskOnly&&!existing?.rows.some(r=>r.symbol===p.symbol)).map(p=>p.symbol);
 let holdingReviewError=null;
 if(symbols.length&&through===book.model.sessions.at(-1).date){
  try{
   const review=await collectRanks({baseline,sourceHash:book.captures.find(c=>c.sessionDate===through)?.hash,symbols,now});
   if(review.rows.length){
    const combined={...review,rows:[...(existing?.rows||[]),...review.rows]};
    account={...account,revision:account.revision+1,holdingRankReviews:[...reviews.filter(r=>r.sourceSessionDate!==through),combined]};
    c1AccountReviewBook(input,account.holdingRankReviews);
   }
   if(review.unavailable.length)holdingReviewError=review.unavailable.map(r=>r.symbol+': '+r.reason).join(' ');
  }catch(error){
   const code=error?.message==='Holding momentum data provider is not configured'?'PROVIDER_NOT_CONFIGURED':error?.message==='Current bounded holding review required'?'REVIEW_SESSION_MISMATCH':'ACCOUNT_REVIEW_FAILURE';
   console.warn('C1_HELD_RANK_VERIFICATION',JSON.stringify({code,stage:'account-review'}));
   holdingReviewError='Holding momentum history is unavailable; recorded prices and stops remain under review.';
  }
 }else if(symbols.length)console.warn('C1_HELD_RANK_VERIFICATION',JSON.stringify({code:'ACCOUNT_SESSION_BEHIND',stage:'account-review'}));
 return {account,holdingReviewError,reviewedAccount,analysis};
}

export function createC1AccountHandler({store=storage,readPortfolio=readAdoptionPortfolio,readBook=readStoredC1DatedBook,readObservations=(day,options)=>import('../../lib/c1IndexObservationStore').then(store=>store.readC1IndexObservations(day,options)),clock=()=>new Date(),collectOpening=collectC1AccountOpening,collectHoldings=collectC1HoldingCoverage,collectRanks=collectC1HeldRankReviews,environment=process.env.VERCEL_ENV||'local',commit=process.env.VERCEL_GIT_COMMIT_SHA||'local',approvedRepairConfiguration=process.env.C1_OWNER_APPROVED_ACCOUNT_REPAIR_V1}={}){
 const checkedStore={read:(...args)=>c1AccountDependency(async()=>{const saved=await store.read(...args);return saved?{...saved,record:decodeC1WeeklyAccount(saved.record)}:null;},'storage'),
  write:(path,record,etag)=>c1AccountDependency(async()=>{const next=prepareC1WeeklyAccountSave(record),result=await store.write(path,encodeC1WeeklyAccount(next),etag);noteC1WeeklyAccountSaved(next);return result;},'storage')};
 const checkedHoldings=(...args)=>c1AccountDependency(()=>collectHoldings(...args),'holdings');
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({error:'Method not allowed'});}
  const auth=String(req.headers.authorization||''),key=auth.startsWith('Bearer ')?auth.slice(7):'';
  if(!/^[A-Za-z0-9_-]{32,128}$/.test(key))return res.status(401).json({error:'Your portfolio sync key is required.'});
  if(rejectUnauthorizedC1Owner(res,{key,environment,surface:'account'}))return;
  const scope=environment==='production'?'production':`preview-${commit}`;
  const path=`c1-accounts-v1/${scope}/${createHash('sha256').update(key).digest('hex')}.json`;
  const requestId=randomUUID(),body=req.body||{};let operation=req.method==='GET'?(req.query?.review==='opening'?'prepare-execution':'refresh-analysis'):body.operation;
  if(req.method==='GET'&&req.query?.review==='trade-session')operation='read-trade-session';
  let stage='account-read',sourceSessionDate=null,marketSessions=null,partialAccount=null,observeResponse=false;
  const partialResponse=review=>res.status(503).json({code:'PARTIAL_MARKET_REVIEW',error:'Some prices needed for account trade instructions are unavailable.',
   partialMarketReview:{...review,...c1PartialAccountFacts({...partialAccount,sourceSessionDate:review.sourceSessionDate,now:clock()})},executable:false,requestId});
  const began=Date.now(),phaseTimes={},json=res.json.bind(res);let phaseBegan=began,openingProviderMs=0;
  const phase=next=>{const at=Date.now();phaseTimes[stage]=(phaseTimes[stage]||0)+at-phaseBegan;stage=next;phaseBegan=at;};
  res.json=value=>{
   if(observeResponse&&value?.decision)try{
    const completedAt=clock(),context={operation,now:completedAt,requestId,commit};
    logC1AccountOperationalStatus(value,context);
    const receipt=signC1JourneyObservation(c1AccountOperationalStatus(value,context),{now:completedAt});
    if(receipt)res.setHeader('X-C1-Operational-Receipt',receipt);
   }catch{}
   const view=value;
   if(operation==='prepare-execution'&&req.headers['x-c1-opening-copies']==='1')
    value=compactC1OpeningResponse(value);
   if(environment==='production')try{phase('response');const context=currentC1WeeklyContext(),entryMemo=context?.entryQualificationMemo,memo=entryMemo?.counts;
    const weekly=value?.weeklyPolicy||value?.decision?.weeklyPolicy,weeklyEngine=weekly?.contract==='c1-r6-feasible-weekly-retain-six-v1'?weekly.contract:null;
    const weeklyStatus=weeklyEngine&&['ACTIVE','PENDING_SOURCE','SOURCE_EVIDENCE_UNAVAILABLE','SOURCE_OR_LEDGER_CHANGED','PAUSED_UNKNOWN','OFF_CYCLE','PENDING_OPENING'].includes(weekly.status)?weekly.status:null;
    const fDate=weekly?.lastCompletedMembership?.sourceDate;
    console.info('C1_ACCOUNT_WORKLOAD',JSON.stringify({requestId,commit:/^[a-f0-9]{7,40}$/.test(commit)?commit:'local',operation:["adopt","confirm-broker-cash-history","confirm-mrna-adoption","correct-sale-attribution","prepare-execution","review-missed-buy-second-chance","record-missed-buy-second-chance","record-intraday","record-temporary-qqq-fill","refresh-account-inputs","refresh-analysis","retain-issued-entries","review-broker-cash-history","review-mrna-adoption","update-brokerage-cash"].includes(operation)?operation:'UNKNOWN',
     sourceSessionDate,weeklyEngine,weeklyStatus,weeklyFSourceDate:weeklyEngine&&/^\d{4}-\d{2}-\d{2}$/.test(fDate||'')?fDate:null,totalMs:Math.round(Date.now()-began),phaseMs:Object.fromEntries(Object.entries(phaseTimes).map(([key,n])=>[key,Math.round(n)])),
     openingProviderMs:Math.round(openingProviderMs),responseBytes:Buffer.byteLength(JSON.stringify(value)),...(memo?{pureEntryChecks:{...memo}}:{}),...(entryMemo?.rankCounts?{pureRankChecks:{...entryMemo.rankCounts},sourceRankChecks:{...entryMemo.sourceRankCounts}}:{}),...(context?{weeklySource:c1WeeklySourceReadiness(context.book,weekly?.sourceDate,context.firstAdmission?.basis==='OWNER_APPROVED_FIRST_SOURCE'?context.firstSelectionSource:undefined)}:{})}));
   }catch{}
   // Send the winning response first. Only then persist the uncompressed R6
   // observation, keeping this invocation alive without retrying account work.
   const sent=json(value);
   if(environment==='production'&&store===storage&&res.statusCode>=200&&res.statusCode<300&&
      operation!=='read-trade-session'&&(view?.weeklyPolicy||view?.decision?.weeklyPolicy)?.contract==='c1-r6-feasible-weekly-retain-six-v1'){
    const observedAt=new Date().toISOString();
    return import('../../lib/r6ForwardStore.js').then(m=>m.captureIssuedView({path,view,observedAt}))
     .then(()=>sent,()=>{try{console.error('R6_FORWARD_CAPTURE_FAILED');}catch{}return sent;});
   }
   return sent;
  };
  res.setHeader('X-C1-Request-Id',requestId);
  try{
   // A recovery draft identifies its intended account, never authenticates it.
   // Reject a mismatched/malformed optional binding before reading any saved
   // account, accepted market input or portfolio. Ordinary forms omit it.
   if(['review-broker-cash-history','confirm-broker-cash-history'].includes(operation)&&Object.hasOwn(body,'targetAccountHash')&&
    (typeof body.targetAccountHash!=='string'||!/^[a-f0-9]{64}$/.test(body.targetAccountHash)||
     body.targetAccountHash!==createHash('sha256').update(key).digest('hex')))
    throw new Error('This private recovery link belongs to a different C1 account.');
   if(operation==='record-intraday')console.info('C1_TRADE_RECORD',JSON.stringify({code:'RECEIVED',requestId}));
   const now=clock();let saved=await checkedStore.read(path);
   if(environment==='production'&&operation==='adopt'&&!saved)return res.status(403).json({error:'New production accounts are disabled. Connect the existing saved account.'});
   if(operation!=='adopt'&&!saved)return res.status(404).json({error:'No C1 account has been initialized.'});
   // QQQ fill receipts are owner-entered facts. Their readback and sale
   // recording must not require the independent index/weekly data path.
   if(operation==='read-temporary-qqq-fill'){
    if(req.method!=='POST'||typeof body.fillId!=='string'||!body.fillId)return res.status(400).json({error:'A saved temporary QQQ fill reference is required.'});
    const fill=(saved.record.r6TemporaryQqq?.fills||[]).find(row=>row.id===body.fillId);
    if(!fill)return res.status(404).json({error:'The saved temporary QQQ fill was not found. No transaction was replayed.'});
    return res.status(200).json({savedTemporaryQqqFill:fill,temporaryQqqPosition:r6TemporaryQqqPosition(saved.record.r6TemporaryQqq),revision:saved.record.revision});
   }
   if(operation==='record-temporary-qqq-fill'&&body.ticket?.side==='sell'){
    if(req.method!=='POST')return res.status(405).json({error:'A confirmed actual QQQ sale is required.'});
    const ticket=body.ticket,existing=(saved.record.r6TemporaryQqq?.fills||[]).find(fill=>fill.id===ticket?.id);
    if(existing){
     const same=['id','planId','symbol','side','shares','price','fee','executedAt'].every(key=>existing[key]===ticket?.[key])&&existing.exitTrigger===ticket?.exitTrigger&&
      (ticket.nextReviewOpeningDate===undefined||existing.nextReviewOpeningDate===ticket.nextReviewOpeningDate);
     if(!same)return res.status(422).json({error:'That QQQ fill reference is already saved with different details. Check the saved receipt before retrying.'});
     return res.status(200).json({savedTemporaryQqqFill:existing,temporaryQqqPosition:r6TemporaryQqqPosition(saved.record.r6TemporaryQqq),revision:saved.record.revision,duplicate:true});
    }
    const next=recordR6TemporaryQqqFill({account:saved.record,ticket,expectedRevision:body.expectedRevision,ownerConfirmedSale:true,now});
    phase('account-save');
    const account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:next,operation,book:null,now});
    const fill=(account.r6TemporaryQqq?.fills||[]).find(row=>row.id===ticket.id);
    if(!fill)throw new Error('The owner-confirmed QQQ sale did not return its exact saved fill receipt.');
    return res.status(200).json({savedTemporaryQqqFill:fill,temporaryQqqPosition:r6TemporaryQqqPosition(account.r6TemporaryQqq),revision:account.revision,indexIndependent:true});
   }
   // The stored daily dataset is authoritative; this cannot initialize it.
   phase('accepted-input-read');
   const {record:book,firstSelectionSource}=await c1AccountDependency(()=>readBook('sp500',{now,frozenIndex:true}),'input');
   sourceSessionDate=book?.model?.sessions?.at(-1)?.date||null;
   if(req.method==='GET'&&saved&&req.headers['x-c1-account-tabs']==='1'){
    partialAccount={account:saved.record,book,firstSelectionSource};
    marketSessions=book?.model?.sessions;
    const required=latestCompletedMarketSessionDay(now);
    if(sourceSessionDate&&sourceSessionDate<required){
     // An unpriceable paper holding may prevent acceptance of the aggregate
     // book. A hash-checked contemporaneous market observation still stands.
     let review;
     try{
      const observations=await readObservations(required,{now,latestOnly:true});
      const current=observations.at(-1)?.payload?.session;
      if(current)review=c1PartialMarketReview(current,[...marketSessions,current],now);
     }catch{}
     if(review)return partialResponse(review);
    }
   }
   phase('weekly-source');
   return await withC1WeeklyAccountResponse({account:saved?.record,book,firstSelectionSource,now,clock,res,store:checkedStore,path,saved,operation,
    reloadWinner:(account,at=now)=>completedAnalysisView({account,book,now:at})},async(weeklyAccount,res)=>{
   phase('account-analysis');
   let account=weeklyAccount,holdingReviewError=null,inputReview;
   // A repeat of an already sealed review can use the same single response
   // as an off-cycle refresh. First admission and first opening remain split.
   // The seals select the request path only. No prior quote or order is reused.
   const deferHistory=req.headers['x-c1-defer-trade-history']==='1';
   const joined=req.method==='GET'&&operation==='refresh-analysis'&&req.headers['x-c1-account-tabs']==='1';
   let repeatReview=false;
   if(joined&&account?.weeklyState?.FSeals?.length){
    const context=currentC1WeeklyContext(),market=easternMarketClock(now);
    if(context&&context.completedSourceDate===sourceSessionDate&&
       market?.isSessionDay&&market.minutes>=570&&market.minutes<marketSessionCloseMinutes(market.key)&&
       market.key>context.initialOpeningDate){
     const scheduled=context.isScheduled(sourceSessionDate);
     if(scheduled&&market.key>='2026-12-16'&&deferHistory&&req.headers['x-c1-opening-copies']==='1'&&
        saved?.record===account&&saved.etag&&!saved.etag.startsWith('W/')&&
        latestCompletedMarketSessionDay(now)===sourceSessionDate&&context.admittedOpenings.has(market.key)&&
        !context.invalidatedFSources.size&&!context.unavailableFSources.size){
      const f=account.weeklyState.FSeals.at(-1),d=account.weeklyState.DSeals?.at(-1);
      const through=account.records.at(-1)?.date||account.adoption.sourceSessionDate;
      repeatReview=f.sourceDate===sourceSessionDate&&f.openingDate===market.key&&f.review?.reviewComplete===true&&
       d?.sourceDate===sourceSessionDate&&d.openingDate===market.key&&d.FSealSHA256===f.fingerprint&&
       !book.model.sessions.some(s=>s.date>through&&s.date<=sourceSessionDate&&s.date!==account.intradayActivity?.date);
     }
     if(!scheduled||repeatReview)operation='prepare-execution';
    }
   }
   if(account?.weeklyPolicy&&req.method==='GET'&&['refresh-analysis','prepare-execution'].includes(operation)){
    const request=currentC1WeeklyContext();
    if(request)request.openingParityProofs=new WeakMap();
   }
   if(account?.adoption?.nonCashHoldings?.length)verifyC1NonCashReceipts(account);
   if(operation==='read-trade-session'){
    if(req.method!=='GET'||!/^\d{4}-\d{2}-\d{2}$/.test(req.query?.date||'')||
       req.query?.source!==sourceSessionDate||req.query?.revision!==String(account.revision))
     return res.status(409).json({error:'The saved account changed. Reload to see its available trade sessions.'});
    account=await verifyAccountHoldingPrices({account,book,now,collectHoldings:checkedHoldings});
    const pending=c1WeeklyFinancialPreview(()=>readC1CompletedTradeSession({account,book,now,date:req.query.date}));
    if(pending?.date!==req.query.date)return res.status(404).json({error:'This trade session is no longer available.'});
    return res.status(200).json({contract:'c1-historical-recorder-v1',sourceSessionDate,pending});
   }
   let approvedAccountRepairReceipt=null,approvedRepairView=null;
   if(['refresh-analysis','prepare-execution'].includes(operation)&&environment==='production'&&approvedRepairConfiguration){
    phase('approved-account-repair');
    const repaired=await applyC1ApprovedAccountRepair({environment,key,saved,path,book,store:checkedStore,now,configuration:approvedRepairConfiguration,
     readPortfolio:()=>c1AccountDependency(()=>readPortfolio(key),'portfolio'),validateView:next=>completedAnalysisView({account:next,book,now})});
    if(repaired.saved!==saved){
     account=repaired.saved.record;
     if(repeatReview){operation='refresh-analysis';repeatReview=false;}
    }
    saved=repaired.saved;approvedAccountRepairReceipt=repaired.receipt;approvedRepairView=repaired.view||null;
    if(approvedAccountRepairReceipt)console.info('C1_APPROVED_ACCOUNT_REPAIR',JSON.stringify({code:repaired.appliedNow?'APPLIED_AND_READ_VERIFIED':'ALREADY_APPLIED_READ_VERIFIED',
     authorizationId:approvedAccountRepairReceipt.authorizationId,requestId,commit:/^[a-f0-9]{7,40}$/.test(commit)?commit:'local',revision:account.revision,
     realJournalVerified:true,originalRecordsPreserved:true}));
    phase('account-analysis');
   }
   if(operation==='refresh-analysis'){
    account=await verifyAccountHoldingPrices({account,book,now,collectHoldings:checkedHoldings,joinedOpening:deferHistory||Boolean(account.weeklyPolicy)});
    const view=approvedRepairView&&account===saved.record?approvedRepairView:completedAnalysisView({account,book,now});
    observeResponse=true;
    return res.status(200).json({...view,...(approvedAccountRepairReceipt?{approvedAccountRepairReceipt:{...approvedAccountRepairReceipt,revision:view.decision.revision}}:{})});
   }
   if(operation==='review-broker-cash-history'||operation==='confirm-broker-cash-history'){
    phase('broker-cash-portfolio-read');
    const portfolioRecord=await c1AccountDependency(()=>readPortfolio(key),'portfolio');
    const args={account,book,portfolioRecord,statementText:body.statementText,expectedRevision:body.expectedRevision,now};
    phase(operation==='review-broker-cash-history'?'broker-cash-review':'broker-cash-confirm');
    if(operation==='review-broker-cash-history')return res.status(200).json({cashReview:reviewC1BrokerCashCorrection(args)});
    let analysis,replay;
    const next=confirmC1BrokerCashCorrection({...args,reviewId:body.reviewId,confirmed:body.confirmed===true,attributionConfirmed:body.attributionConfirmed===true,
     onConfirmedAnalysis:(checked,completed)=>{analysis=checked;replay=completed;}});
    phase('broker-cash-confirm-analysis');
    // An already saved receipt supplies no new analysis and uses the normal read.
    const view=completedAnalysisView({account:next,book,now,analysis,replay});
    phase('account-save');
    account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:next,operation,book,now});
    return res.status(200).json({...view,brokerCashCorrectionReceipt:{reviewId:body.reviewId,revision:account.revision}});
   }
   if(operation==='correct-sale-attribution'){
    if(reviewC1SaleAttribution({account,now})?.cashAccountingRequired)throw new Error('Review brokerage cash history before correcting the planned-sale allocations');
    const next=correctC1SaleAttribution({account,proposalId:body.proposalId,confirmed:body.confirmed===true,expectedRevision:body.expectedRevision,now});
    // Validate the corrected effective fills through the normal account replay
    // before the conditional financial write, including its response view.
    const view=completedAnalysisView({account:next,book,now});
    phase('account-save');
    account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:next,operation,book,now});
    const receipt=account.saleAttributionCorrections?.find(row=>row.proposalId===body.proposalId);
    return res.status(200).json({...view,saleAttributionReceipt:receipt?{proposalId:receipt.proposalId,date:receipt.date}:null});
   }
   if(operation==='record-missed-buy-second-chance'){
    if(req.method!=='POST')return res.status(405).json({error:'A confirmed actual later-date missed-buy fill is required.'});
    phase('current-portfolio');
    account=await withCoreCashFreshness({account,key,readPortfolio});
    phase('opening-review');
    const prepared=await prepareC1AccountExecution({account,book,now,collectOpening,missedBuyConfirmation:body.confirmation});
    const review=prepared.r6MissedBuySecondChance;
    if(review?.status!=='READY_FOR_MANUAL_RECHECK'||!review.intent)throw new Error(review?.reason||'A current manual-only missed-buy review is required.');
    if(body.intent?.id!==review.intent.id)throw new Error('The missed-buy intent changed. Refresh and confirm the current retained offer again.');
    const plan=buildR6MissedBuySecondChanceRecordingPlan({openingPlan:prepared.openingPlan,intent:review.intent,decision:prepared.decision,now});
    validateR6MissedBuySecondChanceFill({intent:review.intent,account:prepared.account,opening:{date:plan.date,observedAt:plan.sourceReceipt?.observedAt||plan.observedAt},decision:prepared.decision,ticket:body.ticket,now});
    const duplicate=prepared.account.intradayActivity?.tickets?.find(ticket=>ticket.id===body.ticket?.id);
    if(duplicate){
     if(JSON.stringify(duplicate)!==JSON.stringify(body.ticket))throw new Error('That missed-buy fill reference is already saved with different details.');
     return res.status(200).json({savedTradeTicket:duplicate,duplicate:true,...completedAnalysisView({account:prepared.account,book,now})});
    }
    const next=recordC1IntradayActivity({account:prepared.account,plan,ticket:body.ticket,expectedRevision:body.expectedRevision,now});
    const view=completedAnalysisView({account:next,book,now});
    phase('account-save');
    account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:withoutCoreCashFreshness(next,saved.record),operation,book,now});
    const savedTradeTicket=account.intradayActivity?.tickets?.find(ticket=>ticket.id===body.ticket.id);
    if(!savedTradeTicket)throw new Error('The missed-buy fill did not return its exact saved receipt.');
    return res.status(200).json({...view,savedTradeTicket,missedBuySecondChance:{...review,status:'RECORDED',reason:'The actual later-date fill was saved. Do not record it again.'}});
   }
   if(operation==='record-temporary-qqq-fill'){
    if(req.method!=='POST')return res.status(405).json({error:'A confirmed actual QQQ fill is required.'});
    const ticket=body.ticket,existing=(account.r6TemporaryQqq?.fills||[]).find(fill=>fill.id===ticket?.id);
    if(existing){
     const same=['id','planId','symbol','side','shares','price','fee','executedAt'].every(key=>existing[key]===ticket?.[key])&&
      (ticket.exitTrigger===undefined||existing.exitTrigger===ticket.exitTrigger)&&(ticket.nextReviewOpeningDate===undefined||existing.nextReviewOpeningDate===ticket.nextReviewOpeningDate);
     if(!same)return res.status(422).json({error:'That QQQ fill reference is already saved with different details. Check the saved receipt before retrying.'});
     return res.status(200).json({savedTemporaryQqqFill:existing,temporaryQqqPosition:r6TemporaryQqqPosition(account.r6TemporaryQqq),revision:account.revision,duplicate:true});
    }
    phase('current-portfolio');
    account=await withCoreCashFreshness({account,key,readPortfolio});
    phase('opening-review');
    const prepared=await prepareC1AccountExecution({account,book,now,collectOpening,includePurchaseDiagnostics:false});
    const currentReview=prepared.r6TemporaryQqqReview;
    if(!currentReview)throw new Error('The temporary QQQ review is unavailable. Confirm the saved R6 account and weekly review before recording a QQQ fill.');
    if(ticket?.side==='buy'){
     if(currentReview.status!=='actionable'||ticket.planId!==currentReview.planId)throw new Error(currentReview.reason||'A current verified QQQ entry review is required.');
     const cash=c1AccountCashAvailability({account:prepared.account,strategyCash:prepared.decision.strategyCash,now});
     const cost=Number(ticket.shares)*Number(ticket.price)+Number(ticket.fee);
     if(cash.brokerageCashCurrent!==true||!Number.isFinite(cash.executableCash)||!Number.isFinite(cost)||cost>cash.executableCash+1e-7||cost>currentReview.maxSpend+1e-7)
      throw new Error('The actual QQQ fill exceeds current verified buying power or the displayed spend cap. No fill was saved.');
    }
    const next=recordR6TemporaryQqqFill({account:prepared.account,ticket,review:currentReview,expectedRevision:body.expectedRevision,now});
    if(next===prepared.account)return res.status(200).json({savedTemporaryQqqFill:(next.r6TemporaryQqq.fills||[]).find(fill=>fill.id===ticket.id),
     temporaryQqqPosition:r6TemporaryQqqPosition(next.r6TemporaryQqq),revision:next.revision,duplicate:true});
    // The separate QQQ lot is preserved only in its own immutable fill ledger.
    // It never becomes an ordinary stock sleeve, a broker instruction, or a
    // mutation of saved R6 stock transactions or holdings.
    const view=completedAnalysisView({account:next,book,now});
    phase('account-save');
    account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:next,operation,book,now});
    const savedFill=(account.r6TemporaryQqq?.fills||[]).find(fill=>fill.id===ticket.id);
    if(!savedFill)throw new Error('The QQQ fill write did not return its exact saved receipt.');
    return res.status(200).json({...view,savedTemporaryQqqFill:savedFill,temporaryQqqPosition:r6TemporaryQqqPosition(account.r6TemporaryQqq)});
   }
   if(['prepare-execution','record-intraday','review-missed-buy-second-chance'].includes(operation)){
    if(operation==='record-intraday')assertC1SaleAttributionHold({account:saved.record,ticket:body.ticket,now});
    phase('current-portfolio');
    account=await withCoreCashFreshness({account,key,readPortfolio});
    phase('holding-coverage');
    const receiptRequested=operation==='record-intraday'&&body.preferSaleReceipt===true&&body.ticket?.side==='sell'&&body.ticket.saleSelection?.kind==='planned';
    const direct=operation==='record-intraday'&&body.preferTradeReceipt===true&&Boolean(currentC1WeeklyContext());
    const activity=account.intradayActivity;
    const savedPlan=receiptRequested&&activity?.date===activity?.plan?.date&&savedWeeklySalePlan(activity?.plan,body.ticket,now);
    // A legacy client can omit receipt flags. Its duplicate check must be identical.
    if(direct||savedPlan||(operation==='record-intraday'&&account.weeklyPolicy)){
     const ticket=body.ticket,tickets=account.intradayActivity?.tickets||[];
     if(ticket&&!tickets.some(row=>row.id===ticket.id)&&tickets.some(row=>row.side===ticket.side&&row.symbol===ticket.symbol&&
       row.shares===ticket.shares&&row.price===ticket.price&&row.fee===ticket.fee&&Date.parse(row.executedAt)===Date.parse(ticket.executedAt)))
      return res.status(422).json({error:'A matching trade is already in Saved completed trades. Check its receipt before recording another fill.'});
    }
    if(!savedPlan&&(!receiptRequested||sourceSessionDate!==(account.records.at(-1)?.date||account.adoption.sourceSessionDate)))
     account=await verifyAccountHoldingPrices({account,book,now,collectHoldings:checkedHoldings,joinedOpening:direct||deferHistory});
    const first=direct&&receiptRequested&&!savedPlan&&firstWeeklySale({account,book,now,ticket:body.ticket});
    const recorded=first||direct&&!savedPlan&&completedSaleSource({account,book,now,ticket:body.ticket});
    if(savedPlan||recorded){
     const ticket=body.ticket;
     if(recorded)account=recorded.account;
     phase('saved-sale-validation');
     const next=recordC1IntradayActivity({account,plan:savedPlan||recorded.plan,ticket,expectedRevision:body.expectedRevision,now});
     const view=completedAnalysisView({account:next,book,now});
     const savedTradeTicket=view.intradaySession?.tickets.find(row=>row.id===ticket.id);
     if(!savedTradeTicket)throw new Error('Saved trade receipt is unavailable');
     if(next!==account){
      phase('account-save');
      await saveC1AccountUpdate({store:checkedStore,path,saved,account:withoutCoreCashFreshness(next,saved.record),operation,book,now});
     }
     return res.status(200).json({...view,savedTradeTicket,...(savedPlan||first?{recordedFromSavedWeeklyPlan:true}:{})});
    }
    if(operation==='record-intraday'&&['owner-confirmed-completed-add','recorded-issued-buy'].includes(body.ticket?.recordingReason)){
     const record=body.ticket.recordingReason==='recorded-issued-buy'?recordC1IssuedBuy:recordC1CompletedAddRecovery;
     let validated;
     const next=record({account,book,ticket:body.ticket,expectedRevision:body.expectedRevision,now,onValidated:value=>{validated=value;}});
     const view=completedAnalysisView({account:next,book,now,analysis:validated});
     phase('account-save');
     account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:withoutCoreCashFreshness(next,saved.record),operation,book,now});
     return res.status(200).json({...view,savedTradeTicket:account.intradayActivity?.tickets.find(row=>row.id===body.ticket.id)});
    }
    // Resolution runs inside the provider call, but it is CPU work. Report
    // it separately without logging any symbols, private data or timestamps.
    phase('opening-history');
    let opening;
    const collectOnce=input=>(opening??=(async()=>{
     const at=Date.now();
     phase('current-market');
     try{
      if(typeof input.resolveSymbols!=='function')return await collectOpening(input);
      return await collectOpening({...input,resolveSymbols:market=>{
       phase('opening-symbols');
       try{return input.resolveSymbols(market);}finally{phase('current-market');}
      }});
     }finally{openingProviderMs+=Date.now()-at;phase('opening-analysis');}
    })());
    const args={account,book,now,deferTradeHistory:deferHistory||direct,collectOpening:collectOnce,...(operation==='record-intraday'?{recordTicket:body.ticket,expectedRevision:body.expectedRevision}:{includePurchaseDiagnostics:true,diagnosticCommit:commit}),...(operation==='review-missed-buy-second-chance'?{missedBuyConfirmation:body.confirmation}: {})};
    let prepared=await prepareC1AccountExecution(args);
    if(['prepare-execution','review-missed-buy-second-chance'].includes(operation)&&(account.cashAccountingCorrections?.length||account.weeklyPolicy)&&prepared.manualRecommendations.orders.some(order=>order.side==='buy'&&!order.condition)){
     // Provider work can outlast a Core save on another device. Recheck the
     // private portfolio before issuing a buy. A new edit only blocks buying;
     // reuse this request's verified opening inputs to retain protective exits.
     const latest=await withCoreCashFreshness({account,key,readPortfolio});
     if(c1AccountCashAvailability({account:latest,now:clock()}).brokerageCashStatus==='Core-activity-review'){
      prepared=await prepareC1AccountExecution({...args,account:{...latest,coreCashObservationRequired:true}});
     }
    }
    // Keep the second account-version check even when the review produces
    // no new offer to save. An edit during collection requires a fresh read.
    if(repeatReview&&(await checkedStore.read(path))?.etag!==saved.etag)
     return res.status(409).json({error:'The saved account changed during opening verification. Reload the current account.'});
    prepared.decision=withCoreCashDecision(prepared.decision,prepared.account,now);
    if(['prepare-execution','review-missed-buy-second-chance'].includes(operation)){
     const retained=prepared.manualRecommendations?.date>='2026-11-16'&&prepared.manualRecommendations.status==='ready'&&prepared.manualRecommendations.orders.some(order=>order.side==='buy'&&!order.condition)?retainC1IssuedEntries({account:prepared.account,view:prepared}):prepared.account;
     // A checked offer can add recording evidence, never carry rows,
     // inferred fills, revised cash or a new financial revision.
     const buys=retained===prepared.account?saved.record:{...saved.record,issuedC1Entries:retained.issuedC1Entries};
     const offers=deferHistory?retainWeeklySale(buys,prepared):buys;
     if(offers!==saved.record){
      phase('account-save');
      await saveC1AccountUpdate({store:checkedStore,path,saved,account:withoutCoreCashFreshness(offers,saved.record),operation:'retain-issued-entries',book,now});
     }
     if(retained.issuedC1Entries?.length)prepared.intradaySession=c1SessionWithIssuedTrades(prepared.intradaySession||c1RetainedEntrySession({account:retained,now}),retained);
    }
    if(operation==='record-intraday'&&prepared.account.issuedC1Entries?.length)prepared.intradaySession=c1SessionWithIssuedTrades(prepared.intradaySession,prepared.account);
    if(operation==='record-intraday'){phase('account-save');await saveC1AccountUpdate({store:checkedStore,path,saved,account:withoutCoreCashFreshness(prepared.account,saved.record),operation,book,now});}
    const {account:preparedAccount,...rawView}=prepared;
    let view=rawView;
    const attributionReview=view.intradaySession?reviewC1SaleAttribution({account:operation==='prepare-execution'?saved.record:withoutCoreCashFreshness(preparedAccount),now}):null;
    if(attributionReview)view.intradaySession.saleAttributionReview=attributionReview;
    if(preparedAccount.issuedC1Entries?.length)view.retainedTradeSessions=c1RetainedTradeSessions({account:preparedAccount,now});
    view=applyC1SaleAttributionHold({view,account:saved.record,now});
    // On a partial anchor scan, leave the client on its original bounded
    // continuation path. An incomplete scan can never supply an order.
    if(joined&&operation==='prepare-execution'&&!(repeatReview&&view.decision?.openingScanStatus==='incomplete'))
     view={...view,sharedTabOpening:true};
    observeResponse=['prepare-execution','review-missed-buy-second-chance'].includes(operation);
    return res.status(200).json({...view,holdingReviewError,...(approvedAccountRepairReceipt?{approvedAccountRepairReceipt:{...approvedAccountRepairReceipt,revision:view.decision.revision}}:{})});
   }
   if(operation==='review-mrna-adoption'||operation==='confirm-mrna-adoption'){
    if(operation==='confirm-mrna-adoption'&&body.confirmed===true&&account.adoption.nonCashHoldings?.some(e=>e.id===body.reviewId))return res.status(200).json(completedAnalysisView({account,book,now}));
    const input=c1AccountBook(book,account.holdingCoverages||account.holdingCoverage);
    const completed=deriveC1CompletedAccount({account,book:input,now});
    const before=evaluateC1Account({account:completed,book:input,now});
    const review=reviewC1NonCashAdoption({account:completed,decision:before,book:input,portfolioRecord:await c1AccountDependency(()=>readPortfolio(key),'portfolio'),accountEtag:saved.etag,accountIdentity:createHash('sha256').update(path).digest('hex'),
      completedActivity:account.intradayActivity&&!completed.intradayActivity?account.intradayActivity:null,
      finalizedSessions:completed.records.slice(account.records.length).map(r=>r.date),expectedRevision:body.expectedRevision,now});
    if(operation==='review-mrna-adoption')return res.status(200).json({adoptionReview:review});
    const next=appendC1NonCashAdoption({account:completed,review,reviewId:body.reviewId,confirmed:body.confirmed===true,now});
    const after=evaluateC1Account({account:next,book:input,now}),held=after.positions.find(p=>p.symbol==='MRNA');
    if(!held||held.shares!==Number(review.original.shares)||Math.abs(held.avgCost-Number(review.original.avgCost))>1e-7||!Number.isFinite(held.totalCost)||Math.abs(held.totalCost-Number(review.original.shares)*Number(review.original.avgCost))>1e-6||held.openedAt!==String(review.original.openedAt).slice(0,10)||after.actualCash!==before.actualCash||JSON.stringify(next.brokerageCash)!==JSON.stringify(account.brokerageCash))throw new Error('Non-cash adoption failed ownership, basis, date or cash conservation');
    phase('account-save');
    account=await saveC1AccountUpdate({store:checkedStore,path,saved,account:next,operation,book:input,now});
    return res.status(200).json(completedAnalysisView({account,book:input,now}));
   }
   switch(operation){
    case 'adopt':{
     if(saved)return res.status(409).json({error:'The existing C1 account cannot be reset.'});
     const baseline=book.model.sessions.at(-1);
     let holdingCoverage;
     if(missingC1HoldingPrices(body.portfolio,baseline).length){
      holdingCoverage=await checkedHoldings({portfolio:body.portfolio,baseline,now});
      const unavailable=holdingCoverage.rows.filter(r=>r.status!=='verified').map(r=>r.symbol);
      if(unavailable.length)return res.status(503).json({holdingCoverage,executable:false,code:'HOLDING_VERIFICATION_UNAVAILABLE',retryable:true,requestId,error:'Dated adjusted holding prices or classifications unavailable: '+unavailable.join(', ')});
     }
     account=adoptC1Account({portfolio:body.portfolio,capitalRecord:body.capitalRecord,book,holdingCoverage,now,prospectiveLegacyAdoptionConfirmed:body.prospectiveLegacyAdoptionConfirmed===true});
     ({account,holdingReviewError}=await reviewAccountHoldings({account,book,now,collectRanks}));
     break;
    }
    case 'refresh-account-inputs':
     inputReview=await refreshAccountInputs({account,book,now,collectHoldings:checkedHoldings,collectRanks});
     ({account,holdingReviewError}=inputReview);
     break;
    case 'record-position-context':account=importC1PositionContext({account,context:body.context,expectedRevision:body.expectedRevision,book,now});break;
    case 'correct-opening-date':account=correctC1AccountOpenedAt({account,symbol:body.symbol,openedAt:body.openedAt,expectedRevision:body.expectedRevision,book,now});break;
    case 'correct-intraday-details':account=correctC1IntradayTradeDetails({account,ticketId:body.ticketId,price:body.price,fee:body.fee,executedAt:body.executedAt,expectedRevision:body.expectedRevision,now});break;
    case 'correct-intraday-time':account=correctC1IntradayTradeTime({account,ticketId:body.ticketId,executedAt:body.executedAt,expectedRevision:body.expectedRevision,now});break;
    case 'update-brokerage-cash':
     // This observation is execution metadata. Do not advance the account,
     // refresh position context, or reconcile the C1 strategy ledger here.
     account=updateC1BrokerageCash({account,brokerageCash:body.brokerageCash,expectedRevision:body.expectedRevision,now});break;
    case 'reconcile-cash':
     account=deriveC1CompletedAccount({account,book,now});
     account=reconcileC1BrokerCash({account,brokerCash:body.brokerCash,expectedRevision:body.expectedRevision,book,now});break;
    case 'record-session':{
     if(['entryRecheck','executionEvidence','recordingEvidence','entryPlanEvidence'].some(field=>body.record?.[field]))throw new Error('Execution evidence is generated by the server only');
     if(account.intradayActivity?.date===body.record?.date)throw new Error('Trades for this session are already saved intraday. Reload to reconcile them; do not replace them with another session record.');
     if(account.revision!==body.expectedRevision)throw new Error('Account changed; refresh before recording activity');
     const prior=deriveC1CompletedAccount({account,book,now,beforeDate:body.record?.date});
     account=appendC1AccountSession({account:prior,record:body.record,book,expectedRevision:body.expectedRevision,now});
     ({account,holdingReviewError}=await reviewAccountHoldings({account,book,now,collectRanks}));
     break;
    }
    default:return res.status(400).json({error:'Valid account operation required.'});
   }
   phase('account-save');
   account=await saveC1AccountUpdate({store:checkedStore,path,saved,account,operation,context:body.context,book,now});
   phase('saved-account-analysis');
   // Rank enrichment or a competing writer changes the account identity.
   const analysis=inputReview?.reviewedAccount===account?inputReview.analysis:undefined;
   return res.status(200).json(completedAnalysisView({account,book,now,holdingReviewError,analysis}));
   });
  }catch(error){
   if(marketSessions&&error.unavailableHoldings?.length){
    let review;
    try{review=c1PartialMarketReview(marketSessions.at(-1),marketSessions,clock());}catch{}
    if(review)return partialResponse(review);
   }
   const {status,...failure}=c1AccountApiFailure(error,{operation:stage==='approved-account-repair'?'approved-account-repair':operation,stage});
   // Bounded structured fields only: no key, request body, holdings, prices,
   // account path, raw provider error or stack enters an operational log.
   console.warn('C1_ACCOUNT_API_FAILURE',JSON.stringify({requestId,code:failure.code,status,stage,
    ...(['review-broker-cash-history','confirm-broker-cash-history'].includes(operation)?{operation}:{}),
    ...(failure.diagnostic?{reasonId:failure.diagnostic.reasonId,fingerprint:failure.diagnostic.fingerprint}:{}),
    method:req.method,sourceSessionDate:/^\d{4}-\d{2}-\d{2}$/.test(sourceSessionDate||'')?sourceSessionDate:null,
    commit:/^[a-f0-9]{7,40}$/.test(commit)?commit:'local'}));
   return res.status(status).json({...failure,requestId,executable:false});
  }
 };
}
export default createC1AccountHandler();
