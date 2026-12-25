// Exercise the deployed route modules and real private codec with only network,
// time and storage replaced. All owner, account and market inputs are invented.
const assert = require('node:assert/strict'), Module = require('node:module'), crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
for (const file of ['evidence','returns']) execFileSync(process.execPath,['tools/r6-forward-'+file+'-test.mjs'],{stdio:'inherit'});
require('tsx/cjs');
const original = Module._load, db = new Map(), writes = [];
const key = 'test_fixture_only_'.repeat(3), id = crypto.createHash('sha256').update(key).digest('hex');
const path = 'c1-accounts-v1/production/'+id+'.json', target = 'r6-forward-v1/production/';
Object.assign(process.env,{VERCEL_ENV:'production', C1_OWNER_ACCESS_MODE:'off', CRON_SECRET:'synthetic-cron',
 FMP_API_KEY:'synthetic-fmp', C1_OWNER_APPROVED_ACCOUNT_REPAIR_V1:JSON.stringify({
 contract:'c1-owner-approved-account-repair-v1',authorizationId:'c1-owner-approved-repair-20261125',targetAccountHash:id})});
delete process.env.C1_OWNER_ACCOUNT_SHA256;
let blocked = false, noQQQ = false;
Module._load=function(request,...rest) {
 if(request!=='@vercel/blob')return original.call(this,request,...rest);
 return {
  async get(p,options) {
   assert(p===path||p.startsWith(target)); assert.equal(options.access,'private'); assert.equal(options.useCache,false);
   const v=db.get(p);
   return v?{statusCode:200,blob:{etag:v.etag},stream:new Response(v.bytes).body}:null;
  },
  async list({prefix}) {
   assert(prefix.startsWith(target));
   return {blobs:[...db.keys()].filter(p=>p.startsWith(prefix)).map(pathname=>({pathname})),hasMore:false};
  },
  async put(p,bytes,options) {
   assert(p.startsWith(target)); assert.equal(options.access,'private'); assert(!options.addRandomSuffix);
   if(blocked)throw Error('outage');
   if(db.has(p)&&(!options.allowOverwrite||options.ifMatch!==db.get(p).etag))throw Error('conflict');
   if(options.allowOverwrite)assert(p.endsWith('/latest.gz'));
   writes.push(p);db.set(p,{bytes:Buffer.from(bytes),etag:'v'+writes.length});
  }
 };
};
const NativeDate = Date;
let time='2026-12-25T07:05:00.000Z';
global.Date=class extends NativeDate {constructor(...args){super(...(args.length?args:[time]));} static now(){return NativeDate.parse(time);}};
const {firstClose,calendar,adjustedBars,digest,consolidate,capture} = require('../lib/r6ForwardTrack.js');
const {captureIssuedView,collectForward} = require('../lib/r6ForwardStore.js');
const {encodeC1WeeklyAccount} = require('../lib/c1WeeklyAccountBoundary.js');
const cron = require('../pages/api/cron/r6-forward.js').default;
const read = require('../pages/api/r6-forward.js').default;
const policy = {contract:'c1-r6-feasible-weekly-retain-six-v1'};
const f = {sourceDate:'2026-12-18',openingDate:'2026-12-21',review:{targetSymbols:['OLD'],reviewComplete:true}};
const account = {contract:'c1-private-account-v1',weeklyPolicy:policy,records:[],weeklyState:{FSeals:[{...f,fingerprint:digest(f)}]}};
const ledger = JSON.stringify(encodeC1WeeklyAccount(account));
db.set(path,{bytes:Buffer.from(ledger),etag:'saved'});
global.fetch=async (url,opt)=>{
 const {pathname,searchParams:q} = new URL(url),symbol=q.get('symbol');
 assert.equal(opt.cache,'no-store'); assert(pathname.endsWith('/dividend-adjusted'));
 if(noQQQ&&symbol==='QQQ')return new Response(null,{status:503});
 return Response.json(calendar(q.get('from'),q.get('to')).map(date=>({symbol,date,
   adjClose:date<'2026-12-30'?100:({AAA:110,SPY:103,QQQ:104}[symbol]||100)})));
};
async function hit(fn,bearer,method='GET') {
 const res={setHeader(k,v){assert.equal(k,'Cache-Control');assert(v.includes('no-store'));},
 status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
 await fn({method,headers:{authorization:'Bearer '+bearer}},res); return res;
}
const buy = {id:'sensitive-identifier',shares:2,sleeve:'base',symbol:'AAA',side:'buy',reason:'Buy'};
const view = (date,orders)=>({weeklyPolicy:policy, manualRecommendations:{date,orders,status:'ready'}});
const send = (date,orders)=>captureIssuedView({path,observedAt:time,view:view(date,orders)});
(async()=>{
 assert.equal(firstClose('2026-12-24T17:59:59Z'),'2026-12-24');
 assert.equal(firstClose('2026-12-24T18:00:00Z'),'2026-12-28');
 assert.equal(firstClose('2026-12-31T21:00:00Z'),'2027-01-04');
 assert.equal(firstClose('2026-12-28T20:30:00Z','2026-12-29'),'2026-12-29');
 for(const rows of [[{symbol:'AAA',date:'2026-12-28',close:12}],[{symbol:'XYZ',date:'2026-12-28',adjClose:1}],
    Array(2).fill({symbol:'AAA',date:'2026-12-28',adjClose:12})]) {
  await assert.rejects(adjustedBars('AAA','2026-12-28','2026-12-28','test',async()=>Response.json(rows)));
 }
 for(const handler of [cron,read]) {
  assert.equal((await hit(handler,'bad','POST')).code,405);
  assert.equal((await hit(handler,'bad')).code,401);
 }
 assert.equal((await hit(read,'Z'.repeat(45))).code,403);
 assert.equal((await hit(read,key)).code,404); assert.equal(writes.length,0);
 const barDay='2026-12-28';
 assert.deepEqual(await adjustedBars('AAA',barDay,barDay,'test',async()=>Response.json({
  symbol:'AAA',historical:[{date:barDay,adjustedClose:123}]})),{[barDay]:123});
 const snapshot=capture(view(barDay,[buy]),barDay+'T15:00:00.000Z');
 const old={trackingSince:barDay};
 const archiveOnly=consolidate(old,[],snapshot.events,barDay+'T22:05:00.000Z');
 assert.equal(archiveOnly.recovered.length,1); assert.equal(archiveOnly.events.length,0);
 assert(archiveOnly.problems.includes('ISSUED_ONLY_IN_LEDGER'));
 const late=consolidate(archiveOnly,[snapshot],snapshot.events,'2026-12-29T07:05:00.000Z');
 assert.deepEqual(late.problems,[]);assert.equal(late.recovered.length,0);
 assert.equal(late.events.length,1);assert.equal(late.events[0].observedAt,snapshot.observedAt);
 assert.equal(late.events[0].benchmarkDate,barDay);
 const mismatch=consolidate(archiveOnly,[{...snapshot,events:[{...snapshot.events[0],symbol:'OTHER'}]}],[],barDay+'T23:00:00.000Z');
 assert(mismatch.problems.includes('CONFLICTING_RECORD'));assert.equal(mismatch.events.length,0);
 const initial=await hit(cron,'synthetic-cron');
 assert.equal(initial.body.coverage,'pending-first-close');
 assert.equal(initial.code,200); assert.equal(initial.body.historicalEvidence,true);
 const first=(await hit(read,key)).body;
 assert.equal(first.trackingSince,'2026-12-28');assert.equal(first.asOf,'2026-12-24');
 assert.equal(first.recovered[0].symbol,'OLD');assert.equal(first.recovered[0].retrospective.status,'measured');
 assert.deepEqual(first.events,[]);assert.deepEqual(first.missingSessions,[]);assert.equal(first.portfolio,null);
 time='2026-12-28T22:05:00.000Z';
 const collection=await hit(cron,'synthetic-cron');
 assert.equal(collection.body.saved,true);assert.equal(collection.body.coverage,'gaps');
 assert.equal(collection.body.missingReviews,true);
 const monday=(await hit(read,key)).body; assert.deepEqual(monday.unobservedSessions,['2026-12-28']);
 time='2026-12-29T15:00:00.000Z';
 await send('2026-12-29',[buy]);await send('2026-12-29',[buy]);
 assert.equal((await hit(read,key)).body.pending,true);
 time='2026-12-29T15:05:00.000Z';await send('2026-12-29',[{...buy,shares:3}]);
 time='2026-12-29T22:05:00.000Z';
 const tue=await collectForward();assert.equal(tue.events.filter(e=>e.status==='issued').length,2);
 assert.equal(tue.events.filter(e=>e.status==='superseded').length,1);
 assert.deepEqual(tue.portfolio.open,['AAA']); assert.equal(tue.portfolio.closed.length,0);
 assert.equal(tue.rows.filter(r=>r.modelAction==='enter').length,1);
 time='2026-12-30T15:00:00.000Z';await send('2026-12-30',[{...buy,side:'sell',id:'other'}]);
 time='2026-12-30T22:05:00.000Z';noQQQ=true;
 const failed=await hit(cron,'synthetic-cron');assert.equal(failed.code,503);
 assert.equal((await hit(read,key)).body.portfolio,null);
 time='2026-12-30T23:05:00.000Z';noQQQ=false;
 const healthy=await hit(cron,'synthetic-cron');assert.equal(healthy.code,200);
 const writesBefore=writes.length, result=await hit(read,key);assert.equal(result.code,200);
 assert.equal(writes.length,writesBefore);assert.equal(result.body.pending,false);
 const report=result.body,item=report.rows.find(r=>r.kind==='buy');
 assert.equal(report.portfolio.closed.length,1);assert.equal(report.portfolio.winRatePct,100);
 assert(Math.abs(item.excessSpyPct-7)<1e-8);assert(Math.abs(item.excessQqqPct-6)<1e-8);
 assert(!JSON.stringify(report).includes('sensitive-identifier'));
 assert(!JSON.stringify(report).includes(key));assert(!JSON.stringify(healthy.body).includes('AAA'));
 assert.equal(db.get(path).bytes.toString(),ledger);
 time='2026-12-31T16:00:00.000Z';blocked=true;
 await assert.rejects(send('2026-12-31',[buy]));blocked=false;
 assert.deepEqual((await hit(read,key)).body,report);
 time='2027-01-04T22:05:00.000Z';const missed=await collectForward();
 assert.deepEqual(missed.missingSessions,['2026-12-31']);assert.equal(missed.portfolio,null);
 const pointer=[...db.keys()].find(p=>p.endsWith('/latest.gz'));
 db.get(pointer).bytes=Buffer.from('corrupt');assert.equal((await hit(read,key)).code,503);
 await assert.rejects(collectForward());
 console.log('PASS private R6 signal capture, comparison, archival separation, holiday cadence, retry, isolation and gap checks.');
})().catch(e=>{console.error(e);process.exitCode=1;});
