// Opening-local budget accounting. Input exists only after the unchanged
// original reconciliation and private normalized-fill capability join.
function __fwConfirmedSaleKey(date,sleeve,intent){return JSON.stringify([date,sleeve,intent.positionId,intent.fingerprint]);}
function __fwAcceptConfirmedSaleConsumption({fact,date,sourceDate,sleeve,scale,existing,sale,consumed,fillKeys}){
 const proof=fact.weeklyConfirmedSaleConsumption;
 if(!proof)return;
 const intent=fact.weeklyReplayIntent;
 if(!intent||!existing||existing.positionId!==intent.positionId||!sale||sale.symbol!==intent.symbol||sale.side!=='sell'||Math.abs(sale.shares-fact.shares)>256*Number.EPSILON*Math.max(1,Math.abs(fact.shares))||proof.date!==date||proof.sourceDate!==sourceDate||proof.sleeve!==sleeve||intent.openingDate!==date||intent.sourceDate!==sourceDate||intent.sleeve!==sleeve||proof.FSealSHA256!==intent.FSealSHA256||JSON.stringify(proof.intent)!==JSON.stringify(intent)||proof.fillKey!==fact.keys?.[0]||fact.keys.length!==1||fact.side!=='sell'||fact.symbol!==intent.symbol||fact.reason!==intent.reason)throw Error('Confirmed weekly consumption lost genuine fill/intent/day/episode join');
 const qty=proof.nativeShares,budget=intent.nativeRequestedAtReference;
 if(!Number.isSafeInteger(qty)||qty<=0||!Number.isSafeInteger(budget)||budget<qty||!Number.isFinite(scale)||scale<=0||Math.abs(fact.shares*scale-qty)>256*Number.EPSILON*Math.max(1,qty))throw Error('Confirmed weekly consumption changed original integer quantity');
 if(fillKeys.has(proof.fillKey))throw Error('Confirmed weekly fill consumed twice');
 const key=__fwConfirmedSaleKey(date,sleeve,intent),total=(consumed.get(key)||0)+qty;
 if(total>budget)throw Error('Confirmed sales exceed immutable weekly native intent budget');
 fillKeys.add(proof.fillKey);consumed.set(key,total);
}
function __fwCapRemainingConfirmedSale({date,sleeve,intent,scale,requested,consumed}){
 const used=consumed.get(__fwConfirmedSaleKey(date,sleeve,intent))||0;
 if(!used)return requested; // An unfilled R1 forecast keeps original sizing.
 const remaining=intent.nativeRequestedAtReference-used;
 if(!Number.isSafeInteger(remaining)||remaining<0)throw Error('Invalid remaining immutable weekly budget');
 return remaining===0?0:Math.min(requested,remaining/scale);
}
export function researchConfirmedWeeklyBudgetFunctions(){return {accept:__fwAcceptConfirmedSaleConsumption,cap:__fwCapRemainingConfirmedSale};}
