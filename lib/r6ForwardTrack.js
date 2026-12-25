import {createHash} from 'node:crypto';
import {isUsMarketSessionDay, easternMarketClock, latestCompletedMarketSessionDay, marketSessionCloseMinutes} from './marketSession.js';
import {fetchFmpResponse,readFmpJsonResponse} from './fmpTransport.js';
import {forwardEvidence,changedProposals} from './r6ForwardEvidence.js';
import {forwardReturns} from './r6ForwardReturns.js';

export const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const DAY = 86400000;
const next = day => new Date(Date.parse(day) + DAY).toISOString().slice(0, 10);
export function firstClose(at, intended = '') {
  const t = easternMarketClock(at);
  if (!t) throw Error('Invalid observation');
  let day = t.key;
  if (t.minutes >= marketSessionCloseMinutes(day)) day = next(day);
  if (intended > day) day = intended;
  while (!isUsMarketSessionDay(day)) day = next(day);
  return day;
}
export function calendar(from, to) {
  const out = [];
  for (let d = from; d <= to; d = next(d)) if (isUsMarketSessionDay(d)) out.push(d);
  return out;
}

// Run on a decorated, successfully served response only. Account-only evidence
// never fabricates a response, an order that was seen or a prospective signal.
export function capture(view, observedAt) {
  const review = view?.manualRecommendations;
  const ready = review?.status === 'ready' && Array.isArray(review.orders);
  const session = ready && /^20\d\d-\d\d-\d\d$/.test(review.date) && isUsMarketSessionDay(review.date)
    ? review.date : null;
  const events = forwardEvidence({view});
  const actualDate = easternMarketClock(observedAt).key;
  return {observedAt, actualDate, session, events};
}

export async function adjustedBars(symbol, from, to, apiKey, request = fetch) {
  if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || !apiKey) throw Error('Missing market inputs');
  const provider = symbol.replaceAll('.', '-');
  const query = new URLSearchParams({symbol:provider, from, to, apikey:apiKey});
  const response = await fetchFmpResponse('https://financialmodelingprep.com/stable/historical-price-eod/dividend-adjusted?' + query,
    {cache:'no-store', redirect:'error', signal:AbortSignal.timeout(9000)}, {fetcher:request});
  if (!response.ok) throw Error('Provider failure');
  const data = await readFmpJsonResponse(response);
  const rows = Array.isArray(data) ? data : data?.historical;
  if (!Array.isArray(rows) || !rows.length ||
      (data?.symbol && data.symbol.replaceAll('.', '-') !== provider)) throw Error('No adjusted history');
  const bars = {};
  for (const row of rows) {
    const value = row?.adjClose ?? row?.adjustedClose;
    if ((row?.symbol ?? data?.symbol)?.replaceAll('.', '-') !== provider ||
        (row.adjClose != null && row.adjustedClose != null && row.adjClose !== row.adjustedClose) || !/^20\d\d-\d\d-\d\d$/.test(row.date) ||
        !Number.isFinite(value) || value <= 0 || Object.hasOwn(bars, row.date) ||
        !isUsMarketSessionDay(row.date) || row.date < from || row.date > to) throw Error('Unverified adjusted bar');
    bars[row.date] = value;
  }
  return bars;
}

export async function pool(values, work, width = 5) {
  let i = 0;
  const out = [];
  await Promise.all(Array.from({length:Math.min(width, values.length)}, async () => {
    while (i < values.length) {
      const j = i++;
      out[j] = await work(values[j]);
    }
  }));
  return out;
}

