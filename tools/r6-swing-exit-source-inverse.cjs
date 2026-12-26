// Test-only exact inverse for the first R6 Monday Swing exit implementation.
// Older source oracles use it before their existing inverses. Runtime modules
// never import this helper. Unknown whole-file identities remain unchanged.
const fixture=require('./fixtures/r6-swing-exit-source-inverse.json');
const {createHash}=require('node:crypto');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 const patch=fixture.files[file];
 if(!patch||blob(source)!==patch.afterHash)return source;
 if(typeof patch.beforeSource!=='string'||blob(patch.beforeSource)!==patch.beforeHash)
  throw new Error('R6 Swing source inverse failed its exact baseline hash: '+file);
 return patch.beforeSource;
}
module.exports={restore,blob};
