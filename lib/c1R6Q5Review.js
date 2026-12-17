// Private, request-scoped review adapter. Account facts never enter the public
// market cache. The weekly seal and original execution ledger are authoritative.
import {applyR6Q5} from './c1R6Q5';
import {r6ReservePolicy,R6_RESERVE_EXIT} from './c1R6Q5Policy';
import {nextC1PolicySession,reconcileC1AccountInvestmentPeriods} from './c1AccountStockCooldown';
import {c1CashAccountingForAccount} from './c1BrokerCashJournal';
import {sourceSignal} from './c1WeeklyRelativeFacts';
import {easternMarketClock,latestCompletedMarketSessionDay} from './marketSession';

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function filled(account,seal) {
 const symbol=seal.review.q5?.reserve?.symbol;
 if(!symbol)return false;
 const records=[...(account.records||[]),account.intradayActivity];
 return records.some(r=>r?.date===seal.openingDate&&r.fills?.some(f=>{
  if(f.side!=='buy'||f.symbol!==symbol||!Number.isSafeInteger(f.shares)||f.shares<=0)return false;
  const plan=r.plan||r.executionEvidence||r.recordingEvidence;
  const order=plan?.orders?.find(o=>o.id===f.orderId&&o.symbol===symbol&&o.side==='buy');
  const intent=order?.fullWeeklyPurchase?.FIntent;
  const source=seal.sleeves.find(s=>s.sleeve===order?.sleeve)?.unsizedIntents.find(t=>t.symbol===symbol);
  return Boolean(intent&&source&&same(intent,source)&&intent.sourceDate===seal.sourceDate&&intent.openingDate===r.date);
 }));
}
export function createR6Q5Review(context,issuer){
 const config=r6ReservePolicy();
 const saved=new Map((context.account.weeklyState?.FSeals||[]).map(s=>[s.sourceDate,s]));
 let capture=null;
 const stale=date=>context.invalidatedFSources.has(date)||context.unavailableFSources.has(date);
 function following(source){
  let d=nextC1PolicySession(source);
  while(!context.isScheduled(d))d=nextC1PolicySession(d);
  return d;
 }
 // All special ownership is scoped to a filled opening and its continuous
 // investment. No position basis, stop, cash, or ledger field is rewritten.
 function history(account,through,exclude) {
  const funded=[];
  for(const seal of saved.values()){
   if(seal.sourceDate>through||seal.sourceDate===exclude)continue;
   const q=seal.review.q5;
   if(!q)continue;
   const result=q.requalification;
   if(result){
    const p=funded.find(x=>x.symbol===result.symbol&&x.entry===q.priorOpeningDate);
    if(p)Object.assign(p,{status:result.status,reviewDate:seal.sourceDate});
   }
   // A correction can revoke the earlier authorization, never erase the
   // failed mandate. Require a later verified ledger and the same episode.
   for(const leg of q.liquidations||[]){
    const p=funded.find(x=>x.symbol===leg.symbol&&x.entry===leg.entry);
    if(p?.status==='failed'&&leg.failedAt===p.reviewDate&&!stale(seal.sourceDate)&&seal.review.reviewComplete)
     p.reconfirmed=seal.sourceDate;
   }
   if(seal.openingDate<=through&&filled(account,seal)){
    funded.push({symbol:q.reserve.symbol,entry:seal.openingDate,status:'pending',reviewDate:following(seal.sourceDate)});
   }
  }
  return funded;
 }
 function beforeOpen(date){
  const clock=easternMarketClock(context.now),opening=nextC1PolicySession(date);
  return clock&&latestCompletedMarketSessionDay(context.now)===date&&
   (clock.key<opening||clock.key===opening&&clock.minutes<570);
 }
 function select(input,review,ranked){
  const date=input.frame.date,seal=saved.get(date),previous=seal?.review.q5;
  if(date<config.firstClose||(!previous&&(seal||date!==capture?.date)))return review;
  // A stored review uses only the original decision to permit nomination.
  // New financial facts invalidate its authority through the existing binding.
  if(seal&&context.invalidatedFSources.has(date)){
   // Its body, sleeves, date, original source and ledger binding have already
   // been checked by verifyStoredState. Recheck market inputs independently.
   // A corrected ledger can neither re-create nor authorize this old slate.
   if(review.publicMOMPoolSHA256!==seal.review.publicMOMPoolSHA256||
      review.publicMOMOrderSHA256!==seal.review.publicMOMOrderSHA256||
      !same(review.heldSymbols,seal.review.heldSymbols)||
      (previous.reserve&&ranked?.[previous.reserve.rank-1]?.symbol!==previous.reserve.symbol))
    throw new Error('The archived reserve review lost its original market proof');
   return seal.review;
  }
  const account=capture?.date===date?capture.account:context.account;
  const past=history(account,date,date);
  const prior=previous?.priorOpeningDate
   ?past.find(x=>x.entry===previous.priorOpeningDate&&x.symbol===previous.requalification?.symbol)
   :past.find(x=>['pending','unverified'].includes(x.status)&&x.reviewDate<=date);
  const failed=past.filter(p=>p.status==='failed'&&input.heldSymbols.includes(p.symbol));
  let admit=previous?previous.admit:config.nominations&&beforeOpen(date)&&date===context.completedSourceDate;
  if(!admit&&!prior&&!failed.length)return review;
  let evidence=null;
  try{
   const facts=reconcileC1AccountInvestmentPeriods(account,{date,now:context.now,cashAccounting:c1CashAccountingForAccount(account)});
   const owned=facts.openInvestments.map(x=>x.symbol).sort();
   if(same(owned,[...input.heldSymbols].sort()))evidence=facts;
  }catch(error){
   // Supplemental evidence cannot confer eligibility. The ordinary ledger
   // and execution checks still run independently and retain veto authority.
   if(previous?.reserve)throw error;
  }
  // An exited investment must not lose the newly opened episode's priority.
  const current=prior&&evidence?.openInvestments.find(x=>x.symbol===prior.symbol);
  const priorReserve=prior?.symbol||null;
  const priorExited=Boolean(current&&current.openedAt!==prior.entry);
  const liquidations=failed.filter(p=>evidence?.openInvestments.some(x=>x.symbol===p.symbol&&x.openedAt===p.entry))
   .map(p=>({symbol:p.symbol,entry:p.entry,failedAt:p.reviewDate}));
  if(!previous&&failed.some(p=>!p.reconfirmed&&stale(p.reviewDate)&&liquidations.some(x=>x.entry===p.entry)))admit=false;
  const result=applyR6Q5({review,ranked,sourceDate:date,heldSymbols:input.heldSymbols,priorReserve,liquidations,
   priorExited,evidence:admit?evidence:null,trend:context.trend,issuerOf:s=>{
    const row=sourceSignal(input.nativeFrame,s)?.row;
    return row?issuer(row):null;
   }});
  if(!result.q5)return result;
  const q5={...result.q5,...(liquidations.length&&result.reviewComplete?{liquidations}:{}),priorOpeningDate:prior?.entry||null,admit};
  return {...result,q5};
 }
 function held(reviews,source){
  if(!reviews||source<config.firstClose)return reviews;
  for(const p of history(context.account,source)){
   const review=reviews[p.symbol];
   if(p.status!=='failed'||!review||review.openedAt!==p.entry||review.confirmed||
      (stale(p.reviewDate)&&!p.reconfirmed))continue;
   reviews[p.symbol]={...review,confirmed:true,exitReason:R6_RESERVE_EXIT,
    trigger:{sourceSessionDate:p.reviewDate,reason:R6_RESERVE_EXIT,streak:null,metrics:null}};
  }
  return reviews;
 }
 function describe(latest,decision){
  if(!latest||latest.sourceDate<config.firstClose)return null;
  const q=latest.review.q5;
  // An outstanding activity receipt can predate the latest close. It
  // establishes fill identity, never the cutoff for a later sealed decision.
  const through=[context.completedSourceDate,latest.sourceDate,context.account.intradayActivity?.date||''].sort().at(-1);
  const positions=history(context.account,through)
   .filter(p=>p.status!=='exited'&&decision?.positions?.some(x=>x.symbol===p.symbol)&&
    decision.accountPolicy?.openInvestments?.some(x=>x.symbol===p.symbol&&x.openedAt===p.entry))
   .map(({symbol,status,reviewDate,reconfirmed})=>({symbol,reviewDate,
    status:stale(reviewDate)&&!reconfirmed?'unverified':status}));
  return config.nominations||q||positions.length?{ordinarySymbols:q?.ordinarySymbols||latest.review.targetSymbols,
   reserve:q?.reserve||null,positions}:null;
 }
 function permit(permission){
  const review=permission.receipt?.FSeal?.review;
  for(const leg of review?.q5?.liquidations||[]){
   if(!permission.blocks[leg.symbol])permission.blocks[leg.symbol]=R6_RESERVE_EXIT;
  }
  return permission;
 }
 // A corrected ledger forbids constructing a discretionary opening. The
 // independent risk projection has already run. Preserve only that projection
 // with no opening seal, no target authority and no fabricated references.
 function protectionOnly(plan,receipt){
  const close=receipt?.FSeal;
  if(!close?.review?.q5||receipt.DSeal||!stale(close.sourceDate))return null;
  if(close.sourceDate!==plan.sourceSessionDate||close.openingDate!==plan.date||
     context.discretionAllowed(plan.date)||!Array.isArray(plan.orders)||
     plan.orders.some(o=>o.side!=='sell'||o.fullWeeklySale||o.fullWeeklyPurchase||
      (o.reason===R6_RESERVE_EXIT&&!(o.stockMomentumExit?.triggerSourceSessionDate<close.sourceDate))))
   throw new Error('A corrected reserve review permits independent protection only');
  return {FSeal:close,DSeal:null,readiness:'SOURCE_OR_LEDGER_CHANGED'};
 }
 return {select,held,describe,permit,protectionOnly,
  begin(date,account){capture={date,account};},
  end(seal){capture=null;if(seal)saved.set(seal.sourceDate,seal);},
  get captureDate(){return capture?.date;}};
}
