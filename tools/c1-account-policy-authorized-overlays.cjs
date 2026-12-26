const assert=require('node:assert/strict');
const {blob}=require('./c1-account-policy-seams.cjs');
const fixture=require('./fixtures/c1-account-policy-authorized-overlays-v3.json');

function restoreAuthorizedOverlay(file,source){
 source=require('./c1-r6-temporary-qqq-inverse.cjs').restore(file,source);
 const patch=fixture.files[file];
 if(!patch)return source;
 assert.equal(blob(source),patch.afterHash,'Current source matches the owner-authorized overlay: '+file);
 assert.equal(blob(patch.before),patch.beforeHash,'Overlay base is the recorded production source: '+file);
 assert.equal(source,patch.after,'Overlay captures the complete current source: '+file);
 return patch.before;
}

module.exports={restoreAuthorizedOverlay};
