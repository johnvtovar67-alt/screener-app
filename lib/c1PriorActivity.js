import {latestCompletedMarketSessionDay} from './marketSession';
import {C1_R6_ENGINE} from './c1WeeklyPolicy';

// A saved account can offer a prior-session recorder while returning today's
// complete off-cycle review. The recorder remains available in Account settings.
export function c1PriorActivityRequired(view,now=new Date()) {
  // Deferring the form changes only when it is built. Keep every existing
  // weekly activity warning and readiness check until the session is saved.
  if (!view?.pendingSession && !view?.deferredTradeDates?.length) return false;
  const decision = view.decision;
  const policy = decision?.weeklyPolicy;
  const membership = policy?.lastCompletedMembership;
  const current = decision?.current === true && decision.sourceSessionDate === latestCompletedMarketSessionDay(now);
  const betweenReviews = policy?.contract === C1_R6_ENGINE && policy.status === 'OFF_CYCLE' &&
    policy.sourceDate === decision.sourceSessionDate && membership?.sourceDate < policy.sourceDate &&
    /^[a-f0-9]{64}$/.test(membership.FSealSHA256 || '');
  return !(current && betweenReviews);
}
