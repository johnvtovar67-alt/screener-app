import {easternMarketClock,isUsMarketSessionDay,marketExecutionState,marketSessionCloseMinutes,marketSessionDistance} from './marketSession';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {verifiedC1OpeningPriceBasis} from './c1OpeningPriceBasis';

export const R6_TEMPORARY_QQQ_CONTRACT='r6-temporary-qqq-ledger-v1';
export const R6_TEMPORARY_QQQ_ATTRIBUTION=Object.freeze([0.25,0.5,0.25]);
const round=value=>Math.round((value+Number.EPSILON)*100)/100;
const validMoney=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
const validPrice=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const validShares=value=>Number.isSafeInteger(value)&&value>0;
const clone=value=>JSON.parse(JSON.stringify(value));
const emptyLedger=()=>({contract:R6_TEMPORARY_QQQ_CONTRACT,version:1,revision:0,fills:[],episodes:[],rotationSuspendedUntilReviewDate:null});

function checkedLedger(raw){
 const ledger=raw||emptyLedger();
 if(ledger.contract!==R6_TEMPORARY_QQQ_CONTRACT||ledger.version!==1||!Number.isSafeInteger(ledger.revision)||ledger.revision<0||!Array.isArray(ledger.fills)||!Array.isArray(ledger.episodes))
  throw new Error('Temporary QQQ history is unavailable or has an unsupported version.');
 if(ledger.stopTriggeredDate!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(ledger.stopTriggeredDate))throw new Error('Temporary QQQ stop cooldown history is invalid.');
 if(ledger.rotationSuspendedUntilReviewDate!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(ledger.rotationSuspendedUntilReviewDate))throw new Error('Temporary QQQ rotation suspension history is invalid.');
 const seen=new Set();
 for(const fill of ledger.fills){
  const attributed=Array.isArray(fill?.attribution)?fill.attribution.reduce((n,row)=>n+(Number.isFinite(row?.shares)?row.shares:NaN),0):NaN;
  const sleeves=Array.isArray(fill?.attribution)?fill.attribution.map(row=>row?.sleeve):[];
  if(!fill||typeof fill.id!=='string'||!fill.id||seen.has(fill.id)||fill.symbol!=='QQQ'||!['buy','sell'].includes(fill.side)||!validShares(fill.shares)||!validPrice(fill.price)||!validMoney(fill.fee)||!Number.isFinite(Date.parse(fill.executedAt))||!/^\d{4}-\d{2}-\d{2}$/.test(fill.sessionDate||'')||typeof fill.planId!=='string'||!Array.isArray(fill.attribution)||fill.attribution.length!==3||new Set(sleeves).size!==3||!['base','cooldown15','sector40'].every(id=>sleeves.includes(id))||fill.attribution.some(row=>!Number.isFinite(row?.shares)||row.shares<0)||Math.abs(attributed-fill.shares)>1e-7||fill.side==='buy'&&!validPrice(fill.referencePrice))
   throw new Error('Temporary QQQ history failed its integrity check.');
  seen.add(fill.id);
 }
 return ledger;
}

function allocateWeighted(total,weights=R6_TEMPORARY_QQQ_ATTRIBUTION,caps=[Infinity,Infinity,Infinity]){
 const result=[0,0,0];let remaining=total,available=[0,1,2].filter(i=>caps[i]>1e-8);
 while(remaining>1e-8&&available.length){
  const weight=available.reduce((n,i)=>n+weights[i],0);
  if(!(weight>0))break;
  const roundToUnits=value=>Math.round(value*1e8)/1e8;
  const shares=available.map(i=>({i,raw:remaining*weights[i]/weight}));let assigned=0;
  for(const row of shares){const add=Math.min(row.raw,Math.max(0,caps[row.i]-result[row.i]));result[row.i]=roundToUnits(result[row.i]+add);assigned+=add;}
  remaining=roundToUnits(remaining-assigned);
  available=available.filter(i=>caps[i]-result[i]>1e-8);
 }
 if(remaining>1e-7)throw new Error('Temporary QQQ allocation could not be conserved across its sleeves.');
 return result;
}

