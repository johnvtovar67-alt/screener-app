const assert=require('node:assert/strict');
const {createResearchModuleLoader}=require('./research-module-loader.cjs');
const {createFirstSourceFixture}=require('./fixtures/c1-r6-first-source.cjs');
(async()=>{
 const {original,loader}=createFirstSourceFixture(),date='2026-12-15',now=new Date(date+'T21:32:00Z');
 const from=new Date(Date.parse(date+'T12:00:00Z')-550*86400000).toISOString().slice(0,10);
 const dates=loader.load('lib/c1WeeklySource.js').c1WeeklySourceCalendar(from,date),prior=dates.at(-2);
 const NormalDate=Date;let tick=now.getTime(),collect;
 try{
  global.Date=class extends NormalDate{constructor(...args){super(...(args.length?args:[now.getTime()]));}static now(){tick+=320;return tick;}};
  collect=createResearchModuleLoader().load('lib/c1LiveInputProvider.js').collectC1LiveInput;
 }finally{global.Date=NormalDate;}
 const attempts=new Map();let membership=0;
 const fetcher=async raw=>{
  const u=new URL(raw),symbol=u.searchParams.get('symbol');
  if(u.pathname.endsWith('/sp500-constituent')){membership++;return Response.json(original.members);}
  const short=u.searchParams.get('from')===prior;
  const n=short?0:(attempts.get(symbol)||0)+1;if(!short)attempts.set(symbol,n);
  if(symbol==='T3'&&n===1)return new Response('',{status:404});
  const history=original.histories[symbol],map=new Map(history.map(row=>[row.date,row]));
  const rows=(short?[prior,date]:dates).map(day=>{const bar=map.get(day)||history.at(-1);return {symbol,date:day,adjOpen:bar.open,adjHigh:bar.high,adjLow:bar.low,adjClose:bar.close,volume:bar.volume};});
  if(!short&&(symbol==='T9'||symbol==='T20')&&n===1)rows.pop();
  if(!short&&symbol==='T20'&&n===2)rows[10].volume+=1; // conflicting verified observation
  if(!short&&symbol==='T8')rows.push({...rows.at(-2)}); // remains invalid
  if(!short&&symbol==='T7'&&n===1)rows[20].adjHigh=.01; // first malformed bar not trusted
  return Response.json(rows);
 };
 const result=await collect({universe:'sp500',now,fetcher,apiKey:'offline',budgetMs:5000000});
 assert.equal(membership,2);
 const retry=Object.fromEntries(result.sourceReceipt.memberHistoryRetries.map(r=>[r.symbol,r.status]));
 assert.deepEqual(retry,{T20:'CONFLICT_WITH_VERIFIED_FIRST_RESPONSE',T3:'RECOVERED',T7:'RECOVERED',T8:'UNVERIFIED',T9:'RECOVERED'});
 assert.deepEqual(Array.from(result.memberHistoryIssues,r=>r.symbol).sort(),['T20','T8']);
 for(const symbol of ['T3','T7','T9'])assert(result.session.universeEvidence.supportedSymbols.includes(symbol));
 for(const symbol of ['T20','T8'])assert(!result.session.universeEvidence.supportedSymbols.includes(symbol));
 for(const [symbol,count] of attempts)assert.equal(count,Object.hasOwn(retry,symbol)?2:1);
 for(const symbol of ['SPY','QQQ'])assert.equal(attempts.get(symbol),1);
 assert.equal(result.weeklySupplement.intendedMembers.length,500);
 console.log('PASS: bounded prospective full-window retry recovers transient history, rejects conflicting or malformed repeats, preserves benchmark and membership controls.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
