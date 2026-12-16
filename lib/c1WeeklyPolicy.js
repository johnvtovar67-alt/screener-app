import {isUsMarketSessionDay,marketSessionDistance,previousMarketSessionDay} from './marketSession';
export const C1_R6_ENGINE='c1-r6-feasible-weekly-retain-six-v1';
export const C1_R6_RELEASE_DATE='2026-11-30';
export const C1_R6_PHASE_ANCHOR='2022-12-30';
export const C1_R6_REFERENCE_COST=Object.freeze({slippageBpsPerSide:2.25,saleFeeBps:.3,commissionPerOrder:0});
export const C1_R6_ORDINARY_EXITS=Object.freeze(['recent-momentum-deterioration','rank-deterioration','early-rank-deterioration','profit-rank-deterioration','time-stop']);
export function c1R6SourceIndex(date){
 if(!isUsMarketSessionDay(date)||date<C1_R6_PHASE_ANCHOR)throw new Error('Genuine global weekly source date required');
 return marketSessionDistance(C1_R6_PHASE_ANCHOR,date);
}
// Separately approved closes. The next-session rule binds each to its own
// opening. Neither exception shifts the five-session anchor or carries forward.
export function c1R6ExtraClose(date){
 return date==='2026-12-14'||date==='2026-12-15';
}
export function c1R6ScheduledF(date){
 return isUsMarketSessionDay(date)&&date>=C1_R6_PHASE_ANCHOR&&(c1R6ExtraClose(date)||c1R6SourceIndex(date)%5===0);
}
export function c1R6Activation(effectiveOpeningDate){
 if(!isUsMarketSessionDay(effectiveOpeningDate)||effectiveOpeningDate<C1_R6_RELEASE_DATE)throw new Error('Prospective R6 opening required');
 return {contract:C1_R6_ENGINE,effectiveOpeningDate,sourceDate:previousMarketSessionDay(effectiveOpeningDate),phaseAnchor:C1_R6_PHASE_ANCHOR,
  policyParameters:{retentionRank:6,reviewIntervalSessions:5,slots:3,targetSlot:1/3},referenceCost:C1_R6_REFERENCE_COST,
  originalAccountPolicyVersion:'c1-account-policy-v2',brokerExecutionAuthorized:false,historicalIssuanceReconstructed:false};
}
