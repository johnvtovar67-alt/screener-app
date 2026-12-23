const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const load=createResearchModuleLoader(process.cwd()).load;
const {normalizeFmpIndexChanges,reconcileFmpIndexMembership,c1RequiredIndexProfiles}=load('lib/c1FmpIndexMembership.js');
const {collectFmpIndexEvidence,reconcileCollectedFmpIndex}=load('lib/c1FmpIndexEvidence.js');
const baseline={date:'2026-12-18',universeSymbols:['AAA','ARE','MOS'],signals:[
 {symbol:'AAA',sector:'Technology'},{symbol:'ARE',sector:'Real Estate'},{symbol:'MOS',sector:'Materials'}]};
const members=[{symbol:'AAA',sector:'Technology'},{symbol:'LNG',sector:'Energy'},{symbol:'ROIV',sector:'Healthcare'}];
const raw=[{date:'2026-12-21',addedTicker:'LNG',removedTicker:'ARE',changeType:'replacement'},
 {date:'2026-12-21',addedTicker:'ROIV',removedTicker:'MOS',changeType:'replacement'}];
const profiles=members.slice(1).map(r=>({...r,observedAt:'2026-12-22T15:00:00Z'}));
const now=new Date('2026-12-22T15:00:00Z'),date='2026-12-22',events=normalizeFmpIndexChanges(raw);
const check=(extra={})=>reconcileFmpIndexMembership({baseline,members,events,date,now,profiles,...extra});
assert.deepEqual([...check().added],['LNG','ROIV']);
assert.deepEqual([...check().removed],['ARE','MOS']);
assert.deepEqual([...check().actions].map(a=>a.symbol),['ARE','MOS']);
assert.deepEqual([...c1RequiredIndexProfiles([baseline],members)],['LNG','ROIV']);
assert.throws(()=>check({events:events.slice(1)}),/verified/);
assert.throws(()=>check({profiles:[]}),/verified/);
assert.throws(()=>check({date:'2026-12-20'}),/verified/);
assert.throws(()=>check({members:members.map(r=>r.symbol==='ROIV'?{...r,sector:'Energy'}:r)}),/verified/);
assert.throws(()=>normalizeFmpIndexChanges([{...raw[0],changeType:'addition'}]),/verified/);
assert.throws(()=>normalizeFmpIndexChanges([{...raw[0],date:'2026-02-31'}]),/verified/);
const next={date:'2026-12-22',addedTicker:'NEW',removedTicker:'LNG',changeType:'replacement'};
const nextEvents=normalizeFmpIndexChanges([...raw,next]),nextMembers=members.map(r=>r.symbol==='LNG'?{symbol:'NEW',sector:'Energy'}:r);
const nextProfiles=[...profiles,{symbol:'NEW',sector:'Energy',observedAt:now.toISOString()}];
assert.deepEqual([...check({events:nextEvents,members:nextMembers,profiles:nextProfiles}).removed],['ARE','MOS']);
assert.throws(()=>check({events:nextEvents,members:nextMembers,profiles:nextProfiles,now:new Date('2026-12-22T13:00:00Z')}),/verified/);
const reclass=members.map(r=>r.symbol==='AAA'?{...r,sector:'Industrials'}:r);
assert.throws(()=>check({members:reclass}),/verified/);
assert.deepEqual([...check({members:reclass,profiles:[...profiles,{symbol:'AAA',sector:'Industrials',observedAt:now.toISOString()}]}).reclassified],['AAA']);
const back={date:'2026-12-22',addedTicker:'ARE',removedTicker:'LNG',changeType:'replacement'};
assert.throws(()=>check({events:normalizeFmpIndexChanges([...raw,back])}),/verified/);
const sealedBaseline={date:'2026-12-17',universeSymbols:['AAA','ARE','MOS'],signals:baseline.signals};
assert.deepEqual([...check({sealedBaseline}).removed],['ARE','MOS']);
(async()=>{
 const current=Array.from({length:500},(_,i)=>({symbol:'S'+String(i).padStart(3,'0'),sector:'Energy',cik:String(i+1)}));
 const requests=[];
 const receipt=await collectFmpIndexEvidence({now:()=>now,apiKey:'synthetic',profileSymbols:['S001'],fetcher:async url=>{
  const u=new URL(url);requests.push(u.pathname);
  const rows=u.pathname.endsWith('historical-sp500-constituent')?raw:u.pathname.endsWith('/profile')?[current[1]]:current;
  return {ok:true,json:async()=>rows};
 }});
 assert.equal(requests.length,3);assert.equal(receipt.profiles.length,1);assert(!JSON.stringify(receipt).includes('synthetic'));
 const fixture={...receipt,members:members.map(r=>({...r,sector:({'Healthcare':'Health Care','Technology':'Information Technology'}[r.sector]||r.sector),cik:'1'})),profiles};
 const reconciled=reconcileCollectedFmpIndex({receipt:fixture,baseline,members,date,now});
 assert.deepEqual([...reconciled.removed],['ARE','MOS']);
 const formation=reconcileCollectedFmpIndex({receipt:{...fixture,observedAt:'2026-12-22T13:00:00Z'},baseline,members,date:'2026-12-21',
  now:new Date('2026-12-22T13:00:00Z'),formation:true});
 assert.deepEqual([...formation.added],['LNG','ROIV']);
 assert.throws(()=>reconcileCollectedFmpIndex({receipt:fixture,baseline,members,date,now:new Date(+now+120001)}));
 assert.throws(()=>reconcileCollectedFmpIndex({receipt:fixture,baseline,members:members.slice(1),date,now}));
 await assert.rejects(collectFmpIndexEvidence({apiKey:'synthetic',fetcher:async()=>({ok:false,status:403})}));
 console.log('PASS: effective-date replay, official changes, fresh profiles, sector changes, timing, conflicts, sealed baselines and denial.');
})().catch(e=>{console.error(e);process.exitCode=1;});
