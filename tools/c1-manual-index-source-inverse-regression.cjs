const assert=require('node:assert/strict'),fs=require('node:fs');
const seams=require('./c1-manual-index-fallback-source-seams.cjs');
for(const [file,item]of Object.entries(seams.fixture.files)){
 const current=fs.readFileSync(file,'utf8'),before=fs.readFileSync(item.beforeFixture,'utf8');
 assert.equal(seams.blob(current),item.afterHash,file+' exact fallback post-image');
 assert.equal(seams.blob(before),item.beforeHash,file+' exact production pre-image');
 assert.equal(seams.restore(file,current),before,file+' exact owner-fallback inverse');
 assert.equal(seams.restore(file,before),before,file+' idempotent inverse');
 assert.equal(seams.restore(file,current+'\n// unreviewed'),current+'\n// unreviewed',file+' rejects arbitrary source');
}
console.log('PASS: exact and idempotent source-only test inverses for fallback-integrated FMP providers and weekly receipt binding.');
