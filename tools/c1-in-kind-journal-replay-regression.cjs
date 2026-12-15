// All amounts, positions, captured plans and journal identities are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {restoreDailyRefresh}=require('./c1-saved-weekly-sale-inverse.cjs');
const file='lib/c1CashAccounting.js',source=fs.readFileSync(file,'utf8');
const pin=require('./fixtures/c1-in-kind-journal-replay-inverse.json')[file];
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
assert.equal(blob(source),pin.afterHash);
let before=source;
for(const chunk of [...pin.chunks].reverse()){
 assert.equal(before.split(chunk.after).length,2);
 before=before.replace(chunk.after,()=>chunk.before);
}
assert.equal(blob(before),pin.beforeHash);
assert.equal(restoreDailyRefresh(file,source),restoreDailyRefresh(file,before));
assert.equal(restoreDailyRefresh(file,source+' '),source+' ');

const loader=createResearchModuleLoader(),cash=loader.load(file);
const {appendC1NonCashAdoption,applyC1NonCashBooks,C1_NON_CASH_ADOPTION}=loader.load('lib/c1NonCashAdoption.js');
const {c1HistoricalPriceEvidence}=loader.load('lib/c1AccountSeed.js');
const copy=x=>JSON.parse(JSON.stringify(x)),ids=['base','cooldown15','sector40'];
const first='2026-05-04',quiet='2026-05-05',transfer='2026-05-06',next='2026-05-07';
const sessions=[first,quiet,transfer,next].map(date=>({date,prices:[{symbol:'MRNA',date,open:20,high:21,low:19,close:20,adjusted:true}]}));
const seeds=Object.fromEntries(ids.map(id=>[id,{cash:1000,actualDollarsPerModelDollar:1,positions:[]}]));
const original={symbol:'MRNA',role:'Core',shares:8,avgCost:20,openedAt:transfer},reviewId='a'.repeat(64);
const {adoption}=appendC1NonCashAdoption({account:{revision:1,adoption:{seeds,sourceSessionDate:first}},reviewId,confirmed:true,
 now:new Date(transfer+'T22:00:00Z'),review:{contract:C1_NON_CASH_ADOPTION,reviewId,accountRevision:1,original,effectiveSessionDate:transfer,
 allocations:{base:2,cooldown15:4,sector40:2},cashChange:0,mark:20,value:160,historicalPriceFingerprint:JSON.stringify([[transfer,20,21,19,20,true]]),
 history:c1HistoricalPriceEvidence({symbol:'MRNA',entryPrice:20,openedAt:transfer},sessions,transfer)}});
const review={contract:'c1-broker-statement-review-v1',reviewId:'b'.repeat(64),bindings:{accountHash:'c'.repeat(64)},
 window:{through:transfer},matchedTrades:[],externalCapitalFlows:[],pnlCashEvents:[{date:quiet,kind:'dividend',netCash:3}],
 remainingRoundedBalanceAdjustment:{allowed:true,limit:5,amount:0}};
const prior=cash.createC1CashAccounting({review}),identity=cash.c1CashAccountingPlanIdentity(prior);
const appliedAt=transfer+'T22:30:00Z',updated={...review,reviewId:'d'.repeat(64),window:{through:next},
 pnlCashEvents:[...review.pnlCashEvents,{date:next,kind:'dividend',netCash:6}]};
const context=cash.createC1CashAccounting({review:updated,originalWindowThrough:transfer,originalAppliedAt:appliedAt,
 predecessorSourceDigests:[identity.sourceDigest],predecessorReviews:[{review,appliedAt}]});
const snapshot=JSON.stringify({adoption,review,updated});
const empty=()=>Object.fromEntries(ids.map(id=>[id,{cash:1000,positions:{}}]));
const advance=(bridge,date,books)=>cash.advanceC1CashAccountingBridge({bridge,day:{date,accepted:{books,fills:[]}}});
for(let run=0;run<2;run++){
 const bridge=cash.createC1CashAccountingBridge({context,adoption,sessions});
 // The ledger reuses the same books across no-fill days. It posts the
 // in-kind receipt to those books only AFTER the financial bridge advances.
 const books=empty();
 const before=advance(bridge,quiet,books),day=advance(bridge,transfer,books);
 assert.equal(JSON.stringify(books),JSON.stringify(empty()));
 applyC1NonCashBooks(books,adoption.nonCashHoldings,transfer);
 for(const id of ids){
  assert.equal(before.closing[id].positions.MRNA,undefined);
  assert.equal(day.closing[id].positions.MRNA.shares,adoption.nonCashHoldings[0].allocations[id]);
  assert.equal(day.closing[id].cash,1001);
 }
 const plan={date:next,sourceSessionDate:transfer,observedAt:next+'T15:00:00Z',cashAccounting:identity,openingBooks:day.closing};
 const validate=plan=>cash.c1OriginalCashAccountingPlan({bridge,plan,originalExpectedBooks:books});
 const saved=JSON.stringify({books,plan});
 for(let repeat=0;repeat<2;repeat++){
  const result=validate(plan);
  assert.equal(result.financial,true);
  assert.deepEqual(copy(result.plan.openingBooks),copy(books));
 }
 assert.equal(JSON.stringify({books,plan}),saved);
 for(const field of ['shares','avgCost']){
  const changed=copy(plan);changed.openingBooks.base.positions.MRNA[field]++;
  assert.throws(()=>validate(changed),/opening books do not match/);
 }
 assert.throws(()=>validate({...plan,cashAccounting:{...identity,sourceDigest:'f'.repeat(64)}}),/source evidence is unavailable/);
 const after=advance(bridge,next,books);
 assert.equal(ids.reduce((sum,id)=>sum+after.closing[id].positions.MRNA.shares,0),8);
 assert.equal(ids.reduce((sum,id)=>sum+after.closing[id].cash,0),3009);
 // Real duplicate ownership must still stop replay.
 const duplicate=cash.createC1CashAccountingBridge({context,adoption,sessions});
 assert.throws(()=>advance(duplicate,transfer,books),/duplicate owned MRNA shares/);
}
assert.equal(JSON.stringify({adoption,review,updated}),snapshot);
console.log('PASS: prior journal across in-kind adoption, unchanged historic books, single posting, mismatched and duplicate holdings rejected.');
