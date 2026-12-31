import dynamic from 'next/dynamic';
import C1PartialMarketReview from '../components/C1PartialMarketReview';
import {c1PriorActivityRequired} from '../lib/c1PriorActivity';
import {currentC1HoldingRows,sameC1HoldingPeriod} from '../lib/c1CurrentHoldingRows';
import {reviewAfterR6Sale} from '../lib/c1PostSaleReview';
import {readC1OpeningReview} from '../lib/c1OpeningReviewRead';
import {continueC1ReadOnlyScan} from '../lib/c1ScanContinuation';
import {c1HoldPillLabel,c1HoldPillStyle} from '../lib/c1HoldPill';
import {portfolioSectorLabel} from '../lib/portfolioSectorLabel';
import {c1PublicationStatus} from '../lib/c1PublicationStatus';
import C1NonCashAdoption from '../components/C1NonCashAdoption';
import {resolveC1NonCashPortfolio} from '../lib/c1NonCashPortfolio';
import C1IntradayActivity from '../components/C1IntradayActivity';
import C1BrokerCashReview from '../components/C1BrokerCashReview';
import {portfolioDateDisplay} from '../lib/portfolioDateDisplay';
import {readTop5Response} from '../lib/top5Response';
import {readC1AccountResponse,readC1TemporaryQqqFillReceipt,requestC1BrokerCashReview} from '../lib/c1RefreshResponse';
import {createC1RefreshFrame} from '../lib/c1RefreshFrame';
import {bindC1JourneyReceipt,inheritC1JourneyReceipt,reportC1PublishedJourney} from '../lib/c1JourneyClient';
import C1PositionContextImport from '../components/C1PositionContextImport';
import C1AccountDifferences from '../components/C1AccountDifferences';
import {c1AccountDifferences} from '../lib/c1AccountDifferences';
import {c1CoreHoldingsSignature,mergeC1AccountPortfolio,portfolioHoldings,initialC1StrategyCash,seedInitialC1StrategyCash} from "../lib/c1AccountPortfolio";
import {C1_CORE_CASH_REVIEW_REASON} from "../lib/c1BrokerageCash";
import C1BrokerageCash from '../components/C1BrokerageCash';
import C1AccountOpportunities,{MissingQqqReview} from "../components/C1AccountOpportunities";
import C1AccountActivity,{C1DeferredAccountActivity} from "../components/C1AccountActivity";
import C1ReconciliationDetails from "../components/C1ReconciliationDetails";
import {c1AccountPositionDecision} from "../lib/c1AccountDecision";
import {c1PortfolioMomentumEvidence} from "../lib/c1MomentumEvidence";
import {c1PositionPresentation,c1RecordedSellInstruction} from "../lib/c1PositionPresentation";
import {c1StopDecisionIdentity,c1StopVerificationBinding,c1StopVerificationCurrent,createC1StopVerification,requestC1StopQuote} from '../lib/c1StopVerification';
import {accountPolicyName,accountPolicyCopy,c1PlainDecisionReason,c1DecisionTrigger,c1CompactMomentumEvidence,c1HoldingTiming} from "../lib/c1DecisionCopy";
import {c1Presentation,c1DisplayDecision} from "../lib/c1Presentation";
import {useEffect,useMemo,useRef,useState} from "react";
import {reconcileBrokerageCSV} from "../lib/brokerageReconciliation";
import {reconcileC1AccountHistory} from "../lib/c1AccountReconciliation";
import {compareC1Holdings} from "../lib/c1HoldingsComparison";
import {portfolioDecision} from "../lib/expertDecision";
import {factorFor,factorWeightsFor,signalPersistence,portfolioRiskSnapshot,portfolioCompositionSignature,c1DrawdownControl,swingTargetPct,capitalAllowance,portfolioContributionGate,capitalSignalEligible,rotationGate,swingTimeReview} from "../lib/portfolioGovernor";
import {winnerTrimGate,recordWinnerTrim} from "../lib/winnerLifecycle";
import {reunderwriteExistingPosition} from "../lib/positionReunderwrite";
import {latestCompletedMarketSessionDay,marketExecutionState} from "../lib/marketSession";
import {cloneProjectedRisk,applyProjectedBuy as projectBuy,applyProjectedSale as projectSale,releaseExitRisk,wholeShareExecution} from "../lib/capitalSimulation";

const C1PerformanceTab=dynamic(()=>import('../components/C1PerformanceTab'),{ssr:false,loading:()=> <section className="card" aria-label="R6 investment performance"><p role="status">Opening Performance…</p></section>});
const KEY="stock_screener_portfolio_v1";
const SYNC_KEY="stock_screener_portfolio_sync_key_v1";
const C1_DRAWDOWN_KEY="stock_screener_c1_drawdown_v1";
const CASH=["CASH","SWVXX","VMFXX","SPAXX","FDRXX","MMF"];
const ROLES=["Core","Swing"];
const THEMES=[
  {key:"ai_compute",name:"AI Compute & Platforms"},{key:"ai_networking",name:"AI Networking"},
  {key:"cybersecurity",name:"Cybersecurity"},{key:"power",name:"Power & Electrification"},
  {key:"digital_infra",name:"Digital Infrastructure"},{key:"nuclear",name:"Nuclear / Baseload"},
  {key:"btc",name:"BTC / Digital Assets"},{key:"defense",name:"Defense & National Security"},
  {key:"space",name:"Space & Satellites"},{key:"drones",name:"Autonomy & Drones"},
  {key:"robotics",name:"Robotics & Automation"},{key:"industrial_software",name:"Industrial Software"},
  {key:"quantum",name:"Quantum Computing"},{key:"biotech",name:"Platform Biotech"}
];

const money=v=>Number.isFinite(+v)?(+v).toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2}):"—";
const pct=v=>Number.isFinite(+v)?`${+v>=0?"+":""}${(+v).toFixed(2)}%`:"—";
const sym=s=>String(s?.symbol??s?.ticker??"").toUpperCase();
const name=s=>s?.name??s?.companyName??sym(s);
const price=s=>+(s?.price??s?.currentPrice??s?.lastPrice);
const chg=s=>+(s?.dayChangePct??s?.changesPercentage??s?.changePercent);
const rec=s=>s?.recommendation&&typeof s.recommendation==="object"?s.recommendation:{};
const theme=s=>s?.primaryTheme||s?.theme||"Other";
const plan=s=>s?.riskPlan??rec(s)?.riskPlan??{};
const event=s=>specialSituation(s)||s?.eventRisk||s?.preTradeCheck||rec(s)?.eventRisk||rec(s)?.preTradeCheck||null;
function entry(s){
  const label=String(rec(s)?.entryQualityLabel??rec(s)?.gateSummary?.entryQualityLabel??s?.entryQualityLabel??s?.technicalSnapshot?.entryQualityLabel??"Unknown");
  const policyId=String(s?.productionPolicy?.id||""),currentGate=s?.productionPolicy?.gate?.checks;
  const authority=c1Presentation(s);if(authority)return authority.entryLabel;
  return s?.productionPolicy?.selected&&label==="Chase Risk"&&currentGate?.shortHorizonChaseClear===true?"Current Entry Cleared":label;
}
const role=(s,r)=>r==="Core"?"Core":"Swing";
function specialSituation(s){return sym(s)==="IRDM"?{type:"Acquisition Pending",label:"Acquisition Pending",buyer:"RKLB",notionalValue:54,cashComponent:27,expectedClose:"mid-2027",blockNewCapital:true}:null;}

function fallbackDecision(s){
  const r=rec(s),a=String(r.displayLabel||r.label||s?.action||"Avoid");
  const action=a==="Strong Buy"?"Strong Buy":a==="Buy"?"Buy":a==="Watch"?"Watch":"Avoid";
  return {action,timing:r.decisionTiming||(["Strong Buy","Buy"].includes(action)?"Now":"Wait"),size:r.positionSize||(action==="Strong Buy"?"Full":action==="Buy"?"Partial":"None"),reason:r.decisionWhy||"Wait for a better setup.",priority:action==="Strong Buy"?"Top Tier":action==="Buy"?"Actionable":action==="Watch"?"Watch":"Avoid",planText:"",nextTrigger:"",relativeCapitalScore:0};
}
const fd=s=>c1DisplayDecision(s,s?.finalDecision||fallbackDecision(s));
const act=s=>{const raw=CASH.includes(sym(s))?"Cash":specialSituation(s)?.blockNewCapital?"Watch":fd(s).action;return (s?.clientSnapshotFallback||s?.dataFeedSnapshotStale)&&["Strong Buy","Buy"].includes(raw)?"Watch":raw;};
function dataQualityBlocked(s){const e=rec(s)?.expertDecision||s?.expertDecision||{},m=e?.metrics||{},raw=fd(s).action,timing=s?.entryTiming||rec(s)?.entryTiming||{},eventRisk=event(s)||{};if((s?.clientSnapshotFallback||s?.dataFeedSnapshotStale)&&["Strong Buy","Buy"].includes(raw))return true;const verificationBlocked=m.fundamentalsPass===false||m.quoteFreshnessPass===false||timing.available===false||(eventRisk.manualCheckRequired===true&&eventRisk.checkComplete===false);return raw==="Watch"&&verificationBlocked&&((+e.tradeSetupScore||0)>=78||(+e.capitalScore||0)>=72||(+fd(s).relativeCapitalScore||0)>=75);}
function priorActionableSignal(s){return ["Strong Buy","Buy"].includes(s.signalChange?.from);}
function onDeckReason(s,systemBlocked=false){const reason=s?.clientSnapshotFallback?"Live refresh failed. This prior device snapshot is visible only for continuity and cannot authorize fresh capital.":s?.dataFeedSnapshotStale?"The server snapshot is paused because broad market-data verification is stale or incomplete. It cannot authorize fresh capital.":dataQualityBlocked(s)?(systemBlocked?"Awaiting data-feed recovery; current technical/market evidence is retained, but this is not a fresh Buy qualification.":`Required data are being verified automatically; no repeated manual refresh is needed. ${fd(s).reason}`):fd(s).reason;return priorActionableSignal(s)?`Recent ${s.signalChange.from} downgraded on the latest refresh. ${reason}`:reason;}
function deckRank(a,b){const recent=Number(priorActionableSignal(b))-Number(priorActionableSignal(a));return recent||rank(a,b);}
const cls=a=>["Strong Buy","Buy","Add"].includes(a)?"green":["Trim","Rotate","Reduce"].includes(a)?"orange":["Watch","Hold","Review"].includes(a)?"yellow":["Cash","Price/stop review"].includes(a)?"gray":"red";

function riskText(s){
  const authority=c1Presentation(s);if(authority&&!authority.authorized)return "No C1 purchase is authorized.";
  const d=fd(s);if(d.planText)return d.planText;
  if(s?.productionPolicy?.selected)return "14% stop • Confirmed momentum exits active from session 5";
  const p=plan(s),inv=+p.invalidationPrice,trim=+p.firstTrimPrice,add=+p.addAbovePrice;
  if(["Strong Buy","Buy"].includes(d.action))return `${Number.isFinite(inv)?`Review below ${money(inv)}`:"Manage risk"}${Number.isFinite(trim)?` • Profit review ${money(trim)}`:""}`;
  return Number.isFinite(add)?`Trigger above ${money(add)}`:"Wait for confirmation";
}
function rank(a,b){
  const t={"Strong Buy":3,Buy:2,Watch:1,Avoid:0,Cash:0},d1=fd(a),d2=fd(b),ar=t[d2.action]-t[d1.action];
  if(ar)return ar;return (+d2.relativeCapitalScore||0)-(+d1.relativeCapitalScore||0);
}
function capitalScore(s){return +(fd(s)?.relativeCapitalScore??rec(s)?.capitalScore??s?.capitalScore??rec(s)?.expertDecision?.capitalScore??s?.expertDecision?.capitalScore??0)||0;}
function targetPctFor(s,action,activeCapitalPct=100){const authority=c1Presentation(s);if(authority)return authority.targetWeightPct/100*Math.max(0,Math.min(1,(+activeCapitalPct||0)/100));const policyTarget=Number(s?.productionPolicy?.targetWeightPct),scale=Math.max(0,Math.min(1,(+activeCapitalPct||0)/100));return s?.productionPolicy?.selected&&policyTarget>0?policyTarget/100*scale:swingTargetPct(action);}
function rotationStrength(gap){const g=+gap||0;if(g>=55)return{label:"Exceptional Rotation Edge",tone:"veryStrong"};if(g>=45)return{label:"Strong Rotation Edge",tone:"strong"};return{label:"Below Rotation Hurdle",tone:"meaningful"};}
function capitalScoreVisual(score){const v=Math.round(+score||0);if(v>=80)return{value:v,label:"Excellent",tone:"excellent"};if(v>=70)return{value:v,label:"Strong",tone:"strong"};if(v>=60)return{value:v,label:"Mixed",tone:"mixed"};return{value:v,label:"Weak",tone:"weak"};}
function replacementEdgeVisual(gap,eligible){const v=Math.round(+gap||0);if(!eligible||v<=0)return{value:null,label:"None qualified",tone:"none"};if(v>=55)return{value:v,label:"Exceptional",tone:"exceptional"};if(v>=45)return{value:v,label:"Strong edge",tone:"strong"};return{value:v,label:"Below hurdle",tone:"below"};}
function replacementEdgeTargetLabel(s,v){const t=String(s?.rotateTarget||"").toUpperCase();return v.value===null||!t?v.label:`${v.label} · vs ${t}`;}

function rotationTargetEligible(s){
  const d=fd(s),a=d.action,e=rec(s)?.expertDecision||s?.expertDecision||{},m=e?.metrics||{};
  const er=event(s);if(er?.blockNewCapital||er?.manualCheckRequired)return false;
  const authority=c1Presentation(s);if(authority)return authority.authorized&&["Strong Buy","Buy"].includes(a);
  if(a==="Strong Buy")return true;
  if(a!=="Buy")return false;
  const peer=+d.relativeCapitalScore||capitalScore(s),cutoff=+d.relativeCapitalCutoff||0;
  return peer>=cutoff+1.5&&(+e.capitalScore||0)>=74&&(+e.tradeSetupScore||0)>=78&&(+m.technical||0)>=62&&(+m.leadership||0)>=65&&(+m.momentum||0)>=56&&(+m.entry||0)>=56&&(+m.risk||100)<=72;
}

function Card({s,decision=null}){
  const d=decision||fd(s),a=d.action,e=event(s);
  return <article className={`idea ${cls(a)}`}>
    <div className="top"><div><h3>{sym(s)}</h3><p>{name(s)}</p></div><b className={`pill ${cls(a)}`} style={c1HoldPillStyle(a)} >{c1HoldPillLabel(a)}</b></div>
    {s.outsideBroadUniverse&&<p className="scopeNotice">Standalone result — outside today’s Opportunities universe and relative capital ranking.</p>}
    <div className="badges"><span className="themeTag">{theme(s)}</span><span className="entryTag">Entry: {entry(s)}</span>{e?.label&&<span className="eventTag">{e.label}</span>}</div>
    <div className="price"><b>{money(price(s))}</b><b className={chg(s)>=0?"pos":"neg"}>{pct(chg(s))}</b></div>
    <p className="why">{c1PlainDecisionReason({action:a,reason:d.reason,stock:s,decision:d})}</p>
    <div className="decision"><div><small>Timing</small><b>{d.timing}</b></div><div><small>Size</small><b>{d.size}</b></div><div><small>Priority</small><b>{d.priority}</b></div></div>
    <div className="plan"><small>Plan</small><b>{c1DecisionTrigger({action:a,reason:d.reason,stock:s,decision:d})}</b></div>
  </article>;
}
function RecentSignalChanges({rows=[]}){if(!rows.length)return null;return <section className="card"><h2>Recent Signal Changes</h2><p className="sub">Previous Buy signals now need review.</p><div className="scroll"><table><thead><tr><th>Symbol</th><th>Change</th><th>Price</th><th>Why It Changed</th><th>What Would Improve It</th></tr></thead><tbody>{rows.map(s=><tr key={`change-${sym(s)}`}><td><b>{sym(s)}</b></td><td><span className="signalChange">Buy → {act(s)}</span></td><td>{money(price(s))}</td><td>{c1PlainDecisionReason({action:act(s),reason:fd(s).reason,stock:s,decision:fd(s)})}</td><td>{c1DecisionTrigger({action:act(s),reason:fd(s).reason,stock:s,decision:fd(s)})}</td></tr>)}</tbody></table></div></section>}
function VerificationPaused({rows=[]}){if(!rows.length)return null;return <section className="card"><h2>⏸ Data Verification Paused</h2><p className="sub">Current data are incomplete; new purchases are paused.</p><div className="scroll"><table><thead><tr><th>Symbol</th><th>Theme</th><th>Price</th><th>Status</th><th>Next Step</th></tr></thead><tbody>{rows.map(s=><tr key={`paused-${sym(s)}`}><td><b>{sym(s)}</b>{priorActionableSignal(s)&&<span className="dataBlockTag">Previously {s.signalChange.from}</span>}</td><td>{theme(s)}</td><td>{money(price(s))}</td><td>{s.clientSnapshotFallback?"Prior device snapshot — live refresh failed.":s.dataFeedSnapshotStale?"Server snapshot verification paused.":"Verification paused — not a stock downgrade."}</td><td>Current verified prices are required before buying.</td></tr>)}</tbody></table></div></section>}
function OnDeck({rows,feedHealth={status:"healthy",coverage:100}}){const systemBlocked=["unavailable","stale","incomplete"].includes(feedHealth.status);return <section className="card"><h2>🟡 On Deck</h2>{systemBlocked&&<div className="feedBanner"><b>{feedHealth.status==="stale"?"Live refresh unavailable":feedHealth.status==="incomplete"?"Broad quote verification incomplete":"Fundamental feed temporarily unavailable"}</b><span> New purchases are paused until current data are verified.</span></div>}<p className="sub">Near-Buy candidates awaiting an entry trigger.</p>{rows.length?<div className="scroll"><table><thead><tr><th>Symbol</th><th>Theme</th><th>Price</th><th>Why Wait</th><th>Next Trigger</th></tr></thead><tbody>{rows.map(s=><tr key={sym(s)}><td><b>{sym(s)}</b>{priorActionableSignal(s)&&<span className="dataBlockTag">Recent {s.signalChange.from} → Watch</span>}{dataQualityBlocked(s)&&!systemBlocked&&<span className="dataBlockTag">Verifying</span>}</td><td>{theme(s)}</td><td>{money(price(s))}</td><td>{c1PlainDecisionReason({action:"WATCH",reason:onDeckReason(s,systemBlocked),stock:s,decision:fd(s)})}</td><td>{c1DecisionTrigger({action:act(s),reason:fd(s).reason,stock:s,decision:fd(s)})}</td></tr>)}</tbody></table></div>:<div className="emptyState"><b>{systemBlocked?"No verified On Deck candidates are available right now.":"No stocks currently qualify for On Deck."}</b><span>{systemBlocked?"Required verification is unavailable, so the screener will not manufacture a Watch or Buy signal.":"Reload completed. Nothing in this universe is presently close enough to the Buy standard for active monitoring."}</span></div>}</section>}
function fullMarketCoverageFallback(scope={}){if(scope.fullMarketDiscoveryIssue==="bulk_entitlement_required"){const discovered=Number(scope.fullMarketSourceUniverseSize)||0,fallback=Number(scope.universeSize)||0;return `${discovered>0?`${discovered.toLocaleString()} U.S.-listed common stocks were discovered, but `:""}the current FMP entitlement does not provide a required broad-market endpoint. The ${fallback.toLocaleString()}-name strategic and market-cycle fallback remains active; it is not being presented as complete-market coverage.`;}return"The full-market discovery snapshot is temporarily unavailable. The strategic and market-cycle universe remains active, but wider-market coverage is incomplete and is shown explicitly rather than silently implied.";}
function calc(p,live){const sh=+p.shares||0,c=+p.avgCost||0,pr=+live||0,v=sh*pr,cb=sh*c,g=v-cb;return{shares:sh,avgCost:c,price:pr,value:v,costBasis:cb,gainLoss:g,gainLossPct:cb?g/cb*100:0};}
function extract(d){for(const x of[d?.stock,d?.result,d?.data,d])if(x&&typeof x==="object"&&!Array.isArray(x)&&(sym(x)||Number.isFinite(price(x))))return x;return null;}
function winnerHistoryFor(p={}){
  if(p?.winnerHistory&&typeof p.winnerHistory==="object")return p.winnerHistory;
  if(sym(p)==="IOVA"&&Math.floor(+p.shares||0)===182)return{trimCount:2,trimmedShares:218,originalShares:400,lastTrimAt:"2026-08-21T00:00:00.000Z",lastTrimPrice:8.96,lastTrimExtension:null};
  return{};
}

// Display only. Compare the saved balance with the same actual books used
// by the server. Projected orders and the pre-fill plan never fund this view.
function c1CashReviewNotice(view){
  const decision=view?.decision,plan=view?.openingPlan;
  if(!decision?.current||decision.accountMismatch||decision.currentCashSource!=='confirmed-brokerage-balance'||
    decision.cashAccountingStatus?.status!=='applied'||decision.cashAccounting?.sourceSessionDate!==decision.sourceSessionDate)return null;
  const cash=decision.brokerageCash,required=plan?.cashAccountingStatus==='review-required';
  if(plan&&(!required||plan.sourceSessionDate!==decision.sourceSessionDate||plan.providerVerified!==true))return null;
  const unavailable=required?{paused:true,message:'The cash difference could not be verified. Check the saved balance and review account activity.'}:null;
  if(!Number.isFinite(cash)||!decision.brokerageCashCurrent||(plan&&plan.brokerageCash!==cash))return unavailable;
  let activityCash;
  if(!plan&&view.intradaySession?.fills?.length){
    // With saved fills the decision carries the reconciled post-fill amount.
    // The completed books alone would omit those fills.
    if(view.intradaySession.revision!==decision.revision)return null;
    activityCash=decision.recordedLedgerCash;
  }else{
    const books=plan?plan.openingBooks:decision.financialOpeningBooks;
    const amounts=['base','cooldown15','sector40'].map(id=>books?.[id]?.cash);
    if(!amounts.every(Number.isFinite)||Object.keys(books).length!==amounts.length)return unavailable;
    activityCash=amounts.reduce((total,value)=>total+value,0);
  }
  const difference=activityCash-cash;
  if(!Number.isFinite(activityCash)||!Number.isFinite(difference)||Math.abs(difference)<=5)return unavailable;
  const amount=Math.abs(difference).toLocaleString('en-US',{style:'currency',currency:'USD'});
  const message='Recorded activity implies '+amount+(difference>0?' more':' less')+' cash than the saved Schwab balance.';
  return {paused:required,message};
}

