// Independent operational checks for the prospective R6 schedule, opening
// quote identity and current ACN earnings restrictions. Every input is fake.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const modules=createResearchModuleLoader();
const policy=modules.load('lib/c1WeeklyPolicy.js');
const calendar=modules.load('lib/marketSession.js');
const account=modules.load('lib/c1AccountStockCooldown.js');
const provider=modules.load('lib/c1AccountOpeningProvider.js');
const weeklyProvider=createResearchModuleLoader(process.cwd(),{
 'lib/c1WeeklyDispatch.js':{currentC1WeeklyContext:()=>({})}
}).load('lib/c1AccountOpeningProvider.js');

// Keep the two existing data jobs and the separately approved private
// report. No scheduled account review, order generation or execution.
const cron=JSON.parse(fs.readFileSync('vercel.json','utf8')).crons;
assert.deepEqual(cron,[
 {path:'/api/cron/c1-index',schedule:'*/15 12-23 * * 1-5'},
 {path:'/api/cron/full-market-discovery',schedule:'15 1 * * 2-6'},
 {path:'/api/cron/r6-forward',schedule:'25 7,22,23 * * 1-5'}
]);
assert(cron.slice(0,2).every(row=>!/(r6|account.*purchase|execution)/i.test(row.path)));
const reportRoute=fs.readFileSync('pages/api/cron/r6-forward.js','utf8');
assert.equal(reportRoute.trim(),[
 "import {makeForwardCron} from '../../../lib/r6ForwardStore.js';",
 'export const config = {maxDuration: 180};',
 'export default makeForwardCron();',
].join('\n'));
for(const source of ['lib/r6ForwardStore.js','lib/r6ForwardTrack.js','lib/r6ForwardEvidence.js','lib/r6ForwardReturns.js']){
 const code=fs.readFileSync(source,'utf8');
 assert.doesNotMatch(code,/createC1AccountHandler|prepareC1AccountExecution|recordC1|encodeC1WeeklyAccount|\/api\/c1-account|updateBrokerageCash|createC1WeeklyContext/);
}

// December 24 is a regular shortened session. Christmas and New Year's Day
// are closed, so the five-session phase reaches the December 28 close.
assert.equal(calendar.isUsMarketSessionDay('2026-12-24'),true);
assert.equal(calendar.marketSessionCloseMinutes('2026-12-24'),780);
assert.equal(calendar.isUsMarketSessionDay('2026-12-25'),false);
assert.equal(calendar.isUsMarketSessionDay('2027-01-01'),false);
assert.equal(calendar.isUsMarketSessionDay('2026-12-28'),true);
assert.equal(policy.c1R6SourceIndex('2026-12-28'),1000);
assert.equal(policy.c1R6ScheduledF('2026-12-28'),true);
assert.equal(account.nextC1PolicySession('2026-12-28'),'2026-12-29');
assert.equal(policy.c1R6Activation('2026-12-29').sourceDate,'2026-12-28');
assert.equal(policy.c1R6Activation('2026-12-29').brokerExecutionAuthorized,false);
assert.equal(policy.c1R6ScheduledF('2027-01-05'),true);
assert.equal(policy.c1R6SourceIndex('2027-01-05'),1005);
assert.equal(account.nextC1PolicySession('2027-01-05'),'2027-01-06');
assert.deepEqual(JSON.parse(JSON.stringify(account.c1StockCooldownExpiry('2026-12-14',15))),{
 expiresAfterSession:'2027-01-06',resumesOn:'2027-01-07'
});

// Duplicate requested-symbol rows were previously collapsed by Map's
// last-write-wins behavior. Equal duplicates remain ambiguous and conflicting
// ones could hide a changed open. Both now fail closed.
const unique=provider.indexC1OpeningQuoteRows([
 {symbol:'SN',open:100,price:100.5,timestamp:1},{symbol:'ACN',open:50,price:50.2,timestamp:1}
],['SN','ACN']);
assert.equal(unique.get('SN').open,100);
assert.throws(()=>provider.indexC1OpeningQuoteRows([
 {symbol:'SN',open:100,price:100.5,timestamp:1},{symbol:'SN',open:100,price:100.5,timestamp:1}
],['SN']),/Duplicate opening quote for SN/);
assert.throws(()=>provider.indexC1OpeningQuoteRows([
 {symbol:'SN',open:100,price:100.5,timestamp:1},{symbol:'SN',open:101,price:102,timestamp:2}
],['SN']),/Duplicate opening quote for SN/);

const members=[{symbol:'SN',sector:'Consumer Discretionary'},{symbol:'ACN',sector:'Information Technology'}];
const baseline={date:'2026-12-28',universeSymbols:['ACN','SN'],prices:[
 {symbol:'SN',close:99},{symbol:'ACN',close:49}
],positionSignals:[{symbol:'SN',sector:'Consumer Discretionary'},{symbol:'ACN',sector:'Information Technology'}]};
const quote=(symbol,open,price,stamp)=>({symbol,open,price,dayHigh:Math.max(open,price),dayLow:Math.min(open,price),volume:10000,timestamp:stamp});
const stamp=Date.parse('2026-12-29T14:30:30.000Z')/1000;
const observations={SN:{quote:quote('SN',100,100.5,stamp),anchor:{date:baseline.date,close:99}},
 ACN:{quote:quote('ACN',50,50.2,stamp),anchor:{date:baseline.date,close:49}}};
