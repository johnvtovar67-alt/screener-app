const assert=require('node:assert/strict');
const {createFirstSourceFixture}=require('./fixtures/c1-r6-first-source.cjs');
const clone=value=>JSON.parse(JSON.stringify(value));

async function fixture(){
 const source=createFirstSourceFixture();
 source.selection.book=source.original.book;
 const api=source.createApi(), service=source.loader.load('lib/c1AccountService.js');
 const portfolio=[['T496',58],['T20',58],['T35',24],['T85',5]].map(([symbol,shares])=>({
  symbol,shares,role:'Swing',openedAt:source.original.date,
  avgCost:source.original.input.session.prices.find(row=>row.symbol===symbol).close
 }));
 portfolio.push({symbol:'CASH',role:'Swing',shares:15000,avgCost:1});
 const signature=source.loader.load('lib/portfolioGovernor.js').portfolioCompositionSignature(portfolio);
 api.fixture.setStored(service.adoptC1Account({portfolio,capitalRecord:{version:2,highWater:portfolio.reduce((sum,p)=>sum+p.shares*p.avgCost,0),
  portfolioSignature:signature,reconciliationRequired:false},book:source.original.book,now:new Date(source.original.observedAt)}));
 const open=await api.request('POST',{operation:'prepare-execution'});
 assert.equal(open.status,200);assert.equal(open.body.weeklyPolicy.status,'ACTIVE');
 function ticket(plan,symbol,shares,id){
  const orders=plan.orders.filter(o=>o.symbol===symbol&&o.side==='sell'&&!o.condition);
  assert(orders.length&&orders.every(o=>o.fullWeeklySale),JSON.stringify(plan.orders.filter(o=>o.side==='sell'&&!o.condition).map(o=>[o.symbol,o.shares,o.reason])));
  return {id,symbol,side:'sell',shares,price:orders[0].estimatedPrice,fee:.18,
   executedAt:api.fixture.now.toISOString(),saleSelection:{kind:'planned',orderIds:orders.map(o=>o.id)}};
 }
 const initial=ticket(open.body.openingPlan,'T20',13,'already-recorded');
 const recorded=await api.request('POST',{operation:'record-intraday',preferSaleReceipt:true,
  expectedRevision:api.fixture.account.revision,ticket:initial});
 assert.equal(recorded.status,200,recorded.body.error);
 const projected=source.loader.load('lib/c1AccountPortfolio.js').mergeC1AccountPortfolio(portfolio,recorded.body.decision);
 api.fixture.portfolio.splice(0,api.fixture.portfolio.length,...clone(projected));
 return {source,api,ticket};
}

async function main(){
 const {source,api,ticket}=await fixture(), prior=clone(api.fixture.rawStored);
 const record=(client,body)=>client.request('POST',{operation:'record-intraday',preferSaleReceipt:true,...body});
 const revision=api.fixture.account.revision,second=ticket(api.fixture.account.intradayActivity.plan,'T35',24,'second-sale');
 const ordinary=source.createApi();ordinary.fixture.setStored(prior);ordinary.fixture.now=api.fixture.now;
 const baseline=await record(ordinary,{expectedRevision:revision,ticket:second,preferSaleReceipt:false});
 assert.equal(baseline.status,200,baseline.body.error);
 let openingCalls=0;
 api.fixture.opening=()=>{openingCalls++;throw Error('Opening deliberately unavailable');};
 const before=clone(api.fixture.account),writes=api.fixture.writes;
 const saved=await record(api,{expectedRevision:revision,ticket:second});
 assert.equal(saved.status,200,saved.body.error);assert(saved.body.recordedFromSavedWeeklyPlan);
 assert.equal(api.fixture.writes,writes+1);assert.deepEqual(clone(saved.body.savedTradeTicket),second);
 assert.equal(saved.body.openingPlan,null);assert.equal(saved.body.manualRecommendations.orders.length,0);
 assert.equal(openingCalls,0);
 const a=api.fixture.account,b=ordinary.fixture.account;
 assert.deepEqual(clone(a.intradayActivity.fills),clone(b.intradayActivity.fills));
 assert.deepEqual(clone(a.intradayActivity.tickets),clone(b.intradayActivity.tickets));
 for(const key of ['weeklyState','adoption','records','sourceHashes','brokerageCash','cashAccountingCorrections'])
  assert.equal(JSON.stringify(a[key]),JSON.stringify(before[key]),key);
 assert.deepEqual(clone(saved.body.decision.positions.map(p=>[p.symbol,p.shares])),clone(baseline.body.decision.positions.map(p=>[p.symbol,p.shares])));
 for(const field of ['actualCash','strategyCash','brokerageCash'])assert.equal(saved.body.decision[field],baseline.body.decision[field]);
 const retry=await record(api,{expectedRevision:revision,ticket:second});
 assert.equal(retry.status,200,retry.body.error);assert.equal(api.fixture.writes,writes+1);
 assert.equal((await record(api,{expectedRevision:revision+1,ticket:{...second,id:'new-form'}})).status,422);
 assert.notEqual((await record(api,{expectedRevision:revision+1,ticket:{...second,fee:3}})).status,200);
 const third=ticket(api.fixture.account.intradayActivity.plan,'T85',5,'third-sale');
 assert.equal((await record(api,{expectedRevision:revision,ticket:third})).status,409);
 assert.notEqual((await record(api,{expectedRevision:revision+1,ticket:{...third,shares:6}})).status,200);
 assert.notEqual((await record(api,{expectedRevision:revision+1,ticket:{...third,executedAt:'2026-12-01T14:30:00.000Z'}})).status,200);
 assert.equal(api.fixture.writes,writes+1);
 const race=source.createApi();race.fixture.setStored(clone(api.fixture.rawStored));race.fixture.now=api.fixture.now;
 race.fixture.beforeNextWrite=async()=>{const winner=await record(race,{expectedRevision:revision+1,ticket:third});assert.equal(winner.status,200,winner.body.error);};
 const loser=await record(race,{expectedRevision:revision+1,ticket:third});
 assert.notEqual(loser.status,200);assert.equal(race.fixture.account.intradayActivity.tickets.filter(t=>t.id===third.id).length,1);
 const last=await record(api,{expectedRevision:revision+1,ticket:third});assert.equal(last.status,200,last.body.error);
 assert(last.body.recordedFromSavedWeeklyPlan);assert.equal(openingCalls,0);
 const reread=await api.request('GET');assert.equal(reread.status,200);
 assert.deepEqual(clone(reread.body.intradaySession.tickets.map(t=>[t.symbol,t.shares])),[['T20',13],['T35',24],['T85',5]]);
 assert.equal(reread.body.decision.positions.find(p=>p.symbol==='T20').shares,45);
 assert(!reread.body.decision.positions.some(p=>p.symbol==='T35'||p.symbol==='T85'));
 assert.equal(api.fixture.writes,writes+2);
 console.log('PASS: three genuine synthetic R6 sales, identical allocations and cash, readback, stale/changed/oversized/early submissions, interrupted-response retries and concurrent writes.');
}
module.exports={fixture};
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