export function consolidate(previous, captures, saved, now) {
  const issued = new Map(), historical = new Map(), observed = new Set(previous?.observedSessions);
  const problems = new Set((previous?.problems||[]).filter(code=>code==='CONFLICTING_RECORD'));
  const conflicts = (prior,e) => ['symbol','date','kind','status','orderId','shares','side'].some(k=>prior[k]!==e[k]) ||
    (prior.role !== 'unknown' && e.role !== 'unknown' && prior.role !== e.role);
  const put = (map, e) => {
    const prior = map.get(e.id);
    if (!prior) { map.set(e.id,e); return; }
    if (conflicts(prior,e)) {
      problems.add('CONFLICTING_RECORD');
      return;
    }
    if (prior.role === 'unknown' && e.role !== 'unknown') prior.role = e.role;
    if (e.observedAt < prior.observedAt) Object.assign(prior,{observedAt:e.observedAt,benchmarkDate:e.benchmarkDate});
  };
  for (const e of previous?.events || []) put(issued,{...e});
  for (const e of previous?.recovered || []) put(historical,{...e});
  let trackingSince = previous?.trackingSince || firstClose(now);
  for (const snapshot of captures.sort((a,b) => a.observedAt.localeCompare(b.observedAt))) {
    const {session, observedAt, actualDate, events} = snapshot;
    if (observedAt > now || actualDate !== easternMarketClock(observedAt).key) throw Error('Invalid capture time');
    const start = firstClose(observedAt);
    if (start < trackingSince) trackingSince = start;
    if (session && actualDate === session) observed.add(session);
    const changes = session && actualDate === session ? changedProposals([...issued.values()].filter(e=>e.observedAt<=observedAt),events,session) : [];
    for (const e of [...events, ...changes]) {
      if (e.date < actualDate) {
        if (!issued.has(e.id)) put(historical,{...e,observedAt});
        continue;
      }
      // A delayed, validated response may arrive after the account-only
      // copy. Only its own original response time qualifies the signal.
      const prior = historical.get(e.id);
      if (prior && conflicts(prior,e)) { problems.add('CONFLICTING_RECORD'); continue; }
      historical.delete(e.id);
      put(issued,{...e,role:e.role==='unknown' && prior ? prior.role : e.role,
        observedAt,benchmarkDate:firstClose(observedAt,e.date)});
    }
  }
  const version = e => JSON.stringify([e.proposalId,e.orderId,e.shares,e.triggerPrice||null]);
  const versions = new Set([...issued.values()].filter(e=>e.status==='issued').map(version));
  for (const e of saved) {
    if (e.status === 'projected' && versions.has(version(e))) continue;
    if (issued.has(e.id)) {
      put(issued,{...e, observedAt:now, benchmarkDate:firstClose(now,e.date)});
      continue;
    }
    // A durable target observed before its opening is prospective. A past
    // instruction found only in the saved ledger remains retrospective.
    if ((e.kind === 'target' && e.date > easternMarketClock(now).key || e.kind === 'fill' && e.date >= trackingSince) && !historical.has(e.id)) {
      put(issued,{...e,observedAt:now,benchmarkDate:firstClose(now,e.date)});
    } else {
      put(historical,{...e,observedAt:now});
    }
  }
  if ([...historical.values()].some(e=>e.status==='issued' && e.date>=trackingSince && !versions.has(version(e))))
    problems.add('ISSUED_ONLY_IN_LEDGER');
  const events = [...issued.values()].sort((a,b)=>a.observedAt.localeCompare(b.observedAt)||a.id.localeCompare(b.id));
  const recovered = [...historical.values()].filter(e=>!versions.has(version(e)) || !['issued','projected'].includes(e.status)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  return {events, recovered, trackingSince, observedSessions:[...observed].sort(), problems:[...problems]};
}

export async function buildReport({previous, captures, saved, now, getBars, failures = []}) {
  const asOf = latestCompletedMarketSessionDay(now);
  const state = consolidate(previous, captures, saved, now);
  const {trackingSince, events, observedSessions, recovered} = state;
  const expected = calendar(trackingSince, asOf);
  const collected = new Set(previous?.collectedSessions);
  if (trackingSince <= asOf && !failures.length) collected.add(asOf);
  const missingSessions = expected.filter(d=>!collected.has(d));
  const unobservedSessions = expected.filter(d=>!observedSessions.includes(d));
  const problems = [...new Set([...state.problems, ...failures])];
  const historical = recovered.filter(e=>e.date<=asOf && e.kind !== 'fill').map(e=>({...e,benchmarkDate:e.date}));
  const from = [asOf,trackingSince,...historical.map(e=>e.date)].sort()[0];
  const symbols = [...new Set(['SPY','QQQ', ...[...events,...historical]
    .filter(e=>e.kind!=='fill' && e.benchmarkDate<=asOf).map(e=>e.symbol)])];
  const bars = {};
  await pool(symbols, async symbol => {
    try { bars[symbol] = await getBars(symbol,from,asOf); }
    catch { problems.push('PROVIDER_UNAVAILABLE'); }
  });
  const result = forwardReturns({events, bars, sessions:expected.length?expected:[asOf], asOf});
  const hindsight = forwardReturns({events:historical,bars,sessions:calendar(from,asOf),asOf});
  // Missing closes are explicit even on days with zero selections.
  for (const symbol of ['SPY','QQQ']) if (!bars[symbol]?.[asOf]) problems.push('MISSING_BENCHMARK');
  if (problems.some(p=>['CONFLICTING_RECORD','ISSUED_ONLY_IN_LEDGER','ACCOUNT_UNAVAILABLE','CAPTURE_UNAVAILABLE'].includes(p))
      || missingSessions.length) result.portfolio = null;
  const recoveredRows = new Map(hindsight.rows.map(row=>[row.id,row]));
  return {contract:'r6-forward-report-v1', ...state, ...result, updatedAt:now,
    recovered:recovered.map(e=>({...e, retrospective:recoveredRows.get(e.id)||null})),
    historicalGaps:hindsight.gaps, problems:[...new Set(problems)], collectedSessions:[...collected].sort(),
    missingSessions, unobservedSessions, pending:false};
}