export function r6TemporaryQqqPosition(raw){
 const ledger=checkedLedger(raw),sleeves=[0,0,0];let shares=0,basis=0,entryValue=0,realized=0,episode=null;
 const closed=[];
 for(const fill of ledger.fills){
  if(fill.side==='buy'){
   if(shares!==0)throw new Error('Temporary QQQ ledger contains a prohibited top-up.');
   episode={id:fill.episodeId,entryDate:fill.sessionDate,entryShares:fill.shares,entryPrice:fill.price,entryReferencePrice:fill.referencePrice,entryCost:fill.shares*fill.price+fill.fee,openedAt:fill.executedAt,exitFills:[],realizedNet:0};
   shares=fill.shares;basis=fill.shares*fill.price+fill.fee;entryValue=fill.shares*fill.price;
   fill.attribution.forEach((row,i)=>{sleeves[i]=row.shares;});
  }else{
   if(!episode||fill.shares>shares)throw new Error('Temporary QQQ sale exceeds the saved temporary lot.');
   const allocated=allocateWeighted(fill.shares,R6_TEMPORARY_QQQ_ATTRIBUTION,sleeves);
   for(let i=0;i<3;i++)sleeves[i]-=allocated[i];
   const avgBasis=basis/shares,cost=avgBasis*fill.shares,proceeds=fill.shares*fill.price-fill.fee,pnl=proceeds-cost;
   basis=round(basis-cost);entryValue=round(entryValue-avgBasis*fill.shares);shares-=fill.shares;realized=round(realized+pnl);
   episode.realizedNet=round(episode.realizedNet+pnl);episode.exitFills.push(fill.id);
   if(!shares){episode.exitDate=fill.sessionDate;episode.completed=true;closed.push(episode);episode=null;basis=0;entryValue=0;sleeves.splice(0,3,0,0,0);}
  }
 }
 return {ledger,shares,basis:round(basis),entryValue:round(entryValue),averageEntry:shares?entryValue/shares:null,realizedNet:realized,
  attributionShares:[...sleeves],open:shares>0,episode,closed};
}

export function r6TemporaryQqqCashFlow(raw){
 const ledger=checkedLedger(raw);
 return round(ledger.fills.reduce((total,fill)=>total+(fill.side==='sell'?1:-1)*fill.shares*fill.price-fill.fee,0));
}

