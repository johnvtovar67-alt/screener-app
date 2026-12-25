import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {forwardEvidence,changedProposals} from '../lib/r6ForwardEvidence.js';

const sourceDate='2026-12-18', date='2026-12-21', sourceSessionDate=sourceDate;
const signed=(body,name='fingerprint')=>({...body,[name]:createHash('sha256').update(JSON.stringify(body)).digest('hex')});
const q5={ordinarySymbols:['AAA','BBB','CCC'],reserve:{symbol:'DDD',replaced:'CCC',rank:5}};
const targets=['AAA','BBB','DDD'];
const f=signed({sourceDate,openingDate:date,review:{targetSymbols:targets,reviewComplete:true,q5}});
const d=signed({sourceDate,openingDate:date,FSealSHA256:f.fingerprint,positiveDIntentTickerBlocks:['BBB','OTHER']});
const weeklyState=signed({FSeals:[f],DSeals:[d]}, 'stateSHA256');
const weeklyPolicy={sourceDate,FSealSHA256:f.fingerprint,targets,q5,nextScheduledOpeningDate:'2026-12-29',
  lastCompletedMembership:{sourceDate,targets,FSealSHA256:f.fingerprint}};
const buy={id:'private-order-34',date,sleeve:'base',side:'buy',symbol:'DDD',reason:'Buy',shares:3,
  fullWeeklyPurchase:{FIntent:{openingDate:date,sourceDate,symbol:'DDD',sleeve:'base'}}};
const add={...buy,id:'buyAAA',symbol:'AAA',fullWeeklyPurchase:undefined};
const sell={...buy,id:'sellXYZ',side:'sell',symbol:'XYZ',reason:'weekly-native-weight-trim',fullWeeklyPurchase:undefined};
const stop={...sell,id:'stopXYZ',condition:'stop-triggered',reason:'initial-stop',estimatedPrice:12};
const orders=[buy,add,sell,stop];
const blocked={symbol:'BBB',sleeve:'sector40',side:'buy',shares:3,blockReason:'account-stock-cooldown'};
const openingBooks={base:{positions:{XYZ:{shares:6},AAA:{shares:2},SECRET:{shares:22191}}}};
const openingPlan={date,sourceSessionDate,orders,openingBooks,providerVerified:true,blockedOrders:[blocked],
  actionBlockedOrders:[blocked],entryReviews:[{...blocked,reason:blocked.blockReason}],
  researchFullWeeklyConstruction:{FSeal:f,DSeal:d}};
const issued={date,sourceSessionDate,recordingPlan:{...openingPlan,orders:[],recordingOnly:true},
  providerVerified:true,capacities:[{order:buy},{order:add}]};
const manualRecommendations={date,sourceSessionDate,status:'ready',orders,
  accountActions:[{symbol:'ZZZ',side:'sell',allocationBreakdown:[{sleeve:'sector40',shares:7,reason:'verified-current-stop'}]}]};
const view={weeklyPolicy,openingPlan,manualRecommendations};
const fill={id:'private-fill-id',orderId:'recording',symbol:'DDD',side:'buy',price:2,shares:1,fee:0,executedAt:date+'T16:00:00Z'};
const recorded={...openingPlan,orders:[{...buy,id:'recording',issuedOrderId:buy.id,recordingOnly:true,reason:'recorded-issued-buy'}]};
const account={weeklyState,ownerSyncKey:'never-publish',issuedC1Entries:[issued,issued],
  records:[{date,executionEvidence:recorded,fills:[fill]}],intradayActivity:{date,plan:recorded,fills:[fill]}};
