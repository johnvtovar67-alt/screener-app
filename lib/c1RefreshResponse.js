const stages=new Set(['account-read','account-refresh','conflict-recovery','opening-review','screen-response','broker-cash-review','qqq-fill-receipt']);
const codes=new Set(['ACCOUNT_RESPONSE_JSON_INVALID','ACCOUNT_RESPONSE_INTERRUPTED','ACCOUNT_RESPONSE_INVALID',
 'ACCOUNT_RESPONSE_TIMEOUT','SCREEN_RESPONSE_JSON_INVALID','SCREEN_RESPONSE_INTERRUPTED','SCREEN_RESPONSE_INVALID','SCREEN_HTTP_FAILED','QQQ_FILL_RECEIPT_INVALID']);

// Fixed browser diagnostics only. Never log the response body, error/message,
// URL, request headers, account identity, holdings or provider details.
export function c1RefreshResponseError(response,{message,stage,code}){
 const safeStage=stages.has(stage)?stage:'account-read',safeCode=codes.has(code)?code:'ACCOUNT_RESPONSE_INVALID';
 let requestId=null;
 try{const id=response?.headers?.get('x-c1-request-id');if(/^(?:[a-f0-9]{10}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(id||''))requestId=id;}catch{}
 const status=Number.isInteger(response?.status)&&response.status>=100&&response.status<=599?response.status:null;
 try{console.warn('C1_REFRESH_FAILURE',JSON.stringify({stage:safeStage,code:safeCode,status,requestId}));}catch{}
 const error=new Error(message);error.code=safeCode;error.stage=safeStage;error.requestId=requestId;return error;
}

const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const rows=value=>Array.isArray(value)&&value.every(row=>record(row)&&typeof row.symbol==='string'&&row.symbol.length>0);
const records=value=>Array.isArray(value)&&value.every(record);
const positionShape=position=>records(position.stops)&&records(position.exits)&&records(position.reviewRules)&&
 ['entryReviews','recentMomentumReviews'].every(field=>position[field]==null||records(position[field]));
function decisionShape(decision){
 return record(decision)&&decision.contract==='c1-account-decision-v1'&&typeof decision.decisionId==='string'&&decision.decisionId.length>0&&
  Number.isSafeInteger(decision.revision)&&rows(decision.positions)&&decision.positions.every(positionShape)&&
  (decision.opportunities==null||rows(decision.opportunities))&&
  (decision.stockScreen?.candidates==null||rows(decision.stockScreen.candidates));
}

// Validate core decision/position collections before replacing a verified view.
// This is a structural boundary, not a complete economic or response schema.
// It never normalizes data, generates orders or relaxes economic gates.
async function readC1ResponseBody(response,{stage,message}){
 let data,timer;
 // Match the existing account-read budget for a body stalled after headers.
 // Expiry stops waiting only: it never aborts/repeats a possibly committed POST.
 try{data=await Promise.race([Promise.resolve().then(()=>response.json()),new Promise((_,reject)=>{
  timer=setTimeout(()=>{const error=new Error(message);error.name='C1AccountBodyTimeout';reject(error);},90000);
 })]);}
 catch(error){throw c1RefreshResponseError(response,{message,stage,code:error?.name==='C1AccountBodyTimeout'?'ACCOUNT_RESPONSE_TIMEOUT':error?.name==='SyntaxError'?'ACCOUNT_RESPONSE_JSON_INVALID':'ACCOUNT_RESPONSE_INTERRUPTED'});}
 finally{clearTimeout(timer);}
 return data;
}
// Opening views can carry three copies of a 500-symbol decision. Only omit an
// entire JSON value when it is byte-equivalent to the primary decision.
const openingCopies=['executionDecision','completedDecision'];
const openingFields=['stockScreen','weeklyScreenEvidence'];
export function compactC1OpeningResponse(view){
 if(!record(view?.decision)||Object.hasOwn(view,'openingWireCopies'))return view;
 const aliases={}, compact={...view};
 const baseline=new Map(),same=(key,first,other)=>{
  if(first===other)return true;
  if(!baseline.has(key))baseline.set(key,JSON.stringify(first));
  return baseline.get(key)===JSON.stringify(other);
 };
 for(const key of openingCopies){
  const candidate=view[key];
  if(!record(candidate))continue;
  if(same('*',view.decision,candidate)){
   aliases[key]=['*'];delete compact[key];continue;
  }
  const fields=openingFields.filter(field=>record(view.decision[field])&&record(candidate[field])&&same(field,view.decision[field],candidate[field]));
  if(!fields.length)continue;
  aliases[key]=fields;compact[key]={...candidate};
  for(const field of fields)delete compact[key][field];
 }
 return Object.keys(aliases).length?{...compact,openingWireCopies:aliases}:view;
}
function expandOpeningResponse(data){
 if(!record(data)||!Object.hasOwn(data,'openingWireCopies'))return data;
 const {openingWireCopies:aliases,...view}=data;
 if(!record(aliases)||!decisionShape(view.decision)||!Object.keys(aliases).length)throw Error();
 const clone=value=>JSON.parse(JSON.stringify(value));
 for(const [key,fields] of Object.entries(aliases)){
  if(!openingCopies.includes(key)||!Array.isArray(fields)||!fields.length||new Set(fields).size!==fields.length)throw Error();
  if(fields.length===1&&fields[0]==='*'){
   if(Object.hasOwn(view,key))throw Error();
   view[key]=clone(view.decision);
  }else{
   if(!record(view[key]))throw Error();
   const copy={...view[key]};
   for(const field of fields){
    if(!openingFields.includes(field)||Object.hasOwn(copy,field)||!record(view.decision[field]))throw Error();
    copy[field]=clone(view.decision[field]);
   }
   view[key]=copy;
  }
 }
 return view;
}
export async function readC1AccountResponse(response,{stage='account-read'}={}){
 const message='The saved account response could not be verified. Reload the saved account before retrying any changes.';
 let data=await readC1ResponseBody(response,{stage,message});
 if(response.ok&&stage==='opening-review')try{data=expandOpeningResponse(data);}
 catch{throw c1RefreshResponseError(response,{message,stage,code:'ACCOUNT_RESPONSE_INVALID'});}
 // A joined opening owns both decision views in one response. Its completed
 // account and live projection must agree on source, account and revision.
 if(response.ok&&data?.sharedTabOpening===true){
  const completed=data.completedDecision,live=data.executionDecision;
  if(stage!=='opening-review'||!decisionShape(completed)||!decisionShape(live)||!decisionShape(data.decision)||
     [live,data.decision].some(value=>value.sourceSessionDate!==completed.sourceSessionDate||value.revision!==completed.revision||
      value.decisionId.split(':')[0]!==completed.decisionId.split(':')[0]))
   throw c1RefreshResponseError(response,{message,stage,code:'ACCOUNT_RESPONSE_INVALID'});
 }
 if(response.ok&&(!record(data)||!decisionShape(data.decision)||(data.executionDecision!=null&&!decisionShape(data.executionDecision))))
  throw c1RefreshResponseError(response,{message,stage,code:'ACCOUNT_RESPONSE_INVALID'});
 return data;
}

const qqqReceiptSleeves=['base','cooldown15','sector40'];
const qqqExitTriggers=new Set(['allocation-loss','ten-percent-stop','pre-review-close','owner-confirmed-sale']);
function temporaryQqqFillShape(fill){
 if(!record(fill)||typeof fill.id!=='string'||!fill.id||fill.id.length>128||typeof fill.planId!=='string'||!fill.planId||fill.planId.length>200||
  fill.symbol!=='QQQ'||!['buy','sell'].includes(fill.side)||!Number.isSafeInteger(fill.shares)||fill.shares<1||!finite(fill.price)||fill.price<=0||
  !finite(fill.fee)||fill.fee<0||typeof fill.executedAt!=='string'||!Number.isFinite(Date.parse(fill.executedAt))||!day(fill.sessionDate)||
  typeof fill.recordedAt!=='string'||!Number.isFinite(Date.parse(fill.recordedAt))||!records(fill.attribution)||fill.attribution.length!==3||
  new Set(fill.attribution.map(row=>row?.sleeve)).size!==3||!qqqReceiptSleeves.every(sleeve=>fill.attribution.some(row=>row.sleeve===sleeve))||
  fill.attribution.some(row=>!finite(row.shares)||row.shares<0)||Math.abs(fill.attribution.reduce((sum,row)=>sum+row.shares,0)-fill.shares)>1e-7)return false;
 if(fill.side==='buy'&&(!finite(fill.referencePrice)||fill.referencePrice<=0))return false;
 if(fill.side==='sell'&&!qqqExitTriggers.has(fill.exitTrigger))return false;
 return fill.nextReviewOpeningDate===undefined||day(fill.nextReviewOpeningDate);
}
function temporaryQqqPositionShape(position){
 if(!record(position)||!Number.isSafeInteger(position.shares)||position.shares<0||!finite(position.basis)||position.basis<0||
  typeof position.open!=='boolean'||position.open!==(position.shares>0)||!record(position.ledger)||
  position.ledger.contract!=='r6-temporary-qqq-ledger-v1'||position.ledger.version!==1||!Number.isSafeInteger(position.ledger.revision)||
  position.ledger.revision<0||!records(position.ledger.fills)||!position.ledger.fills.every(temporaryQqqFillShape)||
  new Set(position.ledger.fills.map(fill=>fill.id)).size!==position.ledger.fills.length||
  !finite(position.realizedNet)||Math.abs(position.ledger.fills.reduce((sum,fill)=>sum+(fill.side==='buy'?fill.shares:-fill.shares),0)-position.shares)>1e-7)return false;
 return !position.open||finite(position.averageEntry)&&position.averageEntry>0;
}
// QQQ fill responses are deliberately narrower than account responses. They
// carry an exact saved transaction plus its separate-lot state, not a full
// account decision. Keep this parser separate so lost-response recovery does
// not weaken the full-account decision contract.
export async function readC1TemporaryQqqFillReceipt(response,{expectedTicket=null,fillId=null}={}){
 const message='The saved temporary QQQ receipt could not be verified. Check the saved account before retrying.';
 let data;
 try{data=await readC1ResponseBody(response,{stage:'qqq-fill-receipt',message});}
 catch(error){throw error;}
 const invalid=()=>{throw c1RefreshResponseError(response,{message,stage:'qqq-fill-receipt',code:'QQQ_FILL_RECEIPT_INVALID'});};
 if(!response?.ok||!record(data)||!temporaryQqqFillShape(data.savedTemporaryQqqFill)||!temporaryQqqPositionShape(data.temporaryQqqPosition))return invalid();
 const fill=data.savedTemporaryQqqFill;
 if(typeof fillId==='string'&&fill.id!==fillId)return invalid();
 const ledgerReceipt=data.temporaryQqqPosition.ledger.fills.find(row=>row.id===fill.id);
 if(!ledgerReceipt||Object.keys(fill).some(key=>JSON.stringify(ledgerReceipt[key])!==JSON.stringify(fill[key])))return invalid();
 if(expectedTicket){
  if(!record(expectedTicket)||!['id','planId','symbol','side','shares','price','fee','executedAt'].every(key=>fill[key]===expectedTicket[key])||
    expectedTicket.exitTrigger!==undefined&&fill.exitTrigger!==expectedTicket.exitTrigger||
    expectedTicket.nextReviewOpeningDate!==undefined&&fill.nextReviewOpeningDate!==expectedTicket.nextReviewOpeningDate)return invalid();
 }
 if(fillId!==null&&!Number.isSafeInteger(data.revision)||Number.isSafeInteger(data.revision)&&data.revision<0)return invalid();
 if(fill.side==='buy'&&data.temporaryQqqPosition.shares<fill.shares||fill.side==='sell'&&data.temporaryQqqPosition.shares>data.temporaryQqqPosition.ledger.fills.reduce((sum,row)=>sum+(row.side==='buy'?row.shares:-row.shares),0))return invalid();
 return data;
}

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const hexId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const allocationIds=new Set(['base','cooldown15','sector40']);
const stringRows=value=>Array.isArray(value)&&value.every(row=>typeof row==='string');
const shareAllocations=value=>records(value)&&value.length>0&&value.length<=3&&new Set(value.map(row=>row.sleeve)).size===value.length&&
 value.every(row=>allocationIds.has(row.sleeve)&&Number.isSafeInteger(row.shares)&&row.shares>0);
function cashReviewShape(review,expectedRevision){
 if(!record(review)||review.contract!=='c1-broker-statement-review-v1'||review.status!=='review-only'||!hexId(review.reviewId)||
  !hexId(review.statementReviewId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||review.revision!==expectedRevision||review.financialValid!==true||
  !record(review.window)||!day(review.window.from)||!day(review.window.through)||review.window.from>review.window.through||
  !record(review.statement)||!Number.isSafeInteger(review.statement.rowCount)||review.statement.rowCount<1||
  !['originalLedgerCash','afterKnownEventsCash','externalCapitalNet','pnlCashNet','tradeCashAdjustment'].every(field=>finite(review[field])))return false;
 const residual=review.remainingRoundedBalanceAdjustment,preview=review.financialPreview,cash=review.currentBrokerAvailability;
 if(!record(residual)||residual.allowed!==true||residual.limit!==5||!finite(residual.amount)||Math.abs(residual.amount)>5||
  !record(cash)||cash.brokerageCashCurrent!==true||!finite(cash.brokerageCash)||cash.brokerageCash<0||
  !record(preview)||!day(preview.sourceSessionDate)||preview.valuationBasis!=='accepted-close-and-recorded-fills'||
  preview.capitalAttribution!=='proportional-marked-allocation-equity'||preview.capitalRiskTreatment!=='proportional-nav-no-reset'||
  !finite(preview.currentCash)||preview.currentCash<0||!finite(preview.accountingCash)||Math.abs(preview.currentCash-preview.accountingCash)>.0100001||
  Math.abs(preview.currentCash-cash.brokerageCash)>.0100001||!stringRows(preview.preserved)||
  !records(preview.allocations)||preview.allocations.length!==3||new Set(preview.allocations.map(row=>row.sleeve)).size!==3||
  !preview.allocations.every(row=>allocationIds.has(row.sleeve)&&finite(row.rawHistoricalPeak)&&row.rawHistoricalPeak>0&&
   finite(row.adjustedOperationalReference)&&row.adjustedOperationalReference>0&&finite(row.currentEquity)&&finite(row.currentDrawdownPct)&&
   typeof row.pendingCompletedExit==='boolean'&&Number.isSafeInteger(row.appliedEpochCount)&&row.appliedEpochCount>=0))return false;
 for(const field of ['externalCapitalFlows','pnlCashEvents'])if(!records(review[field])||!review[field].every(row=>day(row.date)&&typeof row.kind==='string'&&finite(row.netCash)))return false;
 for(const field of ['matchedTrades','matchedTradeNetCashAdjustments'])if(!records(review[field])||!review[field].every(row=>
  day(row.date)&&typeof row.symbol==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(row.symbol)&&['buy','sell'].includes(row.side)&&
  Number.isSafeInteger(row.quantity)&&row.quantity>0&&finite(row.cashAdjustment)))return false;
 const proposal=review.plannedSaleCorrection;
 return proposal==null||record(proposal)&&hexId(proposal.proposalId)&&records(proposal.rows)&&proposal.rows.length>0&&proposal.rows.every(row=>
  typeof row.symbol==='string'&&/^[A-Z][A-Z0-9.-]{0,15}$/.test(row.symbol)&&Number.isSafeInteger(row.shares)&&row.shares>0&&
  Number.isSafeInteger(row.remainingShares)&&row.remainingShares>=0&&finite(row.basisBefore)&&row.basisBefore>=0&&finite(row.basisAfter)&&row.basisAfter>=0&&
  shareAllocations(row.allocationsBefore)&&shareAllocations(row.allocationsAfter)&&
  row.allocationsBefore.reduce((sum,part)=>sum+part.shares,0)===row.shares&&row.allocationsAfter.reduce((sum,part)=>sum+part.shares,0)===row.shares);
}

// A read-only proposal has no account decision. Its distinct response boundary
// must not weaken the decision checks used by account reads and mutations.
export async function readC1BrokerCashReviewResponse(response,{expectedRevision}={}){
 const stage='broker-cash-review',message='The brokerage cash review response could not be verified. Review the retained statement again.';
 const data=await readC1ResponseBody(response,{stage,message});
 if(response.ok&&(!record(data)||!cashReviewShape(data.cashReview,expectedRevision)))
  throw c1RefreshResponseError(response,{message,stage,code:'ACCOUNT_RESPONSE_INVALID'});
 return data;
}

// Only this read-only review operation uses the request deadline. Confirmation
// and trade mutations keep their existing uncertain-response handling.
export async function requestC1BrokerCashReview(key,{statementText,expectedRevision,targetAccountHash},fetcher=fetch){
 let timer,expired=false,lastResponse=null;
 const deadline=new Promise((_,reject)=>{
  timer=setTimeout(()=>{expired=true;reject(c1RefreshResponseError(lastResponse,{stage:'broker-cash-review',code:'ACCOUNT_RESPONSE_TIMEOUT',
   message:'The read-only brokerage cash review timed out. Your statement is retained; try reviewing it again.'}));},90000);
 });
 const request=async()=>{
  const response=await fetcher('/api/c1-account',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},
   body:JSON.stringify({operation:'review-broker-cash-history',statementText,expectedRevision,
    ...(typeof targetAccountHash==='string'&&targetAccountHash?{targetAccountHash}:{})}),cache:'no-store'});
  if(expired)return;
  lastResponse=response;
  const value=await readC1BrokerCashReviewResponse(response,{expectedRevision});
  if(!expired)return {response,value};
 };
 try{return await Promise.race([request(),deadline]);}
 finally{clearTimeout(timer);}
}
