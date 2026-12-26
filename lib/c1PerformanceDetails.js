import {createHash} from 'node:crypto';
import {marketSessionDistance} from './marketSession';
import {c1BrokerCashJournalReview} from './c1BrokerCashJournal';
import {c1StatementTradeCash} from './c1StatementTradeCash';
import {c1NonCashEvents} from './c1NonCashAdoption';

export const C1_PERFORMANCE_METHODOLOGIES = Object.freeze({
  LEGACY: 'Legacy C1',
  ORIGINAL: 'Original R6',
  GT10: 'R6 GT10',
  Q5: 'R6 GT10 with approved Q5',
  UNKNOWN: 'Unknown or transitional methodology',
});
export const C1_PERFORMANCE_ENTRY_TYPES = Object.freeze({
  ORDINARY: 'Ordinary weekly selection',
  RESERVE: 'Qualified Q5 reserve',
  RECOVERY: 'Authorized exceptional recovery selection',
  OTHER: 'Other documented entry',
  UNKNOWN: 'Unknown',
});

// These boundaries come from the accepted release history and effective policy
// records. They identify the methodology in force for a new entry, rather than
// reinterpreting earlier fills under today's rules.
export const C1_PERFORMANCE_METHOD_EFFECTIVE_DATES = Object.freeze({
  legacyC1Through: '2026-11-30',
  originalR6From: '2026-12-01',
  originalR6Through: '2026-12-16',
  gt10FirstClose: '2026-12-16',
  q5FirstEligibleFormation: '2026-12-18',
  q5FirstEligibleOpening: '2026-12-21',
});

const finite = value => typeof value === 'number' && Number.isFinite(value);
const roundMoney = value => finite(value) ? Math.round((value + Number.EPSILON) * 100) / 100 : null;
const isoDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
const allocationIds = ['base', 'cooldown15', 'sector40'];
const clone = value => JSON.parse(JSON.stringify(value));

function fillEvents(account, cashAccounting) {
  const events = [], seen = new Map();
  const rows = [...(account.records || [])];
  if (account.intradayActivity) rows.push({
    ...account.intradayActivity,
    executionEvidence: account.intradayActivity.plan,
    intraday: true,
  });
  for (const record of rows) {
    const plan = record.executionEvidence || record.recordingEvidence;
    for (const fill of record.fills || []) {
      const prior = seen.get(fill.id);
      if (prior) {
        if (JSON.stringify(prior.fill) !== JSON.stringify(fill)) throw new Error('Conflicting duplicate fill identity in performance details');
        prior.duplicateCopies += 1;
        continue;
      }
      const order = plan?.orders?.find(candidate => candidate.id === fill.orderId) || null;
      let sleeve = order?.sleeve;
      if (!plan && record.date < '2026-09-22') sleeve = allocationIds.find(id => fill.orderId?.startsWith(`${id}:${record.date}:`));
      const event = {
        recordDate: record.date,
        fill,
        order,
        sleeve: allocationIds.includes(sleeve) ? sleeve : null,
        cashAdjustment: c1StatementTradeCash(cashAccounting).get(fill.id) || 0,
        duplicateCopies: 0,
      };
      seen.set(fill.id, event);
      events.push(event);
    }
  }
  events.sort((a, b) => a.recordDate.localeCompare(b.recordDate) || String(a.fill.executedAt).localeCompare(String(b.fill.executedAt)) || a.fill.id.localeCompare(b.fill.id));
  return {events, duplicateCopies: events.reduce((sum, row) => sum + row.duplicateCopies, 0)};
}

function directEntryType(order) {
  if (!order || typeof order !== 'object') return {type: C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN, evidence: null};
  const candidates = [order.selection, order.sourceSelection, order.weeklySelection, order.selectionType, order.entryType];
  if (candidates.includes('qualified-reserve') || order.q5Reserve === true || order.reserve === true)
    return {type: C1_PERFORMANCE_ENTRY_TYPES.RESERVE, evidence: 'Saved order explicitly identifies a qualified reserve.'};
  if (candidates.some(value => ['F-held-within-rank-six', 'original-full-eligible-traversal', 'ordinary'].includes(value)) || order.q5Reserve === false)
    return {type: C1_PERFORMANCE_ENTRY_TYPES.ORDINARY, evidence: 'Saved order explicitly identifies an ordinary weekly target.'};
  if (candidates.includes('authorized-exceptional-recovery') || candidates.includes(C1_PERFORMANCE_ENTRY_TYPES.RECOVERY))
    return {type: C1_PERFORMANCE_ENTRY_TYPES.RECOVERY, evidence: 'Saved order explicitly identifies the authorized exceptional recovery selection.'};
  const documented = candidates.find(value => typeof value === 'string' && value.length > 0);
  return documented
    ? {type: C1_PERFORMANCE_ENTRY_TYPES.OTHER, evidence: `Saved order contains documented entry type ${documented}.`}
    : {type: C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN, evidence: null};
}

