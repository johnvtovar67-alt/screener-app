const assert = require('node:assert/strict');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd());
const {indexC1RecentMomentumHistory, readC1RecentMomentum, createC1AcceptedMomentumIndex} =
  loader.load('lib/c1RecentMomentumGate.js');
const dates = ['2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
const use = (sessions, sessionIndex, symbol = 'AAA') =>
  JSON.parse(JSON.stringify(readC1RecentMomentum({sessions, sessionIndex, symbol})));
const make = () => dates.map((date, i) => ({
  date, decisionAt: date + 'T21:00:00Z',
  prices: [
    {symbol:'AAA', date, close:100 + i, high:101 + i, adjusted:true, freshness:{stale:false}},
    {symbol:'BBB', date, close:110 + i, high:111 + i, adjusted:true},
  ],
  signals: ['AAA','BBB'].map(symbol => ({symbol, entryTiming:{asOf:date, available:true, macdImproving:true}})),
}));
const source = make();
source[2].prices.push({...source[2].prices[1], symbol:' bbb '});
source[7].signals[1].entryTiming.availableAt = '2026-12-12T00:00:00Z';
const reference = structuredClone(source);
const memo = createC1AcceptedMomentumIndex(source);
assert.equal(memo(source,4),null);
const first = [...source], second = [...source];
indexC1RecentMomentumHistory(first,memo); indexC1RecentMomentumHistory(second,memo);
for (let index=0; index<dates.length; index++) {
  for (const symbol of ['AAA','BBB','MISSING',' aaa ']) {
    const expected=use(reference,index,symbol);
    assert.deepEqual(use(first,index,symbol),expected);
    assert.deepEqual(use(second,index,symbol),expected);
  }
}
assert.equal(use(first,7).available,true);
assert.equal(use(first,7,'BBB').available,false);
assert(Object.isFrozen(source[7].prices[0].freshness));
assert(Object.isFrozen(source[7].signals[0].entryTiming));
assert(Object.isFrozen(first));
assert.equal(Reflect.set(source[7].prices[0],'close',1),false);
const result = readC1RecentMomentum({sessions:first,sessionIndex:7,symbol:'AAA'});
result.metrics.close=1;result.limitations.push('changed by another replay');
assert.deepEqual(use(second,7),use(reference,7));

const revised = [...source];
revised[7] = {...source[7], prices:source[7].prices.map((row,i)=>i?row:{...row,close:101})};
assert.equal(memo(revised,7),null,'A revised row cannot reuse the accepted window');
indexC1RecentMomentumHistory(revised,memo);
assert.equal(use(revised,7).metrics.close,101);
assert.equal(use(first,7).metrics.close,107);
const unrelated = make();
unrelated[7].prices[0].close=105;
const other = createC1AcceptedMomentumIndex(unrelated);
assert.equal(other(first,7),null,'Another accepted book cannot borrow evidence');
indexC1RecentMomentumHistory(unrelated.slice(),other);

const unsafe = make();
let apparent=107;
Object.defineProperty(unsafe[7].prices[0],'close',{enumerable:true,get:()=>apparent});
const guarded = createC1AcceptedMomentumIndex(unsafe);
assert.equal(guarded(unsafe,7),null,'Accessor-backed evidence is not shared');
for (const close of [107,95]) {
  apparent=close;
  const fresh=unsafe.slice();
  indexC1RecentMomentumHistory(fresh,guarded);
  assert.equal(use(fresh,7).metrics.close,close);
}

const before = make().slice(0,2);
const shifted = [...before,...source];
assert.equal(typeof memo(shifted,9),'function','Reuse follows exact ordered windows rather than offsets');
indexC1RecentMomentumHistory(shifted,memo);
assert.deepEqual(use(shifted,9),use(reference,7));

// Screens and position checks also use unindexed histories. Compare them
// against the original literal path before installing any weekly context.
const expected=dates.map((_,i)=>['AAA',' bbb ','MISSING'].map(ticker=>use(reference,i,ticker)));
const dispatch=loader.load('lib/c1WeeklyDispatch.js');
const {registerC1PublicHistory}=loader.load('lib/c1R6PublicHistory.js');
let ctx=dispatch.registerC1WeeklyContext({});
dispatch.installC1WeeklyContextReader(()=>ctx);
function compareScreen(sessions){
 for(let i=0;i<sessions.length;i++)assert.deepEqual(['AAA',' bbb ','MISSING'].map(ticker=>use(sessions,i,ticker)),expected[i]);
}
compareScreen(source);
const published=source.slice();
published.forEach(Object.freeze);
registerC1PublicHistory(Object.freeze({universe:'sp500',model:{sessions:Object.freeze(published)}}));
for(let i=0;i<2;i++){
 ctx=dispatch.registerC1WeeklyContext({});
 const replay=published.slice();
 indexC1RecentMomentumHistory(replay,createC1AcceptedMomentumIndex(published));
 compareScreen(replay);
 compareScreen(published);
}
const supplement=published.slice();
const prices=published[7].prices;
supplement[7]={...published[7],prices:Object.freeze([Object.freeze({...prices[0],close:81}),prices[1]])};
assert.equal(use(supplement,7).metrics.close,81);
assert.equal(use(published,7).metrics.close,107);
supplement[7].prices=Object.freeze([...prices,prices[0]]);
assert.equal(use(supplement,7).available,false,'An added duplicate is still ambiguous');
let currentSymbol='AAA';
const mutable={...prices[0]},dynamic=Object.freeze({...prices[0],get symbol(){return currentSymbol;}});
for(const row of [mutable,dynamic]){
 currentSymbol='AAA';
 supplement[7].prices=Object.freeze([row]);
 assert.equal(use(supplement,7).available,true);
 currentSymbol='BBB';mutable.symbol='BBB';
 assert.equal(use(supplement,7).available,false,'Frozen arrays alone must never authorize reuse');
}
const nested={stale:false};
supplement[7].prices=Object.freeze([Object.freeze({...prices[0],freshness:nested})]);
assert.equal(use(supplement,7).available,true);
nested.stale=true;
assert.equal(use(supplement,7).available,false,'Symbol lookup must never cache freshness');
ctx=null;
compareScreen(published);
console.log('PASS: accepted-window momentum parity, safe misses, request separation, unchanged evidence guards.');
