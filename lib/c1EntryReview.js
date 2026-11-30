// Presentation of recorded account-gate outcomes; never generates an order.
const messages={
 'account-active-exit':['An active account Sell blocks buying or adding this stock through every allocation.','Complete and record the protective exit before a later independently qualified entry.'],
 'account-stock-cooldown':['The completed investment triggered an account-wide stock cooldown.','The stock-specific exchange-session cooldown expires and current entry checks pass.'],
 'account-policy-unverified':['Completed account investment evidence is incomplete; new purchases are paused.','Reconcile the missing actual holding-period evidence.'],
 'account-exposure-unverified':['Account-wide exposure cannot be verified from current marks and issuer/sector evidence.','Refresh complete current account exposure evidence.'],
 'account-position-limit':['The account already has four distinct Swing stocks.','A completed exit releases account capacity and a current stock qualifies.'],
 'account-issuer-limit':['Another account holding occupies the issuer limit.','Issuer exposure returns within the existing account limit.'],
 'account-sector-position-limit':['The account sector-position limit blocks this stock.','A completed sale releases sector capacity.'],
 'account-concentration-limit':['The account position or aggregate sector exposure limit blocks this quantity.','A qualifying whole-share quantity fits the unchanged exposure limits.'],
 'operational-risk-baseline-decision-required':['The operational portfolio-risk reference requires the explicit owner decision before fresh purchases.','Settle the documented risk-baseline decision; existing exits and recorded ownership remain intact.'],
 'event-verification-unavailable':['Current event verification is incomplete; purchases remain paused.','Refresh for complete current earnings, acquisition and company-news verification.'],
 'current-material-event-block':['A verified current company event blocks new capital.','The existing event restriction must clear on a verified refresh.'],
 'recorded-exit-required':['The existing C1 sell-before-replacement sequence is not complete.','Execute the listed sale at Schwab and record the actual fill, then refresh the existing Buy/Add review.'],
 'recent-momentum-entry-blocked':['Recent price momentum and MACD do not clear the Buy/Add gate.','Recent momentum recovers and all existing entry checks pass.'],
 'recent-momentum-entry-evidence-unavailable':['Verified recent-momentum history is unavailable; fresh capital is paused.','Six consecutive accepted adjusted closes and current completed-session MACD are available.'],
 'recent-momentum-entry-blocked-at-open':['The originating completed-session momentum or verified opening evidence does not clear the Buy/Add gate.','Refresh for verified evidence; the next eligible entry must pass every existing safeguard.'],
 'position-limit':['All three position slots are allocated to existing holdings and higher-ranked C1 buys.','A slot becomes available and this stock remains eligible.'],
 'portfolio-cooldown':['The portfolio loss-control pause is active.','The existing cooldown ends and entry checks pass.'],
 'sector-position-limit':['The sector already has the maximum number of positions.','Sector exposure has room within the existing limit.'],
 'issuer-concentration-limit':['The issuer concentration limit blocks this entry.','Issuer exposure falls within the existing limit.'],
 'entry-gap-limit':['The opening gap exceeds the C1 entry limit.','A later session passes the opening-gap check.'],
 'entry-invalidated-at-open':['The opening price breached the entry stop.','A later C1 signal and opening price pass the stop check.'],
 'existing-stop-or-exit':['An existing stop or pending risk exit blocks adding.','The exit condition is resolved; no averaging down into a triggered stop.'],
 'trade-size-limit':['Sizing limits leave less than the minimum permitted trade.','A qualifying quantity fits the existing cash and exposure limits.'],
 'whole-share-limit':['The permitted amount is too small for one whole share.','A qualifying whole share fits the permitted amount.'],
 'insufficient-cash':['Refresh the purchase funding review; historical sleeve cash is not a brokerage funding limit.','Refresh with current Schwab cash available to trade; all entry and allocation checks must still pass.'],
 'brokerage-cash-insufficient':['C1 qualifies this stock, but available brokerage cash is insufficient for a new purchase.','Update the current broker balance or record completed C1 sale proceeds, then refresh the execution review.'],
 'brokerage-cash-missing':['C1 qualifies this stock, but a current brokerage cash balance is required before a new purchase.','Enter the actual brokerage cash in My Portfolio.'],
 'brokerage-cash-stale':['C1 qualifies this stock, but the brokerage cash balance needs an update before a new purchase.','Update brokerage cash in My Portfolio.'],
 'brokerage-cash-invalid':['C1 qualifies this stock, but a valid current brokerage cash balance is required before a new purchase.','Update brokerage cash in My Portfolio.'],
 'brokerage-cash-Core-activity-review':['A Core holding changed after the last brokerage cash observation; new purchases are paused.','Update actual brokerage cash after the Core change, then refresh the review.'],
 'broker-cash-history-review-required':['Current brokerage cash and the reviewed account activity do not reconcile; new purchases are paused.','Review dated transfers, Core activity and other cash movements in Account settings.'],
 'portfolio-allowance-block':['The portfolio exposure check blocked this entry.','Exposure returns within the existing limits.'],
 'portfolio-contribution-gate':['The portfolio contribution check blocked this entry.','The existing contribution check passes.'],
 'target-complete':['The recorded purchase target is complete.','No addition is needed toward that target.'],
 'purchase-target-missing':['No saved purchase target or partial-entry record is available.','The screener needs the original target or recorded partial-entry history to calculate a remainder.'],
 'not-in-entry-queue':['Not in the current C1 entry queue.','Qualifies for a future C1 entry queue and passes opening checks.'],
 'completion-closed':['A sale closed the previous purchase-completion plan.','A separate qualifying C1 entry is required.'],
 'already-held':['This allocation already holds the stock.','Only a qualified, recorded remainder can be added.'],
 'universe-removal':['The stock left the observed C1 entry universe.','Entry-universe eligibility is restored.'],
 'delisted':['The stock is marked delisted.','No new purchase is proposed.']
};
export function c1EntryReviewText(reviews=[],context){
 const reasons=[...new Set(reviews.map(r=>r.reason))];
 if(!reasons.length)return {why:'No detailed entry-check result is available.',next:'Refresh for the account opening review.'};
 const rows=reasons.map(reason=>reason==='purchase-target-missing'&&context?.stage==='full'?messages['target-complete']:messages[reason]||['An entry check did not approve a quantity.','Refresh for a complete account review.']);
 return {why:[...new Set(rows.map(r=>r[0]))].join(' '),next:[...new Set(rows.map(r=>r[1]))].join(' ')};
}

