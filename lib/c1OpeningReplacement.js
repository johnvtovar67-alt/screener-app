// Membership verification is performed by c1IndexReconciliation. The request
// context retains the final portfolio observation for any accepted transition.
export function createOpeningReplacementReview(context) {
 let portfolio=null,accepted=null,acceptedPortfolio=null;
 function observeMembershipPortfolio(positions){
  portfolio=Array.isArray(positions)&&positions.every(row=>typeof row?.symbol==='string'&&row.symbol.trim())
   ?positions.map(row=>row.symbol.trim().toUpperCase()):null;
  if(accepted&&(!portfolio||JSON.stringify(portfolio.slice().sort())!==acceptedPortfolio))
   throw new Error('Index membership changed for a saved portfolio position during the opening review');
 }
 function bindIndexReconciliation(result){
  // Recheck changed ownership on the final portfolio read. Removed holdings
  // may only proceed through the verified liquidation path.
  if(!portfolio)throw new Error('Verified portfolio required for index reconciliation');
  accepted=new Set(result?.removed||[]);acceptedPortfolio=JSON.stringify(portfolio.slice().sort());
 }
 return {observeMembershipPortfolio,bindIndexReconciliation};
}
