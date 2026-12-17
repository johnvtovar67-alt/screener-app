'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const loader = require('./research-module-loader.cjs').createResearchModuleLoader();
const load = name => loader.load('lib/' + name + '.js');
const dispatch = load('c1WeeklyDispatch'), scope = dispatch.registerC1WeeklyContext({research:true});
dispatch.installC1WeeklyContextReader(() => scope);
const consumers = load('c1R6NativeSimulator').researchFeasibleOriginalFConsumers();
const {C1_FROZEN_OPTIONS:configs} = load('c1FrozenOptions');
const {c1WeeklyNativeQuoteValid:nativeQuoteValid} = load('c1WeeklySource');
const {canonicalObservation} = load('c1WeeklyRelativeFacts');
const {reviewRankSixF} = load('c1WeeklyRankSix');
const {createR6TrendReview} = load('c1R6TrendReview');
const {c1StockCooldownExpiry, nextC1PolicySession} = load('c1AccountStockCooldown');
const {previousMarketSessionDay, marketSessionCloseMinutes} = load('marketSession');
const {c1R6ScheduledF} = load('c1WeeklyPolicy');
const {applyR6Q5} = load('c1R6Q5');
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const symbols = ['AAA','BBB','CCC','DDD','EEE','FFF','GGG'];
const F = '2026-12-18';
function lock(symbol, triggerDate='2026-12-15', durationSessions=15) {
  return {symbol, triggerDate, durationSessions, completeHoldingPeriodVerified:true,
    loss:true, netRealizedPnl:-4.15, ...c1StockCooldownExpiry(triggerDate, durationSessions)};
}

