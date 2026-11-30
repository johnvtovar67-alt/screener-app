// Isolated candidate-only source appendix. F selects; real D sizes.
import {createHash as fullWeeklyCreateHash} from 'node:crypto';
const __fwIds=['base','cooldown15','sector40'];
const __fwReasons=new Set(['weekly-target-departure','weekly-native-weight-trim']);
const __fwStrategyExits=new Set(['recent-momentum-deterioration','rank-deterioration','early-rank-deterioration','profit-rank-deterioration','time-stop']);
const __fwCopy=x=>JSON.parse(JSON.stringify(x));
const __fwHash=x=>fullWeeklyCreateHash('sha256').update(JSON.stringify(x)).digest('hex');
let __fwBinding=null,__fwClose=null,__fwReviewScope=null;
const __fwFSeals=new Map(),__fwDReferences=new Map(),__fwDSeals=new Map();
function __fwCurrentOwned(positions){return [...positions].map(([symbol,p])=>({symbol,positionId:p.positionId,shares:p.shares,entryPrice:p.entryPrice,enteredAt:p.enteredAt,
 enteredSessionIndex:p.enteredSessionIndex,entryTargetShares:Number.isFinite(p.entryTargetShares)?p.entryTargetShares:null,completionClosed:p.completionClosed===true,initialShares:p.initialShares,
 winnerHistory:__fwCopy(p.winnerHistory||{}),initialStopPrice:p.initialStopPrice,stopPrice:p.stopPrice,stopKind:p.stopKind||null,
 recentMomentumState:__fwCopy(p.recentMomentumState||null),profitProtectionArmed:p.profitProtectionArmed??null,recentMomentumPeakPrice:p.recentMomentumPeakPrice??null,
 recentMomentumPeakVerified:p.recentMomentumPeakVerified===true,highWatermark:p.highWatermark,maxPrice:p.maxPrice,minPrice:p.minPrice}));}