export function c1WatchPresentation({rows=[],plan,ready=false,waitingReason}={}){
 const reviews=rows.map(row=>({row,review:row.screenReview|| (ready?c1EntryReviewText((plan?.entryReviews||[]).filter(r=>r.symbol===row.symbol)):{why:waitingReason||'Opening review unavailable.',next:'Refresh for the account opening review.'})}));
 const shared=reviews.length>0&&reviews.every(r=>r.review.why===reviews[0].review.why&&r.review.next===reviews[0].review.next)?reviews[0].review:null;
 return {shared,rows:reviews.map(({row,review},index)=>{
  const e=row.entryEvidence||{};
  return {symbol:row.symbol,priority:index+1,sector:e.sector||'Sector unavailable',momentum:Number.isFinite(e.momentumScore)&&e.momentumScore>=0&&e.momentumScore<=100?e.momentumScore.toFixed(1)+'/100':'Unavailable',close:Number.isFinite(e.close)&&e.close>0?'$'+e.close.toFixed(2):'Unavailable',review};
 })};
}

// Stock ratings and account instructions have different sources. Ratings never
// create quantities; those come only from the current checked order list.
export function c1OpportunityPresentation({decision,buys=[],plan,ready=false,waitingReason}={}){
 // Explain the existing cash authority and recorded review outcomes only.
 const cashReviews=[...(plan?.entryReviews||[]),...(plan?.cashBlockedOrders||[])].filter(review=>
  ['insufficient-cash','brokerage-cash-insufficient'].includes(review.reason));
 const cashReason=decision?.brokerageCashCurrent===false?
  (decision.brokerageCashReason||'Update Brokerage Cash with the current broker balance before a new C1 purchase.'):
  cashReviews.length?c1EntryReviewText(cashReviews).why:
  decision?.brokerageCashCurrent===true&&decision.brokerageCash===0&&decision.executableCash===0?
  'Schwab cash available to trade is zero; new purchases are paused.':
  null;
 if(!decision?.current||decision.accountMismatch)return {tiles:[],watch:[],cashReason};
 const rows=decision.opportunities||[],tiles=[],watch=[];
 for(const row of rows){
  if(!['Buy','Strong Buy'].includes(row.rating)){watch.push(row);continue;}
  const position=decision.positions.find(p=>p.symbol===row.symbol);
  const order=ready?buys.find(o=>o.symbol===row.symbol):null;
  const entryReviews=(plan?.entryReviews||[]).filter(r=>r.symbol===row.symbol);
  const capacityReview=plan?.additionalSwingCapacity?.reviews?.find(r=>r.symbol===row.symbol&&!['Buy','Strong Buy'].includes(r.rating));
  const reviews=[...entryReviews,...(plan?.cashBlockedOrders||[]).filter(review=>review.symbol===row.symbol)];
  const full=position&&(position.entryContext?.stage==='full'||(entryReviews.length>0&&entryReviews.every(r=>r.reason==='target-complete')));
  let action,detail,next=c1EntryReviewText(reviews,position?.entryContext).next;
  if(position?.action==='Exit candidate'||position?.exits?.length){action='Review exit';detail='An existing exit takes priority. See Portfolio actions.';}
  else if(position?.action==='Review'&&!(order&&position.weeklyHoldingPolicy?.engine==='c1-r6-feasible-weekly-retain-six-v1'&&position.weeklyHoldingPolicy.freshAddChecked===true)){action='Review';detail=position.reason||'Recent momentum needs review; no addition is authorized.';}
  else if(order){action=position?'Add':'Buy';detail=`${action} ${order.shares} ${order.shares===1?'share':'shares'}.`;}
  else if(full){action='Hold';detail='Full position — no additional purchase.';next=messages['target-complete'][1];}
  else {
   action=position?'Hold':'No purchase';
   const cashReview=reviews.filter(review=>review.reason==='insufficient-cash'||String(review.reason||'').startsWith('brokerage-cash-'));
   const allSlotsAllocated=ready&&!plan?.additionalSwingCapacity&&!position&&decision.positions.filter(p=>p.action!=='Exit candidate'&&!p.exits?.length).length>=3;
   next=capacityReview?capacityReview.next:plan?.additionalSwingCapacity?.unavailableReason?'Refresh the existing Buy qualification and opening verification.':allSlotsAllocated?messages['position-limit'][1]:decision.brokerageCashCurrent===false?(messages['brokerage-cash-'+decision.brokerageCashStatus]?.[1]||messages['brokerage-cash-missing'][1]):cashReview.length?c1EntryReviewText(cashReview,position?.entryContext).next:next;
   detail=capacityReview?capacityReview.reason:plan?.additionalSwingCapacity?.unavailableReason?plan.additionalSwingCapacity.unavailableReason:allSlotsAllocated?'All three C1 position slots are currently allocated.':decision.brokerageCashCurrent===false||decision.brokerageCashCurrent===true&&decision.brokerageCash===0&&decision.executableCash===0?cashReason:cashReview.length?c1EntryReviewText(cashReview,position?.entryContext).why:ready?c1EntryReviewText(reviews,position?.entryContext).why:(waitingReason||'Refresh for current account and opening checks.');
  }
  tiles.push({...row,accountAction:action,detail,next,order:order&&['Add','Buy'].includes(action)?order:null});
 }
 return {tiles,watch,cashReason};
}
