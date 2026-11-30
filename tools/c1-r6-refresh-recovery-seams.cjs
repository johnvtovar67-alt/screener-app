// Test-only exact inverse. Unknown edits never receive a historical oracle pass.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),fixture=require('./fixtures/c1-r6-refresh-recovery-source-seams-v1.json');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function restore(file,source){source=require('./c1-r6-account-recovery-seams.cjs').restore(file,source);const row=fixture.files[file];if(!row||blob(source)!==row.afterHash)return source;
 for(const chunk of [...row.chunks].reverse()){assert.equal(source.split(chunk.after).length,2);source=source.replace(chunk.after,()=>chunk.before);}
 assert.equal(blob(source),row.beforeHash,'Exact publishedc76 source restored: '+file);return source;
}
module.exports={restore,blob};
