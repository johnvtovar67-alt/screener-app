// Pin the R6 formation/opening decision implementation and prove the page
// integration contains only the reviewed, reversible Performance UI seams.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const baselinePage = 'a86f63333f808fec4b24f7efe7bfeb4e8fc1aa78fde2978d257b0d68fba046f3';
const unchangedTradingSources = {
  'pages/api/c1-account.js': '9346f58a9f7a753ffee43a514c15ea6cec623810234862d381e38609a0df3bf4',
  'lib/c1AccountDecision.js': '4bb929cda796f3c9bc5a95071df5910a6a1f5b871669f62231e56d2ead2bf591',
  'lib/c1AccountExecution.js': 'cdf277f7141c35c80909427d881d111d17aa1ff5bb6633512f303ca078a4c848',
  'lib/c1AccountExecutionView.js': '0f06d6951d572c88d95b64b4972e7631cdd5b9b8cadd8d55f4d7d0e744483887',
  'lib/c1AccountStockCooldown.js': 'b6f78b66f552a4a2a599f9038c893c50067e28e20d71e554f1af4ae33207c9b3',
  'lib/c1OpeningPriceReview.js': '8c6bce418920397c753da19707480085333d31aeb770367adf95dde918e64c9e',
  'lib/c1R6AccountLedger.js': '9a463a68950fffeee5858fcd9427979a0b7e0c29f14c96e9907e841e3cec1142',
  'lib/c1R6ActualFillReplay.js': 'b408a8446c276e5d700178cd31ba237f970a345945c39a68d75cbd6e1a1f5f4f',
  'lib/c1R6NativeSimulator.js': 'e86c7e5d2a82a2d8ca618728fa5dde6baa762d0666b9540aa79222fe4300b797',
  'lib/c1R6Q5.js': '4cac471757a483063628f5c4bd040cd48e3c778ae233dc2893ce565106a9abf4',
  'lib/c1R6Q5Policy.js': '46423bb62638e1509f7172889fd9725c15c3e7d91c4b75023834927c632ce7c7',
  'lib/c1R6Q5Review.js': 'ec19dee1216d80b6992099a599134f82a775449112ccfcea6486376b69bb6e8a',
  'lib/c1WeeklyEngine.js': 'ebbb3a9df78462d227204a2d3aa31fd42f00088236282b93d80bfaaced72889b',
  'lib/c1WeeklyFormation.js': '95946417461f54e0ed386af03d1bbcabca867db3d1bf459c7389a5b056628959',
  'lib/c1WeeklyPolicy.js': '5ff7852bd2696090d8bf3e2cb21fd57356517320f6633a0591d8d2012d290c3d',
  'lib/c1WeeklyRankSix.js': '952cae3b79ed5182ecb6c545a562531ac2a63d06ca866afb26c3f3eaa3354750',
};
for (const [file, expected] of Object.entries(unchangedTradingSources)) {
  const actual = fs.readFileSync(path.join(root, file));
  let baseline = actual;
  if (file === 'lib/c1AccountExecutionView.js') {
    baseline = require('./c1-qqq-entry-stage2-inverse.cjs').restore(file, actual.toString('utf8'));
    assert.notEqual(baseline, actual.toString('utf8'), 'The exact gated QQQ binding is reversed before comparing unaffected account/trading source');
  }
  if (file === 'pages/api/c1-account.js') {
    const {restore} = require('./c1-performance-page-inverse.cjs');
    const source = actual.toString('utf8');
    baseline = restore(file, source);
    assert.notEqual(baseline, source, 'The exact approved post-send observer is present');
    const changed = source.replace('store===storage', 'true');
    assert.notEqual(changed, source);
    assert.equal(restore(file, changed), changed, 'A modified observer cannot receive a historical pass');
  } else {
    baseline = require('./c1-performance-page-inverse.cjs').restore(file, baseline.toString('utf8'));
  }
  assert.equal(sha256(baseline), expected, `${file} must reconstruct the approved production base`);
}

const pageSource = fs.readFileSync(path.join(root, 'pages/index.js'), 'utf8');
const {restoreSaleReview} = require('./c1-performance-page-inverse.cjs');
let page = restoreSaleReview(pageSource);
assert.notEqual(page, pageSource);
const altered = pageSource.replace('startSaleReview(', 'changedReview(');
assert.notEqual(altered, pageSource);
assert.equal(restoreSaleReview(altered), altered, 'A modified page cannot receive a historical pass');
function restoreOnce(current, original, description) {
  assert.equal(page.split(current).length, 2, `One exact ${description} UI seam is present`);
  page = page.replace(current, original);
}
restoreOnce("import dynamic from 'next/dynamic';\n", '', 'dynamic component import');
restoreOnce("const C1PerformanceTab=dynamic(()=>import('../components/C1PerformanceTab'),{ssr:false,loading:()=> <section className=\"card\" aria-label=\"R6 investment performance\"><p role=\"status\">Opening Performance…</p></section>});\n", '', 'lazy component declaration');
restoreOnce('{tab!=="performance"&&<button disabled={busy} onClick={handleReload}>{busy?"Reloading...":"Reload"}</button>}', '<button disabled={busy} onClick={handleReload}>{busy?"Reloading...":"Reload"}</button>', 'trading Reload isolation');
restoreOnce('["opportunities","portfolio","themes","single","performance"]', '["opportunities","portfolio","themes","single"]', 'navigation item');
restoreOnce('    {tab==="performance"&&<C1PerformanceTab accountKey={syncKey}/>}\n', '', 'performance panel mount');
restoreOnce('setTab(nextTab);if(nextTab==="performance")return;', 'setTab(nextTab);', 'performance navigation short-circuit');
assert.equal(sha256(page), baselinePage, 'Removing only the six reviewed UI seams reconstructs the exact pre-feature production page');
console.log(`PASS: ${Object.keys(unchangedTradingSources).length} trading/formation/execution modules and the app page reconstruct the exact baseline after reversing only the approved post-send observer and six Performance UI seams.`);
