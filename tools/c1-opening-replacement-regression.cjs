// Exercise the production collector and its final, post-event validation using offline provider data.
const assert = require('node:assert/strict');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const NativeDate = Date;
const at = Date.parse('2026-12-02T15:35:32Z');
const clock = class extends NativeDate {
  constructor(...args) { super(...(args.length ? args : [at])); }
  static now() { return at; }
};
const day = '2026-12-01';
const portfolio = [{symbol:'CORE'}];
const members = Array.from({length:500}, (_, i) => ({symbol:'T'+i, sector:'Technology'}));
members[499] = {symbol:'SN', sector:'Consumer Discretionary'};
const prior = members.map(row => row.symbol === 'SN' ? 'AES' : row.symbol);
const baseline = {date:day, universeSymbols:prior, prices:[{symbol:'T0',close:100}]};
const quote = {symbol:'T0',timestamp:at/1000,open:101,price:101,dayHigh:102,dayLow:100,volume:50000};
function setup() {
  const context = {
    activation:{effectiveOpeningDate:'2026-12-01'}, account:{}, completedSourceDate:day,
    book:{model:{sessions:[{date:'2026-11-30'},{date:day}]}}, isScheduled:d=>d==='2026-11-30',
    completedBooks:Object.fromEntries(['base','cooldown15','sector40'].map(k=>[k,{positions:{T0:{shares:1}}}])),
    invalidatedFSources:new Set(), unavailableFSources:new Set()
  };
  const seal={sourceDate:'2026-11-30',review:{reviewComplete:true,targetSymbols:['T0']}};
  global.Date=clock;
  try {
    const loader=createResearchModuleLoader(process.cwd(),{
      'lib/c1WeeklyDispatch.js':{currentC1WeeklyContext:()=>context},
      'lib/c1OpeningAnchorStore.js':{createC1OpeningAnchorStore:()=>{throw Error('unexpected store');}},
      'lib/historicalSignalEvaluator.js':{compilePointInTimeSignals:()=>{throw Error('unexpected compilation');}},
      'lib/replayDatasetCompaction.js':{compactReplaySession:()=>{throw Error('unexpected compaction');}},
      'lib/eventRisk.js':{fetchEventRiskMap:()=>{throw Error('unexpected live feed');}}
    });
    Object.assign(context,loader.load('lib/c1OpeningReplacement.js').createOpeningReplacementReview(context,()=>seal));
    context.observeMembershipPortfolio(portfolio);
    return {context,seal,...loader.load('lib/c1AccountOpeningProvider.js')};
  } finally {global.Date=NativeDate;}
}
const input={baseline,symbols:['T0'],membersBefore:members,membersAfter:members,essentialSymbols:['T0'],
  observations:{T0:{quote,anchor:{date:day,close:100}}},requirementsResolved:true,now:new Date(at)};
const validate=(h,extra={})=>h.validateC1OpeningObservations({...input,...extra});
(async()=>{
  const h=setup();
  const old=setup(); delete old.context.acceptsOpeningReplacement;
  assert.throws(()=>validate(old),/Index membership changed: added SN; removed AES/);
  const paths=[];
  const opening=await h.collectC1AccountOpening({baseline,symbols:['T0'],essentialSymbols:['T0'],
    resolveSymbols:()=>['T0'],now:new Date(at),anchorStore:null,apiKey:'fixture',
    collectEvents:async()=>new Map(),fetcher:async raw=>{
      const path=new URL(raw).pathname; paths.push(path);
      if(path.endsWith('/sp500-constituent'))return Response.json(members);
      if(path.endsWith('/batch-quote'))return Response.json([quote]);
      assert(path.endsWith('/historical-price-eod/dividend-adjusted'));
      return Response.json([{symbol:'T0',date:day,adjOpen:100,adjHigh:101,adjLow:99,adjClose:100,volume:50000}]);
    }});
  assert.equal(paths.filter(x=>x.endsWith('/sp500-constituent')).length,2);
  assert.equal(opening.receipt.membershipCheckedTwice,true);
  assert.deepEqual([...opening.universeSymbols],prior);
  assert.deepEqual(opening.prices.map(row=>row.symbol).join(','),'T0');
  assert.throws(()=>h.context.observeMembershipPortfolio([{symbol:'AES'}]),/during the opening review/);
  for(const ticker of ['SN','AES']){
    for(const mutate of [
      h=>h.context.observeMembershipPortfolio([{symbol:ticker}]),
      h=>h.seal.review.targetSymbols.push(ticker),
      h=>h.context.completedBooks.cooldown15.positions[ticker]={shares:1},
      h=>h.context.account.intradayActivity={date:'2026-12-02',fills:[{symbol:ticker}],plan:{orders:[]}},
      h=>h.context.account.issuedC1Entries=[{date:'2026-12-02',capacities:[{order:{symbol:ticker}}]}]
    ]){
      const target=setup();mutate(target);assert.throws(()=>validate(target),/Index membership changed/);
    }
    assert.throws(()=>validate(setup(),{symbols:['T0',ticker]}),/Index membership changed/);
    assert.throws(()=>validate(setup(),{essentialSymbols:['T0',ticker]}),/Index membership changed/);
  }
  for(const mutate of [h=>h.context.observeMembershipPortfolio(null),h=>h.seal.review.reviewComplete=false,
    h=>h.context.unavailableFSources.add('2026-11-30'),h=>delete h.context.completedBooks.base]){
    const target=setup(); mutate(target); assert.throws(()=>validate(target),/Index membership changed/);
  }
  assert.throws(()=>validate(setup(),{requirementsResolved:false}),/Index membership changed/);
  assert.throws(()=>validate(setup(),{membersBefore:members.slice(1),membersAfter:members.slice(1)}),/Index membership changed/);
  assert.throws(()=>validate(setup(),{membersAfter:members.slice(1)}),/during opening quote collection/);
  assert.throws(()=>validate(setup(),{membersAfter:members.map(m=>m.symbol==='T1'?{...m,sector:'Utilities'}:m)}),/sector classification changed/);
  assert.throws(()=>validate(setup(),{observations:{}}),/Fresh opening quote missing/);
  console.log('PASS: dated S&P replacement, double collection, retained close universe, independent financial dependencies and fail-closed controls.');
})().catch(e=>{console.error(e);process.exitCode=1;});
