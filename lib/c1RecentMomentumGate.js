import { isUsMarketSessionDay, marketSessionDistance } from './marketSession';
import { currentC1WeeklyContext } from './c1WeeklyDispatch';
import { isC1PublicHistorySession } from './c1R6PublicHistory';

// The caller supplies already accepted completed sessions and verified position
// peak provenance; this module never acquires data
// or recomputes a missing historical indicator with present-day information.
export const C1_RECENT_MOMENTUM_GATE = Object.freeze({
  contract: 'c1-recent-momentum-gate-v1',
  deteriorationConfirmations: 3,
  profitProtectionConfirmations: 2,
  profitProtectionActivationPct: 12,
  profitGivebackFraction: 0.5,
});

const finite = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => finite(value) && value > 0;
const symbolOf = value => String(value?.symbol || value?.ticker || value || '').toUpperCase().trim();
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value &&
  isUsMarketSessionDay(value);
const stale = value => value?.stale === true || value?.staleFallback === true ||
  value?.staleVerification === true || value?.clientSnapshotFallback === true ||
  value?.dataFeedSnapshotStale === true || value?.current === false || value?.freshness?.stale === true;
const timestamp = value => typeof value === 'string' && value.trim().length > 0 &&
  Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
function availableByDecision(value, decisionAt) {
  if (!value || typeof value !== 'object') return true;
  const fields = ['marketAvailableAt', 'availableAt'].filter(field => Object.hasOwn(value, field));
  if (!fields.length) return true;
  const boundary = timestamp(decisionAt);
  return boundary !== null && fields.every(field => {
    const availableAt = timestamp(value[field]);
    return availableAt !== null && availableAt <= boundary;
  });
}

const indexedHistories = new WeakMap();
const indexedFields = ['prices', 'signals', 'positionSignals', 'accountHoldingSignals', 'legacyHoldingSignals'];
const freshnessFields = ['stale', 'staleFallback', 'staleVerification', 'clientSnapshotFallback', 'dataFeedSnapshotStale', 'current'];
const availabilityFields = ['marketAvailableAt', 'availableAt'];
const acceptedSessionFields = ['date', 'decisionAt', ...freshnessFields, ...availabilityFields];
const acceptedPriceFields = ['symbol', 'ticker', 'date', 'asOf', 'adjusted', 'open', 'high', 'low', 'close', ...freshnessFields, ...availabilityFields];
const acceptedSignalFields = ['symbol', 'ticker', ...freshnessFields, ...availabilityFields];
const acceptedTimingFields = ['symbol', 'asOf', 'available', 'macdImproving', ...freshnessFields, ...availabilityFields];

const prototypeOf = Object.getPrototypeOf, nativeText = Function.prototype.toString;
function nativeData(object, name) {
  if (!object || typeof object !== 'object') return false;
  const prototype = prototypeOf(object);
  if (!prototype) return name === 'Object';
  const d = describe(prototype, 'constructor');
  return Boolean(d && typeof d.value === 'function' && d.value.prototype === prototype &&
    nativeText.call(d.value) === 'function ' + name + '() { [native code] }');
}
const primitive = value => value === null || typeof value !== 'object' && typeof value !== 'function';
const describe = Object.getOwnPropertyDescriptor, hasOwn = Object.hasOwn;
function ownEvidence(object, key, isData) {
  const d = describe(object, key);
  return d ? hasOwn(d, 'value') && isData(d.value) : !(key in object);
}

