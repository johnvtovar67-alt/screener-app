// Compares the production bulk-refresh result with its frozen pre-compaction
// implementation while observing provider-row retention under synthetic data.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {installProviderTransport}=require('./c1-provider-transport-seams.cjs');
const frozenPath='tools/fixtures/fmp-bulk-refresh-before-memory-compaction.js';
const currentSource=fs.readFileSync('lib/fmpFundamentals.js','utf8');
const frozenFunction=fs.readFileSync(frozenPath,'utf8');
const start=currentSource.indexOf('export async function refreshAllFmpFundamentalsBulk('),end=currentSource.indexOf('export function mergeFundamentals(',start);
assert(start>=0&&end>start,'Bulk refresh source seams');
const currentFunction=currentSource.slice(start,end).trimEnd()+'\n';
const priorSource=currentSource.slice(0,start)+frozenFunction+currentSource.slice(end);

const noise=()=>Array.from({length:1200},(_,i)=>({symbol:`X${String(i).padStart(4,'0')}`,grossProfitMarginTTM:.25,operatingProfitMarginTTM:.1}));
function providerRows(index){
 if(index===0)return[
  {symbol:'AAA',grossProfitMarginTTM:.4,operatingProfitMarginTTM:.2},
  {symbol:'AAA',grossProfitMarginTTM:.45,operatingProfitMarginTTM:.22},
  {symbol:'BBB',grossProfitMarginTTM:.3,operatingProfitMarginTTM:.12},
  ...noise(),
 ];
 const rows=[];
 if(index===1)rows.push({symbol:'AAA',date:'2026-09-30',growthRevenue:.15,growthEPS:.2},{symbol:'BBB',date:'2026-09-30',growthRevenue:.2,growthEPS:.3},{symbol:'CCC',date:'2026-09-30',growthRevenue:.12});
 if(index===2)rows.push({symbol:'AAA',date:'2026-06-30',growthRevenue:.11,growthEPS:.14},{symbol:'BBB',date:'2026-06-30',growthRevenue:.18,growthEPS:.25});
 if(index===3)rows.push({symbol:'AAA',date:'2026-03-31',growthRevenue:.08,growthEPS:.1});
 if(index===4)rows.push({symbol:'AAA',date:'2025-12-31',growthRevenue:.05,growthEPS:.08});
 return rows.concat(noise().map(row=>({...row,date:'2026-09-30',growthRevenue:.07,growthEPS:.09})));
}

function load(source){
 const calls=[],writes=[],liveAtNextFetch=[],weakRows=[];let index=0;
 class Clock extends Date{constructor(...args){super(...(args.length?args:['2026-10-23T16:00:00Z']));}static now(){return Date.parse('2026-10-23T16:00:00Z');}}
 const sandbox={module:{exports:{}},process:{env:{FMP_API_KEY:'synthetic-only'}},Date:Clock,
  URL,URLSearchParams,Response,Headers,Map,Set,Math,Number,String,Object,Array,Boolean,AbortController,
  console:{warn(){},info(){}},setTimeout(fn,ms){if(ms===10100)queueMicrotask(fn);return 1;},clearTimeout(){},
  assertTop5Active(){},isTop5Deadline:e=>e?.code==='TOP5_TIMEOUT',top5Phase:(_name,task)=>task(),top5Count(){},
  list:async()=>({blobs:[]}),get:async()=>{throw Error('unexpected get');},put:async(_path,body)=>{writes.push(body);return{};},
  top5Fetch:async(url)=>{
   if(global.gc){await new Promise(resolve=>setImmediate(resolve));global.gc();global.gc();liveAtNextFetch.push(weakRows.filter(ref=>ref.deref()).length);}
   calls.push(url);const rows=providerRows(index++);
   return{ok:true,status:200,headers:new Headers({'content-type':'application/json'}),text:async()=>JSON.stringify(rows),json:async()=>rows};
  }};
 const loader=createResearchModuleLoader(process.cwd()),helpers=loader.load('lib/fmpBulkRows.js');
 installProviderTransport(sandbox);
 sandbox.parseFmpBulkRows=body=>{const rows=helpers.parseFmpBulkRows(body);for(const row of rows)weakRows.push(new WeakRef(row));return rows;};
 const code=source.replace(/^import .*;\n/gm,'').replace(/export (async )?function /g,'$1function ')+'\nmodule.exports={refreshAllFmpFundamentalsBulk};';
 vm.runInNewContext(code,sandbox,{filename:'synthetic-fmp-fundamentals.js'});
 return{refresh: sandbox.module.exports.refreshAllFmpFundamentalsBulk,calls,writes,liveAtNextFetch};
}

async function execute(source,requested){
 const module=load(source),receipt=await module.refresh(requested);
 return{receipt:JSON.parse(JSON.stringify(receipt)),written:JSON.parse(module.writes[0]).rows,calls:module.calls.length,liveAtNextFetch:module.liveAtNextFetch};
}