function verifiedWeeklySeal(seal) {
  if (!seal || typeof seal.fingerprint !== 'string') return false;
  const {fingerprint, ...body} = seal;
  return createHash('sha256').update(JSON.stringify(body)).digest('hex') === fingerprint;
}

function sealedWeeklyEntry(account, event) {
  const order = event?.order;
  const purchase = order?.fullWeeklyPurchase;
  const intent = purchase?.FIntent;
  if (intent?.contract !== 'fresh-full-weekly-F-intent-v1' || intent.symbol !== event.fill.symbol ||
      typeof intent.sourceDate !== 'string' || typeof intent.openingDate !== 'string' || intent.sleeve !== order?.sleeve) return null;
  const seals = (account.weeklyState?.FSeals || []).filter(seal => verifiedWeeklySeal(seal) && seal.sourceDate === intent.sourceDate &&
    seal.openingDate === intent.openingDate && seal.review?.reviewComplete === true &&
    seal.review.targetSymbols?.includes(event.fill.symbol));
  for (const seal of seals) {
    const original = seal.sleeves?.find(row => row.sleeve === intent.sleeve)?.unsizedIntents?.find(row => row.symbol === event.fill.symbol);
    if (!original || JSON.stringify(original) !== JSON.stringify(intent)) continue;
    const selected = seal.review.rankRetentionConstruction?.selectedTargetRanks?.find(row => row.symbol === event.fill.symbol);
    const reserveSymbol = seal.review.q5?.reserve?.symbol;
    const ordinarySymbols = seal.review.q5?.ordinarySymbols;
    let type = C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN;
    const selectedReserve = selected?.selection === 'qualified-reserve';
    if ((reserveSymbol === event.fill.symbol) !== selectedReserve ||
        selectedReserve && Array.isArray(ordinarySymbols) && ordinarySymbols.includes(event.fill.symbol))
      return {type: C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN, selection: selected?.selection || null,
        sourceDate: seal.sourceDate, openingDate: seal.openingDate,
        evidence: 'Conflicting saved Q5 reserve and ordinary classification evidence prevents attribution.'};
    if (reserveSymbol === event.fill.symbol || selectedReserve) type = C1_PERFORMANCE_ENTRY_TYPES.RESERVE;
    else if (Array.isArray(ordinarySymbols) && ordinarySymbols.includes(event.fill.symbol) ||
      ['F-held-within-rank-six', 'original-full-eligible-traversal'].includes(selected?.selection)) type = C1_PERFORMANCE_ENTRY_TYPES.ORDINARY;
    else if (typeof selected?.selection === 'string') type = C1_PERFORMANCE_ENTRY_TYPES.OTHER;
    return {type, selection: selected?.selection || null, sourceDate: seal.sourceDate, openingDate: seal.openingDate,
      evidence: type === C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN
        ? 'A matching immutable F selection exists, but its ordinary-versus-reserve classification is absent.'
        : `Matched original F selection ${selected?.selection || type} to the saved purchase intent and sealed source.`};
  }
  return null;
}

function classifyEntryType(account, entryDate, entryEvent) {
  const sealed = sealedWeeklyEntry(account, entryEvent);
  if (sealed) {
    if (sealed.sourceDate === '2026-12-15' && sealed.openingDate === '2026-12-16' &&
        entryDate === '2026-12-16') return {...sealed, type: C1_PERFORMANCE_ENTRY_TYPES.RECOVERY,
      evidence: 'Matched the saved December 15 source and December 16 opening for the authorized exceptional recovery review.'};
    return sealed;
  }
  const direct = directEntryType(entryEvent?.order);
  if (entryDate === '2026-12-16' && direct.type !== C1_PERFORMANCE_ENTRY_TYPES.RECOVERY)
    return {type: C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN, evidence: 'December 16 entry lacks matching authorized recovery source and selection evidence.'};
  return direct;
}

