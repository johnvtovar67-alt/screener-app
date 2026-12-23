const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const baseLoad=createResearchModuleLoader(process.cwd()).load;
const fmp=baseLoad('lib/c1FmpIndexEvidence.js');
const baselineMembers=Array.from({length:498},(_,i)=>({symbol:'F'+String(i).padStart(3,'0'),sector:i===1?'Energy':'Industrials'})).concat([
 {symbol:'ARE',sector:'Real Estate'},{symbol:'MOS',sector:'Materials'}
]);
const currentMembers=baselineMembers.filter(row=>!['ARE','MOS'].includes(row.symbol)).map(row=>row.symbol==='F001'?{...row,sector:'Materials'}:row).concat([
 {symbol:'LNG',sector:'Energy',cik:'0000009001'},{symbol:'ROIV',sector:'Health Care',cik:'0000009002'}
]);
const baseline={date:'2026-12-18',universeSymbols:baselineMembers.map(row=>row.symbol),signals:baselineMembers};
const now=new Date('2026-12-22T22:30:00.000Z'),manual={
 contract:'c1-owner-verified-index-membership-v1',verifiedAt:now.toISOString(),targetDate:'2026-12-22',baselineId:'c'.repeat(64),mode:'changes',
 members:currentMembers.map(row=>({...row,cik:row.cik||'0000000001'})),
 events:[{date:'2026-12-21',symbol:'LNG',action:'add'},{date:'2026-12-21',symbol:'ROIV',action:'add'},
  {date:'2026-12-21',symbol:'ARE',action:'remove'},{date:'2026-12-21',symbol:'MOS',action:'remove'}],
 profiles:currentMembers.map(row=>({symbol:row.symbol,sector:row.sector,observedAt:null})),priorFmpChanges:[],
 sourceEvidence:[{url:'https://press.spglobal.com/2026-12-04-s-p-500',kind:'sp500-change',publishedDate:'2026-12-04',effectiveDate:'2026-12-21',note:'Official S&P announcement'}],
 approvalId:'a'.repeat(64),proposalId:'b'.repeat(64)
};
const failingFmp={...fmp,collectFmpIndexEvidence:async()=>{throw Object.assign(new Error('provider down'),{indexSourceCode:'HTTP_403'});}};
const overrides={
 'lib/c1FmpIndexEvidence.js':failingFmp,
 'lib/c1ManualIndexMembership.js':{
  readApprovedC1ManualMembership:async({targetDate,compareMembers})=>{
   assert.equal(targetDate,'2026-12-22');assert.equal(compareMembers.length,500);
   return manual;
  },
  c1ManualIndexTargetDate:()=> '2026-12-22'
 }
};
const api=createResearchModuleLoader(process.cwd(),overrides).load('lib/c1IndexReconciliation.js');
(async()=>{
 const result=await api.verifyC1FormationMembership({baseline,members:currentMembers,date:'2026-12-22',now});
 assert.deepEqual([...result.added],['LNG','ROIV']);assert.deepEqual([...result.removed],['ARE','MOS']);
 assert.deepEqual([...result.reclassified],['F001']);assert(result.evidence.some(row=>row.source==='owner-confirmed index membership'));
 assert(result.evidence.some(row=>row.url===manual.sourceEvidence[0].url));
 const snapshotOnly={...manual,mode:'snapshot',events:[],transitions:[]};
 overrides['lib/c1ManualIndexMembership.js'].readApprovedC1ManualMembership=async()=>snapshotOnly;
 const snapshotApi=createResearchModuleLoader(process.cwd(),overrides).load('lib/c1IndexReconciliation.js');
 const snapshotResult=await snapshotApi.verifyC1FormationMembership({baseline,members:currentMembers,date:'2026-12-22',now});
 assert.deepEqual([...snapshotResult.added],['LNG','ROIV']);assert.deepEqual([...snapshotResult.removed],['ARE','MOS']);
 assert(snapshotResult.evidence.some(row=>row.source==='owner-confirmed index membership'));
 const conflicting={...manual,members:manual.members.map(row=>row.symbol==='LNG'?{...row,sector:'Utilities'}:row)};
 overrides['lib/c1ManualIndexMembership.js'].readApprovedC1ManualMembership=async()=>conflicting;
 const broken=createResearchModuleLoader(process.cwd(),overrides).load('lib/c1IndexReconciliation.js');
 await assert.rejects(broken.verifyC1FormationMembership({baseline,members:currentMembers,date:'2026-12-22',now}),/conflicts/);
 console.log('PASS: FMP 403 uses a same-session owner-confirmed roster for membership only; official effective dates and sector identities reconcile; conflicting current membership remains fail-closed.');
})().catch(error=>{console.error(error);process.exitCode=1;});

