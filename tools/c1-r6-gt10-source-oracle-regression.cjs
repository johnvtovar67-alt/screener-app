// Only historical source comparisons use this layer. Run from the checkout
// without a repository, network, generator invocation or runtime flags.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {files, restore, forward} = require('./c1-r6-gt10-inverse.cjs');
const {restoreAuthorizedOverlay}=require('./c1-account-policy-authorized-overlays.cjs');
const blob = text => createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex');
const hash = text => createHash('sha256').update(text).digest('hex');

// Anchor each restored file independently to its published predecessor.
const native = require('./fixtures/c1-r6-native-live-transports-v1.json').files;
const inherited = {
  'lib/c1WeeklyEngine.js': require('./fixtures/c1-r6-dec16-inverse.json'),
  'lib/c1WeeklyAccountBoundary.js': require('./fixtures/c1-r6-selection-display-inverse.json'),
  'lib/c1LiveInput.js': require('./fixtures/c1-r6-member-history-retry-inverse.json'),
  'lib/c1AccountDecision.js': require('./fixtures/c1-cash-authority-source-seams.json').files,
  'lib/c1PositionPresentation.js': require('./fixtures/c1-member-history-isolation-inverse.json'),
  'tools/generate-c1-r6-native.cjs': require('./fixtures/c1-r6-source-work-inverse.json')
};
const generated = ['lib/c1R6ActualFillReplay.js','lib/c1R6PaperEvents.js','lib/c1R6StockMomentumExit.js'];
assert.deepEqual(files.slice().sort(), [...Object.keys(inherited), ...generated].sort());
for (const file of files) {
  const current = require('./c1-saved-weekly-sale-inverse.cjs').restoreEligibility(file,restoreAuthorizedOverlay(file,fs.readFileSync(file,'utf8')));
  const old = restore(file, current);
  assert.notEqual(old, current, 'Unrecognized GT10 source '+file);
  if (generated.includes(file)) assert.equal(hash(old), native[file].liveSHA256, file);
  else assert.equal(blob(old), inherited[file][file].afterHash, file);
  assert.equal(forward(file, old), current, file);
  assert.equal(restore(file, old), old);
  assert.equal(forward(file, current), current);
  for (const text of [old, current]) {
    const changed = text+'\n// unreviewed edit\n';
    assert.equal(restore(file, changed), changed);
    assert.equal(forward(file, changed), changed);
    assert.equal(restore('unknown/'+file, text), text);
    assert.equal(forward('unknown/'+file, text), text);
  }
}
console.log('PASS: GT10 exact historical transport for '+files.length+' files, published anchors, round trip and unknown rejection.');