function c1ApprovedRepairReceipt(view){
  const receipt=view?.approvedAccountRepairReceipt;
  return receipt?.contract==='c1-approved-account-repair-receipt-v1'&&receipt.status==='applied'&&
    receipt.authorizationId==='c1-owner-approved-repair-20261125'&&/^[a-f0-9]{64}$/.test(receipt.reviewId||'')&&
    /^[a-f0-9]{64}$/.test(receipt.attributionProposalId||'')&&receipt.originalRecordsPreserved===true&&
    Number.isSafeInteger(receipt.revision)&&receipt.revision===view.decision?.revision&&Array.isArray(receipt.basisCorrections)&&
    receipt.basisCorrections.length<=20&&receipt.basisCorrections.every(row=>row&&typeof row.symbol==='string'&&
      /^[A-Z][A-Z0-9.-]{0,15}$/.test(row.symbol)&&Number.isSafeInteger(row.remainingShares)&&row.remainingShares>=0&&
      Number.isFinite(row.basisBefore)&&row.basisBefore>=0&&Number.isFinite(row.basisAfter)&&row.basisAfter>=0)?receipt:null;
}
function c1ApprovedPortfolioBasis(portfolio,view){
  const receipt=c1ApprovedRepairReceipt(view);if(!receipt||!Array.isArray(portfolio))return portfolio;
  const canonical=mergeC1AccountPortfolio(portfolio,view.decision),corrections=receipt.basisCorrections;
  let changed=false;
  const rows=portfolio.map(position=>{
    if(position.role!=='Swing'||CASH.includes(position.symbol))return position;
    const matches=corrections.filter(row=>row.symbol===position.symbol),held=canonical.filter(row=>row.role==='Swing'&&row.symbol===position.symbol);
    if(matches.length!==1||held.length!==1)return position;
    const correction=matches[0],recorded=held[0],shares=Number(position.shares);
    if(!Number.isSafeInteger(correction.remainingShares)||correction.remainingShares<=0||shares!==correction.remainingShares||recorded.shares!==shares||
      !Number.isFinite(correction.basisBefore)||correction.basisBefore<0||!Number.isFinite(correction.basisAfter)||correction.basisAfter<=0||
      !Number.isFinite(recorded.avgCost)||recorded.avgCost<=0||Math.abs(recorded.avgCost-correction.basisAfter/shares)>1e-6||
      !Number.isFinite(Number(position.avgCost)))return position;
    if(Number(position.avgCost)===recorded.avgCost)return position;
    if(Math.abs(Number(position.avgCost)-correction.basisBefore/shares)>.0200001)return position;
    changed=true;return {...position,avgCost:recorded.avgCost};
  });
  return changed?rows:portfolio;
}

