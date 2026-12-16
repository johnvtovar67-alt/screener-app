// Fictional symbols only. Use the current boundary and the raw component.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {restoreSelectionDisplay,restorePlainOpeningCopy,restoreDec16}=require('./c1-saved-weekly-sale-inverse.cjs');
const pins=require('./fixtures/c1-r6-selection-display-inverse.json');
const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
for(const [file,pin] of Object.entries(pins)){
 const source=restorePlainOpeningCopy(file,fs.readFileSync(file,'utf8'));
 assert.equal(blob(source),pin.afterHash);
 const before=restoreSelectionDisplay(file,source);
 assert.equal(blob(before),pin.beforeHash);
 assert.equal(restoreSelectionDisplay(file,before),before);
 assert.equal(restoreSelectionDisplay(file,source+' '),source+' ');
}
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(),{c1R6ScheduledF}=loader.load('lib/c1WeeklyPolicy.js');
let context,evidence;
const boundary=createResearchModuleLoader(process.cwd(),{
 'lib/c1WeeklyEngine.js':{selectC1WeeklyAccountPolicy:({account})=>account,createC1WeeklyContext:()=>context,runC1WeeklyContext:(_,fn)=>fn()},
 'lib/c1R6NativeSimulator.js':{...loader.load('lib/c1R6NativeSimulator.js'),researchFullWeeklyEvidence:()=>evidence}
}).load('lib/c1WeeklyAccountBoundary.js');
const F='2026-12-14',D='2026-12-15',targets=['AAA','BBB','CCC'];
async function inspect({active=true,key='eventClear',fingerprint='F',duplicate=false,openingF='F',trend=null}={}){
 const account={weeklyPolicy:{}},now=new Date(active?D+'T15:00:00Z':D+'T03:30:00Z');
 evidence={FSeals:[{sourceDate:F,openingDate:D,fingerprint:'F',review:{targetSymbols:targets,reviewComplete:true}}],
  DSeals:active?[{openingDate:D,FSealSHA256:openingF,fingerprint:'D'}]:[]};
 context={account,now,trend:{block:symbol=>symbol==='CCC'?trend:null},completedSourceDate:F,initialSourceDate:'2026-11-30',initialOpeningDate:'2026-12-01',activation:{},
  isScheduled:c1R6ScheduledF,sourceViews:{features:new Map(),native:[],bindings:[]},nativeHooks:{researchFeasibleOriginalFConsumers:()=>({})},
  admittedOpenings:new Set(active?[D]:[]),invalidatedFSources:new Set(),unavailableFSources:new Set(),finish:x=>x,assertFirstPublication:()=>{}};
 const event={symbol:'CCC',rating:'Watch',reason:'Original hard purchase check blocks target: '+key};
 const view={decision:{current:true,actionVersion:'v1',sourceSessionDate:F,positions:[{symbol:'AAA'}],activeExitSymbols:['AAA'],
  accountPolicy:{blockedSymbols:['BBB'],stockCooldowns:[{symbol:'BBB',active:true,resumesOn:'2026-12-30'}]},
  stockScreen:{candidates:targets.map(symbol=>({symbol}))}},manualRecommendations:{status:active?'ready':'waiting',orders:[]},
  openingPlan:active?{date:D,sourceSessionDate:F,entryReviews:[{symbol:'CCC',reason:'position-limit'}],
   additionalSwingCapacity:{sourceSessionDate:F,scan:{fullWeeklySignalSHA256:fingerprint},reviews:duplicate?[event,event]:[event]}}:null};
 const before=JSON.stringify({evidence,view,account}),res={status(s){assert.equal(s,200);return this;},json:x=>x};
 const result=await boundary.withC1WeeklyAccountResponse({account,book:{},now,res,operation:'refresh-analysis'},(_,r)=>r.json(view));
 assert.equal(JSON.stringify({evidence,view,account}),before);
 assert.equal(result.openingPlan,view.openingPlan);
 assert.equal(result.manualRecommendations,view.manualRecommendations);
 assert.equal(result.weeklyPolicy.brokerageExecutionAuthorized,false);
 assert.equal(result.decision.weeklyScreenEvidence.ratings.every(r=>r.rating==='Watch'),true);
 return result;
}
const file='components/C1AccountOpportunitiesView.js',source=fs.readFileSync(file,'utf8');
const priorView=restoreDec16(file,source);
assert.equal(blob(priorView),require('./fixtures/c1-r6-reconciled-orders-inverse.json')[file].afterHash);
assert.equal(restoreDec16(file,priorView),priorView);
assert.equal(restoreDec16(file,source+' '),source+' ');
assert.equal(restoreDec16('unknown/'+file,source),source);
const list=new Function('accountPolicyCopy',source.slice(source.indexOf('function weeklySelections('),source.indexOf('// Hook-free'))+';return weeklySelections;')(s=>s);
function inputs(value){
 return {...value,ready:value.weeklyPolicy.status==='ACTIVE',weekly:value.weeklyPolicy,
  sellActions:[{symbol:'AAA',holding:{stopTriggered:true}}],actionableBuys:[],
  watchSelection:{verified:true,sourceSessionDate:F,commonWaitReasons:[],rows:[{symbol:'CCC'}],diagnostics:[{symbol:'CCC'}]}};
}
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const pending=inputs(await inspect({active:false})),live=inputs(await inspect());
 const before=JSON.stringify([pending,live]),rows=list(pending);
 assert.deepEqual(rows.map(r=>r.symbol),targets);
 assert.match(rows[0].detail,/Stop triggered/);
 assert.match(rows[1].detail,/cooldown until 2026-12-30/);
 assert.match(rows[2].detail,/checks pending/);
 assert.match(list(live)[2].detail,/event check did not clear/);
 for(const [key,pattern] of [['quoteVerified',/could not be verified/],['openingGapClear',/gap exceeded/]]){
  assert.match(list(inputs(await inspect({key})))[2].detail,pattern);
 }
 for(const options of [{fingerprint:'other'},{openingF:'other'},{duplicate:true}]){
  assert.doesNotMatch(list(inputs(await inspect(options)))[2].detail,/event check/);
 }
 const event=clone(live);
 event.watchSelection.diagnostics[0].currentChecks={event:'VERIFIED_BLOCKED'};
 assert.match(list(event)[2].detail,/verified company event/);
 const held=clone(pending);
 held.sellActions=[];held.decision.activeExitSymbols=[];
 assert.match(list(held)[0].detail,/Already held/);
 assert.match(list({...live,actionableBuys:[{symbol:'CCC'}]})[2].detail,/checked quantity/);
 assert.doesNotMatch(list({...live,ready:false,actionableBuys:[{symbol:'CCC'}]})[2].detail,/checked quantity/);
 for(const edit of [p=>p.decision.current=false,p=>p.decision.accountMismatch=true,p=>p.weekly.status='OFF_CYCLE',
  p=>p.weekly.status='SOURCE_OR_LEDGER_CHANGED',p=>p.weekly.status='PAUSED_UNKNOWN',p=>p.weekly.FSealSHA256='other',
  p=>p.decision.weeklyScreenEvidence.DSealSHA256='old',p=>p.decision.actionVersion='other',p=>p.watchSelection.verified=false,
  p=>p.watchSelection.sourceSessionDate=D,p=>p.weekly.sourceDate=D,p=>p.weekly.lastCompletedMembership.targets.reverse(),
  p=>p.weekly.targets.push('DDD'),p=>p.weekly.targets[1]='AAA']){
  const changed=clone(live);edit(changed);assert.equal(list(changed),null);
 }
 assert.equal(JSON.stringify([pending,live]),before);
 // Exercise the actual compiled JSX, including the exclusion of portfolio-only views.
 const babel=require('next/dist/compiled/babel/core'),{renderToStaticMarkup}=require('react-dom/server'),path=require('node:path');
 const compiled=babel.transformSync(source,{filename:file,babelrc:false,configFile:false,presets:[[require.resolve('next/babel'),{'preset-env':{modules:'commonjs'}}]]}).code;
 const record={exports:{}};
 new Function('require','module','exports',compiled)(name=>name.startsWith('../lib/')?loader.load(name,path.resolve(file)):require(name.startsWith('@babel/runtime/')?'next/dist/compiled/'+name:name),record,record.exports);
 function render(info,portfolioOnly=false,overrides={}){
  const props={...info,portfolioOnly,evidence:{pending:false},presentation:info.presentation||{},positionOrders:[],buys:[],watch:[],ratedTiles:[],
   sellActions:[],verifyActions:[],orders:[],exits:[],plainReason:()=>'',ratedRows:[],watchView:{rows:[]},...overrides};
  return renderToStaticMarkup(record.exports.renderC1AccountOpportunitiesView(props));
 }
 // The dated server trend veto survives pending openings. No opening message
 // or advisory on its own can become an executable purchase.
 for(const active of [false,true])for(const [trend,copy] of [
  ['r6-trend-invalidation',/Trend invalidated.*Two closes below.*No purchase or increase/],
  ['r6-trend-unverified',/Trend unverified.*could not be verified.*No purchase or increase/]
 ]){
  const html=render(inputs(await inspect({active,trend})));
  assert.match(html,copy);
  assert.doesNotMatch(html,/idea green|Buy \d+ shares?/);
 }
 const advised=clone(live),snapshot=advised.decision.stockScreen;
 Object.assign(snapshot,{sourceSessionDate:F,scan:{complete:true,sourceSessionDate:F}});
 snapshot.candidates[2].sourceTiming={asOf:F,available:true,pass:false,strongPass:false};
 const checked={symbol:'CCC',id:'checked',side:'buy',shares:4,estimatedPrice:52};
 const tile={symbol:'CCC',rating:'Buy',order:checked,entryEvidence:{momentumScore:99,close:52}};
 const purchase={ratedTiles:[tile],holdingPresentation:()=>null,actionTone:()=>'',actionableBuys:[checked]};
 const blockedHtml=render(advised);
 assert.match(blockedHtml,/Watch rank reflects historical strength/);
 assert.match(blockedHtml,/Blocked picks have no substitutes.*keeps unused funds in cash/);
 assert.match(blockedHtml,/company event check did not clear.*Timing advisory.*Wait for Reset/);
 assert.doesNotMatch(blockedHtml,/idea green|Buy 4 shares/);
 advised.decision.weeklyScreenEvidence.ratings[2].rating='Buy';
 const prior=JSON.stringify({advised,purchase}),html=render(advised,false,purchase);
 assert.match(html,/idea green.*Timing advisory.*Wait for Reset.*Buy 4 shares/);
 assert.equal(html.match(/Wait for Reset/g).length,1);
 assert.equal(JSON.stringify({advised,purchase}),prior);
 // Grouping multiple allocations must preserve the verified current quote,
 // independent of the opening estimate, on both purchase surfaces.
 const {c1OrderDisplayGroups}=loader.load('lib/c1OrderDisplay.js');
 const current=JSON.parse(JSON.stringify(advised).replaceAll(D,'2026-12-16').replaceAll(F,D));
 const dated={...checked,estimatedPrice:52,executionQuote:52.135,executionQuoteAt:'2026-12-16T19:41:05.000Z',
  accountPolicyVersion:'c1-account-policy-v2',accountActionVersion:'v1'};
 const originalOrders=[dated,{...dated,id:'checked-2',shares:3}],savedOrders=JSON.stringify(originalOrders);
 const combined=c1OrderDisplayGroups(originalOrders);
 assert.equal(combined.length,1);
 const quoteReview={date:'2026-12-16',sourceSessionDate:D,status:'ready',observedAt:'2026-12-16T19:42:00.000Z',orders:originalOrders};
 const quoted={...purchase,manualRecommendations:quoteReview,actionableBuys:combined};
 for(const portfolioOnly of [false,true]){
  const result=render(current,portfolioOnly,quoted);
  assert.match(result,/Buy 7 shares; opening reference \$52\.00\. Verified quote \$52\.135 at 1:41:05 PM CT/);
  assert.equal(result.match(/Verified quote/g).length,1);
  assert.match(result,/Confirm current broker price and cash/);
  assert.doesNotMatch(render(advised,portfolioOnly,quoted),/Verified quote/);
  assert.doesNotMatch(render(current,portfolioOnly,purchase),/Verified quote/);
  for(const edit of [{executionQuote:0},{executionQuote:NaN},{executionQuoteAt:null},{executionQuoteAt:'stale'},
   {executionQuoteAt:'2026-12-16T19:39:59.000Z'},{executionQuoteAt:'2026-12-16T19:42:01.000Z'}]){
   assert.doesNotMatch(render(current,portfolioOnly,{...quoted,actionableBuys:[{...combined[0],...edit}]}),/Verified quote/);
  }
 }
 assert.equal(JSON.stringify(originalOrders),savedOrders);
 for(const failed of [{ready:false},{openingError:'unverified'},{decision:{...current.decision,accountMismatch:true}}])
  assert.doesNotMatch(render(current,false,{...quoted,...failed}),/idea green|Buy 7 shares|Verified quote/);
 for(const change of [{pass:true},{available:false},{asOf:D},{staleFallback:true},{current:false},{strongPass:true}]){
  const copy=clone(advised);
  Object.assign(copy.decision.stockScreen.candidates[2].sourceTiming,change);
  assert.doesNotMatch(render(copy),/Wait for Reset/);
 }
 for(const copy of [pending,{...advised,ready:false},{...advised,openingError:'failed'}])
  assert.doesNotMatch(render(copy,false,purchase),/idea green|Buy 4 shares/);
 for(const shares of [0,1.5,-1])assert.doesNotMatch(render(advised,false,{...purchase,actionableBuys:[{...checked,shares}]}),/idea green/);
 assert.match(render(pending),/Weekly selections.*3 of 3.*AAA.*Exit takes priority.*BBB.*cooldown.*CCC.*checks pending/s);
 assert.match(render(live),/company event check did not clear/);
 const staleCash='Brokerage cash is from an earlier Eastern date. Update Brokerage Cash before a new R6 purchase.';
 const pendingMessage=render({...pending,weeklyPolicy:{...pending.weeklyPolicy,reason:'Verified regular-session native opening evidence is pending. Daily protection remains active.'},decision:{...pending.decision,weeklyPolicy:{...pending.decision.weeklyPolicy,reason:'Verified regular-session native opening evidence is pending. Daily protection remains active.'},stockScreen:{...pending.decision.stockScreen,scan:{isolatedHistorySymbols:['ZZZ']}}},waitingReason:'Manual quantities become available during the regular session after opening checks pass.'});
 assert.match(render({...pending,presentation:{cashReason:staleCash}}),/Your saved Schwab cash balance is from a previous day/);
 assert.match(pendingMessage,/Rankings may differ if the missing data is recovered/);
 assert.match(pendingMessage,/R6 still needs to verify regular-session opening prices and purchase checks/);
 assert.match(pendingMessage,/R6 purchase checks are pending/);
 assert.match(pendingMessage,/During regular market hours, reload Opportunities/);
 assert.doesNotMatch(pendingMessage,/native opening evidence/);
 assert.match(render({...pending,openingError:'unavailable'}),/R6 could not complete purchase checks/);

 assert.doesNotMatch(render(live),/data-action="BUY"|position slots are allocated/);
 assert.doesNotMatch(render(live,true),/Weekly selections/);
 assert.doesNotMatch(render({...live,decision:{...live.decision,current:false}}),/Weekly selections/);
 assert.equal(JSON.stringify([pending,live]),before);
 console.log('PASS: R6 saved membership, held exits, cooldown, opening evidence, stale isolation and read-only rendering.');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
