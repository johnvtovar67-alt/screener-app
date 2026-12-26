import {easternMarketClock} from './marketSession';
import {r6TemporaryQqqCashFlow} from './r6TemporaryQqq';

export const C1_BROKERAGE_CASH_SOURCE='manual-broker-balance';
export const C1_CORE_CASH_REVIEW_REASON='Update brokerage cash after the Core holding change before a new C1 purchase.';
// Server-captured new execution plans use real brokerage funding. Legacy
// plans retain their original nonnegative sleeve-cash validation on replay.
export const C1_PURCHASE_FUNDING_POLICY='brokerage-cash-only-v1';
export function isC1BrokerageCashBalance(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return false;
 const cents=value*100;
 return Number.isSafeInteger(Math.round(cents))&&Math.round(cents)/100===value;
}

// A manual balance authorizes purchases only on the Eastern calendar date on
// which it was observed. Overnight cash can change outside C1, so it must be
// confirmed again on the next date. Missing/invalid observations fail closed.
// Posted C1 fills after that observation adjust the execution balance, never
// the persisted metadata or the strategy ledger. A later manual observation
// already includes earlier fills and must not count their proceeds twice.
function recordedCashAvailability({strategyCash,brokerageCash,records=[],intradayActivity,additionalFills=[],now=new Date()}={}){
 const base={strategyCash,actualCash:strategyCash,brokerageCash:null,executableCash:0,brokerageCashCurrent:false,
  brokerageCashObservedAt:brokerageCash?.observedAt||null,brokerageCashStatus:'missing',
  brokerageCashReason:'Update Brokerage Cash with the current broker balance before a new C1 purchase.'};
 if(brokerageCash==null)return base;
 const observed=Date.parse(brokerageCash.observedAt),time=new Date(now).getTime(),clock=easternMarketClock(now),observedClock=easternMarketClock(brokerageCash.observedAt);
 if(brokerageCash.source!==C1_BROKERAGE_CASH_SOURCE||!isC1BrokerageCashBalance(brokerageCash.balance)||!Number.isFinite(observed)||!Number.isFinite(time)||observed>time||!clock||!observedClock)
  return {...base,brokerageCashStatus:'invalid',brokerageCashReason:'The brokerage cash observation is invalid. Update Brokerage Cash before a new C1 purchase.'};
 const fills=[...records.flatMap(record=>record.fills||[]),...(intradayActivity?.fills||[]),...additionalFills],seen=new Map();
 let delta=0;
 for(const fill of fills){
  const executed=Date.parse(fill.executedAt);
  if(!Number.isFinite(executed)||executed<=observed||executed>time)continue;
  if(seen.has(fill.id)){
   if(JSON.stringify(seen.get(fill.id))!==JSON.stringify(fill))return {...base,brokerageCashStatus:'invalid',brokerageCashReason:'Conflicting recorded cash activity requires an account refresh.'};
   continue;
  }
  if(typeof fill.id!=='string'||!fill.id||!['buy','sell'].includes(fill.side)||!Number.isSafeInteger(fill.shares)||fill.shares<=0||!Number.isFinite(fill.price)||fill.price<=0||!Number.isFinite(fill.fee)||fill.fee<0)
   return {...base,brokerageCashStatus:'invalid',brokerageCashReason:'Recorded cash activity requires an account refresh.'};
  delta+=(fill.side==='sell'?1:-1)*fill.shares*fill.price-fill.fee;
  seen.set(fill.id,fill);
 }
 const balance=Math.round((brokerageCash.balance+delta)*100)/100,current=clock.key===observedClock.key&&balance>=0;
 if(balance<0)return {...base,brokerageCash:balance,brokerageCashStatus:'invalid',brokerageCashReason:'Recorded purchases exceed the observed brokerage cash. Update Brokerage Cash before a new purchase.'};
 return {...base,brokerageCash:balance,brokerageCashCurrent:current,brokerageCashStatus:current?'current':'stale',
  executableCash:current?balance:0,
  brokerageCashReason:current?null:'Brokerage cash is from an earlier Eastern date. Update Brokerage Cash before a new C1 purchase.'};
}

// Corrected accounts have one current cash source. The old residual is retained
// only as audit evidence; it cannot become another current/spendable balance.
export function c1CashAvailability(input={}){
 const value=recordedCashAvailability(input);
 if(input.brokerCashAuthority!==true)return value;
 return {...value,recordedLedgerCash:value.strategyCash,strategyCash:value.brokerageCash,
  actualCash:value.brokerageCash,currentCashSource:'confirmed-brokerage-balance'};
}

