import {createC1EntryQualificationMemo} from './c1EntryQualificationMemo';
import {isC1PublicHistoryBook} from './c1R6PublicHistory';
// One authenticated request owns every weekly seal, private phase capability
// and consumer. No module-global account/date cache or serialized capability.
import {createOpeningReplacementReview} from './c1OpeningReplacement';
import {createR6Q5Review} from './c1R6Q5Review';
import {createR6TrendReview} from './c1R6TrendReview';
import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {installC1WeeklyContextReader,registerC1WeeklyContext} from './c1WeeklyDispatch';
import {C1_R6_ENGINE,c1R6ExtraClose,c1R6Activation,c1R6ScheduledF,c1R6SourceIndex,C1_R6_REFERENCE_COST} from './c1WeeklyPolicy';
import {c1AccountCashAvailability} from './c1BrokerageCash';
import {nextC1PolicySession,reconcileC1AccountInvestmentPeriods} from './c1AccountStockCooldown';
import {marketExecutionState,easternMarketClock,latestCompletedMarketSessionDay,previousMarketSessionDay} from './marketSession';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {verifyC1WeeklySupplement,c1WeeklyNativeQuoteValid,c1WeeklyPublicSourceFrame} from './c1WeeklySource';
import {relativeFacts,sourceSignal,canonicalObservation} from './c1WeeklyRelativeFacts';
import {verifyC1R6FirstSource,c1R6FirstSourceAdmission,c1R6FirstSourceWindow,C1_R6_FIRST_SOURCE_DATE,C1_R6_FIRST_OPENING_DATE} from './c1R6FirstSource';
import {reviewF} from './c1WeeklyOriginalA';
import {reviewRankSixF} from './c1WeeklyRankSix';
import {referenceVector} from './c1WeeklyReferenceMath';
import {c1WeeklyScaleSignal} from './c1WeeklyNativeCoordinates';
import {c1ProjectionFills} from './c1AccountExecution';
import {c1CashAccountingForAccount} from './c1BrokerCashJournal';
import {c1CashAccountingDatedEconomicPrefix,reconcileC1FinancialCurrentBooks,reconcileC1FinancialIntraday} from './c1CashAccounting';
import {verifiedC1OpeningPriceBasis} from './c1OpeningPriceBasis';
import {researchFullWeeklyBindInputs,researchFullWeeklyBeginCompletedClose,researchFullWeeklyClose,researchFullWeeklyEndCompletedClose,researchFullWeeklyGetFSeal,researchFullWeeklyReviewPermission,researchFullWeeklySealProjection,researchFullWeeklyEvidence,hydrateC1WeeklySeals,bindC1WeeklyVerifiedOpening} from './c1R6NativeSimulator';
import {researchBindWeeklyPhaseScales} from './c1R6ActualFillReplay';
import {simulatePointInTimePortfolio as r0_simulatePointInTimePortfolio} from './c1R6AccountSimulator';
import {c1ReplayRecordingEvidence as r1_c1ReplayRecordingEvidence,c1CompletionPolicy as r1_c1CompletionPolicy,c1CompletionRules as r1_c1CompletionRules,c1AccountBooks as r1_c1AccountBooks,reconcileC1ActualAccountFills as r1_reconcileC1ActualAccountFills,continueC1ActualAccount as r1_continueC1ActualAccount} from './c1R6AccountLedger';
import {c1ModelEventPhase as r2_c1ModelEventPhase,initializeC1EventAccount as r2_initializeC1EventAccount,planC1PaperEvents as r2_planC1PaperEvents} from './c1R6PaperEvents';
import {markC1InitialSwingStopPurchase as r3_markC1InitialSwingStopPurchase,markC1AdditionalCapacityPurchase as r3_markC1AdditionalCapacityPurchase,markC1BrokerageFundedPurchase as r3_markC1BrokerageFundedPurchase,markC1ReconciledRankSale as r3_markC1ReconciledRankSale,markC1ReconciledProjectionFill as r3_markC1ReconciledProjectionFill,markC1ReconciledAccountFill as r3_markC1ReconciledAccountFill,createC1ActualFillReplay as r3_createC1ActualFillReplay} from './c1R6ActualFillReplay';
import {projectC1AccountSession as r4_projectC1AccountSession,projectC1LegacyRecordedAccountSession as r4_projectC1LegacyRecordedAccountSession,c1AccountProjectionOpeningSymbols as r4_c1AccountProjectionOpeningSymbols} from './c1R6AccountProjection';
import {buildC1AccountPurchaseBlocks as r5_buildC1AccountPurchaseBlocks} from './c1R6AccountPurchaseEligibility';
import {c1AdditionalSwingCapacity as r6_c1AdditionalSwingCapacity,isC1AdditionalCapacityOrder as r6_isC1AdditionalCapacityOrder,isC1CurrentAdditionalCapacityOrder as r6_isC1CurrentAdditionalCapacityOrder,c1CapacityOrderPriority as r6_c1CapacityOrderPriority} from './c1R6AdditionalSwingCapacity';
import {c1StockIssuer as r7_c1StockIssuer,v11ProductionRankScore as r7_v11ProductionRankScore,v11SourceSignalEligible as r7_v11SourceSignalEligible,buildC1StockScreenSnapshot as r7_buildC1StockScreenSnapshot,c1CurrentWatchEntryChecks as r7_c1CurrentWatchEntryChecks,c1CurrentWatchExecutionChecks as r7_c1CurrentWatchExecutionChecks,c1DatedWatchChecks as r7_c1DatedWatchChecks,classifyC1StockScreen as r7_classifyC1StockScreen} from './c1R6StockClassification';
import {buildC1StockMomentumReviews as r8_buildC1StockMomentumReviews,withC1StockMomentumDecision as r8_withC1StockMomentumDecision,applyC1StockMomentumOrders as r8_applyC1StockMomentumOrders} from './c1R6StockMomentumExit';

const requestScope=new AsyncLocalStorage(),readScope=()=>requestScope.getStore();
installC1WeeklyContextReader(readScope);
const copy=value=>JSON.parse(JSON.stringify(value)),hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const IDS=['base','cooldown15','sector40'];

