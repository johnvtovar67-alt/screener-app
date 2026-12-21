const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {reconcileIndexMembership,refreshIndexNotices,readIndexNotices}=createResearchModuleLoader(process.cwd()).load('lib/c1IndexReconciliation.js');
const f={date:'2026-12-18',universeSymbols:['A','B'],signals:[{symbol:'A',sector:'Technology'},{symbol:'B',sector:'Energy'}]};
const daily={date:'2026-12-21',universeSymbols:['A','C'],signals:[{symbol:'A',sector:'Technology'},{symbol:'C',sector:'Materials'}]};
const members=daily.signals;
const notice={index:'sp500',announced:'2026-12-18',effective:'2026-12-21',url:'https://press.spglobal.com/2026-12-18-Test',
 changes:[{symbol:'B',action:'remove',sector:'Energy'},{symbol:'C',action:'add',sector:'Materials'}]};
const input={baseline:daily,sealedBaseline:f,members,date:'2026-12-22'};
assert.throws(()=>reconcileIndexMembership({...input,notices:[]}),/authoritative/);
const result=reconcileIndexMembership({...input,notices:[notice]});
assert.deepEqual([...result.removed],['B']);
assert.deepEqual([...result.added],['C']);
assert.equal(result.actions[0].symbol,'B');
assert.equal(result.actions[0].type,'universe-removal');
assert.equal(result.sectors.C,'Materials');
assert.deepEqual(f.universeSymbols,['A','B']);
// Exercise the actual opening boundary with a daily snapshot that already
// incorporated the removal and an unchanged live provider membership.
let bound;
const context={account:{weeklyState:{FSeals:[{sourceDate:f.date}]}},
 sourceViews:{frames:new Map([[f.date,f]])},bindIndexReconciliation:r=>{bound=r;}};
const opening=createResearchModuleLoader(process.cwd(),{
 'lib/c1WeeklyDispatch.js':{currentC1WeeklyContext:()=>context}
}).load('lib/c1AccountOpeningProvider.js').validateC1OpeningObservations;
const at=new Date('2026-12-22T15:35:00Z');
const openingInput={baseline:{...daily,prices:[{symbol:'A',close:100}]},membersBefore:members,membersAfter:members,symbols:['A'],
 requirementsResolved:true,now:at,observations:{A:{quote:{symbol:'A',timestamp:+at/1000,open:101,price:101},
 anchor:{date:daily.date,close:100}}}};
assert.throws(()=>opening({...openingInput,indexNotices:[]}),/authoritative/);
const projected=opening({...openingInput,indexNotices:[notice]});
assert.equal(projected.corporateActions[0].symbol,'B');
assert.equal(bound.removed[0],'B');

const records=new Map(),store={async read(k){return records.get(k)||null},async write(k,record,etag){if(records.has(k)&&!etag)throw Error('exists');records.set(k,{record,etag:'v'});}};
(async()=>{
 const now=new Date('2026-12-21T15:00:00Z'),path='continuity/';
 await refreshIndexNotices({now,store,path,collect:async()=>[notice]});
 assert(await readIndexNotices({now,store,path}));
 await assert.rejects(refreshIndexNotices({now:new Date(+now+1000),store,path,collect:async()=>{throw Error('offline')}}));
 await assert.rejects(readIndexNotices({now:new Date(+now+1000),store,path}),/collection failed/);
 await refreshIndexNotices({now:new Date(+now+2000),store,path,collect:async()=>[notice]});
 assert(await readIndexNotices({now:new Date(+now+2000),store,path}));
 console.log('PASS: failed collection blocks opening; recovery and sealed-to-daily membership continuity verified.');
})().catch(e=>{console.error(e);process.exitCode=1});
