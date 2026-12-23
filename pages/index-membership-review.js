import {useCallback,useEffect,useState} from 'react';

const KEY='stock_screener_portfolio_sync_key_v1';
async function jsonPost(url,key,body){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body),cache:'no-store'});
 const value=await response.json().catch(()=>({error:'The server returned an unreadable response.'}));
 if(!response.ok)throw new Error(value.error||'The request failed.');
 return value;
}
function parseJson(text,label){try{return JSON.parse(text);}catch{throw new Error(label+' must be valid JSON.');}}
function failureReason(code,source){
 const reasons={HTTP_401:'FMP rejected the membership request with HTTP 401.',HTTP_403:'FMP denied access to the membership endpoint with HTTP 403.',
  HTTP_429:'FMP rate-limited the membership request.',HTTP_500:'FMP returned an internal server error.',HTTP_502:'FMP returned a gateway error.',HTTP_503:'FMP reported the membership service unavailable.',
  NETWORK:'The FMP membership request timed out or could not reach the provider.',NOT_CONFIGURED:'FMP credentials are unavailable.',SOURCE_FORMAT:'FMP returned an invalid membership response.',COVERAGE:'FMP membership data was incomplete or outside the accepted coverage range.'};
 return code?(reasons[code]||'Automated FMP membership verification failed with '+code+'.')+(source?' Source: '+source+'.':''):'No current provider failure is recorded.';
}
function Changes({rows=[],title,format}){return <section className="box"><h3>{title}</h3>{rows.length?<ul>{rows.map((row,index)=><li key={row.symbol+'-'+index}><b>{row.symbol}</b> {format(row)}</li>)}</ul>:<p>None</p>}</section>;}
export default function IndexMembershipReview(){
 const[key,setKey]=useState(''),[state,setState]=useState(null),[snapshotText,setSnapshotText]=useState(''),[changesText,setChangesText]=useState('[]'),[evidenceText,setEvidenceText]=useState('[]'),[coverageAttested,setCoverageAttested]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const load=useCallback(async ownerKey=>{
  if(!ownerKey)return;
  const response=await fetch('/api/c1-index-manual-review',{headers:{Authorization:'Bearer '+ownerKey},cache:'no-store'});
  const value=await response.json().catch(()=>({error:'Unreadable verification response.'}));
  if(!response.ok)throw new Error(value.error||'Unable to load membership review.');
  setState(value);
 },[]);
 useEffect(()=>{const stored=localStorage.getItem(KEY)||'';setKey(stored);if(stored)load(stored).catch(reason=>setError(reason.message));},[load]);
 async function run(action,payload){
  setBusy(true);setError('');setMessage('');
  try{const value=await jsonPost('/api/c1-index-manual-review',key,payload);if(value.proposal)setMessage('Proposal saved. Review every change and evidence item before approval.');else setMessage(action==='approve'?'Index membership confirmed for this market session.':'Proposal rejected and retained in the audit record.');
   await load(key);
  }catch(reason){setError(reason.message);}finally{setBusy(false);}
 }
 async function submitProposal(event){
  event.preventDefault();
  try{
   const snapshot=snapshotText.trim()?parseJson(snapshotText,'Snapshot'):undefined;
   const changes=parseJson(changesText,'Changes'),evidence=parseJson(evidenceText,'Evidence');
   if(!Array.isArray(changes)||!Array.isArray(evidence))throw new Error('Changes and evidence must be JSON arrays.');
   await run('propose',{operation:'propose',...(snapshot?{snapshot}:{}),changes,evidence,completenessAttested:coverageAttested});
  }catch(reason){setError(reason.message);}
 }
 const review=state?.review||{},failure=state?.indexFailure||{},pending=review.pending;
 const addRows=pending?.additions||[],removeRows=pending?.removals||[],sectorRows=pending?.sectorChanges||[];
 return <main style={{maxWidth:1000,margin:'24px auto',padding:'0 18px',fontFamily:'system-ui, sans-serif',color:'#19212b'}}>
  <a href="/" style={{display:'inline-block',marginBottom:16}}>← Back to R6</a>
  <h1>Index membership verification</h1>
  <p>FMP remains the automated primary source. This owner review is available only when automated membership verification cannot complete. It records a session-scoped membership confirmation and leaves every trading, quote, account, funding, event, risk, and execution check active.</p>
  {!key&&<p role="alert">Open the main R6 screen once so this browser can load its existing owner key, then return here.</p>}
  <section className="box">
   <h2>Current verification state</h2>
   <p><b>Target market session</b> {review.targetDate||'Unavailable'}</p>
   <p><b>Last verified membership date</b> {review.lastVerifiedMembershipDate||'No saved FMP membership receipt'} {review.lastFmpObservedAt?'(FMP observed '+new Date(review.lastFmpObservedAt).toLocaleString()+')':''}</p>
   <p><b>Automated verification</b> {failure.status||'unknown'}{failure.code?' · '+failure.code:''}{failure.source?' · '+failure.source:''}</p>
   <p><b>Failure reason</b> {failureReason(failure.code,review.automationFailure?.source||failure.source)||review.baselineUnavailableReason}</p>
   <p><b>Last automated attempt</b> {failure.lastAttemptAt?new Date(failure.lastAttemptAt).toLocaleString():'Not recorded'}</p>
   {review.manualFallbackActive&&<p role="status"><b>Owner-confirmed membership is active for this session.</b> The confirmation expires for the next market session and does not certify execution readiness.</p>}
  </section>
  {pending&&<section className="box" aria-label="Pending proposed index membership">
   <h2>Proposed change review</h2><p>Target {pending.targetDate} · {pending.memberCount} complete constituents · baseline {pending.baselineDate} · proposal {pending.id}</p>
   <Changes title="Proposed additions" rows={addRows} format={row=>row.name+' · '+row.sector+' · CIK '+row.cik}/>
   <Changes title="Proposed removals" rows={removeRows} format={row=>row.name+' · '+row.sector+' · CIK '+row.cik}/>
   <Changes title="Proposed sector changes" rows={sectorRows} format={row=>row.from+' → '+row.to}/>
   <section className="box"><h3>Independent supporting evidence and effective dates</h3>{(pending.evidence||[]).map((item,index)=><p key={item.url+index}><b>{item.kind}</b> · published {item.publishedDate} · effective {item.effectiveDate} · <a href={item.url} target="_blank" rel="noreferrer">{item.url}</a>{item.note?' · '+item.note:''}</p>)}</section>
   <p>Review the official source yourself. An approval confirms only the membership evidence shown above.</p>
   <button type="button" disabled={busy||!key} onClick={()=>run('approve',{operation:'approve',proposalId:pending.id})}>Approve membership for this session</button>{' '}
   <button type="button" disabled={busy||!key} onClick={()=>run('reject',{operation:'reject',proposalId:pending.id})}>Reject and retain evidence</button>
  </section>}
  <form className="box" onSubmit={submitProposal}>
   <h2>Supply evidence when FMP is unavailable</h2>
   <p>Paste either a current S&P constituent snapshot, or leave the snapshot empty and provide official effective-dated changes. A full snapshot uses an array of 490–520 rows with symbol, name, sector, and ten-digit CIK.</p>
   <label>Current authoritative snapshot JSON (optional)<input type="file" accept=".json,application/json" onChange={async event=>{const file=event.target.files?.[0];if(file)setSnapshotText(await file.text());}} /><textarea rows={9} value={snapshotText} onChange={event=>setSnapshotText(event.target.value)} placeholder={'{\n  "asOfDate": "YYYY-MM-DD",\n  "sourceUrl": "https://www.spglobal.com/...",\n  "members": [{"symbol":"AAA","name":"Example Corp","sector":"Industrials","cik":"0000000000"}]\n}'} /></label>
   <label>Official change evidence JSON (required for changes) <textarea rows={9} value={changesText} onChange={event=>setChangesText(event.target.value)} placeholder={'[{"symbol":"AAA","action":"add","sector":"Industrials","effectiveDate":"YYYY-MM-DD","announcedDate":"YYYY-MM-DD","sourceUrl":"https://press.spglobal.com/...","name":"Example Corp","cik":"0000000000","identityUrl":"https://www.sec.gov/edgar/browse/?CIK=0000000000"}]'} /></label>
   <label>Supporting evidence JSON<textarea rows={9} value={evidenceText} onChange={event=>setEvidenceText(event.target.value)} placeholder={'[{"kind":"sp500-constituents","url":"https://www.spglobal.com/...","publishedDate":"YYYY-MM-DD","effectiveDate":"YYYY-MM-DD","note":"Reviewed official current constituent list"},{"kind":"security-identity","url":"https://www.sec.gov/edgar/browse/?CIK=0000000000","publishedDate":"YYYY-MM-DD","effectiveDate":"YYYY-MM-DD","note":"CIK matches issuer"}]'} /></label>
   <p>Accepted sources are official S&P DJI, SEC issuer identity, and official fund sources for corroboration. The app validates dates, allowed HTTPS domains, constituent count, unique tickers, sectors, CIK identity, event consistency, and conflict-free replay. It stores the submitted evidence and a content-addressed decision record.</p>
   <label style={{fontWeight:400}}><input type="checkbox" checked={coverageAttested} onChange={event=>setCoverageAttested(event.target.checked)} required /> I reviewed the complete official membership interval from the last FMP verification through this market session. The supplied snapshot is complete, or the listed official changes and effective dates include every change in that interval.</label>
   <button type="submit" disabled={busy||!key||!coverageAttested}>Validate and propose</button>
  </form>
  {review.approved&&<section className="box"><h2>Most recent owner decision</h2><p>{review.approved.active?'Approved for this market session':'Approval is expired'} · {review.approved.targetDate} · {review.approved.approvedAt}</p></section>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  <style dangerouslySetInnerHTML={{__html:'.box{border:1px solid #d7dde4;border-radius:10px;padding:16px;margin:16px 0;background:#fff}label{display:block;font-weight:600;margin:14px 0}textarea{display:block;width:100%;box-sizing:border-box;margin-top:8px;padding:10px;border:1px solid #9ca8b5;border-radius:6px;font:13px/1.4 ui-monospace,monospace}button{padding:9px 13px;border-radius:6px;border:1px solid #172a43;background:#172a43;color:#fff;cursor:pointer}button:disabled{opacity:.55;cursor:not-allowed}li{margin:6px 0}a{overflow-wrap:anywhere}'}} />
 </main>;
}

