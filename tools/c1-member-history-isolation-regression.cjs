// Run the real scheduled collector and dated book with synthetic provider rows.
// The ordinary shared account request is also exercised in the off-cycle test.
const assert = require('node:assert/strict');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const {createFirstSourceFixture} = require('./fixtures/c1-r6-first-source.cjs');

(async () => {
  const {original, loader} = createFirstSourceFixture();
  const {c1WeeklySourceCalendar} = loader.load('lib/c1WeeklySource.js');
  const {buildC1StockScreenSnapshot} = loader.load('lib/c1StockClassification.js');
  const {acceptC1DatedInput} = loader.load('lib/c1DatedBook.js');
  const date = '2026-12-01', prior = original.date, now = new Date(date + 'T21:32:00Z');
  const from = new Date(Date.parse(date + 'T12:00:00Z') - 550 * 86400000).toISOString().slice(0,10);
  const dates = c1WeeklySourceCalendar(from,date);
  const canon = value => JSON.parse(JSON.stringify(value));
  let tick = now.getTime();
  const NormalDate = Date;
  let collect;
  try {
    global.Date = class extends NormalDate {
      constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
      static now() { tick += 320; return tick; }
    };
    collect = createResearchModuleLoader().load('lib/c1LiveInputProvider.js').collectC1LiveInput;
  } finally { global.Date = NormalDate; }

  let failure = 'member', membershipReads = 0;
  const fetcher = async raw => {
    const url = new URL(raw), symbol = url.searchParams.get('symbol');
    if (url.pathname.endsWith('/sp500-constituent')) {
      membershipReads++;
      return Response.json(original.members);
    }
    assert.equal(url.pathname.split('/').at(-1),'dividend-adjusted');
    if (failure === 'auth') return new Response('',{status:403});
    if ((failure === 'outage' && !['SPY','QQQ'].includes(symbol)) ||
        (failure === 'member' && symbol === 'T3')) return new Response('',{status:404});
    const history = original.histories[symbol], byDate = new Map(history.map(row => [row.date,row]));
    const shortRequest = url.searchParams.get('from') === prior;
    const rows = (shortRequest ? [prior,date] : dates).map(day => {
      const bar = byDate.get(day) || (day === date ? history.at(-1) : history[0]);
      return {symbol,date:day,adjOpen:bar.open,adjHigh:bar.high,adjLow:bar.low,adjClose:bar.close,volume:bar.volume};
    });
    if (failure === 'member' && symbol === 'T20') rows[20].adjHigh = .01; // Older bad bar, holding still priced.
    if (failure === 'member' && symbol === 'T7') rows.at(-1).adjHigh = .01;
    if (failure === 'member' && symbol === 'T9' && !shortRequest) rows.at(-1).adjHigh = .01;
    if (failure === 'member' && symbol === 'T8') rows.push({...rows.at(-2),adjClose:0});
    if (failure === 'benchmark' && symbol === 'SPY') rows[20].adjHigh = .01;
    return Response.json(rows);
  };
  const run = () => collect({universe:'sp500',now,fetcher,apiKey:'offline',budgetMs:5000000});
  const result = await run();
  assert.equal(membershipReads,2);
  const issues = Object.fromEntries(result.memberHistoryIssues.map(row => [row.symbol,canon(row.markDates)]));
  assert.deepEqual(issues,{T20:[prior,date],T3:[],T7:[prior],T8:[],T9:[prior,date]});
  const session = result.session, names = Object.keys(issues);
  assert.equal(session.universeSymbols.length,500);
  for (const symbol of names) {
    assert(session.universeSymbols.includes(symbol));
    assert(!session.positionSignals.concat(session.signals).some(row => row.symbol === symbol));
    assert.equal(session.prices.some(row => row.symbol === symbol),issues[symbol].includes(date));
    assert.equal(result.priorSessionPrices.closes[symbol] !== null,issues[symbol].includes(prior));
    assert.deepEqual(canon(result.priceEvidence.rows.filter(row => row.symbol === symbol).map(row => row.date)),issues[symbol]);
    assert.equal(result.weeklySupplement.formation.facts[symbol].available,false);
  }
  assert.equal(result.weeklySupplement.intendedMembers.length,500);
  const snapshot = buildC1StockScreenSnapshot(session,now,[session]);
  assert.equal(snapshot.scan.complete,true);
  assert.deepEqual(canon(snapshot.scan.isolatedHistorySymbols).sort(),names.sort());
  assert(snapshot.candidates.length);
  assert(snapshot.candidates.every(row => !names.includes(row.symbol)));
  const damaged = structuredClone(session);
  damaged.universeEvidence.exclusions[0].sourceSessionDate=prior;
  assert.equal(buildC1StockScreenSnapshot(damaged,now,[damaged]).scan.complete,false);
  const book = acceptC1DatedInput(original.book,result,now);
  assert.equal(book.model.sessions.at(-1).date,date);
  assert(result.sourceReceipt.markResponseHashes.T9);
  const savedBar=original.histories.T7.at(-1);
  const privateBook=loader.load('lib/c1AccountInput.js').c1AccountBook(book,{contract:'c1-held-price-coverage-v1',sourceSessionDate:date,rows:[
    {symbol:'T7',status:'verified',date,price:{...savedBar,symbol:'T7',date},source:{provider:'FMP',endpoint:'historical-price-eod/dividend-adjusted',observedAt:now.toISOString()}}
  ]});
  const privateSession=privateBook.model.sessions.at(-1);
  assert(privateSession.prices.some(row=>row.symbol==='T7'));
  assert(buildC1StockScreenSnapshot(privateSession,now,[privateSession]).scan.complete);
  assert(!privateSession.positionSignals.some(row=>row.symbol==='T7'));
  const forged = structuredClone(result);
  forged.sourceReceipt.memberHistoryIssues = [];
  assert.throws(() => acceptC1DatedInput(original.book,forged,now),/reconciliation/);
  for (const key of ['benchmark','outage','auth']) {
    failure=key;
    await assert.rejects(run,key==='auth'?/HTTP 403/:key==='outage'?/membership count/:/SPY/);
  }
  console.log('PASS: 500-member scheduled source, bad held history, missing latest/prior bars, duplicate row and single-symbol HTTP failure. Dated book advances, verified peers rank, benchmarks and shared outages fail closed.');
})().catch(error => {console.error(error);process.exitCode=1;});
