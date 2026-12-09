import {C1_BROKERAGE_CASH_SOURCE,isC1BrokerageCashBalance} from './c1BrokerageCash';
import {deriveC1CompletedAccount,evaluateC1Account} from './c1AccountService';
import {verifyC1NonCashReceipts} from './c1NonCashAdoptionReview';
import {createC1WeeklyContext,runC1WeeklyContext,selectC1WeeklyAccountPolicy} from './c1WeeklyEngine';
import {c1WeeklyFinancialPreview} from './c1WeeklyDispatch';

// Private, display-only facts from the authenticated account. Only an accepted
// session may supply stop levels. The public observation supplies market prices.
export function c1PartialAccountFacts({account,book,firstSelectionSource,sourceSessionDate,now}) {
  if (account?.contract !== 'c1-private-account-v1') return {};
  const observation = account.brokerageCash;
  const cashObservation = observation?.source === C1_BROKERAGE_CASH_SOURCE &&
    isC1BrokerageCashBalance(observation.balance) && Date.parse(observation.observedAt) <= now.getTime()
    ? {balance:observation.balance, observedAt:observation.observedAt} : null;
  const facts = {cashObservation};
  try {
    const selected = selectC1WeeklyAccountPolicy({account,book,now});
    function readStops() {
      if (selected.adoption?.nonCashHoldings?.length) verifyC1NonCashReceipts(selected);
      const completed = deriveC1CompletedAccount({account:selected,book,now,beforeDate:sourceSessionDate});
      const decision = evaluateC1Account({account:completed,book,now});
      if (!decision?.sourceSessionDate || decision.sourceSessionDate > sourceSessionDate) return;
      const unsettled = new Set((completed.intradayActivity?.fills || []).map(fill => fill.symbol));
      const holdings = [];
      for (const position of decision.positions) {
        const {symbol,shares,avgCost,openedAt,stops} = position;
        if (unsettled.has(symbol) || !stops?.length ||
            !stops.every(stop => Number.isFinite(stop.price) && stop.price > 0 && Number.isSafeInteger(stop.shares) && stop.shares > 0) ||
            stops.reduce((count,stop) => count + stop.shares,0) !== shares) continue;
        holdings.push({symbol,shares,avgCost,openedAt,levels:[...new Set(stops.map(stop => stop.price))].sort((a,b) => a-b)});
      }
      facts.recordedStops = {sourceSessionDate:decision.sourceSessionDate,holdings};
    }
    if (selected?.weeklyPolicy) {
      const context = createC1WeeklyContext({account:selected,book,firstSelectionSource,now,allowFirstInitialization:false});
      runC1WeeklyContext(context,() => c1WeeklyFinancialPreview(readStops));
    } else if (selected) readStops();
  } catch {
    // An unavailable accepted account replay cannot invalidate observed cash
    // or independent market prices, and supplies no stop levels.
  }
  return facts;
}
