// Resilient FMP fundamental enrichment shared by broad and single-symbol analysis.
// Design goals: never fan out into legacy/restricted endpoints, never retry a hard
// subscription/rate-limit response, and prefer cached verified data over request storms.

import {parseFmpBulkRows} from './fmpBulkRows';
import {put,list,get} from '@vercel/blob';
import {toFmpSymbol,fromFmpSymbol as normalizeSymbol} from './fmpSymbols';
import {fetchFmpResponse,readFmpJsonResponse,fmpApiKey} from './fmpTransport';
import {top5Phase,top5Fetch,top5Count,assertTop5Active,isTop5Deadline} from './top5Diagnostics';

const FUNDAMENTAL_TTL_MS=3*24*60*60*1000;
const FUNDAMENTAL_STALE_MS=30*24*60*60*1000;
const MAX_NEW_SYMBOLS_PER_RUN=24;
const MAX_PERSISTED_SYMBOLS=6000;
const FUNDAMENTAL_CONCURRENCY=2;
const PERSISTENT_REHYDRATE_MS=30*1000;
const CACHE_KEY="__fmpFundamentalCacheV7";
const INFLIGHT_KEY="__fmpFundamentalInflightV4";
const COOLDOWN_KEY="__fmpFundamentalCooldownUntilV3";
const HYDRATE_KEY="__fmpFundamentalBlobHydrateV2";
const PERSIST_KEY="__fmpFundamentalBlobPersistV2";
const FUNDAMENTAL_STORE="fmp-fundamentals-cache-v1.json";

const asArray=v=>Array.isArray(v)?v:v&&typeof v==="object"?[v]:[];
const num=(v,f=null)=>{if(v===null||v===undefined||v==="")return f;const n=Number(v);return Number.isFinite(n)?n:f;};
const firstNumber=(obj,keys)=>{for(const k of keys){const n=num(obj?.[k],null);if(n!==null)return n;}return null;};
const pct100=v=>{const n=num(v,null);if(n===null)return null;return Math.abs(n)<=2?n*100:n;};
const present=v=>v!==null&&v!==undefined&&Number.isFinite(Number(v));
const safeRatio=(a,b,mult=1)=>{const x=num(a,null),y=num(b,null);return x!==null&&y!==null&&y!==0?(x/y)*mult:null;};
const growthPct=(latest,prior)=>{const a=num(latest,null),b=num(prior,null);return a!==null&&b!==null&&b!==0?((a/b)-1)*100:null;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function cache(){if(!globalThis[CACHE_KEY])globalThis[CACHE_KEY]=new Map();return globalThis[CACHE_KEY];}
function inflight(){if(!globalThis[INFLIGHT_KEY])globalThis[INFLIGHT_KEY]=new Map();return globalThis[INFLIGHT_KEY];}
function cooldownUntil(){return Number(globalThis[COOLDOWN_KEY]||0);}
function setCooldown(ms){assertTop5Active();globalThis[COOLDOWN_KEY]=Math.max(cooldownUntil(),Date.now()+ms);}
function hardFeedError(status){return status===402||status===403||status===429;}
function unavailableRow(symbol,extra={}){return{symbol,fundamentalDataStatus:"unavailable",fundamentalDataVerified:false,fundamentalSources:{ratiosTtm:false,incomeGrowth:false,statementFallback:false,ratioFields:0,growthFields:0},...extra};}
function deferredRow(symbol){return unavailableRow(symbol,{fundamentalDataStatus:"deferred",fundamentalDataDeferred:true,fundamentalFeedLimited:false});}
async function readPersistentCacheRowsDiagnosticTask(){
  assertTop5Active();
  const{blobs}=await list({prefix:FUNDAMENTAL_STORE,limit:10});assertTop5Active();const blob=blobs.find(b=>b.pathname===FUNDAMENTAL_STORE);if(!blob)return[];
  const result=await get(blob.url,{access:'private',useCache:false});assertTop5Active();if(!result)return[];
  const parsed=JSON.parse(await new Response(result.stream).text());assertTop5Active();return Array.isArray(parsed?.rows)?parsed.rows:[];
}
function mergePersistentRows(rows=[]){
  assertTop5Active();
  const store=cache(),now=Date.now();let loaded=0;
  for(const item of rows){const symbol=normalizeSymbol(item?.symbol),ts=Number(item?.ts||0),data=item?.data;if(!symbol||!data||!ts||now-ts>=FUNDAMENTAL_STALE_MS)continue;const prior=store.get(symbol);if(!prior||Number(prior.ts||0)<ts){assertTop5Active();store.set(symbol,{ts,data});loaded++;}}
  return loaded;
}
async function hydratePersistentCacheDiagnosticTask(){
  assertTop5Active();
  const state=globalThis[HYDRATE_KEY];
  if(state?.promise)return state.promise;
  if(state?.at&&Date.now()-state.at<PERSISTENT_REHYDRATE_MS)return 0;
  let settledAt=state?.at||0;
  const promise=(async()=>{try{const loaded=mergePersistentRows(await readPersistentCacheRows());assertTop5Active();settledAt=Date.now();return loaded;}catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();console.warn('fundamental cache hydrate failed:',e?.message||e);settledAt=Date.now();return 0;}finally{globalThis[HYDRATE_KEY]={at:settledAt,promise:null};}})();
  globalThis[HYDRATE_KEY]={at:state?.at||0,promise};return promise;
}
async function persistFundamentalCacheDiagnosticTask(){
  assertTop5Active();
  if(globalThis[PERSIST_KEY])return globalThis[PERSIST_KEY];
  globalThis[PERSIST_KEY]=(async()=>{try{
    // A warm Vercel instance can otherwise overwrite fundamentals learned by another
    // instance from an older in-memory snapshot. Merge the latest durable state before
    // every write so verified rows accumulate instead of flickering back to deferred.
    mergePersistentRows(await readPersistentCacheRows());
    assertTop5Active();
    const now=Date.now(),rows=[...cache().entries()].filter(([,x])=>x&&now-Number(x.ts||0)<FUNDAMENTAL_STALE_MS).sort((a,b)=>Number(b[1]?.ts||0)-Number(a[1]?.ts||0)).slice(0,MAX_PERSISTED_SYMBOLS).map(([symbol,x])=>({symbol,ts:x.ts,data:x.data}));
    const body=JSON.stringify({version:2,updatedAt:new Date().toISOString(),rows});assertTop5Active();
    await put(FUNDAMENTAL_STORE,body,{access:'private',allowOverwrite:true,addRandomSuffix:false,contentType:'application/json',cacheControlMaxAge:0});assertTop5Active();return true;
  }catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();console.warn('fundamental cache persist failed:',e?.message||e);return false;}finally{globalThis[PERSIST_KEY]=null;}})();
  return globalThis[PERSIST_KEY];
}