// Freeze only audited plain source carriers and the nested fields the pure
// gate reads. Missing fields, duplicates and order are not normalized.
// Only a successful audit of an exact server-enrolled public session is
// reusable. Neither a copied session nor a holding supplement has that identity.
const publicSeals = new WeakSet(), publicIndexes = new WeakMap();
function sealC1MomentumSession(session) {
  if (publicSeals.has(session)) return true;
  const seal = new Set();
  const isFreshness = x => {
    if (x == null) return true;
    if (!nativeData(x, 'Object') || !ownEvidence(x, 'stale', primitive)) return false;
    seal.add(x);
    return true;
  };
  const record = (object, fields) => {
    if (!nativeData(object, 'Object')) return false;
    for (const key of fields) if (!ownEvidence(object, key, primitive)) return false;
    if (!ownEvidence(object, 'freshness', isFreshness)) return false;
    seal.add(object);
    return true;
  };
  const rows = (array, check) => {
    if (array == null) return true;
    if (!Array.isArray(array) || !nativeData(array, 'Array') || Reflect.ownKeys(array).length !== array.length + 1) return false;
    for (let i = 0; i < array.length; i++) {
      if (!Object.hasOwn(array, i) || !ownEvidence(array, String(i), check)) return false;
    }
    seal.add(array);
    return true;
  };
  const timing = value => value == null || record(value, acceptedTimingFields);
  const signal = row => record(row, acceptedSignalFields) && ownEvidence(row, 'entryTiming', timing);
  const price = row => record(row, acceptedPriceFields);
  if (!record(session, acceptedSessionFields)) return false;
  for (const key of indexedFields) {
    if (!ownEvidence(session, key, array => rows(array, key === 'prices' ? price : signal))) return false;
  }
  for (const value of seal) if (!Object.isFrozen(value)) Object.freeze(value);
  if (isC1PublicHistorySession(session)) publicSeals.add(session);
  return true;
}

// Constructed only in a private R6 request from its accepted market book.
// Reuse source facts, never positions, cash, orders or account replay state.
export function createC1AcceptedMomentumIndex(acceptedSessions) {
  const canonical = acceptedSessions.slice();
  const positions = new WeakMap(), sealed = new WeakMap();
  for (const [index, session] of canonical.entries()) positions.set(session, index);
  indexC1RecentMomentumHistory(canonical);
  const source = indexedHistories.get(canonical);
  return (sessions, index) => {
    const at = positions.get(sessions[index]);
    if (index < 5 || !Number.isSafeInteger(at) || at < 5) return null;
    for (let offset = 0; offset <= 5; offset++) {
      const row = canonical[at - offset];
      if (row !== sessions[index - offset]) return null;
      if (!sealed.has(row)) sealed.set(row, sealC1MomentumSession(row));
      if (!sealed.get(row)) return null;
    }
    // A cache cap changes only reuse, never which evidence is checked.
    return wanted => indexedC1MomentumResult(canonical, at, wanted, source, 60000);
  };
}

// Only the live simulator's freshly assembled, read-only history opts in.
// Keep duplicate rows and validate their evidence in the same gate.
export function indexC1RecentMomentumHistory(sessions, acceptedWindow = null) {
  if (acceptedWindow) Object.freeze(sessions);
  const indexes = new WeakMap();
  const dates = new Map(), distances = new Map();
  const lookup = (session, field, wanted) => {
    let fields = indexes.get(session);
    if (!fields) {
      fields = new Map();
      indexes.set(session, fields);
    }
    if (!fields.has(field) && publicSeals.has(session)) {
      const shared = publicIndex(session[field]);
      if (shared) fields.set(field, shared);
    }
    if (!fields.has(field)) {
      const bySymbol = new Map();
      for (const row of Array.isArray(session[field]) ? session[field] : []) {
        const symbol = symbolOf(row);
        const matches = bySymbol.get(symbol);
        if (matches) matches.push(row);
        else bySymbol.set(symbol, [row]);
      }
      fields.set(field, bySymbol);
    }
    return fields.get(field).get(wanted) || [];
  };
  const valid = date => {
    if (!dates.has(date)) dates.set(date, validDate(date));
    return dates.get(date);
  };
  const consecutive = (from, to) => {
    const key = JSON.stringify([from, to]);
    if (!distances.has(key)) distances.set(key, marketSessionDistance(from, to) === 1);
    return distances.get(key);
  };
  indexedHistories.set(sessions, { lookup, valid, consecutive, reviews: new Map(), acceptedWindow, sharedByIndex: new Map() });
}

export function hasC1IndexedMomentumHistory(sessions) {
  return indexedHistories.has(sessions);
}

