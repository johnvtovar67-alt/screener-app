const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd());
const {createOpeningReplacementReview}=loader.load('lib/c1OpeningReplacement.js');
const {reconcileIndexMembership}=loader.load('lib/c1IndexReconciliation.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const baseline={date:'2026-12-18',universeSymbols:['KEEP','OLD','HELD'],signals:[
 {symbol:'KEEP',sector:'Technology'},{symbol:'OLD',sector:'Materials'},{symbol:'HELD',sector:'Energy'}]};
const members=[{symbol:'KEEP',sector:'Technology'},{symbol:'NEW',sector:'Energy'},{symbol:'NEWB',sector:'Materials'}];
const notices=[{index:'sp500',announced:'2026-12-04',effective:'2026-12-21',
 url:'https://press.spglobal.com/2026-12-04-Test-Change',changes:[
 {symbol:'OLD',action:'remove',sector:'Materials'},{symbol:'HELD',action:'remove',sector:'Energy'},
 {symbol:'NEW',action:'add',sector:'Energy'},{symbol:'NEWB',action:'add',sector:'Materials'}]}];
const result=reconcileIndexMembership({baseline,members,notices,date:'2026-12-21'});
function setup(){
 const seal={sourceDate:'2026-12-18',fingerprint:'sealed',review:{reviewComplete:true,targetSymbols:['KEEP','OLD']}};
 const context={completedSourceDate:baseline.date,book:{model:{sessions:[{date:baseline.date}]}},
  isScheduled:()=>true,invalidatedFSources:new Set(),unavailableFSources:new Set(),
  completedBooks:{base:{positions:{HELD:{shares:10,avgCost:100}}},cooldown15:{positions:{}},sector40:{positions:{}}},
  account:{intradayActivity:{date:'2026-12-21',fills:[],plan:{orders:[{id:'issued',symbol:'HELD',side:'sell',shares:10}]}},
   issuedC1Entries:[{date:'2026-12-21',key:'old-receipt',capacities:[{order:{id:'buy',symbol:'OLD',side:'buy',shares:2}}]}]}};
 const guard=createOpeningReplacementReview(context,()=>seal);
 guard.observeMembershipPortfolio([{symbol:'HELD',role:'Swing',shares:10,avgCost:100}]);
 return {guard,context,seal};
}
{
 const {guard,context,seal}=setup(),before=JSON.stringify({context,seal,result},(_,v)=>v instanceof Set?[...v]:v);
 guard.bindIndexReconciliation(result);guard.bindIndexReconciliation(clone(result));
 guard.observeMembershipPortfolio([{symbol:'HELD',role:'Swing',shares:10,avgCost:100}]);
 assert.equal(JSON.stringify({context,seal,result},(_,v)=>v instanceof Set?[...v]:v),before,'No financial or sealed review mutation');
 assert.throws(()=>guard.observeMembershipPortfolio([{symbol:'HELD',role:'Swing',shares:11,avgCost:100}]),/portfolio position/);
 assert.throws(()=>guard.observeMembershipPortfolio([]),/portfolio position/);
 context.completedBooks.base.positions.HELD.shares=9;
 assert.throws(()=>guard.bindIndexReconciliation(result),/changed during/,'Changed ownership cannot reuse binding');
}
for(const mutate of [
 x=>x.actions.pop(),
 x=>x.actions[0].type='delisting',
 x=>x.actions[0].symbol=x.actions[1].symbol,
 x=>delete x.sectors.NEW,
]){
 const {guard}=setup(),bad=clone(result);mutate(bad);
 assert.throws(()=>guard.bindIndexReconciliation(bad),/incomplete/);
}
{
 const {guard,seal}=setup();seal.review.targetSymbols.push('NEW');
 assert.throws(()=>guard.bindIndexReconciliation(result),/weekly selection/);
}
{
 const {guard,context}=setup();context.invalidatedFSources.add(baseline.date);
 assert.throws(()=>guard.bindIndexReconciliation(result),/weekly selection/);
}
{
 const {guard,context}=setup();guard.bindIndexReconciliation(result);
 context.account.issuedC1Entries[0].capacities[0].order.shares=3;
 assert.throws(()=>guard.bindIndexReconciliation(result),/changed during/,'Changed issued order cannot reuse binding');
}
{
 const {guard,context}=setup();delete context.completedBooks.sector40;
 assert.throws(()=>guard.bindIndexReconciliation(result),/sleeve ownership/);
}
{
 const {guard,context}=setup();delete context.account.intradayActivity.plan;
 assert.throws(()=>guard.bindIndexReconciliation(result),/activity evidence/);
}
{
 const {guard}=setup();guard.bindIndexReconciliation(result);
 const changed=clone(result);changed.sectors.NEW='Utilities';
 assert.throws(()=>guard.bindIndexReconciliation(changed),/changed during/);
}
console.log('PASS: exact removal actions, immutable sealed targets, owned removals, issued receipts, portfolio and sleeve rebinding.');
