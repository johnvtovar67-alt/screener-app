// Exact test-only inverse of the owner-approved missed-buy wiring.
// Runtime application code never imports this helper; unknown edits retain identity.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const fixture=require('./fixtures/r6-missed-buy-second-chance-inverse.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\\0').update(source).digest('hex');
function restore(file,source){
 const row=fixture.files[file];
 if(!row||blob(source)!==row.afterHash)return source;
 assert.equal(blob(row.beforeSource),row.beforeHash,'Exact pre-missed-buy source fixture: '+file);
 return row.beforeSource;
}
module.exports={restore,blob};
