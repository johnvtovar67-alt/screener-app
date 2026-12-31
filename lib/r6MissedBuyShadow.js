// Experimental, offline-only policy evaluator. No I/O, persistence, orders, or trading authority.
// Input must come from trusted proof validators; this module cannot authenticate evidence itself.
const VERSION = 'r6-missed-buy-shadow-v1';
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
const integer = x => Number.isSafeInteger(x) && x>=0;
const money = x => integer(x) && x>0;
const ticker = x => typeof x==='string' && /^[A-Z][A-Z0-9.\-]{0,14}$/.test(x);
const ref = x => typeof x==='string' && /^[a-zA-Z0-9_-]{8,128}$/.test(x);
const exact = (v,x) => v===x;
const verified = x => x===true;
const terminal = new Set(['CANCELLED','EXPIRED','CLOSED']);
const result = (status,reason,ticket,extra={}) => Object.freeze({version:VERSION,status,reason,ticketId:ticket?.id??null,observationOnly:true,tradeAuthorized:false,...extra});
function validCalendar(c) {
 return c && Array.isArray(c.sessions) && c.sessions.length>1 && c.sessions.every((d,i,a)=>date(d)&&(!i||d>a[i-1])) &&
 Array.isArray(c.reviewOpenings)&& c.reviewOpenings.every((d,i,a)=>c.sessions.includes(d)&&(!i||d>a[i-1]));
}
function anchorDates(o,c) {
 if(!validCalendar(c)||!date(o.openingSession)||!date(o.formationSession))return null;
 const i=c.sessions.indexOf(o.openingSession);
 if(i<1||c.sessions[i-1]!==o.formationSession||!c.reviewOpenings.includes(o.openingSession))return null;
 const next=c.reviewOpenings.find(d=>d>o.openingSession);
 if(!next)return null;
 return {i,next};
}
// Use only a truly checked, ordinary weekly entry with confirmed zero fills.
export function createMissedBuyTicket(original,calendar) {
 const o=original??{},c=anchorDates(o,calendar);
 if(!c||!ref(o.id)||!ticker(o.symbol)||['QQQ','SCHW','MSTR'].includes(o.symbol)||!ref(o.cycleId)||
    !ref(o.originalApprovalProofId)||!ref(o.nativePriceBasisId)||!money(o.originalOpenCents)||!integer(o.approvedShares)||!o.approvedShares)
   return result('WAIT','Original purchase or calendar evidence is incomplete.',null);
 if(!verified(o.checkedPurchase)||!exact(o.kind,'ordinary-new-entry')||!verified(o.unfilledVerified)||!exact(o.filledShares,0)||
    !exact(o.pendingOrderCount,0)||!exact(o.existingPositionShares,0))
   return result('CLOSED','Not a confirmed, unfilled ordinary weekly purchase.',null);
 const ticket=Object.freeze({id:o.id,symbol:o.symbol,cycleId:o.cycleId,formationSession:o.formationSession,openingSession:o.openingSession,
   nextReviewOpening:c.next,originalApprovalProofId:o.originalApprovalProofId,nativePriceBasisId:o.nativePriceBasisId,
   originalOpenCents:o.originalOpenCents,approvedShares:o.approvedShares,state:'WATCH',lastEvaluated:null});
 return result('WATCH','Original checked buy was missed. Observation only.',ticket,{ticket});
}
// No green BUY signal. Returns an immutable research observation and next in-memory ticket.
export function evaluateMissedBuyTicket(ticket,evidence,calendar) {
 const t=ticket??{},e=evidence??{},c=anchorDates(t,calendar);
 const wait=reason=>result('WAIT',reason,t,{ticket:t});
 const stop=(status,reason)=>result(status,reason,t,{ticket:Object.freeze({...t,state:status,lastEvaluated:date(e.session)?e.session:t.lastEvaluated??null})});
 if(!c||c.next!==t.nextReviewOpening||!ref(t.id)||!ticker(t.symbol)||!ref(t.cycleId)||!ref(t.originalApprovalProofId)||!ref(t.nativePriceBasisId)||!money(t.originalOpenCents)||
    !integer(t.approvedShares)||!t.approvedShares||!['WATCH',...terminal].includes(t.state))return wait('Invalid original review or calendar.');
 if(terminal.has(t.state))return result(t.state,'This missed opportunity is already closed.',t,{ticket:t});
 const j=calendar.sessions.indexOf(e.session);
 if(j<0)return wait('Not a verified trading session.');
 if(t.lastEvaluated && e.session<t.lastEvaluated)return wait('Out-of-order observation.');
 if(j<=c.i)return wait('Wait for a later regular trading session.');
 if(e.session>=c.next||j-c.i>4)return stop('EXPIRED','The original weekly opportunity has expired.');
 if(!exact(e.symbol,t.symbol)||!exact(e.cycleId,t.cycleId)||!exact(e.ticketId,t.id)||!exact(e.originalApprovalProofId,t.originalApprovalProofId))return wait('Mismatched original opportunity.');
 if(!verified(e.accountEvidenceComplete)||!exact(e.accountEvidenceSession,e.session)||!verified(e.zeroFillReconciled)||!integer(e.filledShares)||!integer(e.pendingOrderCount)||!integer(e.existingPositionShares))
   return wait('Confirm current account, fills and pending orders.');
 if(e.filledShares>0||e.existingPositionShares>0)return stop('CLOSED','A purchase has already been recorded; no further retry.');
 if(e.pendingOrderCount>0)return wait('An existing order or response is unresolved.');
 // Completed daily sequence, not just a current green tick; no silent resurrection after missed days.
 const expected=calendar.sessions.slice(c.i,j);
 if(!Array.isArray(e.completedCloses)||e.completedCloses.length!==expected.length)return wait('Complete prior-session momentum evidence is required.');
 for(let i=0;i<expected.length;i++){
   const h=e.completedCloses[i];
   if(!h||h.session!==expected[i]||!exact(h.priceBasisId,t.nativePriceBasisId)||!verified(h.evidenceComplete)||
    !integer(h.rank)||typeof h.member!=='boolean'||typeof h.weakClose!=='boolean'||typeof h.earlyReversal!=='boolean'||!money(h.lowCents))
       return wait('Prior-session ranking, prices or protection evidence is incomplete.');
   if(!h.member||h.rank===0||h.rank>6)return stop('CANCELLED','Stock no longer ranks in the top six eligible candidates.');
   if(h.weakClose||h.earlyReversal||BigInt(h.lowCents)*10n<=BigInt(t.originalOpenCents)*9n)
       return stop('CANCELLED','A protective momentum or price condition was breached.');
 }
 if(!exact(e.previousCloseSession,calendar.sessions[j-1])||!verified(e.revisionProofComplete)||!exact(e.nativePriceBasisId,t.nativePriceBasisId)||!verified(e.noSplitOrBasisChange))
   return wait('Verify the same native price basis and prior close.');
 const flags=['cooldownClear','allocationRiskClear','sectorIssuerLimitsClear','stockCapacityClear','noConfirmedExitConflict','noSameDayStockSales','noSameDayFundAction',
  'companyEventClear','indexMembershipCurrent','currentRiskReviewComplete'];
 if(flags.some(k=>typeof e[k]!=='boolean'))return wait('Current protection, event or portfolio checks are incomplete.');
 if(!e.cooldownClear||!e.allocationRiskClear||!e.noConfirmedExitConflict)return stop('CANCELLED','A current protective condition prevents this opportunity.');
 if(flags.some(k=>!e[k]))return wait('Current risk, market or portfolio checks do not permit a recheck.');
 if(!verified(e.marketClockVerified)||!exact(e.marketClockSession,e.session)||!verified(e.regularSessionOpen)||!verified(e.openingPriceVerified)||!verified(e.quoteFreshVerified)||!verified(e.companyEventFreshVerified)||!exact(e.quoteSession,e.session)||!money(e.openCents)||!money(e.allInCents)||
    e.allInCents<e.openCents||!verified(e.gapCheckPassed)||!verified(e.invalidationCheckPassed))
   return wait('Waiting for a verified regular-session opening and entry checks.');
 if(BigInt(e.openCents)*10n<=BigInt(t.originalOpenCents)*9n)return stop('CANCELLED','Opening has breached the original 10% protective floor.');
 if(e.openCents>t.originalOpenCents)return wait('Opening price is above the original checked entry.');
 // Approved quantity supplied by the existing execution/exposure logic. Never manufacture cash or order authority.
 if(!verified(e.existingExecutionCapVerified)||!integer(e.freshAllowedShares)||!integer(e.executableCashCents)||typeof e.qqqHeld!=='boolean'||
   (e.qqqHeld&&!money(e.verifiedEquityCents)))return wait('Waiting for current execution-cap and QQQ cash evidence.');
 const reserve=e.qqqHeld?Math.ceil(e.verifiedEquityCents/10):0;
 const usable=Math.max(0,e.executableCashCents-reserve);
 const observedShares=Math.min(t.approvedShares,e.freshAllowedShares,Math.floor(usable/e.allInCents));
 if(!observedShares)return wait('No cash or approved whole shares after existing limits and QQQ reserve.');
 const updated=Object.freeze({...t,lastEvaluated:e.session});
 return result('QUALIFIES_FOR_OBSERVATION','Missed weekly entry passes the experimental recheck; not an executable purchase.',t,
    {ticket:updated,hypotheticalShares:observedShares,reviewSession:e.session,ageSessions:j-c.i});
}
