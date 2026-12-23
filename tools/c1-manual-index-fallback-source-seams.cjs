const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const fixture=require('./fixtures/c1-manual-index-source-hashes.json');
const blob=source=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 const item=fixture.files[file];if(!item)return source;
 const current=blob(source);if(current===item.beforeHash)return source;if(current!==item.afterHash)return source;
 const before=fs.readFileSync(item.beforeFixture,'utf8');assert.equal(blob(before),item.beforeHash,'Exact pinned pre-fallback source fixture');return before;
}
module.exports={restore,blob,fixture};
