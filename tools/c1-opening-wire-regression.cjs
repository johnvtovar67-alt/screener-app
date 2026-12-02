// Exercise the production encoder, authenticated opening reader, recovery and
// normal response validation on a synthetic 500-symbol account decision.
const assert = require('node:assert/strict');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const loader = createResearchModuleLoader();
const {compactC1OpeningResponse} = loader.load('lib/c1RefreshResponse.js');
const {readC1OpeningReview} = loader.load('lib/c1OpeningReviewRead.js');
const copy = value => JSON.parse(JSON.stringify(value));
const candidates = Array.from({length:500}, (_, index) => ({symbol:'T'+index, sector:'Technology', score:index}));
const decision = {contract:'c1-account-decision-v1',decisionId:'offline-1',revision:9,positions:[],
 stockScreen:{candidates},weeklyScreenEvidence:{ratings:candidates}};
const view = {decision,executionDecision:copy(decision),completedDecision:{...copy(decision),decisionId:'offline-close'},
 openingError:'Index membership changed',openingPlan:null,manualRecommendations:{orders:[]}};
(async()=>{
 const wire=compactC1OpeningResponse(view);
 assert.deepEqual(copy(wire.openingWireCopies),{executionDecision:['*'],completedDecision:['stockScreen','weeklyScreenEvidence']});
 const requests=[];
 const read=async body=>readC1OpeningReview('offline-key',()=>true,async(url,init)=>{
  requests.push(init.method);
  assert.equal(init.headers['x-c1-opening-copies'],'1');
  // An interrupted response must recover with GET; never replay the POST.
  if(requests.length===1)throw new TypeError('connection interrupted');
  return Response.json(body);
 });
 const recovered=await read(wire);
 assert.deepEqual(requests,['POST','GET']);
 assert.deepEqual(copy(recovered.execution),copy(view));
 recovered.execution.executionDecision.stockScreen.candidates.pop();
 assert.equal(recovered.execution.decision.stockScreen.candidates.length,500);
 assert.deepEqual(copy((await read(view)).execution),copy(view));
 for(const aliases of [{decision:['*']},{completedDecision:['__proto__']},{completedDecision:['*']},{executionDecision:['*','*']}]){
  await assert.rejects(read({...wire,openingWireCopies:aliases}),error=>error.code==='ACCOUNT_RESPONSE_INVALID');
 }
 const changed=copy(view);
 changed.completedDecision.stockScreen.candidates[0].score=-1;
 const updated=await read(compactC1OpeningResponse(changed));
 assert.deepEqual(copy(updated.execution),changed);
 const originalBytes=Buffer.byteLength(JSON.stringify(view)),wireBytes=Buffer.byteLength(JSON.stringify(wire));
 assert(wireBytes<originalBytes*.4);
 console.log('PASS: identical decisions and independent copies restored after read-only recovery, changed evidence preserved, malformed aliases rejected; synthetic wire bytes '+originalBytes+' -> '+wireBytes+'.');
})().catch(error=>{console.error(error);process.exitCode=1;});
