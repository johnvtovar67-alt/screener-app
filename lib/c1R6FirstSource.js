// Explicit owner-approved first initialization only. This is a selection source,
// never a replacement for the accepted daily/financial book or an old issuance.
import {createHash} from 'node:crypto';
import {c1WeeklySourceReceiptIdentity,c1WeeklyCompletedSessionContent,verifyC1WeeklySupplement,c1WeeklyPublicSourceFrame,certifyC1WeeklySupplement} from './c1WeeklySource';
import {c1R6SourceIndex,C1_R6_PHASE_ANCHOR} from './c1WeeklyPolicy';
import {easternMarketClock,latestCompletedMarketSessionDay,marketExecutionState} from './marketSession';
export const C1_R6_FIRST_SOURCE='c1-r6-owner-approved-first-selection-source-v2';
export const C1_R6_FIRST_ACCOUNT='c1-private-account-r6-first-source-reader-v1';
export const C1_R6_FIRST_AUTHORIZATION='owner-approved-first-r6-source-and-initial-date-20261130';
export const C1_R6_FIRST_APPROVED_AT='2026-11-30T20:34:58.303Z';
export const C1_R6_FIRST_SOURCE_DATE='2026-11-30';
export const C1_R6_FIRST_OPENING_DATE='2026-12-01';
const F=C1_R6_FIRST_SOURCE_DATE,D=C1_R6_FIRST_OPENING_DATE,copy=x=>JSON.parse(JSON.stringify(x));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function c1R6FirstSourcePath(bookPath){return bookPath.replace(/\.json\.gz$/,'')+'/first-r6-selection-source-v2.json.gz';}
export function c1R6FirstSourceWindow(now=new Date(),issue=false){
 const at=new Date(now),clock=easternMarketClock(at);
 return Number.isFinite(at.getTime())&&at.toISOString()>=C1_R6_FIRST_APPROVED_AT&&[F,D].includes(clock?.key)&&latestCompletedMarketSessionDay(at)===F&&(!issue||clock.key===D&&marketExecutionState(at).isOpen);
}
function ownInput(input,supplement,book){
 const capture=book.captures.find(row=>row.sessionDate===F),financial=book.model.sessions.find(row=>row.date===F);
 if(!capture||!financial||book.universe!=='sp500'||input?.contract!=='c1-dated-index-input-v1'||input.universe!=='sp500'||input.sourceSessionDate!==F||input.session?.date!==F||input.session.decisionAt!==input.observedAt)
  throw new Error('Separate complete same-F first selection source required');
 const receipt=c1WeeklySourceReceiptIdentity(input.sourceReceipt),original=c1WeeklySourceReceiptIdentity(capture.sourceReceipt);
 // The approved exception is the observed price vintage, not a new cohort,
 // sector collection, compiler, interval, phase or future source date.
 if(Object.keys(original).some(k=>k!=='priceResponsesSha256'&&JSON.stringify(original[k])!==JSON.stringify(receipt[k])))throw new Error('First source may change only the approved price-response vintage');
 verifyC1WeeklySupplement(supplement);
 if(supplement.sourceDate!==F||JSON.stringify(supplement.receipt)!==JSON.stringify(receipt)||supplement.compiledSessionContentSHA256!==hash(c1WeeklyCompletedSessionContent(input.session,input.observedAt)))throw new Error('Own first-source compiler and receipt proof changed');
 c1WeeklyPublicSourceFrame(input.session,supplement.publicH60Witnesses);
 let memberVariants=[supplement.intendedMembers];
 for(const [canonical,provider]of [['BRK.B','BRK-B'],['BF.B','BF-B']])memberVariants=memberVariants.flatMap(rows=>[rows,rows.map(row=>row.symbol===canonical?{...row,symbol:provider}:row)]);
 if(!memberVariants.some(rows=>hash(rows)===original.membershipSha256))throw new Error('Original full F membership and sector receipt required');
 const sector=row=>String(row.sector||row.primaryTheme||row.factor||'Other'),originalSectors=new Map();
 for(const row of [...(financial.signals||[]),...(financial.positionSignals||[])]){const old=originalSectors.get(row.symbol);if(old&&old!==sector(row))throw new Error('Original F sector evidence is contradictory');originalSectors.set(row.symbol,sector(row));}
 const memberSectors=new Map(supplement.intendedMembers.map(row=>[row.symbol,row.sector]));
 for(const row of [...(input.session.signals||[]),...(input.session.positionSignals||[])])if((originalSectors.get(row.symbol)||memberSectors.get(row.symbol))!==sector(row))throw new Error('First source must retain the original F effective sectors');
 if(!Number.isFinite(Date.parse(input.observedAt))||input.observedAt<C1_R6_FIRST_APPROVED_AT||latestCompletedMarketSessionDay(new Date(input.observedAt))!==F||!c1R6FirstSourceWindow(new Date(input.observedAt)))throw new Error('Actual post-close first-source acquisition time required');
 return {capture,financial,receipt};
}
function ownCertificate(input,supplement,now){
 const capture={sessionDate:F,hash:hash(c1WeeklyCompletedSessionContent(input.session,input.observedAt)),observedAt:input.observedAt,sourceReceipt:input.sourceReceipt},model={sessions:[input.session]},book={captures:[capture],model};
 book.recordHash=hash(book);
 return certifyC1WeeklySupplement({book,input,supplement,now});
}
export function verifyC1R6FirstSource(record,book){
 const {recordHash,...body}=record||{};
 if(body.contract!==C1_R6_FIRST_SOURCE||hash(body)!==recordHash||body.authorization!==C1_R6_FIRST_AUTHORIZATION||body.sourceDate!==F||body.openingDate!==D||body.phaseAnchor!==C1_R6_PHASE_ANCHOR||body.sourceIndex!==981||body.openingIndex!==982||body.sourceIndex!==c1R6SourceIndex(F)||body.historicalFcloseAvailabilityClaimed!==false||body.historicalIssuanceClaimed!==false)throw new Error('First selection-source identity changed');
 const {capture,financial}=ownInput(body.input,body.supplement,book);
 if(capture.hash!==body.originalCaptureSHA256||hash(financial)!==body.originalFinancialSessionSHA256||body.acquiredAt!==body.input.observedAt||!Number.isFinite(Date.parse(body.createdAt))||body.createdAt<body.acquiredAt)throw new Error('Original financial source or actual acquisition identity changed');
 const {certificateSHA256,...certificateBody}=body.certificate||{},expected=ownCertificate(body.input,body.supplement,new Date(body.certificate?.createdAt));
 if(hash(certificateBody)!==certificateSHA256||JSON.stringify(expected)!==JSON.stringify(body.certificate))throw new Error('The separate own-capture certificate changed');
 if(body.complete!==body.supplement.nativeScan.complete||body.complete&&(typeof body.availableAt!=='string'||body.availableAt<body.acquiredAt||!c1R6FirstSourceWindow(new Date(body.availableAt)))||!body.complete&&body.availableAt!==null)throw new Error('Actual first-source availability proof changed');
 for(const evidence of Object.values(body.supplement.nativeEvidence))if(!Number.isFinite(Date.parse(evidence.acquiredAt))||evidence.acquiredAt<body.acquiredAt||body.complete&&evidence.acquiredAt>body.availableAt)throw new Error('First native evidence must retain its actual acquisition time');
 return record;
}
export function acceptC1R6FirstSource(prior,{input,supplement,book,now=new Date()}={}){
 if(!c1R6FirstSourceWindow(now))throw new Error('The original first-R6 execution window has ended');
 const {capture,financial}=ownInput(input,supplement,book);
 if(new Date(input.observedAt)>now)throw new Error('First source cannot be available before acquisition');
 if((book.weeklySourceCertificates||[]).some(row=>row.sourceDate===F&&row.nativeAcquisitionComplete))throw new Error('Genuine complete original source is preferred for the initial date');
 if(prior){verifyC1R6FirstSource(prior,book);if(prior.complete){if(JSON.stringify(prior.supplement)===JSON.stringify(supplement)&&JSON.stringify(prior.input)===JSON.stringify(input))return prior;throw new Error('Initialized first selection source is immutable');}
  const old=prior.supplement;
  if(JSON.stringify(prior.input)!==JSON.stringify(input)||JSON.stringify(old.receipt)!==JSON.stringify(supplement.receipt)||old.compiledSessionContentSHA256!==supplement.compiledSessionContentSHA256||old.formation.inputSHA256!==supplement.formation.inputSHA256||JSON.stringify(old.nativeScan.requiredSymbols)!==JSON.stringify(supplement.nativeScan.requiredSymbols)||Object.keys(old.nativeEvidence).some(s=>JSON.stringify(old.nativeEvidence[s])!==JSON.stringify(supplement.nativeEvidence[s])))throw new Error('Unsealed first-source base or completed native facts changed');
 }
 const body={contract:C1_R6_FIRST_SOURCE,authorization:C1_R6_FIRST_AUTHORIZATION,sourceDate:F,openingDate:D,phaseAnchor:C1_R6_PHASE_ANCHOR,sourceIndex:981,openingIndex:982,
  originalCaptureSHA256:capture.hash,originalFinancialSessionSHA256:hash(financial),originalBookRecordHashAtCollection:prior?.originalBookRecordHashAtCollection||book.recordHash,
  input:copy(input),supplement:copy(supplement),certificate:ownCertificate(input,supplement,now),acquiredAt:input.observedAt,createdAt:prior?.createdAt||now.toISOString(),availableAt:supplement.nativeScan.complete?now.toISOString():null,
  complete:supplement.nativeScan.complete,historicalFcloseAvailabilityClaimed:false,historicalIssuanceClaimed:false};
 return verifyC1R6FirstSource({...body,recordHash:hash(body)},book);
}
function hasWeeklyIntent(value){
 if(!value||typeof value!=='object')return false;
 if(['fresh-full-weekly-F-intent-v1','full-weekly-frozen-D-sleeve-target-v1','full-weekly-completed-F-seal-v1'].includes(value.contract)||value.fullWeeklyIntent||value.fullWeeklySale||value.researchFullWeeklyConstruction?.FSeal)return true;
 return Object.values(value).some(hasWeeklyIntent);
}
export function c1R6FirstAccountEligible(account){
 return !account.firstR6SourceAdmission&&['FSeals','DSeals','sourceBindings','ledgerBindings','openingBindings'].every(k=>!(account.weeklyState?.[k]?.length))&&!hasWeeklyIntent(account);
}
function originalFirstCertificate(book){
 const certificate=(book.weeklySourceCertificates||[]).find(row=>row.sourceDate===F&&row.nativeAcquisitionComplete&&row.supplement?.nativeScan?.complete);
 if(!certificate)return null;
 const {certificateSHA256,...body}=certificate,capture=book.captures.find(row=>row.sessionDate===F),session=book.model.sessions.find(row=>row.date===F);
 if(hash(body)!==certificateSHA256||certificate.originalCaptureSHA256!==capture?.hash||certificate.originalCaptureObservedAt!==capture.observedAt)throw new Error('Original initial-date source certificate changed');
 certifyC1WeeklySupplement({book,input:{sourceSessionDate:F,observedAt:capture.observedAt,session},supplement:certificate.supplement,now:new Date(certificate.createdAt)});
 return certificate;
}
export function verifyC1R6FirstAccountAdmission(account,book,source){
 const old=account.firstR6SourceAdmission,{admissionSHA256,...body}=old||{},binding=account.weeklyState?.sourceBindings?.find(row=>row.sourceDate===F),certificate=body.basis==='ORIGINAL_CAPTURE'?originalFirstCertificate(book):null;
 const selectedHash=body.basis==='ORIGINAL_CAPTURE'?(certificate?.certificateSHA256||binding?.certificateSHA256):(source?.recordHash||binding?.firstSelectionSourceSHA256);
 const availableAt=body.basis==='ORIGINAL_CAPTURE'?(certificate?.createdAt||binding?.availableAt):(source?.availableAt||binding?.availableAt);
 if(hash(body)!==admissionSHA256||body.contract!=='c1-r6-first-source-account-admission-v2'||body.authorization!==C1_R6_FIRST_AUTHORIZATION||body.sourceDate!==F||body.openingDate!==D||body.sourceIndex!==981||body.openingIndex!==982||!['ORIGINAL_CAPTURE','OWNER_APPROVED_FIRST_SOURCE'].includes(body.basis)||body.noPriorWeeklyAuthority!==true||body.historicalIssuanceClaimed!==false||body.sourceSHA256!==selectedHash||body.originalCaptureSHA256!==book.captures.find(row=>row.sessionDate===F)?.hash||body.admittedAt<availableAt||!c1R6FirstSourceWindow(new Date(body.admittedAt)))throw new Error('Immutable first-source account admission changed');
 return old;
}
export function c1R6FirstSourceAdmission(account,source,book,now){
 if(source)verifyC1R6FirstSource(source,book);
 if(account.firstR6SourceAdmission)return verifyC1R6FirstAccountAdmission(account,book,source);
 if(!c1R6FirstSourceWindow(now)||!c1R6FirstAccountEligible(account))return null;
 const original=originalFirstCertificate(book),availableAt=original?.createdAt||source?.availableAt;
 if(!original&&!source?.complete||!availableAt||new Date(availableAt)>now)return null;
 const body={contract:'c1-r6-first-source-account-admission-v2',authorization:C1_R6_FIRST_AUTHORIZATION,sourceDate:F,openingDate:D,sourceIndex:981,openingIndex:982,basis:original?'ORIGINAL_CAPTURE':'OWNER_APPROVED_FIRST_SOURCE',sourceSHA256:original?.certificateSHA256||source.recordHash,originalCaptureSHA256:book.captures.find(row=>row.sessionDate===F).hash,admittedAt:now.toISOString(),noPriorWeeklyAuthority:true,historicalIssuanceClaimed:false};
 return {...body,admissionSHA256:hash(body)};
}
