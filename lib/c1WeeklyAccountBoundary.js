import {createHash} from 'node:crypto';
import {selectC1WeeklyAccountPolicy,createC1WeeklyContext,runC1WeeklyContext} from './c1WeeklyEngine';
import {currentC1WeeklyContext} from './c1WeeklyDispatch';
import {C1_R6_ENGINE,C1_R6_ORDINARY_EXITS} from './c1WeeklyPolicy';
import {researchFullWeeklyEvidence} from './c1R6NativeSimulator';
import {previousMarketSessionDay,easternMarketClock,marketSessionCloseMinutes} from './marketSession';
import {nextC1PolicySession} from './c1AccountStockCooldown';
import {nativeFact,hardFact} from './c1WeeklyRankSix';
import {c1WeeklyNativeQuoteValid} from './c1WeeklySource';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {isC1AccountSaveConflict} from './c1AccountSave';
import {relativeFacts,sourceSignal} from './c1WeeklyRelativeFacts';
import {c1EntryReviewText} from './c1EntryReview';
import {r6BlockedPurchaseReason,r6OpeningEventReason,R6_UNRESOLVED_PURCHASE} from './c1R6PurchaseReason';
import {reconcileC1ActualAccountFills} from './c1AccountLedger';
import {c1WeeklySourceReadiness} from './c1WeeklySourceReadiness';
import {C1_R6_FIRST_SOURCE} from './c1R6FirstSource';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const C1_R6_ACCOUNT_ENVELOPE='c1-private-account-r6-reader-v1';
export function encodeC1WeeklyAccount(record){
 if(!record?.weeklyPolicy)return record;
 return {contract:C1_R6_ACCOUNT_ENVELOPE,minimumReader:record.firstR6SourceAdmission?C1_R6_FIRST_SOURCE:C1_R6_ENGINE,financialPolicy:'c1-account-policy-v2',account:record,accountSHA256:hash(record)};
}
export function decodeC1WeeklyAccount(record){
 if(record?.contract!==C1_R6_ACCOUNT_ENVELOPE)return record;
 if(record.minimumReader!==(record.account?.firstR6SourceAdmission?C1_R6_FIRST_SOURCE:C1_R6_ENGINE)||record.financialPolicy!=='c1-account-policy-v2'||record.account?.contract!=='c1-private-account-v1'||record.account?.weeklyPolicy?.contract!==C1_R6_ENGINE||hash(record.account)!==record.accountSHA256)throw new Error('A compatible weekly account reader and intact financial payload are required');
 return record.account;
}
export function prepareC1WeeklyAccountSave(record){const context=currentC1WeeklyContext();return context?context.finish(record):record;}
export function noteC1WeeklyAccountSaved(record){const context=currentC1WeeklyContext();if(context){context.lastSavedAccount=record;context.account=record;}}

