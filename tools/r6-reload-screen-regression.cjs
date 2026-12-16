// Offline checks of the released ledger, compact response and actual Home
// refresh functions. No storage, authentication, providers or real accounts.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const { createResearchModuleLoader } = require('./research-module-loader.cjs');
const loader = createResearchModuleLoader();
const source = file => fs.readFileSync(file, 'utf8');
const page = source('pages/index.js');
const route = source('pages/api/top5.js');
const view = loader.load('lib/c1ScreenSnapshotView.js');
const screenResponse = new Function('compactRowsForClient', 'readC1ScreenSnapshot',
  route.slice(route.indexOf('function screenResponse('), route.indexOf('export default async function handler')) +
  '\nreturn screenResponse;')(view.compactRowsForClient, view.readC1ScreenSnapshot);
const date = '2026-12-15';
const observed = new Date('2026-12-16T15:01:00Z');
const symbolAt = i => 'A' + (i % 862);
const actionAt = i => ['Avoid', 'Buy', 'Watch', 'Strong Buy', 'Watch', 'Avoid', 'Paused'][i % 7];
const stocks = Array.from({ length: 862 }, (_, i) => ({
  symbol: symbolAt(i), price: 100 + i % 35, action: actionAt(i), entryTiming: { available: i % 13 !== 0 }
}));
const records = Array.from({ length: 10000 }, (_, i) => ({
  id: 'rec' + i, recordType: i % 7 ? 'state' : 'signal', signalState: i % 17 !== 0,
  symbol: symbolAt(i), action: actionAt(i % 7 ? i : i % 7 + 1), day: '2026-01-01',
  timestamp: new Date(observed - 86400000 * Math.floor(i / 742)).toISOString(),
  price: 75 + (i % 10), forward: { 1: 17, 20: 33 }
}));

function ledgerParity() {
  const { applyPerformanceObservation: observe, mergeLedgerRecords: merge } = loader.load('lib/performanceLedger.js');
  const initial = observe(records, stocks, observed);
  const latest = observe(merge(records, initial), stocks, observed);
  const final = observe(merge(latest, latest), stocks, observed);
  assert.equal(final.length, 10000);
  // SHA256 of the complete serialized result from 43f3ebc, with its original
  // per-symbol scans. This also covers duplicate IDs, order and horizon repair.
  assert.equal(createHash('sha256').update(JSON.stringify(final)).digest('hex'),
    '65c2d05ccd4183668d1a22432ce6cbe18891f9101342cdf062f15dd99eb2e746');
  const buy = { symbol: 'NEW', action: 'Buy', price: 100 };
  const replay = observe([], [buy, { ...buy, price: 97 }, { ...buy, price: 106, dataFeedSnapshotStale: true }], observed);
  assert.equal(replay.filter(row => row.recordType === 'signal').length, 1);
  assert.equal(replay[0].pathMaePct, (0.97 - 1) * 100);
  assert.equal(replay[0].pathMfePct, (1.06 - 1) * 100);
  assert.deepEqual(Array.from(replay, row => row.action), ['Buy', 'Buy', 'Paused']);
}

function prepare() {
  const candidates = stocks.slice(0, 500).map(({ symbol }) => ({ symbol }));
  const accountScreen = { sourceSessionDate: date, candidates, fullUniverseSelection: true,
    scan: { sourceSessionDate: date, complete: true } };
  const rows = stocks.map((row, i) => ({ ...row, fundamentalDataStatus: 'complete',
    finalDecision: { action: i === 851 ? 'Buy' : 'Watch', relativeCapitalScore: i } }));
  const broadSnapshot = { cycle: { groups: [], selected: [] }, requiredSessionDate: date,
    quoteCoverageAdequate: true, quoteCoveragePct: 100, snapshotBuiltAt: observed.getTime(),
    productionPolicySnapshot: { sourceSessionDate: date, accountScreen },
    c1UniverseScan: { sourceSessionDate: date, sourceIdentity: 'fixture', total: 500,
      scanned: 500, complete: true, evidenceComplete: true } };
  return { rows, broadRows: rows, clientRows: view.compactRowsForClient(rows),
    themeKey: 'opportunities', themeLeadership: [], config: {}, broadSnapshot };
}
const query = { compact: '1', datedScreen: '1' };
function response(production) { return screenResponse(production, query, observed.getTime()); }
function wireParity() {
  const production = prepare();
  const payload = response(production);
  const clientRows = view.compactRowsForClient(production.rows, 80, '', stocks.slice(0, 500).map(row => row.symbol).join(','));
  const explicit = view.readC1ScreenSnapshot({ ...production, clientRows });
  assert.equal(payload.stocks.length, 501, 'All candidates plus existing out-of-screen Buy survive compaction');
  assert.equal(JSON.stringify(payload.stocks), JSON.stringify(explicit.stocks));
  assert.equal(payload.meta.datedScreenSymbols.length, 500);
  assert(Object.isFrozen(payload) && Object.isFrozen(payload.meta) && Object.isFrozen(payload.meta.datedScreenSymbols));
  assert.equal(screenResponse(production, {}, null).stocks.length, 80);
  assert.equal(screenResponse(production, { ...query, screenSymbols: 'A1' }, observed.getTime()).stocks.length, 80);
  for (const alter of [
    item => { item.staleFeed = true; },
    item => { item.snapshotBuiltAt--; },
    item => { item.c1UniverseScan.evidenceComplete = false; },
    item => { item.c1UniverseScan.complete = false; },
    item => { item.productionPolicySnapshot.accountScreen.scan.complete = false; },
    item => { item.productionPolicySnapshot.sourceSessionDate = '2026-12-14'; },
    item => { item.productionPolicySnapshot.accountScreen.candidates[0].symbol = 'MISSING'; }
  ]) {
    const alternate = prepare();
    alter(alternate.broadSnapshot);
    assert.equal(response(alternate).stocks.length, 80);
  }
  // The multibyte expansion exceeds the UTF-8 wire cap, even though JSON's
  // JavaScript string length is under it. Original compact rows are retained.
  production.rows[0].note = '€'.repeat(1500000);
  assert.equal(response(production).stocks.length, 80);
}

