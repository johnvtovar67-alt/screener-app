// Supplemental source evidence. It never rewrites a legacy accepted session.
import {createHash} from 'node:crypto';
import {c1WeeklyFormationReceipt} from './c1WeeklyFormation';
import {isUsMarketSessionDay} from './marketSession';
import {relativeFacts,sourceSignal,canonicalObservation} from './c1WeeklyRelativeFacts';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
const copy=x=>JSON.parse(JSON.stringify(x)),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=x=>typeof x==='number'&&Number.isFinite(x),canonical=s=>({'BRK-B':'BRK.B','BF-B':'BF.B'}[s]||s);
const RECEIPT_KEYS=['provider','membershipEndpoint','membershipSha256','membershipCheckedTwice','priceEndpoint','fromDate','throughDate','priceResponsesSha256','compilerSource','membershipVerification'];
export function c1WeeklySourceCalendar(fromDate,through){
 const dates=[];for(let t=Date.parse(fromDate+'T12:00:00Z');t<=Date.parse(through+'T12:00:00Z');t+=86400000){const date=new Date(t).toISOString().slice(0,10);if(isUsMarketSessionDay(date))dates.push(date);}
 if(dates.at(-1)!==through)throw new Error('Completed source date must be on the genuine exchange calendar');return dates;
}

