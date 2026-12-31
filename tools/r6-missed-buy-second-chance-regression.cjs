const assert=require('node:assert/strict');
const loader=require('./research-module-loader.cjs').createResearchModuleLoader();
const {buildR6MissedBuySecondChanceRecordingPlan,validateR6MissedBuySecondChanceFill}=loader.load('lib/r6MissedBuySecondChanceRecord.js');
const now=new Date('2026-12-31T15:00:00.000Z');
const account={contract:'c1-private-account-v1',revision:7};
const decision={revision:7,sourceSessionDate:'2026-12-30'};
const intent={contract:'r6-missed-buy-second-chance-intent-v1',id:'intent-1',symbol:'FAKE',sleeve:'base',state:'MANUAL_ONLY',tradeAuthorized:false,recordingOnly:true,
 laterReviewDate:'2026-12-31',originalSourceDate:'2026-12-28',originalOpeningDate:'2026-12-29',originalOpeningPrice:99,
 originalApprovedShares:20,freshShares:10,allInCents:9900,accountRevision:7};
const openingPlan={contract:'c1-actual-account-opening-plan-v1',date:'2026-12-31',sourceSessionDate:'2026-12-30',providerVerified:true,
 observedAt:'2026-12-31T14:59:30.000Z',sourceReceipt:{observedAt:'2026-12-31T14:59:30.000Z'},openingBooks:{base:{positions:{},cash:10000}},
 orders:[]};
const plan=buildR6MissedBuySecondChanceRecordingPlan({openingPlan,intent,decision,now});
assert.equal(plan.recordingOnly,true);assert.equal(plan.providerVerified,false);assert.equal(plan.orders.length,1);
assert.equal(plan.orders[0].id,'r6-missed-buy:intent-1');assert.equal(plan.orders[0].manualOnly,true);
const ticket={id:'fill-1',planId:'r6-missed-buy:intent-1',intentId:'intent-1',symbol:'FAKE',side:'buy',shares:4,price:98.5,fee:1,executedAt:'2026-12-31T14:59:40.000Z'};
const valid=validateR6MissedBuySecondChanceFill({intent,account,opening:{date:'2026-12-31',observedAt:'2026-12-31T14:59:30.000Z'},decision,ticket,now});
assert.equal(valid.status,'READY_FOR_MANUAL_RECHECK');
for(const [name,patch] of Object.entries({
 'above original ceiling':{price:99.01},
 'wrong intent':{intentId:'other'},
 'new order authority':{recordingReason:'buy'},
 'later date mismatch':{executedAt:'2027-01-04T14:59:40.000Z'}
})){assert.throws(()=>validateR6MissedBuySecondChanceFill({intent,account,opening:{date:'2026-12-31',observedAt:'2026-12-31T14:59:30.000Z'},decision,ticket:{...ticket,...patch},now}),name);}
assert.throws(()=>buildR6MissedBuySecondChanceRecordingPlan({openingPlan:{...openingPlan,orders:[{symbol:'FAKE',side:'buy',shares:1,id:'ordinary'}]},intent,decision,now}),/current checked purchase/);
console.log('PASS: later-date missed-buy recording plan is manual-only, exact-intent-bound, price-capped, duplicate-safe by identity, and never an order submission.');