// A flat target under a verified account-wide loss cooldown cannot buy.
// Replay its original verified opening only; never revise an issued seal.
export function c1CanReplayBlockedTargetOpening({account,books,reconciled,symbol,date,now,seal,prior,original,price}={}){
 if(!seal?.review?.targetSymbols?.includes(symbol)||prior?.openingDate!==date||
    !IDS.every(id=>books?.[id]?.positions&&typeof books[id].positions==='object'&&!Array.isArray(books[id].positions))||
    IDS.some(id=>Object.hasOwn(books[id].positions,symbol))||
    original?.symbol!==symbol||original.open!==price||
    !c1WeeklyNativeQuoteValid(original,date)||original.nativeUnitsQualified!==true)return false;
 try{
  // Use the same ledger result as ownership. Only that ledger deduplicates
  // fills and determines which conditional orders remain outstanding.
  const activity=account.intradayActivity;
  if(activity?.date===date){
   if(reconciled?.date!==date||reconciled.books!==books||!Array.isArray(reconciled.outstanding)||
      reconciled.outstanding.some(order=>order.symbol===symbol))return false;
   for(const plan of [activity.entryPlanEvidence,activity.plan?.providerVerified===true?activity.plan:null]){
    if(plan&&plan.orders.some(order=>order.symbol===symbol&&order.side==='buy'))return false;
   }
  }
  for(const entry of account.issuedC1Entries||[]){
   if(entry.date===date&&(!Array.isArray(entry.capacities)||!entry.capacities.length||
      entry.capacities.some(row=>!row.order?.symbol||row.order.side!=='buy'||row.order.symbol===symbol)))return false;
  }
  const facts=reconcileC1AccountInvestmentPeriods(account,{date,now,cashAccounting:c1CashAccountingForAccount(account)});
  return facts.complete===true&&!facts.openInvestments.some(row=>row.symbol===symbol)&&
   facts.stockCooldowns.some(row=>row.symbol===symbol&&row.active===true&&row.loss===true&&row.triggerDate<=date);
 }catch{return false;}
}

export function selectC1WeeklyAccountPolicy({account,now=new Date()}={}){
 if(!account||now.toISOString()<'2026-11-30')return account;
 if(account.weeklyPolicy){validateActivation(account.weeklyPolicy,now);return account;}
 const clock=easternMarketClock(now),completed=latestCompletedMarketSessionDay(now);
 const opening=clock?.isSessionDay&&clock.key>completed?clock.key:nextC1PolicySession(completed);
 return {...account,weeklyPolicy:{...c1R6Activation(opening),selectedAt:now.toISOString()},
  weeklyState:{contract:'c1-r6-durable-account-state-v1',FSeals:[],DSeals:[],sourceBindings:[],ledgerBindings:[],openingBindings:[]}};
}
function validateActivation(value,now){
 const {selectedAt,...activation}=value||{},expected=c1R6Activation(activation.effectiveOpeningDate),at=new Date(selectedAt),clock=easternMarketClock(at);
 if(activation.contract!==C1_R6_ENGINE||JSON.stringify(activation)!==JSON.stringify(expected)||!Number.isFinite(at.getTime())||at>now||selectedAt<'2026-11-30'||activation.effectiveOpeningDate<clock?.key)
  throw new Error('Exact prospective rank-six activation, phase and reference costs required');
}

// Revision numbers and later D activity are deliberately excluded. This binds
// the actual financial facts through F, including original cash-journal proof.
export function c1WeeklyLedgerIdentity(account,date,book){
 const journal=c1CashAccountingForAccount(account),cashPrefix=journal?c1CashAccountingDatedEconomicPrefix(journal,date):{events:[],trades:[]};
 const records=(account.records||[]).filter(row=>row.date<=date),activity=account.intradayActivity?.date<=date?account.intradayActivity:null;
 const economic=records.map(row=>({date:row.date,fills:row.fills,executionEvidence:row.fills?.length?row.executionEvidence||null:null,
  recordingEvidence:row.fills?.length?row.recordingEvidence||null:null,entryPlanEvidence:row.fills?.length?row.entryPlanEvidence||null:null}));
 if(activity&&!records.some(row=>row.date===activity.date))economic.push({date:activity.date,fills:activity.fills,executionEvidence:activity.fills?.length?activity.plan:null,
  recordingEvidence:activity.fills?.length?activity.recordingEvidence||null:null,entryPlanEvidence:activity.fills?.length?activity.entryPlanEvidence||null:null});
 return hash({adoption:account.adoption,actualActivity:economic.filter(row=>row.fills?.length),
  completedCalendar:book.model.sessions.filter(row=>row.date>=account.adoption.sourceSessionDate&&row.date<=date).map(row=>row.date),
  sources:book.captures.filter(row=>row.sessionDate>=account.adoption.sourceSessionDate&&row.sessionDate<=date).map(row=>[row.sessionDate,row.hash]),
  cashReconciliations:(account.cashReconciliations||[]).filter(row=>row.effectiveSessionDate<=date),cashJournalEconomicPrefix:cashPrefix});
}

// Identity is granted only to deep-frozen, digest-checked market inputs.
// Never retain private admission, bindings, held sets, seals or orders here.
const publicViews=new WeakMap();
function freezeView(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const field of Object.values(value))freezeView(field);
  Object.freeze(value);
 }
 return value;
}
function sourceViews(book,firstSelectionSource,firstAdmission){
 const features=new Map(),native=[],frames=new Map(),bindings=[];
 const reusable=isC1PublicHistoryBook(book);
 let prepared=publicViews.get(book);
 if(reusable&&!prepared)publicViews.set(book,prepared=new WeakMap());
 const sources=(book.weeklySourceCertificates||[]).filter(certificate=>firstAdmission?.basis!=='OWNER_APPROVED_FIRST_SOURCE'||certificate.sourceDate!==firstAdmission.sourceDate).map(certificate=>({certificate}));
 if(firstAdmission?.basis==='OWNER_APPROVED_FIRST_SOURCE'&&firstSelectionSource)sources.push({certificate:firstSelectionSource.certificate,first:firstSelectionSource});
 for(const {certificate,first}of sources){
  // A separately stored first source has its own identity and validation.
  const prior=!first&&prepared?.get(certificate);
  const {frame,feature,nf,capture,certificateSHA256}=prior||buildSourceView(book,certificate,first);
  if(!first&&prepared&&!prior)prepared.set(certificate,freezeView({frame,feature,nf,capture,certificateSHA256}));
  features.set(frame.date,feature);frames.set(frame.date,frame);native.push(nf);bindings.push({sourceDate:frame.date,certificateSHA256,originalCaptureSHA256:capture.hash,
   ...(first?{firstSelectionSourceSHA256:first.recordHash,ownSelectionCaptureSHA256:certificate.originalCaptureSHA256,availableAt:first.availableAt,basis:'OWNER_APPROVED_FIRST_SOURCE'}:firstAdmission?.sourceDate===frame.date?{availableAt:certificate.createdAt,basis:'ORIGINAL_CAPTURE',initialDateException:true}:{})});
 }
 return {features,native,frames,bindings};
}

