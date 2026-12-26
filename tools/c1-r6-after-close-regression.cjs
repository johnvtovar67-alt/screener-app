// Fictional account, no provider calls, passwords, writes or performance history.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {restoreDailyRefresh,restoreSelectionDisplay}=require('./c1-saved-weekly-sale-inverse.cjs');
const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
const pins=require('./fixtures/c1-r6-after-close-inverse.json');
const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0'+text).digest('hex');
for(const [file,pin] of Object.entries(pins)){
 const source=restoreSelectionDisplay(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8')));
 assert.equal(blob(source),pin.afterHash);
 let original=source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(original.split(after).length,2);
  original=original.replace(after,()=>before);
 }
 assert.equal(blob(original),pin.beforeHash);
 assert.equal(restoreDailyRefresh(file,source),restoreDailyRefresh(file,original));
 assert.equal(restoreDailyRefresh(file,source+' '),source+' ');
}
// Isolate the real response boundary from strategy, storage and data collection.
// Only the clock, session calendar, weekly schedule and presentation run here.
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const modules=createResearchModuleLoader(),{c1R6ScheduledF}=modules.load('lib/c1WeeklyPolicy.js');
const {nextC1PolicySession}=modules.load('lib/c1AccountStockCooldown.js');
const {previousMarketSessionDay}=modules.load('lib/marketSession.js');
const F='2026-12-14',D='2026-12-15',earlier='2026-12-11',night='2026-12-15T03:47:00Z';
let context,evidence;
const boundary=createResearchModuleLoader(process.cwd(),{
 'lib/c1WeeklyEngine.js':{selectC1WeeklyAccountPolicy:({account})=>account,createC1WeeklyContext:()=>context,runC1WeeklyContext:(_,fn)=>fn()},
 'lib/c1R6NativeSimulator.js':{...modules.load('lib/c1R6NativeSimulator.js'),researchFullWeeklyEvidence:()=>evidence}
}).load('lib/c1WeeklyAccountBoundary.js');
function seal(sourceDate,reviewComplete=true){
 return {sourceDate,openingDate:nextC1PolicySession(sourceDate),fingerprint:'review-'+sourceDate,review:{reviewComplete,targetSymbols:['AAA']}};
}
async function show({now=night,date=F,signal=date,current=true,invalid=[earlier],missing=[],today=seal(date),opening=false,ready=false}={}){
 const prior=previousMarketSessionDay(date),account={weeklyPolicy:{}},instant=new Date(now);
 evidence={FSeals:[seal(prior),...(today?[today]:[])],DSeals:[{openingDate:date,fingerprint:'old'},...(opening?[{openingDate:D,fingerprint:'new'}]:[])]};
 context={account,now:instant,completedSourceDate:date,initialSourceDate:'2026-11-30',initialOpeningDate:'2026-12-01',
  activation:{},isScheduled:c1R6ScheduledF,sourceViews:{features:new Map(),native:[],bindings:[]},
  nativeHooks:{researchFeasibleOriginalFConsumers:()=>({})},admittedOpenings:new Set(evidence.DSeals.map(x=>x.openingDate)),
  invalidatedFSources:new Set(invalid),unavailableFSources:new Set(missing),finish:x=>x,assertFirstPublication:()=>{}};
 const res={status(s){assert.equal(s,200);return this;},json:x=>x};
 const view={decision:{current,sourceSessionDate:signal,positions:[{symbol:'AAA'}],stockScreen:{candidates:[{symbol:'AAA'}]}},
  manualRecommendations:{status:ready?'ready':'waiting',orders:[]}};
 const before=JSON.stringify([view,account,evidence]);
 const result=await boundary.withC1WeeklyAccountResponse({account,book:{},now:instant,res,operation:'refresh-analysis'},(_,r)=>r.json(view));
 assert.equal(JSON.stringify([view,account,evidence]),before);
 assert.equal(result.manualRecommendations,view.manualRecommendations);
 assert.equal(result.weeklyPolicy.brokerageExecutionAuthorized,false);
 assert.equal(result.decision.weeklyPolicy,result.weeklyPolicy);
 assert.equal(result.decision.weeklyScreenEvidence.ratings[0].rating,'Watch');
 assert.equal(result.decision.positions[0].weeklyHoldingPolicy.sourceStatus,result.weeklyPolicy.status);
 return result.weeklyPolicy;
}
(async()=>{
 const pending=await show();
 assert.equal(pending.sourceDate,F);assert.equal(pending.FSealSHA256,'review-'+F);assert.equal(pending.DSealSHA256,null);
 assert.equal(pending.status,'PENDING_OPENING');assert(pending.reason.includes(F)&&pending.reason.includes(D));
 assert.equal(pending.nextReviewSourceDate,D);assert.equal(pending.nextScheduledOpeningDate,'2026-12-16');
 for(const options of [{today:null},{today:{...seal(F),openingDate:F}},{signal:earlier},{current:false},{ready:true},{now:F+'T20:59:59Z'}]){
  const prior=await show(options);assert.equal(prior.sourceDate,earlier);assert.equal(prior.status,'SOURCE_OR_LEDGER_CHANGED');
 }
 assert.equal((await show({invalid:[F]})).status,'SOURCE_OR_LEDGER_CHANGED');
 assert.equal((await show({missing:[F],invalid:[F]})).status,'SOURCE_EVIDENCE_UNAVAILABLE');
 assert.equal((await show({today:seal(F,false)})).status,'PAUSED_UNKNOWN');
 assert.equal((await show({now:D+'T12:00:00Z'})).status,'PENDING_OPENING');
 const checked=await show({now:D+'T15:00:00Z',opening:true});
 assert.equal(checked.status,'ACTIVE');assert.equal(checked.DSealSHA256,'new');assert.equal(checked.sourceDate,F);
 const second=await show({date:D,now:D+'T22:00:00Z'});
 assert.equal(second.sourceDate,D);assert.equal(second.DSealSHA256,null);
 assert.equal(second.status,'PENDING_OPENING');assert(second.reason.includes('2026-12-16'));
 assert.equal(second.nextReviewSourceDate,'2026-12-18');assert.equal(second.nextScheduledOpeningDate,'2026-12-21');
 assert.equal((await show({date:'2026-12-16',now:'2026-12-16T22:00:00Z'})).sourceDate,D);
 const short='2027-11-26';
 assert.notEqual((await show({date:short,now:short+'T17:59:59Z'})).sourceDate,short);
 const holiday=await show({date:short,now:short+'T18:00:00Z'});
 assert.equal(holiday.sourceDate,short);assert.equal(holiday.status,'PENDING_OPENING');
 assert(holiday.reason.includes('2027-11-29'));
 console.log('PASS: After-hours review date, prior opening isolation, current blocks, early close, next opening, immutable account and orders.');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
