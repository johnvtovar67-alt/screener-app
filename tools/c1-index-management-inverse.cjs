const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fixture=require('./fixtures/c1-index-management-inverse.json');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const continuity=require('./fixtures/c1-index-opening-continuity-inverse.json');
function restore(file,source){
 const current=continuity.files[file];
 if(current&&blob(source)===current.afterHash){
  source=current.chunks[0].before;assert.equal(blob(source),current.beforeHash);
 }
 const patch=fixture.files[file];if(!patch||blob(source)!==patch.afterHash)return source;
 const result=patch.chunks[0].before;assert.equal(blob(result),patch.beforeHash);return result;
}
module.exports={restore};