// Use the live hard filters, sector walk, rank callback and GT10 observations
// with synthetic dated market evidence. No production account or provider.
function sample({heldSymbols=[], priorReserve=null, sourceDate=F, locked=['AAA','BBB'],
                 sectors={}, issuers={}, weak=[], missing=[], fault=()=>{}} = {}) {
  function frame(date) {
    return {date, decisionAt:date+'T22:00:00Z', universeSymbols:symbols, signals:[],
      universeEvidence:{sourceSessionDate:date, complete:true, exclusions:[]},
      prices:[...symbols,'SPY'].map(symbol=>({symbol, close:100, adjusted:true})),
      positionSignals:symbols.map((symbol,i)=>({symbol, sector:sectors[symbol] || symbol, price:100,
        researchFactors:{momentumPercentile:100-i, return120Ex20:60, return60Ex5:30, volatility60Pct:38},
        entryTiming:{available:true, asOf:date, relativeStrengthVerified:true,
          liquidityPass:true, averageDollarVolume20:4e8, stockReturn60:22, spyReturn60:3, qqqReturn60:2,
          alpha60VsSpy:19, alpha60VsQqq:20, stockReturn20:-1, spyReturn20:0, alpha20VsSpy:-1,
          sma20:weak.includes(symbol) ? 101 : 99}}))};
  }
  const today = frame(sourceDate), prior = frame(previousMarketSessionDay(sourceDate));
  for (const r of prior.positionSignals) if (missing.includes(r.symbol)) r.entryTiming.stale = true;
  const nativeFrame = {date:sourceDate, signals:[], positionSignals:structuredClone(today.positionSignals),
    prices:symbols.map(symbol=>({symbol, open:100, high:102, low:98, close:100, volume:4e6,
      nativeQualified:true, nativeUnitsQualified:true, tradeObserved:true}))};
  fault(nativeFrame);
  const month = sourceDate.slice(0,7);
  const feature = {date:sourceDate, decisionAt:today.decisionAt, intendedSymbols:symbols,
    sourceDomainSHA256:hash({date:sourceDate, intended:symbols, evaluated:today.positionSignals.map(({symbol,sector})=>({symbol,sector})), exclusions:[]}),
    publicFormationPeers:symbols, formationFeatureInput:{},
    rows:today.positionSignals.map(({symbol,researchFactors})=>({symbol, sourceEvaluated:true,
      sourceSignalField:'positionSignals', H60Allowed:true, originalMomentum:canonicalObservation(researchFactors,'momentumPercentile'),
      formation:{available:true, symbol, month, formationReturn:12, rSquared:0.8,
        bounds:{sourceDate:'2026-11-30', calendarStopExclusive:month+'-01', expectedObservations:220}}}))};
  let ranked;
  const inputs = {frame:today, feature, heldSymbols, nativeFrame, configs, nativeQuoteValid, ...consumers};
  const review = reviewRankSixF({...inputs, observeRanks:rows=>{ranked=rows;}});
  assert.equal(JSON.stringify(review), JSON.stringify(reviewRankSixF(inputs)), 'The observer must preserve GT10 output');
  assert(Array.isArray(ranked));
  return {review, ranked, heldSymbols, priorReserve, sourceDate, issuerOf:s=>issuers[s] || s,
    evidence:{complete:true, stockCooldowns:locked.map(s=>lock(s)), accountingRestrictions:[]},
    trend:createR6TrendReview([prior,today])};
}
function run(input) {
  const before = JSON.stringify(input), result = applyR6Q5(input);
  assert.equal(JSON.stringify(input),before,'Never mutate sealed inputs');
  assert.equal(JSON.stringify(result), JSON.stringify(applyR6Q5(input)), 'Reload must reproduce the same F decision');
  assert.equal(result.targetRows.map(r=>r.symbol).join(),result.targetSymbols.join());
  assert(result.targetSymbols.length<=3);
  return result;
}
function unchanged(input) { assert.equal(run(input),input.review,'GT10 identity without an authorized reserve'); }
for (const locked of [[],['AAA'],['AAA','DDD'],['DDD','EEE','FFF']]) unchanged(sample({locked}));
unchanged(sample({locked:['BBB'],weak:['AAA','CCC']}));
for (const locked of [['AAA','BBB'],['AAA','BBB','CCC']]) {
  const input = sample({locked}), review = run(input);
  assert.equal(review.q5.ordinarySymbols.join(),'AAA,BBB,CCC');
  assert.equal(review.targetSymbols.join(),'DDD,BBB,CCC');
  assert.equal(review.q5.reserve.symbol,'DDD');
  assert.equal(review.q5.reserve.replaced,'AAA');
  assert.equal(review.q5.reserve.rank,4);
  assert.equal(review.targetRows[0].FHardEvidence.rawSignalSHA256,input.ranked[3].hard.rawSignalSHA256);
  assert.equal(review.rankRetentionConstruction.selectedTargetRanks[0].rank,4);
  assert.equal(review.q5.requalification,null);
}
assert.equal(run(sample({weak:['DDD']})).q5.reserve.symbol,'EEE');
assert.equal(run(sample({weak:['DDD','EEE']})).q5.reserve.symbol,'FFF');
unchanged(sample({weak:['DDD','EEE','FFF']}));
unchanged(sample({missing:['DDD']}));
assert.equal(run(sample({locked:['AAA','BBB','DDD']})).q5.reserve.symbol,'EEE');
assert.equal(run(sample({issuers:{DDD:'CCC'}})).q5.reserve.symbol,'EEE');
assert.equal(run(sample({sectors:{DDD:'CCC'}})).q5.reserve.symbol,'EEE');
assert.equal(run(sample({sectors:{DDD:'BBB',EEE:'CCC',FFF:'CCC'}})).q5.reserve.replaced,'BBB');
unchanged(sample({sectors:{DDD:'CCC',EEE:'CCC',FFF:'CCC'}}));
assert.equal(run(sample({fault:n=>{n.positionSignals[3].researchFactors.volatility60Pct=110;}})).q5.reserve.symbol,'EEE');
assert.equal(run(sample({fault:n=>{n.positionSignals[3].entryTiming.averageDollarVolume20=2e8;}})).q5.reserve.symbol,'EEE');
unchanged(sample({fault:n=>{n.prices[3].nativeQualified=false;}}));
for (const change of [
  a=>{a.evidence.complete=false;},
  a=>{a.evidence.stockCooldowns[1].completeHoldingPeriodVerified=false;},
  a=>{a.evidence.stockCooldowns[1].loss=false;},
  a=>{a.evidence.stockCooldowns[1].netRealizedPnl=0;},
  a=>{a.evidence.stockCooldowns[1]=lock('BBB','2026-12-21');},
  a=>{a.evidence.stockCooldowns[1].expiresAfterSession='2027-02-01';},
  a=>{a.evidence.stockCooldowns[1]=a.evidence.stockCooldowns[0];},
  a=>{a.evidence.accountingRestrictions.push(lock('DDD'));},
  a=>{a.ranked[3].MOM=NaN;},
  a=>{a.ranked[3].native.allowed=false;},
  a=>{a.ranked[3].hard.status='UNKNOWN';},
  a=>{a.ranked[3].symbol='CCC';},
  a=>{a.review.sourceDate='2026-12-17';},
  a=>{a.review.reviewComplete=false;},
  a=>{a.trend=null;},
  a=>{a.issuerOf=()=>null;},
]) { const input=sample(); change(input); unchanged(input); }
const expiry=sample();
expiry.evidence.stockCooldowns[0]=lock('AAA','2026-12-04',10);
assert.equal(expiry.evidence.stockCooldowns[0].expiresAfterSession,F);
unchanged(expiry);
expiry.evidence.stockCooldowns[0]=lock('AAA','2026-12-07',10);
assert.equal(expiry.evidence.stockCooldowns[0].expiresAfterSession,'2026-12-21');
assert.equal(run(expiry).q5.reserve.symbol,'DDD');

