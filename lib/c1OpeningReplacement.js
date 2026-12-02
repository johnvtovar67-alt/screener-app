// Announcement published before the effective open. A provider membership delta
// alone is never independent evidence. Unknown or compound changes stay paused.
const notices = new Map([
  ['2026-12-02', {
    added: 'SN', removed: 'AES', sectors: ['Consumer Discretionary', 'Consumer Cyclical'],
    source: 'https://press.spglobal.com/2026-11-23-SharkNinja-Set-to-Join-S-P-500-Others-to-Join-S-P-MidCap-400-and-S-P-SmallCap-600'
  }]
]);

export function createOpeningReplacementReview(context, getSeal) {
  let portfolio;
  let accepted;
  let holdReason;
  const hold = reason => { holdReason = reason; return false; };
  const intersects = (symbols, notice) => symbols.includes(notice.added) || symbols.includes(notice.removed);

  function observeMembershipPortfolio(positions) {
    portfolio = Array.isArray(positions) && positions.every(row => typeof row?.symbol === 'string' && row.symbol.trim())
      ? positions.map(row => row.symbol.trim().toUpperCase()) : null;
    // The route rereads the portfolio before returning a buy. An intervening
    // edit must not inherit permission from the earlier observation.
    if (accepted && (!portfolio || intersects(portfolio, accepted)))
      throw new Error('Index membership changed for a saved portfolio position during the opening review');
  }

  function acceptsOpeningReplacement({date, baseline, added, removed, membersBefore, symbols, essentialSymbols}) {
    const notice = notices.get(date);
    holdReason = null;
    if (!notice || added.length !== 1 || removed.length !== 1 ||
        added[0] !== notice.added || removed[0] !== notice.removed) return hold('UNCONFIRMED_CHANGE');
    // The S&P GICS and market-provider labels below apply to this dated name only.
    if (!notice.sectors.includes(membersBefore.find(row => row.symbol === notice.added)?.sector))
      return hold('REPLACEMENT_SECTOR');
    if (context.completedSourceDate !== baseline.date || date < context.activation.effectiveOpeningDate ||
        !portfolio || !Array.isArray(essentialSymbols)) return hold('ACCOUNT_EVIDENCE_MISSING');
    if (intersects(portfolio, notice)) return hold('PORTFOLIO_POSITION');
    if (intersects(symbols, notice) || intersects(essentialSymbols, notice)) return hold('REQUIRED_OPENING_INPUT');
    const source = context.book.model.sessions.findLast(row => row.date <= baseline.date && context.isScheduled(row.date))?.date;
    const seal = source && getSeal(source);
    if (!seal || seal.sourceDate !== source || seal.review?.reviewComplete !== true ||
        !Array.isArray(seal.review.targetSymbols) || intersects(seal.review.targetSymbols, notice) ||
        context.invalidatedFSources.has(source) || context.unavailableFSources.has(source)) return hold('WEEKLY_TARGET_OR_SOURCE');

    for (const sleeve of ['base', 'cooldown15', 'sector40']) {
      const positions = context.completedBooks?.[sleeve]?.positions;
      if (!positions || intersects(Object.keys(positions), notice)) return hold('SLEEVE_OWNERSHIP');
    }
    const activity = context.account.intradayActivity;
    if (activity?.date === date) {
      const rows = [...activity.fills, ...activity.plan.orders, ...(activity.entryPlanEvidence?.orders || [])];
      if (intersects(rows.map(row => row.symbol), notice)) return hold('TODAY_ACTIVITY');
    }
    for (const entry of context.account.issuedC1Entries || []) {
      if (entry.date === date && intersects(entry.capacities.map(row => row.order.symbol), notice)) return hold('ISSUED_ORDER');
    }
    accepted = notice;
    return true;
  }
  return {observeMembershipPortfolio, acceptsOpeningReplacement, openingReplacementHold: () => holdReason};
}
