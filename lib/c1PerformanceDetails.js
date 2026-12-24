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

// These boundaries come from the accepted release history and effective policy
// records. They identify the methodology in force for a new entry, rather than
// reinterpreting earlier fills under today's rules.
export const C1_PERFORMANCE_METHOD_EFFECTIVE_DATES = Object.freeze({
  legacyC1Through: '2026-11-30',
  originalR6From: '2026-12-01',
  gt10From: '2026-12-16',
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

function reserveEvidence(order) {
  if (!order || typeof order !== 'object') return 'unknown';
  const candidates = [order.selection, order.sourceSelection, order.weeklySelection, order.selectionType];
  if (candidates.includes('qualified-reserve') || order.q5Reserve === true || order.reserve === true) return 'reserve';
  if (candidates.some(value => ['F-held-within-rank-six', 'original-full-eligible-traversal', 'ordinary'].includes(value)) || order.q5Reserve === false) return 'ordinary';
  return 'unknown';
}

export function classifyC1EntryMethodology(entryDate, entryOrders = []) {
  if (!entryDate) return {label: C1_PERFORMANCE_METHODOLOGIES.UNKNOWN, evidence: 'Entry date or original fill evidence is missing.'};
  const dates = C1_PERFORMANCE_METHOD_EFFECTIVE_DATES;
  if (entryDate <= dates.legacyC1Through) return {label: C1_PERFORMANCE_METHODOLOGIES.LEGACY, evidence: 'Entry predates the authorized first R6 formation on 2026-11-30 close for 2026-12-01 start.'};
  if (entryDate < dates.gt10From) return {label: C1_PERFORMANCE_METHOD_ACTUAL_R6, evidence: 'Entry is within the original R6 effective window beginning 2026-12-01 and before the GT10 first-close boundary.'};
  const q5Orders = entryOrders.filter(row => row.date === entryDate && row.date >= dates.q5FirstEligibleOpening);
  if (entryDate < dates.q5FirstEligibleOpening) return {label: C1_PERFORMANCE_METHODOLOGIES.GT10, evidence: 'Entry follows the GT10 first-close effective date of 2026-12-16 and precedes the first Q5-eligible opening.'};
  const evidence = q5Orders.map(row => reserveEvidence(row.order));
  if (evidence.includes('reserve')) return {label: C1_PERFORMANCE_METHODOLOGIES.Q5, evidence: 'Original saved order evidence identifies a qualified reserve.'};
  if (evidence.includes('ordinary')) return {label: C1_PERFORMANCE_METHODOLOGIES.GT10, evidence: 'Original saved order evidence identifies an ordinary weekly target, not a Q5 reserve.'};
  return {label: C1_PERFORMANCE_METHODOLOGIES.UNKNOWN, evidence: 'The entry is after the first Q5-eligible opening, but saved order evidence does not distinguish an ordinary target from a reserve.'};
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

function methodScores(periods, summarize) {
  const labels = Object.values(C1_PERFORMANCE_METHODOLOGIES);
  return Object.fromEntries(labels.map(label => [label, summarize(periods.filter(period => period.methodology === label))]));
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
  return openRows.map(open => ({...open, costBasis: roundMoney(bySymbol.get(open.symbol)?.costBasis ?? null)}));
}

export function buildC1PerformanceDetails({account, periods = [], openInvestments = [], cashAccounting = null, asOfSession, summarize}) {
  const {events, duplicateCopies} = fillEvents(account, cashAccounting);
  const completed = periods.filter(period => period.completeHoldingPeriodVerified === true && finite(period.netRealizedPnl) && finite(period.buyCost) && period.buyCost > 0);
  const details = completed.map(period => {
    const linked = periodEvents(period, events);
    const buys = linked.filter(row => row.fill.side === 'buy'), sells = linked.filter(row => row.fill.side === 'sell');
    const entryDate = buys[0]?.recordDate || period.openedAt;
    const entryOrders = buys.map(row => ({date: row.recordDate, order: row.order}));
    const method = classifyC1EntryMethodology(entryDate, entryOrders.filter(row => row.date === entryDate));
    const entrySelectionEvidence = [...new Set(entryOrders.filter(row => row.date === entryDate).flatMap(row => {
      const order = row.order || {};
      return [order.selection, order.sourceSelection, order.weeklySelection, order.selectionType].filter(value => typeof value === 'string' && value.length > 0);
    }))];
    const exit = exitMethodology(sells);
    const changed = exit.label && method.label !== C1_PERFORMANCE_METHODOLOGIES.UNKNOWN ? exit.label !== method.label : null;
    const grossAcquisitionCost = buys.reduce((sum, row) => sum + row.fill.shares * row.fill.price, 0);
    const buyFees = buys.reduce((sum, row) => sum + row.fill.fee, 0);
    const grossSaleProceeds = sells.reduce((sum, row) => sum + row.fill.shares * row.fill.price, 0);
    const sellFees = sells.reduce((sum, row) => sum + row.fill.fee, 0);
    const cashAdjustment = linked.reduce((sum, row) => sum + row.cashAdjustment, 0);
    const exitDate = period.triggerDate;
    return {
      symbol: period.symbol,
      entryDate,
      exitDate,
      acquisitionCost: roundMoney(period.buyCost),
      grossAcquisitionCost: roundMoney(grossAcquisitionCost),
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
      methodology: method.label,
      methodologyEvidence: method.evidence,
      entrySelectionEvidence: entrySelectionEvidence.length ? entrySelectionEvidence : null,
      exitMethodology: exit.label || 'Unknown from saved exit-order evidence',
      exitMethodologyDiffers: changed,
      exitMethodologyEvidence: exit.evidence,
      participatingAllocations: period.participatingAllocations,
      allocationCount: period.participatingAllocations.length,
      buyFillCount: buys.length,
      sellFillCount: sells.length,
      estimatedExecutionAdverseDifference: orderEstimateVariance(linked),
      operationalFailureEvidence: 'No causal operational failure is inferred from loss results. The saved investment record has no linked incident field, so an operational attribution remains unverified.',
    };
  }).sort((a, b) => a.exitDate.localeCompare(b.exitDate) || a.symbol.localeCompare(b.symbol));

  const excluded = periods.filter(period => period.completeHoldingPeriodVerified !== true).map((period, index) => ({
    id: `${period.symbol}-${period.triggerDate}-${index + 1}`,
    symbol: period.symbol,
    entryDate: period.openedAt,
    exitDate: period.triggerDate,
    reason: period.basisScope === 'verified-adopted-opening-basis'
      ? 'Adopted opening cost basis is verified, but pre-adoption partial-sale proceeds or the full original lifecycle are not. The closed-period net result is unverified.'
      : 'The saved lifecycle does not contain a complete, verified acquisition basis and net proceeds across all partial sales and allocations.',
    evidenceRequired: period.basisScope === 'verified-adopted-opening-basis'
      ? 'Original acquisition confirmations and any pre-adoption partial-sale records, including dates, shares, prices, fees and net cash, plus identity-matched account evidence through the final sale.'
      : 'Identity-matched original orders and fills for every allocation, complete acquisition and partial-sale records, fees, and any approved transaction-cash adjustments sufficient to prove flat-to-flat net proceeds and cost.',
    participatingAllocations: period.participatingAllocations,
  }));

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
  const scorecards = methodScores(details, summarize);
  const verifiedPnlSum = roundMoney(completed.reduce((sum, period) => sum + period.netRealizedPnl, 0));
  const summaryPnl = roundMoney(summarize(completed).totalNetRealizedPnl);
  const completedEvents = completed.flatMap(period => periodEvents(period, events));
  const fees = completedEvents.reduce((sum, row) => sum + row.fill.fee, 0);
  const adjustments = completedEvents.reduce((sum, row) => sum + row.cashAdjustment, 0);
  const allAccountFees = events.reduce((sum, row) => sum + row.fill.fee, 0);
  const open = openBasis(account, events, openInvestments, asOfSession).map(row => ({
    symbol: row.symbol,
    entryDate: row.openedAt,
    shares: row.shares,
    acquisitionCost: row.costBasis,
    realizedPnlToDate: roundMoney(row.realizedPnl),
    participatingAllocations: row.participatingAllocations,
    methodology: classifyC1EntryMethodology(row.openedAt, events.filter(event => event.fill.symbol === row.symbol && event.fill.side === 'buy' && event.recordDate === row.openedAt).map(event => ({date: event.recordDate, order: event.order}))).label,
    quote: null,
    marketValue: null,
    unrealizedDollarPnl: null,
    unrealizedReturnPct: null,
    markStatus: 'quote-pending',
  }));

  return {
    completedInvestments: details,
    excludedInvestments: excluded,
    openInvestments: open,
    methodologyScorecards: scorecards,
    methodologyActivation: {
      dates: C1_PERFORMANCE_METHOD_EFFECTIVE_DATES,
      evidence: [
        {date: '2026-11-30', event: 'Owner-approved first R6 source initialization', effective: 'November 30 close for December 1 start', source: 'docs/operations/c1-r6-first-source-20261130.md'},
        {date: '2026-12-16', event: 'Owner-approved GT10 two-close safeguards', effective: 'First prospective held-position close and GT10 purchase eligibility', source: 'docs/operations/r6-isolated-20261216.md and lib/c1R6TrendPolicy.js'},
        {date: '2026-12-18', event: 'Approved Q5 reserve policy first close', effective: 'December 18 formation for December 21 opening', source: 'docs/c1-release-freeze.json r6ReserveApproval20261217 and lib/c1R6Q5Policy.js'},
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
  };
}

// Deliberately named separately from the user-facing methodology value.
const C1_PERFORMANCE_METHOD_ACTUAL_R6 = C1_PERFORMANCE_METHODOLOGIES.ORIGINAL;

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