// A screen or an individual position review may have a different history
// from the simulator. Share only the immutable symbol lookup for the exact
// array in this request. Every date, price and evidence check still runs.
const requestRows = new WeakMap();
function frozenSymbolIndex(rows) {
  if (!nativeData(rows, 'Array') || Reflect.ownKeys(rows).length !== rows.length + 1) return null;
  const bySymbol = new Map();
  for (let i = 0; i < rows.length; i++) {
    const d = describe(rows, i);
    if (!d || !hasOwn(d, 'value')) return null;
    const row = d.value;
    if (!nativeData(row, 'Object') || !Object.isFrozen(row)) return null;
    const id = describe(row, 'symbol');
    if (!id || !hasOwn(id, 'value') || typeof id.value !== 'string' || !id.value) return null;
    const key = symbolOf(row), matches = bySymbol.get(key);
    if (matches) matches.push(row);
    else bySymbol.set(key, [row]);
  }
  return bySymbol;
}

function publicIndex(rows) {
  if (!Array.isArray(rows) || !Object.isFrozen(rows)) return null;
  if (!publicIndexes.has(rows)) publicIndexes.set(rows, frozenSymbolIndex(rows));
  return publicIndexes.get(rows);
}

function matchingRows(session, field, wanted, lookup) {
  if (lookup && session && typeof session === 'object') return lookup(session, field, wanted);
  if (!Array.isArray(session?.[field])) return [];
  const rows = session[field];
  if (rows.length && Object.isFrozen(rows)) {
    if (publicSeals.has(session)) {
      const index = publicIndex(rows);
      if (index) return index.get(wanted) || [];
    }
    const context = currentC1WeeklyContext();
    if (context) {
      let indexes = requestRows.get(context);
      if (!indexes) requestRows.set(context, indexes = new WeakMap());
      if (!indexes.has(rows)) indexes.set(rows, frozenSymbolIndex(rows));
      const index = indexes.get(rows);
      if (index) return index.get(wanted) || [];
    }
  }
  return rows.filter(row => symbolOf(row) === wanted);
}

// Closes have accepted enclosing-session provenance when compaction omits their
// redundant date. Explicit dates may never disagree with that provenance.
export function readC1RecentMomentumPrice({ session, symbol } = {}) {
  return readMomentumPrice(session, symbolOf(symbol));
}

function readMomentumPrice(session, wanted, history) {
  const date = session?.date, limitations = [];
  const acceptedDate = (history?.valid || validDate)(date);
  if (!acceptedDate) limitations.push('A valid accepted market-session date is required.');
  if (stale(session)) limitations.push('The accepted session is flagged stale.');
  if (!availableByDecision(session, session?.decisionAt))
    limitations.push('Explicit session availability is invalid or later than its accepted decision boundary.');
  const rows = matchingRows(session, 'prices', wanted, history?.lookup);
  const bar = rows.length === 1 ? rows[0] : null;
  if (!wanted || !bar) limitations.push('Exactly one accepted price bar for the symbol is required.');
  if (bar && (bar.adjusted !== true || !positive(bar.close) ||
    (bar.date != null && bar.date !== date) ||
    (bar.asOf != null && (typeof bar.asOf !== 'string' || bar.asOf.slice(0, 10) !== date)) || stale(bar)))
    limitations.push('The adjusted close is missing, stale, invalid, or dated to a different session.');
  if (bar && !availableByDecision(bar, session?.decisionAt))
    limitations.push('Explicit price availability is invalid or later than its accepted decision boundary.');
  const available = limitations.length === 0;
  // A high is optional for the price gate. It can arm protection only when it
  // separately passes strict validation; a fabricated close-only high is unused.
  const high = available && positive(bar?.high) && bar.high >= bar.close &&
    (bar.open == null || positive(bar.open) && bar.high >= bar.open) &&
    (bar.low == null || positive(bar.low) && bar.low <= bar.close && bar.low <= bar.high)
    ? bar.high : null;
  return { available, date: acceptedDate ? date : null,
    close: available ? bar.close : null, high, limitations };
}

