const assert=require('node:assert/strict');
require('tsx/cjs');
const {buildR6TemporaryQqqReview,recordR6TemporaryQqqFill,r6TemporaryQqqPosition,r6TemporaryQqqCashFlow,r6TemporaryQqqAllocationLoss,R6_TEMPORARY_QQQ_ATTRIBUTION}=require('../lib/r6TemporaryQqq');
const {c1AccountCashAvailability}=require('../lib/c1BrokerageCash');
const stage2EntryInverse=require('./c1-qqq-entry-stage2-inverse.cjs');
const executionViewSource=require('node:fs').readFileSync(require('node:path').join(__dirname,'../lib/c1AccountExecutionView.js'),'utf8');
assert.match(executionViewSource,/newEntriesEnabled\s*:\s*true/,'the production account-execution binding enables the fully gated QQQ entry path');
const now='2026-12-23T15:00:00.000Z';
const base={contract:'c1-account-decision-v1',current:true,sourceSessionDate:'2026-12-22',strategyCash:90,executableCash:90,positions:[{symbol:'AAA',shares:7,reviewRules:[{closeDate:'2026-12-22',close:30}]}]};
const priorClose={date:'2026-12-22',symbol:'QQQ',close:20,adjusted:true};
const quote={date:'2026-12-23',symbol:'QQQ',open:20,adjusted:true,observedAt:'2026-12-23T14:59:00.000Z',validUntil:'2026-12-23T15:09:00.000Z'};
const receipt={observedAt:quote.observedAt,membershipCheckedTwice:true,previousAdjustedClosesUnchanged:true};
const safeRisk={verified:true,triggered:false,allocations:[],limitPct:12};
const triggeredRisk={verified:true,triggered:true,allocations:[],limitPct:12};
const build=(patch={})=>buildR6TemporaryQqqReview({account:{revision:0},decision:base,priorClose,openingQuote:quote,openingReceipt:receipt,openingDate:'2026-12-23',nextReviewOpeningDate:'2026-12-29',now,stockReviewReady:true,allocationRiskEvidence:safeRisk,...patch});

// A verified cash-rich close generates one whole-share manual QQQ suggestion;
// sizing honors the one-third cap, the 10% cash buffer and cost allowance.
const entry=build();
assert.equal(entry.status,'actionable');assert.equal(entry.action,'buy-at-open');assert.equal(entry.shares,2);
assert(entry.estimatedSpend<=entry.maxSpend);assert(entry.cashBufferAfter>=entry.priorClosingEquity*.10-0.01);
assert.deepEqual(entry.attributionWeights,R6_TEMPORARY_QQQ_ATTRIBUTION);assert.equal(entry.brokerageExecutionAuthorized,false);
const stagedEntry=build({newEntriesEnabled:false});assert.equal(stagedEntry.status,'blocked');assert.equal(stagedEntry.action,undefined);
assert.match(stagedEntry.reason,/rollback-compatible QQQ exit release/,'stage one blocks only new entries until the rollback target can protect a temporary position');
const executionViewSource=require('node:fs').readFileSync(require('node:path').join(__dirname,'../lib/c1AccountExecutionView.js'),'utf8');
assert.match(executionViewSource,/newEntriesEnabled\\s*:\\s*true/,'production account-execution binding enables Stage 2 only after Stage 1');
const exitCapableSource=stage2EntryInverse.restore('lib/c1AccountExecutionView.js',executionViewSource);
assert.match(exitCapableSource,/newEntriesEnabled:false/,'exact Stage 2 inverse reconstructs the deployed Stage 1 exit-capable binding');
assert.equal(stage2EntryInverse.restore('lib/c1AccountExecutionView.js',exitCapableSource),exitCapableSource,'Stage 1 source remains unchanged');
const tamperedStage2=executionViewSource+'\\n/* unrelated source change */\\n';
assert.equal(stage2EntryInverse.restore('lib/c1AccountExecutionView.js',tamperedStage2),tamperedStage2,'unknown source changes cannot receive the Stage 1 inverse');