export function classifyC1InvestmentEntry(account, entryDate, entryEvent) {
  if (!entryDate) return {methodology: C1_PERFORMANCE_METHODOLOGIES.UNKNOWN,
    entryType: C1_PERFORMANCE_ENTRY_TYPES.UNKNOWN, evidence: 'Entry date or original fill evidence is missing.'};
  const dates = C1_PERFORMANCE_METHOD_EFFECTIVE_DATES;
  const entryType = classifyEntryType(account || {}, entryDate, entryEvent);
  const result = (methodology, methodologyEvidence) => ({methodology, entryType: entryType.type,
    methodologyEvidence, entryTypeEvidence: entryType.evidence, entrySelectionCode: entryType.selection || null,
    evidence: methodologyEvidence});
  if (entryDate <= dates.legacyC1Through) return result(C1_PERFORMANCE_METHODOLOGIES.LEGACY,
    'Entry predates the authorized first R6 formation on 2026-11-30 close for 2026-12-01 start.');
  if (entryDate < dates.originalR6Through || entryDate === dates.originalR6Through && entryType.type === C1_PERFORMANCE_ENTRY_TYPES.RECOVERY)
    return result(C1_PERFORMANCE_METHODOLOGIES.ORIGINAL, entryDate === dates.originalR6Through
      ? 'December 16 opening recovery entry preceded the first prospective GT10 close later that day.'
      : 'Entry is within the original R6 effective window beginning 2026-12-01 and before the first GT10 close.');
  const sealed = sealedWeeklyEntry(account || {}, entryEvent);
  if (sealed && sealed.sourceDate === '2026-12-15' && sealed.openingDate === '2026-12-16')
    return result(C1_PERFORMANCE_METHODOLOGIES.ORIGINAL,
      'The saved December 15 to December 16 exceptional recovery review used the original R6 purchase methodology.');
  if (sealed && sealed.sourceDate >= dates.q5FirstEligibleFormation && sealed.openingDate >= dates.q5FirstEligibleOpening &&
      [C1_PERFORMANCE_ENTRY_TYPES.ORDINARY, C1_PERFORMANCE_ENTRY_TYPES.RESERVE].includes(entryType.type))
    return result(C1_PERFORMANCE_METHODOLOGIES.Q5, entryType.type === C1_PERFORMANCE_ENTRY_TYPES.RESERVE
        ? 'Original saved F-seal and purchase intent identify a qualified reserve under the combined GT10/Q5 methodology.'
        : 'Original saved F-seal and purchase intent identify an ordinary selection under the combined GT10/Q5 methodology.');
  if (sealed && sealed.sourceDate >= dates.gt10FirstClose && sealed.sourceDate < dates.q5FirstEligibleFormation &&
      [C1_PERFORMANCE_ENTRY_TYPES.ORDINARY, C1_PERFORMANCE_ENTRY_TYPES.RESERVE].includes(entryType.type))
    return result(C1_PERFORMANCE_METHODOLOGIES.GT10,
      'A matching saved F-seal documents a standalone GT10 entry before approved Q5 formation.');
  return result(C1_PERFORMANCE_METHODOLOGIES.UNKNOWN, entryDate === dates.originalR6Through
      ? 'December 16 entry lacks matching saved authorization evidence for the exceptional recovery review.'
      : 'Entry date and saved order/source evidence do not establish an approved methodology window.');
}

const EXIT_METHOD_BY_REASON = Object.freeze({
  'r6-trend-invalidation': C1_PERFORMANCE_METHODOLOGIES.GT10,
  'r6-reserve-requalification': C1_PERFORMANCE_METHODOLOGIES.Q5,
});
const EXIT_REASON_LABELS = Object.freeze({
  'r6-trend-invalidation': 'GT10 two-close trend invalidation',
  'r6-reserve-requalification': 'Q5 reserve failed ordinary next-review requalification',
  'recent-momentum-profit-protection': 'Existing profit-protection exit',
  'initial-stop': 'Initial protective stop',
  'invalidation-stop': 'Protective invalidation stop',
  'ratcheted-stop': 'Ratcheted protective stop',
  'profit-trailing-stop': 'Profit-protection trailing stop',
  'relative-strength-break': 'Relative-strength exit',
  'trend-relative-break': 'Trend/relative-strength exit',
  'bounded-review-expiry': 'Bounded review expiry',
  'exit': 'Recorded discretionary exit',
  'reduce': 'Recorded reduction exit',
  'trim': 'Recorded trim exit',
});

function exitMethodology(exitEvents) {
  const reasons = [...new Set(exitEvents.map(row => row.order?.reason || row.fill.reason).filter(value => typeof value === 'string'))];
  const known = [...new Set(reasons.map(reason => EXIT_METHOD_BY_REASON[reason]).filter(Boolean))];
  return {
    reasons,
    reasonLabels: reasons.map(reason => EXIT_REASON_LABELS[reason] || `Recorded reason: ${reason}`),
    label: known.length === 1 ? known[0] : known.length > 1 ? 'Mixed documented GT10/Q5 exits' : null,
    evidence: known.length ? 'Derived only from reason codes on the saved sell-order evidence.' : reasons.length ? 'A sell reason is recorded, but it does not uniquely identify a methodology version.' : 'Saved sell-order evidence contains no documented exit reason.',
  };
}

