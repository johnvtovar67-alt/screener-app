// Exact inverse of the confirmed nonauthorizing background-policy repair.
// Test tooling only; application plans, receipts and records never import it.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fixture=require('./fixtures/c1-background-policy-source-seams.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-r6-live-seams.cjs').restore(file,source);
 source=require('./c1-cash-authority-seams.cjs').restore(file,source);
 const patch=fixture.files[file];
 if(!patch||blob(source)!==patch.afterHash)return source;
 for(const {before,after}of [...patch.chunks].reverse()){
  assert.equal(source.split(after).length,2,'Unique background-policy comparison inverse: '+file);
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),patch.beforeHash,'Exact diagnostic-release source recovered: '+file);
 return source;
}
module.exports={restore,blob};
