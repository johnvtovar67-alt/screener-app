// A reconciled membership change does not replace the sealed weekly review.
// The opening projector consumes the verified removal actions for liquidation
// and blocks purchases of removed names. Issued receipts remain immutable.
const sleeves=['base','cooldown15','sector40'];
const symbol=value=>typeof value==='string'&&/^[A-Z][A-Z0-9.-]{0,14}$/.test(value);
const normalize=value=>String(value).trim().toUpperCase().replace(/^BF-B$/,'BF.B').replace(/^BRK-B$/,'BRK.B');
const unique=rows=>Array.isArray(rows)&&rows.every(symbol)&&new Set(rows).size===rows.length;
const signature=positions=>JSON.stringify(positions.map(p=>JSON.stringify([
  normalize(p.symbol),p.role??null,p.shares??null,p.avgCost??null,p.openedAt??null
])).sort());

export function createOpeningReplacementReview(context,getSeal) {
 let portfolio=null,acceptedPortfolio=null,boundIdentity=null;
 function observeMembershipPortfolio(positions){
  const next=Array.isArray(positions)&&positions.every(row=>typeof row?.symbol==='string'&&symbol(normalize(row.symbol)))
   ?signature(positions):null;
  if(boundIdentity!==null&&next!==acceptedPortfolio)
   throw new Error('Index membership changed for a saved portfolio position during the opening review');
  portfolio=next;
 }
 function bindIndexReconciliation(result){
  if(portfolio===null)throw new Error('Verified portfolio required for index reconciliation');
  if(!result||!unique(result.added)||!unique(result.removed)||!unique(result.reclassified)||
    result.added.some(s=>result.removed.includes(s)||result.reclassified.includes(s))||
    result.removed.some(s=>result.reclassified.includes(s))||
    !result.sectors||typeof result.sectors!=='object'||Array.isArray(result.sectors)||
    [...result.added,...result.reclassified].some(s=>typeof result.sectors[s]!=='string'||!result.sectors[s].trim())||
    !Array.isArray(result.actions)||result.actions.length!==result.removed.length||
    result.actions.some(a=>a?.type!=='universe-removal'||!result.removed.includes(a.symbol))||
    new Set(result.actions.map(a=>a.symbol)).size!==result.removed.length)
   throw new Error('Index membership reconciliation actions are incomplete');
  const source=context.book?.model?.sessions?.findLast(row=>row.date<=context.completedSourceDate&&context.isScheduled(row.date))?.date;
  const seal=source&&getSeal?.(source);
  if(!source||!seal||seal.sourceDate!==source||seal.review?.reviewComplete!==true||
    !unique(seal.review.targetSymbols)||result.added.some(s=>seal.review.targetSymbols.includes(s))||context.invalidatedFSources?.has(source)||context.unavailableFSources?.has(source))
   throw new Error('Index reconciliation requires the unchanged verified weekly selection');
  const books=context.completedBooks;
  if(!sleeves.every(id=>books?.[id]?.positions&&typeof books[id].positions==='object'&&!Array.isArray(books[id].positions)&&
    Object.entries(books[id].positions).every(([s,p])=>symbol(s)&&Number.isSafeInteger(p?.shares)&&p.shares>0)))
   throw new Error('Index reconciliation requires verified sleeve ownership');
  const activity=context.account?.intradayActivity;
  if(activity?.date&&(!Array.isArray(activity.fills)||!Array.isArray(activity.plan?.orders)))
   throw new Error('Index reconciliation requires complete recorded activity evidence');
  const issued=context.account?.issuedC1Entries||[];
  if(!Array.isArray(issued)||issued.some(entry=>!Array.isArray(entry?.capacities)||
    entry.capacities.some(row=>!symbol(row?.order?.symbol))))
   throw new Error('Index reconciliation requires complete issued order evidence');
  // Preserve the exact ownership and issued-order evidence used for the
  // first collection. A later collection must not inherit a changed book,
  // target, or receipt, even when the membership delta happens to match.
  const orderIdentity=order=>[order.id??null,order.symbol,order.sleeve??null,
    order.side??null,order.shares??null,order.reason??null,order.condition??null,
    order.orderId??null,order.estimatedPrice??null,order.price??null,order.fee??null,order.executedAt??null];
  const ownership=sleeves.map(id=>[id,Object.entries(books[id].positions)
    .map(([s,p])=>[s,p.shares,p.avgCost??null,p.openedAt??null]).sort(([a],[b])=>a.localeCompare(b))]);
  const activityIdentity=activity?.date?[activity.date,activity.fills.map(orderIdentity),
    activity.plan.orders.map(orderIdentity),(activity.entryPlanEvidence?.orders||[]).map(orderIdentity)]:null;
  const issuedIdentity=issued.map(entry=>[entry.date,entry.key??null,entry.capacities.map(row=>orderIdentity(row.order))]);
  // A removed target or holding remains in the immutable F seal. The
  // existing projection blocks its buy and liquidates actual holdings using
  // the exact removal actions above. Old issued receipts remain recordable.
  // Bind the source and action set so a second collection cannot substitute
  // a different reconciliation inside this request.
  const identity=JSON.stringify([source,seal.fingerprint||null,seal.review.targetSymbols,
    ownership,activityIdentity,issuedIdentity,[...result.added].sort(),[...result.removed].sort(),[...result.reclassified].sort(),
    Object.entries(result.sectors||{}).sort(([a],[b])=>a.localeCompare(b))]);
  if(boundIdentity!==null&&identity!==boundIdentity)
   throw new Error('Index reconciliation changed during the opening review');
  boundIdentity=identity;acceptedPortfolio=portfolio;
 }
 return {observeMembershipPortfolio,bindIndexReconciliation};
}
