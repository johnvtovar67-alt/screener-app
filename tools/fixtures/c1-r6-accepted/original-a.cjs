// Past-only original public feature facts. No native recovery-pool substitution.
'use strict';
const crypto=require('node:crypto');
const {relativeFacts,sourceSignal}=require('../c1-benchmark-relative-entry-20261128/relative_purchase_masks.cjs');
const {canonicalObservation}=require('../c1-relative-risk-momentum-information-20261129/write_risk_cohorts.cjs');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const copy=x=>JSON.parse(JSON.stringify(x));
function reviewF({frame,feature,heldSymbols=[]}){
 if(!frame||frame.date!==feature?.date||frame.decisionAt!==feature.decisionAt||!Array.isArray(feature.rows)||!Array.isArray(frame.universeSymbols)||!Array.isArray(frame.positionSignals))throw Error('Exact accepted same-F pre-mask public feature carrier required');
 const universe=frame.universeSymbols,evidence=frame.universeEvidence,positions=frame.positionSignals,excluded=evidence?.exclusions;
 if(new Set(universe).size!==universe.length||!Array.isArray(excluded)||evidence.complete!==true||evidence.sourceSessionDate!==frame.date)throw Error('Complete original public intended/evaluated/excluded source partition required');
 const p=new Map(positions.map(row=>[row.symbol,row])),e=new Map(excluded.map(row=>[row.symbol,row]));
 if(p.size!==positions.length||e.size!==excluded.length||p.size+e.size!==universe.length||universe.some(s=>!p.has(s)&&!e.has(s))||[...p.keys()].some(s=>e.has(s)||!universe.includes(s)))throw Error('Original public partition changed');
 const signature={date:frame.date,intended:universe,evaluated:positions.map(row=>({symbol:row.symbol,sector:String(row.sector||row.primaryTheme||'Other')})),exclusions:excluded};
 if(hash(signature)!==feature.sourceDomainSHA256||JSON.stringify(universe)!==JSON.stringify(feature.intendedSymbols))throw Error('Accepted original public source-domain identity differs from F');
 const bySymbol=new Map(feature.rows.map(row=>[row.symbol,row]));
 if(bySymbol.size!==feature.rows.length||bySymbol.size!==universe.length||universe.some(s=>!bySymbol.has(s)))throw Error('Every original public intended feature row required before selection');
 const facts=[],unknown=[],held=new Set(heldSymbols);
 for(const symbol of universe){
  const accepted=bySymbol.get(symbol),chosen=sourceSignal(frame,symbol),h=relativeFacts({frame,symbol,horizon:60}),momentum=canonicalObservation(chosen?.row?.researchFactors,'momentumPercentile');
  if(accepted.sourceEvaluated!==p.has(symbol)||accepted.sourceSignalField!==(chosen?.field||null)||accepted.H60Allowed!==(h.allowed===true)||JSON.stringify(accepted.originalMomentum)!==JSON.stringify(momentum))throw Error('Accepted pre-mask H60/MOM public facts differ from genuine F '+symbol+' '+frame.date);
  const formation=accepted.formation;
  if(h.allowed&&(!formation||formation.symbol!==symbol||formation.month!==frame.date.slice(0,7)||formation.bounds?.calendarStopExclusive!==frame.date.slice(0,7)+'-01'||formation.bounds.sourceDate>frame.date))throw Error('Exact same-month strictly prior formation fact required for every H60 peer');
  if(formation?.available===true&&(!Number.isFinite(formation.formationReturn)||!Number.isFinite(formation.rSquared)||formation.rSquared<0||formation.rSquared>1||formation.bounds.expectedObservations<200))throw Error('Qualified nondegenerate original formation evidence required');
  const member=h.allowed===true&&formation?.available===true&&momentum.available===true;
  facts.push({symbol,H60Available:h.available,H60Allowed:h.allowed,formationAvailable:formation?.available===true,formationReason:formation?.reason||null,MOMAvailable:momentum.available,MOM:momentum.value,member});
  // Known source nonmembership and explicit structural qualification failures
  // stay distinct from unavailable facts needed for an owned name's membership.
  if(held.has(symbol)&&p.has(symbol)&&(!h.available||h.allowed&&formation?.available===true&&!momentum.available))unknown.push({symbol,reason:!h.available?'held-public-H60-unavailable':'held-original-MOM-unavailable'});
  if(held.has(symbol)&&h.allowed&&formation?.available!==true&&!(formation?.reason==='fewer-than-200-formation-observations'&&Number.isSafeInteger(formation?.bounds?.expectedObservations)&&formation.bounds.expectedObservations<200))unknown.push({symbol,reason:'held-formation-source-unavailable',sourceReason:formation?.reason||null});
 }
 const expectedPeers=facts.filter(row=>row.H60Allowed&&row.formationAvailable).map(row=>row.symbol).sort();
 if(JSON.stringify(expectedPeers)!==JSON.stringify([...feature.publicFormationPeers].sort()))throw Error('Literal full public formation peers changed before any purchase mask');
 const peers=facts.filter(row=>row.member).sort((a,b)=>b.MOM-a.MOM||(a.symbol<b.symbol?-1:a.symbol>b.symbol?1:0));
 const H60Pass=facts.filter(row=>row.H60Allowed).length,evaluatedH60Unknown=facts.filter(row=>p.has(row.symbol)&&!row.H60Available).length;
 const knownEmpty=expectedPeers.length===0&&H60Pass===0&&evaluatedH60Unknown===0;
 const available=expectedPeers.length>0||knownEmpty;
 if(!available)unknown.push({symbol:null,reason:'no-known-public-formation-peer-evidence'});
 if(expectedPeers.length>0&&peers.length===0)unknown.push({symbol:null,reason:'all-original-public-MOM-evidence-unavailable'});
 const reviewComplete=unknown.length===0,targetRows=reviewComplete?peers.slice(0,3):[];
 return {contract:'original-domain-literal-A-weekly-F-review-v1',sourceDate:frame.date,decisionAt:frame.decisionAt,reviewComplete,status:reviewComplete?'KNOWN':'UNKNOWN',knownEmpty:reviewComplete&&targetRows.length===0,
  sourceDomainSHA256:feature.sourceDomainSHA256,parentCohortSHA256:feature.parentCohortSHA256,originalCohortSHA256:feature.originalCohortSHA256,formationFeatureInput:copy(feature.formationFeatureInput),
  intendedCount:universe.length,publicFormationPeerCount:expectedPeers.length,publicMOMPeerCount:peers.length,publicMOMPoolSHA256:hash(peers),publicMOMOrderSHA256:hash(peers.map(row=>row.symbol)),targetRows,targetSymbols:targetRows.map(row=>row.symbol),heldSymbols:[...held].sort(),unknownEvidence:unknown,
  structuralKnownFalseHeld:[...held].filter(s=>!universe.includes(s)||e.has(s)).sort(),original573PublicDomain:true,futureSupportMask:false,currentSixCloseRecoveryRequired:false};
}
module.exports={reviewF,hash};
