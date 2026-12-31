// Restore the exact previously deployed source for the unchanged historical
// workload oracle. Unknown edits are never accepted by this inverse.
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const fixture=require('./fixtures/c1-fmp-index-source-inverse.json');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function restore(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 source=require('./r6-binding-repair-inverse.cjs').restore(file,source);
 source=require('./c1-weekly-preparation-inverse.cjs').restore(file,source);
 const row=fixture[file];if(!row||blob(source)!==row.afterHash)return source;
 assert.equal(blob(row.before),row.beforeHash);return row.before;
}
module.exports={restore};
