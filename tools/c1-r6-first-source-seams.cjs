// Exact test-only inverse from the released6088 application. Unknown edits stay unknown.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),fixture=require('./fixtures/c1-r6-first-source-seams-v2.json');
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){source=require('./c1-r6-first-f-completion-seams.cjs').restore(file,source);source=require('./c1-manual-index-fallback-source-seams.cjs').restore(file,source);const row=fixture.files[file];if(!row||blob(source)!==row.afterHash)return source;
 for(const chunk of [...row.chunks].reverse()){assert.equal(source.split(chunk.after).length,2);source=source.replace(chunk.after,()=>chunk.before);}
 assert.equal(blob(source),row.beforeHash,'Exact published6088 first-source inverse: '+file);return source;
}
module.exports={restore,blob};
