// Real opening reader, account handler, weekly state and opening provider.
// Only storage, clock and external provider responses use invented data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture} = require('./c1-saved-weekly-sale-regression.cjs');
const {createOperationalModuleLoader} = require('./fixtures/c1-operational-modules.cjs');
const {currentEventEvidenceFor} = require('./fixtures/c1-trading-workflow.cjs');

async function run(damagedHistory=false){
 const {source,api} = await fixture();
 const {loader,original} = source;
 const members=original.members.map(row=>row.symbol==='T1'?{...row,symbol:'AES',sector:'Utilities'}:{...row});
 const histories=structuredClone(original.histories);
 histories.AES=histories.T1;delete histories.T1;
 for(const bars of Object.values(histories))bars.push({...bars.at(-1),date:'2026-12-01'});
 if(damagedHistory)histories.T20[24].high=.01;
 const observedAt='2026-12-01T21:32:00Z';
 const input=loader.load('lib/c1LiveInput.js').compileC1LiveInput({universe:'sp500',members,histories,observedAt,
  fromDate:histories.SPY[0].date,includeWeeklyPublicFacts:true,isolateMemberHistory:damagedHistory});
 input.sourceReceipt={...original.input.sourceReceipt,throughDate:'2026-12-01',priceResponsesSha256:source.hash(histories)};
 input.priorSessionPrices={date:original.date,closes:Object.fromEntries(original.input.session.prices.map(row=>[row.symbol,row.close]))};
 const book=loader.load('lib/c1DatedBook.js').acceptC1DatedInput(original.book,input,new Date(observedAt));
 const now=new Date('2026-12-02T16:39:00Z');
 const noIO=()=>{throw Error('External I/O disabled');};
 const owner=require('./c1-owner-access-extraction.cjs').ownerAccessFixture();
 const file=path.resolve('pages/api/c1-account.js');
 const overrides={'@vercel/blob':{get:noIO,put:noIO},'../../lib/c1DatedBookStore':{readStoredC1DatedBook:noIO},'../../lib/c1OwnerAccess':owner};
 for(const [,dependency] of fs.readFileSync(file,'utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)){
  if(!overrides[dependency])overrides[dependency]=loader.load(dependency,file);
 }
 const factory=createOperationalModuleLoader(process.cwd(),overrides).load('pages/api/c1-account.js').createC1AccountHandler;
 const NativeDate=Date;
 global.Date=class extends NativeDate{
  constructor(...args){super(...(args.length?args:[now.getTime()]));}
  static now(){return now.getTime();}
 };
 let collect;
 try{
  collect=require('./research-module-loader.cjs').createResearchModuleLoader(process.cwd(),{
   // The synthetic daily fixture renamed T1 to AES after its sealed F.
   // Supply the independent fictional transition as well as the real seed.
   'lib/c1IndexReconciliation.js':{...require('./research-module-loader.cjs').createResearchModuleLoader(process.cwd()).load('lib/c1IndexReconciliation.js'),readIndexNotices:async()=>[
    {index:'sp500',announced:'2026-11-30',effective:'2026-12-01',url:'https://press.spglobal.com/2026-11-30-Synthetic-Test',
     changes:[{symbol:'T1',action:'remove',sector:'Sector1'},{symbol:'AES',action:'add',sector:'Utilities'}]},
    {index:'sp500',announced:'2026-12-02',effective:'2026-12-03',url:'https://press.spglobal.com/2026-12-02-Synthetic-Reversal',
     changes:[{symbol:'SN',action:'remove',sector:'Consumer Discretionary'},{symbol:'AES',action:'add',sector:'Utilities'}]},
    ...loader.load('data/c1-index-announcements.js').INDEX_NOTICE_SEED]},
   'lib/c1WeeklyDispatch.js':loader.load('lib/c1WeeklyDispatch.js'),'lib/c1LiveInput.js':loader.load('lib/c1LiveInput.js'),
   'lib/eventRisk.js':{fetchEventRiskMap:noIO},'lib/c1OpeningAnchorStore.js':{createC1OpeningAnchorStore:noIO}
  }).load('lib/c1AccountOpeningProvider.js').collectC1AccountOpening;
 }finally{global.Date=NativeDate;}
 const {readC1OpeningReview}=loader.load('lib/c1OpeningReviewRead.js');
 const portfolio=structuredClone(api.fixture.portfolio);
 let saved=structuredClone(api.fixture.rawStored),rev=1,reads=0,sector='Consumer Cyclical',wireBytes=0;
 let activeBook=book,archived=null,replaceMember=true;
 const handler=factory({environment:'test',clock:()=>now,readBook:async()=>({record:activeBook}),readPortfolio:async()=>({portfolio}),
  readObservations:async(date,{latestOnly})=>{assert.equal(date,'2026-12-01');assert(latestOnly);return [{payload:archived}];},
  collectHoldings:async({baseline})=>({rows:portfolio.filter(row=>row.role==='Swing'&&row.symbol!=='CASH'&&!baseline.prices.some(price=>price.symbol===row.symbol)).map(row=>({symbol:row.symbol,status:'unavailable'}))}),
  store:{read:async()=>({record:structuredClone(saved),etag:String(rev)}),write:async(_path,record,etag)=>{
   assert.equal(etag,String(rev));saved=structuredClone(record);rev++;
  }},
  collectOpening:args=>collect({...args,now,apiKey:'offline',anchorStore:null,
   collectEvents:async symbols=>new Map(currentEventEvidenceFor(symbols,now).map(row=>[row.symbol,row])),
   fetcher:async url=>{
    const u=new URL(url),price=symbol=>args.baseline.prices.find(row=>row.symbol===symbol).close;
    if(u.pathname.endsWith('/sp500-constituent')){
     reads++;return Response.json(replaceMember?members.map(row=>row.symbol==='AES'?{...row,symbol:'SN',sector}:row):members);
    }
    if(u.pathname.endsWith('/batch-quote'))return Response.json(u.searchParams.get('symbols').split(',').map(symbol=>{
     const p=price(symbol);return {symbol,open:p,price:p,dayHigh:p,dayLow:p,volume:50000,timestamp:now.getTime()/1000};
    }));
    assert(u.pathname.endsWith('/historical-price-eod/dividend-adjusted'));
    const symbol=u.searchParams.get('symbol'),p=price(symbol);
    return Response.json([{symbol,date:args.baseline.date,adjOpen:p,adjHigh:p,adjLow:p,adjClose:p,volume:50000}]);
   }})});
 const decode=loader.load('lib/c1WeeklyAccountBoundary.js').decodeC1WeeklyAccount;
 const economics=value=>JSON.stringify([value.revision,value.adoption,value.records,value.intradayActivity?.fills,
  value.intradayActivity?.tickets,value.brokerageCash,value.cashAccountingCorrections]);
 const priorEconomics=economics(decode(saved));
 async function review(joined=false,deferHistory=false){
  const before=reads;
  const {execution}=await readC1OpeningReview(api.key,()=>true,async(url,init)=>{
   const headers=new Headers();let status=200,body;
   await handler(joined?{method:'GET',headers:{...init.headers,'x-c1-account-tabs':'1',...(deferHistory?{'x-c1-defer-trade-history':'1'}:{})},query:{}}:{method:init.method,headers:init.headers,query:{},body:JSON.parse(init.body)},{
    setHeader:(k,v)=>headers.set(k,v),status(n){status=n;return this;},json(v){body=v;}
   });
   assert.equal(status,200);assert(body.openingWireCopies,'Actual handler negotiated the compact response');
   wireBytes=Buffer.byteLength(JSON.stringify(body));return Response.json(body,{status,headers});
  });
  assert.equal(reads-before,2);
  assert.equal(execution.weeklyPolicy.status,'OFF_CYCLE');assert.equal(execution.decision.current,true);
  assert(!execution.manualRecommendations.orders.some(o=>o.side==='buy'&&!o.condition));
  return execution;
 }
 const full=await review();assert.equal(full.openingError,null);const bytes=Buffer.byteLength(JSON.stringify(full));
 assert(wireBytes<bytes*.65,'Opening wire omits repeated evidence');const healthyBytes=wireBytes;
 const joined=await review(true);assert.equal(joined.sharedTabOpening,true);delete joined.sharedTabOpening;
 assert.equal(JSON.stringify(joined),JSON.stringify(full),'One joined GET must return the identical complete checked opening, portfolio and account outcome');
 const optionalHistory={...joined,pendingSession:{date:joined.decision.sourceSessionDate}};
 assert.equal(loader.load('lib/c1PriorActivity.js').c1PriorActivityRequired(optionalHistory,now),false);
 assert.equal(loader.load('lib/c1AccountOperationalStatus.js').c1AccountOperationalStatus(optionalHistory,{operation:'prepare-execution',now}).code,
  'CHECKED_ZERO_UNCONDITIONAL_BUY_ORDERS');
 sector='Utilities';assert.match((await review()).openingError,/authoritative|membership changed/);
 sector='Consumer Discretionary';
 // A changed saved portfolio cannot inherit a previous opening verification.
 for(const symbol of ['SN','AES']){
  portfolio.push({symbol,role:'Core',shares:1,avgCost:100});
  const checked=await review();assert.equal(checked.openingError,null);assert(!checked.manualRecommendations.orders.some(o=>o.symbol===symbol&&o.side==='buy'));portfolio.pop();
 }
 if(damagedHistory){
  assert.equal(joined.decision.stockScreen.scan.complete,true);
  assert.deepEqual(Array.from(joined.decision.stockScreen.scan.isolatedHistorySymbols),['T20']);
  assert(joined.decision.positions.some(row=>row.symbol==='T20'&&row.shares>0));
  assert(joined.decision.positions.some(row=>row.symbol==='T496'&&row.shares>0));
  assert(!joined.decision.stockScreen.candidates.some(row=>row.symbol==='T20'));
  const missing=joined.decision.positions.find(row=>!Object.values(book.model.ledger.sleeves).some(sleeve=>sleeve.positions[row.symbol])).symbol;
  const prices={...histories,[missing]:histories[missing].slice(0,-1)};
  const missingInput=loader.load('lib/c1LiveInput.js').compileC1LiveInput({universe:'sp500',members,histories:prices,observedAt,
   fromDate:histories.SPY[0].date,includeWeeklyPublicFacts:true,isolateMemberHistory:true});
  missingInput.sourceReceipt=input.sourceReceipt;missingInput.priorSessionPrices=input.priorSessionPrices;
  activeBook=loader.load('lib/c1DatedBook.js').acceptC1DatedInput(original.book,missingInput,new Date(observedAt));archived=missingInput;
  const originalSaved=saved;
  const cash={balance:1234.56,observedAt:'2026-12-02T15:24:00.000Z',source:'manual-broker-balance'};
  saved=loader.load('lib/c1WeeklyAccountBoundary.js').encodeC1WeeklyAccount({...decode(saved),brokerageCash:cash});
  const beforePartial=JSON.stringify(saved);
  async function partial(){
   let status=200,data;
   await handler({method:'GET',query:{},headers:{authorization:'Bearer '+api.key,'x-c1-account-tabs':'1','x-c1-opening-copies':'1'}},
    {setHeader(){},status(value){status=value;return this;},json(value){data=value;}});
   assert.equal(status,503);assert.equal(data.code,'PARTIAL_MARKET_REVIEW');
   assert.equal(data.partialMarketReview.sourceSessionDate,'2026-12-01');assert.equal(data.partialMarketReview.executable,false);
   assert(data.partialMarketReview.leaders.length>0);assert(data.partialMarketReview.evaluatedMembers>=498);
   assert(!Object.hasOwn(data.partialMarketReview.closes,missing));assert(!data.decision&&!data.openingPlan);
   const {cashObservation,recordedStops}=data.partialMarketReview;
   assert.deepEqual(JSON.parse(JSON.stringify(cashObservation)),{balance:cash.balance,observedAt:cash.observedAt});
   assert.equal(recordedStops.sourceSessionDate,original.date);
   assert(recordedStops.holdings.some(row=>row.symbol==='T496'&&row.levels.every(price=>price>0)));
   assert(!Object.hasOwn(data.partialMarketReview,'orders'));
   assert.equal(JSON.stringify(saved),beforePartial);
  }
  await partial();activeBook=original.book;await partial();
  saved=originalSaved;
 }
 if(!damagedHistory){
  // Two additional completed sessions with no newly recorded trade. Both
  // archived forms used to be reconstructed inside every daily opening.
  for(const date of ['2026-12-02','2026-12-03']){
   for(const bars of Object.values(histories))bars.push({...bars.at(-1),date});
   const observedAt=date+'T21:32:00Z';
   const next=loader.load('lib/c1LiveInput.js').compileC1LiveInput({universe:'sp500',members,histories,observedAt,
    fromDate:histories.SPY[0].date,includeWeeklyPublicFacts:true});
   next.sourceReceipt={...input.sourceReceipt,throughDate:date,priceResponsesSha256:source.hash(histories)};
   const prior=activeBook.model.sessions.at(-1);
   next.priorSessionPrices={date:prior.date,closes:Object.fromEntries(prior.prices.map(p=>[p.symbol,p.close]))};
   activeBook=loader.load('lib/c1DatedBook.js').acceptC1DatedInput(activeBook,next,new Date(observedAt));
  }
  now.setUTCDate(4);
  replaceMember=false;
  const started=performance.now(),eager=await review(true),split=performance.now(),daily=await review(true,true);
  console.log('Two unrecorded sessions, full history '+Math.round(split-started)+' ms, daily view '+Math.round(performance.now()-split)+' ms.');
  assert.equal(daily.openingError,null);
  assert.deepEqual(Array.from(daily.deferredTradeDates),['2026-12-02','2026-12-03']);
  assert.equal(daily.pendingSession,null);assert.equal(daily.pendingSessions.length,0);
  const {deferredTradeDates,...dailyFields}=daily;
  assert.equal(JSON.stringify({...dailyFields,pendingSessions:eager.pendingSessions,pendingSession:eager.pendingSession}),JSON.stringify(eager),
   'Every decision, stop, opening order and weekly seal matches the original complete review');
  const beforeRead=JSON.stringify(saved),beforeProviders=reads;
  async function history(date,revision=String(daily.decision.revision),sourceDate=daily.decision.sourceSessionDate){
   let code=200,body;
   await handler({method:'GET',query:{review:'trade-session',date,revision,source:sourceDate},headers:{authorization:'Bearer '+api.key}},
    {setHeader(){},status(n){code=n;return this;},json(value){body=value;}});
   return {code,body};
  }
  for(const pending of eager.pendingSessions){
   const {body,code}=await history(pending.date);assert.equal(code,200);assert.equal(body.contract,'c1-historical-recorder-v1');
   assert.equal(JSON.stringify(body.pending),JSON.stringify(pending));
   assert(!body.decision&&!body.openingPlan&&!body.manualRecommendations);
  }
  assert.equal((await history('2026-12-04')).code,404);
  assert.equal((await history(deferredTradeDates[0],'999')).code,409);
  assert.equal((await history(deferredTradeDates[0],String(daily.decision.revision),'2026-12-01')).code,409);
  assert.equal(JSON.stringify(saved),beforeRead);assert.equal(reads,beforeProviders);
 }
 assert.equal(economics(decode(saved)),priorEconomics);
 console.log('PASS: dated 500-member off-cycle account, both provider sector labels, wrong sector and either held member, double collection, real mobile response negotiation; bytes '+bytes+' -> '+healthyBytes+'.');
}
run().then(()=>run(true)).catch(error=>{console.error(error);process.exitCode=1;});