export function c1WeeklySourceReceiptIdentity(receipt){
 if(receipt?.provider!=='FMP'||receipt.membershipCheckedTwice!==true||receipt.compilerSource!=='historicalSignalEvaluator.compilePointInTimeSignals'||
  !['membershipSha256','priceResponsesSha256'].every(k=>typeof receipt[k]==='string'&&/^[a-f0-9]{64}$/.test(receipt[k])))throw new Error('Full archived compiler/provider source receipt required');
 const manual=receipt.membershipVerification;
 if(manual&&(manual.contract!=='c1-owner-verified-index-membership-v1'||manual.targetDate!==receipt.throughDate||
  !['approvalId','proposalId','baselineId'].every(k=>typeof manual[k]==='string'&&/^[a-f0-9]{64}$/.test(manual[k]))||
  !Number.isFinite(Date.parse(manual.verifiedAt))))throw new Error('Owner-assisted membership receipt identity is invalid');
 return Object.fromEntries(RECEIPT_KEYS.filter(k=>Object.hasOwn(receipt,k)).map(k=>[k,receipt[k]]));
}
export function c1WeeklyCompletedSessionContent(session,observedAt){
 const out=copy(session),seconds=Math.floor(Date.parse(observedAt)/1000);delete out.decisionAt;
 for(const field of ['signals','positionSignals'])for(const row of out[field]||[])if(row.timestamp===seconds)delete row.timestamp;
 return out;
}
export function c1WeeklyNativeQuoteValid(row,date){
 if(!row||row.nativeQualified!==true||row.tradeObserved!==true)return false;
 if(typeof row.volume!=='number'||!Number.isFinite(row.volume)||!(row.volume>0))return false;
 for(const field of ['open','high','low','close'])if(typeof row[field]!=='number'||!Number.isFinite(row[field])||!(row[field]>0))return false;
 if(row.low>Math.min(row.open,row.close)+1e-8||row.high<Math.max(row.open,row.close)-1e-8||row.low>row.high)return false;
 for(const field of ['date','asOf'])if(Object.hasOwn(row,field)&&(typeof row[field]!=='string'||row[field].slice(0,10)!==date))return false;
 return true;
}
export function c1WeeklyNativeQuoteFromEvidence(evidence,symbol,date){
 const empty={symbol,date,open:null,high:null,low:null,close:null,volume:null,nativeQualified:false,nativeUnitsQualified:false,tradeObserved:false};
 if(!evidence||evidence.contract!=='c1-fmp-native-F-eod-v1'||evidence.provider!=='FMP'||evidence.endpoint!=='historical-price-eod/non-split-adjusted'||
  canonical(evidence.symbol)!==symbol||evidence.sourceDate!==date||evidence.requestedFrom!==date||evidence.requestedThrough!==date||
  !Array.isArray(evidence.rows)||!Number.isFinite(Date.parse(evidence.acquiredAt))||!(/^[a-f0-9]{64}$/).test(evidence.responseSHA256||'')||hash(evidence.rows)!==evidence.rowsSHA256)return empty;
 const found=evidence.rows.filter(row=>row.date===date&&canonical(row.symbol)===symbol);if(found.length!==1)return empty;
 const row=found[0],quote={...empty,...Object.fromEntries(['open','high','low','close'].map(k=>[k,row['adj'+k[0].toUpperCase()+k.slice(1)]??null])),volume:row.volume??null,
  nativeQualified:true,tradeObserved:true};
 if(!c1WeeklyNativeQuoteValid(quote,date))return empty;
 return {...quote,nativeUnitsQualified:true,sourceEndpoint:evidence.endpoint,sourceResponseSHA256:evidence.responseSHA256,sourceRowsSHA256:evidence.rowsSHA256};
}
export function c1WeeklyNativeRequiredPeers(frame,formation){
 const blocked=new Set(Object.values(C1_FROZEN_OPTIONS).flatMap(c=>c.blockedSymbols||[]));
 return frame.universeSymbols.filter(symbol=>{
  if(blocked.has(symbol))return false;
  const h=relativeFacts({frame,symbol,horizon:60}),row=sourceSignal(frame,symbol)?.row;
  return h.allowed&&formation.facts[symbol]?.available===true&&canonicalObservation(row?.researchFactors,'momentumPercentile').available;
 }).sort();
}
export function c1WeeklyPublicSourceFrame(frame,witnesses){
 if(witnesses?.contract!=='c1-original-compiler-H60-witnesses-v1'||witnesses.sourceDate!==frame.date||!Array.isArray(witnesses.rows))throw new Error('Same-compiler pre-compaction H60 witnesses required');
 const rows=new Map(witnesses.rows.map(row=>[row.field+':'+row.symbol,row]));if(rows.size!==witnesses.rows.length)throw new Error('Duplicate public H60 source witness');
 const out={...frame};
 for(const field of ['signals','positionSignals'])out[field]=(frame[field]||[]).map(signal=>{
  const w=rows.get(field+':'+signal.symbol),t=signal.entryTiming;
  if(!w||!t||w.alpha60VsSpy!==(t.alpha60VsSpy??null)||w.alpha60VsQqq!==(t.alpha60VsQqq??null)||w.asOf!==(t.asOf??null)||w.available!==(t.available===true)||w.relativeStrengthVerified!==(t.relativeStrengthVerified===true))throw new Error('Pre-compaction H60 witnesses differ from accepted public alpha/date/verification');
  for(const k of ['stockReturn60','spyReturn60','qqqReturn60'])if(Object.hasOwn(t,k)&&t[k]!==w[k])throw new Error('Public H60 witness changed an existing source field');
  return {...signal,entryTiming:{...t,...Object.fromEntries(['stockReturn60','spyReturn60','qqqReturn60'].map(k=>[k,w[k]]))}};
 });
 return out;
}
export function c1WeeklyWithNativeEvidence(supplement,nativeEvidence){
 const {contentSHA256,...body}=supplement,required=body.nativeScan.requiredSymbols;
 const nativeQuotes=body.intendedMembers.map(row=>c1WeeklyNativeQuoteFromEvidence(nativeEvidence[row.symbol],row.symbol,body.sourceDate));
 const completed=required.filter(symbol=>{const e=nativeEvidence[symbol];return e?.contract==='c1-fmp-native-F-eod-v1'&&e.provider==='FMP'&&e.endpoint==='historical-price-eod/non-split-adjusted'&&e.symbol===symbol&&e.sourceDate===body.sourceDate&&e.requestedFrom===body.sourceDate&&e.requestedThrough===body.sourceDate&&Number.isFinite(Date.parse(e.acquiredAt))&&Array.isArray(e.rows)&&hash(e.rows)===e.rowsSHA256&&/^[a-f0-9]{64}$/.test(e.responseSHA256||'');}),unavailable=nativeQuotes.filter(q=>!q.nativeUnitsQualified).map(q=>({symbol:q.symbol,reason:'same-F-native-source-unavailable',state:'UNKNOWN'}));
 const next={...body,nativeEvidence:copy(nativeEvidence),nativeQuotes,unavailable,nativeScan:{...body.nativeScan,completedSymbols:completed,complete:completed.length===required.length,status:completed.length===required.length?'COMPLETE':'PENDING',remaining:required.length-completed.length}};
 return {...next,contentSHA256:hash(next)};
}
export function buildC1WeeklySourceSupplement({input,members,histories,priceEvidence,dates,sourceReceipt,nativeEvidence={}}={}){
 if(input?.universe!=='sp500'||input?.sourceSessionDate!==input.session?.date||input.observedAt!==input.session.decisionAt||!Array.isArray(members))throw new Error('Same completed accepted S&P compiler input required');
 const sourceDate=input.sourceSessionDate,receipt=c1WeeklySourceReceiptIdentity(sourceReceipt);
 const publicFrame=c1WeeklyPublicSourceFrame(input.session,input.weeklyPublicFacts);
 if(receipt.throughDate!==sourceDate)throw new Error('Weekly source receipt cannot include future sessions');
 const qualified=(row,date)=>Boolean(row&&row.date===date&&finite(row.close)&&row.close>0&&row.tradeObserved!==false&&row.adjusted!==false);
 const formation=c1WeeklyFormationReceipt({sourceDate,dates,histories,qualified}),nativeQuotes=[],unavailable=[];
 for(const member of members){
  const symbol=canonical(member.symbol),quote=c1WeeklyNativeQuoteFromEvidence(nativeEvidence[symbol],symbol,sourceDate);
  if(!quote.nativeUnitsQualified)unavailable.push({symbol,reason:'same-F-native-source-unavailable',state:'UNKNOWN'});
  nativeQuotes.push(quote);
 }
 const intended=members.map(row=>canonical(row.symbol));if(new Set(intended).size!==intended.length)throw new Error('Unique complete original intended membership required');
 const factRows=Object.fromEntries(Object.entries(formation.facts).map(([symbol,value])=>[canonical(symbol),{...value,symbol:canonical(symbol)}]));
 const facts={...formation,facts:factRows};
 const content={contract:'c1-r6-supplemental-source-v1',sourceDate,receipt,compiledSessionContentSHA256:hash(c1WeeklyCompletedSessionContent(input.session,input.observedAt)),
  intendedMembers:members.map(row=>({...row,symbol:canonical(row.symbol)})),publicH60Witnesses:copy(input.weeklyPublicFacts),nativeQuotes,nativeEvidence:copy(nativeEvidence),unavailable,formation:facts,
  nativeEvidenceBasis:'Same-date FMP non-split-adjusted endpoint adjOHLC/volume with explicit receipt; no whole-window entry/action inventory',formationEvidenceBasis:'Original compiler adjusted price levels, all expected exchange sessions, tradeObserved/adjusted notfalse',
  nativeScan:{contract:'c1-r6-uniform-native-source-scan-v1',requiredSymbols:c1WeeklyNativeRequiredPeers(publicFrame,facts),completedSymbols:[],complete:false,status:'PENDING',remaining:0,peerPolicy:'ALL public A/formation/H60/MOM peers except original static blocks; no held preference or top-name cutoff'},
  noFutureOpeningData:true,originalCurrentCompilerUnmodified:true};
 return c1WeeklyWithNativeEvidence(content,nativeEvidence);
}
export function verifyC1WeeklySupplement(supplement){
 const {contentSHA256,...body}=supplement||{};if(body.contract!=='c1-r6-supplemental-source-v1'||hash(body)!==contentSHA256||body.noFutureOpeningData!==true||body.originalCurrentCompilerUnmodified!==true)throw new Error('Supplemental weekly source identity changed');
 c1WeeklySourceReceiptIdentity(body.receipt);if(body.receipt.throughDate!==body.sourceDate||body.formation.sourceDate!==body.sourceDate)throw new Error('Weekly source/date mismatch');
 const scan=body.nativeScan;if(scan?.contract!=='c1-r6-uniform-native-source-scan-v1'||new Set(scan.requiredSymbols).size!==scan.requiredSymbols.length||JSON.stringify(c1WeeklyWithNativeEvidence(body,body.nativeEvidence).nativeScan)!==JSON.stringify(scan))throw new Error('Uniform native acquisition evidence changed');
 return supplement;
}
export function certifyC1WeeklySupplement({book,input,supplement,now=new Date()}={}){
 verifyC1WeeklySupplement(supplement);const date=supplement.sourceDate,capture=book.captures.find(row=>row.sessionDate===date),session=book.model.sessions.find(row=>row.date===date);
 if(!capture||!session||input.sourceSessionDate!==date||new Date(input.observedAt)>now)throw new Error('Original accepted F capture and same-through-F acquisition required');
 // A newly acquired feature is authenticated against the complete archived raw
 // responses, not merely a matching current close or a recomputed target list.
 const originalReceipt=c1WeeklySourceReceiptIdentity(capture.sourceReceipt),compiledContentMismatch=hash(c1WeeklyCompletedSessionContent(session,capture.observedAt))!==supplement.compiledSessionContentSHA256;
 if(JSON.stringify(originalReceipt)!==JSON.stringify(supplement.receipt)||compiledContentMismatch){
  try{console.info('C1_WEEKLY_SOURCE_MISMATCH',JSON.stringify({sourceDate:/^\d{4}-\d{2}-\d{2}$/.test(date)?date:null,receiptMismatchKeys:RECEIPT_KEYS.filter(key=>JSON.stringify(originalReceipt[key])!==JSON.stringify(supplement.receipt[key])),compiledContentMismatch}));}catch{}
  throw new Error('Original archived F raw or compiled source does not match; weekly evidence remains UNKNOWN');
 }
 const content={contract:'c1-r6-source-certificate-v1',sourceDate:date,originalCaptureSHA256:capture.hash,originalCaptureObservedAt:capture.observedAt,
  sourceBookRecordHashAtCertification:book.recordHash,supplement:copy(supplement),nativeAcquisitionComplete:supplement.nativeScan.complete,createdAt:now.toISOString(),historicalIssuanceClaimed:false};
 return {...content,certificateSHA256:hash(content)};
}
