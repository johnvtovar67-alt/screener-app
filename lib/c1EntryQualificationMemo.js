import {createC1AcceptedMomentumIndex} from './c1RecentMomentumGate';
import {isC1PublicHistorySession} from './c1R6PublicHistory';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
// Request-local by default. Only exact registered immutable public sessions
// can share source-only ranking. Never share account or execution results.
// Full typed dependency snapshots prevent changed source/units/configuration
// from borrowing a result. No positions, persistence, cash or orders are cached.
export const C1_ENTRY_HARD_CONFIG_FIELDS=Object.freeze(["allowedBenchmarkRegimes","blockChaseEntries","blockDefensiveEntries","defensiveRegimeMinAlpha60","maxAlpha20VsSpy","maxAlpha60VsSpy","maxMomentumExtensionSigma","maxPriceVs50Pct","maxReturn120Ex20Pct","maxReturn20Pct","maxReturn5Pct","maxReturn60Ex5Pct","maxSessionsSinceEarnings","maxSessionsSinceFiling","maxVolatility60Pct","minAlpha120VsQqq","minAlpha120VsSpy","minAlpha20VsSpy","minAlpha60VsQqq","minAlpha60VsSpy","minCompositePercentile","minDistanceFromYearHighPct","minEarningsSurpriseScore","minMomentumPercentile","minPriceVs50Pct","minQualityPercentile","minRelativeVolume20","minReturn120Ex20","minReturn5Pct","minSectorCompositePercentile","minSessionsSinceEarnings","minSessionsSinceFiling","minShortTermTechnicalScore","minStabilityPercentile","minValuePercentile","minimumAverageDollarVolume","minimumCashConversionChangePctPoints","minimumCashFlowGrowthPct","minimumFilingCoverageFields","minimumMarginChangePctPoints","minimumPrice","minimumProfitabilityGrowthPct","minimumResearchFactorCoverage","minimumRevenueGrowthPct","requireAnchoredGradualFactors","requireAttentionShockFactors","requireBenchmarkResidualFactors","requireEarningsSurpriseFactors","requireEntryTimingPass","requireFilingChangeFactors","requireFilingPeriodAlignment","requireIndustryLeadershipFactors","requireLiquidityPass","requireNasdaqResidualPathFactors","requireRelativeStrength","requireShortTermReversalFactors","requireStrongEntryTiming","requireTrendAlignment","researchSignalSource"]);
export const C1_ENTRY_HARD_SIGNAL_FIELDS=Object.freeze(["action","averageVolume","avgVolume","close","currentPrice","entryTimingVerified","eventRiskVerified","fiftyDayAverage","fundamentalDataVerified","lastPrice","ma200","ma50","price","priceAvg200","priceAvg50","researchNativePrice","sma200","sma50","twoHundredDayAverage","volume"]);
export const C1_ENTRY_HARD_TIMING_FIELDS=Object.freeze(["alpha120VsQqq","alpha120VsSpy","alpha20VsSpy","alpha60VsQqq","alpha60VsSpy","available","averageDollarVolume20","benchmarkRegime","chase","liquidityPass","pass","relativeStrengthVerified","shortTermTechnicalScore","strongPass"]);
export const C1_ENTRY_HARD_FACTOR_FIELDS=Object.freeze(["accelerationRestraintPercentile","cashConversionChangePctPoints","cashFlowGrowthPct","continuousInformationPercentile","distanceFromYearHighPct","drawdownResiliencePercentile","earningsSurpriseScore","factorCoverage","filingAlignedPeriodEnds","filingCoverageFields","globalCompositePercentile","highProximityPercentile","highRecencyPercentile","intermediateLeadershipPercentile","lotteryRestraintPercentile","marginChangePctPoints","momentumPercentile","profitabilityGrowthPct","qualityPercentile","relativeVolume20","return120Ex20","return20","return5","return60Ex5","revenueGrowthPct","sectorCompositePercentile","sessionsSinceEarnings","sessionsSinceFiling","stabilityPercentile","valuePercentile","volatility60Pct"]);
const primitive=value=>value===null||typeof value!=='object'&&typeof value!=='function';
// Signals are frozen by identity, never matched across different objects.
// Audit the same descriptors without constructing throwaway [present,value]
// snapshots for every field on every signal. Only configs need typed copies.
const descriptorFor=Object.getOwnPropertyDescriptor,hasOwn=Object.hasOwn;
function dataFields(object,fields){
 if(!object||typeof object!=='object')return false;
 for(const key of fields){
  const d=descriptorFor(object,key);
  if(d?!hasOwn(d,'value')||!primitive(d.value):key in object)return false;
 }
 return true;
}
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
// One pure profile per public session, released with that exact session.
// No config object, callback, dynamic block list or private window escapes.
const publicArrays=new WeakSet(),publicRanks=new WeakMap();
const staticBlocks=Object.freeze([...C1_FROZEN_OPTIONS.base.blockedSymbols]);
function publicRank(session,config,known){
 if(!isC1PublicHistorySession(session)||config.selectionMode!=='ranked'||config.minimumQualifiedSessions!==1||
    Array.isArray(config.rankedTargetWeights)||config.researchSignalSource!=='price-only'||
    config.blockedSymbols.length!==staticBlocks.length||!staticBlocks.every((symbol,i)=>symbol===config.blockedSymbols[i]))return null;
 const observed=known.publicSources||(known.publicSources=new WeakMap());
 if(observed.has(session))return observed.get(session);
 let source=publicRanks.get(session);
 if(!source){
  // Only numeric, boolean and null policy parameters alongside price-only.
  if(!known.snapshot.every(([,v])=>v==null||typeof v==='number'||typeof v==='boolean'||v==='price-only'))return null;
  source={snapshot:known.snapshot,pools:new Map()};
  publicRanks.set(session,source);
 }else if(!same(source.snapshot,known.snapshot))return null;
 observed.set(session,source);
 return source;
}
// Keep only the numeric cross-section produced by crossSectionalRankContext.
const contextMetrics=new Set(['useQualityDefense','momentumBreadthPct','medianMomentumPercentile','observedSignals',
 'useQualityLeadership','qualityLeaderReturn5','momentumLeaderReturn5','useQualityLeadership20',
 'useConfirmedQualityDefense','qualityLeaderReturn20','momentumLeaderReturn20']);
