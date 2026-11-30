const fs=require('node:fs'),assert=require('node:assert/strict'),{createResearchModuleLoader}=require('./research-module-loader.cjs'),l=createResearchModuleLoader(process.cwd());
const producer=fs.readFileSync('lib/c1ScreenProducer.js','utf8'),begin=producer.indexOf('      broadSymbols = [...new Set('),end=producer.indexOf('      staleQuoteCount =',begin);assert(begin>0&&end>begin);
const coverage=new Function('strategicSymbols','dynamicSymbols','normalized','MIN_QUOTE_COVERAGE_PCT','normalizeSymbol',
 'const spy={symbol:"SPY"},qqq={symbol:"QQQ"},'+producer.slice(begin,end)+'unused=0;return {quoteCoveragePct,quoteCoverageAdequate};');
const norm=s=>String(s).toUpperCase().replace('-','.');
const wanted=Array.from({length:634},(_,i)=>'S'+i),available=wanted.slice(0,594),overlap=available.slice(0,110),rows=[...available,...overlap].map(symbol=>({symbol,price:100}));
assert.deepEqual(coverage(wanted,[],rows,95,norm),{quoteCoveragePct:93.7,quoteCoverageAdequate:false},'Duplicate rows cannot falsely clear missing required quotes');
assert.deepEqual(coverage(wanted,[],wanted.map(symbol=>({symbol,price:100})),95,norm),{quoteCoveragePct:100,quoteCoverageAdequate:true});
assert.equal(coverage(['BRK.B','AAA'],[],[{symbol:'BRK.B'},{symbol:'BRK.B'},{symbol:'OUTSIDE'}],95,norm).quoteCoverageAdequate,false,'Aliases/duplicates/extraneous source rows cannot fill another requested stock');
const {compactRowsForClient}=l.load('lib/c1ScreenSnapshotView.js'),required=['A','B','C'],input=['A','A','B','B','C','C','D','E','F'].map((symbol,i)=>({symbol,price:100+i,privateProof:{i}})),result=compactRowsForClient(input,4,'',required.join(','));
assert.deepEqual(Array.from(result,row=>row.symbol),['A','B','C','D']);for(const symbol of required)assert.strictEqual(result.find(r=>r.symbol===symbol),input.find(r=>r.symbol===symbol),'Original first-row quote/provenance priority retained');
const quote=l.load('lib/c1HoldingQuote.js').normalizeC1HoldingQuote({symbol:'BRK-B',price:105,previousClose:100,changePercentage:5,priceAvg50:95,_fmpQuoteObservation:{bound:true}},'BRK.B');
assert.equal(quote.symbol,'BRK.B');assert.equal(quote.dayChangePct,5);assert.equal(quote.fiftyDayAverage,95);assert.deepEqual(quote._fmpQuoteObservation,{bound:true});
const diag=l.load('lib/top5Diagnostics.js').top5ScreenOperationalStatus({stocks:[],meta:{quoteFeedStatus:'incomplete',quoteCoverageAdequate:true,coveragePct:100,c1UniverseScan:{total:500,scanned:32,pending:468,sourceComplete:true,evidenceComplete:false,complete:false,unverifiedSymbols:['PRIVATE_A'],missingQuoteSymbols:['PRIVATE_B']}}});
assert.equal(diag.datedScan.unverifiedCount,1);assert.equal(diag.datedScan.missingQuoteCount,1);assert.equal(diag.quoteCoverageAdequate,true);assert(!JSON.stringify(diag).includes('PRIVATE_'));
console.log('PASS: genuine unique requested quote coverage, compact required-symbol coverage/first-proof priority, thin quote aliases and private-safe scan metadata.');
