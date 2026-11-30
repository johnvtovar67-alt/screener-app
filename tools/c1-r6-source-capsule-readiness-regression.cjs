// Actual existing500-peer compiler/source-store setup; no provider/account I/O.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const root=process.cwd(),file=path.join(root,'tools/c1-r6-source-store-lifecycle-regression.cjs');
let setup=fs.readFileSync(file,'utf8');setup=setup.slice(0,setup.indexOf('(async()=>{'));
const old="['archiveC1WeeklySourceObservation']";assert.equal(setup.split(old).length,2);setup=setup.replace(old,"['archiveC1WeeklySourceObservation','readC1WeeklySourceObservations']");
setup+='\nmodule.exports={observations,storeAPI,source,loader,memory,archiveIO,archive,allSupplement,pending,input,legacy,now,path,hash,clone,date,archiveStore};';
const mod={exports:{}};vm.runInThisContext('(function(require,module){'+setup+'\n})',{filename:file})(createRequire(file),mod);
const f=mod.exports,{observations,storeAPI,source,loader,memory,allSupplement,pending,input,legacy,now,hash,clone,date}=f;
const original=JSON.stringify({model:legacy.model,captures:legacy.captures});
const sourcePath=f.path,receipt={originalCaptureSHA256:legacy.captures[0].hash};
function archiveMemory(){const rows=new Map();return {rows,async write(p,r){if(rows.has(p))throw Error('EXISTS');rows.set(p,clone(r));},async read(p){return rows.has(p)?clone(rows.get(p)):null;},async list(prefix){return [...rows.keys()].filter(p=>p.startsWith(prefix));}};}
function harness(supplement){const io=memory(),archive=archiveMemory();let collections=0,nativeCalls=0;
 return {io,archive,get collections(){return collections;},get nativeCalls(){return nativeCalls;},async seed(value=supplement){await observations.archiveC1WeeklySourceObservation({...receipt,supplement:value},{now,store:archive,bookPath:sourcePath});},
  async run(extra={}){return storeAPI.enrichStoredC1WeeklySource({now,store:io,path:sourcePath,clock:()=>now.getTime(),
   readWeekly:(day,options)=>observations.readC1WeeklySourceObservations(day,{...options,store:archive}),
   collect:async()=>{collections++;return {...clone(input),weeklySupplement:clone(allSupplement)};},
   collectNative:async({checkpoint})=>{nativeCalls++;await checkpoint(allSupplement);},
   archive:(value,options)=>observations.archiveC1WeeklySourceObservation(value,{...options,store:archive}),...extra});}};
}
(async()=>{
 let checks=0;
 const complete=harness(allSupplement);await complete.seed();const result=await complete.run();assert.equal(result.status,'complete');assert.equal(complete.collections,0);assert.equal(complete.nativeCalls,0);
 let book=(await complete.io.read(sourcePath)).record;assert.equal(JSON.stringify({model:book.model,captures:book.captures}),original);assert.equal(result.sourceReadiness.status,'COMPLETE');checks++;
 const partial=harness(pending);await partial.seed();assert.equal((await partial.run()).status,'complete');assert.equal(partial.collections,0);assert.equal(partial.nativeCalls,1);checks++;
 const mismatch=clone(allSupplement);delete mismatch.contentSHA256;mismatch.receipt.priceResponsesSha256='f'.repeat(64);mismatch.contentSHA256=hash(mismatch);
 const revised=harness(mismatch);await revised.seed();assert.equal((await revised.run()).status,'complete');assert.equal(revised.collections,1,'Nonmatching old capsule cannot replace original F facts or prevent a genuine fresh acquisition');checks++;
 const unavailable=harness(allSupplement);assert.equal((await unavailable.run({readWeekly:async()=>{throw Error('Unavailable archive');}})).status,'complete');assert.equal(unavailable.collections,1);checks++;
 const corrupt=harness(allSupplement);await corrupt.seed();const key=[...corrupt.archive.rows.keys()][0];corrupt.archive.rows.get(key).historicalIssuanceClaimed=true;
 assert.equal((await corrupt.run()).status,'pending');assert.equal(corrupt.collections,0,'Contradictory archive evidence fails closed');assert.equal(JSON.stringify((await corrupt.io.read(sourcePath)).record.model),JSON.stringify(legacy.model));checks++;
 let reads=0;const validArchive=complete.archive,validKey=[...validArchive.rows.keys()][0];
 const first=await observations.readC1WeeklySourceObservations(date,{now,bookPath:sourcePath,store:{async list(){return [validKey,'never-read'];},async read(p){reads++;assert.equal(p,validKey);return validArchive.read(p);}},qualifies:()=>true});assert.equal(first.length,1);assert.equal(reads,1,'First qualified capsule stops both reads and retained full payloads');checks++;
 await assert.rejects(observations.readC1WeeklySourceObservations(date,{now,bookPath:sourcePath,clock:()=>Date.now(),deadlineMs:Date.now()+20,store:{list:()=>new Promise(()=>{}),read:()=>{throw Error('No read');}}}),/deadline/);checks++;
 const unknown=loader.load('lib/c1DatedBook.js').acceptC1WeeklySourceSupplement(legacy,{...input,weeklySupplement:mismatch},now),diagnostic=source.c1WeeklySourceReadiness(unknown,date);
 assert.equal(diagnostic.status,'SOURCE_IDENTITY_UNKNOWN');assert.equal(diagnostic.lastAttemptCode,'original-archived-source-identity-mismatch');assert.equal(diagnostic.discretionaryAuthority,false);assert(!/[a-f0-9]{64}|\bT\d+\b/.test(JSON.stringify(diagnostic)));checks++;
 const readiness=loader.load('lib/c1OperationalReadiness.js'),commit='a'.repeat(40),receiptView=readiness.buildC1OperationalReadiness({sourceSessionDate:date,observedAt:now,commit,expectedCount:1,quoteCount:1,regularQuoteCount:0,eventCount:1,weeklySourceDiagnostic:{...diagnostic,providerBody:'forbidden'}});
 const publicView=readiness.c1OperationalReadinessView(receiptView,{now,commit});assert.equal(publicView.weeklySourceDiagnostic.status,'SOURCE_IDENTITY_UNKNOWN');assert(!JSON.stringify(publicView).includes('forbidden'));assert.equal(publicView.executable,false);checks++;
 console.log('PASS: '+checks+' original-source capsule recovery, bounded archive, mismatch and safe readiness cases; no provider/account writes.');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
