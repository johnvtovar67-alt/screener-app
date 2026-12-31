// Historical source oracles may restore only a complete, exact application
// file snapshot from before the owner-authorized temporary QQQ integration.
// The after hash is checked before the original snapshot is returned. Runtime
// application code never imports this test-only helper.
const fixture=require('./fixtures/r6-temporary-qqq-source-inverse.json');
const {createHash}=require('node:crypto');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
// Undo only the two exact December 30 presentation edits before applying
// the original fixture. Both the input and the intermediate source are pinned.
function restoreVisibility(file,source,expected){
 const page=file==='pages/index.js'&&blob(source)==='0886712bee1a0e88ca9c4813a55658d24ecb9cc3';
 const card=file==='components/C1AccountOpportunities.js'&&blob(source)==='dfe2c9399a1c5b50451dbe7d2c6fdc2e8b6c1672';
 if(!page&&!card)return source;
 // Some historical checks read raw bytes. Decode only after the exact hash matches.
 const rows=source.toString('utf8').split('\n');
 if(page){
  rows[25]=rows[25].replace(',{MissingQqqReview}','');
  rows.splice(1333,4);
 }else{
  [rows[42],rows[43]]=[rows[43],rows[42]];
  rows.splice(5,16);
 }
 const original=rows.join('\n');
 if(blob(original)!==expected)throw new Error('Unexpected pre-visibility source: '+file);
 return original;
}
function restore(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 source=require('./c1-qqq-stock-priority-inverse.cjs').restore(file,source);
 const patch=fixture.files[file];
 if(!patch)return source;
 source=restoreVisibility(file,source,patch.afterHash);
 if(blob(source)!==patch.afterHash)return source;
 if(typeof patch.beforeSource!=='string'||blob(patch.beforeSource)!==patch.beforeHash)
  throw new Error('Temporary QQQ source inverse fixture failed its exact baseline hash: '+file);
 return patch.beforeSource;
}
module.exports={restore,blob};
