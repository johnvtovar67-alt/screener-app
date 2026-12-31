// Source-loaded synthetic actual-handler issuance. No real market, account,
// network or broker input. Only the later-date analysis is a synthetic input.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createR6WorkflowApi}=require('./fixtures/c1-r6-live-workflow-api.cjs');
const clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
(async()=>{
 const api=createR6WorkflowApi();api.fixture.setSourcePending(false);
 const review=await api.request('POST',{operation:'prepare-execution'});
 assert.equal(review.status,200);assert.equal(review.body.openingError,null);
 const {discoverR6MissedBuyCandidates:discover}=api.fixture.loader.load('lib/r6MissedBuyEvidence.js');
 const saved=api.fixture.account,decision={...review.body.decision,current:true,sourceSessionDate:'2026-11-30'};
 const now=new Date('2026-12-01T16:00:00Z'),before=JSON.stringify(saved),original=discover({savedAccount:saved,decision,now});
 assert.equal(original.status,'NEEDS_OWNER_CONFIRMATION');
 assert.deepEqual(Array.from(original.candidates,c=>c.symbol).sort(),['T498','T499']);
 assert.equal(original.tradeAuthorized,false);assert.equal(original.observationOnly,true);assert.equal(JSON.stringify(saved),before);
 for(const candidate of original.candidates){
  const orders=review.body.manualRecommendations.orders.filter(o=>o.symbol===candidate.symbol&&o.side==='buy');
  assert.equal(candidate.originalApprovedShares,orders.reduce((n,o)=>n+o.shares,0));
  assert.equal(candidate.originalOpeningPrice,saved.weeklyState.openingBindings[0].openingPrices.find(x=>x[0]===candidate.symbol)[1]);
  assert.equal(candidate.expiresAtOpening,'2026-12-07');assert.equal(candidate.ageSessions,1);
  assert.equal(candidate.status,'NEEDS_OWNER_CONFIRMATION');
 }
 const variants=[
  ['no retained offers',a=>{delete a.issuedC1Entries;}],
  ['unverified provider',a=>{a.issuedC1Entries[0].providerVerified=false;}],
  ['tampered D',a=>{a.issuedC1Entries[0].recordingPlan.researchFullWeeklyConstruction.DSeal.fingerprint='f'.repeat(64);}],
  ['no opening bindings',a=>{a.weeklyState.openingBindings=[];}],
  ['bad native basis',a=>{a.issuedC1Entries[0].sourceReceipt.previousAdjustedClosesUnchanged=false;}],
  ['unknown opening basis',a=>{delete a.issuedC1Entries[0].sourceReceipt;}],
  ['not ordinary fresh entry',a=>{for(const c of a.issuedC1Entries[0].capacities)c.order.fullWeeklyPurchase.existingEpisodeId='existing';}],
  ['recording only',a=>{for(const c of a.issuedC1Entries[0].capacities)c.order.recordingOnly=true;}],
  ['standing conditional',a=>{for(const c of a.issuedC1Entries[0].capacities)c.order.condition='stop-triggered';}],
  ['previously bought',a=>{a.issuedC1Entries[0].filledSymbolBefore.T499=1;a.issuedC1Entries[0].filledSymbolBefore.T498=1;}],
  ['missing filled-before authority',a=>{delete a.issuedC1Entries[0].filledSymbolBefore;}],
  ['unknown activity',a=>{a.records=[{date:'2026-11-30'}];}],
  ['already filled both',a=>{a.records=[{date:'2026-11-30',fills:[{symbol:'T499',side:'buy',shares:1},{symbol:'T498',side:'buy',shares:1}]}];}],
  ['later buys under another order',a=>{a.intradayActivity={date:'2026-12-01',fills:[{symbol:'T499',side:'buy',shares:1},{symbol:'T498',side:'buy',shares:1}]};}]
 ];
 for(const [name,change] of variants){const a=clone(saved);change(a);assert.equal(discover({savedAccount:a,decision,now}).candidates.length,0,name);}
 const partial=clone(saved);partial.records=[{date:'2026-11-30',fills:[{symbol:'T499',side:'buy',shares:1}]}];
 assert.deepEqual(Array.from(discover({savedAccount:partial,decision,now}).candidates,c=>c.symbol),['T498']);
 const repeated=clone(saved);repeated.issuedC1Entries.push(clone(repeated.issuedC1Entries[0]));
 assert.deepEqual(discover({savedAccount:repeated,decision,now}),original,'repeat cannot enlarge quantity or create a second opportunity');
 assert.equal(discover({savedAccount:saved,decision:{...decision,current:false},now}).status,'WAIT');
 assert.equal(discover({savedAccount:saved,decision:{...decision,revision:saved.revision+1},now}).status,'WAIT');
 assert.equal(discover({savedAccount:saved,decision:{...decision,sourceSessionDate:'2026-11-27'},now}).status,'WAIT');
 assert.equal(discover({savedAccount:saved,decision:{...decision,positions:[...decision.positions,{symbol:'T498',shares:1},{symbol:'T499',shares:1}]},now}).status,'NONE');
 assert.equal(discover({savedAccount:saved,decision:{...decision,sourceSessionDate:'2026-12-04'},now:new Date('2026-12-07T16:00:00Z')}).status,'NONE');
 // A Q5 reserve is categorically excluded even when it had a checked offer.
 // Exercise branch with fully rehashed synthetic seal mutation; no false recovery.
 const reserve=clone(saved),f=reserve.issuedC1Entries[0].recordingPlan.researchFullWeeklyConstruction.FSeal,d=reserve.issuedC1Entries[0].recordingPlan.researchFullWeeklyConstruction.DSeal;
 // We cannot construct a second valid D from an altered F without changing
 // its constituent references. Verify even a coherently rehashed F tamper
 // remains unusable against the original saved durable hashes.
 f.review.q5={reserve:{symbol:'T498'}};const {fingerprint:old,...body}=f;f.fingerprint=hash(body);d.FSealSHA256=f.fingerprint;
 assert.equal(discover({savedAccount:reserve,decision,now}).candidates.length,0);
 console.log('PASS: actual-handler retained checked offers identify only original new ordinary stocks, exclude recorded partial fills, retained Adds, duplicate offers, stale/altered evidence and expired cycle. No order authority.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
