// Exact test-only inverse of the owner-authorized prospective R6 integration.
// Runtime never imports this helper. Old oracle source/economic pins remain.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fixture=require('./fixtures/c1-r6-live-source-seams.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-qqq-entry-stage2-inverse.cjs').restore(file,source);
 source=require('./c1-r6-temporary-qqq-inverse.cjs').restore(file,source);
 source=require('./r6-swing-exit-source-inverse.cjs').restore(file,source);
 source=require('./c1-performance-page-inverse.cjs').restore(file,source);
 source=require('./c1-weekly-preparation-inverse.cjs').restore(file,source);
 source=require('./c1-index-management-inverse.cjs').restore(file,source);
 source=require('./c1-index-rebalance-inverse.cjs').restore(file,source);
 source=require('./c1-r6-refresh-recovery-seams.cjs').restore(file,source);
 const patch=fixture.files[file];if(!patch||blob(source)!==patch.afterHash)return source;
 for(const {before,after}of [...patch.chunks].reverse()){
  assert.equal(source.split(after).length,2,'Unique reviewed R6 inverse: '+file);source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),patch.beforeHash,'Exact verified41a8 old-policy source: '+file);return source;
}
module.exports={restore,blob};