const before=JSON.stringify({view,account});
const all=forwardEvidence({view,account});
assert.equal(JSON.stringify({view,account}),before);
assert.deepEqual(forwardEvidence({view,account,observedAt:new Date()}),all);
assert.equal(all.length,new Set(all.map(row=>row.id)).size);
assert.ok(all.every(row=>row.date===date && row.sourceDate===sourceDate));
assert.doesNotMatch(JSON.stringify(all),/SECRET|never-publish|private-|openingBooks|executionEvidence|22191|OTHER/);
assert.equal(all.filter(e=>e.kind==='target').length,3);
assert.equal(all.filter(e=>e.kind==='target'&&e.role==='ordinary').length,2);
assert.equal(all.filter(e=>e.kind==='buy'&&e.status==='issued').length,2);
assert.equal(all.filter(e=>e.kind==='conditional'&&e.status==='issued').length,1);
assert.equal(all.find(e=>e.kind==='sell'&&e.symbol==='XYZ').fraction,0.5);
assert.equal(all.find(e=>e.kind==='sell'&&e.symbol==='ZZZ').status,'issued');
assert.equal(all.find(e=>e.kind==='buy'&&e.symbol==='AAA').action,'add');
assert.equal(all.filter(e=>e.kind==='blocked'&&e.sleeve==='sector40').length,1);
assert.equal(all.find(e=>e.symbol==='CCC').status,'blocked');
assert.equal(all.filter(e=>e.kind==='fill').length,1);
const recordedFill=all.find(e=>e.kind==='fill');
assert.equal(recordedFill.role,'reserve');
assert.equal(recordedFill.orderId,all.find(e=>e.kind==='buy'&&e.symbol==='DDD').orderId);
const restored=forwardEvidence({account});
for (const row of restored.filter(r=>r.status==='issued'||r.kind==='target')) assert.ok(all.some(e=>e.id===row.id));
assert.ok(!restored.some(e=>e.kind==='sell'&&e.status==='issued'));
assert.deepEqual(forwardEvidence({}),[]);
assert.equal(forwardEvidence({view:{weeklyPolicy}}).filter(e=>e.kind==='target').length,3);
assert.ok(!forwardEvidence({view:{...view,manualRecommendations:{status:'waiting'}}}).some(e=>e.status==='issued'));
const edited={...manualRecommendations,orders:[{...buy,shares:1}]};
const changed=forwardEvidence({view:{...view,manualRecommendations:edited},account});
assert.ok(changed.some(e=>e.status==='superseded'&&e.symbol==='DDD'));
assert.ok(changed.some(e=>e.status==='no-longer-listed'&&e.symbol==='AAA'));
assert.equal(new Set(changed.filter(e=>e.kind==='buy'&&e.symbol==='DDD').map(e=>e.proposalId)).size,1);
assert.ok(!changed.some(e=>e.status==='cancelled'));
// Real opening responses may keep an order's ID and quantity after a fill
// in another sleeve. A new account-level Add must remain distinguishable.
const afterPartial = forwardEvidence({view:{...view,openingPlan:{...openingPlan,openingBooks:{
  ...openingBooks,cooldown15:{positions:{DDD:{shares:1}}}
}}}});
const addAfterPartial=afterPartial.find(e=>e.symbol==='DDD'&&e.kind==='buy');
const firstBuy=all.find(e=>e.symbol==='DDD'&&e.kind==='buy');
assert.equal(addAfterPartial.action,'add');
assert.equal(addAfterPartial.proposalId,firstBuy.proposalId);
assert.notEqual(addAfterPartial.id,firstBuy.id);
const original=forwardEvidence({view});
assert.deepEqual(changedProposals(original,original,date),[]);
assert.deepEqual(changedProposals(original,[],sourceDate),[]);
assert.deepEqual(changedProposals(original,null,date),[]);
const shifts = changedProposals(original.map(e=>({...e,observedAt:'old',benchmarkDate:'old'})), afterPartial, date);
assert.equal(shifts.length,1);
assert.equal(shifts[0].status,'superseded');
assert.ok(!('observedAt' in shifts[0] || 'benchmarkDate' in shifts[0]));
const disappear=changedProposals(original,[],date);
assert.equal(disappear.length,original.filter(e=>e.status==='issued').length);
assert.ok(disappear.every(e=>e.status==='no-longer-listed'));
for(const kind of ['buy','sell','conditional']) assert.ok(disappear.some(e=>e.kind===kind));
assert.deepEqual(changedProposals([...original,...disappear],[],date),[]);
const older=forwardEvidence({view:{manualRecommendations:{...manualRecommendations,date:'2026-11-30',
  orders:[{...buy,date:'2026-11-30'}]}}});
assert.deepEqual(older,[]);
assert.throws(()=>forwardEvidence({account:{...account,intradayActivity:{date,plan:recorded,fills:[{...fill,shares:2}]}}}),/Conflicting/);
assert.throws(()=>forwardEvidence({account:{weeklyState:{...weeklyState,DSeals:[]}}}),/checksum/);
const next=forwardEvidence({view:{weeklyPolicy:{...weeklyPolicy,sourceDate:'2026-12-24',lastCompletedMembership:null}}});
assert.ok(next.length>0&&next.every(e=>e.date==='2026-12-28'));
console.log('R6 forward evidence fixtures passed');
