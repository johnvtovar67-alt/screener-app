import { compilePointInTimeSignals } from './historicalSignalEvaluator';
import { compactReplaySession } from './replayDatasetCompaction';
import { isUsMarketSessionDay, latestCompletedMarketSessionDay, previousMarketSessionDay } from './marketSession';
import { r6TrendFirstClose } from './c1R6TrendPolicy';
import {c1FullUniverseSelectionApplies} from './c1QualifiedSelection';

export const C1_LIVE_INPUT_CONTRACT = 'c1-dated-index-input-v1';
export const C1_LIVE_UNIVERSES = {
  nasdaq: { endpoint: 'nasdaq-constituent', label: 'FMP Nasdaq index', minimum: 90, maximum: 125, maxCandidates: 150 },
  sp500: { endpoint: 'sp500-constituent', label: 'FMP S&P 500 index', minimum: 490, maximum: 520, maxCandidates: 500 },
};
const symbolPattern = /^[A-Z][A-Z0-9.-]{0,15}$/;

export function c1LiveMembers(universe, rows) {
  const spec = Object.hasOwn(C1_LIVE_UNIVERSES, universe) && C1_LIVE_UNIVERSES[universe];
  if (!spec) throw new Error('Select a tested index universe: nasdaq or sp500');
  if (!Array.isArray(rows) || rows.length < spec.minimum || rows.length > spec.maximum)
    throw new Error('Index membership count is outside the declared range');
  const seen = new Set();
  return rows.map(row => {
    const symbol = row?.symbol;
    if (typeof symbol !== 'string' || !symbolPattern.test(symbol) || seen.has(symbol) || ['SPY', 'QQQ'].includes(symbol))
      throw new Error('Invalid or duplicate index member');
    seen.add(symbol);
    if (typeof row.sector !== 'string' || !row.sector.trim() || /^(other|unknown|n\/a)$/i.test(row.sector.trim()))
      throw new Error('Current sector is missing for ' + symbol);
    return { symbol, name: row.name || row.companyName || symbol, sector: row.sector.trim() };
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function validAdjustedBar(bar, sessionDates) {
  return bar && sessionDates.has(bar.date) && bar.adjusted === true &&
    ['open', 'high', 'low', 'close'].every(key => Number.isFinite(bar[key]) && bar[key] > 0) &&
    Number.isFinite(bar.volume) && bar.volume >= 0 &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close);
}

// A damaged indicator series can still have genuine, independently usable
// closing bars. Never choose between two observations for the same date.
export function validatedPriceWindow(bars, dates, sessionDates, benchmark, malformed) {
  if (malformed) return 'Provider returned malformed price rows for ';
  if (!Array.isArray(bars) || !bars.length) return 'Price history is missing for ';
  for (let i = 0; i < bars.length; i++) {
    if (!validAdjustedBar(bars[i], sessionDates) || (i && bars[i].date <= bars[i - 1].date))
      return 'Invalid, unordered, or unadjusted price history for ';
  }
  if (bars.at(-1).date !== dates.at(-1)) return 'Current completed price is missing for ';
  // Ordered unique exchange dates ending at the requested close must cover
  // every session since listing (the entire window for the benchmarks).
  const expected = dates.length - (benchmark ? 0 : sessionDates.get(bars[0].date));
  if (bars.length !== expected) return 'Price history contains a session gap for ';
  return null;
}

// Compile only the newly observed completed session. The price prefix warms
// indicators; today's members and sectors are NEVER replayed as past decisions.
// This source does not reconstruct historical sectors or authorize a release.
export function compileC1LiveInput({ universe, members, histories, observedAt, fromDate,includeWeeklyPublicFacts=false, isolateMemberHistory=false, malformedSymbols=[], recoveredMarks={} }) {
  const observed = new Date(observedAt);
  if (!Number.isFinite(observed.getTime())) throw new Error('Input observation timestamp is required');
  const sessionDate = latestCompletedMarketSessionDay(observed);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate || '') || !Number.isFinite(Date.parse(fromDate)) ||
      new Date(fromDate).toISOString().slice(0, 10) !== fromDate || fromDate >= sessionDate)
    throw new Error('Price history start date is required');
  const profiles = c1LiveMembers(universe, members);
  const symbols = [...profiles.map(row => row.symbol), 'SPY', 'QQQ'];
  const dates = [];
  for (let time = Date.parse(fromDate + 'T12:00:00Z'); time <= Date.parse(sessionDate + 'T12:00:00Z'); time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    if (isUsMarketSessionDay(date)) dates.push(date);
  }
  if (dates.length < 253) throw new Error('At least 253 benchmark sessions are required');
  const sessionDates = new Map(dates.map((date, index) => [date, index]));
  const shortHistorySymbols = [], bySymbol = new Map(), isolated = new Map();
  const malformed = new Set(malformedSymbols);
  for (const symbol of symbols) {
    const bars = histories?.[symbol];
    const benchmark = symbol === 'SPY' || symbol === 'QQQ';
    const issue = validatedPriceWindow(bars, dates, sessionDates, benchmark, malformed.has(symbol));
    if (issue) {
      if (!isolateMemberHistory || benchmark) throw new Error(issue + symbol);
      const markBars = recoveredMarks[symbol] || (Array.isArray(bars) ? bars : []);
      const marks = new Map();
      for (const date of dates.slice(-2)) {
        const rows = markBars.filter(bar => bar?.date === date);
        if (rows.length === 1 && validAdjustedBar(rows[0], sessionDates)) marks.set(date, rows[0]);
      }
      // A missing prior observation cannot establish continuity into the new close.
      if (!marks.has(dates.at(-2))) marks.clear();
      bySymbol.set(symbol, marks);
      isolated.set(symbol, {symbol, issue: issue.trim().replace(/ for$/, ''), markDates: [...marks.keys()]});
    } else {
      bySymbol.set(symbol, new Map(bars.map(bar => [bar.date, bar])));
      if (bars.length < 253) shortHistorySymbols.push(symbol);
    }
  }
  if (profiles.length - isolated.size < C1_LIVE_UNIVERSES[universe].minimum - 5)
    throw new Error('Index membership count is outside the declared range');
  const memberSymbols = profiles.map(row => row.symbol);
  const raw = {
    metadata: { source: C1_LIVE_UNIVERSES[universe].label + ' observed current membership', corporateActionsAdjusted: true,
      pointInTime: false, universeMembershipPointInTime: false, survivorshipBiasFree: false },
    securities: profiles.map(row => ({ ...row, listedAt: fromDate, isEtf: false, isFund: false })),
    fundamentals: [], events: [],
    sessions: dates.map(date => ({ date, decisionAt: observed.toISOString(),
      universeSymbols: date === sessionDate ? memberSymbols : [],
      prices: symbols.flatMap(symbol => {
        const bar = bySymbol.get(symbol).get(date);
        return bar ? [{ ...bar, symbol }] : [];
      }) })),
  };
  const fullUniverse=c1FullUniverseSelectionApplies(sessionDate);
  const compiled = compilePointInTimeSignals(raw, {
    liquidity: { maxCandidates: fullUniverse?profiles.length:C1_LIVE_UNIVERSES[universe].maxCandidates }, minimumHistoryRows: 253,
    resume: { sessions: [], completedSessions: dates.length - 1, decisionMemory: [] }, maxSessions: 1,
  });
  if (compiled.sessions.length !== 1 || compiled.sessions[0].date !== sessionDate || !compiled.compilerProgress.complete)
    throw new Error('Current-session compilation did not complete');
  const session = compactReplaySession(compiled.sessions[0]);
  // Preserve only the compiler's adjusted observations on fresh S&P captures.
  // The preceding close warms the first purchase review. Never splice daily
  // prices from different adjustment vintages into a new moving average.
  const firstClose = universe === 'sp500' ? r6TrendFirstClose() : null;
  if (firstClose && sessionDate >= previousMarketSessionDay(firstClose)) {
    for (const field of ['signals', 'positionSignals']) {
      const timings = new Map((compiled.sessions[0][field] || []).map(row => [row.symbol, row.entryTiming]));
      for (const row of session[field]) {
        const timing = timings.get(row.symbol);
        if (!timing || !row.entryTiming) continue;
        for (const key of ['sma20', 'stockReturn20', 'spyReturn20']) {
          if (Number.isFinite(timing[key])) row.entryTiming[key] = timing[key];
        }
      }
    }
  }
  // Preserve the original compiler's causal return witnesses before the old
  // compact-session allowlist discards them. This separate capsule does not
  // alter any accepted compact session, metadata or historical capture hash.
  const weeklyPublicFacts=includeWeeklyPublicFacts?{contract:'c1-original-compiler-H60-witnesses-v1',sourceDate:sessionDate,
    fields:['stockReturn60','spyReturn60','qqqReturn60'],
    rows:['signals','positionSignals'].flatMap(field=>(compiled.sessions[0][field]||[]).map(row=>({field,symbol:row.symbol,
      stockReturn60:row.entryTiming?.stockReturn60??null,spyReturn60:row.entryTiming?.spyReturn60??null,qqqReturn60:row.entryTiming?.qqqReturn60??null,
      alpha60VsSpy:row.entryTiming?.alpha60VsSpy??null,alpha60VsQqq:row.entryTiming?.alpha60VsQqq??null,
      asOf:row.entryTiming?.asOf??null,available:row.entryTiming?.available===true,relativeStrengthVerified:row.entryTiming?.relativeStrengthVerified===true})))}:null;
  if(fullUniverse){
    const unsupported=new Set([...shortHistorySymbols, ...isolated.keys()]);
    // This is contemporaneous acquisition evidence, not an assertion added to
    // an older accepted book. Newly listed stocks lack the existing compiler's
    // 253-session support; distinguish that known exclusion from a lost scan.
    session.universeEvidence={contract:'c1-supported-dated-universe-v2',sourceSessionDate:sessionDate,
      totalUniverse:profiles.length,complete:true,supportedSymbols:profiles.filter(row=>!unsupported.has(row.symbol)).map(row=>row.symbol),
      exclusions:profiles.filter(row=>unsupported.has(row.symbol)).map(row=>isolated.has(row.symbol)?
        {...isolated.get(row.symbol),symbol:row.symbol.replace('-', '.'),sourceSessionDate:sessionDate,reason:'current-source-quarantined-unavailable'}:({symbol:row.symbol,
        reason:'insufficient-accepted-history',historySessions:histories[row.symbol].length,requiredHistorySessions:253}))};
  }
  // Strip the shared compiler's wall-clock generatedAt from the content identity.
  // Acquisition time is recorded separately in the source receipt.
  const { generatedAt, ...compilerMetadata } = compiled.metadata;
  return {
    contract: C1_LIVE_INPUT_CONTRACT, universe, sourceSessionDate: sessionDate, observedAt: observed.toISOString(),
    executable: false, eligibleForLiveCapital: false, eligibleForAlphaClaim: false,
    metadata: { ...compilerMetadata, liveUniverse: universe, liveInputContract: C1_LIVE_INPUT_CONTRACT,
      sectorBasis: 'provider-current-classification-at-observation', historyUse: 'indicator-warmup-only' },
    session, memberCount: profiles.length, shortHistorySymbols,
    ...(isolated.size ? {memberHistoryIssues: [...isolated.values()]} : {}),
    ...(weeklyPublicFacts?{weeklyPublicFacts}:{}),
    limitations: ['Current index membership is observed at collection time, not independently certified historical membership.',
      'Current sector observations do not repair the saved backtest sector-history limitation.',
      'No historical holdings, live model book, corporate-action transition, or account-specific orders are inferred.'],
  };
}

