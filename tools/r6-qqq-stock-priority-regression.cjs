// Synthetic only. Invoke the actual production account-view stock priority
// function and QQQ review, not a separate policy clone.
const assert=require('node:assert/strict'),fs=require('node:fs');
const loader=require('./research-module-loader.cjs').createResearchModuleLoader();
const {r6TemporaryQqqStockPriority:priority}=loader.load('lib/c1AccountExecutionView.js');
const {buildR6TemporaryQqqReview:qqq}=loader.load('lib/r6TemporaryQqq.js');
const now=new Date('2026-12-31T15:00:00Z'),source='2026-12-30',date='2026-12-31',stamp='2026-12-31T14:59:30.000Z';
const receipt={provider:'FMP',observedAt:stamp,membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true};
const stop={symbol:'FAKE',side:'sell',shares:7,condition:'stop-triggered',estimatedPrice:25};
const decision={current:true,sourceSessionDate:source,strategyCash:90,executableCash:90,positions:[{symbol:'FAKE',shares:7,reviewRules:[{closeDate:source,close:30}]}],activeExitSymbols:[]};
const opening={date,receipt,prices:[{symbol:'FAKE',open:30,observedPrice:30.1,adjusted:true,observedAt:stamp}],
 nativeQuotes:[{symbol:'FAKE',date,asOf:date,open:30,close:30.1,high:31,low:29,volume:50000,nativeQualified:true,nativeUnitsQualified:true,tradeObserved:true,sourceObservedAt:stamp}]};
const input={manualRecommendations:{status:'ready',orders:[stop]},decision,openingPlan:{providerVerified:true,sourceReceipt:receipt,activeExitSymbols:[]},opening,now};
const build=patch=>qqq({account:{revision:0},decision,priorClose:{symbol:'QQQ',date:source,close:20,adjusted:true},
 openingQuote:{symbol:'QQQ',date,open:20,adjusted:true,observedAt:stamp,validUntil:'2026-12-31T15:09:00Z'},
 openingReceipt:receipt,openingDate:date,nextReviewOpeningDate:'2027-01-06',now,allocationRiskEvidence:{verified:true,triggered:false,allocations:[],limitPct:12},...priority({...input,...patch})});
const before=JSON.stringify(input),clear=priority(input);
assert.equal(clear.stockSalesOutstanding,false);assert.equal(clear.stockActionsOutstanding,false);assert.equal(clear.stockReviewReady,true);
assert.equal(build().action,'buy-at-open');assert.equal(build().brokerageExecutionAuthorized,false);
assert.equal(JSON.stringify(input),before,'No stock orders or account facts are removed or mutated.');
const variants=[
 ['actual buy',{manualRecommendations:{status:'ready',orders:[stop,{symbol:'NEW',side:'buy',shares:1}]}}],
 ['actual sale',{manualRecommendations:{status:'ready',orders:[{...stop,condition:null}]}}],
 ['unrecognized sale condition',{manualRecommendations:{status:'ready',orders:[{...stop,condition:'other'}]}}],
 ['active exit',{decision:{...decision,activeExitSymbols:['FAKE']}}],
 ['active plan exit',{openingPlan:{...input.openingPlan,activeExitSymbols:['FAKE']}}],
 ['verified current stop',{openingPlan:{...input.openingPlan,verifiedStopExits:[{symbol:'FAKE',shares:7}]}}],
 ['unready stock review',{manualRecommendations:{status:'waiting',orders:[]}}],
 ['unverified stock plan',{openingPlan:{...input.openingPlan,providerVerified:false}}],
 ['unavailable quote',{opening:{...opening,prices:[]}}],
 ['unavailable native low',{opening:{...opening,nativeQuotes:[]}}],
 ['unqualified native basis',{opening:{...opening,nativeQuotes:[{...opening.nativeQuotes[0],nativeUnitsQualified:false}]}}],
 ['native low touched',{opening:{...opening,nativeQuotes:[{...opening.nativeQuotes[0],low:25}]}}],
 ['native low crossed',{opening:{...opening,nativeQuotes:[{...opening.nativeQuotes[0],low:24}]}}],
 ['current quote at stop',{opening:{...opening,prices:[{...opening.prices[0],observedPrice:25}],nativeQuotes:[{...opening.nativeQuotes[0],close:25,low:25}]}}],
 ['stale quote',{opening:{...opening,prices:[{...opening.prices[0],observedAt:'2026-12-31T14:55:00Z'}]}}],
 ['stale native',{opening:{...opening,nativeQuotes:[{...opening.nativeQuotes[0],sourceObservedAt:'2026-12-31T14:55:00Z'}]}}],
 ['native quote mismatch',{opening:{...opening,nativeQuotes:[{...opening.nativeQuotes[0],close:31}]}}],
 ['duplicate quote',{opening:{...opening,prices:[...opening.prices,...opening.prices]}}],
 ['bad price basis',{openingPlan:{...input.openingPlan,sourceReceipt:{...receipt,previousAdjustedClosesUnchanged:false}},opening:{...opening,receipt:{...receipt,previousAdjustedClosesUnchanged:false}}}],
 ['invalid stop',{manualRecommendations:{status:'ready',orders:[{...stop,estimatedPrice:null}]}}]
];
for(const [name,patch] of variants){
 const r=build(patch);assert.notEqual(r.action,'buy-at-open',name);assert.equal(r.status,'blocked',name);
}
const noStops=build({manualRecommendations:{status:'ready',orders:[]}});assert.equal(noStops.action,'buy-at-open');
const sourceText=fs.readFileSync('lib/c1AccountExecutionView.js','utf8');
assert.match(sourceText,/now,\.\.\.r6TemporaryQqqStockPriority\(\{manualRecommendations,decision:executionDecision,openingPlan,opening:verifiedIntradayOpening,now\}\)/);
const inverse=require('./c1-qqq-stock-priority-inverse.cjs'),restored=inverse.restore('lib/c1AccountExecutionView.js',sourceText);
assert.equal(inverse.blob(restored),'c5290f1b50e99bcbfbe850e5d10022821cce65a2');
assert.equal(inverse.restore('lib/c1AccountExecutionView.js',sourceText+'\n'),sourceText+'\n');
console.log('PASS: actual account-view priority allows inactive standing stops only with fresh qualified above-stop market evidence; actual buy/sale/exit, touched or unknown stops, and missing checks continue to block QQQ.');
