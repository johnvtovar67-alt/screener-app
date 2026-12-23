// Existing accepted source -> new append-only certificate; invented prices only.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
require('tsx/cjs');
const loader={load:(file,from)=>from?require('node:module').createRequire(from)(file):require('../'+file)};
const {compileC1LiveInput}=loader.load('lib/c1LiveInput.js'),{acceptC1DatedInput}=loader.load('lib/c1DatedBook.js'),source=loader.load('lib/c1WeeklySource.js');
const clone=x=>JSON.parse(JSON.stringify(x)),hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const dates=loader.load('lib/c1WeeklySource.js').c1WeeklySourceCalendar('2025-05-26','2026-12-28'),date=dates.at(-1),observedAt='2026-12-28T22:00:00.000Z',now=new Date(observedAt);
const members=Array.from({length:500},(_,i)=>({symbol:'T'+i,name:'Invented '+i,sector:'Sector'+i%12}));
const histories=Object.fromEntries([...members.map(m=>m.symbol),'SPY','QQQ'].map((symbol,i)=>[symbol,dates.map((date,j)=>{const slope=symbol==='SPY'?.012:symbol==='QQQ'?.015:.05+i*.0001,close=100+j*slope;return {date,open:close-.01,low:close-.1,high:close+.1,close,volume:10000000,adjusted:true};})]));
const input=compileC1LiveInput({universe:'sp500',members,histories,observedAt,fromDate:dates[0],includeWeeklyPublicFacts:true});
input.sourceReceipt={provider:'FMP',membershipEndpoint:'sp500-constituent',membershipSha256:hash(members),membershipCheckedTwice:true,priceEndpoint:'historical-price-eod/dividend-adjusted',fromDate:dates[0],throughDate:date,priceResponsesSha256:hash(histories),compilerSource:'historicalSignalEvaluator.compilePointInTimeSignals'};
const evidence=Object.fromEntries(Object.entries(histories).map(([s,bars])=>[s,bars.slice(-2).map(b=>({symbol:s,...b}))]));
const nativeEvidence=Object.fromEntries(members.map(m=>{const b=histories[m.symbol].at(-1),rows=[{symbol:m.symbol,date,adjOpen:b.open,adjHigh:b.high,adjLow:b.low,adjClose:b.close,volume:b.volume}];return [m.symbol,{contract:'c1-fmp-native-F-eod-v1',provider:'FMP',endpoint:'historical-price-eod/non-split-adjusted',symbol:m.symbol,sourceDate:date,requestedFrom:date,requestedThrough:date,acquiredAt:observedAt,rows,rowsSHA256:hash(rows),responseSHA256:hash(rows)}];}));
const priorDate=dates.at(-2),priorAt=priorDate+'T19:30:00.000Z';
const priorHistories=Object.fromEntries(Object.entries(histories).map(([symbol,bars])=>[symbol,bars.slice(0,-1)]));
const priorInput=compileC1LiveInput({universe:'sp500',members,histories:priorHistories,observedAt:priorAt,fromDate:dates[0],includeWeeklyPublicFacts:true});
priorInput.sourceReceipt={...input.sourceReceipt,throughDate:priorDate,priceResponsesSha256:hash(priorHistories)};
const prior=acceptC1DatedInput(null,priorInput,new Date(priorAt));
input.priorSessionPrices={date:priorDate,closes:Object.fromEntries(prior.model.sessions.at(-1).prices.map(p=>[p.symbol,p.close]))};
const legacy=acceptC1DatedInput(prior,input,now),supplement=source.buildC1WeeklySourceSupplement({input,members,histories,priceEvidence:evidence,dates,sourceReceipt:input.sourceReceipt,nativeEvidence});
const updated=acceptC1DatedInput(legacy,{...input,weeklySupplement:supplement},now);

assert.equal(updated.weeklySourceCertificates.length,1);
module.exports={loader,book:updated,legacy,input,source,members,histories,nativeEvidence,date,observedAt};
