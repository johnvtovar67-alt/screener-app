import {fetchFmpResponse,readFmpJsonResponse,fmpApiKey} from './fmpTransport';
import { createHash } from 'node:crypto';
import { normalizeHistoricalBars } from './fmpPriceBars';
import { compileC1LiveInput, c1LiveMembers, C1_LIVE_UNIVERSES, buildC1PriorSessionPrices, c1SourcePriceEvidence, validAdjustedBar, validatedPriceWindow } from './c1LiveInput';
import { latestCompletedMarketSessionDay } from './marketSession';
import {buildC1WeeklySourceSupplement,c1WeeklySourceCalendar} from './c1WeeklySource';
import {readApprovedC1ManualMembership,c1ManualIndexTargetDate} from './c1ManualIndexMembership';
import {recordC1FmpMembershipFailure} from './c1IndexReconciliation';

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
    const memberHistory = params.symbol && params.symbol !== 'SPY' && params.symbol !== 'QQQ';
    function unavailable(message,code='NETWORK') {
      if(endpoint===spec.endpoint){const error=new Error(message);error.indexSourceCode=code;error.indexSourceKind='FMP_CURRENT_CONSTITUENTS';throw error;}
      if (memberHistory && !failed && Date.now() < deadline) return [];
      failed = true;
      throw new Error(message);
    }
    let response;
    try { response = await fetchFmpResponse('https://financialmodelingprep.com/stable/' + endpoint + '?' + query,
      { cache: 'no-store', signal: AbortSignal.timeout(Math.max(1, Math.min(15000, deadline - Date.now()))) },{fetcher}); }
    catch { return unavailable('Market data provider request failed or timed out'); }
    if (!response.ok) {
      const message = 'Market data provider returned HTTP ' + response.status;
      if(endpoint===spec.endpoint)return unavailable(message,'HTTP_'+response.status);
      if ([400, 404, 408, 410, 422, 500, 502, 503, 504].includes(response.status)) return unavailable(message,'HTTP_'+response.status);
      failed = true;
      throw new Error(message);
    }
    let body;
    try { body = await readFmpJsonResponse(response); }
    catch { return unavailable('Market data provider returned invalid JSON','SOURCE_FORMAT'); }
    const rows = Array.isArray(body) ? body : body?.historical;
    if (!Array.isArray(rows) || !rows.length) return unavailable('Market data provider returned an empty or invalid result','COVERAGE');
    return rows;
  }
  let manualMembership=null;
  async function membershipSnapshot(){
    try{return c1LiveMembers(universe,await request(spec.endpoint));}
    catch(error){
      if(universe!=='sp500')throw error;
      if(!error.indexSourceCode){error.indexSourceCode='COVERAGE';error.indexSourceKind='FMP_CURRENT_CONSTITUENTS';}
      await recordC1FmpMembershipFailure({error,now}).catch(()=>{});
      const manual=await readApprovedC1ManualMembership({now,targetDate:c1ManualIndexTargetDate(now)});
      if(!manual)throw error;
      if(manualMembership&&manualMembership.approvalId!==manual.approvalId)throw Error('Owner-confirmed membership changed during collection');
      manualMembership=manual;
      return c1LiveMembers(universe,manual.members);
    }
  }
  const members=await membershipSnapshot();
  const histories = {}, rawHashes = {}, priceEvidence = {}, malformedSymbols = [];
  const symbols = [...members.map(row => row.symbol), 'SPY', 'QQQ'];
  let cursor = 0;
  const workers = Array.from({ length: 3 }, async () => {
    while (cursor < symbols.length && !failed) {
      const symbol = symbols[cursor++];
      try {
        const rows = await request('historical-price-eod/dividend-adjusted', { symbol, from: fromDate, to: through });
        const identified = rows.every(row => typeof row?.date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
          (!row.symbol || row.symbol === symbol || row.symbol === symbol.replace('-', '.')));
        const inRange = rows.filter(row => row?.date >= fromDate && row.date <= through);
        const bars = identified ? normalizeHistoricalBars(inRange, { sourceAdjusted: true }) : [];
        if (!identified || bars.length !== inRange.length) {
          malformedSymbols.push(symbol);
          // Normalization can discard one of two conflicting rows. Such a
          // date cannot subsequently supply even an isolated holding mark.
          const counts = new Map();
          for (const row of inRange) counts.set(row.date, (counts.get(row.date) || 0) + 1);
          histories[symbol] = bars.filter(bar => counts.get(bar.date) === 1);
        } else {
          histories[symbol] = bars;
        }
        rawHashes[symbol] = digest(identified ? inRange : rows);
        priceEvidence[symbol] = identified ? c1SourcePriceEvidence(symbol, inRange) : [];
      } catch (error) { failed = true; throw error; }
    }
  });
  const settled = await Promise.allSettled(workers);
  const rejection = settled.find(result => result.status === 'rejected');
  if (rejection) throw rejection.reason;
  // Prospective acquisition repair only. Never regenerate the already
  // accepted December 14 selection or retrofit a historical source receipt.
  // A bounded full-window retry must independently pass the original
  // validator and agree with every uniquely verified first-response bar.
  const memberHistoryRetries = [];
  if (through >= '2026-12-15') {
    const dates = c1WeeklySourceCalendar(fromDate, through);
    const index = new Map(dates.map((date, i) => [date, i]));
    const rejected = members.map(row => row.symbol).filter(symbol =>
      validatedPriceWindow(histories[symbol], dates, index, false, malformedSymbols.includes(symbol)));
    // Do not turn a widespread provider incident into a second full scan.
    if (rejected.length <= 5) for (const symbol of rejected) {
      // Leave time for the original membership and holding-mark checks.
      if (deadline - Date.now() < 45000) break;
      const rows = await request('historical-price-eod/dividend-adjusted', {symbol, from:fromDate, to:through});
      const identified = rows.length > 0 && rows.every(row => typeof row?.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        (!row.symbol || row.symbol === symbol || row.symbol === symbol.replace('-', '.')));
      const inRange = rows.filter(row => row?.date >= fromDate && row.date <= through);
      const bars = identified ? normalizeHistoricalBars(inRange, {sourceAdjusted:true}) : [];
      const retryHash = digest(identified ? inRange : rows);
      const beforeHash = rawHashes[symbol];
      const original = histories[symbol] || [], counts = new Map();
      for (const bar of original) counts.set(bar.date, (counts.get(bar.date)||0)+1);
      const byDate = new Map(bars.map(bar=>[bar.date,bar]));
      const consistent = original.filter(bar=>counts.get(bar.date)===1&&validAdjustedBar(bar,index))
        .every(bar=>{const repeat=byDate.get(bar.date);return repeat&&['open','high','low','close','volume'].every(key=>bar[key]===repeat[key]);});
      const valid = identified && bars.length === inRange.length &&
        !validatedPriceWindow(bars, dates, index, false, false);
      const recovered = valid && consistent;
      memberHistoryRetries.push({symbol, firstResponseSHA256:beforeHash, retryResponseSHA256:retryHash,
        status:recovered?'RECOVERED':valid?'CONFLICT_WITH_VERIFIED_FIRST_RESPONSE':'UNVERIFIED'});
      if (recovered) {
        histories[symbol]=bars;
        rawHashes[symbol]=retryHash;
        priceEvidence[symbol]=c1SourcePriceEvidence(symbol,inRange);
        const malformedIndex=malformedSymbols.indexOf(symbol);
        if(malformedIndex>=0) malformedSymbols.splice(malformedIndex,1);
      }
    }
  }
  const after = await membershipSnapshot();
  if (JSON.stringify(after) !== JSON.stringify(members)) throw new Error('Index membership or sectors changed during collection');
  const observedAt = new Date().toISOString();
  if (latestCompletedMarketSessionDay(new Date(observedAt)) !== through)
    throw new Error('A new market session completed during collection; repeat the check');
  const params = {universe, members, histories, observedAt, fromDate, malformedSymbols,
    isolateMemberHistory:true, includeWeeklyPublicFacts:universe==='sp500'&&observedAt>='2026-11-30'};
  let input = compileC1LiveInput(params);
  const previousDate = histories.SPY.at(-2).date;
  const recoveredMarks = {}, markResponseHashes = {};
  // Some long-history responses omit a recent bar that is available from a
  // date-bounded request. This can restore a holding valuation, never its rank.
  for (const issue of input.memberHistoryIssues || []) {
    if (issue.markDates.length === 2) continue;
    const symbol = issue.symbol;
    const rows = await request('historical-price-eod/dividend-adjusted', {symbol, from:previousDate, to:through});
    markResponseHashes[symbol] = digest(rows);
    if (!rows.length || rows.some(row => ![previousDate, through].includes(row?.date) ||
        (row.symbol && row.symbol !== symbol && row.symbol !== symbol.replace('-', '.'))) ||
        new Set(rows.map(row => row.date)).size !== rows.length) continue;
    const bars = normalizeHistoricalBars(rows, {sourceAdjusted:true});
    if (bars.length !== rows.length || !bars.some(bar => bar.date === previousDate) ||
        !bars.every(bar => bar.high >= Math.max(bar.open,bar.close) &&
          bar.low <= Math.min(bar.open,bar.close) && Number.isFinite(bar.volume) && bar.volume >= 0)) continue;
    const oldBars = issue.markDates.map(date => histories[symbol].find(bar => bar.date === date));
    if (oldBars.some(old => !bars.some(bar => bar.date === old.date &&
        ['open','high','low','close','volume'].every(key => bar[key] === old[key])))) continue;
    if (bars.length <= oldBars.length) continue;
    recoveredMarks[symbol] = bars;
    priceEvidence[symbol] = c1SourcePriceEvidence(symbol,rows);
  }
  if (Object.keys(markResponseHashes).length) {
    const completedAt = new Date();
    if (latestCompletedMarketSessionDay(completedAt) !== through)
      throw new Error('A new market session completed during collection; repeat the check');
    input = compileC1LiveInput({...params,observedAt:completedAt.toISOString(),recoveredMarks});
  }
  const issues = input.memberHistoryIssues || [];
  // Only accepted marks from a quarantined series may cross into anchor,
  // reconciliation and weekly formation evidence. Keep the full membership.
  for (const {symbol, markDates} of issues) {
    histories[symbol] = (recoveredMarks[symbol] || histories[symbol]).filter(bar => markDates.includes(bar.date));
    priceEvidence[symbol] = priceEvidence[symbol].filter(row => markDates.includes(row.date));
  }
  const activeSymbols = symbols;
  const priorSessionPrices = buildC1PriorSessionPrices(histories, activeSymbols, previousDate);
  const sourceReceipt={ provider: 'FMP', membershipEndpoint: spec.endpoint,
    membershipSha256: digest(members), membershipCheckedTwice: true,
    ...(manualMembership?{membershipVerification:{contract:manualMembership.contract,approvalId:manualMembership.approvalId,
      proposalId:manualMembership.proposalId,baselineId:manualMembership.baselineId,verifiedAt:manualMembership.verifiedAt,targetDate:manualMembership.targetDate}}:{}),
    priceEndpoint: 'historical-price-eod/dividend-adjusted', fromDate, throughDate: through,
    priceResponsesSha256: digest(Object.fromEntries(Object.entries(rawHashes).sort(([a], [b]) => a.localeCompare(b)))),
    compilerSource: 'historicalSignalEvaluator.compilePointInTimeSignals',
    sessionSha256: digest(input.session), collectedSymbols: symbols.length,
    excludedMissingCurrentPrice: issues.filter(row => !row.markDates.includes(through)).map(row => row.symbol.replace('-', '.')),
    ...(issues.length ? {memberHistoryIssues: issues} : {}),
    ...(memberHistoryRetries.length ? {memberHistoryRetries} : {}),
    ...(Object.keys(markResponseHashes).length ? {markResponseHashes} : {}), productionChanged: false };
  // Same existing bounded producer acquisition; never another page-side fetch.
  // Intended missing-current members remain explicit UNKNOWN evidence here.
  const weeklySupplement=universe==='sp500'&&observedAt>='2026-11-30'
    ?buildC1WeeklySourceSupplement({input,members,histories,priceEvidence,dates:c1WeeklySourceCalendar(fromDate,through),sourceReceipt}):null;
  if (issues.length) console.info('C1_MEMBER_HISTORY_ISOLATED', JSON.stringify({
    sourceSessionDate: through, symbols: issues.map(row => row.symbol), totalMembers: members.length
  }));
  return { ...input, priorSessionPrices, priceEvidence: { contract: 'c1-provider-price-fields-v1',
    endpoint: 'historical-price-eod/dividend-adjusted', rows: activeSymbols.flatMap(symbol => priceEvidence[symbol]) },
    sourceReceipt,...(weeklySupplement?{weeklySupplement}:{}) };
}