function orderEstimateVariance(events) {
  let variance = 0, matched = 0;
  for (const row of events) {
    const expected = Number(row.order?.estimatedPrice ?? row.order?.price);
    if (!finite(expected) || expected <= 0) continue;
    variance += (row.fill.side === 'buy' ? -1 : 1) * row.fill.shares * (row.fill.price - expected);
    matched += 1;
  }
  return {matchedOrders: matched, adverseDollarDifference: roundMoney(variance)};
}

function periodEvents(period, events) {
  const start = period.openedAt;
  const end = period.completedAt;
  return events.filter(row => row.fill.symbol === period.symbol && row.recordDate >= start && row.recordDate <= period.triggerDate &&
    (!end || String(row.fill.executedAt) <= end));
}

function summarizeDetailRows(rows, summarize) {
  return summarize(rows.map(row => ({completeHoldingPeriodVerified: true,
    netRealizedPnl: row.realizedDollarPnl, buyCost: row.acquisitionCost})));
}

function scorecard(completedRows, openRows, summarize) {
  return {...summarizeDetailRows(completedRows, summarize), openInvestments: openRows.length,
    noCompletedInvestments: completedRows.length === 0};
}

function methodScores(details, opens, summarize) {
  const labels = Object.values(C1_PERFORMANCE_METHODOLOGIES);
  const methods = Object.fromEntries(labels.map(label => [label,
    scorecard(details.filter(row => row.methodology === label), opens.filter(row => row.methodology === label), summarize)]));
  methods['All history'] = scorecard(details, opens, summarize);
  const typeLabels = Object.values(C1_PERFORMANCE_ENTRY_TYPES);
  const byMethod = Object.fromEntries(labels.map(methodology => [methodology,
    Object.fromEntries(typeLabels.map(entryType => [entryType, scorecard(
      details.filter(row => row.methodology === methodology && row.entryType === entryType),
      opens.filter(row => row.methodology === methodology && row.entryType === entryType), summarize,
    )]))]));
  return {methodologyScorecards: methods, entryTypeScorecardsByMethod: byMethod,
    currentMethodology: C1_PERFORMANCE_METHODOLOGIES.Q5,
    currentMethodEntryTypeScorecards: byMethod[C1_PERFORMANCE_METHODOLOGIES.Q5]};
}

function openBasis(account, events, openRows, asOfSession) {
  const positions = new Map();
  const add = (symbol, sleeve, shares, basis) => {
    const key = `${symbol}\u0000${sleeve}`, prior = positions.get(key) || {symbol, sleeve, shares: 0, basis: 0};
    positions.set(key, {symbol, sleeve, shares: prior.shares + shares, basis: prior.basis + basis});
  };
  for (const sleeve of allocationIds) {
    const seed = account.adoption?.seeds?.[sleeve];
    const scale = Number(seed?.actualDollarsPerModelDollar);
    if (!Array.isArray(seed?.positions) || !finite(scale)) continue;
    for (const row of seed.positions) add(row.symbol, sleeve, Math.round(row.shares * scale), Math.round(row.shares * scale) * row.entryPrice);
  }
  for (const event of c1NonCashEvents(account.adoption).filter(row => row.effectiveSessionDate <= asOfSession)) {
    for (const sleeve of allocationIds) {
      const shares = event.allocations[sleeve];
      if (shares > 0) add(event.original.symbol, sleeve, shares, shares * Number(event.original.avgCost));
    }
  }
  for (const row of events) {
    if (!row.sleeve || !row.fill?.symbol) continue;
    const key = `${row.fill.symbol}\u0000${row.sleeve}`, prior = positions.get(key) || {symbol: row.fill.symbol, sleeve: row.sleeve, shares: 0, basis: 0};
    if (row.fill.side === 'buy') positions.set(key, {symbol: prior.symbol, sleeve: prior.sleeve, shares: prior.shares + row.fill.shares, basis: prior.basis + row.fill.shares * row.fill.price + row.fill.fee - row.cashAdjustment});
    else if (row.fill.side === 'sell' && prior.shares >= row.fill.shares) {
      const basis = prior.basis * row.fill.shares / prior.shares;
      positions.set(key, {symbol: prior.symbol, sleeve: prior.sleeve, shares: prior.shares - row.fill.shares, basis: prior.basis - basis});
    }
  }
  const bySymbol = new Map();
  for (const row of positions.values()) if (row.shares > 0) {
    const prior = bySymbol.get(row.symbol) || {shares: 0, costBasis: 0};
    bySymbol.set(row.symbol, {shares: prior.shares + row.shares, costBasis: prior.costBasis + row.basis});
  }
  return openRows.map(open => {
    const entryEvent = events.find(row => row.fill.symbol === open.symbol && row.fill.side === 'buy' && row.recordDate === open.openedAt) || null;
    const method = classifyC1InvestmentEntry(account, open.openedAt, entryEvent);
    const protectiveMethods = [];
    if (asOfSession >= C1_PERFORMANCE_METHOD_EFFECTIVE_DATES.gt10FirstClose)
      protectiveMethods.push('R6 GT10 held-position monitoring from the 2026-12-16 close');
    if (method.entryType === C1_PERFORMANCE_ENTRY_TYPES.RESERVE)
      protectiveMethods.push('Q5 reserve next-review requalification from original reserve entry');
    return {...open, costBasis: roundMoney(bySymbol.get(open.symbol)?.costBasis ?? null),
      methodology: method.methodology, methodologyEvidence: method.methodologyEvidence,
      entryType: method.entryType, entryTypeEvidence: method.entryTypeEvidence,
      protectiveMethodology: protectiveMethods.length ? protectiveMethods.join('; ') : 'No post-entry GT10/Q5 protection period verified',
      protectiveMethodologyEvidence: protectiveMethods.length ? 'Derived from the effective policy dates and the saved continuous open investment.' : 'The saved open investment does not span a verified GT10/Q5 effective period.'};
  });
}

