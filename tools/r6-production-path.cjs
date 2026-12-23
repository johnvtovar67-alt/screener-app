// Load the same modules and default bindings used by Next. Only external I/O is replaced.
const assert=require('node:assert/strict'),Module=require('node:module'),fs=require('node:fs');
require('tsx/cjs');
const original=Module._load;
const calls=[];
Module._load=function(request,...args){
 if(request==='@vercel/blob')return {
  get:async path=>{calls.push(['get',path]);return null;},
  list:async()=>({blobs:[],hasMore:false}),
  put:async()=>{throw Error('Unexpected external write');}
 };
 return original.call(this,request,...args);
};
global.fetch=async()=>{throw Error('External network disabled in fixture');};
process.env.CRON_SECRET='synthetic-cron-only';
process.env.VERCEL_ENV='production';
const {enrichStoredC1WeeklySource}=require('../lib/c1DatedBookStore.js');
const cron=require('../pages/api/cron/c1-index.js').default;
const manual=require('../pages/api/c1-index-manual-review.js').default;
const {c1R6ScheduledF,c1R6SourceIndex}=require('../lib/c1WeeklyPolicy.js');
const {nextC1PolicySession}=require('../lib/c1AccountStockCooldown.js');
function response(){return {code:200,body:null,setHeader(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
(async()=>{
 const manualDenied=response();await manual({method:'POST',headers:{},body:{operation:'approve'}},manualDenied);assert.equal(manualDenied.code,401);
 const denied=response();await cron({method:'GET',headers:{}},denied);assert.equal(denied.code,401);
 const missing=response();await cron({method:'GET',headers:{authorization:'Bearer synthetic-cron-only'}},missing);
 assert.equal(missing.code,503);assert.equal(missing.body.executable,false);assert(calls.some(([op])=>op==='get'));
 // Default storage and default membership binding are evaluated by the actual module.
 assert.equal((await enrichStoredC1WeeklySource({now:new Date('2026-12-23T17:00:00Z')})).status,'offcycle');
 // Exercise the real weekly producer through its membership boundary with an isolated CAS store.
 const date='2026-12-28',now=new Date('2026-12-28T22:00:00Z'),path='fixture/sp500.json.gz';
 const db=new Map([[path,{record:{captures:[{sessionDate:date}],model:{sessions:[{date:'2026-12-24'}]}},etag:'v1'}]]);
 const store={async read(p){return db.get(p)||null;},async write(p,record){db.set(p,{record,etag:'v2'});return {etag:'v2'};}};
 let verified=0;
 const result=await enrichStoredC1WeeklySource({now,store,path,clock:()=>+now,
  collect:async()=>({weeklySupplement:{intendedMembers:[{symbol:'SYN'}]}}),
  verifyMembership:async({baseline,date:actual})=>{verified++;assert.equal(baseline.date,'2026-12-24');assert.equal(actual,date);throw Error('synthetic membership rejection');}
 });
 assert.equal(result.status,'pending');
 assert.equal(verified,1);
 assert.equal(c1R6SourceIndex(date),1000);assert(c1R6ScheduledF(date));
 assert.equal(nextC1PolicySession(date),'2026-12-29');
 assert(c1R6ScheduledF('2027-01-05'));assert.equal(nextC1PolicySession('2027-01-05'),'2027-01-06');
 console.log('PASS actual production bindings, cron authorization/storage failure, weekly membership boundary and holiday cadence');
})().catch(e=>{console.error(e);process.exitCode=1;});