async function run(){
 const priorRequested=await execute(priorSource,['AAA','BBB']);
 const currentRequested=await execute(currentSource,['AAA','BBB']);
 assert.deepEqual(currentRequested.receipt,priorRequested.receipt,'Receipt parity for requested symbols');
 assert.deepEqual(currentRequested.written,priorRequested.written,'Cached values and provider-source evidence remain exact');
 assert.equal(currentRequested.calls,6,'One ratios and five growth calls remain');
 assert.equal(currentRequested.receipt.symbolsObserved,1203,'Unrequested rows still contribute to observed-universe coverage');
 assert.equal(currentRequested.receipt.symbolsEvaluated,2,'Only the requested verified rows are evaluated');
 assert(currentRequested.written.some(row=>row.symbol==='AAA'&&row.data.grossMargin===45&&row.data.revenueGrowth===15));
 assert(currentRequested.written.some(row=>row.symbol==='BBB'&&row.data.earningsGrowth===30));
 if(global.gc){
  assert(priorRequested.liveAtNextFetch[1]>1000,'Frozen implementation retains the complete ratios response across the next request');
  assert(currentRequested.liveAtNextFetch[1]<10,`Compacted implementation retained only requested ratios rows, saw ${currentRequested.liveAtNextFetch[1]}`);
 }

 const priorAll=await execute(priorSource,[]),currentAll=await execute(currentSource,[]);
 assert.deepEqual(currentAll.receipt,priorAll.receipt,'All-symbol receipt parity');
 assert.deepEqual(currentAll.written,priorAll.written,'All-symbol cache parity');
 assert.equal(currentAll.receipt.symbolsEvaluated,1203);
 async function verifyDiscoveryQuoteRetention(){
  const discovery=fs.readFileSync('lib/fullMarketDiscovery.js','utf8');
  const start=discovery.indexOf('async function fetchDiscoveryQuotesDiagnosticTask(');
  const end=discovery.indexOf('async function readDurableSnapshotDiagnosticTask()',start);
  assert(start>=0&&end>start,'Discovery quote function seams');
  const functionSource=discovery.slice(start,end);
  assert(discovery.includes('fetchDiscoveryQuotes(key, new Set(coarseRows.map((row) => row.symbol)))'),'Discovery retains only the required coarse-universe quote rows');
  const exchanges=['NASDAQ','NYSE','AMEX'],requested=new Set(['NQ-KEEP','NY-KEEP','AM-KEEP']);
  const expected=new Map(),payloads=[],calls=[];
  for(const [i,exchange] of exchanges.entries()){
   const symbol=[...requested][i],keep={symbol,price:i+100};expected.set(exchange,keep);
   payloads.push(Array.from({length:5000},(_,n)=>({symbol:`NOISE-${exchange}-${n}`,price:n,description:'x'.repeat(96)})).concat(keep));
  }
  let index=0;
  const sandbox={module:{exports:{}},URL,URLSearchParams,DISCOVERY_EXCHANGES:exchanges,
   assertTop5Active(){},normalizeSymbol(value){return String(value||'').trim().toUpperCase();},
   asArray(value){return Array.isArray(value)?value:[];},isTop5Deadline(){return false;},
   async fetchJson(url){
    const exchange=new URL(url).searchParams.get('exchange');
    assert.equal(exchange,exchanges[index],'Provider calls preserve every exchange');
    calls.push(exchange);return payloads[index++];
   }};
  vm.runInNewContext(functionSource+String.fromCharCode(10)+'module.exports=fetchDiscoveryQuotesDiagnosticTask;',sandbox,{filename:'synthetic-full-market-discovery.js'});
  const retained=await sandbox.module.exports.fetchDiscoveryQuotesDiagnosticTask('synthetic-only',requested);
  assert.deepEqual(calls,exchanges,'NASDAQ, NYSE and AMEX are all refreshed');
  assert.deepEqual(Array.from(retained,row=>row.symbol).sort(),[...requested].sort(),'Only required coarse-universe quotes remain live');
  for(const [exchange,row] of expected)assert(retained.includes(row),`The exact required quote for ${exchange} survives raw-array release`);
  assert(payloads.every(rows=>rows.length===0),'Every raw exchange-wide response array is cleared before return');
 }
 await verifyDiscoveryQuoteRetention();
 console.log(`FMP BULK COMPACTION PASS: requested/all-symbol output parity; 6 calls and coverage retained; synthetic live parsed rows at request 2 ${priorRequested.liveAtNextFetch[1]??'unmeasured'} -> ${currentRequested.liveAtNextFetch[1]??'unmeasured'}.`);
}
if(!global.gc){
 const child=spawnSync(process.execPath,['--expose-gc',__filename],{encoding:'utf8',maxBuffer:8*1024*1024});
 if(child.stdout)process.stdout.write(child.stdout);if(child.stderr)process.stderr.write(child.stderr);
 if(child.error)throw child.error;process.exitCode=child.status??1;
}else run().catch(error=>{console.error(error);process.exitCode=1;});
