'use strict';
// Synthetic sealed assignments and allocation ledgers. No account, clock,
// provider or external research artifact is required for this regression.
const assert=require('node:assert/strict');
const loader=require('./research-module-loader.cjs').createResearchModuleLoader();
const mod=name=>loader.load('lib/'+name+'.js');
const {nextC1PolicySession:next,reconcileC1AccountInvestmentPeriods:reconcile}=mod('c1AccountStockCooldown');
const dig=value=>JSON.stringify(value);
const same=(a,b)=>assert.deepEqual(JSON.parse(dig(a)),JSON.parse(dig(b)));
const {createR6Q5Review}=mod('c1R6Q5Review');
const {applyR6Q5}=mod('c1R6Q5');
const {c1R6ScheduledF:scheduled}=mod('c1WeeklyPolicy');
const {marketSessionCloseMinutes}=mod('marketSession');
const {c1StockIssuer}=mod('c1R6StockClassification');
const {applyC1StockMomentumOrders}=mod('c1R6StockMomentumExit');
let count=0;
function test(name,fn){try{fn();count++;}catch(err){console.error(name);throw err;}}
function accountFor(trades){
 const records=[],adoption={seeds:Object.fromEntries(['base','cooldown15','sector40'].map(sleeve=>[sleeve,{sleeve,actualDollarsPerModelDollar:1,positions:[]}]))};
 for(const [i,t] of trades.entries()){
  if(records.at(-1)?.date!==t.date)records.push({date:t.date,complete:true,executionEvidence:{orders:[]},fills:[]});
  const last=records.at(-1),{side,sleeve,symbol,shares,price,commission}=t;
  const orderId='simulated-order-'+i,id='simulated-fill-'+i;
  const time=new Date(Date.parse(t.date+'T15:00:00.000Z')+1000*last.fills.length).toISOString();
  last.executionEvidence.orders.push({id:orderId,side,symbol,sleeve});
  last.fills.push({id,side,symbol,shares,price:price??t.fill,fee:commission??0,orderId,executedAt:time});
 }
 return {contract:'c1-private-account-v1',adoption,records};
}
function reconcileThrough(a,date){return reconcile(a,{date,now:new Date(date+'T23:00:00Z')})}
const F='2026-12-18',D='2026-12-21',H='2026-12-28',J='2026-12-29',after='2027-01-05';
const west=['AAA','BBB','CCC','DDD','EEE','FFF','GGG'];
function inputs(date=F,{names=west,sectors={},issuers={},held=[]}={}){
 const frames=names.map((symbol,i)=>({symbol,MOM:99-i,eligibleRank:i+1,eligible:true,sector:sectors[symbol]||symbol,native:{status:'KNOWN_TRUE',allowed:true,close:110},hard:{status:'KNOWN_TRUE',allowed:true}}));
 const sorted=[...new Set([...frames.slice(0,6).filter(r=>held.includes(r.symbol)),...frames])];
 const selected=[];
 for(const t of sorted)if(selected.length<3&&!selected.some(r=>r.sector===t.sector))selected.push(t);
 const nativeFrame={date,universeSymbols:names,signals:names.map(symbol=>({symbol,issuer:issuers[symbol]||symbol,sector:sectors[symbol]||symbol})),positionSignals:[]};
 const input={frame:{date},heldSymbols:held,nativeFrame};
 const review={sourceDate:date,reviewComplete:true,knownEmpty:false,unknownEvidence:[],heldSymbols:[...held].sort(),targetRows:selected.map(({symbol,MOM,sector,native,hard})=>({symbol,MOM,sector,FNativeEvidence:native,FHardEvidence:hard})),targetSymbols:selected.map(s=>s.symbol),rankRetentionConstruction:{retainedSymbols:selected.filter(t=>held.includes(t.symbol)&&t.eligibleRank<=6).map(t=>t.symbol)},feasibleConstruction:{knownEligiblePeers:frames.length,unknownPeersWithheld:0}};
 return {input,review,ranked:frames};
}
const leg=(date,symbol,side,shares=4,price=10,sleeve='base',commission=0)=>({date,symbol,side,shares,price,commission,sleeve});
function account(losses=['AAA','BBB'],{sale='2026-12-17',sleeve='cooldown15'}={}){
 return accountFor([...losses.map(s=>leg('2026-12-01',s,'buy',4,50,sleeve)),...losses.map(s=>leg(sale,s,'sell',4,47,sleeve))]);
}
function adapter(a,f=F,cfg={}){
 const now=new Date(cfg.at||f+'T21:30:00Z');
 const c={account:a,now,completedSourceDate:f,discretionAllowed:()=>!cfg.invalidated?.includes(f),trend:{block:s=>cfg.trend?.[s]??null},isScheduled:scheduled,invalidatedFSources:new Set(cfg.invalidated||[]),unavailableFSources:new Set(cfg.unavailable||[])};
 return createR6Q5Review(c,c1StockIssuer);
}
function capture(a,f=F,cfg={}){
 const x=adapter(a,f,cfg),{input,review,ranked}=inputs(f,cfg);
 if(cfg.mutate)cfg.mutate({review,input,ranked});
 const before=dig(a);
 x.begin(f,a);const out=x.select(input,review,ranked);x.end();
 assert.equal(dig(a),before,'account changed by review');
 return out;
}
const nomination=o=>o.q5?.reserve?.symbol||null;
function seal(review){
 const sourceDate=review.sourceDate,openingDate=next(sourceDate);
 return {sourceDate,openingDate,review,sleeves:['base','cooldown15','sector40'].map(sleeve=>({sleeve,unsizedIntents:review.targetSymbols.map(symbol=>({contract:'fresh-full-weekly-F-intent-v1',symbol,sleeve,sourceDate,openingDate,fingerprint:'test-'+symbol+sleeve}))}))};
}
function funded({count=2,intraday=false,exit=false}={}){
 const a=account(),s=seal(capture(a));assert.equal(nomination(s.review),'DDD');
 a.weeklyState={FSeals:[s]};
 const symbol='DDD',sleeve='base',intent=s.sleeves[0].unsizedIntents.find(t=>t.symbol===symbol);
 const plan={orders:[{symbol,sleeve,side:'buy',id:'reserve-entry',shares:12,fullWeeklyPurchase:{FIntent:structuredClone(intent)}}]};
 const fills=count?[{id:'f-paid',symbol,side:'buy',orderId:'reserve-entry',shares:count,price:101,fee:0,executedAt:D+'T14:42:00Z'}]:[];
 if(intraday)a.intradayActivity={date:D,plan,fills};else a.records.push({date:D,fills,executionEvidence:plan});
 if(exit)a.records.push({date:'2026-12-22',fills:[{id:'f-exit',symbol,side:'sell',orderId:'reserve-exit',shares:count,price:104,fee:0,executedAt:'2026-12-22T14:42:00Z'}],executionEvidence:{orders:[{id:'reserve-exit',symbol,sleeve,side:'sell'}]}});
 return a;
}
const position=(openedAt=D)=>({positions:[{symbol:'DDD'}],accountPolicy:{openInvestments:[{symbol:'DDD',openedAt}]}});
for(let i=0;i<=3;i++){
 test(i+' confirmed losses at source',()=>{
  const a=account(west.slice(0,i)),t=capture(a);assert.equal(nomination(t),i>=2?'DDD':null);
  assert.equal(t.targetSymbols.length,3);
  if(i>=2)same(t.targetSymbols,['DDD','BBB','CCC']);
 });
}
test('Verified earlier restrictions on Friday are in force on Monday',()=>{
 const a=account(),t=capture(a,F,{at:D+'T14:29:59Z'});assert.equal(nomination(t),'DDD');
});
test('No first nomination at or after the Monday opening',()=>{
 for(const at of [D+'T14:30:00Z',D+'T15:30:00Z'])assert.equal(nomination(capture(account(),F,{at})),null)
});
test('No nomination before F completed',()=>assert.equal(nomination(capture(account(),F,{at:F+'T20:59:59Z'})),null));
test('Later loss cannot reopen the Friday assignment',()=>{
 const a=account(['AAA']);const frozen=seal(capture(a));
 a.weeklyState={FSeals:[frozen]};a.records.push(...account(['BBB']).records);
 const x=adapter(a,F,{at:D+'T14:29:59Z'});const {input,review,ranked}=inputs();
 same(x.select(input,review,ranked),frozen.review);
});
test('One restriction plus an event or trend failure cannot trigger',()=>{
 const a=account(['AAA']);a.events=[{symbol:'CCC',state:'VERIFIED_BLOCKED'}];assert.equal(nomination(capture(a,F,{trend:{BBB:'r6-trend-invalidation'}})),null);
});
test('Reject stale trend on highest possible reserve',()=>assert.equal(nomination(capture(account(),F,{trend:{DDD:'r6-trend-unverified'}})),null));
test('Sector conflict and issuer conflict are checked independently',()=>{
 assert.equal(nomination(capture(account(),F,{sectors:{DDD:'CCC'},issuers:{EEE:'CCC'}})),'FFF');
});
test('No reserve beyond six and no lower-quality second nomination',()=>{
 assert.equal(nomination(capture(account(),F,{sectors:{DDD:'CCC',EEE:'CCC',FFF:'CCC'}})),null);
});
test('Unknown public peer never permits substitution',()=>assert.equal(nomination(capture(account(),F,{mutate:({review})=>review.feasibleConstruction.unknownPeersWithheld=1})),null));
test('No new lock from expired or uncertain evidence',()=>{
 for(const s of ['2026-12-04','2026-12-03'])assert.equal(nomination(capture(account(['AAA','BBB'],{sale:s,sleeve:'base'}))),null);
});
test('Fourteen trading sessions remaining count irrespective of calendar holidays',()=>{
 const x=account(['AAA','BBB'],{sale:F});assert.equal(nomination(capture(x)),'DDD');
 const p=reconcileThrough(x,F).stockCooldowns[0];assert.equal(p.expiresAfterSession,'2027-01-12');assert.equal(p.resumesOn,'2027-01-13');
});
test('Shortened week and five sessions through December 28',()=>{
 assert.equal(scheduled(F),true);assert.equal(marketSessionCloseMinutes('2026-12-24'),780);
 const days=[D];while(days.length<5)days.push(next(days.at(-1)));
 same(days,[D,'2026-12-22','2026-12-23','2026-12-24',H]);
 assert(days.slice(0,-1).every(x=>!scheduled(x)));assert(scheduled(H));assert.equal(next(H),J);
});
test('No actual fill means no Q5 ownership',()=>{
 const a=funded({count:0});const x=adapter(a,'2026-12-22');same(x.describe(a.weeklyState.FSeals[0],position()).positions,[]);
 const out=capture(a,H);assert.equal(out.q5?.requalification??null,null);
});
for(const intraday of [false,true]){
 test('A real partial purchase starts probation, intraday = '+intraday,()=>{
  const a=funded({count:1,intraday});const x=adapter(a,'2026-12-22');
  same(x.describe(a.weeklyState.FSeals[0],position()).positions,[{symbol:'DDD',status:'pending',reviewDate:H}]);
 });
}
test('A mismatched source order cannot establish a reserve',()=>{
 const a=funded();a.records.at(-1).executionEvidence.orders[0].fullWeeklyPurchase.FIntent.fingerprint='bad';
 const x=adapter(a,'2026-12-22');same(x.describe(a.weeklyState.FSeals[0],position()).positions,[]);
});
test('Whole-account sale before review terminates reserve status',()=>{
 const t=capture(funded({exit:true}),H);
 assert.equal(t.q5.requalification.status,'exited');assert.notEqual(nomination(t),'DDD');
});
test('Failure removes priority, alternate nominee never repeats original reserve',()=>{
 const t=capture(funded(),H,{held:['DDD']});
 assert.equal(t.q5.requalification.status,'failed');same(t.q5.ordinarySymbols,['AAA','BBB','CCC']);assert.equal(nomination(t),'EEE');
});
test('Ordinary high rank with two weak closes fails requalification',()=>{
 const out=capture(funded(),H,{held:['DDD'],names:['DDD','BBB','CCC','AAA','EEE','FFF'],trend:{DDD:'r6-trend-invalidation'}});
 assert.equal(out.q5.requalification.status,'failed');assert.equal(out.q5.requalification.reason,'r6-trend-invalidation');
});
test('Missing trend leaves requalification unverified',()=>{
 const out=capture(funded(),H,{held:['DDD'],names:['DDD','BBB','CCC','AAA','EEE','FFF'],trend:{DDD:'r6-trend-unverified'}});
 assert.equal(out.q5.requalification.status,'unverified');assert.equal(nomination(out),null);
});
test('Four rank qualifies by sector. Conversion only once, no rebasing',()=>{
 const a=funded(),r=capture(a,H,{held:['DDD'],sectors:{CCC:'BBB'}});
 assert.equal(r.q5.requalification.status,'passed');same(r.q5.ordinarySymbols,['AAA','BBB','DDD']);
 a.weeklyState.FSeals.push(seal(r));
 const afterCapture=capture(a,after,{held:['DDD']});assert.equal(afterCapture.q5?.requalification??null,null);
 assert.equal(afterCapture.targetSymbols[0],'DDD');
 const x=adapter(a,H);const reviews={DDD:{confirmed:false,openedAt:D,high:140,stop:90.9,basis:101,episodeId:'original'}};const clone=structuredClone(reviews);
 same(x.held(reviews,H),clone);same(x.describe(a.weeklyState.FSeals.at(-1),position()).positions,[{symbol:'DDD',status:'passed',reviewDate:H}]);
});
test('No immediate change to ordinary incumbent priority',()=>{
 const t=inputs(H,{held:['DDD','FFF']});const e=reconcileThrough(account(),H);
 const out=applyR6Q5({...t,sourceDate:H,heldSymbols:t.input.heldSymbols,evidence:e,trend:{block:()=>null},issuerOf:s=>s,priorReserve:'DDD'});
 assert.equal(out.q5.ordinarySymbols[0],'FFF');assert.equal(out.q5.requalification.status,'failed');
});
test('Pending liquidation survives a new request, updated share counts, same-symbol buy rejected',()=>{
 const a=funded(),s=seal(capture(a,H,{held:['DDD']}));a.weeklyState.FSeals.push(s);
 for(const n of [2,1]){
  const x=adapter(a,H);const reviews=x.held({DDD:{openedAt:D,confirmed:false,episodeId:'episode'}},H);
  assert.equal(reviews.DDD.exitReason,'r6-reserve-requalification');
  const books={base:{positions:{DDD:{shares:n}}}};const prices=new Map([['DDD',{open:99}]]);
  const p=applyC1StockMomentumOrders({orders:[{symbol:'DDD',sleeve:'base',side:'buy',shares:2}],reviews,books,prices,date:J});
  assert.equal(p.orders.length,1);assert.equal(p.orders[0].side,'sell');assert.equal(p.orders[0].shares,n);assert.equal(p.blockedOrders.length,1);
 }
});
test('Higher priority ownership trigger or later episode cannot be overwritten',()=>{
 const a=funded(),s=seal(capture(a,H,{held:['DDD']}));a.weeklyState.FSeals.push(s);const x=adapter(a,H);
 for(const exitReason of ['r6-trend-invalidation','recent-momentum-profit-protection','stop-gap','stop-loss']){
  const current={DDD:{openedAt:D,confirmed:true,exitReason}};const clone=structuredClone(current);same(x.held(current,H),clone);
 }
 const newer={DDD:{openedAt:'2026-12-23',confirmed:false}};same(x.held(newer,H),{DDD:{openedAt:'2026-12-23',confirmed:false}});
});
test('Pausing new nominations permits old seals and existing requalification',()=>{
 const a=funded(),s=a.weeklyState.FSeals[0];
 const prev=process.env.R6_PAUSE_RESERVE_NOMINATIONS;try{
  process.env.R6_PAUSE_RESERVE_NOMINATIONS='1';
  assert.equal(nomination(capture(account())),null);
  const replay=adapter(a,F,{at:D+'T15:31:00Z'}),{input,review,ranked}=inputs();same(replay.select(input,review,ranked),s.review);
  const result=capture(a,H,{held:['DDD']});assert.equal(result.q5.requalification.status,'failed');assert.equal(nomination(result),null);
 }finally{if(prev===undefined)delete process.env.R6_PAUSE_RESERVE_NOMINATIONS;else process.env.R6_PAUSE_RESERVE_NOMINATIONS=prev;}
});
test('Earlier receipt cannot delay display of a newly sealed requalification',()=>{
 const a=funded({intraday:true}),x=adapter(a,H);
 const latest=seal(capture(a,H,{held:['DDD']}));x.end(latest);
 same(x.describe(latest,position()).positions,[{symbol:'DDD',reviewDate:H,status:'failed'}]);
});
test('Reacquisition after complete sale retains ordinary priority under either setting',()=>{
 const a=funded({exit:true});
 const date='2026-12-23',order={id:'another',symbol:'DDD',side:'buy',sleeve:'base'};
 a.records.push({date,executionEvidence:{orders:[order]},fills:[{id:'f-new',symbol:'DDD',side:'buy',shares:1,price:112,fee:0,executedAt:date+'T16:00:00Z',orderId:order.id}]});
 const key='R6_PAUSE_RESERVE_NOMINATIONS',old=process.env[key];
 try{
  for(const flag of ['0','1']){
   process.env[key]=flag;
   const t=capture(a,H,{held:['DDD']});
   assert.equal(t.q5.requalification.status,'exited');
   assert.equal(t.q5.ordinarySymbols[0],'DDD');
   assert.notEqual(nomination(t),'DDD');
  }
 }finally{if(old===undefined)delete process.env[key];else process.env[key]=old;}
});
for(const flag of ['invalidated','unavailable','intact']){
 test('Only the current, still-funded failed episode survives a later review, '+flag,()=>{
  const a=funded(),failure=seal(capture(a,H,{held:['DDD']}));a.weeklyState.FSeals.push(failure);
  const cfg={held:['DDD'],[flag]:[H]};
  const earlier=adapter(a,H,cfg),risk=()=>({DDD:{openedAt:D,confirmed:false}});
  assert.equal(earlier.held(risk(),H).DDD.confirmed,flag==='intact');
  const latest=seal(capture(a,after,cfg));
  same(latest.review.q5.liquidations,[{symbol:'DDD',entry:D,failedAt:H}]);
  assert(!latest.review.rankRetentionConstruction.retainedSymbols.includes('DDD'));
  if(flag!=='intact')assert.equal(nomination(latest.review),null);
  a.weeklyState.FSeals.push(latest);
  const x=adapter(a,after,cfg),fresh=x.held(risk(),after);
  assert.equal(fresh.DDD.confirmed,true);assert.equal(fresh.DDD.trigger.sourceSessionDate,H);
  assert.equal(x.permit({receipt:{FSeal:latest},blocks:{}}).blocks.DDD,'r6-reserve-requalification');
  assert.equal(x.describe(latest,position()).positions[0].status,'failed');
  const nextEpisode={DDD:{openedAt:J,confirmed:false}};
  assert.equal(x.held(nextEpisode,after).DDD.confirmed,false);
  const stale=adapter(a,after,{invalidated:[H,after]});
  assert.equal(stale.held(risk(),after).DDD.confirmed,false);
  const {input,review,ranked}=inputs(after,cfg);
  same(x.select(input,review,ranked),latest.review);
 });
}
test('Stale reserve ledger before any opening seal preserves independent liquidation only',()=>{
 const a=funded(),FSeal=seal(capture(a,H,{held:['DDD']}));a.weeklyState.FSeals.push(FSeal);
 const receipt={FSeal,DSeal:null},x=adapter(a,H,{invalidated:[H]});
 const stop={symbol:'DDD',side:'sell',shares:2,reason:'initial-stop'};
 const plan={sourceSessionDate:H,date:J,orders:[stop]};
 const before=dig(a),result=x.protectionOnly(plan,receipt);
 assert.equal(result.DSeal,null);assert.equal(result.readiness,'SOURCE_OR_LEDGER_CHANGED');
 assert.equal(result.FSeal,FSeal);assert.equal(dig(a),before);
 assert.equal(adapter(a,H).protectionOnly(plan,receipt),null);
 assert.equal(x.protectionOnly(plan,{FSeal,DSeal:{original:true}}),null);
 assert.equal(x.protectionOnly(plan,{FSeal:{...FSeal,review:{}}}),null);
 for(const order of [{side:'buy'},{side:'sell',fullWeeklySale:{}},{side:'sell',reason:'r6-reserve-requalification'}]){
  assert.throws(()=>x.protectionOnly({...plan,orders:[stop,order]},receipt),/independent protection only/);
 }
 assert.throws(()=>x.protectionOnly({...plan,date:after},receipt),/independent protection only/);
});
console.log(count+' R6 reserve lifecycle checks passed.');
