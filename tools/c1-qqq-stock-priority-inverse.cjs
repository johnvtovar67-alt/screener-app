// Test-only inverse of the exact December 31 stock-priority repair.
// A changed source cannot receive a historical equality pass.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const patch=require('./fixtures/r6-qqq-stock-priority-inverse.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 if(file!==patch.file||blob(source)!==patch.afterHash)return source;
 let restored=source.toString('utf8');
 for(const item of [...patch.chunks].reverse()){
  assert.equal(restored.split(item.after).length,2,'Unique exact stock-priority inverse');
  restored=restored.replace(item.after,()=>item.before);
 }
 assert.equal(blob(restored),patch.beforeHash,'Exact previous live source restored');
 return restored;
}
module.exports={restore,blob};