function buildSourceView(book,certificate,first){
  const s=verifyC1WeeklySupplement(certificate.supplement),original=first?.input.session||book.model.sessions.find(row=>row.date===s.sourceDate),capture=book.captures.find(row=>row.sessionDate===s.sourceDate);
  const {certificateSHA256,...body}=certificate;
  if(hash(body)!==certificateSHA256||!certificate.nativeAcquisitionComplete||!s.nativeScan.complete||!original||!first&&capture?.hash!==certificate.originalCaptureSHA256)throw new Error('Complete immutable weekly source certificate required');
  const frame=c1WeeklyPublicSourceFrame(copy(original),s.publicH60Witnesses),intended=s.intendedMembers.map(row=>row.symbol),known=new Set(frame.universeSymbols);
  // Retain all intended peers. A missing current constituent is quarantined,
  // not silently treated as an economic departure for an existing holding.
  frame.universeSymbols=intended;
  frame.universeEvidence={...frame.universeEvidence,totalUniverse:intended.length,complete:true,
   exclusions:[...(frame.universeEvidence?.exclusions||[]),...intended.filter(symbol=>!known.has(symbol)).map(symbol=>({symbol,reason:'current-source-quarantined-unavailable'}))]};
  const p=new Set(frame.positionSignals.map(row=>row.symbol));
  const feature={date:frame.date,decisionAt:frame.decisionAt,intendedSymbols:intended,
   sourceDomainSHA256:hash({date:frame.date,intended,evaluated:frame.positionSignals.map(row=>({symbol:row.symbol,sector:String(row.sector||row.primaryTheme||'Other')})),exclusions:frame.universeEvidence.exclusions}),
   parentCohortSHA256:certificateSHA256,originalCohortSHA256:capture.hash,formationFeatureInput:{contract:s.formation.contract,inputSHA256:s.formation.inputSHA256,calendarSHA256:s.formation.calendarSHA256},
   rows:intended.map(symbol=>{const signal=sourceSignal(frame,symbol),h=relativeFacts({frame,symbol,horizon:60});return {symbol,sourceEvaluated:p.has(symbol),sourceSignalField:signal?.field||null,H60Allowed:h.allowed===true,
    originalMomentum:canonicalObservation(signal?.row?.researchFactors,'momentumPercentile'),formation:s.formation.facts[symbol]};})};
  feature.publicFormationPeers=feature.rows.filter(row=>row.H60Allowed&&row.formation?.available).map(row=>row.symbol).sort();
  const quotes=new Map(s.nativeQuotes.map(row=>[row.symbol,row])),prices=frame.prices.map(row=>['SPY','QQQ'].includes(row.symbol)?{...row,benchmarkTotalReturn:true}:
   c1WeeklyNativeQuoteValid(quotes.get(row.symbol),frame.date)?{...quotes.get(row.symbol),adjusted:true}:{...row,nativeUnitsQualified:false,nativeQualified:false,tradeObserved:false});
  const tr=new Map(frame.prices.map(row=>[row.symbol,row])),convert=row=>{const q=quotes.get(row.symbol),t=tr.get(row.symbol);return q?.nativeUnitsQualified&&t?c1WeeklyScaleSignal(row,q.close/t.close):row;};
  const nf={...frame,prices,signals:frame.signals.map(convert),positionSignals:frame.positionSignals.map(convert)};
  return {frame,feature,nf,capture,certificateSHA256};
}