async function fetchJson(url){
  assertTop5Active();
  if(Date.now()<cooldownUntil()){
    const e=new Error("FMP feed is in cooldown after a rate/subscription limit response");e.status=429;throw e;
  }
  let last=null;
  for(let attempt=0;attempt<2;attempt++){
    assertTop5Active();
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
    let nonRetryableResponse=false;
    try{
      const r=await fetchFmpResponse(url,{signal:controller.signal},{fetcher:top5Fetch});assertTop5Active();
      if(r.ok){const data=await readFmpJsonResponse(r);assertTop5Active();return data;}
      const text=await r.text().catch(()=>"");
      assertTop5Active();
      const e=new Error(`FMP fundamentals request failed: ${r.status}${text?` - ${text.slice(0,140)}`:""}`);e.status=r.status;
      if(r.status===429){const retryAfter=Number(r.headers.get("retry-after"));setCooldown(Number.isFinite(retryAfter)&&retryAfter>0?Math.max(30000,retryAfter*1000):60000);throw e;}
      if(r.status===402||r.status===403){setCooldown(5*60*1000);throw e;}
      if(r.status<500){nonRetryableResponse=[400,401,404,405,410,422].includes(r.status);throw e;}
      last=e;
    }catch(e){
      if(isTop5Deadline(e))throw e;assertTop5Active();
      last=e;
      if(nonRetryableResponse||hardFeedError(e?.status))throw e;
      if(attempt===0)await sleep(450);
    }finally{clearTimeout(timer);}
  }
  throw last||new Error("FMP fundamentals request failed");
}

async function fetchBulkJson(url){
  assertTop5Active();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetchFmpResponse(url,{signal:controller.signal},{fetcher:top5Fetch});assertTop5Active();
    if(!response.ok){const text=await response.text().catch(()=>"");assertTop5Active();const error=new Error(`FMP bulk fundamentals request failed: ${response.status}${text?` - ${text.slice(0,140)}`:""}`);error.status=response.status;throw error;}
    const data=parseFmpBulkRows(await response.text()),rows=asArray(data).filter(row=>row&&typeof row==='object'&&normalizeSymbol(row.symbol));
    // Filtering produces the caller-owned compact array. Release the parser's
    // original array before the caller begins its next rate-spaced request.
    if(Array.isArray(data))data.length=0;
    assertTop5Active();
    if(!rows.length)throw new Error('FMP bulk fundamentals returned no symbol rows');
    return rows;
  }finally{clearTimeout(timer);}
}