function weeklyResponse(view,context){
 if(context.firstAdmission&&!context.firstInstructionWindowOpen()){
  const isFirst=order=>order.fullWeeklyPurchase?.FIntent?.sourceDate===context.firstAdmission.sourceDate||order.fullWeeklySale?.sourceDate===context.firstAdmission.sourceDate;
  if(view.manualRecommendations?.orders?.some(isFirst))view={...view,
   manualRecommendations:{...view.manualRecommendations,status:'waiting',orders:view.manualRecommendations.orders.filter(order=>!isFirst(order)),reason:'The initial execution window has ended. Saved actual trades remain recorded; new weekly instructions wait for the next scheduled review.'},
   ...(view.openingPlan?{openingPlan:{...view.openingPlan,orders:view.openingPlan.orders.filter(order=>!isFirst(order))}}:{})};
 }
 const activity=context.account.intradayActivity,oldOffer=activity?.entryPlanEvidence||activity?.plan;
 if(view.intradaySession&&oldOffer?.providerVerified===true&&oldOffer.recordingOnly!==true&&Date.parse(oldOffer.observedAt)<Date.parse(context.activation.selectedAt)){
  const actual=reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:context.now.toISOString()}),ordinary=new Set(C1_R6_ORDINARY_EXITS);
  const recordingOnlyOrdinarySales=oldOffer.orders.filter(o=>o.side==='sell'&&!o.condition&&ordinary.has(o.reason)&&!o.fullWeeklySale).flatMap(o=>{
   const used=activity.fills.filter(f=>f.orderId===o.id).reduce((n,f)=>n+f.shares,0),remaining=Math.min(o.shares-used,actual.books[o.sleeve]?.positions[o.symbol]?.shares||0);
   return remaining>0?[{...o,shares:remaining,recordingOnly:true,executable:false}]:[];
  });
  view={...view,intradaySession:{...view.intradaySession,recordingOnlyOrdinarySales}};
 }
 const evidence=researchFullWeeklyEvidence(),clock=easternMarketClock(context.now),date=clock?.key;
 const initialRelevant=context.completedSourceDate>=context.initialSourceDate&&date>=context.initialSourceDate&&date<=context.initialOpeningDate&&(context.firstAdmission||!evidence.FSeals.length);
 // After a scheduled close, show its saved review alongside the same day's
 // closing signals. Today's opening belongs to the previous session's review.
 const closedReview=!initialRelevant&&clock?.isSessionDay&&clock.minutes>=marketSessionCloseMinutes(date)&&
  date===context.completedSourceDate&&date===view.decision?.sourceSessionDate&&view.decision.current===true&&
  view.manualRecommendations?.status!=='ready'&&context.isScheduled(date)&&
  evidence.FSeals.some(row=>row.sourceDate===date&&row.openingDate===nextC1PolicySession(date));
 const source=initialRelevant?context.initialSourceDate:closedReview?date:previousMarketSessionDay(date);
 const seal=evidence.FSeals.find(row=>row.sourceDate===source);
 const d=!closedReview&&context.admittedOpenings.has(date)?evidence.DSeals.find(row=>row.openingDate===date):null;
 const latestF=[...evidence.FSeals].filter(row=>row.sourceDate<=source).at(-1);
 const unavailable=latestF&&context.unavailableFSources.has(latestF.sourceDate),invalid=latestF&&context.invalidatedFSources.has(latestF.sourceDate),pending=!seal&&(context.isScheduled(source)||initialRelevant),unknown=seal?.review.reviewComplete===false;
 const completionPending=Boolean(context.firstAdmission&&source===context.firstAdmission.sourceDate&&!context.firstFCompletionConfirmed());
 const status=unavailable?'SOURCE_EVIDENCE_UNAVAILABLE':invalid?'SOURCE_OR_LEDGER_CHANGED':completionPending?'PENDING_SOURCE':pending?'PENDING_SOURCE':unknown?'PAUSED_UNKNOWN':!seal?'OFF_CYCLE':context.openingPending?.length||!d?'PENDING_OPENING':'ACTIVE';
 const identityUnknown=pending&&!context.sourceViews.features.has(source)&&c1WeeklySourceReadiness(context.book,source).status==='SOURCE_IDENTITY_UNKNOWN';
 const reason=closedReview&&status==='PENDING_OPENING'?
  'The '+source+' review is complete. Instructions wait for the '+nextC1PolicySession(source)+' market open and account checks. Daily protection remains active.':
  completionPending&&!unavailable&&!invalid?'The first weekly review is waiting for activity confirmation through '+context.initialSourceDate+'. Watch, original issued trades and daily protection remain available.':context.firstSourceExpired&&source===context.initialSourceDate?'The first weekly source was not admitted within the original execution window. New weekly instructions wait for the next scheduled review; Watch, old issued trades and daily protection remain.':source===context.firstSelectionSource?.sourceDate&&!context.firstSelectionSource.complete?'Verification of the separately approved first weekly source is pending. Watch, old issued trades and daily protection remain.':unavailable?'Weekly source evidence is temporarily unavailable. New weekly instructions are paused; Watch, original issued trades and daily protection remain.':invalid?'Earlier source or financial facts changed. New weekly instructions are paused; original issued trades and daily protection remain.':pending?(context.sourceViews.features.has(source)?'The completed weekly account review is pending. Watch and daily protection remain available.':identityUnknown?'The weekly provider data could not be matched to its original saved observation. New weekly instructions are paused; Watch, original issued trades and daily protection remain available.':'Weekly formation or native source collection is pending. Watch and daily protection remain available.'):unknown?'The completed weekly review has unavailable held-source evidence. Discretionary changes wait for the next scheduled review.':!seal?(latestF?'Between scheduled weekly reviews. Daily protection remains active.':'The initial weekly review has not completed. New weekly instructions wait for a qualified scheduled review; Watch, old issued trades and daily protection remain.'):context.openingPending?.length||!d?(context.firstAdmission&&date<context.initialOpeningDate?'The '+context.initialSourceDate+' weekly review is ready. Checked instructions wait for verified '+context.initialOpeningDate+' regular-session opening checks. Watch and daily protection remain.':'Verified regular-session native opening evidence is pending. Daily protection remains active.'):'The weekly momentum policy is selected. Current instructions still require all account and market checks.';
 const policy={contract:C1_R6_ENGINE,status,reason,activation:context.activation,FSealSHA256:seal?.fingerprint||null,DSealSHA256:d?.fingerprint||null,
  sourceDate:seal?.sourceDate||source,sourceCertificateSHA256:context.sourceViews.bindings.find(row=>row.sourceDate===source)?.certificateSHA256||null,
  targets:seal?.review.targetSymbols||[],lastCompletedMembership:latestF?{sourceDate:latestF.sourceDate,targets:latestF.review.targetSymbols,FSealSHA256:latestF.fingerprint}:null,
  referenceCost:context.activation.referenceCost,financialPolicy:'c1-account-policy-v2',brokerageExecutionAuthorized:false,
  ...(context.firstAdmission&&source===context.firstAdmission.sourceDate?{sourceBasis:context.firstAdmission.basis,initialDateException:true,initialSourceIndex:981,initialOpeningIndex:982,sourceAvailableAt:context.sourceViews.bindings.find(row=>row.sourceDate===source)?.availableAt||null,historicalFcloseAvailabilityClaimed:false}:{} )};
 let nextReview=nextC1PolicySession(context.completedSourceDate);while(!context.isScheduled(nextReview))nextReview=nextC1PolicySession(nextReview);
 const reserveStatus=context.reserves?.describe(latestF,view.decision);
 if(reserveStatus)policy.q5=reserveStatus;
 policy.nextReviewSourceDate=nextReview;policy.nextScheduledOpeningDate=nextC1PolicySession(nextReview);
 const checked=view.manualRecommendations?.status==='ready'?view.manualRecommendations.orders.filter(row=>row.side==='buy'&&!row.condition):[];
 const feature=context.sourceViews.features.get(latestF?.sourceDate),native=context.sourceViews.native.find(row=>row.date===latestF?.sourceDate),sourceConsumers=context.nativeHooks.researchFeasibleOriginalFConsumers();
 const pool=native?new Map(sourceConsumers.entrySignalPool(native,C1_FROZEN_OPTIONS.base).map(row=>[row.symbol,row])):new Map();
 function monitorReason(candidate,decision){
  const symbol=candidate.symbol,selected=(latestF?.review.targetSymbols||[]).includes(symbol),policy=decision.accountPolicy;
  const closed=(policy?.stockCooldowns||[]).find(row=>row.symbol===symbol&&row.active);
  if(closed)return 'The recorded stock-loss cooldown remains active'+(closed.resumesOn?' until '+closed.resumesOn:'')+'.';
  const incomplete=policy?.accountingRestrictions?.find(row=>row.symbol===symbol&&row.active);
  if(incomplete)return 'The prior holding period could not be verified. The accounting restriction applies through '+incomplete.expiresAfterSession+'.';
  if(decision.activeExitSymbols?.includes(symbol))return 'An actual active stock/protective exit prevents a conflicting Buy/Add today.';
  const trendBlock=selected&&latestF?.sourceDate===source&&context.trend?.block(symbol,source);
  if(selected&&latestF?.sourceDate===source&&context.trend?.firstCloseBlocked?.(symbol,source))return 'The latest verified close was below the 20-session average and the stock return trailed SPY over the same 20 sessions. No purchase or increase at this review.';
  if(trendBlock==='r6-trend-invalidation')return 'Two closes below the 20-session average with weaker 20-session returns than SPY. No purchase or increase at this review.';
  if(trendBlock==='r6-trend-unverified')return 'The adjusted 20-session close and SPY comparison could not be verified. No purchase or increase at this review.';
  // A failed weekly permission can leave only generic allocation limits in
  // entryReviews. Report the actual check from this opening and review only.
  if(selected&&status==='ACTIVE'&&decision.current===true&&!decision.accountMismatch&&
     decision.sourceSessionDate===source&&view.openingPlan?.sourceSessionDate===source&&
     view.openingPlan.date===seal?.openingDate&&d?.FSealSHA256===seal?.fingerprint){
   const capacity=view.openingPlan.additionalSwingCapacity;
   if(capacity?.sourceSessionDate===source&&capacity.scan?.fullWeeklySignalSHA256===seal.fingerprint){
    const rows=capacity.reviews?.filter(row=>row.symbol===symbol)||[];
    if(rows.length===1&&rows[0].rating==='Watch'){
     const why=rows[0].reason;
     const failedEvent=why==='Original hard purchase check blocks target: eventClear';
     const failedAccount=why==='Original account permission blocks target.';
     if(failedEvent||failedAccount){
      const event=r6OpeningEventReason(view.openingPlan,context.currentOpening,symbol,failedEvent);
      const account=failedAccount?r6BlockedPurchaseReason(view.openingPlan,symbol):null;
      return [event,account].filter(Boolean).join(' ');
     }
     if(why==='Original hard purchase check blocks target: openingGapClear')return 'The opening price gap exceeded the entry limit.';
     if(why==='Original hard purchase check blocks target: quoteVerified')return 'The opening price could not be verified.';
    }
   }
  }
  const blocked=(view.openingPlan?.blockedOrders||[]).find(row=>row.symbol===symbol&&row.side==='buy');
  if(blocked?.blockReason==='account-stock-cooldown')return R6_UNRESOLVED_PURCHASE;
  if(blocked)return c1EntryReviewText([{reason:blocked.blockReason||'account-exposure-unverified'}]).why;
  const entries=(view.openingPlan?.entryReviews||[]).filter(row=>row.symbol===symbol&&!['target-complete','completion-closed','not-in-entry-queue'].includes(row.reason));
  if(selected&&entries.length){
   const specific=entries.filter(row=>row.reason!=='account-stock-cooldown');
   return specific.length?c1EntryReviewText(specific).why:R6_UNRESOLVED_PURCHASE;
  }
  const f=feature?.rows.find(row=>row.symbol===symbol);
  if(f){
   if(!f.H60Allowed){const h=relativeFacts({frame:context.sourceViews.frames.get(latestF.sourceDate),symbol,horizon:60});return h.available?'The completed-F stock return did not exceed both SPY and QQQ over sixty sessions.':'Completed-F H60 evidence is unavailable; the comparison cannot be verified.';}
   if(f.formation?.available!==true)return 'The eleven completed-month formation evidence is unavailable or does not meet the required observation count.';
   if(!f.originalMomentum.available)return 'The original public MOM backing evidence is unavailable.';
   const n=nativeFact(native,symbol,c1WeeklyNativeQuoteValid),h=hardFact(pool.get(symbol),n,C1_FROZEN_OPTIONS,sourceConsumers.entrySignalQualifies,sourceConsumers.observedDollarVolume);
   if(!n.allowed)return 'The qualified same-session native price evidence is unavailable; entry remains unverified.';
   if(!h.allowed)return h.status==='UNKNOWN'?'The original completed-F hard-entry evidence is incomplete.':'This name did not pass the unchanged original F hard-entry thresholds.';
   if(!selected)return 'Not selected in the latest weekly review. Next review: '+nextReview+'.';
  }
  return reason;
 }
 const decorate=decision=>{
  if(!decision)return decision;
  const ratings=(decision.stockScreen?.candidates||[]).map(candidate=>{const buys=checked.filter(row=>row.symbol===candidate.symbol);
   const selectionFrame=policy.sourceBasis==='OWNER_APPROVED_FIRST_SOURCE'&&policy.targets.includes(candidate.symbol)?context.sourceViews.frames.get(source):null,selection=selectionFrame&&sourceSignal(selectionFrame,candidate.symbol)?.row;
   return {symbol:candidate.symbol,rating:buys.length?'Buy':'Watch',entryEvidence:{sector:selection?latestF.review.targetRows.find(row=>row.symbol===candidate.symbol)?.sector:candidate.sector,momentumScore:selection?selection.researchFactors.momentumPercentile:candidate.momentumPercentile,close:selection?selectionFrame.prices.find(row=>row.symbol===candidate.symbol)?.close:candidate.sourcePrice,sourceSessionDate:selection?source:decision.sourceSessionDate,momentumSource:'original-public-MOM-percentile',closeBasis:'accepted-public-adjusted',...(selection?{sourceBasis:context.firstAdmission.basis,initialDateException:true,initialSourceIndex:981,initialOpeningIndex:982,sourceAvailableAt:policy.sourceAvailableAt}:{})},
    screenReview:{why:buys.length?'Selected in the weekly momentum review; current account, price, company-event and cash checks passed.':monitorReason(candidate,decision),next:buys.length?'Review the checked manual quantity and current broker price.':'WAIT — monitor only; no current Buy/Add authority.'}};});
  return {...decision,weeklyPolicy:policy,stockScreen:decision.stockScreen?{...decision.stockScreen,weeklyEngine:C1_R6_ENGINE}:decision.stockScreen,
   weeklyScreenEvidence:{contract:'c1-r6-server-screen-evidence-v1',engine:C1_R6_ENGINE,sourceSessionDate:decision.sourceSessionDate,
    decisionId:decision.actionVersion||decision.decisionId,FSealSHA256:policy.FSealSHA256,DSealSHA256:policy.DSealSHA256,
    validUntil:view.manualRecommendations?.validUntil||null,ratings,displayOnly:true},
   positions:decision.positions.map(position=>({...position,weeklyHoldingPolicy:{engine:C1_R6_ENGINE,currentOrdinaryStrategySuperseded:true,sourceStatus:status,
    target:(policy.lastCompletedMembership?.targets||[]).includes(position.symbol),sourceDate:policy.lastCompletedMembership?.sourceDate||null,nextReviewSourceDate:policy.nextReviewSourceDate,reason:policy.reason,freshAddChecked:checked.some(order=>order.symbol===position.symbol),FSealSHA256:policy.FSealSHA256,DSealSHA256:policy.DSealSHA256},
    reason:[position.exits?.length?position.reason:null,reason,'The original recorded stops, daily profit protection and 12% allocation protection remain in force.'].filter(Boolean).join(' ')}))};
 };
 // The execution view may intentionally reuse its decision in several fields.
 // Build the 500-symbol presentation once for each distinct input in this response.
 const primary=decorate(view.decision);
 const decorateCopy=value=>value===view.decision?primary:decorate(value);
 return {...view,decision:primary,...(view.executionDecision?{executionDecision:decorateCopy(view.executionDecision)}:{}),
  ...(view.completedDecision?{completedDecision:decorateCopy(view.completedDecision)}:{}),weeklyPolicy:policy};
}

