// Signal study only. The caller supplies the exchange calendar, the first eligible
// close from immutable capture time, and dividend-adjusted daily closes.
const slots = 6;
const cost = 12 / 10000;
const method = [
  'Gross signal returns start at the first regular close strictly after observation and no earlier than the scheduled date.',
  'An issued buy ends at the first subsequent issued exit/sell for that symbol. Other signals, including exit follow-up, run to the latest close.',
  'Separate hypothetical signal portfolio, not account performance or a reconstruction of R6 weights. Starts with 100 cash, no interest or leverage.',
  'Only issued buys and sells participate. One position per symbol, up to six names. Each new name gets up to 1/6 of NAV including 12 bp entry cost, limited by cash, in first-observed order.',
  'Exits precede entries. The first issued non-reduction sale in any sleeve closes the whole paper name at 12 bp cost. No same-close re-entry, adds or partial reductions.',
  'SPY, QQQ and securities use same-session dividend-adjusted closes. No interpolation. Excess is a percentage-point difference. Win rate and expectancy use closed positions. Profit factor uses their paper P&L.'
].join(' ');

const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const issued = e => e.status === 'issued' && (e.kind === 'buy' || e.kind === 'sell');
const exit = e => issued(e) && e.kind === 'sell' && e.action !== 'reduce';
const pct = x => 100 * x;
const change = (a, b) => pct(b / a - 1);
const empty = {returnPct:null, spyPct:null, qqqPct:null, excessSpyPct:null, excessQqqPct:null};

