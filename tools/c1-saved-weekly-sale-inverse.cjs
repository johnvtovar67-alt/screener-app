// Historical source comparisons only. The current application and all
// behavior/financial tests always run the deployed recorder source directly.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const files=require('./fixtures/c1-saved-weekly-sale-inverse.json');
const {restore:restoreGT10}=require('./c1-r6-gt10-inverse.cjs');
const blob=text=>createHash('sha1').update('blob '+Buffer.byteLength(text)+'\0').update(text).digest('hex');

function undo(file,source,pin){
 source=require('./c1-performance-page-inverse.cjs').restore(file,source);
 if(!pin||blob(source)!==pin.afterHash)return source;
 for(const {before,after} of [...pin.chunks].reverse()){
  assert.equal(source.split(after).length,2);
  source=source.replace(after,()=>before);
 }
 assert.equal(blob(source),pin.beforeHash,file);
 return source;
}
function restoreQ5(file,source){
 source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 source=require('./c1-index-management-inverse.cjs').restore(file,source);
 return undo(file,source,require('./fixtures/c1-r6-q5-inverse.json').files[file]);
}
function restorePerformance(file,source){
 source=restoreQ5(file,source);
 return undo(file,source,require('./fixtures/c1-r6-reload-performance-inverse.json')[file]);
}
function restoreEligibility(file,source){
 source=restorePerformance(file,source);
 return undo(file,source,require('./fixtures/c1-r6-eligibility-refresh-inverse.json')[file]);
}
function restoreDec16(file,source){
 source=restoreEligibility(file,source);
 source=undo(file,source,require('./fixtures/c1-r6-current-execution-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-execution-quote-display-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-opportunities-copy-inverse.json')[file]);
 source=restoreGT10(file,source);
 return undo(file,source,require('./fixtures/c1-r6-dec16-inverse.json')[file]);
}
function restoreReconciledOrders(file,source){
 source=restoreDec16(file,source);
 return undo(file,source,require('./fixtures/c1-r6-reconciled-orders-inverse.json')[file]);
}
function restorePlainOpeningCopy(file,source){
 source=restoreReconciledOrders(file,source);
 return undo(file,source,require('./fixtures/c1-r6-plain-opening-copy-inverse.json')[file]);
}
function restoreHistoryRetry(file,source){
 source=restoreGT10(file,source);
 return undo(file,source,require('./fixtures/c1-r6-member-history-retry-inverse.json')[file]);
}
function restoreCooldownTargetOpening(file,source){
 source=restoreReconciledOrders(file,source);
 return undo(file,source,require('./fixtures/c1-r6-cooldown-target-opening-inverse.json')[file]);
}
function restoreSelectionDisplay(file,source){
 source=restoreCooldownTargetOpening(file,source);
 source=restoreHistoryRetry(file,source);
 source=restorePlainOpeningCopy(file,source);
 return undo(file,source,require('./fixtures/c1-r6-selection-display-inverse.json')[file]);
}
function restoreDailyRefresh(file,source){
 source=restoreSelectionDisplay(file,source);
 source=undo(file,source,require('./fixtures/c1-r6-after-close-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-statement-confirmation-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-in-kind-journal-replay-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-schwab-qualified-dividend-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-dec15-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-cash-display-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-source-work-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-protective-opening-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-dec14-trade-save-inverse.json')[file]);
 return undo(file,source,require('./fixtures/c1-daily-timeout-inverse.json')[file]);
}
function restoreMemberHistory(file,source){
 source=restoreDailyRefresh(file,source);
 source=undo(file,source,require('./fixtures/c1-partial-account-facts-inverse.json')[file]);
 return undo(file,source,require('./fixtures/c1-member-history-isolation-inverse.json')[file]);
}
function restoreOpeningTransport(file,source){source=require('./c1-qqq-entry-stage2-inverse.cjs').restore(file,source);source=restoreMemberHistory(file,source);source=undo(file,source,require('./fixtures/c1-r6-shared-tabs-inverse.json')[file]);return undo(file,source,require('./fixtures/c1-r6-opening-transport-inverse.json')[file]);}
function restore(file,source){source=require('./c1-r6-missed-buy-second-chance-inverse.cjs').restore(file,source);
 source=require('./c1-index-management-inverse.cjs').restore(file,source);
 source=restoreOpeningTransport(file,source);
 source=undo(file,source,require('./fixtures/c1-r6-opening-membership-inverse.json')[file]);
 source=undo(file,source,require('./fixtures/c1-r6-preopen-hardening-inverse.json')[file]);
 return undo(file,source,files[file]||require('./fixtures/c1-r6-exited-opening-inverse.json')[file]);
}
module.exports={restoreQ5,restorePerformance,restoreEligibility,restore,restoreDec16,restoreReconciledOrders,restoreOpeningTransport,restoreMemberHistory,restoreDailyRefresh,restoreSelectionDisplay,restorePlainOpeningCopy,restoreHistoryRetry,restoreCooldownTargetOpening};
