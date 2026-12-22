const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const helpers=createResearchModuleLoader().load('lib/c1ModelParityDiagnostic.js');
const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fields=['ledger','pendingBySleeve','paperExecution','paperExecutionStatus','summary'];
const original=Object.fromEntries(fields.map(k=>[k,{}])),revised=structuredClone(original);
original.ledger={cash:100};revised.ledger={cash:99};
const diagnostic=helpers.buildC1ModelParityDiagnostic(original,revised,digest);
const logs=[],box={...helpers,...createResearchModuleLoader().load('lib/c1WeeklySourceReadiness.js'),Buffer,timingSafeEqual:crypto.timingSafeEqual,process:{env:{CRON_SECRET:'synthetic-secret'}},
 console:{info:(...v)=>logs.push(v.join(' ')),warn:(...v)=>logs.push(v.join(' ')),error:(...v)=>logs.push(v.join(' '))},observeC1ScheduledReadiness:async()=>null,
 refreshC1Index:async()=>{const e=Error('Missing archived index session: 2026-11-03; no historical membership backfill');
 e.providerRevisionDiagnostic={stage:'model-parity',modelParity:{...diagnostic,privateAccount:'PRIVATE_SENTINEL'}};
 e.indexRecovery={state:'blocked',sessionDate:'2026-11-04',acquisition:'failed',recoveredSessionDates:['2026-11-02'],secret:'PRIVATE_SENTINEL'};throw e;}};
box.refreshIndexNotices=async()=>{};box.collectC1FmpMembershipDiagnostic=async()=>({contract:'c1-fmp-membership-diagnostic-v1',status:'collected',executable:false});vm.createContext(box);vm.runInContext(fs.readFileSync('pages/api/cron/c1-index.js','utf8').replace(/^import .*;\n/gm,'').replace(/export default /g,'').replace(/export /g,'')+';this.run=handler;',box);
(async()=>{
 const res={setHeader(){},status(v){this.code=v;return this;},json(v){this.body=v;return this;}};
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-secret'}},res);
 assert.equal(res.code,503);assert.equal(res.body.executable,false);
 const log=JSON.parse(logs.at(-1).slice('[c1-index] '.length));
 assert.equal(log.reason,'Missing archived index session: 2026-11-03; no historical membership backfill');
 assert.equal(log.providerRevision.modelParity.changedPathCount,1);
 assert.equal(log.providerRevision.modelParity.sample[0].before.value,100);
 assert.equal(log.recovery.state,'blocked');assert.deepEqual(Array.from(log.recovery.recoveredSessionDates),['2026-11-02']);
 assert(!logs.join('').includes('PRIVATE_SENTINEL'));assert(!logs.join('').includes('synthetic-secret'));
 assert.equal(box.revisionDiagnostic({providerRevisionDiagnostic:{stage:'model-parity',modelParity:{contract:'private'}}}).modelParity,undefined);
 assert.equal(box.recoveryDiagnostic({indexRecovery:{state:'blocked',sessionDate:'https://secret',acquisition:'failed',recoveredSessionDates:[]}}),undefined);
 assert.equal(box.recoveryDiagnostic({indexRecovery:{state:'blocked',sessionDate:'2026-11-04',acquisition:'failed',recoveredSessionDates:Array(7).fill('2026-11-03')}}),undefined);
 box.refreshC1Index=async()=>({status:'advanced',sourceSessionDate:'2026-11-04',decisionSnapshot:{decisionId:'diagnostic-only'},
  recovered:[{sessionDate:'2026-11-03',observationHash:'a'.repeat(64),private:'PRIVATE_SENTINEL'},
   {sessionDate:'2026-11-04',observationHash:'b'.repeat(64)}]});
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-secret'}},res);
 const success=JSON.parse(logs.filter(entry=>entry.startsWith('[c1-index] ')).at(-1).slice('[c1-index] '.length));
 assert.equal(success.status,'succeeded');assert.equal(success.recovered.length,2);
 assert.equal(success.recovered[1].observationHash,'b'.repeat(64));assert(!logs.join('').includes('PRIVATE_SENTINEL'));
 assert.equal(box.recoveredDiagnostic({sourceSessionDate:'2026-11-04',recovered:[{sessionDate:'2026-11-03',observationHash:'a'.repeat(64)}]}),undefined);
 const receipt={contract:'c1-index-observation-receipt-v1',observationHash:'c'.repeat(64),sourceSessionDate:'2026-11-04',acceptedModelInput:false};
 assert.equal(box.recoveredDiagnostic({sourceSessionDate:'2026-11-04',observationReceipt:receipt,recovered:[{sessionDate:'2026-11-03',observationHash:'a'.repeat(64)}]}).length,1);
 assert.equal(box.recoveredDiagnostic({sourceSessionDate:'2026-11-04',recovered:[{sessionDate:'2026-11-04',observationHash:'PRIVATE_SENTINEL'}]}),undefined);
 // A denied public notice feed is isolated from the FMP-backed daily model refresh.
 box.refreshIndexNotices=async()=>{const error=Error('Publisher denied request');error.indexSourceKind='WIRE_ARCHIVE';error.indexSourceCode='HTTP_403';throw error;};
 const priorLogCount=logs.length;
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-secret'}},res);
 assert.equal(res.code,200,'announcement collection failure cannot suppress the independently refreshed current model');
 const newLogs=logs.slice(priorLogCount).join('\\n');
 assert(newLogs.includes('"sourceKind":"WIRE_ARCHIVE","sourceCode":"HTTP_403"'));
 assert(newLogs.includes('"status":"succeeded"'),'current membership/model refresh still completes');
 const accountRoute=fs.readFileSync('pages/api/c1-account.js','utf8');
 assert(!/refreshIndexNotices|readIndexNotices|c1IndexReconciliation/.test(accountRoute),
  'protective/account-fill routes do not directly depend on the public announcement collector');
 // A failing read-only FMP subscription probe cannot turn a successful membership refresh into an index outage.
 box.refreshIndexNotices=async()=>{};
 box.refreshC1Index=async()=>({status:'advanced',sourceSessionDate:'2026-11-05',decisionSnapshot:{decisionId:'diagnostic-only'}});
 box.collectC1FmpMembershipDiagnostic=async()=>{throw Error('PRIVATE_FMP_PROBE_FAILURE');};
 const diagnosticLogStart=logs.length;
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-secret'}},res);
 assert.equal(res.code,200,'read-only provider diagnostics cannot suppress an otherwise successful index collection');
 const diagnosticLogs=logs.slice(diagnosticLogStart).join('\\n');
 assert(!diagnosticLogs.includes('PRIVATE_FMP_PROBE_FAILURE'));
 const fmpLine=logs.slice(diagnosticLogStart).find(entry=>entry.startsWith('[c1-fmp-membership] '));
 assert(fmpLine);
 const fmpReceipt=JSON.parse(fmpLine.slice('[c1-fmp-membership] '.length));
 assert.equal(fmpReceipt.status,'unavailable');assert.equal(fmpReceipt.failureCode,'DIAGNOSTIC_UNAVAILABLE');
 assert.equal(fmpReceipt.executable,false);
 console.log('PASS: scheduled failure logs retain typed complete-field comparison and bounded recovery state without arbitrary errors or private fields.');
})().catch(e=>{console.error(e);process.exitCode=1;});