export function forwardReturns({events, bars, sessions, asOf}) {
  const issues = new Set(), gaps = new Map(), rows = [], byDate = new Map();
  const output = portfolio => ({asOf, method, rows, portfolio, gaps:[...gaps.values()], issues:[...issues]});
  if (!Array.isArray(events) || !Array.isArray(sessions) || !isDate(asOf)
      || sessions.some((d,i) => !isDate(d) || (i && d <= sessions[i-1])) || !sessions.includes(asOf)) {
    issues.add('INVALID_INPUT_OR_CALENDAR');
    return output(null);
  }
  const days = sessions.filter(d => d <= asOf);
  const valid = new Set(days);
  function quote(symbol, date) {
    const price = bars?.[symbol]?.[date];
    if (Number.isFinite(price) && price > 0) return price;
    gaps.set(symbol + ':' + date, {symbol, date});
    return null;
  }
  function comparison(value, from, through) {
    const spyPct = change(quote('SPY',from), quote('SPY',through));
    const qqqPct = change(quote('QQQ',from), quote('QQQ',through));
    return {returnPct:value, spyPct, qqqPct, excessSpyPct:value-spyPct, excessQqqPct:value-qqqPct};
  }
  const ids = new Map(), proposals = new Set(), sells = new Map();
  let incomplete = false;
  for (const e of events) {
    if (!e?.id) {
      issues.add('MISSING_EVENT_ID');
      incomplete = true;
      continue;
    }
    if (ids.has(e.id)) {
      const original = ids.get(e.id);
      if (['symbol','date','kind','status','action','benchmarkDate','proposalId'].some(k => original[k] !== e[k])) {
        issues.add('CONFLICTING_EVENT_ID');
        incomplete = true;
      }
      continue;
    }
    ids.set(e.id,e);
    const {id,symbol,kind,role,date,benchmarkDate:from,status} = e;
    const row = {id,symbol,kind,role,date,from:from || null,through:null,signalStatus:status,
      status:'unverified',modelAction:'observation-only',...empty};
    rows.push(row);
    if (kind === 'fill') {
      row.status = 'recorded-fill';
      continue;
    }
    const trade = issued(e) && e.action !== 'reduce' && e.action !== 'add';
    if (typeof symbol !== 'string' || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || !isDate(date) || !isDate(from) || from < date
        || (from <= asOf && !valid.has(from))) {
      issues.add('UNVERIFIED_SYMBOL_OR_SESSION');
      if (trade) incomplete = true;
      continue;
    }
    if (from > asOf) {
      row.status = 'pending';
      continue;
    }
    row.status = 'eligible';
    if (!trade) continue;
    if (e.proposalId && proposals.has(e.proposalId)) {
      row.modelAction = 'duplicate-proposal';
      continue;
    }
    if (e.proposalId) proposals.add(e.proposalId);
    if (!byDate.has(from)) byDate.set(from,[]);
    byDate.get(from).push({e,row});
    if (exit(e)) {
      if (!sells.has(symbol)) sells.set(symbol,[]);
      sells.get(symbol).push(from);
    }
  }

  // A gap in a blocked name affects that observation only. It need not
  // invalidate the portfolio, which checks its own actual exposures below.
  for (const r of rows) {
    if (r.status !== 'eligible') continue;
    const {symbol,from} = r;
    const ends = r.kind === 'buy' && r.signalStatus === 'issued' ? sells.get(symbol) : null;
    const through = ends?.find(d => d >= from) || asOf;
    r.through = through;
    r.status = 'measured';
    for (const d of days) {
      if (d < from || d > through) continue;
      for (const ticker of [symbol,'SPY','QQQ']) if (!quote(ticker,d)) r.status = 'missing-bars';
    }
    if (r.status === 'measured') Object.assign(r, comparison(change(quote(symbol,from),quote(symbol,through)),from,through));
  }
  // Check the full benchmark calendar even with no orders or holdings.
  const high = {SPY:0,QQQ:0}, dd = {SPY:0,QQQ:0};
  for (const d of days) {
    for (const ticker of ['SPY','QQQ']) {
      const p = quote(ticker,d);
      if (!p) { incomplete = true; continue; }
      high[ticker] = Math.max(high[ticker],p);
      dd[ticker] = Math.min(dd[ticker],change(high[ticker],p));
    }
  }
  if (incomplete) issues.add('INCOMPLETE_MODEL_PATH');
  if (incomplete || !byDate.size) return output(null);
  const from = days[0], open = new Map(), closed = [];
  let cash = 100, peak = 100, nav = 100, drawdownPct = 0;
  for (const d of days) {
    const group = byDate.get(d) || [];
    const exiting = new Set();
    for (const {e,row} of group) {
      if (!exit(e)) continue;
      const symbol = e.symbol, position = open.get(symbol);
      exiting.add(symbol);
      if (!position) { row.modelAction = 'no-paper-position'; continue; }
      const p = quote(symbol,d);
      if (!p) { incomplete = true; continue; }
      const net = p * position.units * (1-cost);
      cash += net;
      closed.push({symbol,from:position.from,through:d,pnl:net-position.basis,returnPct:change(position.basis,net)});
      open.delete(symbol);
      row.modelAction = 'exit';
    }
    nav = cash;
    for (const [symbol,position] of open) {
      const p = quote(symbol,d);
      if (!p) incomplete = true;
      else nav += position.units * p;
    }
    if (incomplete) break;
    const budget = nav / slots;
    for (const {e,row} of group) {
      if (e.kind !== 'buy') continue;
      const symbol = e.symbol;
      if (exiting.has(symbol)) row.modelAction = 'same-close-exit';
      else if (open.has(symbol)) row.modelAction = 'already-open';
      else if (open.size >= slots || cash <= 1e-10) row.modelAction = 'no-capacity';
      else {
        const basis = Math.min(cash,budget), p = quote(symbol,d);
        if (!p) { incomplete = true; break; }
        const units = basis / (1 + cost) / p;
        cash -= basis;
        nav -= basis - units*p;
        open.set(symbol,{from:d,basis,units});
        row.modelAction = 'enter';
      }
    }
    if (incomplete) break;
    peak = Math.max(peak,nav);
    drawdownPct = Math.min(drawdownPct,change(peak,nav));
  }
  if (incomplete) {
    issues.add('INCOMPLETE_MODEL_PATH');
    return output(null);
  }
  const wins = closed.filter(c => c.pnl > 0), losses = closed.filter(c => c.pnl < 0);
  const total = xs => xs.reduce((sum,c) => sum+c.pnl,0);
  return output({from,through:asOf,...comparison(change(100,nav),from,asOf),drawdownPct,
    spyDrawdownPct:dd.SPY,qqqDrawdownPct:dd.QQQ,cashPct:pct(cash/nav),open:[...open.keys()],
    completed:closed.length,closed,winRatePct:closed.length ? pct(wins.length/closed.length) : null,
    expectancyPct:closed.length ? closed.reduce((sum,c) => sum+c.returnPct,0)/closed.length : null,
    profitFactor:losses.length ? total(wins)/-total(losses) : null});
}
