const finite = value => typeof value === 'number' && Number.isFinite(value);
const classificationTolerance = 0.005;

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Summarize only completed, fully verified investment periods. An episode is
// already collapsed across fills and participating sleeves by the account
// reconciler, so no transaction leg or allocation duplicate enters the stats.
export function summarizeCompletedC1Investments(periods = []) {
  const completed = (Array.isArray(periods) ? periods : []).filter(period =>
    period?.completeHoldingPeriodVerified === true && finite(period.netRealizedPnl) &&
    finite(period.buyCost) && period.buyCost > 0
  );
  const returns = completed.map(period => period.netRealizedPnl / period.buyCost * 100);
  const wins = completed.filter(period => period.netRealizedPnl > classificationTolerance);
  const losses = completed.filter(period => period.netRealizedPnl < -classificationTolerance);
  const breakeven = completed.length - wins.length - losses.length;
  const winReturns = wins.map(period => period.netRealizedPnl / period.buyCost * 100);
  const lossReturns = losses.map(period => period.netRealizedPnl / period.buyCost * 100);
  const grossWins = wins.reduce((sum, period) => sum + period.netRealizedPnl, 0);
  const grossLosses = Math.abs(losses.reduce((sum, period) => sum + period.netRealizedPnl, 0));
  const completedCount = completed.length;
  return {
    completed: completedCount,
    wins: wins.length,
    losses: losses.length,
    breakeven,
    winRatePct: completedCount ? wins.length / completedCount * 100 : null,
    winnerToLoserRatio: winReturns.length && lossReturns.length
      ? mean(winReturns) / Math.abs(mean(lossReturns)) : null,
    averageReturnPct: mean(returns),
    medianReturnPct: median(returns),
    averageWinReturnPct: mean(winReturns),
    medianWinReturnPct: median(winReturns),
    averageLossReturnPct: mean(lossReturns),
    medianLossReturnPct: median(lossReturns),
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : null,
    totalNetRealizedPnl: completed.reduce((sum, period) => sum + period.netRealizedPnl, 0),
    netExpectancyPerInvestment: completedCount
      ? completed.reduce((sum, period) => sum + period.netRealizedPnl, 0) / completedCount
      : null,
  };
}
