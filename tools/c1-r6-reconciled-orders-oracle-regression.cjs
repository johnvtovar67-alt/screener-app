// Check only the exact operational patch. Historical checks keep their own
// before/after hashes, while behavioral tests always exercise current source.
const assert=require('node:assert/strict'),fs=require('node:fs'),{createHash}=require('node:crypto');
const {restoreDec16,restoreReconciledOrders:restore}=require('./c1-saved-weekly-sale-inverse.cjs');
const pins=require('./fixtures/c1-r6-reconciled-orders-inverse.json');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
assert.equal(Object.keys(pins).length,8);
for(const [file,pin] of Object.entries(pins)){
 const current=require('./r6-swing-exit-source-inverse.cjs').restore(file,fs.readFileSync(file,'utf8'));
 const raw=restoreDec16(file,current);
 assert.equal(blob(raw),pin.afterHash,file);
 const prior=restore(file,raw);
 assert.equal(blob(prior),pin.beforeHash,file);
 assert.equal(restore(file,prior),prior);
 const unknown=raw+'\n// synthetic unreviewed change\n';
 assert.equal(restore(file,unknown),unknown);
}
console.log('PASS: exact eight-file inverse, unchanged historical pins, idempotence and unknown-input rejection.');
