// Exact inverse of diagnostic-only cron additions for immutable older oracles.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const seams=require('./fixtures/c1-index-diagnostic-source-seams.json');
const blob=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
function restore(file,source){
 // Restore only the reviewed read-only FMP comparison scheduling condition.
 if(file==='pages/api/cron/c1-index.js'){
  const after="if ((result.status === 'advanced' || (result.status === 'already-current' && new Date().getUTCMinutes()<15)) && typeof collectC1FmpMembershipDiagnostic === 'function')";
  const before="if (result.status === 'advanced' && typeof collectC1FmpMembershipDiagnostic === 'function')";
  if(source.includes(after)){
   assert.equal(source.split(after).length,2);source=source.replace(after,before);
   assert.equal(blob(source),'a76c2ca70f93987c83c05b13acf432517160db4b','Exact previous diagnostic cron');
  }
 }

 source=require('./c1-r6-live-seams.cjs').restore(file,source);
 source=require('./c1-r6-account-recovery-seams.cjs').restore(file,source);
 const record=seams[file];if(!record||blob(source)===record.baselineBlob)return source;
 assert.equal(blob(source),record.authorizedBlob,'Complete authorized index diagnostic source: '+file);
 for(const {before,after} of [...record.chunks].reverse()){
  assert.equal(source.split(after).length,2,'Unique index diagnostic seam: '+file);source=source.replace(after,before);
 }
 assert.equal(blob(source),record.baselineBlob,'Original index diagnostic source oracle: '+file);return source;
}
module.exports={restore};
