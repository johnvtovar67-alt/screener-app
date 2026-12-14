// Browser-safe default path. Only the authenticated server request installs a
// reader and registers its own object; serialized account fields are not proof.
import {C1_R6_ORDINARY_EXITS} from './c1WeeklyPolicy';
let readContext=null;
const contexts=new WeakSet();
export function installC1WeeklyContextReader(reader){
 if(typeof reader!=='function'||readContext&&readContext!==reader)throw new Error('One server weekly context reader required');
 readContext=reader;
}
export function registerC1WeeklyContext(context){
 if(!context||typeof context!=='object')throw new Error('Private weekly request context required');
 contexts.add(context);return context;
}
export function currentC1WeeklyContext(){const value=readContext?.();return value&&contexts.has(value)?value:null;}
export function assertC1FirstSourceFillTime({plan,ticket,orders}={}){
 const context=currentC1WeeklyContext(),admission=context?.firstAdmission||context?.account?.firstR6SourceAdmission;
 if(!admission||!orders?.some(order=>order.fullWeeklyPurchase?.FIntent?.sourceDate===admission.sourceDate||order.fullWeeklySale&&plan.sourceSessionDate===admission.sourceDate))return;
 const binding=context.account.weeklyState?.sourceBindings?.find(row=>row.firstSelectionSourceSHA256===admission.sourceSHA256||row.certificateSHA256===admission.sourceSHA256)||context.sourceViews.bindings.find(row=>row.firstSelectionSourceSHA256===admission.sourceSHA256||row.certificateSHA256===admission.sourceSHA256);
 const floor=Math.max(Date.parse(binding?.availableAt),Date.parse(admission.admittedAt));
 if(!Number.isFinite(floor)||Date.parse(ticket.executedAt)<floor)throw new Error('The actual trade time precedes this weekly instruction\'s first availability; use its original recording evidence.');
}
export function c1WeeklyConsumer(module,name){
 const context=currentC1WeeklyContext();if(!context)return null;
 const consumer=context.consumers?.[module]?.[name];if(typeof consumer!=='function')throw new Error('Weekly consumer is not initialized: '+module+'.'+name);
 return consumer;
}
export function c1WeeklyPolicyApplies(date){const context=currentC1WeeklyContext();return Boolean(context&&typeof date==='string'&&date>=context.activation.effectiveOpeningDate);}
export function c1WeeklySourceApplies(date){const context=currentC1WeeklyContext();return Boolean(context&&typeof date==='string'&&date>=context.activation.sourceDate);}
export function bindC1WeeklyOpening(opening){const context=currentC1WeeklyContext();if(context&&opening?.date>=context.activation.effectiveOpeningDate)context.bindOpening(opening);return opening;}
export function admitC1WeeklyOpening(plan){const context=currentC1WeeklyContext();if(context)context.admitOpening(plan);return plan;}
export function captureC1WeeklyCompletedAccount(account,book,now,evaluate){const context=currentC1WeeklyContext();if(context){context.account=account;const date=account.records.at(-1)?.date;
 if(date&&date>=context.activation.sourceDate&&context.isScheduled(date))evaluate({account,book,now});}return account;}
export function decorateC1WeeklyAccountPolicy(policy){const context=currentC1WeeklyContext();return context&&policy?.date>=context.activation.effectiveOpeningDate?context.decoratePolicy(policy):policy;}
export function bindC1WeeklyActualAccount(account){const context=currentC1WeeklyContext();if(context)context.account=account;return account;}
export function c1WeeklyFinancialPreview(action){const context=currentC1WeeklyContext();if(!context)return action();const prior=context.account;
 context.captureSuppressed=(context.captureSuppressed||0)+1;
 try{return action();}finally{context.captureSuppressed--;context.account=prior;}}
export function hasC1WeeklyRecordedSales(activity,stopsOnly=false){const context=currentC1WeeklyContext();if(!context||!activity?.plan||activity.date<context.activation.effectiveOpeningDate)return false;context.verifyConstruction(activity.plan);
 // A filled protective order is an actual sale. Its original quantities
 // must be reconciled against the pre-sale books, even with a cash journal.
 if(activity.fills.some(fill=>fill.side==='sell'&&activity.plan.orders.some(order=>order.id===fill.orderId&&
    order.side==='sell'&&order.symbol===fill.symbol&&order.condition==='stop-triggered')))return true;
 return !stopsOnly&&activity.fills.some(fill=>activity.plan.orders.some(order=>order.id===fill.orderId&&!order.condition&&
  (fill.side==='sell'||fill.side==='buy'&&order.fullWeeklyPurchase&&order.reason==='recorded-issued-buy'&&context.verifiedWeeklyBuyReason(activity.plan,order))));}

// A previously stored ordinary instruction is no longer CURRENT R6 policy,
// but an owner-entered actual fill can still reconcile against that exact
// original offer. Never synthesize issuance from holdings or a new forecast.
export function recordC1WeeklyPriorOrdinarySale({account,plan,ticket,expectedRevision,now,record}={}){
 const context=currentC1WeeklyContext(),activity=account?.intradayActivity,proof=activity?.entryPlanEvidence||activity?.plan;
 if(!context||ticket?.side!=='sell'||ticket.recordingReason||ticket.saleSelection?.kind!=='planned'||!proof||proof.providerVerified!==true||proof.recordingOnly===true||
  !(Date.parse(proof.observedAt)<Date.parse(context.activation.selectedAt))||activity.date!==plan.date||proof.sourceSessionDate!==plan.sourceSessionDate)return null;
 const reasons=new Set(C1_R6_ORDINARY_EXITS);
 const ids=new Set(ticket.saleSelection.orderIds||[]),offers=proof.orders.filter(order=>ids.has(order.id));
 if(!offers.length||offers.length!==ids.size||offers.some(order=>order.symbol!==ticket.symbol||order.side!=='sell'||order.condition||!reasons.has(order.reason)||order.fullWeeklySale))return null;
 const originals=new Map(offers.map(order=>[order.id,order])),orders=activity.plan.orders.map(order=>originals.has(order.id)?originals.get(order.id):order);
 for(const order of offers)if(!orders.some(row=>row.id===order.id))orders.push(order);
 const recordingPlan={...activity.plan,orders};
 return record({account:{...account,intradayActivity:{...activity,entryPlanEvidence:activity.entryPlanEvidence||proof,plan:recordingPlan}},plan:recordingPlan,ticket,expectedRevision,now});
}
