'use strict';
const assert = require('node:assert/strict');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const firstClose = '2026-12-18', warm = '2026-12-17', next = '2026-12-21';
const load = date => createResearchModuleLoader(process.cwd(), {
  'lib/c1R6TrendPolicy.js': {r6TrendFirstClose: () => date}
});
const loader = load(firstClose);
const {createR6TrendReader} = loader.load('lib/c1R6Trend.js');
const {compileC1LiveInput} = createResearchModuleLoader(process.cwd()).load('lib/c1LiveInput.js');
const {c1WeeklySourceCalendar} = loader.load('lib/c1WeeklySource.js');
const copy = value => JSON.parse(JSON.stringify(value));
const frame = date => ({
  date, decisionAt: date + 'T22:00:00.000Z', universeSymbols: ['T0'],
  prices: [{symbol: 'T0', date, close: 99, adjusted: true}, {symbol: 'SPY', date, close: 110, adjusted: true}],
  signals: [{symbol: 'T0', price: 99, entryTiming: {
    available: true, relativeStrengthVerified: true, asOf: date,
    sma20: 100, stockReturn20: -1, spyReturn20: 1, alpha20VsSpy: -2
  }}], positionSignals: []
});
const frames = new Map([warm, firstClose, next].map(date => [date, frame(date)]));
const read = createR6TrendReader({frames, firstClose});
assert.equal(createR6TrendReader({frames, firstClose: null})('T0', next).active, false);
assert.throws(() => createR6TrendReader({frames, firstClose: '2026-12-19'}), /exchange session/);
assert.equal(read('T0', warm).active, false);
assert.equal(read('T0', firstClose).invalid, true, 'preceding close valid for entry');
assert.equal(read('T0', firstClose, warm).invalid, false, 'preceding close excluded from sale');
assert.equal(read('T0', next, firstClose).invalid, true, 'Friday through Monday includes day of purchase');
assert.equal(read('T0', next, next).invalid, false, 'pre-ownership weakness excluded');
assert.equal(read('T0', next, 'missing').invalid, false);
assert.equal(read('T0', next).prior.date, firstClose);
const checks = [
  f => { f.date = warm; }, f => { f.decisionAt = next + 'T20:59:00.000Z'; },
  f => { f.decisionAt = '2026-12-22T22:00:00.000Z'; }, f => { f.universeSymbols = []; },
  f => { f.prices[0].adjusted = false; }, f => { f.prices[0].close = 100; },
  f => { f.prices[1].date = warm; }, f => { f.prices.pop(); },
  f => { f.prices.push(f.prices[0]); }, f => { f.prices[0].nativeUnitsQualified = true; },
  f => { f.positionSignals.push(f.signals[0]); }, f => { f.signals[0].stale = true; },
  f => { f.signals[0].entryTiming.availableAt = '2026-12-22T22:00:00.000Z'; },
  f => { f.signals[0].entryTiming.asOf = warm; }, f => { f.signals[0].entryTiming.symbol = 'T1'; },
  f => { f.signals[0].entryTiming.relativeStrengthVerified = false; },
  f => { f.signals[0].entryTiming.alpha20VsSpy = 2; }, f => { f.signals[0].entryTiming.sma20 = NaN; },
  f => { f.signals[0].entryTiming.stockReturn20 = null; }, f => { delete f.signals[0].entryTiming.spyReturn20; }
];
for (const change of checks) {
  const sample = copy(frames.get(next));
  change(sample);
  const check = createR6TrendReader({frames: new Map(frames).set(next, sample), firstClose});
  assert.equal(check('T0', next).known, false, change.toString());
  assert.equal(check('T0', next, firstClose).invalid, false);
}
const gap = new Map(frames);
gap.delete(firstClose);
assert.equal(createR6TrendReader({frames: gap, firstClose})('T0', next).known, false);
for (const changes of [{sma20: 99}, {stockReturn20: 1, alpha20VsSpy: 0}, {sma20: 90}]) {
  const sample = copy(frames.get(next));
  Object.assign(sample.signals[0].entryTiming, changes);
  const result = createR6TrendReader({frames: new Map(frames).set(next, sample), firstClose})('T0', next);
  assert.equal(result.known, true);
  assert.equal(result.invalid, false, 'both comparisons must be strictly adverse on both dates');
}