function acceptedSignal(session, symbol, lookup) {
  // Public signals supersede position signals, matching C1's canonical entry
  // pool. Holding-only reviews can supply timing but never change the rankings.
  for (const [field, source] of [
    ['signals', 'accepted-published-signal'],
    ['positionSignals', 'accepted-position-signal'],
    ['accountHoldingSignals', 'accepted-holding-signal'],
    ['legacyHoldingSignals', 'accepted-holding-classification'],
  ]) {
    const rows = matchingRows(session, field, symbol, lookup);
    if (rows.length) return { signal: rows.length === 1 ? rows[0] : null, source,
      ambiguous: rows.length !== 1 };
  }
  return { signal: null, source: 'unavailable', ambiguous: false };
}

export function readC1RecentMomentum({ sessions = [], sessionIndex, symbol } = {}) {
  const index = sessionIndex === undefined && Array.isArray(sessions) ? sessions.length - 1 : sessionIndex;
  const wanted = symbolOf(symbol), history = indexedHistories.get(sessions);
  if (!history) return readMomentum(sessions, index, wanted);
  if (!Number.isSafeInteger(index)) return readMomentum(sessions, index, wanted, history);
  if (history.acceptedWindow && !history.sharedByIndex.has(index))
    history.sharedByIndex.set(index, history.acceptedWindow(sessions, index));
  const shared = history.sharedByIndex.get(index);
  const review = shared ? shared(wanted) : indexedC1MomentumResult(sessions, index, wanted, history);
  return { ...review, metrics: review.metrics && { ...review.metrics }, limitations: [...review.limitations] };
}

function indexedC1MomentumResult(sessions, index, wanted, history, limit = Infinity) {
  const key = JSON.stringify([index, wanted]);
  if (history.reviews.has(key)) return history.reviews.get(key);
  const value = readMomentum(sessions, index, wanted, history);
  if (history.reviews.size < limit) history.reviews.set(key, value);
  return value;
}

function readMomentum(sessions, index, wanted, history) {
  const limitations = [];
  const session = Array.isArray(sessions) && Number.isSafeInteger(index) && index >= 0 && index < sessions.length
    ? sessions[index] : null;
  const isValidDate = history?.valid || validDate;
  const isConsecutive = history?.consecutive || consecutiveDates;
  const sourceSessionDate = isValidDate(session?.date) ? session.date : null;
  const result = extra => ({ contract: C1_RECENT_MOMENTUM_GATE.contract,
    sourceSessionDate, available: false, entryAllowed: false, metrics: null,
    fingerprint: null, limitations, ...extra });
  if (!session || !sourceSessionDate || !wanted || index < 5) {
    limitations.push('Six accepted completed sessions and a valid symbol are required.');
    return result();
  }
  const window = sessions.slice(index - 5, index + 1), prices = [];
  for (let offset = 0; offset < window.length; offset++) {
    const row = window[offset];
    if (!isValidDate(row?.date) || (offset && !isConsecutive(window[offset - 1].date, row.date)))
      limitations.push('The six-session close history has a duplicate, missing, or invalid market session.');
    const price = readMomentumPrice(row, wanted, history);
    for (const reason of price.limitations) limitations.push(`${row?.date || 'unknown'}: ${reason}`);
    prices.push(price);
  }
  const { signal, source, ambiguous } = acceptedSignal(session, wanted, history?.lookup);
  const timing = signal?.entryTiming;
  if (ambiguous) limitations.push('The accepted timing source contains duplicate symbol rows.');
  if (!availableByDecision(signal, session.decisionAt) || !availableByDecision(timing, session.decisionAt))
    limitations.push('Explicit signal or timing availability is invalid or later than the accepted decision boundary.');
  if (!signal || timing?.available !== true || typeof timing?.macdImproving !== 'boolean' ||
    stale(signal) || stale(timing) || (timing?.asOf != null && timing.asOf !== sourceSessionDate) ||
    (timing?.symbol != null && symbolOf(timing.symbol) !== wanted))
    limitations.push('Canonical same-session MACD direction is unavailable, stale, or misaligned.');
  if (limitations.length) return result();
  const close = prices[5].close;
  const ret1 = (close / prices[4].close - 1) * 100;
  const ret3 = (close / prices[2].close - 1) * 100;
  const ret5 = (close / prices[0].close - 1) * 100;
  if (![ret1, ret3, ret5].every(finite)) {
    limitations.push('Recent price returns are not finite.');
    return result();
  }
  const macdImproving = timing.macdImproving;
  const negativeWindows = ret3 < 0 && ret5 < 0;
  const weakLatest = ret1 < 0 && macdImproving === false;
  const recovery = ret1 > 0 && macdImproving === true;
  return result({ available: true, entryAllowed: !weakLatest && (!negativeWindows || recovery),
    metrics: { ret1, ret3, ret5, macdImproving, negativeWindows, weakLatest, recovery,
      close, high: prices[5].high, timingSource: source },
    fingerprint: JSON.stringify([window.map((row, offset) => [row.date, prices[offset].close, prices[offset].high]),
      macdImproving, timing.asOf ?? sourceSessionDate, source]) });
}

