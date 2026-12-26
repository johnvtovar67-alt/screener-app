import {useState} from 'react';

function localDateTime(value=new Date()){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 const shift=date.getTimezoneOffset()*60000;return new Date(date.getTime()-shift).toISOString().slice(0,19);
}
function money(value){return Number.isFinite(value)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value):'Unavailable';}

// Displays a manual recommendation and records only a fill the owner already
// executed. It never sends an order to a broker.
export default function R6TemporaryQqqCard({review,onSave,busy=false}){
 const [shares,setShares]=useState(review?.shares||1),[price,setPrice]=useState(''),[fee,setFee]=useState('0'),[executedAt,setExecutedAt]=useState(localDateTime()),
  [confirmed,setConfirmed]=useState(false),[error,setError]=useState(''),[receipt,setReceipt]=useState(null);
 if(!review)return null;
 const side=review.action==='buy-at-open'?'buy':'sell',actionable=review.status==='actionable'||review.status==='action-required';
 async function submit(event){
  event.preventDefault();setError('');setReceipt(null);
  const quantity=Number(shares),fillPrice=Number(price),feeValue=Number(fee),time=new Date(executedAt);
  if(!actionable||!confirmed||!Number.isSafeInteger(quantity)||quantity<1||quantity>review.shares||!Number.isFinite(fillPrice)||fillPrice<=0||!Number.isFinite(feeValue)||feeValue<0||!Number.isFinite(time.getTime())){
   setError('Select a valid share count and enter the actual filled price, fee and time. Confirm only a trade you already executed.');return;
  }
  const id=globalThis.crypto?.randomUUID?.();if(!id){setError('A secure fill reference could not be created. Refresh the review before trying again.');return;}
  const exitTrigger=side==='sell'?(review.allocationLossTriggered?'allocation-loss':Number.isFinite(review.lossPct)&&review.lossPct<=-10?'ten-percent-stop':
   review.action==='sell-at-close'||review.action==='overdue-exit'?'pre-review-close':'owner-confirmed-sale'):undefined;
  try{
   const saved=await onSave({id,planId:review.planId,symbol:'QQQ',side,shares:quantity,price:fillPrice,fee:feeValue,executedAt:time.toISOString(),
    ...(exitTrigger?{exitTrigger}:{}),...(review.nextReviewOpeningDate?{nextReviewOpeningDate:review.nextReviewOpeningDate}:{})},receipt=>{
     if(receipt?.id===id)setReceipt(receipt);
    });
   if(!saved?.id||saved.id!==id)throw new Error('The saved QQQ fill receipt is unavailable. Check the account before retrying.');
   setReceipt(saved);setConfirmed(false);setPrice('');setFee('0');setExecutedAt(localDateTime());
  }catch(reason){setError(String(reason?.message||'The QQQ fill could not be confirmed. Check saved state before retrying.'));}
 }
 const tone=review.status==='actionable'||review.status==='action-required'?'action':review.status==='blocked'||review.status==='failed'?'blocked':'waiting';
 return <section className={`card r6TemporaryQqq ${tone}`} aria-label="Temporary QQQ rotation">
  <h2>Temporary QQQ rotation</h2>
  <p><b>{review.status==='actionable'?'Manual entry review':review.status==='action-required'?'Manual exit action':review.status==='holding'?'Temporary position open':review.status==='waiting'?'Waiting for verified market evidence':review.status==='review-running'?'Automatic review running':review.status==='failed'?'Automatic review failed':'Rotation blocked'}</b></p>
  <p role="status">{review.reason}</p>
  {review.open&&<dl><div><dt>Recorded temporary shares</dt><dd>{review.shares}</dd></div>
   <div><dt>10% stop from recorded entry</dt><dd>{money(review.stopPrice)}</dd></div>
   <div><dt>Current mark change</dt><dd>{Number.isFinite(review.lossPct)?`${review.lossPct>=0?'+':''}${review.lossPct.toFixed(2)}%`:'Unavailable'}</dd></div>
   {review.nextReviewOpeningDate&&<div><dt>Next scheduled stock review</dt><dd>{review.nextReviewOpeningDate}</dd></div>}</dl>}
  {review.status==='review-running'&&<p role="status">The actual fill is saved. Positions and cash are synchronizing before the automatic purchase review completes.</p>}
  {review.status==='actionable'&&<p>Suggested whole shares {review.shares}. Estimated spend {money(review.estimatedSpend)}. Maximum spend {money(review.maxSpend)}. Estimated post-fill cash buffer {money(review.cashBufferAfter)}. Confirm current brokerage buying power and actual price before acting.</p>}
  {review.rotationSuspendedUntilReviewDate&&<p role="status">Rotation is suspended until the scheduled review on {review.rotationSuspendedUntilReviewDate}.</p>}
  <p className="disclaimer">Manual recommendation only. No order is submitted. Only the separate temporary QQQ fill ledger is updated after you confirm an actual fill.</p>
  {actionable&&<form onSubmit={submit}>
   <div className="fields"><label>Actual shares filled<input aria-label="Actual QQQ shares filled" type="number" min="1" max={review.shares} step="1" value={shares} onChange={event=>setShares(event.target.value)}/></label>
    <label>Actual execution price<input aria-label="Actual QQQ execution price" type="number" min="0" step="any" value={price} onChange={event=>setPrice(event.target.value)}/></label>
    <label>Actual fee ($)<input aria-label="Actual QQQ fee" type="number" min="0" step="any" value={fee} onChange={event=>setFee(event.target.value)}/></label>
    <label>Execution time<input aria-label="Actual QQQ execution time" type="datetime-local" step="1" value={executedAt} onChange={event=>setExecutedAt(event.target.value)}/></label></div>
   <label className="confirm"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/> I manually executed this {side==='buy'?'purchase':'sale'} and these are the actual fill details.</label>
   <button type="submit" disabled={busy||!confirmed}>{busy?'Saving confirmed fill…':`Record actual QQQ ${side} fill`}</button>
   {error&&<p role="alert">{error}</p>}
  </form>}
  {receipt&&<p role="status"><b>Saved actual QQQ {receipt.side} fill</b> {receipt.shares} shares at {money(receipt.price)}, fee {money(receipt.fee)}. The R6 review is being refreshed from the saved state.</p>}
  <style jsx>{`.r6TemporaryQqq{border-color:#94a3b8}.r6TemporaryQqq.action{border-color:#f59e0b;background:#fffbeb}.r6TemporaryQqq.blocked{border-color:#fca5a5;background:#fff7f7}.r6TemporaryQqq h2{margin-bottom:8px}.r6TemporaryQqq p{line-height:1.45}.r6TemporaryQqq dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.r6TemporaryQqq dl div{border:1px solid #dbe3ee;border-radius:9px;background:#fff;padding:9px;min-width:0}.r6TemporaryQqq dt{color:#64748b;font-size:12px;font-weight:700}.r6TemporaryQqq dd{margin:4px 0 0;font-weight:800}.fields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.fields label{display:flex;flex-direction:column;gap:4px;font-weight:700;font-size:12px}.fields input{min-width:0}.confirm{display:flex;align-items:flex-start;gap:8px;margin:12px 0}.confirm input{margin-top:3px}.disclaimer{font-size:12px;color:#64748b}.r6TemporaryQqq button{margin-top:4px}@media(max-width:700px){.r6TemporaryQqq dl{grid-template-columns:1fr 1fr}.fields{grid-template-columns:1fr 1fr}}`}</style>
 </section>;
}
