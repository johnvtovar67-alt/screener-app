const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict'),crypto=require('node:crypto');
// Two real handler sessions with fictional trades and an in-memory account.
// The test adapter supplies only dated inputs, the clock and storage.
const results={synthetic:true};
const src=require(path.resolve('tools/c1-r6-source-certificate-regression.cjs')),l=src.loader;
const clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const members=clone(src.members),histories=clone(src.histories);
// Assign three synthetic labels to replicate the reported shape, never actual prices.
for(const [old,symbol] of [['T499','SN'],['T498','MRNA'],['T497','ACN']]){
 members.find(m=>m.symbol===old).symbol=symbol;
 histories[symbol]=histories[old];delete histories[old];
}
members.sort((a,b)=>a.symbol.localeCompare(b.symbol));
const service=l.load('lib/c1AccountService.js'), policy=l.load('lib/c1AccountStockCooldown.js');
const {compileC1LiveInput}=l.load('lib/c1LiveInput.js'),{acceptC1DatedInput}=l.load('lib/c1DatedBook.js');
const source={...src,members,book:null};
function complete(date){
 const observedAt=date+'T21:35:00.000Z';
 for(const bars of Object.values(histories)){
  for(let s=policy.nextC1PolicySession(bars.at(-1).date);s<=date;s=policy.nextC1PolicySession(s)){
   const b={...bars.at(-1),date:s};
   for(const k of ['open','high','low','close']) b[k]*=1.001;
   bars.push(b);
  }
 }
 const input=compileC1LiveInput({universe:'sp500',members,histories,observedAt,fromDate:histories.SPY[0].date,includeWeeklyPublicFacts:true});
 input.sourceReceipt={...src.input.sourceReceipt,membershipSha256:hash(members),throughDate:date,priceResponsesSha256:hash(histories)};
 if(source.book)input.priorSessionPrices={date:source.date,closes:Object.fromEntries(source.input.session.prices.map(row=>[row.symbol,row.close]))};
 const nativeEvidence=Object.fromEntries(members.map(({symbol})=>{
  const b=histories[symbol].at(-1),rows=[{symbol,date,adjOpen:b.open,adjHigh:b.high,adjLow:b.low,adjClose:b.close,volume:b.volume}];
  return [symbol,{...src.nativeEvidence.T1,symbol,sourceDate:date,requestedFrom:date,requestedThrough:date,acquiredAt:observedAt,rows,rowsSHA256:hash(rows),responseSHA256:hash(rows)}];
 }));
 const weeklySupplement=src.source.buildC1WeeklySourceSupplement({input,members,histories,dates:histories.SPY.map(row=>row.date),sourceReceipt:input.sourceReceipt,nativeEvidence});
 Object.assign(source,{input,book:acceptC1DatedInput(source.book,{...input,weeklySupplement},new Date(observedAt)),date,observedAt});
}
function create(){
 const file=path.resolve('tools/fixtures/c1-r6-live-workflow-api.cjs');
 const raw=fs.readFileSync(file,'utf8')
 .replace("require('../c1-r6-source-certificate-regression.cjs')",'module.source')
 .replace('2026-11-30T15:00','2026-12-14T15:00').replace('2026-11-30T14:30','2026-12-14T14:30')
 .replaceAll("'2026-11-30'","now.toISOString().slice(0,10)")
 .replaceAll('weeklySourceCertificates[0]','weeklySourceCertificates.at(-1)')
 .replace("get account(){","get raw(){return clone(stored);},restore(raw){stored=clone(raw);},changeVersion(){etag='changed';},get account(){")
 .replace("authorization:'Bearer '+key","authorization:'Bearer '+key,...fixture.tabHeaders")
 .replace('pending=true','pending=false')
 .replace(/const swing=\[.*?\],signature=/,"const swing=[{symbol:'CASH',role:'Swing',shares:35000,avgCost:1}],signature=")
 .replace('35000-10*mark','35000');
 const mod=new Module(file,module);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));mod.source=source;mod._compile(raw,file);
 return mod.exports.createR6WorkflowApi();
}
const tabHeaders={'x-c1-account-tabs':'1','x-c1-opening-copies':'1','x-c1-defer-trade-history':'1'};
async function tabs(api,headers=tabHeaders){
 api.fixture.tabHeaders=headers;
 try{return await api.request('GET');}finally{delete api.fixture.tabHeaders;}
}
async function splitReview(api,headers=tabHeaders){
 const r=await tabs(api,headers);
 assert.equal(r.status,200,r.body.error);
 assert(!r.body.sharedTabOpening&&!r.body.openingPlan);
}
async function repeatReview(api){
 // Compare the full expanded response and the entire saved account against
 // the independent opening request, holding clock and market fixed.
 const f=api.fixture,time=f.now,raw=f.raw;
 const decode=body=>l.load('lib/c1RefreshResponse.js').readC1AccountResponse(Response.json(body),{stage:'opening-review'});
 f.tabHeaders={'x-c1-opening-copies':'1','x-c1-defer-trade-history':'1'};
 const post=await api.request('POST',{operation:'prepare-execution'});
 delete f.tabHeaders;
 assert.equal(post.status,200,post.body.error);
 const expected=f.raw;
 f.now=time;f.restore(raw);
 const response=await tabs(api);
 assert.equal(response.status,200,response.body.error);
 assert(response.body.openingWireCopies);
 const view=await decode(response.body);
 assert.equal(view.sharedTabOpening,true);delete view.sharedTabOpening;
 assert.equal(hash(view),hash(await decode(post.body)));
 assert.equal(hash(f.raw),hash(expected));
}
async function main(){
 complete('2026-12-11');
 const api=create(),f=api.fixture;
 const post=async(body={operation:'prepare-execution'})=>{
  const r=await api.request('POST',body);

  assert.equal(r.status,200,r.body.error);return r.body;
 };
 const initial=await post();
 const buys=initial.manualRecommendations.orders.filter(o=>o.side==='buy');
 const updatePortfolio=view=>{
  const next=l.load('lib/c1AccountPortfolio.js').mergeC1AccountPortfolio(f.portfolio,view.decision);
  f.portfolio.splice(0,f.portfolio.length,...clone(next));
 };
 const trade=async(ticket)=>{
  f.advance();
  const v=await post({operation:'record-intraday',expectedRevision:f.account.revision,ticket:{...ticket,id:'qa-'+ticket.side+'-'+ticket.symbol,executedAt:f.now.toISOString()}});
  updatePortfolio(v);return v;
 };
 for(const buy of buys.slice(0,2))await trade({symbol:buy.symbol,side:'buy',shares:1,price:buy.estimatedPrice,fee:.01,recordingReason:'recorded-issued-buy'});
 const stops=(await post()).openingPlan.orders.filter(o=>o.condition==='stop-triggered');
 let sold,expectedCash=35000;
 f.now=new Date('2026-12-14T19:00:00Z');
 for(const sym of ['SN','MRNA']){
  const orders=stops.filter(o=>o.symbol===sym),price=buys.find(o=>o.symbol===sym).estimatedPrice;
  assert.equal(orders.length,1);assert.equal(orders[0].shares,1);
  assert(Math.abs(orders[0].estimatedPrice-price*.9)<1e-8);
  sold=await trade({symbol:sym,side:'sell',shares:1,price:orders[0].estimatedPrice,fee:.01,saleSelection:{kind:'stop',orderIds:orders.map(o=>o.id)}});
  expectedCash+=orders[0].estimatedPrice-price-.02;
 }
 assert(Math.abs(sold.decision.actualCash-expectedCash)<1e-8);
 const facts=policy.reconcileC1AccountInvestmentPeriods(f.account,{date:'2026-12-14',now:f.now});
 assert.equal(facts.openInvestments.length,0);assert.equal(facts.stockCooldowns.length,2);
 results.cooldowns=clone(facts.stockCooldowns.map(({symbol,active,loss,durationSessions,resumesOn})=>({symbol,active,loss,durationSessions,resumesOn})));
 assert(results.cooldowns.every(x=>x.active&&x.loss));
 f.now=new Date('2026-12-15T14:40:00Z');
 complete('2026-12-14');
 f.setCash(Math.round(sold.decision.actualCash*100)/100);
 const control=await post();
 const {weeklyState}=f.account,seal=weeklyState.FSeals.at(-1);
 assert.equal(control.openingError,null);assert.equal(control.weeklyPolicy.status,'ACTIVE');
 assert.equal(control.weeklyPolicy.nextReviewSourceDate,'2026-12-15');
 assert.equal(control.weeklyPolicy.nextScheduledOpeningDate,'2026-12-16');
 assert.equal(seal.sourceDate,'2026-12-14');
 results.targets=clone(seal.review.targetSymbols);assert.deepEqual(results.targets,['SN','MRNA','ACN']);
 results.held=clone(control.decision.positions);assert.deepEqual(results.held,[]);
 const checks=v=>v.manualRecommendations.orders.filter(o=>o.side==='buy'&&!o.condition);
 results.checked=clone(checks(control).map(({symbol,sleeve,shares})=>({symbol,sleeve,shares})));
 assert.deepEqual(results.checked.map(x=>x.symbol),['ACN','ACN','ACN']);
 assert.deepEqual(results.checked.map(x=>x.shares),[20,41,20]);
 assert.deepEqual(results.checked.map(x=>x.sleeve),['base','cooldown15','sector40']);
 assert(control.manualRecommendations.orders.every(o=>o.side!=='sell'||o.condition==='stop-triggered'));
 results.ratings=clone(control.decision.weeklyScreenEvidence.ratings.filter(x=>results.targets.includes(x.symbol)).map(({symbol,rating,screenReview})=>({symbol,rating,why:screenReview.why})));
 assert.deepEqual(results.ratings.map(r=>[r.symbol,r.rating]),[['SN','Watch'],['MRNA','Watch'],['ACN','Buy']]);
 for(const r of results.ratings.slice(0,2))assert.match(r.why,/cooldown.*2027-01-07/);
 const snapshot=JSON.stringify(f.raw),open=f.opening.bind(f),reviewTime=new Date(f.now.getTime()-100);
 const revise=(changed,omit=null)=>{
  f.now=reviewTime;
  f.opening=()=>{const q=open();
   for(const sym of changed){q.nativeQuotes.find(p=>p.symbol===sym).open+=.01;q.prices.find(p=>p.symbol===sym).open+=.01;}
   if(omit)q.nativeQuotes=q.nativeQuotes.filter(p=>p.symbol!==omit);
   return q;
  };
 };
 revise(['SN']);
 const revised=await post();
 results.revised={error:revised.openingError,buys:checks(revised).length,identicalOrders:JSON.stringify(control.manualRecommendations.orders)===JSON.stringify(revised.manualRecommendations.orders)};
 console.log('Revised',JSON.stringify(results.revised));
 assert.equal(JSON.stringify(f.raw),snapshot,'Changed quote must not rewrite issued state');
 {
  assert.equal(revised.openingError,null);assert.deepEqual(clone(revised.manualRecommendations.orders),clone(control.manualRecommendations.orders));
  assert.equal(revised.decision.actualCash,control.decision.actualCash);
  revise(['SN','MRNA']);
  const both=await post();
  assert.equal(both.openingError,null);
  assert.equal(JSON.stringify(both.manualRecommendations.orders),JSON.stringify(control.manualRecommendations.orders));
  assert.equal(JSON.stringify(f.raw),snapshot);
  revise(['SN','ACN']);const changed=await post();
  assert.match(changed.openingError,/ACN/);assert.equal(checks(changed).length,0);
  assert.equal(JSON.stringify(f.raw),snapshot);
  revise([],'SN');const missing=await post();
  assert.equal(checks(missing).length,0);
  assert.equal(JSON.stringify(f.raw),snapshot);
  results.validControls={alsoChangedMRNA:checks(both).length,alsoChangedACN:checks(changed).length,missingSN:checks(missing).length};
  revise(['SN']);
  const engine=l.load('lib/c1WeeklyEngine.js'),ledger=l.load('lib/c1R6AccountLedger.js'),book=source.book,now=f.now;
  const selected=f.account,c=engine.createC1WeeklyContext({account:selected,book,now,clock:()=>now});
  const completed=engine.runC1WeeklyContext(c,()=>service.deriveC1CompletedAccount({account:selected,book,now}));
  const plan={contract:'c1-actual-account-opening-plan-v1',date:'2026-12-15',sourceSessionDate:'2026-12-14',orders:[],openingBooks:clone(control.openingPlan.openingBooks)};
  const order=(side,shares=1)=>({id:side,sleeve:'base',symbol:'SN',side,shares,estimatedPrice:side==='buy'?100:90});
  const fill=side=>({id:side+'-0',orderId:side,symbol:'SN',side,shares:1,price:side==='buy'?100:90,fee:.01,executedAt:plan.date+(side==='buy'?'T14:35:00Z':'T14:36:00Z')});
  const b=fill('buy'),s=fill('sell');
  results.boundary=[];
  function probe(label,orders,fills,issued=false,providerVerified=false){
   const activity={date:plan.date,plan:{...plan,orders,providerVerified},fills};
   const account={...completed,intradayActivity:activity};
   if(issued)account.issuedC1Entries=[...account.issuedC1Entries,{date:plan.date,capacities:[{order:order('buy')}]}];
   const ctx=engine.createC1WeeklyContext({account,book,now,clock:()=>now});
   engine.runC1WeeklyContext(ctx,()=>{
    const reconciled=ledger.reconcileC1ActualAccountFills({...activity,observedAt:now.toISOString()});
    let accepted=false,error=null;
    try{ctx.bindOpening(f.opening());accepted=ctx.openingReady(plan.date);}catch(e){error=e.message;assert.match(error,/Opening price changed after issuance for SN/);}
    const detail={label,outstanding:reconciled.outstanding.map(o=>[o.id,o.shares]),held:reconciled.books.base.positions.SN?.shares||0,accepted,error};
    console.log('Boundary',JSON.stringify(detail));results.boundary.push(detail);
   });
  }
  probe('flat with unrelated activity',[{...order('buy'),symbol:'T30'}],[]);
  probe('held',[order('buy')],[b]);
  probe('issued',[],[],true);
  probe('verified intraday purchase',[order('buy'),order('sell')],[b,s],false,true);
  probe('outstanding',[order('buy',2),order('sell')],[b,s]);
  probe('repeated-fill',[order('buy',2),order('sell')],[b,b,s]);
  probe('conditional-buy',[{...order('buy'),condition:'limit'}],[]);
  assert.deepEqual(results.boundary.map(row=>row.accepted),[true,false,false,false,false,false,false]);
 }
 // A real saved Monday activity counts. An analysis carry for Tuesday
 // cannot authorize Wednesday, even with a genuine new cash observation.
 f.opening=open;
 complete('2026-12-15');
 f.now=new Date('2026-12-16T14:40:00Z');
 const prior=clone(f.account),before=prior.weeklyState;
 const stale=await post();
 assert.equal(stale.decision.brokerageCashCurrent,false);assert.equal(checks(stale).length,0);
 assert.deepEqual(clone(f.account.weeklyState.FSeals),before.FSeals);
 f.setCash(Math.round(sold.decision.actualCash*100)/100);
 const pending=await post(),session=pending.pendingSession;
 assert.equal(session.date,'2026-12-15');assert.equal(pending.decision.brokerageCashCurrent,true);
 assert(l.load('lib/c1PriorActivity.js').c1PriorActivityRequired(pending,f.now));
 assert.equal(checks(pending).length,0);
 assert.deepEqual(clone(f.account.issuedC1Entries),prior.issuedC1Entries);
 for(const field of ['FSeals','DSeals'])assert.deepEqual(clone(f.account.weeklyState[field]),before[field]);
 assert.equal(f.account.revision,prior.revision+1); // only the explicit cash observation
 const record={date:session.date,openingObservedAt:session.openingObservedAt,complete:true,
  ...(session.plan.completionPolicy?{completionPolicy:session.plan.completionPolicy}:{}),fills:[]};
 await post({operation:'record-session',record,expectedRevision:f.account.revision});
 await splitReview(api); // First opening must not be combined with admission.
 const checked=await post(),state=f.account.weeklyState;
 assert(!l.load('lib/c1PriorActivity.js').c1PriorActivityRequired(checked,f.now));
 assert.equal(checked.weeklyPolicy.sourceDate,'2026-12-15');assert.equal(checked.weeklyPolicy.status,'ACTIVE');
 assert.equal(checked.weeklyPolicy.nextReviewSourceDate,'2026-12-18');
 assert.equal(checked.weeklyPolicy.nextScheduledOpeningDate,'2026-12-21');
 assert.deepEqual(clone(checks(checked).map(o=>o.symbol)),['ACN','ACN','ACN']);
 assert.deepEqual(clone(f.account.records.find(row=>row.date==='2026-12-14').fills),prior.intradayActivity.fills);
 assert.equal(state.FSeals.at(-1).sourceIndex,992);
 assert.equal(state.DSeals.at(-1).openingDate,'2026-12-16');
 for(const field of ['FSeals','DSeals']){
  assert.equal(state[field].length,before[field].length+1);
  assert.deepEqual(clone(state[field].slice(0,-1)),before[field]);
 }
 results.recovery={pending:checks(pending).length,confirmed:checks(checked).length,earlierEvidenceIntact:true};
 await splitReview(api,{'x-c1-account-tabs':'1','x-c1-opening-copies':'1'});
 await repeatReview(api);
 const price=source.input.session.prices.find(row=>row.symbol==='ACN').close;
 f.setQuote('ACN',price*1.05);
 const blocked=await tabs(api);
 assert.equal(blocked.body.sharedTabOpening,true);
 assert.equal(checks(blocked.body).length,0,'A joined refresh cannot reuse prior permitted shares');
 f.setQuote('ACN',price);
 const original=f.raw,provider=f.opening.bind(f);
 f.opening=()=>{throw Object.assign(new Error('Incomplete scan'),{code:'C1_SCAN_INCOMPLETE',
  scan:{complete:false,sourceIdentity:'current',total:3,completed:1}});};
 const partial=await tabs(api);
 assert.equal(partial.status,200);
 assert.equal(partial.body.decision.openingScanStatus,'incomplete');
 assert(!partial.body.sharedTabOpening&&!partial.body.openingPlan);
 assert.equal(checks(partial.body).length,0);
 assert.equal(hash(f.raw),hash(original));
 f.opening=()=>{f.changeVersion();return provider();};
 const conflict=await tabs(api);
 assert.equal(conflict.status,409);
 assert(!conflict.body.manualRecommendations&&!conflict.body.decision);
 assert.equal(hash(f.raw),hash(original));
 f.opening=provider;
 f.now=new Date('2026-12-16T21:00:00Z');
 await splitReview(api);
 console.log('PASS: sealed repeat uses one review, current quote, identical expanded payload and ledger. First opening, older client, conflicting edit and close guarded.');
 console.log('SYNTHETIC_RESULT '+JSON.stringify(results));
}
async function ordinaryReview(){
 // Newly adopted on Thursday. A current Monday cash observation cannot
 // supply Friday's missing activity. Explicit confirmation permits review.
 source.book=null;
 complete('2026-12-17');
 const api=create(),f=api.fixture;
 complete('2026-12-18');
 f.now=new Date('2026-12-21T15:00:00Z');f.setCash(35000);
 async function post(body={operation:'prepare-execution'}){
  const r=await api.request('POST',body);assert.equal(r.status,200,r.body.error);return r.body;
 }
 const count=v=>v.manualRecommendations.orders.filter(o=>o.side==='buy').length;
 const before=await post(),p=before.pendingSession;
 assert.equal(p.date,'2026-12-18');
 assert.equal(before.openingError,null);assert.equal(before.decision.brokerageCashCurrent,true);
 assert.equal(count(before),0);assert(!before.openingPlan.orders.some(o=>o.side==='buy'));
 assert(!f.account.issuedC1Entries?.length);
 const previous=clone(f.account.weeklyState);
 await splitReview(api); // Existing seals cannot hide missing Friday activity.
 const record={date:p.date,openingObservedAt:p.openingObservedAt,complete:true,
  ...(p.plan.completionPolicy?{completionPolicy:p.plan.completionPolicy}:{}),fills:[]};
 await post({operation:'record-session',record,expectedRevision:f.account.revision});
 const after=await post();
 assert.equal(after.weeklyPolicy.sourceDate,'2026-12-18');
 assert.equal(after.openingError,null);assert.equal(count(after),9);
 assert.equal(f.account.issuedC1Entries.length,1);
 await repeatReview(api);
 for(const k of ['FSeals','DSeals'])assert.deepEqual(clone(f.account.weeklyState[k]),previous[k]);
 console.log('PASS: Friday review keeps seals, withholds Buy/Add until activity confirmed, then issues only once.');
}
main().then(ordinaryReview).catch(e=>{console.error(e.stack);process.exitCode=1});
