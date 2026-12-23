const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const root=process.cwd(),load=createResearchModuleLoader(root).load;
const manualModule=load('lib/c1ManualIndexMembership.js'),evidenceApi=load('lib/c1FmpIndexEvidence.js');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const objects=new Map();let sequence=0,failWrite=false;
const store={
 async read(path){const row=objects.get(path);return row?{etag:row.etag,record:JSON.parse(row.body)}:null;},
 async write(path,record,etag){
  if(failWrite)throw Error('synthetic storage outage');
  const old=objects.get(path);if(old&&!etag)throw Error('immutable record exists');if(etag&&old?.etag!==etag)throw Error('compare-and-swap conflict');
  objects.set(path,{etag:'v'+(++sequence),body:JSON.stringify(record)});
 }
};
const now={value:new Date('2026-12-22T22:30:00.000Z')},basePath='test/manual/',fmpPath='test/fmp/';
const members=Array.from({length:500},(_,i)=>({symbol:'S'+String(i).padStart(3,'0'),name:'Issuer '+i,sector:i===1?'Energy':'Industrials',cik:String(i+1).padStart(10,'0')}));
const receipt={contract:'c1-fmp-index-evidence-v1',members,changes:[],profiles:[],currentResponseSHA256:'a'.repeat(64),historicalResponseSHA256:'b'.repeat(64)};
const receiptId=evidenceApi.fmpIndexReceiptHash(receipt),observedAt='2026-12-18T22:00:00.000Z',observation={contract:'c1-fmp-index-observation-v1',id:receiptId,observedAt},observationId=evidenceApi.fmpIndexReceiptHash(observation);
objects.set(fmpPath+'head.json',{etag:'fh1',body:JSON.stringify({contract:'c1-fmp-index-head-v1',id:receiptId,observedAt,observationId})});
objects.set(fmpPath+'data/'+receiptId+'.json',{etag:'fd1',body:JSON.stringify(receipt)});
objects.set(fmpPath+'observations/'+observationId+'.json',{etag:'fo1',body:JSON.stringify(observation)});
const service=manualModule.createC1ManualIndexMembershipService({store,path:basePath,fmpStore:store,fmpEvidencePath:fmpPath,clock:()=>new Date(now.value)});
const sp='https://press.spglobal.com/2026-12-04-s-p-500-changes';
const ciks=['0000009001','0000009002'];
const sec=cik=>'https://www.sec.gov/edgar/browse/?CIK='+cik;
const transitions=[
 {symbol:'LNG',action:'add',name:'Cheniere Energy',sector:'Energy',cik:ciks[0],identityUrl:sec(ciks[0]),announcedDate:'2026-12-04',effectiveDate:'2026-12-21',sourceUrl:sp},
 {symbol:'S498',action:'remove',announcedDate:'2026-12-04',effectiveDate:'2026-12-21',sourceUrl:sp},
 {symbol:'ROIV',action:'add',name:'Roivant Sciences',sector:'Health Care',cik:ciks[1],identityUrl:sec(ciks[1]),announcedDate:'2026-12-04',effectiveDate:'2026-12-21',sourceUrl:sp},
 {symbol:'S499',action:'remove',announcedDate:'2026-12-04',effectiveDate:'2026-12-21',sourceUrl:sp},
 {symbol:'S001',action:'sector',sector:'Materials',announcedDate:'2026-12-04',effectiveDate:'2026-12-22',sourceUrl:sp}
];
const updated=members.filter(row=>!['S498','S499'].includes(row.symbol)).map(row=>row.symbol==='S001'?{...row,sector:'Materials'}:row)
 .concat([{symbol:'LNG',name:'Cheniere Energy',sector:'Energy',cik:ciks[0]},{symbol:'ROIV',name:'Roivant Sciences',sector:'Health Care',cik:ciks[1]}]).sort((a,b)=>a.symbol.localeCompare(b.symbol));