async function oneRow(url,accept=()=>true){
  const rows=asArray(await fetchJson(url));
  return rows.find(x=>x&&typeof x==="object"&&accept(x))||null;
}
async function rows(url,minRows=1){
  const out=asArray(await fetchJson(url)).filter(x=>x&&typeof x==="object");
  return out.length>=minRows?out:[];
}

function ratioFields(row={}){return{
  grossMargin:pct100(firstNumber(row,["grossProfitMarginTTM","grossMarginTTM","grossProfitMargin"])),
  operatingMargin:pct100(firstNumber(row,["operatingProfitMarginTTM","operatingMarginTTM","operatingProfitMargin"])),
  debtToEquity:firstNumber(row,["debtToEquityRatioTTM","debtToEquityTTM","debtEquityRatioTTM"]),
  pe:firstNumber(row,["priceToEarningsRatioTTM","peRatioTTM","priceEarningsRatioTTM"]),
  pb:firstNumber(row,["priceToBookRatioTTM","pbRatioTTM","priceToBookTTM"]),
  currentRatio:firstNumber(row,["currentRatioTTM"]),
  quickRatio:firstNumber(row,["quickRatioTTM"]),
  freeCashFlowYield:pct100(firstNumber(row,["freeCashFlowYieldTTM"])),
};}
function growthFields(row={}){return{
  revenueGrowth:pct100(firstNumber(row,["growthRevenue","revenueGrowth","revenueGrowthTTM","growthRevenuePerShare"])),
  earningsGrowth:pct100(firstNumber(row,["growthEPSDiluted","growthEPS","epsGrowth","epsGrowthTTM","growthNetIncome","netIncomeGrowth"])),
  operatingIncomeGrowth:pct100(firstNumber(row,["growthOperatingIncome","operatingIncomeGrowth"])),
};}
function statementRatioFields(income={},balance={},cashflow={}){
  const revenue=firstNumber(income,["revenue"]),grossProfit=firstNumber(income,["grossProfit"]),operatingIncome=firstNumber(income,["operatingIncome"]),netIncome=firstNumber(income,["netIncome"]),marketCap=firstNumber(income,["marketCap"]);
  const totalDebt=firstNumber(balance,["totalDebt","shortTermDebt","longTermDebt"]),equity=firstNumber(balance,["totalStockholdersEquity","totalEquity","stockholdersEquity"]),currentAssets=firstNumber(balance,["totalCurrentAssets"]),currentLiabilities=firstNumber(balance,["totalCurrentLiabilities"]),cash=firstNumber(balance,["cashAndCashEquivalents","cashAndShortTermInvestments"]),receivables=firstNumber(balance,["netReceivables","accountsReceivables"]),fcf=firstNumber(cashflow,["freeCashFlow"]);
  return{grossMargin:safeRatio(grossProfit,revenue,100),operatingMargin:safeRatio(operatingIncome,revenue,100),debtToEquity:safeRatio(totalDebt,equity),pe:safeRatio(marketCap,netIncome),pb:null,currentRatio:safeRatio(currentAssets,currentLiabilities),quickRatio:safeRatio((cash||0)+(receivables||0),currentLiabilities),freeCashFlowYield:safeRatio(fcf,marketCap,100)};
}
function statementGrowthFields(incomeRows=[]){const latest=incomeRows[0]||{},prior=incomeRows[1]||{};return{revenueGrowth:growthPct(firstNumber(latest,["revenue"]),firstNumber(prior,["revenue"])),earningsGrowth:growthPct(firstNumber(latest,["epsDiluted","eps","netIncome"]),firstNumber(prior,["epsDiluted","eps","netIncome"])),operatingIncomeGrowth:growthPct(firstNumber(latest,["operatingIncome"]),firstNumber(prior,["operatingIncome"]))};}
function fillMissing(primary={},fallback={}){const out={...primary};for(const[k,v]of Object.entries(fallback))if(!present(out[k])&&present(v))out[k]=v;return out;}
function ratioCoverage(r={}){return[r.grossMargin,r.operatingMargin,r.debtToEquity,r.pe,r.pb,r.currentRatio,r.quickRatio,r.freeCashFlowYield].filter(present).length;}
function growthCoverage(g={}){return[g.revenueGrowth,g.earningsGrowth,g.operatingIncomeGrowth].filter(present).length;}