const account={contract:'c1-private-account-v1',revision:0};
const buy={id:'buy-1',planId:entry.planId,symbol:'QQQ',side:'buy',shares:2,price:20.01,fee:.25,executedAt:'2026-12-23T15:00:00.000Z'};
const opened=recordR6TemporaryQqqFill({account,ticket:buy,review:entry,expectedRevision:0,now:new Date(now)});
assert.equal(opened.revision,1);assert.equal(opened.r6TemporaryQqq.fills.length,1);
assert.deepEqual(r6TemporaryQqqPosition(opened.r6TemporaryQqq).attributionShares,[0.5,1,0.5], 'whole-share broker lots retain exact 25/50/25 notional attribution internally');
assert.equal(r6TemporaryQqqCashFlow(opened.r6TemporaryQqq),-40.27);
assert.equal(c1AccountCashAvailability({account:{},strategyCash:1534.5299999999997,now:new Date(now)}).actualCash,1534.5299999999997,
 'accounts without a recorded temporary QQQ fill retain the exact pre-existing cash representation');
assert.equal(c1AccountCashAvailability({account:opened,strategyCash:90,now:new Date(now)}).actualCash,49.73,
 'recorded temporary QQQ costs are reflected once in available R6 cash');
assert.equal(opened.r6TemporaryQqq.fills[0].referencePrice,20,'saved QQQ entry retains the adjusted price reference used for subsequent returns');
const savedReview=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},
 priorClose:{date:'2026-12-23',symbol:'QQQ',close:20,adjusted:true},openingQuote:{...quote,date:'2026-12-24',observedAt:'2026-12-24T14:59:00.000Z',validUntil:'2026-12-24T15:09:00.000Z'},
 openingReceipt:{...receipt,observedAt:'2026-12-24T14:59:00.000Z'},openingDate:'2026-12-24',now:new Date('2026-12-24T15:00:00.000Z')});
assert.equal(savedReview.lastRecordedFill.id,buy.id);assert.equal(savedReview.lastRecordedFill.price,buy.price,'uncertain-response recovery exposes the complete exact saved fill facts');
assert.equal(savedReview.priorAvailableCash,49.73,'QQQ purchase principal and fees reduce R6 cash available for later temporary sizing exactly once');
assert.equal(recordR6TemporaryQqqFill({account:opened,ticket:buy,review:entry,expectedRevision:1,now:new Date(now)}),opened,'lost response duplicate is idempotent');
assert.throws(()=>recordR6TemporaryQqqFill({account:opened,ticket:{...buy,price:30.02},review:entry,expectedRevision:1,now:new Date(now)}),/already saved with different details/);
assert.throws(()=>recordR6TemporaryQqqFill({account:opened,ticket:{...buy,id:'buy-2'},review:entry,expectedRevision:0,now:new Date(now)}),/Account changed/,'duplicate submission with stale revision is rejected');

// A genuine 10% stop is based on the actual entry price and sells only the
// remaining temporary lot. Stock sales and required purchase-review timing block entry.
const stop=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},priorClose:{date:'2026-12-23',symbol:'QQQ',close:17.99,adjusted:true},
 openingQuote:null,openingReceipt:null,openingDate:'2026-12-24',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-24T14:00:00.000Z'),stockReviewReady:true,newEntriesEnabled:false});
assert.equal(stop.status,'action-required');assert.equal(stop.action,'sell-next-open');assert.equal(stop.shares,2);
const allocationLoss=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},
 priorClose:{date:'2026-12-23',symbol:'QQQ',close:17.59,adjusted:true},openingQuote:null,openingReceipt:null,
 openingDate:'2026-12-24',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-24T14:00:00.000Z'),allocationRiskEvidence:triggeredRisk});
assert.equal(allocationLoss.allocationLossTriggered,true);assert.match(allocationLoss.reason,/allocation-loss control/);
const notAnAllocationLoss=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},
 priorClose:{date:'2026-12-23',symbol:'QQQ',close:17.59,adjusted:true},openingQuote:null,openingReceipt:null,
 openingDate:'2026-12-24',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-24T14:00:00.000Z'),allocationRiskEvidence:safeRisk});
assert.equal(notAnAllocationLoss.allocationLossTriggered,false,'QQQ price drawdown is not misclassified as the R6 portfolio allocation-loss control');
const cannotVerifyAllocationLoss=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},
 priorClose:{date:'2026-12-23',symbol:'QQQ',close:20,adjusted:true},openingQuote:null,openingReceipt:null,
 openingDate:'2026-12-24',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-24T14:00:00.000Z'),allocationRiskEvidence:{verified:false,reason:'missing sleeve evidence'}});
