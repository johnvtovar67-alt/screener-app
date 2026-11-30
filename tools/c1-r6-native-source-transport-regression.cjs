const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=process.cwd(),out=require('node:path').join(require('node:os').tmpdir(),'c1-r6-native-source-transport-regression.json');
const {createResearchModuleLoader}=require(root+'/tools/research-module-loader.cjs'),loader=createResearchModuleLoader(root);
const source=loader.load('lib/c1WeeklySource.js'),{collectC1WeeklyNativeSource}=loader.load('lib/c1WeeklyNativeSourceProvider.js');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex'),fileHash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),copy=x=>JSON.parse(JSON.stringify(x));
const pins=['lib/c1WeeklySource.js','lib/c1WeeklyNativeSourceProvider.js','lib/fmpTransport.js'].map(p=>({file:root+'/'+p,sha256:fileHash(root+'/'+p)}));
const date='2026-11-27',baseAt=Date.parse('2026-11-30T13:00:00.000Z'),fakeKey='INVENTED-NO-CREDENTIAL';
function supplement(symbols){const b={contract:'c1-r6-supplemental-source-v1',sourceDate:date,receipt:{provider:'FMP',membershipEndpoint:'sp500-constituent',membershipSha256:hash(symbols),membershipCheckedTwice:true,priceEndpoint:'historical-price-eod/dividend-adjusted',fromDate:'2025-05-26',throughDate:date,priceResponsesSha256:hash('invented-transport-only'),compilerSource:'historicalSignalEvaluator.compilePointInTimeSignals'},formation:{sourceDate:date},intendedMembers:symbols.map(symbol=>({symbol})),nativeEvidence:{},nativeScan:{contract:'c1-r6-uniform-native-source-scan-v1',requiredSymbols:symbols,completedSymbols:[],complete:false,status:'PENDING',remaining:symbols.length},noFutureOpeningData:true,originalCurrentCompilerUnmodified:true};return source.c1WeeklyWithNativeEvidence(b,{});}
function row(symbol){return {symbol,date,adjOpen:100,adjHigh:101,adjLow:99,adjClose:100,volume:1000000};}
function parse(url){const u=new URL(url);assert.equal(u.origin,'https://financialmodelingprep.com');assert.equal(u.pathname,'/stable/historical-price-eod/non-split-adjusted');assert.equal(u.searchParams.get('from'),date);assert.equal(u.searchParams.get('to'),date);assert.equal(u.searchParams.get('apikey'),fakeKey);return u.searchParams.get('symbol');}
(async()=>{
 const observations=[];
 const names=['AAA','BRK.B','BF.B','BBB','CCC','DDD'];let active=0,maxActive=0;const starts=[],snapshots=[];
 const realStart=Date.now();
 const real=await collectC1WeeklyNativeSource({supplement:supplement(names),apiKey:fakeKey,budgetMs:6000,fetcher:async url=>{const symbol=parse(url),i=starts.length;starts.push({symbol,at:Date.now()-realStart});active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,[1300,1000,700,1,1,1][i]));active--;return new Response(JSON.stringify([row(symbol)]),{status:200});},checkpoint:async s=>snapshots.push(copy(s))});
 assert.equal(real.nativeScan.complete,true);assert.equal(starts.length,6);assert(maxActive<=3);assert.deepEqual(starts.map(x=>x.symbol),['AAA','BRK-B','BF-B','BBB','CCC','DDD']);
 const gaps=starts.slice(1).map((s,i)=>s.at-starts[i].at);assert(gaps.every(g=>g>=285),'Delayed completions must not cause a simultaneous start burst');assert(real.nativeQuotes.every(q=>q.nativeUnitsQualified));
 observations.push({case:'actual-delayed-completion-start-spacing-and-provider-aliases',passed:true,starts:starts.map(x=>({providerSymbol:x.symbol,millisecondsFromStart:x.at})),minimumObservedGapMs:Math.min(...gaps),measurementToleranceMs:15,maxConcurrent:maxActive,checkpointCount:snapshots.length,completed:real.nativeScan.completedSymbols.length});
 let t=baseAt;const seen=[],partialCheckpoints=[];
 const fakeFetch=async url=>{const s=parse(url);seen.push(s);return new Response(JSON.stringify([row(s)]),{status:200});};
 const partial=await collectC1WeeklyNativeSource({supplement:supplement(names),apiKey:fakeKey,budgetMs:2100,clock:()=>t,wait:async ms=>{t+=ms;},fetcher:fakeFetch,checkpoint:async s=>partialCheckpoints.push(copy(s))});
 assert.equal(partial.nativeScan.complete,false);assert(partial.nativeScan.completedSymbols.length>0&&partial.nativeScan.completedSymbols.length<names.length);
 const unchanged=copy(partial.nativeEvidence),firstSeen=[...seen];seen.length=0;
 const resumed=await collectC1WeeklyNativeSource({supplement:partial,apiKey:fakeKey,budgetMs:10000,clock:()=>t,wait:async ms=>{t+=ms;},fetcher:fakeFetch});
 assert.equal(resumed.nativeScan.complete,true);for(const [s,e]of Object.entries(unchanged))assert.equal(JSON.stringify(resumed.nativeEvidence[s]),JSON.stringify(e));assert(seen.every(s=>!firstSeen.includes(s)),'Resume must not reacquire completed symbols');
 observations.push({case:'deadline-partial-progress-and-resume',passed:true,firstPassResponses:partial.nativeScan.completedSymbols.length,remaining:partial.nativeScan.remaining,resumeResponses:seen.length,existingEvidencePreserved:true,automaticRetryWithinInvocation:false});
 const many=Array.from({length:28},(_,i)=>'T'+i),saved=[];t=baseAt;
 const complete=await collectC1WeeklyNativeSource({supplement:supplement(many),apiKey:fakeKey,budgetMs:100000,clock:()=>t,wait:async ms=>{t+=ms;},fetcher:fakeFetch,checkpoint:async s=>saved.push(copy(s))});
 assert.equal(complete.nativeScan.complete,true);assert(saved.length>=2);let prior={};const counts=[];for(const s of saved){counts.push(s.nativeScan.completedSymbols.length);for(const [k,v]of Object.entries(prior))assert.equal(JSON.stringify(s.nativeEvidence[k]),JSON.stringify(v));prior=s.nativeEvidence;}
 assert(counts.every((n,i)=>!i||n>=counts[i-1]));observations.push({case:'serialized-monotone-checkpoints',passed:true,responseCount:28,checkpointCompletedCounts:counts,existingEvidencePreserved:true});
 let failedCalls=0;t=baseAt;
 const failed=await collectC1WeeklyNativeSource({supplement:supplement(names),apiKey:fakeKey,budgetMs:10000,clock:()=>t,wait:async ms=>{t+=ms;},fetcher:async url=>{parse(url);failedCalls++;return new Response('{}',{status:503});}});
 assert(failedCalls<=3);assert.equal(failed.nativeScan.complete,false);assert.equal(failed.nativeScan.completedSymbols.length,0);observations.push({case:'provider-error-no-fabricated-completion-or-automatic-retry',passed:true,requestCount:failedCalls,completed:0});
 for(const p of pins)assert.equal(fileHash(p.file),p.sha256,'Source changed during probe');
 const record={contract:'independent-live-R6-native-collector-transport-qualification-v1',passed:true,independentReview:true,atUTC:new Date().toISOString(),sourcePins:pins,fixture:{file:__filename,sha256:fileHash(__filename)},scope:'Actual exported collector, actual FMP transport functions and actual source validation; all fetches injected with invented responses, source metadata carrier only. No compiler/kernel, historical portfolio, production, market or account payloads.',observations,guard:'Node max-old-space-size384MiB, no historical model/native reader or network request',elapsedMs:Date.now()-realStart,peakRSSMiB:process.resourceUsage().maxRSS/1024,marketRequests:0,accountReads:0,models:0,productionWrites:0};
 fs.writeFileSync(out,JSON.stringify(record,null,2)+'\n');console.log(JSON.stringify({file:out,sha256:fileHash(out),passed:true,cases:observations.length,elapsedMs:record.elapsedMs,peakRSSMiB:record.peakRSSMiB}));
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