async function statementFallbackDiagnosticTask(clean,key){
  assertTop5Active();
  const [incomeRows,balanceRows,cashRows]=await Promise.all([
    rows(`https://financialmodelingprep.com/stable/income-statement?symbol=${encodeURIComponent(clean)}&period=annual&limit=2&apikey=${key}`,1),
    rows(`https://financialmodelingprep.com/stable/balance-sheet-statement?symbol=${encodeURIComponent(clean)}&period=annual&limit=1&apikey=${key}`,1),
    rows(`https://financialmodelingprep.com/stable/cash-flow-statement?symbol=${encodeURIComponent(clean)}&period=annual&limit=1&apikey=${key}`,1),
  ]);
  assertTop5Active();
  return{ratios:statementRatioFields(incomeRows[0]||{},balanceRows[0]||{},cashRows[0]||{}),growth:statementGrowthFields(incomeRows),asOf:incomeRows[0]?.date||incomeRows[0]?.fillingDate||balanceRows[0]?.date||null,sourceAvailable:incomeRows.length>0||balanceRows.length>0||cashRows.length>0};
}

async function fetchOneDiagnosticTask(symbol,key){
  assertTop5Active();
  const clean=toFmpSymbol(symbol),norm=normalizeSymbol(symbol);
  let ratioRow=null,growthRow=null,fallback=null,ratios={},growth={};
  try{ratioRow=await oneRow(`https://financialmodelingprep.com/stable/ratios-ttm?symbol=${encodeURIComponent(clean)}&apikey=${key}`,x=>ratioCoverage(ratioFields(x))>=2);assertTop5Active();}catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();if(hardFeedError(e?.status))throw e;}
  try{growthRow=await oneRow(`https://financialmodelingprep.com/stable/income-statement-growth?symbol=${encodeURIComponent(clean)}&limit=1&apikey=${key}`,x=>growthCoverage(growthFields(x))>=1);assertTop5Active();}catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();if(hardFeedError(e?.status))throw e;}
  ratios=ratioFields(ratioRow||{});growth=growthFields(growthRow||{});
  if((ratioCoverage(ratios)<2||growthCoverage(growth)<1)&&Date.now()>=cooldownUntil()){
    try{fallback=await statementFallback(clean,key);assertTop5Active();ratios=fillMissing(ratios,fallback.ratios);growth=fillMissing(growth,fallback.growth);}catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();if(hardFeedError(e?.status))throw e;}
  }
  const ratiosCount=ratioCoverage(ratios),growthCount=growthCoverage(growth),ratiosVerified=ratiosCount>=2&&(present(ratios.grossMargin)||present(ratios.operatingMargin)||present(ratios.debtToEquity)),growthVerified=growthCount>=1&&(present(growth.revenueGrowth)||present(growth.earningsGrowth)),status=ratiosVerified&&growthVerified?"complete":ratiosVerified||growthVerified?"partial":"unavailable";
  return{symbol:norm,...ratios,...growth,fundamentalDataStatus:status,fundamentalDataVerified:status==="complete",fundamentalDataAsOf:growthRow?.date||growthRow?.fillingDate||ratioRow?.date||fallback?.asOf||null,fundamentalSources:{ratiosTtm:ratioCoverage(ratioFields(ratioRow||{}))>=2,incomeGrowth:growthCoverage(growthFields(growthRow||{}))>=1,statementFallback:Boolean(fallback?.sourceAvailable),ratioFields:ratiosCount,growthFields:growthCount}};
}

async function mapLimited(items,limit,fn){assertTop5Active();const out=new Array(items.length);let next=0;async function worker(){for(;;){assertTop5Active();const i=next++;if(i>=items.length)return;out[i]=await fn(items[i],i);assertTop5Active();}}await Promise.all(Array.from({length:Math.min(limit,items.length)},()=>worker()));assertTop5Active();return out;}
async function resilientOne(symbol,key,store,now){
  assertTop5Active();
  const pending=inflight(),stale=store.get(symbol);if(pending.has(symbol))return pending.get(symbol);
  const p=(async()=>{try{
    if(Date.now()<cooldownUntil()){if(stale&&now-stale.ts<FUNDAMENTAL_STALE_MS)return{...stale.data,fundamentalDataStaleFallback:true};return unavailableRow(symbol,{fundamentalFeedLimited:true});}
    const row=await fetchOne(symbol,key);assertTop5Active();if(row.fundamentalDataStatus!=="unavailable")store.set(row.symbol,{ts:Date.now(),data:row});else if(stale&&now-stale.ts<FUNDAMENTAL_STALE_MS)return{...stale.data,fundamentalDataStaleFallback:true};return row;
  }catch(e){if(isTop5Deadline(e))throw e;assertTop5Active();if(stale&&now-stale.ts<FUNDAMENTAL_STALE_MS)return{...stale.data,fundamentalDataStaleFallback:true};return unavailableRow(symbol,{fundamentalFeedLimited:hardFeedError(e?.status)});}finally{pending.delete(symbol);}})();pending.set(symbol,p);return p;
}

