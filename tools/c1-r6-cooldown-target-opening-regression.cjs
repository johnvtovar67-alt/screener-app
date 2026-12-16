const assert=require('node:assert/strict'),{createResearchModuleLoader}=require('./research-module-loader.cjs');
const l=createResearchModuleLoader(),{c1CanReplayBlockedTargetOpening:can}=l.load('lib/c1WeeklyEngine.js');
const {buildC1AccountPolicy}=l.load('lib/c1AccountPolicy.js');
const ids=['base','cooldown15','sector40'],date='2026-12-15',now=new Date(date+'T16:00:00Z'),symbol='ZZZ';
const account={contract:'c1-private-account-v1',revision:1,adoption:{sourceSessionDate:'2026-12-01',seeds:Object.fromEntries(ids.map(s=>[s,{sleeve:s,actualDollarsPerModelDollar:1,cash:10000,positions:[]}]))},records:[]};
for(const [i,day,side,price] of [[1,'2026-12-07','buy',100],[2,'2026-12-14','sell',90]]){
 const order={id:'order-'+i,sleeve:'base',symbol,side,shares:10,reason:'owner-discretionary-exit'};
 account.records.push({date:day,complete:true,executionEvidence:{date:day,orders:[order]},fills:[{id:'fill-'+i,orderId:order.id,symbol,side,shares:10,price,fee:0,executedAt:day+'T15:00:00Z'}]});
}
const original={symbol,date,asOf:date,open:90,high:91,low:89,close:90,volume:100000,nativeQualified:true,nativeUnitsQualified:true,tradeObserved:true};
const books=Object.fromEntries(ids.map(id=>[id,{positions:{}}]));
const seal={review:{targetSymbols:[symbol,'AAA','BBB']}},prior={openingDate:date,openingNativeQuotes:[original]};
const input={account,books,symbol,date,now,seal,prior,original,price:90};
const before=JSON.stringify(input);
const policy=buildC1AccountPolicy(account,{date,now});assert.equal(policy.complete,true);assert.equal(policy.stockCooldowns[0].active,true);
assert.equal(can(input),true);
for(const variant of [
 {...input,books:{...books,base:{positions:{ZZZ:{shares:1}}}}},
 {...input,books:null},
 {...input,prior:null},
 {...input,original:{...original,nativeUnitsQualified:false}},
 {...input,original:{...original,open:91}},
 {...input,account:{...account,records:account.records.slice(0,1)}},
 {...input,account:{...account,records:[account.records[0],{...account.records[1],fills:[{...account.records[1].fills[0],price:110}]}]}},
 {...input,account:{...account,issuedC1Entries:[{date,capacities:[{order:{symbol,side:'buy'}}]}]}},
 {...input,account:{...account,intradayActivity:{date,plan:{orders:[{id:'pending',symbol,side:'buy',shares:1}]},fills:[]}}},
 {...input,seal:{review:{targetSymbols:['AAA']}}},
])assert.equal(can(variant),false);
assert.equal(JSON.stringify(input),before);
console.log('PASS: flat active cooldown target can replay; held, unblocked, malformed, outstanding and issued targets fail closed.');
