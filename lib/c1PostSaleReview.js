// An exact saved ticket is a receipt, never permission to buy. Only the
// normal authenticated opening review can supply new manual instructions.
import {readC1OpeningReview} from './c1OpeningReviewRead';
import {marketExecutionState} from './marketSession';
import {c1ManualReviewCurrent} from './c1ManualRecommendations';

const saved=(session,ticket)=>session?.tickets?.some(row=>
  row.id===ticket.id&&JSON.stringify(row)===JSON.stringify(ticket));
const basis=view=>view.actionVersion?view.completedDecision:view.decision;
function pendingSales({plan,fills,withheldSaleOrderIds=[]}){
  const orders=plan.orders;
  const byId=new Map(orders.map(o=>[o.id,o]));
  return orders.some(order=>{
    if(order.side!=='sell'||order.condition||order.reason==='owner-discretionary-exit'||withheldSaleOrderIds.includes(order.id))return false;
    let remaining=order.shares;
    let held=plan.openingBooks[order.sleeve].positions[order.symbol]?.shares||0;
    for(const fill of fills){
      if(fill.orderId===order.id)remaining-=fill.shares;
      if(fill.symbol===order.symbol&&byId.get(fill.orderId)?.sleeve===order.sleeve)
        held+=fill.side==='buy'?fill.shares:-fill.shares;
    }
    return remaining>0&&held>0;
  });
}

export async function reviewAfterR6Sale({view,ticket,key,isCurrent,notice,accept,read=readC1OpeningReview,clock=()=>new Date()}){
  if(ticket?.side!=='sell'||view?.decision?.weeklyPolicy?.contract!=='c1-r6-feasible-weekly-retain-six-v1')return;
  const unavailable=()=>notice('unavailable','Sale saved. R6 could not verify the new review. Use Reload to retry. Do not enter this sale again.');
  try{
    if(!isCurrent())return;
    const session=view.intradaySession,prior=basis(view),market=marketExecutionState(clock());
    if(!saved(session,ticket)||!prior?.decisionId||session.revision!==prior.revision)return unavailable();
    if(session.afterClose||!market.isOpen||market.sessionDay!==session.date)
      return notice('closed','Sale saved. The regular session for this trade is closed.');
    if(pendingSales(session))return notice('waiting','Sale saved. R6 will check for purchases after the remaining required sales or trims are recorded.');
    if(!prior.current||session.recordingBlockedReason)return unavailable();
    if(view.decision.weeklyPolicy.status==='OFF_CYCLE')
      return notice('off-cycle','Sale saved. Purchases wait for the next scheduled R6 review.');
    notice('checking','Sale saved. R6 is checking for purchases. You can continue recording fills.');
    const {response,execution}=await read(key,isCurrent,undefined,{deferTradeHistory:true});
    if(!isCurrent())return;
    if(!response.ok||!execution?.decision)return unavailable();
    const current=basis(execution),review=execution.manualRecommendations,plan=execution.openingPlan;
    if(current?.revision!==prior.revision||current.decisionId!==prior.decisionId||
       current.sourceSessionDate!==prior.sourceSessionDate||execution.decision.revision!==prior.revision||
       execution.intradaySession?.date!==session.date||execution.intradaySession.revision!==session.revision||
       !saved(execution.intradaySession,ticket))return unavailable();
    if(execution.openingError||plan?.providerVerified!==true||plan.date!==session.date||
       !c1ManualReviewCurrent(review,execution.decision,clock())||!Array.isArray(review.orders))return unavailable();
    const buys=review.orders.some(o=>o.side==='buy'&&!o.condition);
    const sells=review.orders.some(o=>o.side==='sell'&&!o.condition);
    if(buys&&(sells||execution.decision.brokerageCashCurrent!==true))return unavailable();
    accept(execution,response);
    if(sells)return notice('waiting','Sale saved. Required sales or trims remain. Review Opportunities.');
    notice('complete',buys?'Sale saved. R6 returned purchase recommendations. Check Opportunities for current instructions.':
      'Sale saved. R6 completed the review with no purchase recommendations.');
  }catch{
    // The financial operation is already complete. Never propagate a review
    // failure to the recorder or retry a trade submission.
    if(isCurrent())unavailable();
  }
}
