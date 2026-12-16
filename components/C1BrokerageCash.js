import {useEffect,useId,useRef,useState} from 'react';

const money=value=>Number.isFinite(value)?value.toLocaleString('en-US',{style:'currency',currency:'USD'}):'Not entered';

export default function C1BrokerageCash({decision,onSave,busy=false,savedAccountExpected=false}){
 const [balance,setBalance]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [expanded,setExpanded]=useState(false),editorId=useId(),input=useRef(null),updateButton=useRef(null);
 useEffect(()=>{
  setBalance(Number.isFinite(decision?.brokerageCash)?decision.brokerageCash.toFixed(2):'');
 },[decision?.revision,decision?.brokerageCash]);
 useEffect(()=>{
  if(expanded)input.current?.focus();else if(saved)updateButton.current?.focus();
 },[expanded,saved]);
 async function submit(event){
  event.preventDefault();setError('');setSaved(false);
  const value=Number(balance);
  if(!balance.trim()||!Number.isFinite(value)||value<0||Math.abs(value*100-Math.round(value*100))>1e-7){setError('Enter a nonnegative brokerage cash balance with cents precision.');return;}
  try{await onSave(value,decision.revision);setSaved(true);setExpanded(false);}catch(cause){setError(cause.message);}
 }
 if(!decision&&savedAccountExpected)return <section className="card brokerageCash" aria-label="Brokerage cash">
  <p role="status">{busy?'Loading saved brokerage cash…':'Saved brokerage cash is unavailable for this review.'}</p>
 </section>;
 return <section className="card brokerageCash" aria-label="Brokerage cash">
  <div className="brokerageCashSummary">
   <p><span>{Number.isFinite(decision?.brokerageCash)&&decision.brokerageCashCurrent!==true?'Recorded Schwab cash (update required)':'Schwab cash available to trade'} <b>{money(decision?.brokerageCash)}</b></span></p>
   <button ref={updateButton} type="button" aria-expanded={expanded} aria-controls={editorId} disabled={busy||!decision} onClick={()=>setExpanded(!expanded)}>Update</button>
  </div>
  {decision?.brokerageCashObservedAt&&<p className="sub">Broker balance observed {new Date(decision.brokerageCashObservedAt).toLocaleString()} · {decision.brokerageCashCurrent?'Current':'Update required'}</p>}
  {!decision?.brokerageCashCurrent&&<p role="status">{decision?.brokerageCashReason||'Enter a current brokerage balance before a new purchase.'}</p>}
  <div id={editorId} className="brokerageCashEditor" hidden={!expanded}>
   <p className="sub">Manually enter cash available to trade shown at Schwab after any account activity. The screener has no live Schwab connection. Recorded fills after this observation adjust this value once. Historical sleeve accounting is retained.</p>
   <form className="inputs" onSubmit={submit}>
    <label>Actual brokerage cash <input ref={input} aria-label="Actual brokerage cash" type="number" min="0" step="0.01" value={balance} onChange={event=>{setBalance(event.target.value);setSaved(false);}} disabled={busy||!decision}/></label>
    <button type="submit" disabled={busy||!decision}>{busy?'Saving brokerage cash…':'Update Brokerage Cash'}</button>
   </form>
  </div>
  {!decision&&<p role="status">Connect and load the saved account to update brokerage cash.</p>}
  {error&&<p role="alert">{error}</p>}
  {saved&&<p role="status">Brokerage cash saved. Strategy accounting is unchanged.</p>}
 </section>;
}
