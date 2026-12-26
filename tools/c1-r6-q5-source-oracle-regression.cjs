// Only historical source comparisons use the inverse. Runtime behavior tests
// load the current application. Run offline without a git checkout.
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {restoreQ5}=require('./c1-saved-weekly-sale-inverse.cjs');
const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
const restoreTemporaryQqq=require('./c1-r6-temporary-qqq-inverse.cjs').restore;
const {baselineCommit,files,priorFixtures}=require('./fixtures/c1-r6-q5-inverse.json');
const sha=s=>createHash('sha256').update(s).digest('hex');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
assert.equal(baselineCommit,'36e1d77338aed50f3bffa29895103f86ffb844e0');
// Exact independent anchors from the deployed GT10 release.
const published={
  'components/C1AccountOpportunities.js':'0c9934573bbed134c86f9606921b56b29612bfdfe92094247a13e7f430e55961',
  'components/C1AccountOpportunitiesView.js':'7c830a27ee9c2ea19e0a6dd0870687439c6b0a06108b86caa8d2911dba0805cc',
  'lib/c1AccountDecision.js':'0c807470d222fdeb2936c32f929b750464a5c190c7b23d872cb16c66578b6fec',
  'lib/c1PositionPresentation.js':'69aefeadb6686496fa1cc3e7f08f27d15dacd8b5d3731d5856fa09efd7cf46ef',
  'lib/c1R6ActualFillReplay.js':'c1456683a68a0df05af4ba75101dd8d6fa27290e2d781d1dd6d1305b3b316fb9',
  'lib/c1R6PaperEvents.js':'6a52ece290043bc8bf93e5f2ce11abd39717711d1db2fea88c7c1af45ac8add7',
  'lib/c1R6StockMomentumExit.js':'63d8289e9859a3d65c90099ca3eb690a5471c048b74ca5d2339b75c9572a4680',
  'lib/c1WeeklyAccountBoundary.js':'46bad52a0d4db958d6f5accd44bd8c590163e9971b8329cc7776de155eff5927',
  'lib/c1WeeklyEngine.js':'735a5c35fc1253e054fdf3add3a285fe1644f38427d96a5f8eb93b2730bff69d',
  'lib/c1WeeklyRankSix.js':'bbd2db0f15f511cd7db1f110f38db02b4a0252f5d3e28dabf3f2aa9d36eac19d',
  'pages/api/version.js':'af63f673ded8de05b2a5c05fb12bbcbd1ac331b1beccde689fad659ce2ab80ea',
  'tools/generate-c1-r6-native.cjs':'3ca272083fe7fa7c678cfd82f348561682ce79468c0552836454fae5ecc74e5e',
  'tools/generate-c1-r6-selection.cjs':'f2f8d01018e2e30d3ab8b102f1663d948c868af19677c3f589576881dbce58f0',
};
for(const file of Object.keys(files))assert(Object.hasOwn(published,file),file);
for(const [file,pin] of Object.entries(published)){
 const raw=require('./c1-index-management-inverse.cjs').restore(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8'))),prior=restoreQ5(file,raw);
 assert.equal(sha(prior),pin,file);
 if(!Object.hasOwn(files,file)) continue;
 const row=files[file];
 assert.equal(blob(prior),row.beforeHash,file);
 assert.equal(blob(raw),row.afterHash,file);
 assert.notEqual(prior,raw,file);
 let restored=prior;
 for(const {before,after} of row.chunks){
  assert(before&&after&&before!==after,file);
  assert.equal(restored.split(before).length,2,file);
  restored=restored.replace(before,()=>after);
 }
 assert.equal(restored,raw,file);
 assert.equal(restoreQ5(file,prior),prior,file);
 assert.equal(restoreQ5('unknown/'+file,raw),raw,file);
 for(const extra of [' ', '\n// unexpected change']){
  const changed=raw+extra;
  assert.equal(restoreQ5(file,changed),changed,file);
 }
}
assert.equal(priorFixtures.length,169);
assert.equal(sha(priorFixtures.map(f=>sha(restoreTemporaryQqq(f,fs.readFileSync(f))) +'  '+f+'\n').join('')),
 'd3e6aa15a7aac0494acbd4859f0c382e7ba2d587e60284432c2a08b90e44c758');
console.log('PASS: Q5 exact GT10 release source round trip, unknown edit rejection and all 169 published fixture identities.');
