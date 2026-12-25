// Accepted nine-source policy with explicit live import, scope and activation
// transports. The old application modules/financial bodies are retained.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),dir=path.join(__dirname,'fixtures/c1-r6-native-accepted'),proof=require('./fixtures/c1-r6-native-source-v1.json');
const names={c1RecentMomentumChallengerSimulator:'c1R6NativeSimulator',c1ActualFillReplay:'c1R6ActualFillReplay',c1AccountLedger:'c1R6AccountLedger',c1PaperEvents:'c1R6PaperEvents',c1AccountProjection:'c1R6AccountProjection',c1AccountPurchaseEligibility:'c1R6AccountPurchaseEligibility',c1AdditionalSwingCapacity:'c1R6AdditionalSwingCapacity',c1StockClassification:'c1R6StockClassification',c1StockMomentumExit:'c1R6StockMomentumExit'};
const sha=text=>crypto.createHash('sha256').update(text).digest('hex'),outputs={},transports={};
for(const [file,ref] of Object.entries(proof.files)){
 let text=fs.readFileSync(path.join(dir,path.basename(file)),'utf8');assert.equal(sha(text),ref.acceptedWeeklySHA256);
 const ops=[];const once=(a,b)=>{assert.equal(text.split(a).length,2,file+': '+a);text=text.replace(a,b);ops.push({from:a,to:b});};
 if(file.endsWith('/c1RecentMomentumChallengerSimulator.js')){
  once('optionalNumber(price, -Infinity) >= config.minimumPrice','optionalNumber(Object.hasOwn(signal,"researchNativePrice")?signal.researchNativePrice:price,-Infinity)>=config.minimumPrice');
  once('      const entryCandidates = []; // Original initial-completion queue is replaced only in this candidate.', '      const entryCandidates = c1WeeklySourceApplies(session.date)?[]:rankedSelection && !rankRebalance ? [] : candidates;');
  once("        if(!fullWeeklyFresh||__fullWeeklyAppliedBuyIds.has(fullWeeklyFresh.FIntent.fingerprint)&&!actualReplay?.independentPurchaseFunding(session.date)){", "        if(c1WeeklyPolicyApplies(session.date)&&(!fullWeeklyFresh||__fullWeeklyAppliedBuyIds.has(fullWeeklyFresh.FIntent.fingerprint)&&!actualReplay?.independentPurchaseFunding(session.date))){");
  once("        if(!entrySignalQualifies(order.signal,config)){noteEntrySkip('full-weekly-original-source-hard-gate');continue;}", "        if(fullWeeklyFresh&&!entrySignalQualifies(order.signal,config)){noteEntrySkip('full-weekly-original-source-hard-gate');continue;}");
  once('const fullWeeklyRetained=Boolean(positions.has(order.symbol));','const fullWeeklyRetained=Boolean(fullWeeklyFresh&&positions.has(order.symbol));');
  once("        if (!openingEvidenceValid) {noteEntrySkip('full-weekly-opening-evidence-unavailable');continue;}","        if ((!c1WeeklyPolicyApplies(session.date)&&(!origin?.available||!origin.entryAllowed))||!openingEvidenceValid) {noteEntrySkip(c1WeeklyPolicyApplies(session.date)?'full-weekly-opening-evidence-unavailable':'recent-momentum-entry-blocked-at-open');continue;}");
  once('const shares = recordedBuy ? recordedBuy.shares : Math.min(plannedShares,fullWeeklyFresh.remainingModelUnits);','const shares = recordedBuy ? recordedBuy.shares : fullWeeklyFresh?Math.min(plannedShares,fullWeeklyFresh.remainingModelUnits):plannedShares;');
  once('const quantity = Math.min(position.shares, Math.max(0, shares));','const nativeScale=accountSeed?.actualDollarsPerModelDollar||1; const quantity = c1WeeklyPolicyApplies(date)?Math.min(position.shares,Math.floor(Math.max(0,shares)*nativeScale+1e-8)/nativeScale):Math.min(position.shares,Math.max(0,shares));');
  once('    position.shares -= quantity;','    position.shares -= quantity; if(c1WeeklyPolicyApplies(date)&&Math.abs(position.shares*nativeScale)<1e-7)position.shares=0;');
  once('    const session = sessions[sessionIndex];','    const session = sessions[sessionIndex];\n    config.slippageBps=c1WeeklyPolicyApplies(session.date)?2.25:__c1R6OriginalSlippage;');
  once('  const config = {','  const config = {');
  once('  const accountSeed = validateC1AccountSeed(openingAccount, config, sessions);','  const accountSeed = validateC1AccountSeed(openingAccount, config, sessions);\n  if(currentC1WeeklyContext()){const context=currentC1WeeklyContext(),memo=context.entryQualificationMemo||(context.entryQualificationMemo=createC1EntryQualificationMemo());memo.register(config,sessions);}');
  for(const indent of ['              ','            '])once(indent+'(a, b) =>\n'+indent+'  researchRank(b, config, rankContext) -\n'+indent+'    researchRank(a, config, rankContext) ||\n'+indent+'  symbolOf(a).localeCompare(symbolOf(b)),',indent+'__c1R6RankComparator(config, rankContext),');
  once('adaptiveRankContext || crossSectionalRankContext(entrySignals)','adaptiveRankContext || __c1R6RankContext(session,config,()=>crossSectionalRankContext(entrySignals))');
  once('const rankedPool = rankRebalance\n        ? entrySignals','const rankedPool = rankRebalance\n        ? __c1R6RankedPool(session,config,blocked,()=>entrySignals');
  once('              __c1R6RankComparator(config, rankContext),\n            )\n        : [];','              __c1R6RankComparator(config, rankContext),\n            ))\n        : [];');
  once("  const qualifiedReview=createC1QualifiedMomentumReview(recentHistory);","  const qualifiedReview=createC1QualifiedMomentumReview(recentHistory);\n  const sourceMemo=liveRecentMomentum&&currentC1WeeklyContext()?.entryQualificationMemo;\n  const reviewDates=sourceMemo&&new Map(recentHistory.map((row,i)=>[row.date,i]));");
  once("    const prices = priceMap(session);","    const prices = sourceMemo?sourceMemo.sourcePrices(session,()=>priceMap(session)):priceMap(session);");
  once("    const entrySignals = entrySignalPool(session, config);\n    if (expandedResearchSource(config))\n      updateResearchPersistence(researchPersistence, entrySignals, config);","    const daySource=sourceMemo&&sourceMemo.sourceEntries(session,config,()=>entrySignalPool(session,config),symbolOf);\n    const entrySignals = daySource?daySource.entries:entrySignalPool(session, config);\n    // With a one-session minimum and a deduplicated expanded pool,\n    // today's literal hard pass is equivalent to a positive current streak.\n    if (expandedResearchSource(config)) {\n      if(!daySource)updateResearchPersistence(researchPersistence, entrySignals, config);\n    }");
  once("      const signalMap = new Map(","      const signalMap = daySource&&!session.accountHoldingSignals?daySource:new Map(");
  once("      const qualifiedPool=qualifiedSelection?c1MomentumQualifiedPool(rankedPool,signal=>qualifiedReview(session.date,symbolOf(signal)),session.date):rankedPool;","      const qualify=()=>c1MomentumQualifiedPool(rankedPool,signal=>qualifiedReview(session.date,symbolOf(signal)),session.date);\n      const qualifiedPool=!qualifiedSelection?rankedPool:daySource?\n        sourceMemo.sourceQualified(rankedPool,recentHistory,reviewDates.get(session.date),session.date,qualify,currentC1WeeklyContext()?.completedMomentumIndex):qualify();");
  once("      const rankedEligibleSignals = rankedSelection\n        ? rankRebalance\n          ? rankedPool.filter(eligibleForRankedEntry)","      // rankedPool is already hard-qualified, in original full rank order.\n      // Always apply account, allocation and cooldown restrictions afresh.\n      const availableToday=signal=>{\n        const symbol=symbolOf(signal);\n        return !allocationBlocked.has(symbol)&&!blockedAccountStock(session,symbol)&&\n          sessionIndex>number(cooldownThrough.get(symbol),-1);\n      };\n      const rankedEligibleSignals = rankedSelection\n        ? rankRebalance\n          ? rankedPool.filter(daySource?availableToday:eligibleForRankedEntry)");
  once("      const rankedTargetIndexBySymbol = new Map(","      const rankedTargetIndexBySymbol = daySource?null:new Map(");
  const configEnd=text.indexOf('\n  };',text.indexOf('  const config = {'));assert(configEnd>0);text=text.slice(0,configEnd+5)+'\n  const __c1R6OriginalSlippage=c1R6OriginalOptions[openingAccount.sleeve]?.slippageBps??config.slippageBps;'+text.slice(configEnd+5);
  text="import {C1_FROZEN_OPTIONS as c1R6OriginalOptions} from './c1FrozenOptions';\n"+text;
  const marker='// Isolated candidate-only source appendix.';const at=text.indexOf(marker);assert(at>0);
  let helper=text.slice(at),native=text.slice(0,at);const importLine="import {createHash as fullWeeklyCreateHash} from 'node:crypto';";assert(helper.includes(importLine));helper=helper.replace(importLine,'');
  const hOnce=(a,b)=>{assert.equal(helper.split(a).length,2,'Exact live helper seam: '+a);helper=helper.replace(a,b);ops.push({from:a,to:b,scope:'live-hook-transport'});};
  hOnce('function __fwReview(date,positions){','function __fwReview(date,positions){\n if(!c1WeeklySourceApplies(date))return {scheduled:false,sourceDate:date,reviewComplete:false,status:"PRE_ACTIVATION",targetSymbols:[],targetRows:[]};');
  hOnce('if(__fwClose?.date!==date&&__fwFSeals.has(date))return __fwCopy(__fwFSeals.get(date).review);','if(context.unavailableFSources.has(date))return context.pendingReview(date,__fwFSeals.get(date)?.heldSymbols||[...positions.keys()].sort());\n if(__fwClose?.date!==date&&__fwFSeals.has(date))return __fwCopy(__fwFSeals.get(date).review);');
  hOnce('export function researchFullWeeklyClose({session,positions,pending,cash,config,accountSeed,recentHoldingReviews}={}){','export function researchFullWeeklyClose({session,positions,pending,cash,config,accountSeed,recentHoldingReviews}={}){\n if(!c1WeeklySourceApplies(session.date))return null;');
  hOnce('calendar.length>980||','');
  hOnce("calendar.some((d,i)=>!tr.has(d)||!native.has(d)||i&&d<=calendar[i-1])","calendar.some((d,i)=>d<=context.completedSourceDate&&!tr.has(d)||i&&d<=calendar[i-1])");
  hOnce('Number.isSafeInteger(i)&&i%5===0&&i+1<__fwBinding.calendar.length','Number.isSafeInteger(i)&&context.isScheduled(date)&&i+1<__fwBinding.calendar.length');
  hOnce('scheduled=i%5===0&&i+1<__fwBinding.calendar.length','scheduled=context.isScheduled(date)&&i+1<__fwBinding.calendar.length');
  hOnce("const seal=i%5===0?__fwFSeals.get(sourceDate):null;if(i%5===0&&!seal)throw Error('Actual completed F seal missing');",'const seal=context.isScheduled(sourceDate)?__fwFSeals.get(sourceDate):null;');
  hOnce('__fwFSeals.has(date)||__fwFSeals.size>=196','__fwFSeals.has(date)');
  hOnce("if(__fwDReferences.size>=588)throw Error('Bounded196x3 D reference budget exceeded');",'');
  hOnce("if(!feature)throw Error('Accepted pre-mask scheduled-F feature facts missing');","if(!feature)return context.pendingReview(date,held);");
  hOnce('return {...review,scheduled:true,sourceIndex:i,openingDate:','return {...review,scheduled:true,sourceIndex:context.sourceIndex(date),openingDate:');
  hOnce("sourceDate:date,sourceIndex:i,openingDate:","sourceDate:date,sourceIndex:context.sourceIndex(date),openingDate:");
  hOnce('maxFSeals:196,maxDReferences:588,','scope:"Authenticated request, bounded by accepted source records",');
  hOnce('originalFSourceHashesSHA256:__fwBinding.sourceHashesSHA256','originalFSourceHashesSHA256:context.sourceHashesAt(date)');
  hOnce('const date=session.date,sourceDate=previousMarketSessionDay(date),seal=__fwFSeals.get(sourceDate),id=accountSeed.sleeve;','const date=session.date,sourceDate=previousMarketSessionDay(date),seal=__fwFSeals.get(sourceDate),id=accountSeed.sleeve;\n if(!context.discretionAllowed(date)||date>=context.activation.effectiveOpeningDate&&!__fwDReferences.has(date+":"+id)&&!context.openingReady(date))return {active:false,reference:null,sellOrders:[]};');
  hOnce('allowed=new Set(seal?.review.reviewComplete?seal.review.targetSymbols:[])','allowed=new Set(context.discretionAllowed(openingDate)&&seal?.review.reviewComplete?seal.review.targetSymbols:[])');
  hOnce('const intent=order.fullWeeklyIntent,seal=__fwFSeals.get(previousMarketSessionDay(date)),reference=__fwDReferences.get(date+\':\'+intent?.sleeve);','if(!context.discretionAllowed(date))return null;\n const intent=order.fullWeeklyIntent,seal=__fwFSeals.get(previousMarketSessionDay(date)),reference=__fwDReferences.get(date+\':\'+intent?.sleeve);');
  hOnce('const rows=__fwIds.map(id=>__fwDReferences.get(openingDate+\':\'+id));','if(!context.openingReady(openingDate)&&!__fwDSeals.has(openingDate))return {FSeal:__fwCopy(seal),DSeal:null,readiness:"PENDING_VERIFIED_OPENING"};\n const rows=__fwIds.map(id=>__fwDReferences.get(openingDate+\':\'+id));');
  assert(!helper.includes('i%5')&&!helper.includes('calendar.length>980')&&!helper.includes('__fwFSeals.size>=196')&&!helper.includes('__fwDReferences.size>=588'),'Live clock/record transport incomplete');
  const publicNames=[...helper.matchAll(/export function (\w+)\(/g)].map(m=>m[1]);
  const privateNames=['__fwAcceptConfirmedSaleConsumption','__fwCapRemainingConfirmedSale'];
  helper=helper.replace(/export function /g,'function ');
  helper+='\nfunction hydrateC1WeeklySeals(state){context.verifyStoredState(state);for(const f of state.FSeals||[])__fwFSeals.set(f.sourceDate,__fwCopy(f));for(const d of state.DSeals||[]){__fwDSeals.set(d.openingDate,__fwCopy(d));for(const ref of d.sleeves)__fwDReferences.set(d.openingDate+":"+ref.sleeve,__fwCopy(ref));}}\n';
  helper+='\nfunction bindC1WeeklyVerifiedOpening(frame){context.verifyOpeningFrame(frame);const old=__fwBinding.native.get(frame.date);if(old&&__fwDSeals.has(frame.date)){if(context.openingPriceIdentity(old)!==context.openingPriceIdentity(frame))throw Error("A frozen D opening cannot change");return;}__fwBinding.native.set(frame.date,frame);}\n';
  const all=[...publicNames,...privateNames,'hydrateC1WeeklySeals','bindC1WeeklyVerifiedOpening'];
  native+="\nimport {createC1EntryQualificationMemo} from './c1EntryQualificationMemo';\nconst __c1R6LiteralEntrySignalQualifies=entrySignalQualifies;\nentrySignalQualifies=function(signal,config){const context=currentC1WeeklyContext();if(!context)return __c1R6LiteralEntrySignalQualifies(signal,config);const memo=context.entryQualificationMemo||(context.entryQualificationMemo=createC1EntryQualificationMemo());return memo.evaluate(signal,config,__c1R6LiteralEntrySignalQualifies);};\n";
  native+='\nfunction __c1R6RankComparator(config,context){const request=currentC1WeeklyContext(),memo=request?.entryQualificationMemo;return memo?memo.rankComparator(config,context,researchRank,symbolOf):(a,b)=>researchRank(b,config,context)-researchRank(a,config,context)||symbolOf(a).localeCompare(symbolOf(b));}\n';
  native+='\nfunction __c1R6RankContext(session,config,build){const memo=currentC1WeeklyContext()?.entryQualificationMemo;return memo?memo.sourceRankContext(session,config,build):build();}\nfunction __c1R6RankedPool(session,config,blocked,build){const memo=currentC1WeeklyContext()?.entryQualificationMemo;return memo?memo.sourceRankedPool(session,config,blocked,build):build();}\n';
  text=native+'\n'+importLine+'\nfunction createC1R6NativeHooks(context){\n'+helper+'\nreturn {'+all.join(',')+'};\n}\n'+
   'function __c1R6Hooks(){const context=currentC1WeeklyContext();if(!context)throw Error("Private weekly request scope required");return context.nativeHooks||(context.nativeHooks=createC1R6NativeHooks(context));}\n'+
   all.map(name=>(publicNames.includes(name)||['hydrateC1WeeklySeals','bindC1WeeklyVerifiedOpening'].includes(name)?'export ':'')+'function '+name+'(...args){return __c1R6Hooks().'+name+'(...args);}\n').join('');
 }
 if(file.endsWith('/c1PaperEvents.js')){
  once("'recent-momentum-profit-protection','relative-strength-break'","'recent-momentum-profit-protection','r6-trend-invalidation','r6-reserve-requalification','relative-strength-break'");
 }
 if(file.endsWith('/c1StockMomentumExit.js')){
  once("import {C1_FROZEN_OPTIONS}", "import {C1_R6_REFERENCE_COST} from './c1WeeklyPolicy';\nimport {C1_FROZEN_OPTIONS}");
  once("raw*(1-C1_FROZEN_OPTIONS[sleeve].slippageBps/10000)","raw*(1-(['r6-trend-invalidation','r6-reserve-requalification','r6-first-close-exit','r6-first-week-reversal'].includes(review.exitReason)?C1_R6_REFERENCE_COST.slippageBpsPerSide:C1_FROZEN_OPTIONS[sleeve].slippageBps)/10000)");
  once(' return output;', ' const ctx=currentC1WeeklyContext(),trend=ctx?.trend;\n const reviews=trend?trend.held(output,accountPolicy,sourceSessionDate):output;\n return ctx?.reserves?ctx.reserves.held(reviews,sourceSessionDate):reviews;');
  // Never expand a partial weekly trim under its original quantity proof.
  // A whole-stock trend liquidation carries its own episode and identity.
  once("||matches[0];","||(['r6-trend-invalidation','r6-reserve-requalification','r6-first-close-exit','r6-first-week-reversal'].includes(reviews[symbol].exitReason)?null:matches[0]);");
  once("const reasons=new Set(['recent-momentum-profit-protection']);","const reasons=new Set(['recent-momentum-deterioration','recent-momentum-profit-protection','rank-deterioration','early-rank-deterioration','profit-rank-deterioration','r6-first-close-exit','r6-first-week-reversal']);");
  once('openedAt:investment.openedAt,available:latest?.available===true', 'openedAt:investment.openedAt,shares:investment.shares,available:latest?.available===true');
  once('const rankReasons=new Set();',"const rankReasons=new Set(['rank-deterioration','early-rank-deterioration','profit-rank-deterioration']);");
  once('if(false&&!trigger&&date>=','if(!c1WeeklyPolicyApplies(accountPolicy.date)&&!trigger&&date>=');
  once("reasons.has(row.exitReason)&&","reasons.has(row.exitReason)&&(!c1WeeklyPolicyApplies(accountPolicy.date)||row.exitReason==='recent-momentum-profit-protection')&&");
  once('if(!trigger)for(const value of Object.values(runs))','if(!trigger&&!c1WeeklyPolicyApplies(accountPolicy.date))for(const value of Object.values(runs))');
  once("reasons.has(row.reason)&&validDay(row.triggerSourceSessionDate)","reasons.has(row.reason)&&(!c1WeeklyPolicyApplies(accountPolicy.date)||row.reason==='recent-momentum-profit-protection')&&validDay(row.triggerSourceSessionDate)");
  once("const replacement=existing?{...existing,shares:held.shares,stockMomentumExit:proof}:","const replayReason=review.exitReason==='r6-first-close-exit'?'r6-trend-invalidation':\n   review.exitReason==='r6-first-week-reversal'?'recent-momentum-deterioration':review.exitReason;\n  const replacement=existing?{...existing,shares:held.shares,stockMomentumExit:{...proof,signalReason:review.exitReason}}:");
  once("reason:review.exitReason,phase:1,sequence:-1,executable:false,stockMomentumExit:proof};","reason:replayReason,phase:1,sequence:-1,executable:false,stockMomentumExit:{...proof,signalReason:review.exitReason}};");
  text="import {evaluateR6SwingExitOverlay} from './r6SwingExitOverlay';\n"+text;
  text+="\nconst __r6OriginalBuildStockMomentumReviews=buildC1StockMomentumReviews;\nbuildC1StockMomentumReviews=function(input={}){const reviews=__r6OriginalBuildStockMomentumReviews(input);return reviews?evaluateR6SwingExitOverlay({reviews,sessions:input.historySessions||input.sessions||[],accountPolicy:input.accountPolicy,sourceSessionDate:input.sourceSessionDate}):reviews;};\n";
 }
 if(file.endsWith('/c1ActualFillReplay.js')){
  once("'recent-momentum-deterioration','recent-momentum-profit-protection']);","'recent-momentum-deterioration','recent-momentum-profit-protection','r6-trend-invalidation','r6-reserve-requalification']);");
  once("oldOne=['recent-momentum-profit-protection',","oldOne=['recent-momentum-profit-protection','r6-trend-invalidation','r6-reserve-requalification',");
  const importLine="import {createHash as weeklyPhaseCreateHash} from 'node:crypto';",at=text.indexOf(importLine);assert(at>0);
  let phase=text.slice(at).replace(importLine,''),native=text.slice(0,at);
  const marking=phase.indexOf('const __weeklyOriginalMarkAccount=');assert(marking>0);phase=phase.slice(0,marking);
  assert.equal(phase.split("!['Buy','Strong Buy'].includes(order.reason)").length,2);phase=phase.replace("!['Buy','Strong Buy'].includes(order.reason)","!context.verifiedWeeklyBuyReason(plan,order)");
  assert.equal(phase.split(' if(!seal)return;').length,2);phase=phase.replace(' if(!seal)return;',' if(!seal)return;context.verifyConstruction(plan);');
  const projectionRaw='targetShares:Number.isFinite(order.targetShares)?order.targetShares:null';assert.equal(phase.split(projectionRaw).length,2);
  phase=phase.replace(projectionRaw,projectionRaw+',projectionTargetShares:context.projectionTargetForFill(plan,order,fill)');
  assert.equal(phase.split('function __weeklyTagNormalizedFill(fill,date){').length,2);phase=phase.replace('function __weeklyTagNormalizedFill(fill,date){','function __weeklyTagNormalizedFill(fill,date,projection=false){');
  const normalization='const raw=tag.raw,scale=__weeklyNormalizationScales?.[raw.sleeve];';assert.equal(phase.split(normalization).length,2);
  phase=phase.replace(normalization,'const scale=__weeklyNormalizationScales?.[tag.raw.sleeve],raw={...tag.raw,targetShares:projection?tag.raw.projectionTargetShares:tag.raw.targetShares};');
  const exported=[...phase.matchAll(/export function (\w+)\(/g)].map(m=>m[1]);phase=phase.replace(/export function /g,'function ');
  phase+='\nreturn {'+exported.join(',')+',privateFillPhase:__weeklyPrivateFillPhase,tagNormalized:__weeklyTagNormalizedFill};\n';
  text=native+'\n'+importLine+'\nfunction createC1R6PhaseHooks(context){\n'+phase+'}\n'+
   'function __c1R6Phase(){const context=currentC1WeeklyContext();if(!context)throw Error("Private weekly phase scope required");return context.phaseHooks||(context.phaseHooks=createC1R6PhaseHooks(context));}\n'+
   'const __weeklyPrivateFillPhase={get:fill=>__c1R6Phase().privateFillPhase.get(fill)};\n'+
   exported.map(name=>'export function '+name+'(...args){return __c1R6Phase().'+name+'(...args);}\n').join('')+
   'const __weeklyOriginalMarkAccount=markC1ReconciledAccountFill;markC1ReconciledAccountFill=function(fill,date,signal){const result=__weeklyOriginalMarkAccount(fill,date,signal);__c1R6Phase().tagNormalized(fill,date);return result;};\n'+
   'const __weeklyOriginalMarkProjection=markC1ReconciledProjectionFill;markC1ReconciledProjectionFill=function(fill,date,signal){const result=__weeklyOriginalMarkProjection(fill,date,signal);__c1R6Phase().tagNormalized(fill,date,true);return result;};\n';
 }
 if(file.endsWith('/c1AdditionalSwingCapacity.js')){
  text+="\nimport {researchFullWeeklyGetFSeal} from './c1R6NativeSimulator';\nconst __c1R6OriginalCapacity=c1AdditionalSwingCapacity;\nc1AdditionalSwingCapacity=function(input){return __c1R6OriginalCapacity({...input,fullWeeklySignalSeal:c1WeeklyPolicyApplies(input.opening?.date)?researchFullWeeklyGetFSeal(input.baseline.date):null});};\n";
 }
 if(file.endsWith('/c1AccountProjection.js')){
  once('accountCompletionRules=[],accountPolicy=null},simulate){','accountCompletionRules=[],accountPolicy=null,referenceOpeningDate=null},simulate){');
  once('const seed=adoption.seeds[id],config={...C1_FROZEN_OPTIONS[id],','const seed=adoption.seeds[id],config={...c1R6ReferenceOptions(C1_FROZEN_OPTIONS,referenceOpeningDate)[id],');
  const priorNeedle='accountCompletionRules,accountPolicy},simulate)';assert.equal(text.split(priorNeedle).length,3);text=text.split(priorNeedle).join('accountCompletionRules,accountPolicy,referenceOpeningDate:opening.date},simulate)');
  once('financialCurrent},simulate) {','financialCurrent,fullWeeklyPermissionBlocks={}},simulate) {');
  once('  const now=new Date(observedAt);','  const now=new Date(observedAt),referenceOptions=c1R6ReferenceOptions(C1_FROZEN_OPTIONS,opening?.date);');
  once('quotes:opening.prices,\n      priorRuns:priorContext.runs,purchaseFundingIndependent','quotes:opening.prices,referenceSlippageBps:referenceOptions.base.slippageBps,\n      priorRuns:priorContext.runs,purchaseFundingIndependent');
  once('purchaseBlocks:eligibility.purchaseBlocks,purchaseEligibilityComplete','purchaseBlocks:{...fullWeeklyPermissionBlocks,...eligibility.purchaseBlocks},purchaseEligibilityComplete');
  text+="\nfunction c1R6ReferenceOptions(original,date){return c1WeeklyPolicyApplies(date)?Object.fromEntries(Object.entries(original).map(([id,config])=>[id,{...config,slippageBps:2.25}])):original;}\n";
  text+=String.raw`
const __c1R6OriginalProjection=projectC1AccountSession;
projectC1AccountSession=function(input){
 const context=currentC1WeeklyContext();
 if(!c1WeeklyPolicyApplies(input.opening?.date))return __c1R6OriginalProjection(input);
 const prepared=context.prepareProjection(input,__c1R6OriginalProjection);
 let plan=context.captureProjection(__c1R6OriginalProjection(prepared),prepared);
 // The first all-sleeve D seal completes the account-wide exit restrictions.
 // Publish and compare only after the same original input sees that fixed D.
 if(!prepared._weeklyPermission?.DSeal&&plan.researchFullWeeklyConstruction?.DSeal){
  const finalized=context.prepareProjection(input);
  plan=context.captureProjection(__c1R6OriginalProjection(finalized),finalized);
 }
 return plan;
};
`;
 }
 if(file.endsWith('/c1AccountPurchaseEligibility.js')){
  once('priorRuns=null,purchaseFundingIndependent=false}={}){','priorRuns=null,purchaseFundingIndependent=false,referenceSlippageBps=12}={}){');
  once('raw*(1+C1_FROZEN_OPTIONS.base.slippageBps/10000)','raw*(1+referenceSlippageBps/10000)');
 }
 if(file.endsWith('/c1StockClassification.js')){
  text="import {c1IsolatedMemberHistory} from './c1MemberHistory';\n"+text;
  once("exclusions.every(row=>row.reason==='insufficient-accepted-history'&&Number.isSafeInteger(row.historySessions)&&row.historySessions>0&&row.requiredHistorySessions===253&&row.historySessions<253);","exclusions.every(row=>c1IsolatedMemberHistory(row,session,sourceSymbols)||(row.reason==='insufficient-accepted-history'&&Number.isSafeInteger(row.historySessions)&&row.historySessions>0&&row.requiredHistorySessions===253&&row.historySessions<253));\n  const isolatedHistorySymbols=explicitCoverage?exclusions.filter(row=>row.reason==='current-source-quarantined-unavailable').map(symbolOf):[];");
  once("missingSourceSymbols,...(explicitCoverage?{unsupportedSymbols:exclusions.map(row=>row.symbol)}:{}),","missingSourceSymbols,...(explicitCoverage?{unsupportedSymbols:exclusions.map(row=>row.symbol)}:{}),\n    ...(isolatedHistorySymbols.length?{isolatedHistorySymbols}:{}),");
 }
 if(file.endsWith('/c1AccountLedger.js')){
  text+="\nconst __c1R6OriginalContinuation=continueC1ActualAccount;\ncontinueC1ActualAccount=function(input){return currentC1WeeklyContext().captureCompleted(__c1R6OriginalContinuation(input),input);};\n";
 }
 // All relative private capabilities remain in one native namespace. Original
 // cash-flow/noncash/epoch modules deliberately remain shared, not duplicated.
 for(const [old,next]of Object.entries(names))text=text.split("'./"+old+"'").join("'./"+next+"'").split('"./'+old+'"').join('"./'+next+'"');
 text=text.split("'./c1RecentMomentumAccountSimulator'").join("'./c1R6AccountSimulator'");
 text="// Generated prospective R6 policy; see tools/generate-c1-r6-native.cjs.\nimport {currentC1WeeklyContext,c1WeeklyPolicyApplies,c1WeeklySourceApplies} from './c1WeeklyDispatch';\n"+text;
 if(file.endsWith('/c1ActualFillReplay.js')){
  // Original private replay marks and new weekly phase marks share one request
  // realm. No raw marked object can confer another account/request's authority.
  const imports=[];let body=text.replace(/import\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];?/g,line=>{imports.push(line);return '';});
  const funcs=[...body.matchAll(/export function (\w+)\(/g)].map(m=>m[1]);body=body.replace(/export function /g,'function ');
  text=imports.join('\n')+'\nfunction createC1R6ReplayModule(context){\n'+body+'\nreturn {'+funcs.join(',')+'};\n}\n'+
   'function c1R6ReplayModule(){const context=currentC1WeeklyContext();if(!context)throw Error("Private weekly replay request required");return context.replayModule||(context.replayModule=createC1R6ReplayModule(context));}\n'+
   funcs.map(name=>'export function '+name+'(...args){return c1R6ReplayModule().'+name+'(...args);}\n').join('');
 }
 outputs['lib/'+names[path.basename(file,'.js')]+'.js']=text;transports[file]={inputSHA256:ref.acceptedWeeklySHA256,outputSHA256:sha(text),operations:ops};
}
const wrapper=fs.readFileSync(path.join(root,'lib/c1RecentMomentumAccountSimulator.js'),'utf8');
const wrapped=wrapper.split('// Prospective weekly dispatch.')[0].replace("from './c1RecentMomentumChallengerSimulator'","from './c1R6NativeSimulator'");
const optionsNeedle='const {recentMomentumSourceSessionDate,recentMomentumProjectionDate,prospectiveSwingStopPolicy,accountPolicy:explicitAccountPolicy,...canonicalOptions}=options;';assert.equal(wrapped.split(optionsNeedle).length,2);
const projectedNeedle='const projectionDate = recentMomentumProjectionDate ?? actualExecutions?.projectionDate ?? null;';assert.equal(wrapped.split(projectedNeedle).length,2);
outputs['lib/c1R6AccountSimulator.js']='// Generated original account wrapper with exact authorized reference-cost input transport.\nimport {currentC1WeeklyContext,c1WeeklyPolicyApplies} from \'./c1WeeklyDispatch\';\n'+wrapped.replace(optionsNeedle,optionsNeedle+'\n  if(currentC1WeeklyContext())dataset=currentC1WeeklyContext().viewDataset(dataset);\n  if(currentC1WeeklyContext()&&canonicalOptions.slippageBps===2.25)canonicalOptions.slippageBps=12; // Seed validation stays original; D execution applies the versioned2.25 reference.').replace(projectedNeedle,projectedNeedle+'\n  if(currentC1WeeklyContext()&&c1WeeklyPolicyApplies(projectionDate))canonicalOptions.researchDraftDate=projectionDate;').replace('import {indexC1RecentMomentumHistory}', 'import {indexC1RecentMomentumHistory,createC1AcceptedMomentumIndex}').replace('  indexC1RecentMomentumHistory(reconciledHistory);','  const request=currentC1WeeklyContext();\n  const accepted=request&&(request.completedMomentumIndex??=createC1AcceptedMomentumIndex(request.book.model.sessions));\n  indexC1RecentMomentumHistory(reconciledHistory,accepted);');
// Transport verified index removal gates into the prospective projection.
const projectionKey='lib/c1R6AccountProjection.js';
outputs[projectionKey]=outputs[projectionKey]
 .replace('c1AccountExposure({adoption,baseline,books,prices})','c1AccountExposure({adoption,baseline,books,prices,sectors:opening.indexReconciliation?.sectors})')
 .replace('function c1AccountExposure({adoption,baseline,books,prices})','function c1AccountExposure({adoption,baseline,books,prices,sectors={}})')
 .replace("sector:typeof row.sector==='string'&&row.sector.trim()?row.sector:null","sector:sectors[symbol]||(typeof row.sector==='string'&&row.sector.trim()?row.sector:null)")
 .replace('purchaseBlocks:{...fullWeeklyPermissionBlocks,...eligibility.purchaseBlocks}',"purchaseBlocks:{...fullWeeklyPermissionBlocks,...eligibility.purchaseBlocks,...Object.fromEntries((opening.corporateActions||[]).filter(a=>a.type==='universe-removal').map(a=>[a.symbol,'universe-removal']))}")
 .replace("...(opening.entryRecheck?{accountEntryBlocks:clone(opening.entryRecheck.blocks)}:{})","...((opening.entryRecheck||opening.corporateActions?.some(a=>a.type==='universe-removal'))?{accountEntryBlocks:[...(opening.entryRecheck?.blocks||[]),...opening.corporateActions.filter(a=>a.type==='universe-removal').flatMap(a=>ids.map(sleeve=>({sleeve,symbol:a.symbol,reason:'universe-removal'})))]}:{})");
for(const [file,content]of Object.entries(outputs)){
 if(process.argv.includes('--check'))assert.equal(fs.readFileSync(path.join(root,file),'utf8'),content,file);
 else fs.writeFileSync(path.join(root,file),content);
}
console.log('PASS: generated9 prospective native namespaces; defaults and private finance modules retained.');