export function createC1WeeklyContext({account,book,firstSelectionSource,now=new Date(),clock=()=>new Date(),allowFirstInitialization=true}={}){
 if(account?.weeklyPolicy?.contract!==C1_R6_ENGINE)throw new Error('Prospective weekly account selection required');
 validateActivation(account.weeklyPolicy,now);
 // Admission already verifies both proofs. Keep the source check on the
 // path where admission is deliberately disabled (financial actions).
 if(firstSelectionSource&&!account.firstR6SourceAdmission&&!allowFirstInitialization)verifyC1R6FirstSource(firstSelectionSource,book);
 const firstAdmission=account.firstR6SourceAdmission||allowFirstInitialization?c1R6FirstSourceAdmission(account,firstSelectionSource,book,now):null;
 const views=sourceViews(book,firstSelectionSource,firstAdmission),state=account.weeklyState||{},activation=account.weeklyPolicy;
 const trend=createR6TrendReview(book.model.sessions);
 const context=registerC1WeeklyContext({account,book,now,activation,trend,completedSourceDate:book.model.sessions.at(-1).date,consumers:{},
  invalidatedFSources:new Set(),unavailableFSources:new Set(),
  admittedOpenings:new Set((state.openingBindings||[]).map(row=>row.openingDate)),pendingOpeningBindings:[],
  firstSelectionSource,firstAdmission,initialSourceDate:C1_R6_FIRST_SOURCE_DATE,initialOpeningDate:C1_R6_FIRST_OPENING_DATE,firstSourceExpired:Boolean(!account.firstR6SourceAdmission&&easternMarketClock(now)?.key===C1_R6_FIRST_OPENING_DATE&&!c1R6FirstSourceWindow(now)),
  firstInstructionWindowOpen:()=>c1R6FirstSourceWindow(clock(),true),
  isScheduled:date=>c1R6ScheduledF(date)||date===C1_R6_FIRST_SOURCE_DATE&&Boolean(firstAdmission),sourceIndex:c1R6SourceIndex,sourceViews:views,capturedLedgerBindings:[...(state.ledgerBindings||[])],openingBindings:[...(state.openingBindings||[])],
  pendingReview:(date,held)=>({scheduled:true,sourceDate:date,reviewComplete:false,status:'PENDING',targetSymbols:[],targetRows:[],heldSymbols:held,
   unknownEvidence:[{symbol:null,reason:'weekly-source-acquisition-pending'}]}),
  sourceHashesAt:date=>hash({sources:book.captures.filter(row=>row.sessionDate<=date).map(row=>[row.sessionDate,row.hash]),certificate:views.bindings.find(row=>row.sourceDate===date)}),
  openingPriceIdentity:frame=>{const seal=researchFullWeeklyGetFSeal(previousMarketSessionDay(frame.date)),required=new Set([...(seal?.heldSymbols||[]),...(seal?.review.targetSymbols||[])]);return JSON.stringify(frame.prices.filter(row=>required.has(row.symbol)).map(row=>[row.symbol,row.open]).sort(([a],[b])=>a<b?-1:a>b?1:0));},
  verifyOpeningFrame:frame=>{if(!context.verifiedOpeningFrames?.has(frame))throw new Error('Private verified opening source required');},
  verifyStoredState:value=>{
   if(value.contract!=='c1-r6-durable-account-state-v1'||value.stateSHA256&&hash(Object.fromEntries(Object.entries(value).filter(([k])=>k!=='stateSHA256')))!==value.stateSHA256)throw new Error('Weekly state identity changed');
   for(const seal of value.FSeals||[]){
    const feature=views.features.get(seal.sourceDate),frame=views.frames.get(seal.sourceDate),nf=views.native.find(row=>row.date===seal.sourceDate),binding=value.ledgerBindings?.find(row=>row.sourceDate===seal.sourceDate);
    const {fingerprint,...body}=seal;
    const emitted=[...new Set(seal.sleeves.flatMap(row=>row.owned.filter(p=>p.shares>0).map(p=>p.symbol)))].sort();
    if(hash(body)!==fingerprint||JSON.stringify(seal.heldSymbols)!==JSON.stringify(binding?.heldSymbols)||JSON.stringify(emitted)!==JSON.stringify(binding?.heldSymbols))throw new Error('Frozen F source or held proof changed');
    if(!feature){
     const original=(state.sourceBindings||[]).find(row=>row.sourceDate===seal.sourceDate),capture=book.captures.find(row=>row.sessionDate===seal.sourceDate),prefix=hash({sources:book.captures.filter(row=>row.sessionDate<=seal.sourceDate).map(row=>[row.sessionDate,row.hash]),certificate:original});
     if(!original||capture?.hash!==original.originalCaptureSHA256||prefix!==seal.originalFSourceHashesSHA256)throw new Error('The original F market capture or source proof changed');
     context.unavailableFSources.add(seal.sourceDate);context.invalidatedFSources.add(seal.sourceDate);continue;
    }
    if(seal.originalFSourceHashesSHA256!==context.sourceHashesAt(seal.sourceDate))throw new Error('Frozen F source or held proof changed');
    if(binding?.ledgerSHA256!==c1WeeklyLedgerIdentity(account,seal.sourceDate,book))context.invalidatedFSources.add(seal.sourceDate);
    const facts=context.nativeHooks.researchFeasibleOriginalFConsumers(),review=liveReview({...facts,frame,feature,heldSymbols:seal.heldSymbols,nativeFrame:nf,configs:C1_FROZEN_OPTIONS,nativeQuoteValid:c1WeeklyNativeQuoteValid});
    if(JSON.stringify(review.q5)!==JSON.stringify(seal.review.q5)||JSON.stringify(review.targetSymbols)!==JSON.stringify(seal.review.targetSymbols)||review.reviewComplete!==seal.review.reviewComplete||review.publicMOMPoolSHA256!==seal.review.publicMOMPoolSHA256)throw new Error('Stored F targets lost original source authority');
   }
   for(const d of value.DSeals||[]){const {fingerprint,...body}=d;if(hash(body)!==fingerprint||!value.FSeals.some(f=>f.fingerprint===d.FSealSHA256)||!value.openingBindings?.some(row=>row.openingDate===d.openingDate&&row.DSealSHA256===fingerprint))throw new Error('Frozen actual D source identity changed');}
  }});
 context.reserves=createR6Q5Review(context,r7_c1StockIssuer);
 Object.assign(context,createOpeningReplacementReview(context,researchFullWeeklyGetFSeal));
 // Each sleeve requests the same completed-close review. Reuse only the
 // exact frozen inputs and ordered holdings in this one private context.
 // Callers can amend an incomplete review, so never return the stored copy.
 const reviews=new Map();
 function rankedReview(input){
  let ranked;
  const result=reviewRankSixF({...input,observeRanks:rows=>{ranked=rows;}});
  // Missing held facts already pause the normal review. Never attach a
  // nomination or a requalification outcome to that incomplete close.
  if(input.frame.universeEvidence?.exclusions?.some(row=>row.reason==='current-source-quarantined-unavailable'&&input.heldSymbols.includes(row.symbol)))return result;
  return context.reserves.select(input,result,ranked);
 }
 function completedReview(input){
  const {frame,heldSymbols}=input;
  if(!Object.isFrozen(frame)||!Array.isArray(heldSymbols)||!heldSymbols.every(symbol=>typeof symbol==='string'))return rankedReview(input);
  const prior=reviews.get(frame);
  if(prior&&prior.capture===context.reserves.captureDate&&prior.feature===input.feature&&prior.nativeFrame===input.nativeFrame&&prior.configs===input.configs&&
     prior.nativeQuoteValid===input.nativeQuoteValid&&prior.entrySignalPool===input.entrySignalPool&&
     prior.entrySignalQualifies===input.entrySignalQualifies&&prior.observedDollarVolume===input.observedDollarVolume&&
     prior.sectorOf===input.sectorOf&&prior.heldSymbols.length===heldSymbols.length&&prior.heldSymbols.every((s,i)=>heldSymbols[i]===s))
   return copy(prior.result);
  const result=rankedReview(input);
  reviews.set(frame,{...input,capture:context.reserves.captureDate,heldSymbols:heldSymbols.slice(),result:copy(result)});
  return result;
 }
 function liveReview(input){const review=completedReview(input),missing=input.frame.universeEvidence.exclusions.filter(row=>row.reason==='current-source-quarantined-unavailable'&&input.heldSymbols.includes(row.symbol));
  if(!missing.length)return review;
  return {...review,status:'UNKNOWN',reviewComplete:false,targetRows:[],targetSymbols:[],unknownEvidence:[...review.unknownEvidence,...missing.map(row=>({symbol:row.symbol,reason:'held-current-source-quarantined-unavailable'}))]};}
 // Provider quote omissions are not index departures. This ephemeral view
 // restores only explicitly retained intended membership, never a price/signal
 // or a changed accepted capture. Missing owned marks still fail original checks.
 context.viewDataset=dataset=>({...dataset,sessions:dataset.sessions.map(session=>{
  const omitted=session.date>=activation.sourceDate?book.captures.find(c=>c.sessionDate===session.date)?.sourceReceipt?.excludedMissingCurrentPrice||[]:[];
  return omitted.length?{...session,universeSymbols:[...new Set([...session.universeSymbols,...omitted])]}:session;
 })});
 context.initialize=()=>{
  if(isC1PublicHistoryBook(book))context.entryQualificationMemo=createC1EntryQualificationMemo({readOnlyContext:true});
  context.consumers.c1RecentMomentumAccountSimulator={simulatePointInTimePortfolio:r0_simulatePointInTimePortfolio};
  context.consumers.c1AccountLedger={c1ReplayRecordingEvidence:r1_c1ReplayRecordingEvidence,c1CompletionPolicy:r1_c1CompletionPolicy,c1CompletionRules:r1_c1CompletionRules,c1AccountBooks:r1_c1AccountBooks,reconcileC1ActualAccountFills:r1_reconcileC1ActualAccountFills,continueC1ActualAccount:r1_continueC1ActualAccount};
  context.consumers.c1PaperEvents={c1ModelEventPhase:r2_c1ModelEventPhase,initializeC1EventAccount:r2_initializeC1EventAccount,planC1PaperEvents:r2_planC1PaperEvents};
  context.consumers.c1ActualFillReplay={markC1InitialSwingStopPurchase:r3_markC1InitialSwingStopPurchase,markC1AdditionalCapacityPurchase:r3_markC1AdditionalCapacityPurchase,markC1BrokerageFundedPurchase:r3_markC1BrokerageFundedPurchase,markC1ReconciledRankSale:r3_markC1ReconciledRankSale,markC1ReconciledProjectionFill:r3_markC1ReconciledProjectionFill,markC1ReconciledAccountFill:r3_markC1ReconciledAccountFill,createC1ActualFillReplay:r3_createC1ActualFillReplay};
  context.consumers.c1AccountProjection={projectC1AccountSession:r4_projectC1AccountSession,projectC1LegacyRecordedAccountSession:r4_projectC1LegacyRecordedAccountSession,c1AccountProjectionOpeningSymbols:r4_c1AccountProjectionOpeningSymbols};
  context.consumers.c1AccountPurchaseEligibility={buildC1AccountPurchaseBlocks:r5_buildC1AccountPurchaseBlocks};
  context.consumers.c1AdditionalSwingCapacity={c1AdditionalSwingCapacity:input=>r6_c1AdditionalSwingCapacity({...input,fullWeeklySignalSeal:researchFullWeeklyGetFSeal(input.baseline.date)}),isC1AdditionalCapacityOrder:r6_isC1AdditionalCapacityOrder,isC1CurrentAdditionalCapacityOrder:r6_isC1CurrentAdditionalCapacityOrder,c1CapacityOrderPriority:r6_c1CapacityOrderPriority};
  context.consumers.c1StockClassification={c1StockIssuer:r7_c1StockIssuer,v11ProductionRankScore:r7_v11ProductionRankScore,v11SourceSignalEligible:r7_v11SourceSignalEligible,buildC1StockScreenSnapshot:r7_buildC1StockScreenSnapshot,c1CurrentWatchEntryChecks:r7_c1CurrentWatchEntryChecks,c1CurrentWatchExecutionChecks:r7_c1CurrentWatchExecutionChecks,c1DatedWatchChecks:r7_c1DatedWatchChecks,classifyC1StockScreen:r7_classifyC1StockScreen};
  context.consumers.c1StockMomentumExit={buildC1StockMomentumReviews:r8_buildC1StockMomentumReviews,withC1StockMomentumDecision:r8_withC1StockMomentumDecision,applyC1StockMomentumOrders:r8_applyC1StockMomentumOrders};
  const all=book.model.sessions,calendar=all.map(row=>row.date),next=nextC1PolicySession(calendar.at(-1));calendar.push(next);
  const historyTR=all.map(row=>views.frames.get(row.date)||row);
  researchFullWeeklyBindInputs({historyTR,nativeHistory:views.native,calendar,sourceHashes:book.captures,features:views.features,reviewF,
   referenceVector,nativeQuoteValid:c1WeeklyNativeQuoteValid,configs:C1_FROZEN_OPTIONS,actions:all.flatMap(row=>row.corporateActions||[]),scaleSignal:c1WeeklyScaleSignal,
   feasibleReviewF:liveReview,rankRetentionReviewF:liveReview});
  researchBindWeeklyPhaseScales(Object.fromEntries(IDS.map(id=>[id,account.adoption.seeds[id].actualDollarsPerModelDollar])));
  hydrateC1WeeklySeals(state);
 };
 // Match the original account's completedTradeDates, even when the
 // prior activity form is deferred. Do not consult a transient carry row.
 function priorActivityPending(date){
  const durable=context.lastSavedAccount||account;
  const through=durable.records.at(-1)?.date||durable.adoption.sourceSessionDate;
  return book.model.sessions.some(s=>s.date>through&&s.date<=date&&s.date!==durable.intradayActivity?.date);
 }
 context.captureCompleted=(continued,input)=>{
  context.completedBooks=continued.books;
  if(context.captureSuppressed)return continued;
  const date=continued.sourceSessionDate;
  // Derivation rebinds context.account to analysis-only carry rows. Only the
  // original store-loaded account or a successful save can confirm this F.
  if(firstAdmission&&date===firstAdmission.sourceDate&&!context.firstFCompletionConfirmed())return continued;
  if(firstAdmission&&!state.FSeals?.length&&!c1R6FirstSourceWindow(clock()))return continued;
  if(date<activation.sourceDate||!context.isScheduled(date)||!views.features.has(date)||researchFullWeeklyGetFSeal(date))return continued;
  // Never originate a missed extra review on a later session. A prior seal
  // is immutable and remains available to the ordinary historical replay.
  if(c1R6ExtraClose(date)){
   if(context.completedSourceDate!==date||latestCompletedMarketSessionDay(now)!==date||latestCompletedMarketSessionDay(clock())!==date)return continued;
   // The prior-session form can remain outstanding even with a current
   // analysis and fresh cash. Match completedTradeDates on the stored
   // account before admitting a recovery close. Analysis-only carry
   // must never supply a missing session. Existing intraday saves count.
   if(priorActivityPending(date))return continued;
   // A new statement correction changes the dated ledger identity. Do not
   // freeze it while this account still fails the existing cash comparison.
   // Next-session confirmed fills affect the comparison only, never F holdings.
   if(input.cashAccounting){
    const activity=context.account.intradayActivity,options={completedContinued:continued,cashAccounting:input.cashAccounting,now};
    const current=activity&&activity.date>date?reconcileC1FinancialIntraday({...options,activity,effectiveOpeningBooks:continued.books,
     originalResult:r1_reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:now.toISOString()})}):reconcileC1FinancialCurrentBooks(options);
    const {brokerageCash}=c1AccountCashAvailability({account:context.account,strategyCash:current.actualCash,now});
    if(!Number.isFinite(current.actualCash)||!Number.isFinite(brokerageCash)||Math.abs(current.actualCash-brokerageCash)>5)return continued;
   }
  }
  const states=Object.fromEntries(IDS.map(id=>[id,{date,positions:new Map(continued.sleeves[id].openPositions.map(p=>[p.symbol,p]))}]));
  const sourceAccount={...context.account,records:input.records};
  context.reserves.begin(date,sourceAccount);
  researchFullWeeklyBeginCompletedClose({date,states});
  for(const id of IDS){const run=continued.sleeves[id];researchFullWeeklyClose({session:book.model.sessions.find(row=>row.date===date),positions:states[id].positions,
    pending:run.pendingDecisions,cash:run.actualCash,config:run.config,accountSeed:account.adoption.seeds[id],recentHoldingReviews:new Map()});}
  researchFullWeeklyEndCompletedClose(date);
  context.reserves.end(researchFullWeeklyGetFSeal(date));
  context.capturedLedgerBindings.push({sourceDate:date,ledgerSHA256:c1WeeklyLedgerIdentity(sourceAccount,date,book),cashJournalProofDigests:(sourceAccount.cashAccountingCorrections||[]).map(row=>row.payloadDigest),heldSymbols:[...new Set(IDS.flatMap(id=>Object.keys(continued.books[id].positions)))].sort()});
  return continued;
 };
 context.firstFCompletionConfirmed=()=>{
  const durable=context.lastSavedAccount||account;
  return durable.adoption.sourceSessionDate===C1_R6_FIRST_SOURCE_DATE||durable.records.some(row=>row.date===C1_R6_FIRST_SOURCE_DATE&&row.complete===true&&!['recorded-holdings-carry-forward','recorded-intraday-fills'].includes(row.basis));
 };
 context.permission=input=>{
  const permission=researchFullWeeklyReviewPermission(input);
  return context.reserves.permit(trend?trend.permit(permission):permission);
 };
 // A protective sale can be recorded before the first verified opening.
 // Construct the original risk reference from the completed books first.
 // Only the subsequent projection with confirmed fills may leave this request.
 context.prepareProjection=(input,projectOriginal)=>{
  const activity=context.account.intradayActivity,date=input.opening.date;
  if(projectOriginal&&activity?.date===date&&activity.fills.length&&context.openingReady(date)&&
     context.discretionAllowed(date)&&researchFullWeeklyGetFSeal(input.baseline.date)?.review.reviewComplete&&
     !researchFullWeeklyEvidence().DSeals.some(row=>row.openingDate===date)){
   const completed=input.financialContinued;
   if(!completed?.books||completed.sourceSessionDate!==input.baseline.date)throw new Error('Original completed books required for opening review');
   const financialCurrent=input.cashAccounting?reconcileC1FinancialCurrentBooks({completedContinued:completed,
    cashAccounting:input.cashAccounting,now:new Date(input.observedAt)}):null;
   const before=prepareWithActivity({...input,books:financialCurrent?.books||completed.books,financialCurrent,projectionFills:{}},null);
   context.captureProjection(projectOriginal(before),before);
  }
  return prepareWithActivity(input,activity);
 };
 const prepareWithActivity=(input,activity)=>{
  let firstOutstanding=null;
  if(activity?.date===input.opening.date&&activity.fills.length){
   const actual=r1_reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:input.observedAt});
   firstOutstanding=actual.outstanding.filter(row=>row.side==='sell'&&!row.condition);
   if(!input.projectionFills||!Object.values(input.projectionFills).some(rows=>rows.length))input={...input,
    books:input.financialCurrent?.books||actual.books,projectionFills:c1ProjectionFills(activity,input.adoption,input.financialCurrent?.fills||actual.fills,input.baseline)};
  }
  const phase=input.projectionFills&&Object.values(input.projectionFills).some(rows=>rows.length)&&firstOutstanding?.length===0?'R2':'R1';
  const p=context.permission({sourceDate:input.baseline.date,openingDate:input.opening.date,phase,books:input.books,bookOrigin:phase==='R1'?'canonical-before-books':'canonical-confirmed-R1-activityFacts.books'});
  // A real nonweekly stock sale still blocks a conflicting same-day reentry.
  // Its old ordinary signal is not reinstated as a current exit instruction.
  for(const fill of activity?.date===input.opening.date?activity.fills:[])if(fill.side==='sell'&&(trend?.version(input.opening.date)||activity.plan.orders.some(order=>order.id===fill.orderId&&!order.condition&&!order.fullWeeklySale)))p.blocks[fill.symbol]='account-active-exit';
  if(firstOutstanding?.length)for(const symbol of researchFullWeeklyGetFSeal(input.baseline.date)?.review.targetSymbols||[])p.blocks[symbol]='full-weekly-confirmed-R1-exits-pending';
  const policy=input.accountPolicy||input.replay?.base?.accountPolicy;
  return {...input,accountPolicy:policy?{...policy,purchaseBlocks:{...p.blocks,...policy.purchaseBlocks}}:policy,fullWeeklyPermissionBlocks:p.blocks,_weeklyPermission:p.receipt};
 };
 context.verifyConstruction=plan=>{
  const c=plan.researchFullWeeklyConstruction;if(!c?.FSeal)return;
  const saved=researchFullWeeklyGetFSeal(plan.sourceSessionDate),d=researchFullWeeklyEvidence().DSeals.find(row=>row.openingDate===plan.date);
  if(!saved||JSON.stringify(c.FSeal)!==JSON.stringify(saved)||c.DSeal&&JSON.stringify(c.DSeal)!==JSON.stringify(d))throw new Error('Captured weekly source does not match genuine account F/D authority');
 };
 context.verifiedWeeklyBuyReason=(plan,order)=>{
  if(['Buy','Strong Buy'].includes(order.reason))return true;
  if(order.reason!=='recorded-issued-buy'||order.recordingOnly!==true||!order.issuedEntryKey||!order.issuedOrderId)return false;
  const entry=context.account.issuedC1Entries?.find(row=>row.key===order.issuedEntryKey&&row.date===plan.date),original=entry?.capacities.find(row=>row.order.id===order.issuedOrderId)?.order;
  return Boolean(original&&original.symbol===order.symbol&&original.sleeve===order.sleeve&&original.side==='buy'&&JSON.stringify(original.fullWeeklyPurchase)===JSON.stringify(order.fullWeeklyPurchase)&&
   JSON.stringify(entry.recordingPlan.researchFullWeeklyConstruction)===JSON.stringify(plan.researchFullWeeklyConstruction));
 };
 context.projectionTargetForFill=(plan,order,fill)=>{
  if(Number.isFinite(order.targetShares))return order.targetShares;
  if(order.side!=='buy')return null;
  const activity=context.account.intradayActivity,prior=activity?.date===plan.date&&activity.fills.some(f=>f.id===fill.id&&f.orderId===fill.orderId&&f.symbol===fill.symbol&&f.side===fill.side&&f.shares===fill.shares&&f.price===fill.price&&f.fee===fill.fee&&f.executedAt===fill.executedAt)?activity.plan:null;
  const original=prior?.orders.find(row=>row.id===order.id&&row.symbol===order.symbol&&row.sleeve===order.sleeve&&row.side===order.side),source=original?prior:plan;
  if(Number.isFinite(original?.targetShares))return original.targetShares;
  return (source.openingBooks[order.sleeve].positions[order.symbol]?.shares||0)+(original||order).shares;
 };
 context.captureProjection=(plan,input)=>{
  trend?.verify(plan.orders,input.baseline.date);
  const construction=context.reserves.protectionOnly(plan,input._weeklyPermission)||
   researchFullWeeklySealProjection({plan,sourceDate:input.baseline.date,openingDate:input.opening.date});
  if(construction.DSeal&&!context.openingBindings.some(row=>row.openingDate===plan.date)&&!context.pendingOpeningBindings.some(row=>row.openingDate===plan.date)){const opening=context.currentOpening;if(!opening||opening.date!==plan.date)throw new Error('Weekly D reference requires actual verified regular-session source');
   const openingPrices=JSON.parse(context.openingPriceIdentity({date:opening.date,prices:opening.nativeQuotes})),symbols=new Set(openingPrices.map(([s])=>s));
   context.pendingOpeningBindings.push({openingDate:plan.date,DSealSHA256:construction.DSeal.fingerprint,sourceReceiptSHA256:hash(opening.receipt),nativeQuotesSHA256:hash(opening.nativeQuotes),openingPrices,openingNativeQuotes:copy(opening.nativeQuotes.filter(row=>symbols.has(row.symbol)))});}
  const waitsForR1=input._weeklyPermission?.phase==='R1'&&plan.orders.some(row=>row.side==='sell'&&!row.condition);
  // Align current weekly Buy/Add publication with the prior-activity
  // check. Retain verified sale orders, frozen references and old offers.
  const waitsForActivity=context.currentOpening?.date===plan.date&&plan.sourceSessionDate===context.completedSourceDate&&
   context.isScheduled(plan.sourceSessionDate)&&priorActivityPending(plan.sourceSessionDate);
  if(waitsForR1||waitsForActivity)plan={...plan,orders:plan.orders.filter(row=>row.side!=='buy'),projectedBooks:null};
  return {...plan,weeklyPolicy:{engine:C1_R6_ENGINE,activation:copy(activation),referenceCost:C1_R6_REFERENCE_COST},researchFullWeeklyConstruction:construction,
   researchFullWeeklyPermission:input._weeklyPermission,priceAssumptions:{...plan.priceAssumptions,estimatedSpreadSlippageBps:2.25,estimatedSaleFeeBps:.3,actualFillsOverride:true}};
 };
 context.bindOpening=opening=>{
  if(!marketExecutionState(new Date(opening?.receipt?.observedAt)).isOpen||opening.date!==easternMarketClock(new Date(opening.receipt.observedAt))?.key||opening.receipt.membershipCheckedTwice!==true||!Array.isArray(opening.nativeQuotes))throw new Error('Complete genuine regular-session native opening required');
  const seal=researchFullWeeklyGetFSeal(previousMarketSessionDay(opening.date)),prior=context.openingBindings.find(row=>row.openingDate===opening.date),activity=context.account.intradayActivity;
  const reconciled=activity?.date===opening.date?r1_reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:context.now.toISOString()}):null;
  const books=reconciled?reconciled.books:context.completedBooks;
  const heldNow=books?[...new Set(IDS.flatMap(id=>Object.keys(books[id].positions)))]:seal?.heldSymbols||[],required=[...new Set([...heldNow,...(seal?.review.targetSymbols||[])])];
  const prices=new Map(opening.prices.map(row=>[row.symbol,row])),native=new Map(opening.nativeQuotes.map(row=>[row.symbol,row]));
  context.openingPending=required.filter(symbol=>!c1WeeklyNativeQuoteValid(native.get(symbol),opening.date)||native.get(symbol).nativeUnitsQualified!==true||prices.get(symbol)?.open!==native.get(symbol)?.open);
  context.currentOpening=opening;
  if(context.openingPending.length)return;
  // An original holding can still be quoted after its final sale. For that
  // exited non-target, replay the issued D observation just as when the feed
  // omits it. All held and potentially tradable names still require exact live opens.
  const archived=new Map((prior?.openingNativeQuotes||[]).map(row=>[row.symbol,row]));
  const replayRows=new Map();
  for(const [symbol,price] of prior?.openingPrices||[]){
   if(!native.has(symbol)||native.get(symbol).open===price)continue;
   const original=archived.get(symbol);
   const sold=activity?.date===opening.date&&activity.fills.some(fill=>fill.symbol===symbol&&fill.side==='sell'&&fill.shares>0);
   const blockedTarget=c1CanReplayBlockedTargetOpening({account:context.account,books,reconciled,symbol,date:opening.date,now:context.now,seal,prior,original,price});
   if(!blockedTarget&&(required.includes(symbol)||!sold||!c1WeeklyNativeQuoteValid(original,opening.date)||original.nativeUnitsQualified!==true||original.open!==price))
    throw new Error('Opening price changed after issuance for '+symbol+'; R6 requires a matching opening reference.');
   replayRows.set(symbol,original);
  }
  const frozen=[...archived.values()].filter(row=>!native.has(row.symbol)&&!required.includes(row.symbol));
  const frame={date:opening.date,prices:[...opening.nativeQuotes.map(row=>replayRows.get(row.symbol)||row),...frozen]};context.verifiedOpeningFrames??=new WeakSet();context.verifiedOpeningFrames.add(frame);
  bindC1WeeklyVerifiedOpening(frame);
 };
 context.openingReady=date=>context.currentOpening?.date===date&&context.openingPending?.length===0;
 context.admitOpening=plan=>{
  if(!plan?.weeklyPolicy||!researchFullWeeklyEvidence().DSeals.some(row=>row.openingDate===plan.date))return;
  if(plan.providerVerified!==true||!verifiedC1OpeningPriceBasis(plan.sourceReceipt)||!context.openingReady(plan.date))throw new Error('Original verified opening and price-basis checks required before a durable D seal');
  if(!context.admittedOpenings.has(plan.date)){const pending=context.pendingOpeningBindings.find(row=>row.openingDate===plan.date);if(!pending)throw new Error('Original native D quote binding missing');context.openingBindings.push(pending);context.admittedOpenings.add(plan.date);}
 };
 context.discretionAllowed=date=>{const source=previousMarketSessionDay(date);return !context.invalidatedFSources.has(source)&&(!firstAdmission||source!==firstAdmission.sourceDate||context.firstFCompletionConfirmed());};
 context.decoratePolicy=policy=>{
  const revision=trend?.version(policy.date);
  const identity=policy.identity+':'+C1_R6_ENGINE+':'+hash(revision?{activation,revision}:activation);
  return {...policy,identity,decisionId:identity,weeklyEngine:C1_R6_ENGINE,weeklyActivation:copy(activation)};};
 context.assertFirstPublication=view=>{
  if(!firstAdmission)return;
  const orders=view?.manualRecommendations?.orders||[];
  if(orders.some(order=>order.fullWeeklyPurchase?.FIntent?.sourceDate===firstAdmission.sourceDate||order.fullWeeklySale?.sourceDate===firstAdmission.sourceDate)&&!c1R6FirstSourceWindow(clock(),true)){const error=new Error('The original first execution window has ended; new instructions wait for the next scheduled review');error.code='C1_FIRST_SOURCE_WINDOW_CLOSED';throw error;}
 };
 context.finish=nextAccount=>{
  const firstEvidence=researchFullWeeklyEvidence();
  const oldIssued=new Set((account.issuedC1Entries||[]).map(row=>row.key));
  const newFirstIssued=firstAdmission&&(nextAccount.issuedC1Entries||[]).some(row=>!oldIssued.has(row.key)&&row.sourceSessionDate===firstAdmission.sourceDate&&row.capacities?.some(part=>part.order.fullWeeklyPurchase?.FIntent?.sourceDate===firstAdmission.sourceDate));
  if(newFirstIssued&&!c1R6FirstSourceWindow(clock(),true)){const error=new Error('The original first execution window has ended; new instructions wait for the next scheduled review');error.code='C1_FIRST_SOURCE_WINDOW_CLOSED';throw error;}
  if(firstAdmission&&!state.FSeals?.length&&firstEvidence.FSeals.length&&(!c1R6FirstSourceWindow(clock())||firstEvidence.DSeals.length&&!c1R6FirstSourceWindow(clock(),true))){const error=new Error('First R6 issuance waits for the next scheduled review after the original window');error.code='C1_FIRST_SOURCE_WINDOW_CLOSED';throw error;}
  for(const row of context.capturedLedgerBindings)if(row.ledgerSHA256!==c1WeeklyLedgerIdentity(nextAccount,row.sourceDate,book))context.invalidatedFSources.add(row.sourceDate);
  const evidence=researchFullWeeklyEvidence(),body={contract:'c1-r6-durable-account-state-v1',FSeals:evidence.FSeals,DSeals:evidence.DSeals.filter(row=>context.admittedOpenings.has(row.openingDate)),
   sourceBindings:[...(state.sourceBindings||[]),...views.bindings.filter(row=>evidence.FSeals.some(f=>f.sourceDate===row.sourceDate)&&!(state.sourceBindings||[]).some(old=>old.sourceDate===row.sourceDate))],ledgerBindings:context.capturedLedgerBindings,openingBindings:context.openingBindings};
  const next={...nextAccount,weeklyPolicy:activation,weeklyState:{...body,stateSHA256:hash(body)},
   ...(firstAdmission&&(account.firstR6SourceAdmission||body.FSeals.length&&c1R6FirstSourceWindow(clock()))?{firstR6SourceAdmission:firstAdmission}:{})};
  return JSON.stringify(next)===JSON.stringify(nextAccount)?nextAccount:next;
 };
 return context;
}
export function runC1WeeklyContext(context,action){return requestScope.run(context,()=>{if(!context.initialized){context.initialize();context.initialized=true;}return action(context);});}
