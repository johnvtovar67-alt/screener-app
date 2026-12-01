// Historical source comparisons only. The current application and all
// behavior/financial tests always run the deployed recorder source directly.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const files=require('./fixtures/c1-saved-weekly-sale-inverse.json');
const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex');

function restore(file,source){
 const pin=files[file]||require('./fixtures/c1-r6-exited-opening-inverse.json')[file];
 if(!pin||blob(source)!==pin.afterHash)return source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(source.split(after).length,2);
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),pin.beforeHash,file);
 return source;
}
module.exports={restore};
