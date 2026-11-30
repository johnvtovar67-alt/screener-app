// Request-local reuse of the literal native hard-entry predicate only.
// Full typed dependency snapshots prevent changed source/units/configuration
// from borrowing a result. No positions, persistence, cash or orders are cached.
export const C1_ENTRY_HARD_CONFIG_FIELDS=Object.freeze(["allowedBenchmarkRegimes","blockChaseEntries","blockDefensiveEntries","defensiveRegimeMinAlpha60","maxAlpha20VsSpy","maxAlpha60VsSpy","maxMomentumExtensionSigma","maxPriceVs50Pct","maxReturn120Ex20Pct","maxReturn20Pct","maxReturn5Pct","maxReturn60Ex5Pct","maxSessionsSinceEarnings","maxSessionsSinceFiling","maxVolatility60Pct","minAlpha120VsQqq","minAlpha120VsSpy","minAlpha20VsSpy","minAlpha60VsQqq","minAlpha60VsSpy","minCompositePercentile","minDistanceFromYearHighPct","minEarningsSurpriseScore","minMomentumPercentile","minPriceVs50Pct","minQualityPercentile","minRelativeVolume20","minReturn120Ex20","minReturn5Pct","minSectorCompositePercentile","minSessionsSinceEarnings","minSessionsSinceFiling","minShortTermTechnicalScore","minStabilityPercentile","minValuePercentile","minimumAverageDollarVolume","minimumCashConversionChangePctPoints","minimumCashFlowGrowthPct","minimumFilingCoverageFields","minimumMarginChangePctPoints","minimumPrice","minimumProfitabilityGrowthPct","minimumResearchFactorCoverage","minimumRevenueGrowthPct","requireAnchoredGradualFactors","requireAttentionShockFactors","requireBenchmarkResidualFactors","requireEarningsSurpriseFactors","requireEntryTimingPass","requireFilingChangeFactors","requireFilingPeriodAlignment","requireIndustryLeadershipFactors","requireLiquidityPass","requireNasdaqResidualPathFactors","requireRelativeStrength","requireShortTermReversalFactors","requireStrongEntryTiming","requireTrendAlignment","researchSignalSource"]);
export const C1_ENTRY_HARD_SIGNAL_FIELDS=Object.freeze(["action","averageVolume","avgVolume","close","currentPrice","entryTimingVerified","eventRiskVerified","fiftyDayAverage","fundamentalDataVerified","lastPrice","ma200","ma50","price","priceAvg200","priceAvg50","researchNativePrice","sma200","sma50","twoHundredDayAverage","volume"]);
export const C1_ENTRY_HARD_TIMING_FIELDS=Object.freeze(["alpha120VsQqq","alpha120VsSpy","alpha20VsSpy","alpha60VsQqq","alpha60VsSpy","available","averageDollarVolume20","benchmarkRegime","chase","liquidityPass","pass","relativeStrengthVerified","shortTermTechnicalScore","strongPass"]);
export const C1_ENTRY_HARD_FACTOR_FIELDS=Object.freeze(["accelerationRestraintPercentile","cashConversionChangePctPoints","cashFlowGrowthPct","continuousInformationPercentile","distanceFromYearHighPct","drawdownResiliencePercentile","earningsSurpriseScore","factorCoverage","filingAlignedPeriodEnds","filingCoverageFields","globalCompositePercentile","highProximityPercentile","highRecencyPercentile","intermediateLeadershipPercentile","lotteryRestraintPercentile","marginChangePctPoints","momentumPercentile","profitabilityGrowthPct","qualityPercentile","relativeVolume20","return120Ex20","return20","return5","return60Ex5","revenueGrowthPct","sectorCompositePercentile","sessionsSinceEarnings","sessionsSinceFiling","stabilityPercentile","valuePercentile","volatility60Pct"]);
const primitive=value=>value===null||!['object','function'].includes(typeof value);
function snapshot(object,fields,regimes=false){
 if(!object||typeof object!=='object')return null;
 const result=[];
 for(const key of fields){const descriptor=Object.getOwnPropertyDescriptor(object,key),value=object[key];
  if(descriptor&&!Object.hasOwn(descriptor,'value'))return null;
  if(!descriptor&&value!==undefined)return null;
  if(regimes&&key==='allowedBenchmarkRegimes'&&Array.isArray(value)&&Array.from({length:value.length},(_,i)=>Object.getOwnPropertyDescriptor(value,String(i))).every(d=>!d||Object.hasOwn(d,'value')&&primitive(d.value))&&value.every(primitive))result.push([Boolean(descriptor),value.slice()]);
  else if(primitive(value))result.push([Boolean(descriptor),value]);else return null;
 }return result;
}
function same(left,right){
 return left.length===right.length&&left.every((row,i)=>row[0]===right[i][0]&&(Array.isArray(row[1])?
  Array.isArray(right[i][1])&&row[1].length===right[i][1].length&&Array.from({length:row[1].length},(_,j)=>j).every(j=>Object.hasOwn(row[1],j)===Object.hasOwn(right[i][1],j)&&Object.is(row[1][j],right[i][1][j])):Object.is(row[1],right[i][1])));
}
export function createC1EntryQualificationMemo(){
 const configs=[],registeredConfigs=new WeakMap(),registeredSignals=new WeakSet(),counts={evaluations:0,hits:0,misses:0};
 return {counts,
  // Called only by the actual normalized simulation boundary, after seed/input
  // validation. The engine only changes slippageBps; hard fields stay read-only.
  register(config,sessions){
   if(!registeredConfigs.has(config)){
    const values=snapshot(config,C1_ENTRY_HARD_CONFIG_FIELDS,true);if(!values)return;
    let known=configs.find(row=>same(values,row.snapshot));if(!known){if(configs.length>=32)return;known={snapshot:values,signals:new WeakMap()};configs.push(known);}
    for(const key of C1_ENTRY_HARD_CONFIG_FIELDS){if(Array.isArray(config[key]))Object.freeze(config[key]);if(Object.hasOwn(config,key))Object.defineProperty(config,key,{writable:false,configurable:false});}
    Object.preventExtensions(config);registeredConfigs.set(config,known);
   }
   for(const session of sessions)for(const signal of [...(session.signals||[]),...(session.positionSignals||[])]){
    if(!signal||typeof signal!=='object'||registeredSignals.has(signal))continue;
    if(['entryTiming','researchFactors'].some(key=>{const d=Object.getOwnPropertyDescriptor(signal,key);return d?!Object.hasOwn(d,'value'):signal[key]!==undefined;}))continue;
    const timing=signal.entryTiming||{},factors=signal.researchFactors||{};
    if(!snapshot(signal,C1_ENTRY_HARD_SIGNAL_FIELDS)||!snapshot(timing,C1_ENTRY_HARD_TIMING_FIELDS)||!snapshot(factors,C1_ENTRY_HARD_FACTOR_FIELDS))continue;
    // Freeze the source carrier/dependency objects, never riskPlan internals,
    // account state, holdings, counters, cash, plans or mutable replay results.
    if(signal.entryTiming&&typeof signal.entryTiming==='object')Object.freeze(signal.entryTiming);
    if(signal.researchFactors&&typeof signal.researchFactors==='object')Object.freeze(signal.researchFactors);
    Object.freeze(signal);registeredSignals.add(signal);
   }
  },
  evaluate(signal,config,predicate){
   counts.evaluations++;const known=config&&typeof config==='object'?registeredConfigs.get(config):null;
   if(!known||!signal||typeof signal!=='object'||!registeredSignals.has(signal))return predicate(signal,config);
   if(known.signals.has(signal)){counts.hits++;return known.signals.get(signal);}
   counts.misses++;const result=predicate(signal,config);known.signals.set(signal,result);return result;
  }
 };
}