async function client({ changedSource = false, failedAccount = false, incomplete = false, fallback = false } = {}) {
  const production = prepare(), account = { decision: { sourceSessionDate: date,
    stockScreen: structuredClone(production.broadSnapshot.productionPolicySnapshot.accountScreen) } };
  if (changedSource) account.decision.stockScreen.candidates[0].symbol = 'A600';
  if (incomplete) account.decision.stockScreen.scan.complete = false;
  const calls = [], errors = [];
  let decorated, historyRows = 0;
  const { signalPersistence } = loader.load('lib/portfolioGovernor.js');
  const history = records.slice(-1000);
  const noop = () => {};
  const box = {
    ...loader.load('lib/c1RefreshFrame.js'), ...loader.load('lib/c1ScanContinuation.js'),
    ...loader.load('lib/top5Response.js'), localStorage: { getItem: () => 'fixture' }, SYNC_KEY: 'test',
    accountView: null, portfolio: [], screenRequestId: { current: 0 }, accountRequestId: { current: 0 },
    refreshC1Account: async () => {
      assert.equal(calls.length, 1, 'Account checks run while screen retrieval is in progress');
      if (failedAccount) throw Error('account unavailable');
      return account;
    },
    prepareC1Execution: noop, publishC1AccountState: noop, setPortfolio: noop,
    performanceHistory: async () => ({ available: true, records: history }),
    signalPersistence: (group, symbol) => {
      historyRows += group.length;
      assert.deepEqual(Array.from(group), history.filter(record => record.symbol === symbol));
      return signalPersistence(group, symbol);
    },
    sym: row => row.symbol, setTimeout: fn => fn(), clearTimeout: noop,
    fetch: async (url, options) => {
      assert.equal(options.cache, 'no-store');
      const params = Object.fromEntries(new URL(url, 'https://fixture.invalid').searchParams);
      calls.push(params);
      const clientRows = view.compactRowsForClient(production.rows, 80, '', params.screenSymbols);
      const payload = screenResponse({ ...production, clientRows }, params, observed.getTime());
      const stale = fallback && params.datedScreen === '1';
      return new Response(JSON.stringify(stale ? { ...payload, meta: { ...payload.meta, clientSnapshotFallback: true } } : payload));
    },
    setResults: noop, setLoading: noop, setReloading: noop, setErr: text => { if (text) errors.push(text); },
    setStocks: rows => { decorated = rows; }, setFeedHealth: noop, setMarketScope: noop, setMarketRadar: noop,
    setLastUpdated: noop, setApplicationRefreshAt: noop, setThemeStocks: noop, setThemeFeedHealth: noop
  };
  vm.runInNewContext(page.slice(page.indexOf('  function screenHealth('), page.indexOf('  async function fetchStock(')) +
    '\nthis.start=load;', box);
  await box.start('opportunities');
  assert.deepEqual(errors, failedAccount ? ['account unavailable'] : []);
  assert.equal(calls[0].datedScreen, '1');
  assert.equal(calls.length, changedSource || incomplete || fallback ? 2 : 1);
  if (calls.length === 2) assert.equal(calls[1].screenSymbols, account.decision.stockScreen.candidates.map(row => row.symbol).join(','));
  assert.equal(decorated.length, 501);
  if (fallback) assert(decorated.every(row => !row.clientSnapshotFallback), 'Live explicit retry replaces paused local data');
  if (changedSource) assert(decorated.some(row => row.symbol === 'A600'));
  assert(historyRows <= history.length * calls.length, 'Each applicable history row is analyzed at most once per response');
}

(async () => {
  ledgerParity();
  wireParity();
  await client();
  await client({ changedSource: true });
  await client({ incomplete: true });
  await client({ fallback: true });
  await client({ failedAccount: true });
  console.log('PASS: 10,000-row ledger parity, duplicate marks, 862 stocks, 500-candidate first response, bounded wire, explicit retry on source change, independent monitoring and one history pass.');
})().catch(error => { console.error(error); process.exitCode = 1; });
