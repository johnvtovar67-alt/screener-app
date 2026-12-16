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

function observation(frame, symbol, date) {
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
