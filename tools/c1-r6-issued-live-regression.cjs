// Actual retained-Add recorder/reload plus the role-specific private carrier.
const assert=require('node:assert/strict'),{createR6WorkflowApi}=require('./fixtures/c1-r6-live-workflow-api.cjs');
(async()=>{
 const api=createR6WorkflowApi();api.fixture.setSourcePending(false);
 let r=await api.request('POST',{operation:'prepare-execution'});assert.equal(r.status,200);assert.equal(r.body.openingError,null);
 const original=JSON.stringify(api.fixture.account.adoption),e=api.fixture.account.issuedC1Entries.at(-1),o=r.body.manualRecommendations.orders.find(o=>o.symbol==='T496'&&o.side==='buy');assert(o);
 api.fixture.now=new Date(Date.parse(e.issuedAt)+2000);
 const ticket={id:'actual-live-retained-R6-Add',symbol:'T496',side:'buy',shares:1,price:o.estimatedPrice,fee:.01,executedAt:new Date(Date.parse(e.issuedAt)+100).toISOString(),recordingReason:'recorded-issued-buy'};
 r=await api.request('POST',{operation:'record-intraday',expectedRevision:api.fixture.account.revision,ticket});assert.equal(r.status,200,JSON.stringify(r.body));
 const d=api.fixture.account.weeklyState.DSeals[0].fingerprint;
 r=await api.request('POST',{operation:'prepare-execution'});assert.equal(r.status,200);assert.equal(r.body.openingError,null);assert(r.body.manualRecommendations.orders.some(o=>o.side==='buy'));
 assert.equal(api.fixture.account.weeklyState.DSeals[0].fingerprint,d);assert.equal(JSON.stringify(api.fixture.account.adoption),original);assert.equal(r.body.decision.positions.find(p=>p.symbol==='T496').shares,11);
 const a=api.fixture.account,l=api.fixture.loader,engine=l.load('lib/c1WeeklyEngine.js'),context=engine.createC1WeeklyContext({account:a,book:api.fixture.book,now:api.fixture.now});
 await engine.runC1WeeklyContext(context,async()=>{
  const ledger=l.load('lib/c1AccountLedger.js'),phase=l.load('lib/c1ActualFillReplay.js'),activity=a.intradayActivity;
  ledger.reconcileC1ActualAccountFills({plan:activity.plan,fills:activity.fills,observedAt:api.fixture.now.toISOString()});
  const fill=activity.fills[0],order=activity.plan.orders.find(o=>o.id===fill.orderId),scale=a.adoption.seeds[order.sleeve].actualDollarsPerModelDollar;
  assert.equal(order.targetShares,undefined,'Historical absent target remains absent; separate weekly D authority is retained');
  const normalized={...fill,reason:order.reason,shares:fill.shares/scale,fee:fill.fee/scale},fallback=((activity.plan.openingBooks[order.sleeve].positions[order.symbol]?.shares||0)+order.shares)/scale;
  phase.markC1ReconciledProjectionFill({...normalized,targetShares:fallback},activity.date);
  assert.throws(()=>phase.markC1ReconciledProjectionFill({...normalized,targetShares:fallback+1},activity.date),/Changed normalized fill/);
  assert.throws(()=>phase.markC1ReconciledAccountFill({...normalized,targetShares:fallback},activity.date),/Changed normalized fill/);
  phase.markC1ReconciledAccountFill({...normalized},activity.date);
 });
 console.log('PASS: real retained R6 Add→record→fresh request preserves frozen D/history and exact account-vs-projection target roles.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