// Overlay the separate QQQ lot on the existing R6 sleeve risk books. The
// historical QQQ contribution is added to each sleeve's existing high-water
// with a conservative upper-bound treatment when peak dates differ. Missing
// prices, sleeve books, or fill references leave the result unverified.
export function r6TemporaryQqqAllocationLoss({ledger:rawLedger,plan,sessions,currentPrices,currentDate}={}){
 const ledger=checkedLedger(rawLedger),ids=['base','cooldown15','sector40'],books=plan?.openingBooks||{},risks=plan?.riskBySleeve||{};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(currentDate||'')||!Array.isArray(sessions)||!currentPrices||typeof currentPrices!=='object')
  return {verified:false,triggered:false,reason:'Verified sleeve books, daily QQQ history, and current marks are required for the existing 12% allocation-loss control.'};
 const marks=new Map(Object.entries(currentPrices).filter(([symbol,row])=>symbol&&row?.adjusted===true&&validPrice(row.open||row.close)).map(([symbol,row])=>[symbol,Number(row.open||row.close)]));
 const rows=[];
 for(const id of ids){
  const book=books[id],risk=risks[id],reference=Number(risk?.operationalRisk?.operationalHighWater??risk?.highWater),limit=Number(C1_FROZEN_OPTIONS[id]?.portfolioDrawdownStopPct);
  if(!book||!Number.isFinite(book.cash)||!book.positions||!validPrice(reference)||!validPrice(limit)||limit>=100)
   return {verified:false,triggered:false,reason:'The complete saved 12% R6 allocation references are unavailable.'};
  let baseEquity=book.cash;
  for(const [symbol,position] of Object.entries(book.positions)){
   const price=marks.get(symbol);
   if(!validShares(position?.shares)||!price)return {verified:false,triggered:false,reason:'A current verified opening mark is missing for an R6 holding.'};
   baseEquity+=position.shares*price;
  }
  rows.push({id,reference,limit,baseEquity,qqqContribution:0,highWaterContribution:0});
 }
 if(!ledger.fills.length)return {verified:true,triggered:false,allocations:rows,limitPct:12};
 const priceRows=new Map();
 for(const session of sessions){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(session?.date||''))return {verified:false,triggered:false,reason:'Historical session dates are incomplete for QQQ allocation-loss verification.'};
  const qqq=(session.prices||[]).filter(row=>row.symbol==='QQQ');
  if(qqq.length>1)return {verified:false,triggered:false,reason:'Duplicate QQQ history rows prevent allocation-loss verification.'};
  if(qqq.length===1)priceRows.set(session.date,qqq[0]);
 }
 const firstDate=ledger.fills[0].sessionDate,sourceDate=plan.sourceSessionDate;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate||''))return {verified:false,triggered:false,reason:'The R6 opening plan source date is unavailable for allocation-loss verification.'};
 const applicable=sessions.filter(session=>session.date>=firstDate&&session.date<=sourceDate);
 if(firstDate<=sourceDate&&(!applicable.length||applicable[0].date!==firstDate||applicable.at(-1).date!==sourceDate||applicable.length!==marketSessionDistance(firstDate,sourceDate)+1)||firstDate>sourceDate&&firstDate!==currentDate)
  return {verified:false,triggered:false,reason:'Complete QQQ history from the first saved temporary fill through the current source session is required.'};
 let fillIndex=0,cash=[0,0,0],held=[0,0,0],scale=[1,1,1];
 const peak=[0,0,0];
 for(const session of applicable){
  const quote=priceRows.get(session.date);
  if(!quote||quote.adjusted!==true||!validPrice(quote.close))return {verified:false,triggered:false,reason:'A dated adjusted QQQ close is missing from the temporary-lot risk history.'};
  while(fillIndex<ledger.fills.length&&ledger.fills[fillIndex].sessionDate<=session.date){
   const fill=ledger.fills[fillIndex++];
   for(const row of fill.attribution){const index=ids.indexOf(row.sleeve),fee=fill.fee*row.shares/fill.shares;
    cash[index]+=(fill.side==='sell'?1:-1)*row.shares*fill.price-fee;
    held[index]+=(fill.side==='sell'?-1:1)*row.shares;
    if(fill.side==='buy')scale[index]=fill.price/fill.referencePrice;
   }
  }
  for(let index=0;index<3;index++){
   if(held[index]<-1e-7)return {verified:false,triggered:false,reason:'Saved QQQ allocation history does not reconcile.'};
   peak[index]=Math.max(peak[index],cash[index]+Math.max(0,held[index])*quote.close*scale[index]);
  }
 }
 while(fillIndex<ledger.fills.length){
  const fill=ledger.fills[fillIndex++];
  if(fill.sessionDate>currentDate)return {verified:false,triggered:false,reason:'A saved QQQ fill is dated after the current session.'};
  for(const row of fill.attribution){const index=ids.indexOf(row.sleeve),fee=fill.fee*row.shares/fill.shares;
   cash[index]+=(fill.side==='sell'?1:-1)*row.shares*fill.price-fee;
   held[index]+=(fill.side==='sell'?-1:1)*row.shares;
   if(fill.side==='buy')scale[index]=fill.price/fill.referencePrice;
  }
 }
 const qqqMark=marks.get('QQQ');
 if(held.some(value=>value>1e-7)&&!qqqMark)return {verified:false,triggered:false,reason:'A current verified QQQ mark is required while the temporary lot is open.'};
 let triggered=false;
 for(let index=0;index<3;index++){
  const contribution=cash[index]+Math.max(0,held[index])*(qqqMark||0)*scale[index];
  peak[index]=Math.max(peak[index],contribution);
  const riskReference=rows[index].reference+Math.max(0,peak[index]);
  const currentEquity=rows[index].baseEquity+contribution,threshold=riskReference*(1-rows[index].limit/100);
  rows[index]={...rows[index],qqqContribution:round(contribution),highWaterContribution:round(Math.max(0,peak[index])),riskReference:round(riskReference),currentEquity:round(currentEquity),threshold:round(threshold),drawdownPct:100*(currentEquity-riskReference)/riskReference,triggered:currentEquity<=threshold};
  triggered=triggered||rows[index].triggered;
 }
 return {verified:true,triggered,allocations:rows,limitPct:12,method:'base-high-water-plus-best-observed-QQQ-contribution-upper-bound'};
}

