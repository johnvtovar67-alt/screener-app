import {buildC1StockScreenSnapshot} from './c1StockClassification';
import {latestCompletedMarketSessionDay} from './marketSession';

// Public closing observations can be displayed even when the account's
// aggregate valuation cannot be confirmed. Never construct a trading plan here.
export function c1PartialMarketReview(session, history, now) {
  if (session?.date !== latestCompletedMarketSessionDay(now) ||
      !session.universeEvidence?.exclusions?.some(row => row.reason === 'current-source-quarantined-unavailable')) return null;
  const snapshot = buildC1StockScreenSnapshot(session,now,history);
  if (!snapshot.scan?.complete || !snapshot.scan.isolatedHistorySymbols?.length) return null;
  return c1MarketReviewFromSnapshot(session,snapshot);
}

// The index and the account are read independently. Carry only observed
// market facts on the public screen, even when the private review times out.
export function c1MarketReviewFromSnapshot(session,snapshot) {
  if (!session || snapshot?.contract!=='c1-stock-screen-v1' || snapshot.scan?.complete!==true ||
      snapshot.sourceSessionDate!==session.date || snapshot.scan.sourceSessionDate!==session.date) return null;
  const closes = {};
  for (const row of session.prices) {
    if (row.adjusted === true && Number.isFinite(row.close) && row.close > 0) closes[row.symbol] = row.close;
  }
  return {contract:'c1-partial-market-review-v1', sourceSessionDate:session.date, executable:false,
    isolatedSymbols:snapshot.scan.isolatedHistorySymbols||[], evaluatedMembers:snapshot.scan.sourceRows,
    leaders:snapshot.candidates.slice(0,6).map(row => row.symbol), closes};
}
