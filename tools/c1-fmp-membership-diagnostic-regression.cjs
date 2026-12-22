const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {collectC1FmpMembershipDiagnostic}=createResearchModuleLoader(process.cwd()).load('lib/c1FmpMembershipDiagnostic.js');
const current=Array.from({length:500},(_,i)=>({symbol:'S'+String(i).padStart(3,'0'),sector:i%2?'Industrials':'Technology',cik:String(i+1).padStart(10,'0')}));
const historical=[
 {date:'2026-10-01',addedTicker:'S001',removedTicker:'S900',reason:'replacement'},
 {date:'2026-11-01',addedTicker:'S002',removedTicker:'S901',reason:'replacement'},
 {date:'2026-12-04',addedTicker:'S003',removedTicker:'S902',reason:'replacement'},
 {date:'2026-12-04',symbol:'S004',reason:'addition only'},
];
const requests=[];
const response=rows=>({ok:true,status:200,json:async()=>rows});
(async()=>{
 const collected=await collectC1FmpMembershipDiagnostic({apiKey:'synthetic-do-not-log',now:new Date('2026-12-22T15:00:00Z'),
  fetcher:async url=>{requests.push(String(url));return String(url).includes('historical-sp500-constituent')?response(historical):response(current);}});
 assert.equal(collected.status,'collected');
 assert.equal(collected.current.rows,500);assert.equal(collected.current.distinctSymbols,500);
 assert.equal(collected.current.sectorCoverage,500);assert.equal(collected.current.issuerIdCoverage,500);
 assert.equal(collected.historical.rows,4);assert.equal(collected.historical.additions,3);assert.equal(collected.historical.removals,3);
 assert.equal(collected.historical.rowsWithPublicationTime,0);
 assert.equal(collected.interpretation.advanceAnnouncementCoverage,'not-provided');
 assert.equal(collected.interpretation.historicalCompleteness,'not-established');
 assert.equal(collected.executable,false);
 assert.equal(requests.length,2);
 assert(requests.some(url=>url.startsWith('https://financialmodelingprep.com/stable/sp500-constituent?')));
 assert(requests.some(url=>url.startsWith('https://financialmodelingprep.com/stable/historical-sp500-constituent?')));
 assert(!JSON.stringify(collected).includes('synthetic-do-not-log'));
 const forbidden=await collectC1FmpMembershipDiagnostic({apiKey:'synthetic-do-not-log',fetcher:async url=>
  String(url).includes('historical-sp500-constituent')?{ok:false,status:403}:response(current)});
 assert.equal(forbidden.status,'unavailable');assert.equal(forbidden.failureCode,'HTTP_403');
 assert(!JSON.stringify(forbidden).includes('synthetic-do-not-log'));
 const duplicate=await collectC1FmpMembershipDiagnostic({apiKey:'synthetic-do-not-log',fetcher:async url=>
  String(url).includes('historical-sp500-constituent')?response(historical):response([...current,{...current[0]}])});
 assert.equal(duplicate.status,'unavailable');assert.equal(duplicate.failureCode,'CURRENT_MEMBERSHIP_INVALID');
 const missing=await collectC1FmpMembershipDiagnostic({apiKey:'',fetcher:async()=>{throw Error('must not call');}});
 assert.equal(missing.failureCode,'NOT_CONFIGURED');

 const routeSource=fs.readFileSync('pages/api/cron/full-market-discovery.js','utf8')
  .replace(/^import .*;\n/gm,'').replace(/export default /g,'').replace(/export /g,'');
 const routeLogs=[], snapshot={builtAt:'2026-12-22T00:00:00Z',sourceUniverseSize:503,eligibleUniverseSize:500,candidateCount:500,maxProviderCalls:2,eligibleSymbols:[],candidates:[]};
 let diagnosticCalls=0, discoveryCalls=0;
 const box={Buffer,process:{env:{CRON_SECRET:'synthetic-cron-secret'},memoryUsage:()=>({rss:120,heapUsed:60,external:4,arrayBuffers:1})},timingSafeEqual:(a,b)=>a.equals(b),
  refreshFullMarketDiscovery:async()=>{discoveryCalls++;return snapshot;},
  refreshAllFmpFundamentalsBulk:async()=>({ok:true}),
  collectC1FmpMembershipDiagnostic:async()=>{diagnosticCalls++;throw Error('PRIVATE_PROBE_ERROR');},
  console:{info:(...v)=>routeLogs.push(v.join(' ')),warn:(...v)=>routeLogs.push(v.join(' ')),error:(...v)=>routeLogs.push(v.join(' '))}};
 vm.createContext(box);vm.runInContext(routeSource+';this.run=handler;',box);
 const responseSink=()=>({setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
 let routeRes=responseSink();
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-cron-secret'}},routeRes);
 assert.equal(routeRes.code,200,'a failed read-only diagnostic cannot stop daily full-market discovery');
 assert.equal(diagnosticCalls,1);assert.equal(discoveryCalls,1);
 assert(!routeLogs.join(' ').includes('PRIVATE_PROBE_ERROR'));
 assert(routeLogs.some(line=>line.includes('[c1-fmp-membership]')&&line.includes('DIAGNOSTIC_UNAVAILABLE')));
 const memoryLine=routeLogs.find(line=>line.startsWith('[c1-full-market-discovery-memory] '));
 assert(memoryLine,'Daily full-market production run exposes process memory samples without portfolio or symbol rows');
 const memoryPayload=JSON.parse(memoryLine.slice('[c1-full-market-discovery-memory] '.length));
 assert.equal(memoryPayload.memorySamples.before.heapUsedBytes,60);
 assert.equal(memoryPayload.memorySamples.afterDiscovery.rssBytes,120);
 assert.equal(memoryPayload.candidateCount,500);
 box.collectC1FmpMembershipDiagnostic=async()=>({contract:'c1-fmp-membership-diagnostic-v1',status:'collected',source:'FMP',executable:false,current:{rows:500,sha256:'a'.repeat(64)},historical:{rows:9,sha256:'b'.repeat(64)}});
 routeRes=responseSink();
 await box.run({method:'GET',headers:{authorization:'Bearer synthetic-cron-secret'}},routeRes);
 assert.equal(routeRes.code,200);assert.equal(discoveryCalls,2);
 const receipt=routeLogs.filter(line=>line.startsWith('[c1-fmp-membership] ')).at(-1);
 assert(receipt);assert(receipt.includes('"status":"collected"'));assert(receipt.includes('"executable":false'));
 assert(!routeRes.body.membershipDiagnostic,'diagnostic receipt is not exposed as trading authority');
 console.log('PASS: FMP current and historical membership probe validates unique constituents, multiple changes, safe hashes, denial and absent publication-time evidence.');
})().catch(error=>{console.error(error);process.exitCode=1;});