function planIdentity(fields){
 const value=JSON.stringify(fields);let h=2166136261;for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}return 'r6-qqq-'+(h>>>0).toString(16).padStart(8,'0');
}

// A verified revision to another security must not disable temporary QQQ.
// Stock-plan parity alone does not certify a changed QQQ price basis. Retain
// the original QQQ opening gate for that case and reject incomplete proofs.
function verifiedQqqOpeningBasis(receipt,sourceDate){
 if(receipt?.previousAdjustedClosesUnchanged===true)return true;
 const proof=receipt?.priceBasisReview;
 if(!['c1-verified-opening-price-review-v2','c1-verified-opening-price-review-v3','c1-verified-opening-price-review-v4'].includes(proof?.contract)||
  proof.sourceSessionDate!==sourceDate||!Array.isArray(proof.revisions)||!proof.revisions.length)return false;
 const seen=new Set();
 for(const row of proof.revisions){
  const bar=row?.observedBar,symbol=row?.symbol;
  if(typeof symbol!=='string'||!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||symbol==='QQQ'||seen.has(symbol)||
   !validPrice(row.savedClose)||bar?.date!==sourceDate||!['open','high','low','close'].every(key=>validPrice(bar[key]))||
   bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close)||
   Math.abs(bar.close-row.savedClose)<=1e-8*Math.max(1,bar.close))return false;
  seen.add(symbol);
 }
 return verifiedC1OpeningPriceBasis(receipt);
}