const pending={heldSymbols:['DDD'],priorReserve:'DDD'};
const failed=run(sample(pending));
assert.equal(failed.q5.requalification.status,'failed');
assert.equal(failed.q5.ordinarySymbols.join(),'AAA,BBB,CCC');
assert.equal(failed.q5.reserve.symbol,'EEE','No consecutive assignment of a failed reserve');
assert.equal(failed.rankRetentionConstruction.genuineCompletedFHeldSymbols.join(),'DDD');
const early=run(sample({priorReserve:'DDD'}));
assert.equal(early.q5.requalification.status,'exited');
assert.equal(early.q5.reserve.symbol,'EEE');
const passed=run(sample({...pending,sectors:{CCC:'BBB'}}));
assert.equal(passed.q5.ordinarySymbols.join(),'AAA,BBB,DDD');
assert.equal(passed.q5.requalification.status,'passed','A fourth-ranked reserve can earn an ordinary seat');
assert.equal(passed.rankRetentionConstruction.retainedSymbols.length,0);
const high={heldSymbols:['AAA'],priorReserve:'AAA',locked:[]};
assert.equal(run(sample({...high,weak:['AAA']})).q5.requalification.reason,'r6-trend-invalidation');
assert.equal(run(sample({...high,weak:['AAA']})).q5.requalification.status,'failed');
assert.equal(run(sample({...high,missing:['AAA']})).q5.requalification.status,'unverified');
const incomplete=sample(high);
incomplete.review.reviewComplete=false;
assert.equal(run(incomplete).q5.requalification.status,'unverified');
const retained=run(sample({...pending,heldSymbols:['DDD','FFF']}));
assert.equal(retained.q5.ordinarySymbols.join(),'FFF,AAA,BBB');
assert.equal(retained.rankRetentionConstruction.retainedSymbols.join(),'FFF');
assert.equal(retained.q5.requalification.status,'failed');
assert.equal(retained.targetSymbols.join(),'FFF,CCC,BBB');
unchanged(sample({heldSymbols:['FFF','DDD'],locked:['AAA','BBB']}));
assert.equal(nextC1PolicySession(F),'2026-12-21');
let day=F;
for (let j=1;j<=5;j++) {
  day=nextC1PolicySession(day);
  if(j===4)assert.equal(marketSessionCloseMinutes(day),13*60);
  assert.equal(c1R6ScheduledF(day),j===5);
}
assert.equal(day,'2026-12-28');
assert.equal(nextC1PolicySession(day),'2026-12-29');
assert.equal(run(sample({...pending,sourceDate:day})).q5.requalification.status,'failed');
console.log('PASS: R6 one-reserve selection, verified locks, independent ordinary qualification and holiday cadence');
