// Synthetic evidence only: invoke the actual QQQ and shared receipt validators.
const assert=require('node:assert/strict');
require('tsx/cjs');
const {buildR6TemporaryQqqReview,recordR6TemporaryQqqFill}=require('../lib/r6TemporaryQqq');
const {verifiedC1OpeningPriceBasis}=require('../lib/c1OpeningPriceBasis');
const now=new Date('2026-12-31T15:00:00.000Z'),source='2026-12-30',session='2026-12-31',stamp='2026-12-31T14:59:30.000Z';
const account={revision:0},decision={current:true,sourceSessionDate:source,strategyCash:90,executableCash:90,positions:[{symbol:'AAA',shares:7,reviewRules:[{closeDate:source,close:30}]}]};
const quote={symbol:'QQQ',date:session,open:20,adjusted:true,observedAt:stamp,validUntil:'2026-12-31T15:09:30.000Z'};
const receipt={observedAt:stamp,membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true};
const input={account,decision,priorClose:{symbol:'QQQ',date:source,close:20,adjusted:true},openingQuote:quote,openingReceipt:receipt,openingDate:session,nextReviewOpeningDate:'2027-01-06',now,stockReviewReady:true,allocationRiskEvidence:{verified:true,triggered:false,allocations:[],limitPct:12}};
const build=(patch={})=>buildR6TemporaryQqqReview({...input,...patch});
const revision={symbol:'AAA',savedClose:30,observedBar:{date:source,open:30,high:31,low:29,close:30.01},rechecked:true,accountTreatment:'preserved-recorded-basis'};
const common={sourceSessionDate:source,observedAt:stamp,provider:'FMP',endpoint:'historical-price-eod/dividend-adjusted',originalInputsPreserved:true,recordedAccountReplayPreserved:true,revisions:[revision]};
const review2={contract:'c1-verified-opening-price-review-v2',...common,identicalOpeningPlan:true,identicalCurrentPricePlan:true};
const changedEntries={originalReviewCount:1,revisedReviewCount:2,protectedReviewsIdentical:true,identicalEntryReviews:false,nonAuthorizingReviewDifferenceCount:1,orderingOnly:false};
const equalEntries={originalReviewCount:1,revisedReviewCount:1,protectedReviewsIdentical:true,identicalEntryReviews:true,nonAuthorizingReviewDifferenceCount:0,orderingOnly:false};
const comparison={contract:'c1-opening-trading-authority-v1',opening:changedEntries,currentPrice:equalEntries};
const review3={contract:'c1-verified-opening-price-review-v3',...common,identicalOpeningTradingAuthority:true,identicalCurrentPriceTradingAuthority:true,entryReviewComparison:comparison};
const policy={protectedPurchaseBlocksIdentical:true,otherPolicyAndPlanFieldsIdentical:true,sourceAndCurrentEvidenceComplete:true,originalCount:1,revisedCount:2,nonAuthorizingDifferenceCount:1};
const review4={...review3,contract:'c1-verified-opening-price-review-v4',policyBlockComparison:{contract:'c1-opening-background-policy-comparison-v1',opening:policy,currentPrice:{...policy,revisedCount:1,nonAuthorizingDifferenceCount:0}}};
const revised=proof=>({...receipt,previousAdjustedClosesUnchanged:false,priceBasisReview:proof});
const unchanged=build();assert.equal(unchanged.status,'actionable');assert.equal(unchanged.action,'buy-at-open');assert.equal(unchanged.shares,2);assert.equal(unchanged.brokerageExecutionAuthorized,false);
for(const proof of [review2,review3,review4]){
 const accepted=revised(proof);assert.equal(verifiedC1OpeningPriceBasis(accepted),true);
 // Exact same quantity, caps, expiry, plan ID and economics as unchanged evidence.
 assert.deepEqual(build({openingReceipt:accepted}),unchanged,proof.contract);
}
const fail=(patch,label)=>{const result=build(patch);assert.equal(result.status,'waiting',label);assert.equal(result.openingPriceVerified,false,label);assert.equal(result.action,undefined,label);assert.equal(result.brokerageExecutionAuthorized,false,label);return result;};
assert.match(fail({openingReceipt:revised({...review2,revisions:[{...revision,symbol:'QQQ'}]})},'QQQ revision').reason,/QQQ’s own prior closing price changed/);
for(const [name,proof] of [
 ['wrong source',{...review2,sourceSessionDate:'2026-12-29'}],['wrong receipt time',{...review2,observedAt:'2026-12-31T14:59:00.000Z'}],
 ['no parity',{...review2,identicalCurrentPricePlan:false}],['empty revisions',{...review2,revisions:[]}],
 ['null revision',{...review2,revisions:[null]}],['unknown symbol',{...review2,revisions:[{...revision,symbol:undefined}]}],
 ['duplicate revision',{...review2,revisions:[revision,revision]}],['unrechecked',{...review2,revisions:[{...revision,rechecked:false}]}],
 ['bad bar date',{...review2,revisions:[{...revision,observedBar:{...revision.observedBar,date:'2026-12-29'}}]}],
 ['bad bar',{...review2,revisions:[{...revision,observedBar:{...revision.observedBar,high:1}}]}],
 ['legacy proof',{...review2,contract:'c1-unexposed-opening-price-review-v1',unexposedAccountHistory:true}],
 ['bad v3',{...review3,identicalCurrentPriceTradingAuthority:false}],
 ['bad v4',{...review4,policyBlockComparison:{...review4.policyBlockComparison,opening:{...policy,sourceAndCurrentEvidenceComplete:false}}}]
])fail({openingReceipt:revised(proof)},name);
const accepted=revised(review2);
fail({openingReceipt:{...accepted,membershipCheckedTwice:false}},'membership not verified');
fail({openingReceipt:null},'missing receipt');
fail({openingQuote:null,openingReceipt:accepted},'missing QQQ');
fail({openingQuote:{...quote,observedAt:'2026-12-31T14:58:00.000Z'},openingReceipt:accepted},'120-second age boundary');
fail({openingQuote:{...quote,observedAt:'2026-12-31T15:00:01.000Z'},openingReceipt:accepted},'future quote');
fail({openingQuote:{...quote,validUntil:now.toISOString()},openingReceipt:accepted},'expired quote');
fail({openingQuote:{...quote,date:'2026-12-30'},openingReceipt:accepted},'wrong-session quote');
fail({openingQuote:{...quote,adjusted:false},openingReceipt:accepted},'wrong price units');
fail({now:new Date('2026-12-31T21:00:00.000Z'),openingReceipt:accepted},'closed session');
for(const patch of [{stockReviewReady:false},{stockSalesOutstanding:true},{stockActionsOutstanding:true},{nextReviewOpeningDate:session},{nextReviewOpeningDate:'2027-01-04'},{decision:{...decision,strategyCash:25,executableCash:25}},{newEntriesEnabled:false}]){
 const result=build({openingReceipt:accepted,...patch});assert.equal(result.status,'blocked');assert.equal(result.action,undefined);
}
// With an existing temporary lot, revised non-QQQ evidence does not change
// protective decisions or the existing manual receipt behavior.
const ticket={id:'test-buy',planId:unchanged.planId,symbol:'QQQ',side:'buy',shares:unchanged.shares,price:20,fee:0,executedAt:now.toISOString()};
const saved=recordR6TemporaryQqqFill({account,ticket,review:unchanged,expectedRevision:0,now});
const held={account:saved,openingQuote:{...quote,open:17.99}};
const stop=build(held);assert.equal(stop.action,'sell-at-open');assert.deepEqual(build({...held,openingReceipt:accepted}),stop);
const allocation={account:saved,allocationRiskEvidence:{verified:true,triggered:true,allocations:[],limitPct:12}};
assert.equal(build(allocation).action,'sell-at-open');assert.deepEqual(build({...allocation,openingReceipt:accepted}),build(allocation));
const qqqRevised=build({...held,openingReceipt:revised({...review2,revisions:[{...revision,symbol:'QQQ'}]})});
assert.equal(qqqRevised.openingPriceVerified,false);assert.notEqual(qqqRevised.action,'sell-at-open');
assert.equal(recordR6TemporaryQqqFill({account:saved,ticket,review:unchanged,expectedRevision:1,now}),saved);
console.log('PASS: accepted non-QQQ price-basis revisions preserve exact QQQ entry and protection; invalid or stale evidence and all other entry gates remain blocked.');
