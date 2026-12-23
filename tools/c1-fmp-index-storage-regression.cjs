const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const load=createResearchModuleLoader(process.cwd()).load;
const evidence=load('lib/c1FmpIndexEvidence.js'),seed=load('data/c1-index-announcements.js').INDEX_NOTICE_SEED;
const objects=new Map();let version=0,failWrite=false;
async function get(path){
 const row=objects.get(path);return row?{statusCode:200,blob:{etag:row.etag},stream:new Response(row.body).body}:null;
}
async function put(path,body,options){
 if(failWrite)throw Error('storage unavailable');
 const old=objects.get(path);
 if((old&&!options.allowOverwrite)||(options.ifMatch&&old?.etag!==options.ifMatch))throw Error('conflict');
 objects.set(path,{body,etag:'v'+(++version)});
}
const members=Array.from({length:500},(_,i)=>({symbol:i===498?'ARE':i===499?'MOS':'S'+String(i).padStart(3,'0'),sector:i===498?'Real Estate':i===499?'Materials':'Energy',cik:String(i+1)}));
let cikChange=false,rebalance=false;
const changedMembers=()=>[...members.slice(0,498),{symbol:'LNG',sector:'Energy',cik:'1001'},{symbol:'ROIV',sector:'Health Care',cik:'1002'}];
const collectFmpIndexEvidence=async({now,profileSymbols=[]})=>({contract:'c1-fmp-index-evidence-v1',observedAt:now().toISOString(),
 members:(rebalance?changedMembers():members).map((r,i)=>({...r,cik:cikChange&&i===0?'999':r.cik})),changes:rebalance?[
  {date:'2026-12-21',addedTicker:'LNG',removedTicker:'ARE',changeType:'replacement'},
  {date:'2026-12-21',addedTicker:'ROIV',removedTicker:'MOS',changeType:'replacement'}]:[
  {date:'2000-12-01',addedTicker:'S001',removedTicker:'S999',changeType:'replacement'}],
 profiles:profileSymbols.map(s=>({...changedMembers().find(r=>r.symbol===s),observedAt:now().toISOString()})),
 currentResponseSHA256:'a'.repeat(64),historicalResponseSHA256:'b'.repeat(64),ivv:null});
const box={...evidence,seed,INDEX_NOTICE_SEED:seed,createHash:crypto.createHash,get,put,Response,Buffer,Date,Map,Set,WeakMap,
 process:{env:{}},setTimeout,clearTimeout,console,collectFmpIndexEvidence};
vm.createContext(box);
const source=fs.readFileSync('lib/c1IndexReconciliation.js','utf8').replace(/^import .*;\n/gm,'').replace(/export /g,'');
vm.runInContext(source+';globalThis.api={refreshIndexNotices,readIndexNotices,readIndexNoticeHealth,reconcileIndexMembership,verifyC1FormationMembership};',box);
(async()=>{
 await box.api.refreshIndexNotices();
 const health=await box.api.readIndexNoticeHealth({now:new Date()});
 assert.equal(health.status,'healthy');
 const handle=await box.api.readIndexNotices(),date=new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'});
 const key=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
 const baseline={date:key,universeSymbols:members.map(r=>r.symbol),signals:members};
 const result=box.api.reconcileIndexMembership({baseline,members,notices:handle,date:key});
 assert.equal(result.added.length,0);assert.equal(result.removed.length,0);
 assert(result.evidence.some(r=>r.source==='FMP membership receipt'));
 const completed=load('lib/marketSession.js').latestCompletedMarketSessionDay(new Date());
 const prior={date:completed,universeSymbols:members.map(r=>r.symbol),signals:members};
 const formation=await box.api.verifyC1FormationMembership({baseline:prior,members,date:completed,now:new Date()});
 assert.equal(formation.added.length,0);assert.equal(formation.removed.length,0);
 rebalance=true;
 const changed=changedMembers(),old={date:'2026-12-18',universeSymbols:members.map(r=>r.symbol),signals:members};
 const changedHandle=await box.api.readIndexNotices({providerEvidence:true,baseline:old,members:changed});
 const reconciled=box.api.reconcileIndexMembership({baseline:old,members:changed,notices:changedHandle,date:key});
 assert.equal([...reconciled.added].sort().join(','),'LNG,ROIV');
 assert.equal([...reconciled.removed].sort().join(','),'ARE,MOS');
 const before=objects.size;cikChange=true;
 await assert.rejects(box.api.refreshIndexNotices(),/identity/);
 const failed=await box.api.readIndexNoticeHealth({now:new Date()});assert.equal(failed.status,'degraded');
 assert(objects.size>=before,'immutable evidence retained after failure');
 cikChange=false;failWrite=true;await assert.rejects(box.api.readIndexNotices(),/storage/);
 console.log('PASS: private append-only receipts, head integrity, fresh read, identity conflict, failure health and storage outage.');
})().catch(e=>{console.error(e);process.exitCode=1;});