export function c1AccountCashAvailability({account,strategyCash,now=new Date()}={}){
 let qqqCash=0;try{qqqCash=r6TemporaryQqqCashFlow(account?.r6TemporaryQqq);}catch{return {strategyCash,actualCash:strategyCash,brokerageCash:null,executableCash:0,brokerageCashCurrent:false,
  brokerageCashObservedAt:account?.brokerageCash?.observedAt||null,brokerageCashStatus:'temporary-qqq-integrity-review',brokerageCashReason:'Temporary QQQ history failed its integrity check. No new purchase is authorized until the account is reconciled.'};}
 // Preserve the existing no-QQQ cash path exactly. QQQ ledger cash is added
 // only after at least one actual temporary-lot fill exists.
 const hasQqqFills=Array.isArray(account?.r6TemporaryQqq?.fills)&&account.r6TemporaryQqq.fills.length>0;
 const adjustedStrategyCash=hasQqqFills&&Number.isFinite(strategyCash)?Math.round((strategyCash+qqqCash)*100)/100:strategyCash;
 const value=c1CashAvailability({strategyCash:adjustedStrategyCash,brokerageCash:account?.brokerageCash,records:account?.records,intradayActivity:account?.intradayActivity,
  additionalFills:account?.r6TemporaryQqq?.fills||[],now,
  brokerCashAuthority:Array.isArray(account?.cashAccountingCorrections)&&account.cashAccountingCorrections.length>0});
 const coreReview=account?.coreCashObservationRequired,observed=Date.parse(account?.brokerageCash?.observedAt),time=new Date(now).getTime(),
  coreBlocked=coreReview===true||Array.isArray(coreReview)&&coreReview.some(at=>{const changed=Date.parse(at);return changed>=observed&&changed<=time;});
 return coreBlocked?{...value,brokerageCashCurrent:false,executableCash:0,brokerageCashStatus:'Core-activity-review',
  brokerageCashReason:C1_CORE_CASH_REVIEW_REASON}:value;
}

// Validate new accounting facts against the observed cash at each buy time.
// Recorded sales can fund a later buy; proposed or later sales cannot. Existing
// fills later than a backdated buy are excluded from its brokerage balance,
// so entering trades out of order cannot borrow proceeds from the future.
export function assertC1NewBuyCash({account,strategyCash,fills=[],now=new Date()}={}){
 if(!fills.some(fill=>fill.side==='buy'))return;
 const prior=[...new Map([...(account.records||[]).flatMap(record=>record.fills||[]),...(account.intradayActivity?.fills||[])].map(fill=>[fill.id,fill])).values()];
 const seen=new Map(prior.map(fill=>[fill.id,fill])),ordered=[...fills].sort((a,b)=>Date.parse(a.executedAt)-Date.parse(b.executedAt));
 const cashDelta=fill=>(fill.side==='sell'?1:-1)*fill.shares*fill.price-fill.fee;
 let addedBroker=0;
 const observed=Date.parse(account.brokerageCash?.observedAt);
 for(const fill of ordered){
  if(seen.has(fill.id)){
   if(JSON.stringify(seen.get(fill.id))!==JSON.stringify(fill))throw new Error('Conflicting actual fill ID');
   continue;
  }
  const executed=Date.parse(fill.executedAt);
  if(!Number.isFinite(executed)||executed>new Date(now).getTime())throw new Error('Valid actual execution time required');
  if(!['buy','sell'].includes(fill.side)||!Number.isSafeInteger(fill.shares)||fill.shares<=0||!Number.isFinite(fill.price)||fill.price<=0||!Number.isFinite(fill.fee)||fill.fee<0)throw new Error('Actual quantity, execution price and fee required');
  if(fill.side==='buy'){
   const cash=c1AccountCashAvailability({account,strategyCash,now:new Date(executed)});
   if(!cash.brokerageCashCurrent)throw new Error(cash.brokerageCashReason);
   const brokerBefore=cash.brokerageCash+addedBroker,cost=fill.shares*fill.price+fill.fee;
   if(!Number.isFinite(cost)||cost<0||cost>Math.max(0,brokerBefore)+1e-7)throw new Error('New C1 purchase exceeds available brokerage cash');
  }
  const delta=cashDelta(fill);
  if(executed>observed)addedBroker+=delta;
  seen.set(fill.id,fill);
 }
}
