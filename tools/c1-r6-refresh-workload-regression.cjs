// Production-sized invented input through the actual handler, no provider/store I/O.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{performance}=require('node:perf_hooks');
const api=require('./fixtures/c1-r6-refresh-workload.cjs').createR6RefreshWorkload(),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const wire=x=>Object.fromEntries(Object.entries(x).filter(([key])=>!['testClock','testPortfolio','testScreenRows'].includes(key)));
(async()=>{const began=performance.now(),analysis=await api.request('GET'),analysisMs=performance.now()-began,t=performance.now(),opening=await api.request('GET',null,true,{review:'opening'}),openingMs=performance.now()-t;
 assert.equal(analysis.status,200);assert.equal(opening.status,200);assert.equal(api.fixture.account.records.length,52);assert.equal(opening.body.decision.stockScreen.candidates.length,500);
 // Keep the exact published golden. The opening repair intentionally publishes
 // its fixed D in these two permission copies. Verify both complete seals,
 // then invert ONLY those fields to their original nulls for the old hash.
 const publishedOpening=JSON.parse(JSON.stringify(opening.body));
 for(const plan of [publishedOpening.intradaySession.plan,publishedOpening.openingPlan]){
  assert(plan.researchFullWeeklyPermission.DSeal,'Current response publishes its fixed D');
  assert.deepEqual(plan.researchFullWeeklyPermission.DSeal,plan.researchFullWeeklyConstruction.DSeal,'Full permission D equals the unchanged constructed D');
  assert.equal(hash(plan.researchFullWeeklyPermission.DSeal),hash(api.fixture.account.weeklyState.DSeals[0]),'Full published permission binds the saved fixed D');
  assert.equal(plan.researchFullWeeklyPermission.DSeal.sourceDate,'2026-11-27');
  assert.equal(plan.researchFullWeeklyPermission.DSeal.openingDate,'2026-11-30');
  assert.equal(plan.researchFullWeeklyPermission.DSeal.FSealSHA256,plan.researchFullWeeklyConstruction.FSeal.fingerprint);
  plan.researchFullWeeklyPermission.DSeal=null;
 }
 // Every other economic, proof, order and transport byte remains protected.
 const expected=require('./fixtures/c1-r6-refresh-workload-golden-v1.json');
 // New authorized fields are verified independently, then removed only from
 // comparison copies so the older economic/opening golden remains exact.
 function restorePriorShareReviewShape(value,{expectedShares,expectQqq=false}={}){
  const copy=JSON.parse(JSON.stringify(value));
  if(copy.r6MissedBuySecondChance){assert.equal(copy.r6MissedBuySecondChance.contract,'r6-missed-buy-discovery-v1');assert.ok(['WAIT','NONE'].includes(copy.r6MissedBuySecondChance.status));assert.equal(copy.r6MissedBuySecondChance.tradeAuthorized,false);delete copy.r6MissedBuySecondChance;}
  let removed=0;
  function normalizeContainer(container,fallback){
   if(!container||typeof container!=='object')return;
   const local=new Map((container.positions||[]).map(position=>[position.symbol,position.shares])),sharesBySymbol=local.size?local:fallback;
   for(const position of container.positions||[])if(position.stockMomentumReview&&Object.hasOwn(position.stockMomentumReview,'shares')){
    assert.equal(position.stockMomentumReview.shares,position.shares,'Position exit recommendation uses exact remaining shares');
    delete position.stockMomentumReview.shares;removed++;
   }
   const rows=container.stockMomentumReviews;
   if(rows&&typeof rows==='object')for(const [symbol,row]of Object.entries(rows))if(row&&Object.hasOwn(row,'shares')){
    assert.equal(row.shares,sharesBySymbol.get(symbol),'Review copy uses the same exact remaining shares as the position');delete row.shares;removed++;
   }
  }
  const rootShares=new Map((copy.decision?.positions||[]).map(position=>[position.symbol,position.shares]));
  for(const key of ['decision','completedDecision','executionDecision'])normalizeContainer(copy[key],rootShares);
  for(const key of ['intradaySession','openingPlan'])normalizeContainer(key==='intradaySession'?copy.intradaySession?.plan:copy.openingPlan,rootShares);
  if(expectQqq){
   const qqq=copy.r6TemporaryQqqReview;assert.equal(qqq?.contract,'r6-temporary-qqq-review-v1');
   assert.equal(qqq?.status,'blocked','No QQQ opening is authorized by this closed-session fixture');
   assert.equal(qqq?.open,false);assert.equal(qqq?.shares,0);delete copy.r6TemporaryQqqReview;
  }else assert.equal(copy.r6TemporaryQqqReview,undefined);
  assert.equal(removed,expectedShares,'Only the known exact-share presentation copies are normalized for the historical golden');
  return copy;
 }
 assert.equal(hash(restorePriorShareReviewShape(analysis.body,{expectedShares:3})),expected.analysisSHA256);
 assert.equal(hash(restorePriorShareReviewShape(publishedOpening,{expectedShares:8,expectQqq:true})),expected.openingSHA256);
 const bytes={analysis:Buffer.byteLength(JSON.stringify(wire(analysis.body))),opening:Buffer.byteLength(JSON.stringify(wire(opening.body)))};
 assert(bytes.analysis<4500000&&bytes.opening<4500000,'Measure actual handler bytes, excluding exactly3test transport fields');
 assert(analysisMs<90000&&openingMs<90000,'Actual unchanged90-second account server budget must be met by this workload');
 assert.equal(opening.body.weeklyPolicy.status,'ACTIVE');assert.equal(api.fixture.account.weeklyState.FSeals.length,1);assert.equal(api.fixture.account.weeklyState.DSeals.length,1);
 fs.mkdirSync('work/r6-refresh-recovery',{recursive:true});fs.writeFileSync('work/r6-refresh-recovery/account-workload.json',JSON.stringify({passed:true,scope:'Invented500peers/53sessions/52records, actual handler; no private account or market network',analysisMs,openingMs,bytes,currentWorkloadMeasured:true,analysisEqualPublishedGolden:true,publishedOpeningGoldenMatchedAfterExactTwoPermissionDInverse:true,currentPermissionCopiesEqualConstructedAndSavedD:true,accountSHA256:hash(api.fixture.account)},null,2));
 console.log('PASS: current actual500-peer/52-record workload fits unchanged time/byte limits; original full golden retained after exact two permission-D inverses. '+JSON.stringify({analysisMs,openingMs,bytes}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
