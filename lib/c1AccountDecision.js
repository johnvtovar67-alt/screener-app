import {c1PortfolioStopFields,c1ProjectedStopFields} from './c1PortfolioStopEvidence';
import {c1EntryReviewText} from './c1EntryReview';
import {c1PositionContextExplanation} from './c1PositionContext';
import {C1_ACCOUNT_MOMENTUM_EXIT_POLICY,C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {latestCompletedMarketSessionDay,marketSessionDistance} from './marketSession';
import {c1CashAvailability} from './c1BrokerageCash';
import {c1RecentMomentumNeedsReview,c1RecentMomentumExplanation,c1RecentMomentumIntradayExplanation} from './c1RecentMomentumLivePolicy';
import {resolveC1AccountActions,c1AccountPolicyActive,applyC1AccountActionsToPlan} from './c1AccountActions';
import {c1PublicationStatus} from './c1PublicationStatus';

const explanations={
 'recent-momentum-deterioration':'Recent 1-, 3- and 5-session deterioration with MACD confirmation persisted for three completed sessions. Exit at the next regular-session open.',
 'r6-reserve-requalification':'The reserve did not qualify for an ordinary R6 assignment. Exit remaining Swing shares at the next verified opening.',
 'r6-trend-invalidation':'Two consecutive held closes were below the 20-session average and trailed SPY over 20 sessions. Exit the remaining Swing shares at the next verified opening.',
 'r6-first-close-exit':'The latest verified close was below the 20-session average and the stock return trailed SPY over the same 20 sessions. Exit the remaining Swing shares at the next regular opening.',
 'r6-first-week-reversal':'During the first five sessions, the verified close was at least 5% below the highest close since entry and below the 10-session average. Exit the remaining Swing shares at the next regular opening.',
 'recent-momentum-profit-protection':'Latched profit protection confirmed recent deterioration or meaningful verified peak-gain giveback for two completed sessions. Exit at the next regular-session open.',
 'rank-deterioration':'Momentum rank has fallen outside the C1 holding range after the minimum holding period.',
 'early-rank-deterioration':'Momentum rank finished outside the top nine for three consecutive completed sessions. Exit at the next regular-session open.',
 'profit-rank-deterioration':'Profit protection is armed and momentum rank finished outside the top six for two consecutive completed sessions. Exit at the next regular-session open.',
 'portfolio-drawdown-stop':'The C1 portfolio loss limit has triggered; the exit signal requires action, not an assumed Schwab order.',
 'initial-stop':'The original C1 stop has triggered; the exit signal requires action, not an assumed Schwab order.',
 'verified-current-stop':'A verified current quote reached the recorded stop; confirm the broker stop or execute the protective exit. No fill is assumed.',
 'universe-removal':'The position has left the observed C1 index universe.',
 'time-stop':'The C1 holding-time limit has been reached.'
};
const earlyStartOf=rule=>Number.isFinite(rule?.earlyStart)?rule.earlyStart:C1_ACCOUNT_MOMENTUM_EXIT_POLICY.earlyRankExitStartSessions;
function historicalPriceText(history){
 if(history?.contract!=='c1-historical-price-evidence-v1')return null;
 return `${history.complete?'Since purchase':'Available history since purchase'}: ${history.closesAboveEntry} completed closes above average cost, ${history.closesBelowEntry} below, and ${history.closesAtEntry} at cost; recorded peak $${history.high.toFixed(2)}.${history.complete?'':` ${history.sessionsObserved} of ${history.expectedSessions} sessions are available.`}`;
}
function momentumProtectionText(rules=[]){
 const rule=rules.find(r=>r.heldSessions>=earlyStartOf(r)&&r.heldSessions<(Number.isFinite(r.earlyEnd)?r.earlyEnd:C1_ACCOUNT_MOMENTUM_EXIT_POLICY.earlyRankExitEndSessions)&&r.rankVerified!==false);
 if(!rule)return null;
 return rule.profitProtectionArmed
  ?`Profit protection is armed after a peak gain of ${rule.peakGainPct.toFixed(2)}%. Rank must finish outside the top ${rule.profitThreshold} for ${rule.profitConfirmations} consecutive completed sessions; current streak: ${rule.profitStreak} of ${rule.profitConfirmations}.`
  :`Early momentum protection is active. Rank must finish outside the top ${rule.earlyThreshold} for ${rule.earlyConfirmations} consecutive completed sessions; current streak: ${rule.earlyStreak} of ${rule.earlyConfirmations}.`;
}
// Explain the actual account model state; never infer original recommendation
// provenance from current index coverage or manufacture a momentum rank.
export function c1AccountHoldingExplanation(position,sourceSessionDate,displayPrice){
 const rules=position.reviewRules||[],parts=[];
 const recent=c1RecentMomentumExplanation(position);if(recent)parts.push(recent);
 const intraday=c1RecentMomentumIntradayExplanation(position);if(intraday)parts.push(intraday);
 const marks=[...new Set(rules.map(r=>r.close).filter(p=>Number.isFinite(p)&&p>0))];
 const close=marks.length===1?marks[0]:null,basis=position.avgCost??position.totalCost/position.shares;
 if(Number.isFinite(displayPrice)&&displayPrice>0){
  const change=Number.isFinite(basis)&&basis>0?(displayPrice/basis-1)*100:null;
  if(change!==null)parts.push(`${change>=0?'Up':'Down'} ${Math.abs(change).toFixed(2)}% from average cost at the displayed price of $${displayPrice.toFixed(2)}.`);
  const stops=[...new Set(position.stops.map(s=>s.price).filter(p=>Number.isFinite(p)&&p>0))].sort((a,b)=>a-b);
  if(stops.length)parts.push(`Recorded ${stops.length===1?'stop':'stops'}: ${stops.map(p=>'$'+p.toFixed(2)).join(', ')}. ${stops.some(p=>displayPrice<=p)?'Displayed price is at or below a recorded stop. Check the current broker quote and any stop execution immediately.':'Displayed price remains above the recorded stop levels.'}`);
  else parts.push('No recorded stop is available; refresh the account.');
  if(position.exits.length)parts.push([...new Set(position.exits.map(e=>explanations[e.reason]||'An exit condition has triggered.'))].join(' '));
  if(position.stopTriggerEvidence){const e=position.stopTriggerEvidence;parts.push(`Model-recorded low on ${e.date}: $${e.low.toFixed(2)}, at or below the $${e.stop.toFixed(2)} stop. A subsequent recovery does not clear the exit signal. No Schwab execution is assumed.`);}
  else if(position.action==='Exit candidate')parts.push('An exit is queued in the opening plan. Review the checked position actions.');
  if(position.action==='Add candidate')parts.push('An addition is in the opening plan. Review the checked buy quantity.');
  else if(position.entryReviews?.length)parts.push('Addition review: '+c1EntryReviewText(position.entryReviews,position.entryContext).why);
  parts.push(`Momentum review: ${sourceSessionDate}.`);
  if(position.holdingRank)parts.push([...new Set(Object.values(position.holdingRank).map(r=>r.eligible?`Rank ${r.rank} of ${r.eligibleCount}.`:'Outside the eligible holding range.'))].join(' '));
  else if(position.inheritedRiskOnly)parts.push('Momentum rank unavailable.');
  const age=[...new Set(rules.filter(r=>Number.isFinite(r.heldSessions)&&Number.isFinite(r.minimumHold)).map(r=>`${r.heldSessions} of ${r.minimumHold} trading sessions completed as of that review.`))];
  const protection=momentumProtectionText(rules);if(protection)parts.push(protection);
  parts.push(...age,'The recorded stop and portfolio loss limit remain active. Confirmed momentum deterioration can override the 30-session hold.');
  const context=c1PositionContextExplanation(position.entryContext,position.shares);if(context)parts.push(context);
  const historyText=historicalPriceText(position.historicalPriceEvidence);if(historyText)parts.push(historyText);
  return parts.join(' ');
 }
 if(close!==null&&Number.isFinite(basis)&&basis>0){
  const change=(close/basis-1)*100;
  parts.push(`${change>=0?'Up':'Down'} ${Math.abs(change).toFixed(2)}% from average cost at the ${sourceSessionDate} close.`);
 }
 if(position.exits.length)parts.push([...new Set(position.exits.map(e=>explanations[e.reason]||'An exit condition has triggered.'))].join(' '));
 else parts.push(`No exit is queued as of ${sourceSessionDate}.`);
 const context=c1PositionContextExplanation(position.entryContext,position.shares);
 if(context)parts.push(context);
 if(position.inheritedRiskOnly&&!position.holdingRank){
  parts.push('A verified momentum review is not available for this holding. Its price and recorded stops are still monitored; unavailable ranking is not a sell signal.');
 }else{
  if(position.holdingRank){
   const ranks=Object.values(position.holdingRank),labels=[...new Set(ranks.map(r=>r.eligible?`rank ${r.rank} of ${r.eligibleCount}`:'outside the eligible holding range'))];
   parts.push(`Momentum review against the dated index reference: ${labels.join('; ')}.`);
  }
 }
 const protection=momentumProtectionText(rules);if(protection)parts.push(protection);
 const descriptions=[...new Set(rules.filter(r=>Number.isFinite(r.heldSessions)&&Number.isFinite(r.minimumHold)).map(r=>r.heldSessions<r.minimumHold?
   `${r.heldSessions} of ${r.minimumHold} trading sessions have elapsed. Confirmed momentum deterioration can trigger an earlier exit from session ${earlyStartOf(r)}.`:
   `The ${r.minimumHold}-session minimum has elapsed; the rank-exit rule checks for a fall outside the top ${r.exitBuffer}.`))];
 parts.push(...descriptions);
 const stops=[...new Set(position.stops.map(s=>s.price).filter(p=>Number.isFinite(p)&&p>0))].sort((a,b)=>a-b);
 if(stops.length)parts.push(`Recorded ${stops.length===1?'stop':'stops'}: ${stops.map(p=>'$'+p.toFixed(2)+(close!==null?` (${(Math.abs(close-p)/close*100).toFixed(2)}% ${p<=close?'below':'above'} the latest close)`:'' )).join(', ')}. Stops and portfolio loss limits apply even during the minimum holding period.`);
 else parts.push('No recorded stop price is available; refresh the account before using a stop level.');

 if(marks.length===1)parts.push(`Latest account close: $${marks[0].toFixed(2)} (${sourceSessionDate}).`);
 const historyText=historicalPriceText(position.historicalPriceEvidence);if(historyText)parts.push(historyText);
 return parts.join(' ');
}
// Both views consume these rows. They never calculate a separate position
// action from the legacy broad screener or its model portfolio weights.
export function buildC1AccountDecision({continued,sourceHash,revision,now=new Date(),positionContext=[],brokerageCash,records=[],intradayActivity,brokerCashAuthority=false}={}) {
 if(continued?.contract!=='c1-actual-account-continuation-v1'||!sourceHash||!Number.isSafeInteger(revision))throw new Error('Continued account and input identity required');
 const current=continued.sourceSessionDate===latestCompletedMarketSessionDay(now),positions=new Map(),candidates=new Map();
 for(const [sleeve,run] of Object.entries(continued.sleeves)){
  const book=continued.books[sleeve];
  for(const [symbol,p] of Object.entries(book.positions)){
   if(!positions.has(symbol))positions.set(symbol,{symbol,shares:0,totalCost:0,openedAt:p.openedAt,exits:[],stops:[],reviewRules:[]});
   const row=positions.get(symbol),model=run.openPositions.find(m=>m.symbol===symbol);
   const recent=(run.recentMomentumDecisions||[]).findLast(r=>r.date===continued.sourceSessionDate&&r.symbol===symbol&&r.phase==='close-holding');
   if(recent)(row.recentMomentumReviews??=[]).push({sleeve,sourceSessionDate:recent.sourceSessionDate,available:recent.available,entryAllowed:recent.entryAllowed,exitReason:recent.exitReason,state:recent.state,metrics:recent.metrics,limitations:recent.limitations});
   row.inheritedRiskOnly=row.inheritedRiskOnly===true||model?.inheritedRiskOnly===true;row.shares+=p.shares;row.totalCost+=p.shares*p.avgCost;row.openedAt=row.openedAt<p.openedAt?row.openedAt:p.openedAt;
   row.stops.push({sleeve,shares:p.shares,price:model?.stopPrice??null});
   const config=run.config||C1_FROZEN_OPTIONS[sleeve];
   row.reviewRules.push({sleeve,heldSessions:marketSessionDistance(p.openedAt,continued.sourceSessionDate),minimumHold:config?.rankedMinimumHoldSessions,exitBuffer:config?.rankedExitBuffer,close:model?.lastPrice??null,
    ...(model?.rankSelectionPolicy?{rankSelectionPolicy:model.rankSelectionPolicy}:{}),
    earlyStart:config?.earlyRankExitStartSessions,earlyEnd:config?.earlyRankExitEndSessions,earlyThreshold:config?.earlyRankExitThreshold,earlyConfirmations:config?.earlyRankExitConsecutiveSessions,earlyStreak:model?.earlyRankExitStreak??0,verifiedRank:Number.isSafeInteger(model?.lastC1Rank)?model.lastC1Rank:null,eligibleCount:model?.lastC1EligibleCount??null,
    profitThreshold:config?.profitRankExitThreshold,profitConfirmations:config?.profitRankExitConsecutiveSessions,profitStreak:model?.profitRankExitStreak??0,profitProtectionArmed:model?.profitProtectionArmed===true,peakGainPct:model?.peakGainPct??0,rankVerified:model?.rankVerified!==false,
    historicalPriceEvidence:model?.historicalPriceEvidence||null});
  }
  for(const [index,order] of run.pendingDecisions.entries()){
   if(order.side==='sell'&&positions.has(order.symbol)){
    const held=run.openPositions.find(position=>position.symbol===order.symbol);
    positions.get(order.symbol).exits.push({sleeve,shares:book.positions[order.symbol]?.shares||0,reason:order.reason,
     ...c1PortfolioStopFields(held,order.symbol,sleeve,order.reason)});
   }
   if(order.side==='buy'&&!['MSTR','SCHW'].includes(order.symbol)){
    if(!candidates.has(order.symbol))candidates.set(order.symbol,{symbol:order.symbol,priority:index,sleeves:[],entryEvidence:{momentumScore:Number.isFinite(order.signal?.researchFactors?.momentumPercentile)?order.signal.researchFactors.momentumPercentile:null,sector:order.sector||null,close:Number.isFinite(order.signal?.price)?order.signal.price:null}});
    const row=candidates.get(order.symbol);row.priority=Math.min(row.priority,index);row.sleeves.push(sleeve);
   }
  }
 }
 const rows=[...positions.values()].map(p=>({...p,entryContext:positionContext.find(c=>c.symbol===p.symbol)||null,holdingRank:continued.holdingRankings?.[p.symbol]||null,historicalPriceEvidence:continued.holdingPriceHistory?.[p.symbol]||null})).map(p=>({...p,avgCost:p.totalCost/p.shares,
  action:current?(p.exits.length?'Exit candidate':c1RecentMomentumNeedsReview(p)?'Review':p.inheritedRiskOnly&&!p.holdingRank?'Price/stop review':'Hold'):'Refresh required',
  reason:!current?'Refresh the dated C1 account analysis.':c1AccountHoldingExplanation(p,continued.sourceSessionDate)}));
 const decision={contract:'c1-account-decision-v1',decisionId:`${sourceHash}:${revision}`,revision,sourceSessionDate:continued.sourceSessionDate,current,
  status:current?'account-analysis':'stale',...(continued.nonCashAdoptions?.length?{nonCashAdoptions:continued.nonCashAdoptions}:{}),positions:rows,opportunities:current?[...candidates.values()].sort((a,b)=>a.priority-b.priority||a.symbol.localeCompare(b.symbol)):[],
  requiredOpeningSymbols:[...new Set(['SPY','QQQ',...rows.map(p=>p.symbol),...Object.values(continued.sleeves).flatMap(r=>r.pendingDecisions.map(o=>o.symbol))])],
  // Original accounts keep their compatibility contract. Approved corrected
  // accounts publish brokerage cash as their sole current cash balance.
  ...c1CashAvailability({strategyCash:continued.actualCash,brokerageCash,records,intradayActivity,now,brokerCashAuthority}),executable:false,
  explanation:'Completed-session C1 analysis of your actual account. Entry candidates must pass next-opening price, cash and concentration checks before becoming orders.'};
 if(!c1AccountPolicyActive(continued.accountPolicy))return decision;
 const accountPolicy=continued.accountPolicy,decisionId=decision.decisionId+':'+accountPolicy.identity;
 const resolved=resolveC1AccountActions({positions:decision.positions,orders:decision.positions.flatMap(p=>p.exits.map(exit=>({...exit,symbol:p.symbol,side:'sell'}))),accountPolicy,decisionId});
 return {...decision,decisionId,actionVersion:decisionId,accountPolicy,accountActions:resolved.accountActions,activeExitSymbols:resolved.activeExitSymbols,
  opportunities:accountPolicy.complete===true?decision.opportunities.filter(row=>!resolved.blockedSymbols.includes(row.symbol)):[]};
}
export function c1AccountPositionDecision(decision,symbol,displayPrice){
 if(decision?.contract!=='c1-account-decision-v1')return null;
 const row=decision.positions.find(p=>p.symbol===symbol);
 if(!row)return null;
 const displayed=decision.current&&Number.isFinite(displayPrice)&&displayPrice>0;
 const stopReview=displayed&&row.stops.some(s=>Number.isFinite(s.price)&&s.price>0&&displayPrice<=s.price);
 return {action:stopReview&&!row.exits.length&&row.action!=='Exit candidate'?'Stop review':row.action,reason:displayed?c1AccountHoldingExplanation(row,decision.sourceSessionDate,displayPrice):row.reason,openedAt:row.openedAt,source:'c1-actual-account',decisionId:decision.decisionId};
}
export function c1AccountMatchesPortfolio(decision,portfolio){
 if(!decision||!Array.isArray(portfolio))return false;
 const cashSymbols=new Set(['CASH','SWVXX','VMFXX','SPAXX','FDRXX','MMF']);
 const held=portfolio.filter(p=>p.role==='Swing'&&!cashSymbols.has(p.symbol)&&Number(p.shares)>0);
 if(held.length!==decision.positions.length)return false;
 if(held.some(p=>{const actual=decision.positions.find(r=>r.symbol===p.symbol);return !actual||Math.abs(Number(p.shares)-actual.shares)>1e-7||Math.abs(Number(p.avgCost)-actual.avgCost)>.02||String(p.openedAt||'').slice(0,10)!==actual.openedAt;}))return false;
 // Portfolio cash describes the broker, not C1 ownership. A cash difference
 // never creates an entered-holdings mismatch; securities still match above.
 return true;
}
export function applyC1OpeningPlan(decision,plan){
 if(!decision.current||plan?.providerVerified!==true||plan.sourceSessionDate!==decision.sourceSessionDate)return decision;
 const active=c1AccountPolicyActive(plan.accountPolicy||decision.accountPolicy);
 const decisionId=active?(plan.actionVersion||decision.decisionId+':'+plan.observedAt):decision.decisionId+':'+plan.observedAt;
 if(active)plan=applyC1AccountActionsToPlan(plan,{accountPolicy:plan.accountPolicy||decision.accountPolicy,decisionId,positions:decision.positions});
 const next={...decision,decisionId,positions:decision.positions.map(original=>{
  const p={...original,entryReviews:(plan.entryReviews||[]).filter(r=>r.symbol===original.symbol)};
  const verifiedStop=active?plan.verifiedStopExits?.find(exit=>exit.symbol===p.symbol):null;
  if(verifiedStop){const row={...p,action:'Exit candidate',exits:[...p.exits,...verifiedStop.allocationBreakdown]};return {...row,reason:c1AccountHoldingExplanation(row,decision.sourceSessionDate)};}
  const orders=plan.orders.filter(o=>o.symbol===p.symbol&&!o.condition),exits=orders.filter(o=>o.side==='sell'),entries=orders.filter(o=>o.side==='buy');
  if(exits.length){const row={...p,action:'Exit candidate',exits:exits.map(o=>({sleeve:o.sleeve,shares:o.shares,reason:o.reason,...c1ProjectedStopFields(plan,o)}))};return {...row,reason:c1AccountHoldingExplanation(row,decision.sourceSessionDate)};}
  if(entries.length&&!c1RecentMomentumNeedsReview(p))return {...p,action:'Add candidate',reason:'C1 still qualifies this stock. The checked quantity is the remaining amount toward its target, subject to available cash and risk limits.'};
  return p;
 })};
 if(!active)return next;
 const actions=resolveC1AccountActions({orders:plan.orders,positions:next.positions,openingBooks:plan.openingBooks,accountPolicy:plan.accountPolicy,decisionId,activeExitSymbols:plan.activeExitSymbols,activeExitInstructions:plan.verifiedStopExits||[]});
 return {...next,actionVersion:decisionId,accountPolicy:plan.accountPolicy,accountActions:actions.accountActions,activeExitSymbols:actions.activeExitSymbols,
  ...(plan.additionalSwingCapacity?.scan?{selectionEvidence:plan.additionalSwingCapacity.scan,
   publicationStatus:c1PublicationStatus({sourceSessionDate:next.publicationStatus?.sourceSessionDate||next.sourceSessionDate,analysisSessionDate:next.sourceSessionDate,selectionEvidence:plan.additionalSwingCapacity.scan,now:new Date(plan.observedAt)})}:{}),
  opportunities:next.opportunities.filter(row=>!actions.blockedSymbols.includes(row.symbol))};
}
