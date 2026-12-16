// Test-only exact inverse to deployed 43a7ca0; never used in the live engine.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const pins=require('./fixtures/c1-r6-accepted-momentum-inverse.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-saved-weekly-sale-inverse.cjs').restorePerformance(file,source);
 const pin=pins[file];
 if(!pin||blob(source)!==pin.afterHash)return source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(source.split(after).length,2);
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),pin.beforeHash);
 return source;
}
module.exports={restore};
