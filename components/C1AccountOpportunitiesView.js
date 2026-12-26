import {c1HoldPillLabel,c1HoldPillStyle} from '../lib/c1HoldPill';
import {accountPolicyName,accountPolicyCopy,c1PlainDecisionReason} from '../lib/c1DecisionCopy';
import {C1_WATCH_REASON_TEXT} from '../lib/c1CurrentWatchSelection';
// Read the saved weekly list, including targets excluded from Watch. Only
// existing checked instructions can describe a purchase or supply a quantity.
function weeklySelections({weekly,decision,watchSelection,ready,openingError,actionableBuys,sellActions}){
 const saved=weekly?.lastCompletedMembership,screen=decision.weeklyScreenEvidence;
 const targets=weekly?.targets,version=decision.actionVersion||decision.decisionId;
 if(!['PENDING_OPENING','ACTIVE'].includes(weekly?.status)||decision.current!==true||decision.accountMismatch||
    !weekly.FSealSHA256||!weekly.sourceDate||weekly.sourceDate!==decision.sourceSessionDate||
    saved?.sourceDate!==weekly.sourceDate||saved.FSealSHA256!==weekly.FSealSHA256||
    !version||screen?.decisionId!==version||screen.sourceSessionDate!==weekly.sourceDate||
    screen.engine!==weekly.contract||screen.FSealSHA256!==weekly.FSealSHA256||screen.DSealSHA256!==weekly.DSealSHA256||
    (weekly.status==='ACTIVE')!==Boolean(weekly.DSealSHA256)||!Array.isArray(targets)||targets.length>3||
    !Array.isArray(saved.targets)||saved.targets.length!==targets.length||new Set(targets).size!==targets.length||
    targets.some((symbol,i)=>typeof symbol!=='string'||!symbol||symbol!==saved.targets[i])||
    !watchSelection?.verified||watchSelection.sourceSessionDate!==weekly.sourceDate)return null;
 const account=decision.accountPolicy,checked=weekly.status==='ACTIVE'&&ready&&!openingError;
 return targets.map(symbol=>{
  const row=watchSelection.diagnostics?.find(item=>item.symbol===symbol);
  const sale=sellActions.find(item=>item.symbol===symbol);
  const excluded=code=>row?.rejectionReasons?.includes(code);
  const cooldown=account?.stockCooldowns?.find(item=>item.symbol===symbol&&item.active===true);
  const held=excluded('already-held')||decision.positions?.some(item=>item.symbol===symbol);
  const rating=screen.ratings?.find(item=>item.symbol===symbol);
  function detail(){
   if(sale?.holding?.stopTriggered)return 'Stop triggered. See My Portfolio for the exit status.';
   if(sale||decision.activeExitSymbols?.includes(symbol)||excluded('active-account-exit'))return 'Exit takes priority. See My Portfolio.';
   if(cooldown?.triggerDate&&cooldown.expiresAfterSession&&cooldown.resumesOn&&cooldown.durationSessions&&cooldown.loss===true)
    return 'Loss cooldown until '+cooldown.resumesOn+'. Final sale '+cooldown.triggerDate+'. Blocked for '+cooldown.durationSessions+' trading sessions through '+cooldown.expiresAfterSession+'.';
   if(cooldown)return 'Loss cooldown'+(cooldown.resumesOn?' until '+cooldown.resumesOn:'')+'.';
   const accounting=account?.accountingRestrictions?.find(item=>item.symbol===symbol&&item.active===true);
   if(accounting)return 'Prior transaction history is incomplete. Accounting restriction through '+accounting.expiresAfterSession+'.';
   if(account?.blockedSymbols?.includes(symbol)||excluded('account-stock-cooldown'))return 'Account restriction blocks reentry.';
   // Only the two dated server vetoes apply before the opening checks run.
   const why=rating?.rating==='Watch'&&rating.screenReview?.why;
   if(why==='Two closes below the 20-session average with weaker 20-session returns than SPY. No purchase or increase at this review.')
    return 'Trend invalidated. '+why;
   if(why==='The two completed trend observations could not be verified. No purchase or increase at this review.'||
      why==='The adjusted 20-session close and SPY comparison could not be verified. No purchase or increase at this review.')
    return 'Trend unverified. '+why;
   if(checked&&actionableBuys.some(order=>order.symbol===symbol))return 'See the checked quantity below.';
   if(checked&&typeof why==='string'&&why.startsWith('Earnings dated '))return why;
   if(row?.currentChecks?.event==='VERIFIED_BLOCKED')return 'A verified company event blocks new purchases.';
   if(checked&&rating?.rating==='Watch'&&rating.screenReview?.why&&rating.screenReview.why!==weekly.reason)
    return accountPolicyCopy(rating.screenReview.why,'R6');
   if(held)return 'Already held. Counts toward the weekly limit.';
   return checked?'No checked purchase.':'Opening and account checks pending.';
  }
  return {symbol,detail:detail()};
 });
}
// Hook-free synchronous rendering keeps time-sensitive callbacks in the parent render.
export function renderC1AccountOpportunitiesView({portfolioOnly,evidence,openingError,manualRecommendations,ready,decision,presentation,sellActions,plainReason:explain,positionOrders,actionableBuys,holdingPresentation,verifyActions,exits,orders,ratedTiles,waitingReason,actionTone,buys,watch,watchView,ratedRows,selectionEvidence,watchSelection}){
 const policy=accountPolicyName(decision.weeklyPolicy?.contract),weekly=policy==='R6'?decision.weeklyPolicy:null;
 const copy=value=>accountPolicyCopy(value,policy),plainReason=(...args)=>copy(explain(...args));
 const offCycleChecked=weekly?.status==='OFF_CYCLE'&&ready&&!openingError&&decision.current&&!decision.accountMismatch;
 const accountChecksIncomplete=selectionEvidence?.accountEvidenceComplete===false;
 const noWeeklyBuy=offCycleChecked&&!accountChecksIncomplete&&manualRecommendations.orders.every(order=>order.side!=='buy');
 const isolated=decision.stockScreen?.scan?.isolatedHistorySymbols||[];
 const cashReason=copy(presentation.cashReason);
 const displayCashReason=policy==='R6'&&cashReason==='Brokerage cash is from an earlier Eastern date. Update Brokerage Cash before a new R6 purchase.'?'Your saved Schwab cash balance is from a previous day. Update Brokerage Cash with today’s available-to-trade balance before buying.':cashReason;
 const displayWeeklyReason=weekly?.reason==='Verified regular-session native opening evidence is pending. Daily protection remains active.'?'R6 still needs to verify regular-session opening prices and purchase checks. Daily stop and profit protection remain active.':weekly?.reason;
 const displayWaitingReason=policy==='R6'&&waitingReason==='Manual quantities become available during the regular session after opening checks pass.'?'During regular market hours, reload Opportunities to check eligible purchases and share quantities.':copy(waitingReason);
 const q5=weekly?.q5,nomination=q5?.reserve;
 // A reserve is part of the saved weekly assignment. Never infer it from a
 // Watch rank or turn the nomination itself into an instruction.
 const sealed=nomination&&weekly.sourceDate===decision.sourceSessionDate&&weekly.FSealSHA256&&
  weekly.lastCompletedMembership?.sourceDate===weekly.sourceDate&&weekly.lastCompletedMembership.FSealSHA256===weekly.FSealSHA256&&
  Array.isArray(weekly.targets)&&Array.isArray(q5.ordinarySymbols)&&weekly.targets.includes(nomination.symbol)&&
  q5.ordinarySymbols.includes(nomination.replaced)&&Array.isArray(weekly.lastCompletedMembership.targets)&&weekly.lastCompletedMembership.targets.includes(nomination.symbol);
 const reserve=sealed&&decision.current===true&&!decision.accountMismatch&&['ACTIVE','PENDING_OPENING'].includes(weekly.status)?nomination:null;
 const checkedBuys=nomination?actionableBuys.filter(order=>order.symbol!==nomination.symbol||
  reserve&&ready&&!openingError&&weekly.status==='ACTIVE'&&weekly.DSealSHA256&&order.side==='buy'&&!order.condition&&
  !order.recordingOnly&&Number.isSafeInteger(order.shares)&&order.shares>0):actionableBuys;
 const selections=weekly&&!portfolioOnly?weeklySelections({weekly,decision,watchSelection,ready,openingError,actionableBuys:checkedBuys,sellActions}):null;
 // The checked group carries one server quote per symbol across all allocations.
 // Display that dated observation separately from the original opening reference.
 function executionQuote(order){
  if(!ready||openingError||weekly?.status!=='ACTIVE'||!decision.current||decision.accountMismatch||
     decision.sourceSessionDate!=='2026-12-15'||manualRecommendations?.date!=='2026-12-16'||
     order.side!=='buy'||order.condition||order.recordingOnly||!Number.isFinite(order.executionQuote)||order.executionQuote<=0)return '';
  const stamp=Date.parse(order.executionQuoteAt),checked=Date.parse(manualRecommendations.observedAt);
  if(!Number.isFinite(stamp)||!Number.isFinite(checked)||stamp>checked||checked-stamp>120000)return '';
  const price=order.executionQuote.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:20});
  const time=new Date(stamp).toLocaleTimeString('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',second:'2-digit'});
  return `Verified quote $${price} at ${time} CT. `;
 }
 // Preserve the accepted close's timing warning, independent of trade authority.
 function timingAdvisory(symbol){
  const snapshot=decision.stockScreen,date=decision.sourceSessionDate;
  if(!weekly||(!selections&&weekly.status!=='OFF_CYCLE')||!date||decision.current!==true||decision.accountMismatch||!watchSelection?.verified||watchSelection.sourceSessionDate!==date||
     snapshot?.weeklyEngine!==weekly.contract||snapshot.sourceSessionDate!==date||snapshot.scan?.sourceSessionDate!==date||snapshot.scan.complete!==true)return null;
  const rows=snapshot.candidates?.filter(candidate=>candidate.symbol===symbol);
  const timing=rows?.length===1&&rows[0].sourceTiming;
  if(timing?.asOf!==date||timing.available!==true||timing.pass!==false||timing.strongPass!==false||
     timing.stale||timing.staleFallback||timing.staleVerification||timing.clientSnapshotFallback||timing.dataFeedSnapshotStale||
     timing.current===false||timing.freshness?.stale)return null;
  return <small> Timing advisory · Wait for Reset at the {date} close. This warning alone does not block a purchase.</small>;
 }
 return <><section className={portfolioOnly?"card rotationBox":"card"} aria-label={portfolioOnly?"Portfolio actions":policy+" account opportunities"} data-c1-decision-version={decision.actionVersion}>
  <h2>{portfolioOnly?'Portfolio Action':'Opportunities'}</h2>
  {isolated.length>0&&<p role="status" aria-label="Unavailable stock histories">Price history unavailable for <b>{isolated.join(', ')}</b> on {decision.sourceSessionDate}. R6 excluded {isolated.length===1?'this stock':'these stocks'} from ranking because the required price history could not be verified. Rankings may differ if the missing data is recovered.</p>}
  {weekly&&!portfolioOnly&&ready&&!openingError&&positionOrders.length>0&&<div role="status" aria-label="Checked R6 sales">
   {positionOrders.map(order=><p key={order.id}><b>Sell {order.shares} {order.shares===1?'share':'shares'} of {order.symbol}.</b> See My Portfolio for the sale details.</p>)}
  </div>}
  {weekly&&<p role="status" aria-label="Weekly strategy status"><b>R6 weekly momentum</b> — {decision.current!==true?'Last returned status: ':''}{weekly.status==='OFF_CYCLE'?(openingError?'Between scheduled weekly reviews. Today’s opening checks are incomplete.':weekly.reason):<>{weekly.status==='ACTIVE'?'Weekly review available.':weekly.status==='PENDING_SOURCE'?'Weekly review pending.':weekly.status==='PENDING_OPENING'?'Opening review pending.':'Weekly instructions paused.'} {displayWeeklyReason}</>}</p>}
  {renderR6ReservePositions(decision)}
  {selections&&<div aria-label="R6 weekly selections">
   <b>Weekly selections · {weekly.sourceDate} · {selections.length} of 3</b>
   {selections.length>0&&<ul>{selections.map(row=><li key={row.symbol}><b>{row.symbol}</b>{q5&&(reserve?.symbol===row.symbol?<span> · Reserve ({reserve.replaced} on loss cooldown)</span>:q5.ordinarySymbols?.includes(row.symbol)?' · Ordinary selection':null)} — {row.detail}{!ratedTiles.some(tile=>tile.symbol===row.symbol)&&timingAdvisory(row.symbol)}</li>)}</ul>}
   <p className="sub">The account can hold four Swing stocks. R6 selects up to three each week, including holdings. {q5?<>Two or more confirmed loss cooldowns at review allow one top-six reserve. No further replacements. Unused allocations remain in strategic cash.</>:'Blocked picks have no substitutes. R6 keeps unused funds in cash until a purchase clears all checks.'}</p>
  </div>}
  {selectionEvidence?.evidenceComplete===false&&(!offCycleChecked||selectionEvidence.accountEvidenceComplete===false)&&<p role="status" aria-label="Current candidate evidence">{weekly?'Some purchase checks are incomplete. R6 can show a verified trade, but it cannot rule out other buys.':'Current candidate evidence is incomplete. Only independently checked quantities for verified stocks are authorized. Refresh to complete missing quote, event or history checks.'}</p>}
  {!portfolioOnly&&evidence.pending&&<div role="status" aria-label="Entry verification details"><p>{c1PlainDecisionReason({action:'NO PURCHASE',reason:evidence.reason})}</p><ul>{evidence.issues.map(issue=><li key={issue}>{issue}</li>)}</ul>{!ready&&<p>Account/opening review: {openingError||manualRecommendations?.reason||'No checked opening review has returned. Tap Reload to request it.'}</p>}</div>}
  {!portfolioOnly&&<><p className="sub">Signals based on {decision.sourceSessionDate} close · {Number.isFinite(decision?.brokerageCash)&&decision.brokerageCashCurrent!==true?'Recorded Schwab cash (update required):':'Schwab cash available to trade:'} {Number.isFinite(decision.brokerageCash)?decision.brokerageCash.toLocaleString('en-US',{style:'currency',currency:'USD'}):'Not entered'}</p>
  {displayCashReason&&<p role="status">{displayCashReason}</p>}</>}
  {portfolioOnly&&<div className="plan" aria-label={policy+" action summary"}>
   <small>{policy} action summary · signals and checked recommendations, not Schwab orders</small>
   <ul>
    {sellActions.map(row=><li key={'sell:'+row.symbol} data-action="SELL"><span className="pill red">{row.symbol}: {row.holding.label}</span> {plainReason(row.symbol,row.holding.label,row.holding.reason,row.holding)}{(!row.holding.stopTriggered||row.stops.length>1)&&<span> Recorded stops: {row.stops.map(price=>'$'+price.toFixed(2)).join(', ')||'unavailable'}.</span>} {positionOrders.filter(order=>order.symbol===row.symbol).map(order=><span key={order.id}>Checked recommendation: sell {order.shares} {order.shares===1?'share':'shares'}; opening reference ${order.estimatedPrice.toFixed(2)}. </span>)}{row.sellInstruction?.scopeText&&<p className="saleScope">{copy(row.sellInstruction.scopeText)}</p>}{row.sellInstruction&&<span> Recorded holding: {row.sellInstruction.recordedShares??'Unavailable'} shares. {copy(row.sellInstruction.next)} {copy(row.sellInstruction.status)}</span>}</li>)}
    {checkedBuys.map(order=>{const held=holdingPresentation(order.symbol);return <li key={'buy:'+order.id} data-action={held?'ADD':'BUY'}><span className="pill green">{held?'ADD':'BUY'} — {order.symbol}{reserve?.symbol===order.symbol?' · Reserve':''}</span> {held?'Add':'Buy'} {order.shares} {order.shares===1?'share':'shares'}; opening reference ${order.estimatedPrice.toFixed(2)}. {executionQuote(order)}Confirm current broker price and cash before placing an order.</li>;})}
   </ul>
   {sellActions.length>0&&!checkedBuys.length&&<p>After any confirmed sale is executed, keep the proceeds unallocated pending a verified {policy} Buy. No replacement purchase is currently authorized.</p>}
   {verifyActions.length>0&&<><h3>Urgent verification — not authorized trades</h3><ul>{verifyActions.map(row=><li key={'verify:'+row.symbol} data-action="VERIFY"><span className="pill orange">VERIFY — {row.symbol}</span> {plainReason(row.symbol,row.holding.label,row.holding.reason,row.holding)}</li>)}</ul></>}
  </div>}
  {ready&&checkedBuys.length>0&&(exits.length>0||orders.some(order=>order.side==='sell'&&!order.condition))&&<p className="actionHelp">{portfolioOnly?'Complete the listed sales before buying replacements.':'Complete '+policy+' sales listed in My Portfolio before buying replacements.'}</p>}
  {!portfolioOnly&&ratedTiles.length>0&&!ready?<p role="status">{displayWaitingReason}</p>:null}
 {!portfolioOnly&&ratedTiles.length>0?<div className="grid buyGrid">{ratedTiles.map(tile=>{const held=holdingPresentation(tile.symbol);
   const purchases=checkedBuys.filter(order=>order.symbol===tile.symbol&&Number.isSafeInteger(order.shares)&&order.shares>0);
   const reviewOpen=!weekly||weekly.status==='ACTIVE'&&!openingError&&decision.current===true&&!decision.accountMismatch;
   const canPurchase=Boolean(reviewOpen&&ready&&tile.order&&purchases.length&&(!held||held.canAdd));
   const badge=held?.label||(canPurchase?tile.rating:'NO PURCHASE');
   const sale=held?.action==='Sell'?sellActions.find(row=>row.symbol===tile.symbol):null;
   const tone=held?.action==='Sell'?'exit':canPurchase?'green':'';
   return <article className={'idea'+(tone?' '+tone:'')} key={tile.symbol}>
   <div className="top"><h3>{tile.symbol}</h3><b className={`pill ${actionTone(held,canPurchase)}`} style={c1HoldPillStyle(badge)} >{c1HoldPillLabel(badge)}</b></div>
   {reserve?.symbol===tile.symbol&&<p className="sub">Reserve for {reserve.replaced} · {canPurchase?'Purchase checks passed.':'No checked purchase.'}</p>}
   <p className="sub">{tile.entryEvidence?.sector||'Sector unavailable'} · {!canPurchase?'Prior screen: ':''}{tile.rating} rating as of {decision.sourceSessionDate}</p>
   <div className="price"><b>{Number.isFinite(tile.entryEvidence?.close)?'$'+tile.entryEvidence.close.toFixed(2):'Unavailable'}</b><small>Signal closing price</small></div>
   <p className="why">Momentum score: {Number.isFinite(tile.entryEvidence?.momentumScore)?tile.entryEvidence.momentumScore.toFixed(1)+'/100':'Unavailable'}</p>
   {timingAdvisory(tile.symbol)}
   <div className="plan"><small>{held?'Your position':'Purchase check'}</small><b>{canPurchase?<>{purchases.map(order=><span key={order.id}>{held?'Add':'Buy'} {order.shares} {order.shares===1?'share':'shares'}; opening reference ${order.estimatedPrice.toFixed(2)}. {executionQuote(order)}</span>)}</>:sale?.sellInstruction?.shares?'SELL '+sale.sellInstruction.shares+' '+(sale.sellInstruction.shares===1?'share':'shares'):held?.label||'NO PURCHASE'}</b><p>{plainReason(tile.symbol,held?.label||(canPurchase?tile.accountAction:'NO PURCHASE'),held?.reason||tile.detail,held)}</p>{sale?.sellInstruction?.scopeText&&<p className="saleScope">{copy(sale.sellInstruction.scopeText)}</p>}{canPurchase&&<p>Confirm current broker price and cash before placing an order.</p>}</div>
  </article>;})}</div>:!portfolioOnly&&<div className="emptyState"><b>{noWeeklyBuy?'Opening review complete. No checked buys.':weekly&&(!ready||openingError)?(openingError?'R6 could not complete purchase checks.':'R6 purchase checks are pending.'):weekly&&accountChecksIncomplete?'R6 could not finish checking for buys.':selectionEvidence?.evidenceComplete===false?'Current candidate evidence is incomplete.':decision.current?'No purchases currently authorized.':weekly?'R6 review awaiting update.':'C1 ratings awaiting update.'}</b>{noWeeklyBuy&&weekly.nextReviewSourceDate&&<span> Next scheduled selection uses the {weekly.nextReviewSourceDate} close. Any new weekly purchase must pass the {weekly.nextScheduledOpeningDate} opening checks.</span>}{!ready&&<span> {displayWaitingReason}</span>}</div>}

  {ready&&(buys.length>0||positionOrders.length>0)&&<p className="sub">Refresh after {new Date(manualRecommendations.validUntil).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})} to update the recommendation.</p>}
 </section>
 {!portfolioOnly&&<section className="card" aria-label="Watch opportunities">
  <h2>🟡 Watch</h2>
  <p className="sub">{watchSelection?<>Up to {watchSelection.limit} stocks to watch · 1 is strongest · Based on {watchSelection.sourceSessionDate||'an unavailable source'} close. {watchSelection.provisional&&'Some dated evidence is missing; the list is provisional.'}</>:<>Includes blocked Buy-rated candidates and candidates awaiting a Buy rating · {decision.sourceSessionDate}</>}</p>
  {watchSelection&&<><p role="status" aria-label="Watch monitoring status">Watch does not authorize a purchase. {weekly&&'Watch rank reflects historical strength. Only green tiles show checked purchases. '}{watchSelection.commonWaitReasons.map(reason=>reason==='opening-review-not-current'&&openingError?c1PlainDecisionReason({action:'NO PURCHASE',reason:'Opening checks unavailable: '+openingError}):C1_WATCH_REASON_TEXT[reason]).join(' ')}</p></>}
  {watch.length?<div className="scroll"><table><thead><tr><th>{watchSelection?'Watch rank':'Priority'}</th><th>Stock / Sector</th><th>Momentum score</th><th>Signal closing price</th><th>Entry check</th></tr></thead><tbody>{watchView.rows.map((row,index)=><tr key={row.symbol}><td>{watchSelection?index+1:row.priority}</td><td><b>{row.symbol}</b><div>{row.sector}</div><small>{watchSelection?(ratedRows.find(r=>r.symbol===row.symbol)?.rating?ratedRows.find(r=>r.symbol===row.symbol).rating+' rating':'Dated monitor'):<>{ratedRows.find(r=>r.symbol===row.symbol)?.rating} rating</>}</small></td><td>{row.momentum}</td><td>{row.close}</td><td><b className={`pill ${row.holding?actionTone(row.holding,false):'gray'}`} style={c1HoldPillStyle(row.holding?.label||'WATCH')} >{c1HoldPillLabel(row.holding?.label||'WATCH')}</b> {row.holding?plainReason(row.symbol,row.holding.label,row.review.why,row.holding):row.review.why||plainReason(row.symbol,'WATCH',row.review.why)}{!selections?.some(item=>item.symbol===row.symbol)&&timingAdvisory(row.symbol)}{row.review.next&&<div><small>Next: {copy(row.review.next)}</small></div>}</td></tr>)}</tbody></table></div>:<div className="emptyState"><b>{watchSelection?!watchSelection.verified?'Dated Watch source is unavailable or not current; monitoring eligibility is unknown.':watchSelection.provisional?'Dated facts are missing; no verified monitoring candidates can be shown.':'No dated monitoring candidates clear the stated restrictions.':selectionEvidence?.evidenceComplete===false?'Watch evidence is incomplete; eligibility is unverified.':decision.current&&!decision.accountMismatch?'No additional Watch candidates.':'Watch list unavailable until the account analysis is current.'}</b></div>}

 </section>}
 <style jsx>{`.buyGrid{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}.price small{font-size:12px;color:#64748b}.saleScope{margin:8px 0;font-weight:700}`}</style>
 </>;
}