export function researchFullWeeklyBindInputs({historyTR,nativeHistory,calendar,sourceHashes,features,reviewF,referenceVector,nativeQuoteValid,configs,actions,scaleSignal,feasibleReviewF,rankRetentionReviewF}={}){
 if(__fwBinding||!Array.isArray(historyTR)||!Array.isArray(nativeHistory)||!Array.isArray(calendar)||calendar.length>980||typeof reviewF!=='function'||typeof referenceVector!=='function'||typeof nativeQuoteValid!=='function'||typeof scaleSignal!=='function'||typeof feasibleReviewF!=='function'||typeof rankRetentionReviewF!=='function'||!configs||!Array.isArray(actions)||!features)throw Error('Exact original-domain source/feature/math capabilities required');
 const index=new Map(calendar.map((d,i)=>[d,i])),tr=new Map(historyTR.map(row=>[row.date,row])),native=new Map(nativeHistory.map(row=>[row.date,row]));
 if(index.size!==calendar.length||tr.size!==historyTR.length||native.size!==nativeHistory.length||calendar.some((d,i)=>!tr.has(d)||!native.has(d)||i&&d<=calendar[i-1]))throw Error('Unique genuine source calendar in both original coordinates required');
 for(const id of __fwIds)if(!configs[id])throw Error('Original frozen sleeve config required');
 const openingSplits=new Map();for(const action of actions)if(action.type==='split'){if(!Number.isSafeInteger(action.ratio)||action.ratio<1)throw Error('Only original qualified integer forward splits');const key=action.date+':'+action.symbol;if(!openingSplits.has(key))openingSplits.set(key,[]);openingSplits.get(key).push(action);}
 __fwBinding={calendar:[...calendar],index,tr,native,features,reviewF,referenceVector,nativeQuoteValid,configs,openingSplits,scaleSignal,feasibleReviewF,rankRetentionReviewF,sourceHashesSHA256:__fwHash(sourceHashes)};
}
export function researchFullWeeklyBeginCompletedClose({date,states}={}){
 if(!__fwBinding||__fwClose||!states||JSON.stringify(Object.keys(states).sort())!==JSON.stringify([...__fwIds].sort()))throw Error('Exact all-sleeve completed source context required');
 const all=new Set(),sleeves={};
 for(const id of __fwIds){const state=states[id];if(state?.date!==date||typeof state.positions?.entries!=='function')throw Error('Three genuine completed-F books must share date');
  sleeves[id]=[...state.positions.keys()].sort();for(const name of sleeves[id])all.add(name);if(sleeves[id].length>4)throw Error('Original fourth-position exception exceeded');}
 if(all.size>4)throw Error('Original whole-account four-name limit exceeded');
 __fwClose={date,sleeves,heldSymbols:[...all].sort(),emissions:{}};
}
function __fwReview(date,positions){
 const i=__fwBinding.index.get(date),scheduled=Number.isSafeInteger(i)&&i%5===0&&i+1<__fwBinding.calendar.length;
 if(!scheduled)return {scheduled:false,sourceDate:date,sourceIndex:i,reviewComplete:false,status:'OFF_CYCLE',targetSymbols:[],targetRows:[]};
 if(__fwClose?.date!==date&&__fwFSeals.has(date))return __fwCopy(__fwFSeals.get(date).review);
 const held=__fwClose?.date===date?__fwClose.heldSymbols:[...positions.keys()].sort();
 const feature=__fwBinding.features.get(date);if(!feature)throw Error('Accepted pre-mask scheduled-F feature facts missing');
 const review=__fwBinding.rankRetentionReviewF({frame:__fwBinding.tr.get(date),feature,heldSymbols:held,nativeFrame:__fwBinding.native.get(date),configs:__fwBinding.configs,nativeQuoteValid:__fwBinding.nativeQuoteValid,entrySignalPool,entrySignalQualifies,observedDollarVolume,sectorOf});
 if(held.length&&__fwClose?.date!==date){review.reviewComplete=false;review.status='UNKNOWN';review.targetSymbols=[];review.targetRows=[];review.unknownEvidence.push({symbol:null,reason:'genuine-completed-F-global-held-context-unavailable'});}
 return {...review,scheduled:true,sourceIndex:i,openingDate:__fwBinding.calendar[i+1]};
}
export function researchFullWeeklyClose({session,positions,pending,cash,config,accountSeed,recentHoldingReviews}={}){
 const review=__fwReview(session.date,positions),suppressed=[];
 for(let i=pending.length-1;i>=0;i--)if(pending[i].side==='buy'||pending[i].side==='sell'&&__fwStrategyExits.has(pending[i].reason))suppressed.unshift(pending.splice(i,1)[0]);
 // An old rank branch may have had priority over the profit branch. Its
 // replacement cannot accidentally remove the unchanged profit protection.
 for(const [symbol,p]of positions){const protection=recentHoldingReviews?.get(symbol);
  if(protection?.exitReason==='recent-momentum-profit-protection'&&!pending.some(o=>o.side==='sell'&&o.symbol===symbol&&!o.condition))pending.push({side:'sell',symbol,fraction:1,reason:protection.exitReason,recentMomentumSourceSession:session.date});}
 if(review.scheduled&&review.reviewComplete){
  const native=__fwBinding.native.get(session.date),signals=new Map(entrySignalPool(native,config).map(row=>[symbolOf(row),row]));
  for(const row of review.targetRows){const rawSignal=signals.get(row.symbol);if(!rawSignal)throw Error('Selected public target lacks genuine native-coordinate F signal '+row.symbol);
   const intent={contract:'fresh-full-weekly-F-intent-v1',sourceDate:session.date,openingDate:review.openingDate,sleeve:accountSeed.sleeve,symbol:row.symbol,rank:row.MOM,targetSlot:1/3,
    sourceDomainSHA256:review.sourceDomainSHA256,publicMOMPoolSHA256:review.publicMOMPoolSHA256,signalSHA256:__fwHash(rawSignal),historicalInitialTargetRewritten:false};
   intent.fingerprint=__fwHash(intent);
   // Genuine F pending is converted by the original opening finance hook.
   // Prefix forecasts already operate in D split coordinates and consume the
   // same immutable F intent with that exact original signal conversion.
   const signal=__fwClose?.date===session.date?rawSignal:__fwSignalForOpening(intent);
   pending.push({side:'buy',symbol:row.symbol,action:'Buy',recentMomentumSourceSession:session.date,rank:row.MOM,targetPct:1/3,factor:factorOf(signal),sector:sectorOf(signal),issuer:issuerOf(signal),stopPrice:number(signal.riskPlan?.invalidationPrice,0),signal,fullWeeklyIntent:intent});
  }
 }
 if(__fwClose?.date===session.date){const id=accountSeed.sleeve;
  if(__fwClose.emissions[id]||JSON.stringify([...positions.keys()].sort())!==JSON.stringify(__fwClose.sleeves[id]))throw Error('Completed F source emission repeated or ownership changed');
  __fwClose.emissions[id]={sleeve:id,review:__fwCopy(review),cash,nativeScale:accountSeed.actualDollarsPerModelDollar,owned:__fwCurrentOwned(positions),
   unsizedIntents:pending.filter(o=>o.side==='buy'&&o.fullWeeklyIntent).map(o=>__fwCopy(o.fullWeeklyIntent)),suppressedStrategyOrders:suppressed.map(o=>({side:o.side,symbol:o.symbol,reason:o.reason||o.action}))};
 }
 return review;
}
export function researchFullWeeklyEndCompletedClose(date){
 if(__fwClose?.date!==date)throw Error('Genuine completed close scope lost');
 const i=__fwBinding.index.get(date),scheduled=i%5===0&&i+1<__fwBinding.calendar.length;
 if(scheduled){
  const rows=__fwIds.map(id=>__fwClose.emissions[id]);if(rows.some(row=>!row)||rows.some(row=>JSON.stringify(row.review)!==JSON.stringify(rows[0].review)))throw Error('All3 completed F signal/UNKNOWN seals must match');
  const seal={contract:'full-weekly-completed-F-seal-v1',sourceDate:date,sourceIndex:i,openingDate:__fwBinding.calendar[i+1],review:rows[0].review,heldSymbols:__fwClose.heldSymbols,sleeves:rows,originalFSourceHashesSHA256:__fwBinding.sourceHashesSHA256};
  seal.fingerprint=__fwHash(seal);if(__fwFSeals.has(date)||__fwFSeals.size>=196)throw Error('Fixed196 F seal budget exceeded/repeated');__fwFSeals.set(date,__fwCopy(seal));
 }
 __fwClose=null;
}
export function researchFullWeeklyReviewPermission({sourceDate,openingDate,phase,bookOrigin,books=null}={}){
 const i=__fwBinding.index.get(sourceDate);
 if(__fwBinding.calendar[i+1]!==openingDate||!['R1','R2'].includes(phase)||bookOrigin!==(phase==='R1'?'canonical-before-books':'canonical-confirmed-R1-activityFacts.books'))throw Error('Exact F/nextD genuine review origin required');
 const seal=i%5===0?__fwFSeals.get(sourceDate):null;if(i%5===0&&!seal)throw Error('Actual completed F seal missing');
 const d=__fwDSeals.get(openingDate),allowed=new Set(seal?.review.reviewComplete?seal.review.targetSymbols:[]),exits=new Set(d?.positiveDIntentTickerBlocks||[]),blocks={};
 const held=books?__fwIds.flatMap(id=>Object.keys(books[id]?.positions||{})):[];
 for(const symbol of new Set([...__fwBinding.tr.get(sourceDate).universeSymbols,...(seal?.heldSymbols||[]),...held]))if(!allowed.has(symbol)||exits.has(symbol))blocks[symbol]=!seal?'full-weekly-offcycle':seal.review.reviewComplete!==true?'full-weekly-source-unknown':exits.has(symbol)?'full-weekly-same-D-active-exit':'full-weekly-not-target';
 __fwReviewScope={sourceDate,openingDate,phase};
 return {blocks,receipt:{contract:'full-weekly-purchase-permission-v1',sourceDate,openingDate,phase,bookOrigin,currentHeldSymbols:[...new Set(held)].sort(),FSeal:seal?__fwCopy(seal):null,DSeal:d?__fwCopy(d):null,sourceTargetsOnly:true,hardPurchasePermissionCreated:false}};
}
export function researchFullWeeklyGetFSeal(date){return __fwFSeals.has(date)?__fwCopy(__fwFSeals.get(date)):null;}
function __fwSignalForOpening(intent){
 const config=__fwBinding.configs[intent.sleeve],frame=__fwBinding.native.get(intent.sourceDate);
 const raw=entrySignalPool(frame,config).find(row=>symbolOf(row)===intent.symbol);
 if(!raw||__fwHash(raw)!==intent.signalSHA256)throw Error('Immutable original F signal identity changed');
 const splits=__fwBinding.openingSplits.get(intent.openingDate+':'+intent.symbol)||[];
 return splits.reduce((signal,action)=>__fwBinding.scaleSignal(signal,1/action.ratio),raw);
}
export function researchFullWeeklyValidateFOrder(order,sourceDate,sleeve){
 const seal=__fwFSeals.get(sourceDate),intent=order?.fullWeeklyIntent;
 const original=seal?.sleeves.find(row=>row.sleeve===sleeve)?.unsizedIntents.find(row=>row.symbol===order.symbol);
 return Boolean(seal?.review.reviewComplete&&intent&&intent.sourceDate===sourceDate&&intent.openingDate===seal.openingDate&&intent.sleeve===sleeve&&original&&JSON.stringify(intent)===JSON.stringify(original)&&__fwHash(__fwSignalForOpening(intent))===__fwHash(order.signal));
}
export function researchFullWeeklyNativeHardEntry(order,config){return entrySignalQualifies(order.signal,config);}
export function researchFullWeeklyOpeningVector({session,positions,cash,prices,config,accountSeed,openingAvailable,isUnfilledOpeningDraft=false,mandatoryDraftSaleFeeReference=0}={}){
 const date=session.date,sourceDate=previousMarketSessionDay(date),seal=__fwFSeals.get(sourceDate),id=accountSeed.sleeve;
 if(!seal||!seal.review.reviewComplete)return {active:false,reference:null,sellOrders:[]};
 const key=date+':'+id;let reference=__fwDReferences.get(key);
 if(!reference){
  if(__fwReviewScope?.phase!=='R1'||__fwReviewScope.openingDate!==date)throw Error('D reference may originate only after original risk in genuine R1');
  const owned=__fwCurrentOwned(positions),opens={},genuineQuotes=new Map(__fwBinding.native.get(date).prices.map(row=>[row.symbol,row]));
  for(const symbol of new Set([...positions.keys(),...seal.review.targetSymbols])){const row=prices.get(symbol),genuine=genuineQuotes.get(symbol),valid=openingAvailable(session,row)&&genuine?.nativeUnitsQualified===true&&__fwBinding.nativeQuoteValid(genuine,date);
   if(valid&&row.open!==genuine.open)throw Error('Original draft D opening differs from genuine native quote '+symbol);
   if(positions.has(symbol)&&!valid)throw Error('Owned D mark unavailable after mandatory processing '+symbol);if(valid)opens[symbol]=row.open;}
  try{
   if(!Number.isFinite(mandatoryDraftSaleFeeReference)||mandatoryDraftSaleFeeReference<0||!isUnfilledOpeningDraft&&mandatoryDraftSaleFeeReference!==0)throw Error('Exact original unfilled-draft-only mandatory sale fee reference required');
   const sizingCash=cash-mandatoryDraftSaleFeeReference;
   const vector=__fwBinding.referenceVector({cash:sizingCash,positions:Object.fromEntries([...positions].map(([s,p])=>[s,p.shares])),targets:seal.review.targetSymbols,opens,nativeScale:accountSeed.actualDollarsPerModelDollar});
   reference={contract:'full-weekly-frozen-D-sleeve-target-v1',status:'KNOWN',sourceDate,openingDate:date,sleeve:id,FSealSHA256:seal.fingerprint,ownedAfterMandatory:owned,originalSourceModelCash:cash,mandatoryDraftSaleFeeReference,isUnfilledOpeningDraft,cashAfterMandatory:sizingCash,vector,mandatoryProceedsAreReferenceOnlyUntilConfirmed:true};
  }catch(error){
   if(!/Nonnegative certified sleeve equity|No economically feasible/.test(String(error.message)))throw error;
   reference={contract:'full-weekly-frozen-D-sleeve-target-v1',status:'KNOWN_INFEASIBLE_OPTIONAL_CAPACITY',reason:String(error.message),sourceDate,openingDate:date,sleeve:id,FSealSHA256:seal.fingerprint,ownedAfterMandatory:owned,originalSourceModelCash:cash,mandatoryDraftSaleFeeReference,isUnfilledOpeningDraft,cashAfterMandatory:cash-mandatoryDraftSaleFeeReference,vector:null};
  }
  reference.fingerprint=__fwHash(reference);if(__fwDReferences.size>=588)throw Error('Bounded196x3 D reference budget exceeded');__fwDReferences.set(key,__fwCopy(reference));
 }
 const sellOrders=[];
 if(reference.status==='KNOWN')for(const [symbol,p]of positions){
  const target=reference.vector.targetModelUnits[symbol]??0,selected=seal.review.targetSymbols.includes(symbol),requested=selected?Math.max(0,Math.floor(p.shares-target)):p.shares;
  const nativeShares=Math.floor(Math.max(0,requested)*accountSeed.actualDollarsPerModelDollar+1e-8);if(!nativeShares)continue;
  const originalOwned=reference.ownedAfterMandatory.find(row=>row.symbol===symbol&&row.positionId===p.positionId);
  if(!originalOwned)throw Error('Weekly sale cannot acquire a different D reference episode');
  const originalRequested=selected?Math.max(0,Math.floor(originalOwned.shares-target)):originalOwned.shares;
  const reason=selected?'weekly-native-weight-trim':'weekly-target-departure',intent={contract:'full-weekly-D-sale-intent-v1',id:date+':'+id+':'+p.positionId+':'+symbol+':'+reason,sourceDate,openingDate:date,sleeve:id,symbol,positionId:p.positionId,reason,
   DReferenceSHA256:reference.fingerprint,FSealSHA256:seal.fingerprint,requestedModelUnits:originalRequested,nativeRequestedAtReference:Math.floor(originalRequested*accountSeed.actualDollarsPerModelDollar+1e-8)};
  intent.fingerprint=__fwHash(intent);sellOrders.push({side:'sell',symbol,reason,shares:requested,fullWeeklySale:intent});
 }
 return {active:true,reference:__fwCopy(reference),sellOrders};
}
export function researchFullWeeklyBuyAuthority({order,date,existing}={}){
 const intent=order.fullWeeklyIntent,seal=__fwFSeals.get(previousMarketSessionDay(date)),reference=__fwDReferences.get(date+':'+intent?.sleeve);
 if(!seal||!seal.review.reviewComplete||!intent||intent.contract!=='fresh-full-weekly-F-intent-v1'||intent.sourceDate!==seal.sourceDate||intent.openingDate!==date||!seal.review.targetSymbols.includes(order.symbol)||!researchFullWeeklyValidateFOrder(order,seal.sourceDate,intent.sleeve)||reference?.status!=='KNOWN'||__fwDSeals.get(date)?.positiveDIntentTickerBlocks.includes(order.symbol))return null;
 const frozen=seal.sleeves.find(row=>row.sleeve===intent.sleeve)?.unsizedIntents.find(row=>row.symbol===order.symbol);
 if(!frozen||JSON.stringify(frozen)!==JSON.stringify(intent))throw Error('Weekly unsized F intent identity changed');
 const target=reference.vector.targetModelUnits[order.symbol];if(!Number.isFinite(target))return null;
 return {contract:'fresh-full-weekly-D-buy-authority-v1',FIntent:__fwCopy(intent),DReferenceSHA256:reference.fingerprint,targetModelUnits:target,
  remainingModelUnits:Math.max(0,Math.floor(target-(existing?.shares||0))),existingEpisodeId:existing?.positionId??null};
}
export function researchFullWeeklySealProjection({plan,sourceDate,openingDate}={}){
 const seal=__fwFSeals.get(sourceDate);if(!seal)return {FSeal:null,DSeal:null};
 const rows=__fwIds.map(id=>__fwDReferences.get(openingDate+':'+id));
 if(seal.review.reviewComplete&&rows.some(row=>!row))throw Error('All3 post-mandatory D references required before plan leaves source');
 let d=__fwDSeals.get(openingDate);
 if(!d){const positive=plan.orders.filter(o=>o.side==='sell'&&!o.condition&&o.shares>0).map(o=>o.symbol);
  d={contract:'full-weekly-all-sleeve-D-seal-v1',sourceDate,openingDate,FSealSHA256:seal.fingerprint,sleeves:rows.filter(Boolean).map(__fwCopy),positiveDIntentTickerBlocks:[...new Set(positive)].sort()};d.fingerprint=__fwHash(d);__fwDSeals.set(openingDate,__fwCopy(d));}
 return {FSeal:__fwCopy(seal),DSeal:__fwCopy(d)};
}
export function researchFullWeeklyEvidence(){return {contract:'bounded-full-weekly-source-evidence-v1',FSeals:[...__fwFSeals.values()].map(__fwCopy),DSeals:[...__fwDSeals.values()].map(__fwCopy),maxFSeals:196,maxDReferences:588,transientCloseScopeActive:__fwClose!==null};}

export function researchFeasibleOriginalFConsumers(){return {entrySignalPool,entrySignalQualifies,observedDollarVolume,sectorOf};}
