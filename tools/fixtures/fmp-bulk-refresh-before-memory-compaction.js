export async function refreshAllFmpFundamentalsBulk(requestedSymbols=[]){
  assertTop5Active();
  const key=fmpApiKey({allowLegacy:true});
  if(!key)throw new Error('FMP_API_KEY is required for bulk fundamental refresh');
  // Six stable bulk requests replace thousands of per-symbol requests: one TTM
  // ratio snapshot plus the five most recent fiscal-quarter growth partitions.
  // A subscription or rate-limit failure stops here; it never fans out.
  const nowDate=new Date(),startQuarter=Math.floor(nowDate.getUTCMonth()/3)+1,startYear=nowDate.getUTCFullYear(),quarters=[];
  for(let offset=0;offset<5;offset++){const zeroBased=startQuarter-1-offset,year=startYear+Math.floor(zeroBased/4),quarter=((zeroBased%4)+4)%4+1;quarters.push({year,period:`Q${quarter}`});}
  const ratioRows=await fetchBulkJson(`https://financialmodelingprep.com/stable/ratios-ttm-bulk?apikey=${key}`);
  const growthPartitions = [];
  for (const {year, period} of quarters) {
    // FMP bulk endpoints require ten seconds between requests.
    await new Promise(resolve => setTimeout(resolve, 10100));
    growthPartitions.push(await fetchBulkJson(`https://financialmodelingprep.com/stable/income-statement-growth-bulk?year=${year}&period=${period}&apikey=${key}`));
  }
  const growthRows=growthPartitions.flat();
  await hydratePersistentCache();
  assertTop5Active();
  const ratiosBySymbol=new Map(ratioRows.map(row=>[normalizeSymbol(row.symbol),row]));
  const growthBySymbol=new Map();for(const row of growthRows){const symbol=normalizeSymbol(row.symbol),prior=growthBySymbol.get(symbol),rowTime=new Date(row.acceptedDate||row.fillingDate||row.date||0).getTime(),priorTime=new Date(prior?.acceptedDate||prior?.fillingDate||prior?.date||0).getTime();if(!prior||rowTime>priorTime)growthBySymbol.set(symbol,row);}
  const requested=new Set(requestedSymbols.map(normalizeSymbol).filter(Boolean)),availableSymbols=[...new Set([...ratiosBySymbol.keys(),...growthBySymbol.keys()])],symbols=new Set(requested.size?availableSymbols.filter(symbol=>requested.has(symbol)):availableSymbols);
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
