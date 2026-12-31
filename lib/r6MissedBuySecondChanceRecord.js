import {validateR6MissedBuySecondChanceIntent} from './r6MissedBuySecondChance';

const positive=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
const whole=value=>Number.isSafeInteger(value)&&value>0;
const day=value=>typeof value==='string'&&/^\\d{4}-\\d{2}-\\d{2}$/.test(value)&&Number.isFinite(Date.parse(value));

export function buildR6MissedBuySecondChanceRecordingPlan({openingPlan,intent,decision,now=new Date()}={}){
 if(!openingPlan||openingPlan.contract!=='c1-actual-account-opening-plan-v1'||openingPlan.providerVerified!==true||
    !day(openingPlan.date)||!day(openingPlan.sourceSessionDate)||!intent||intent.state!=='MANUAL_ONLY'||
    intent.tradeAuthorized!==false||intent.recordingOnly!==true||intent.laterReviewDate!==openingPlan.date||
    intent.accountRevision!==decision?.revision||intent.sourceSessionDate&&intent.sourceSessionDate!==decision?.sourceSessionDate)
  throw new Error('The current manual-only missed-buy review is not recordable.');
 if(!whole(intent.freshShares)||intent.freshShares>intent.originalApprovedShares||!positive(intent.allInCents))throw new Error('The missed-buy quantity is invalid.');
 const orderId='r6-missed-buy:'+intent.id;
 if(openingPlan.orders.some(order=>order.symbol===intent.symbol&&order.id!==orderId&&order.side==='buy'))
  throw new Error('A current checked purchase already uses this stock; refresh before recording the missed-buy fill.');
 const sleeve=String(intent.sleeve||'');
 if(!sleeve||!openingPlan.openingBooks?.[sleeve])throw new Error('The retained missed-buy allocation is unavailable.');
 const order={id:orderId,date:openingPlan.date,sleeve,symbol:intent.symbol,side:'buy',shares:intent.freshShares,
  estimatedPrice:intent.allInCents/100,reason:'r6-missed-buy-second-chance',recordingOnly:true,executable:false,
  manualOnly:true,secondChanceIntentId:intent.id,originalSourceDate:intent.originalSourceDate,originalOpeningDate:intent.originalOpeningDate};
 return {...openingPlan,recordingOnly:true,providerVerified:false,executable:false,
  orders:[...openingPlan.orders.filter(row=>row.id!==orderId),order],missedBuySecondChance:{contract:'r6-missed-buy-recording-plan-v1',
   intentId:intent.id,originalSourceDate:intent.originalSourceDate,originalOpeningDate:intent.originalOpeningDate,laterReviewDate:openingPlan.date}};
}

export function validateR6MissedBuySecondChanceFill({intent,account,opening,decision,ticket,now=new Date()}={}){
 const valid=validateR6MissedBuySecondChanceIntent({intent,account,opening,now});
 if(valid.status!=='READY_FOR_MANUAL_RECHECK')throw new Error(valid.reason);
 if(!ticket||ticket.side!=='buy'||ticket.symbol!==intent.symbol||ticket.recordingReason!=null||
    !whole(ticket.shares)||ticket.shares>intent.freshShares||!positive(ticket.price)||ticket.price>intent.originalOpeningPrice+1e-8||
    typeof ticket.fee!=='number'||!Number.isFinite(ticket.fee)||ticket.fee<0||ticket.intentId!==intent.id||
    ticket.planId!=='r6-missed-buy:'+intent.id)
  throw new Error('Enter the actual later-date fill within the current manual-only intent and original price ceiling.');
 if(new Date(ticket.executedAt).toISOString().slice(0,10)!==intent.laterReviewDate)
  throw new Error('The actual fill must be recorded on the later reviewed market session.');
 return valid;
}
