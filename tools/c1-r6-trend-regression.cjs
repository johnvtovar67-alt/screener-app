const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
require('./c1-r6-trend-predicate.cjs');
const load=createResearchModuleLoader(process.cwd());
const {r6TrendFirstClose}=load.load('lib/c1R6TrendPolicy.js');
assert.equal(r6TrendFirstClose(),null,'An unconfigured release must preserve the incumbent');
const {createR6TrendReview}=load.load('lib/c1R6TrendReview.js');
const {applyC1StockMomentumOrders}=load.load('lib/c1R6StockMomentumExit.js');
const date='2026-12-18',next='2026-12-21',last='2026-12-22';
const history=(day,weak=true)=>({
 date:day,decisionAt:day+'T22:00:00Z',universeSymbols:['ABC'],
 prices:['ABC','SPY'].map(symbol=>({symbol,close:99,adjusted:true})),
 signals:[{symbol:'ABC',price:99,entryTiming:{available:true,asOf:day,relativeStrengthVerified:true,
   sma20:weak?100:99,stockReturn20:-1,spyReturn20:0,alpha20VsSpy:-1}}],positionSignals:[]
});
const sources=['2026-12-17',date,next].map(d=>history(d)).concat(history(last,false));
const before=JSON.stringify(sources);
assert.equal(createR6TrendReview(sources),null);
const key='R6_ISOLATED_FIRST_CLOSE';
const previous=process.env[key];
try{
 for(const invalid of ['2026-12-17','2026-12-19','2026-12-25','2026-13-01','true']){
  process.env[key]=invalid;
  assert.throws(()=>r6TrendFirstClose(),/prospective/);
 }
 process.env[key]=date;
 const trend=createR6TrendReview(sources);
 const seal={review:{targetSymbols:['ABC','DEF'],reviewComplete:true}};
 const permission=trend.permit({blocks:{DEF:'account-active-exit'},receipt:{sourceDate:date,FSeal:seal}});
 const reason='r6-trend-invalidation';
 assert.equal(permission.blocks.ABC,reason);assert.equal(permission.blocks.DEF,'account-active-exit');
 assert.equal(permission.receipt.trendChecks.DEF.blockReason,'r6-trend-unverified');
 assert.deepEqual(seal.review.targetSymbols,['ABC','DEF']);
 assert.equal(trend.version(date),null);assert.equal(trend.version(next).firstClose,date);
 const position=(openedAt=date,trigger=null)=>({ABC:{openedAt,trigger,episodeId:'a'}});
 const check=(day,opened,prior=null,stockMomentumExitEvidence=[])=>trend.held(position(opened,prior),{stockMomentumExitEvidence},day).ABC;
 assert(!check(date,'2026-12-17').confirmed,'No inherited sale before two active closes');
 assert(check(next,date).confirmed,'Entry day counts');
 assert.equal(check(last,date).trigger.sourceSessionDate,next,'Recovery after confirmation never erases an unsold balance');
 assert(!check(last,next).confirmed,'A new ownership episode must qualify independently');
 assert.equal(trend.block('ABC',last),null,'Only one weak day in the latest pair');
 const onProfit={sourceSessionDate:next,reason:'recent-momentum-profit-protection'};
 assert.equal(check(next,date,onProfit).exitReason,onProfit.reason);
 assert.equal(check(last,date,{...onProfit,sourceSessionDate:last}).exitReason,reason);
 const missing=createR6TrendReview([sources[0],sources[2],sources[3]]);
 assert.equal(missing.block('ABC',next),'r6-trend-unverified');
 const proof={episodeId:'a',symbol:'ABC',triggerSourceSessionDate:next,reason};
 const recover=e=>missing.held(position(),{stockMomentumExitEvidence:[e]},last).ABC.confirmed;
 assert(!recover({...proof,episodeId:'b'}));assert(recover(proof));
 assert(!recover({...proof,triggerSourceSessionDate:'2026-12-23'}));
 assert.throws(()=>trend.verify([{side:'buy',symbol:'ABC'}],next),/trend clearance/);
 assert.doesNotThrow(()=>trend.verify([{side:'sell',symbol:'ABC'},{side:'buy',symbol:'ABC',recordingOnly:true}],next));
 const sell=applyC1StockMomentumOrders({orders:[],reviews:{ABC:check(next,date)},date:last,
   books:{base:{positions:{ABC:{shares:5}}}},prices:{ABC:{open:100}}}).orders[0];
 assert.equal(sell.reason,reason);assert.equal(sell.shares,5);assert.equal(sell.phase,1);
 assert.equal(sell.estimatedPrice,100*(1-2.25/10000));
 assert.equal(JSON.stringify(sources),before);
}finally{
 if(previous===undefined)delete process.env[key];else process.env[key]=previous;
}
console.log('PASS: R6 two-close authorization, episode continuity, precedence, sale cost, evidence limits and unchanged sources.');
