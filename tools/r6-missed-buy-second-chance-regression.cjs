const assert=require('node:assert/strict');
const loader=require('./research-module-loader.cjs').createResearchModuleLoader();
const {createR6MissedBuySecondChanceIntent,validateR6MissedBuySecondChanceIntent,r6MissedBuyCandidateIdentity}=loader.load('lib/r6MissedBuySecondChance.js');
const now=new Date('2026-12-31T15:00:00.000Z');
const candidate={symbol:'FAKE',sourceDate:'2026-12-28',openingDate:'2026-12-29',expiresAtOpening:'2027-01-06',issuedAt:'2026-12-29T14:40:00.000Z',originalOpeningPrice:100,originalApprovedShares:20,issuanceIdentity:'a'.repeat(64),nativeOpeningIdentity:'b'.repeat(64),formationIdentity:'c'.repeat(64)};
const account={contract:'c1-private-account-v1',revision:7};
const decision={current:true,revision:7,sourceSessionDate:'2026-12-30'};
const opening={date:'2026-12-31',observedAt:'2026-12-31T14:59:30.000Z',prices:[{symbol:'FAKE',open:99,observedPrice:99}],nativeQuotes:[{symbol:'FAKE',date:'2026-12-31',asOf:'2026-12-31',open:99,close:99.2,low:98.5,nativeQualified:true,nativeUnitsQualified:true,tradeObserved:true,sourceObservedAt:'2026-12-31T14:59:30.000Z'}]};
const flags={};for(const key of ['currentAccountComplete','zeroFillReconciled','noPendingOrders','cooldownClear','allocationRiskClear','sectorIssuerLimitsClear','stockCapacityClear','noConfirmedExitConflict','noSameDayStockSales','noSameDayFundAction','companyEventClear','indexMembershipCurrent','currentRiskReviewComplete','qqqBufferClear','coreImpactClear'])flags[key]=true;
const evidence={contract:'r6-missed-buy-server-evidence-v1',complete:true,accountRevision:7,symbol:'FAKE',session:'2026-12-31',sourceSessionDate:'2026-12-30',currentQuoteFresh:true,currentEventClear:true,interveningDailyEvidence:[{date:'2026-12-30',symbol:'FAKE',rank:2,member:true,evidenceComplete:true,stockReturnCents:100,spyReturnCents:50,sellRuleTrendClear:true,sellRulePriceClear:true,lowCents:9850}],allocation:{complete:true,freshAllowedShares:20,freshShares:10,allInCents:9900,executableCashCents:1_000_000,qqqBufferCents:0},...flags};
const base={candidate,account,decision,opening,openingPlan:{providerVerified:true,date:'2026-12-31',sourceSessionDate:'2026-12-30'},serverEvidence:evidence,now};
const pending=createR6MissedBuySecondChanceIntent(base);assert.equal(pending.status,'NEEDS_OWNER_CONFIRMATION');assert.equal(pending.tradeAuthorized,false);
const confirmation={candidateIdentity:r6MissedBuyCandidateIdentity(candidate),accountRevision:7,noFillConfirmed:true,noPendingOrderConfirmed:true,confirmedAt:'2026-12-31T14:58:00.000Z'};
const ready=createR6MissedBuySecondChanceIntent({...base,confirmation});assert.equal(ready.status,'READY_FOR_MANUAL_RECHECK');assert.equal(ready.intent.state,'MANUAL_ONLY');assert.equal(ready.intent.tradeAuthorized,false);assert.equal(ready.intent.laterReviewDate,'2026-12-31');assert.equal(ready.intent.originalOpeningDate,'2026-12-29');
assert.equal(validateR6MissedBuySecondChanceIntent({intent:ready.intent,account,opening,now}).status,'READY_FOR_MANUAL_RECHECK');
for(const [name,patch] of Object.entries({
 'wrong candidate confirmation':{confirmation:{...confirmation,candidateIdentity:'x'.repeat(64)}},
 'wrong revision':{confirmation:{...confirmation,accountRevision:8}},
 'partial fill confirmation':{confirmation:{...confirmation,noFillConfirmed:false}},
 'pending order confirmation':{confirmation:{...confirmation,noPendingOrderConfirmed:false}},
 'stale quote':{opening:{...opening,observedAt:'2026-12-31T14:55:00.000Z'}},
 'above ceiling':{serverEvidence:{...evidence,allocation:{...evidence.allocation,allInCents:10001}}},
 'weak intervening':{serverEvidence:{...evidence,interveningDailyEvidence:[{...evidence.interveningDailyEvidence[0],sellRuleTrendClear:false}]}},
 'rank dropped':{serverEvidence:{...evidence,interveningDailyEvidence:[{...evidence.interveningDailyEvidence[0],rank:7}]}},
 'cash short':{serverEvidence:{...evidence,allocation:{...evidence.allocation,executableCashCents:10}}}
})){const result=createR6MissedBuySecondChanceIntent({...base,...patch});assert.notEqual(result.status,'READY_FOR_MANUAL_RECHECK',name);}
const tampered={...ready.intent,accountRevision:8};assert.equal(validateR6MissedBuySecondChanceIntent({intent:tampered,account,opening,now}).status,'WAIT');
console.log('PASS: second-chance intent requires server-bound evidence and explicit owner no-fill/no-pending confirmation; remains manual-only.');
