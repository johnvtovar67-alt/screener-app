const assert=require('node:assert/strict');
require('tsx/cjs');
const {evaluateR6SwingExitOverlay,R6_SWING_EXIT_OVERLAY}=require('../lib/r6SwingExitOverlay');
const {marketSessionDistance,isUsMarketSessionDay}=require('../lib/marketSession');

const sessionsBetween=(from,to)=>{
 const out=[];for(let t=Date.parse(from+'T00:00:00Z');t<=Date.parse(to+'T00:00:00Z');t+=86400000){const date=new Date(t).toISOString().slice(0,10);if(isUsMarketSessionDay(date))out.push(date);}return out;
};
const dayCloses=({dates,symbol,overrides={},defaultClose=100})=>dates.map(date=>{
 const close=overrides[date]??defaultClose;
 return {date,decisionAt:date+'T22:00:00.000Z',universeSymbols:[],signals:[],positionSignals:[],
  prices:[symbol,'SPY'].map(name=>({symbol:name,date,close:name===symbol?close:100,adjusted:true,tradeObserved:true}))};
});
const run=(sessions,symbol,openedAt,sourceSessionDate,extra={})=>evaluateR6SwingExitOverlay({
 reviews:{[symbol]:{symbol,episodeId:`episode-${symbol}`,openedAt,shares:extra.shares??1,confirmed:false,trigger:null,exitReason:null,...extra.review}},
 sessions,accountPolicy:extra.accountPolicy||{},sourceSessionDate,effectiveSessionDate:extra.effectiveSessionDate||'2026-12-07'
})[symbol];

// Controlled examples are synthetic and do not assert anything about owner trades.
for(const [symbol,day,shares] of [['SN','2026-12-09',44],['MRNA','2026-12-10',47]]){
 const dates=sessionsBetween('2026-11-25',day),sessions=dayCloses({dates,symbol,overrides:{
   '2026-12-07':100,'2026-12-08':99,'2026-12-09':94.5,'2026-12-10':94.5
 }});
 const row=run(sessions,symbol,'2026-12-07',day,{shares});
 assert.equal(row.confirmed,true,`${symbol} synthetic first-week reversal is actionable`);
 assert.equal(row.exitReason,'r6-first-week-reversal');
 assert.equal(row.trigger.sourceSessionDate,day,'The sale signal belongs to the observed close only');
 assert.equal(row.trigger.remainingShares,shares,'The instruction uses actual remaining shares');
 assert.equal(row.trigger.nextRegularOpenDate,day==='2026-12-09'?'2026-12-10':'2026-12-11');
 assert.equal(row.swingExitEvidence.firstWeekReversal.positionSession,marketSessionDistance('2026-12-07',day)+1);
}

// The first actual entry close is in the high watermark and the clock is inclusive.
{
 const dates=sessionsBetween('2026-11-25','2026-12-11'),sessions=dayCloses({dates,symbol:'AAA',overrides:{
  '2026-12-07':100,'2026-12-08':100,'2026-12-09':100,'2026-12-10':100,'2026-12-11':95
 }});
 const fifth=run(sessions,'AAA','2026-12-07','2026-12-11');
 assert.equal(fifth.swingExitEvidence.firstWeekReversal.positionSession,5);
 assert.equal(fifth.exitReason,'r6-first-week-reversal','Exactly five percent below the high qualifies when also below SMA10');
 const daySixDates=sessionsBetween('2026-11-25','2026-12-14');
 const daySix=run(dayCloses({dates:daySixDates,symbol:'AAA'}),'AAA','2026-12-07','2026-12-14');
 assert.equal(daySix.swingExitEvidence.firstWeekReversal.status,'expired');
 assert.equal(daySix.confirmed,false,'Session six cannot create a new first-week exit');
}