export function buildR6TemporaryQqqReview({account,decision,ledger:rawLedger,priorClose,openingQuote,openingReceipt,openingDate,nextReviewOpeningDate,now=new Date(),stockSalesOutstanding=false,stockActionsOutstanding=false,stockReviewReady=false,coreOrReservedCash=0,allocationRiskEvidence=null,estimatedSlippageBps=2.25,estimatedSaleFeeBps=0.3,newEntriesEnabled=true}={}){
 const ledger=checkedLedger(rawLedger??account?.r6TemporaryQqq),position=r6TemporaryQqqPosition(ledger),clock=easternMarketClock(now),date=typeof openingDate==='string'?openingDate:clock?.key;
 const base={contract:'r6-temporary-qqq-review-v1',status:'blocked',symbol:'QQQ',date,sourceSessionDate:decision?.sourceSessionDate||null,
  nextReviewOpeningDate:nextReviewOpeningDate||null,shares:position.shares,open:position.open,attributionWeights:[...R6_TEMPORARY_QQQ_ATTRIBUTION],brokerageExecutionAuthorized:false,
  ledgerRevision:ledger.revision,lastRecordedFillId:ledger.fills.at(-1)?.id||null,lastRecordedFillSide:ledger.fills.at(-1)?.side||null,
  lastRecordedFillShares:ledger.fills.at(-1)?.shares||null,lastRecordedFill:ledger.fills.at(-1)||null,
  reason:'Current R6 account, market-session, and cash evidence is required.'};
 if(!clock||!isUsMarketSessionDay(date)||clock.key!==date)return {...base,status:'waiting',reason:'The actual exchange session calendar is unavailable.'};
 const reviewClose=typeof nextReviewOpeningDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(nextReviewOpeningDate)?nextReviewOpeningDate:null;
 const saleDate=reviewClose?previousMarketSessionDayLocal(reviewClose):null;
 const closeReached=clock.minutes>=marketSessionCloseMinutes(date),saleDeadline=saleDate&&date===saleDate&&!closeReached;
 if(position.open&&(saleDeadline||saleDate&&date===saleDate&&closeReached||saleDate&&date>saleDate)){
  const action=saleDeadline?'sell-at-close':'overdue-exit';
  const reason=saleDeadline?'Sell the full remaining temporary QQQ lot at this session’s close before the scheduled stock review. Confirm and record the actual fill. No closing fill is assumed.':'The required pre-review QQQ sale was not recorded by the close. The temporary lot remains open. Record any actual sale and keep dependent purchases blocked until cash and position state are synchronized.';
  return {...base,status:'action-required',action,planId:planIdentity([ledger.revision,date,action,position.shares,reviewClose,position.episode?.id]),shares:position.shares,
   deadlineDate:saleDate,nextReviewOpeningDate:reviewClose,reason,openingPriceVerified:false};
 }
 if(decision?.current!==true||decision?.sourceSessionDate!==priorClose?.date||!priorClose||priorClose.adjusted!==true||!validPrice(priorClose.close))return base;
 const quote=openingQuote,quoteTime=Date.parse(quote?.observedAt),quoteValidUntil=Date.parse(quote?.validUntil),currentTime=new Date(now).getTime();
 const openingVerified=quote?.symbol==='QQQ'&&quote.date===date&&quote.adjusted===true&&validPrice(quote.open||quote.price)&&openingReceipt?.membershipCheckedTwice===true&&
  verifiedQqqOpeningBasis(openingReceipt,priorClose.date)&&Number.isFinite(quoteTime)&&quoteTime<=currentTime&&currentTime-quoteTime<120000&&Number.isFinite(quoteValidUntil)&&quoteValidUntil>currentTime;
 const daysToReview=reviewClose?marketSessionDistance(date,reviewClose):null;
 const strategyCash=Number(decision.strategyCash),rawBuyingPower=Number(decision.executableCash),reserved=Number(coreOrReservedCash);
 const cashAfterTemporaryQqq=Number.isFinite(strategyCash)?strategyCash+r6TemporaryQqqCashFlow(ledger):null;
 const availableCash=Number.isFinite(cashAfterTemporaryQqq)&&Number.isFinite(rawBuyingPower)&&validMoney(reserved)?Math.max(0,Math.min(cashAfterTemporaryQqq,rawBuyingPower)-reserved):null;
 const stockBlock=stockSalesOutstanding||stockActionsOutstanding||!stockReviewReady;
 const qqqMark=openingVerified?Number(quote.open||quote.price):priorClose.close;
 const openValue=position.shares*qqqMark,stockValue=(decision.positions||[]).reduce((sum,row)=>{
  const close=[...(row.reviewRules||[])].reverse().find(rule=>rule.closeDate===decision.sourceSessionDate&&validPrice(rule.close))?.close??
   [...(row.reviewRules||[])].reverse().find(rule=>validPrice(rule.close))?.close;
  return sum+(validShares(row.shares)&&validPrice(close)?row.shares*close:0);
 },0);
 const portfolioEquity=Number.isFinite(strategyCash)?strategyCash+stockValue+r6TemporaryQqqCashFlow(ledger)+openValue:null;
 const common={...base,priorClosingEquity:portfolioEquity,priorAvailableCash:availableCash,qqqReferencePrice:qqqMark,
  openMarketValue:round(openValue),realizedNet:position.realizedNet,averageEntry:position.averageEntry,openShares:position.shares,
  estimatedCosts:{slippageBps:estimatedSlippageBps,saleFeeBps:estimatedSaleFeeBps},openingPriceVerified:openingVerified,
  openingObservedAt:openingVerified?quote.observedAt:null,validUntil:openingVerified?new Date(quoteValidUntil).toISOString():null};
 if(position.open){
  const entry=position.averageEntry,reference=Number(position.episode?.entryReferencePrice),actualMark=entry>0&&validPrice(reference)?entry*qqqMark/reference:null,
   lossPct=entry>0&&actualMark!==null?(actualMark/entry-1)*100:null,stop=entry*.90,
   allocationRisk=allocationRiskEvidence?.verified===true?allocationRiskEvidence:null,allocationLoss=allocationRisk?.triggered===true;
  const closeHasPassed=clock.minutes>=marketSessionCloseMinutes(date);
  const saleDeadline=saleDate&&date===saleDate&&!closeHasPassed;
  const overdue=saleDate&&date>saleDate;
  let action=null,reason='Temporary QQQ lot is open and currently inside its recorded risk limits.';
  if(allocationLoss){action=openingVerified?'sell-at-open':'sell-next-open';reason=openingVerified?'The existing 12% R6 sleeve allocation-loss control has triggered after including temporary QQQ. Sell the remaining shares now at the verified regular opening and suspend rotation until the next scheduled review.':'The existing 12% R6 sleeve allocation-loss control has triggered after including temporary QQQ. Sell the remaining shares at the next regular opening and suspend rotation until the next scheduled review.';}
  else if(lossPct!==null&&lossPct<=-10){action=openingVerified?'sell-at-open':'sell-next-open';reason=openingVerified?'The 10% stop from the actual temporary QQQ entry has triggered. Sell the remaining shares now at the verified regular opening.':'The 10% stop from the actual temporary QQQ entry has triggered. Sell the remaining shares at the next regular opening.';}
  else if(saleDeadline){action='sell-at-close';reason='Sell the full remaining temporary QQQ lot at this session’s close before the scheduled stock review. Confirm and record the actual fill. No closing fill is assumed.';}
  else if(overdue||saleDate&&date===saleDate&&closeHasPassed){action='overdue-exit';reason='The required pre-review QQQ sale was not recorded by the close. The temporary lot remains open. Record any actual sale and keep dependent purchases blocked until cash and position state are synchronized.';}
  else if(!allocationRisk)return {...common,status:'blocked',action:null,allocationLossVerified:false,
   reason:allocationRiskEvidence?.reason||'The existing 12% R6 allocation-loss control cannot be verified from the saved sleeve books and QQQ history. No rotation or dependent purchase is authorized.'};
  const planId=action?planIdentity([ledger.revision,date,action,position.shares,reviewClose,position.episode?.id]):null;
  return {...common,status:action?'action-required':'holding',action,planId,shares:position.shares,stopPrice:round(stop),allocationLossTriggered:allocationLoss,
   allocationLossVerified:true,allocationRisk,lossPct,markPrice:actualMark,deadlineDate:saleDate, ...(action?{reason}:{}),...(ledger.rotationSuspendedUntilReviewDate?{rotationSuspendedUntilReviewDate:ledger.rotationSuspendedUntilReviewDate}:{})};
 }
 const stopDate=ledger.stopTriggeredDate,stopSessions=stopDate?(date<=stopDate?0:marketSessionDistance(stopDate,date)):null;
 if(stopDate&&(stopSessions===null||stopSessions<=15))return {...common,status:'blocked',reason:`Temporary QQQ reentry is blocked for 15 trading sessions after the recorded stop on ${stopDate}.`};
 if(ledger.rotationSuspendedUntilReviewDate&&(!reviewClose||date<ledger.rotationSuspendedUntilReviewDate))return {...common,status:'blocked',reason:`Temporary rotation remains suspended until the next scheduled review${ledger.rotationSuspendedUntilReviewDate?` on ${ledger.rotationSuspendedUntilReviewDate}`:''}.`};
 if(newEntriesEnabled!==true)return {...common,status:'blocked',reason:'New temporary QQQ entries are staged until the rollback-compatible QQQ exit release is live.'};
 if(!marketExecutionState(now).isOpen)return {...common,status:'waiting',reason:'A current verified regular-session QQQ opening price and an open regular session are required.'};
 if(!openingVerified){
  const reason=!quote?'The account opening review has not supplied a verified QQQ price.':
   quote.symbol!=='QQQ'||quote.date!==date||quote.adjusted!==true||!validPrice(quote.open||quote.price)?'The QQQ opening price is incomplete or is for the wrong session.':
   !Number.isFinite(quoteTime)||quoteTime>currentTime||currentTime-quoteTime>=120000||!Number.isFinite(quoteValidUntil)||quoteValidUntil<=currentTime?'The QQQ price verification has expired or is not current.':
   openingReceipt?.membershipCheckedTwice!==true?'The opening review has not verified the required market membership.':
   Array.isArray(openingReceipt?.priceBasisReview?.revisions)&&openingReceipt.priceBasisReview.revisions.some(row=>row?.symbol==='QQQ')?'QQQ’s own prior closing price changed. Its price basis must be reconciled before temporary entry.':
   'The opening price-basis verification is incomplete. Temporary QQQ entry remains blocked.';
  return {...common,status:'waiting',reason};
 }
 if(!reviewClose)return {...common,status:'blocked',reason:'The next sealed stock-review opening date could not be verified.'};
 if(daysToReview===0||daysToReview===1)return {...common,status:'blocked',reason:daysToReview===0?'Temporary QQQ entry is not allowed on a scheduled stock-review day.':'Temporary QQQ entry is skipped on the session immediately before a scheduled stock review.'};
 if(stockBlock)return {...common,status:'blocked',reason:'Required stock actions or stock opening checks take priority. Temporary QQQ entry is blocked until those checks are complete.'};
 if(!(availableCash>0)||!Number.isFinite(portfolioEquity)||portfolioEquity<=0)return {...common,status:'blocked',reason:'Current verified R6 cash and equity are unavailable.'};
 if(availableCash/portfolioEquity<0.25)return {...common,status:'blocked',reason:'Verified available R6 cash is below 25% of prior closing equity.'};
 const cashCap=Math.min(portfolioEquity/3,availableCash-portfolioEquity*.10),fillPrice=Number(quote.open||quote.price),costRate=Math.max(0,estimatedSlippageBps)/10000;
 const shares=Math.floor(cashCap/(fillPrice*(1+costRate)));
 if(shares<1)return {...common,status:'blocked',reason:'After the one-third allocation cap, 10% cash buffer, and estimated transaction costs, fewer than one QQQ share is affordable.'};
 const estimatedCost=round(shares*fillPrice*(1+costRate));
 if(estimatedCost>cashCap+0.00001||availableCash-estimatedCost<portfolioEquity*.10-0.00001)return {...common,status:'blocked',reason:'Whole-share QQQ sizing does not preserve the required 10% cash buffer after estimated costs.'};
 const planId=planIdentity([ledger.revision,date,decision.sourceSessionDate,reviewClose,shares,fillPrice,openingReceipt?.observedAt,availableCash,portfolioEquity]);
 return {...common,status:'actionable',action:'buy-at-open',planId,shares,estimatedPrice:fillPrice,estimatedSpend:estimatedCost,
  maxSpend:round(cashCap),cashBufferAfter:round(availableCash-estimatedCost),validUntil:new Date(quoteValidUntil).toISOString(),
  reason:'One temporary QQQ position is eligible after the verified close and current opening checks. Confirm current brokerage buying power and manually execute only if the actual price and costs remain within the displayed cap.'};
}

