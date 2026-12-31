// Actual production Home/App request flow; localhost synthetic account/evidence only.
require('tsx/cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const {createWorkflowApi}=require('./fixtures/c1-trading-workflow-api.cjs');
const {waitForBrowserStartup}=require('./c1-browser-startup.cjs');
const root=process.cwd(),out=path.resolve(process.env.C1_NORMAL_BROWSER_EVIDENCE||'work/normal-refresh-browser');fs.mkdirSync(out,{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms)),trace={scope:'Actual Home + App → localhost HTTP → real C1 handler / memory fixture; top5/quote bodies supplied synthetic evidence',cases:[],liveWrites:0};
async function main(){
 const binary=process.env.C1_BROWSER_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p));assert(binary,'Set C1_BROWSER_BIN to an installed Chromium/Chrome executable');
 const reliability=process.env.C1_NORMAL_BROWSER_RELIABILITY==='1',performanceMode=process.env.C1_NORMAL_BROWSER_PERFORMANCE==='1',qqqMode=process.env.C1_NORMAL_BROWSER_QQQ==='1',missedMode=process.env.C1_NORMAL_BROWSER_MISSED_BUY==='1',clientCommit='a'.repeat(40),observationSecret='offline-browser-observation-secret';
 const w=require('next/dist/compiled/webpack/webpack');w.init();
 const plugins=reliability?[new w.webpack.DefinePlugin({'process.env.NEXT_PUBLIC_C1_CLIENT_COMMIT':JSON.stringify(clientCommit),'process.env.NEXT_PUBLIC_C1_CLIENT_ENVIRONMENT':JSON.stringify('production')})]:[];
 if(process.env.C1_NORMAL_BROWSER_ADVANCED?.split(',').includes('frame-publication')){
  const scanSource=fs.readFileSync(path.join(root,'lib/c1ScanContinuation.js'),'utf8');
  const scanBudget=/\bbudgetMs\s*=\s*90000\b/;
  assert.equal(scanSource.split(scanBudget).length,2,'Accelerate only the released continuation budget in this browser rehearsal');
  const scanFixture=path.join(out,'scan-continuation-rehearsal.js');
  fs.writeFileSync(scanFixture,scanSource.replace(scanBudget,'budgetMs = 750'));
  plugins.push(new w.webpack.NormalModuleReplacementPlugin(/\/c1ScanContinuation$/,scanFixture));
 }
 await new Promise((resolve,reject)=>w.webpack({mode:'development',target:'web',devtool:false,plugins,entry:path.resolve('tools/fixtures/c1-normal-refresh-browser.jsx'),output:{path:out,filename:'client.js'},resolve:{modules:[path.join(root,'node_modules')],alias:{'@babel/runtime':path.join(path.dirname(require.resolve('next/package.json')),'dist/compiled/@babel/runtime')}},module:{rules:[{test:/\.jsx?$/,exclude:/node_modules/,use:[{loader:path.join(root,'tools/fixtures/c1-normal-refresh-babel-loader.cjs')},{loader:path.join(root,'tools/fixtures/c1-normal-refresh-quote-role-loader.cjs')}]},{test:/\.css$/,type:'asset/source'}]}}).run((error,stats)=>error?reject(error):stats.hasErrors()?reject(Error(stats.toString({all:false,errors:true}))):resolve()));
 const workload=process.env.C1_NORMAL_BROWSER_REFRESH_WORKLOAD==='1';
 const firstSourceMode=process.env.C1_NORMAL_BROWSER_FIRST_SOURCE==='1';
 const saleRecorder=process.env.C1_NORMAL_BROWSER_SAVED_WEEKLY_SALE==='1';
 const r6=process.env.C1_NORMAL_BROWSER_R6==='1'||workload||firstSourceMode||saleRecorder||qqqMode||missedMode;
 const sourceGate=process.env.C1_NORMAL_BROWSER_SOURCE_GATE==='1';
 const accountPolicy=process.env.C1_NORMAL_BROWSER_ACCOUNT_POLICY==='1';
 const qualified=process.env.C1_NORMAL_BROWSER_QUALIFIED==='1'||sourceGate||accountPolicy;
 const coreCash=process.env.C1_NORMAL_BROWSER_CORE_CASH==='1'?require('./c1-broker-cash-api-regression.cjs').harness():null;
 const delayedRecord=process.env.C1_NORMAL_BROWSER_DELAYED_RECORD;
 const syncKey=coreCash?.key||'offline_workflow_fixture_key_000001';
 let coreApi;
 if(coreCash){
  const review=await coreCash.review(),result=await coreCash.request(coreCash.confirmPayload(review));
  assert.equal(result.statusCode,200,JSON.stringify(result.body));coreCash.state.allowOpening=true;
  const fixture=coreCash.input.workflow;
  coreApi={fixture,async request(method,body,authorized){
   coreCash.state.now=fixture.now;
   const {statusCode:status,body:value,headers}=await coreCash.request(method==='POST'?body:null,authorized);return {status,body:value,headers};
  }};
 }
 let accountPolicyRevisionInjected=false;
 const firstFixture=firstSourceMode?require('./fixtures/c1-r6-first-source.cjs').createFirstSourceFixture():null;
 if(firstFixture)await firstFixture.produce();
 const firstApi=firstFixture?.createApi();
 if(firstApi)firstApi.fixture.setSourcePending=value=>{firstFixture.selection.value=value?null:firstFixture.data.get(firstFixture.firstPath).record;};
 const saleApi=saleRecorder?(await require('./c1-saved-weekly-sale-regression.cjs').fixture()).api:null;
 // The synthetic broker already includes the first, partial T20 fill.
 if(saleApi)saleApi.fixture.setCash(15000);
 const api=saleApi||firstApi||(workload?require('./fixtures/c1-r6-refresh-workload.cjs').createR6RefreshWorkload({heldQuoteCount:6}):r6?require('./fixtures/c1-r6-live-workflow-api.cjs').createR6WorkflowApi():null)||coreApi||createWorkflowApi('buy',qualified?{baselineDate:accountPolicy?'2026-11-10':'2026-11-09',portfolio:[{symbol:'CASH',role:'Swing',shares:100000,avgCost:1}],...(accountPolicy?{collectOpening:async()=>{
  const opening=api.fixture.opening();
  if(!accountPolicyRevisionInjected){
   accountPolicyRevisionInjected=true;const bar=api.fixture.book.model.sessions.at(-1).prices.find(row=>row.symbol==='X20');
   opening.receipt.previousAdjustedClosesUnchanged=false;
   opening.priceBasisRevisions=[{symbol:'X20',savedClose:bar.close,rechecked:true,observedBar:{...bar,close:99,low:99}}];
  }
  return opening;
 }}:{}),...(accountPolicy?{moduleOverrides:require('./fixtures/c1-account-policy-risk.cjs').approvedOperationalRiskModules(root)}:{})}:reliability?{baselineDate:'2026-10-29',now:'2026-10-30T19:00:00Z',commit:clientCommit,observationSecret}:{});if(!coreCash&&!r6)api.fixture.setCash(100000);
 if(accountPolicy)require('./fixtures/c1-account-policy-universe.cjs').applyAccountPolicyUniverseFixture(api.fixture,{count:50});
 if(qqqMode){
  const ledger={contract:'r6-temporary-qqq-ledger-v1',version:1,revision:1,fills:[{id:'qqq-ui-entry',planId:'r6-qqq-1234abcd',episodeId:'qqq-ui-entry',symbol:'QQQ',side:'buy',shares:2,price:100,fee:.2,referencePrice:100,executedAt:'2026-11-27T15:00:00.000Z',sessionDate:'2026-11-27',recordedAt:'2026-11-27T15:00:01.000Z',attribution:[{sleeve:'base',shares:.5},{sleeve:'cooldown15',shares:1},{sleeve:'sector40',shares:.5}]}],episodes:[],rotationSuspendedUntilReviewDate:null};
  api.fixture.setTemporaryQqqLedger(ledger);
  api.fixture.now='2026-11-30T21:00:00.000Z';
  const originalRequest=api.request.bind(api);
  api.request=async(...args)=>{
   const result=await originalRequest(...args);
   if(result.status===200&&result.body&&typeof result.body==='object'){
    const {r6TemporaryQqqPosition}=require('../lib/r6TemporaryQqq');
    const position=r6TemporaryQqqPosition(api.fixture.account.r6TemporaryQqq);
    if(position.open)result.body.r6TemporaryQqqReview={contract:'r6-temporary-qqq-review-v1',status:'action-required',action:'sell-at-close',symbol:'QQQ',date:'2026-11-30',sourceSessionDate:'2026-11-27',nextReviewOpeningDate:'2026-12-01',deadlineDate:'2026-11-30',shares:position.shares,open:true,planId:'r6-qqq-5678abcd',allocationLossTriggered:false,lossPct:-2,stopPrice:90,reason:'Sell the full remaining temporary QQQ lot at this session’s close before the scheduled stock review. Confirm and record the actual fill. No closing fill is assumed.'};
    else delete result.body.r6TemporaryQqqReview;
   }
   return result;
  };
 }
 if(sourceGate)require('./fixtures/c1-source-eligibility.cjs').applySourceEligibilityFixture(api.fixture);
 if(qualified&&!sourceGate&&!accountPolicy)for(let index=215;index<=220;index++){
  const session=api.fixture.sessions[index];
  for(const symbol of ['MRNA','BBB','CCC','DDD','EEE','FFF','GGG','HHH','III']){
   const p=session.prices.find(p=>p.symbol===symbol);p.close=105-(index-215);p.open=p.close;p.high=p.close*1.001;p.low=p.close*.999;
   for(const field of ['signals','positionSignals']){const s=session[field].find(s=>s.symbol===symbol);s.price=p.close;s.entryTiming.macdImproving=false;}
  }
 }
 const revisionControl=accountPolicy?await api.fixture.prepare():null;
 const actualScreen=workload?require('./fixtures/c1-r6-production-refresh-screen.cjs').createR6ProductionRefreshScreen(api.fixture):process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN==='1'?require('./fixtures/c1-normal-refresh-screen.cjs').createNormalRefreshScreen(api.fixture):null;
 if(actualScreen)trace.scope='Actual Home/App → localhost HTTP → current top5 handler + real quote/fundamental/event/timing/decision/performance modules + real C1 handler; provider fetch, accepted book/snapshot reads and Blob are isolated synthetic boundaries';
 const observations=[];
 const observation= require('./fixtures/c1-operational-modules.cjs').createOperationalModuleLoader(process.cwd()).load('pages/api/c1-journey-observation.js');
 const verify=require('./fixtures/c1-operational-modules.cjs').createOperationalModuleLoader(process.cwd()).load('lib/c1JourneyObservation.js').verifyC1JourneyObservation;
 const observationHandler=observation.createC1JourneyObservationHandler({clock:()=>api.fixture.now,verify:token=>verify(token,{now:api.fixture.now,secret:observationSecret,commit:clientCommit}),emit:(...args)=>observations.push(args)});
 const syntheticQuoteObservations=new Map();
 const stopQuoteHandler=require('./fixtures/c1-operational-modules.cjs').createOperationalModuleLoader(root,{'../../lib/fmpQuotes':{fetchFmpQuote:()=>{throw Error('Real provider forbidden');}}}).load('pages/api/c1-stop-quote.js').createC1StopQuoteHandler({clock:()=>api.fixture.now,fetchQuote:async(symbol,options)=>{
  const row=api.fixture.screenRows().find(row=>row.symbol===symbol);if(!row)return row;
  const prior=syntheticQuoteObservations.get(symbol),changed=!prior||prior.timestamp!==row.timestamp||prior.price!==row.price;
  syntheticQuoteObservations.set(symbol,{timestamp:row.timestamp,price:row.price});
  // Inject provider acquisition facts, never a precomputed verification result.
  return {...row,_fmpQuoteRequest:{requestedAt:api.fixture.now.toISOString(),refreshRequested:options.forceRefresh===true,providerAttempted:true,newDataAccepted:changed,refreshStatus:changed?'provider-updated':'provider-unchanged'}};
 }});
 const {compactC1OpeningResponse}=require('./research-module-loader.cjs').createResearchModuleLoader(root).load('lib/c1RefreshResponse.js');
 const openingWire=[];
 const requests=[],state={fail:null,shadowOwnership:false,portfolioPuts:0,held:[],versionCommit:clientCommit,documentLoads:0,openingReviews:[],missedScenario:'fresh',missedReady:false,missedSavedTicket:null};trace.requests=requests;
 const missedIntent={contract:'r6-missed-buy-second-chance-intent-v1',id:'missed-browser-intent',symbol:'T498',sleeve:'base',state:'MANUAL_ONLY',tradeAuthorized:false,recordingOnly:true,laterReviewDate:'2026-12-01',originalSourceDate:'2026-11-30',originalOpeningDate:'2026-12-01',originalOpeningPrice:99,originalApprovedShares:4,freshShares:2,allInCents:9900,accountRevision:1};
 const missedCandidate={symbol:'T498',originalOpeningPrice:99,originalApprovedShares:4,expiresAtOpening:'2026-12-07'};
 const missedReview=()=>{const scenario=state.missedScenario;
  if(scenario==='expired')return {contract:'r6-missed-buy-second-chance-review-v1',status:'NONE',reason:'The retained missed-buy window has expired before the next scheduled opening.'};
  if(scenario==='partial')return {contract:'r6-missed-buy-second-chance-review-v1',status:'NONE',reason:'A full or partial fill was found; no second-chance action remains.'};
  if(scenario==='account-mismatch')return {contract:'r6-missed-buy-second-chance-review-v1',status:'WAIT',reason:'The current account revision no longer matches the retained offer.'};
  if(scenario==='pending')return {contract:'r6-missed-buy-second-chance-review-v1',status:'WAIT',reason:'A current broker order or response remains unresolved.'};
  const ready=state.missedReady&&scenario==='fresh';
  return {contract:'r6-missed-buy-second-chance-review-v1',status:ready?'READY_FOR_MANUAL_RECHECK':'NEEDS_OWNER_CONFIRMATION',reason:ready?'Current server checks passed for the later session.':'Owner must confirm no full or partial fill and no outstanding broker order.',candidate:missedCandidate,intent:missedIntent,requiredConfirmation:{candidateIdentity:'r6-missed-buy:T498:2026-12-01',accountRevision:1}};
 };
 const missedBase=async()=>{const result=await api.request('POST',{operation:'prepare-execution'},true,Object.fromEntries([]));return result.body;};
 const screenPayload=()=>({stocks:api.fixture.screenRows(),meta:{snapshotAsOf:api.fixture.now.toISOString(),quoteFeedStatus:'live',fundamentalFeedStatus:'healthy',coveragePct:100,fundamentalCoveragePct:100},themeLeadership:[]});
 const versionPayload=()=>reliability?{commit:state.versionCommit.slice(0,7),buildCommit:state.versionCommit,clientProtocol:1,environment:'production',project:'screener-app-cq5t',release:'fixture'}:{commit:'synthetic-only',project:'localhost',release:'fixture'};
 const readScreen=async query=>actualScreen?actualScreen.request(query):{status:200,body:screenPayload(),headers:{}};
 const server=http.createServer(async(req,res)=>{try{
  let entry=null;let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):null,url=new URL(req.url,'http://127.0.0.1');
  const json=(data,status=200)=>{if(entry){entry.status=status;entry.bytes=Buffer.byteLength(JSON.stringify(data));entry.quoteStatus=data.stock?.quoteVerification?.status;entry.code=data.code||null;}res.writeHead(status,{'content-type':'application/json','x-fixture-clock':api.fixture.now.toISOString()});res.end(JSON.stringify(data));};
  if(url.pathname==='/__control'){if(accountFunction)await accountFunction.control(body);if(r6&&Object.hasOwn(body,'weeklySourcePending'))api.fixture.setSourcePending(body.weeklySourcePending);if(Object.hasOwn(body,'eventEvidenceUnavailable'))api.fixture.setEventEvidence(body.eventEvidenceUnavailable?[]:null);state.fail=body.fail;if(Object.hasOwn(body,'missedScenario')){state.missedScenario=body.missedScenario;state.missedReady=false;}if(Object.hasOwn(body,'missedReady'))state.missedReady=body.missedReady;if(Object.hasOwn(body,'shadowOwnership'))state.shadowOwnership=body.shadowOwnership;if(body.now)api.fixture.now=new Date(body.now);if(body.publishNext){const session=api.fixture.sessions[221];assert.equal(session.date,'2026-10-30');api.fixture.book.model.sessions.push(session);api.fixture.book.captures.push({sessionDate:session.date,hash:'synthetic-workflow:'+session.date,observedAt:session.decisionAt});}if(body.versionCommit)state.versionCommit=body.versionCommit;if(body.advanceMs)api.fixture.now=new Date(api.fixture.now.getTime()+body.advanceMs);if(actualScreen){actualScreen.state.mode=['provider-outage','provider-invalid-json','quote-malformed'].includes(body.fail)?body.fail:null;if(body.resetScreen||body.expireScreen)actualScreen.expire();if(body.resetScreen)actualScreen.resetRuntime();}if(body.prices)for(const [symbol,value]of Object.entries(body.prices))api.fixture.setQuote(symbol,value);if(body.release)state.held.splice(0).forEach(release=>release());return json({ok:true});}
  if(performanceMode&&url.pathname==='/api/r6-forward'){
   entry={path:url.pathname,method:req.method,authorized:req.headers.authorization==='Bearer '+syncKey};
   requests.push(entry);
   if(req.method!=='GET')return json({error:'Method not allowed'},405);
   if(!entry.authorized)return json({error:'Unauthorized'},401);
   if(state.fail==='forward-waiting')return json({error:'Awaiting first collection'},404);
   if(state.fail==='forward-unavailable')return json({error:'Synthetic outage'},503);
   const recovered=[
    {date:'2026-12-16',symbol:'HIST',kind:'buy',side:'buy',shares:2,status:'issued',retrospective:{status:'measured',from:'2026-12-16',through:'2026-12-24',returnPct:-1.25,spyPct:0.5,qqqPct:-0.5,excessSpyPct:-1.75,excessQqqPct:-0.75}},
    {date:'2026-12-16',symbol:'HIST',kind:'buy',side:'buy',shares:1,status:'issued',sleeve:'sector40'},
    {date:'2026-12-16',symbol:'HIST',kind:'fill',side:'buy',shares:1,status:'recorded'},
    {date:'2026-12-21',symbol:'OLD',kind:'fill',side:'sell',shares:3,status:'recorded'},
    {date:'2026-12-21',symbol:'PAPR',kind:'buy',side:'buy',shares:4,status:'issued'},
    {date:'2026-12-22',symbol:'PAPR',kind:'fill',side:'buy',shares:4,status:'recorded'},
    {date:'2026-12-22',symbol:'HIST',kind:'buy',side:'buy',shares:2,status:'projected'},
    {date:'2026-12-28',symbol:'LATER',kind:'buy',side:'buy',shares:2,status:'issued'},
    {date:'2026-12-17',symbol:'OLD',kind:'sell',status:'issued',retrospective:null},
   ];
   const base={contract:'r6-forward-report-v1',updatedAt:'2026-12-25T09:00:00Z',asOf:'2026-12-24',trackingSince:'2026-12-28',
    recovered,historicalGaps:[{date:'2026-12-17',symbol:'OLD'}],issues:[],problems:[],pending:false,
    observedSessions:[],missingSessions:[],unobservedSessions:[],events:[],rows:[],gaps:[],portfolio:null};
   if(state.fail==='forward-holiday')return json(base);
   const events=[
    {id:'private-fixture-id',date:'2026-12-21',symbol:'PAPR',kind:'buy',side:'buy',shares:4,role:'ordinary',status:'issued'},
    {date:'2026-12-23',symbol:'RSV',kind:'target',role:'reserve',status:'superseded'},
    {date:'2026-12-23',symbol:'COND',kind:'conditional',role:'ordinary',status:'no-longer-listed'},
   ];
   return json({...base,trackingSince:'2026-12-21',observedSessions:['2026-12-21','2026-12-23','2026-12-24'],
    unobservedSessions:['2026-12-22'],gaps:[{symbol:'RSV',date:'2026-12-23'}],events,
    rows:events.map(e=>({...e,signalStatus:e.status,...(e.kind==='buy'
     ?{status:'measured',from:e.date,through:'2026-12-24',modelAction:'enter',returnPct:6.25,spyPct:1.25,qqqPct:1.5,excessSpyPct:5,excessQqqPct:4.75}
     :{status:e.kind==='target'?'missing-bars':'pending',modelAction:'observation-only'})})),
    portfolio:{from:'2026-12-21',through:'2026-12-24',returnPct:1.02,spyPct:1.25,qqqPct:1.5,excessSpyPct:-0.23,excessQqqPct:-0.48,
     drawdownPct:-0.5,spyDrawdownPct:-0.3,qqqDrawdownPct:-0.8,cashPct:82.49,open:['PAPR'],completed:0}});
  }
  if(missedMode&&url.pathname==='/api/c1-account'&&(body?.operation==='prepare-execution'||body?.operation==='review-missed-buy-second-chance'||body?.operation==='record-missed-buy-second-chance'||req.method==='GET')){
    const record={path:url.pathname,method:req.method,operation:body?.operation||null,finished:false,startedAt:performance.now(),wallTime:Date.now()};requests.push(record);res.on('finish',()=>{record.finished=true;record.finishedAt=performance.now();});
    if(body?.operation==='record-missed-buy-second-chance'){
     if(state.missedScenario!=='fresh'||!state.missedReady)return json({error:'Current missed-buy review is not ready for a manual-only fill.'},409);
     if(state.missedSavedTicket){
      if(JSON.stringify(state.missedSavedTicket)!==JSON.stringify(body.ticket))return json({error:'That missed-buy fill reference is already saved with different details.'},409);
      return json({savedTradeTicket:state.missedSavedTicket},200);
     }
     state.missedSavedTicket=body.ticket;
     if(state.fail==='missed-buy-response-lost'){state.fail=null;res.writeHead(200,{'content-type':'application/json','content-length':100000});res.write('{"savedTradeTicket":');await pause(50);res.destroy();return;}
     return json({savedTradeTicket:state.missedSavedTicket},200);
    }
    const base=await missedBase();
    if(body?.operation==='review-missed-buy-second-chance'&&body.confirmation?.noFillConfirmed===true&&body.confirmation?.noPendingOrderConfirmed===true&&state.missedScenario==='fresh')state.missedReady=true;
    const review=missedReview(),savedExtra=state.missedSavedTicket?{savedTradeTicket:state.missedSavedTicket,intradaySession:{...(base.intradaySession||{}),tickets:[state.missedSavedTicket]}}:{};
    return json({...base,r6MissedBuySecondChance:review,...savedExtra},200);
   }
   if(qqqMode&&url.pathname==='/api/c1-account'&&body?.operation==='record-temporary-qqq-fill'){
   const record={path:url.pathname,method:req.method,operation:body.operation,finished:false,startedAt:performance.now(),wallTime:Date.now()};
   requests.push(record);res.on('finish',()=>{record.finished=true;record.finishedAt=performance.now();});
   const captured=await api.request(req.method,body,req.headers.authorization==='Bearer '+syncKey,Object.fromEntries(url.searchParams));
   assert.equal(captured.status,200,JSON.stringify(captured.body));
   if(state.fail==='qqq-sale-response-lost'){
    state.fail='qqq-review-failed';res.writeHead(200,{'content-type':'application/json','content-length':100000});res.write('{"savedTemporaryQqqFill":');await pause(40);res.destroy();return;
   }
   return json(captured.body,captured.status);
  }
  if(qqqMode&&url.pathname==='/api/c1-account'&&body?.operation==='prepare-execution'&&state.fail==='qqq-review-failed'){
   const record={path:url.pathname,method:req.method,operation:body.operation,finished:false,startedAt:performance.now(),wallTime:Date.now()};
   requests.push(record);res.on('finish',()=>{record.finished=true;record.finishedAt=performance.now();});
   await pause(500);state.fail=null;return json({error:'Synthetic post-sale account review unavailable'},503);
  }
  if(url.pathname==='/api/c1-performance'){
   entry={path:url.pathname,method:req.method,operation:null,finished:false,startedAt:performance.now(),wallTime:Date.now(),authorized:req.headers.authorization==='Bearer '+syncKey};
   requests.push(entry);res.on('finish',()=>{entry.finished=true;entry.finishedAt=performance.now();});
   if(req.method!=='GET'){res.setHeader('Allow','GET');return json({error:'Method not allowed'},405);}
   if(state.fail==='performance-reporting-unavailable')return json({error:'Synthetic reporting outage'},503);
   const summary={completed:1,wins:1,losses:0,breakeven:0,winRatePct:100,averageReturnPct:5,medianReturnPct:5,averageWinReturnPct:5,medianWinReturnPct:5,averageLossReturnPct:0,medianLossReturnPct:0,profitFactor:null,totalNetRealizedPnl:250};
   return json({contract:'c1-read-only-performance-v1',asOfSession:api.fixture.book.model.sessions.at(-1).date,openInvestments:1,unverifiedCompletedPeriods:0,summary,methodologyScorecards:{'R6 GT10 with approved Q5':summary},completedInvestments:[{symbol:'SYN',entryDate:'2026-10-01',exitDate:'2026-10-05',acquisitionCost:5000,proceeds:5250,fees:0,realizedDollarPnl:250,returnPct:5,holdingPeriodSessions:3,methodology:'R6 GT10 with approved Q5',exitReason:'Synthetic completed episode',exitMethodologyDiffers:null}],excludedInvestments:[{id:'synthetic-excluded',symbol:'EXC',entryDate:'2026-10-06',exitDate:'2026-10-08',reason:'Synthetic incomplete lifecycle evidence',evidenceRequired:'Synthetic final liquidation receipt'}],openInvestmentDetails:[{symbol:'CBOE',shares:10,entryDate:'2026-10-09',methodology:'R6 GT10',acquisitionCost:1000,realizedPnlToDate:0,markStatus:'unverified-provider-mark',participatingAllocations:['Core']}],methodologyActivation:{evidence:[]},reconciliation:{verifiedPnlSum:250,summaryPnl:250,difference:0,uniqueFillCount:2,duplicateIdenticalFillCopiesIgnored:0,recordedFillFees:0,approvedStatementTradeCashAdjustments:0,recordedDividends:0,dividendEvidenceStatus:'none',notes:[]}});
  }
  if(url.pathname.startsWith('/api')){const record={path:url.pathname,method:req.method,operation:body?.operation||null,joined:req.headers['x-c1-account-tabs']==='1',review:url.searchParams.get('review'),symbol:url.searchParams.get('symbol'),quotePurpose:['holding-display','stop-verification'].includes(req.headers['x-fixture-quote-purpose'])?req.headers['x-fixture-quote-purpose']:null,finished:false,startedAt:performance.now(),wallTime:Date.now()};entry=record;requests.push(record);res.on('finish',()=>{record.finished=true;record.finishedAt=performance.now();});}
  const accountTimeout=['account-deadline-market','joined-opening-deadline'].includes(state.fail);
  if(accountTimeout){
   if(url.pathname==='/api/c1-account'&&req.method==='GET'){
    if(state.fail==='account-deadline-market'||entry.joined){
     entry.status=504;res.writeHead(504,{'content-type':'text/plain'});res.end('Function timed out');return;
    }
    const result=await api.request('GET',null,req.headers.authorization==='Bearer '+syncKey,Object.fromEntries(url.searchParams));
    for(const [name,value] of Object.entries(result.headers))res.setHeader(name,value);
    return json(result.body,result.status);
   }
   if(url.pathname==='/api/top5'){
    const result=await readScreen(Object.fromEntries(url.searchParams)),sourceSessionDate=api.fixture.book.model.sessions.at(-1).date;
    const marketReview={contract:'c1-partial-market-review-v1',sourceSessionDate,executable:false,isolatedSymbols:[],evaluatedMembers:500,leaders:['T496','T20'],closes:{T496:102,T20:99}};
    return json({...result.body,meta:{...result.body.meta,marketReview,productionPolicy:{...result.body.meta.productionPolicy,sourceSessionDate}}},result.status);
   }
  }
  if(state.fail==='isolated-member-history'&&url.pathname==='/api/c1-account'&&req.method==='GET'){
   const partial={contract:'c1-partial-market-review-v1',sourceSessionDate:api.fixture.book.model.sessions.at(-1).date,executable:false,
    isolatedSymbols:['LH'],evaluatedMembers:499,leaders:['T496','T20'],closes:Object.fromEntries(api.fixture.portfolio.filter(row=>row.symbol!=='CASH'&&row.role!=='Core').map(row=>[row.symbol,105])),
    cashObservation:{balance:1234.56,observedAt:api.fixture.now.toISOString()},recordedStops:{sourceSessionDate:api.fixture.book.model.sessions.at(-1).date,
      holdings:api.fixture.portfolio.filter(row=>row.role==='Swing'&&row.symbol!=='CASH').map(row=>({...row,openedAt:String(row.openedAt).slice(0,10),levels:[90]}))}};
   return json({code:'PARTIAL_MARKET_REVIEW',error:'Some holding prices are unavailable.',partialMarketReview:partial,executable:false},503);
  }
  if(saleRecorder&&url.pathname==='/api/c1-account'&&body?.operation==='record-intraday'){
   const result=await api.request(req.method,body,req.headers.authorization==='Bearer '+syncKey);
   assert.equal(result.status,200,result.body.error);
   assert.equal(result.body.recordedFromSavedWeeklyPlan,true);
   if(body.ticket.symbol==='T35'){
    // The financial write has completed; corrupt only delivery of its receipt.
    res.writeHead(200,{'content-type':'application/json'});res.end('{"decision":');return;
   }
   return json(result.body,result.status);
  }
  if(delayedRecord&&url.pathname==='/api/c1-account'&&body?.operation==='record-intraday'){
   const mode=state.fail,result=await api.request(req.method,body,req.headers.authorization==='Bearer '+syncKey);
   assert.equal(result.status,200,JSON.stringify(result.body));
   state.recordReceipt=result.body;
   if(mode==='record-receipt-hold')await new Promise(resolve=>state.held.push(resolve));
   for(const[name,value]of Object.entries(result.headers))res.setHeader(name,value);
   return json(result.body,result.status);
  }
  const target=state.fail&&!state.fail.startsWith('stop-quote-')&&(state.fail.startsWith('provider-')||state.fail==='quote-malformed'?false:['version-body-hold','version-unavailable'].includes(state.fail)?url.pathname==='/api/version':state.fail==='cash-response-lost'?url.pathname==='/api/c1-account'&&body?.operation==='update-brokerage-cash':state.fail.startsWith('screen')?url.pathname==='/api/top5':state.fail.startsWith('quote')?url.pathname==='/api/c1-stop-quote':state.fail==='cloud-hold'?url.pathname==='/api/portfolio-sync'&&req.method==='GET':state.fail.startsWith('opening')?url.pathname==='/api/c1-account'&&body?.operation==='prepare-execution':state.fail.startsWith('account-inputs')?url.pathname==='/api/c1-account'&&body?.operation==='refresh-account-inputs':state.fail==='performance-body'?url.pathname==='/api/performance':url.pathname==='/api/c1-account'&&req.method==='GET');
  if(target){
   const mode=state.fail;
   if(mode==='version-body-hold'){const serialized=JSON.stringify(versionPayload());res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(serialized)});res.write(serialized.slice(0,12));await new Promise(resolve=>state.held.push(resolve));res.end(serialized.slice(12));return;}
   if(mode==='screen-hold'){const captured=await readScreen(Object.fromEntries(url.searchParams));await new Promise(resolve=>state.held.push(resolve));return json(captured.body,captured.status);}
   if(mode==='screen-continuation-body-hold'||mode==='screen-continuation-proof-missing'){
    const continuation=req.headers['x-c1-scan-continue']==='1',payload=screenPayload();
    if(continuation&&mode==='screen-continuation-proof-missing')return json(payload);
    payload.meta.quoteFeedStatus=continuation?'live':'incomplete';
    payload.meta.selectionScanStatus=continuation?'complete':'incomplete';
    payload.meta.c1UniverseScan={sourceIdentity:'offline-scan-source',total:279,scanned:continuation?279:256,
      complete:continuation,evidenceComplete:continuation};
    if(!continuation)return json(payload);
    const serialized=JSON.stringify(payload);
    res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(serialized)});
    res.write(serialized.slice(0,12));await new Promise(resolve=>state.held.push(resolve));res.end(serialized.slice(12));return;
   }
   if(mode==='cash-response-lost'){const captured=await api.request(req.method,body,true);assert.equal(captured.status,200,'Synthetic cash mutation genuinely committed through the real handler');for(const[name,value]of Object.entries(captured.headers))res.setHeader(name,value);res.writeHead(200,{'content-type':'application/json','content-length':100000});res.write('{"decision":');await pause(100);res.destroy();return;}
   if(['screen-body-after-handler','screen-interrupted-after-handler'].includes(mode)){const captured=await readScreen(Object.fromEntries(url.searchParams));assert.equal(captured.status,200);for(const[name,value]of Object.entries(captured.headers))res.setHeader(name,value);res.writeHead(200,{'content-type':'application/json',...(mode==='screen-interrupted-after-handler'?{'content-length':100000}:{})});res.write('{"stocks":');if(mode==='screen-interrupted-after-handler'){await pause(100);res.destroy();}else res.end();return;}
   if(mode==='opening-response-lost'){
    const captured=await api.request(req.method,body,true);
    assert.equal(captured.status,200);
    res.writeHead(200,{'content-type':'application/json','content-length':100000});
    res.write('{"decision":');await pause(100);res.destroy();return;
   }
   if(mode==='opening-hold'){const captured=await api.request(req.method,body,true);await new Promise(resolve=>state.held.push(resolve));return json(captured.body,captured.status);}
   if(mode==='opening-body-hold'){const captured=await api.request(req.method,body,true),serialized=JSON.stringify(captured.body);res.writeHead(captured.status,{'content-type':'application/json','content-length':Buffer.byteLength(serialized),'x-fixture-clock':api.fixture.now.toISOString()});res.write(serialized.slice(0,12));await new Promise(resolve=>state.held.push(resolve));res.end(serialized.slice(12));return;}
   if(mode==='quote-body-hold'){res.writeHead(200,{'content-type':'application/json','content-length':100000});res.write('{"stock":');await new Promise(resolve=>state.held.push(resolve));res.end();return;}
   if(mode==='cloud-hold'){const captured={portfolio:api.fixture.portfolio,etag:'"fixture-portfolio-1"'};await new Promise(resolve=>state.held.push(resolve));return json(captured);}
   if(mode==='account-inputs-hold'){const captured=await api.request(req.method,body,true);await new Promise(resolve=>state.held.push(resolve));return json(captured.body,captured.status);}
   if(mode==='quote-hold-failure'){await new Promise(resolve=>state.held.push(resolve));return json({error:'Synthetic quote provider outage'},503);}
   if(['account-body','screen-body','opening-body','performance-body'].includes(mode)){res.writeHead(200,{'content-type':'application/json'});res.end('{"decision":');return;}
   if(mode==='account-transport'){req.socket.destroy();return;}
   if(mode==='account-interrupted'){res.writeHead(200,{'content-type':'application/json','content-length':10000});res.write('{"decision":');await pause(100);res.destroy();return;}
   if(mode==='account-shape'){
    const result=await api.request(req.method,body,true);return json({...result.body,decision:{...result.body.decision,positions:null}});
   }
   if(mode==='screen-shape')return json({stocks:{malformed:true},meta:{quoteFeedStatus:'live'}});
   if(mode==='screen-row-shape')return json({stocks:[null],meta:{snapshotAsOf:api.fixture.now.toISOString(),quoteFeedStatus:'live',fundamentalFeedStatus:'healthy'}});
   if(mode==='screen-provider-malformed')return json({stocks:api.fixture.screenRows().map(row=>({...row,price:null,recommendation:{expertDecision:{metrics:{quoteFreshnessPass:false}}}})),meta:{snapshotAsOf:api.fixture.now.toISOString(),quoteFeedStatus:'incomplete',fundamentalFeedStatus:'unavailable'}});
   if(mode.endsWith('-slow'))await pause(900);
   else return json({error:'Synthetic verification unavailable',detail:'Synthetic verification unavailable'},mode==='account-inputs-conflict'?409:503);
  }
  if(url.pathname==='/api/c1-journey-observation'){let status=200,value;await observationHandler({method:req.method,headers:req.headers,body},{setHeader(){},status(code){status=code;return this;},json(data){value=data;return this;}});return json(value,status);}
  if(url.pathname==='/api/c1-account'){const result=await api.request(req.method,body,req.headers.authorization==='Bearer '+syncKey,Object.fromEntries(url.searchParams));if(body?.operation==='prepare-execution')state.openingReviews.push({manualStatus:result.body.manualRecommendations?.status,providerVerified:result.body.openingPlan?.providerVerified,receipt:result.body.openingPlan?.sourceReceipt,orders:result.body.manualRecommendations?.orders||[],...(coreCash||r6?{cashStatus:result.body.decision?.brokerageCashStatus,executableCash:result.body.decision?.executableCash}:{})});if(state.shadowOwnership&&req.method==='GET'&&result.status===200)result.body={...result.body,decision:{...result.body.decision,revision:result.body.decision.revision+1,positions:result.body.decision.positions.map(position=>position.symbol==='LLL'?{...position,shares:5,stops:position.stops.map(stop=>({...stop,shares:5}))}:position)}};for(const[name,value]of Object.entries(result.headers))res.setHeader(name,value);const isOpening=body?.operation==='prepare-execution'||url.searchParams.get('review')==='opening';
   if(isOpening&&result.status===200&&req.headers['x-c1-opening-copies']==='1'){
    const compact=compactC1OpeningResponse(result.body);
    openingWire.push({original:Buffer.byteLength(JSON.stringify(result.body)),sent:Buffer.byteLength(JSON.stringify(compact))});
    return json(compact,result.status);
   }
   return json(result.body,result.status);
  }
  if(url.pathname==='/api/top5'){const result=await readScreen(Object.fromEntries(url.searchParams));for(const[name,value]of Object.entries(result.headers))res.setHeader(name,value);return json(result.body,result.status);}
  if(url.pathname==='/api/performance')return json({records:actualScreen?.ledger()?.records||[],persistentStorage:true});
  if(url.pathname==='/api/entry-timing')return json({timing:Object.fromEntries(api.fixture.screenRows().map(row=>[row.symbol,row.entryTiming]))});
  if(url.pathname==='/api/portfolio-sync'){
   if(r6){const result=await api.portfolioRequest(req.method,body);return json(result.body,result.statusCode);}
   if(coreCash){
    assert.equal(req.headers.authorization,'Bearer '+syncKey);
    if(req.method==='PUT'&&state.fail==='core-save-hold')await new Promise(resolve=>state.held.push(resolve));
    coreCash.state.now=api.fixture.now;
    const mode=state.fail,result=await coreCash.portfolioRequest(req.method,body);
    if(delayedRecord&&req.method==='PUT'){
     (state.recordPortfolioWrites??=[]).push({status:result.statusCode,expected:body.expectedEtag,etag:result.body.etag,
      record:JSON.parse(JSON.stringify(coreCash.state.portfolioRecord))});
     if(mode==='record-projection-hold')await new Promise(resolve=>state.held.push(resolve));
    }
    return json(result.body,result.statusCode);
   }
   assert.equal(req.method,'GET','Normal Reload must not write portfolio');return json({portfolio:api.fixture.portfolio,etag:'"fixture-portfolio-1"'});
  }
  if(url.pathname==='/api/c1-stop-quote'){
   if(workload){const result=await actualScreen.quoteRequest(Object.fromEntries(url.searchParams));return json(result.body,result.status);}
   if(state.fail==='stop-quote-body-hold'&&url.searchParams.get('symbol')==='LLL'){
    res.writeHead(200,{'content-type':'application/json','content-length':100000});res.write('{"contract":"c1-stop-quote-v1",');
    await new Promise(resolve=>state.held.push(resolve));res.end();return;
   }
   let status=200,value;const headers={};
   await stopQuoteHandler({method:req.method,query:Object.fromEntries(url.searchParams)},{setHeader(k,v){headers[k]=v;},status(code){status=code;return this;},json(data){value=data;return this;}});
   for(const [name,value]of Object.entries(headers))res.setHeader(name,value);
   if(state.fail==='stop-quote-success-hold'&&url.searchParams.get('symbol')==='LLL'){
    const serialized=JSON.stringify(value);res.writeHead(status,{'content-type':'application/json','content-length':Buffer.byteLength(serialized)});res.write(serialized.slice(0,12));
    await new Promise(resolve=>state.held.push(resolve));res.end(serialized.slice(12));return;
   }
   return json(value,status);
  }
  if(url.pathname==='/api')return json({stock:{...api.fixture.screenRows().find(row=>row.symbol===url.searchParams.get('symbol')),quoteVerification:{verifiedRegularSession:true,providerAttempted:true,newDataAccepted:true}}});
  if(url.pathname==='/api/version')return json(versionPayload());
  if(url.pathname==='/client.js'){res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(path.join(out,'client.js')));return;}
  // The Performance tab is intentionally a separate on-demand webpack chunk.
  // Serve emitted browser chunks from the synthetic fixture so this rehearsal
  // exercises the same lazy-load path instead of remaining on Next's fallback.
  const emittedChunk=path.basename(url.pathname);
  if(emittedChunk.endsWith('.client.js')){
   const chunkPath=path.resolve(out,emittedChunk);
   if(chunkPath.startsWith(path.resolve(out)+path.sep)&&fs.existsSync(chunkPath)){
    res.setHeader('content-type','text/javascript');res.end(fs.readFileSync(chunkPath));return;
   }
  }
  if(url.pathname==='/'){
   state.documentLoads++;
   const staleLocal={symbol:'FORMER',role:'Swing',shares:27,avgCost:403.38,openedAt:'2026-09-22'};
   const localRows=coreCash?.state.portfolioRecord.portfolio||(!r6&&!reliability&&!actualScreen&&state.documentLoads===1?[...api.fixture.portfolio,staleLocal]:api.fixture.portfolio);
   const portfolio=JSON.stringify(localRows),css=fs.readFileSync('styles/card-layout.css','utf8');
   res.setHeader('content-type','text/html');res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><script>window.__C1_TEST_CLOCK=${JSON.stringify(api.fixture.now.toISOString())};const NativeDate=Date;window.Date=class extends NativeDate{constructor(...a){super(...(a.length?a:[window.__C1_TEST_CLOCK]));}static now(){return NativeDate.parse(window.__C1_TEST_CLOCK);}};localStorage.setItem('stock_screener_portfolio_v1',${JSON.stringify(portfolio)});localStorage.setItem('stock_screener_portfolio_sync_key_v1',${JSON.stringify(syncKey)});const originalFetch=window.fetch.bind(window);window.fetch=async(...args)=>{if(String(args[0]).startsWith('/api/c1-stop-quote?')){const purpose=args[1]?.headers?.['X-Fixture-Quote-Purpose']==='holding-display'?'holding-display':'stop-verification';args[1]={...(args[1]||{}),headers:{...(args[1]?.headers||{}),'X-Fixture-Quote-Purpose':purpose}};}const response=await originalFetch(...args);const clock=response.headers.get('x-fixture-clock');if(clock)window.__C1_TEST_CLOCK=clock;return response;};</script></head><body><div id="root"></div><script src="/client.js"></script></body></html>`);return;
  }res.writeHead(404);res.end('Unexpected fixture URL');
 }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}));}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const profile=fs.mkdtempSync(path.join(out,'profile-')),chrome=spawn(binary,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore',fs.openSync(path.join(out,'chromium.log'),'w')]});
 let socket,accountFunction,accountRecordUnchanged=()=>null;
 try{
  if(workload){
   accountFunction=await require('./fixtures/c1-r6-refresh-account-worker.cjs').createAccountFunctionWorker();
   api.request=async(...args)=>{const result=await accountFunction.request(...args);api.fixture.now=new Date(result.body.testClock);return result;};
   trace.functionTopology='One persistent account-function worker; quote/screen HTTP handlers stay on the public-function loop. All original account requests/store/CPU and client deadlines retained.';
  }
  const portFile=path.join(profile,'DevToolsActivePort'),startup=await waitForBrowserStartup({process:chrome,isReady:()=>fs.existsSync(portFile),timeoutMs:60000});
  trace.browserStartup={binary,...startup};assert(startup.ready&&fs.existsSync(portFile),'Chromium did not start: '+JSON.stringify(trace.browserStartup)+' '+fs.readFileSync(path.join(out,'chromium.log'),'utf8').slice(-2000));
  const [port,endpoint]=fs.readFileSync(portFile,'utf8').trim().split('\n');socket=new WebSocket('ws://127.0.0.1:'+port+endpoint);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let serial=0;const pending=new Map(),quoteNetworkIds=new Set();trace.browserErrors=[];trace.refreshFailures=[];trace.quoteNetwork=[];socket.addEventListener('message',event=>{const r=JSON.parse(event.data);
   if(r.method==='Network.requestWillBeSent'&&new URL(r.params.request.url).pathname==='/api/c1-stop-quote'){
    const p=r.params;quoteNetworkIds.add(p.requestId);trace.quoteNetwork.push({event:r.method,id:p.requestId,symbol:new URL(p.request.url).searchParams.get('symbol'),timestamp:p.timestamp,wallTime:p.wallTime});
   }else if(quoteNetworkIds.has(r.params?.requestId)&&['Network.responseReceived','Network.loadingFinished','Network.loadingFailed'].includes(r.method)){
    const p=r.params;trace.quoteNetwork.push({event:r.method,id:p.requestId,timestamp:p.timestamp,...(p.response?{status:p.response.status,protocol:p.response.protocol,connectionId:p.response.connectionId,timing:p.response.timing}:{}),...(p.errorText?{error:p.errorText,canceled:p.canceled}:{})});
   }
   if(r.method==='Runtime.exceptionThrown')trace.browserErrors.push(String(r.params?.exceptionDetails?.exception?.description||r.params?.exceptionDetails?.text||'Browser exception').split('\n')[0]);if(r.method==='Runtime.consoleAPICalled'&&r.params?.args?.[0]?.value==='C1_REFRESH_FAILURE')try{trace.refreshFailures.push(JSON.parse(r.params.args[1].value));}catch{}if(r.id&&pending.has(r.id)){const {resolve,reject}=pending.get(r.id);pending.delete(r.id);r.error?reject(Error(JSON.stringify(r.error))):resolve(r.result);}});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const target=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  const cdp=(m,p)=>send(m,p,sessionId);await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Emulation.setTimezoneOverride',{timezoneId:'UTC'});await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  async function js(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
  async function wait(expression,description,timeoutMs=10000){const deadline=Date.now()+timeoutMs;while(Date.now()<deadline){if(await js(`Boolean(${expression})`))return;await pause(50);}throw Error('Browser timeout: '+description+'\n'+await js('document.body.innerText'));}
  const click=label=>js(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)}&&!b.disabled);if(!b)throw Error('Button unavailable: '+${JSON.stringify(label)});b.click();})()`);
  const control=(fail,extra={})=>js(`fetch('/__control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify({fail,...extra})})})`);
  async function input(label,value){await js(`(()=>{const e=document.querySelector('[aria-label='+JSON.stringify(${JSON.stringify(label)})+']');if(!e)throw Error('Missing input '+${JSON.stringify(label)}+'; rendered QQQ inputs='+JSON.stringify([...document.querySelectorAll('[aria-label=\"Temporary QQQ rotation\"] input')].map(x=>x.getAttribute('aria-label')))+'; card='+document.querySelector('[aria-label=\"Temporary QQQ rotation\"]')?.innerText);const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);}
  async function shot(name){const {cssContentSize:s}=await cdp('Page.getLayoutMetrics');const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:Math.min(s.width,1440),height:s.height,scale:1}});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
  await cdp('Page.navigate',{url});
  const opportunitiesSelector='[aria-label="'+(r6?'R6':'C1')+' account opportunities"]';
  await wait(`document.querySelector("header button")?.textContent==="Reload"&&document.querySelector(${JSON.stringify(opportunitiesSelector)})`,'normal signed-in synthetic page',workload?90000:10000);
  if(!r6)await wait('/Buy \\d+ shares/.test(document.body.innerText)','initial checked quantity');
  await wait('document.querySelector("header button")?.textContent==="Reload"','initial reload settled');
  if(missedMode){
    const card='document.querySelector("[aria-label=\\\"R6 missed-buy second chance\\\"]")';
    await wait(`${card}?.innerText.includes("Owner confirmation required")`,'missed-buy owner confirmation card');
    const accountBefore=JSON.stringify(api.fixture.account),portfolioBefore=JSON.stringify(api.fixture.portfolio),qqqBefore=JSON.stringify(api.fixture.account.r6TemporaryQqq||null);
    assert(!/Buy \d+ shares/.test(await js('document.body.innerText')),'Missed-buy review never becomes a checked Buy tile');
    await js(`${card}.querySelector('button').disabled===true`);
    await js(`${card}.querySelector('input[type="checkbox"]').click()`);
    await click('Confirm no fill / no pending order');
    await wait(`${card}?.innerText.includes("Manual recheck ready")`,'owner-bound missed-buy recheck');
    await input('Actual missed-buy shares filled','1');await input('Actual missed-buy execution price','98.5');await input('Actual missed-buy fee','0');await input('Actual missed-buy execution time','2026-12-01T16:00:00');
    await js(`${card}.querySelector('form input[type="checkbox"]').click()`);
    await control('missed-buy-response-lost');await click('Record actual missed-buy fill');
    await wait(`${card}?.innerText.includes("Saved actual T498 buy")`,'saved missed-buy receipt after lost response',15000);
    assert.equal(requests.filter(row=>row.operation==='record-missed-buy-second-chance'&&row.method==='POST').length,1,'Lost missed-buy response is never posted twice');
    assert.equal(requests.filter(row=>row.method==='GET').length>=1,true,'Lost response is resolved through a read-only recovery');
    for(const scenario of ['pending','partial','expired','account-mismatch','fresh']){
     await control(null,{missedScenario:scenario});
     const payload={operation:'review-missed-buy-second-chance',...(scenario==='fresh'?{}:{confirmation:{noFillConfirmed:true,noPendingOrderConfirmed:true}})};
     const result=await js(`fetch('/api/c1-account',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify(payload)})}).then(async r=>({status:r.status,body:await r.json()}))`);
     if(scenario==='pending'||scenario==='account-mismatch')assert.equal(result.body.r6MissedBuySecondChance.status,'WAIT',scenario);
     if(scenario==='partial'||scenario==='expired')assert.equal(result.body.r6MissedBuySecondChance.status,'NONE',scenario);
     if(scenario==='fresh')assert.equal(result.body.r6MissedBuySecondChance.status,'NEEDS_OWNER_CONFIRMATION',scenario);
    }
    assert.equal(JSON.stringify(api.fixture.account),accountBefore,'Missed-buy rehearsal never mutates the account record');
    assert.equal(JSON.stringify(api.fixture.portfolio),portfolioBefore,'Missed-buy rehearsal never mutates holdings/Core');
    assert.equal(JSON.stringify(api.fixture.account.r6TemporaryQqq||null),qqqBefore,'Missed-buy rehearsal never mutates the separate QQQ lot');
    trace.cases.push({case:'missed-buy-second-chance-owner-and-boundaries',actualCard:true,ownerConfirmation:true,manualOnly:true,oneRecordPost:true,lostResponseReadRecovery:true,pendingRejected:true,partialRejected:true,expiredRejected:true,accountMismatchWaits:true,freshRecheckBound:true,accountRecordIdentical:true,coreUnaffected:true,qqqUnaffected:true});
    trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;return;
   }
   if(qqqMode){
  const ledger={contract:'r6-temporary-qqq-ledger-v1',version:1,revision:1,fills:[{id:'qqq-ui-entry',planId:'r6-qqq-1234abcd',episodeId:'qqq-ui-entry',symbol:'QQQ',side:'buy',shares:2,price:100,fee:.2,referencePrice:100,executedAt:'2026-11-27T15:00:00.000Z',sessionDate:'2026-11-27',recordedAt:'2026-11-27T15:00:01.000Z',attribution:[{sleeve:'base',shares:.5},{sleeve:'cooldown15',shares:1},{sleeve:'sector40',shares:.5}]}],episodes:[],rotationSuspendedUntilReviewDate:null};
  api.fixture.setTemporaryQqqLedger(ledger);
  api.fixture.now='2026-11-30T21:00:00.000Z';
  const originalRequest=api.request.bind(api);
  api.request=async(...args)=>{
   const result=await originalRequest(...args);
   if(result.status===200&&result.body&&typeof result.body==='object'){
    const {r6TemporaryQqqPosition}=require('../lib/r6TemporaryQqq');
    const position=r6TemporaryQqqPosition(api.fixture.account.r6TemporaryQqq);
    if(position.open)result.body.r6TemporaryQqqReview={contract:'r6-temporary-qqq-review-v1',status:'action-required',action:'sell-at-close',symbol:'QQQ',date:'2026-11-30',sourceSessionDate:'2026-11-27',nextReviewOpeningDate:'2026-12-01',deadlineDate:'2026-11-30',shares:position.shares,open:true,planId:'r6-qqq-5678abcd',allocationLossTriggered:false,lossPct:-2,stopPrice:90,reason:'Sell the full remaining temporary QQQ lot at this session’s close before the scheduled stock review. Confirm and record the actual fill. No closing fill is assumed.'};
    else delete result.body.r6TemporaryQqqReview;
   }
   return result;
  };
 }
 if(qqqMode){
   const card='document.querySelector("[aria-label=\\"Temporary QQQ rotation\\"]")';
   await wait(`${card}?.innerText.includes("Manual exit action")`,'owner-confirmed temporary QQQ close recommendation');
   const beforeRecords=JSON.stringify(api.fixture.account.records),beforeActivity=JSON.stringify(api.fixture.account.intradayActivity),beforeStockPortfolio=JSON.stringify(api.fixture.portfolio.filter(row=>row.role==='Swing'&&row.symbol!=='CASH')),beforePreparedReviews=requests.filter(row=>row.operation==='prepare-execution'&&row.method==='POST').length;
   await input('Actual QQQ shares filled','1');await input('Actual QQQ execution price','101.25');await input('Actual QQQ fee','0.05');await input('Execution time','2026-11-30T21:00:00');
   assert.equal(await js(`${card}.querySelector('form button[type=submit]').disabled`),true,'A QQQ fill cannot be recorded before owner confirmation');
   await js(`${card}.querySelector('form input[type=checkbox]').click()`);
   assert.equal(await js(`${card}.querySelector('form button[type=submit]').disabled`),false,'The manually confirmed QQQ fill becomes recordable');
   await control('qqq-sale-response-lost');await click('Record actual QQQ sell fill');
   await wait(`${card}?.innerText.includes("Saved actual QQQ sell fill")`,'exact QQQ sale receipt after lost response',15000);
   await wait(`${card}?.innerText.includes("Automatic review running")`,'visible automatic review after exact sale readback',5000);
   assert.equal(requests.filter(row=>row.operation==='record-temporary-qqq-fill'&&row.method==='POST').length,1,'The interrupted QQQ sale is never posted twice');
   assert.equal(requests.filter(row=>row.operation==='read-temporary-qqq-fill'&&row.method==='POST').length,1,'The lost QQQ response is resolved by exact saved receipt readback');
   assert.equal(requests.filter(row=>row.operation==='prepare-execution'&&row.method==='POST').length,beforePreparedReviews+1,'One automatic account review starts after the saved QQQ fill, without Reload');
   assert.equal(JSON.stringify(api.fixture.account.records),beforeRecords,'QQQ sale does not modify stock investment history');
   assert.equal(JSON.stringify(api.fixture.account.intradayActivity),beforeActivity,'QQQ sale does not create or change stock trade activity');
   assert.equal(JSON.stringify(api.fixture.portfolio.filter(row=>row.role==='Swing'&&row.symbol!=='CASH')),beforeStockPortfolio,'QQQ is not written into the stock holding list');
   assert.equal(require('../lib/r6TemporaryQqq').r6TemporaryQqqPosition(api.fixture.account.r6TemporaryQqq).shares,1,'Only the confirmed partial QQQ sale changes its separate lot');
   for(let i=0;i<900&&!requests.some(row=>row.operation==='prepare-execution'&&row.method==='POST'&&row.finished);i++)await pause(100);
   assert(requests.some(row=>row.operation==='prepare-execution'&&row.method==='POST'&&row.finished),'The follow-up review reaches a visible completed, blocked, or failed state');
   await wait(`${card}?.innerText.includes("Automatic review failed")`,'failed follow-up review remains visible without Reload',5000);
   const failedReviewText=await js(`${card}.innerText`);
   assert(failedReviewText.includes('Saved actual QQQ sell fill'),'The exact QQQ sale receipt remains visible after the follow-up review fails');
   assert(failedReviewText.includes('The actual QQQ fill is saved'),'The failure message confirms the saved receipt and forbids re-entry');
   await shot('qqq-receipt-preserved-review-failed');
   trace.cases.push({case:'temporary-qqq-card-lost-response-and-follow-up-failure',actualOpportunitiesComponent:true,actualAccountHandler:true,manualConfirmationRequired:true,oneSalePost:true,exactReceiptReadback:true,automaticReviewWithoutReload:true,reviewFailureVisible:true,receiptPreserved:true,remainingShares:1,stockRecordsUnchanged:true,stockHoldingsUnchanged:true});
   trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;return;
  }
  if(performanceMode){
   await pause(150);const savedAccountBefore=JSON.stringify(api.fixture.account),requestStart=requests.length;
   const forwardRoot='document.querySelector("[aria-label=\\"R6 forward tracking\\"]")';
   const forwardGets=()=>requests.filter(r=>r.path==='/api/r6-forward');
   const waitForward=text=>wait(forwardRoot+'?.innerText.includes('+JSON.stringify(text)+')','Forward report renders '+text);
   assert.equal(forwardGets().length,0,'No benchmark request before opening Performance');
   assert.equal(await js('document.querySelector("[aria-label=\\"R6 investment performance\\"]")===null'),true,'Performance panel must remain unmounted until requested');
   await click('Performance');
   await wait('document.querySelector("[aria-label=\\"R6 investment performance\\"]")?.getAttribute("data-read-only")==="true"','on-demand Performance panel');
   await wait('document.querySelector("[aria-label=\\"R6 investment performance\\"]")?.innerText.includes("Owner-recorded account history through")','synthetic completed-investment data loaded');
   const performanceText=await js('document.querySelector("[aria-label=\\"R6 investment performance\\"]").innerText');
   for(const text of ['Overall','Trades (','Verified P&L subtotal unavailable','SPY — unavailable','QQQ — unavailable'])assert(performanceText.includes(text),'Concise Performance view shows '+text);
   assert(!performanceText.includes('Methodology scorecards')&&!performanceText.includes('Retrospective comparisons'),'Detailed scorecards stay collapsed by default');
   assert.equal(forwardGets().length,0,'Detailed benchmark report is not fetched before the owner opens details');
   assert(!performanceText.includes(syncKey),'No account key rendered');
   assert(performanceText.includes('SYN'),'The synthetic completed episode renders');assert(performanceText.includes('CBOE'),'The open holding renders independently');
   await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await pause(80);
   const defaultMobile=await js('(()=>{const root=document.querySelector("[aria-label=\\"R6 investment performance\\"]"),box=root.getBoundingClientRect();return{left:box.left,right:box.right,overflow:root.scrollWidth-root.clientWidth,summary:root.innerText.includes("Overall")&&root.innerText.includes("Trades (")};})()');
   assert(defaultMobile.left>=0&&defaultMobile.right<=390&&defaultMobile.overflow<=1&&defaultMobile.summary,'Default iPhone Performance summary fits without horizontal scrolling');
   await shot('performance-default-mobile');
   await js('document.querySelector(".performanceDetails > summary").click()');
   await wait('document.querySelector(".performanceDetails")?.open===true','Performance details expand');
   await waitForward('1 of 3 signals measured');
   const detailedPerformanceText=await js('document.querySelector("[aria-label=\\"R6 investment performance\\"]").innerText');
   for(const text of ['1 unobserved','Coverage is incomplete','+1.02%','SPY -0.23 pp','QQQ -0.48 pp','0.12% per side'])assert(detailedPerformanceText.includes(text),'Expanded details include '+text);
   assert.equal(forwardGets().length,1,'One authenticated benchmark read occurs after opening details');
   await shot('performance-details-mobile');
   const mobileLayout=await js('(()=>{const root=document.querySelector("[aria-label=\\"R6 investment performance\\"]"),mobile=root.querySelector(".comparisonMobile"),line=mobile.querySelector(".compareLine"),label=line.querySelector("b"),episode=root.querySelector(".episodeCard"),a=mobile.getBoundingClientRect(),b=line.getBoundingClientRect(),c=label.getBoundingClientRect();return{mobileDisplay:getComputedStyle(mobile).display,desktopDisplay:getComputedStyle(root.querySelector(".comparisonDesktop")).display,episodeDisplay:getComputedStyle(root.querySelector(".mobileEpisodes")).display,firstLabel:label.textContent,containerWidth:a.width,containerClientWidth:mobile.clientWidth,lineLeft:b.left,lineRight:b.right,labelLeft:c.left,labelRight:c.right,episodeSymbol:episode.querySelector(".episodeHeader b")?.textContent};})()');
   assert.equal(mobileLayout.mobileDisplay,'grid');assert.equal(mobileLayout.desktopDisplay,'none');assert.equal(mobileLayout.episodeDisplay,'grid');assert.equal(mobileLayout.firstLabel,'Completed investments');assert.equal(mobileLayout.episodeSymbol,'SYN');assert(mobileLayout.lineLeft>=0&&mobileLayout.lineRight<=390,'First comparison column is fully inside the iPhone viewport');assert(mobileLayout.labelLeft>=mobileLayout.lineLeft&&mobileLayout.labelRight<=mobileLayout.lineRight,'First-column text is not obscured');
   await js('for(const item of '+forwardRoot+'.querySelectorAll("details"))item.open=true');
   await waitForward('Retrospective comparisons');
   const forwardText=await js(forwardRoot+'.innerText');
   for(const text of ['RSV 2026-12-23','2026-12-22','PAPR','+6.25%','+5.00 pp','+4.75 pp','superseded','no longer listed','reserve selection',
    'Historical missing prices (1)','OLD 2026-12-17','HIST','-1.25%','SPY +0.50%','QQQ -0.50%','-1.75 pp','-0.75 pp','Retrospective comparison unavailable'])
     assert(forwardText.includes(text),'Mobile report shows '+text);
   const matches=await js(`document.querySelector('[aria-label="Issued buys and recorded fills"]').innerText`);
   for(const fragment of ['With a same-day purchase · 1','Without a recorded purchase · 1','1 issued, 1 without a recorded purchase',
     '2026-12-21 · PAPR · No purchase recorded · Sale or trim that day','2026-12-16 · HIST · Purchase recorded'])
     assert(matches.includes(fragment),'Private per-stock session comparison shows '+fragment);
   assert.equal(matches.split(' · PAPR · ').length,2,'Cross-source, repeated and allocation rows count once per stock and day');
   assert(!matches.includes('LATER')&&!matches.includes('2026-12-22'),'Future and projected buys are not issued opportunities');
   assert(!forwardText.includes('private-fixture-id'),'No raw event identifiers rendered');
   const width=await js('(()=>{const root='+forwardRoot+', box=root.getBoundingClientRect();return {left:box.left,right:box.right,overflow:root.scrollWidth-root.clientWidth}})()');
   assert(width.left>=0&&width.right<=390&&width.overflow<=1,'Expanded benchmark comparisons fit the mobile viewport');
   await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
   await shot('performance-details-desktop');
   assert.equal(await js('document.querySelector("header button")===null'),true,'Performance view must not expose the existing trading Reload action');
   await click('Refresh performance');
   await wait('(()=>{const b=[...document.querySelectorAll("[aria-label=\\"R6 investment performance\\"] button")].find(x=>x.textContent==="Refresh performance");return Boolean(b&&!b.disabled);})()','performance refresh settled');
   let reportRequests=requests.slice(requestStart).filter(row=>row.path==='/api/c1-performance');
   assert.equal(reportRequests.length,2,'Opening and explicit refresh each issue an independent report read');
   await waitForward('1 of 3 signals measured');
   assert.deepEqual(forwardGets().map(r=>r.status),[200,200],'Opening and explicit refresh read the benchmark independently');
   assert(reportRequests.every(row=>row.method==='GET'&&row.status===200&&row.authorized));
   assert(!requests.slice(requestStart).some(row=>row.path==='/api/c1-account'||row.path==='/api/portfolio-sync'&&row.method!=='GET'),'Performance navigation must not refresh account data or issue a write');
   assert.equal(JSON.stringify(api.fixture.account),savedAccountBefore,'Performance navigation preserves synthetic financial records byte-for-byte');
   for(const [mode,expected] of [['forward-unavailable','Benchmark report unavailable'],['forward-waiting','Awaiting the first benchmark report'],['forward-holiday','First tracking close expected 2026-12-28']]){
    await control(mode);await click('Refresh performance');await waitForward(expected);
    await wait('document.querySelector("[aria-label=\\"R6 investment performance\\"]")?.innerText.includes("Owner-recorded account history through")','Saved history stays available independently of forward report state');
    const text=await js(forwardRoot+'.innerText');
    assert(!text.includes('Tracking from 2026-12-28 through 2026-12-24')&&!text.includes('1 of 3 signals measured'),'No inverted date range or stale benchmark on refresh');
   }
   await control('performance-reporting-unavailable');await click('Refresh performance');
   await wait('document.querySelector("[aria-label=\\"R6 investment performance\\"]")?.innerText.includes("Performance data unavailable")','isolated reporting failure');
   assert.equal(JSON.stringify(api.fixture.account),savedAccountBefore,'A reporting failure cannot modify account records');
   assert.deepEqual(forwardGets().map(r=>r.status),[200,200,503,404,200],'Independent forward report outage, waiting state, and pre-session view exercised; the separately failed owner-history read does not trigger or replay the benchmark GET');
   assert(forwardGets().every(r=>r.method==='GET'&&r.authorized),'Every forward benchmark request is an authenticated GET');
   assert(!requests.slice(requestStart).some(r=>r.path==='/api/c1-account'||r.path==='/api/portfolio-sync'&&r.method!=='GET'),'Benchmark states never refresh or mutate the saved account');
   trace.cases.push({case:'r6-forward-benchmarks',forwardGets:forwardGets().length,isolatedOutages:true,holiday:true,mobileCoverage:true,retrospectiveSeparated:true});
   await click('Opportunities');
   await wait('document.querySelector("[aria-label=\\"C1 account opportunities\\"]")','trading screen remains usable after reporting failure');
   assert.equal(JSON.stringify(api.fixture.account),savedAccountBefore);
   assert(!requests.slice(requestStart).some(row=>['record-intraday','record-session','update-brokerage-cash'].includes(row.operation)));
   assert.deepEqual(trace.browserErrors,[],'Performance renders and recovers without browser exceptions');
   trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;
   trace.cases.push({case:'on-demand-read-only-performance',reportGets:reportRequests.length,reportingFailureIsolated:true,accountRecordByteIdentical:true,noFinancialWrites:true,tradingScreenRecovered:true});
   return;
  }
  if(saleRecorder){
   await click('Account settings');
   await wait('document.querySelector(".savedTrades")?.innerText.includes("Sold 13 T20")','first durable sale loaded');
   assert(!/\bC1\b/.test(await js('document.querySelector(".c1TradeRecorder form").innerText')),'The active R6 recorder uses its current policy');
   const cursor=requests.length;
   await control(null,{advanceMs:3000});
   async function saveSale(symbol,shares,price){
    await wait('!document.querySelector(".c1TradeRecorder select").disabled','recorder available');
    await input('Completed trade','planned:sell:'+symbol);
    await input('Shares filled',String(shares));
    await input('Execution price',String(price));
    await input('Fee','0.18');
    await input('Execution time',api.fixture.now.toISOString().slice(0,19));
    await js('document.querySelector(".c1TradeRecorder form input[type=checkbox]").click()');
    await click('Save completed trade');
    await wait('[...document.querySelectorAll(".c1TradeRecorder [role=status]")].some(row=>row.textContent.includes("Trade saved: Sold '+shares+' '+symbol+'"))','saved receipt for '+symbol,45000);
   }
   await saveSale('T35',24,196.41);
   await saveSale('T85',5,1709.68);
   assert.equal(requests.slice(cursor).filter(r=>r.operation==='record-intraday').length,2,'A lost reply never repeats a financial POST');
   assert(requests.slice(cursor).some(r=>r.method==='GET'&&r.path==='/api/c1-account'),'Lost reply recovered from the durable account');
   const secondPost=requests.findIndex((r,i)=>i>=cursor&&r.operation==='record-intraday'),lastPost=requests.findLastIndex(r=>r.operation==='record-intraday');
   assert.equal(requests.slice(secondPost+1,lastPost).filter(r=>r.operation==='prepare-execution').length,0,'No opening review interrupts the next sale after a recovered receipt');
   await wait('document.querySelector("[data-r6-sale-review]")?.dataset.state==="waiting"','remaining T20 sale keeps purchases on hold');
   assert(!requests.slice(cursor).some(r=>r.operation==='prepare-execution'),'No automatic opening review while T20 is outstanding');
   assert.deepEqual(JSON.parse(JSON.stringify(api.fixture.account.intradayActivity.tickets.map(t=>[t.symbol,t.shares]))),[['T20',13],['T35',24],['T85',5]]);
   const beforeReview=state.openingReviews.length,opening=api.fixture.opening.bind(api.fixture);
   api.fixture.opening=()=>{
    const frame=opening();
    for(const symbol of ['T35','T85']){
     const native=frame.nativeQuotes.find(q=>q.symbol===symbol);
     native.open+=.15;native.high=Math.max(native.high,native.open);
     frame.prices.find(q=>q.symbol===symbol).open=native.open;
    }
    return frame;
   };
   await click('Reload');
   for(let i=0;i<400&&state.openingReviews.length===beforeReview;i++)await pause(50);
   assert(state.openingReviews.length>beforeReview,'Reload performed a new post-sale opening review');
   assert.equal(state.openingReviews.at(-1).manualStatus,'ready');
   assert.equal(state.openingReviews.at(-1).providerVerified,true);
   await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','post-sale review rendered');
   assert(!await js('document.body.innerText.includes("Opening checks unavailable")'));
   assert.equal(requests.slice(cursor).filter(r=>r.operation==='record-intraday').length,2);
   console.log('PASS: Home Reload completed the verified opening review after corrections to both sold names.');
   const pending=state.openingReviews.at(-1).orders.filter(o=>o.side==='sell'&&!o.condition);
   assert(pending.length&&pending.every(o=>o.symbol==='T20'));
   assert.equal(pending.reduce((n,o)=>n+o.shares,0),45,'Only the unfilled part of the 58-share sale remains');
   const finalCursor=requests.length,priorReviews=state.openingReviews.length;
   await control(null,{advanceMs:3000});
   await saveSale('T20',45,120.11);
   await wait('document.querySelector("[data-r6-sale-review]")?.dataset.state==="complete"','final confirmed sale triggers a current opening review without Reload',45000);
   const afterSale=requests.slice(finalCursor),review=state.openingReviews.at(-1);
   assert.equal(afterSale.filter(r=>r.operation==='record-intraday').length,1,'Only the final sale was submitted');
   assert.equal(afterSale.filter(r=>r.operation==='prepare-execution').length,1,'One automatic opening review');
   assert.equal(state.openingReviews.length,priorReviews+1);
   const sync=afterSale.findIndex(r=>r.path==='/api/portfolio-sync'&&r.method==='PUT'&&r.finished);
   assert(sync>=0&&sync<afterSale.findIndex(r=>r.operation==='prepare-execution'),'Portfolio sync precedes the automatic review');
   assert.equal(review.manualStatus,'ready');
   assert.equal(review.providerVerified,true);
   assert(!review.orders.some(o=>o.side==='sell'&&!o.condition));
   const approved=review.orders.filter(o=>o.side==='buy'&&!o.condition);
   assert(approved.length&&approved.every(o=>o.symbol==='T496'),'Only the eligible retained target can be increased');
   assert.equal(approved.reduce((n,o)=>n+o.shares,0),19,'The real handler offered the remaining allocation across three sleeves');
   assert(await js('document.querySelector(".savedTrades")?.innerText.includes("Sold 45 T20")'),'The sale stays visible in Account settings');
   assert(await js('document.querySelector(".c1TradeRecorder form")?.innerText.includes("Trade saved: Sold 45 T20")'),'The automatic review preserves the receipt');
   assert.deepEqual(JSON.parse(JSON.stringify(api.fixture.account.intradayActivity.tickets.map(t=>[t.symbol,t.shares]))),[['T20',13],['T35',24],['T85',5],['T20',45]]);
   await click('Opportunities');
   await wait('[...document.querySelectorAll(".buyGrid article")].some(card=>card.querySelector("h3")?.textContent==="T496"&&card.querySelector(".plan")?.innerText.includes("Add 19 shares"))','Opportunities displays the 19-share T496 Add without Reload');
   assert.equal(state.openingReviews.length,priorReviews+1,'Opening Opportunities displays the automatic review without requesting another one');
   trace.cases.push({case:'final-weekly-sale-auto-review',recordingPosts:1,automaticReviews:1,proposedAddShares:19});
   assert.deepEqual(trace.browserErrors,[]);
   trace.status='PASS';trace.cases.push({case:'two-saved-weekly-sales-with-lost-first-receipt',recordingPosts:2});
   console.log('PASS: actual Home recorder saved two sales, recovered a lost reply, and displayed both receipts without reposting.');
   return;
  }
  if(workload){
   trace.activeCase='production-sized-refresh';
   assert(openingWire.some(row=>row.sent<row.original*.85),'Actual browser negotiated a smaller opening response and accepted it');
   trace.openingResponseBytes=openingWire;
   trace.accountFunction=await accountFunction.snapshot();
   assert.equal(trace.accountFunction.initializations,1,'One account function owns the full journey');
   assert.equal(new Set(accountFunction.proofs.map(p=>p.threadId)).size,1,'Every actual account request uses the same worker/store');
   assert.equal(trace.accountFunction.requestCount,2,'Actual initial GET and opening POST both ran');
   assert.equal(trace.accountFunction.F.length,1,'Completed F persisted in the shared account store');
   assert.equal(trace.accountFunction.D.length,1,'Opening D persisted in that same store');
   assert.equal(requests.filter(r=>r.path==='/api').length,0,'Held prices must not start full symbol event/fundamental analysis');
   assert(requests.filter(r=>r.path==='/api/c1-stop-quote').length>=6,'All six held/Core prices use genuine verified quote handler');
   trace.holdingQuoteDisclosure=await js('document.querySelector("[aria-label=\\"Market data freshness\\"]")?.textContent');
   assert(!await js('document.body.innerText.includes("provider verification failed")'),'Slow unrelated event proof cannot break thin holding quotes');
   assert(actualScreen.wire.length&&actualScreen.wire.every(row=>row.bytes<4500000),'Actual compact full-source screen wire fits existing platform body limit');
   assert(actualScreen.wire.some(row=>row.returned>=634),'Actual screen producer handled at least634distinct dynamic peers plus its configured source');
   assert(actualScreen.calls.filter(row=>row.endpoint==='mergers-acquisitions-latest').length===14,'One original strict4641-row global proof supplies all fresh event batches');
   const beforeTab=requests.length;
   await click('My Portfolio');await wait('document.querySelector(".analysisTimestamp")','Portfolio prepared during initial load');
   await wait('document.body.innerText.includes("Opportunities and My Portfolio loaded together")','Device measured the joined page load');
   await click('Opportunities');await wait(`document.querySelector('[aria-label="R6 account opportunities"]')`,'Opportunities still available');
   assert(!requests.slice(beforeTab).some(r=>['/api/c1-account','/api/top5','/api/performance','/api/entry-timing'].includes(r.path)),'Switching R6 tabs starts zero account, screen or portfolio analysis requests');
   await shot('production-sized-normal-refresh');
   const getCursor=requests.length;await control('account-failure');await click('Reload');await requestSeen(getCursor,r=>r.path==='/api/c1-account','Explicit account failure reached actual HTTP boundary');
   await wait('document.querySelector("header button")?.textContent==="Reload"','Failed account read settles independent monitoring',90000);
   assert(requests.slice(getCursor).some(r=>r.path==='/api/top5'&&r.finished),'Account failure cannot prevent the full monitoring request');
   assert.equal(await js('/Buy \\d+ shares|Add \\d+ shares/.test(document.querySelector("[aria-label=\\"R6 account opportunities\\"]")?.innerText||"")'),false,'Failed/mismatched account cannot borrow prior checked capital instructions');
   trace.cases.push({failure:'production-sized-52-record-full-source-refresh',actualHome:true,actualAccountHandler:true,actualScreenProvider:true,heldSymbols:6,fullSymbolAnalysisRequests:0,mergerProofRequests:14,wire:actualScreen.wire.map(({scan,...row})=>({...row,scan:scan?{total:scan.total,scanned:scan.completed??scan.scanned,pending:scan.pending,complete:scan.complete,evidenceComplete:scan.evidenceComplete}:null})),accountFailurePreservesMonitoring:true,noStaleCheckedBuys:true});
   trace.status='PASS';fs.writeFileSync(path.join(out,'normal-journey.json'),JSON.stringify(trace,null,2)+'\n');console.log('PASS: actual production-sized Home/App workload, strict global proof reuse, thin quotes and safe account-failure monitoring.');return;
  }
  if(r6){
   const buyText='/Buy \\d+ shares/.test(document.body.innerText)';
   await wait('document.body.innerText.includes("Watch")&&document.body.innerText.includes("Weekly formation or native source collection is pending")','pending source retains monitoring');
   assert(await js('document.querySelector("[aria-label=\\"Weekly strategy status\\"]")?.textContent.includes("R6 weekly momentum")&&document.querySelector("[aria-label=\\"Weekly strategy status\\"]")?.textContent.includes("Weekly review pending")'),'R6 label uses the returned pending policy, not a claim of active source authority');
   assert.equal(await js(buyText),false,'Pending monthly/native evidence grants no fresh discretionary orders');assert(await js('[...document.querySelectorAll("tr")].filter(r=>r.innerText.includes("WATCH WAIT")).length>0'),'Pending source retains actual nonempty Watch rows with the wait reason');
   assert.equal(api.fixture.account.weeklyState.FSeals.length,0,'Acquisition pending is not a fabricated completed-F UNKNOWN seal');
   await click('My Portfolio');await wait('document.body.innerText.includes("T496")','pending source preserves actual protective holding');
   await click('Opportunities');await control(null,{weeklySourcePending:false});await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','normal app refresh settled');await click('Reload');await wait(buyText,'actual completed F/native capsule produces checked R6 instructions',20000);
   assert.equal(api.fixture.account.weeklyState.FSeals.length,1);assert.equal(api.fixture.account.weeklyState.DSeals.length,1);
   if(firstSourceMode){assert(api.fixture.account.firstR6SourceAdmission);assert(await js('[...document.querySelectorAll(".buyGrid article")].some(e=>e.querySelector("h3")?.textContent==="T450"&&/Buy \\d+ shares/.test(e.innerText))'),'Separately approved source drives the actual new T450 checked browser card');assert(await js('[...document.querySelectorAll(".buyGrid article")].find(e=>e.querySelector("h3")?.textContent==="T450")?.innerText.includes("100.0/100")'),'First-source card uses its actual new selection-vintage MOM');}
   assert(await js('document.querySelector("[aria-label=\\"Weekly strategy status\\"]")?.textContent.includes("Weekly review available")'),'The same actual journey displays the genuine completed weekly status');
   assert(await js('document.querySelectorAll(".buyGrid article").length>=3&&[...document.querySelectorAll(".buyGrid article")].every(e=>!e.innerText.includes("Unavailable")&&!e.innerText.includes("Sector unavailable"))'),'Checked weekly cards preserve known source sector/MOM/closing price');const checked=state.openingReviews.at(-1).orders.filter(o=>o.side==='buy');assert(checked.some(o=>o.symbol==='T496'),'Completed-F rank4 holding has a genuine fresh Add');
   const quoteFailureCursor=requests.length;await control('screen-provider-malformed');await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','settled before unverified quote');await click('Reload');await requestSeen(quoteFailureCursor,r=>r.path==='/api/top5'&&r.finished,'active R6 malformed quote received');await pause(150);await wait('document.querySelector("header button")?.textContent==="Reload"','unverified active quote refresh settled');assert.equal(await js(buyText),false,'Unverified quote refresh cannot preserve weekly Buy/Add');assert(await js('document.body.innerText.includes("Watch")'),'Monitoring remains visible');await control(null);await click('Reload');await wait(buyText,'fresh quote restores only server checked weekly orders',20000);
   await wait('[...document.querySelectorAll(".buyGrid article")].some(e=>e.querySelector("h3")?.textContent==="T496"&&/Add \\d+ shares/.test(e.innerText))','actual retained held Add visible in Opportunities');
   const stored=JSON.parse(JSON.stringify(api.fixture.account)),beforeShares=10;
   await click('My Portfolio');await wait('document.body.innerText.includes("T496")','activated holding display');await wait('/Add \\d+ shares/.test(document.body.innerText)','actual held Add quantity visible in Portfolio');
   await wait(`(()=>{const panel=document.querySelector('[aria-label="R6 action summary"]');return panel&&/Add \\d+ shares/i.test(panel.innerText)&&!/\\bC1\\b/.test(panel.innerText);})()`,'settled R6 portfolio action and checked quantity');
   await click('Account settings');await wait('document.querySelector(".c1TradeRecorder")&&!document.querySelector(".c1TradeRecorder").closest("[hidden]")','actual R6 recorder');
   const option=await js('[...document.querySelector("[aria-label=\\"Completed trade\\"]").options].find(o=>o.value.includes("T496")&&/buy|add/i.test(o.textContent))?.value');assert(option,'Server checked held Add is recordable despite old six-close unavailability');
   await input('Completed trade',option);await input('Shares filled','1');await input('Execution price',String(checked.find(o=>o.symbol==='T496').estimatedPrice));await input('Fee','0.01');await control(null,{advanceMs:2000});await input('Execution time',new Date(Math.max(...api.fixture.account.issuedC1Entries.map(e=>Date.parse(e.issuedAt)))+100).toISOString().replace('Z',''));
   await js('document.querySelector(".c1TradeRecorder form input[type=checkbox]").click()');await click('Save completed trade');
   await wait('document.querySelector(".c1TradeRecorder")?.innerText.includes("Saved")||document.body.innerText.includes("Trade saved")','actual saved weekly Add',20000);
   assert.equal(api.fixture.account.intradayActivity.fills.reduce((n,f)=>n+f.shares,0),1);assert.equal(JSON.stringify(api.fixture.account.adoption),JSON.stringify(stored.adoption));
   await click('Back to My Portfolio');await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','normal app refresh settled');await click('Reload');await wait(buyText,'saved fill reload uses frozen D and current remaining authority',20000);
   assert.equal(api.fixture.account.weeklyState.DSeals[0].fingerprint,stored.weeklyState.DSeals[0].fingerprint);
   await click('My Portfolio');await js(`[...document.querySelectorAll('.chips span')].find(chip=>chip.querySelector('b')?.textContent==='CORC').querySelector('button').click()`);
   for(let n=0;n<160&&api.fixture.portfolio.some(p=>p.symbol==='CORC');n++)await pause(50);assert(!api.fixture.portfolio.some(p=>p.symbol==='CORC'));
   await click('Opportunities');const reviews=state.openingReviews.length;await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','normal app refresh settled');await click('Reload');for(let n=0;n<200&&state.openingReviews.length<=reviews;n++)await pause(50);
   await wait('document.querySelector("header button")?.textContent==="Reload"','Core freshness review settled');
   assert.equal(state.openingReviews.at(-1).cashStatus,'Core-activity-review');assert.equal(state.openingReviews.at(-1).orders.filter(o=>o.side==='buy').length,0);assert.equal(await js(buyText),false);
   await click('My Portfolio');await control(null,{advanceMs:1000});await js('document.querySelector(".brokerageCashSummary button").click()');await input('Actual brokerage cash',String(api.fixture.account.brokerageCash.balance));await wait('[...document.querySelectorAll("button")].some(b=>b.textContent==="Update Brokerage Cash"&&!b.disabled)','existing broker-cash form ready');await click('Update Brokerage Cash');
   await wait('document.querySelector(".brokerageCash")?.innerText.includes("Brokerage cash saved")','new real broker observation saved');await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"&&!document.querySelector("header button").disabled','normal app refresh settled');await click('Reload');await wait(buyText,'R6 checked Buy returns only after newer brokerage observation',20000);
   assert.equal(requests.filter(r=>r.operation==='record-intraday').length,1);assert.equal(requests.filter(r=>r.operation==='update-brokerage-cash').length,1);assert.deepEqual(trace.browserErrors,[]);
   trace.cases.push({case:'activated-rank-six-existing-account',pendingWatch:true,noFabricatedF:true,oldSixCloseNotReapplied:true,retainedRank4FreshAdd:true,actualManualFillReload:true,frozenD:true,coreEditBlocksBuyUntilNewBrokerCash:true});
   await control('isolated-member-history');await click('Reload');
   const partialCard='document.querySelector("section[aria-label^=Available]")';
   await wait(partialCard+'?.innerText.includes("Market rankings")','independent rankings after a holding price failure',45000);
   assert((await js(partialCard+'.innerText')).includes('LH'));
   const freshness=await js('document.querySelector(".refreshEvidence").innerText');
   assert(freshness.includes('Analysis source session: '+api.fixture.book.model.sessions.at(-1).date));
   assert(freshness.includes('Account valuation is pending.'));
   await click('My Portfolio');
   await wait(partialCard+'?.innerText.includes("Saved holdings and closing prices")','independently checked portfolio prices',45000);
   assert((await js(partialCard+'.innerText')).includes('closing price $105.00'));
   const partialText=await js('document.body.innerText');
   assert(partialText.includes('Last Schwab cash balance you entered $1,234.56'));
   assert(partialText.includes('Recorded stop on')&&partialText.includes('$90.00'),await js(partialCard+'.innerText'));
   assert(!partialText.includes('Not entered')&&!partialText.includes('STOP STATUS UNVERIFIED'));
   assert(!await js('!!document.querySelector("section[aria-label^=Available] input[type=file]")'));
   await control('account-deadline-market');await click('Opportunities');await click('Reload');
   await wait(partialCard+'?.innerText.includes("500 stocks")&&document.querySelector("header button")?.textContent==="Reload"','market rankings survive a platform timeout',45000);
   assert((await js(partialCard+'.innerText')).includes('T496, T20'));
   assert(!(await js(partialCard+'.innerText')).includes('Price history was unavailable for'));
   assert(!await js(buyText));
   const afterTimeout=requests.length;await click('My Portfolio');
   await wait(partialCard+'?.innerText.includes("saved shares")','saved holdings survive a platform timeout');
   assert(!requests.slice(afterTimeout).some(r=>r.path==='/api/c1-account'));
   assert(!await js('document.body.innerText.includes("Last Schwab cash balance you entered $1,234.56")'),'Private facts from the previous generation must not leak into a new public market response');
   await control('joined-opening-deadline');await click('Opportunities');
   const fallbackCursor=requests.length;await click('Reload');
   await wait('document.body.innerText.includes("Showing the saved portfolio at the completed close.")&&document.querySelector("header button")?.textContent==="Reload"','saved close replaces failed live opening',45000);
   const recovery=requests.slice(fallbackCursor).filter(row=>row.path==='/api/c1-account');
   assert.deepEqual(recovery.map(row=>[row.method,row.joined,row.status]),[['GET',true,504],['GET',false,200]]);
   assert(!await js(buyText),'A completed-close read alone grants no live opening quantity');
   await click('My Portfolio');await wait('document.body.innerText.includes("T496")&&!!document.querySelector(".brokerageCashSummary")','expected holding and saved cash are rendered after the completed-close read');
   await control(null);await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','partial review settled');await click('Reload');
   await wait('document.querySelector('+JSON.stringify(opportunitiesSelector)+')&&!'+partialCard,'complete account replaces partial market view',45000);
   trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;await shot('rank-six-active');console.log('PASS: actual activated R6 Home/App pending Watch → checked held Add → actual saved fill/reload → Core cash freshness.');return;
  }
  if(coreCash&&delayedRecord){
   const original=JSON.parse(JSON.stringify(coreCash.state.account));
   const originalPortfolio=JSON.parse(JSON.stringify(coreCash.state.portfolioRecord));
   const analysis=await api.request('GET',null,true),before=analysis.body.decision;
   assert.equal(analysis.status,200);
   const swing=portfolio=>portfolio.find(row=>row.symbol==='LLL');
   const hasCore=portfolio=>portfolio.some(row=>row.symbol==='CORC');
   const receiptHeld=delayedRecord==='receipt';
   assert(receiptHeld||delayedRecord==='projection');
   const accountRefreshes=()=>requests.filter(row=>row.operation==='refresh-account-inputs').length;
   await click('My Portfolio');await click('Account settings');
   await wait('document.querySelector(".c1TradeRecorder")&&!document.querySelector(".c1TradeRecorder").closest("[hidden]")','native trade recorder');
   await input('Completed trade','owner-exit:LLL');await input('Shares filled','1');
   await input('Execution price','101');await input('Fee','0');await input('Execution time','2026-11-24T16:59:00');
   await js('document.querySelector(".c1TradeRecorder form input[type=checkbox]").click()');
   await control(receiptHeld?'record-receipt-hold':'record-projection-hold');
   await click('Save trade and update C1');
   for(let attempt=0;attempt<160&&state.held.length!==1;attempt++)await pause(50);
   assert.equal(state.held.length,1,'Wait for the chosen real conditional-save acknowledgement');
   const refreshesBeforeEdit=accountRefreshes();
   assert(state.recordReceipt,'The real account API saved the confirmed Swing trade');
   const [ticket]=coreCash.state.account.intradayActivity.tickets;
   assert.equal(coreCash.state.account.intradayActivity.tickets.length,1);
   assert.equal(ticket.shares,1);assert.equal(ticket.price,101);assert.equal(ticket.fee,0);
   assert.equal(ticket.executedAt,'2026-11-24T16:59:00.000Z');
   assert.equal((state.recordReceipt.savedTradeTicket||state.recordReceipt.intradaySession.tickets.find(row=>row.id===ticket.id)).id,ticket.id);
   assert.equal(state.recordPortfolioWrites?.length||0,receiptHeld?0:1);
   if(!receiptHeld)assert.equal(swing(coreCash.state.portfolioRecord.portfolio).shares,99);
   await click('Back to My Portfolio');
   await js(`[...document.querySelectorAll('.chips span')].find(chip=>chip.querySelector('b')?.textContent==='CORC').querySelector('button').click()`);
   await wait('!JSON.parse(localStorage.getItem("stock_screener_portfolio_v1")).some(row=>row.symbol==="CORC")','newer removal entered in actual Portfolio');
   if(receiptHeld){
    for(let attempt=0;attempt<160&&state.recordPortfolioWrites?.length!==1;attempt++)await pause(50);
    assert.equal(state.recordPortfolioWrites?.length,1);
    assert.equal(hasCore(coreCash.state.portfolioRecord.portfolio),false,'The newer Core removal is conditionally saved before receipt delivery');
    assert.equal(swing(coreCash.state.portfolioRecord.portfolio).shares,100);
   }
   await control(null,{release:true});
   for(let attempt=0;attempt<160&&state.recordPortfolioWrites?.length!==2;attempt++)await pause(50);
   const writes=state.recordPortfolioWrites;
   assert.deepEqual(writes.map(write=>[write.status,hasCore(write.record.portfolio)]),receiptHeld?[[200,false],[200,false]]:[[200,true],[200,false]]);
   assert.equal(writes[0].expected,originalPortfolio.etag);
   assert.equal(writes[1].expected,writes[0].etag,'The last save uses the ETag for the rows it actually updates');
   assert.equal(swing(coreCash.state.portfolioRecord.portfolio).shares,99);
   assert.equal(swing(coreCash.state.portfolioRecord.portfolio).avgCost,swing(originalPortfolio.portfolio).avgCost);
   assert.equal(Date.parse(swing(coreCash.state.portfolioRecord.portfolio).openedAt),Date.parse(swing(originalPortfolio.portfolio).openedAt));
   const coreEdit=writes[receiptHeld?0:1].record.coreCashChangeTimes;
   assert(coreEdit.includes(api.fixture.now.toISOString()));
   assert.deepEqual(coreCash.state.portfolioRecord.coreCashChangeTimes,coreEdit,'The saved Core edit remains in the server freshness history');
   const after=state.recordReceipt.decision;
   assert.equal(swing(after.positions).shares,99);
   assert.equal(swing(after.positions).openedAt,swing(before.positions).openedAt);
   assert.equal(swing(after.positions).avgCost,swing(before.positions).avgCost);
   const activity=coreCash.state.account.intradayActivity;
   const fillsBySleeve=new Map();
   for(const fill of activity.fills){
    const order=activity.plan.orders.find(row=>row.id===fill.orderId);
    assert(order?.sleeve,'The confirmed fill has a saved allocation owner');
    fillsBySleeve.set(order.sleeve,(fillsBySleeve.get(order.sleeve)||0)+fill.shares);
   }
   const expectedStops=Array.from(swing(before.positions).stops,stop=>({...stop,shares:stop.shares-(fillsBySleeve.get(stop.sleeve)||0)}));
   assert.deepEqual(Array.from(swing(after.positions).stops,stop=>({...stop})),expectedStops,'Stop prices and allocation owners are retained, with only filled quantities reduced');
   const proceeds=activity.fills.reduce((total,fill)=>total+fill.shares*fill.price-fill.fee,0);
   assert.equal(proceeds,101);
   assert(Math.abs(after.recordedLedgerCash-before.recordedLedgerCash-proceeds)<1e-7,'Recorded ledger reflects exactly one confirmed sale');
   assert(Date.parse(before.brokerageCashObservedAt)>Date.parse(ticket.executedAt));
   assert.equal(after.actualCash,before.actualCash,'A later brokerage observation already includes the confirmed sale');
   assert.equal(after.brokerageCash,before.brokerageCash);
   assert.equal(swing(coreCash.state.portfolioRecord.portfolio).role,'Swing');
   for(const field of ['adoption','records','sourceHashes','cashAccountingCorrections','brokerageCash'])assert.deepEqual(coreCash.state.account[field],original[field],field+' remains intact');
   assert.deepEqual(coreCash.state.account.intradayActivity.tickets,[ticket]);
   assert.equal(requests.filter(row=>row.operation==='record-intraday').length,1,'Recording is never retried to publish the portfolio');
   assert.equal(requests.filter(row=>row.path==='/api/portfolio-sync'&&row.method==='PUT').length,2);
   assert.equal(coreCash.state.providerCalls,0);
   await wait('document.querySelector("header button")?.textContent==="Reload"','analysis settles without reviving the removed holding');
   assert.equal(await js('JSON.parse(localStorage.getItem("stock_screener_portfolio_v1")).some(row=>row.symbol==="CORC")'),false);
   await click('Account settings');await wait('document.querySelector(".syncStatus")?.textContent==="Synced"','actual final sync acknowledgement');
   if(!receiptHeld)assert.equal(accountRefreshes(),refreshesBeforeEdit,'The delayed projection acknowledgement must not analyze the portfolio that preceded the queued Core edit');
   assert.deepEqual(trace.browserErrors,[]);
   trace.cases.push({case:'confirmed-swing-sale-and-concurrent-core-removal',heldAcknowledgement:delayedRecord,confirmedSwingFills:1,
    coreRemoved:true,leftCoreFreshnessEvidence:true,strongEtagChain:true,originalRecordsPreserved:true,brokerageObservationUnchanged:true,visibleStatus:'Synced'});
   trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;
   console.log('PASS: actual Home/App and strict portfolio store retain one confirmed Swing sale and the newer Core removal ('+delayedRecord+').');return;
  }
  if(coreCash){
   const buyText='/Buy \\d+ shares/.test(document.body.innerText)';
   const quantities=review=>review.orders.filter(order=>order.side==='buy'&&!order.condition).map(({symbol,sleeve,shares,estimatedPrice})=>({symbol,sleeve,shares,estimatedPrice}));
   const initial=quantities(state.openingReviews.at(-1));assert(initial.length>0);
   await click('My Portfolio');await wait(`${buyText} && document.querySelector("header button")?.textContent==="Reload"`,'checked Buy on My Portfolio');
   const original=JSON.parse(JSON.stringify(coreCash.state.account));
   await control('core-save-hold',{advanceMs:60000});
   await js(`[...document.querySelectorAll('.chips span')].find(chip=>chip.querySelector('b')?.textContent==='CORC').querySelector('button').click()`);
   assert(coreCash.state.portfolioRecord.portfolio.some(row=>row.symbol==='CORC'),'The server save is still held');
   await wait(`!(${buyText})`,'previous checked quantity disappears before the Core write finishes');
   await click('Opportunities');await wait(`!(${buyText})`,'no stale Buy on Opportunities while the Core write is pending');
   await control(null,{release:true});
   await wait('document.querySelector("main")&&!JSON.parse(localStorage.getItem("stock_screener_portfolio_v1")).some(row=>row.symbol==="CORC")','Core holding removed from entered portfolio');
   for(let attempt=0;attempt<80&&!requests.some(r=>r.path==='/api/portfolio-sync'&&r.method==='PUT'&&r.finished);attempt++)await pause(50);
   assert(!coreCash.state.portfolioRecord.portfolio.some(row=>row.symbol==='CORC'),'Actual conditional PUT removed the account Core holding');
   assert.equal(coreCash.state.portfolioRecord.coreCashChangeTimes?.at(-1),api.fixture.now.toISOString());
   const afterSave=state.openingReviews.length;await click('Reload');
   for(let attempt=0;attempt<120&&state.openingReviews.length<=afterSave;attempt++)await pause(50);
   await wait('document.querySelector("header button")?.textContent==="Reload"','account verification after Core deletion');
   assert(state.openingReviews.length>afterSave);const stale=state.openingReviews.at(-1);
   assert.equal(stale.cashStatus,'Core-activity-review');assert.equal(stale.executableCash,0);assert.equal(quantities(stale).length,0);
   assert.equal(await js(buyText),false);assert(JSON.stringify(coreCash.state.account)===JSON.stringify(original),'Holdings save and stale verification leave the account unchanged');
   await click('My Portfolio');await wait('document.querySelector(".brokerageCash")?.innerText.includes("Update brokerage cash after the Core holding change")','My Portfolio explains why cash requires an update');
   await control(null,{advanceMs:1000});await js('document.querySelector(".brokerageCashSummary button").click()');
   await input('Actual brokerage cash',String(original.brokerageCash.balance));await click('Update Brokerage Cash');
   await wait('document.querySelector(".brokerageCash")?.innerText.includes("Brokerage cash saved")','existing brokerage form confirms the newer balance');
   assert(Date.parse(coreCash.state.account.brokerageCash.observedAt)>Date.parse(coreCash.state.portfolioRecord.coreCashChangeTimes.at(-1)));
   await click('Opportunities');await click('Reload');await wait(buyText,'checked Buy returns only after newer brokerage evidence and verification');
   assert.deepEqual(quantities(state.openingReviews.at(-1)),initial);
   for(const field of ['adoption','records','sourceHashes','cashAccountingCorrections','intradayActivity'])assert.deepEqual(coreCash.state.account[field],original[field],field+' remains intact');
   assert.equal(requests.filter(row=>row.path==='/api/portfolio-sync'&&row.method==='PUT').length,1);assert.equal(requests.filter(row=>row.operation==='update-brokerage-cash').length,1);
   assert.deepEqual(trace.browserErrors,[]);
   trace.cases.push({case:'core-removal-cash-freshness',heldSavePaused:true,savedPortfolioVerified:true,oldCashBlocked:true,newObservedCashRestored:true,checkedQuantitiesUnchanged:true,financialHistoryUnchanged:true});
   trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;
   console.log('PASS: actual Home/App Core removal, strong portfolio save, blocked stale Buy, and unchanged quantities after the existing brokerage cash update. No live requests.');return;
  }
  if(qualified){
   const baseline=JSON.stringify(api.fixture.account);accountRecordUnchanged=()=>JSON.stringify(api.fixture.account)===baseline;
   if(accountPolicy){
    const reviewed=state.openingReviews.find(row=>row.receipt?.priceBasisReview?.contract==='c1-verified-opening-price-review-v4');
    assert(reviewed,'The actual owner opening path must produce the explicit verified background-policy proof');
    assert.equal(reviewed.providerVerified,true);assert.equal(reviewed.manualStatus,'ready');
    assert(api.fixture.loader.load('lib/c1OpeningPriceReview.js').verifiedC1OpeningPriceBasis(reviewed.receipt),'The real receipt validator accepts the complete v4 proof');
    const economic=orders=>orders.filter(order=>order.side==='buy'&&!order.condition).map(({symbol,sleeve,shares,estimatedPrice,targetShares})=>({symbol,sleeve,shares,estimatedPrice,targetShares}));
    assert.deepEqual(economic(reviewed.orders),economic(revisionControl.manualRecommendations.orders),'The backup-only revision leaves all actual checked purchase quantities unchanged');
    trace.cases.push({case:'verified-background-policy-price-revision',proof:'c1-verified-opening-price-review-v4',checkedSymbols:[...new Set(reviewed.orders.filter(order=>order.side==='buy').map(order=>order.symbol))],checkedQuantitiesUnchanged:true,accountRecordIdentical:true});
   }
   let publishedActionVersion=null;
   for(const width of [1440,390]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<500});
    const text=await js('document.querySelector(\'[aria-label="C1 account opportunities"]\').innerText');
    assert(text.includes('Signals based on '+(accountPolicy?'2026-11-10':'2026-11-09')+' close'),'New completed-session selection is published');
    const purchaseCards=await js(`[...document.querySelectorAll('[aria-label="C1 account opportunities"] article')].map(e=>e.innerText)`);
    for(const symbol of accountPolicy?['X12','X13','X14']:sourceGate?['BBB','DDD','EEE']:['JJJ','KKK','LLL'])assert(purchaseCards.some(t=>t.includes(symbol)&&/Buy \d+ shares/.test(t)),symbol+' has a checked purchase in the actual Home/App at width '+width+': '+JSON.stringify(purchaseCards));
    if(accountPolicy){
     assert.equal(purchaseCards.filter(t=>/Buy \d+ shares/.test(t)).length,3,'One aggregate instruction perstock, not one perallocation');
     const version=await js('document.querySelector(\'[aria-label="C1 account opportunities"]\').dataset.c1DecisionVersion');
     assert(version,'The shared renderer publishes its authoritative action version at both widths');
     if(publishedActionVersion)assert.equal(version,publishedActionVersion,'Desktop and mobile consume exactly the same authoritative account action version');else publishedActionVersion=version;
     const watch=await js(`[...document.querySelectorAll('[aria-label="Watch opportunities"] tbody tr')].map(row=>({symbol:row.querySelector('td:nth-child(2) b').textContent,rank:Number(row.querySelector('td').textContent)}))`);
     assert.deepEqual(watch.map(row=>row.symbol),Array.from({length:10},(_,index)=>'X'+(index+15)),'Actual Watch displays only the current ten highest-ranked eligible candidates');
     assert.deepEqual(watch.map(row=>row.rank),Array.from({length:10},(_,index)=>index+1),'Watch is numbered consecutively strongest first, independently of gaps in source momentum ranks');
     const watchText=await js(`document.querySelector('[aria-label="Watch opportunities"]').innerText`);
     assert.match(watchText,/Up to 10 stocks to watch.*1 is strongest/);assert(!/universe|source candidates|monitoring candidates/i.test(watchText),'Watch keeps universe and diagnostic counts off the normal display');
     const watchDownloads=await js(`[...document.querySelectorAll('[aria-label="Watch opportunities"] button')].filter(button=>button.textContent==='Download Watch details').map(button=>({type:button.type,disabled:button.disabled,visible:button.offsetParent!==null}))`);
     assert.deepEqual(watchDownloads,[],'The temporary diagnostic download control is absent at each width');
     assert(!watchText.includes('MRNA'),'A known volatility disqualification is excluded from Watch');
    }
    assert(!purchaseCards.some(t=>t.includes('MRNA')&&/Buy \d+ shares/.test(t)),'A weak historical leader is not an authorized purchase');
    if(!accountPolicy)assert((await js('document.body.innerText')).includes('MRNA'),'Legacy blocked historical leader remains visible in Watch');
    if(sourceGate){
     assert(!purchaseCards.some(t=>t.includes('MRNA')),'Source-ineligible leader is in Watch, not Opportunities');
     assert.match(await js('document.body.innerText'),/375\.71%.*100\.00%/,'Actual screen explains the unchanged volatility rejection');
    }
    await shot('qualified-selection-'+width);
   }
   if(accountPolicy){
    await control(null,{eventEvidenceUnavailable:true,expireScreen:true});
    await click('Reload');await wait('document.querySelector("header button")?.textContent==="Reload"','Unavailable event review completed');
    await wait(`document.querySelector('[aria-label="Current candidate evidence"]')`,'Explicit current evidence status');
    assert.match(await js(`document.querySelector('[aria-label="Current candidate evidence"]').innerText`),/incomplete/i);
    assert(!(await js(`document.querySelector('[aria-label="C1 account opportunities"]').innerText`)).match(/Buy \d+ shares/),'All missing current events cannot become a fabricated purchase pass');
    assert.equal(await js(`document.querySelectorAll('[aria-label="Watch opportunities"] tbody tr').length`),10,'Missing execution events retain valid dated monitoring candidates');
    assert.match(await js(`document.querySelector('[aria-label="Watch opportunities"]').innerText`),/WAIT.*current quote, event or opening evidence is incomplete/i);
    trace.cases.push({case:'account-policy-current-events-unavailable',explicitIncomplete:true,authorizedBuys:0,datedWatchRetained:10,accountRecordIdentical:true});
    await control(null,{eventEvidenceUnavailable:false,now:'2026-11-11T14:00:00Z',expireScreen:true});
    await click('Reload');await wait('document.querySelector("header button")?.textContent==="Reload"','Premarket monitoring refresh completed');
    await wait(`document.querySelector('[aria-label="Watch monitoring status"]')?.innerText.includes('market is closed')`,'Closed market WAIT is explicit');
    const closedWatch=await js(`[...document.querySelectorAll('[aria-label="Watch opportunities"] tbody tr')].map(row=>row.querySelector('td:nth-child(2) b').textContent)`);
    assert.equal(closedWatch.length,10,'Closed market cannot erase valid dated monitors: '+await js(`document.querySelector('[aria-label="Watch opportunities"]').innerText`));
    assert(!(await js(`document.querySelector('[aria-label="C1 account opportunities"]').innerText`)).match(/Buy \d+ shares/),'Dated monitors cannot create purchase quantities');
    assert.deepEqual(await js(`[...document.querySelectorAll('[aria-label="Watch opportunities"] tbody tr')].map(row=>Number(row.querySelector('td').textContent))`),Array.from({length:10},(_,index)=>index+1),'Closed-market monitoring remains numbered 1 through 10');
    assert.equal(await js(`[...document.querySelectorAll('[aria-label="Watch opportunities"] button')].filter(button=>button.textContent==='Download Watch details').length`),0,'The temporary download control is absent while the market is closed');
    assert(!/universe|source candidates|monitoring candidates/i.test(await js(`document.querySelector('[aria-label="Watch opportunities"]').innerText`)),'No universe counts on mobile');
    assert.deepEqual(closedWatch,Array.from({length:10},(_,index)=>'X'+(index+12)),'Removing the temporary report control preserves the same source-ranked candidates');
    await shot('watch-monitoring-closed-mobile');
    trace.cases.push({case:'dated-watch-closed-market-clean-display',watchRows:10,marketOpen:false,downloadControl:false,authorizedBuys:0,accountRecordIdentical:true});
   }
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Read and opening checks cannot rewrite account economics');
   assert.equal(api.fixture.writes,0);assert.deepEqual(trace.browserErrors,[]);
   assert(requests.some(r=>r.path==='/api/c1-account'&&r.method==='GET'&&r.finished));
   assert(requests.some(r=>r.operation==='prepare-execution'&&r.finished),'Lower-ranked purchases came through the real account opening handler');
   trace.status='PASS';trace.cases.push({case:accountPolicy?'account-policy-v2':sourceGate?'source-eligibility':'qualified-selection',checkedSymbols:accountPolicy?['X12','X13','X14']:sourceGate?['BBB','DDD','EEE']:['JJJ','KKK','LLL'],watchLeadersRetained:!accountPolicy,...(accountPolicy?{sourceUniverse:50,eligibleWatch:23,displayedWatch:10,watchSymbols:Array.from({length:10},(_,index)=>'X'+(index+15)),watchPositions:Array.from({length:10},(_,index)=>index+1),sourceMomentumRanks:Array.from({length:10},(_,index)=>index+28)}:{}),widths:[1440,390],accountRecordIdentical:true});
   console.log(accountPolicy?'PASS: actual Home/App scans 50 names, preserves checked purchases, displays at most ten dated monitors through event/opening/closed-market waits, with consecutive Watch positions and no temporary download control or universe figures on mobile; no account mutation.':sourceGate?'PASS: actual Home/App excludes high-volatility leader and publishes the eligible sector replacement with checked quantities on desktop/mobile; no account mutation.':'PASS: actual Home/App publishes newly qualified ranks 10–12 with checked quantities on desktop/mobile; no account mutation.');return;
  }
  if(!reliability&&!actualScreen){
   assert(requests.some(r=>r.path==='/api/portfolio-sync'&&r.method==='GET'&&r.finished),'The current synced portfolio loaded');
   assert(!requests.some(r=>r.path==='/api'&&r.symbol==='FORMER'),'A closed holding from device storage is never priced as a current holding');
   assert(!(await js('document.body.innerText')).includes('FORMER'),'The completed screen excludes the former holding');
   trace.cases.push({case:'stale-local-holding',oldHoldingPriced:false,closedHoldingRendered:false});
  }
  let baseline=JSON.stringify(api.fixture.account);const beforeText=await js('document.body.innerText');
  accountRecordUnchanged=()=>JSON.stringify(api.fixture.account)===baseline;
  trace.initial={checkedQuantity:/Buy \d+ shares/.test(beforeText),normalAccountReads:requests.filter(r=>r.path==='/api/c1-account'&&r.method==='GET').length,normalOpeningReviews:requests.filter(r=>r.operation==='prepare-execution').length};
  async function settledReload(){
   const cursor=requests.length;await click('Reload');
   for(let i=0;i<200&&!requests.slice(cursor).some(r=>r.path==='/api/c1-account'&&r.method==='GET');i++)await pause(25);
   assert(requests.slice(cursor).some(r=>r.path==='/api/c1-account'&&r.method==='GET'),'Reload reached the real account handler');
   // Wait for rendering after HTTP settlement; fast clocked fixtures can finish
   // before an intermediate React loading state is committed.
   await pause(150);await wait('document.querySelector("header button")?.textContent==="Reload"','Reload settled');
  }
  const cases=(process.env.C1_NORMAL_BROWSER_CASES||'account-transport,account-body,account-interrupted,account-shape,opening,opening-body,screen,screen-body,screen-shape,screen-row-shape,screen-provider-malformed').split(',').filter(mode=>mode!=='none');
  for(const mode of cases){
   trace.activeCase=mode;
   const count=requests.length,priorQuantities=await js('document.body.innerText.match(/Buy \\d+ shares/g)||[]');
   await control(mode,actualScreen?{resetScreen:true}:{});
   await settledReload();
   const text=await js('document.body.innerText'),during=requests.slice(count);
   assert(text.includes('Signals based on 2026-10-14 close'),'Prior account/source analysis retained');
   // Performance history is explicitly optional display telemetry; it is not
   // one of the current account/quote/event/opening authority checks.
   if(mode==='performance-body')assert.deepEqual(text.match(/Buy \d+ shares/g)||[],priorQuantities,'Optional history failure cannot change fully checked C1 quantities');
   else assert(!/Buy \d+ shares/.test(text),'Failed independent verification suppresses purchase quantities');
   assert(during.some(r=>r.path==='/api/c1-account'&&r.method==='GET'),'The normal read occurred; Chromium may retry a safe GET at transport level');
   assert.equal(during.filter(r=>r.operation==='prepare-execution').length,mode.startsWith('opening')||mode.startsWith('screen')||mode.startsWith('provider')||mode==='quote-malformed'||mode==='performance-body'?1:0,'No automatic opening POST retry');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Failed normal refresh cannot rewrite account holdings/cash/history');
   await control(null,actualScreen?{expireScreen:true}:{});
   await settledReload();await wait('/Buy \\d+ shares/.test(document.body.innerText)','normal independent recovery');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Recovery cannot change account economic history');
   trace.cases.push({failure:mode,retainedAnalysis:true,...(mode==='performance-body'?{optionalTelemetryOnly:true,checkedQuantitiesUnchanged:true}:{quantitiesSuppressed:true}),normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  const advanced=(process.env.C1_NORMAL_BROWSER_ADVANCED||'stop-verification-screen-pending,opening-pending,portfolio-inputs-pending,portfolio-account-failure,overlap-tabs,overlap-cloud,body-timeout,bounded-async,version-result').split(',').filter(mode=>mode!=='none');
  async function requestSeen(cursor,predicate,description){for(let i=0;i<200;i++){if(requests.slice(cursor).some(predicate))return;await pause(25);}throw Error('HTTP fixture timeout: '+description);}
  if(advanced.includes('stop-verification-screen-pending')){
   trace.activeCase='stop-verification-screen-pending';await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Ready before stop-only verification');
   assert(await js('document.querySelector(\'[aria-label="C1 stop verification"]\')?.hidden===true && getComputedStyle(document.querySelector(\'[aria-label="C1 stop verification"]\')).display==="none"'),'Manual stop-verification panel must not be visible');
   await control('screen-hold');const cursor=requests.length;await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Unrelated purchase screen reached delayed HTTP gate');
   await requestSeen(cursor,r=>r.operation==='prepare-execution'&&r.finished,'Account and opening ownership verification completed while screen waits');
   await control('screen-hold',{prices:{LLL:85},advanceMs:1000});const verifyCursor=requests.length;
   await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').click()`);
   await wait(`/SELL.*STOP TRIGGERED/.test(document.querySelector('[aria-label="C1 stop verification"]')?.textContent)`,'Explicit held quote promptly shows Sell while purchase screen remains pending');
   const riskText=await js(`document.querySelector('[aria-label="C1 stop verification"]').textContent`);
   assert(riskText.includes('Sell 800 shares'),'Action includes the recorded affected sleeve quantity');
   assert(riskText.includes('does not place or maintain a Schwab stop order'),'Manual brokerage execution remains explicit');
   assert.equal(await js('document.querySelector("header button")?.textContent'),'Reloading...','Stop instruction bypasses an unresolved unrelated screen');
   const direct=requests.slice(verifyCursor);assert.equal(direct.filter(r=>r.path==='/api/c1-stop-quote').length,1,'Direct action uses the quote-only path once');
   assert.equal(direct.filter(r=>r.path==='/api/c1-account'||r.path==='/api/top5').length,0,'Stop-only verification performs no account or purchase-screen call');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Verification cannot alter saved stops, accepted exits, cash, holdings or history');
   await shot('stop-verification-screen-pending');
   await control(null,{release:true,prices:{LLL:100},advanceMs:1000});await wait('document.querySelector("header button")?.textContent==="Reload"','Delayed atomic refresh completes');
   await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').click()`);await wait(`!/SELL.*STOP TRIGGERED/.test(document.querySelector('[aria-label="C1 stop verification"]')?.textContent)`,'A newer verified recovery preserves existing nonlatched behavior');
   await control(null,{prices:{LLL:85},advanceMs:1000});await settledReload();await wait(`/SELL.*STOP TRIGGERED/.test(document.querySelector('[aria-label="C1 stop verification"]')?.textContent)`,'Fresh base-frame stop is actionable before ownership changes');
   await control('screen-hold',{shadowOwnership:true});const ownershipCursor=requests.length;await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Ownership-changing response is followed by a held screen');
   await requestSeen(ownershipCursor,r=>r.path==='/api/c1-account'&&r.method==='GET'&&r.finished,'A newer synthetic ownership revision was observed');
   await wait(`document.querySelector('[aria-label="C1 stop verification"]')?.textContent.includes('Reconciled holding and stop evidence are unavailable')`,'Observed new ownership invalidates old quantities without clicking Verify or completing the screen');
   const invalidated=await js(`document.querySelector('[aria-label="C1 stop verification"]').textContent`);assert(!invalidated.includes('Sell 800 shares'),'No old quantity remains actionable after a newer account is observed');
   assert(await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').disabled`),'Verification is unavailable until matching ownership publishes');
   assert.equal(await js('document.querySelector("header button")?.textContent'),'Reloading...','Ownership metadata invalidation does not publish the incomplete account/screen frame');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Shadow response does not mutate even synthetic account records');
   await control(null,{shadowOwnership:false,prices:{LLL:100},release:true});await wait('document.querySelector("header button")?.textContent==="Reload"','Held shadow frame settled');
   await settledReload();await wait('/Buy \\d+ shares/.test(document.body.innerText)','Normal purchase flow remains available after explicit recovery');
   await control('stop-quote-body-hold');const heldCursor=requests.length;
   await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').click()`);
   await requestSeen(heldCursor,r=>r.path==='/api/c1-stop-quote','Stop-only request reached stalled-body fixture');
   await wait(`document.querySelector('[aria-label="Verify stop now for LLL"]').textContent.includes('Verifying')`,'Selected holding shows verification progress');
   assert(await js(`[...document.querySelectorAll('[aria-label^="Verify stop now for "]')].filter(b=>b.getAttribute('aria-label')!=='Verify stop now for LLL').every(b=>!b.textContent.includes('Verifying'))`),'Other holdings do not falsely show Verifying');
   await wait(`document.querySelector('[aria-label="C1 stop verification"]').textContent.includes('Quote verification timed out')`,'Stalled body produces a visible holding error',16000);
   assert.equal(await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').disabled`),false,'Timed-out verification releases its button');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Timeout never changes actual account records');
   await control(null,{release:true,prices:{LLL:100},advanceMs:1000});
   await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').click()`);
   await wait(`document.querySelector('[aria-label="Verify stop now for LLL"]').closest('li').textContent.includes('Current price is above the recorded stops.')`,'Explicit retry recovers after stalled body');
   assert.equal(requests.slice(heldCursor).filter(r=>r.path==='/api/c1-account'||r.path==='/api/top5').length,0,'Timeout and retry never invoke financial or screen routes');
   await control('stop-quote-success-hold');const refreshCursor=requests.length;
   await js(`document.querySelector('[aria-label="Verify stop now for LLL"]').click()`);
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Verification response reached the successful-body gate');
   await control(null);await settledReload();
   await control(null,{release:true});
   await wait(`document.querySelector('[aria-label="Verify stop now for LLL"]').closest('li').querySelector('[role="status"]')?.textContent.includes('Current price is above the recorded stops.')`,'An identical-account refresh completes one bounded fresh quote recheck');
   assert.equal(requests.slice(refreshCursor).filter(r=>r.path==='/api/c1-stop-quote'&&r.quotePurpose==='stop-verification').length,2,'One new quote request follows the superseded response; no retry loop');
   assert.equal(requests.slice(refreshCursor).filter(r=>r.path==='/api/c1-stop-quote'&&r.quotePurpose==='holding-display').length,1,'The ordinary Reload adds exactly one holding-price read; it is not a stop-verification retry');
   assert.equal(requests.slice(refreshCursor).filter(r=>r.path==='/api/c1-stop-quote').length,3,'All quote requests are accounted for by two stop checks and one ordinary holding read');
   await settledReload();
   assert(!await js(`document.querySelector('[aria-label="C1 stop verification"]').textContent.includes('Holding details changed')`),'Ordinary refresh cannot claim that holdings changed');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Refresh recovery preserves all account records');
   trace.cases.push({failure:'stop-verification-screen-pending',actualHomeAction:true,verifiedSellBeforePurchaseScreen:true,affectedShares:800,manualExecution:true,newerRecoveryClearsTransientSignal:true,stopOnlyAccountWrites:0,newOwnershipImmediatelyWithdrawsOldQuantity:true,accountRecordIdentical:true});
  }
  if(advanced.includes('opening-pending')){
   trace.activeCase='portfolio-opening-pending';await control('opening-hold');const cursor=requests.length;await click('My Portfolio');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Portfolio opening request reached held HTTP response');
   await requestSeen(cursor,r=>r.path==='/api/top5'&&r.finished,'Portfolio screen settled');await pause(150);
   const pending=await js('({busy:document.querySelector("header button")?.textContent,text:document.body.innerText})');
   trace.openingPending={busy:pending.busy,quantities:/Buy \d+ shares/.test(pending.text)};
   assert.equal(pending.busy,'Reloading...','Portfolio must remain busy until independent opening review settles');
   assert(!/Buy \d+ shares/.test(pending.text),'Pending opening review cannot authorize quantities');
   await control(null,{release:true});await wait('document.querySelector("header button")?.textContent==="Reload"','Opening completion settles normal refresh');await wait('/Buy \\d+ shares/.test(document.body.innerText)','Opening completion recovers checked quantities');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Opening review leaves account records unchanged');
   assert.equal(requests.slice(cursor).filter(r=>r.operation==='prepare-execution').length,1,'One pending opening POST, never retried');
   trace.cases.push({failure:'portfolio-opening-pending',busyUntilOpeningSettled:true,quantitiesSuppressed:true,normalCompletionRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('portfolio-account-failure')){
   if(await js('document.querySelector("nav .active")?.textContent')!=='My Portfolio'){await click('My Portfolio');await wait('document.querySelector("header button")?.textContent==="Reload"','Initial Portfolio completed');}
   for(const mode of ['account-inputs','account-inputs-conflict']){
    trace.activeCase=mode;await control(mode);const cursor=requests.length;await click('Reload');await requestSeen(cursor,r=>r.operation==='refresh-account-inputs','Portfolio account refresh');await pause(150);await wait('document.querySelector("header button")?.textContent==="Reload"','Failed Portfolio refresh settled');
    const text=await js('document.body.innerText');assert(text.includes('Analysis source session: 2026-10-14'),'Portfolio retains the exact prior analysis source date');assert(text.includes('Expected completed session: 2026-10-14'),'Expected completed session remains independently identified');
    assert.equal(await js('document.querySelector("[data-publication-state]")?.getAttribute("data-publication-state")'),'CURRENT','Current dated publication remains distinct from failed account verification');assert(!/Buy \d+ shares/.test(text),'Failed Portfolio account verification suppresses old quantities');
    const during=requests.slice(cursor);assert.equal(during.filter(r=>r.operation==='refresh-account-inputs').length,1,'Never retry potentially committed input POST');assert.equal(during.filter(r=>r.operation==='prepare-execution').length,0,'Failed input review cannot issue opening POST');
    assert.equal(during.filter(r=>r.path==='/api/c1-account'&&r.method==='GET').length,mode==='account-inputs-conflict'?1:0,'Conflict recovery reads once without retrying POST');
    assert.equal(JSON.stringify(api.fixture.account),baseline);await control(null);await click('Reload');await wait('/Buy \\d+ shares/.test(document.body.innerText)','Explicit Portfolio Reload recovers');await wait('document.querySelector("header button")?.textContent==="Reload"','Portfolio recovery settled');
    trace.cases.push({failure:mode,retainedAnalysis:true,...(mode==='performance-body'?{optionalTelemetryOnly:true,checkedQuantitiesUnchanged:true}:{quantitiesSuppressed:true}),normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
   }
  }
  if(advanced.includes('portfolio-inputs-pending')){
   trace.activeCase='portfolio-inputs-pending';if(await js('document.querySelector("nav .active")?.textContent')!=='My Portfolio'){await click('My Portfolio');await wait('/Buy \\d+ shares/.test(document.body.innerText)','Ready Portfolio before input delay');await wait('document.querySelector("header button")?.textContent==="Reload"','Initial Portfolio completed');}
   await control('account-inputs-hold');const cursor=requests.length;await click('Reload');for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Account input response reached delay gate');await pause(100);
   const text=await js('document.body.innerText');trace.inputsPending={busy:await js('document.querySelector("header button")?.textContent'),quantities:/Buy \d+ shares/.test(text)};assert(!/Buy \d+ shares/.test(text),'Pending independent account read must withhold prior checked quantities');
   await control(null,{release:true});await wait('/Buy \\d+ shares/.test(document.body.innerText)','Delayed account input response recovers');await wait('document.querySelector("header button")?.textContent==="Reload"','Delayed account refresh settled');assert.equal(requests.slice(cursor).filter(r=>r.operation==='refresh-account-inputs').length,1);assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'portfolio-inputs-pending',quantitiesSuppressed:true,normalCompletionRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('overlap-tabs')){
   trace.activeCase='overlap-opportunities-portfolio';await click('My Portfolio');await wait('document.querySelector(".analysisTimestamp")','Initial Portfolio analysis');await wait('/Buy \\d+ shares/.test(document.body.innerText)','Initial Portfolio checked quantities');await wait('document.querySelector("header button")?.textContent==="Reload"','Initial Portfolio settled');
   const previousAnalysis=await js('document.querySelector(".analysisTimestamp")?.textContent');await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Opportunities idle');
   await control('quote-hold-failure');const cursor=requests.length;await click('Reload');for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Old Opportunities quote is held');await requestSeen(cursor,r=>r.path==='/api/performance'&&r.finished,'Old Opportunities screen settled');
   await control(null,{prices:{LLL:101}});await click('My Portfolio');await click('Analyze Portfolio');await requestSeen(cursor,r=>r.operation==='refresh-account-inputs'&&r.finished,'New Portfolio account completed');
   await wait('document.querySelector(".analysisTimestamp")&&document.querySelector(".analysisTimestamp").textContent!=='+JSON.stringify(previousAnalysis),'New Portfolio analysis completed');
   const latest=await js('document.querySelector("[aria-label=\\"Market data freshness\\"]")?.textContent');assert(latest?.includes('New verified provider quote accepted'),'New Portfolio publishes verified current quote status');
   await control(null,{release:true});await pause(250);await wait('document.querySelector("header button")?.textContent==="Reload"','Overlapping refreshes settled');
   const finalStatus=await js('document.querySelector("[aria-label=\\"Market data freshness\\"]")?.textContent');
   assert(finalStatus?.includes('New verified provider quote accepted')&&!finalStatus.includes('provider verification failed'),'Late Opportunities quote failure cannot replace newer Portfolio verification');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'overlap-opportunities-portfolio',newerRefreshRetained:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('overlap-cloud')){
   trace.activeCase='overlap-before-cloud-read';await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Opportunities idle before cloud race');
   await control('cloud-hold');await click('Reload');for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Older refresh entered its cloud read');
   await control(null);const cursor=requests.length;await js("window.dispatchEvent(new Event('screener-request-live-refresh'))");
   await requestSeen(cursor,r=>r.operation==='prepare-execution'&&r.finished,'Newer reload opening completed');await wait('document.querySelector("header button")?.textContent==="Reload"','Newer reload completed before older cloud read');
   const latest=await js('document.querySelector("header .updated")?.textContent'),completed=requests.length;
   await control(null,{release:true});await pause(300);await wait('document.querySelector("header button")?.textContent==="Reload"','Old cloud completion settled');
   assert.equal(requests.slice(completed).filter(r=>r.path==='/api/c1-account'||r.path==='/api/top5').length,0,'Superseded cloud read must not start a late account/screen refresh');
   assert.equal(await js('document.querySelector("header .updated")?.textContent'),latest,'Older intent cannot replace latest completion');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'overlap-before-cloud-read',supersededIntentNoDownstreamRequests:true,newerRefreshRetained:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('body-timeout')){
   trace.activeCase='opening-response-lost';
   await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Ready before lost opening response');
   await control('opening-response-lost');const recoveryCursor=requests.length;
   await settledReload();
   await requestSeen(recoveryCursor,r=>r.method==='GET'&&r.review==='opening'&&r.finished,'Read-only opening recovery completed');
   await wait('/Buy \\d+ shares/.test(document.body.innerText)','Verified review published after lost response');
   const recoveryRequests=requests.slice(recoveryCursor);
   assert.equal(recoveryRequests.filter(r=>r.operation==='prepare-execution').length,1,'Uncertain POST is never replayed');
   assert.equal(recoveryRequests.filter(r=>r.review==='opening').length,1,'Exactly one read-only recovery');
   assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'opening-response-lost',verifiedReviewPublished:true,openingReadRecovery:1,automaticMutationRetries:0,accountRecordIdentical:true});
   trace.activeCase='opening-body-timeout';await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Ready before body stall');await control('opening-body-hold');const cursor=requests.length,started=Date.now();await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Real opening response delivered headers with held body');
   await wait('document.querySelector("header button")?.textContent==="Reload"','90s account body deadline settles the normal refresh',105000);
   const elapsedMs=Date.now()-started,text=await js('document.body.innerText');assert(elapsedMs>=89000&&elapsedMs<105000,'Existing 90s account budget bounds a stalled post-header body');assert(!/Buy \d+ shares/.test(text),'Timed-out opening body cannot authorize quantities');assert(text.includes('Signals based on 2026-10-14 close'),'Prior account/source view survives stalled opening body');
   assert.equal(requests.slice(cursor).filter(r=>r.operation==='prepare-execution').length,1,'No automatic POST retry after body timeout');assert.equal(requests.slice(cursor).find(r=>r.operation==='prepare-execution').finished,false,'Deadline neither aborts nor retries the possibly committed POST');
   assert(trace.refreshFailures.some(f=>f.stage==='opening-review'&&f.code==='ACCOUNT_RESPONSE_TIMEOUT'),'Fixed stage/code identifies body timeout');
   await control(null,{release:true});await pause(150);assert(!/Buy \d+ shares/.test(await js('document.body.innerText')),'Late old body cannot revive checked quantities');
   await settledReload();await wait('/Buy \\d+ shares/.test(document.body.innerText)','Explicit Reload recovers after body timeout');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'opening-body-timeout',elapsedMs,retainedAnalysis:true,quantitiesSuppressed:true,lateBodyIgnored:true,normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('bounded-async')){
   for(const viewport of [{width:1440,height:1000,mobile:false},{width:390,height:844,mobile:true}]){
    await cdp('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1});
    const status=await js(`(()=>{const root=document.querySelector('[aria-label="Market data freshness"]');return {text:root?.innerText,state:root?.querySelector('[data-publication-state]')?.getAttribute('data-publication-state')};})()`);
    assert(status.text.includes('Analysis source session: 2026-10-14'));assert(status.text.includes('Expected completed session: 2026-10-14'));assert.equal(status.state,'CURRENT');
   }
   await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
   trace.activeCase='opening-header-timeout';await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Ready before opening header stall');
   await control('opening-hold');let cursor=requests.length,started=Date.now();await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Real opening handler completed with headers withheld');
   await wait('document.querySelector("header button")?.textContent==="Reload"','90s deadline settles opening header stall',105000);
   let elapsedMs=Date.now()-started,text=await js('document.body.innerText');assert(elapsedMs>=89000&&elapsedMs<105000);
   assert(text.includes('result is unconfirmed'),'Uncertain result is visible in actual Home/App');assert(!text.includes('holdings changed'),'Ordinary refresh cannot imply a holdings change');assert(!/Buy \d+ shares/.test(text));
   assert(text.includes('Signals based on 2026-10-14 close'));assert.equal(requests.slice(cursor).filter(r=>r.operation==='prepare-execution').length,1);
   assert.equal(requests.slice(cursor).find(r=>r.operation==='prepare-execution').finished,false,'Uncertain opening request is neither aborted nor replayed');
   await control(null,{release:true});await pause(200);assert(!/Buy \d+ shares/.test(await js('document.body.innerText')),'Late old headers cannot revive quantities');
   await settledReload();await wait('/Buy \\d+ shares/.test(document.body.innerText)','Normal refresh recovers after header timeout');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'opening-header-timeout',viewport:'desktop',elapsedMs,visibleUnconfirmedResult:true,lateResponseIgnored:true,normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});

   await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
   trace.activeCase='quote-body-timeout';await click('My Portfolio');await wait('document.querySelector("header button")?.textContent==="Reload"','Mobile portfolio ready');
   await control('quote-body-hold');cursor=requests.length;started=Date.now();await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Held quote delivered headers with stalled JSON body');
   await wait('document.querySelector("header button")?.textContent==="Reload"','Existing12s quote/body deadline settles mobile portfolio',25000);
   elapsedMs=Date.now()-started;text=await js('document.body.innerText');assert(elapsedMs>=11000&&elapsedMs<25000);
   assert(text.includes('provider verification failed; no new data accepted.'),'Mobile refresh has a visible bounded quote result');
   assert.equal(JSON.stringify(api.fixture.account),baseline,'Read failure cannot rewrite ownership/history');
   await control(null,{release:true});await pause(200);assert((await js('document.body.innerText')).includes('provider verification failed; no new data accepted.'),'Late body cannot overwrite failure result');
   await click('Reload');await wait('document.querySelector("header button")?.textContent==="Reload"','Mobile ordinary refresh recovers');
   await wait('!document.querySelector("[aria-label=\\"Market data freshness\\"]")?.textContent.includes("provider verification failed")','Current quote recovery visible');
   assert.equal(JSON.stringify(api.fixture.account),baseline);await shot('bounded-mobile-recovery');
   trace.cases.push({failure:'quote-body-timeout',viewport:'mobile',elapsedMs,visibleBoundedResult:true,lateResponseIgnored:true,normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
   await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Return to desktop opportunities');
  }
  if(advanced.includes('expired-opening-evidence')){
   trace.activeCase='expired-opening-evidence';await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Opportunities ready before delayed screen');await control('screen-hold');const cursor=requests.length;await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Actual produced screen reached the delayed HTTP gate');await requestSeen(cursor,r=>r.operation==='prepare-execution'&&r.finished,'Independent opening completed before evidence expiry');
   await control(null,{advanceMs:10*60000,release:true});await wait('document.querySelector("header button")?.textContent==="Reload"','Delayed response settled after evidence expiry');const expiredText=await js('document.body.innerText');assert(!/Buy \d+ shares/.test(expiredText),'Expired evidence cannot restore quantities when a delayed response finally arrives');assert(expiredText.includes('Signals based on 2026-10-14 close'),'Prior source analysis remains visible after evidence expiry');assert.equal(JSON.stringify(api.fixture.account),baseline);
   await control(null,actualScreen?{expireScreen:true}:{});await settledReload();await wait('/Buy \\d+ shares/.test(document.body.innerText)','Explicit normal refresh acquires current evidence after expiry');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'expired-opening-evidence',retainedAnalysis:true,expiredQuantitiesWithheld:true,normalReloadRecovered:true,automaticMutationRetries:0,accountRecordIdentical:true});
  }
  if(advanced.includes('version-result')){
   trace.activeCase='version-unavailable';await control('version-unavailable');await cdp('Page.reload');
   await wait('document.querySelector("[data-version-stamp]")?.textContent==="Production • version unavailable"','Failed version check has a visible finished result');
   await wait('document.querySelector("header button")?.textContent==="Reload"','Application remains usable when version metadata is unavailable');
   assert.equal(JSON.stringify(api.fixture.account),baseline);await control(null);await cdp('Page.reload');
   await wait('document.querySelector("[data-version-stamp]")?.textContent.includes("synthetic-only")','Ordinary next document recovers version metadata');
   await wait('/Buy \\d+ shares/.test(document.body.innerText)','Ordinary account flow recovers independently of version metadata');
   trace.cases.push({failure:'version-unavailable',visibleFinishedResult:true,normalReloadRecovered:true,accountRecordIdentical:true});
  }
  if(advanced.includes('uncertain-cash-write')){
   trace.activeCase='uncertain-cash-write';await control(null);await click('My Portfolio');await wait('document.querySelector("header button")?.textContent==="Reload"','Portfolio ready for isolated cash observation');
   const before=JSON.parse(baseline),writesBefore=api.fixture.writes,cursor=requests.length,ledgerBefore=actualScreen?.storageHash();
   await control('cash-response-lost');await js('document.querySelector(".brokerageCashSummary button").click()');await input('Actual brokerage cash','99999.99');await click('Update Brokerage Cash');
   await requestSeen(cursor,r=>r.operation==='update-brokerage-cash','Actual existing cash form POST');await wait('document.querySelector(".brokerageCash [role=alert]")','Lost cash response reported by actual form');await pause(200);
   const committed=JSON.parse(JSON.stringify(api.fixture.account));assert.equal(api.fixture.writes,writesBefore+1,'One actual synthetic store commit');assert.equal(requests.slice(cursor).filter(r=>r.operation==='update-brokerage-cash').length,1,'Uncertain cash mutation is never retried');
   assert.notDeepEqual(committed,before,'Lost response is not mistaken for a rolled-back write');
   const protectedState=account=>Object.fromEntries(Object.entries(account).filter(([key])=>!['revision','brokerageCash','brokerageCashObservedAt','updatedAt'].includes(key)));
   assert.deepEqual(protectedState(committed),protectedState(before),'Observation does not fabricate fills or rewrite strategy/account history');
   const committedBytes=JSON.stringify(api.fixture.account);baseline=committedBytes;await control(null);await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Opportunities ready for explicit read recovery');const readCursor=requests.length;await click('Reload');await requestSeen(readCursor,r=>r.path==='/api/c1-account'&&r.method==='GET','Explicit normal Reload reads committed version');await wait('document.querySelector("header button")?.textContent==="Reload"','Explicit recovery settled');
   assert.equal(JSON.stringify(api.fixture.account),committedBytes,'Explicit read recovery preserves the complete committed account');assert.equal(api.fixture.writes,writesBefore+1,'Recovery causes no second account commit');assert((await js('document.body.innerText')).includes('99,999.99'),'Recovered UI displays the actually committed synthetic observation');
   trace.cases.push({failure:'uncertain-cash-write',actualForm:true,actualHandlerCommitted:true,accountWrites:1,automaticMutationRetries:0,explicitReadRecovered:true,completeCommittedAccountPreserved:true,protectedHistoryUnchanged:true,ledgerHashBefore:ledgerBefore,ledgerHashAfter:actualScreen?.storageHash()});
  }
  if(advanced.includes('frame-publication')){
   trace.activeCase='frame-publication';await click('My Portfolio');await wait('document.querySelector("header button")?.textContent==="Reload"','Initial Portfolio for frame check');
   const previousPrice=await js('document.querySelector(".mobilePortfolio .portfolioItem .mobileNumbers b")?.textContent');
   await control('opening-hold',{prices:{LLL:107}});const cursor=requests.length;await click('Reload');for(let i=0;i<200&&!state.held.length;i++)await pause(25);
   assert(state.held.length,'Matching opening review reached its delay boundary');await requestSeen(cursor,r=>r.path==='/api/performance'&&r.finished,'Current screen acquired');await requestSeen(cursor,r=>r.path==='/api/c1-stop-quote'&&r.finished,'Current held quote acquired');await pause(150);
   assert.equal(await js('document.querySelector(".mobilePortfolio .portfolioItem .mobileNumbers b")?.textContent'),previousPrice,'The current quote waits for the matching account/screen/opening publication');
   await control(null,{release:true});await wait('document.querySelector("header button")?.textContent==="Reload"','Complete frame settled');
   assert.equal(await js('document.querySelector(".mobilePortfolio .portfolioItem .mobileNumbers b")?.textContent'),'$107.00');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'frame-publication',priorViewUntilOpeningSettles:true,currentQuoteAfterSettlement:true,accountRecordIdentical:true});
   trace.activeCase='screen-continuation-budget';await click('Opportunities');
   await wait('document.querySelector("header button")?.textContent==="Reload"','Opportunities ready for the scan deadline');
   await control('screen-continuation-body-hold');const scanCursor=requests.length;await click('Reload');
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);
   assert(state.held.length,'The continuation returned HTTP headers while its final response body was held');
   await wait('document.querySelector("header button")?.textContent==="Reload"&&document.body.innerText.includes("Verified 256 of 279 candidates")','The scan deadline settles the partial frame before the held response finishes',6000);
   assert(!/Buy \d+ shares/.test(await js('document.body.innerText')),'A timed-out scan cannot publish fresh purchase quantities');
   const heldScan=requests.slice(scanCursor).filter(request=>request.path==='/api/top5').at(-1);
   assert(heldScan&&!heldScan.finished,'The partial frame settled while the request body was pending');
   await control(null,{release:true});
   await requestSeen(scanCursor,r=>r===heldScan&&r.finished,'Late continuation finished on the server');
   await pause(100);
   assert((await js('document.body.innerText')).includes('Verified 256 of 279 candidates'),'The late complete response cannot replace the finished partial frame');
   await settledReload();
   assert(!(await js('document.body.innerText')).includes('Verified 256 of 279 candidates'),'A later explicit refresh can publish the current screen');
   assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'screen-continuation-budget',partialFrameSettled:true,lateCompletionIgnored:true,normalReloadRecovered:true,accountRecordIdentical:true});
   trace.activeCase='screen-continuation-proof-missing';await control('screen-continuation-proof-missing');await settledReload();
   assert((await js('document.body.innerText')).includes('Verified 256 of 279 candidates'),'A broad success response without the active scan receipt cannot clear its pending progress');
   assert(!/Buy \d+ shares/.test(await js('document.body.innerText')),'Missing continuation evidence cannot authorize fresh purchases');
   await control(null);await settledReload();
   assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'screen-continuation-proof-missing',retainedPartial:true,quantitiesSuppressed:true,accountRecordIdentical:true});
  }
  if(advanced.includes('lifecycle-client')){
   assert(reliability);await click('Opportunities');await wait('document.querySelector("header button")?.textContent==="Reload"','Friday view ready');
   const lifecycle=[];
   for(const [now,publishNext,expectedSource]of [
    ['2026-10-30T20:05:00Z',false,'2026-10-29'],
    ['2026-10-30T20:20:00Z',true,'2026-10-30'],
    ['2026-11-01T18:00:00Z',false,'2026-10-30'],
    ['2026-11-02T14:20:00Z',false,'2026-10-30'],
    ['2026-11-02T14:35:00Z',false,'2026-10-30']]){
    trace.activeCase='market-lifecycle:'+now;await control(null,{now,publishNext});await settledReload();const text=await js('document.body.innerText');
    assert(text.includes('Signals based on '+expectedSource+' close'),'The actual joined view keeps its accepted signal session across the clock change');
    if(now<'2026-11-02T14:30:00Z')assert(!/Buy \d+ shares/.test(text),'Closed/pre-open or unpublished evidence cannot authorize purchases');
    assert.equal(JSON.stringify(api.fixture.account),baseline,'Calendar transitions and source publication cannot rewrite financial history');
    lifecycle.push({now,sourceSessionDate:expectedSource,accountRecordIdentical:true});
   }
   await wait('window.__c1ClientReleaseGuard','Actual App installed release guard');assert(observations.length>0,'Actual Home emitted a signed, redacted normal-journey observation');
   assert(observations.some(row=>row[0]==='C1_JOURNEY_OBSERVED'));assert(!/offline_|symbol|shares|brokerageCash|strategyCash|price/.test(JSON.stringify(observations)),'Journey logs contain neither account details nor fixture credentials');
   trace.activeCase='version-body-timeout';await control('version-body-hold');const versionCursor=requests.length,versionDocuments=state.documentLoads,versionStarted=Date.now();
   await js("window.__C1_TEST_VERSION_RESULT=null;window.__c1ClientReleaseGuard.check().then(value=>{window.__C1_TEST_VERSION_RESULT=value;});void 0");
   for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length,'Version response delivered headers before its body stalled');
   await wait('window.__C1_TEST_VERSION_RESULT==="UNVERIFIED"','Complete version-body budget releases the checker',15000);
   const versionElapsed=Date.now()-versionStarted;assert(versionElapsed>=9000&&versionElapsed<15000);assert.equal(state.documentLoads,versionDocuments,'Unverified metadata never triggers navigation');
   assert.equal(await js('document.querySelector("header button")?.textContent'),'Reload','A stalled version body does not block the normal application');
   assert.equal(requests.slice(versionCursor).filter(r=>r.path==='/api/version').length,1,'Version expiry does not retry the request automatically');assert(!requests.slice(versionCursor).some(r=>r.path==='/api/c1-account'),'Version detection never replays an account request');
   await control(null,{release:true});await js("window.__C1_TEST_VERSION_RESULT=null;window.__c1ClientReleaseGuard.check().then(value=>{window.__C1_TEST_VERSION_RESULT=value;});void 0");
   await wait('window.__C1_TEST_VERSION_RESULT==="ALIGNED"','Later explicit version check recovers');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'version-body-timeout',elapsedMs:versionElapsed,normalAppUsable:true,unverifiedNoNavigation:true,automaticRetries:0,laterExplicitCheckRecovered:true,accountRecordIdentical:true});
   // A changed deployment is detected while the real body response is pending.
   // A separate actual form draft must also survive until explicitly cleared.
   await click('My Portfolio');await wait('document.querySelector("header button")?.textContent==="Reload"','Portfolio ready for client handoff');
   await js(`(()=>{const e=document.querySelector('input[placeholder="Symbol"]');e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'UNSAVED');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   await control('opening-body-hold');await click('Reload');for(let i=0;i<200&&!state.held.length;i++)await pause(25);assert(state.held.length);
   const documents=state.documentLoads;await control('opening-body-hold',{versionCommit:'b'.repeat(40)});await js("window.dispatchEvent(new Event('focus'))");
   await wait('window.__c1ClientReleaseGuard.state().updatePending','Release mismatch detected');await pause(200);assert.equal(state.documentLoads,documents);assert(await js('window.__c1ClientReleaseGuard.state().writes>0'),'Save tracking waits for the real response body, not headers');
   await control(null,{release:true});await wait('document.querySelector("header button")?.textContent==="Reload"','Original opening body completed');await pause(200);
   assert.equal(state.documentLoads,documents,'A remaining form draft prevents full navigation');assert.equal(await js('document.querySelector(\'input[placeholder="Symbol"]\').value'),'UNSAVED');
   await js(`(()=>{const e=document.querySelector('input[placeholder="Symbol"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   for(let i=0;i<200&&state.documentLoads===documents;i++)await pause(50);assert.equal(state.documentLoads,documents+1,'One safe full navigation loads the updated app');
   await wait('window.__c1ClientReleaseGuard&&document.querySelector("header button")?.textContent==="Reload"','New document settles');await js("window.dispatchEvent(new Event('focus'))");await pause(300);assert.equal(state.documentLoads,documents+1,'An unchanged fixture bundle cannot cause an update loop');assert.equal(JSON.stringify(api.fixture.account),baseline);
   trace.cases.push({failure:'lifecycle-client',lifecycle,signedObservations:observations.length,bodyWait:true,draftPreserved:true,safeFullNavigation:true,reloadLoopPrevented:true,accountRecordIdentical:true});
  }
  delete trace.activeCase;
  assert(!requests.some(r=>['record-intraday','record-session',...(!advanced.includes('uncertain-cash-write')?['update-brokerage-cash']:[])].includes(r.operation)));assert(!requests.some(r=>r.path==='/api/portfolio-sync'&&r.method==='PUT'));
  if(actualScreen){trace.screen={sources:actualScreen.sources(),providerCalls:actualScreen.calls,conditionalWrites:actualScreen.writes,ledgerRecordCount:actualScreen.ledger()?.records.length||0,storageHash:actualScreen.storageHash(),mockedBoundaries:['provider HTTP transport','accepted book/snapshot reads','Blob memory backend'],realModules:['top5 handler','quote/fundamental/event/timing providers','scoring/selection/gates','performanceStore','performanceLedger','strongBuyPersistence']};assert(actualScreen.writes.some(row=>row.name==='screener-performance-ledger.json'),'Actual screen path persists its synthetic observation through the real performance store');}
  assert.deepEqual(trace.browserErrors,[],'Actual application rendering must recover without browser exceptions');
  trace.status='PASS';trace.browser=(await send('Browser.getVersion')).product;trace.requests=requests;fs.writeFileSync(path.join(out,'normal-journey.json'),JSON.stringify(trace,null,2)+'\n');console.log('PASS: actual Home/App normal Reload retains account and suppresses/recovers quantities across '+trace.cases.length+' HTTP failures; no automatic mutation retry or live request.');
 }finally{trace.accountRecordIdentical=accountRecordUnchanged();if(accountFunction){trace.accountFunction=await accountFunction.snapshot();trace.accountFunction.proofs=accountFunction.proofs;}trace.syntheticAccountWrites=accountFunction?trace.accountFunction.writes:coreCash?.state.writes??api.fixture.writes;state.held.splice(0).forEach(release=>release());try{socket?.close();}catch{}await new Promise(resolve=>{if(chrome.exitCode!==null||chrome.signalCode!==null)resolve();else{chrome.once('exit',resolve);chrome.kill('SIGTERM');}});server.closeAllConnections();await new Promise(r=>server.close(r));if(accountFunction)await accountFunction.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});fs.writeFileSync(path.join(out,'normal-journey.json'),JSON.stringify(trace,null,2)+'\n');}
}
main().then(()=>{
 if(process.env.C1_NORMAL_BROWSER_SAVED_WEEKLY_SALE||process.env.C1_NORMAL_BROWSER_CORE_CASH||process.env.C1_NORMAL_BROWSER_R6||process.env.C1_NORMAL_BROWSER_FIRST_SOURCE||process.env.C1_NORMAL_BROWSER_REFRESH_WORKLOAD||process.env.C1_NORMAL_BROWSER_PERFORMANCE||process.env.C1_NORMAL_BROWSER_QQQ||process.env.C1_NORMAL_BROWSER_MISSED_BUY)return;
 if(!process.env.C1_NORMAL_BROWSER_ACCOUNT_POLICY&&!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_ACCOUNT_POLICY:'1',C1_NORMAL_BROWSER_ACTUAL_SCREEN:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'account-policy-v2')},timeout:120000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_SOURCE_GATE:'1',C1_NORMAL_BROWSER_ACTUAL_SCREEN:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'source-eligibility')},timeout:120000});
 if(!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_QUALIFIED:'1',C1_NORMAL_BROWSER_ACTUAL_SCREEN:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'qualified-selection')},timeout:120000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_CORE_CASH:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'core-cash')},timeout:120000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  for(const order of ['receipt','projection'])require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_CORE_CASH:'1',C1_NORMAL_BROWSER_DELAYED_RECORD:order,C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'delayed-record-'+order)},timeout:120000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_R6:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'rank-six-active')},timeout:180000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_SAVED_WEEKLY_SALE:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'saved-weekly-sales')},timeout:180000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_FIRST_SOURCE:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'rank-six-first-source')},timeout:180000});
 if(!process.env.C1_NORMAL_BROWSER_SOURCE_GATE&&!process.env.C1_NORMAL_BROWSER_QUALIFIED&&!process.env.C1_NORMAL_BROWSER_ACTUAL_SCREEN&&!process.env.C1_NORMAL_BROWSER_RELIABILITY)
  require('node:child_process').execFileSync(process.execPath,[__filename],{cwd:root,stdio:'inherit',env:{...process.env,C1_NORMAL_BROWSER_REFRESH_WORKLOAD:'1',C1_NORMAL_BROWSER_EVIDENCE:path.join(out,'production-sized-refresh')},timeout:180000});
}).catch(error=>{trace.status='FAIL';trace.failure=error.message;fs.writeFileSync(path.join(out,'normal-journey.json'),JSON.stringify(trace,null,2)+'\n');console.error(error);process.exitCode=1;});