// Exact SMA equality fails the strict below-SMA condition. No threshold rounding is used.
{
 const dates=sessionsBetween('2026-11-20','2026-12-07'),closes=Object.fromEntries(dates.map(date=>[date,100]));
 const last=dates.at(-1),prev=dates.slice(-10,-1);
 closes[last]=95;prev.forEach((date,index)=>{closes[date]=index===0?100:94.375;});
 const row=run(dayCloses({dates,symbol:'BBB',overrides:closes}),'BBB','2026-12-07',last);
 assert.equal(row.swingExitEvidence.firstWeekReversal.status,'verified');
 if(Math.abs(row.swingExitEvidence.firstWeekReversal.close-row.swingExitEvidence.firstWeekReversal.sma10)<1e-9)
  assert.equal(row.swingExitEvidence.firstWeekReversal.triggered,false);
}

// First-close trigger uses one verified close, strict comparisons, same 20 sessions,
// SPY only, adjusted bars, and remains independent of index membership/signals.
{
 const dates=sessionsBetween('2026-11-20','2026-12-28'),source='2026-12-28';
 const sessions=dayCloses({dates,symbol:'CCC',overrides:{[source]:95}});
 const row=run(sessions,'CCC','2026-12-01',source,{effectiveSessionDate:'2026-12-28'});
 assert.equal(row.exitReason,'r6-first-close-exit');
 assert.equal(row.swingExitEvidence.firstClose.benchmark,'SPY');
 assert.equal(row.swingExitEvidence.firstClose.sameTwentySessions,true);
 assert.equal(row.swingExitEvidence.firstClose.close,95);
 const equality=dayCloses({dates,symbol:'CCC'});
 const noSignal=run(equality,'CCC','2026-12-01',source,{effectiveSessionDate:'2026-12-28'});
 assert.equal(noSignal.confirmed,false,'Equal close/SMA and equal stock/SPY return fail strict comparisons');
 const stale=dayCloses({dates,symbol:'CCC',overrides:{[source]:95}});stale.at(-1).prices.find(row=>row.symbol==='CCC').stale=true;
 assert.equal(run(stale,'CCC','2026-12-01',source,{effectiveSessionDate:'2026-12-28'}).confirmed,false,'Stale adjusted evidence cannot trigger an exit');
 assert.throws(()=>run([...sessions,sessions.at(-1)],'CCC','2026-12-01',source,{effectiveSessionDate:'2026-12-28'}),/Unique chronological/);
}

assert.equal(R6_SWING_EXIT_OVERLAY.effectiveSessionDate,'2026-12-28');
// The actual production review and order adapters consume the overlay. A missing
// index membership row does not suppress an independently verified protective exit.
{
 const {buildC1StockMomentumReviews,applyC1StockMomentumOrders}=require('../lib/c1R6StockMomentumExit');
 const source='2026-12-28',dates=sessionsBetween('2026-11-20',source);
 const history=dayCloses({dates,symbol:'SN',overrides:{[source]:95}});
 const review=buildC1StockMomentumReviews({accountPolicy:{active:true,complete:true,date:'2026-12-29',
   openInvestments:[{symbol:'SN',openedAt:'2026-12-01',shares:44}],periods:[],stockMomentumExitEvidence:[]},
   sessions:history,historySessions:history,sourceSessionDate:source,runs:{}});
 assert.equal(review.SN.exitReason,'r6-first-close-exit');
 assert.equal(review.SN.shares,44);
 const decision=applyC1StockMomentumOrders({orders:[{id:'buy-same-day',symbol:'SN',sleeve:'base',side:'buy',shares:1}],
   books:{base:{positions:{SN:{shares:44}}}},reviews:review,prices:{SN:{open:96}},date:'2026-12-29'});
 assert.equal(decision.orders.filter(row=>row.side==='sell'&&row.symbol==='SN').length,1);
 assert.equal(decision.orders.find(row=>row.side==='sell').shares,44);
 assert.equal(decision.orders.find(row=>row.side==='sell').reason,'r6-first-close-exit');
 assert.equal(decision.orders.some(row=>row.side==='buy'&&row.symbol==='SN'),false);
 assert.equal(review.SN.swingExitEvidence.nextRegularOpenDate,'2026-12-29');
}
console.log('PASS: synthetic SN/MRNA first-week signals, inclusive threshold, first-week expiry, strict one-close SPY exit, adjusted-price freshness, index independence, dates, shares and duplicate-session rejection.');
