// The account evaluation owns this reader. It never consumes browser flags,
// mutable quotes, retrospective price histories or a different request's state.
import {createR6TrendReader,readR6RecoveryEntry,R6_RECOVERY_ENTRY} from './c1R6Trend';
import {r6TrendFirstClose} from './c1R6TrendPolicy';
import {previousMarketSessionDay} from './marketSession';
import {R6_SWING_EXIT_OVERLAY} from './r6SwingExitOverlay';

export function createR6TrendReview(sessions){
 const firstClose=r6TrendFirstClose();
 if(!firstClose)return null;
 const frames=new Map(sessions.map(session=>[session.date,session]));
 if(frames.size!==sessions.length)throw new Error('Duplicate R6 observation date');
 const read=createR6TrendReader({frames,firstClose});
 const active=date=>typeof date==='string'&&date>=firstClose;
 // The special review adds only an entry veto. Ownership, protection,
 // history and previously issued recording identities keep their own clock.
 const recovery=date=>firstClose===R6_RECOVERY_ENTRY.opening&&date===R6_RECOVERY_ENTRY.source;
 const entryActive=date=>active(date)||recovery(date);
 const reason='r6-trend-invalidation';
 const cache=new Map();
 function entry(symbol,date){
  if(!entryActive(date))return null;
  const key=symbol+'@'+date;
  if(!cache.has(key))cache.set(key,recovery(date)?readR6RecoveryEntry(frames,symbol):read(symbol,date));
  return cache.get(key);
 }
 function firstCloseBlocked(symbol,date){
  const pair=entry(symbol,date);
  return Boolean(pair&&date>=R6_SWING_EXIT_OVERLAY.effectiveSessionDate&&pair.current?.verified===true&&pair.current.weak===true);
 }
 function block(symbol,date){
  const pair=entry(symbol,date);
  if(!pair)return null;
  if(firstCloseBlocked(symbol,date))return reason;
  return !pair.known?'r6-trend-unverified':pair.invalid?reason:null;
 }
 function permit(permission){
  const {sourceDate,FSeal}=permission.receipt;
  if(!entryActive(sourceDate)||!FSeal?.review.reviewComplete)return permission;
  const checks={};
  for(const symbol of FSeal.review.targetSymbols){
   const failure=block(symbol,sourceDate);
   checks[symbol]={...entry(symbol,sourceDate),blockReason:failure};
   if(failure&&!permission.blocks[symbol])permission.blocks[symbol]=failure;
  }
  // Never change the membership, slot weights or sealed source review.
  permission.receipt={...permission.receipt,trendChecks:checks};
  return permission;
 }
 function held(reviews,policy,date){
  if(!active(date)||!reviews)return reviews;
  for(const [symbol,review]of Object.entries(reviews)){
   // Include the entry close. A subsequent recovery or partial fill cannot
   // rescind a confirmed liquidation of this continuous stock investment.
   const pair=read(symbol,date,review.openedAt);
   let trigger=review.trigger;
   for(const session of sessions){
    const day=session.date;
    if(day>date||trigger&&day>=trigger.sourceSessionDate)break;
    if(day<=firstClose||day<=review.openedAt)continue;
    const test=read(symbol,day,review.openedAt);
    if(test.invalid)trigger={sourceSessionDate:day,reason,streak:2,metrics:test};
   }
   for(const saved of policy.stockMomentumExitEvidence||[]){
    const day=saved.triggerSourceSessionDate;
    if(saved.symbol===symbol&&saved.episodeId===review.episodeId&&saved.reason===reason&&
       day>firstClose&&day>review.openedAt&&day<=date&&(!trigger||day<trigger.sourceSessionDate))
     trigger={sourceSessionDate:day,reason,streak:2,metrics:null};
   }
   reviews[symbol]={...review,trend:pair,confirmed:Boolean(trigger),trigger,exitReason:trigger?.reason||null};
  }
  return reviews;
 }
 function verify(orders,date){
  if(!entryActive(date))return;
  for(const order of orders||[])if(order.side==='buy'&&!order.recordingOnly&&block(order.symbol,date))
   throw new Error('R6 attempted to publish a purchase without trend clearance');
 }
 function version(date){
  return date&&active(previousMarketSessionDay(date))?{contract:'r6-two-close-v1',firstClose}:null;
 }
 return {block,firstCloseBlocked,permit,held,verify,version};
}
