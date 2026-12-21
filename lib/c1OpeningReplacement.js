// Independently reviewed S&P DJI notices, keyed by effective opening date.
// A provider membership delta alone never establishes an announced change.
const notices = new Map([
  ['2026-12-02', {
    additions: {SN: ['Consumer Discretionary', 'Consumer Cyclical']},
    removals: {AES: ['Utilities']},
    source: 'https://press.spglobal.com/2026-11-23-SharkNinja-Set-to-Join-S-P-500-Others-to-Join-S-P-MidCap-400-and-S-P-SmallCap-600'
  }],
  ['2026-12-21', {
    additions: {LNG: ['Energy'], ROIV: ['Health Care', 'Healthcare']},
    removals: {ARE: ['Real Estate'], MOS: ['Materials', 'Basic Materials']},
    source: 'https://press.spglobal.com/2026-12-04-Cheniere-Energy-and-Roivant-Sciences-Set-to-Join-S-P-500-Others-to-Join-S-P-MidCap-400-and-S-P-SmallCap-600'
  }]
]);

function matchesSymbols(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length &&
    new Set(actual).size === actual.length && expected.every(symbol => actual.includes(symbol));
}

export function createOpeningReplacementReview(context, getSeal) {
  let portfolio;
  let accepted;
  let holdReason;
  const hold = reason => { holdReason = reason; return false; };
  const intersects = (symbols, changed) => symbols.some(symbol => changed.has(symbol));

  function observeMembershipPortfolio(positions) {
    portfolio = Array.isArray(positions) && positions.every(row => typeof row?.symbol === 'string' && row.symbol.trim())
      ? positions.map(row => row.symbol.trim().toUpperCase()) : null;
    if (accepted && (!portfolio || intersects(portfolio, accepted)))
      throw new Error('Index membership changed for a saved portfolio position during the opening review');
  }

  function acceptsOpeningReplacement({date, baseline, added, removed, membersBefore, symbols, essentialSymbols}) {
    const notice = notices.get(date);
    holdReason = null;
    accepted = null;
    if (!notice || !matchesSymbols(added, Object.keys(notice.additions)) ||
        !matchesSymbols(removed, Object.keys(notice.removals))) return hold('UNCONFIRMED_CHANGE');
    const changed = new Set([...added, ...removed]);
    const current = new Map(membersBefore.map(row => [row.symbol, row.sector]));
    const prior = new Map([...(baseline.positionSignals || []), ...(baseline.signals || [])]
      .map(row => [row.symbol, row.sector]));
    if (added.some(symbol => !notice.additions[symbol].includes(current.get(symbol))) ||
        removed.some(symbol => prior.has(symbol) && !notice.removals[symbol].includes(prior.get(symbol))))
      return hold('REPLACEMENT_SECTOR');
    if (context.completedSourceDate !== baseline.date || date < context.activation.effectiveOpeningDate ||
        !portfolio || !Array.isArray(symbols) || !Array.isArray(essentialSymbols)) return hold('ACCOUNT_EVIDENCE_MISSING');
    if (intersects(portfolio, changed)) return hold('PORTFOLIO_POSITION');
    if (intersects(symbols, changed) || intersects(essentialSymbols, changed)) return hold('REQUIRED_OPENING_INPUT');
    const source = context.book.model.sessions.findLast(row => row.date <= baseline.date && context.isScheduled(row.date))?.date;
    const seal = source && getSeal(source);
    if (!seal || seal.sourceDate !== source || seal.review?.reviewComplete !== true ||
        !Array.isArray(seal.review.targetSymbols) || intersects(seal.review.targetSymbols, changed) ||
        context.invalidatedFSources.has(source) || context.unavailableFSources.has(source)) return hold('WEEKLY_TARGET_OR_SOURCE');

    for (const sleeve of ['base', 'cooldown15', 'sector40']) {
      const positions = context.completedBooks?.[sleeve]?.positions;
      if (!positions || intersects(Object.keys(positions), changed)) return hold('SLEEVE_OWNERSHIP');
    }
    const activity = context.account.intradayActivity;
    if (activity?.date === date) {
      const rows = [...activity.fills, ...activity.plan.orders, ...(activity.entryPlanEvidence?.orders || [])];
      if (intersects(rows.map(row => row.symbol), changed)) return hold('TODAY_ACTIVITY');
    }
    for (const entry of context.account.issuedC1Entries || []) {
      if (entry.date === date && intersects(entry.capacities.map(row => row.order.symbol), changed)) return hold('ISSUED_ORDER');
    }
    accepted = changed;
    return true;
  }
  return {observeMembershipPortfolio, acceptsOpeningReplacement, openingReplacementHold: () => holdReason};
}