const valid=weeklyProvider.validateC1OpeningObservations({baseline,symbols:['SN','ACN'],membersBefore:members,membersAfter:members,
 observations,now:new Date('2026-12-29T14:31:30.000Z')});
assert.equal(valid.prices.find(row=>row.symbol==='SN').open,100,'Observed opening price is preserved');
assert.equal(valid.prices.find(row=>row.symbol==='SN').observedPrice,100.5,'Current quote remains distinct from the opening print');
assert.equal(valid.nativeQuotes.find(row=>row.symbol==='SN').open,100,'Native opening print is separate from adjusted prior close');
assert.equal(baseline.prices.find(row=>row.symbol==='SN').close,99,'Adjusted prior close remains unchanged');
assert.throws(()=>weeklyProvider.validateC1OpeningObservations({baseline,symbols:['SN','ACN'],membersBefore:members,membersAfter:members,
 observations,now:new Date('2026-12-29T14:32:31.000Z')}),/Fresh opening quote missing for SN/,'Quote older than 120 seconds is rejected');
assert.throws(()=>weeklyProvider.validateC1OpeningObservations({baseline,symbols:['SN','ACN'],membersBefore:members,membersAfter:members,
 observations:{...observations,SN:{...observations.SN,anchor:{date:baseline.date,close:99.5}}},now:new Date('2026-12-29T14:31:30.000Z')}),
 /Adjusted account price basis changed for SN/,'Unconfirmed adjusted anchor movement is rejected');

// The exact earnings conflict from a moved ACN report date is synthetic. A
// consistent revised date blocks new capital. Conflicting old/new dates for
// one fiscal period become unverified and remain fail-closed.
const NativeDate=Date,originalFetch=global.fetch;
const frozenAt=NativeDate.parse('2026-10-22T15:00:00.000Z');
async function eventReview(earnings){
 let epoch=frozenAt;
 class FrozenDate extends NativeDate{constructor(...args){super(...(args.length?args:[epoch]));}static now(){return epoch;}}
 const feeds={EARNINGS:earnings,MERGERS:[],NEWS:[],MACRO:[]};
 const fetcher=async raw=>{
  const url=new URL(raw),endpoint=url.pathname.split('/stable/')[1];
  const kind=endpoint==='earnings-calendar'?'EARNINGS':endpoint==='mergers-acquisitions-latest'?'MERGERS':
   endpoint==='news/stock'?'NEWS':endpoint==='economic-calendar'?'MACRO':null;
  assert(kind,'Unexpected synthetic event endpoint');
  let value=feeds[kind];
  if(kind==='EARNINGS'&&Array.isArray(value))value=value.filter(row=>row.date>=url.searchParams.get('from')&&row.date<=url.searchParams.get('to'));
  return new Response(JSON.stringify(value));
 };
 globalThis.__screenerEventRiskCacheV2?.clear();globalThis.__screenerEventRiskInflightV2?.clear();globalThis.__screenerEventRiskCooldownV2?.clear();
 global.Date=FrozenDate;global.fetch=fetcher;
 try{const eventModules=createResearchModuleLoader(process.cwd());
  return await eventModules.load('lib/eventRisk.js').fetchEventRiskMap(['ACN'],{apiKey:'synthetic-r6-event-test',fetcher,deadlineMs:epoch+30000});}
 finally{global.Date=NativeDate;global.fetch=originalFetch;}
}
const currentEvidence=modules.load('lib/c1CurrentEventEvidence.js');
(async()=>{
 try{
  const moved=await eventReview([{symbol:'ACN',date:'2026-10-24',fiscalYear:2026,fiscalPeriod:'Q3'}]);
  const blocked=moved.get('ACN');
  if(blocked.eventVerification.state!=='VERIFIED_BLOCKED')console.error('Synthetic ACN event result',JSON.stringify(blocked));
  assert.equal(blocked.eventVerification.state,'VERIFIED_BLOCKED');
  assert.equal(blocked.blockNewCapital,true);
  assert.equal(currentEvidence.readC1CurrentEventEvidence(blocked,new NativeDate(frozenAt)),'VERIFIED_BLOCKED');

  const conflict=await eventReview([
   {symbol:'ACN',date:'2026-10-23',fiscalYear:2026,fiscalPeriod:'Q3'},
   {symbol:'ACN',date:'2026-10-24',fiscalYear:2026,fiscalPeriod:'Q3'}
  ]);
  const uncertain=conflict.get('ACN');
  assert.equal(uncertain.eventVerification.state,'UNVERIFIED');
  assert(uncertain.eventVerification.reasons.includes('EARNINGS_CONTRADICTORY_RESPONSE'));
  assert.equal(uncertain.blockNewCapital,true);
  assert.equal(currentEvidence.readC1CurrentEventEvidence(uncertain,new NativeDate(frozenAt)),'UNVERIFIED');
  console.log('PASS: Production cron scope, holiday/early-close cadence, cooldown, duplicate/stale quote rejection, native-vs-adjusted prices and ACN rescheduled-earnings failure cases.');
 }catch(error){console.error(error.stack);process.exitCode=1;}
})();