function consecutiveDates(from, to) {
  return marketSessionDistance(from, to) === 1;
}

export function evaluateC1RecentMomentum({ sessions = [], sessionIndex, symbol, prior = null,
  position = null, sleeve = null } = {}) {
  const input = readC1RecentMomentum({ sessions, sessionIndex, symbol });
  const date = input.sourceSessionDate;
  const validPositionId = typeof position?.positionId === 'string' && position.positionId.length > 0 ||
    Number.isSafeInteger(position?.positionId) && position.positionId > 0;
  const holdingValid = position && positive(position.entryPrice) && validDate(position.enteredAt) &&
    validPositionId && (!position.symbol || symbolOf(position.symbol) === symbolOf(symbol)) &&
    date && position.enteredAt <= date;
  const lifecycleKey = holdingValid
    ? JSON.stringify([symbolOf(symbol), sleeve ?? position.sleeve ?? null, position.positionId, position.enteredAt])
    : null;
  const acceptedPrior = lifecycleKey && prior?.contract === C1_RECENT_MOMENTUM_GATE.contract &&
    prior.lifecycleKey === lifecycleKey && validDate(prior.lastSessionDate) && prior.lastSessionDate <= date
    ? prior : null;
  // highWatermark is supplied by the Challenger engine's validated, adjusted
  // since-entry daily-high accumulator. It is not inferred from recent closes.
  const peakGainPct = holdingValid && positive(position.highWatermark)
    ? (position.highWatermark / position.entryPrice - 1) * 100 : null;
  const profitProtectionArmed = Boolean(holdingValid && (acceptedPrior?.profitProtectionArmed === true ||
    (finite(peakGainPct) && position.highWatermark / position.entryPrice >= 1.12)));
  const confirmations = profitProtectionArmed
    ? C1_RECENT_MOMENTUM_GATE.profitProtectionConfirmations
    : C1_RECENT_MOMENTUM_GATE.deteriorationConfirmations;
  const currentGainPct = holdingValid && input.metrics
    ? (input.metrics.close / position.entryPrice - 1) * 100 : null;
  // A numeric high-water field alone cannot prove earned gains. The caller must
  // have established this peak from accepted since-entry high observations for
  // this ownership lifecycle. Missing peak evidence never creates a giveback.
  const verifiedPeak = Boolean(holdingValid && position.recentMomentumPeakVerified === true &&
    positive(position.highWatermark) && position.highWatermark > position.entryPrice);
  const gainGivebackFraction = verifiedPeak && input.metrics
    ? Math.max(0, (position.highWatermark - input.metrics.close) /
      (position.highWatermark - position.entryPrice)) : null;
  const gainGivebackPctPoints = verifiedPeak && input.metrics
    ? Math.max(0, (position.highWatermark - input.metrics.close) / position.entryPrice * 100) : null;
  const meaningfulGiveback = Boolean(profitProtectionArmed && verifiedPeak && input.metrics &&
    position.highWatermark > input.metrics.close &&
    gainGivebackFraction >= C1_RECENT_MOMENTUM_GATE.profitGivebackFraction);
  const holdingFingerprint = input.fingerprint && holdingValid
    ? JSON.stringify([input.fingerprint, position.entryPrice, position.highWatermark,
      position.recentMomentumPeakVerified === true]) : input.fingerprint;
  const state = { contract: C1_RECENT_MOMENTUM_GATE.contract, lifecycleKey,
    lastSessionDate: date, streak: 0, profitGivebackStreak: 0, profitProtectionArmed, fingerprint: holdingFingerprint,
    evidenceAvailable: input.available, exitReason: null };
  const output = { ...input, fingerprint: holdingFingerprint, exitReason: null, state,
    holdingStatus: position ? 'review-required' : null,
    metrics: input.metrics ? { ...input.metrics, peakGainPct, currentGainPct, gainGivebackPctPoints,
      gainGivebackFraction, verifiedPeak, meaningfulGiveback, profitGivebackQualified: false,
      profitGivebackStreak: 0, confirmations, streak: 0 } : null };
  if (!position) return output;
  if (!holdingValid) {
    output.available = false;
    output.entryAllowed = false;
    output.limitations = [...input.limitations, 'The holding entry basis or position lifecycle is unverified.'];
    state.evidenceAvailable = false;
    return output;
  }
  const sameSession = acceptedPrior?.lastSessionDate === date;
  if (sameSession && acceptedPrior.fingerprint !== holdingFingerprint) {
    output.available = false;
    output.entryAllowed = false;
    output.limitations = [...input.limitations, 'The same completed-session momentum evidence changed.'];
    state.fingerprint = acceptedPrior.fingerprint;
    state.profitProtectionArmed = acceptedPrior.profitProtectionArmed === true;
    if (output.metrics) output.metrics.confirmations = state.profitProtectionArmed
      ? C1_RECENT_MOMENTUM_GATE.profitProtectionConfirmations
      : C1_RECENT_MOMENTUM_GATE.deteriorationConfirmations;
    state.evidenceAvailable = false;
    return output;
  }
  if (!input.available) return output;
  const consecutive = acceptedPrior && marketSessionDistance(acceptedPrior.lastSessionDate, date) === 1;
  const previousStreak = acceptedPrior?.evidenceAvailable === true &&
    Number.isSafeInteger(acceptedPrior.streak) && acceptedPrior.streak > 0 ? acceptedPrior.streak : 0;
  const previousGivebackStreak = acceptedPrior?.evidenceAvailable === true &&
    Number.isSafeInteger(acceptedPrior.profitGivebackStreak) && acceptedPrior.profitGivebackStreak > 0
    ? acceptedPrior.profitGivebackStreak : 0;
  const { ret1, negativeWindows, macdImproving, weakLatest, recovery } = input.metrics;
  const canStart = negativeWindows && ret1 < 0 && macdImproving === false;
  const canContinue = consecutive && previousStreak > 0 && negativeWindows && macdImproving === false;
  // The first completed close after the entry session is eligible. There is no
  // 5/30-session minimum; entry-day data cannot establish a post-entry sequence.
  const afterEntry = date > position.enteredAt;
  state.streak = !afterEntry ? 0 : sameSession ? previousStreak
    : canStart || canContinue ? (consecutive ? previousStreak : 0) + 1 : 0;
  // The giveback branch is independent of the historical-window episode. Two
  // red, MACD-confirmed closes after meaningful gain erosion can protect a
  // winner while R3/R5 remain positive. A green day resets this counter only.
  const profitGivebackQualified = meaningfulGiveback && weakLatest;
  state.profitGivebackStreak = !afterEntry ? 0 : sameSession ? previousGivebackStreak
    : profitGivebackQualified ? (consecutive ? previousGivebackStreak : 0) + 1 : 0;
  if (state.streak >= confirmations ||
      state.profitGivebackStreak >= C1_RECENT_MOMENTUM_GATE.profitProtectionConfirmations) {
    state.exitReason = profitProtectionArmed
      ? 'recent-momentum-profit-protection' : 'recent-momentum-deterioration';
    output.exitReason = state.exitReason;
    output.entryAllowed = false;
  }
  output.holdingStatus = output.exitReason ? 'exit-confirmed' :
    !negativeWindows && !weakLatest ? 'hold-supported' : recovery ? 'recovering' : 'under-review';
  output.metrics.streak = state.streak;
  output.metrics.profitGivebackQualified = profitGivebackQualified;
  output.metrics.profitGivebackStreak = state.profitGivebackStreak;
  return output;
}
