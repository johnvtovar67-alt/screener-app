// Test-only exact inverse of the 2026-12-23 supplementary weekly-source
// failure-boundary correction. Runtime never imports this helper.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fixture=require('./fixtures/c1-weekly-preparation-isolation-inverse.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 const patch=fixture.files[file];if(!patch||blob(source)!==patch.afterHash)return source;
 for(const {before,after}of [...patch.chunks].reverse()){
  assert.equal(source.split(after).length,2,'Unique reviewed weekly preparation inverse: '+file);
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),patch.beforeHash,'Exact pre-isolation source restored: '+file);
 return source;
}
module.exports={restore,blob};