function previousMarketSessionDayLocal(key){
 const d=new Date(`${key}T00:00:00.000Z`);for(let i=1;i<=10;i++){const next=new Date(d);next.setUTCDate(d.getUTCDate()-i);const date=next.toISOString().slice(0,10);if(isUsMarketSessionDay(date))return date;}return null;
}

export function recordR6TemporaryQqqFill({account,ticket,review,expectedRevision,ownerConfirmedSale=false,now=new Date()}={}){
 const ledger=checkedLedger(account.r6TemporaryQqq),existing=ledger.fills.find(fill=>fill.id===ticket?.id);
 if(existing){const same=['id','planId','symbol','side','shares','price','fee','executedAt'].every(key=>existing[key]===ticket?.[key])&&
   (ticket.exitTrigger===undefined||existing.exitTrigger===ticket.exitTrigger)&&
   (ticket.nextReviewOpeningDate===undefined||existing.nextReviewOpeningDate===ticket.nextReviewOpeningDate);if(!same)throw new Error('That QQQ fill reference is already saved with different details. Check the saved receipt before trying again.');return account;}
 if(account?.revision!==expectedRevision)throw new Error('Account changed; refresh the temporary QQQ review before recording a fill.');
 const at=new Date(ticket?.executedAt),clock=easternMarketClock(at),nowClock=easternMarketClock(now);
 const ownerSale=ticket?.side==='sell'&&ownerConfirmedSale===true,validReview=review?.contract==='r6-temporary-qqq-review-v1'&&['actionable','action-required'].includes(review.status)&&ticket?.planId===review.planId&&ticket.side===(review.action==='buy-at-open'?'buy':'sell');
 if(ticket?.symbol!=='QQQ'||!['buy','sell'].includes(ticket.side)||!validShares(ticket.shares)||!validPrice(ticket.price)||!validMoney(ticket.fee)||typeof ticket.id!=='string'||!ticket.id||!Number.isFinite(at.getTime())||at>now||clock?.key!==nowClock?.key||!clock?.isSessionDay||clock.minutes<570||clock.minutes>marketSessionCloseMinutes(clock.key)||clock.minutes===marketSessionCloseMinutes(clock.key)&&ticket.side==='buy'||
   ticket.side==='buy'&&(!validReview||!validShares(review.shares)||ticket.shares>review.shares||clock.key!==review.openingDate&&clock.key!==review.date)||
   ticket.side==='sell'&&!ownerSale&&(!validReview||!validShares(review.shares)||ticket.shares>review.shares||clock.key!==review.openingDate&&clock.key!==review.date)||
   ownerSale&&(!/^r6-qqq-[a-f0-9]{8}$/.test(ticket.planId||'')||!['allocation-loss','ten-percent-stop','pre-review-close','owner-confirmed-sale'].includes(ticket.exitTrigger)||
    ticket.nextReviewOpeningDate!==undefined&&!/^\d{4}-\d{2}-\d{2}$/.test(ticket.nextReviewOpeningDate)))
  throw new Error('Enter the actual regular-session QQQ fill shown in the current verified temporary QQQ review.');
 if(!ownerSale&&['buy-at-open','sell-at-open'].includes(review.action)){
  const observed=Date.parse(review.openingObservedAt),validUntil=Date.parse(review.validUntil);
  if(review.openingPriceVerified!==true||!Number.isFinite(observed)||!Number.isFinite(validUntil)||at.getTime()<observed-120000||at.getTime()>validUntil)
   throw new Error('An opening QQQ fill requires a still-valid verified regular-session opening review.');
 }
 const position=r6TemporaryQqqPosition(ledger);
 const lastExecuted=ledger.fills.at(-1)?.executedAt;
 if(lastExecuted&&at.getTime()<Date.parse(lastExecuted))throw new Error('A QQQ fill cannot be inserted before a later saved QQQ fill. Use the account reconciliation path for out-of-order history.');
 if(ticket.side==='buy'&&position.shares>0)throw new Error('Temporary QQQ cannot be topped up while a lot remains open.');
 if(ticket.side==='sell'&&(!position.shares||ticket.shares>position.shares))throw new Error('The QQQ sale exceeds the verified shares in the temporary lot.');
 const attribution=ticket.side==='buy'?allocateWeighted(ticket.shares):allocateWeighted(ticket.shares,R6_TEMPORARY_QQQ_ATTRIBUTION,position.attributionShares);
 if(attribution.reduce((sum,n)=>sum+n,0)!==ticket.shares)throw new Error('The QQQ fill could not be attributed to the 25/50/25 allocation.');
 const fill={id:ticket.id,planId:ticket.planId,episodeId:ticket.side==='buy'?ticket.id:position.episode.id,symbol:'QQQ',side:ticket.side,shares:ticket.shares,price:ticket.price,fee:ticket.fee,
  ...(ticket.side==='sell'?{exitTrigger:ticket.exitTrigger||review?.action||'owner-confirmed-sale',...(ticket.nextReviewOpeningDate?{nextReviewOpeningDate:ticket.nextReviewOpeningDate}:{})}:{}),
  ...(ticket.side==='buy'?{referencePrice:review.qqqReferencePrice}:{}),
  executedAt:at.toISOString(),sessionDate:clock.key,attribution:attribution.map((shares,index)=>({sleeve:['base','cooldown15','sector40'][index],shares})),recordedAt:new Date(now).toISOString()};
 const adjustedSaleMark=ticket.side==='sell'&&validPrice(position.episode?.entryReferencePrice)?position.averageEntry*ticket.price/position.episode.entryReferencePrice:null;
 const stopTriggered=ticket.side==='sell'&&(Number.isFinite(review?.lossPct)&&review.lossPct<=-10||ticket.exitTrigger==='ten-percent-stop'||adjustedSaleMark!==null&&adjustedSaleMark<=position.averageEntry*.90);
 const allocationLoss=ticket.side==='sell'&&(review?.allocationLossTriggered===true||ticket.exitTrigger==='allocation-loss');
 const nextReview=review?.nextReviewOpeningDate||ticket.nextReviewOpeningDate;
 const nextLedger={...ledger,revision:ledger.revision+1,fills:[...ledger.fills,fill],...(stopTriggered?{stopTriggeredDate:clock.key}:{}),...(allocationLoss&&/^\d{4}-\d{2}-\d{2}$/.test(nextReview||'')?{rotationSuspendedUntilReviewDate:nextReview}:{})};
 const next={...account,revision:account.revision+1,r6TemporaryQqq:nextLedger};
 r6TemporaryQqqPosition(nextLedger);
 return next;
}
