const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd());
const {createOpeningReplacementReview}=loader.load('lib/c1OpeningReplacement.js');
const {validateC1OpeningObservations}=loader.load('lib/c1AccountOpeningProvider.js');
const date='2026-12-21',day='2026-12-18',now=new Date('2026-12-21T15:35:00Z');
const baseline={date:day,universeSymbols:['T0','ARE','MOS'],prices:[{symbol:'T0',close:100}],
 signals:[{symbol:'ARE',sector:'Real Estate'},{symbol:'MOS',sector:'Materials'}]};
const membersBefore=[{symbol:'T0',sector:'Technology'},{symbol:'LNG',sector:'Energy'},{symbol:'ROIV',sector:'Health Care'}];
function setup(){
 const context={activation:{effectiveOpeningDate:day},completedSourceDate:day,account:{},
  book:{model:{sessions:[{date:day}]}},isScheduled:()=>true,
  completedBooks:Object.fromEntries(['base','cooldown15','sector40'].map(k=>[k,{positions:{T0:{shares:1}}}])),
  invalidatedFSources:new Set(),unavailableFSources:new Set()};
 const seal={sourceDate:day,review:{reviewComplete:true,targetSymbols:['T0']}};
 Object.assign(context,createOpeningReplacementReview(context,()=>seal));
 context.observeMembershipPortfolio([{symbol:'T0'}]);
 return {context,seal};
}
const args=()=>({date,baseline,added:['LNG','ROIV'],removed:['ARE','MOS'],membersBefore:structuredClone(membersBefore),symbols:['T0'],essentialSymbols:['T0']});
const good=setup();
assert(good.context.acceptsOpeningReplacement({...args(),added:['ROIV','LNG'],removed:['MOS','ARE']}));
assert.throws(()=>good.context.observeMembershipPortfolio([{symbol:'MOS'}]),/during the opening review/);
for(const change of [{added:['LNG']},{removed:['ARE']},{added:['LNG','BAD']},{added:['LNG','LNG']},{date:'2026-12-22'},
 {membersBefore:membersBefore.map(row=>row.symbol==='ROIV'?{...row,sector:'Energy'}:row)},
 {baseline:{...baseline,signals:[{symbol:'MOS',sector:'Energy'}]}},{symbols:['LNG']},{essentialSymbols:['ARE']}])
 assert.equal(setup().context.acceptsOpeningReplacement({...args(),...change}),false);
for(const symbol of ['LNG','ROIV','ARE','MOS']){
 for(const mutate of [
  h=>h.context.observeMembershipPortfolio([{symbol}]),
  h=>h.seal.review.targetSymbols.push(symbol),
  h=>h.context.completedBooks.sector40.positions[symbol]={shares:1},
  h=>h.context.account.intradayActivity={date,fills:[{symbol}],plan:{orders:[]}},
  h=>h.context.account.intradayActivity={date,fills:[],plan:{orders:[{symbol}]}},
  h=>h.context.account.issuedC1Entries=[{date,capacities:[{order:{symbol}}]}]
 ]){
  const h=setup();mutate(h);assert.equal(h.context.acceptsOpeningReplacement(args()),false,symbol);
 }
}
for(const mutate of [h=>h.context.observeMembershipPortfolio(null),h=>h.seal.review.reviewComplete=false,
 h=>h.context.invalidatedFSources.add(day),h=>h.context.unavailableFSources.add(day),
 h=>delete h.context.completedBooks.base]){const h=setup();mutate(h);assert.equal(h.context.acceptsOpeningReplacement(args()),false);}
const input={baseline,membersBefore,membersAfter:membersBefore,symbols:['T0'],essentialSymbols:['T0'],requirementsResolved:true,now,
 observations:{T0:{quote:{symbol:'T0',timestamp:now.getTime()/1000,open:101,price:101},anchor:{date:day,close:100}}}};
// Without a private registered context even an announced change cannot grant authority.
assert.throws(()=>validateC1OpeningObservations(input),/Index membership changed/);
assert.throws(()=>validateC1OpeningObservations({...input,membersBefore:[...membersBefore,{symbol:'EXTRA',sector:'Energy'}]}),/Index membership changed/);
console.log('PASS: quarterly changes, exact sets, sectors, ownership, targets, orders and unannounced changes.');
