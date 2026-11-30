// Source-only cohort writer: direct pinned H60 and qualified monthly streamer.
'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib');
const path=require('node:path'),assert=require('node:assert/strict');
const ROOT=__dirname,RESEARCH=path.dirname(ROOT);
const PINNED={
 helper:{file:path.join(RESEARCH,'c1-benchmark-relative-entry-20261128/relative_purchase_masks.cjs'),sha256:'26f1644ff4d87e444f02db069673bf594316360cd0caed8305fc21e47b7e37bc'},
 streamer:{file:path.join(RESEARCH,'c1-pre2023-validation-20261127/audit_annual_prefix_admission.cjs'),sha256:'8c01ba95dd2861528f0e4a4f95f50fa174117e0a3fe8bc6e9987e01c0f892af0'},
};
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
for(const ref of Object.values(PINNED))assert.equal(hash(fs.readFileSync(ref.file)),ref.sha256);
const {relativeFacts,sourceSignal}=require(PINNED.helper.file);
const {streamSessions,hashFile}=require(PINNED.streamer.file);
const FACTORS=['relativeRiskMomentum60'];
const PARTS={momentumPercentile:[['return120Ex20',.62],['return60Ex5',.38]]};
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const gzipMember=line=>zlib.gzipSync(Buffer.from(line),{mtime:0});
function canonicalObservation(research,field){
 if(!research||typeof research!=='object'||Array.isArray(research))return {available:false,value:null,rawObserved:{},effectiveWeights:{},reason:'original-research-factors-unavailable'};
 const rawObserved={},effectiveWeights={};
 for(const[raw]of PARTS[field]){const value=research[raw];if(value!=null&&!finite(value))throw Error(`Malformed canonical backing scalar: ${raw}`);rawObserved[raw]=value!=null;}
 const available=Object.values(rawObserved).some(Boolean),value=research[field]??null;
 if(value!=null&&(!finite(value)||value<0||value>100))throw Error(`Malformed canonical percentile: ${field}`);
 if(available!==(value!=null))throw Error(`Canonical percentile/raw observation contradiction: ${field}`);
 const total=PARTS[field].reduce((sum,[raw,w])=>sum+(rawObserved[raw]?w:0),0);
 for(const[raw,w]of PARTS[field])if(rawObserved[raw])effectiveWeights[raw]=w/total;
 return {available,value,rawObserved,effectiveWeights,reason:available?null:'all-backing-components-unobserved'};
}
function exactSymbol(name){if(typeof name!=='string'||!name||name!==name.trim()||name!==name.toUpperCase()||/[\x00-\x20]/.test(name))throw Error('Exact original symbol required');return name;}
function indexed(rows,label){
 if(!Array.isArray(rows))throw Error(`Explicit ${label} rows required`);const out=new Map();
 for(const row of rows){if(!row||typeof row!=='object'||Array.isArray(row))throw Error(`Object ${label} row required`);const s=exactSymbol(row.symbol);if(out.has(s))throw Error(`Duplicate ${label}: ${s}`);out.set(s,row);}return out;
}
function riskFacts(H60,research){
 const originalSigma=research?.volatility60Pct,rawSigma60Pct=finite(originalSigma)?originalSigma:null;
 const numerator=H60?.available===true&&finite(H60.values?.alphaSpy)&&finite(H60.values?.alphaQqq)?Math.min(H60.values.alphaSpy,H60.values.alphaQqq):null;
 let reason=null,value=null;
 if(H60?.available!==true||!finite(numerator))reason='original-relative60-evidence-unavailable';
 else if(rawSigma60Pct===null)reason='original-sigma60-unavailable-or-malformed';
 else if(!(rawSigma60Pct>0))reason='original-sigma60-nonpositive';
 else {value=numerator/rawSigma60Pct;if(!finite(value)){value=null;reason='relative-risk-ratio-nonfinite';}}
 return {available:reason===null,value,reason,numerator,rawSigma60Pct,rawSigmaType:typeof originalSigma,
  h60EvidenceAvailable:H60?.available===true,scoreType:'Finite raw real ratio; no percentile cap, clipping or epsilon',
  formula:'min(original alpha60VsSpy,original alpha60VsQqq)/original researchFactors.volatility60Pct',
  units:'60-session percentage-point alpha / original annualized60-session volatility percent; numerator not annualized'};
}
function makeCohort(frame,identity,sourceReference){
 const date=frame.date;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof frame.decisionAt!=='string'||frame.decisionAt.slice(0,10)!==date||!Number.isFinite(Date.parse(frame.decisionAt)))throw Error('Same-F decision required');
 if(!Array.isArray(frame.universeSymbols)||new Set(frame.universeSymbols).size!==frame.universeSymbols.length)throw Error('Unique original intended membership required');
 frame.universeSymbols.forEach(exactSymbol);
 const positions=indexed(frame.positionSignals,'positionSignals'),published=indexed(frame.signals,'signals');
 const evidence=frame.universeEvidence,exclusions=indexed(evidence?.exclusions,'exclusions');
 if(!evidence||evidence.complete!==true||evidence.sourceSessionDate!==date)throw Error('Complete original same-F universe evidence required');
 const membership=new Set(frame.universeSymbols);
 if(positions.size+exclusions.size!==membership.size||[...positions.keys()].some(s=>!membership.has(s)||exclusions.has(s))||[...exclusions.keys()].some(s=>!membership.has(s))||[...published.keys()].some(s=>!positions.has(s)))throw Error('Original intended/evaluated/excluded partition differs');
 const signature={date,intended:frame.universeSymbols,evaluated:[...positions.values()].map(r=>({symbol:r.symbol,sector:String(r.sector||r.primaryTheme||'Other')})),exclusions:evidence.exclusions};
 const sourceDomainSHA256=hash(JSON.stringify(signature));
 if(identity.date!==date||identity.decisionAt!==frame.decisionAt||identity.sourceDomainSHA256!==sourceDomainSHA256||identity.sourceFile!==sourceReference.file||identity.sourceSHA256!==sourceReference.sha256)throw Error('Exact original source-domain identity mismatch');
 const rows=[],factorSymbols=Object.fromEntries(FACTORS.map(f=>[f,[]]));
 for(const symbol of frame.universeSymbols){
  const chosen=sourceSignal(frame,symbol),research=chosen?.row?.researchFactors;
  const H60=relativeFacts({frame,symbol,horizon:60}),originalMomentum=canonicalObservation(research,'momentumPercentile');
  const candidate=riskFacts(H60,research);
  const factors={relativeRiskMomentum60:candidate};
  if(H60.allowed&&originalMomentum.available&&candidate.available)factorSymbols.relativeRiskMomentum60.push(symbol);
  rows.push({symbol,sourceEvaluated:positions.has(symbol),sourceSignalField:chosen?.field??null,H60,originalMomentum,factors});
 }
 const body={contract:'sealed-public-H60-relative-risk-momentum-cohort-v1',date,decisionAt:frame.decisionAt,sourceDomainSHA256,sourceMonthly:sourceReference,
  intendedSymbols:[...frame.universeSymbols],factorSymbols,rows,membershipUsesFutureLabels:false,futureLabelDataInspectedByThisFunction:false};
 const sealedBodyJSON=JSON.stringify(body);return {...body,cohortSHA256:hash(sealedBodyJSON),sealedBodyJSON};
}
function memoryGuard(parentPeakMiB=0){
 const own=process.resourceUsage().maxRSS/1024,max=fs.readFileSync('/sys/fs/cgroup/memory.max','utf8').trim(),used=Number(fs.readFileSync('/sys/fs/cgroup/memory.current','utf8'));
 if(!/^\d+$/.test(max)||used>=Number(max)*.8||own+parentPeakMiB>512)throw Error('Combined parent/writer 512 MiB resource gate');
}
function readPinned(ref){const b=fs.readFileSync(ref.file);assert.equal(hash(b),ref.sha256);return JSON.parse(b);}
async function writeAuthorized(configRef){
 const config=readPinned(configRef),activation=readPinned(config.activation);
 if(activation.contract!=='root-activate-relative-risk-momentum-information-v1'||activation.authorizesActualSourceLabelPanelReads!==true||activation.authorizesSingleRelativeRiskInformationRun!==true||activation.activeNativeAndAuditPriorityReleased!==true||activation.sourcePreparation?.sha256!=='049f5c15826798b72df9944d09c40a14d9a8bf73121467c66474e2169f85b666')throw Error('Separate relative-risk root activation required');
 assert.equal(activation.componentSHA256['write_risk_cohorts.cjs'],hash(fs.readFileSync(__filename)));
 const manifest=readPinned(config.compiled),projection=fs.readFileSync(config.domainProjection.file);assert.equal(hash(projection),config.domainProjection.sha256);
 const identities=projection.toString('utf8').trim().split('\n').map(JSON.parse);if(identities.length!==987)throw Error('Original 987-date identity projection required');
 const expected=config.formationDates,observed=[],perDateCohortHashes=[],counts={},axis=new Set(config.dates);
 const output=path.resolve(config.output),receiptOutput=path.resolve(config.receiptOutput);
 if(path.dirname(output)!==path.join(ROOT,'actual-relative-risk-information-v1')||path.dirname(receiptOutput)!==path.dirname(output))throw Error('Exclusive local output only');
 let index=0,previous='';const fd=fs.openSync(output,'wx');
 try{for(const ref of manifest.receipts){
  assert.equal(await hashFile(ref.file),ref.sha256);let count=0,first=null,last=null;
  await streamSessions(ref.file,frame=>{
   if(frame.date<=previous||frame.date.slice(0,7)!==ref.month)throw Error('Original monthly order differs');
   previous=last=frame.date;first??=frame.date;count++;
   const identity=identities[index++];if(!identity||!axis.has(frame.date))throw Error('Source outside accepted axes');
   const cohort=makeCohort(frame,identity,{file:ref.file,sha256:ref.sha256});
   // Original source membership is independent of the future-label symbol
   // axis. Absent panel symbols remain in their sealed predictor cohorts and
   // later receive an explicit unknown label from the unchanged TR helper.
   if(expected.includes(frame.date)){
    observed.push(frame.date);perDateCohortHashes.push({date:frame.date,cohortSHA256:cohort.cohortSHA256,sourceDomainSHA256:cohort.sourceDomainSHA256});
    counts.intendedRows=(counts.intendedRows||0)+cohort.rows.length;for(const f of FACTORS)counts[f+':predictorRows']=(counts[f+':predictorRows']||0)+cohort.factorSymbols[f].length;
    // Bounded synchronous per-F gzip member, no unbounded async output queue.
    fs.writeFileSync(fd,gzipMember(JSON.stringify(cohort)+'\n'));
   }memoryGuard(config.parentPeakMiB);
  });
  assert.equal(count,ref.sessions);assert.equal(first,ref.firstDate);assert.equal(last,ref.lastDate);
 }}finally{fs.closeSync(fd);}
 assert.equal(index,987);assert.deepEqual(observed,expected);
 const result={contract:'relative-risk-momentum-node-cohort-writer-v1',passed:true,cohortFile:{file:output,sha256:await hashFile(output)},formationDates:observed,perDateCohortHashes,counts,sourceDates:index,helpers:PINNED,sourceProjection:config.domainProjection,
  originalH60ExportsUsedDirectly:true,originalMonthlyStreamerUsedDirectly:true,gzipFormat:'Concatenated deterministic per-F members; standard gzip JSONL reader; invented truncation fixture required',forwardCloseOrMaskArraysDecodedBeforeSeal:false,membershipUsedFutureLabels:false,peakWriterRSSMiB:process.resourceUsage().maxRSS/1024};
 fs.writeFileSync(receiptOutput,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}
if(require.main===module){
 if(process.argv[2]==='--invented-json'){
  const r=JSON.parse(fs.readFileSync(0,'utf8'));
  const out=r.operation==='relative60'?relativeFacts({frame:r.frame,symbol:r.symbol,horizon:60}):r.operation==='risk'?riskFacts(r.facts,r.research):r.operation==='canonical'?canonicalObservation(r.research,r.field):r.operation==='cohort'?makeCohort(r.frame,r.identity,r.sourceReference):r.operation==='gzipMembers'?Buffer.concat(r.lines.map(gzipMember)).toString('base64'):null;
  if(out===null)throw Error('Only explicit invented pure operations supported');process.stdout.write(JSON.stringify(out));
 }else if(process.argv[2]==='--authorized-config'&&process.argv.length===5){writeAuthorized({file:process.argv[3],sha256:process.argv[4]}).catch(e=>{console.error(e.stack);process.exitCode=1;});}
 else throw Error('Separate root activation or explicit invented-input operation required');
}
module.exports={canonicalObservation,riskFacts,makeCohort,writeAuthorized,PINNED,FACTORS,PARTS};
