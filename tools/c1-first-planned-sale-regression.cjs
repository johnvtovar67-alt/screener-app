// Real account handler, invented 500-symbol inputs, isolated in-memory store.
// No credentials, broker connection, production requests or strategy rerun.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createOperationalModuleLoader}=require('./fixtures/c1-operational-modules.cjs');
const {createR6RefreshWorkload}=require('./fixtures/c1-r6-refresh-workload.cjs');
const clone=value=>JSON.parse(JSON.stringify(value));

async function main(){
 const {fixture,key}=createR6RefreshWorkload(),{loader,book}=fixture;
 const service=loader.load('lib/c1AccountService.js'),boundary=loader.load('lib/c1WeeklyAccountBoundary.js');
 const first=book.model.sessions[0],last=book.model.sessions.at(-1);
 const portfolio=[['T496',58],['T20',58],['T35',24]].map(([symbol,shares])=>({
  symbol,shares,role:'Swing',openedAt:first.date,avgCost:first.prices.find(row=>row.symbol===symbol).close
 }));
 portfolio.push({symbol:'CASH',role:'Swing',shares:15000,avgCost:1});
 const capitalRecord={version:2,highWater:portfolio.reduce((sum,p)=>sum+p.shares*p.avgCost,0),
  portfolioSignature:loader.load('lib/portfolioGovernor.js').portfolioCompositionSignature(portfolio),reconciliationRequired:false};
 const original=service.adoptC1Account({portfolio,capitalRecord,book:{...book,model:{...book.model,sessions:[first]}},now:new Date(first.decisionAt)});
 original.records=book.model.sessions.slice(1,-4).map(s=>({date:s.date,complete:true,fills:[]}));
 original.sourceHashes=book.captures.slice(0,-4).map(c=>({date:c.sessionDate,hash:c.hash}));
 original.brokerageCash=clone(fixture.account.brokerageCash);
 const blocked=()=>{throw Error('Unexpected external dependency');},file=path.resolve('pages/api/c1-account.js');
 const overrides={'@vercel/blob':{get:blocked,put:blocked},'../../lib/c1DatedBookStore':{readStoredC1DatedBook:blocked},
  '../../lib/c1OwnerAccess':require('./c1-owner-access-extraction.cjs').ownerAccessFixture()};
 for(const [,dependency] of fs.readFileSync(file,'utf8').matchAll(/\bfrom\s+['"]([^'"]+)['"]/g))
  if(!overrides[dependency])overrides[dependency]=loader.load(dependency,file);
 const create=createOperationalModuleLoader(process.cwd(),overrides).load('pages/api/c1-account.js').createC1AccountHandler;
 let stored=clone(original),writes=0,providers=0;
 const account=()=>boundary.decodeC1WeeklyAccount(stored);
 const handler=create({environment:'test',clock:()=>fixture.now,readBook:async()=>({record:book}),
  readPortfolio:async()=>({portfolio}),collectHoldings:blocked,collectRanks:blocked,
  collectOpening:async()=>{if(++providers!==1)throw Error('Market unavailable after first review');return fixture.opening();},
  store:{read:async()=>({record:clone(stored),etag:String(writes)}),write:async(_,value,etag)=>{
   assert.equal(etag,String(writes));stored=clone(value);writes++;
  }}});
 async function request(body,expected=200){
  fixture.advance();let status=200,result;
  await handler({method:body?'POST':'GET',body,query:{},headers:{authorization:'Bearer '+key,'x-c1-defer-trade-history':'1'}},
   {setHeader(){},status(value){status=value;return this;},json(data){result=data;}});
  assert.equal(status,expected,result?.error);return result;
 }
 const closed=await request(),open=await request({operation:'prepare-execution'});
 assert.equal(closed.decision.stockScreen.candidates.length,500);
 assert.equal(open.weeklyPolicy.status,'ACTIVE');
 assert.deepEqual(Array.from(open.deferredTradeDates),book.model.sessions.slice(-4).map(row=>row.date));
 assert(loader.load('lib/c1PriorActivity.js').c1PriorActivityRequired(open,fixture.now),'Weekly readiness still requires the outstanding history');
 assert.equal(account().records.length,48);assert(!account().intradayActivity);
 assert.equal(account().revision,original.revision);assert.equal(account().issuedC1WeeklySale.plan.sourceSessionDate,last.date);
 const before=writes,revision=account().revision;
 const make=symbol=>{
  const orders=open.intradaySession.plan.orders.filter(o=>o.symbol===symbol&&o.side==='sell'&&!o.condition);
  assert(orders.length>1&&orders.every(o=>o.fullWeeklySale));
  return {operation:'record-intraday',preferSaleReceipt:true,preferTradeReceipt:true,expectedRevision:account().revision,
   ticket:{id:'synthetic-'+symbol,side:'sell',symbol,shares:2,price:orders[0].estimatedPrice,fee:.01,
    executedAt:fixture.now.toISOString(),saleSelection:{kind:'planned',orderIds:Array.from(orders,row=>row.id)}}};
 };
 const firstSale=make('T20'),incomplete=clone(firstSale);incomplete.ticket.saleSelection.orderIds.pop();
 await request(incomplete,409);
 await request({...firstSale,expectedRevision:revision+1},409);
 assert.equal(writes,before);assert.equal(providers,1);
 // The offered plan comes only from the private account. A browser cannot
 // replace its allocations or create repeated capacity by resending a form.
 const receipt=await request({...firstSale,plan:{orders:[],openingBooks:{}}});
 assert(receipt.recordedFromSavedWeeklyPlan);assert.equal(receipt.openingPlan,null);
 assert.deepEqual(clone(receipt.savedTradeTicket),firstSale.ticket);
 assert.equal(receipt.manualRecommendations.orders.length,0);
 assert.equal(writes,before+1);assert(!account().issuedC1WeeklySale);
 const reread=await request();
 assert.deepEqual(clone(reread.intradaySession.tickets),[firstSale.ticket]);
 assert.deepEqual(clone((await request(firstSale)).savedTradeTicket),firstSale.ticket);
 await request({...firstSale,expectedRevision:revision+1,ticket:{...firstSale.ticket,id:'reopened'}},422);
 assert.equal(writes,before+1);
 const second=make('T35'),two=await request(second);
 assert(two.recordedFromSavedWeeklyPlan);
 const result=await request();
 assert.deepEqual(clone(result.intradaySession.tickets),[firstSale.ticket,second.ticket]);
 assert.equal(result.decision.positions.find(row=>row.symbol==='T20').shares,56);
 assert.equal(result.decision.positions.find(row=>row.symbol==='T35').shares,22);
 const credit=[firstSale,second].reduce((sum,{ticket})=>sum+ticket.price*ticket.shares-ticket.fee,0);
 assert(Math.abs(result.decision.brokerageCash-closed.decision.brokerageCash-credit)<.011);
 assert.equal(account().revision,revision+2);assert.equal(writes,before+2);assert.equal(providers,1);
 assert.deepEqual(account().records.slice(0,48),clone(original.records));
 assert.equal(account().records.length,52);
 console.log('PASS: first and second planned R6 sales, deferred weekly history, exact readback, no additional quote calls, single cash postings and duplicate/stale/partial selection guards.');
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
