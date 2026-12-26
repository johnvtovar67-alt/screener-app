const fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const recovery=require('./c1-r6-refresh-recovery-seams.cjs'),inverse=require('./c1-r6-live-seams.cjs'),fixture=require('./fixtures/c1-r6-live-source-seams.json'),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
assert.equal(fixture.baselineCommit,'41a8a08c85081f91319bd4b8140f404b4e59352f');assert.equal(fixture.contract,'c1-r6-live-source-inverse-v1');assert.equal(Object.keys(fixture.preservedFixtures).length,89);
for(const [file,p]of Object.entries(fixture.files)){
 const authorized=restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8')),weeklyBase=require('./c1-weekly-preparation-inverse.cjs').restore(file,authorized),quoteSource=require('./c1-r6-opening-quote-identity-seams.cjs').restore(file,weeklyBase),actual=recovery.restore(file,require('./c1-index-rebalance-inverse.cjs').restore(file,require('./c1-index-management-inverse.cjs').restore(file,quoteSource))),old=inverse.restore(file,actual);assert.equal(inverse.blob(actual),p.afterHash,file);assert.equal(inverse.blob(old),p.beforeHash,file);
 assert.equal(inverse.restore(file,old),old);const unknown=actual+'\n/* unreviewed */\n';assert.equal(inverse.restore(file,unknown),unknown);
}
for(const [file,pin]of Object.entries(fixture.preservedFixtures))assert.equal(sha(file),pin,'Original89 fixture bytes retained: '+file);
for(const [archived,original]of Object.entries({'c1-account-api-41a8.js':'pages/api/c1-account.js','c1-account-service-41a8.js':'lib/c1AccountService.js','c1-dated-book-41a8.js':'lib/c1DatedBook.js','c1-decision-copy-41a8.js':'lib/c1DecisionCopy.js'}))
 assert.equal(inverse.blob(fs.readFileSync('tools/fixtures/'+archived,'utf8')),fixture.files[original].beforeHash,'Exact published reader/handler: '+archived);
assert.equal(sha('lib/c1AccountSimulator.js'),'f03619319ea43465d2625e24866b70fffd811a8f1bfeccfa2582d7b49b6b9bd9');
assert.equal(sha('tools/generate-c1-account-simulator.cjs'),'0ec09e5cbf339ca5407683c527c655cd59625af424f3ce5d9edf28b3dd3a5728');
for(const generator of ['generate-c1-r6-native.cjs','generate-c1-r6-selection.cjs','generate-c1-r6-account-recovery-seams.cjs','generate-c1-r6-first-source-seams.cjs','generate-c1-r6-first-f-completion-seams.cjs','generate-c1-r6-opening-revision-seams.cjs'])execFileSync(process.execPath,['tools/'+generator,'--check'],{stdio:'inherit'});
for(const [file,row]of Object.entries(require('./fixtures/c1-r6-native-live-transports-v1.json').files)){
 let text=recovery.restore(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8')));assert.equal(createHash('sha256').update(text).digest('hex'),row.liveSHA256);
 for(const {before,after}of [...row.completeInverse].reverse()){assert.equal(text.split(after).length,2,file);text=text.replace(after,()=>before);}
 assert.equal(createHash('sha256').update(text).digest('hex'),row.acceptedSHA256,'Exact accepted native source restored: '+file);
}
console.log('PASS: exact prospective R6 source inverse, prior89 fixture bytes/canonical numerical engine unchanged, strict unknown rejection and generated sources.');
