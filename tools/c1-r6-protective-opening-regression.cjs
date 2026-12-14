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
 const f=api.fixture;
 f.portfolio.splice(0,f.portfolio.length,...clone(portfolio));
 const closed=await api.request('GET');
 assert.equal(closed.status,200);
 assert.equal(closed.body.weeklyPolicy.status,'PENDING_OPENING');
 const original=clone(f.account);
 const plan=closed.body.intradaySession.plan;
 for(const [symbol,shares] of [['T20',58],['T35',24]]){
  const orders=plan.orders.filter(o=>o.symbol===symbol&&o.condition==='stop-triggered');
  assert(orders.length);
  const ticket={id:'synthetic-stop-'+symbol,side:'sell',symbol,shares,price:orders[0].estimatedPrice,fee:.01,
   executedAt:f.now.toISOString(),saleSelection:{kind:'stop',orderIds:orders.map(o=>o.id)}};
  const saved=await api.request('POST',{operation:'record-intraday',expectedRevision:f.account.revision,ticket,preferTradeReceipt:true});
  assert.equal(saved.status,200,saved.body.error);
 }
 const before=clone(f.account);
 assert.equal(before.intradayActivity.tickets.length,2);
 assert.equal(before.weeklyState.DSeals.length,0);
 for(let i=0;i<2;i++){
  const opened=await api.request('POST',{operation:'prepare-execution'});
  assert.equal(opened.status,200,opened.body.error);
  assert(!opened.body.openingError,opened.body.openingError);
  assert.equal(opened.body.weeklyPolicy.status,'ACTIVE');
  assert(opened.body.openingPlan.providerVerified);
  assert(!opened.body.openingPlan.orders.some(o=>['T20','T35'].includes(o.symbol)));
  assert.equal(f.account.weeklyState.DSeals.length,1);
  assert.deepEqual(clone(f.account.intradayActivity.fills),before.intradayActivity.fills);
  assert.deepEqual(clone(f.account.intradayActivity.tickets),before.intradayActivity.tickets);
  assert.deepEqual(clone(f.account.records),before.records);
 }
 const control=source.createApi();
 control.fixture.setStored(original);
 const ordinary=await control.request('POST',{operation:'prepare-execution'});
 assert.equal(ordinary.status,200);
 assert(!ordinary.body.openingError,ordinary.body.openingError);
 assert.deepEqual(clone(f.account.weeklyState.DSeals),clone(control.fixture.account.weeklyState.DSeals));
 console.log('PASS: two protective sales before R6 opening retain original risk references, actual fills and remaining orders on reload.');
}
fixture().catch(e=>{console.error(e);process.exitCode=1});