export default function Home(){
  const[tab,setTab]=useState("opportunities"),[stocks,setStocks]=useState([]),[themeStocks,setThemeStocks]=useState([]),[selectedTheme,setSelectedTheme]=useState("ai_compute");
  const[portfolio,setPortfolio]=useState([]),[analyzedRows,setResults]=useState([]);
  const results=useMemo(()=>currentC1HoldingRows(portfolio,analyzedRows),[portfolio,analyzedRows]);
  const[holdingsComparison,setHoldingsComparison]=useState(null);
  const[accountResult,setAccountView]=useState(null),[accountAbsent,setAccountAbsent]=useState(false),[accountBusy,setAccountBusy]=useState(false),[accountError,setAccountError]=useState("");
  const partialReview=accountResult?.partialMarketReview?accountResult:null;
  const accountView=partialReview?null:accountResult;
  const[accountResponseVerified,setAccountResponseVerified]=useState(false);
  const accountRequestId=useRef(0);
  const screenRequestId=useRef(0);
  const[stopVerification,setStopVerification]=useState({}),[stopVerifying,setStopVerifying]=useState({});
  const[stopVerificationStatus,setStopVerificationStatus]=useState({});
  const stopRequests=useRef(new Set());
  const stopVerificationContext=useRef(null),stopAccountObserved=useRef(null),stopVerifier=useRef(null);
  const[,invalidateStopOwnership]=useState(0);
  function observeStopOwnership(decision){
    const identity=c1StopDecisionIdentity(decision);
    if(stopAccountObserved.current!==identity){stopAccountObserved.current=identity;invalidateStopOwnership(n=>n+1);}
  }
  function readStopBinding(){
    return c1StopVerificationCurrent(stopVerificationContext.current,{accountOwner:accountRequestId.current,
      portfolioOwner:syncPullId.current,observedDecision:stopAccountObserved.current,enteredPortfolio:localStorage.getItem(KEY)||'[]'});
  }
  if(!stopVerifier.current)stopVerifier.current=createC1StopVerification(readStopBinding,()=>{
    const context=stopVerificationContext.current;
    return readStopBinding()?JSON.stringify([context.decisionIdentity,context.portfolioSignature]):null;
  });
  useEffect(()=>()=>stopVerifier.current.cancel(),[]);
  const syncRevision=useRef({key:"",etag:null}),syncQueue=useRef(Promise.resolve()),syncPullId=useRef(0),syncWriteId=useRef(0),syncDirty=useRef(false);
  const [coreCashReviewPending,setCoreCashReviewPending]=useState(false),coreCashEditOwner=useRef(0);
  function observeCoreHoldingsEdit(before,after){
    if(c1CoreHoldingsSignature(before)===c1CoreHoldingsSignature(after))return;
    coreCashEditOwner.current++;setCoreCashReviewPending(true);
  }
  function publishC1AccountState(state){
    if(Object.prototype.hasOwnProperty.call(state,'view'))setAccountView(state.view);
    if(state.coreCashReviewOwner===coreCashEditOwner.current&&!syncDirty.current)setCoreCashReviewPending(false);
    if(Object.prototype.hasOwnProperty.call(state,'absent'))setAccountAbsent(state.absent);
    if(Object.prototype.hasOwnProperty.call(state,'verified'))setAccountResponseVerified(state.verified);
    if(Object.prototype.hasOwnProperty.call(state,'error'))setAccountError(state.error);
  }
  async function refreshC1Account(body=null,{readOnly=!body,sharedReview=false,publish=publishC1AccountState,publishPortfolio=setPortfolio}={}){
    const requestId=++accountRequestId.current,key=localStorage.getItem(SYNC_KEY)||"";
    if(!key){observeStopOwnership(null);publish({view:null,absent:false,verified:false});if(body)throw new Error("Connect your existing portfolio sync key first.");return null;}
    setAccountResponseVerified(false);
    const sharedCashOwner=sharedReview&&!syncDirty.current?coreCashEditOwner.current:undefined;
    let recovered=false;
    try{
      const r=await fetch('/api/c1-account',{method:readOnly?'GET':'POST',headers:{authorization:`Bearer ${key}`,...(sharedReview?{'x-c1-account-tabs':'1','x-c1-opening-copies':'1','x-c1-defer-trade-history':'1'}:{}),...(readOnly?{}:{'content-type':'application/json'})},...(readOnly?{}:{body:JSON.stringify(body||{operation:'refresh-analysis'})}),cache:'no-store'});
      if(sharedReview&&readOnly&&r.status===504){
        const error=new Error('The live account review timed out.');error.code='ACCOUNT_RESPONSE_TIMEOUT';throw error;
      }
      const d=await readC1AccountResponse(r,{stage:sharedReview?'opening-review':readOnly?'account-read':'account-refresh'});
      if(requestId!==accountRequestId.current)return;
      if(!r.ok){
        if(readOnly&&r.status===503&&d.code==='PARTIAL_MARKET_REVIEW'&&d.partialMarketReview?.contract==='c1-partial-market-review-v1'&&d.partialMarketReview.executable===false){
          observeStopOwnership(null);publish({view:{key,partialMarketReview:d.partialMarketReview},absent:false,verified:false,error:""});return null;
        }
        if(r.status===409&&!readOnly&&body?.operation!=='update-brokerage-cash'){
          const latest=await fetch('/api/c1-account',{method:'GET',headers:{authorization:`Bearer ${key}`},cache:'no-store'}),view=await readC1AccountResponse(latest,{stage:'conflict-recovery'});
          if(requestId!==accountRequestId.current)return;
          if(latest.ok){
            observeStopOwnership(view.decision);bindC1JourneyReceipt(view,latest);publish({view,absent:false,verified:true});recovered=true;
            if(body?.operation==='record-intraday'&&key===localStorage.getItem(SYNC_KEY)&&
              view.intradaySession?.tickets?.some(row=>row.id===body.ticket.id&&JSON.stringify(row)===JSON.stringify(body.ticket)))return view;
          }
        }
        if(r.status===404&&!body){observeStopOwnership(null);publish({view:null,absent:true,verified:false});return null;}
        if([401,403].includes(r.status)){observeStopOwnership(null);publish({view:null,absent:false,verified:false});}
        const failure=new Error(recovered&&body?.operation==='record-intraday'?'The saved account changed. Check Saved completed trades before trying again.':recovered?'Your saved account was reloaded. Please retry the change.':r.status===409&&body?.operation==='update-brokerage-cash'?'The saved account changed. Reload before updating brokerage cash.':d.error||"C1 account refresh failed.");
        failure.uncertainTradeWrite=r.status>=500&&body?.operation==='record-intraday';throw failure;
      }
      observeStopOwnership(d.decision);
      if(c1ApprovedRepairReceipt(d)){
        await syncQueue.current;
        if(requestId!==accountRequestId.current||localStorage.getItem(SYNC_KEY)!==key)return;
        if(!syncDirty.current){
          if(syncRevision.current.key!==key||!syncRevision.current.etag)await pullCloudPortfolio(key,[],true,d);
          if(requestId!==accountRequestId.current||localStorage.getItem(SYNC_KEY)!==key)return;
          if(syncRevision.current.key===key&&syncRevision.current.etag&&!syncDirty.current){
            const entered=JSON.parse(localStorage.getItem(KEY)||'[]'),resolved=c1ApprovedPortfolioBasis(entered,d);
            if(resolved!==entered){
              localStorage.setItem(KEY,JSON.stringify(resolved));publishPortfolio(resolved);
              if(!await pushCloudPortfolio(resolved,key))setAccountError('The approved account repair is saved. Portfolio synchronization is pending.');
            }
          }else setAccountError('The approved account repair is saved. Portfolio synchronization is pending.');
        }
      }
      if(d.decision?.nonCashAdoptions?.length){
        const entered=JSON.parse(localStorage.getItem(KEY)||'[]'),resolved=resolveC1NonCashPortfolio(entered,d.decision);
        if(JSON.stringify(entered)!==JSON.stringify(resolved)){localStorage.setItem(KEY,JSON.stringify(resolved));publishPortfolio(resolved);}
      }
      bindC1JourneyReceipt(d,r);
      if(readOnly)try{window.dispatchEvent(new CustomEvent('c1-account-read-observed'));}catch{}
      publish({view:d,absent:false,verified:true,error:"",...(d.sharedTabOpening&&sharedCashOwner!==undefined?{coreCashReviewOwner:sharedCashOwner}:{})});return d;
    }catch(error){
      if(requestId!==accountRequestId.current)return;
      if(!recovered)observeStopOwnership(null);
      publish({...(recovered?{}:{verified:false,...(sharedReview&&readOnly&&error.code==='ACCOUNT_RESPONSE_TIMEOUT'?{view:null}:{})}),absent:false});throw error;
    }
  }
  async function prepareC1Execution(view,{publish=publishC1AccountState}={}){
    if(!view?.decision?.current)return view;
    const requestId=accountRequestId.current,key=localStorage.getItem(SYNC_KEY)||"";
    if(!key)return;
    const coreCashReviewOwner=coreCashEditOwner.current,portfolioWritePending=syncDirty.current;
    const screenOwner=screenRequestId.current;
    const isCurrent=()=>requestId===accountRequestId.current&&screenOwner===screenRequestId.current&&localStorage.getItem(SYNC_KEY)===key;
    try{
      const {response:r,execution}=await readC1OpeningReview(key,isCurrent,fetch,{deferTradeHistory:true});
      if(!isCurrent())return;
      if(!r.ok)throw new Error(execution.error||'Opening checks unavailable.');
      const completedDecision=execution.actionVersion?execution.completedDecision:execution.decision;
      if(completedDecision?.decisionId!==view.decision.decisionId||completedDecision?.revision!==view.decision.revision){
        observeStopOwnership(null);
        throw new Error('The account changed during opening verification. Tap Reload to recheck the current account.');
      }
      bindC1JourneyReceipt(execution,r);
      const completed=inheritC1JourneyReceipt({...execution,decision:execution.actionVersion?execution.decision:view.decision},execution);
      if(execution.actionVersion)observeStopOwnership(completed.decision);
      publish({view:completed,...(!portfolioWritePending?{coreCashReviewOwner}:{})});return completed;
    }catch(error){
      if(isCurrent()){const paused=inheritC1JourneyReceipt({...view,openingError:error.message},view);publish({view:paused});return paused;}
    }
  }
  async function recoverC1Account(){
    setAccountBusy(true);setErr('');setAccountError('');
    try{const view=await refreshC1Account({operation:'refresh-account-inputs'});if(view)await prepareC1Execution(view);}catch(error){setAccountError(error.message);}finally{setAccountBusy(false);}
  }
  async function correctEnteredC1Date(symbol,openedAt){
    const issues=c1AccountDifferences(accountView?.decision,portfolio);
    if(!issues.length||!issues.every(row=>row.dateOnly)||!issues.some(row=>row.symbol===symbol&&row.entered===openedAt))return;
    setAccountBusy(true);setAccountError('');
    try{await refreshC1Account({operation:'correct-opening-date',symbol,openedAt,expectedRevision:accountView.decision.revision});}
    catch(e){setAccountError(e.message);}finally{setAccountBusy(false);}
  }
  async function startC1Account(){setAccountBusy(true);setAccountError("");setErr("");try{const capitalRecord=JSON.parse(localStorage.getItem(C1_DRAWDOWN_KEY)||"{}");await refreshC1Account({operation:'adopt',portfolio:portfolio.map(p=>({...p,shares:Number(p.shares),avgCost:Number(p.avgCost)})),capitalRecord,prospectiveLegacyAdoptionConfirmed:capitalRecord.version===null&&capitalRecord.portfolioSignature==null&&capitalRecord.reconciliationRequired===true});}catch(e){setAccountError(e.message);}finally{setAccountBusy(false);}}
  async function reviewMRNAAdoption(expectedRevision){
    await syncQueue.current;
    if(syncDirty.current||syncStatus!=='Synced')throw new Error('Sync the saved portfolio before reviewing adoption.');
    const key=localStorage.getItem(SYNC_KEY)||'';
    const response=await fetch('/api/c1-account',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({operation:'review-mrna-adoption',expectedRevision})});
    const value=await response.json();if(!response.ok)throw new Error(value.error||'Adoption review unavailable');return value.adoptionReview;
  }
  async function confirmMRNAAdoption(reviewId,expectedRevision){
    setAccountBusy(true);setAccountError('');
    try{
      await syncQueue.current;
      if(syncDirty.current||syncStatus!=='Synced')throw new Error('Sync the saved portfolio and review MRNA adoption again before confirming.');
      const view=await refreshC1Account({operation:'confirm-mrna-adoption',reviewId,expectedRevision,confirmed:true});
      if(!view?.decision?.nonCashAdoptions?.some(e=>e.id===reviewId))throw new Error('Adoption was not confirmed. Reload before retrying.');
      const updated=resolveC1NonCashPortfolio(JSON.parse(localStorage.getItem(KEY)||'[]'),view.decision);
      localStorage.setItem(KEY,JSON.stringify(updated));setPortfolio(updated);setResults([]);
      if(!await pushCloudPortfolio(updated))setAccountError('MRNA adoption is saved in C1. Portfolio sync needs a retry; do not convert or buy again. Reload restores ownership from the adoption receipt.');
    }finally{setAccountBusy(false);}
  }
  async function updateBrokerageCash(brokerageCash,expectedRevision){
    setAccountBusy(true);setAccountError('');
    try{
      if(coreCashReviewPending){
        await syncQueue.current;
        if(syncDirty.current)throw new Error('Sync the Core holding change before confirming brokerage cash.');
      }
      const saved=await refreshC1Account({operation:'update-brokerage-cash',brokerageCash,expectedRevision});
      if(!saved||saved.decision?.brokerageCash!==brokerageCash)throw new Error('Brokerage cash was not confirmed. Reload the saved account before retrying.');
      return saved;
    }finally{setAccountBusy(false);}
  }
  function saveInitialC1StrategyCash(event){
    event.preventDefault();setAccountError('');
    if(accountView||!accountAbsent){setAccountError('Load the saved account before changing cash.');return;}
    if(!initialStrategyCashInput.trim()){setAccountError('Enter initial C1 strategy cash.');return;}
    try{save(seedInitialC1StrategyCash(portfolio,Number(initialStrategyCashInput)));setInitialStrategyCashInput('');}catch(error){setAccountError(error.message);}
  }
  function captureC1PortfolioInput(){
    return {key:localStorage.getItem(SYNC_KEY),signature:localStorage.getItem(KEY)||'[]',revision:syncRevision.current};
  }

  async function syncC1RecordedPortfolio(decision,input,accountOwner,refreshAnalysis=true){
    const queue=syncQueue.current;
    await queue;
    const isCurrent=()=>input.key&&input.key===localStorage.getItem(SYNC_KEY)&&accountOwner===accountRequestId.current;
    if(!isCurrent()||queue!==syncQueue.current||syncDirty.current)return false;
    const revision=syncRevision.current,signature=localStorage.getItem(KEY)||'[]';
    if(revision.key!==input.key||!(typeof revision.etag==='string'&&/^"[^"\r\n]+"$/.test(revision.etag))||
       typeof revision.portfolioSignature!=='string')return false;
    // The existing verified in-kind adoption receipt can project saved rows
    // while the raw portfolio still points at its preceding strong ETag.
    if(revision.portfolioSignature!==signature&&JSON.stringify(resolveC1NonCashPortfolio(
       JSON.parse(revision.portfolioSignature),decision))!==signature)return false;
    const entered=JSON.parse(signature),updated=mergeC1AccountPortfolio(entered,decision);
    if(input.revision!==revision&&input.signature!==signature){
      // A disjoint Core edit can be retained. New Swing, cash or overlapping
      // ownership needs review before projecting an already saved record.
      const nonCore=rows=>rows.filter(p=>p.role!=='Core');
      const core=rows=>rows.filter(p=>p.role==='Core');
      const swingSymbols=new Set(nonCore(updated).map(p=>p.symbol));
      if(JSON.stringify(nonCore(JSON.parse(input.signature)))!==JSON.stringify(nonCore(entered))||
         JSON.stringify(core(entered))!==JSON.stringify(core(updated))||
         core(entered).some(p=>swingSymbols.has(p.symbol)))return false;
    }
    const updatedSignature=JSON.stringify(updated);
    localStorage.setItem(KEY,updatedSignature);setPortfolio(updated);setResults([]);setAnalysisCapitalReady(false);
    const synced=await pushCloudPortfolio(updated,input.key,revision.c1ControlState,{revision,isCurrent});
    if(synced&&isCurrent()&&localStorage.getItem(KEY)===updatedSignature){
      if(refreshAnalysis)await analyze(updated);
    }
    return synced;
  }

  async function saveC1Activity(record,expectedRevision){
    setAccountBusy(true);setErr('');
    try{
      const input=captureC1PortfolioInput(),request=refreshC1Account({operation:'record-session',record,expectedRevision});
      const accountOwner=accountRequestId.current,d=await request;
      if(d&&!await syncC1RecordedPortfolio(d.decision,input,accountOwner))setErr('The session is saved. Portfolio sync needs a retry; do not record this session again.');
    }catch(e){setErr(e.message);}finally{setAccountBusy(false);}
  }

  function startSaleReview(view,ticket,key,owner){
    const screen=screenRequestId.current,revision=syncRevision.current,pull=syncPullId.current,write=syncWriteId.current;
    const isCurrent=()=>accountRequestId.current===owner&&screenRequestId.current===screen&&
      syncPullId.current===pull&&syncWriteId.current===write&&syncRevision.current===revision&&!syncDirty.current&&
      revision.key===key&&localStorage.getItem(SYNC_KEY)===key&&localStorage.getItem(KEY)===revision.portfolioSignature;
    if(!isCurrent())return;
    // Preserve the receipt and recorder. Never carry a former buy plan
    // across the save while the new decision is pending or unavailable.
    const decision=view.completedDecision||view.decision;
    observeStopOwnership(decision);
    publishC1AccountState({view:{...view,decision,openingPlan:null,manualRecommendations:null,
      executionDecision:null,purchaseDiagnostics:null,actionVersion:null,openingError:null}});
    void reviewAfterR6Sale({view,ticket,key,isCurrent,
      notice:(state,message)=>setSaleReview({owner,screen,pull,write,state,message}),
      accept:(execution,response)=>{
        bindC1JourneyReceipt(execution,response);
        observeStopOwnership(execution.decision);
        publishC1AccountState({view:execution,verified:true});
      }
    }).catch(()=>{}); // A lost browser context cannot turn a receipt into a failed save.
  }

  async function saveC1Intraday(ticket,expectedRevision){
    setAccountBusy(true);setErr('');
    try{
      const input=captureC1PortfolioInput(),plannedSale=ticket.side==='sell'&&ticket.saleSelection?.kind==='planned';
      const request=refreshC1Account({operation:'record-intraday',ticket,expectedRevision,preferTradeReceipt:true,...(plannedSale?{preferSaleReceipt:true}:{})});
      let accountOwner=accountRequestId.current,d;
      try{d=await request;}catch(error){
        // An interrupted reply can follow a committed write. Only read the
        // same account and accept its exact ticket. Never replay the POST.
        const uncertain=error.uncertainTradeWrite||error.code==='FINANCIAL_REQUEST_UNCONFIRMED'||error.name==='TypeError'||String(error.code||'').startsWith('ACCOUNT_RESPONSE_');
        if(!uncertain||accountOwner!==accountRequestId.current||input.key!==localStorage.getItem(SYNC_KEY))throw error;
        const read=refreshC1Account();accountOwner=accountRequestId.current;
        d=await read;
        if(!d?.intradaySession?.tickets?.some(row=>row.id===ticket.id&&JSON.stringify(row)===JSON.stringify(ticket)))
          throw new Error('No matching receipt was found. Your entries are still here. Check Saved completed trades before trying again.');
      }
      if(!d||accountOwner!==accountRequestId.current||input.key!==localStorage.getItem(SYNC_KEY))throw new Error('Trade save was interrupted. Reload the saved account before retrying.');
      const savedTicket=d.savedTradeTicket||d.intradaySession?.tickets?.find(row=>row.id===ticket.id);
      if(!savedTicket||JSON.stringify(savedTicket)!==JSON.stringify(ticket))throw new Error('The recorder did not confirm the trade was retained. Reload the saved account before retrying.');
      let warning='';
      try{
        // A new R6 review is independent of recording completed fills. In
        // particular it must not replace the next form or its receipt.
        if(!await syncC1RecordedPortfolio(d.decision,input,accountOwner,!d.decision.weeklyPolicy))warning='The trade is saved. Portfolio sync needs a retry; do not enter this trade again.';
      }catch(error){warning='The trade is saved. Account analysis needs a refresh; do not enter this trade again.';}
      if(warning)setErr(warning);
      else if(ticket.side==='sell'&&d.decision?.weeklyPolicy?.contract==='c1-r6-feasible-weekly-retain-six-v1'){
        try{startSaleReview(d,savedTicket,input.key,accountOwner);}
        catch{setErr('Sale saved. Reload to retry the review without recording the sale again.');}
      }
      return {view:d,ticket:savedTicket,warning};
    }finally{setAccountBusy(false);}
  }

  async function saveR6TemporaryQqqFill(ticket,onSaved=()=>{}){
    setAccountBusy(true);setAccountError('');
    const expectedRevision=accountView?.decision?.revision,key=localStorage.getItem(SYNC_KEY)||"";
    if(!Number.isSafeInteger(expectedRevision)){setAccountBusy(false);throw new Error('The saved R6 account version is unavailable. Refresh the account before recording a QQQ fill.');}
    if(!key){setAccountBusy(false);throw new Error('The saved R6 account connection is unavailable. No QQQ fill was recorded.');}
    const exact=fill=>fill&&['id','planId','symbol','side','shares','price','fee','executedAt'].every(key=>fill[key]===ticket[key])&&
      (ticket.exitTrigger===undefined||fill.exitTrigger===ticket.exitTrigger)&&(ticket.nextReviewOpeningDate===undefined||fill.nextReviewOpeningDate===ticket.nextReviewOpeningDate);
    const request=async(operation,payload)=>{
      const response=await fetch('/api/c1-account',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},body:JSON.stringify({operation,...payload}),cache:'no-store'});
      return readC1TemporaryQqqFillReceipt(response,{expectedTicket:ticket,fillId:ticket.id});
    };
    let saved=null;
    try{
      const response=await request('record-temporary-qqq-fill',{ticket,expectedRevision});
      if(exact(response?.savedTemporaryQqqFill))saved=response.savedTemporaryQqqFill;
      else throw new Error('The QQQ recorder did not return the exact saved fill. Check the saved account before retrying.');
    }catch(error){
      // A response can be lost after a conditional account write. Read the
      // separate exact fill ledger without asking index data, never replay.
      try{
        const receipt=await request('read-temporary-qqq-fill',{fillId:ticket.id});
        if(exact(receipt?.savedTemporaryQqqFill))saved=receipt.savedTemporaryQqqFill;
        else throw error;
      }catch{throw new Error('The QQQ fill response was interrupted. The trade was not resubmitted. Check the saved account receipt before trying anything again.');}
    }
    onSaved(saved);
    if(accountView?.r6TemporaryQqqReview)publishC1AccountState({view:{...accountView,r6TemporaryQqqReview:{...accountView.r6TemporaryQqqReview,
      status:'review-running',action:null,reason:'The exact QQQ fill is saved. Positions and cash are synchronizing before the automatic R6 purchase review.'}}});
    try{
      await refreshC1Account({operation:'prepare-execution'});
      return saved;
    }catch(error){
      setAccountError(`The QQQ fill is saved. The automatic follow-up account review did not complete (${error.message}). Do not record the fill again.`);
      // Preserve a disabled, visible status card until a new verified review
      // arrives. This path never leaves a stale actionable recommendation.
      if(accountView?.r6TemporaryQqqReview)publishC1AccountState({view:{...accountView,r6TemporaryQqqReview:{...accountView.r6TemporaryQqqReview,
        status:'failed',action:null,reason:'The actual QQQ fill is saved, but its follow-up R6 account review failed. Refresh the saved account before any dependent purchase.'}}});
      return {...saved,warning:'The fill is saved. Follow-up purchase review failed, so no dependent purchase is authorized.'};
    }finally{setAccountBusy(false);}
  }

  async function confirmR6MissedBuySecondChance(confirmation){
    if(!confirmation?.candidateIdentity||!Number.isSafeInteger(confirmation.accountRevision))throw new Error('The retained offer identity is unavailable. Refresh the account review.');
    setAccountBusy(true);setAccountError('');
    try{
      const d=await refreshC1Account({operation:'review-missed-buy-second-chance',confirmation});
      if(!d?.r6MissedBuySecondChance)throw new Error('The second-chance review did not return a current server result.');
      return d.r6MissedBuySecondChance;
    }finally{setAccountBusy(false);}
  }

  async function saveR6MissedBuySecondChance({intent,confirmation,...ticket}){
    setAccountBusy(true);setAccountError('');
    const expectedRevision=accountView?.decision?.revision,key=localStorage.getItem(SYNC_KEY)||'';
    if(!intent?.id||!confirmation||!Number.isSafeInteger(expectedRevision)||!key)throw new Error('Refresh the saved account before recording the later-date fill.');
    const exact=fill=>fill&&['id','planId','intentId','symbol','side','shares','price','fee','executedAt'].every(field=>fill[field]===ticket[field]);
    try{
      let d;
      try{d=await refreshC1Account({operation:'record-missed-buy-second-chance',intent,confirmation,ticket,expectedRevision});}
      catch(error){
        d=await refreshC1Account();
        const saved=d?.intradaySession?.tickets?.find(row=>row.id===ticket.id);
        if(!exact(saved))throw error;
      }
      const saved=d?.savedTradeTicket||d?.intradaySession?.tickets?.find(row=>row.id===ticket.id);
      if(!exact(saved))throw new Error('The recorder did not confirm the exact later-date fill. Check Saved completed trades before retrying.');
      return saved;
    }finally{setAccountBusy(false);}
  }

  async function correctC1IntradayDetails(ticketId,price,fee,executedAt,expectedRevision){
    setAccountBusy(true);setErr('');
    try{
      const input=captureC1PortfolioInput(),request=refreshC1Account({operation:'correct-intraday-details',ticketId,price,fee,executedAt,expectedRevision});
      const accountOwner=accountRequestId.current,d=await request;
      const savedTicket=d?.intradaySession?.tickets?.find(row=>row.id===ticketId);
      if(!savedTicket||savedTicket.executedAt!==executedAt||savedTicket.price!==price||savedTicket.fee!==fee)throw new Error('C1 did not confirm the corrected trade details. Reload before retrying.');
      try{
        if(!await syncC1RecordedPortfolio(d.decision,input,accountOwner))setErr('The correction is saved. Portfolio sync needs a retry; do not enter the trade again.');
      }catch{setErr('The correction is saved. Portfolio analysis or sync needs a retry; do not enter the trade again.');}
      return savedTicket;
    }finally{setAccountBusy(false);}
  }

  async function correctC1SaleAllocation(proposalId,expectedRevision){
    setAccountBusy(true);setErr('');
    try{
      const input=captureC1PortfolioInput(),request=refreshC1Account({operation:'correct-sale-attribution',proposalId,confirmed:true,expectedRevision});
      const accountOwner=accountRequestId.current,d=await request;
      if(d?.saleAttributionReceipt?.proposalId!==proposalId)throw new Error('C1 did not confirm the sale allocation correction. Reload the saved account before retrying.');
      let warning='';
      try{
        if(!await syncC1RecordedPortfolio(d.decision,input,accountOwner))warning='The allocation correction is saved. Portfolio sync needs a retry; do not record another sale.';
      }catch{warning='The allocation correction is saved. Account analysis needs a refresh; do not record another sale.';}
      if(warning)setErr(warning);
      return {proposalId,warning};
    }finally{setAccountBusy(false);}
  }

  async function reviewBrokerCashHistory(statementText,expectedRevision,targetAccountHash){
    setAccountBusy(true);setAccountError('');
    try{
      await syncQueue.current;
      if(syncDirty.current||syncStatus!=='Synced')throw new Error('Sync the saved portfolio before reviewing brokerage activity.');
      const key=localStorage.getItem(SYNC_KEY)||'';
      const {response,value}=await requestC1BrokerCashReview(key,{statementText,expectedRevision,
        ...(typeof targetAccountHash==='string'&&targetAccountHash?{targetAccountHash}:{})},fetch);
      if(!response.ok)throw new Error(value.error||'Brokerage cash review is unavailable.');
      if(!value.cashReview?.financialValid)throw new Error('The corrected financial replay has not passed validation.');
      return value.cashReview;
    }finally{setAccountBusy(false);}
  }

  async function confirmBrokerCashHistory({reviewId,statementText,expectedRevision,confirmed,attributionConfirmed,targetAccountHash}){
    setAccountBusy(true);setErr('');
    try{
      const input=captureC1PortfolioInput(),request=refreshC1Account({operation:'confirm-broker-cash-history',reviewId,statementText,expectedRevision,confirmed,attributionConfirmed,
        ...(typeof targetAccountHash==='string'&&targetAccountHash?{targetAccountHash}:{})});
      const accountOwner=accountRequestId.current,d=await request;
      if(d?.brokerCashCorrectionReceipt?.reviewId!==reviewId)throw new Error('C1 did not confirm the cash correction. Reload the saved account before retrying.');
      let warning='';
      try{
        if(!await syncC1RecordedPortfolio(d.decision,input,accountOwner))warning='The cash correction is saved. Portfolio sync needs a retry; do not save the correction again.';
      }catch{warning='The cash correction is saved. Account analysis needs a refresh; do not save the correction again.';}
      if(warning)setErr(warning);
      return {reviewId,warning};
    }finally{setAccountBusy(false);}
  }

  async function importPositionContext(context){
    setAccountBusy(true);setErr('');
    try{
      // The displayed revision may predate a background observation. Load the
      // saved account without creating another competing observation write.
      const latest=await refreshC1Account(null,{readOnly:true});
      if(!latest)throw new Error('Reload the saved account before applying purchase history.');
      const d=await refreshC1Account({operation:'record-position-context',context,expectedRevision:latest.decision.revision});
      if(!d)throw new Error('Account refresh changed; retry purchase history.');
      if(JSON.stringify(JSON.parse(localStorage.getItem(KEY)||'[]'))!==JSON.stringify(portfolio))throw new Error('Purchase history is saved; entered holdings changed during the import. Refresh before syncing dates.');
      // Update only evidenced dates and metadata, retaining all entered capital.
      const updated=portfolio.map(p=>{
        const row=d.decision.positions.find(r=>r.symbol===p.symbol);
        return p.role==='Swing'&&row?.entryContext?{...p,openedAt:row.openedAt,entryContext:row.entryContext}:p;
      });
      localStorage.setItem(KEY,JSON.stringify(updated));setPortfolio(updated);
      setResults(current=>current.map(row=>{const held=updated.find(p=>p.symbol===sym(row));return held?.entryContext?{...row,openedAt:held.openedAt,entryContext:held.entryContext}:row;}));
      if(!await pushCloudPortfolio(updated))throw new Error('Purchase history is saved; portfolio synchronization needs a retry.');
    }finally{setAccountBusy(false);}
  }

  const[transactionCheck,setTransactionCheck]=useState(null),[importingTransactions,setImportingTransactions]=useState(false);
  const transactionImportId=useRef(0);
  const transactionSource=useRef(null);
  const[activityComplete,setActivityComplete]=useState(false),[reconcilingAccount,setReconcilingAccount]=useState(false);
  const[marketRadar,setMarketRadar]=useState([]),[feedHealth,setFeedHealth]=useState({status:"healthy",coverage:100,deferred:0}),[themeFeedHealth,setThemeFeedHealth]=useState({status:"healthy",coverage:100,deferred:0});
  const[marketScope,setMarketScope]=useState(null);
  const[syncKey,setSyncKey]=useState(""),[syncInput,setSyncInput]=useState(""),[syncStatus,setSyncStatus]=useState("");
  const[loading,setLoading]=useState(false),[reloading,setReloading]=useState(false),[checking,setChecking]=useState(false),[err,setErr]=useState("");
  const[ns,setNs]=useState(""),[nsh,setNsh]=useState(""),[nc,setNc]=useState(""),[nr,setNr]=useState("Swing"),[symbol,setSymbol]=useState(""),[snap,setSnap]=useState(null),[lastUpdated,setLastUpdated]=useState(null),[portfolioAnalyzedAt,setPortfolioAnalyzedAt]=useState(null),[analysisCapitalReady,setAnalysisCapitalReady]=useState(false);
  const[openedDate,setOpenedDate]=useState("");
  const[initialStrategyCashInput,setInitialStrategyCashInput]=useState('');
  const[marketState,setMarketState]=useState(null);
  const[applicationRefreshAt,setApplicationRefreshAt]=useState(null),[quoteRefreshStatus,setQuoteRefreshStatus]=useState("");
  const[c1Control,setC1Control]=useState({activeCapitalPct:100,cooldown:false,remainingSessions:0,reason:"C1 portfolio drawdown breaker is clear."});
  const manualVerificationPass=useRef(0);
  const openedTabs=useRef(new Set(["opportunities"]));
  const sharedHomeLoad=useRef(null);
  const [sharedLoadSeconds,setSharedLoadSeconds]=useState(null);
  const[marketPreview,setMarketPreview]=useState(null);
  const [saleReview,setSaleReview]=useState(null);
  const datedPreview=!accountView&&!accountAbsent&&syncKey&&marketPreview?.key===syncKey&&
    marketPreview.owner===screenRequestId.current&&marketPreview.review.sourceSessionDate===latestCompletedMarketSessionDay(new Date())?marketPreview.review:null;
  const availableMarketReview=partialReview&&partialReview.key===syncKey&&partialReview.partialMarketReview.sourceSessionDate===latestCompletedMarketSessionDay(new Date())?partialReview.partialMarketReview:datedPreview;
  function loadAccountTabs(pass,pricePortfolio,startedAt){
    setSharedLoadSeconds(null);
    const request=load('opportunities',pass,{pricePortfolio,startedAt});
    sharedHomeLoad.current=request;
    return request;
  }

  useEffect(()=>{
    let local=[];
    try{
      const entered=JSON.parse(localStorage.getItem(KEY)||'[]');
      if(Array.isArray(entered)){
        local=entered.map(p=>({...p,role:role(p.symbol,p.role),winnerHistory:winnerHistoryFor(p)}));
        setPortfolio(local);localStorage.setItem(KEY,JSON.stringify(local));
      }
    }catch{}
    const key=localStorage.getItem(SYNC_KEY)||'';
    let pricePortfolio=local;
    if(key){
      setSyncKey(key);setSyncInput(key);
      pricePortfolio=pullCloudPortfolio(key,local,true).then(()=>{
        try{
          const entered=JSON.parse(localStorage.getItem(KEY)||'[]');
          return Array.isArray(entered)?entered:[];
        }catch{return [];}
      });
    }
    loadAccountTabs(0,pricePortfolio,performance.getEntriesByType('navigation').length?0:performance.now());
  },[]);
  useEffect(()=>{
    const openCashReview=()=>{if(window.location.hash.startsWith('#c1-broker-cash-review='))setTab('account-tools');};
    openCashReview();window.addEventListener('hashchange',openCashReview);return()=>window.removeEventListener('hashchange',openCashReview);
  },[]);
  useEffect(()=>{const update=()=>setMarketState(marketExecutionState(new Date()));update();const timer=setInterval(update,60000);return()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const decision=accountView?.decision,now=new Date();
    const deadlines=(decision?.positions||[]).map(position=>c1PositionPresentation({decision,position,
      stock:results.find(row=>sym(row)===position.symbol)||stocks.find(row=>sym(row)===position.symbol),
      executionDecision:accountView?.executionDecision,now})?.quoteValidUntil).map(Date.parse).filter(stamp=>stamp>=now.getTime());
    const reviewDeadline=Date.parse(accountView?.manualRecommendations?.validUntil);
    if(reviewDeadline>=now.getTime())deadlines.push(reviewDeadline);
    if(!deadlines.length)return;
    const timer=setTimeout(()=>setMarketState(marketExecutionState(new Date())),Math.min(...deadlines)-now.getTime()+1);
    return()=>clearTimeout(timer);
  },[accountView,results,stocks,marketState]);
  useEffect(()=>{
    const now=new Date(),deadlines=Object.values(stopVerification).filter(row=>row.binding===readStopBinding()).map(row=>{
      const position=accountView?.decision?.positions?.find(position=>position.symbol===row.symbol);
      return Date.parse(c1PositionPresentation({decision:accountView?.decision,position,stock:row.stock,
        executionDecision:accountView?.executionDecision,now})?.quoteValidUntil);
    }).filter(stamp=>Number.isFinite(stamp)&&stamp>=now.getTime());
    if(!deadlines.length)return;
    const timer=setTimeout(()=>setMarketState(marketExecutionState(new Date())),Math.min(...deadlines)-now.getTime()+1);
    return()=>clearTimeout(timer);
  },[accountView,stopVerification,marketState]);
  useEffect(()=>{const live=()=>{void handleReload();};window.addEventListener("screener-request-live-refresh",live);return()=>window.removeEventListener("screener-request-live-refresh",live);},[tab,selectedTheme,portfolio]);
  useEffect(()=>{try{window.dispatchEvent(new CustomEvent('c1-refresh-busy',{detail:Boolean(loading||reloading||accountBusy||checking)}));}catch{}},[loading,reloading,accountBusy,checking]);
  useEffect(()=>{if(!loading&&!reloading&&!accountBusy&&accountResponseVerified&&accountView&&!coreCashReviewPending)
    reportC1PublishedJourney(accountView,{generation:screenRequestId.current,paused:Boolean(accountView.openingError||feedHealth.status!=='healthy'||accountView.decision?.current!==true||
      c1ApprovedRepairReceipt(accountView)&&(c1AccountDifferences(accountView.decision,portfolio).length>0||syncDirty.current||syncStatus!=='Synced'))});
  },[loading,reloading,accountBusy,accountResponseVerified,accountView,feedHealth.status,portfolio,syncStatus,coreCashReviewPending]);

  async function performanceHistory(){
    try{const r=await fetch('/api/performance',{cache:'no-store'}),d=await r.json();if(r.ok&&d.persistentStorage!==false&&Array.isArray(d.records))return{records:d.records,available:true};}catch{}
    return{records:[],available:false};
  }
  function screenHealth(meta={},performance={available:false}){const quoteStatus=String(meta?.quoteFeedStatus||"live"),status=meta?.clientSnapshotFallback||quoteStatus==="stale-verified"?"stale":quoteStatus!=="live"?quoteStatus:meta?.fundamentalFeedStatus||"healthy";return{status,coverage:meta?.fundamentalCoveragePct??100,quoteCoverage:meta?.coveragePct??100,deferred:meta?.fundamentalsDeferred??0,persistenceAvailable:performance.available};}
  function pausePriorRows(rows=[]){return rows.map(s=>({...s,clientSnapshotFallback:true,dataFeedSnapshotStale:true}));}
  function decorateSnapshot(rows,performance,meta={}){
    const clientSnapshotFallback=Boolean(meta?.clientSnapshotFallback),dataFeedSnapshotStale=Boolean(clientSnapshotFallback||meta?.quoteFeedStatus&&meta.quoteFeedStatus!=="live");
    // Persistence uses only this symbol's observations, in source order.
    // Avoid converting every historical timestamp for every screen member.
    const history=new Map();
    for(const record of performance.records||[]){
      const symbol=String(record?.symbol||"").toUpperCase();
      if(!history.has(symbol))history.set(symbol,[]);
      history.get(symbol).push(record);
    }
    return(rows||[]).map(s=>({...s,clientSnapshotFallback,dataFeedSnapshotStale:Boolean(s?.dataFeedSnapshotStale||dataFeedSnapshotStale),signalPersistence:{...signalPersistence(history.get(sym(s))||[],sym(s)),historyAvailable:performance.available}}));
  }
  async function fetchScreen(t,verificationPass=0,{full=false,datedScreen=false,includeSymbol="",screenSymbols=accountView?.decision?.stockScreen?.candidates?.map(c=>c.symbol)||[],isCurrent=()=>true}={}){
    const read=async(pass,continuation=false)=>{const symbols=typeof screenSymbols==='function'?screenSymbols():screenSymbols,
      requested=(includeSymbol?`&symbol=${encodeURIComponent(includeSymbol)}`:"")+(symbols.length?`&screenSymbols=${encodeURIComponent(symbols.join(","))}`:datedScreen?"&datedScreen=1":"");
      const response=await fetch(`/api/top5?theme=${encodeURIComponent(t)}&verificationPass=${pass}${full?"":"&compact=1"}${requested}`,{cache:"no-store",...(continuation?{headers:{"X-C1-Scan-Continue":"1"}}:{})});return readTop5Response(response);};
    const initial=await read(verificationPass);
    const d=await continueC1ReadOnlyScan({initial,next:({pass})=>read(verificationPass+pass,true),scanOf:value=>value?.meta?.c1UniverseScan,isCurrent});
    const performance=await performanceHistory();return{...d,stocks:decorateSnapshot(d.stocks||[],performance,d.meta),performance};
  }

  async function load(t,verificationPass=0,{pricePortfolio=portfolio,startedAt}={}){
    const started=Date.now(),requestId=++screenRequestId.current;setReloading(true);setLoading(false);setErr("");
    let accountOwner=null;
    const frame=createC1RefreshFrame(()=>requestId===screenRequestId.current&&(accountOwner===null||accountOwner===accountRequestId.current));
    const view={setResults:frame.defer(setResults),setStocks:frame.defer(setStocks),setFeedHealth:frame.defer(setFeedHealth),setMarketScope:frame.defer(setMarketScope),setMarketRadar:frame.defer(setMarketRadar),setThemeStocks:frame.defer(setThemeStocks),setThemeFeedHealth:frame.defer(setThemeFeedHealth),setLastUpdated:frame.defer(setLastUpdated),setErr:frame.defer(setErr)};
    const accountPublish=frame.defer(publishC1AccountState),portfolioPublish=frame.defer(setPortfolio);
    const holdingQuotes=t==="opportunities"?(async()=>{
      const holdings=Array.isArray(pricePortfolio)?pricePortfolio:await pricePortfolio;
      if(requestId!==screenRequestId.current)return;
      const quoteRows=holdings.length?await fetchHoldingQuotes(holdings,verificationPass>0,results,{isCurrent:()=>requestId===screenRequestId.current}):new Map();
      if(requestId===screenRequestId.current)view.setResults(prior=>holdings.map(p=>holdingQuoteRow(p,quoteRows.get(sym(p)),prior.find(row=>sym(row)===sym(p)))));
      return {holdings,quoteRows};
    })():null;
    let openingReview=null,portfolioPrepared=false,account=null,openingTimedOut=false;
    let portfolioAttempted=false;
    async function preparePortfolio(account,screen,screenError=null){
      if(portfolioAttempted||t!=='opportunities'||account?.decision?.weeklyPolicy?.contract!=='c1-r6-feasible-weekly-retain-six-v1')return;
      portfolioAttempted=true;
      const held=await holdingQuotes;
      if(!held||requestId!==screenRequestId.current||accountOwner!==accountRequestId.current)return;
      const entered=account.decision.nonCashAdoptions?.length?resolveC1NonCashPortfolio(held.holdings,account.decision):held.holdings;
      await analyze(entered,{shared:{requestId,frame,accountOwner,account,screen,screenError,quoteRows:held.quoteRows}});
      portfolioPrepared=true;
    }
    // Candidate names affect transport coverage only. Continuations can include
    // the freshly read account without blocking initial market monitoring.
    let monitoringSymbols=(accountView?.decision?.stockScreen?.candidates||[]).map(row=>row.symbol);
    function savedSyncKey(){
      try{return localStorage.getItem(SYNC_KEY);}catch{return null;}
    }
    const previewKey=savedSyncKey();
    let currentMarketPreview=false;
    const monitoring=t==="opportunities"?fetchScreen(t,verificationPass,{datedScreen:Boolean(previewKey),screenSymbols:()=>monitoringSymbols,isCurrent:()=>requestId===screenRequestId.current})
      .then(value=>{
        const meta=value.meta,review=meta?.marketReview;
        if(previewKey&&requestId===screenRequestId.current&&savedSyncKey()===previewKey&&
           !meta?.clientSnapshotFallback&&review?.contract==='c1-partial-market-review-v1'&&review.executable===false&&
           review.sourceSessionDate===meta.productionPolicy?.sourceSessionDate&&review.sourceSessionDate===latestCompletedMarketSessionDay(new Date())){
          currentMarketPreview=true;setMarketPreview({key:previewKey,owner:requestId,review});
        }
        return {value};
      },error=>({error})):null;
    try{
      const accountRequest=t==="opportunities"?refreshC1Account(null,{sharedReview:true,publish:accountPublish,publishPortfolio:portfolioPublish}):null;
      if(t==="opportunities")accountOwner=accountRequestId.current;
      try{account=await accountRequest;}catch(error){
        if(requestId!==screenRequestId.current||accountOwner!==accountRequestId.current)return;
        view.setErr(error.message);
        if(error.code==='ACCOUNT_RESPONSE_TIMEOUT'&&previewKey&&savedSyncKey()===previewKey){
          // A completed-close read has its own result. Never replay the live
          // opening, a trade submission or a cash update after a deadline.
          openingTimedOut=true;
          const closingRead=refreshC1Account(null,{publish:accountPublish,publishPortfolio:portfolioPublish});
          accountOwner=accountRequestId.current;
          try{
            const closing=await closingRead;
            if(closing?.decision&&requestId===screenRequestId.current&&accountOwner===accountRequestId.current){
              const reason='The live opening review timed out. Showing the saved portfolio at the completed close.';
              account=inheritC1JourneyReceipt({...closing,openingError:reason},closing);
              accountPublish({view:account});view.setErr(reason);
            }
          }catch{/* The independently dated market review remains available. */}
        }
      }
      if(account)monitoringSymbols=(account.decision?.stockScreen?.candidates||[]).map(row=>row.symbol);
      if(requestId!==screenRequestId.current)return;
      // The inherited-position input refresh is still required when that
      // portfolio has legacy rank evidence to collect.
      if(!openingTimedOut&&account?.decision?.weeklyPolicy?.contract==='c1-r6-feasible-weekly-retain-six-v1'&&account.decision.positions.some(position=>position.inheritedRiskOnly&&!position.holdingRank)){
        const supplement=refreshC1Account({operation:'refresh-account-inputs'},{publish:accountPublish,publishPortfolio:portfolioPublish});
        accountOwner=accountRequestId.current;
        account=await supplement;
        if(requestId!==screenRequestId.current)return;
      }
      if(account&&!account.sharedTabOpening&&!openingTimedOut)openingReview=prepareC1Execution(account,{publish:accountPublish});
      const screenSymbols=(account?.decision?.stockScreen?.candidates||[]).map(c=>c.symbol);
      const observed=monitoring?await monitoring:null;if(observed?.error)throw observed.error;
      let d=observed?observed.value:await fetchScreen(t,verificationPass,{screenSymbols,isCurrent:()=>requestId===screenRequestId.current&&(accountOwner===null||accountOwner===accountRequestId.current)});
      const covered=new Set((d.stocks||[]).map(sym)),automatic=d.meta?.datedScreenSymbols;
      const datedMismatch=automatic&&screenSymbols.length&&(
        d.meta.clientSnapshotFallback===true||
        d.meta.productionPolicy?.sourceSessionDate!==account?.decision?.sourceSessionDate||
        account?.decision?.stockScreen?.sourceSessionDate!==account?.decision?.sourceSessionDate||
        account?.decision?.stockScreen?.scan?.complete!==true||
        automatic.length!==screenSymbols.length||automatic.some(symbol=>!screenSymbols.includes(symbol)));
      if(account&&(datedMismatch||screenSymbols.some(symbol=>!covered.has(symbol))))
        d=await fetchScreen(t,verificationPass+1,{screenSymbols,isCurrent:()=>requestId===screenRequestId.current&&(accountOwner===null||accountOwner===accountRequestId.current)});
      if(requestId!==screenRequestId.current)return;
      await preparePortfolio(account,d);
      const health=screenHealth(d.meta,d.performance);
      if(t==="opportunities"){if(!portfolioPrepared)view.setStocks(d.stocks||[]);view.setFeedHealth(health);view.setMarketScope(d.meta||null);view.setMarketRadar((d.meta?.marketCycleRadar?.length?d.meta.marketCycleRadar:(d.themeLeadership||[])).slice(0,6));}else{view.setThemeStocks(d.stocks||[]);view.setThemeFeedHealth(health);}
      const asOf=new Date(d.meta?.snapshotAsOf||Date.now());view.setLastUpdated(Number.isFinite(asOf.getTime())?asOf:new Date());
    }catch(e){if(requestId!==screenRequestId.current)return;await preparePortfolio(account,null,e);view.setErr(e.message);if(t==="opportunities"){view.setStocks(pausePriorRows);view.setFeedHealth(h=>({...h,status:"unavailable"}));}else{view.setThemeStocks(pausePriorRows);view.setThemeFeedHealth(h=>({...h,status:"unavailable"}));}}
    finally{await Promise.allSettled([holdingQuotes,openingReview]);const remaining=650-(Date.now()-started);if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));if(requestId===screenRequestId.current){const published=frame.publish();setReloading(false);if(published){setApplicationRefreshAt(new Date());if(currentMarketPreview&&!account)openedTabs.current.add('portfolio');if(portfolioPrepared){
          openedTabs.current.add('portfolio');
          if(Number.isFinite(startedAt))requestAnimationFrame(()=>requestAnimationFrame(()=>{
            if(requestId===screenRequestId.current&&accountOwner===accountRequestId.current)setSharedLoadSeconds(Math.round((performance.now()-startedAt)/1000));
          }));
        }}}}
  }
  async function fetchStock(s,forceRefresh=false){const r=await fetch(`/api?symbol=${encodeURIComponent(s)}${forceRefresh?"&refresh=1":""}`,{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.detail||d.error);const x=extract(d);if(!x)throw new Error(`No usable data for ${s}`);return x;}
  async function fetchHoldingQuotes(holdings,forceRefresh=false,previousRows=results,{isCurrent=()=>true}={}){
    const symbols=[...new Set(holdings.map(sym).filter(symbol=>symbol&&!CASH.includes(symbol)))];
    if(symbols.length&&isCurrent())setQuoteRefreshStatus('Checking current provider quotes…');
    const fetched=await Promise.allSettled(symbols.map(async symbol=>({...await requestC1StopQuote(symbol),holdingPriceOnly:true})));
    const rows=new Map(),messages=[];
    fetched.forEach((result,index)=>{
      const symbol=symbols[index];
      if(result.status==='fulfilled'){
        const stock=result.value,quote=stock.quoteVerification||{},previous=previousRows.find(row=>sym(row)===symbol);rows.set(symbol,stock);
        const unchanged=previous&&Number(previous.timestamp)===Number(stock.timestamp)&&price(previous)===price(stock);
        const older=previous&&Number(previous.timestamp)>Number(stock.timestamp);
        const outcome=older?'Provider returned an older quote; no new data accepted':quote.providerAttempted&&unchanged||quote.refreshStatus==='provider-unchanged'?'Provider checked; no new quote data received':
          quote.refreshStatus==='rate-limited'?'Refresh rate-limited; no new provider data received':
          quote.newDataAccepted?quote.verifiedRegularSession?'New verified provider quote accepted':'Provider data received but not verified for current regular-session risk':quote.providerAttempted?'Provider checked; no new verified data accepted':'Retained quote; no new provider data received';
        messages.push(`${symbol}: ${outcome}.`);
      }else{rows.set(symbol,{symbol,error:'Current provider verification failed.',staleVerification:true});messages.push(`${symbol}: provider verification failed; no new data accepted.`);}
    });
    if(symbols.length&&isCurrent())setQuoteRefreshStatus(messages.join(' '));
    return rows;
  }
  function holdingQuoteRow(position,quote,prior){
    if(prior?.shares!=null&&!sameC1HoldingPeriod(position,prior)){
      if(quote&&!quote.error&&sym(prior)===sym(position)&&prior.quoteVerification?.verifiedRegularSession===true&&Number(prior.timestamp)>Number(quote.timestamp)){
        const {symbol,ticker,timestamp,quoteVerification,_fmpQuoteProvider,_fmpQuoteEndpoint,_fmpQuoteCache,
          _fmpQuoteFetchedAt,_fmpQuoteObservation,_fmpQuoteRequest}=prior;
        quote={symbol,ticker,price:price(prior),timestamp,quoteVerification,_fmpQuoteProvider,_fmpQuoteEndpoint,holdingPriceOnly:quote.holdingPriceOnly,
          _fmpQuoteCache,_fmpQuoteFetchedAt,_fmpQuoteObservation,_fmpQuoteRequest};
      }
      prior=null;
    }
    if(CASH.includes(sym(position)))return {...position,...calc(position,position.avgCost||1),role:role(position.symbol,position.role)};
    if(!quote||quote.error)return {...prior,...position,error:quote?.error||'Current quote unavailable.',staleVerification:true};
    if(prior?.quoteVerification?.verifiedRegularSession===true&&Number(prior.timestamp)>Number(quote.timestamp))
      return {...prior,...position,...calc(position,price(prior)),holdingPriceOnly:quote.holdingPriceOnly||prior.holdingPriceOnly,role:role(position.symbol,position.role)};
    const verified=quote.quoteVerification?.verifiedRegularSession===true;
    return {...prior,...quote,...calc(position,price(quote)),error:quote.error,staleVerification:Boolean(quote.staleVerification||!verified&&prior?.staleVerification),
      clientSnapshotFallback:Boolean(quote.clientSnapshotFallback||!verified&&prior?.clientSnapshotFallback),dataFeedSnapshotStale:Boolean(quote.dataFeedSnapshotStale||!verified&&prior?.dataFeedSnapshotStale),
      stale:Boolean(quote.stale||!verified&&prior?.stale),staleFallback:Boolean(quote.staleFallback||!verified&&prior?.staleFallback),current:quote.current,
      role:role(position.symbol,position.role),winnerHistory:position.winnerHistory||winnerHistoryFor(position),openedAt:position.openedAt||null,lastTradeAt:position.lastTradeAt||position.openedAt||null};
  }
  async function pushCloudPortfolio(rows,key=syncKey,riskState=null,basis=null){
    if(!key)return false;
    const writeId=++syncWriteId.current;syncPullId.current++;syncDirty.current=true;
    const task=syncQueue.current.then(async()=>{
      const sameConnection=()=>!basis||localStorage.getItem(SYNC_KEY)===key&&basis.revision===syncRevision.current;
      try{
        const portfolioSignature=JSON.stringify(rows);
        if(basis&&(!basis.isCurrent()||!sameConnection()||
           writeId!==syncWriteId.current||localStorage.getItem(KEY)!==portfolioSignature))return false;
        setSyncStatus('Syncing…');
        let storedRisk={};try{storedRisk=JSON.parse(localStorage.getItem(C1_DRAWDOWN_KEY)||"{}");}catch{}
        const c1ControlState=riskState||c1Control?.state||storedRisk;
        const expectedEtag=basis?basis.revision.etag:syncRevision.current.key===key?syncRevision.current.etag:null;
        const r=await fetch('/api/portfolio-sync',{method:'PUT',headers:{'content-type':'application/json',authorization:`Bearer ${key}`},body:JSON.stringify({portfolio:rows,c1ControlState,expectedEtag})}),d=await r.json();
        if(!sameConnection())return false;
        if(!r.ok)throw new Error(r.status===409?'Sync conflict: another device saved changes. Your local edit is retained. Review Account settings.':d.error||'Sync failed');
        if(basis&&(d.ok!==true||!(typeof d.etag==='string'&&/^"[^"\r\n]+"$/.test(d.etag))))
          throw new Error('The portfolio save could not be confirmed. Reload before retrying.');
        if(localStorage.getItem(SYNC_KEY)===key){syncRevision.current={key,etag:d.etag,portfolioSignature,c1ControlState};if(writeId===syncWriteId.current){syncDirty.current=false;setSyncStatus('Synced');}}
        return true;
      }catch(e){if(sameConnection())setSyncStatus(e.message.startsWith('Sync conflict:')?e.message:`Sync error: ${e.message}`);return false;}
    });
    syncQueue.current=task.then(()=>undefined,()=>undefined);return task;
  }
  async function pullCloudPortfolio(key,fallback=[],quiet=false,repairView=accountView){
    const requestId=++syncPullId.current,signature=localStorage.getItem(KEY)||'[]';
    try{
      if(!quiet)setSyncStatus('Loading cloud portfolio…');
      const r=await fetch('/api/portfolio-sync',{headers:{authorization:`Bearer ${key}`},cache:'no-store'}),d=await r.json();
      if(requestId!==syncPullId.current||(localStorage.getItem(KEY)||'[]')!==signature)return false;
      if(r.status===404){if(quiet&&fallback.length){await pushCloudPortfolio(fallback,key);return true;}throw new Error('No portfolio found for this sync key.');}
      if(!r.ok)throw new Error(d.error||'Sync failed');
      if(c1ApprovedRepairReceipt(repairView)&&!(typeof d.etag==='string'&&/^"[^"\r\n]+"$/.test(d.etag)))throw new Error('The approved repair is waiting for the saved portfolio identity.');
      const originalRows=resolveC1NonCashPortfolio(Array.isArray(d.portfolio)?d.portfolio:[],accountView?.decision),rows=c1ApprovedPortfolioBasis(originalRows,repairView);
      if(accountView)observeCoreHoldingsEdit(JSON.parse(signature),rows);
      if(signature!==JSON.stringify(rows))localStorage.setItem('stock_screener_portfolio_before_sync_v1',JSON.stringify({savedAt:new Date().toISOString(),portfolio:JSON.parse(signature)}));
      setPortfolio(rows);localStorage.setItem(KEY,JSON.stringify(rows));
      if(d.c1ControlState&&typeof d.c1ControlState==='object')localStorage.setItem(C1_DRAWDOWN_KEY,JSON.stringify(d.c1ControlState));
      syncRevision.current={key,etag:d.etag,portfolioSignature:JSON.stringify(originalRows),c1ControlState:d.c1ControlState};syncDirty.current=false;setSyncStatus('Synced');
      return rows!==originalRows?await pushCloudPortfolio(rows,key):true;
    }catch(e){if(requestId===syncPullId.current)setSyncStatus(`Sync error: ${e.message}`);return false;}
  }
  async function refreshEnteredPortfolio(){
    const key=localStorage.getItem(SYNC_KEY);
    await syncQueue.current;
    if(!key||syncDirty.current)return null;
    return await pullCloudPortfolio(key,[],true)?JSON.parse(localStorage.getItem(KEY)||'[]'):null;
  }
  function newSyncKey(){const b=new Uint8Array(24);crypto.getRandomValues(b);return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');}
  async function enableSync(){const k=newSyncKey();setSyncKey(k);setSyncInput(k);localStorage.setItem(SYNC_KEY,k);const ok=await pushCloudPortfolio(portfolio,k);if(ok)setSyncStatus('Sync enabled — use this key on your other device.');}
  async function connectSync(){const k=syncInput.trim();if(k.length<32){setSyncStatus('Enter a valid sync key.');return;}const ok=await pullCloudPortfolio(k,[],false);if(ok){accountRequestId.current++;setAccountView(null);setAccountAbsent(false);setAccountError('');setSyncKey(k);localStorage.setItem(SYNC_KEY,k);}}
  function disconnectSync(){syncPullId.current++;syncWriteId.current++;syncRevision.current={key:'',etag:null};syncDirty.current=false;accountRequestId.current++;setAccountView(null);setAccountAbsent(false);setAccountError('');localStorage.removeItem(SYNC_KEY);setSyncKey('');setSyncInput('');setSyncStatus('Sync disconnected on this device.');}
  async function copySyncKey(){if(!syncKey)return;try{await navigator.clipboard.writeText(syncKey);setSyncStatus('Sync key copied.');}catch{setSyncStatus('Copy failed — select the key manually.');}}
  function save(x){observeCoreHoldingsEdit(portfolio,x);syncPullId.current++;setPortfolio(x);localStorage.setItem(KEY,JSON.stringify(x));if(syncKey)void pushCloudPortfolio(x,syncKey);}
  async function add(){
    const symbol=ns.trim().toUpperCase(),shares=+nsh,avgCost=+nc;if(!symbol||shares<=0)return;
    if(CASH.includes(symbol)){setErr('Update actual cash with Update Brokerage Cash in My Portfolio.');return;}
    const prior=portfolio.find(x=>x.symbol===symbol),now=new Date().toISOString(),changed=!prior||+prior.shares!==shares||+prior.avgCost!==avgCost;
    const openedAtInput=openedDate?new Date(`${openedDate}T12:00:00`).toISOString():null;
    let winnerHistory=prior?.winnerHistory||winnerHistoryFor(prior||{});
    if(prior&&shares<+prior.shares){const sold=Math.max(0,Math.floor(+prior.shares-shares));winnerHistory=recordWinnerTrim(winnerHistory,{shares:sold,at:now,remainingShares:shares,originalShares:Math.max(+winnerHistory.originalShares||0,+prior.shares+(+winnerHistory.trimmedShares||0))});}
    const p={symbol,shares,avgCost,role:nr,winnerHistory,openedAt:openedAtInput||prior?.openedAt||now,lastTradeAt:changed?now:(prior?.lastTradeAt||prior?.openedAt||now)};
    if(accountView&&prior&&!changed&&nr==="Swing"&&nr===prior.role&&openedAtInput&&openedAtInput.slice(0,10)!==accountView.decision.positions.find(row=>row.symbol===symbol)?.openedAt){
      setAccountBusy(true);setAccountError('');
      try{const corrected=await refreshC1Account({operation:'correct-opening-date',symbol,openedAt:openedAtInput.slice(0,10),expectedRevision:accountView.decision.revision});if(!corrected)throw new Error('Date correction was superseded; refresh the account before retrying');}
      catch(e){setAccountError(e.message);return;}finally{setAccountBusy(false);}
    }
    save([...portfolio.filter(x=>x.symbol!==p.symbol),p]);setNs("");setNsh("");setNc("");setOpenedDate("");
  }
  function setRole(s,r){save(portfolio.map(p=>p.symbol===s?{...p,role:r}:p));}

  async function importTransactions(event){
    const file=event.target.files?.[0];event.target.value="";if(!file)return;
    const request=++transactionImportId.current,signature=JSON.stringify(portfolio);
    setTransactionCheck(null);setActivityComplete(false);transactionSource.current=null;setImportingTransactions(true);
    try{
      if(file.size>2000000)throw new Error("CSV must be smaller than 2 MB");
      const csv=await file.text(),rows=portfolio.map(p=>({...p,shares:Number(p.shares)}));
      const report=reconcileBrokerageCSV(csv,rows);
      let capitalReview=null,capitalError=null,state=null;
      try{state=JSON.parse(localStorage.getItem(C1_DRAWDOWN_KEY)||"{}");capitalReview=reconcileC1AccountHistory({csv,portfolio:rows,state});}catch(error){capitalError=error.message;}
      if(request===transactionImportId.current){transactionSource.current={csv,signature,state:JSON.stringify(state)};setTransactionCheck({...report,capitalReview,capitalError,portfolioSignature:signature});}
    }catch(error){if(request===transactionImportId.current)setTransactionCheck({status:"invalid",error:error.message,portfolioSignature:signature});}
    finally{if(request===transactionImportId.current)setImportingTransactions(false);}
  }

  async function reconcileImportedHistory(){
    setReconcilingAccount(true);setErr("");
    try{
      const source=transactionSource.current;
      if(!source||source.signature!==JSON.stringify(portfolio))throw new Error("Holdings changed. Import the activity for the current portfolio.");
      const state=JSON.parse(localStorage.getItem(C1_DRAWDOWN_KEY)||"{}");
      if(JSON.stringify(state)!==source.state)throw new Error("The capital record changed after import. Import again to review the latest record.");
      const reconciled=reconcileC1AccountHistory({csv:source.csv,portfolio:portfolio.map(p=>({...p,shares:Number(p.shares)})),state,completeActivityConfirmed:activityComplete});
      if(reconciled.status!=="reconciled")throw new Error("Confirm that the activity is complete before applying it.");
      // Write the audit receipt first. A failed write never clears the gate.
      const auditKey="stock_screener_c1_account_reconciliation_v1",history=JSON.parse(localStorage.getItem(auditKey)||"[]");
      if(!Array.isArray(history))throw new Error("The saved account reconciliation history is unreadable.");
      localStorage.setItem(auditKey,JSON.stringify([...history,{...reconciled.receipt,activity:source.csv,priorState:state,nextState:reconciled.state}]));
      localStorage.setItem(C1_DRAWDOWN_KEY,JSON.stringify(reconciled.state));
      transactionSource.current=null;setActivityComplete(false);
      setTransactionCheck(check=>({...check,capitalReview:null,capitalError:null,capitalReconciled:true}));
      setAnalysisCapitalReady(false);
      await analyze();
    }catch(error){setErr(error.message);}
    finally{setReconcilingAccount(false);}
  }

  async function analyze(inputPortfolio,{forceQuotes=false,shared=null}={}){
    const requestId=shared?shared.requestId:++screenRequestId.current;
    let openingReview=null,accountOwner=shared?.accountOwner??null;
    const frame=shared?.frame||createC1RefreshFrame(()=>requestId===screenRequestId.current&&(accountOwner===null||accountOwner===accountRequestId.current));
    const view={setResults:frame.defer(setResults),setStocks:frame.defer(setStocks),setFeedHealth:frame.defer(setFeedHealth),setMarketScope:frame.defer(setMarketScope),setMarketRadar:frame.defer(setMarketRadar),setLastUpdated:frame.defer(setLastUpdated),setPortfolioAnalyzedAt:frame.defer(setPortfolioAnalyzedAt),setAnalysisCapitalReady:frame.defer(setAnalysisCapitalReady),setHoldingsComparison:frame.defer(setHoldingsComparison),setC1Control:frame.defer(setC1Control),setErr:frame.defer(setErr)};
    const accountPublish=frame.defer(publishC1AccountState),portfolioPublish=frame.defer(setPortfolio);
    let analysisPortfolio=Array.isArray(inputPortfolio)?inputPortfolio:portfolio;
    const holdingQuoteRequest=shared?Promise.resolve(shared.quoteRows):fetchHoldingQuotes(analysisPortfolio,forceQuotes,results,{isCurrent:()=>requestId===screenRequestId.current}).then(quoteRows=>{
      if(requestId===screenRequestId.current)view.setResults(prior=>analysisPortfolio.map(p=>holdingQuoteRow(p,quoteRows.get(sym(p)),prior.find(row=>sym(row)===sym(p)))));
      return quoteRows;
    });
    if(!shared){setLoading(true);setReloading(false);setErr("");setAnalysisCapitalReady(false);}
    try{
      let freshAccount=shared?.account||null,accountRefreshFailed=false;if(!shared)try{const accountRequest=refreshC1Account({operation:'refresh-account-inputs'},{publish:accountPublish,publishPortfolio:portfolioPublish});accountOwner=accountRequestId.current;freshAccount=await accountRequest;if(requestId!==screenRequestId.current)return;accountRefreshFailed=freshAccount===undefined;if(freshAccount)openingReview=prepareC1Execution(freshAccount,{publish:accountPublish});}catch(e){if(requestId!==screenRequestId.current)return;accountRefreshFailed=true;view.setErr(e.message);}if(freshAccount?.decision?.nonCashAdoptions?.length)analysisPortfolio=resolveC1NonCashPortfolio(analysisPortfolio,freshAccount.decision);view.setAnalysisCapitalReady(false);view.setHoldingsComparison(null);const rows=[];let snapshot=[],performance=[],timingBySymbol=new Map(),screenLive=false,screenLoaded=false,currentProductionPolicy={};
      try{if(shared?.screenError)throw shared.screenError;const sd=shared?.screen||await fetchScreen("opportunities",0,{screenSymbols:freshAccount?.decision?.stockScreen?.candidates?.map(c=>c.symbol)||[],isCurrent:()=>requestId===screenRequestId.current&&(accountOwner===null||accountOwner===accountRequestId.current)});if(requestId!==screenRequestId.current)return;screenLoaded=true;snapshot=sd.stocks||[];performance=sd.performance.records;currentProductionPolicy=sd.meta?.productionPolicy||{};screenLive=!sd.meta?.clientSnapshotFallback&&String(sd.meta?.quoteFeedStatus||"live")==="live";view.setFeedHealth(screenHealth(sd.meta,sd.performance));view.setMarketScope(sd.meta||null);view.setMarketRadar((sd.meta?.marketCycleRadar?.length?sd.meta.marketCycleRadar:(sd.themeLeadership||[])).slice(0,6));}
      catch(e){if(requestId!==screenRequestId.current)return;view.setErr(`Portfolio positions were analyzed, but fresh-capital allocation is paused because the broad screen failed: ${e.message}`);view.setFeedHealth(h=>({...h,status:"unavailable"}));}
      let heldTimingVerified=true;
      try{const heldSymbols=analysisPortfolio.filter(p=>role(p.symbol,p.role)==="Swing").map(p=>sym(p)).filter(s=>s&&!CASH.includes(s));if(heldSymbols.length){const tr=await fetch(`/api/entry-timing?symbols=${encodeURIComponent(heldSymbols.join(','))}`,{cache:'no-store'}),td=await tr.json();if(requestId!==screenRequestId.current)return;if(!tr.ok||!td.timing||typeof td.timing!=="object")throw new Error(td.error||"holding timing verification failed");timingBySymbol=new Map(Object.entries(td.timing));heldTimingVerified=heldSymbols.every(symbol=>timingBySymbol.has(symbol));if(!heldTimingVerified)throw new Error("holding timing verification was incomplete");}}catch(e){if(requestId!==screenRequestId.current)return;heldTimingVerified=false;screenLive=false;view.setErr(`Portfolio positions remain visible, but all capital actions are paused because held-position verification failed: ${e.message}`);}
      snapshot=snapshot.map(s=>({...s,...(timingBySymbol.has(sym(s))?{entryTiming:timingBySymbol.get(sym(s))}:{}),signalPersistence:s.signalPersistence||{...signalPersistence(performance,sym(s)),historyAvailable:performance.length>0}}));view.setStocks(screenLoaded?snapshot:pausePriorRows);view.setAnalysisCapitalReady(screenLive);
      const bySymbol=new Map(snapshot.map(s=>[sym(s),s]));
      const verifiedHoldingQuotes=await holdingQuoteRequest;
      if(requestId!==screenRequestId.current)return;
      for(const p of analysisPortfolio){
        try{
          if(CASH.includes(p.symbol)){rows.push({...p,...calc(p,p.avgCost||1),role:role(p.symbol,p.role)});continue;}
          const broad=bySymbol.get(p.symbol),quote=verifiedHoldingQuotes.get(p.symbol);
          const s=holdingQuoteRow(p,quote,broad||results.find(row=>sym(row)===p.symbol));
          rows.push({...s,productionPolicy:broad?.productionPolicy||{...currentProductionPolicy,selected:false,researchRank:null,targetWeightPct:currentProductionPolicy.targetWeightPct??0}});
        }catch(e){rows.push({...p,error:e.message});}
      }
      const actionable=(screenLive?snapshot:[]).filter(s=>["Strong Buy","Buy"].includes(act(s))).sort(rank);
      const rotationTargets=actionable.filter(s=>rotationTargetEligible(s)&&capitalSignalEligible({target:s,action:act(s),persistence:s.signalPersistence}).pass).sort(rank),best=rotationTargets[0]||null,bestScore=best?capitalScore(best):0,bestSymbol=best?sym(best):"";
      const total=rows.reduce((a,r)=>a+(+r.value||0),0);
      const analyzedRows=rows.map(r=>{const own=capitalScore(r),same=bestSymbol&&sym(r)===bestSymbol;return{...r,weightPct:total?(+r.value||0)/total*100:0,rotateTarget:same?"":bestSymbol,opportunityGap:same?0:Math.max(0,bestScore-own),rotationTargetEligible:Boolean(best&&!same)};});
      view.setResults(analyzedRows);
      // Reuse this analysis's server model; no separate request or portfolio upload.
      try{
        const comparisonRows=analysisPortfolio.map(p=>({symbol:p.symbol,shares:Number(p.shares),role:role(p.symbol,p.role),...(CASH.includes(p.symbol)?{cashValue:Number(p.shares)*Number(p.avgCost||1)}:{})}));
        const comparison=compareC1Holdings(comparisonRows,screenLive?currentProductionPolicy.forwardAccounting:null,screenLive?currentProductionPolicy.decisionSnapshot:null);
        view.setHoldingsComparison({...comparison,portfolioSignature:JSON.stringify(analysisPortfolio)});
      }catch{view.setHoldingsComparison({status:"unavailable",positions:[],portfolioSignature:JSON.stringify(analysisPortfolio)});}

      if(!freshAccount&&!accountRefreshFailed){
      let priorControl={};try{priorControl=JSON.parse(localStorage.getItem(C1_DRAWDOWN_KEY)||"{}");}catch{}
      const nextControl=c1DrawdownControl({swingEquity:portfolioRiskSnapshot(analyzedRows).swingCapital,state:priorControl,portfolioSignature:portfolioCompositionSignature(analysisPortfolio),now:new Date()});
      if(nextControl.reconciliationRequired){view.setAnalysisCapitalReady(false);view.setErr(nextControl.reason);}
      localStorage.setItem(C1_DRAWDOWN_KEY,JSON.stringify(nextControl.state));view.setC1Control(nextControl);if(syncKey)void pushCloudPortfolio(analysisPortfolio,syncKey,nextControl.state);
      }
      const analyzedAt=new Date();view.setPortfolioAnalyzedAt(analyzedAt);view.setLastUpdated(analyzedAt);
    }finally{await Promise.allSettled([holdingQuoteRequest,openingReview]);if(!shared&&requestId===screenRequestId.current){const published=frame.publish();setLoading(false);if(published)setApplicationRefreshAt(new Date());}}
  }
  async function check(e){
    e?.preventDefault?.();setErr("");const key=symbol.trim().toUpperCase();if(!key){setErr("Enter a ticker symbol first.");return;}const started=Date.now();setChecking(true);
    try{let broad=[],broadUnavailable=false;try{const d=await fetchScreen("opportunities",0,{includeSymbol:key});broad=d.stocks||[];setStocks(broad);setFeedHealth(screenHealth(d.meta,d.performance));const asOf=new Date(d.meta?.snapshotAsOf||Date.now());setLastUpdated(Number.isFinite(asOf.getTime())?asOf:new Date());}catch{broadUnavailable=true;}const authoritative=broad.find(s=>sym(s)===key),standalone=authoritative?null:await fetchStock(key);setSnap(authoritative||{...standalone,outsideBroadUniverse:true,...(broadUnavailable?{dataFeedSnapshotStale:true,broadVerificationUnavailable:true}:{} )});if(!authoritative&&!broadUnavailable)setLastUpdated(new Date());}
    catch(e){setErr(e.message);}
    finally{const remaining=650-(Date.now()-started);if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));setChecking(false);}
  }
  async function openTab(nextTab){setTab(nextTab);if(nextTab==="performance")return;setErr("");manualVerificationPass.current=0;if(openedTabs.current.has(nextTab))return;openedTabs.current.add(nextTab);if(nextTab==="portfolio"){
    // An initial R6 load builds both tabs. A tap while it is pending joins it.
    // Older policies retain their original dedicated portfolio input refresh.
    openedTabs.current.delete('portfolio');
    const pending=sharedHomeLoad.current;
    if(pending)await pending;
    if(sharedHomeLoad.current!==pending||openedTabs.current.has('portfolio'))return;
    openedTabs.current.add('portfolio');
    return portfolio.length>0?analyze():undefined;
  }if(nextTab==="themes")return load(selectedTheme,0);}
  async function handleReload(){const startedAt=performance.now();setSharedLoadSeconds(null);const requestId=++screenRequestId.current,refreshedPortfolio=await refreshEnteredPortfolio();if(requestId!==screenRequestId.current)return;if(tab==="account-tools"){setReloading(false);setLoading(false);return recoverC1Account();}if(tab==="portfolio"){
    if(availableMarketReview||accountView?.decision?.weeklyPolicy?.contract==='c1-r6-feasible-weekly-retain-six-v1'){
      manualVerificationPass.current=Math.min(20,manualVerificationPass.current+1);
      return loadAccountTabs(manualVerificationPass.current,refreshedPortfolio||portfolio,startedAt);
    }
    return analyze(refreshedPortfolio||portfolio,{forceQuotes:true});
  }if(tab==="single"){setReloading(false);setLoading(false);return check();}manualVerificationPass.current=Math.min(20,manualVerificationPass.current+1);return tab==="themes"?load(selectedTheme,manualVerificationPass.current):loadAccountTabs(manualVerificationPass.current,refreshedPortfolio||portfolio,startedAt);}

  const portfolioValueForCards=useMemo(()=>results.length?results.reduce((a,r)=>a+(+r.value||0),0):portfolio.reduce((a,p)=>a+(+p.shares||0)*(+p.avgCost||0),0),[results,portfolio]);
  const resultForCards=useMemo(()=>new Map(results.map(r=>[sym(r),r])),[results]);
  function marketPlan(d){if(!d||marketState?.isOpen||!["Strong Buy","Buy","Add"].includes(d.action))return d;return{...d,timing:"Revalidate Next Open",reason:`${d.reason} The U.S. market is currently ${marketState?.phase||"closed"}; this is a plan, not an executable order. Re-run the screener after regular trading opens.`};}
  function opportunityDecision(s){
    const d=fd(s),special=specialSituation(s);if(special?.blockNewCapital)return{...d,action:"Watch",timing:"Wait",size:"None",reason:"Acquisition pending — ordinary Swing Buy/Strong Buy signals are disabled. Evaluate the merger spread, closing risk, RKLB collar exposure, and opportunity cost instead."};if((s?.clientSnapshotFallback||s?.dataFeedSnapshotStale)&&["Strong Buy","Buy"].includes(d.action))return{...d,action:"Watch",timing:"Wait for Live Verification",size:"None",priority:"Verification Paused",reason:"This result is from a stale or incomplete broad-screen snapshot. Keep it visible for continuity, but do not deploy capital until a complete live refresh independently reconfirms it."};
    // After portfolio analysis, an owned name must display the identical final
    // holding decision on both pages. Do not independently recompute it from
    // the fresh-capital signal and accidentally contradict sizing/lifecycle.
    const held=resultForCards.get(sym(s));if(held){const final=pd(held),time=swingTimeReview(held);return marketPlan({...final,reason:holdingReason(held,final,time)});}
    if(!["Strong Buy","Buy"].includes(d.action))return d;
    const signal=capitalSignalEligible({target:s,action:d.action,persistence:s.signalPersistence});
    const owned=portfolio.find(p=>p.symbol===sym(s));
    if(!owned&&!signal.pass)return{...d,timing:"Await Confirmation",size:"Qualified — Not Funded",reason:`${d.reason} Portfolio action: ${signal.reason}`};
    if(!owned){
      if(results.length){
        if(!analysisCapitalReady)return{...d,timing:"Await Live Screen",size:"Qualified — Not Funded",reason:`${d.reason} Portfolio action: hold cash until a complete live broad-screen refresh can rank and risk-size the opportunity.`};
        const bp=buyPlans.find(x=>x.symbol===sym(s)),funded=typeof fundedFor==="function"?fundedFor(sym(s)):0;
        if(bp&&(bp.blockReason||funded<minFundingAction)){
          const why=bp.blockReason||"The portfolio governor found no meaningful risk-budgeted funding action. Keep the setup qualified without forcing deployment.";
          return{...d,timing:"Await Capital",size:"Qualified — Not Funded",reason:`${d.reason} Portfolio action: ${why}`};
        }
      }
      return marketPlan(d);
    }
    const risk=portfolioRiskSnapshot(results.length?results:portfolio.map(p=>({...p,value:(+p.shares||0)*(+p.avgCost||0)}))),active=risk.swingCapital||portfolioValueForCards,targetPct=targetPctFor(s,d.action,c1Control.activeCapitalPct),targetValue=active*targetPct,currentResult=resultForCards.get(sym(s)),currentValue=currentResult?+currentResult.value||0:(+owned.shares||0)*price(s),gap=Math.max(0,targetValue-currentValue),tolerance=Math.max(500,active*.02);
    if(gap<=tolerance)return{...d,action:"Hold",timing:"Hold",size:"At Target",priority:"At Target",reason:`${d.action}-quality setup, but your existing Swing position is already within the active-capital target tolerance. No additional purchase is needed.`};
    const allowance=capitalAllowance({target:s,action:d.action,requested:gap,risk});if(allowance.blocked)return{...d,action:"Hold",timing:"Hold",size:"Risk Capped",priority:"Portfolio Governor",reason:allowance.reason};
    return marketPlan({...d,action:"Add",timing:"Now",priority:"Add to Position",reason:`${d.action}-quality setup and the portfolio governor still permits additional Swing risk.`});
  }

  const strong=useMemo(()=>stocks.filter(s=>act(s)==="Strong Buy").sort(rank),[stocks]);
  const buys=useMemo(()=>stocks.filter(s=>act(s)==="Buy").sort(rank),[stocks]);
  const paused=useMemo(()=>stocks.filter(dataQualityBlocked).sort(deckRank),[stocks]);
  const deck=useMemo(()=>stocks.filter(s=>act(s)==="Watch"&&!dataQualityBlocked(s)).sort(deckRank).slice(0,10),[stocks]);
  const recentDowngrades=useMemo(()=>stocks.filter(s=>priorActionableSignal(s)&&act(s)==="Avoid"&&!s.personalCapitalBlock).sort((a,b)=>(+b.signalChange?.changedAt||0)-(+a.signalChange?.changedAt||0)).slice(0,10),[stocks]);
  const ta=useMemo(()=>themeStocks.filter(s=>["Strong Buy","Buy","Review"].includes(act(s))).sort(rank),[themeStocks]);
  const tp=useMemo(()=>themeStocks.filter(dataQualityBlocked).sort(deckRank),[themeStocks]);
  const td=useMemo(()=>themeStocks.filter(s=>act(s)==="Watch"&&!dataQualityBlocked(s)).sort(deckRank).slice(0,10),[themeStocks]);
  // Swing allocations come exclusively from the C1 account opening plan.
  const buyQueue=[];
  const policyName=accountPolicyName(accountView?.decision?.weeklyPolicy?.contract);
  const accountDifferences=accountView?c1AccountDifferences(accountView.decision,portfolio):[];
  const manualRecommendations=coreCashReviewPending&&Array.isArray(accountView?.manualRecommendations?.orders)?{...accountView.manualRecommendations,
    orders:accountView.manualRecommendations.orders.filter(order=>order.side!=='buy'),reason:C1_CORE_CASH_REVIEW_REASON}:accountView?.manualRecommendations;
  const brokerageCashDecision=coreCashReviewPending&&accountView?.decision?.brokerageCashCurrent?{...accountView.decision,
    brokerageCashCurrent:false,brokerageCashReason:'Reload after the Core holding change to verify brokerage cash.'}:accountView?.decision;
  const accountHoldingMismatch=accountDifferences.length>0;
  const accountMatches=accountDifferences.length===0;
  const cashNotice=accountResponseVerified&&accountMatches&&!coreCashReviewPending?c1CashReviewNotice(accountView):null;
  const stopOwnershipCurrent=accountMatches&&stopAccountObserved.current===c1StopDecisionIdentity(accountView?.decision);
  const stopBinding=c1StopVerificationBinding({decision:accountView?.decision,portfolio,
    reconciled:Boolean(accountView)&&stopOwnershipCurrent&&!accountBusy,
    accountOwner:accountRequestId.current,portfolioOwner:syncPullId.current});
  stopVerificationContext.current={binding:stopBinding,accountOwner:accountRequestId.current,portfolioOwner:syncPullId.current,
    decisionIdentity:c1StopDecisionIdentity(accountView?.decision),portfolioSignature:JSON.stringify(portfolio),
    auto:{portfolio,results,stocks,accountView,stopVerification}};
  function stopQuoteRow(stock){
    const observation=stopVerification[sym(stock)];
    return observation?.binding===stopBinding?holdingQuoteRow(stock,observation.stock,stock):stock;
  }
  async function verifyStopNow(symbol){
    const binding=readStopBinding(),deadline=performance.now()+12000;
    if(!binding||stopRequests.current.has(symbol))return;
    stopRequests.current.add(symbol);
    setStopVerifying(prior=>({...prior,[symbol]:true}));
    setStopVerificationStatus(prior=>({...prior,[symbol]:{binding,message:'Checking a current quote…'}}));
    try{
      const result=await stopVerifier.current.verify({symbol,collect:wanted=>requestC1StopQuote(wanted,{timeoutMs:Math.max(1,deadline-performance.now())}),publish:observation=>{
        setStopVerification(prior=>({...prior,[symbol]:observation}));
        const position=accountView?.decision?.positions?.find(row=>row.symbol===symbol);
        const presentation=c1PositionPresentation({decision:accountView?.decision,position,stock:observation.stock,
          executionDecision:accountView?.executionDecision,now:new Date()});
        const levels=[...new Set((position?.stops||[]).map(stop=>stop.price).filter(value=>Number.isFinite(value)&&value>0))];
        const message='Checked at '+new Date().toLocaleTimeString()+'. '+(presentation?.quoteVerified?
          'Price '+money(presentation.quotePrice)+'; recorded '+(levels.length===1?'stop ':'stops ')+levels.map(money).join(', ')+'. '+(presentation.stopStatusVerified?levels.some(stop=>presentation.quotePrice<=stop)?'Current price is at or below a recorded stop.':'Current price is above the recorded stops.':presentation.verificationReason):
          presentation?.verificationReason||'Current quote is unverified.');
        setStopVerificationStatus(prior=>({...prior,[symbol]:{binding:observation.binding,message}}));
      }});
      if(result.status!=='published')setStopVerificationStatus(prior=>({...prior,[symbol]:{binding:readStopBinding(),message:'A page refresh interrupted this check. Wait for Reload to finish, then verify again.'}}));
    }catch(error){
      const currentBinding=readStopBinding();
      if(currentBinding===binding)setStopVerification(prior=>({...prior,[symbol]:{symbol,binding,stock:{symbol,error:'Current provider verification failed.',staleVerification:true}}}));
      setStopVerificationStatus(prior=>({...prior,[symbol]:{binding:currentBinding,message:'New quote check failed — '+(error.message?.startsWith('Quote verification timed out')?error.message:'Current quote verification failed. Retry Verify stop now.')+' Checked at '+new Date().toLocaleTimeString()+'.'}}));
    }finally{
      stopRequests.current.delete(symbol);
      setStopVerifying(prior=>({...prior,[symbol]:false}));
    }
  }
  const stopPositionRows=results.map(stopQuoteRow);

  // Read-only stop quotes refresh in the background while this page is open.
  // Never reuse a superseded account/portfolio binding or grant purchase authority.
  useEffect(()=>{
    if(!stopBinding||!marketState?.isOpen||!['opportunities','portfolio'].includes(tab))return;
    let active=true;
    const attempts=new Map();
    const check=()=>{
      if(!active||document.visibilityState==='hidden'||readStopBinding()!==stopBinding)return;
      const snapshot=stopVerificationContext.current?.auto;
      if(!snapshot?.accountView?.decision)return;
      const now=new Date();
      for(const held of snapshot.portfolio){
        const symbol=sym(held);
        if(held.role!=='Swing'||CASH.includes(symbol)||stopRequests.current.has(symbol))continue;
        const position=snapshot.accountView.decision.positions?.find(row=>row.symbol===symbol);
        if(!position)continue;
        const current=snapshot.results.find(row=>sym(row)===symbol)||
          snapshot.stocks.find(row=>sym(row)===symbol)||held;
        const accepted=snapshot.stopVerification[symbol];
        const stock=accepted?.binding===stopBinding?holdingQuoteRow(current,accepted.stock,current):current;
        const presentation=c1PositionPresentation({decision:snapshot.accountView.decision,position,stock,
          executionDecision:snapshot.accountView.executionDecision,now});
        if(presentation?.quoteVerified&&Date.parse(presentation.quoteValidUntil)-now.getTime()>60000)continue;
        if(now.getTime()-(attempts.get(symbol)||0)<45000)continue;
        attempts.set(symbol,now.getTime());
        void verifyStopNow(symbol);
      }
    };
    const first=setTimeout(check,800);
    const tick=setInterval(check,15000);
    const wake=()=>{if(document.visibilityState==='visible')check();};
    document.addEventListener('visibilitychange',wake);
    return()=>{active=false;clearTimeout(first);clearInterval(tick);document.removeEventListener('visibilitychange',wake);};
  },[stopBinding,tab,marketState?.isOpen]);

  function rawPd(s){
    if(CASH.includes(sym(s)))return{action:"Cash",reason:"Dry powder."};
    if(s.role==="Swing"){
      if(!accountView)return{action:"Refresh required",reason:"C1 account analysis is unavailable. Reload to retry.",source:"c1-actual-account"};
      if(accountHoldingMismatch)return{action:"Review",reason:"Entered holdings differ from the recorded C1 account. Record the actual activity before using this analysis.",source:"c1-actual-account"};
      return c1AccountPositionDecision(accountView.decision,sym(s),price(s))||{action:"Review",reason:"This holding is missing from the C1 account analysis. Review Account settings.",source:"c1-actual-account"};
    }
    if(s.error)return{action:"Review",reason:s.error};
    if(s.holdingPriceOnly)return{action:"Review",reason:"Price display only. Company and entry analysis has not been refreshed.",source:"verified-holding-price-only"};
    const position={role:s.role,gainLossPct:s.gainLossPct,weightPct:s.weightPct,opportunityGap:s.opportunityGap,rotateTarget:s.rotateTarget,rotationTargetEligible:s.rotationTargetEligible,openedAt:s.openedAt};
    return portfolioDecision({stock:s,recommendation:rec(s),position});
  }

  const rawDecisions=results.map(s=>({s,d:rawPd(s)}));
  const portfolioValue=results.reduce((a,s)=>a+(+s.value||0),0),riskSnapshot=portfolioRiskSnapshot(results),swingCapital=riskSnapshot.swingCapital||portfolioValue;
  const portfolioCostBasis=results.reduce((a,s)=>a+(+s.costBasis||0),0),portfolioGainLoss=portfolioValue-portfolioCostBasis,portfolioGainLossPct=portfolioCostBasis?portfolioGainLoss/portfolioCostBasis*100:0;
  const minResidual=Math.max(1000,swingCapital*.05),trimMinResidual=Math.max(750,swingCapital*.04),minFundingAction=Math.max(500,swingCapital*.025);
  const resultBySymbol=new Map(results.map(s=>[sym(s),s]));
  const buyPlans=(analysisCapitalReady?buyQueue:[]).map((b,index)=>{const action=act(b),size=fd(b).size,targetPct=targetPctFor(b,action,c1Control.activeCapitalPct),targetValue=swingCapital*targetPct,existingValue=+resultBySymbol.get(sym(b))?.value||0,signal=capitalSignalEligible({target:b,action,persistence:b.signalPersistence});return{stock:b,symbol:sym(b),rank:index+1,score:capitalScore(b),action,size,targetPct,targetValue,existingValue,need:Math.max(0,targetValue-existingValue),signal,funded:0,remainingNeed:0};}).filter(x=>x.targetValue>0);

  const projectedRisk=cloneProjectedRisk(riskSnapshot);
  function applyProjectedBuy(stock,amount){projectBuy(projectedRisk,stock,amount);}
  function applyProjectedSale(stock,amount){projectSale(projectedRisk,stock,amount);}
  function executableBuy(bp,amount){return wholeShareExecution(amount,price(bp?.stock));}
  function wholeShareTrade(target,amount){const bp=buyPlans.find(x=>x.symbol===target);return executableBuy(bp,amount);}
  function tradeLabel(target,amount){const x=wholeShareTrade(target,amount);return x.shares>0?`${x.shares} ${x.shares===1?"share":"shares"} (${money(x.amount)}) → ${target}`:`${money(amount)} → ${target}`;}
  function trimFraction(s,d){const pp=d?.profitProtection||{},pnl=Number.isFinite(+pp.pnlPct)?+pp.pnlPct:(+s.gainLossPct||0);if(pp.highFroth||(pp.winnerFading&&pnl>=60))return{pct:.45,label:"High"};if(pp.winnerFading||pp.moderateFroth||pnl>=75)return{pct:.35,label:"Elevated"};return{pct:.25,label:"Moderate"};}
  const trimBlocks=new Map();
  function makeTrimPlan(s,d){const v=+s.value||0,pr=price(s),shares=Math.floor(+s.shares||0);if(!(v>0&&pr>0&&shares>1))return null;const gate=winnerTrimGate({position:s,decision:d,history:s.winnerHistory||winnerHistoryFor(s)});if(!gate.pass){trimBlocks.set(sym(s),gate);return null;}const rawSeverity=trimFraction(s,d),targetPct=Math.min(rawSeverity.pct,gate.maxTrimPct),severity={pct:targetPct,label:targetPct<=.15?"Lifecycle-capped":rawSeverity.label},desired=Math.max(minFundingAction,v*severity.pct),maxSell=Math.floor(Math.max(0,v-trimMinResidual)/pr),sellShares=Math.min(shares-1,maxSell,Math.ceil(desired/pr));if(sellShares<=0)return null;const amount=sellShares*pr,residual=v-amount,avgCost=+s.avgCost||0,realizedGain=avgCost>0?sellShares*Math.max(0,pr-avgCost):null,actualTrimPct=sellShares/shares;if(amount<minFundingAction||residual<trimMinResidual)return null;return{shares:sellShares,amount,residual,remainingShares:shares-sellShares,trimPct:actualTrimPct,targetTrimPct:severity.pct,severity:severity.label,realizedGain,lifecycleReason:gate.reason,priorTrimCount:gate.life?.priorTrimCount||0,cumulativeTrimPct:gate.life?.cumulativeTrimPct||0};}

  const fundingPlan=[],usedRotationSymbols=new Set();
  const exitPools=rawDecisions.filter(x=>x.d.action==="Exit").map(x=>({symbol:sym(x.s),stock:x.s,remaining:+x.s.value||0,sourceValue:+x.s.value||0}));
  const cashPools=rawDecisions.filter(x=>CASH.includes(sym(x.s))).map(x=>({symbol:sym(x.s),remaining:+x.s.value||0,sourceValue:+x.s.value||0}));
  // Exit decisions release their entire economic exposure before replacement
  // capital is tested. Proceeds still remain bounded by each pool below.
  releaseExitRisk(projectedRisk,exitPools);

  for(const bp of buyPlans){
    let need=bp.need;if(!bp.signal.pass){bp.blockReason=bp.signal.reason;bp.remainingNeed=need;continue;}
    if(need<=minFundingAction){bp.toleranceGap=need;bp.remainingNeed=0;bp.funded=0;continue;}
    const initialAllowance=capitalAllowance({target:bp.stock,action:bp.action,requested:need,risk:projectedRisk});need=Math.min(need,initialAllowance.amount);if(initialAllowance.blocked||need<minFundingAction){bp.blockReason=initialAllowance.reason;bp.remainingNeed=bp.need;continue;}const contribution=portfolioContributionGate({target:bp.stock,approvedAmount:need,risk:projectedRisk,existingValue:bp.existingValue});bp.contribution=contribution;if(!contribution.pass){bp.blockReason=contribution.reason;bp.remainingNeed=bp.need;continue;}need=Math.min(need,contribution.invested||need);
    if(need<=minFundingAction){bp.toleranceGap=need;bp.remainingNeed=0;bp.funded=0;continue;}
    for(const pool of exitPools){if(need<=minFundingAction)break;if(pool.remaining<=0)continue;const allowance=capitalAllowance({target:bp.stock,action:bp.action,requested:Math.min(pool.remaining,need),risk:projectedRisk}),exec=executableBuy(bp,allowance.amount);if(exec.amount<minFundingAction)continue;fundingPlan.push({symbol:pool.symbol,target:bp.symbol,kind:"Exit",amount:exec.amount,targetShares:exec.shares,sourceValue:pool.sourceValue,buyRank:bp.rank});pool.remaining-=exec.amount;need-=exec.amount;applyProjectedBuy(bp.stock,exec.amount);}
    for(const pool of cashPools){if(need<=minFundingAction)break;if(pool.remaining<=0)continue;const allowance=capitalAllowance({target:bp.stock,action:bp.action,requested:Math.min(pool.remaining,need),risk:projectedRisk}),exec=executableBuy(bp,allowance.amount);if(exec.amount<minFundingAction)continue;fundingPlan.push({symbol:pool.symbol,target:bp.symbol,kind:"Cash",amount:exec.amount,targetShares:exec.shares,sourceValue:pool.sourceValue,buyRank:bp.rank});pool.remaining-=exec.amount;need-=exec.amount;applyProjectedBuy(bp.stock,exec.amount);}
    if(need>minFundingAction&&rotationTargetEligible(bp.stock)){
      const candidates=rawDecisions.filter(x=>x.s.role==="Swing"&&!CASH.includes(sym(x.s))&&x.d.action!=="Exit"&&!usedRotationSymbols.has(sym(x.s))&&sym(x.s)!==bp.symbol).map(x=>{const gap=Math.max(0,bp.score-capitalScore(x.s));const decision=portfolioDecision({stock:x.s,recommendation:rec(x.s),position:{role:x.s.role,gainLossPct:x.s.gainLossPct,weightPct:x.s.weightPct,opportunityGap:gap,rotateTarget:bp.symbol,rotationTargetEligible:true}}),requested=Math.min(+x.s.value||0,need),gate=rotationGate({source:x.s,target:bp.stock,gap,persistence:bp.stock.signalPersistence,risk:projectedRisk,requested});return{...x,gap,decision,gate};}).filter(x=>x.decision.action==="Rotate"&&x.gate.pass).sort((a,b)=>b.gap-a.gap);
      for(const x of candidates){if(need<=minFundingAction)break;const srcPrice=price(x.s),srcShares=Math.floor(+x.s.shares||0),v=srcShares*srcPrice;if(!(srcPrice>0&&srcShares>0&&v>0))continue;const allowed=Math.min(need,x.gate.allowance?.amount||need);let targetExec=executableBuy(bp,Math.min(v,allowed));if(targetExec.amount<minFundingAction)continue;let sellShares=Math.min(srcShares,Math.ceil((targetExec.amount-1e-6)/srcPrice)),saleProceeds=sellShares*srcPrice,residualShares=srcShares-sellShares,residualValue=residualShares*srcPrice,fullRotation=sellShares>=srcShares||(residualValue>0&&residualValue<minResidual);if(fullRotation){sellShares=srcShares;saleProceeds=v;residualShares=0;residualValue=0;targetExec=executableBuy(bp,Math.min(saleProceeds,allowed));if(targetExec.amount<minFundingAction)continue;}const residualCash=Math.max(0,saleProceeds-targetExec.amount);fundingPlan.push({symbol:sym(x.s),target:bp.symbol,kind:"Rotate",amount:targetExec.amount,targetShares:targetExec.shares,sourceValue:v,sourceSellShares:sellShares,sourceSaleProceeds:saleProceeds,sourceRemainingShares:residualShares,gap:x.gap,fullRotation,residualCash,buyRank:bp.rank});usedRotationSymbols.add(sym(x.s));need-=targetExec.amount;applyProjectedSale(x.s,saleProceeds);applyProjectedBuy(bp.stock,targetExec.amount);if(residualCash>0)cashPools.push({symbol:`${sym(x.s)} proceeds`,remaining:residualCash,sourceValue:residualCash});}
    }
    if(need<=minFundingAction){bp.toleranceGap=Math.max(0,need);need=0;}bp.remainingNeed=Math.max(0,need);bp.funded=Math.max(0,bp.need-bp.remainingNeed);
  }
  for(const pool of exitPools.filter(x=>x.remaining>1))fundingPlan.push({symbol:pool.symbol,target:"Cash",kind:"Exit Cash",amount:pool.remaining,sourceValue:pool.sourceValue,buyRank:999});
  const fundedRotationSymbols=new Set(fundingPlan.filter(x=>x.kind==="Rotate").map(x=>x.symbol));
  const fundingBySymbol=new Map(),fundingByTarget=new Map();for(const f of fundingPlan){if(!fundingBySymbol.has(f.symbol))fundingBySymbol.set(f.symbol,[]);fundingBySymbol.get(f.symbol).push(f);if(f.target!=="Cash"){if(!fundingByTarget.has(f.target))fundingByTarget.set(f.target,[]);fundingByTarget.get(f.target).push(f);}}
  const trimPlans=new Map();for(const x of rawDecisions.filter(x=>x.d.action==="Trim")){const t=makeTrimPlan(x.s,x.d);if(t)trimPlans.set(sym(x.s),t);}
  const actionGroups=[];for(const[source,items]of fundingBySymbol.entries()){const exitItems=items.filter(x=>x.kind==="Exit"),exitCash=items.filter(x=>x.kind==="Exit Cash").reduce((a,x)=>a+x.amount,0),cashItems=items.filter(x=>x.kind==="Cash"),rotateItems=items.filter(x=>x.kind==="Rotate");if(exitItems.length||exitCash>0)actionGroups.push({source,type:"Exit",items:exitItems,cash:exitCash});if(cashItems.length)actionGroups.push({source,type:"Cash",items:cashItems,cash:0});for(const r of rotateItems)actionGroups.push({source,type:"Rotate",items:[r],cash:r.residualCash||0,gap:r.gap,fullRotation:r.fullRotation,sourceSellShares:r.sourceSellShares,sourceSaleProceeds:r.sourceSaleProceeds,sourceRemainingShares:r.sourceRemainingShares});}for(const[source,trim]of trimPlans.entries())actionGroups.push({source,type:"Trim",items:[],trim});
  function fundedFor(target){return(fundingByTarget.get(target)||[]).reduce((a,x)=>a+x.amount,0);}
  function reviewedHold(s,base,time,reason){
    const hold={...base,action:"Hold",reason},rw=reunderwriteExistingPosition({stock:s,decision:{...hold,action:"Hold"},risk:riskSnapshot,timeReview:time});
    if(rw.override&&rw.action!=="Hold")return{...hold,action:rw.action,reason:rw.reason,reunderwrite:rw};
    const evidence=rw.override&&rw.reason?rw.reason:time.review?`${reason} Time review: ${time.reason}`:reason;
    return{...hold,reason:evidence,reunderwrite:rw.override?rw:undefined};
  }
  function pd(s){
    const base=rawPd(s),bp=buyPlans.find(x=>x.symbol===sym(s)),time=swingTimeReview(s);
    if(base.source==="c1-actual-account")return base;
    if(base.action==="Add"){if(!bp)return reviewedHold(s,base,time,"The current market ranking does not include this holding as a fresh-capital candidate.");if(bp.need<=minFundingAction)return reviewedHold(s,base,time,"The position is already within its active-capital target tolerance, so no additional purchase is needed.");if(bp.blockReason)return reviewedHold(s,base,time,bp.blockReason);if(fundedFor(sym(s))<minFundingAction)return reviewedHold(s,base,time,"The setup qualifies, but no additional purchase cleared the portfolio risk and whole-share sizing checks today.");}
    if(base.action==="Trim"&&!trimPlans.has(sym(s))){const blocked=trimBlocks.get(sym(s));return{...base,action:"Hold",reason:blocked?.reason||"This winner is stretched, but a partial sale would be too small to matter or would leave an immaterial residual position."};}
    if(base.action==="Rotate"&&!fundedRotationSymbols.has(sym(s)))return{...base,action:"Hold",reason:"Rotation did not clear the persistence, turnover, concentration, and replacement-edge hurdles. Hold rather than churn."};
    if(base.action==="Hold")return reviewedHold(s,base,time,base.reason);
    return base;
  }
  function holdingReason(s,d,time){
    if(d.source==="c1-actual-account"||CASH.includes(sym(s)))return d.reason;
    const bp=buyPlans.find(x=>x.symbol===sym(s)),policy=s.productionPolicy||{},selected=Boolean(bp||policy.selected),pos=riskSnapshot.positions?.[sym(s)]||{},pctSwing=Number(pos.pctSwing),targetPct=Number(bp?.targetPct??(selected?Number(policy.targetWeightPct||0)/100:NaN)),parts=[];
    if(Number.isFinite(pctSwing))parts.push(`${(pctSwing*100).toFixed(1)}% of Swing capital${Number.isFinite(targetPct)&&targetPct>0?` versus a ${(targetPct*100).toFixed(2)}% target`:""}.`);
    parts.push(d.reason);
    if(d.action==="Hold"&&!/(no add|do not add|additional purchase)/i.test(d.reason))parts.push("No add, trim, or exit trigger is active today.");
    return parts.join(" ");
  }
  function next(s,d){const special=d?.reunderwrite?.specialSituation||specialSituation(s);if(special?.type==="Acquisition Pending")return"Do not add under normal Swing logic. Reassess the merger spread, closing risk, and opportunity cost versus cash/qualified replacements.";if(CASH.includes(sym(s)))return"Available for deployment, subject to signal persistence and portfolio risk budget.";const p=plan(s),inv=+p.invalidationPrice,fs=fundingBySymbol.get(sym(s))||[];if(d.action==="Add"){const amt=fundedFor(sym(s));return `Add ${tradeLabel(sym(s),amt)}${Number.isFinite(inv)?`; review below ${money(inv)}`:""}.`;}if(d.action==="Rotate"&&fs.length){const f=fs.find(x=>x.kind==="Rotate")||fs[0];if(f.fullRotation)return`Sell the full position; ${tradeLabel(f.target,f.amount)}${f.residualCash>1?`; keep ${money(f.residualCash)} in cash`:""}.`;return`Sell ${f.sourceSellShares} shares (${money(f.sourceSaleProceeds)}); ${tradeLabel(f.target,f.amount)}; keep ${f.sourceRemainingShares} shares${f.residualCash>1?` and ${money(f.residualCash)} cash`:""}.`;}if(d.action==="Exit"){const alloc=fs.filter(x=>x.kind==="Exit"),toCash=fs.filter(x=>x.kind==="Exit Cash").reduce((a,x)=>a+x.amount,0);if(alloc.length){const parts=alloc.map(x=>tradeLabel(x.target,x.amount)).join(", ");return`Exit; redeploy ${parts}${toCash>1?`; leave ${money(toCash)} in cash`:""}.`;}return"Exit to cash; no qualifying Buy needs the proceeds.";}if(d.action==="Trim"){const t=trimPlans.get(sym(s));return t?`${t.severity} profit protection: sell ${t.shares} shares (${Math.round(t.trimPct*100)}% of position) for ${money(t.amount)}${Number.isFinite(t.realizedGain)?`; estimated realized gain ${money(t.realizedGain)}`:""}; keep ${t.remainingShares} shares (${money(t.residual)}).${t.priorTrimCount?` Winner lifecycle: ${t.priorTrimCount} prior trims already completed.`:""}`:"Hold; no nuisance trim is warranted.";}if(d.action==="Reduce"){const rw=d.reunderwrite||{},sh=Math.max(0,Math.floor(+rw.reduceShares||0)),pr=price(s),amt=sh*pr,remain=Math.max(0,Math.floor(+s.shares||0)-sh);return sh>0?`Sell ${sh} ${sh===1?"share":"shares"} (${money(amt)}); keep ${remain} shares. Leave proceeds in cash unless a separate rotation independently clears the rotation hurdle.`:"Reduce risk; calculate whole-share sizing before trading.";}if(d.action==="Review")return"Review the position before adding or rotating.";return"Hold. Add only if the fresh-capital standard is met.";}

  const finalActionGroups=[...actionGroups];
  const summarizedSources=new Set(finalActionGroups.map(g=>g.source));
  // Lifecycle exits are summarized even when generated after funding-plan construction.
  for(const stock of results){const d=pd(stock),k=sym(stock);if(summarizedSources.has(k))continue;if(d.action==="Exit"){finalActionGroups.push({source:k,type:"Exit",items:[],cash:+stock.value||0,sourceShares:Math.max(0,Math.floor(+stock.shares||0))});summarizedSources.add(k);continue;}if(d.action!=="Reduce")continue;const rw=d.reunderwrite||{},sh=Math.max(0,Math.floor(+rw.reduceShares||0)),pr=price(stock),amount=sh*pr,remainingShares=Math.max(0,Math.floor(+stock.shares||0)-sh);if(sh>0){finalActionGroups.push({source:k,type:"Reduce",items:[],sourceSellShares:sh,sourceSaleProceeds:amount,sourceRemainingShares:remainingShares,cash:amount});summarizedSources.add(k);}}

  const sellActions=finalActionGroups.filter(g=>["Exit","Rotate","Reduce","Trim"].includes(g.type)).map(g=>{const stock=resultBySymbol.get(g.source),heldShares=Math.max(0,Math.floor(+stock?.shares||+g.sourceShares||0)),heldValue=+stock?.value||+g.sourceSaleProceeds||+g.cash||0;if(g.type==="Trim")return{symbol:g.source,label:"Bank profits",shares:g.trim.shares,amount:g.trim.amount,remainingShares:g.trim.remainingShares};if(g.type==="Reduce")return{symbol:g.source,label:"Reduce",shares:g.sourceSellShares,amount:g.sourceSaleProceeds,remainingShares:g.sourceRemainingShares};if(g.type==="Rotate")return{symbol:g.source,label:g.fullRotation?"Exit":"Reduce",shares:g.sourceSellShares,amount:g.sourceSaleProceeds,remainingShares:g.sourceRemainingShares};return{symbol:g.source,label:"Exit",shares:heldShares,amount:heldValue,remainingShares:0};});
  const buyActionMap=new Map();for(const f of fundingPlan.filter(x=>x.target!=="Cash")){const current=buyActionMap.get(f.target)||{symbol:f.target,shares:0,amount:0,rank:f.buyRank||999};current.shares+=Math.max(0,Math.floor(+f.targetShares||0));current.amount+=+f.amount||0;current.rank=Math.min(current.rank,f.buyRank||999);buyActionMap.set(f.target,current);}const buyActions=[...buyActionMap.values()].filter(x=>x.shares>0&&x.amount>0).sort((a,b)=>a.rank-b.rank);
  const estimatedCashAfterActions=exitPools.reduce((a,x)=>a+Math.max(0,+x.remaining||0),0)+cashPools.reduce((a,x)=>a+Math.max(0,+x.remaining||0),0)+finalActionGroups.filter(g=>g.type==="Reduce"||g.type==="Trim").reduce((a,g)=>a+(g.type==="Trim"?(+g.trim?.amount||0):(+g.cash||0)),0);

  function momentumEvidenceFor(s){
    const decision=s.role==="Swing"&&accountMatches&&!accountHoldingMismatch?accountView?.decision:null;
    const position=decision?.positions?.find(p=>p.symbol===sym(s));
    return c1PortfolioMomentumEvidence({position,decision,now:new Date()});
  }
  function PortfolioRow({s,mobile=false}){
    const decision=pd(s);
    const accountDecision=s.role==="Swing"&&!CASH.includes(sym(s))&&stopOwnershipCurrent&&!accountHoldingMismatch?accountView?.decision:null;
    const position=accountDecision?.positions?.find(row=>row.symbol===sym(s));
    const presentation=s.role==="Swing"&&!CASH.includes(sym(s))?c1PositionPresentation({requireOpeningReview:true,decision:accountDecision,position,symbol:sym(s),stock:stopQuoteRow(s),executionDecision:accountView?.executionDecision,openingPlan:accountView?.openingPlan,manualRecommendations,now:new Date()}):null;
    const sector=portfolioSectorLabel({stock:s,decision:accountDecision,position,openingPlan:accountView?.openingPlan});
    const displayAction=presentation?.label||(decision.source==="c1-capital-reconciliation"?"Verification needed":decision.source==="c1-actual-account"&&decision.action==="Exit candidate"?"Exit":decision.action),time=swingTimeReview(s),showMomentumEvidence=s.role==="Swing"&&!CASH.includes(sym(s)),evidence=showMomentumEvidence?momentumEvidenceFor(s):null,d={...decision,reason:c1PlainDecisionReason({action:displayAction,reason:presentation?.reason||holdingReason(s,decision,time),presentation,position,evidence})},label=`${s.role} · ${(Number.isFinite(accountView?.decision?.brokerageCash)?displayedPortfolioValue?(Number(s.value)||0)/displayedPortfolioValue*100:0:+s.weightPct||0).toFixed(1)}% of portfolio · ${sector}`,openDate=s.role==="Swing"&&!CASH.includes(sym(s))&&(decision.openedAt||s.openedAt)?portfolioDateDisplay(decision.openedAt||s.openedAt):"—",cashDryPowder=CASH.includes(sym(s));
    const actionClass=presentation?presentation.action==='Sell'?'red':presentation.urgent?'orange':'yellow':cls(d.action);
    const badge=showMomentumEvidence&&<span className={`momentumBadge ${evidence.tone}`}>{evidence.label}</span>;
    const evidenceText=showMomentumEvidence?<><p>{accountPolicyCopy(d.reason,policyName)}</p><p>{accountPolicyCopy(c1HoldingTiming({position,presentation,current:accountDecision?.current===true,evidence}).join(" · "),policyName)}</p>{evidence.sourceSessionDate&&<small>As of {evidence.sourceSessionDate}</small>}</>:d.reason;
    if(mobile)return <article className="portfolioItem"><div className="portfolioHead"><div><h3>{sym(s)}</h3><span>{label}</span><div className="positionBadges">{badge}{specialSituation(s)&&<span className="specialSituationBadge">{specialSituation(s).label}</span>}</div></div><b className={`pill ${actionClass}`} style={c1HoldPillStyle(displayAction)} >{c1HoldPillLabel(displayAction)}</b></div>{openDate!=="—"&&<div className="mobileField"><small>Open Date</small><p>{openDate}</p></div>}<div className={showMomentumEvidence?"mobileField momentumEvidenceText":"mobileField"}><small>Why / Evidence</small>{showMomentumEvidence?evidenceText:<p>{d.reason}</p>}</div><div className="mobileNumbers"><div><small>{cashDryPowder?"Dry Powder":"Price"}</small><b>{cashDryPowder?money(s.value):money(price(s))}</b>{cashDryPowder&&<span className="cashUnit">$1.00/share</span>}</div><div><small>Gain / Loss</small><b className={s.gainLoss>=0?"pos":"neg"}>{money(s.gainLoss)} / {pct(s.gainLossPct)}</b></div></div></article>;
    return <tr><td><b>{sym(s)}</b><div>{label}</div><div className="positionBadges">{badge}{specialSituation(s)&&<span className="specialSituationBadge">{specialSituation(s).label}</span>}</div></td><td className="openDateCell">{openDate}</td><td><b className={`pill ${actionClass}`} style={c1HoldPillStyle(displayAction)} >{c1HoldPillLabel(displayAction)}</b></td><td className={showMomentumEvidence?"momentumEvidenceText":undefined}>{evidenceText}</td><td>{cashDryPowder?<div className="cashValue"><b>{money(s.value)}</b><small>$1.00/share</small></div>:money(price(s))}</td><td className={s.gainLoss>=0?"pos":"neg"}>{money(s.gainLoss)} / {pct(s.gainLossPct)}</td></tr>;
  }

  const missingOpenDateSymbols=results.filter(s=>s.role==="Swing"&&!CASH.includes(sym(s))&&!s.openedAt).map(sym);
  const visiblePortfolio=portfolioHoldings(portfolio),visibleResults=portfolioHoldings(results);
  const displayedPortfolioValue=Number.isFinite(accountView?.decision?.brokerageCash)?visibleResults.reduce((total,row)=>total+(Number(row.value)||0),0)+accountView.decision.brokerageCash:portfolioValue;
  const displayedSwingCapital=Number.isFinite(accountView?.decision?.strategyCash)?visibleResults.filter(row=>row.role==='Swing').reduce((total,row)=>total+(Number(row.value)||0),0)+accountView.decision.strategyCash:riskSnapshot.swingCapital;

  const busy=reloading||loading||checking||accountBusy;
  const publicationStatus=c1PublicationStatus({sourceSessionDate:accountView?.decision?.publicationStatus?.sourceSessionDate,analysisSessionDate:accountView?.decision?.sourceSessionDate,selectionEvidence:accountView?.decision?.selectionEvidence,weeklyStatus:accountView?.decision?.weeklyPolicy?.status,now:new Date()});
  return <main>
    <header><div><h1>🧠 Investment Operating System</h1><p>Expert analysis underneath. Portfolio-level risk governance on top.</p>{lastUpdated&&<small className="updated">Screen data as of {lastUpdated.toLocaleTimeString([], {hour:"numeric",minute:"2-digit",second:"2-digit"})}</small>}</div>{tab!=="performance"&&<button disabled={busy} onClick={handleReload}>{busy?"Reloading...":"Reload"}</button>}</header>
    {["opportunities","portfolio"].includes(tab)&&<div className="refreshEvidence" aria-label="Market data freshness"><p>Analysis source session: {accountView?.decision?.sourceSessionDate||availableMarketReview?.sourceSessionDate||"unavailable"} · Expected completed session: {publicationStatus.expectedSessionDate||"unavailable"} · Last application refresh: {applicationRefreshAt?applicationRefreshAt.toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"}):"pending"}</p><p role="status" data-publication-state={availableMarketReview&&!accountView?"partial-market-review":publicationStatus.code}>{availableMarketReview&&!accountView?"Market closing prices are available. Account valuation is pending.":publicationStatus.message}</p>{sharedLoadSeconds!==null&&<p>Opportunities and My Portfolio loaded together in {sharedLoadSeconds} seconds.</p>}{quoteRefreshStatus&&<p role="status">{quoteRefreshStatus}</p>}</div>}
    <nav>{["opportunities","portfolio","themes","single","performance"].map(x=><button className={tab==x?"active":""} onClick={()=>openTab(x)} key={x}>{x==="portfolio"?"My Portfolio":x[0].toUpperCase()+x.slice(1)}</button>)}</nav>
    {tab==="performance"&&<C1PerformanceTab accountKey={syncKey}/>}
    {["opportunities","portfolio"].includes(tab)&&portfolio.some(row=>row.role==='Swing'&&!CASH.includes(sym(row)))&&<section className="card" aria-label="C1 stop verification" hidden style={{display:"none"}}>
      <h2>Stop verification</h2><p className="sub">C1 gives manual sell instructions. It does not place or maintain a Schwab stop order.</p>
      <ul>{portfolio.filter(row=>row.role==='Swing'&&!CASH.includes(sym(row))).map(held=>{
        const decision=stopOwnershipCurrent?accountView?.decision:null,position=decision?.positions?.find(row=>row.symbol===sym(held));
        const stock=stopQuoteRow(results.find(row=>sym(row)===sym(held))||stocks.find(row=>sym(row)===sym(held))||held);
        const presentation=c1PositionPresentation({requireOpeningReview:true,decision,position,symbol:sym(held),stock,executionDecision:accountView?.executionDecision,openingPlan:accountView?.openingPlan,manualRecommendations,now:new Date()});
        const instruction=c1RecordedSellInstruction(position,presentation);
        return <li key={sym(held)}><b>{sym(held)}: {presentation.label}</b> <span>{presentation.reason}</span> <small>Quote observed: {presentation.quoteAt||presentation.quoteStatus?.quoteAt||'unavailable'}.</small> {position?.stops?.length>0&&<small>Recorded stops: {position.stops.map(stop=>`${money(stop.price)} (${stop.shares} shares)`).join(" · ")}.</small>} {presentation.quoteVerified&&<span>Verified price: {money(presentation.quotePrice)}.</span>} {instruction&&<span>{instruction.next} {instruction.status}</span>} <button type="button" aria-label={'Verify stop now for '+sym(held)} disabled={!stopBinding||stopVerifying[sym(held)]} onClick={()=>verifyStopNow(sym(held))}>{stopVerifying[sym(held)]?'Verifying stop…':'Verify stop now'}</button> {stopVerificationStatus[sym(held)]&&<p role="status">{stopVerificationStatus[sym(held)].binding===stopBinding?stopVerificationStatus[sym(held)].message:'The page refreshed after the last check. The current stop status is shown above.'}</p>}</li>;
      })}</ul>
      {!stopBinding&&<p role="status">STOP STATUS UNVERIFIED — reconcile the recorded holdings before using a sell quantity.</p>}
    </section>}
    {marketRadar.length>0&&<div className="marketRadarBar"><b>MARKET LEADERSHIP</b><div className="marketRadarItems">{marketRadar.map((r,i)=>{const nm=r.name||r.theme||"Theme",st=r.state||r.status||"",sc=Number(r.score);return <span key={`${nm}-${i}`}><strong>{nm}</strong>{st&&<em>{st}</em>}{Number.isFinite(sc)&&<small>{Math.round(sc)}</small>}</span>;})}</div></div>}
    {saleReview&&accountView&&saleReview.owner===accountRequestId.current&&saleReview.screen===screenRequestId.current&&
      saleReview.pull===syncPullId.current&&saleReview.write===syncWriteId.current&&
      ['account-tools','portfolio','opportunities'].includes(tab)&&
      <p data-r6-sale-review="" data-state={saleReview.state} role="status">{saleReview.message}</p>}
    {accountError&&<p className="error" role="alert"><b>Saved account:</b> {accountError}</p>}
    {err&&!accountError&&<p className="error">{err}</p>}
    <div hidden={tab!=="account-tools"} aria-label="Account settings">
      <section className="card"><div className="section"><h2>Account settings</h2><button onClick={()=>setTab("portfolio")}>Back to My Portfolio</button></div></section>
      <div className="syncBox"><div><b>☁ Portfolio Sync</b><small>One portfolio across your Mac and phone.</small></div><div className="syncControls"><input type={syncKey?'password':'text'} value={syncInput} onChange={e=>setSyncInput(e.target.value)} placeholder="Sync key" autoComplete="off" spellCheck="false"/>{syncKey?<><button onClick={copySyncKey}>Copy Key</button><button onClick={disconnectSync}>Disconnect</button></>:<><button onClick={enableSync}>Enable Sync</button><button onClick={connectSync}>Connect</button></>}</div>{syncStatus&&<span className="syncStatus">{syncStatus}</span>}</div>
      <C1NonCashAdoption decision={accountView?.decision} portfolio={portfolio} onReview={reviewMRNAAdoption} onConfirm={confirmMRNAAdoption} busy={accountBusy||reloading||loading} ready={syncStatus==='Synced'&&!syncDirty.current}/>
      <C1PositionContextImport ready={syncStatus==='Synced'&&!reloading&&!loading&&!accountBusy} decision={accountView?.decision} portfolio={portfolio} onImport={importPositionContext} onRefresh={recoverC1Account} refreshing={accountBusy}/>
      {accountView?.intradaySession&&<C1IntradayActivity session={accountView.intradaySession} policy={policyName} onSave={saveC1Intraday} onCorrectDetails={correctC1IntradayDetails} onCorrectAttribution={correctC1SaleAllocation} busy={accountBusy}/>}
      {accountView?.decision&&<C1BrokerCashReview applied={Boolean(c1ApprovedRepairReceipt(accountView))} cashNotice={cashNotice} decision={accountView.decision} onReview={reviewBrokerCashHistory} onConfirm={confirmBrokerCashHistory} busy={accountBusy||reloading||loading} ready={syncStatus==='Synced'&&!syncDirty.current&&!reloading&&!loading}/>}
      {accountView?.retainedTradeSessions?.length>0&&<details><summary>Previously issued buys awaiting recording review</summary><p>These dated entries are retained for completed-trade accounting. They do not authorize a purchase now.</p>{accountView.retainedTradeSessions.map(session=><C1IntradayActivity key={session.date} session={session} policy={policyName} onSave={saveC1Intraday} onCorrectDetails={correctC1IntradayDetails} busy={accountBusy}/>)}</details>}
      {accountView?.intradaySession&&accountView.openingError&&<p role="status">You can record an already filled trade above. New purchase authorization is paused: {accountView.openingError}</p>}
      {accountView&&!accountView.intradaySession&&<section className="card" aria-label="Completed trade entry status"><h3>Record a completed trade</h3><p role="status">{accountView.openingError||(!accountView.decision?.current?'Account analysis is not current. Refresh it to load the trade-entry form.':accountView.pendingSession?'Use Record completed trades below for the completed session.':'The current-session trade plan is unavailable. Retry during regular market hours.')}</p><button disabled={accountBusy||loading||reloading} onClick={recoverC1Account}>{accountBusy?'Checking trade entry…':'Retry trade entry'}</button>{accountError&&<p role="alert">{accountError}</p>}</section>}
      {accountView&&<C1AccountDifferences decision={accountView.decision} portfolio={portfolio} onCorrectDate={correctEnteredC1Date} busy={accountBusy}/>}
      {syncStatus.startsWith('Sync conflict:')&&<section className="card"><h3>Portfolio sync conflict</h3><p>Another device saved changes. Load that saved portfolio before reapplying any local edit. A copy of your current local entries is retained on this device.</p><button onClick={()=>pullCloudPortfolio(syncKey)}>Load saved portfolio</button></section>}
      {accountView?.pendingSession&&tab==='account-tools'&&<details open><summary>Record completed trades — {accountView.pendingSession.date}</summary><C1AccountActivity key={accountView.pendingSession.date} pending={accountView.pendingSession} pendingSessions={accountView.pendingSessions} onSave={saveC1Activity} busy={accountBusy}/></details>}
      {tab==='account-tools'&&accountView?.deferredTradeDates?.length>0&&<C1DeferredAccountActivity key={[accountRequestId.current,accountView.decision.revision,accountView.decision.sourceSessionDate].join('/')} dates={accountView.deferredTradeDates} accountKey={syncKey} revision={accountView.decision.revision} source={accountView.decision.sourceSessionDate} onSave={saveC1Activity} busy={accountBusy}/>}
      {!accountView&&err&&<C1ReconciliationDetails portfolio={portfolio} capitalStorageKey={C1_DRAWDOWN_KEY}/>}
      {!accountView&&!accountAbsent&&syncKey&&<section className="card" aria-label="Saved C1 account status"><h3>Saved C1 account temporarily unavailable</h3><p>The saved account was not removed. Retry loading it; do not create another account.</p><button disabled={accountBusy||loading||reloading} onClick={recoverC1Account}>{accountBusy?'Loading saved account…':'Retry saved account'}</button></section>}
      {!accountView&&accountAbsent&&<section className="card" aria-label="Initial C1 strategy funding"><h3>Initial C1 strategy cash</h3><p>Initial strategy cash: {money(initialC1StrategyCash(portfolio))}. Enter the cash assigned to C1 before starting the account. After it starts, enter actual Schwab cash separately in My Portfolio.</p><form className="inputs" onSubmit={saveInitialC1StrategyCash}><input aria-label="Initial C1 strategy cash" type="number" min="0" step="0.01" value={initialStrategyCashInput} onChange={event=>setInitialStrategyCashInput(event.target.value)}/><button disabled={accountBusy||loading} type="submit">Save initial C1 strategy cash</button></form></section>}
      {!accountView&&accountAbsent&&<button disabled={accountBusy||loading||!portfolio.length} onClick={startC1Account}>{accountBusy?"Starting C1…":"Start C1 with current portfolio"}</button>}
      <section className="card"><details><summary>Check transaction balances</summary><p>Compare opening balances and activity with your entered holdings. Files stay on this device. A matching activity ledger can reconcile the saved capital record after you confirm completeness; it never resets the recorded peak or breaker date.</p><p><a href="/reconciliation-template.csv" download>Download example CSV</a> · <a href="/reconciliation-guide.txt" target="_blank" rel="noreferrer">Format instructions</a></p><label>Import formatted activity CSV <input aria-label="Import transaction CSV" type="file" accept=".csv,text/csv" onChange={importTransactions}/></label>{importingTransactions&&<p role="status">Checking transactions…</p>}{transactionCheck&&transactionCheck.portfolioSignature===JSON.stringify(portfolio)&&<div role="status">{transactionCheck.error?<p>Could not reconcile: {transactionCheck.error}</p>:<><p><b>{transactionCheck.status==="balances-match"?"Supplied balances match your entered holdings.":"Balance differences found."}</b></p><p>{transactionCheck.recordCount} records; opening date {transactionCheck.startDate}; last activity {transactionCheck.lastTransactionDate}.</p>{transactionCheck.differences.length>0&&<ul>{transactionCheck.differences.map(d=><li key={d.symbol}>{d.symbol}: reconstructed {d.reconstructed.toLocaleString()} · entered {d.entered.toLocaleString()}</li>)}</ul>}<p>A match verifies supplied transaction arithmetic. It does not validate C1 or establish that a trade was appropriate.</p>{transactionCheck.capitalError&&<p>Capital reconciliation: {transactionCheck.capitalError}</p>}{transactionCheck.capitalReview?.status==="confirmation-required"&&<><p>Retained capital peak: <b>{money(transactionCheck.capitalReview.preservedHighWater)}</b>. Retained breaker date: <b>{transactionCheck.capitalReview.preservedTriggerDay||"None recorded"}</b>.</p><label><input type="checkbox" checked={activityComplete} onChange={event=>setActivityComplete(event.target.checked)}/> These records include all account activity between the saved opening holdings and my current portfolio.</label><button type="button" disabled={!activityComplete||reconcilingAccount||loading} onClick={reconcileImportedHistory}>{reconcilingAccount?"Reconciling…":"Reconcile capital history and analyze"}</button></>}{transactionCheck.capitalReconciled&&<p>Account activity reconciled. The recorded capital peak and breaker date were preserved. Portfolio analysis has been refreshed.</p>}</>}</div>}</details></section>
      {holdingsComparison&&holdingsComparison.portfolioSignature===JSON.stringify(portfolio)&&<details className="holdingsVerification"><summary>Compare saved holdings with the paper model</summary><p>This optional comparison shows which stocks appear in both portfolios. Your daily R6 review uses the trades already saved in your account.</p>{holdingsComparison.status==="informational-only"?<><p>Paper-model session: {holdingsComparison.sourceSessionDate}. Share counts below are the holdings you entered.</p><ul>{holdingsComparison.positions.map(p=><li key={p.symbol}>{p.symbol}: {p.shares} shares — {p.modelPresence==="present"?"also present in the paper model":"not present in the paper model; this is not a sell signal"}</li>)}</ul></>:<p>A current, established paper-model comparison is not available yet. No holding classification can be inferred from it.</p>}</details>}
    </div>
    {accountView?.holdingReviewError&&<p role="status">{accountView.holdingReviewError}</p>}
    {!accountView&&marketState&&!marketState.isOpen&&<div className="marketClosedBanner"><b>Market {marketState.phase}</b><span>Signals use the latest completed U.S. session. Any capital action shown now is a plan only and must be revalidated after regular trading opens.</span></div>}
    {["opportunities","portfolio"].includes(tab)&&c1PriorActivityRequired(accountView)&&<section className="card" aria-label="Prior C1 session activity">
      <h2>Complete prior {policyName} session — {accountView.pendingSession?.date||accountView.deferredTradeDates.at(-1)}</h2>
      <p role="status">A prior session still needs its actual activity recorded before C1 can complete today's Buy/Add review. This form records fills that already occurred at Schwab; it does not place an order. If no orders filled, leave the fills blank, confirm that all activity is included, and save the session.</p>
      {accountView.pendingSession?<C1AccountActivity key={accountView.pendingSession.date} pending={accountView.pendingSession} pendingSessions={accountView.pendingSessions} onSave={saveC1Activity} busy={accountBusy}/>:
       <C1DeferredAccountActivity key={[accountRequestId.current,accountView.decision.revision,accountView.decision.sourceSessionDate].join('/')} dates={accountView.deferredTradeDates} accountKey={syncKey} revision={accountView.decision.revision} source={accountView.decision.sourceSessionDate} onSave={saveC1Activity} busy={accountBusy}/>}
    </section>}
    {["opportunities","portfolio"].includes(tab)&&accountView&&!accountMatches&&<p role="status">Account details need attention. <button onClick={()=>setTab("account-tools")}>Open Account settings</button></p>}
    {["opportunities","portfolio"].includes(tab)&&marketScope?.selectionScanStatus==="incomplete"&&<section className="card" role="status" aria-label="C1 universe scan status"><b>Opportunity scan incomplete</b><p>{marketScope.selectionScanReason} Verified {marketScope.c1UniverseScan?.completed??marketScope.c1UniverseScan?.scanned??0} of {marketScope.c1UniverseScan?.total??"the supported"} candidates. Refresh to continue the bounded scan.</p></section>}
    {tab==="opportunities"&&!accountView?.r6TemporaryQqqReview&&
      (policyName==="R6"||(!accountView&&(availableMarketReview||(syncKey&&!accountAbsent))))&&
      <MissingQqqReview loading={reloading||loading||accountBusy} partial={Boolean(availableMarketReview)}
        accountUnavailable={!accountView} openingError={Boolean(accountView?.openingError)}/>}
    {tab==="opportunities"&&cashNotice&&!reloading&&!loading&&!accountBusy&&<section className="card" aria-label="Brokerage cash review">
      <h2>{cashNotice.paused?'Purchases paused for cash review':'Cash needs review'}</h2>
      <p role="status">{cashNotice.message}</p>
      <p>Check transfers, Core trades, dividends and fees. Leave correctly recorded sales in place.</p>
      <button type="button" onClick={()=>{
        setTab("account-tools");
        window.requestAnimationFrame(()=>{const panel=document.getElementById('c1-statement-review');panel?.focus();panel?.scrollIntoView({block:'start'});});
      }}>Review cash activity</button>
    </section>}
    {["opportunities","portfolio"].includes(tab)&&accountView&&<C1AccountOpportunities view={tab} portfolio={portfolio} positionRows={stopPositionRows} screenRows={stocks} screenCurrent={!reloading&&feedHealth.status==="healthy"} executionDecision={accountView.executionDecision} manualRecommendations={manualRecommendations} purchaseDiagnostics={accountView.purchaseDiagnostics} openingPlan={accountMatches&&accountResponseVerified?accountView.openingPlan:null} openingError={accountView.openingError} decision={stopOwnershipCurrent?accountView.decision:{...accountView.decision,current:false,accountMismatch:true,opportunities:[],explanation:"Resolve the holding differences in Account settings to restore candidates and checked quantities."}} temporaryQqqReview={accountView.r6TemporaryQqqReview?(!accountResponseVerified&&!['review-running','failed'].includes(accountView.r6TemporaryQqqReview.status)?{...accountView.r6TemporaryQqqReview,status:'failed',action:null,reason:'A current authenticated account review is required before temporary QQQ actions.'}:!accountResponseVerified?{...accountView.r6TemporaryQqqReview,action:null}:accountView.r6TemporaryQqqReview.action==='buy-at-open'&&(!accountMatches||!stopOwnershipCurrent)?{...accountView.r6TemporaryQqqReview,status:'blocked',action:null,reason:'The saved R6 account does not currently match the entered holdings. Temporary QQQ entry is blocked until account synchronization is verified.'}:accountView.r6TemporaryQqqReview):null} onRecordTemporaryQqqFill={saveR6TemporaryQqqFill} temporaryQqqBusy={accountBusy||reloading||loading}/> missedBuySecondChance={accountView?.r6MissedBuySecondChance?(!accountResponseVerified?{...accountView.r6MissedBuySecondChance,status:'WAIT',reason:'A current authenticated account review is required before any missed-buy recheck.'}:accountView.r6MissedBuySecondChance):null} onConfirmMissedBuySecondChance={confirmR6MissedBuySecondChance} onRecordMissedBuySecondChance={saveR6MissedBuySecondChance} missedBuyBusy={accountBusy||reloading||loading}/>}
    {["opportunities","portfolio"].includes(tab)&&!accountView&&availableMarketReview&&<C1PartialMarketReview review={availableMarketReview} portfolio={portfolio} quoteRows={results} portfolioOnly={tab==="portfolio"}/>}
    {tab==="opportunities"&&!accountView&&!availableMarketReview&&<section className="card" aria-label="Saved account unavailable">
      <h2>Opportunities</h2>
      <div className="emptyState" role="status"><b>{reloading||accountBusy?'Loading account analysis…':syncKey?'Account analysis is unavailable.':'Connect your recorded portfolio to load the screener.'}</b>
        <span>{reloading||accountBusy?'Ratings and quantities will appear when the account review completes.':syncKey?'Reload to retry. If it remains unavailable, review Account settings.':'Open Account settings to connect the portfolio you use on your other device.'}</span>
      </div>
    </section>}
    {tab==="portfolio"&&<>{!availableMarketReview&&<C1BrokerageCash decision={brokerageCashDecision} savedAccountExpected={Boolean(syncKey)&&!accountAbsent} onSave={updateBrokerageCash} busy={accountBusy||reloading||loading}/>}<section className="card"><div className="section"><div><h2>💼 My Portfolio</h2><p className="sub">Your holdings and current trading actions.</p></div><button disabled={loading} onClick={handleReload}>{loading?"Analyzing...":"Analyze Portfolio"}</button></div><div className="inputs"><input value={ns} onChange={e=>setNs(e.target.value)} placeholder="Symbol"/><input value={nsh} onChange={e=>setNsh(e.target.value)} placeholder="Shares"/><input value={nc} onChange={e=>setNc(e.target.value)} placeholder="Avg cost"/><label className="openedInput" title="First purchase date — adding shares does not reset this date"><small>First purchase date</small><input aria-label="Position opened date" type="date" value={openedDate} onInput={e=>setOpenedDate(e.currentTarget.value)} onChange={e=>setOpenedDate(e.target.value)}/></label><select value={nr} onChange={e=>setNr(e.target.value)}>{ROLES.map(r=><option key={r}>{r}</option>)}</select><button disabled={accountBusy} onClick={add}>Add / Update</button></div><div className="chips">{visiblePortfolio.map(p=><span key={p.symbol}><b>{p.symbol}</b> {p.shares} @ {money(p.avgCost)} <select value={role(p.symbol,p.role)} onChange={e=>setRole(p.symbol,e.target.value)}>{ROLES.map(r=><option key={r}>{r}</option>)}</select><button onClick={()=>save(portfolio.filter(x=>x.symbol!==p.symbol))}>×</button></span>)}</div></section>
      {results.length>0&&!availableMarketReview&&<section className="card"><h2>Portfolio Intelligence</h2>{portfolioAnalyzedAt&&<p className="analysisTimestamp">Analysis updated {portfolioAnalyzedAt.toLocaleTimeString([], {hour:"numeric",minute:"2-digit",second:"2-digit"})} on this device</p>}<div className="portfolioSummary"><div><small>Total Value</small><b>{money(displayedPortfolioValue)}</b></div><div><small>Swing Capital</small><b>{money(displayedSwingCapital)}</b></div><div><small>Net Gain / Loss</small><b className={portfolioGainLoss>=0?"pos":"neg"}>{money(portfolioGainLoss)} / {pct(portfolioGainLossPct)}</b></div></div>{finalActionGroups.length>0&&<div className="rotationBox"><b>🔄 Recommended Capital Actions</b><p className="actionHelp">Complete the sells first, then place the buys in priority order. Values use the prices from this analysis.</p>{sellActions.length>0&&<div className="tradeStep"><div className="tradeStepHead"><span>1</span><div><b>Sell or reduce</b><small>Orders that create buying power</small></div></div><div className="tradeRows">{sellActions.map((x,i)=><div className="tradeRow" key={`sell-${x.symbol}-${i}`}><div><b>{x.symbol}</b><small>{x.label}</small></div><div><b>Sell {x.shares} {x.shares===1?"share":"shares"}</b><small>{money(x.amount)} estimated proceeds{x.remainingShares>0?` • Keep ${x.remainingShares} shares`:""}</small></div></div>)}</div></div>} {buyActions.length>0&&<div className="tradeStep"><div className="tradeStepHead"><span>{sellActions.length?2:1}</span><div><b>Buy in this order</b><small>Highest-ranked {policyName} opportunity first</small></div></div><div className="tradeRows">{buyActions.map(x=><div className="tradeRow buyTrade" key={`buy-${x.symbol}`}><div><b>{x.symbol}</b><small>Priority #{x.rank}</small></div><div><b>Buy {x.shares} {x.shares===1?"share":"shares"}</b><small>{money(x.amount)} estimated cost</small></div></div>)}</div></div>}<div className="cashAfter"><div><b>Cash remaining</b><small>After all listed sells and buys</small></div><b>{money(estimatedCashAfterActions)}</b></div></div>}<div className="desktopTable"><div className="scroll"><table><thead><tr><th>Position</th><th>Open Date</th><th>Decision</th><th>Why / Evidence</th><th>Price</th><th>Gain/Loss</th></tr></thead><tbody>{visibleResults.map(s=><PortfolioRow key={sym(s)} s={s}/>)}</tbody></table></div></div><div className="mobilePortfolio">{visibleResults.map(s=><PortfolioRow mobile key={sym(s)} s={s}/>)}</div></section>}
      {missingOpenDateSymbols.length>0&&<section className="card"><div className="universeStatus warning"><b>Opening date needed</b><span>Add the opening date for {missingOpenDateSymbols.join(", ")} to complete its position review.</span></div></section>}
    </>}
    {tab==="themes"&&<><section className="card"><div className="section"><div><h2>🎯 Themes</h2><p className="sub">Use Opportunities for {policyName} trading actions.</p></div><select value={selectedTheme} onChange={e=>{setSelectedTheme(e.target.value);load(e.target.value);}}>{THEMES.map(t=><option value={t.key} key={t.key}>{t.name}</option>)}</select></div>{ta.length?<div className="grid">{ta.map(s=><Card key={sym(s)} s={s} decision={opportunityDecision(s)}/>)}</div>:null}</section><VerificationPaused rows={tp}/><OnDeck rows={td} feedHealth={themeFeedHealth}/></>}
    {tab==="single"&&<section className="card"><h2>🔎 Single Symbol</h2><p className="sub">Use Opportunities for {policyName} trading actions.</p><form className="single" onSubmit={check}><input value={symbol} onChange={e=>setSymbol(e.target.value)} placeholder="Ticker"/><button disabled={checking}>{checking?"Analyzing...":"Analyze"}</button></form>{snap&&<div className="grid"><Card s={snap} decision={opportunityDecision(snap)}/></div>}</section>}
    {tab!=="account-tools"&&<footer className="accountSettingsLink">{(accountView?.intradaySession||accountView?.retainedTradeSessions?.length>0)&&<button onClick={()=>setTab("account-tools")}>Record a completed trade</button>}<button onClick={()=>setTab("account-tools")}>Account settings</button></footer>}
    <style jsx global>{`*{box-sizing:border-box}[hidden]{display:none!important}.accountSettingsLink{margin:20px 0;text-align:right}.accountSettingsLink button{font-size:12px;color:#64748b;padding:6px 10px}body{margin:0;background:#f4f7fb;color:#111827;font-family:Inter,Arial,sans-serif}main{max-width:1440px;margin:auto;padding:18px}header,.section,.top,.price{display:flex;justify-content:space-between;align-items:center}h1,h2,h3,p{margin-top:0}.updated{display:block;color:#64748b;margin-top:-8px}button,select,input{border:1px solid #cbd5e1;border-radius:10px;background:white;padding:10px 12px;font:inherit}button{cursor:pointer;font-weight:800}button:disabled{cursor:default;opacity:.65}nav{display:flex;gap:8px;margin:16px 0}nav .active{background:#111827;color:white}.marketRadarBar{display:flex;align-items:center;gap:14px;background:#111827;color:white;border-radius:12px;padding:10px 14px;margin:10px 0 14px;overflow:auto}.marketRadarBar>b{font-size:12px;letter-spacing:.08em;white-space:nowrap}.marketRadarItems{display:flex;gap:8px;min-width:max-content}.marketRadarItems span{display:flex;align-items:center;gap:6px;border:1px solid #374151;background:#1f2937;border-radius:999px;padding:5px 9px;white-space:nowrap}.marketRadarItems strong{font-size:13px}.marketRadarItems em{font-size:11px;font-style:normal;color:#cbd5e1}.marketRadarItems small{font-size:11px;color:#93c5fd;font-weight:800}.card{background:white;border:1px solid #cbd5e1;border-radius:16px;padding:18px;margin:14px 0}.sub{color:#53657f}.policyStatus,.universeStatus{display:flex;gap:10px;align-items:flex-start;margin:-2px 0 14px;padding:10px 12px;border:1px solid #86efac;border-radius:10px;background:#f0fdf4;color:#166534}.policyStatus{border-color:#93c5fd;background:#eff6ff;color:#1e3a8a}.policyStatus b,.universeStatus b{white-space:nowrap}.policyStatus.warning,.universeStatus.warning{border-color:#f59e0b;background:#fffbeb;color:#78350f}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.idea{min-width:0;border:1px solid #cbd5e1;border-radius:16px;padding:16px}.idea.green{border-color:#4ade80;background:#f6fff8}.idea.exit{border-color:#fca5a5;background:#fff5f5}.top h3{font-size:24px;margin-bottom:3px}.top p{color:#64748b}.scopeNotice{margin:8px 0;padding:8px 10px;border:1px solid #f59e0b;border-radius:9px;background:#fffbeb;color:#78350f;font-size:12px;font-weight:800}.badges{display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid #dbe3ee;padding-top:12px}.themeTag,.entryTag,.eventTag,.pill{display:inline-block;border:1px solid #d8e1ed;border-radius:999px;padding:5px 9px;font-weight:800}.themeTag{color:#1d4ed8;background:#eff6ff}.entryTag{color:#166534;background:#dcfce7}.eventTag{color:#166534;background:#f0fdf4}.feedBanner{margin:10px 0 12px;padding:10px 12px;border:1px solid #f59e0b;border-radius:10px;background:#fffbeb;color:#78350f}.feedBanner span{color:#78350f}.signalChange{display:inline-block;border:1px solid #fca5a5;border-radius:999px;background:#fee2e2;color:#991b1b;padding:4px 8px;font-weight:900;white-space:nowrap}.dataBlockTag{display:block;width:max-content;margin-top:5px;border:1px solid #f59e0b;border-radius:999px;padding:2px 7px;background:#fffbeb;color:#92400e;font-size:10px;font-weight:900}.pill.green{background:#dcfce7;color:#166534}.pill.orange{background:#ffedd5;color:#9a3412}.pill.yellow{background:#fef9c3;color:#854d0e}.pill.red{background:#fee2e2;color:#991b1b}.pill.gray{background:#e5e7eb;color:#374151}.price{font-size:19px;margin:12px 0}.pos{color:#15803d;font-weight:800}.neg{color:#b91c1c;font-weight:800}.why,.plan,.decision>div{background:#f8fafc;border:1px solid #dbe3ee;border-radius:10px;padding:10px}.decision{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.decision small,.plan small,.mobileField small,.mobileNumbers small,.portfolioSummary small{display:block;color:#64748b;font-weight:800}.decision b,.plan b{display:block;margin-top:4px;overflow-wrap:anywhere}.plan{margin-top:8px}.scroll{overflow:auto}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:12px;border-bottom:1px solid #dbe3ee;vertical-align:top}.inputs,.chips,.single{display:flex;gap:8px;flex-wrap:wrap}.chips{margin-top:12px}.chips>span{background:#eef2f7;border-radius:10px;padding:6px}.syncBox{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:12px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc}.syncBox>div:first-child{display:flex;flex-direction:column;min-width:180px}.syncBox small{color:#64748b}.syncControls{display:flex;gap:8px;flex:1;flex-wrap:wrap}.syncControls input{min-width:280px;flex:1}.syncStatus{color:#53657f;font-weight:700;font-size:13px}@media(max-width:700px){.syncControls{width:100%}.syncControls input{min-width:0;width:100%}}.emptyState{display:flex;flex-direction:column;gap:5px;border:1px solid #dbe3ee;border-radius:10px;background:#f8fafc;color:#53657f;padding:14px}.emptyState b{color:#111827}.error{background:#fee2e2;padding:10px;border-radius:10px}.analysisTimestamp{color:#53657f;font-size:13px;font-weight:700;margin:-8px 0 10px}.portfolioSummary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0 14px}.portfolioSummary>div{background:#f8fafc;border:1px solid #dbe3ee;border-radius:12px;padding:12px}.portfolioSummary b{display:block;font-size:20px;margin-top:4px}.scoreVisual,.edgeVisual{display:inline-flex;align-items:center;gap:7px;white-space:nowrap}.scoreVisual b,.edgeVisual b{display:inline-flex;min-width:30px;height:30px;padding:0 7px;align-items:center;justify-content:center;border-radius:999px;border:1px solid currentColor;font-size:13px}.scoreVisual small,.edgeVisual small{font-size:11px;font-weight:800;color:#64748b}.scoreVisual.excellent b{background:#dcfce7;color:#166534}.scoreVisual.strong b{background:#dbeafe;color:#1e40af}.scoreVisual.mixed b{background:#fef9c3;color:#854d0e}.scoreVisual.weak b{background:#fee2e2;color:#991b1b}.edgeVisual.none b{background:#f1f5f9;color:#64748b}.edgeVisual.below b{background:#fef9c3;color:#854d0e}.edgeVisual.strong b{background:#ffedd5;color:#9a3412}.edgeVisual.exceptional b{background:#dcfce7;color:#166534}.openedInput{display:flex;flex-direction:column;gap:2px}.openedInput small{color:#64748b;font-weight:800}.openedInput input{padding:7px 10px}.governorBox{border:1px solid #f59e0b;background:#fffbeb;border-radius:12px;padding:12px;margin:12px 0}.governorBox>div{padding-top:7px}.rotationBox{border:1px solid #fb923c;background:#fff7ed;border-radius:12px;padding:12px;margin:12px 0 14px}.actionHelp{margin:5px 0 10px;color:#7c2d12;font-size:13px}.tradeStep{border-top:1px solid #fed7aa;padding:12px 0}.tradeStepHead{display:flex;align-items:center;gap:9px;margin-bottom:7px}.tradeStepHead>span{display:flex;width:26px;height:26px;align-items:center;justify-content:center;border-radius:999px;background:#9a3412;color:white;font-size:13px;font-weight:900}.tradeStepHead>div{display:flex;flex-direction:column}.tradeStepHead small,.tradeRow small,.cashAfter small{color:#64748b;font-size:12px;font-weight:700}.tradeRows{display:flex;flex-direction:column}.tradeRow{display:grid;grid-template-columns:minmax(90px,.7fr) minmax(0,1.3fr);gap:12px;padding:9px 0 9px 35px;border-top:1px solid #ffedd5}.tradeRow>div{display:flex;flex-direction:column;gap:2px}.tradeRow>div:last-child{text-align:right}.buyTrade>div:first-child b{color:#166534}.cashAfter{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #fed7aa;padding-top:12px}.cashAfter>div{display:flex;flex-direction:column}.cashAfter>b{font-size:18px}.positionBadges{display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin-top:5px}.momentumBadge,.specialSituationBadge{display:inline-block;border-radius:999px;padding:3px 8px;font-size:11px;font-weight:900;line-height:1.2;border:1px solid transparent}.momentumBadge.accelerating{background:#dbeafe;color:#1e40af;border-color:#93c5fd}.momentumBadge.intact{background:#dcfce7;color:#166534;border-color:#86efac}.momentumBadge.weakening{background:#fef9c3;color:#854d0e;border-color:#fde047}.momentumBadge.exit-risk{background:#fee2e2;color:#991b1b;border-color:#fca5a5}.momentumBadge.unknown{background:#e5e7eb;color:#374151;border-color:#cbd5e1}.momentumEvidenceText p{margin:0 0 4px}.momentumEvidenceText>small{display:block;color:#64748b;font-size:11px}.specialSituationBadge{background:#ede9fe;color:#5b21b6;border-color:#c4b5fd}.cashValue{display:flex;flex-direction:column;gap:2px}.cashValue small,.cashUnit{font-size:11px;color:#64748b;font-weight:700}.openDateCell{white-space:nowrap;color:#53657f;font-weight:700}.mobilePortfolio{display:none}.portfolioItem{border-top:1px solid #dbe3ee;padding:14px 0}.portfolioHead,.mobileNumbers{display:flex;justify-content:space-between;gap:12px}.portfolioHead{align-items:flex-start}.portfolioHead h3{margin-bottom:2px}.portfolioHead span{color:#64748b}.portfolioHead>.pill{flex-shrink:0}.mobileField{margin-top:10px}.mobileField p{margin:3px 0}.mobileNumbers{margin-top:10px}.desktopTable{display:block}@media(max-width:1050px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){main{padding:10px}.grid{grid-template-columns:minmax(0,1fr)}header{align-items:flex-start;gap:8px}.policyStatus,.universeStatus{flex-direction:column;gap:4px}.desktopTable{display:none}.mobilePortfolio{display:block}.inputs input{width:100%}.decision{grid-template-columns:repeat(3,minmax(0,1fr))}.portfolioSummary{grid-template-columns:1fr}.tradeRow{grid-template-columns:minmax(72px,.6fr) minmax(0,1.4fr);padding-left:0}.tradeRow>div:last-child{text-align:right}}`}</style>
    <style jsx global>{`@media(max-width:700px){
      [aria-label="Watch opportunities"] .scroll{overflow:visible}
      [aria-label="Watch opportunities"] table,[aria-label="Watch opportunities"] tbody{display:block;min-width:0;width:100%}
      [aria-label="Watch opportunities"] thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
      [aria-label="Watch opportunities"] tbody tr{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1fr);gap:8px 12px;border-top:1px solid #dbe3ee;padding:12px 0}
      [aria-label="Watch opportunities"] td{min-width:0;border:0;padding:0;white-space:normal}
      [aria-label="Watch opportunities"] td:nth-child(2){grid-column:2 / -1}
      [aria-label="Watch opportunities"] td:nth-child(3){grid-column:2}
      [aria-label="Watch opportunities"] td:nth-child(3)::before,[aria-label="Watch opportunities"] td:nth-child(4)::before{display:block;font-size:12px;color:#475569}
      [aria-label="Watch opportunities"] td:nth-child(3)::before{content:"Momentum score"}
      [aria-label="Watch opportunities"] td:nth-child(4)::before{content:"Signal close"}
      [aria-label="Watch opportunities"] td:last-child{grid-column:1 / -1;overflow-wrap:anywhere}
    }`}</style>
    <style jsx global>{`.refreshEvidence{font-size:12px;color:#475569;margin:8px 0}.refreshEvidence p{margin:3px 0}.pill.red{white-space:nowrap}.buyGrid .top{flex-wrap:wrap}@media(max-width:700px){nav{flex-wrap:wrap}.portfolioHead{flex-wrap:wrap}.portfolioHead>.pill{max-width:100%;white-space:nowrap}}`}</style>
  </main>;
}
