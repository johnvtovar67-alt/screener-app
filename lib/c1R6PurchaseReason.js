import {readC1CurrentEventEvidence} from './c1CurrentEventEvidence';
import {c1EntryReviewText} from './c1EntryReview';

// Display only. The simulator's account-stock-cooldown skip also covers
// non-loss prohibitions. It cannot establish a completed investment.
export const R6_UNRESOLVED_PURCHASE='The account check did not clear. Refresh to verify the purchase restriction.';

export function r6BlockedPurchaseReason(plan,symbol){
 if(plan.cashAccountingStatus==='review-required')return c1EntryReviewText([{reason:'broker-cash-history-review-required'}]).why;
 if(plan.brokerageCashCurrent===false){
  if(plan.brokerageCashStatus==='stale')return 'The saved brokerage cash is from a previous day. Update Brokerage Cash before a new purchase.';
  if(plan.brokerageCashStatus==='Core-activity-review')return 'Core activity requires a new brokerage cash check.';
  return 'Current brokerage cash is unverified. Update Brokerage Cash before a new purchase.';
 }
 if(plan.brokerageCashCurrent===true&&plan.executableCash===0)return 'No verified brokerage cash is available for a purchase.';
 const code=plan.accountPolicy?.purchaseBlocks?.[symbol];
 if(code==='account-allocation-whole-share-limit')return 'The allocation cannot fund one whole share.';
 if(code==='account-allocation-trade-size-limit')return 'The allocation cannot fund the minimum trade size.';
 if(code==='brokerage-cash-insufficient')return 'Verified brokerage cash is insufficient for this purchase.';
 if(code==='entry-gap-limit')return 'The opening price gap exceeded the entry limit.';
 if(!code||code==='account-stock-cooldown')return R6_UNRESOLVED_PURCHASE;
 return c1EntryReviewText([{reason:code}]).why;
}

// Only a unique, provider-verified event from this exact opening may supply
// details. A missing receipt must never imply a known corporate event.
export function r6OpeningEventReason(plan,opening,symbol,failedEvent){
 const generic=failedEvent?'The opening company event check did not clear. No new purchase.':null;
 if(!opening||opening.date!==plan.date||opening.receipt?.observedAt!==plan.observedAt||
    !Array.isArray(opening.currentEventEvidence)||!plan.observedAt)return generic;
 const rows=opening.currentEventEvidence.filter(row=>row?.symbol===symbol);
 const risk=rows.length===1?rows[0]:null;
 const state=readC1CurrentEventEvidence(risk,new Date(plan.observedAt));
 if(state==='UNVERIFIED')return 'The opening company event check was incomplete. No new purchase.';
 if(state!=='VERIFIED_BLOCKED')return generic;
 const earnings=risk.earningsDate,days=risk.daysToEarnings;
 if(Number.isInteger(days)&&days>=-1&&days<=2&&/^\d{4}-\d{2}-\d{2}$/.test(earnings)&&
    Date.parse(earnings+'T00:00:00Z')-Date.parse(plan.date+'T00:00:00Z')===days*86400000){
  return 'Earnings dated '+earnings+' block new purchases through '+new Date(Date.parse(earnings+'T00:00:00Z')+86400000).toISOString().slice(0,10)+'. Later reviews require fresh checks.';
 }
 return 'A verified company event blocks new purchases.';
}
