import assert from 'node:assert/strict';
import {forwardReturns} from '../lib/r6ForwardReturns.js';
const sessions = ['2026-12-24','2026-12-28','2026-12-29','2026-12-30'];
const [first,second,third,last] = sessions;
const prices = (...ns) => Object.fromEntries(sessions.map((s,i)=>[s,ns[i]]));
const bars = {AAA:prices(50,100,110,70), BBB:prices(100,100,90,100),
  SPY:prices(50,50,49,51), QQQ:prices(100,101,102,103)};
const event = (id,kind,symbol,benchmarkDate,extra={}) => ({id,kind,symbol,date:benchmarkDate,
  benchmarkDate,status:'issued',...extra});
const buy = event('A','buy','AAA',second,{date:first,proposalId:'A'});
const entry2 = event('B','buy','BBB',second);
const sell = event('C','sell','AAA',third,{action:'exit'});
const events = [
  event('T','target','AAA',first), event('F','fill','AAA',first,{status:'recorded'}),
  event('P','buy','BBB',first,{status:'projected'}), event('Z','blocked','AAA',first),
  buy, {...buy}, {...buy,id:'A2'}, {...buy,id:'S',proposalId:'A3'}, entry2,
  event('C1','conditional','BBB',second), event('C2','sell','BBB',second,{action:'reduce'}),
  sell, event('D','sell','BBB',third), event('E','buy','AAA',third)
];
const input = {events,bars,sessions,asOf:last};
const original = structuredClone(input);
const {portfolio:p,rows,gaps,issues} = forwardReturns(input);
const row = id => rows.find(x=>x.id===id);
const close = (n,x) => assert.ok(Math.abs(n-x)<1e-9, n+' vs '+x);
assert.deepEqual(input,original);
assert.deepEqual(gaps,[]);
assert.deepEqual(issues,[]);
assert.equal(rows.length,events.length-1);
assert.equal(row('A').modelAction,'enter');
assert.equal(row('A2').modelAction,'duplicate-proposal');
assert.equal(row('S').modelAction,'already-open');
assert.equal(row('E').modelAction,'same-close-exit');
assert.equal(row('A').from,second);
assert.equal(row('A').through,third);
close(row('A').returnPct,10);
close(row('A').excessSpyPct,12);
close(row('A').excessQqqPct,10 - 100/101);
close(row('C').returnPct,(70/110-1)*100);
for (const id of ['T','F','P','Z','C1','C2']) assert.equal(row(id).modelAction,'observation-only');
assert.equal(row('F').status,'recorded-fill');
close(row('Z').returnPct,40);
assert.equal(p.completed,2);
assert.equal(p.winRatePct,50);
assert.deepEqual(p.open,[]);
const fee = (1-.0012)/(1+.0012);
close(p.returnPct,(fee-1)*100/3);
close(p.drawdownPct,p.returnPct);
close(p.spyPct,2);
close(p.qqqPct,3);
close(p.spyDrawdownPct,-2);
close(p.cashPct,100);
close(p.expectancyPct,(fee-1)*100);
close(p.profitFactor,(fee*1.1-1)/(1-fee*.9));
const run = (events,more={}) => forwardReturns({...input,events,...more});
assert.equal(run([]).portfolio,null);
assert.equal(run([event('H','target','AAA',first)]).portfolio,null);
assert.equal(run([event('H','buy','AAA','2026-12-31')]).rows[0].status,'pending');
assert.equal(run([event('H','buy','AAA',null)]).rows[0].status,'unverified');
assert.equal(run([{...buy,benchmarkDate:first,date:third}]).portfolio,null);
assert.equal(run([buy,{...buy,symbol:'BBB'}]).portfolio,null);
assert.equal(run([buy],{sessions:[second,first,third,last]}).portfolio,null);
const open = run([buy]);
assert.deepEqual(open.portfolio.open,['AAA']);
assert.equal(open.portfolio.profitFactor,null);
assert.equal(open.portfolio.expectancyPct,null);
assert.equal(open.portfolio.winRatePct,null);
close(open.portfolio.returnPct,(0.7/1.0012-1)*100/6);
const missing = run([buy],{bars:{...bars,AAA:prices(50,100,null,70)}});
assert.equal(missing.portfolio,null);
assert.equal(missing.rows[0].returnPct,null);
assert.deepEqual(missing.gaps,[{symbol:'AAA',date:third}]);
const benchmark = run([buy],{bars:{...bars,QQQ:prices(100,101,0,103)}});
assert.equal(benchmark.portfolio,null);
assert.deepEqual(benchmark.gaps,[{symbol:'QQQ',date:third}]);
const blocked = run([buy,event('X','blocked','X',third)]);
assert.deepEqual(blocked.gaps,[{symbol:'X',date:third},{symbol:'X',date:last}]);
assert.deepEqual(blocked.portfolio,open.portfolio);
const seven = [...'ABCDEFG'].map(s=>event(s,'buy',s,first));
const capped = run(seven,{bars:{...bars,...Object.fromEntries(seven.map(({symbol})=>[symbol,bars.AAA]))}});
assert.equal(capped.portfolio.open.length,6);
assert.equal(capped.rows[6].modelAction,'no-capacity');
console.log('PASS: forward signal and paper portfolio tests');