// Exercise the entire S&P compiler. A changed price scale between vintage
// dates simulates a split, so neither SMA may be inferred from daily marks.
const fromDate = '2025-11-24';
const members = Array.from({length: 490}, (_, i) => ({symbol: i === 2 ? 'BRK-B' : 'T' + i,
  name: 'Synthetic ' + i, sector: 'Sector' + (i % 11)}));
function input(date, factor) {
  const dates = c1WeeklySourceCalendar(fromDate, date);
  const histories = Object.fromEntries([...members.map(x => x.symbol), 'SPY', 'QQQ'].map(symbol =>
    [symbol, dates.map((day, i) => {
      const close = symbol === 'T0' ? (day >= warm ? 98 : 101) * factor
        : symbol === 'SPY' || symbol === 'QQQ' ? 100 : 100 + i / 10;
      return {date: day, open: close, high: close + 1, low: close - 1, close, volume: 1000000, adjusted: true};
    })]));
  return {universe: 'sp500', histories, observedAt: date + 'T22:00:00.000Z', members, fromDate, includeWeeklyPublicFacts: true};
}
const legacy = input('2026-12-15', 1);
assert.equal(JSON.stringify(compileC1LiveInput(legacy)) ===
  JSON.stringify(load(null).load('lib/c1LiveInput.js').compileC1LiveInput(legacy)), true,
  'December 15 recovery data must remain byte-identical');
const capture = compileC1LiveInput({...input('2026-12-16', 1), includeWeeklyPublicFacts: false});
const midweek = [...capture.session.signals,...capture.session.positionSignals];
assert.equal(midweek.length,members.length);
assert.ok(midweek.every(row => Number.isFinite(row.entryTiming?.sma20) &&
  Number.isFinite(row.entryTiming?.stockReturn20) && Number.isFinite(row.entryTiming?.spyReturn20)),
  'Ordinary midweek captures must retain all three point-in-time metrics');
const previous = input(warm, 2);
const inactive = load(null).load('lib/c1LiveInput.js').compileC1LiveInput(previous);
const initial = compileC1LiveInput(previous);
const after = compileC1LiveInput(input(firstClose, 1));
const comparison = copy(initial);
for (const row of [...comparison.session.signals, ...comparison.session.positionSignals]) {
  for (const key of ['stockReturn20', 'spyReturn20', 'sma20']) delete row.entryTiming[key];
}
assert.equal(JSON.stringify(comparison) === JSON.stringify(inactive), true, 'disabled capture and all other fields must be identical');
const records = new Map([[warm, initial.session], [firstClose, after.session]]);
const evaluate = createR6TrendReader({frames: records, firstClose});
const trade = evaluate('T0', firstClose);
assert.equal(trade.invalid, true, JSON.stringify(trade));
assert.equal(trade.prior.sma20, (19 * 101 + 98) * 2 / 20);
assert.equal(trade.current.sma20, (18 * 101 + 2 * 98) / 20);
assert.equal(trade.current.stockReturn20, (98 / 101 - 1) * 100);
assert.equal(trade.current.spyReturn20, 0);
assert.equal(evaluate('T1', firstClose).invalid, false);
assert.equal(evaluate('BRK.B', firstClose).known, true, 'canonical symbol alignment');
assert.equal(after.session.universeSymbols.filter(s => evaluate(s, firstClose).known).length, members.length);
console.log('PASS R6 trend predicate, 20 invalid evidence cases, strict boundaries, split, 490 full compiler histories and disabled parity');