// The actual handler publishes only after the winning metadata/financial save.
// Conflicting reads reload the winner; financial POST bodies are never replayed.
export async function withC1WeeklyAccountResponse({account,book,firstSelectionSource,now,clock=()=>new Date(),res,store,path,saved,operation,reloadWinner},handler){
 const selected=selectC1WeeklyAccountPolicy({account,book,now});
 if(!selected?.weeklyPolicy)return handler(account,res);
 const readOnly=['refresh-analysis','prepare-execution','refresh-account-inputs'].includes(operation);
 const context=createC1WeeklyContext({account:selected,book,firstSelectionSource,now,clock,allowFirstInitialization:readOnly});
 return runC1WeeklyContext(context,async()=>{
  const publishWinner=async savedWinner=>{
   if(!savedWinner)throw new Error('Saved account unavailable');
   const current=clock(),selectedWinner=selectC1WeeklyAccountPolicy({account:savedWinner.record,book,now:current}),winning=createC1WeeklyContext({account:selectedWinner,book,firstSelectionSource,now:current,clock,allowFirstInitialization:false});
   return runC1WeeklyContext(winning,async()=>{
    const view=reloadWinner(selectedWinner,current),next=winning.finish(selectedWinner);
    if(JSON.stringify(next)!==JSON.stringify(savedWinner.record))await store.write(path,next,savedWinner.etag);
    return res.status(200).json(weeklyResponse(view,winning));
   });
  };
  let handlerAccount=selected;
  if(operation==='review-broker-cash-history'){
   // Review hashes bind the exact durable account. Selection metadata is saved
   // before the original read-only financial proposal, never behind its back.
   const initial=context.finish(selected);
   if(JSON.stringify(initial)!==JSON.stringify(account)){
    const latest=await store.read(path);if(!latest||JSON.stringify(latest.record)!==JSON.stringify(account))throw new Error('Account changed; refresh before reviewing brokerage cash history');
    await store.write(path,initial,latest.etag);
   }
   handlerAccount=initial;
  }
  let payload,status=200;
  const response={setHeader:(...args)=>res.setHeader(...args),status(value){status=value;return this;},json(value){payload=value;return this;}};
  let result;
  try{result=await handler(handlerAccount,response);}
  catch(error){if(!readOnly||!isC1AccountSaveConflict(error)&&error.code!=='C1_FIRST_SOURCE_WINDOW_CLOSED')throw error;return publishWinner(await store.read(path));}
  if(!payload)return result;
  // Opening a historical form is a read. Its plan is for the recorder only.
  if(operation==='read-trade-session')return res.status(status).json(payload);
  if(status>=400)return res.status(status).json(payload);
  if(readOnly)try{context.assertFirstPublication(payload);}catch(error){if(error.code!=='C1_FIRST_SOURCE_WINDOW_CLOSED')throw error;return publishWinner(await store.read(path));}
  const base=context.lastSavedAccount||account;let next;
  try{next=context.finish(base);}catch(error){if(!readOnly||error.code!=='C1_FIRST_SOURCE_WINDOW_CLOSED')throw error;return publishWinner(await store.read(path));}
  if(JSON.stringify(next)!==JSON.stringify(base)){
   const latest=await store.read(path);
   if(!latest||JSON.stringify(latest.record)!==JSON.stringify(base)){
    if(!readOnly)throw new Error('The account changed after this operation; the financial request has not been replayed. Reload to read the saved outcome.');
    return publishWinner(latest);
   }
   try{
    context.finish(next); // Recheck the real issuance clock after the async read.
    await store.write(path,next,latest.etag);
    context.finish(next); // A late acknowledgement cannot publish first authority.
    if(readOnly)context.assertFirstPublication(payload);
   }catch(error){
    // No published plan may carry a losing F/D seal. A new GET may retry;
    // this response never retries a trade, correction or uncertain write.
    const winner=await store.read(path);
    if(!winner||!readOnly)throw error;
    return publishWinner(winner);
   }
  }
  if(readOnly)try{context.assertFirstPublication(payload);}catch(error){if(error.code!=='C1_FIRST_SOURCE_WINDOW_CLOSED')throw error;return publishWinner(await store.read(path));}
  return res.status(status).json(weeklyResponse(payload,context));
 });
}
