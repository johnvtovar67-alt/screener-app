// Exact test-only inverse for the fully gated QQQ entry follow-up.
// Application code never imports this helper. Unknown or edited sources retain identity.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const patch={
 file:'lib/c1AccountExecutionView.js',
 beforeHash:'e25d26a251d58ef476c098d8a2e7b607f4a0e8b1',
 afterHash:'c5290f1b50e99bcbfbe850e5d10022821cce65a2',
 before:"   // exits. New entries are enabled by a follow-up release after this target\n   // is live, so reverting code can never strand a temporary lot.\n   newEntriesEnabled:false,",
 after:"   // exits. Stage 1 is live and verified before enabling new entries here.\n   // Reverting this follow-up returns to the exit-capable Stage 1 release.\n   newEntriesEnabled:true,"
};
const blob=source=>createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex');
function restore(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 source=require('./c1-qqq-stock-priority-inverse.cjs').restore(file,source);
 if(file!==patch.file||blob(source)!==patch.afterHash)return source;
 assert.equal(source.split(patch.after).length,2,'One exact Stage 2 QQQ entry binding is present');
 const restored=source.replace(patch.after,()=>patch.before);
 assert.equal(blob(restored),patch.beforeHash,'Stage 2 restores the exact exit-capable Stage 1 source');
 return restored;
}
module.exports={restore,blob,patch};
