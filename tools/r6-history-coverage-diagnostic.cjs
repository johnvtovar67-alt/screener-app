// Read-only, preview-build research diagnostic. Never writes market/account state.
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd());
const {normalizeHistoricalBars}=loader.load('lib/fmpPriceBars.js');
const {isUsMarketSessionDay}=loader.load('lib/marketSession.js');
const through='2026-12-14',from=new Date(Date.parse(through+'T12:00:00Z')-550*86400000).toISOString().slice(0,10);
const symbols=['LULU','NI','NSC','P','ZBH','SPY','QQQ'];
const calendar=[];
for(let t=Date.parse(from+'T12:00:00Z');t<=Date.parse(through+'T12:00:00Z');t+=86400000){const d=new Date(t).toISOString().slice(0,10);if(isUsMarketSessionDay(d))calendar.push(d);}
const key=process.env.FMP_API_KEY;
async function probe(symbol,start){
 try{
  const q=new URLSearchParams({symbol,from:start,to:through,apikey:key});
  const response=await fetch('https://financialmodelingprep.com/stable/historical-price-eod/dividend-adjusted?'+q,{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)return {http:response.status,status:'HTTP_FAILURE'};
  const body=await response.json(),rows=Array.isArray(body)?body:body?.historical;
  if(!Array.isArray(rows)||!rows.length)return {http:response.status,status:'EMPTY'};
  const identified=rows.every(r=>typeof r?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&(!r.symbol||r.symbol===symbol||r.symbol===symbol.replace('-','.')));
  const range=rows.filter(r=>r?.date>=start&&r.date<=through),bars=normalizeHistoricalBars(range,{sourceAdjusted:true});
  const dates=bars.map(r=>r.date),set=new Set(dates);
  const expected=calendar.filter(d=>d>=start&&d>=(dates[0]||start));
  const missing=expected.filter(d=>!set.has(d));
  const bad=bars.filter(r=>!calendar.includes(r.date)||r.adjusted!==true||!Number.isFinite(r.volume)||r.volume<0||r.low>Math.min(r.open,r.close)||r.high<Math.max(r.open,r.close)).length;
  const valid=identified&&bars.length===range.length&&set.size===dates.length&&!bad&&dates.at(-1)===through&&!missing.length;
  return {http:response.status,status:valid?'VALID_WINDOW':'INVALID_WINDOW',rows:range.length,normalized:bars.length,first:dates[0]||null,last:dates.at(-1)||null,duplicateCount:dates.length-set.size,missingCount:missing.length,malformed:!identified||bars.length!==range.length,badBars:bad,hasClose:set.has(through)};
 }catch{return {status:'REQUEST_OR_PARSE_FAILED'};}
}
async function archives(){
 try{
  const {list}=require('@vercel/blob');
  for(const pathname of ['research/pit-sp500-universe-v1.json','research/pit-sp500-dataset-status-v1.json','research/pit-sp500-compiled-checkpoint-v1.json']){
   try{const result=await list({prefix:pathname,limit:10});const exact=result.blobs.find(b=>b.pathname===pathname);console.log('R6_ARCHIVE_CHECK',JSON.stringify({artifact:pathname,found:!!exact,size:exact?.size||null}));}
   catch{console.log('R6_ARCHIVE_CHECK',JSON.stringify({artifact:pathname,status:'ACCESS_UNAVAILABLE'}));}
  }
 }catch{console.log('R6_ARCHIVE_CHECK',JSON.stringify({status:'SDK_UNAVAILABLE'}));}
}
(async()=>{
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='r6-isolated-data-probe-20261215'){console.log('R6_DATA_PROBE skipped outside dedicated preview');return;}
 if(!key){console.log('R6_DATA_PROBE FMP_NOT_CONFIGURED');return;}
 for(const symbol of symbols){
  const first=await probe(symbol,from);let retry=null,short=null;
  if(first.status!=='VALID_WINDOW'){await new Promise(r=>setTimeout(r,300));retry=await probe(symbol,from);await new Promise(r=>setTimeout(r,300));short=await probe(symbol,calendar.at(-2));}
  console.log('R6_DATA_PROBE',JSON.stringify({symbol,first,retry,short}));
  await new Promise(r=>setTimeout(r,300));
 }
 await archives();
})().catch(()=>{console.log('R6_DATA_PROBE failed without disclosing provider or storage information');});
