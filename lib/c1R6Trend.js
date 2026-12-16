// Read only the original, hash-verified adjusted sessions. A native execution
// quote and a display recommendation cannot establish a completed trend.
import {isUsMarketSessionDay, latestCompletedMarketSessionDay, previousMarketSessionDay} from './marketSession';
import {freshAt} from './c1WeeklyRelativeFacts';

const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day && isUsMarketSessionDay(day);
const positive = value => Number.isFinite(value) && value > 0;
const validReturn = value => Number.isFinite(value) && value > -100;

function unique(rows, symbol) {
  const matches = rows?.filter(row => row?.symbol === symbol);
  return matches?.length === 1 ? matches[0] : null;
}

function adjustedClose(frame, symbol) {
  const bar = unique(frame.prices, symbol);
  return bar?.adjusted === true && bar.tradeObserved !== false && bar.nativeQualified == null &&
    bar.nativeUnitsQualified == null && positive(bar.close) && freshAt(bar, frame.date, frame.decisionAt)
    ? bar.close : null;
}

// Only the exceptional Dec 15 review may read these historical entry facts.
// entryTiming.analyze encoded the exact comparison as +5 or -5 in the
// accepted integer score. Every other operand and the unrounded spread
// survived compaction. Recover the predicate, never a synthetic price series.
export const R6_RECOVERY_ENTRY = Object.freeze({
  prior: '2026-12-14', source: '2026-12-15', opening: '2026-12-16'
});

function historicalEntry(timing, close, unknown) {
  const {pass, strongPass, macdImproving, rsi14, shortTermTechnicalScore: score, alpha20VsSpy} = timing;
  const flags = [timing.chase, timing.fallingKnife, timing.lateBounce, timing.momentumConflict];
  if (![pass, strongPass, macdImproving, ...flags].every(v => typeof v === 'boolean') ||
      pass !== !flags.some(Boolean) || !Number.isFinite(rsi14) || rsi14 < 0 || rsi14 > 100 ||
      !Number.isInteger(score) || !Number.isFinite(alpha20VsSpy) ||
      ['sma20','stockReturn20','spyReturn20'].some(k => Object.hasOwn(timing,k))) return unknown;
  const base = (pass ? 60 : 30) + (strongPass ? 25 : 0) + (macdImproving ? 8 : -5) +
    (rsi14 >= 48 && rsi14 <= 70 ? 5 : -3);
  const belowSma20 = score === Math.max(0, base - 5);
  const atOrAbove = score === Math.min(100, base + 5);
  if (belowSma20 === atOrAbove || (strongPass && (!pass || belowSma20 || rsi14 < 48 || rsi14 > 72))) return unknown;
  return {date: unknown.date, verified: true, close, belowSma20, alpha20VsSpy,
    weak: belowSma20 && alpha20VsSpy < 0, evidence: 'original-compact-entry-v1'};
}

export function readR6RecoveryEntry(frames, symbol) {
  const {prior: a, source: b} = R6_RECOVERY_ENTRY;
  const prior = observation(frames.get(a), symbol, a, true);
  const current = observation(frames.get(b), symbol, b, true);
  const known = prior.verified && current.verified;
  return {active: true, known, invalid: known && prior.weak && current.weak, prior, current};
}

function observation(frame, symbol, date, historicalPurchase = false) {
  const unknown = {date, verified: false, weak: null};
  if (frame?.date !== date || !freshAt(frame, date, frame.decisionAt) ||
      !Number.isFinite(Date.parse(frame.decisionAt)) || latestCompletedMarketSessionDay(frame.decisionAt) !== date ||
      !Array.isArray(frame.universeSymbols) || !frame.universeSymbols.includes(symbol) ||
      !Array.isArray(frame.prices) || !Array.isArray(frame.signals) || !Array.isArray(frame.positionSignals) ||
      frame.universeEvidence?.exclusions?.some(row => row?.symbol === symbol)) return unknown;

  // The live compactor retains one public row per symbol. Ambiguous or
  // private holding rows are never alternative observations.
  const signal = unique([...frame.signals, ...frame.positionSignals], symbol);
  const timing = signal?.entryTiming, close = adjustedClose(frame, symbol);
  if (!close || !adjustedClose(frame, 'SPY') || signal?.price !== close ||
      !freshAt(signal, date, frame.decisionAt) || !freshAt(timing, date, frame.decisionAt) ||
      timing.available !== true || timing.asOf !== date || timing.relativeStrengthVerified !== true ||
      (Object.hasOwn(timing, 'symbol') && timing.symbol !== symbol)) return unknown;

  if (historicalPurchase) return historicalEntry(timing, close, unknown);

  // Percent returns and percentage-point alpha come from the same compiler
  // window as the SMA. Never backsolve missing returns from rounded spreads.
  const {sma20, stockReturn20, spyReturn20, alpha20VsSpy} = timing;
  if (!positive(sma20) || !validReturn(stockReturn20) || !validReturn(spyReturn20) ||
      !Number.isFinite(alpha20VsSpy) || alpha20VsSpy !== stockReturn20 - spyReturn20) return unknown;
  return {date, verified: true, close, sma20, stockReturn20, spyReturn20,
    weak: close < sma20 && stockReturn20 < spyReturn20};
}

export function createR6TrendReader({frames, firstClose}) {
  if (firstClose != null && !validDay(firstClose)) throw new Error('R6 trend activation requires an exchange session');
  return (symbol, date, openedAt = null) => {
    if (!firstClose || !validDay(date) || date < firstClose)
      return {active: false, known: false, invalid: false, prior: null, current: null};
    const priorDate = previousMarketSessionDay(date);
    const prior = observation(frames.get(priorDate), symbol, priorDate);
    const current = observation(frames.get(date), symbol, date);
    const known = prior.verified && current.verified;
    // Entries can use the warm-up close. A sale requires both closes in the
    // same continuous ownership period, with both on or after activation.
    const eligible = openedAt === null || (validDay(openedAt) && openedAt <= priorDate && firstClose <= priorDate);
    return {active: true, known, invalid: known && eligible && prior.weak && current.weak, prior, current};
  };
}