export function buildC1PerformanceDetails({account, periods = [], openInvestments = [], cashAccounting = null, asOfSession, summarize}) {
  const {events, duplicateCopies} = fillEvents(account, cashAccounting);
  const completed = periods.filter(period => period.completeHoldingPeriodVerified === true && finite(period.netRealizedPnl) && finite(period.buyCost) && period.buyCost > 0);
  const details = completed.map(period => {
    const linked = periodEvents(period, events);
    const buys = linked.filter(row => row.fill.side === 'buy'), sells = linked.filter(row => row.fill.side === 'sell');
    const entryDate = buys[0]?.recordDate || period.openedAt;
    const entryOrders = buys.map(row => ({date: row.recordDate, order: row.order}));
    const method = classifyC1InvestmentEntry(account, entryDate, buys[0]);
    const entrySelectionEvidence = [...new Set(entryOrders.filter(row => row.date === entryDate).flatMap(row => {
      const order = row.order || {};
      return [order.selection, order.sourceSelection, order.weeklySelection, order.selectionType].filter(value => typeof value === 'string' && value.length > 0);
    }))];
    const exit = exitMethodology(sells);
    const changed = exit.label && method.methodology !== C1_PERFORMANCE_METHODOLOGIES.UNKNOWN
      ? !(method.methodology === C1_PERFORMANCE_METHODOLOGIES.Q5 && exit.label === C1_PERFORMANCE_METHODOLOGIES.GT10) &&
        exit.label !== method.methodology
      : null;
    const grossAcquisitionCost = buys.reduce((sum, row) => sum + row.fill.shares * row.fill.price, 0);
    const buyFees = buys.reduce((sum, row) => sum + row.fill.fee, 0);
    const grossSaleProceeds = sells.reduce((sum, row) => sum + row.fill.shares * row.fill.price, 0);
    const sellFees = sells.reduce((sum, row) => sum + row.fill.fee, 0);
    const cashAdjustment = linked.reduce((sum, row) => sum + row.cashAdjustment, 0);
    const exitDate = period.triggerDate;
    const protectiveMethods = [];
    if (exitDate >= C1_PERFORMANCE_METHOD_EFFECTIVE_DATES.gt10FirstClose)
      protectiveMethods.push('R6 GT10 held-position monitoring from the 2026-12-16 close');
    if (method.entryType === C1_PERFORMANCE_ENTRY_TYPES.RESERVE && exitDate >= C1_PERFORMANCE_METHOD_EFFECTIVE_DATES.q5FirstEligibleOpening)
      protectiveMethods.push('Q5 reserve next-review requalification from original reserve entry');
    return {
      symbol: period.symbol,
      entryDate,
      exitDate,
      acquisitionCost: roundMoney(period.buyCost),
      grossAcquisitionCost: roundMoney(grossAcquisitionCost),
      shares: buys.reduce((sum, row) => sum + row.fill.shares, 0),
      sharesSold: sells.reduce((sum, row) => sum + row.fill.shares, 0),
      averageEntryPrice: buys.length ? roundMoney(grossAcquisitionCost / buys.reduce((sum, row) => sum + row.fill.shares, 0)) : null,
      averageExitPrice: sells.length ? roundMoney(grossSaleProceeds / sells.reduce((sum, row) => sum + row.fill.shares, 0)) : null,
      proceeds: roundMoney(period.netProceeds),
      grossSaleProceeds: roundMoney(grossSaleProceeds),
      fees: roundMoney(buyFees + sellFees),
      buyFees: roundMoney(buyFees),
      sellFees: roundMoney(sellFees),
      statementCashAdjustment: roundMoney(cashAdjustment),
      realizedDollarPnl: roundMoney(period.netRealizedPnl),
      returnPct: period.netRealizedPnl / period.buyCost * 100,
      holdingPeriodSessions: marketSessionDistance(entryDate, exitDate) === null ? null : marketSessionDistance(entryDate, exitDate) + 1,
      holdingPeriodDefinition: 'Trading sessions including the entry and exit sessions.',
      exitReason: exit.reasonLabels.length ? exit.reasonLabels.join('; ') : 'Not documented in saved sell-order evidence',
      exitReasonCodes: exit.reasons,
      methodology: method.methodology,
      methodologyEvidence: method.methodologyEvidence,
      entryType: method.entryType,
      entryTypeEvidence: method.entryTypeEvidence,
      entrySelectionEvidence: [...new Set([...entrySelectionEvidence, ...(method.entrySelectionCode ? [method.entrySelectionCode] : [])])].length
        ? [...new Set([...entrySelectionEvidence, ...(method.entrySelectionCode ? [method.entrySelectionCode] : [])])] : null,
      protectiveMethodology: protectiveMethods.length ? protectiveMethods.join('; ') : 'No post-entry GT10/Q5 protection period verified',
      protectiveMethodologyEvidence: protectiveMethods.length ? 'Derived from the effective policy dates and the saved continuous investment.' : 'The saved investment ended before the GT10 first close.',
      exitMethodology: exit.label || 'Unknown from saved exit-order evidence',
      exitMethodologyDiffers: changed,
      exitMethodologyEvidence: exit.evidence,
      participatingAllocations: period.participatingAllocations,
      allocationCount: period.participatingAllocations.length,
      buyFillCount: buys.length,
      sellFillCount: sells.length,
      transactions: linked.map(row => ({date: row.recordDate, executedAt: row.fill.executedAt || null,
        symbol: row.fill.symbol, side: row.fill.side, shares: row.fill.shares, price: row.fill.price,
        fee: row.fill.fee, reason: row.order?.reason || row.fill.reason || null,
        orderId: row.fill.orderId || row.fill.id || null})),
      estimatedExecutionAdverseDifference: orderEstimateVariance(linked),
      operationalFailureEvidence: 'No causal operational failure is inferred from loss results. The saved investment record has no linked incident field, so an operational attribution remains unverified.',
    };
  }).sort((a, b) => a.exitDate.localeCompare(b.exitDate) || a.symbol.localeCompare(b.symbol));

  const excluded = periods.filter(period => period.completeHoldingPeriodVerified !== true).map((period, index) => {
    const buys = periodEvents(period, events).filter(row => row.fill.side === 'buy');
    const sells = periodEvents(period, events).filter(row => row.fill.side === 'sell');
    const method = classifyC1InvestmentEntry(account, period.openedAt, buys[0] || null);
    const exit = exitMethodology(sells);
    const protective = period.triggerDate >= C1_PERFORMANCE_METHOD_EFFECTIVE_DATES.gt10FirstClose
      ? 'R6 GT10 held-position monitoring from the 2026-12-16 close'
      : 'No post-entry GT10/Q5 protection period verified';
    return {
      id: `${period.symbol}-${period.triggerDate}-${index + 1}`,
      symbol: period.symbol,
      entryDate: period.openedAt,
      exitDate: period.triggerDate,
      methodology: method.methodology,
      methodologyEvidence: method.methodologyEvidence,
      entryType: method.entryType,
      entryTypeEvidence: method.entryTypeEvidence,
      protectiveMethodology: protective,
      exitReason: exit.reasonLabels.length ? exit.reasonLabels.join('; ') : 'Not documented in saved sell-order evidence',
      exitMethodology: exit.label || 'Unknown from saved exit-order evidence',
      exitMethodologyDiffers: exit.label && method.methodology !== C1_PERFORMANCE_METHODOLOGIES.UNKNOWN
        ? !(method.methodology === C1_PERFORMANCE_METHODOLOGIES.Q5 && exit.label === C1_PERFORMANCE_METHODOLOGIES.GT10) && exit.label !== method.methodology
        : null,
      reason: period.basisScope === 'verified-adopted-opening-basis'
        ? 'Adopted opening cost basis is verified, but pre-adoption partial-sale proceeds or the full original lifecycle are not. The closed-period net result is unverified.'
        : 'The saved lifecycle does not contain a complete, verified acquisition basis and net proceeds across all partial sales and allocations.',
      evidenceRequired: period.basisScope === 'verified-adopted-opening-basis'
        ? 'Original acquisition confirmations and any pre-adoption partial-sale records, including dates, shares, prices, fees and net cash, plus identity-matched account evidence through the final sale.'
        : 'Identity-matched original orders and fills for every allocation, complete acquisition and partial-sale records, fees, and any approved transaction-cash adjustments sufficient to prove flat-to-flat net proceeds and cost.',
      participatingAllocations: period.participatingAllocations,
    };
  });

  const recordedDividends = (() => {
    try {
      const review = c1BrokerCashJournalReview(account);
      if (!review) return {status: 'not-recorded-in-an-approved-statement-journal', total: null, events: []};
      const events = (review.pnlCashEvents || []).filter(row => row.kind === 'dividend').map(row => ({date: row.date, symbol: row.symbol || null, amount: roundMoney(row.netCash)}));
      return {status: events.length ? 'approved-statement-journal-evidence' : 'no-dividend-events-in-approved-statement-journal', total: roundMoney(events.reduce((sum, row) => sum + row.amount, 0)), events};
    } catch {
      return {status: 'approved-dividend-evidence-unavailable', total: null, events: []};
    }
  })();
  const open = openBasis(account, events, openInvestments, asOfSession).map(row => ({
    ...row,
    entryDate: row.openedAt,
    acquisitionCost: row.costBasis,
    realizedPnlToDate: roundMoney(row.realizedPnl),
    transactions: events.filter(event => event.fill?.symbol === row.symbol).map(event => ({date: event.recordDate,
      executedAt: event.fill.executedAt || null, symbol: event.fill.symbol, side: event.fill.side,
      shares: event.fill.shares, price: event.fill.price, fee: event.fill.fee,
      reason: event.order?.reason || event.fill.reason || null, orderId: event.fill.orderId || event.fill.id || null})),
  }));
  const scorecards = methodScores(details, open, summarize);
  const verifiedPnlSum = roundMoney(completed.reduce((sum, period) => sum + period.netRealizedPnl, 0));
  const summaryPnl = roundMoney(summarize(completed).totalNetRealizedPnl);
  const completedEvents = completed.flatMap(period => periodEvents(period, events));
  const fees = completedEvents.reduce((sum, row) => sum + row.fill.fee, 0);
  const adjustments = completedEvents.reduce((sum, row) => sum + row.cashAdjustment, 0);
  const allAccountFees = events.reduce((sum, row) => sum + row.fill.fee, 0);
  for (const row of open) Object.assign(row, {quote: null, marketValue: null, unrealizedDollarPnl: null,
    unrealizedReturnPct: null, markStatus: 'quote-pending'});

  const methodologyLabels = Object.values(C1_PERFORMANCE_METHODOLOGIES);
  const methodCompleted = methodologyLabels.reduce((sum, label) => sum + scorecards.methodologyScorecards[label].completed, 0);
  const methodOpen = methodologyLabels.reduce((sum, label) => sum + scorecards.methodologyScorecards[label].openInvestments, 0);
  const methodPnl = roundMoney(methodologyLabels.reduce((sum, label) => sum + (scorecards.methodologyScorecards[label].totalNetRealizedPnl || 0), 0));
  const entryTypeReconciliation = Object.fromEntries(methodologyLabels.map(label => [label, {
    completedDifference: Object.values(scorecards.entryTypeScorecardsByMethod[label]).reduce((sum, row) => sum + row.completed, 0) - scorecards.methodologyScorecards[label].completed,
    openDifference: Object.values(scorecards.entryTypeScorecardsByMethod[label]).reduce((sum, row) => sum + row.openInvestments, 0) - scorecards.methodologyScorecards[label].openInvestments,
    realizedPnlDifference: roundMoney(Object.values(scorecards.entryTypeScorecardsByMethod[label]).reduce((sum, row) => sum + (row.totalNetRealizedPnl || 0), 0) - scorecards.methodologyScorecards[label].totalNetRealizedPnl),
  }]));

  return {
    completedInvestments: details,
    excludedInvestments: excluded,
    openInvestments: open,
    ...scorecards,
    methodologyActivation: {
      dates: C1_PERFORMANCE_METHOD_EFFECTIVE_DATES,
      evidence: [
        {date: '2026-11-30', event: 'Owner-approved first R6 source initialization', effective: 'November 30 close for December 1 start', source: 'docs/operations/c1-r6-first-source-20261130.md'},
        {date: '2026-12-16 opening', event: 'Authorized exceptional recovery purchase review', effective: 'Original R6 purchase methodology using December 14 and 15 close evidence; GT10 had not yet reached its first effective close', source: 'docs/operations/r6-isolated-20261216.md; tools/c1-r6-dec15-regression.cjs; lib/c1R6Trend.js'},
        {date: '2026-12-16 close', event: 'Owner-approved GT10 two-close safeguards', effective: 'First prospective held-position close and GT10 protective observation; no December 16 opening purchase is retroactively reclassified', source: 'docs/operations/r6-isolated-20261216.md and lib/c1R6TrendPolicy.js'},
        {date: '2026-12-18 close', event: 'First ordinary GT10 and approved Q5 reserve formation', effective: 'Formation for the December 21 opening; the combined methodology includes ordinary and reserve selections', source: 'docs/c1-release-freeze.json r6ReserveApproval20261217; lib/c1R6Q5Policy.js; tools/c1-r6-dec15-regression.cjs'},
        {date: '2026-12-21 opening', event: 'First scheduled combined GT10/Q5 purchase opportunity', effective: 'Ordinary and qualified-reserve entries share the combined portfolio scorecard', source: 'docs/c1-release-freeze.json r6ReserveApproval20261217 and the sealed December 18 selection'},
      ],
    },
    reconciliation: {
      completedInvestmentRows: details.length,
      verifiedPnlSum,
      summaryPnl,
      difference: roundMoney(verifiedPnlSum - summaryPnl),
      uniqueFillCount: events.length,
      duplicateIdenticalFillCopiesIgnored: duplicateCopies,
      recordedFillFees: roundMoney(fees),
      allAccountFillFees: roundMoney(allAccountFees),
      approvedStatementTradeCashAdjustments: roundMoney(adjustments),
      recordedDividends: recordedDividends.total,
      dividendEvidenceStatus: recordedDividends.status,
      dividendEvents: recordedDividends.events,
      dividendsIncludedInInvestmentEpisodePnl: false,
      allocationsAggregatedOnce: true,
      partialSalesIncluded: true,
      brokerageReconciled: false,
      notes: [
        'Each symbol is counted once per flat-to-flat lifecycle, across its participating account allocations.',
        'Actual proceeds and acquisition cost include recorded fill fees and identity-matched approved transaction-cash adjustments.',
        'Dividends are not silently assigned to episode returns. Only dividend rows in the owner-approved statement journal are shown separately.',
        'This is an owner-recorded ledger reconciliation, not an independent brokerage reconciliation.',
      ],
      asOfSession,
    },
    scorecardReconciliation: {
      completedDifference: methodCompleted - details.length,
      openDifference: methodOpen - open.length,
      realizedPnlDifference: roundMoney(methodPnl - verifiedPnlSum),
      methodologyTotalsReconcile: methodCompleted === details.length && methodOpen === open.length && methodPnl === verifiedPnlSum,
      entryTypeReconciliation,
    },
  };
}

