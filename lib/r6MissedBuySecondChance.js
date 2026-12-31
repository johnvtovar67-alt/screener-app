// Server-side, synthetic-testable contract for the R6 missed-buy second chance.
// This module creates a manually checked intent only. It never places an order,
// mutates holdings, or treats caller-supplied booleans as broker evidence.
import {createHash} from 'node:crypto';

export const R6_MISSED_BUY_SECOND_CHANCE_CONTRACT='r6-missed-buy-second-chance-v1';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const whole=value=>Number.isSafeInteger(value)&&value>0;
const ticker=value=>typeof value==='string'&&/^[A-Z][A-Z0-9.-]{0,14}$/.test(value)&&!['QQQ','SPY','SCHW','MSTR'].includes(value);
const output=(status,reason,extra={})=>Object.freeze({contract:R6_MISSED_BUY_SECOND_CHANCE_CONTRACT,status,reason,tradeAuthorized:false,observationOnly:true,...extra});
const ownerConfirmation=(value,candidate,account,now)=>{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const at=Date.parse(value.confirmedAt);
 return value.candidateIdentity===hash(candidate)&&value.accountRevision===account.revision&&
  value.noFillConfirmed===true&&value.noPendingOrderConfirmed===true&&Number.isFinite(at)&&at<=now.getTime()&&
  now.getTime()-at<=15*60*1000;
};
const requiredFlags=['currentAccountComplete','zeroFillReconciled','noPendingOrders','cooldownClear','allocationRiskClear',
 'sectorIssuerLimitsClear','stockCapacityClear','noConfirmedExitConflict','noSameDayStockSales','noSameDayFundAction',
 'companyEventClear','indexMembershipCurrent','currentRiskReviewComplete','qqqBufferClear','coreImpactClear'];
