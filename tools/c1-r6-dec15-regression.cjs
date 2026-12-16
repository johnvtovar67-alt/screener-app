// Two separately authorized closes. All accounts, native quotes and fills are synthetic.
// No provider, storage, research replay or live execution.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const pins=require('./fixtures/c1-r6-dec15-inverse.json');
const {restoreDailyRefresh,restoreCooldownTargetOpening,restoreDec16,restorePerformance}=require('./c1-saved-weekly-sale-inverse.cjs');
const clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
const extra=require('./fixtures/c1-r6-dec16-inverse.json');
assert.deepEqual(Object.keys(extra).sort(),['lib/c1WeeklyEngine.js','lib/c1WeeklyPolicy.js']);
for(const [file,pin] of Object.entries(extra)){
 // Undo only the exact reload edits before checking the original GT10 source.
 const current=fs.readFileSync(file,'utf8');
 assert.equal(restorePerformance(file,current+' '),current+' ');
 const raw=require('./c1-r6-gt10-inverse.cjs').restore(file,restorePerformance(file,current));
 assert.equal(blob(raw),pin.afterHash);
 assert.equal(blob(restoreDec16(file,raw)),pin.beforeHash);
 assert.equal(restoreDec16(file,raw+' '),raw+' ');
}
for(const [file,pin] of Object.entries(pins)){
 const source=restoreCooldownTargetOpening(file,fs.readFileSync(file,'utf8'));
 assert.equal(blob(source),pin.afterHash);
 let original=source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(original.split(after).length,2);
  original=original.replace(after,()=>before);
 }
 assert.equal(blob(original),pin.beforeHash);
 assert.equal(restoreDailyRefresh(file,source),restoreDailyRefresh(file,original));
 assert.equal(restoreDailyRefresh(file,source+' '),source+' ');
}
const fixture=require('./c1-r6-source-certificate-regression.cjs'),{loader:l,members}=fixture;
const {currentEventEvidenceFor}=require('./fixtures/c1-trading-workflow.cjs');
const {c1R6ScheduledF,c1R6SourceIndex,c1R6Activation}=l.load('lib/c1WeeklyPolicy.js');
const {nextC1PolicySession}=l.load('lib/c1AccountStockCooldown.js');
const service=l.load('lib/c1AccountService.js'),engine=l.load('lib/c1WeeklyEngine.js'),execution=l.load('lib/c1AccountExecutionView.js');
const first=['2026-12-14','2026-12-15'],second=['2026-12-15','2026-12-16'];
async function check(F,D,index,prior){
const observedAt=F+'T21:35:00.000Z';
assert.equal(nextC1PolicySession(F),D);assert.equal(c1R6SourceIndex(F),index);
assert.equal(c1R6Activation(D).policyParameters.reviewIntervalSessions,5);
const pairs=[];
for(let d='2026-12-01';d<='2026-12-22';d=nextC1PolicySession(d)){
 assert.equal(c1R6ScheduledF(d),d===first[0]||d===second[0]||c1R6SourceIndex(d)%5===0);
 if(c1R6ScheduledF(d))pairs.push([d,nextC1PolicySession(d)]);
}
assert.deepEqual(pairs,[['2026-12-04','2026-12-07'],['2026-12-11','2026-12-14'],first,second,['2026-12-18','2026-12-21']]);
assert.equal(c1R6ScheduledF('2026-12-13'),false);
const histories=clone(fixture.histories);
for(const bars of Object.values(histories)){
 for(let date=nextC1PolicySession(fixture.date);date<=F;date=nextC1PolicySession(date)){
  const last=bars.at(-1),bar={...last,date};
  for(const k of ['open','high','low','close'])bar[k]*=1.001;
  bars.push(bar);
 }
}
const input=l.load('lib/c1LiveInput.js').compileC1LiveInput({universe:'sp500',members,histories,observedAt,fromDate:histories.SPY[0].date,includeWeeklyPublicFacts:true});
input.sourceReceipt={...fixture.input.sourceReceipt,throughDate:F,priceResponsesSha256:hash(histories)};
const nativeEvidence=Object.fromEntries(members.map(({symbol})=>{
 const b=histories[symbol].at(-1),rows=[{symbol,date:F,adjOpen:b.open,adjHigh:b.high,adjLow:b.low,adjClose:b.close,volume:b.volume}];
 return [symbol,{...fixture.nativeEvidence[symbol],sourceDate:F,requestedFrom:F,requestedThrough:F,acquiredAt:observedAt,rows,rowsSHA256:hash(rows),responseSHA256:hash(rows)}];
}));
const weeklySupplement=fixture.source.buildC1WeeklySourceSupplement({input,members,histories,dates:histories.SPY.map(row=>row.date),sourceReceipt:input.sourceReceipt,nativeEvidence});
if(prior)input.priorSessionPrices={date:prior.date,closes:Object.fromEntries(prior.input.session.prices.map(r=>[r.symbol,r.close]))};
const book=l.load('lib/c1DatedBook.js').acceptC1DatedInput(prior?.book||null,{...input,weeklySupplement},new Date(F+'T21:40:00Z'));
const now=new Date(D+'T15:05:00.000Z'),balance=35000,portfolio=[{symbol:'CASH',role:'Swing',shares:balance,avgCost:1}];
const portfolioSignature=l.load('lib/portfolioGovernor.js').portfolioCompositionSignature(portfolio);
const adopted=service.adoptC1Account({portfolio,capitalRecord:{version:2,highWater:balance,portfolioSignature,reconciliationRequired:false},book,now:new Date(observedAt)});
adopted.brokerageCash={balance,observedAt:D+'T14:30:00.000Z',source:'manual-broker-balance'};
const reviewId=hash(['sample-journal',1]);
const review={contract:'c1-broker-statement-review-v1',reviewId,revision:adopted.revision,bindings:{accountHash:hash(adopted)},
 financialValid:true,matchedTrades:[],pnlCashEvents:[],externalCapitalFlows:[],window:{through:F},
 currentBrokerAvailability:{brokerageCash:balance,brokerageCashCurrent:true},originalLedgerCash:balance,afterKnownEventsCash:balance,
 remainingRoundedBalanceAdjustment:{allowed:true,limit:5,amount:0}};
const account=l.load('lib/c1BrokerCashJournal.js').appendC1BrokerCashJournal({account:adopted,review,reviewId,confirmed:true,expectedRevision:adopted.revision,now});
const selected=engine.selectC1WeeklyAccountPolicy({account,book,now}),original=JSON.stringify(selected);
function opening(at=now){
 const nativeQuotes=weeklySupplement.nativeQuotes.map(row=>({...row,date:D,asOf:D,sourceEndpoint:'batch-quote',sourceObservedAt:at.toISOString()}));
 const prices=input.session.prices.map(p=>{const q=nativeQuotes.find(row=>row.symbol===p.symbol);return {...p,date:D,open:q?.open??p.close,observedPrice:q?.open??p.close,observedAt:at.toISOString()};});
 return {date:D,universeSymbols:clone(input.session.universeSymbols),corporateActions:[],nativeQuotes,prices,
  receipt:{provider:'FMP',observedAt:at.toISOString(),membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true},currentEventEvidence:currentEventEvidenceFor(members.map(m=>m.symbol),at)};
}
async function project(account,when=now,source=book,quote=q=>q){
 const context=engine.createC1WeeklyContext({account,book:source,now:when,clock:()=>when});
 return engine.runC1WeeklyContext(context,async()=>{
  const view=await execution.prepareC1AccountExecution({account,book:source,now:when,collectOpening:async()=>quote(opening(when))});
  const result=context.finish(view.account);
  return {view,state:result.weeklyState,result,buys:view.manualRecommendations.orders.filter(o=>o.side==='buy'&&!o.condition)};
 });
}
 const unresolved=clone(selected);unresolved.brokerageCash.balance-=51;
 const pending=await project(unresolved);
 assert.equal(pending.buys.length,0);assert.equal(pending.state.FSeals.length,0);assert.equal(pending.state.DSeals.length,0);
 const missing=await project(selected,now,{...book,weeklySourceCertificates:[]});
 assert.equal(missing.buys.length,0);assert.equal(missing.state.FSeals.length,0);
 const late=await project(selected,new Date(D+'T21:05:00Z'));
 assert.equal(late.buys.length,0);assert.equal(late.state.FSeals.length,0);
 const checked=await project(selected);
 assert.equal(checked.view.openingError,null);
 assert(checked.buys.length>0,'Genuine next-session opening expected on complete matching synthetic evidence');
 assert.equal(checked.state.FSeals.length,1);assert.equal(checked.state.DSeals.length,1);
 const seal=checked.state.FSeals[0],day=checked.state.DSeals[0];
 assert.equal(seal.sourceDate,F);assert.equal(seal.openingDate,D);assert.equal(seal.sourceIndex,index);
 assert.equal(day.openingDate,D);assert.equal(day.FSealSHA256,seal.fingerprint);
 assert(checked.buys.every(order=>order.fullWeeklyPurchase?.FIntent?.sourceDate===F&&order.fullWeeklyPurchase.FIntent.openingDate===D));
 if(prior){
  const checks=checked.view.openingPlan.researchFullWeeklyPermission.trendChecks;
  assert(checked.buys.every(o=>checks[o.symbol].known&&!checks[o.symbol].invalid));
  assert(checked.buys.every(o=>checks[o.symbol].prior.date===first[0]&&checks[o.symbol].current.date===F));
 }
 if(prior){
  const ticker=checked.buys[0].symbol;
  const price=input.session.prices.find(q=>q.symbol===ticker).close;
  const change=(factor,age=0)=>opening=>{
   const q=opening.prices.find(q=>q.symbol===ticker);
   q.observedPrice=price*factor;
   q.observedAt=new Date(Date.parse(q.observedAt)-age).toISOString();
   return opening;
  };
  const close=new Date(D+'T21:00:00.000Z'),when=new Date(close.getTime()-1000);
  const refreshed=await project(checked.result,when,book,change(1.029));
  const live=refreshed.buys.filter(order=>order.symbol===ticker);
  assert(live.length>0);
  for(const o of live){
   const priorOrder=checked.buys.find(r=>r.id===o.id);
   assert(priorOrder&&o.shares<=priorOrder.shares);
   assert.equal(o.estimatedPrice,priorOrder.estimatedPrice);
   assert.equal(o.executionQuote,price*1.029);
   assert.equal(o.executionQuoteAt,when.toISOString());
   assert.equal(o.executionEstimatedPrice,o.executionQuote*(1+2.25/10000));
   assert(o.shares*o.executionEstimatedPrice<=refreshed.view.openingPlan.openingBooks[o.sleeve].cash/3+1e-7);
  }
  assert.equal(refreshed.state.FSeals[0].fingerprint,seal.fingerprint);
  assert.equal(refreshed.state.DSeals[0].fingerprint,day.fingerprint);
  assert.equal(refreshed.view.manualRecommendations.validUntil,close.toISOString());
  assert(Date.parse(checked.view.manualRecommendations.validUntil)<=now.getTime()+120000);
  for(const mutate of [change(1.05),change(1,121000),o=>{delete o.receipt.provider;return o;}]){
   const denied=await project(selected,when,book,mutate);
   assert(!denied.buys.some(o=>o.symbol===ticker));
  }
  assert.equal((await project(selected,close)).buys.length,0);
 }else assert(checked.buys.every(o=>!Object.hasOwn(o,'executionQuote')));
 const repeat=await project(checked.result);
 assert.equal(repeat.state.FSeals.length,1);assert.equal(repeat.state.DSeals.length,1);
 assert.equal(repeat.state.FSeals[0].fingerprint,seal.fingerprint);
 assert.equal(repeat.state.DSeals[0].fingerprint,day.fingerprint);
 assert.equal(JSON.stringify(selected),original);
 console.log('PASS:',F,'to',D,'only. Pending cash, missing evidence, expiry, native opening, repeat and ordinary calendar.');
 return {date:F,input,book};
}
(async()=>{
 const prior=await check(...first,991);
 await check(...second,992,prior);
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
