// Invented operational conformance; no network/account or investment backtest.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const f=require('./r6-holiday-source.cjs'),clone=x=>JSON.parse(JSON.stringify(x));
const l=f.loader,service=l.load('lib/c1AccountService.js'),engine=l.load('lib/c1WeeklyEngine.js'),execution=l.load('lib/c1AccountExecutionView.js'),
 {currentEventEvidenceFor}=require('./fixtures/c1-trading-workflow.cjs');
const now=new Date('2026-12-29T15:00:00.000Z'),portfolio=[{symbol:'CASH',role:'Swing',shares:35000,avgCost:1}];
const signature=l.load('lib/portfolioGovernor.js').portfolioCompositionSignature(portfolio);
const account=service.adoptC1Account({portfolio,capitalRecord:{version:2,highWater:35000,portfolioSignature:signature,reconciliationRequired:false},book:f.book,now:new Date(f.observedAt)});
account.brokerageCash={balance:35000,observedAt:'2026-12-29T14:30:00.000Z',source:'manual-broker-balance'};
const old=clone(account),selected=engine.selectC1WeeklyAccountPolicy({account,book:f.book,now});
function opening(){const nativeQuotes=f.book.weeklySourceCertificates[0].supplement.nativeQuotes.map(row=>({...row,date:'2026-12-29',asOf:'2026-12-29',sourceEndpoint:'batch-quote',sourceObservedAt:now.toISOString()}));
 return {date:'2026-12-29',universeSymbols:clone(f.input.session.universeSymbols),corporateActions:[],nativeQuotes,
  prices:f.input.session.prices.map(p=>{const q=nativeQuotes.find(row=>row.symbol===p.symbol);return {...p,date:'2026-12-29',open:q?.open??p.close,observedPrice:q?.open??p.close,observedAt:now.toISOString()};}),
  receipt:{observedAt:now.toISOString(),membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true},currentEventEvidence:currentEventEvidenceFor(f.members.map(m=>m.symbol),now)};
}
(async()=>{
 const context=engine.createC1WeeklyContext({account:selected,book:f.book,now});
 await engine.runC1WeeklyContext(context,async()=>{
  const view=await execution.prepareC1AccountExecution({account:selected,book:f.book,now,collectOpening:async()=>opening()});
  assert.equal(view.manualRecommendations.status,'ready',JSON.stringify({error:view.openingError,manual:view.manualRecommendations}));
  assert(view.manualRecommendations.orders.some(row=>row.side==='buy'),JSON.stringify({message:'Real R6 path offers a checked initial weekly Buy',F:context.nativeHooks.researchFullWeeklyEvidence().FSeals.map(s=>({status:s.review.status,targets:s.review.targetSymbols,unknown:s.review.unknownEvidence})),openingError:view.openingError,blocked:view.openingPlan?.blockedOrders?.slice(0,8),entries:view.openingPlan?.entryReviews?.slice(0,12),purchaseBlocks:Object.fromEntries((context.nativeHooks.researchFullWeeklyEvidence().FSeals[0]?.review.targetSymbols||[]).map(s=>[s,view.openingPlan?.accountPolicy?.purchaseBlocks?.[s]])),capacity:view.openingPlan?.additionalSwingCapacity?.reviews?.filter(r=>context.nativeHooks.researchFullWeeklyEvidence().FSeals[0]?.review.targetSymbols.includes(r.symbol))}));
  const state=context.finish(view.account);assert.equal(state.weeklyState.FSeals.length,1);assert.equal(state.weeklyState.DSeals.length,1);
  assert.equal(state.weeklyState.FSeals[0].heldSymbols.length,0);
  const order=view.manualRecommendations.orders.find(row=>row.side==='buy');
  const ticket={id:'invented-r6-actual-buy',side:'buy',symbol:order.symbol,shares:1,price:order.estimatedPrice,fee:.01,executedAt:'2026-12-29T14:59:00.000Z'};
  const recorded=await execution.prepareC1AccountExecution({account:state,book:f.book,now,collectOpening:async()=>opening(),recordTicket:ticket,expectedRevision:state.revision});
  assert.equal(recorded.account.intradayActivity.fills.reduce((sum,row)=>sum+row.shares,0),1);
  const saved=context.finish(recorded.account),fresh=engine.createC1WeeklyContext({account:saved,book:f.book,now});
  await engine.runC1WeeklyContext(fresh,async()=>{const reload=await execution.prepareC1AccountExecution({account:saved,book:f.book,now,collectOpening:async()=>opening()});
   assert.equal(reload.decision.positions.find(row=>row.symbol===ticket.symbol).shares,1);
   assert.equal(fresh.finish(reload.account).weeklyState.DSeals[0].fingerprint,saved.weeklyState.DSeals[0].fingerprint);});
 });
 assert.equal(JSON.stringify(account),JSON.stringify(old),'Original financial/account adoption is unchanged');
 // Actual live completed-F held capture, not D-owned retention. The chosen
 // invented gap also reproduces the original native/model double-floor edge.
 const mark=f.input.session.prices.find(row=>row.symbol==='T496').close;
 function heldAccount(profitable=false){const holdings=[{symbol:'T496',role:'Swing',shares:64,avgCost:profitable?mark/2:mark,openedAt:f.date},{symbol:'CASH',role:'Swing',shares:35000-64*mark,avgCost:1}],sig=l.load('lib/portfolioGovernor.js').portfolioCompositionSignature(holdings);
  return {...service.adoptC1Account({portfolio:holdings,capitalRecord:{version:2,highWater:35000,portfolioSignature:sig,reconciliationRequired:false},book:f.book,now:new Date(f.observedAt)}),brokerageCash:{balance:Math.floor((35000-64*mark)*100)/100,observedAt:'2026-12-29T14:30:00.000Z',source:'manual-broker-balance'}};}
 function heldOpening(price){const result=opening();for(const row of [...result.nativeQuotes,...result.prices])if(row.symbol==='T496')Object.assign(row,{open:price,high:price*1.001,low:price*.999,close:price,observedPrice:price});return result;}
 const held=engine.selectC1WeeklyAccountPolicy({account:heldAccount(),book:f.book,now}),heldContext=engine.createC1WeeklyContext({account:held,book:f.book,now});
 await engine.runC1WeeklyContext(heldContext,async()=>{
  const first=await execution.prepareC1AccountExecution({account:held,book:f.book,now,collectOpening:async()=>heldOpening(238)}),initial=heldContext.finish(first.account),seal=initial.weeklyState.FSeals[0];
  assert.deepEqual(clone(seal.review.targetSymbols),['T496','T499','T498'],'Genuine F-close held rank4 has priority over fresh top3');
  assert.equal(first.manualRecommendations.status,'ready',first.openingError);const sale=first.manualRecommendations.orders.find(row=>row.sleeve==='cooldown15'&&row.fullWeeklySale);assert(sale);assert.equal(sale.fullWeeklySale.nativeRequestedAtReference,2,'Invented exact quantized2-share edge');
  assert.equal(first.manualRecommendations.orders.filter(row=>row.side==='buy').length,0,'Unconfirmed R1 exits cannot pre-authorize R2 buys');
  const total=first.manualRecommendations.orders.filter(row=>row.fullWeeklySale).reduce((n,row)=>n+row.shares,0);
  const partial={id:'r6-partial-trim',side:'sell',symbol:'T496',shares:1,price:238,fee:.01,executedAt:'2026-12-29T14:59:00.000Z',saleSelection:{kind:'planned',orderIds:first.manualRecommendations.orders.filter(row=>row.symbol==='T496'&&row.side==='sell'&&!row.condition).map(row=>row.id)}};
  const one=await execution.prepareC1AccountExecution({account:initial,book:f.book,now,collectOpening:async()=>heldOpening(238),recordTicket:partial,expectedRevision:0});
  const afterOne=heldContext.finish(one.account),refresh=engine.createC1WeeklyContext({account:afterOne,book:f.book,now});
  await engine.runC1WeeklyContext(refresh,async()=>{
   const current=await execution.prepareC1AccountExecution({account:afterOne,book:f.book,now,collectOpening:async()=>heldOpening(238)});
   const remaining=current.manualRecommendations.orders.find(row=>row.sleeve==='cooldown15'&&row.fullWeeklySale);assert.equal(remaining.shares,1,'One privately confirmed share consumes only one of original2');
   const rest={...partial,id:'r6-remaining-trim',shares:total-1,fee:.02,executedAt:'2026-12-29T15:00:00.000Z',saleSelection:{kind:'planned',orderIds:current.manualRecommendations.orders.filter(row=>row.symbol==='T496'&&row.side==='sell'&&!row.condition).map(row=>row.id)}};
   const done=await execution.prepareC1AccountExecution({account:afterOne,book:f.book,now,collectOpening:async()=>heldOpening(238),recordTicket:rest,expectedRevision:afterOne.revision});
   const saved=refresh.finish(done.account),reloadContext=engine.createC1WeeklyContext({account:saved,book:f.book,now});
   await engine.runC1WeeklyContext(reloadContext,async()=>{const reloaded=await execution.prepareC1AccountExecution({account:saved,book:f.book,now,collectOpening:async()=>heldOpening(238)});
    assert(!reloaded.manualRecommendations.orders.some(row=>row.fullWeeklySale),'Fully consumed original intent is absent from R2 plan and fills');
    assert.equal(reloadContext.finish(reloaded.account).weeklyState.DSeals[0].fingerprint,initial.weeklyState.DSeals[0].fingerprint);});
  });
 });
 const protectedAccount=engine.selectC1WeeklyAccountPolicy({account:heldAccount(),book:f.book,now}),protectedContext=engine.createC1WeeklyContext({account:protectedAccount,book:f.book,now});
 await engine.runC1WeeklyContext(protectedContext,async()=>{const v=await execution.prepareC1AccountExecution({account:protectedAccount,book:f.book,now,collectOpening:async()=>heldOpening(mark*.8)}),state=protectedContext.finish(v.account);
  assert(state.weeklyState.FSeals[0].review.targetSymbols.includes('T496'));
  assert(v.manualRecommendations.orders.some(row=>row.symbol==='T496'&&row.side==='sell'&&!row.condition),'Daily standing protection supersedes retained weekly membership');
  assert(!v.manualRecommendations.orders.some(row=>row.symbol==='T496'&&row.side==='buy'));
  assert(state.weeklyState.DSeals[0].sleeves.some(row=>row.mandatoryDraftSaleFeeReference>0),'Unfilled mandatory reference includes exact sale fee without changing actual cash');
 });
 // Actual authenticated route and storage adapters, not hand-shaped reports.
 const routeFile=path.resolve('pages/api/c1-account.js'),imports={},never=()=>{throw Error('No invented fixture network access');};
 const code=fs.readFileSync(routeFile,'utf8').replace(/import\s*{([^}]+)}\s*from\s*['"]([^'"]+)['"];?/g,(_,names,request)=>{
  const values=request==='@vercel/blob'?{get:never,put:never}:request.endsWith('c1DatedBookStore')?{readStoredC1DatedBook:never}:request.endsWith('c1OwnerAccess')?require('./c1-owner-access-extraction.cjs').ownerAccessFixture():l.load(request,routeFile);
  for(const name of names.split(',').map(row=>row.trim())){assert(name in values,name);imports[name]=values[name];}return '';
 }).replace(/export const /g,'const ').replace(/export function /g,'function ').replace('export default createC1AccountHandler();','globalThis.factory=createC1AccountHandler;');
 const box={...imports,Date,Response,process:{env:{}},console:{info(){},warn(){},error(){}}};vm.createContext(box);vm.runInContext(code,box,{filename:routeFile});
 let stored=clone(account),etag='"before-weekly"',writes=0;
 const store={read:async()=>({record:clone(stored),etag}),write:async(_path,value,expected)=>{assert.equal(expected,etag,'A stale client/producer cannot overwrite the new storage envelope');stored=clone(value);etag='"weekly-'+(++writes)+'"';}};
 let failBookRead=false,readBookCalls=0;
 const handler=box.factory({environment:'preview',commit:'a'.repeat(40),clock:()=>now,readBook:async()=>{readBookCalls++;if(failBookRead)throw Error('synthetic index provider outage');return {record:clone(f.book)};},readPortfolio:async()=>({portfolio,etag:'"cash-portfolio"'}),collectOpening:async()=>opening(),collectHoldings:never,collectRanks:never,store});
 async function request(body){const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}};
  await handler({method:body?'POST':'GET',headers:{authorization:'Bearer '+'invented_r6_existing_account_key_'.repeat(2)},body},response);assert.equal(response.statusCode,200,JSON.stringify(response.body));return response.body;}
 const first=await request();assert.equal(first.weeklyPolicy.contract,'c1-r6-feasible-weekly-retain-six-v1');assert.equal(stored.contract,'c1-private-account-r6-reader-v1');
 assert.equal(first.decision.stockScreen.candidates.length,500,'Full-universe monitoring is preserved');
 const beforeManual=await request({operation:'prepare-execution'});assert(beforeManual.manualRecommendations.orders.some(row=>row.side==='buy'));
 const screen=l.load('lib/c1ScreenEvidence.js'),rows=beforeManual.decision.stockScreen.candidates.map(row=>({symbol:row.symbol,price:100,expertDecision:{metrics:{quoteFreshnessPass:true}}}));
 const rating=screen.resolveC1ScreenEvidence({decision:beforeManual.decision,rows,current:true,reviewCurrent:true,now});assert(rating.buySymbols.length>0,'Actual server weekly DTO is consumed without reapplying old unavailable six-close entry');
 const order=beforeManual.manualRecommendations.orders.find(row=>row.side==='buy'),ticket={id:'actual-r6-http-buy',side:'buy',symbol:order.symbol,shares:1,price:order.estimatedPrice,fee:.01,executedAt:'2026-12-29T14:59:00.000Z'};
 const recorded=await request({operation:'record-intraday',expectedRevision:0,ticket});assert(recorded.intradaySession.tickets.some(row=>row.id===ticket.id));
 const reread=await request();assert.equal(reread.decision.positions.find(row=>row.symbol===ticket.symbol).shares,1);
 assert.equal(JSON.stringify(stored.account.adoption),JSON.stringify(account.adoption));assert.equal(JSON.stringify(stored.account.records),JSON.stringify(account.records));
 const boundary=l.load('lib/c1WeeklyAccountBoundary.js');assert.equal(boundary.decodeC1WeeklyAccount(stored).contract,'c1-private-account-v1');
 // Exercise the actual account API QQQ path with an isolated saved temporary
 // lot. The test records a simulated manual sale only and never uses a broker.
 const qqqModule=l.load('lib/r6TemporaryQqq.js'),qqqSource=f.book.model.sessions.find(row=>row.date==='2026-12-28'),qqqBar=qqqSource?.prices.find(row=>row.symbol==='QQQ');
 assert(qqqBar?.adjusted===true&&qqqBar.close>0,'Synthetic R6 source provides an accepted adjusted QQQ prior close');
 const beforeQqq=boundary.decodeC1WeeklyAccount(stored),qqqSeed=clone(beforeQqq),entryFill={id:'synthetic-temporary-qqq-entry',planId:'synthetic-entry-plan',episodeId:'synthetic-temporary-qqq-entry',symbol:'QQQ',side:'buy',shares:2,price:qqqBar.close,referencePrice:qqqBar.close,fee:.05,executedAt:'2026-12-28T15:00:00.000Z',sessionDate:'2026-12-28',recordedAt:'2026-12-28T15:00:00.000Z',attribution:[{sleeve:'base',shares:.5},{sleeve:'cooldown15',shares:1},{sleeve:'sector40',shares:.5}]};
 qqqSeed.revision++;qqqSeed.r6TemporaryQqq={contract:qqqModule.R6_TEMPORARY_QQQ_CONTRACT,version:1,revision:1,fills:[entryFill],episodes:[],rotationSuspendedUntilReviewDate:null};
 assert.equal(qqqModule.r6TemporaryQqqPosition(qqqSeed.r6TemporaryQqq).shares,2);stored=boundary.encodeC1WeeklyAccount(qqqSeed);etag='"qqq-seeded"';
 const qqqContext=engine.createC1WeeklyContext({account:qqqSeed,book:f.book,now});
 await engine.runC1WeeklyContext(qqqContext,async()=>{
  const pendingExit=await request({operation:'prepare-execution'});assert.equal(pendingExit.r6TemporaryQqqReview?.action,'overdue-exit');
  const saleTicket={id:'synthetic-temporary-qqq-sale',planId:pendingExit.r6TemporaryQqqReview.planId,symbol:'QQQ',side:'sell',shares:2,price:qqqBar.close+1,fee:.05,executedAt:'2026-12-29T15:00:00.000Z',exitTrigger:'pre-review-close',nextReviewOpeningDate:'2027-01-04'};
  const beforeStockRecords=JSON.stringify(qqqSeed.records),beforeAdoption=JSON.stringify(qqqSeed.adoption),beforeWrites=writes;
  const readsBeforeSale=readBookCalls;failBookRead=true;
  const closed=await request({operation:'record-temporary-qqq-fill',expectedRevision:pendingExit.decision.revision,ticket:saleTicket});
  assert.equal(closed.savedTemporaryQqqFill.id,saleTicket.id);assert.equal(closed.temporaryQqqPosition.open,false);
  assert.equal(JSON.stringify(boundary.decodeC1WeeklyAccount(stored).records),beforeStockRecords,'QQQ save leaves R6 stock transaction records untouched');
  assert.equal(JSON.stringify(boundary.decodeC1WeeklyAccount(stored).adoption),beforeAdoption,'QQQ save leaves adoption, actual holdings, and account facts untouched');
  const writesAfterSale=writes;assert.equal(writesAfterSale,beforeWrites+1,'One actual QQQ fill writes once');
  assert.equal(readBookCalls,readsBeforeSale,'Owner-confirmed QQQ sale recording bypasses failed index-data preparation');
  const duplicate=await request({operation:'record-temporary-qqq-fill',expectedRevision:0,ticket:saleTicket});assert.equal(duplicate.temporaryQqqPosition.open,false);assert.equal(writes,writesAfterSale,'Lost-response exact duplicate is read back without a second write');
  const readback=await request({operation:'read-temporary-qqq-fill',fillId:saleTicket.id});assert.equal(readback.savedTemporaryQqqFill.id,saleTicket.id);assert.equal(readBookCalls,readsBeforeSale,'Exact receipt readback is independent of failed index data');
  let conflictResponse={headers:{},setHeader(){},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}};
  await handler({method:'POST',headers:{authorization:'Bearer '+'invented_r6_existing_account_key_'.repeat(2)},body:{operation:'record-temporary-qqq-fill',expectedRevision:0,ticket:{...saleTicket,price:saleTicket.price+1}}},conflictResponse);
  assert.equal(conflictResponse.statusCode,422,'Conflicting duplicate fill facts are rejected');assert.equal(writes,writesAfterSale);failBookRead=false;
 });
 const oldSource=fs.readFileSync('tools/fixtures/c1-account-service-41a8.js','utf8'),oldStart=oldSource.indexOf('export function evaluateC1Account('),oldEnd=oldSource.indexOf(' book=c1AccountReviewBook(',oldStart),oldEvaluate=new Function(oldSource.slice(oldStart,oldEnd).replace('export ','')+'}\nreturn evaluateC1Account;')();assert.throws(()=>oldEvaluate({account:stored,book:f.book,now}),/Stored C1 account/);
 await assert.rejects(store.write('ignored',account,'"before-weekly"'),/stale client/);
 for(const change of [a=>a.weeklyPolicy.referenceCost.slippageBpsPerSide=12,a=>a.weeklyPolicy.phaseAnchor='2022-12-29',a=>a.weeklyPolicy.effectiveOpeningDate='2026-11-27']){
  const wrong=clone(selected);change(wrong);assert.throws(()=>engine.createC1WeeklyContext({account:wrong,book:f.book,now}),/prospective|activation|weekly|opening/i);}
 console.log('PASS: actual account service→R6 F/D→manual Buy→new-request reload with frozen opening and original financial history.');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