assert.equal(cannotVerifyAllocationLoss.status,'blocked');assert.equal(cannotVerifyAllocationLoss.action,null);
const stopDespiteMissingPortfolioEvidence=build({account:opened,ledger:opened.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2026-12-23'},
 priorClose:{date:'2026-12-23',symbol:'QQQ',close:17.99,adjusted:true},openingQuote:null,openingReceipt:null,
 openingDate:'2026-12-24',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-24T14:00:00.000Z'),allocationRiskEvidence:{verified:false,reason:'missing sleeve evidence'}});
assert.equal(stopDespiteMissingPortfolioEvidence.action,'sell-next-open','missing allocation evidence cannot suppress the independently verified 10% protective exit');

// The actual 12% control uses each existing R6 sleeve high-water and adds
// QQQ through the exact internal 25/50/25 attribution. It does not use the
// QQQ entry-price drop as a substitute for a portfolio allocation trigger.
const daily=[{date:'2026-12-23',prices:[{symbol:'QQQ',close:20,adjusted:true}]}];
const plan={sourceSessionDate:'2026-12-23',riskBySleeve:Object.fromEntries(['base','cooldown15','sector40'].map(id=>[id,{highWater:100}])),
 openingBooks:Object.fromEntries(['base','cooldown15','sector40'].map(id=>[id,{cash:id==='base'?80:100,positions:{}}]))};
const currentPrices={QQQ:{open:20,adjusted:true}};
const sleeveLoss=r6TemporaryQqqAllocationLoss({ledger:opened.r6TemporaryQqq,plan,sessions:daily,currentPrices,currentDate:'2026-12-24'});
assert.equal(sleeveLoss.verified,true);assert.equal(sleeveLoss.triggered,true);assert.equal(sleeveLoss.allocations[0].triggered,true);
const noSleeveEvidence=r6TemporaryQqqAllocationLoss({ledger:opened.r6TemporaryQqq,plan:{...plan,riskBySleeve:{base:{highWater:100}}},sessions:daily,currentPrices,currentDate:'2026-12-24'});
assert.equal(noSleeveEvidence.verified,false,'missing allocation references fail closed');
const missingQqqHistory=r6TemporaryQqqAllocationLoss({ledger:opened.r6TemporaryQqq,plan,sessions:[{date:'2026-12-23',prices:[]}],currentPrices,currentDate:'2026-12-24'});
assert.equal(missingQqqHistory.verified,false,'missing adjusted QQQ history fails closed');
const blocked=build({stockSalesOutstanding:true});assert.equal(blocked.status,'blocked');assert.match(blocked.reason,/stock actions/);
const stockBuyPriority=build({stockActionsOutstanding:true});assert.equal(stockBuyPriority.status,'blocked');assert.match(stockBuyPriority.reason,/stock actions/,'pending stock buys also take priority over temporary QQQ sizing');

// December 28 is the required manual sale deadline before the December 29 review.
const saleReview=build({account:opened,ledger:opened.r6TemporaryQqq,priorClose:{date:'2026-12-24',symbol:'QQQ',close:31,adjusted:true},openingQuote:null,
 openingReceipt:null,openingDate:'2026-12-28',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-28T19:00:00.000Z'),newEntriesEnabled:false});
assert.equal(saleReview.status,'action-required');assert.equal(saleReview.action,'sell-at-close');assert.equal(saleReview.shares,2);
const sale={id:'sale-1',planId:saleReview.planId,symbol:'QQQ',side:'sell',shares:1,price:31.10,fee:.02,executedAt:'2026-12-28T21:00:00.000Z'};
const partial=recordR6TemporaryQqqFill({account:opened,ticket:sale,review:saleReview,expectedRevision:opened.revision,now:new Date('2026-12-28T21:00:00.000Z')});
assert.equal(r6TemporaryQqqPosition(partial.r6TemporaryQqq).shares,1,'partial QQQ sale leaves the exact remaining lot');
assert.deepEqual(r6TemporaryQqqPosition(partial.r6TemporaryQqq).attributionShares.reduce((n,x)=>n+x,0),1);
assert.equal(partial.r6TemporaryQqq.fills.at(-1).id,sale.id,'rollback-compatible stage-one code can still record an owner-confirmed exit');
assert.throws(()=>recordR6TemporaryQqqFill({account:opened,ticket:{...sale,id:'late-sale',executedAt:'2026-12-28T21:01:00.000Z'},review:saleReview,expectedRevision:opened.revision,now:new Date('2026-12-28T21:01:00.000Z')}),/regular-session QQQ fill/,'a fill after the regular close cannot be represented as a closing sale');
const missed=build({account:opened,ledger:opened.r6TemporaryQqq,priorClose:{date:'2026-12-28',symbol:'QQQ',close:31,adjusted:true},openingQuote:null,
 openingReceipt:null,openingDate:'2026-12-28',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-28T21:01:00.000Z')});
assert.equal(missed.action,'overdue-exit');assert.match(missed.reason,/not recorded by the close/);

// A recorded stop starts a 15-session reentry block. The block remains active
// through session 15 and expires before session 16, including the Christmas
// and New Year market holidays.
const stoppedSale={id:'stop-sale',planId:stopDespiteMissingPortfolioEvidence.planId,symbol:'QQQ',side:'sell',shares:2,price:18,fee:.02,executedAt:'2026-12-24T15:00:00.000Z'};
const stopClosed=recordR6TemporaryQqqFill({account:opened,ticket:stoppedSale,review:stopDespiteMissingPortfolioEvidence,expectedRevision:opened.revision,now:new Date('2026-12-24T15:00:00.000Z')});
assert.equal(stopClosed.r6TemporaryQqq.stopTriggeredDate,'2026-12-24');
const cooldownReview=build({account:stopClosed,ledger:stopClosed.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2027-01-19'},
 priorClose:{date:'2027-01-19',symbol:'QQQ',close:20,adjusted:true},openingQuote:{...quote,date:'2027-01-20',observedAt:'2027-01-20T14:59:00.000Z',validUntil:'2027-01-20T15:09:00.000Z'},
 openingReceipt:{...receipt,observedAt:'2027-01-20T14:59:00.000Z'},openingDate:'2027-01-20',nextReviewOpeningDate:'2027-02-01',now:new Date('2027-01-20T15:00:00.000Z')});
assert.equal(cooldownReview.status,'actionable','QQQ reentry becomes eligible after the 15th following trading session');
const stillCooldown=build({account:stopClosed,ledger:stopClosed.r6TemporaryQqq,decision:{...base,sourceSessionDate:'2027-01-19'},
 priorClose:{date:'2027-01-19',symbol:'QQQ',close:20,adjusted:true},openingQuote:{...quote,date:'2027-01-19',observedAt:'2027-01-19T14:59:00.000Z',validUntil:'2027-01-19T15:09:00.000Z'},
 openingReceipt:{...receipt,observedAt:'2027-01-19T14:59:00.000Z'},openingDate:'2027-01-19',nextReviewOpeningDate:'2027-01-29',now:new Date('2027-01-19T15:00:00.000Z')});
assert.equal(stillCooldown.status,'blocked');assert.match(stillCooldown.reason,/15 trading sessions/);

// Exact review-day and preceding-day entry blocks, stale/cross-day quotes,
// unresolved sales, and insufficient post-cost cash all fail closed.
const reviewDay=build({decision:{...base,sourceSessionDate:'2026-12-28'},openingDate:'2026-12-29',nextReviewOpeningDate:'2026-12-29',now:new Date('2026-12-29T15:00:00.000Z'),
 priorClose:{date:'2026-12-28',symbol:'QQQ',close:30,adjusted:true},openingQuote:{...quote,date:'2026-12-29',observedAt:'2026-12-29T14:59:00.000Z',validUntil:'2026-12-29T15:09:00.000Z'},
 openingReceipt:{...receipt,observedAt:'2026-12-29T14:59:00.000Z'}});
assert.equal(reviewDay.status,'blocked');assert.match(reviewDay.reason,/scheduled stock-review day/);
const preceding=build({nextReviewOpeningDate:'2026-12-24'});assert.equal(preceding.status,'blocked');assert.match(preceding.reason,/immediately before/);
const insufficient=build({decision:{...base,strategyCash:25,executableCash:25}});assert.equal(insufficient.status,'blocked');
const stale=build({openingQuote:{...quote,observedAt:'2026-12-23T14:55:00.000Z'}});assert.equal(stale.status,'waiting');
const closed=build({now:new Date('2026-12-23T21:00:30.000Z')});assert.equal(closed.status,'waiting');assert.match(closed.reason,/open regular session/);
assert.throws(()=>r6TemporaryQqqPosition({contract:'wrong'}),/integrity|unsupported/);
console.log('PASS: QQQ manual entry and actual-fill ledger, 25/50/25 attribution, whole-share sizing, 10% stop, existing sleeve-based 12% allocation-loss control, pre-review close deadline, partial/missed sales, idempotence and fail-closed evidence cases.');
