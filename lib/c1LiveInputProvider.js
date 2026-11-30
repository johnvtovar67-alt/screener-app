import {fetchFmpResponse,readFmpJsonResponse,fmpApiKey} from './fmpTransport';
import { createHash } from 'node:crypto';
import { normalizeHistoricalBars } from './fmpPriceBars';
import { compileC1LiveInput, c1LiveMembers, C1_LIVE_UNIVERSES, buildC1PriorSessionPrices, c1SourcePriceEvidence } from './c1LiveInput';
import { latestCompletedMarketSessionDay } from './marketSession';
import {buildC1WeeklySourceSupplement,c1WeeklySourceCalendar} from './c1WeeklySource';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Read-only acquisition, separate from every frozen research checkpoint and
// production portfolio. The deadline and concurrency limit bound a manual check.
export async function collectC1LiveInput({ universe = 'nasdaq', now = new Date(), fetcher = fetch,
  apiKey = fmpApiKey({allowLegacy:true}), budgetMs = 100000 } = {}) {
  const spec = Object.hasOwn(C1_LIVE_UNIVERSES, universe) && C1_LIVE_UNIVERSES[universe];
  if (!spec) throw new Error('Select a tested index universe: nasdaq or sp500');
  if (!apiKey) throw new Error('Market data provider is not configured');
  const through = latestCompletedMarketSessionDay(now);
  const fromDate = new Date(Date.parse(through + 'T12:00:00Z') - 550 * 86400000).toISOString().slice(0, 10);
  const deadline = Date.now() + budgetMs;
  let nextStart = 0, slot = Promise.resolve(), failed = false;
  async function request(endpoint, params = {}) {
    const previous = slot;
    let release;
    slot = new Promise(resolve => { release = resolve; });
    await previous;
    try {
      const delay = Math.max(0, nextStart - Date.now());
      if (Date.now() + delay >= deadline || failed) throw new Error('Live input acquisition stopped before completion');
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      nextStart = Date.now() + 300;
    } finally { release(); }
    const query = new URLSearchParams({ ...params, apikey: apiKey });
    // Never echo a provider URL/body: either can contain a credential.
    let response;
    try { response = await fetchFmpResponse('https://financialmodelingprep.com/stable/' + endpoint + '?' + query,
      { cache: 'no-store', signal: AbortSignal.timeout(Math.max(1, Math.min(15000, deadline - Date.now()))) },{fetcher}); }
    catch { failed = true; throw new Error('Market data provider request failed or timed out'); }
    if (!response.ok) { failed = true; throw new Error('Market data provider returned HTTP ' + response.status); }
    let body;
    try { body = await readFmpJsonResponse(response); }
    catch { failed = true; throw new Error('Market data provider returned invalid JSON'); }
    const rows = Array.isArray(body) ? body : body?.historical;
    if (!Array.isArray(rows) || !rows.length) { failed = true; throw new Error('Market data provider returned an empty or invalid result'); }
    return rows;
  }
  const members = c1LiveMembers(universe, await request(spec.endpoint));
  const histories = {}, rawHashes = {}, priceEvidence = {};
  const symbols = [...members.map(row => row.symbol), 'SPY', 'QQQ'];
  let cursor = 0;
  const workers = Array.from({ length: 3 }, async () => {
    while (cursor < symbols.length && !failed) {
      const symbol = symbols[cursor++];
      try {
        const rows = await request('historical-price-eod/dividend-adjusted', { symbol, from: fromDate, to: through });
        const inRange = rows.filter(row => row.date >= fromDate && row.date <= through);
        const bars = normalizeHistoricalBars(inRange, { sourceAdjusted: true });
        if (bars.length !== inRange.length) throw new Error('Provider returned malformed price rows for ' + symbol);
        histories[symbol] = bars;
        rawHashes[symbol] = digest(inRange);
        priceEvidence[symbol] = c1SourcePriceEvidence(symbol, inRange);
      } catch (error) { failed = true; throw error; }
    }
  });
  const settled = await Promise.allSettled(workers);
  const rejection = settled.find(result => result.status === 'rejected');
  if (rejection) throw rejection.reason;
  const after = c1LiveMembers(universe, await request(spec.endpoint));
  if (JSON.stringify(after) !== JSON.stringify(members)) throw new Error('Index membership or sectors changed during collection');
  const observedAt = new Date().toISOString();
  if (latestCompletedMarketSessionDay(new Date(observedAt)) !== through)
    throw new Error('A new market session completed during collection; repeat the check');
  // A provider can occasionally lag one constituent's completed EOD row. Do not
  // let that one symbol hold the entire verified daily screen stale. Benchmarks
  // remain mandatory; only current index constituents may be quarantined.
  const missingCurrent = members.filter(row => histories[row.symbol]?.at(-1)?.date !== through);
  const missingBenchmarks = ['SPY', 'QQQ'].filter(symbol => histories[symbol]?.at(-1)?.date !== through);
  if (missingBenchmarks.length) throw new Error('Current completed price is missing for ' + missingBenchmarks[0]);
  const excluded = new Set(missingCurrent.map(row => row.symbol));
  const activeMembers = members.filter(row => !excluded.has(row.symbol));
  if (activeMembers.length < spec.minimum - 5)
    throw new Error('Index membership count is outside the declared range');
  const input = compileC1LiveInput({ universe, members: activeMembers, histories, observedAt, fromDate,includeWeeklyPublicFacts:universe==='sp500'&&observedAt>='2026-11-30' });
  const activeSymbols = [...activeMembers.map(row => row.symbol), 'SPY', 'QQQ'];
  const previousDate = histories.SPY.at(-2)?.date;
  const priorSessionPrices = buildC1PriorSessionPrices(histories, activeSymbols, previousDate);
  const sourceReceipt={ provider: 'FMP', membershipEndpoint: spec.endpoint,
    membershipSha256: digest(members), membershipCheckedTwice: true,
    priceEndpoint: 'historical-price-eod/dividend-adjusted', fromDate, throughDate: through,
    priceResponsesSha256: digest(Object.fromEntries(Object.entries(rawHashes).sort(([a], [b]) => a.localeCompare(b)))),
    compilerSource: 'historicalSignalEvaluator.compilePointInTimeSignals',
    sessionSha256: digest(input.session), collectedSymbols: symbols.length,
    excludedMissingCurrentPrice: missingCurrent.map(row => row.symbol), productionChanged: false };
  // Same existing bounded producer acquisition; never another page-side fetch.
  // Intended missing-current members remain explicit UNKNOWN evidence here.
  const weeklySupplement=universe==='sp500'&&observedAt>='2026-11-30'
    ?buildC1WeeklySourceSupplement({input,members,histories,priceEvidence,dates:c1WeeklySourceCalendar(fromDate,through),sourceReceipt}):null;
  return { ...input, priorSessionPrices, priceEvidence: { contract: 'c1-provider-price-fields-v1',
    endpoint: 'historical-price-eod/dividend-adjusted', rows: activeSymbols.flatMap(symbol => priceEvidence[symbol]) },
    sourceReceipt,...(weeklySupplement?{weeklySupplement}:{}) };
}