function currentOpeningEvidence({candidate,decision,opening,openingPlan,serverEvidence,now}){
 const e=serverEvidence;
 if(!e||e.contract!=='r6-missed-buy-server-evidence-v1'||e.accountRevision!==decision.revision||
    e.symbol!==candidate.symbol||e.session!==opening?.date||e.sourceSessionDate!==decision.sourceSessionDate||
    e.complete!==true||requiredFlags.some(key=>e[key]!==true))return null;
 const prices=Array.isArray(opening?.prices)?opening.prices.filter(row=>row?.symbol===candidate.symbol):[];
 const quotes=Array.isArray(opening?.nativeQuotes)?opening.nativeQuotes.filter(row=>row?.symbol===candidate.symbol):[];
 const price=prices.length===1?prices[0]:null,quote=quotes.length===1?quotes[0]:null;
 const stamp=Date.parse(quote?.sourceObservedAt);
 if(!openingPlan||openingPlan.providerVerified!==true||openingPlan.date!==opening.date||
    openingPlan.sourceSessionDate!==decision.sourceSessionDate||!price||!quote||quote.date!==opening.date||
    quote.asOf!==opening.date||quote.nativeQualified!==true||quote.nativeUnitsQualified!==true||
    quote.tradeObserved!==true||!Number.isFinite(stamp)||stamp>now.getTime()||now.getTime()-stamp>120000||
    quote.open!==price.open||price.open!==price.observedPrice||!positive(price.open)||!positive(quote.low)||
    quote.low>Math.min(quote.open,quote.close)||!e.currentQuoteFresh||!e.currentEventClear)return null;
 const history=Array.isArray(e.interveningDailyEvidence)?e.interveningDailyEvidence:[];
 if(!history.length||history.length>4)return null;
 let previous='';
 for(const row of history){
  if(!date(row?.date)||row.date<=candidate.openingDate||row.date>=opening.date||row.date<=previous||
     row.symbol!==candidate.symbol||row.rank<1||row.rank>6||row.member!==true||row.evidenceComplete!==true||
     row.stockReturnCents<=row.spyReturnCents||row.sellRuleTrendClear!==true||row.sellRulePriceClear!==true||
     !positive(row.lowCents)||BigInt(Math.trunc(row.lowCents))*10n<=BigInt(Math.trunc(candidate.originalOpeningPrice*100))*9n)return null;
  previous=row.date;
 }
 const allocation=e.allocation;
 if(!allocation||allocation.complete!==true||!whole(allocation.freshAllowedShares)||!whole(allocation.freshShares)||
    allocation.freshShares>candidate.originalApprovedShares||allocation.freshShares>allocation.freshAllowedShares||
    !positive(allocation.allInCents)||allocation.allInCents>Math.trunc(candidate.originalOpeningPrice*100)||
    !Number.isSafeInteger(allocation.executableCashCents)||allocation.executableCashCents<allocation.allInCents*allocation.freshShares||
    !Number.isSafeInteger(allocation.qqqBufferCents)||allocation.qqqBufferCents<0)return null;
 return {price,quote,history,allocation};
}
export function r6MissedBuyCandidateIdentity(candidate){return hash({
 symbol:candidate?.symbol,sleeve:candidate?.sleeve,originalOrderIds:candidate?.originalOrderIds,sourceDate:candidate?.sourceDate,openingDate:candidate?.openingDate,
 issuedAt:candidate?.issuedAt,originalOpeningPrice:candidate?.originalOpeningPrice,
 originalApprovedShares:candidate?.originalApprovedShares,issuanceIdentity:candidate?.issuanceIdentity,
 nativeOpeningIdentity:candidate?.nativeOpeningIdentity,formationIdentity:candidate?.formationIdentity
});}
export function createR6MissedBuySecondChanceIntent({candidate,account,decision,opening,openingPlan,serverEvidence,confirmation,now=new Date()}={}){
 const fail=(status,reason)=>output(status,reason,{candidate:candidate||null});
 if(!candidate||!ticker(candidate.symbol)||!date(candidate.sourceDate)||!date(candidate.openingDate)||
    !date(candidate.expiresAtOpening)||!whole(candidate.originalApprovedShares)||!positive(candidate.originalOpeningPrice)||
    !candidate.issuanceIdentity||!candidate.nativeOpeningIdentity||!candidate.formationIdentity)
   return fail('WAIT','The retained original offer is incomplete.');
 if(!account||account.contract!=='c1-private-account-v1'||!Number.isSafeInteger(account.revision)||
    decision?.current!==true||decision.revision!==account.revision||decision.sourceSessionDate!==serverEvidence?.sourceSessionDate||
    opening?.date===candidate.openingDate||!date(opening?.date)||opening.date>=candidate.expiresAtOpening)
   return fail('WAIT','The current authenticated account and later regular-session review are required.');
 const evidence=currentOpeningEvidence({candidate,decision,opening,openingPlan,serverEvidence,now});
 if(!evidence)return fail('WAIT','Complete intervening price, rank, protection, event, allocation and current-opening evidence is required.');
 const identity=r6MissedBuyCandidateIdentity(candidate);
 if(!ownerConfirmation(confirmation,candidate,account,now))
   return output('NEEDS_OWNER_CONFIRMATION','Fresh checks pass. Confirm that this exact original offer had no full or partial fill and no broker order pending.',{candidate,reviewIdentity:hash({identity,accountRevision:account.revision,openingDate:opening.date,evidence}),requiredConfirmation:{candidateIdentity:identity,accountRevision:account.revision,openingDate:opening.date},quote:evidence.price.open});
 const intentId=hash({identity,accountRevision:account.revision,openingDate:opening.date,confirmation:confirmation.confirmedAt,evidence});
 return output('READY_FOR_MANUAL_RECHECK','Owner confirmation is bound to the retained offer and current account revision. No order has been placed; recheck the displayed current price and cash before manually trading.',{
  candidate,reviewIdentity:hash({identity,accountRevision:account.revision,openingDate:opening.date,evidence}),
  intent:Object.freeze({contract:'r6-missed-buy-second-chance-intent-v1',id:intentId,symbol:candidate.symbol,sleeve:candidate.sleeve,originalOrderIds:candidate.originalOrderIds,
   originalSourceDate:candidate.sourceDate,originalOpeningDate:candidate.openingDate,laterReviewDate:opening.date,
   originalApprovalProofId:candidate.formationIdentity,nativeOpeningIdentity:candidate.nativeOpeningIdentity,
   originalOpeningPrice:candidate.originalOpeningPrice,originalApprovedShares:candidate.originalApprovedShares,
   freshAllowedShares:evidence.allocation.freshAllowedShares,freshShares:evidence.allocation.freshShares,
   allInCents:evidence.allocation.allInCents,accountRevision:account.revision,reviewIdentity:hash({identity,accountRevision:account.revision,openingDate:opening.date,evidence}),
   state:'MANUAL_ONLY',tradeAuthorized:false,recordingOnly:true}),
  quote:evidence.price.open
 });
}
export function validateR6MissedBuySecondChanceIntent({intent,account,opening,now=new Date()}={}){
 if(!intent||intent.contract!=='r6-missed-buy-second-chance-intent-v1'||intent.tradeAuthorized!==false||
    intent.recordingOnly!==true||intent.state!=='MANUAL_ONLY'||!account||
    intent.accountRevision!==account.revision||intent.laterReviewDate!==opening?.date||
    !date(intent.laterReviewDate)||!positive(intent.allInCents)||!whole(intent.freshShares)||
    intent.freshShares>intent.originalApprovedShares)return output('WAIT','The manual-only intent is stale or malformed.');
 const stamp=Date.parse(opening?.observedAt||'');
 if(!Number.isFinite(stamp)||stamp>now.getTime()||now.getTime()-stamp>120000)return output('WAIT','The current opening evidence has expired; recheck before any manual action.');
 return output('READY_FOR_MANUAL_RECHECK','The exact manual-only intent is current. A broker fill must be entered separately and will be checked against this intent.',{intent});
}
