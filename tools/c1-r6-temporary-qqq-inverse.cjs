// Historical source oracles may restore only a complete, exact application
// file snapshot from before the owner-authorized temporary QQQ integration.
// The after hash is checked before the original snapshot is returned. Runtime
// application code never imports this test-only helper.
const fixture=require('./fixtures/r6-temporary-qqq-source-inverse.json');
const {createHash}=require('node:crypto');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 const patch=fixture.files[file];
 if(!patch||blob(source)!==patch.afterHash)return source;
 if(typeof patch.beforeSource!=='string'||blob(patch.beforeSource)!==patch.beforeHash)
  throw new Error('Temporary QQQ source inverse fixture failed its exact baseline hash: '+file);
 return patch.beforeSource;
}
module.exports={restore,blob};