export function attachPerformanceQuotes(openRows, quotes, now = new Date()) {
  const bySymbol = new Map((quotes || []).map(row => [row.symbol, row]));
  return openRows.map(row => {
    const quote = bySymbol.get(row.symbol);
    const fetchedAt = Date.parse(quote?._fmpQuoteFetchedAt);
    const timestamp = Number(quote?.timestamp);
    const observedAt = timestamp > 1e12 ? timestamp : timestamp * 1000;
    const age = Number.isFinite(observedAt) ? now.getTime() - observedAt : Infinity;
    const valid = quote?.symbol === row.symbol && finite(quote?.price) && quote.price > 0 &&
      ['live', 'fresh-memory'].includes(quote?._fmpQuoteCache) && Number.isFinite(fetchedAt) &&
      fetchedAt <= now.getTime() && observedAt <= now.getTime() && age >= 0 && age <= 24 * 60 * 60 * 1000;
    if (!valid || !finite(row.acquisitionCost) || row.acquisitionCost <= 0) return {...row, quote: null, marketValue: null, unrealizedDollarPnl: null, unrealizedReturnPct: null, markStatus: quote ? 'stale-or-unverified-quote' : 'quote-unavailable'};
    const marketValue = row.shares * quote.price;
    const unrealizedDollarPnl = marketValue - row.acquisitionCost;
    return {...row, quote: {price: quote.price, quoteAt: Number.isFinite(observedAt) ? new Date(observedAt).toISOString() : null, fetchedAt: quote._fmpQuoteFetchedAt, provider: 'FMP'}, marketValue: roundMoney(marketValue), unrealizedDollarPnl: roundMoney(unrealizedDollarPnl), unrealizedReturnPct: unrealizedDollarPnl / row.acquisitionCost * 100, markStatus: 'verified-provider-mark'};
  });
}
