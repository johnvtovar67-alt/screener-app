// Exact declared post-cost equation; reference weights are not trade authority.
'use strict';
const BUY=.000225,SELL_FEE=.00003,ITERATIONS=80,EPS_MULTIPLE=256;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const tolerance=(scale,count=1)=>EPS_MULTIPLE*Number.EPSILON*Math.max(1,Math.abs(scale))*Math.max(1,count);
function postCostWealth(cash,values,weights,{signedSleeveCash=false}={}){
 if(!finite(cash)||(!signedSleeveCash&&cash<0)||Object.values(values).some(v=>!finite(v)||v<0)||Object.values(weights).some(w=>!finite(w)||w<0)||Object.values(weights).reduce((a,b)=>a+b,0)>1)throw Error('Genuine signed-sleeve/nonborrowed-account cash and fixed known weights required');
 const total=cash+Object.values(values).reduce((a,b)=>a+b,0),names=[...new Set([...Object.keys(values),...Object.keys(weights)])].sort(),sell=1-(1-BUY)*(1-SELL_FEE);
 if(!finite(total)||total<0)throw Error('Nonnegative certified sleeve equity required');
 function equation(wealth){
  const purchases=names.reduce((n,s)=>n+Math.max((weights[s]||0)*wealth-(values[s]||0),0),0);
  const sales=names.reduce((n,s)=>n+Math.max((values[s]||0)-(weights[s]||0)*wealth,0),0);
  return wealth+BUY*purchases+sell*sales-total;
 }
 if(equation(0)>0||equation(total)<0)throw Error('No economically feasible nonnegative post-cost root');
 let lo=0,hi=total;
 for(let i=0;i<ITERATIONS;i++){const mid=(lo+hi)/2;if(equation(mid)>0)hi=mid;else lo=mid;}
 const wealth=(lo+hi)/2,residual=equation(wealth),allowed=tolerance(total,names.length+1);
 if(!finite(wealth)||Math.abs(residual)>allowed)throw Error('Fixed post-cost clearing equation did not reconcile');
 return {wealth,root:{iterations:ITERATIONS,equationResidual:residual,binary64Tolerance:allowed,preTradeWealth:total,rootBracket:[lo,hi],signedSleeveCash:cash<0}};
}
function referenceVector({cash,positions,targets,opens,nativeScale}){
 if(!Array.isArray(targets)||targets.length>3||new Set(targets).size!==targets.length||!finite(nativeScale)||nativeScale<=0)throw Error('Unique frozen three-slot source targets and original native scale required');
 if(!positions||typeof positions!=='object'||Array.isArray(positions)||Object.values(positions).some(q=>!finite(q)||q<0))throw Error('Every supplied owned quantity must be finite and nonnegative');
 const names=[...new Set([...Object.keys(positions),...targets])].sort();
 for(const s of names)if(!finite(positions[s]||0)||(positions[s]||0)<0||(positions[s]||0)>0&&(!finite(opens[s])||opens[s]<=0))throw Error('Every owned name requires a genuine native opening and owned model units');
 const values=Object.fromEntries(Object.entries(positions).map(([s,q])=>[s,q*opens[s]])),weights=Object.fromEntries(targets.map(s=>[s,1/3]));
 const {wealth,root}=postCostWealth(cash,values,weights,{signedSleeveCash:true});
 const targetValues=Object.fromEntries(names.map(s=>[s,(weights[s]||0)*wealth]));
 const targetModelUnits=Object.fromEntries(names.map(s=>[s,finite(opens[s])&&opens[s]>0?Math.floor(Math.max(0,targetValues[s])/opens[s]):null]));
 const nativeTargetUnits=Object.fromEntries(names.map(s=>[s,targetModelUnits[s]===null?null:Math.floor(targetModelUnits[s]*nativeScale+1e-9)]));
 const nativeSaleFloorOfModelTarget=Object.fromEntries(names.map(s=>[s,targetModelUnits[s]===null?null:Math.floor(targetModelUnits[s]*nativeScale+1e-8)]));
 const netTradeNotional=Object.fromEntries(names.map(s=>[s,targetValues[s]-(values[s]||0)]));
 const bought=Object.values(netTradeNotional).reduce((n,v)=>n+Math.max(v,0),0),sold=Object.values(netTradeNotional).reduce((n,v)=>n+Math.max(-v,0),0);
 const settlement=cash+sold*(1-BUY)*(1-SELL_FEE)-bought*(1+BUY),targetCash=(1-Object.values(weights).reduce((a,b)=>a+b,0))*wealth;
 if(settlement< -root.binary64Tolerance||Math.abs(settlement-targetCash)>root.binary64Tolerance)throw Error('Reference equation violates cash/cost conservation');
 return {contract:'full-weekly-D-postcost-reference-v1',preTradeCash:cash,preTradeValues:values,opens:{...opens},postCostWealth:wealth,root,targetWeights:weights,targetValues,targetModelUnits,nativeTargetUnits,nativeSaleFloorOfModelTarget,quantization:{modelTarget:'floor(referenceValue/nativeOpen)',buyNativeFloorEpsilon:1e-9,saleNativeFloorEpsilon:1e-8},netTradeNotional,nativeScale,
  buySpreadCost:BUY*bought,sellSpreadCost:BUY*sold,sellFee:(1-BUY)*SELL_FEE*sold,targetCash,actualReferenceSettlement:settlement,referenceIsNotSpendableSaleProceeds:true};
}
module.exports={postCostWealth,referenceVector,tolerance,BUY,SELL_FEE,ITERATIONS,EPS_MULTIPLE};