async function fetchFmpFundamentalsDiagnosticTask(symbols=[]){
  assertTop5Active();
  const key=fmpApiKey(),requested=[...new Set(symbols.map(normalizeSymbol).filter(Boolean))],result=new Map();if(!requested.length)return result;
  if(!key){for(const symbol of requested)result.set(symbol,unavailableRow(symbol));return result;}
  await hydratePersistentCache();
  assertTop5Active();
  const now=Date.now(),store=cache(),missing=[];
  for(const symbol of requested){const hit=store.get(symbol);if(hit&&now-hit.ts<FUNDAMENTAL_TTL_MS)result.set(symbol,hit.data);else missing.push(symbol);}

  // Fundamental ratios and growth do not need intraday refresh. Keep each serverless
  // invocation far below the Premium 750 calls/min ceiling; repeated user reloads can
  // no longer multiply into a 700+ call burst. Deferred rows remain eligible for the
  // market/technical screen and are re-verified on later passes rather than causing a storm.
  const toFetch=missing.slice(0,MAX_NEW_SYMBOLS_PER_RUN),deferred=missing.slice(MAX_NEW_SYMBOLS_PER_RUN);
  top5Count('fundamentals.fresh-hit',requested.length-missing.length);top5Count('fundamentals.missing',missing.length);top5Count('fundamentals.to-fetch',toFetch.length);top5Count('fundamentals.deferred',deferred.length);
  if(toFetch.length){const fetched=await top5Phase('fundamentals.provider-queue',()=>mapLimited(toFetch,FUNDAMENTAL_CONCURRENCY,s=>resilientOne(s,key,store,now)),{count:toFetch.length});assertTop5Active();for(const row of fetched)result.set(row.symbol,row);await persistFundamentalCache();assertTop5Active();}
  for(const symbol of deferred){
    const stale=store.get(symbol);
    if(stale&&now-Number(stale.ts||0)<FUNDAMENTAL_STALE_MS)result.set(symbol,{...stale.data,fundamentalDataStaleFallback:true,fundamentalRefreshDeferred:true});
    else result.set(symbol,deferredRow(symbol));
  }
  return result;
}
export async function refreshAllFmpFundamentalsBulk(requestedSymbols=[]){
  assertTop5Active();
  const key=fmpApiKey({allowLegacy:true});
  if(!key)throw new Error('FMP_API_KEY is required for bulk fundamental refresh');
  // Six stable bulk requests replace thousands of per-symbol requests: one TTM
  // ratio snapshot plus the five most recent fiscal-quarter growth partitions.
  // A subscription or rate-limit failure stops here; it never fans out.
  const nowDate=new Date(),startQuarter=Math.floor(nowDate.getUTCMonth()/3)+1,startYear=nowDate.getUTCFullYear(),quarters=[];
  for(let offset=0;offset<5;offset++){const zeroBased=startQuarter-1-offset,year=startYear+Math.floor(zeroBased/4),quarter=((zeroBased%4)+4)%4+1;quarters.push({year,period:`Q${quarter}`});}
  const requested=new Set(requestedSymbols.map(normalizeSymbol).filter(Boolean));
  const availableSymbolSet=new Set(),ratiosBySymbol=new Map(),growthBySymbol=new Map();
  // Keep the full symbol count for the receipt, while retaining detailed
  // provider rows only for requested symbols. The cron can receive tens of
  // thousands of provider rows, and retaining six full responses alongside
  // the derived maps needlessly multiplies its peak heap use.
  const retainSymbol=symbol=>!requested.size||requested.has(symbol);
  const ratioRows=await fetchBulkJson(`https://financialmodelingprep.com/stable/ratios-ttm-bulk?apikey=${key}`);
  for(const row of ratioRows){
    const symbol=normalizeSymbol(row.symbol);if(!symbol)continue;
    availableSymbolSet.add(symbol);if(retainSymbol(symbol))ratiosBySymbol.set(symbol,row);
  }
  ratioRows.length=0;
  for (const {year, period} of quarters) {
    // FMP bulk endpoints require ten seconds between requests.
    await new Promise(resolve => setTimeout(resolve, 10100));
    const growthRows=await fetchBulkJson(`https://financialmodelingprep.com/stable/income-statement-growth-bulk?year=${year}&period=${period}&apikey=${key}`);
    for(const row of growthRows){
      const symbol=normalizeSymbol(row.symbol);if(!symbol)continue;
      availableSymbolSet.add(symbol);if(!retainSymbol(symbol))continue;
      const prior=growthBySymbol.get(symbol),rowTime=new Date(row.acceptedDate||row.fillingDate||row.date||0).getTime(),priorTime=new Date(prior?.acceptedDate||prior?.fillingDate||prior?.date||0).getTime();
      if(!prior||rowTime>priorTime)growthBySymbol.set(symbol,row);
    }
    growthRows.length=0;
  }
  await hydratePersistentCache();
  assertTop5Active();
  const availableSymbols=[...availableSymbolSet],symbols=new Set(requested.size?availableSymbols.filter(symbol=>requested.has(symbol)):availableSymbols);
  const store=cache(),now=Date.now();let complete=0,partial=0;
  for(const symbol of symbols){
    const ratioRow=ratiosBySymbol.get(symbol)||{},growthRow=growthBySymbol.get(symbol)||{},ratios=ratioFields(ratioRow),growth=growthFields(growthRow),ratiosCount=ratioCoverage(ratios),growthCount=growthCoverage(growth),ratiosVerified=ratiosCount>=2&&(present(ratios.grossMargin)||present(ratios.operatingMargin)||present(ratios.debtToEquity)),growthVerified=growthCount>=1&&(present(growth.revenueGrowth)||present(growth.earningsGrowth)),status=ratiosVerified&&growthVerified?'complete':ratiosVerified||growthVerified?'partial':'unavailable';
    if(status==='unavailable')continue;
    const row={symbol,...ratios,...growth,fundamentalDataStatus:status,fundamentalDataVerified:status==='complete',fundamentalDataAsOf:growthRow.date||growthRow.fillingDate||ratioRow.date||null,fundamentalBulkRefreshedAt:new Date(now).toISOString(),fundamentalSources:{ratiosTtm:ratiosVerified,incomeGrowth:growthVerified,statementFallback:false,bulk:true,ratioFields:ratiosCount,growthFields:growthCount}};
    assertTop5Active();store.set(symbol,{ts:now,data:row});if(status==='complete')complete++;else partial++;
  }
  if(!complete)throw new Error('FMP bulk fundamentals returned no fully verified rows');
  if (!await persistFundamentalCache()) throw new Error('Bulk fundamentals cache write failed');
  assertTop5Active();
  console.info('FMP_BULK_FUNDAMENTALS_SAVED', {complete, partial, providerCalls: 1 + quarters.length});
  return{symbolsObserved:availableSymbols.length,symbolsRequested:requested.size,symbolsEvaluated:symbols.size,complete,partial,persistedLimit:MAX_PERSISTED_SYMBOLS,providerCalls:1+quarters.length,growthPartitions:quarters,refreshedAt:new Date(now).toISOString()};
}
export function mergeFundamentals(stock={},fundamentalMap=new Map()){const f=fundamentalMap.get(normalizeSymbol(stock.symbol||stock.ticker));return f?{...stock,...f}:stock;}

function readPersistentCacheRows(...args){return top5Phase('fundamentals.durable-read',()=>readPersistentCacheRowsDiagnosticTask(...args),{});}

function hydratePersistentCache(...args){return top5Phase('fundamentals.hydrate',()=>hydratePersistentCacheDiagnosticTask(...args),{});}

function persistFundamentalCache(...args){return top5Phase('fundamentals.persist',()=>persistFundamentalCacheDiagnosticTask(...args),{});}

function fetchOne(...args){return top5Phase('fundamentals.symbol',()=>fetchOneDiagnosticTask(...args),{});}

function statementFallback(...args){return top5Phase('fundamentals.statement-fallback',()=>statementFallbackDiagnosticTask(...args),{});}

export function fetchFmpFundamentals(...args){return top5Phase('fundamentals.map',()=>fetchFmpFundamentalsDiagnosticTask(...args),{count:args[0]?.length||0});}
