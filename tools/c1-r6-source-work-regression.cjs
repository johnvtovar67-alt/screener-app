// R6 opening workload. Synthetic source inputs only, no account access or external calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const loader=require('./research-module-loader.cjs').createResearchModuleLoader(process.cwd());
const {createC1EntryQualificationMemo}=loader.load('lib/c1EntryQualificationMemo.js');
const {createC1AcceptedMomentumIndex}=loader.load('lib/c1RecentMomentumGate.js');
const {C1_FROZEN_OPTIONS}=loader.load('lib/c1FrozenOptions.js');
const {restoreDailyRefresh}=require('./c1-saved-weekly-sale-inverse.cjs');
const pins=require('./fixtures/c1-r6-source-work-inverse.json');
const blob=text=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
// The reload release may only undo the declared edits. Pin the preceding
// deployed blobs separately from the inverse. Unknown bytes stay unknown.
const priorRelease={
 "lib/c1DatedBook.js": "6afb82da46a63dcc9ac699c46e00af8223301a89",
 "lib/c1DatedBookStore.js": "804fa3b0be6e27445ac41d335ec6e8f9ab6b6367",
 "lib/c1EntryQualificationMemo.js": "3c4c7de88cef5baf534e4d0097eda7dae52bd02c",
 "lib/c1RecentMomentumGate.js": "fd36b33967f80e6c8beaf52739dd801ad4cd0a20",
 "lib/c1RecordedOpeningAccount.js": "75bf65a4abb0e607a5df65ee7d46fd9bece03e7c",
 "lib/c1WeeklyEngine.js": "1ef9df29b96651ad70b5de3b2ea4c75c5c76f159",
 "lib/performanceLedger.js": "3933262f19831de94fa647d2e026ae2bc9ca0d5f",
 "lib/v11ProductionSnapshot.js": "5a4554df1d3586fc9d6ead854ca6130a2d034240",
 "pages/api/c1-account.js": "02a92570fedb7bb01c1035fb466ece6804ca63e1",
 "pages/api/top5.js": "2d75e478a955d9cf452dd82791cadb6eb7fb51cc",
 "pages/index.js": "5bd40c15467185a33a91b31c68ea476c14c28f93"
};
const inverse=require('./fixtures/c1-r6-reload-performance-inverse.json');
const {restoreQ5,restorePerformance}=require('./c1-saved-weekly-sale-inverse.cjs');
const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
assert.deepEqual(Object.keys(inverse).sort(),Object.keys(priorRelease).sort());
for(const [name,prior] of Object.entries(priorRelease)){
 const raw=require('./c1-fmp-index-source-inverse.cjs').restore(name,restoreAuthorizedOverlay(name,fs.readFileSync(name,'utf8')));
 const preCompacted=name==='pages/api/top5.js'?require('./c1-top5-response-compaction-seams.cjs').restore(name,raw):raw;
 const current=restoreQ5(name,preCompacted),previous=restorePerformance(name,current);
 assert.equal(blob(current),inverse[name].afterHash,name);
 assert.equal(blob(previous),prior,name);
 assert.equal(restorePerformance(name,previous),previous);
 assert.equal(restorePerformance(name,current+' '),current+' ');
 assert.equal(restorePerformance('other/'+name,current),current);
}
for(const [name,pin] of Object.entries(pins)){
 const source=require('./c1-r6-gt10-inverse.cjs').restore(name,restorePerformance(name,restoreAuthorizedOverlay(name,fs.readFileSync(name,'utf8'))));
 assert.equal(blob(source),pin.afterHash);
 let original=source;
 for(const {after,before} of [...pin.chunks].reverse()){
  assert.equal(original.split(after).length,2);
  original=original.replace(after,()=>before);
 }
 assert.equal(blob(original),pin.beforeHash);
 assert.equal(restoreDailyRefresh(name,source),restoreDailyRefresh(name,original));
 assert.equal(restoreDailyRefresh(name,source+'// unexpected'),source+'// unexpected');
}
const dates=['2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
const sessions=Object.freeze(dates.map((date,i)=>({date,decisionAt:date+'T21:00:00Z',
 prices:[{symbol:'AAA',date,close:101+i,adjusted:true},{symbol:' aaa ',date,close:112+i,adjusted:true}],
 signals:[{symbol:'AAA',price:100+i,entryTiming:{available:true,asOf:date,macdImproving:true}}],
 positionSignals:[{symbol:'AAA',price:92},{symbol:'BBB',price:103}]})));
const cfg=extra=>({...C1_FROZEN_OPTIONS.base,blockedSymbols:['SCHW'],...extra});
const c=cfg(),last=sessions.at(-1),symbol=row=>row.symbol.toUpperCase().trim(),memo=createC1EntryQualificationMemo();
const check=createC1AcceptedMomentumIndex(sessions);
memo.register(c,sessions);
let unions=0,pools=0,filters=0,prices=0;
const entries=()=>memo.sourceEntries(last,c,()=>{unions++;return [last.signals[0],last.positionSignals[1]];},symbol);
const pool=()=>memo.sourceRankedPool(last,c,new Set(['SCHW']),()=>{pools++;return entries().entries;});
const qualify=(p,h=sessions,guard=check)=>memo.sourceQualified(p,h,5,last.date,()=>{filters++;return p.slice(0,1);},guard);
const lookup=()=>memo.sourcePrices(last,()=>{prices++;return new Map(last.prices.map(row=>[symbol(row),row]));});
assert.equal(entries().get('AAA'),last.signals[0]);entries().entries.reverse();
assert.equal(entries().entries[0],last.signals[0]);
const first=qualify(pool());first.pop();
assert.equal(qualify(pool())[0],last.signals[0]);
assert.equal(lookup().get('AAA'),last.prices.at(-1));
assert.equal(lookup().get('AAA'),last.prices.at(-1));
assert.deepEqual([unions,pools,filters,prices],[1,1,1,1]);
const modified=pool();modified.reverse();assert.equal(qualify(modified)[0],last.positionSignals[1]);
for(let i=0;i<6;i++){
 const altered=sessions.slice();altered[i]={...sessions[i],prices:[{symbol:'AAA',date:dates[i],adjusted:true,close:30}]};
 qualify(pool(),Object.freeze(altered));
}
qualify(pool(),sessions,createC1AcceptedMomentumIndex(sessions));
assert.equal(filters,9,'A reordered list, any changed date or another request must use its own filter');
for(const extra of [{minimumQualifiedSessions:2},{rankedTargetWeights:[.2]},{researchRankMode:'quality-only'},{selectionMode:'other'},{researchSignalSource:'other'}]){
 const alt=cfg(extra);memo.register(alt,sessions);
 assert.equal(memo.sourceEntries(last,alt,()=>assert.fail('unexpected source reuse'),symbol),null);
}
const mutable={prices:[{symbol:'AAA'}]};
let builds=0;
const mutableLookup=()=>memo.sourcePrices(mutable,()=>{builds++;return new Map(mutable.prices.map(row=>[symbol(row),row]));});
mutableLookup();mutable.prices[0].symbol='BBB';assert(mutableLookup().get('BBB'));assert.equal(builds,2);

// A private supplemental row must be evaluated on its own merits, and a
// second pass can reuse only its own fully audited six-session window.
memoWindow();
function memoWindow(){
 const m=createC1EntryQualificationMemo(),config=cfg();
 m.register(config,sessions);
 const history=Object.freeze(sessions.map((s,i)=>i===3?{...s,prices:[{symbol:'AAA',date:s.date,adjusted:true,close:77}]}:s));
 let calls=0;
 const apply=h=>{
  const list=m.sourceRankedPool(last,config,new Set(['SCHW']),()=>[last.signals[0]]);
  return m.sourceQualified(list,h,5,last.date,()=>{calls++;return h[3]===sessions[3]?[]:list;},check);
 };
 assert.equal(apply(sessions).length,0);
 assert.equal(apply(history).length,1);
 assert.equal(apply(history).length,1);
 assert.equal(apply(sessions).length,0);
 assert.equal(calls,2);
 const dynamic=history.slice();
 let value=55;
 dynamic[3]={...history[3],prices:[{symbol:'AAA',date:dates[3],adjusted:true,get close(){return value;}}]};
 Object.freeze(dynamic);
 apply(dynamic);value=81;apply(dynamic);
 assert.equal(calls,4,'Accessor-backed history must always take the literal path');
}
const dispatch=loader.load('lib/c1WeeklyDispatch.js');
const {c1OpeningRevisionSources}=loader.load('lib/c1OpeningPriceReview.js');
const ctx=dispatch.registerC1WeeklyContext({book:{model:{sessions}}});
dispatch.installC1WeeklyContextReader(()=>ctx);
const revision={symbol:'AAA',savedClose:106,rechecked:true,observedBar:{date:last.date,open:108,high:109,low:106,close:107}};
const account={adoption:{seeds:{}},records:[]},opening={priceBasisRevisions:[revision]};
const updated=c1OpeningRevisionSources({sessions,account,opening});
assert.equal(updated.revised[0],sessions[0]);assert.notEqual(updated.revised[5],last);
assert.equal(updated.revised[5].prices[0].close,107);assert.equal(last.prices[0].close,106);
const held=c1OpeningRevisionSources({sessions,account:{...account,records:[{fills:[{symbol:'AAA'}]}]},opening});
assert.equal(held.revised[5].prices[0].close,106);
assert.throws(()=>c1OpeningRevisionSources({sessions,account,opening:{priceBasisRevisions:[revision,revision]}}),/duplicate/);
console.log('PASS: R6 immutable input reuse, fresh containers, history changes, revised prices and strict prior source identities.');
