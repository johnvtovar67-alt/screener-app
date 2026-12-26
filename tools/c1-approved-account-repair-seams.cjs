// Exact test-only inverse of the explicitly owner-approved account repair.
// No runtime/account code imports this tool; unknown sources retain identity.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fixture=require('./fixtures/c1-approved-account-repair-source-seams.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-temporary-qqq-receipt-seams.cjs').restore(file,source);
 source=require('./c1-r6-live-seams.cjs').restore(file,source);
 source=require('./c1-approved-repair-diagnostics-seams.cjs').restore(file,source);
 const patch=fixture.files[file];if(!patch||blob(source)!==patch.afterHash)return source;
 for(const chunk of [...patch.chunks].reverse()){
  assert.equal(source.split(chunk.after).length,2,'Unique approved account repair inverse: '+file);
  source=source.replace(chunk.after,()=>chunk.before);
 }
 assert.equal(blob(source),patch.beforeHash,'Exact published approved account source: '+file);
 return source;
}
module.exports={restore,blob};