function publicContext(session,value){
 const symbols=new Set([...(session.signals||[]),...(session.positionSignals||[])].map(row=>row.symbol.toUpperCase().trim()));
 return Reflect.ownKeys(value).every(key=>{
  const v=value[key];
  if(key==='sectorMomentumPercentileBySymbol'||key==='sectorLeadershipBySymbol')
   return Reflect.ownKeys(v).every(symbol=>symbols.has(symbol)&&typeof v[symbol]==='number');
  return contextMetrics.has(key)&&(v===null||typeof v==='boolean'||typeof v==='number');
 });
}
function publicPool(session,rows){
 const members=new Set([...(session.signals||[]),...(session.positionSignals||[])]);
 return rows.every(row=>members.has(row));
}
export function createC1EntryQualificationMemo({readOnlyContext=false}={}){
 const configs=[],registeredConfigs=new WeakMap(),registeredSignals=new WeakSet(),rankConfigs=new WeakSet(),rankArrays=new WeakSet(),counts={evaluations:0,hits:0,misses:0},rankCounts={sorts:0,evaluations:0,hits:0,misses:0},sourceRankCounts={contextHits:0,contextMisses:0,poolHits:0,poolMisses:0};
 const publicConfigs=new WeakSet();
 const empty=Object.freeze([]);rankArrays.add(empty);
 const poolIdentity=new WeakMap(),qualifiedWindows=new WeakMap(),priceIndexes=new WeakMap();
 function copiedPool(saved){
  // These internal dense arrays come from the original filter/sort. Spread
  // avoids the slow generic slice of frozen arrays and still returns a copy.
  const copy=[...saved];poolIdentity.set(copy,saved);return copy;
 }
 const nativeNames=new WeakMap();
 const nativePrototype=(object,name)=>{
  const prototype=Object.getPrototypeOf(object),d=prototype&&descriptorFor(prototype,'constructor');
  const constructor=d&&hasOwn(d,'value')&&d.value;
  if(typeof constructor!=='function'||constructor.prototype!==prototype)return false;
  if(!nativeNames.has(constructor))nativeNames.set(constructor,Function.prototype.toString.call(constructor));
  return nativeNames.get(constructor)==='function '+name+'() { [native code] }';
 };
 const plain=object=>object&&typeof object==='object'&&(Object.getPrototypeOf(object)===null||nativePrototype(object,'Object'));
 const ownData=(object,key)=>{const d=Object.getOwnPropertyDescriptor(object,key);return d?Object.hasOwn(d,'value'):object[key]===undefined;};
 const safeArray=array=>{
  if(!Array.isArray(array)||!nativePrototype(array,'Array')||Reflect.ownKeys(array).length!==array.length+1)return false;
  for(let i=0;i<array.length;i++){const d=descriptorFor(array,i);if(!d||!hasOwn(d,'value'))return false;}
  return true;
 };
 const sourceRank=(session,config,share=false)=>{
  const blocked=config&&Object.getOwnPropertyDescriptor(config,'blockedSymbols');
  if(!rankConfigs.has(config)||!blocked||!Object.hasOwn(blocked,'value')||!Array.isArray(blocked.value)||!Object.isFrozen(blocked.value)||!plain(session)||!['signals','positionSignals'].every(key=>ownData(session,key)))return null;
  const position=session.positionSignals||empty,signals=session.signals||empty;
  if(!rankArrays.has(position)||!rankArrays.has(signals))return null;
  const known=registeredConfigs.get(config);
  if(share&&publicConfigs.has(config)){
   const source=publicRank(session,config,known);
   if(source)return source;
  }
  const byPosition=known.rankSources||(known.rankSources=new WeakMap());
  let bySignals=byPosition.get(position);if(!bySignals){bySignals=new WeakMap();byPosition.set(position,bySignals);}
  let value=bySignals.get(signals);if(!value){value={pools:new Map()};bySignals.set(signals,value);}return value;
 };
 // The native weekly loop spreads this object before adding its clock and
 // persistence. Its two sector maps are read-only. Other consumers still
 // receive fresh mutable copies, including all direct parity tests.
 const copyContext=value=>readOnlyContext?value:({...value,sectorMomentumPercentileBySymbol:{...value.sectorMomentumPercentileBySymbol},sectorLeadershipBySymbol:{...value.sectorLeadershipBySymbol}});
 return {counts,rankCounts,sourceRankCounts,
  // Called only by the actual normalized simulation boundary, after seed/input
  // validation. The engine only changes slippageBps; hard fields stay read-only.
  register(config,sessions){
   if(!registeredConfigs.has(config)){
    const values=snapshot(config,C1_ENTRY_HARD_CONFIG_FIELDS,true);if(!values)return;
    let known=configs.find(row=>same(values,row.snapshot));if(!known){if(configs.length>=32)return;known={snapshot:values,signals:new WeakMap()};configs.push(known);}
    for(const key of C1_ENTRY_HARD_CONFIG_FIELDS){if(Array.isArray(config[key]))Object.freeze(config[key]);if(Object.hasOwn(config,key))Object.defineProperty(config,key,{writable:false,configurable:false});}
    // The current normalized engine uses one pure MOM branch. No other rank
    // mode or accessor configuration receives this separate sort optimization.
    const mode=Object.getOwnPropertyDescriptor(config,'researchRankMode');
    if(mode&&Object.hasOwn(mode,'value')&&mode.value==='momentum-only'){
     Object.defineProperty(config,'researchRankMode',{writable:false,configurable:false});rankConfigs.add(config);
     const blocked=Object.getOwnPropertyDescriptor(config,'blockedSymbols');
     if(blocked&&Object.hasOwn(blocked,'value')&&safeArray(blocked.value)&&blocked.value.every(value=>typeof value==='string')){
      if(blocked.configurable||blocked.writable)Object.defineProperty(config,'blockedSymbols',{value:Object.freeze(blocked.value.slice()),writable:false,configurable:false});
      if(['selectionMode','minimumQualifiedSessions','rankedTargetWeights'].every(key=>ownData(config,key)))publicConfigs.add(config);
     }
    }
    Object.preventExtensions(config);registeredConfigs.set(config,known);
   }
   // A previously audited dense array and all of its signal dependencies
   // are immutable. A replaced array must still register all unfamiliar rows.
   for(const session of sessions)for(const array of [session.signals,session.positionSignals]){
    if(!array||rankArrays.has(array))continue;
    if(publicArrays.has(array)&&isC1PublicHistorySession(session)){
     for(const signal of array)registeredSignals.add(signal);
     rankArrays.add(array);
     continue;
    }
    for(const signal of array){
     if(!signal||typeof signal!=='object'||registeredSignals.has(signal))continue;
     if(!ownData(signal,'entryTiming')||!ownData(signal,'researchFactors'))continue;
     const timing=signal.entryTiming||{},factors=signal.researchFactors||{};
     if(!dataFields(signal,C1_ENTRY_HARD_SIGNAL_FIELDS)||!dataFields(timing,C1_ENTRY_HARD_TIMING_FIELDS)||!dataFields(factors,C1_ENTRY_HARD_FACTOR_FIELDS))continue;
     // Freeze the source carrier/dependency objects, never riskPlan internals,
     // account state, holdings, counters, cash, plans or mutable replay results.
     if(signal.entryTiming&&typeof signal.entryTiming==='object')Object.freeze(signal.entryTiming);
     if(signal.researchFactors&&typeof signal.researchFactors==='object')Object.freeze(signal.researchFactors);
     Object.freeze(signal);registeredSignals.add(signal);
    }
   }
   for(const session of sessions)for(const array of [session.positionSignals,session.signals]){
    if(rankArrays.has(array)||!safeArray(array))continue;
    const safe=array.every(signal=>registeredSignals.has(signal)&&plain(signal)&&plain(signal.entryTiming||{})&&plain(signal.researchFactors||{})&&
     ['symbol','sector','primaryTheme','factor'].every(key=>ownData(signal,key)&&primitive(signal[key]))&&typeof signal.symbol==='string'&&signal.symbol.length>0);
    if(safe){
     Object.freeze(array);rankArrays.add(array);
     if(isC1PublicHistorySession(session))publicArrays.add(array);
    }
   }
  },
  // The registered expanded pool already deduplicates by normalized symbol.
  // Its order, last-source precedence and the literal hard predicate are fixed.
  sourceEntries(session,config,build,symbol){
   if(config?.researchSignalSource!=='price-only'||config.selectionMode!=='ranked'||
      config.minimumQualifiedSessions!==1||Array.isArray(config.rankedTargetWeights))return null;
   const source=sourceRank(session,config);if(!source)return null;
   if(!source.entries){
    const entries=build(),bySymbol=new Map(entries.map(row=>[symbol(row),row]));
    if(bySymbol.size!==entries.length||bySymbol.has(''))return null;
    source.entries=Object.freeze(entries.slice());
    source.signal=s=>bySymbol.get(s);
   }
   return {entries:[...source.entries],get:source.signal};
  },
  // Price rows remain the original objects. Only a frozen dense array with
  // frozen own string symbols has a stable lookup. Keep the last duplicate,
  // matching priceMap; the separate uniqueness and evidence checks still run.
  sourcePrices(session,build){
   if(!plain(session)||!ownData(session,'prices'))return build();
   const rows=session.prices;
   if(!Array.isArray(rows)||!Object.isFrozen(rows))return build();
   if(!priceIndexes.has(rows)){
    const safe=safeArray(rows)&&rows.every(row=>plain(row)&&Object.isFrozen(row)&&
     ownData(row,'symbol')&&typeof row.symbol==='string'&&row.symbol.length>0);
    if(!safe)priceIndexes.set(rows,null);
    else {const index=build();priceIndexes.set(rows,key=>index.get(key));}
   }
   const lookup=priceIndexes.get(rows);
   return lookup?{get:lookup}:build();
  },
  // Cache only the result of the pure six-close evidence filter. The same
  // sorted pool and the exact six audited session identities are required.
  // A different/revised history, sparse window or accessor uses its own gate.
  sourceQualified(pool,history,index,date,build,check){
   const original=poolIdentity.get(pool);
   if(!original||typeof check!=='function'||!Object.isFrozen(history)||!Number.isSafeInteger(index)||index<5||
      history[index]?.date!==date||original.length!==pool.length||
      !original.every((row,i)=>pool[i]===row))return build();
   // Supplemental holding inputs are distinct market windows. Validate each
   // one separately and never substitute a public row for a private one.
   const windows=qualifiedWindows.get(original)||[];
   for(const slot of windows){
    if(slot.check===check&&slot.date===date&&slot.last===history[index]&&slot.verify(history,index))return [...slot.rows];
   }
   if(windows.length>=8)return build();
   const slice=history.slice(index-5,index+1);
   if(slice.length!==6||!Array.from(slice).every(row=>row&&typeof row==='object'))return build();
   const verify=check(history,index)?check:createC1AcceptedMomentumIndex(slice);
   if(!verify(history,index))return build();
   const value=build();
   windows.push({check,verify,date,last:history[index],rows:Object.freeze(value.slice())});
   qualifiedWindows.set(original,windows);
   return value;
  },
  sourceRankContext(session,config,build){
   const source=sourceRank(session,config,true);if(!source)return build();
   if(Object.hasOwn(source,'context')){sourceRankCounts.contextHits++;return copyContext(source.context);}
   sourceRankCounts.contextMisses++;const value=build();
   const saved=Object.freeze({...value,sectorMomentumPercentileBySymbol:Object.freeze({...value.sectorMomentumPercentileBySymbol}),sectorLeadershipBySymbol:Object.freeze({...value.sectorLeadershipBySymbol})});
   if(!source.snapshot||publicContext(session,saved))source.context=saved;
   return copyContext(saved);
  },
  sourceRankedPool(session,config,blocked,build){
   const source=sourceRank(session,config,true);if(!source)return build();
   const expected=[...new Set(config.blockedSymbols.map(value=>value.toUpperCase().trim()))];
   if(JSON.stringify([...blocked])!==JSON.stringify(expected))return build();
   const key=JSON.stringify(expected);if(source.pools.has(key)){sourceRankCounts.poolHits++;return copiedPool(source.pools.get(key));}
   sourceRankCounts.poolMisses++;const value=build();
   if(source.pools.size<4){
    const saved=Object.freeze([...value]);
    if(!source.snapshot||publicPool(session,saved)){
     source.pools.set(key,saved);poolIdentity.set(value,saved);
    }
   }
   return value;
  },
  rankComparator(config,context,rank,symbol){
   const literal=(a,b)=>rank(b,config,context)-rank(a,config,context)||symbol(a).localeCompare(symbol(b));
   if(!rankConfigs.has(config))return literal;
   rankCounts.sorts++;const scores=new WeakMap();
   const score=signal=>{
    rankCounts.evaluations++;
    if(scores.has(signal)){rankCounts.hits++;return scores.get(signal);}
    if(!signal||typeof signal!=='object'||!registeredSignals.has(signal))return rank(signal,config,context);
    const factor=Object.getOwnPropertyDescriptor(signal,'researchFactors'),momentum=factor&&Object.hasOwn(factor,'value')&&factor.value&&Object.getOwnPropertyDescriptor(factor.value,'momentumPercentile');
    if(!momentum||!Object.hasOwn(momentum,'value')||!primitive(momentum.value))return rank(signal,config,context);
    rankCounts.misses++;const value=rank(signal,config,context);scores.set(signal,value);return value;
   };
   return (a,b)=>score(b)-score(a)||symbol(a).localeCompare(symbol(b));
  },
  evaluate(signal,config,predicate){
   counts.evaluations++;const known=config&&typeof config==='object'?registeredConfigs.get(config):null;
   if(!known||!signal||typeof signal!=='object'||!registeredSignals.has(signal))return predicate(signal,config);
   if(known.signals.has(signal)){counts.hits++;return known.signals.get(signal);}
   counts.misses++;const result=predicate(signal,config);known.signals.set(signal,result);return result;
  }
 };
}