const evidence=[
 {kind:'sp500-constituents',url:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',publishedDate:'2026-12-22',effectiveDate:'2026-12-22',note:'Official current list reviewed'},
 ...transitions.map(row=>({kind:'sp500-change',url:sp,publishedDate:row.announcedDate,effectiveDate:row.effectiveDate,note:'S&P change verified'})),
 ...ciks.map(cik=>({kind:'security-identity',url:sec(cik),publishedDate:'2026-12-22',effectiveDate:'2026-12-22',note:'SEC issuer CIK verified'}))
];
(async()=>{
 await assert.rejects(service.propose({completenessAttested:true,changes:transitions,evidence}),/has not failed/);
 objects.set(fmpPath+'health.json',{etag:'fh2',body:JSON.stringify({contract:'c1-index-notice-health-v1',status:'failed',at:'2026-12-22T22:20:00.000Z',code:'HTTP_403',sourceKind:'SP_PRESS'})});
 const snapshotOnlyService=manualModule.createC1ManualIndexMembershipService({store,path:'test/snapshot-only/',fmpStore:store,fmpEvidencePath:fmpPath,clock:()=>new Date(now.value)});
 const snapshotEvidence=[{kind:'sp500-constituents',url:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',publishedDate:'2026-12-22',effectiveDate:'2026-12-22',note:'Official current list reviewed'},...evidence.filter(row=>row.kind==='security-identity')];
 const snapshotRows=updated.map(row=>row.symbol==='LNG'||row.symbol==='ROIV'?row:(({cik,...rest})=>rest)(row));
 await assert.rejects(snapshotOnlyService.propose({snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:snapshotRows},evidence:snapshotEvidence,completenessAttested:false}),/complete official membership interval/);
 const snapshotOnly=await snapshotOnlyService.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:snapshotRows},evidence:snapshotEvidence});
 assert.equal(snapshotOnly.mode,'snapshot');assert.equal(snapshotOnly.additions.length,2);assert.equal(snapshotOnly.removals.length,2);
 assert(snapshotOnly.events.every(event=>event.date==='2026-12-22'&&event.sourceUrl));
 await snapshotOnlyService.decide({proposalId:snapshotOnly.id,decision:'approve'});
 assert.equal((await snapshotOnlyService.readApproved({compareMembers:updated})).members.length,500);
 objects.set(fmpPath+'health.json',{etag:'fh3-success',body:JSON.stringify({contract:'c1-index-notice-health-v1',status:'success',at:'2026-12-22T22:25:00.000Z'})});
 assert.equal((await snapshotOnlyService.status()).manualFallbackActive,false);
 await assert.rejects(snapshotOnlyService.readApproved({compareMembers:updated}),/has not failed/);
 objects.set(fmpPath+'health.json',{etag:'fh3',body:JSON.stringify({contract:'c1-index-notice-health-v1',status:'failed',at:'2026-12-22T22:20:00.000Z',code:'HTTP_403',sourceKind:'SP_PRESS'})});
 const proposal=await service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:transitions,evidence});
 assert.deepEqual([...proposal.additions.map(row=>row.symbol)],['LNG','ROIV']);assert.deepEqual([...proposal.removals.map(row=>row.symbol)],['S498','S499']);
 assert.deepEqual([...proposal.sectorChanges.map(row=>row.symbol)],['S001']);assert.equal(proposal.members.length,500);
 const decision=await service.decide({proposalId:proposal.id,decision:'approve'});assert.equal(decision.action,'approved');
 const approved=await service.readApproved({compareMembers:updated});assert.equal(approved.targetDate,'2026-12-22');assert.equal(approved.events.length,4);
 assert.equal(approved.sourceEvidence.length,evidence.length);
 assert.equal((await service.status()).manualFallbackActive,true);
 await assert.rejects(service.readApproved({compareMembers:updated.slice(1)}),/conflicts/);
 const rejectedProposal=await service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:transitions,evidence});
 await service.decide({proposalId:rejectedProposal.id,decision:'reject'});assert.equal((await service.status()).manualFallbackActive,false);
 assert.equal((await service.status()).history.length,2);
 const invalid=JSON.parse(JSON.stringify(updated));const identityIndex=invalid.findIndex(row=>row.symbol==='S001');invalid[identityIndex]={...invalid[identityIndex],cik:'0000009999'};
 await assert.rejects(service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:invalid},changes:transitions,evidence}),/identity changed/);
 await assert.rejects(service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-21',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:transitions,evidence}),/dated for the current/);
 const changesService=manualModule.createC1ManualIndexMembershipService({store,path:'test/changes/',fmpStore:store,fmpEvidencePath:fmpPath,clock:()=>new Date('2026-12-22T22:30:00.000Z')});const changesOnly=await changesService.propose({completenessAttested:true,changes:transitions,evidence});assert.equal(changesOnly.mode,'changes');assert.deepEqual([...changesOnly.additions.map(row=>row.symbol)],['LNG','ROIV']);assert.equal(changesOnly.members.length,500);
 await assert.rejects(changesService.propose({completenessAttested:true,changes:[{...transitions[0],sourceUrl:'http://press.spglobal.com/blocked'}],evidence}),/https|allowed official/i);
 const conflictEvidence=[...evidence,{kind:'sp500-change',url:sp,publishedDate:'2026-12-04',effectiveDate:'2026-12-21',note:'conflict'}];
 const contradictory=[...transitions,{...transitions[0],action:'remove'}];
 await assert.rejects(service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:contradictory,evidence:conflictEvidence}),/conflicting|conflicts/i);
 const pending=await service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-22',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:transitions,evidence});
 now.value=new Date('2026-12-23T15:00:00.000Z');
 await assert.rejects(service.decide({proposalId:pending.id,decision:'approve'}),/stale/);
 objects.set(fmpPath+'health.json',{etag:'fh4',body:JSON.stringify({contract:'c1-index-notice-health-v1',status:'failed',at:'2026-12-23T15:00:00.000Z',code:'HTTP_403',sourceKind:'SP_PRESS'})});
 failWrite=true;const nextEvidence=evidence.map(row=>row.kind==='sp500-constituents'?{...row,publishedDate:'2026-12-23',effectiveDate:'2026-12-23'}:row);await assert.rejects(service.propose({completenessAttested:true,snapshot:{asOfDate:'2026-12-23',sourceUrl:'https://www.spglobal.com/spdji/en/indices/equity/sp-500/',members:updated},changes:transitions,evidence:nextEvidence}),/storage outage/);
 console.log('PASS: recorded-outage gate, snapshot-only and change-driven fallback, multi-change/sector replay, CIK identity, explicit approval/rejection, immutable history, stale/conflicting provider evidence, and storage failure.');
})().catch(error=>{console.error(error);process.exitCode=1;});