// Holding status comes only from the current account response. No orders,
// prices, quantity calculations, permissions or client-side review clocks.
export function renderR6ReservePositions(decision,standalone=false){
 const weekly=decision?.weeklyPolicy,positions=weekly?.q5?.positions;
 if(!Array.isArray(positions)||!positions.length||accountPolicyName(weekly.contract)!=='R6'||
    decision.current!==true||decision.accountMismatch||!Array.isArray(decision.positions))return null;
 const held=positions.filter(row=>row?.symbol&&decision.positions.some(p=>p.symbol===row.symbol&&p.role!=='Core')&&
  ['pending','passed','failed','unverified'].includes(row.status));
 if(!held.length)return null;
 const verified=['ACTIVE','PENDING_OPENING','OFF_CYCLE'].includes(weekly.status);
 return <div role="status" aria-label="R6 reserve positions" className={standalone?'card':undefined}>
  {held.map(({symbol,status,reviewDate})=><p key={symbol}><b>{symbol}</b> · {!verified||status==='unverified'?
   'Reserve requalification is unverified. Reload for the latest review.':status==='pending'?
   <>Reserve position. Requalification at the {reviewDate||'next scheduled'} close. Daily protection continues.</>:
   status==='passed'?'Requalified as an ordinary R6 holding.':
   'Reserve did not requalify. See My Portfolio for verified exit instructions. Protective exits take priority.'}</p>)}
 </div>;
}
