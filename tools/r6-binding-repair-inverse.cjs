// Exact test-only inverse for the two binding repairs. Unknown edits are not accepted.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),rows=require('./fixtures/r6-binding-repair-inverse.json');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function restore(file,s){const r=rows[file];if(!r||blob(s)!==r.afterHash)return s;
 for(const c of [...r.chunks].reverse()){assert.equal(s.split(c.after).length,2);s=s.replace(c.after,()=>c.before);}
 assert.equal(blob(s),r.beforeHash);return s;}
module.exports={restore,blob};
