import {useState} from 'react';

function localDateTime(value=new Date()){
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return '';
 const shift=date.getTimezoneOffset()*60000;return new Date(date.getTime()-shift).toISOString().slice(0,19);
}
function money(value){return Number.isFinite(value)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value):'Unavailable';}

export default function R6MissedBuySecondChanceCard({review,onConfirm,onSave,busy=false}){
 const [confirmed,setConfirmed]=useState(false),[ownerConfirmation,setOwnerConfirmation]=useState(null),[error,setError]=useState(''),[receipt,setReceipt]=useState(null);
 const [shares,setShares]=useState(review?.intent?.freshShares||review?.candidate?.originalApprovedShares||1);
 const [price,setPrice]=useState(review?.quote||''),[fee,setFee]=useState('0'),[executedAt,setExecutedAt]=useState(localDateTime());
 if(!review)return null;
 const pending=review.status==='NEEDS_OWNER_CONFIRMATION',ready=review.status==='READY_FOR_MANUAL_RECHECK';
 async function confirmOwner(){
  setError('');try{const confirmation={candidateIdentity:review.requiredConfirmation?.candidateIdentity,accountRevision:review.requiredConfirmation?.accountRevision,
   noFillConfirmed:true,noPendingOrderConfirmed:true,confirmedAt:new Date().toISOString()};await onConfirm(confirmation);setOwnerConfirmation(confirmation);setConfirmed(false);}
  catch(reason){setError(String(reason?.message||'The owner confirmation could not be verified.'));}
 }
 async function record(event){
  event.preventDefault();setError('');setReceipt(null);
  const quantity=Number(shares),fillPrice=Number(price),feeValue=Number(fee),time=new Date(executedAt);
  if(!ready||!confirmed||!Number.isSafeInteger(quantity)||quantity<1||quantity>review.intent.freshShares||
    !Number.isFinite(fillPrice)||fillPrice<=0||!Number.isFinite(feeValue)||feeValue<0||!Number.isFinite(time.getTime())){
   setError('Enter the actual later-date shares, price, fee and time, then confirm that the trade already executed.');return;
  }
  const id=globalThis.crypto?.randomUUID?.();if(!id){setError('A secure fill reference could not be created. Refresh this review.');return;}
  try{
   const saved=await onSave({intent:review.intent,confirmation:ownerConfirmation,id,planId:'r6-missed-buy:'+review.intent.id,intentId:review.intent.id,symbol:review.intent.symbol,side:'buy',
    shares:quantity,price:fillPrice,fee:feeValue,executedAt:time.toISOString()});
   if(!saved?.id||saved.id!==id)throw new Error('The saved missed-buy receipt is unavailable. Check Saved completed trades before retrying.');
   setReceipt(saved);setConfirmed(false);setPrice('');setFee('0');setExecutedAt(localDateTime());
  }catch(reason){setError(String(reason?.message||'The missed-buy fill could not be recorded. Check saved state before retrying.'));}
 }
 const tone=pending||ready?'action':review.status==='WAIT'?'blocked':'waiting';
 return <section className={`card r6MissedBuy ${tone}`} aria-label="R6 missed-buy second chance">
  <h2>R6 missed-buy second chance</h2>
  <p><b>{pending?'Owner confirmation required':ready?'Manual recheck ready':review.status==='WAIT'?'Second-chance review waiting':'No second-chance purchase'}</b></p>
  <p role="status">{review.reason}</p>
  {review.candidate&&<dl><div><dt>Original stock</dt><dd>{review.candidate.symbol}</dd></div><div><dt>Original opening price</dt><dd>{money(review.candidate.originalOpeningPrice)}</dd></div><div><dt>Review window ends</dt><dd>{review.candidate.expiresAtOpening||'Unavailable'}</dd></div></dl>}
  {pending&&<><p>R6 found one retained original checked offer. It is not proof that Schwab did not fill it.</p><label className="confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I checked Schwab and confirm this exact original offer had no full or partial fill and no outstanding broker order.</label><button type="button" onClick={confirmOwner} disabled={busy||!confirmed}>Confirm no fill / no pending order</button></>}
  {ready&&<><p>Current server checks passed for the later session. This is still manual-only; no order has been submitted.</p><form onSubmit={record}><div className="fields"><label>Actual shares filled<input aria-label="Actual missed-buy shares filled" type="number" min="1" max={review.intent.freshShares} step="1" value={shares} onChange={e=>setShares(e.target.value)}/></label><label>Actual execution price<input aria-label="Actual missed-buy execution price" type="number" min="0" step="any" value={price} onChange={e=>setPrice(e.target.value)}/></label><label>Actual fee ($)<input aria-label="Actual missed-buy fee" type="number" min="0" step="any" value={fee} onChange={e=>setFee(e.target.value)}/></label><label>Execution time<input aria-label="Actual missed-buy execution time" type="datetime-local" step="1" value={executedAt} onChange={e=>setExecutedAt(e.target.value)}/></label></div><label className="confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I manually executed this purchase and these are the actual fill details.</label><button type="submit" disabled={busy||!confirmed}>{busy?'Saving confirmed fill…':'Record actual missed-buy fill'}</button></form></>}
  {error&&<p role="alert">{error}</p>}{receipt&&<p role="status"><b>Saved actual {receipt.symbol} buy</b> {receipt.shares} shares at {money(receipt.price)}. Do not record it again.</p>}
  <p className="disclaimer">Manual recommendation only. No order is submitted. A recorded fill is bound to the retained original proof and this later review date.</p>
  <style jsx>{`.r6MissedBuy{border-color:#94a3b8}.r6MissedBuy.action{border-color:#f59e0b;background:#fffbeb}.r6MissedBuy.blocked{border-color:#fca5a5;background:#fff7f7}.r6MissedBuy dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.r6MissedBuy dl div{border:1px solid #dbe3ee;border-radius:9px;background:#fff;padding:9px;min-width:0}.r6MissedBuy dt{color:#64748b;font-size:12px;font-weight:700}.r6MissedBuy dd{margin:4px 0 0;font-weight:800}.r6MissedBuy .fields{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.r6MissedBuy .fields label{display:flex;flex-direction:column;gap:4px;font-weight:700;font-size:12px}.r6MissedBuy .fields input{min-width:0}.r6MissedBuy .confirm{display:flex;align-items:flex-start;gap:8px;margin:12px 0}.r6MissedBuy .confirm input{margin-top:3px}.r6MissedBuy .disclaimer{font-size:12px;color:#64748b}@media(max-width:700px){.r6MissedBuy dl{grid-template-columns:1fr 1fr}.r6MissedBuy .fields{grid-template-columns:1fr 1fr}}`}</style>
 </section>;
}
