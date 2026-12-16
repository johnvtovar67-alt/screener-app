import {R6_RECOVERY_ENTRY} from './c1R6Trend';
import {currentC1WeeklyContext} from './c1WeeklyDispatch';
import {c1WeeklyNativeQuoteValid} from './c1WeeklySource';
import {readC1CurrentEventEvidence} from './c1CurrentEventEvidence';
import {C1_R6_REFERENCE_COST} from './c1WeeklyPolicy';
import {C1_FROZEN_OPTIONS} from './c1FrozenOptions';
import {readC1VerifiedIntradayQuote} from './c1RecentMomentumLivePolicy';
import {marketExecutionState} from './marketSession';
import {verifiedC1OpeningPriceBasis} from './c1OpeningPriceBasis';
import {capC1ExecutionCash} from './c1ExecutionCashAuthority';
import {applyC1AccountActionsToPlan} from './c1AccountActions';

// The normal projection and execution gates have already fixed the maximum
// for each individual order. The intraday pass may only reduce those amounts.
// Neither the original opening, the dated plan nor earlier fills are repriced.
export function capR6RecoveryExecution({plan,opening,account,decision,now}){
 if(plan.sourceSessionDate!==R6_RECOVERY_ENTRY.source||plan.date!==R6_RECOVERY_ENTRY.opening||
    !plan.orders.some(o=>o.side==='buy'))return plan;
 const quotes=new Map();
 function quote(symbol){
  if(!quotes.has(symbol)){
   const q=readC1VerifiedIntradayQuote({opening,symbol,sourceSessionDate:plan.sourceSessionDate,
    now,current:decision.current,priceBasisVerified:verifiedC1OpeningPriceBasis(opening?.receipt)});
   quotes.set(symbol,q&&marketExecutionState(new Date(q.observedAt)).isOpen&&
    Date.parse(q.observedAt)+120000>now.getTime()?q:null);
  }
  return quotes.get(symbol);
 }
 const exposure=plan.accountExposure,holdings=[],limits=new Map();
 let complete=plan.providerVerified===true&&Boolean(exposure),maxSectorValue=0;
 const owned=new Map();
 for(const [id,book] of Object.entries(plan.openingBooks)){
  const cfg=C1_FROZEN_OPTIONS[id],sectors=new Map();
  let equity=book.cash;
  for(const [symbol,position] of Object.entries(book.positions)){
   if(!position.shares)continue;
   const q=quote(symbol),meta=exposure?.candidates?.[symbol];
   if(!q||!meta?.sector||!meta.issuer){complete=false;continue;}
   const value=position.shares*q.price;
   equity+=value;
   sectors.set(meta.sector,(sectors.get(meta.sector)||0)+value);
   owned.set(symbol,(owned.get(symbol)||0)+position.shares);
  }
  if(!cfg||!Number.isFinite(equity)){complete=false;continue;}
  maxSectorValue+=equity*cfg.maxSectorPct;
  limits.set(id,{equity,sectors,values:new Map()});
 }
 for(const [symbol,shares] of owned)
  holdings.push({...exposure.candidates[symbol],symbol,shares,price:quote(symbol).price});
 // New positions and increases use the same extension test. Compare
 // current trade prices with the sealed source in the same trading units.
 const frame=currentC1WeeklyContext()?.sourceViews?.native?.find(row=>row.date===plan.sourceSessionDate);
 function currentBlock(symbol,q,cfg){
  const refs=frame?.prices.filter(row=>row.symbol===symbol);
  const ref=refs?.length===1?refs[0]:null;
  if(!q||!cfg||!c1WeeklyNativeQuoteValid(ref,plan.sourceSessionDate)||ref.nativeUnitsQualified!==true)
   return 'missing-opening-price';
  if(q.price<cfg.minimumPrice||(q.price-ref.close)/ref.close*100>cfg.maxEntryGapPct)return 'entry-gap-limit';
  const events=opening.currentEventEvidence?.filter(e=>e.symbol===symbol);
  const state=events?.length===1?readC1CurrentEventEvidence(events[0],now):'UNVERIFIED';
  return state==='VERIFIED_CLEAR'?null:state==='VERIFIED_BLOCKED'?'current-material-event-block':'event-verification-unavailable';
 }
 const priced=[],dropped=[],originals=new Map();
 for(const order of plan.orders){
  if(order.side!=='buy'){priced.push(order);continue;}
  const {symbol,sleeve}=order,q=quote(symbol),cfg=C1_FROZEN_OPTIONS[sleeve],limit=limits.get(sleeve);
  const sector=exposure?.candidates?.[symbol]?.sector;
  const failure=currentBlock(symbol,q,cfg);
  let shares=0;
  if(!failure&&complete&&limit&&sector){
   const price=q.price*(1+C1_R6_REFERENCE_COST.slippageBpsPerSide/10000);
   const held=plan.openingBooks[sleeve].positions[symbol]?.shares||0;
   const position=limit.values.get(symbol)??held*q.price;
   const sectorValue=limit.sectors.get(sector)||0;
   const room=Math.min(limit.equity*cfg.buyMaxPositionPct-position,limit.equity*cfg.maxSectorPct-sectorValue);
   shares=Math.min(order.shares,Math.floor(Math.max(0,room)/price+1e-9));
   if(shares>0){
    limit.values.set(symbol,position+shares*price);
    limit.sectors.set(sector,sectorValue+shares*price);
    originals.set(order.id,order);
    priced.push({...order,shares,estimatedPrice:price,executionQuote:q.price,executionQuoteAt:q.observedAt});
   }
  }
  if(shares<order.shares)dropped.push({...order,shares:order.shares-shares,
   blockReason:failure||(complete&&limit&&sector?'account-concentration-limit':'account-exposure-unverified')});
 }
 // Reuse the same cross-allocation, issuer, sector, cash and stop limits.
 // Do not credit sales or restore any rejected quantity when a quote falls.
 const checked=capC1ExecutionCash({account,now,strategyCash:decision.strategyCash??decision.actualCash,
  decisionId:decision.decisionId,activeExitSymbols:decision.activeExitSymbols,
  plan:{...plan,orders:priced,projectedBooks:null,
   accountExposure:complete?{...exposure,holdings,maxSectorValue:Math.min(maxSectorValue,exposure.maxSectorValue)}:exposure}});
 let expires=Date.parse(plan.quoteValidUntil);
 const orders=checked.orders.map(order=>{
  if(order.side!=='buy')return order;
  const prior=originals.get(order.id);
  if(!prior||prior.symbol!==order.symbol||prior.sleeve!==order.sleeve||order.shares>prior.shares)
   throw new Error('Recovery execution exceeded the original order');
  expires=Math.min(expires,Date.parse(order.executionQuoteAt)+120000);
  return {...order,estimatedPrice:prior.estimatedPrice,executionEstimatedPrice:order.estimatedPrice};
 });
 if(orders.some(o=>o.side==='buy'))for(const symbol of owned.keys())
  expires=Math.min(expires,Date.parse(quote(symbol).observedAt)+120000);
 return applyC1AccountActionsToPlan({...checked,orders,accountExposure:plan.accountExposure,
  quoteValidUntil:Number.isFinite(expires)?new Date(expires).toISOString():plan.quoteValidUntil,
  cashBlockedOrders:[...(plan.cashBlockedOrders||[]),...(checked.cashBlockedOrders||[])],
  actionBlockedOrders:[...(checked.actionBlockedOrders||[]),...dropped],
  entryReviews:[...(checked.entryReviews||[]),...dropped.map(o=>({sleeve:o.sleeve,symbol:o.symbol,reason:o.blockReason}))]});
}