// Match the existing compiler/account share-class convention without changing
// the provider's request symbols or rewriting any observed price.
export function buildC1PriorSessionPrices(histories, symbols, date) {
  const closes = {};
  for (const symbol of symbols) {
    const canonical = ({ 'BRK-B': 'BRK.B', 'BF-B': 'BF.B' })[symbol] || symbol;
    if (Object.hasOwn(closes, canonical)) throw new Error('Duplicate canonical price-anchor symbol');
    closes[canonical] = histories[symbol]?.find(bar => bar.date === date)?.close ?? null;
  }
  return { date, closes };
}

// Retain only numeric vendor price fields for the last two observed sessions.
// Field names keep their provider meaning; this does not classify a revision as
// a split or dividend, and does not expose raw response URLs or other fields.
export function c1SourcePriceEvidence(symbol, rows) {
  const fields = ['open', 'high', 'low', 'close', 'volume', 'adjOpen', 'adjHigh', 'adjLow', 'adjClose', 'adjVolume', 'unadjustedVolume'];
  return [...rows].sort((a, b) => a.date.localeCompare(b.date)).slice(-2).map(row => ({ symbol, date: row.date,
    ...Object.fromEntries(fields.filter(key => typeof row[key] === 'number' && Number.isFinite(row[key])).map(key => [key, row[key]])) }));
}
