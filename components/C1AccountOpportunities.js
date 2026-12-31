import {joinC1Opportunities} from '../lib/c1OpportunitiesContract';
import {renderC1AccountOpportunitiesView,renderR6ReservePositions} from './C1AccountOpportunitiesView';
import {c1ScreenEvidenceKey,readC1ScreenEvidence,writeC1ScreenEvidence} from '../lib/c1ScreenEvidence';
import {useEffect,useRef,useState} from 'react';
import R6TemporaryQqqCard from './R6TemporaryQqqCard';
import R6MissedBuySecondChanceCard from './R6MissedBuySecondChanceCard';

// A closing snapshot or a partial market review can omit the opening result.
// Keep this separate from the fill recorder. Missing evidence is not a decision.
export function MissingQqqReview({loading,partial,accountUnavailable,openingError}){
 const reason=loading?'Waiting for the current account and market checks.':
  partial?'Only market data is available. QQQ needs a full account review.':
  accountUnavailable?'The saved account review is unavailable.':
  openingError?'The opening checks did not finish.':
  'The account review did not include a QQQ result.';
 return <section className="card" aria-label="Temporary QQQ rotation">
  <h2>Temporary QQQ rotation</h2>
  <p role="status"><strong>{loading?'Checking QQQ…':'QQQ check unavailable.'}</strong>{' '}{reason}
   {!loading&&' Use Reload to check again.'}</p>
 </section>;
}

export default function C1AccountOpportunities({decision,executionDecision=decision,openingPlan,openingError,manualRecommendations,purchaseDiagnostics,screenRows=[],positionRows=[],screenCurrent=false,portfolio=[],view="opportunities",temporaryQqqReview,onRecordTemporaryQqqFill,temporaryQqqBusy=false,missedBuySecondChance,onConfirmMissedBuySecondChance,onRecordMissedBuySecondChance,missedBuyBusy=false}){
 const [,expire]=useState(0);
 useEffect(()=>{
  const remaining=Date.parse(manualRecommendations?.validUntil)-Date.now();
  if(!Number.isFinite(remaining)||remaining<0)return;
  const timer=setTimeout(()=>expire(n=>n+1),Math.min(remaining+1,120001));
  return ()=>clearTimeout(timer);
 },[manualRecommendations?.validUntil]);
 const lastVerified=useRef(null);
 const sourceKey=c1ScreenEvidenceKey(decision);
 const [restored,setRestored]=useState({key:null,value:null});
 const cacheReady=typeof window==='undefined'||restored.key===sourceKey;
 useEffect(()=>{if(typeof window!=='undefined'){let value=null;try{value=readC1ScreenEvidence(window.localStorage,decision);}catch{}setRestored({key:sourceKey,value});}},[sourceKey]);
 const {evidence,projection}=joinC1Opportunities({decision,executionDecision,openingPlan,openingError,manualRecommendations,purchaseDiagnostics,screenRows,positionRows,portfolio,view,screenCurrent:screenCurrent&&cacheReady,previousEvidence:lastVerified.current?.key===sourceKey?lastVerified.current:restored.value});
 useEffect(()=>{if(evidence.verified){lastVerified.current=evidence;if(typeof window!=='undefined')try{writeC1ScreenEvidence(window.localStorage,evidence);}catch{}}},[evidence]);
 // A reserve can be held between reviews without any current action.
 if(!projection&&view==='portfolio'&&executionDecision?.weeklyPolicy?.q5?.positions?.length&&
    decision?.current===true&&!decision.accountMismatch&&
    executionDecision?.revision===decision.revision&&executionDecision?.sourceSessionDate===decision.sourceSessionDate)
  return renderR6ReservePositions(executionDecision,true);
 return projection||temporaryQqqReview||missedBuySecondChance?<>
  {view==='opportunities'&&temporaryQqqReview&&<R6TemporaryQqqCard review={temporaryQqqReview} onSave={onRecordTemporaryQqqFill} busy={temporaryQqqBusy}/>}
  {view==='opportunities'&&missedBuySecondChance&&<R6MissedBuySecondChanceCard review={missedBuySecondChance} onConfirm={onConfirmMissedBuySecondChance} onSave={onRecordMissedBuySecondChance} busy={missedBuyBusy}/>}
  {projection?renderC1AccountOpportunitiesView(projection):null}
 </>:null;
}
