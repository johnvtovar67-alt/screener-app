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
      'lib/c1IndexReconciliation.js':{...createResearchModuleLoader(process.cwd()).load('lib/c1IndexReconciliation.js'),readIndexNotices:async()=>notices},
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
const notices=require('./research-module-loader.cjs').createResearchModuleLoader(process.cwd()).load('data/c1-index-announcements.js').INDEX_NOTICE_SEED;
const input={baseline,symbols:['T0'],membersBefore:members,membersAfter:members,essentialSymbols:['T0'],
  observations:{T0:{quote,anchor:{date:day,close:100}}},requirementsResolved:true,indexNotices:notices,now:new Date(at)};
const validate=(h,extra={})=>h.validateC1OpeningObservations({...input,...extra});
const h=setup();
const result=validate(h);
assert.deepEqual(Array.from(result.corporateActions).map(r=>r.symbol),['AES']);
assert(!result.universeSymbols.includes('AES')&&result.universeSymbols.includes('SN'));
assert.throws(()=>h.context.observeMembershipPortfolio([{symbol:'AES'}]),/during the opening review/);
assert.throws(()=>validate(setup(),{indexNotices:[]}),/authoritative/);
assert.throws(()=>validate(setup(),{requirementsResolved:false}),/Index membership changed/);
assert.throws(()=>validate(setup(),{membersBefore:members.slice(1),membersAfter:members.slice(1)}),/authoritative/);
assert.throws(()=>validate(setup(),{membersAfter:members.slice(1)}),/during opening quote collection/);
assert.throws(()=>validate(setup(),{membersAfter:members.map(m=>m.symbol==='T1'?{...m,sector:'Utilities'}:m)}),/sector classification changed/);
assert.throws(()=>validate(setup(),{membersBefore:members.map(m=>m.symbol==='SN'?{...m,sector:'Utilities'}:m)}),/authoritative/);
assert.throws(()=>validate(setup(),{observations:{}}),/Fresh opening quote missing/);
console.log('PASS: verified opening membership, immutable prior inputs, sector and concurrent portfolio safeguards.');
