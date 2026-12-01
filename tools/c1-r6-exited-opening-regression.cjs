const assert=require('node:assert/strict');
const {fixture}=require('./c1-saved-weekly-sale-regression.cjs');

async function main(){
 const {api,ticket}=await fixture(),account=()=>api.fixture.account;
 api.fixture.setCash(20000);
 const source=api.fixture.opening.bind(api.fixture);
 const review=async()=>{
  const response=await api.request('POST',{operation:'prepare-execution'});
  assert.equal(response.status,200,response.body.error);
  return response.body;
 };
 function revise(symbols){
  api.fixture.opening=()=>{
   const opening=source();
   for(const symbol of symbols){
    const row=opening.nativeQuotes.find(q=>q.symbol===symbol);
    const revised=row.open+.15;
    row.open=revised;row.high=Math.max(row.high,revised);
    opening.prices.find(q=>q.symbol===symbol).open=revised;
   }
   return opening;
  };
 }
 const buyOrders=view=>view.manualRecommendations.orders.filter(o=>o.side==='buy'&&!o.condition);
 const history=()=>JSON.stringify([account().weeklyState,account().records,account().intradayActivity,account().brokerageCash]);
 const frozen=JSON.stringify(account().weeklyState);
 // T20 already has a partial fill. Its outstanding shares still protect that open.
 revise(['T20']);
 const partial=await review();assert.match(partial.openingError,/T20/);assert.equal(buyOrders(partial).length,0);
 revise([]);
 const activity=account().intradayActivity;
 for(const symbol of ['T35','T85','T496','T20']){
  const remaining=activity.plan.orders.filter(o=>o.symbol===symbol&&o.fullWeeklySale&&!o.condition).map(order=>({
   id:order.id,shares:order.shares-activity.fills.filter(f=>f.orderId===order.id).reduce((n,f)=>n+f.shares,0)
  })).filter(o=>o.shares>0);
  if(!remaining.length)continue;
  const sale=ticket(activity.plan,symbol,remaining.reduce((n,o)=>n+o.shares,0),'filled-'+symbol);
  sale.saleSelection.orderIds=remaining.map(o=>o.id);
  const saved=await api.request('POST',{operation:'record-intraday',preferSaleReceipt:true,ticket:sale,expectedRevision:account().revision});
  assert.equal(saved.status,200,saved.body.error);
 }
 const reviewTime=api.fixture.now;
 const control=await review(),snapshot=history(),exits=['T35','T85','T20'];
 assert.equal(control.openingError,null);assert(buyOrders(control).length>0);
 assert(exits.every(s=>!control.decision.positions.some(p=>p.symbol===s)));
 revise(exits);
 api.fixture.now=reviewTime;
 const corrected=await review();assert.equal(corrected.openingError,null);
 assert.equal(JSON.stringify(buyOrders(corrected)),JSON.stringify(buyOrders(control)),'Exact R2 order identities, shares, prices, stops and budgets');
 assert.equal(corrected.decision.actualCash,control.decision.actualCash);
 assert.equal(JSON.stringify(corrected.decision.positions),JSON.stringify(control.decision.positions));
 assert.equal(history(),snapshot);assert.equal(JSON.stringify(account().weeklyState),frozen);
 for(const symbol of account().weeklyState.FSeals.at(-1).review.targetSymbols){
  revise([...exits,symbol]);const heldOrTarget=await review();
  assert(heldOrTarget.openingError.includes(symbol));assert.equal(buyOrders(heldOrTarget).length,0);
 }
 assert.equal(history(),snapshot);
 console.log('PASS: R2 returns identical checked purchases after three exited-name open corrections. Partial holdings and weekly targets still block mismatches. Stored fills, cash and weekly seals are unchanged.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
