// Market-source metadata only. These counts never authorize a weekly decision.
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value));
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000?value:null;
const attempts=new Set(['certified-weekly-source-preserved','pending-weekly-source-identity-mismatch','original-archived-source-identity-mismatch']);
const states=new Set(['NOT_OBSERVED','SOURCE_IDENTITY_UNKNOWN','NATIVE_PENDING','COMPLETE']);
export function c1WeeklySourceReadiness(book,sourceDate=book?.model?.sessions?.at(-1)?.date,firstSource){
 if(firstSource?.contract==='c1-r6-owner-approved-first-selection-source-v2'&&firstSource.sourceDate===sourceDate){
  const scan=firstSource.supplement.nativeScan,required=count(scan.requiredSymbols.length),completed=count(scan.completedSymbols.length);
  return {contract:'c1-weekly-source-readiness-v1',sourceDate,status:firstSource.complete?'COMPLETE':'NATIVE_PENDING',certificatePresent:true,required,completed,remaining:required-completed,attemptCount:0,lastAttemptCode:null,discretionaryAuthority:false,basis:'OWNER_APPROVED_FIRST_SOURCE'};
 }
 const certificate=[...(book?.weeklySourceCertificates||[])].reverse().find(row=>row.sourceDate===sourceDate)||
  (book?.weeklySourceProgress?.sourceDate===sourceDate?book.weeklySourceProgress:null);
 const rows=(book?.weeklySourceAttempts||[]).filter(row=>row.sourceDate===sourceDate),last=rows.at(-1),scan=certificate?.supplement?.nativeScan;
 const required=count(scan?.requiredSymbols?.length),completed=count(scan?.completedSymbols?.length),remaining=required!==null&&completed!==null&&completed<=required?required-completed:null;
 const status=certificate?.nativeAcquisitionComplete===true&&scan?.complete===true&&remaining===0?'COMPLETE':certificate?'NATIVE_PENDING':last?'SOURCE_IDENTITY_UNKNOWN':'NOT_OBSERVED';
 return {contract:'c1-weekly-source-readiness-v1',sourceDate:date(sourceDate)?sourceDate:null,status,
  certificatePresent:Boolean(certificate),required,completed,remaining,attemptCount:count(rows.length),
  lastAttemptCode:last?(attempts.has(last.reason)?last.reason:'UNCLASSIFIED'):null,discretionaryAuthority:false};
}
export function c1WeeklySourceReadinessView(value){
 if(value?.contract!=='c1-weekly-source-readiness-v1'||!states.has(value.status)||value.discretionaryAuthority!==false)return undefined;
 return {contract:value.contract,sourceDate:date(value.sourceDate)?value.sourceDate:null,status:value.status,
  certificatePresent:value.certificatePresent===true,required:count(value.required),completed:count(value.completed),remaining:count(value.remaining),attemptCount:count(value.attemptCount),
  lastAttemptCode:value.lastAttemptCode===null?null:attempts.has(value.lastAttemptCode)?value.lastAttemptCode:'UNCLASSIFIED',discretionaryAuthority:false,
  ...(value.basis==='OWNER_APPROVED_FIRST_SOURCE'?{basis:value.basis}:{})};
}
export function c1WeeklyProducerDiagnostic(result){
 const status=['complete','pending','producer-pending','source-identity-unknown','base-input-pending','offcycle','before-weekly-activation'].includes(result?.status)?result.status:'not-observed';
 return {status,sourceDate:date(result?.sourceDate)?result.sourceDate:null,remaining:count(result?.remaining),sourceReadiness:c1WeeklySourceReadinessView(result?.sourceReadiness)};
}
