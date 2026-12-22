const assert=require('node:assert/strict');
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
 console.log('PASS: FMP current and historical membership probe validates unique constituents, multiple changes, safe hashes, denial and absent publication-time evidence.');
})().catch(error=>{console.error(error);process.exitCode=1;});
