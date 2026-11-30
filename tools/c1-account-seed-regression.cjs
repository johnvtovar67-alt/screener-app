const assert=require('node:assert/strict');
require('node:child_process').execFileSync(process.execPath,['tools/generate-c1-account-simulator.cjs','--check']);
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const loader=createResearchModuleLoader(process.cwd());
const {simulatePointInTimePortfolio:frozen}=loader.load('lib/c1FrozenSimulator.js');
const {simulatePointInTimePortfolio:account}=loader.load('lib/c1AccountSimulator.js');
const {C1_FROZEN_OPTIONS:options}=loader.load('lib/c1FrozenOptions.js');
const {createC1ProspectiveSeeds:create,withC1HistoricalPriceEvidence,c1SeedPosition,C1_ACCOUNT_SEED_CONTRACT:contract}=loader.load('lib/c1AccountSeed.js');
const {isUsMarketSessionDay}=loader.load('lib/marketSession.js');
const {portfolioCompositionSignature:signature}=loader.load('lib/portfolioGovernor.js');
const sessions=[],symbols=Array.from({length:12},(_,i)=>'T'+i);
for(let t=Date.parse('2026-03-02T12:00:00Z');sessions.length<80;t+=86400000){
 const date=new Date(t).toISOString().slice(0,10);if(!isUsMarketSessionDay(date))continue;
 const day=sessions.length;
 const prices=[...symbols,'SPY','QQQ'].map((symbol,i)=>{
   const prior=day?sessions.at(-1).prices[i].close:100,close=prior*(day===25?.84:1+.001*(i%3+1));
   return {symbol,open:prior,close,high:Math.max(prior,close)*1.01,low:Math.min(prior,close)*.99,volume:10000000,adjusted:true};
 });
 sessions.push({date,decisionAt:date+'T21:00:00Z',universeSymbols:symbols,prices,
   signals:symbols.map((symbol,i)=>({symbol,sector:'Sector'+i%4,price:prices[i].close,
     researchFactors:{momentumPercentile:100-((i+Math.floor(day/18)*4)%12),volatility60Pct:20,coverage:1,return60Ex5:20,return120Ex5:30,return252Ex21:40},
     entryTiming:{available:true,liquidityPass:true,averageDollarVolume20:500000000}}))});
}
for(const config of Object.values(options)){
 const opts={...config,startDate:sessions[0].date,endDate:sessions.at(-1).date,liquidateAtEnd:false};
 assert.equal(JSON.stringify(account({sessions},opts)),JSON.stringify(frozen({sessions},opts)),'No-account runtime must exactly match the unchanged frozen engine');
}
const baseline=sessions[35],close=baseline.prices.find(p=>p.symbol==='T4').close;
const holding={symbol:'T4',role:'Swing',shares:10,entryPrice:close,openedAt:sessions[0].date,sector:'Sector0',issuer:'symbol:T4'};
const seed={contract,sleeve:'base',asOfSession:baseline.date,prospectiveAdoptionConfirmed:true,cash:100000-10*close,highWater:100000,remainingCooldownSessions:0,positions:[holding]};
const opts={...options.base,startDate:baseline.date,endDate:baseline.date,liquidateAtEnd:false};
const seeded=account({sessions},opts,seed);
assert.equal(seeded.trades.length,0,'Opening positions cannot become fabricated purchases or same-day sales');
assert.equal(seeded.openPositions[0].enteredAt,sessions[0].date);
assert.ok(seeded.pendingDecisions.some(o=>o.symbol==='T4'&&o.side==='sell'),'Old lower-ranked holding retains its elapsed minimum hold');
const young=account({sessions},opts,{...seed,positions:[{...holding,openedAt:baseline.date}]});
assert.ok(!young.pendingDecisions.some(o=>o.symbol==='T4'&&o.side==='sell'),'New holding retains the minimum holding period');
assert.equal(seeded.openPositions[0].stopPrice,close*.86);
assert.equal(seeded.accountOrigin.historicalPurchasesInferred,false);
const retainedLoss=account({sessions},{...opts,endDate:sessions[36].date},{...seed,highWater:120000,positions:[{...holding,openedAt:baseline.date}]});
assert.ok(retainedLoss.trades.some(t=>t.reason==='portfolio-drawdown-stop'),'Existing loss history cannot be reset at adoption');
assert.throws(()=>account({sessions},opts,{...seed,cash:0}),/do not reconcile/);
assert.throws(()=>account({sessions},opts,{...seed,positions:[{...holding,symbol:'MSTR'}]}),/excluded/);
assert.throws(()=>account({sessions},opts,{...seed,positions:[{...holding,openedAt:'2026-02-31'}]}),/holding date/);
assert.throws(()=>account({sessions},{...opts,rankedExitBuffer:9},seed),/frozen C1 options/);
const portfolio=[{symbol:'T4',role:'Swing',shares:3,avgCost:close,openedAt:sessions[0].date},{symbol:'MSTR',role:'Core',shares:2},{symbol:'CASH',role:'Swing',shares:1234.56,avgCost:1}];
const capitalRecord={version:2,highWater:1234.56+3*close,triggerDay:null,portfolioSignature:signature(portfolio),reconciliationRequired:false};
const adoption=create({portfolio,baseline,capitalRecord,adoptionConfirmed:true});
let cash=0,shares=0;
for(const s of Object.values(adoption.seeds)){cash+=s.cash*s.actualDollarsPerModelDollar;shares+=s.positions[0].shares*s.actualDollarsPerModelDollar;account({sessions},{...options[s.sleeve],startDate:baseline.date,endDate:baseline.date,liquidateAtEnd:false},s);}
assert.ok(Math.abs(cash-1234.56)<1e-8);assert.ok(Math.abs(shares-3)<1e-8);
assert.equal(adoption.historicalSleeveOwnershipInferred,false);assert.equal(adoption.executable,false);
assert.throws(()=>create({portfolio,baseline,capitalRecord:{...capitalRecord,reconciliationRequired:true},adoptionConfirmed:true}),/Reconcile/);
const historicalSessions=JSON.parse(JSON.stringify(sessions.slice(0,36))),historicalBar=historicalSessions[10].prices.find(p=>p.symbol==='T4');
historicalBar.high=close*1.2;
const enriched=withC1HistoricalPriceEvidence(adoption,historicalSessions),historicalEvidence=enriched.seeds.base.positions[0].historicalPriceEvidence;
assert.equal(historicalEvidence.complete,true);
assert.equal(historicalEvidence.sessionsObserved,36);
assert.equal(historicalEvidence.high,close*1.2);
assert.equal(historicalEvidence.closesAboveEntry+historicalEvidence.closesBelowEntry+historicalEvidence.closesAtEntry,36);
const historicalPosition=c1SeedPosition(enriched.seeds.base.positions[0],0,baseline.date,close);
assert.equal(historicalPosition.enteredAt,sessions[0].date,'Historical enrichment cannot reset the original purchase date');
assert.equal(historicalPosition.highWatermark,close*1.2,'Pre-adoption adjusted highs must initialize profit protection');
console.log('PASS: unchanged-engine parity in all three sleeves; real opening balances, old/new holding periods, initial stops, retained drawdown, exact account-unit conservation and no inferred historical buys.');
const {planC1ActualAccountOpening:planOpening}=loader.load('lib/c1AccountExecution.js');
const {reconcileC1ActualAccountFills:reconcile}=loader.load('lib/c1AccountLedger.js');
const opening={...sessions[36],corporateActions:[]};
const observedAt=opening.date+'T14:00:00Z';
const plan=planOpening({adoption,baseline,opening,observedAt});
assert.ok(plan.orders.length>0,'A valid seeded account must produce opening orders');
assert.ok(plan.orders.every(o=>Number.isSafeInteger(o.shares)&&o.shares>0));
assert.ok(Object.values(plan.projectedBooks).every(b=>b.cash>=0));
const untouched=reconcile({plan,fills:[],observedAt});
assert.equal(JSON.stringify(untouched.books),JSON.stringify(plan.openingBooks),'Unfilled projections must never change actual balances');
assert.ok(Math.abs(untouched.actualCash-adoption.actualCash)<1e-8);
assert.throws(()=>planOpening({adoption,baseline,opening:{...opening,prices:[]},observedAt}),/Missing opening quote/);
assert.throws(()=>planOpening({adoption,baseline,opening,observedAt:opening.date+'T12:00:00Z'}),/next observed market opening/);
console.log('PASS: first opening produces funded whole-share orders; zero actual fills preserve opening balances.');
const fixture={contract:'c1-actual-account-opening-plan-v1',date:opening.date,openingBooks:{base:{cash:1000,positions:{T4:{shares:5,avgCost:90,openedAt:baseline.date}}},cooldown15:{cash:500,positions:{}},sector40:{cash:250,positions:{}}},orders:[{id:'sell',sleeve:'base',symbol:'T4',side:'sell',shares:5},{id:'buy',sleeve:'base',symbol:'T5',side:'buy',shares:10}]};
const sell={id:'fill-1',orderId:'sell',symbol:'T4',side:'sell',shares:2,price:100,fee:.50,executedAt:opening.date+'T13:31:00Z'};
const buy={id:'fill-2',orderId:'buy',symbol:'T5',side:'buy',shares:3,price:101,fee:1,executedAt:opening.date+'T13:32:00Z'};
const actual=reconcile({plan:fixture,fills:[sell,buy],observedAt});
assert.equal(actual.books.base.cash,895.5);
assert.equal(actual.books.base.positions.T4.shares,3);
assert.equal(actual.books.base.positions.T4.openedAt,baseline.date);
assert.equal(actual.books.base.positions.T5.shares,3);
assert.equal(actual.books.base.positions.T5.avgCost,304/3);
assert.equal(actual.outstanding.find(o=>o.id==='sell').shares,3);
assert.equal(actual.outstanding.find(o=>o.id==='buy').shares,7);
assert.equal(actual.books.cooldown15.cash,500);
assert.equal(JSON.stringify(reconcile({plan:fixture,fills:[sell,sell,buy],observedAt})),JSON.stringify(actual),'Exact duplicate fill is idempotent');
assert.throws(()=>reconcile({plan:fixture,fills:[sell,{...sell,fee:1}],observedAt}),/Conflicting/);
assert.throws(()=>reconcile({plan:fixture,fills:[{...sell,shares:6}],observedAt}),/exceed/);
assert.throws(()=>reconcile({plan:fixture,fills:[{...buy,shares:10,price:200}],observedAt}),/exceeds its sleeve cash/);
assert.throws(()=>reconcile({plan:fixture,fills:[buy,sell],observedAt}),/execution time/);
assert.throws(()=>reconcile({plan:fixture,fills:[{...buy,symbol:'MSTR'}],observedAt}),/does not match/);
assert.equal(actual.modelAdvanceAuthorized,false);
console.log('PASS: partial fills, posted fees, original dates, independent sleeve cash, duplicate handling and oversell/overspend rejection.');
const next=sessions[37];
const noFills={contract:'c1-actual-fill-replay-v1',sessions:[{date:opening.date,fills:[]},{date:next.date,fills:[]}]};
const unfilled=account({sessions},{...opts,endDate:next.date},seed,noFills);
assert.equal(unfilled.trades.length,0);
assert.equal(unfilled.openPositions[0].shares,10);
assert.equal(unfilled.openPositions[0].enteredAt,sessions[0].date);
assert.equal(unfilled.actualCash,seed.cash);
assert.throws(()=>account({sessions},{...opts,endDate:next.date},seed,{...noFills,sessions:[]}),/Missing/);
const partialRecord={date:opening.date,fills:[{symbol:'T4',side:'sell',reason:'rank-deterioration',shares:2,price:91,fee:.5}]};
const stableRanks=sessions.map(s=>s.date>baseline.date?{...s,signals:baseline.signals}:s);
const partialReplay=account({sessions:stableRanks},{...opts,endDate:next.date},seed,{...noFills,sessions:[partialRecord,{date:next.date,fills:[]}]});
assert.equal(partialReplay.openPositions.find(p=>p.symbol==='T4').shares,8);
assert.equal(partialReplay.actualCash,seed.cash+181.5);
assert.equal(partialReplay.trades.length,1);
assert.ok(partialReplay.pendingDecisions.some(p=>p.symbol==='T4'&&p.side==='sell'));
assert.throws(()=>account({sessions},{...opts,endDate:opening.date},seed,{...noFills,sessions:[{date:opening.date,fills:[{...partialRecord.fills[0],symbol:'ABSENT'}]}]}),/could not be applied/);
console.log('PASS: actual fills advance subsequent strategy sessions; unfilled ownership, original dates, cash and pending exits persist; missing/unmatched records fail without adopting a modeled account.');
// Real account orders are converted back with the original fixed scale; fees
// must match the independently reconciled ledger, including small partial buys.
const planFills=plan.orders.filter(o=>!o.condition).map((o,i)=>({id:'actual-'+i,orderId:o.id,symbol:o.symbol,side:o.side,shares:o.side==='buy'?1:o.shares,price:o.estimatedPrice,fee:.01,executedAt:opening.date+'T13:31:00Z'}));
assert.ok(planFills.some(f=>f.side==='buy'),'Fixture must exercise actual partial buys');
const planActual=reconcile({plan,fills:planFills,observedAt});
for(const id of ['base','cooldown15','sector40']){
 const aseed=adoption.seeds[id],scale=aseed.actualDollarsPerModelDollar;
 const fills=planFills.filter(f=>plan.orders.find(o=>o.id===f.orderId).sleeve===id).map(f=>({...f,reason:plan.orders.find(o=>o.id===f.orderId).reason,shares:f.shares/scale,fee:f.fee/scale}));
 const run=account({sessions},{...options[id],startDate:baseline.date,endDate:next.date,liquidateAtEnd:false},aseed,{...noFills,sessions:[{date:opening.date,fills},{date:next.date,fills:[]}]});
 assert.ok(Math.abs(run.actualCash*scale-planActual.books[id].cash)<1e-6);
 const held=Object.fromEntries(run.openPositions.map(p=>[p.symbol,Math.round(p.shares*scale)]));
 const ledgerHeld=Object.fromEntries(Object.entries(planActual.books[id].positions).map(([s,p])=>[s,p.shares]));
 assert.equal(JSON.stringify(Object.entries(held).sort()),JSON.stringify(Object.entries(ledgerHeld).sort()));
 for(const p of run.openPositions)if(p.enteredAt===opening.date)assert.ok(Math.abs(p.initialStopPrice-p.entryPrice*.86)<1e-7);
}
console.log('PASS: all three continuing sleeves match independently reconciled whole shares and actual cash after partial buys and fees, with actual execution-price stops.');
const {planC1ContinuedAccountOpening:planContinued}=loader.load('lib/c1AccountExecution.js');
const {continueC1ActualAccount:continueAccount}=loader.load('lib/c1AccountLedger.js');
const records=[{date:opening.date,complete:true,openingObservedAt:observedAt,fills:planFills}];
const closedSessions=[baseline,opening];
const continued=continueAccount({adoption,sessions:closedSessions,records,observedAt:opening.date+'T21:00:00Z'});
assert.ok(Math.abs(continued.actualCash-planActual.actualCash)<1e-6);
assert.equal(JSON.stringify(continued.books),JSON.stringify(planActual.books));
const laterPlan=planContinued({adoption,sessions:closedSessions,records,opening:{...next,corporateActions:[]},observedAt:next.date+'T14:00:00Z'});
assert.equal(JSON.stringify(laterPlan.openingBooks),JSON.stringify(planActual.books));
assert.ok(laterPlan.orders.every(o=>Number.isSafeInteger(o.shares)));
assert.throws(()=>continueAccount({adoption,sessions:closedSessions,records:[{...records[0],complete:false}],observedAt:opening.date+'T21:00:00Z'}),/Confirm complete/);
assert.throws(()=>continueAccount({adoption,sessions:closedSessions,records,observedAt}),/completed sessions/);
const historicalContinuation=continueAccount({adoption,sessions:[baseline],historySessions:historicalSessions,records:[],observedAt:baseline.date+'T21:00:00Z'});
assert.equal(historicalContinuation.holdingPriceHistory.T4.complete,true);
assert.equal(historicalContinuation.sleeves.base.openPositions[0].highWatermark,close*1.2);
assert.equal(historicalContinuation.sleeves.base.openPositions[0].profitProtectionArmed,true);
console.log('PASS: account coordinator regenerates order identities from actual history, reconciles all three sleeves and plans the following opening without resetting account units.');
const lossSeed={...seed,highWater:120000,positions:[{...holding,openedAt:baseline.date}]};
const pausedUnfilled=account({sessions},{...opts,endDate:next.date},lossSeed,noFills);
assert.equal(pausedUnfilled.trades.length,0);
assert.equal(pausedUnfilled.openPositions[0].shares,10);
assert.ok(pausedUnfilled.pendingDecisions.some(o=>o.symbol==='T4'&&o.reason==='portfolio-drawdown-stop'),'An unfilled breaker exit must persist during the cooldown');
assert.ok(pausedUnfilled.accountRisk.pausedThrough>pausedUnfilled.accountRisk.activeSessionNumber);
console.log('PASS: a triggered but unfilled risk exit remains pending through cooldown instead of disappearing.');
const {adoptC1Account:adoptService,evaluateC1Account:evaluateService,appendC1AccountSession:appendService,reconcileC1BrokerCash:reconcileCash}=loader.load('lib/c1AccountService.js');
const {pendingC1AccountSession:pendingService}=loader.load('lib/c1AccountExecutionView.js');
const {c1AccountPositionDecision:positionDecision,c1AccountMatchesPortfolio:matchesPortfolio}=loader.load('lib/c1AccountDecision.js');
const baselineBook={universe:'sp500',model:{sessions:[baseline]},captures:[{sessionDate:baseline.date,hash:'baseline-fixture',observedAt:baseline.date+'T21:00:00Z'}]};
const privateAccount=adoptService({portfolio,capitalRecord,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')});
const initialView=evaluateService({account:privateAccount,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')});
assert.equal(matchesPortfolio(initialView,portfolio),true);
const cashTarget=Math.round((initialView.actualCash+.52)*100)/100;
const cashCorrected=reconcileCash({account:privateAccount,brokerCash:cashTarget,expectedRevision:0,book:baselineBook,now:new Date(baseline.date+'T21:01:00Z')});
const correctedCashView=evaluateService({account:cashCorrected,book:baselineBook,now:new Date(baseline.date+'T21:01:00Z')});
assert.ok(Math.abs(correctedCashView.actualCash-cashTarget)<1e-7);
assert.deepEqual(correctedCashView.positions.map(p=>[p.symbol,p.shares,p.avgCost,p.openedAt]),initialView.positions.map(p=>[p.symbol,p.shares,p.avgCost,p.openedAt]));
assert.equal(cashCorrected.cashReconciliations[0].amount,.52);
assert.equal(cashCorrected.adoption.actualCash,privateAccount.adoption.actualCash,'Cash reconciliation must not rewrite the adopted opening balance');
assert.throws(()=>reconcileCash({account:privateAccount,brokerCash:cashTarget,expectedRevision:1,book:baselineBook}),/Account changed/);
assert.throws(()=>reconcileCash({account:privateAccount,brokerCash:Math.round((initialView.actualCash+5.01)*100)/100,expectedRevision:0,book:baselineBook}),/transaction-level evidence/);
console.log('PASS: broker cash reconciliation is append-only, exact to the cent, and preserves all recorded holdings and adoption history.');
const {c1AccountHoldingExplanation:explainHolding}=loader.load('lib/c1AccountDecision.js');
const explanationFixture={avgCost:100,exits:[],stops:[{price:86}],reviewRules:[{heldSessions:2,minimumHold:30,exitBuffer:6,close:97}]};
const youngReason=explainHolding(explanationFixture,'2026-09-11');
assert.ok(youngReason.startsWith('Down 3.00%'));
assert.ok(youngReason.includes('11.34% below the latest close'));
assert.ok(youngReason.includes('2 of 30 trading sessions'));
assert.ok(youngReason.includes('Recorded stop: $86.00'));
assert.ok(youngReason.includes('Latest account close: $97.00 (2026-09-11)'));
const riskReason=explainHolding({...explanationFixture,avgCost:96,inheritedRiskOnly:true},'2026-09-11');
assert.ok(riskReason.includes('A verified momentum review is not available for this holding'));
assert.ok(riskReason.startsWith('Up 1.04%'));
assert.ok(riskReason.includes('not a sell signal'));
assert.ok(!riskReason.includes('Inherited holding'));
assert.ok(riskReason.includes('2 of 30 trading sessions'),'Known holding age remains visible when momentum data is unavailable');
const missingStop=explainHolding({...explanationFixture,stops:[{price:null}]},'2026-09-11');
assert.ok(missingStop.includes('No recorded stop price'));
assert.ok(!missingStop.includes('$0.00'));
const matureReason=explainHolding({...explanationFixture,reviewRules:[{heldSessions:31,minimumHold:30,exitBuffer:6,close:97}],exits:[{reason:'rank-deterioration'}]},'2026-09-11');
assert.ok(matureReason.includes('outside the C1 holding range'));
assert.ok(matureReason.includes('fall outside the top 6'));
const protectedWinnerReason=explainHolding({...explanationFixture,avgCost:100,reviewRules:[{heldSessions:12,minimumHold:30,exitBuffer:6,close:114,earlyStart:5,earlyEnd:30,earlyThreshold:9,earlyConfirmations:3,earlyStreak:1,profitThreshold:6,profitConfirmations:2,profitStreak:1,profitProtectionArmed:true,peakGainPct:15,rankVerified:true}],exits:[]},'2026-09-11');
assert.ok(protectedWinnerReason.includes('Profit protection is armed after a peak gain of 15.00%'));
assert.ok(protectedWinnerReason.includes('current streak: 1 of 2'));
const protectedWinnerExit=explainHolding({...explanationFixture,reviewRules:[{heldSessions:13,minimumHold:30,exitBuffer:6,close:113}],exits:[{reason:'profit-rank-deterioration'}]},'2026-09-11');
assert.ok(protectedWinnerExit.includes('outside the top six for two consecutive completed sessions'));
assert.ok(initialView.positions.every(p=>p.reason.includes('Recorded stop:')||p.reason.includes('Recorded stops:')));
console.log('PASS: Holding explanations use actual dates, stops and closing marks; ranking coverage never implies purchase provenance.');

assert.equal(matchesPortfolio(initialView,portfolio.map(p=>p.symbol==='T4'?{...p,shares:2}:p)),false);
assert.equal(positionDecision(initialView,'T4').decisionId,initialView.decisionId);
const updatedBook={...baselineBook,model:{sessions:[baseline,opening]},captures:[...baselineBook.captures,{sessionDate:opening.date,hash:'opening-fixture',observedAt:opening.date+'T21:00:00Z'}]};
const staleSource=evaluateService({account:privateAccount,book:baselineBook,now:new Date(opening.date+'T21:00:00Z')});
assert.match(staleSource.updateReason,/Market-data update pending/);
assert.ok(staleSource.positions.every(p=>p.reason===staleSource.updateReason));
const awaitingActivity=evaluateService({account:privateAccount,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
assert.match(awaitingActivity.updateReason,/Confirm completed-session activity/);
assert.equal(awaitingActivity.current,false);
const {deriveC1CompletedAccount:carry}=loader.load('lib/c1AccountService.js');
const storedBeforeCarry=JSON.stringify(privateAccount);
const carried=carry({account:privateAccount,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
const carriedView=evaluateService({account:carried,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
assert.equal(carriedView.current,true);
assert.equal(carriedView.actualCash,initialView.actualCash);
assert.deepEqual(carriedView.positions.map(p=>[p.symbol,p.shares,p.avgCost]),initialView.positions.map(p=>[p.symbol,p.shares,p.avgCost]));
assert.equal(JSON.stringify(privateAccount),storedBeforeCarry,'Refreshing never writes assumed no-trade confirmations');
assert.equal(carried.revision,privateAccount.revision);
assert.equal(carried.records[0].basis,'recorded-holdings-carry-forward');
assert.equal(carried.records[0].fills.length,0);

// The production regression used a completed capture's observation timestamp
// as a prospective opening. A daily capture can arrive after midnight: saved
// broker fills and empty carry sessions must still produce current analysis.
const {recordC1IntradayActivity:recordIntraday}=loader.load('lib/c1IntradayActivity.js');
const {deriveC1AccountAnalysis:analyze}=loader.load('lib/c1AccountService.js');
const recordedSale=recordIntraday({account:privateAccount,plan,expectedRevision:0,
 ticket:{id:'completed-analysis-sale',symbol:'T4',side:'sell',shares:3,price:100,fee:.03,executedAt:opening.date+'T15:00:00Z'},now:new Date(opening.date+'T16:00:00Z')});
const completedLateBook={...updatedBook,captures:updatedBook.captures.map(c=>c.sessionDate===opening.date?{...c,observedAt:next.date+'T12:00:00Z'}:c)};
const completedLateNow=new Date(next.date+'T12:30:00Z');
const savedSaleBefore=JSON.stringify(recordedSale),savedEvidenceBefore=JSON.stringify(recordedSale.intradayActivity.plan);
const completedAnalysis=analyze({account:recordedSale,book:completedLateBook,now:completedLateNow});
const saleEconomics=reconcile({plan:recordedSale.intradayActivity.plan,fills:recordedSale.intradayActivity.fills,observedAt:opening.date+'T21:00:00Z'});
assert.equal(completedAnalysis.decision.current,true);
assert.equal(completedAnalysis.decision.actualCash,saleEconomics.actualCash);
assert.equal(completedAnalysis.decision.positions.some(p=>p.symbol==='T4'),false);
assert.equal(completedAnalysis.account.revision,recordedSale.revision);
assert.equal(completedAnalysis.account.records[0].basis,'recorded-intraday-fills');
assert.equal(JSON.stringify(completedAnalysis.account.records[0].executionEvidence),savedEvidenceBefore);
assert.equal(JSON.stringify(completedAnalysis.account.records[0].fills),JSON.stringify(recordedSale.intradayActivity.fills));
assert.equal(completedAnalysis.account.intradayActivity,undefined);
assert.equal(JSON.stringify(recordedSale),savedSaleBefore,'Completed analysis cannot alter saved account data');
const emptyLateAnalysis=analyze({account:privateAccount,book:completedLateBook,now:completedLateNow});
assert.equal(emptyLateAnalysis.decision.current,true);
assert.equal(emptyLateAnalysis.decision.actualCash,initialView.actualCash);
const activeSaleAnalysis=analyze({account:recordedSale,book:baselineBook,now:new Date(opening.date+'T16:00:00Z')});
assert.equal(activeSaleAnalysis.decision.actualCash,saleEconomics.actualCash,'An unclosed session displays recorded actual economics');
assert.equal(activeSaleAnalysis.account.records.length,0,'An active sale cannot fabricate a completed session');
assert.equal(JSON.stringify(recordedSale),savedSaleBefore);
const rejectedEvidenceAccount=JSON.parse(JSON.stringify(completedAnalysis.account));
rejectedEvidenceAccount.records[0].executionEvidence.openingBooks.base.cash++;
assert.throws(()=>evaluateService({account:rejectedEvidenceAccount,book:completedLateBook,now:completedLateNow}),/execution evidence/);
assert.throws(()=>appendService({account:privateAccount,record:completedAnalysis.account.records[0],book:updatedBook,expectedRevision:0,now:new Date(opening.date+'T21:00:00Z')}),/saved server-recorded activity/);
const legacyLateRecords=records.map(record=>({...record,openingObservedAt:next.date+'T12:00:00Z'}));
const legacyLateReplay=continueAccount({adoption,sessions:closedSessions,records:legacyLateRecords,observedAt:completedLateNow});
assert.equal(JSON.stringify(legacyLateReplay.books),JSON.stringify(continued.books),'Existing filled records retain their exact sleeve economics without live opening observations');
for(const id of Object.keys(continued.sleeves))assert.equal(JSON.stringify(legacyLateReplay.sleeves[id]),JSON.stringify(continued.sleeves[id]));
assert.throws(()=>planContinued({adoption,sessions:closedSessions,records,opening:{...next,corporateActions:[]},observedAt:opening.date+'T21:00:00Z'}),/next observed market opening/,'Prospective execution keeps its opening-session guard');
console.log('PASS: saved intraday fills and late completed captures cannot invoke next-opening validation; completed and active ownership, revision, cash and immutable evidence are preserved; client-supplied evidence and mismatched balances reject.');

// Accepted cash events and factual opening-date corrections must remain
// compatible with captured executions without altering their original evidence.
const correctedOpeningPlan=planContinued({adoption:cashCorrected.adoption,sessions:[baseline],records:[],cashReconciliations:cashCorrected.cashReconciliations,opening,observedAt});
const cashSale=recordIntraday({account:cashCorrected,plan:correctedOpeningPlan,expectedRevision:cashCorrected.revision,
 ticket:{id:'cash-review-sale',symbol:'T4',side:'sell',shares:3,price:100,fee:.03,executedAt:opening.date+'T15:00:00Z'},now:new Date(opening.date+'T16:00:00Z')});
const cashSaleBefore=JSON.stringify(cashSale),cashAnalysis=analyze({account:cashSale,book:completedLateBook,now:completedLateNow});
assert.ok(Math.abs(cashAnalysis.decision.actualCash-(saleEconomics.actualCash+.52))<1e-7,'Recorded cash adjustment applies once after later fills');
assert.equal(cashAnalysis.account.cashReconciliations.length,1);
assert.equal(JSON.stringify(cashSale),cashSaleBefore);
assert.equal(JSON.stringify(cashAnalysis.account.records[0].executionEvidence),JSON.stringify(correctedOpeningPlan));
const {correctC1AccountOpenedAt:correctDate}=loader.load('lib/c1AccountService.js');
const dateCorrectedSale=correctDate({account:completedAnalysis.account,symbol:'T4',openedAt:sessions[1].date,expectedRevision:completedAnalysis.account.revision,book:completedLateBook,now:completedLateNow});
const dateCorrectedView=evaluateService({account:dateCorrectedSale,book:completedLateBook,now:completedLateNow});
assert.equal(dateCorrectedView.actualCash,completedAnalysis.decision.actualCash);
assert.equal(JSON.stringify(dateCorrectedView.positions.map(p=>[p.symbol,p.shares,p.avgCost])),JSON.stringify(completedAnalysis.decision.positions.map(p=>[p.symbol,p.shares,p.avgCost])));
assert.equal(JSON.stringify(dateCorrectedSale.records[0].executionEvidence),savedEvidenceBefore,'Factual date correction cannot rewrite captured broker evidence');
for(const property of ['shares','avgCost']){
 const corrupt=JSON.parse(JSON.stringify(completedAnalysis.account));corrupt.records[0].executionEvidence.openingBooks.base.positions.T4[property]++;
 assert.throws(()=>evaluateService({account:corrupt,book:completedLateBook,now:completedLateNow}),/execution evidence/);
}
console.log('PASS: cash reconciliation then saved fill preserves exact aggregate cash once; factual date correction retains cash/ownership and immutable evidence; tampered shares and cost basis reject.');


assert.equal(JSON.stringify(carry({account:privateAccount,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')})),JSON.stringify(carried));
const multiBook={...baselineBook,model:{sessions:sessions.slice(35,40).map(s=>({...s,corporateActions:[]}))},captures:sessions.slice(35,40).map(s=>({sessionDate:s.date,hash:s.date===baseline.date?'baseline-fixture':'multi-'+s.date,observedAt:s.date+'T21:00:00Z'}))};
const multiNow=new Date(sessions[39].date+'T21:00:00Z');
const multi=carry({account:privateAccount,book:multiBook,now:multiNow});
assert.equal(multi.records.length,4);
assert.equal(evaluateService({account:multi,book:multiBook,now:multiNow}).current,true);
assert.equal(multi.records.flatMap(r=>r.fills).length,0);
assert.equal(JSON.stringify(privateAccount),storedBeforeCarry);
const priorTradeDay=carry({account:privateAccount,book:multiBook,now:multiNow,beforeDate:sessions[39].date});
assert.equal(priorTradeDay.records.length,3);
assert.equal(pendingService({account:priorTradeDay,book:multiBook,now:multiNow}).date,sessions[39].date);
const stopBook=JSON.parse(JSON.stringify(multiBook));
stopBook.model.sessions[1].prices.find(p=>p.symbol==='T4').low=close*.80;
const carriedStopped=carry({account:privateAccount,book:stopBook,now:multiNow});
const stoppedView=evaluateService({account:carriedStopped,book:stopBook,now:multiNow});
const stoppedPosition=stoppedView.positions.find(p=>p.symbol==='T4');
assert.ok(stoppedPosition.exits.some(e=>e.reason==='initial-stop'));
assert.equal(stoppedPosition.stopTriggerEvidence.date,sessions[36].date);
assert.equal(stoppedPosition.stopTriggerEvidence.low,close*.80);
assert.equal(stoppedPosition.shares,3,'A triggered stop cannot invent an executed sale');
assert.equal(stoppedView.actualCash,initialView.actualCash);
assert.ok(carriedStopped.records.every(r=>!r.fills.length));
const dated=loader.load('lib/portfolioDateDisplay.js').portfolioDateDisplay;
for(const tz of ['America/Chicago','America/Los_Angeles','UTC','Asia/Tokyo']){
 process.env.TZ=tz;
 assert.equal(dated('2026-09-08'),'Sep 8, 2026');
 assert.equal(dated('2026-09-08T00:00:00.000Z'),'Sep 8, 2026');
}
assert.equal(dated('2026-02-30'),'—');
const stopExplained=explainHolding({...explanationFixture,exits:[{reason:'initial-stop'}],stopTriggerEvidence:{date:'2026-09-14',low:85,stop:86}},'2026-09-14',95);
assert.match(stopExplained,/Model-recorded low on 2026-09-14: \$85.00/);
assert.match(stopExplained,/recovery does not clear the exit signal/);
console.log('PASS: no-trade continuation is current, repeatable, preserves ownership and storage; multiple sessions and calendar dates verified.');
const pending=pendingService({account:privateAccount,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
assert.equal(pending.date,opening.date);
// New buys require a contemporaneous manual brokerage observation. This
// fixture adds execution metadata only; its existing strategy inputs/fills,
// opening balances, and expected continuation economics remain unchanged.
const withCurrentBrokerCash=account=>({...account,brokerageCash:{balance:account.adoption.actualCash,observedAt:opening.date+'T13:00:00Z',source:'manual-broker-balance'}});
assert.throws(()=>appendService({account:privateAccount,record:records[0],book:updatedBook,expectedRevision:0,now:new Date(opening.date+'T21:00:00Z')}),/Update Brokerage Cash/);
const updatedAccount=appendService({account:withCurrentBrokerCash(privateAccount),record:records[0],book:updatedBook,expectedRevision:0,now:new Date(opening.date+'T21:00:00Z')});
const shared=evaluateService({account:updatedAccount,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
assert.equal(shared.current,true);
assert.equal(shared.revision,1);
assert.equal(shared.executable,false);
assert.ok(shared.opportunities.every(p=>!['MSTR','SCHW'].includes(p.symbol)));
assert.throws(()=>appendService({account:updatedAccount,record:records[0],book:updatedBook,expectedRevision:0}),/Account changed/);
assert.throws(()=>evaluateService({account:updatedAccount,book:{...updatedBook,captures:[{...updatedBook.captures[0],hash:'changed'},updatedBook.captures[1]]}}),/input changed/);
console.log('PASS: shared account decisions bind original inputs, accepted activity and revision; stale ownership cannot reuse candidates, and forbidden purchases remain excluded.');
const vm=require('node:vm'),fs=require('node:fs');
const route=fs.readFileSync('pages/api/c1-account.js','utf8').replace(/^import .*;$/gm,'').replace(/export const /g,'const ').replace(/export function /g,'function ').replace('export default createC1AccountHandler();','globalThis.factory=createC1AccountHandler;');
const normalizeHistoricalBars=loader.load('lib/fmpPriceBars.js').normalizeHistoricalBars;
const holdingSource=fs.readFileSync('lib/c1HoldingCoverage.js','utf8').replace(/^import .*;$/gm,'').replace(/export (async )?function /g,(_,a)=>(a||'')+'function ');
const holdingBox={...loader.load('lib/marketSession.js'),normalizeHistoricalBars,Date,URLSearchParams,AbortSignal,process:{env:{}}};
require('./c1-provider-transport-seams.cjs').installProviderTransport(holdingBox);
vm.createContext(holdingBox);vm.runInContext(holdingSource+'\nglobalThis.holdingExports={collectC1HoldingCoverage,missingC1HoldingPrices};',holdingBox);
const context={...loader.load('lib/c1OpeningPriceReview.js'),...loader.load('lib/c1IntradayActivity.js'),...loader.load('lib/c1AccountExecution.js'),...loader.load('lib/c1AccountLedger.js'),...loader.load('lib/marketSession.js'),...loader.load('lib/c1AccountSave.js'),...loader.load('lib/c1HeldRankReview.js'),collectC1HeldRankReviews:async()=>({rows:[],unavailable:[]}),...loader.load('lib/c1ManualRecommendations.js'),...loader.load('lib/c1AccountService.js'),...loader.load('lib/c1AccountInput.js'),...loader.load('lib/c1AccountExecutionView.js'),...holdingBox.holdingExports,applyC1OpeningPlan:loader.load('lib/c1AccountDecision.js').applyC1OpeningPlan,createHash:require('node:crypto').createHash,adoptC1Account:adoptService,evaluateC1Account:evaluateService,appendC1AccountSession:appendService,pendingC1AccountSession:pendingService,planC1ContinuedAccountOpening:planContinued,collectC1AccountOpening:async()=>null,process:{env:{}},get(){throw new Error('Unexpected provider call');},put(){throw new Error('Unexpected provider write');},Date};
Object.assign(context,require('./c1-owner-access-extraction.cjs').ownerAccessFixture(),loader.load('lib/c1ApiErrors.js'),loader.load('lib/c1SaleAttributionRecovery.js'),loader.load('lib/c1SaleAttributionHold.js'),loader.load('lib/c1ApprovedAccountRepair.js'),{randomUUID:require('node:crypto').randomUUID});
Object.assign(context,loader.load('lib/c1WeeklyAccountBoundary.js'));vm.createContext(context);vm.runInContext(route,context);
(async()=>{
 let stored=null,writes=0,reads=0,fail=false,book=baselineBook;
 const handler=context.factory({environment:'preview',commit:'fixture',clock:()=>new Date(baseline.date+'T21:00:00Z'),
  readBook:async()=>{reads++;return {record:book};},
  store:{read:async()=>stored,write:async(path,record,etag)=>{if(fail)throw new Error('Storage write rejected');if(stored&&etag!==stored.etag)throw new Error('Conflicting account revision');stored={record,etag:String(++writes)};}}
 });
 async function request(method,body,authorized=true){const response={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};await handler({method,body,headers:authorized?{authorization:'Bearer '+'fixture'.repeat(6)}:{}},response);return response;}
 assert.equal((await request('POST',{},false)).code,401);assert.equal(reads,0);
 assert.equal((await request('GET')).code,404);assert.equal(reads,0,'An empty account read cannot start provider initialization');
 const body={operation:'adopt',portfolio,capitalRecord};
 fail=true;assert.equal((await request('POST',body)).code,503);assert.equal(stored,null);
 fail=false;assert.equal((await request('POST',body)).code,200);assert.equal(writes,1);
 assert.equal((await request('POST',body)).code,409);assert.equal(writes,1,'Existing account cannot reset');
 const response=await request('GET');assert.equal(response.code,200);assert.equal(response.body.decision.decisionId,initialView.decisionId);assert.equal(response.body.manualRecommendations.enabled,true);assert.equal(response.body.manualRecommendations.status,'waiting');assert.equal(response.body.manualRecommendations.brokerageExecutionAuthorized,false);
 assert.equal((await request('DELETE')).code,405);

 const testPortfolio=[...portfolio,{symbol:'OUT',shares:2,avgCost:1,role:'Swing'}],originalBook=JSON.stringify(baselineBook);
 let requests=0;
 const fetcher=async(url)=>{requests++;assert(url.includes('symbol=OUT'));if(url.includes('/profile?'))return {ok:true,json:async()=>[{symbol:'OUT',sector:'Healthcare',cik:'fixture-issuer'}]};return {ok:true,json:async()=>[{symbol:'OUT',date:baseline.date,adjOpen:100,adjHigh:102,adjLow:99,adjClose:101,volume:1000}]};};
 const covered=await holdingBox.holdingExports.collectC1HoldingCoverage({portfolio:testPortfolio,baseline,now:new Date(baseline.date+'T21:00:00Z'),fetcher,apiKey:'test-secret'});
 assert.equal(requests,2);assert.equal(covered.rows[0].status,'verified');assert.equal(covered.rows[0].price.close,101);assert.equal(covered.rows[0].inDecisionUniverse,false);
 assert.equal(JSON.stringify(baselineBook),originalBook,'Supplemental holdings cannot mutate index membership or prices');assert(!JSON.stringify(covered).includes('test-secret'));
 const bad=await holdingBox.holdingExports.collectC1HoldingCoverage({portfolio:testPortfolio,baseline,now:new Date(baseline.date+'T21:00:00Z'),fetcher:async()=>({ok:true,json:async()=>[{symbol:'WRONG',date:baseline.date,open:100,high:102,low:99,close:101}]}),apiKey:'test-secret'});
 assert.equal(bad.rows[0].status,'unavailable');
 console.log('PASS: outside-index holdings receive independently verified adjusted closes; wrong-symbol data rejects, credentials stay private, and accepted index data remains unchanged.');
 // Exercise the full previously blocked branch, including a persisted reload.
 const gapBook=JSON.parse(JSON.stringify(baselineBook));
 gapBook.model.sessions[0].prices=gapBook.model.sessions[0].prices.filter(p=>p.symbol!=='T4');
 const supplement={contract:'c1-held-price-coverage-v1',sourceSessionDate:baseline.date,rows:[{
  symbol:'T4',status:'verified',date:baseline.date,inDecisionUniverse:true,
  price:{...baseline.prices.find(p=>p.symbol==='T4'),date:baseline.date},
  source:{provider:'FMP',endpoint:'historical-price-eod/dividend-adjusted',observedAt:baseline.date+'T21:00:00Z'}
 }]};
 let gapSaved=null,gapWrites=0;
 const beforeGap=JSON.stringify(gapBook);
 const gapHandler=context.factory({environment:'preview',commit:'gap-fixture',clock:()=>new Date(baseline.date+'T21:00:00Z'),
  readBook:async()=>({record:gapBook}),collectHoldings:async()=>supplement,
  store:{read:async()=>gapSaved,write:async(path,record)=>{gapWrites++;gapSaved={record,etag:'1'};}}
 });
 async function gapRequest(method,body){const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};await gapHandler({method,body,headers:{authorization:'Bearer '+'fixture'.repeat(6)}},res);return res;}
 const activated=await gapRequest('POST',body);
 assert.equal(activated.code,200,JSON.stringify(activated.body));assert.equal(gapWrites,1);
 assert.equal(activated.body.decision.decisionId,initialView.decisionId);
 assert.equal((await gapRequest('GET')).body.decision.decisionId,activated.body.decision.decisionId);
 assert.equal(JSON.stringify(gapBook),beforeGap,'Activation must not mutate the source book');
 assert.equal(gapSaved.record.holdingCoverage.rows[0].price.close,close);
 const {c1AccountBook}=loader.load('lib/c1AccountInput.js');
 assert.throws(()=>c1AccountBook(baselineBook,supplement),/cannot replace/);
 assert.throws(()=>c1AccountBook(gapBook,{...supplement,rows:[supplement.rows[0],supplement.rows[0]]}),/Invalid verified/);
 assert.throws(()=>c1AccountBook({...gapBook,model:{sessions:[{...gapBook.model.sessions[0],universeSymbols:symbols.filter(s=>s!=='T4')}]}},supplement),/classification/);
 const gapNext={...updatedBook,model:{sessions:[gapBook.model.sessions[0],opening]}};
 const gapContinued=appendService({account:withCurrentBrokerCash(gapSaved.record),record:records[0],book:gapNext,expectedRevision:0,now:new Date(opening.date+'T21:00:00Z')});
 assert.equal(evaluateService({account:gapContinued,book:gapNext,now:new Date(opening.date+'T21:00:00Z')}).decisionId,shared.decisionId);
 // Nonmembers use the published eligible opportunity list for exit rank.
 const inheritedPortfolio=[{symbol:'OUT',shares:8,avgCost:101,openedAt:sessions[0].date,role:'Swing'},{symbol:'CASH',shares:10000,avgCost:1,role:'Swing'}];
 const inheritedCapital={version:2,portfolioSignature:signature(inheritedPortfolio),highWater:10808,triggerDay:null,reconciliationRequired:false};
 const inherited=adoptService({portfolio:inheritedPortfolio,capitalRecord:inheritedCapital,book:baselineBook,holdingCoverage:covered,now:new Date(baseline.date+'T21:00:00Z')});
 const inheritedView=evaluateService({account:inherited,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')});
 assert.equal(inheritedView.positions[0].shares,8);
 assert.equal(inheritedView.positions[0].action,'Hold');
 assert.equal(inherited.adoption.actualSwingEquity,10808);
 assert.ok(inheritedView.positions[0].exits.length===0,'Being outside rankings cannot cause an inherited rank exit after 30 sessions');
 assert.ok(inheritedView.opportunities.every(p=>p.symbol!=='OUT'));
 const inheritedBook=c1AccountBook(baselineBook,covered);
 assert.equal(inheritedBook.model.sessions[0].universeSymbols.includes('OUT'),false);
 assert.equal(inheritedBook.model.sessions[0].signals.some(s=>s.symbol==='OUT'),false);
 // The held-stock review remains account-only price/momentum evidence. It
 // cannot manufacture a second eligible rank or enter the index buy queue.
 const {compileC1HeldRankReview,c1AccountReviewBook}=loader.load('lib/c1HeldRankReview.js');
 const rankBaseline=JSON.parse(JSON.stringify(inheritedBook.model.sessions[0]));
 rankBaseline.signals=rankBaseline.signals.map((p,i)=>({...p,researchFactors:{...p.researchFactors,return120Ex20:40-i,return60Ex5:25-i}}));
 const rankBook={...inheritedBook,model:{sessions:[rankBaseline]}};
 const history=[];
 for(let t=Date.parse(baseline.date+'T12:00:00Z');history.length<253;t-=86400000){const date=new Date(t).toISOString().slice(0,10);if(isUsMarketSessionDay(date))history.unshift({date,open:100,high:102,low:99,close:101,volume:10000000,adjusted:true});}
 history[history.length-1]={...rankBaseline.prices.find(p=>p.symbol==='OUT')};
 history[history.length-1].date=baseline.date;
 const sourceHash=rankBook.captures[0].hash;
 const heldReview=compileC1HeldRankReview({baseline:rankBaseline,sourceHash,symbol:'OUT',history,observedAt:baseline.date+'T21:00:00Z'});
 assert.ok(heldReview.ranks.base.rank>6);
 const revisedVolumeHistory=history.map((b,i)=>i===252?{...b,volume:b.volume+123}:b);
 const originals=JSON.stringify({rankBaseline,revisedVolumeHistory});
 const volumeReview=compileC1HeldRankReview({baseline:rankBaseline,sourceHash,symbol:'OUT',history:revisedVolumeHistory,observedAt:baseline.date+'T21:00:00Z'});
 assert.equal(JSON.stringify(volumeReview.ranks),JSON.stringify(heldReview.ranks));
 assert.equal(JSON.stringify(volumeReview.signal),JSON.stringify(heldReview.signal));
 assert.equal(volumeReview.volumeReconciliation.acceptedVolume,history.at(-1).volume);
 assert.equal(volumeReview.volumeReconciliation.observedVolume,revisedVolumeHistory.at(-1).volume);
 assert.equal(JSON.stringify({rankBaseline,revisedVolumeHistory}),originals,'Both original inputs remain unchanged');
 for(const field of ['open','high','low','close']){
  const changed=history.map((b,i)=>i===252?{...b,[field]:b[field]+(field==='low'?-0.001:0.001)}:b);
  assert.throws(()=>compileC1HeldRankReview({baseline:rankBaseline,sourceHash,symbol:'OUT',history:changed,observedAt:baseline.date+'T21:00:00Z'}),error=>error.message.includes('differs')&&error.mismatchFields.includes(field));
 }
 const missingVolume={...rankBaseline,prices:rankBaseline.prices.map(p=>p.symbol==='OUT'?{...p,volume:undefined}:p)};
 assert.throws(()=>compileC1HeldRankReview({baseline:missingVolume,sourceHash,symbol:'OUT',history,observedAt:baseline.date+'T21:00:00Z'}),/Accepted holding volume unavailable/);

 const receipt={sourceSessionDate:baseline.date,sourceHash,rows:[heldReview]};
 const rankedInput=c1AccountReviewBook(rankBook,[receipt]);
 assert.equal(JSON.stringify(rankedInput.model.sessions[0].signals),JSON.stringify(rankBaseline.signals));
 assert.equal(rankedInput.model.sessions[0].universeSymbols.includes('OUT'),false);
 assert.throws(()=>c1AccountReviewBook(rankBook,[{...receipt,sourceHash:'changed'}]),/input changed/);
 assert.throws(()=>compileC1HeldRankReview({baseline:rankBaseline,sourceHash,symbol:'OUT',history:history.slice(1),observedAt:baseline.date+'T21:00:00Z'}),/Complete adjusted/);
 assert.throws(()=>compileC1HeldRankReview({baseline:rankBaseline,sourceHash,symbol:'OUT',history:history.map((b,i)=>i===252?{...b,close:100}:b),observedAt:baseline.date+'T21:00:00Z'}),/differs/);
 for(const [id,seed] of Object.entries(inherited.adoption.seeds)){
  const run=account({sessions:rankedInput.model.sessions},{...options[id],startDate:baseline.date,endDate:baseline.date,liquidateAtEnd:false},seed);
  assert.ok(run.pendingDecisions.some(o=>o.symbol==='OUT'&&o.reason==='rank-deterioration'),'Verified supplemental rank must actually participate in holding exits');
  assert.ok(!run.pendingDecisions.some(o=>o.symbol==='OUT'&&o.side==='buy'));
  const ineligibleSession={...rankedInput.model.sessions[0],accountHoldingRanks:{OUT:{[id]:{rank:1,eligible:false,eligibleCount:0}}}};
  const ineligible=account({sessions:[ineligibleSession]},{...options[id],startDate:baseline.date,endDate:baseline.date,liquidateAtEnd:false},seed);
  assert.ok(ineligible.pendingDecisions.some(o=>o.symbol==='OUT'&&o.reason==='rank-deterioration'),'An ineligible holding cannot retain a slot when the eligible pool is small');
  const young=account({sessions:rankedInput.model.sessions},{...options[id],startDate:baseline.date,endDate:baseline.date,liquidateAtEnd:false},{...seed,positions:seed.positions.map(p=>({...p,openedAt:baseline.date}))});
  assert.ok(!young.pendingDecisions.some(o=>o.symbol==='OUT'&&o.reason==='rank-deterioration'),'Existing minimum hold still applies');
 }
 const {recordC1PositionContext}=loader.load('lib/c1PositionContext.js');
 const purchaseContext={contract:'c1-position-context-v1',positions:[{symbol:'OUT',stage:'full',purchases:[{date:sessions[0].date,shares:5,cost:505},{date:sessions[1].date,shares:3,cost:303}]}]};
 const withContext=recordC1PositionContext({account:inherited,context:purchaseContext,expectedRevision:0});
 assert.equal(JSON.stringify(withContext.adoption),JSON.stringify(inherited.adoption));assert.equal(JSON.stringify(withContext.records),JSON.stringify(inherited.records));
 assert.equal(recordC1PositionContext({account:withContext,context:purchaseContext,expectedRevision:1}),withContext,'Repeated import is idempotent');
 assert.throws(()=>recordC1PositionContext({account:inherited,context:{...purchaseContext,positions:[{...purchaseContext.positions[0],purchases:[{date:sessions[0].date,shares:9,cost:909}]}]},expectedRevision:0}),/does not match/);
 const contextView=evaluateService({account:withContext,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')});
 assert.ok(contextView.positions[0].reason.includes('Full position: 2 recorded purchases'));
 const half=recordC1PositionContext({account:inherited,context:{...purchaseContext,positions:[{symbol:'OUT',stage:'half',purchases:[{date:sessions[0].date,shares:8,cost:808}]}]},expectedRevision:0});
 assert.ok(evaluateService({account:half,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')}).positions[0].reason.includes('Half position: 1 recorded purchase'));
 // Refresh persists verified observations once; GET and subsequent refresh
 // reuse them. A forged client rank is not an accepted operation.
 const apiRankBook={...baselineBook,model:{sessions:[{...baseline,signals:rankBaseline.signals}]}};
 let rankSaved={record:inherited,etag:'original'},rankWrites=0,rankCalls=0;
 const rankHandler=context.factory({clock:()=>new Date(baseline.date+'T21:00:00Z'),readBook:async()=>({record:apiRankBook}),collectRanks:async()=>{rankCalls++;return {...receipt,unavailable:[]};},store:{read:async()=>rankSaved,write:async(path,record,etag)=>{assert.equal(etag,rankSaved.etag);rankSaved={record,etag:String(++rankWrites)};}}});
 async function rankRequest(method,body){const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await rankHandler({method,body,headers:{authorization:'Bearer '+'fixture'.repeat(6)}},res);return res;}
 const reviewed=await rankRequest('POST',{operation:'refresh-account-inputs'});
 assert.equal(reviewed.code,200,JSON.stringify(reviewed.body));assert.equal(rankCalls,1);assert.equal(rankWrites,1);
 assert.ok(reviewed.body.decision.positions[0].holdingRank);assert.equal(reviewed.body.decision.positions[0].action,'Exit candidate');
 assert.equal(reviewed.body.decision.positions[0].holdingRank.base.source,'authoritative-opportunities');
 assert.equal(reviewed.body.decision.positions[0].holdingRank.base.eligible,false);
 assert.equal(JSON.stringify(rankSaved.record.adoption),JSON.stringify(inherited.adoption));
 assert.equal((await rankRequest('GET')).body.decision.decisionId,reviewed.body.decision.decisionId);
 assert.equal((await rankRequest('POST',{operation:'refresh-account-inputs'})).code,200);assert.equal(rankCalls,1);assert.equal(rankWrites,1);
 assert.equal((await rankRequest('POST',{operation:'record-rank',rank:1})).code,400);
 const imported=await rankRequest('POST',{operation:'record-position-context',context:purchaseContext,expectedRevision:1});
 assert.equal(imported.code,200,JSON.stringify(imported.body));assert.ok(imported.body.decision.positions[0].reason.includes('2 recorded purchases'));
 const importedRevision=rankSaved.record.revision;
 assert.equal((await rankRequest('POST',{operation:'record-position-context',context:purchaseContext,expectedRevision:importedRevision})).code,200);
 assert.equal(rankSaved.record.revision,importedRevision);assert.equal(rankWrites,2);
 assert.equal((await rankRequest('POST',{operation:'record-position-context',context:purchaseContext,expectedRevision:0})).code,409);
 // Reproduce overlapping refresh/import writes with the real API handler
 // and ETag compare-and-swap behavior, in both completion orders.
 function conflict(){return Object.assign(new Error('Vercel Blob: Precondition failed: ETag mismatch.'),{name:'BlobPreconditionFailedError'});}
 function gate(){let release;return {promise:new Promise(resolve=>{release=resolve;}),release:()=>release()};}
 async function raceCase(importWins){
  let current={record:JSON.parse(JSON.stringify(inherited)),etag:'0'},writes=0,attempts=0,rankCalls=0;
  const paused=gate(),started=gate();let blocked=false;
  const handler=context.factory({clock:()=>new Date(baseline.date+'T21:00:00Z'),readBook:async()=>({record:apiRankBook}),
   collectRanks:async()=>{rankCalls++;if(importWins){started.release();await paused.promise;}return {...receipt,unavailable:[]};},
   store:{read:async()=>JSON.parse(JSON.stringify(current)),write:async(path,record,etag)=>{
    attempts++;
    if(!importWins&&record.positionContext&&!blocked){blocked=true;started.release();await paused.promise;}
    if(etag!==current.etag)throw conflict();current={record,etag:String(++writes)};
   }}});
  async function send(body){const response={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};await handler({method:'POST',body,headers:{authorization:'Bearer '+'fixture'.repeat(6)}},response);return response;}
  const refreshBody={operation:'refresh-account-inputs'},importBody={operation:'record-position-context',context:purchaseContext,expectedRevision:0};
  const first=send(importWins?refreshBody:importBody);await started.promise;
  const second=await send(importWins?importBody:refreshBody);paused.release();const firstResult=await first;
  assert.equal(second.code,200,JSON.stringify(second.body));assert.equal(firstResult.code,200,JSON.stringify(firstResult.body));
  assert.ok(current.record.positionContext[0].purchases.length===2);
  assert.equal(rankCalls,1,'Metadata import must not start another market-data write');
  assert.equal(JSON.stringify(current.record.records),JSON.stringify(inherited.records));
  assert.equal(JSON.stringify(current.record.adoption),JSON.stringify(inherited.adoption));
  assert.equal(current.record.revision,importWins?1:2);
  if(!importWins)assert.equal(current.record.holdingRankReviews[0].sourceHash,sourceHash);
  assert.equal(attempts,importWins?2:3);assert.equal(writes,importWins?1:2);
 }
 await raceCase(true);await raceCase(false);
 const {saveC1AccountUpdate}=loader.load('lib/c1AccountSave.js');
 for(const changed of [
  {...inherited,revision:1,records:[{date:opening.date,complete:true,fills:[]}]},
  {...inherited,revision:1,adoption:{...inherited.adoption,actualCash:999}},
  {...inherited,revision:1,corrections:[{type:'first-purchase-date',openedAt:sessions[1].date}]},
  {...inherited,revision:1,positionContext:[{symbol:'OUT',stage:'half'}]}
 ]){
  let attempts=0;
  await assert.rejects(saveC1AccountUpdate({store:{read:async()=>({record:changed,etag:'new'}),write:async()=>{attempts++;throw conflict();}},path:'fixture',saved:{record:inherited,etag:'old'},account:withContext,operation:'record-position-context',context:purchaseContext,book:apiRankBook,now:new Date(baseline.date+'T21:00:00Z')}),/ETag mismatch/);
  assert.equal(attempts,1,'A competing capital, fill, date or context edit cannot be overwritten');
 }
 console.log('PASS: concurrent account refresh/import succeeds in either order; ETag guards and newer ownership, dates, fills and context are retained.');
 const providerSource=fs.readFileSync('lib/c1HeldRankProvider.js','utf8').replace(/^import .*;$/gm,'').replace(/export async function /g,'async function ');
 const providerBox={...holdingBox,createHash:require('node:crypto').createHash,compileC1HeldRankReview,Date,URLSearchParams,AbortSignal,process:{env:{}}};
 Object.assign(providerBox,loader.load('lib/c1WeeklyDispatch.js'));vm.createContext(providerBox);vm.runInContext(providerSource+'\nthis.collect=collectC1HeldRankReviews;',providerBox);
 let providerCalls=0;
 const collected=await providerBox.collect({baseline:rankBaseline,sourceHash,symbols:['OUT'],now:new Date(baseline.date+'T21:00:00Z'),apiKey:'synthetic-secret',fetcher:async(url)=>{providerCalls++;assert.ok(url.includes('historical-price-eod/dividend-adjusted'));return {ok:true,json:async()=>history.map(b=>({...b,symbol:'OUT',adjOpen:b.open,adjHigh:b.high,adjLow:b.low,adjClose:b.close}))};}});
 assert.equal(collected.rows.length,1,JSON.stringify(collected));assert.equal(providerCalls,1);assert.equal(collected.rows[0].historyHash.length,64);assert.ok(!JSON.stringify(collected).includes('synthetic-secret'));
 const unavailable=await providerBox.collect({baseline:rankBaseline,sourceHash,symbols:['OUT'],now:new Date(baseline.date+'T21:00:00Z'),apiKey:'synthetic-secret',fetcher:async()=>({ok:false,status:403})});
 assert.equal(unavailable.rows.length,0);assert.equal(unavailable.unavailable.length,1);
 const diagnostics=[];
 const inspectFailure=async(fetcher)=>providerBox.collect({baseline:rankBaseline,sourceHash,symbols:['OUT'],now:new Date(baseline.date+'T21:00:00Z'),apiKey:'synthetic-secret',report:d=>diagnostics.push(d),fetcher});
 await inspectFailure(async()=>({ok:false,status:403}));
 assert.equal(diagnostics.at(-1).code,'PROVIDER_HTTP');assert.equal(diagnostics.at(-1).providerStatus,403);
 await inspectFailure(async()=>{throw new Error('https://provider.invalid?apikey=synthetic-secret');});
 assert.equal(diagnostics.at(-1).code,'PROVIDER_NETWORK');
 await inspectFailure(async()=>({ok:true,status:200,json:async()=>history.slice(1)}));
 assert.equal(diagnostics.at(-1).code,'HISTORY_ROW_COUNT');assert.equal(diagnostics.at(-1).normalizedRows,252);
 await inspectFailure(async()=>({ok:true,status:200,json:async()=>history.map((b,i)=>i===252?{...b,high:b.high+1}:b)}));
 assert.equal(diagnostics.at(-1).code,'ACCEPTED_PRICE_MISMATCH');
 assert.equal(JSON.stringify(diagnostics.at(-1).mismatchFields),JSON.stringify(['high']));
 const revisedResult=await inspectFailure(async()=>({ok:true,status:200,json:async()=>revisedVolumeHistory}));
 assert.equal(revisedResult.rows.length,1);assert.equal(revisedResult.unavailable.length,0);
 assert.equal(diagnostics.at(-1).code,'VERIFIED_ACCEPTED_VOLUME');
 assert.equal(revisedResult.rows[0].historyHash,require('node:crypto').createHash('sha256').update(JSON.stringify(providerBox.normalizeHistoricalBars(revisedVolumeHistory,{sourceAdjusted:true}))).digest('hex'));
 assert.ok(revisedResult.rows[0].volumeReconciliation);

 assert.ok(!JSON.stringify(diagnostics).includes('synthetic-secret'));assert.ok(!JSON.stringify(diagnostics).includes('provider.invalid'));assert.ok(!JSON.stringify(diagnostics).includes('OUT'));
 console.log('PASS: held-rank diagnostics distinguish HTTP, network, incomplete history and accepted-price mismatch without logging credentials or holdings.');

 console.log('PASS: verified outside-holding rank drives age-gated exits without new entries or index changes; full/half purchase history preserves ownership and records.');
 const futureCoverage={...covered,sourceSessionDate:opening.date,rows:covered.rows.map(r=>({...r,date:opening.date,price:{...r.price,date:opening.date,open:102,high:104,low:99,close:103}}))};
 const inheritedFuture={...inherited,holdingCoverages:[covered,futureCoverage]};
 const inheritedPending=pendingService({account:inheritedFuture,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
 assert.ok(!inheritedPending.plan.orders.some(o=>o.symbol==='OUT'&&!o.condition));
 const inheritedRecord={date:opening.date,openingObservedAt:inheritedPending.openingObservedAt,complete:true,fills:[]};
 const inheritedNext=appendService({account:inheritedFuture,record:inheritedRecord,book:updatedBook,expectedRevision:0,now:new Date(opening.date+'T21:00:00Z')});
 assert.equal(evaluateService({account:inheritedNext,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')}).positions[0].shares,8);
 for(const [id,seed] of Object.entries(inherited.adoption.seeds)){
  const falling={...inheritedBook.model.sessions[0],date:opening.date,prices:[...opening.prices,{symbol:'OUT',date:opening.date,open:80,high:81,low:79,close:80,adjusted:true}]};
  const stoppedLegacy=account({sessions:[inheritedBook.model.sessions[0],falling]},{...options[id],startDate:baseline.date,endDate:opening.date,liquidateAtEnd:false},seed);
  assert.ok(stoppedLegacy.trades.some(t=>t.symbol==='OUT'&&['initial-stop','portfolio-drawdown-stop'].includes(t.reason)),'Inherited stop remains effective');
 }
 let inheritedSaved=null,inheritedApiBook=baselineBook,coverageCalls=0,inheritedWrites=0;
 const inheritedHandler=context.factory({clock:()=>new Date(opening.date+'T21:00:00Z'),readBook:async()=>({record:inheritedApiBook}),collectHoldings:async({baseline:b})=>{coverageCalls++;return b.date===baseline.date?covered:futureCoverage;},
  store:{read:async()=>inheritedSaved,write:async(path,record)=>{inheritedSaved={record,etag:String(++inheritedWrites)};}}
 });
 // Adoption uses a clock matching its current completed source session.
 const inheritedAdoptHandler=context.factory({clock:()=>new Date(baseline.date+'T21:00:00Z'),readBook:async()=>({record:baselineBook}),collectHoldings:async()=>covered,
  store:{read:async()=>inheritedSaved,write:async(path,record)=>{inheritedSaved={record,etag:String(++inheritedWrites)};}}
 });
 async function inheritedRequest(handler,method,body){const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};await handler({method,body,headers:{authorization:'Bearer '+'fixture'.repeat(6)}},res);return res;}
 const inheritedActivated=await inheritedRequest(inheritedAdoptHandler,'POST',{operation:'adopt',portfolio:inheritedPortfolio,capitalRecord:inheritedCapital});
 assert.equal(inheritedActivated.code,200,JSON.stringify(inheritedActivated.body));
 inheritedApiBook=updatedBook;
 const inheritedGet=await inheritedRequest(inheritedHandler,'GET');
 assert.equal(inheritedGet.code,200,JSON.stringify(inheritedGet.body));assert.equal(inheritedGet.body.pendingSession,null,'Completed analysis does not request an opening execution plan');
 assert.equal(inheritedSaved.record.revision,0,'A GET cannot record transactions');
 assert.equal(inheritedGet.body.decision.current,true,'GET advances analysis without daily confirmation');
 assert.equal(inheritedSaved.record.records.length,0,'GET keeps the durable transaction ledger unchanged');
 assert.equal(inheritedWrites,1,'GET verifies missing held prices without writing saved account data');
 assert.equal(coverageCalls,1,'GET verifies the missing daily held price in memory');
 assert.ok(inheritedGet.body.decision.positions[0].reviewRules.every(rule=>rule.close===103),'Completed holding analysis uses the verified current daily close');
 const inheritedInputRefresh=await inheritedRequest(inheritedHandler,'POST',{operation:'refresh-account-inputs'});
 assert.equal(inheritedInputRefresh.code,200,JSON.stringify(inheritedInputRefresh.body));
 assert.equal(inheritedSaved.record.records.length,0,'Input verification does not invent activity');
 const inheritedPost=await inheritedRequest(inheritedHandler,'POST',{operation:'record-session',record:inheritedRecord,expectedRevision:0});
 assert.equal(inheritedPost.code,200,JSON.stringify(inheritedPost.body));assert.equal(inheritedSaved.record.revision,1);
 assert.equal(inheritedSaved.record.holdingCoverages.length,2,'Posted activity retains the verified continuation price');
 assert.equal(inheritedPost.body.decision.positions[0].shares,8);
 assert.equal((await inheritedRequest(inheritedHandler,'GET')).code,200);
 assert.equal(coverageCalls,2,'Read-only GET and explicit saved refresh each verify once; later reads and activity reuse committed observations');
 const {correctC1AccountOpenedAt}=loader.load('lib/c1AccountService.js');
 const originalAccount=JSON.stringify(inheritedSaved.record);
 const corrected=correctC1AccountOpenedAt({account:inheritedSaved.record,symbol:'OUT',openedAt:sessions[1].date,expectedRevision:1,book:updatedBook,now:new Date(opening.date+'T21:00:00Z')});
 assert.equal(JSON.stringify(inheritedSaved.record),originalAccount,'Correction cannot mutate the original account');
 assert.equal(corrected.revision,2);assert.equal(corrected.corrections[0].previousDates[0],sessions[0].date);
 assert.equal(JSON.stringify(corrected.records),JSON.stringify(inheritedSaved.record.records));
 for(const [id,seed] of Object.entries(corrected.adoption.seeds)){assert.equal(seed.highWater,inheritedSaved.record.adoption.seeds[id].highWater);assert.equal(seed.actualDollarsPerModelDollar,inheritedSaved.record.adoption.seeds[id].actualDollarsPerModelDollar);}
 const correctedApi=await inheritedRequest(inheritedHandler,'POST',{operation:'correct-opening-date',symbol:'OUT',openedAt:sessions[1].date,expectedRevision:1});
 assert.equal(correctedApi.code,200,JSON.stringify(correctedApi.body));assert.equal(correctedApi.body.decision.positions[0].openedAt,sessions[1].date);
 assert.equal(correctedApi.body.decision.positions[0].shares,8);
 assert.equal((await inheritedRequest(inheritedHandler,'POST',{operation:'correct-opening-date',symbol:'OUT',openedAt:baseline.date,expectedRevision:1})).code,409,'Concurrent stale date updates cannot overwrite the correction');
 assert.throws(()=>correctC1AccountOpenedAt({account:corrected,symbol:'OUT',openedAt:'2026-02-31',expectedRevision:2,book:updatedBook}),/valid first-purchase/);
 console.log('PASS: audited opening-date correction preserves holdings, cash, fills, capital peaks and sleeve units; stale revisions and invalid dates reject.');
 console.log('PASS: inherited nonmember retains real equity and shares across sessions, never enters fresh-entry rankings, avoids unsupported rank exits and retains stop protection.');
 console.log('PASS: verified missing constituent price activates, persists, reloads and continues actual fills without changing the accepted index or admitting outside holdings to entry rankings.');
 console.log('PASS: actual account API rejects unauthenticated access, preserves failed writes and existing accounts, and performs no provider initialization.');
})().catch(error=>{console.error(error);process.exitCode=1;});
const stopOrder=plan.orders.find(o=>o.condition==='stop-triggered'&&planFills.some(f=>f.side==='buy'&&f.symbol===o.symbol&&plan.orders.find(x=>x.id===f.orderId).sleeve===o.sleeve));
assert.ok(stopOrder,'Opening plans include standing stops without assuming a sale');
const stoppedFill={id:'actual-stop',orderId:stopOrder.id,symbol:stopOrder.symbol,side:'sell',shares:1,price:stopOrder.estimatedPrice*.999,fee:.01,executedAt:opening.date+'T15:00:00Z'};
const stopSession={...opening,prices:opening.prices.map(p=>p.symbol===stopOrder.symbol?{...p,low:stopOrder.estimatedPrice*.99,close:stopOrder.estimatedPrice}:p)};
const stopped=continueAccount({adoption,sessions:[baseline,stopSession],records:[{...records[0],fills:[...planFills,stoppedFill]}],observedAt:opening.date+'T21:00:00Z'});
assert.equal(stopped.books[stopOrder.sleeve].positions[stopOrder.symbol],undefined);
assert.ok(stopped.sleeves[stopOrder.sleeve].trades.some(t=>t.symbol===stopOrder.symbol&&t.reason==='initial-stop'));
console.log('PASS: a partial actual entry can trigger its recorded standing stop later in the session; untriggered stops do not become fabricated exits.');

const openingProviderSource=fs.readFileSync('lib/c1AccountOpeningProvider.js','utf8').replace(/^import .*;$/gm,'').replace(/export (async )?function /g,(_,a)=>(a||'')+'function ');
const providerBox={...loader.load('lib/marketSession.js'),...loader.load('lib/c1QualifiedSelection.js'),Date};Object.assign(providerBox,loader.load('lib/c1WeeklyDispatch.js'));vm.createContext(providerBox);vm.runInContext(openingProviderSource+'\nglobalThis.validate=validateC1OpeningObservations;',providerBox);
const observedSymbols=['T4','SPY','QQQ'],memberRows=symbols.map(symbol=>({symbol,sector:baseline.signals.find(s=>s.symbol===symbol).sector}));
const observationRows=Object.fromEntries(observedSymbols.map(symbol=>[symbol,{quote:{symbol,open:100,price:101,timestamp:Date.parse(observedAt)/1000},anchor:baseline.prices.find(p=>p.symbol===symbol)&&{...baseline.prices.find(p=>p.symbol===symbol),date:baseline.date}}]));
const observedInput={baseline,symbols:observedSymbols,membersBefore:memberRows,membersAfter:memberRows,observations:observationRows,now:new Date(observedAt)};
const verifiedOpening=providerBox.validate(observedInput);assert.equal(verifiedOpening.receipt.previousAdjustedClosesUnchanged,true);assert.equal(verifiedOpening.prices[0].open,100);
assert.throws(()=>providerBox.validate({...observedInput,observations:{...observationRows,T4:{...observationRows.T4,quote:{...observationRows.T4.quote,timestamp:Date.parse(observedAt)/1000-121}}}}),/Fresh opening quote/);
assert.throws(()=>providerBox.validate({...observedInput,observations:{...observationRows,T4:{...observationRows.T4,anchor:{...observationRows.T4.anchor,close:50}}}}),/price basis changed/);
assert.throws(()=>providerBox.validate({...observedInput,membersAfter:[]}),/membership/);
const renamedMembers=memberRows.map((row,index)=>({...row,name:'Updated display name '+index})).reverse();
assert.equal(providerBox.validate({...observedInput,membersAfter:renamedMembers}).prices.length,observedSymbols.length,'Names and row order cannot create a membership change');
assert.throws(()=>providerBox.validate({...observedInput,membersBefore:memberRows.slice(1),membersAfter:memberRows.slice(1)}),/Index membership changed: added none; removed T0/);
assert.throws(()=>providerBox.validate({...observedInput,membersAfter:memberRows.map((row,i)=>i?row:{...row,sector:'Changed'})}),/sector classification changed during collection: T0/);
const aliasBaseline={...baseline,universeSymbols:[...baseline.universeSymbols,'BRK.B','BF.B']};
const aliasMembers=[...memberRows,{symbol:'BRK-B',sector:'Financial Services'},{symbol:'BF-B',sector:'Consumer Defensive'}];
assert.equal(providerBox.validate({...observedInput,baseline:aliasBaseline,membersBefore:aliasMembers,membersAfter:aliasMembers}).prices.length,observedSymbols.length,'Explicit share-class aliases preserve membership identity');
assert.throws(()=>providerBox.validate({...observedInput,baseline:aliasBaseline,membersBefore:[...aliasMembers,{symbol:'BRK.B',sector:'Financial Services'}],membersAfter:aliasMembers}),/Duplicate index membership/);
const {applyC1OpeningPlan}=loader.load('lib/c1AccountDecision.js');
const openView=applyC1OpeningPlan(initialView,{...plan,providerVerified:true});
assert.ok(openView.decisionId.includes(plan.observedAt));
for(const p of openView.positions)if(plan.orders.some(o=>o.symbol===p.symbol&&o.side==='sell'&&!o.condition))assert.equal(positionDecision(openView,p.symbol).action,'Exit candidate');
console.log('PASS: observed opening prices retain their identity; stale quotes and changed membership/basis fail, and Portfolio uses the same opening proposal as Opportunities.');

// Legacy V1 never recorded opening holdings. Prospective adoption must retain
// known risk values without claiming that historical activity was reconciled.
const {adoptLegacyC1Capital}=loader.load('lib/c1LegacyCapitalAdoption.js');
const legacyCapital={version:null,observedPortfolioSignature:signature(portfolio),highWater:capitalRecord.highWater*1.25,triggerDay:null,reconciliationRequired:true};
const legacyBefore=JSON.stringify(legacyCapital);
assert.throws(()=>adoptService({portfolio,capitalRecord:legacyCapital,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z')}),/Reconcile/);
const migratedAccount=adoptService({portfolio,capitalRecord:legacyCapital,book:baselineBook,now:new Date(baseline.date+'T21:00:00Z'),prospectiveLegacyAdoptionConfirmed:true});
assert.equal(JSON.stringify(legacyCapital),legacyBefore,'Original risk state is unchanged');
assert.equal(migratedAccount.adoption.capitalHistory.historyReconciled,false);
assert.equal(migratedAccount.adoption.capitalHistory.retainedPeak,legacyCapital.highWater);
for(const seed of Object.values(migratedAccount.adoption.seeds))assert(seed.highWater>=124999.99,'Retained loss is not reset to current equity');
assert.throws(()=>adoptLegacyC1Capital({portfolio,record:{...legacyCapital,version:2,portfolioSignature:signature(portfolio)},confirmed:true,asOfSession:baseline.date}),/Only a legacy/);
assert.throws(()=>adoptLegacyC1Capital({portfolio,record:{...legacyCapital,observedPortfolioSignature:'OTHER'},confirmed:true,asOfSession:baseline.date}),/Analyze/);
assert.throws(()=>adoptLegacyC1Capital({portfolio,record:{...legacyCapital,highWater:0},confirmed:true,asOfSession:baseline.date}),/positive retained/);
const withBreaker=adoptLegacyC1Capital({portfolio,record:{...legacyCapital,triggerDay:baseline.date},confirmed:true,asOfSession:baseline.date});
assert.equal(withBreaker.capitalRecord.triggerDay,baseline.date);
console.log('PASS: explicit prospective legacy adoption retains peak, breaker and original record, cannot clear V2 reconciliation, and never claims prior history was reconciled.');
