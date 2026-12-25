// Actual read-only performance API entry point against isolated durable storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const {createResearchModuleLoader} = require('./research-module-loader.cjs');
const root = path.resolve(__dirname, '..');
const clone = value => JSON.parse(JSON.stringify(value));
const key = 'offline_performance_fixture_key_20261224';
const now = new Date('2026-12-24T18:00:00.000Z');

function seed(sleeve, positions = []) {
  return {sleeve, actualDollarsPerModelDollar: 1, positions};
}
function fill(id, orderId, symbol, side, shares, price, fee, executedAt) {
  return {id, orderId, symbol, side, shares, price, fee, executedAt};
}
function record(date, fills, orders) {
  return {date, complete: true, fills, executionEvidence: {orders}};
}
function intent(symbol, sourceDate, openingDate, sleeve = 'base') {
  return {contract: 'fresh-full-weekly-F-intent-v1', sourceDate, openingDate, sleeve, symbol, rank: 1, targetSlot: 1 / 3};
}
function seal(sourceDate, openingDate, entries) {
  const selectedTargetRanks = entries.map(row => ({symbol: row.symbol, selection: row.type === 'reserve' ? 'qualified-reserve' : 'F-held-within-rank-six'}));
  const ordinarySymbols = entries.filter(row => row.type === 'ordinary').map(row => row.symbol);
  const reserve = entries.find(row => row.type === 'reserve');
  const review = {reviewComplete: true, targetSymbols: entries.map(row => row.symbol),
    rankRetentionConstruction: {selectedTargetRanks},
    q5: {ordinarySymbols, reserve: reserve ? {symbol: reserve.symbol} : null}};
  const value = {contract: 'full-weekly-completed-F-seal-v1', sourceDate, openingDate, review,
    sleeves: [{sleeve: 'base', unsizedIntents: entries.map(row => intent(row.symbol, sourceDate, openingDate))}]};
  value.fingerprint = crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
  return value;
}
function resignSeal(value) {
  const {fingerprint, ...body} = value;
  value.fingerprint = crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex');
  return value;
}
function weeklyBuy(id, symbol, sourceDate, openingDate, type, price, shares = 5) {
  return {id, symbol, side: 'buy', sleeve: 'base', fullWeeklyPurchase: {
    FIntent: intent(symbol, sourceDate, openingDate), ...(type === 'reserve' ? {selection: 'qualified-reserve'} : {})}, estimatedPrice: price, shares};
}
function accountFixture() {
  const adoptionDate = '2026-11-30';
  const recoverySeal = seal('2026-12-15', '2026-12-16', [{symbol: 'DDD', type: 'ordinary'}]);
  const combinedSeal = seal('2026-12-18', '2026-12-21', [
    {symbol: 'CBOE', type: 'ordinary'}, {symbol: 'EEE', type: 'reserve'}, {symbol: 'FFF', type: 'ordinary'},
  ]);
  const requalificationSeal = seal('2026-12-28', '2026-12-29', [{symbol: 'EEE', type: 'ordinary'}]);
  const account = {
    contract: 'c1-private-account-v1', revision: 7,
    adoption: {sourceSessionDate: adoptionDate, seeds: {
      base: seed('base', [{symbol: 'OLD', shares: 5, entryPrice: 100, openedAt: '2026-11-20'}]),
      cooldown15: seed('cooldown15'), sector40: seed('sector40'),
    }}, records: [
      record('2026-12-01', [
        fill('buy-a1', 'base-buy-aaa', 'AAA', 'buy', 5, 100, 0.5, '2026-12-01T15:00:00.000Z'),
        fill('buy-a1', 'base-buy-aaa', 'AAA', 'buy', 5, 100, 0.5, '2026-12-01T15:00:00.000Z'),
        fill('buy-a2', 'cooldown-buy-aaa', 'AAA', 'buy', 5, 100, 0.5, '2026-12-01T15:01:00.000Z'),
      ], [
        {id: 'base-buy-aaa', symbol: 'AAA', side: 'buy', sleeve: 'base'},
        {id: 'cooldown-buy-aaa', symbol: 'AAA', side: 'buy', sleeve: 'cooldown15'},
      ]),
      record('2026-12-02', [fill('sell-a1', 'base-sell-aaa', 'AAA', 'sell', 5, 110, 0.5, '2026-12-02T15:00:00.000Z')],
        [{id: 'base-sell-aaa', symbol: 'AAA', side: 'sell', sleeve: 'base'}]),
      record('2026-12-03', [fill('sell-a2', 'cooldown-sell-aaa', 'AAA', 'sell', 5, 120, 0.5, '2026-12-03T15:00:00.000Z')],
        [{id: 'cooldown-sell-aaa', symbol: 'AAA', side: 'sell', sleeve: 'cooldown15'}]),
      record('2026-12-04', [fill('rep-buy-1', 'rep-buy-1', 'REP', 'buy', 1, 10, 0.1, '2026-12-04T14:00:00.000Z')],
        [{id: 'rep-buy-1', symbol: 'REP', side: 'buy', sleeve: 'base'}]),
      record('2026-12-07', [fill('rep-sell-1', 'rep-sell-1', 'REP', 'sell', 1, 11, 0.1, '2026-12-07T14:00:00.000Z')],
        [{id: 'rep-sell-1', symbol: 'REP', side: 'sell', sleeve: 'base'}]),
      record('2026-12-08', [fill('rep-buy-2', 'rep-buy-2', 'REP', 'buy', 1, 20, 0.1, '2026-12-08T14:00:00.000Z')],
        [{id: 'rep-buy-2', symbol: 'REP', side: 'buy', sleeve: 'base'}]),
      record('2026-12-09', [fill('rep-sell-2', 'rep-sell-2', 'REP', 'sell', 1, 19, 0.1, '2026-12-09T14:00:00.000Z')],
        [{id: 'rep-sell-2', symbol: 'REP', side: 'sell', sleeve: 'base'}]),
      record('2026-12-09', [fill('buy-b', 'base-buy-bbb', 'BBB', 'buy', 5, 20, 0.5, '2026-12-09T15:00:00.000Z')],
        [{id: 'base-buy-bbb', symbol: 'BBB', side: 'buy', sleeve: 'base'}]),
      record('2026-12-10', [fill('sell-b', 'base-sell-bbb', 'BBB', 'sell', 5, 18, 0.5, '2026-12-10T15:00:00.000Z')],
        [{id: 'base-sell-bbb', symbol: 'BBB', side: 'sell', sleeve: 'base'}]),
      record('2026-12-16', [fill('buy-recovery', 'base-buy-recovery', 'DDD', 'buy', 5, 20, 0.5, '2026-12-16T15:00:00.000Z')],
        [weeklyBuy('base-buy-recovery', 'DDD', '2026-12-15', '2026-12-16', 'ordinary', 20)]),
      record('2026-12-18', [fill('sell-gt10', 'base-sell-gt10', 'DDD', 'sell', 5, 21, 0.5, '2026-12-18T15:00:00.000Z')],
        [{id: 'base-sell-gt10', symbol: 'DDD', side: 'sell', sleeve: 'base', reason: 'r6-trend-invalidation', estimatedPrice: 21.1}]),
      record('2026-12-18', [fill('old-close', 'base-sell-old', 'OLD', 'sell', 5, 105, 0.5, '2026-12-18T15:01:00.000Z')],
        [{id: 'base-sell-old', symbol: 'OLD', side: 'sell', sleeve: 'base', reason: 'r6-trend-invalidation'}]),
      record('2026-12-21', [
        fill('buy-cboe', 'base-buy-cboe', 'CBOE', 'buy', 2, 50, 0.2, '2026-12-21T15:00:00.000Z'),
        fill('buy-q5', 'base-buy-q5', 'EEE', 'buy', 5, 10, 0.5, '2026-12-21T15:01:00.000Z'),
        fill('buy-ordinary', 'base-buy-ordinary', 'FFF', 'buy', 5, 30, 0.5, '2026-12-21T15:02:00.000Z'),
      ], [
        weeklyBuy('base-buy-cboe', 'CBOE', '2026-12-18', '2026-12-21', 'ordinary', 50, 2),
        weeklyBuy('base-buy-q5', 'EEE', '2026-12-18', '2026-12-21', 'reserve', 10),
        weeklyBuy('base-buy-ordinary', 'FFF', '2026-12-18', '2026-12-21', 'ordinary', 30),
      ]),
      record('2026-12-22', [
        fill('sell-q5', 'base-sell-q5', 'EEE', 'sell', 5, 8, 0.5, '2026-12-22T15:00:00.000Z'),
        fill('sell-ordinary', 'base-sell-ordinary', 'FFF', 'sell', 5, 31, 0.5, '2026-12-22T15:01:00.000Z'),
      ], [
        {id: 'base-sell-q5', symbol: 'EEE', side: 'sell', sleeve: 'base', reason: 'r6-reserve-requalification'},
        {id: 'base-sell-ordinary', symbol: 'FFF', side: 'sell', sleeve: 'base'}]),
      record('2026-12-23', [
        fill('unknown-buy', 'unknown-buy', 'GGG', 'buy', 10, 10, 0.1, '2026-12-23T15:00:00.000Z'),
        fill('unknown-sell', 'unknown-sell', 'GGG', 'sell', 10, 10.02, 0.1, '2026-12-23T16:00:00.000Z'),
      ], [{id: 'unknown-buy', symbol: 'GGG', side: 'buy', sleeve: 'base'}, {id: 'unknown-sell', symbol: 'GGG', side: 'sell', sleeve: 'base'}]),
    ], weeklyPolicy: {contract: 'c1-r6-feasible-weekly-retain-six-v1'},
      weeklyState: {FSeals: [recoverySeal, combinedSeal, requalificationSeal]},
  };
  return account;
}
function envelope(account) {
  return {contract: 'c1-private-account-r6-reader-v1', minimumReader: 'c1-r6-feasible-weekly-retain-six-v1',
    financialPolicy: 'c1-account-policy-v2', account, accountSHA256: crypto.createHash('sha256').update(JSON.stringify(account)).digest('hex')};
}

function loadActualDefaultHandler(storage) {
  const file = path.join(root, 'pages/api/c1-performance.js');
  const loader = createResearchModuleLoader(root);
  const imports = {};
  let source = fs.readFileSync(file, 'utf8').replace(/import\s*{([\s\S]*?)}\s*from\s*["']([^"']+)["'];?/g, (_, names, request) => {
    const values = request === '@vercel/blob' ? storage : loader.load(request, file);
    for (const item of names.split(',').map(value => value.trim()).filter(Boolean)) {
      const [remote, local = remote] = item.split(/\s+as\s+/);
      assert.ok(remote in values, `${remote} exists in ${request}`);
      imports[local] = values[remote];
    }
    return '';
  }).replace(/export\s+const\s+/g, 'const ').replace(/export\s+function\s+/g, 'function ')
    .replace('export default createC1PerformanceHandler();', 'globalThis.defaultHandler = createC1PerformanceHandler(); globalThis.factory = createC1PerformanceHandler;');
  const sandbox = { ...imports, process, Response, console, Date, JSON, Error };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, {filename: file});
  return {handler: sandbox.defaultHandler, factory: sandbox.factory};
}
function response() {
  const headers = {};
  return {headers, setHeader(name, value) { headers[name] = value; return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; }};
}
async function request(handler, method = 'GET', authorized = true) {
  const res = response();
  await handler({method, headers: authorized ? {authorization: `Bearer ${key}`} : {}, body: {mutation: true}}, res);
  return res;
}

(async () => {
  const priorEnvironment = process.env.VERCEL_ENV, priorCommit = process.env.VERCEL_GIT_COMMIT_SHA;
  const priorOwnerMode = process.env.C1_OWNER_ACCESS_MODE, priorOwnerHash = process.env.C1_OWNER_ACCOUNT_SHA256;
  process.env.VERCEL_ENV = 'production'; process.env.VERCEL_GIT_COMMIT_SHA = 'a'.repeat(40);
  process.env.C1_OWNER_ACCESS_MODE = 'off'; delete process.env.C1_OWNER_ACCOUNT_SHA256;
  try {
    const originalAccount = accountFixture(), stored = envelope(originalAccount);
    const state = {reads: 0, writes: 0, paths: [], unavailable: false, bytes: JSON.stringify(stored)};
    const handler = loadActualDefaultHandler({get: async (pathValue, options) => {
      state.reads++; state.paths.push(pathValue); assert.equal(options.access, 'private'); assert.equal(options.useCache, false);
      if (state.unavailable) throw new Error('PRIVATE_STORAGE_FAILURE_SENTINEL');
      if (!state.bytes) return null;
      return {statusCode: 200, blob: {etag: '"read-only-fixture"'}, stream: new Blob([state.bytes]).stream()};
    }}).handler;
    const before = state.bytes;
    const good = await request(handler);
    assert.equal(good.statusCode, 200, JSON.stringify(good.body));
    assert.equal(good.headers['Cache-Control'], 'no-store, max-age=0');
    assert.equal(good.headers.Allow, 'GET');
    assert.equal(state.reads, 1);
    assert.equal(state.writes, 0, 'Default production entry point has no storage writer');
    assert.deepEqual(state.paths, [`c1-accounts-v1/production/${crypto.createHash('sha256').update(key).digest('hex')}.json`]);
    assert.equal(state.bytes, before, 'Read-only request leaves the durable record byte-identical');
    assert.equal(good.body.contract, 'c1-read-only-performance-v1');
    assert.equal(good.body.summary.completed, 8, 'One investment across two sleeves counts once, partial sales close one episode, and repurchases create a new episode');
    assert.equal(good.body.summary.wins, 4); assert.equal(good.body.summary.losses, 3); assert.equal(good.body.summary.breakeven, 1);
    assert.ok(Math.abs(good.body.summary.totalNetRealizedPnl - 133.6) < 1e-8, 'Partial sales, multi-sleeve basis, and all episodes aggregate once');
    assert.ok(Number.isFinite(good.body.summary.averageReturnPct) && good.body.summary.averageReturnPct > -10 && good.body.summary.averageReturnPct < 10, 'Winning and losing returns use verified episode cost basis and recorded fees');
    assert.equal(good.body.unverifiedCompletedPeriods, 1, 'Adopted lifecycle with incomplete basis is excluded');
    assert.equal(good.body.openInvestments, 1, 'Open investments are not classified as completed outcomes');
    assert.equal(good.body.completedInvestments.length, 8, 'The authenticated response exposes each verified completed episode');
    assert.equal(good.body.excludedInvestments.length, 1, 'Each excluded period includes its reason and evidence requirement');
    assert.equal(good.body.openInvestmentDetails[0].symbol, 'CBOE');
    assert.equal(good.body.openInvestmentDetails[0].acquisitionCost, 100.2);
    assert.equal(good.body.openInvestmentDetails[0].methodology, 'R6 GT10 with approved Q5');
    assert.equal(good.body.openInvestmentDetails[0].entryType, 'Ordinary weekly selection');
    assert.equal(good.body.methodologyScorecards['R6 GT10 with approved Q5'].completed, 2, 'Ordinary and reserve outcomes share the combined portfolio scorecard');
    assert.equal(good.body.methodologyScorecards['R6 GT10 with approved Q5'].openInvestments, 1, 'CBOE is open in the combined Q5 portfolio and excluded from completed outcomes');
    assert.equal(good.body.entryTypeScorecardsByMethod['R6 GT10 with approved Q5']['Ordinary weekly selection'].completed, 1);
    assert.equal(good.body.entryTypeScorecardsByMethod['R6 GT10 with approved Q5']['Ordinary weekly selection'].openInvestments, 1);
    assert.equal(good.body.entryTypeScorecardsByMethod['R6 GT10 with approved Q5']['Qualified Q5 reserve'].completed, 1);
    assert.equal(good.body.methodologyScorecards['R6 GT10'].completed, 0, 'No standalone GT10 cohort is manufactured');
    assert.equal(good.body.methodologyScorecards['R6 GT10'].noCompletedInvestments, true);
    assert.equal(good.body.methodologyScorecards['Unknown or transitional methodology'].breakeven, 1);
    assert.equal(good.body.scorecardReconciliation.methodologyTotalsReconcile, true);
    assert.equal(good.body.scorecardReconciliation.completedDifference, 0);
    assert.equal(good.body.scorecardReconciliation.openDifference, 0);
    assert.equal(good.body.scorecardReconciliation.realizedPnlDifference, 0);
    assert.equal(good.body.entryTypeScorecardsByMethod['R6 GT10 with approved Q5']['Ordinary weekly selection'].completed + good.body.entryTypeScorecardsByMethod['R6 GT10 with approved Q5']['Qualified Q5 reserve'].completed, good.body.methodologyScorecards['R6 GT10 with approved Q5'].completed);
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').methodology, 'Original R6');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').entryType, 'Authorized exceptional recovery selection');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').exitMethodology, 'R6 GT10');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').exitMethodologyDiffers, true);
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').estimatedExecutionAdverseDifference.matchedOrders, 2);
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'DDD').estimatedExecutionAdverseDifference.adverseDollarDifference, -0.5);
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'EEE').methodology, 'R6 GT10 with approved Q5');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'EEE').entrySelectionEvidence.join(','), 'qualified-reserve');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'EEE').exitReason, 'Q5 reserve failed ordinary next-review requalification');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'EEE').exitMethodologyDiffers, false);
    assert.equal(good.body.completedInvestments.filter(row => row.symbol === 'REP').length, 2, 'Liquidation and repurchase are separate investment episodes');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'AAA').allocationCount, 2, 'Multiple allocations aggregate once into one episode');
    assert.equal(good.body.completedInvestments.find(row => row.symbol === 'AAA').buyFillCount, 2, 'Duplicate fill copies do not create another partial purchase');
    assert.equal(good.body.excludedInvestments[0].methodology, 'Legacy C1');
    assert.equal(good.body.excludedInvestments[0].protectiveMethodology, 'R6 GT10 held-position monitoring from the 2026-12-16 close');
    assert.equal(good.body.excludedInvestments[0].exitMethodology, 'R6 GT10');
    assert.equal(good.body.excludedInvestments[0].exitMethodologyDiffers, true);
    assert.equal(good.body.reconciliation.difference, 0, 'Individual rows reconcile exactly to the all-history total');
    assert.equal(good.body.reconciliation.duplicateIdenticalFillCopiesIgnored, 1, 'An identical duplicate fill identity is counted once');
    assert.equal(good.body.reconciliation.dividendsIncludedInInvestmentEpisodePnl, false, 'Dividends are never silently assigned to episodes');
    assert.equal(Object.hasOwn(good.body, 'records'), false, 'Raw saved account and transaction history are not returned');
    assert.equal(JSON.stringify(good.body).includes('PRIVATE_STORAGE_FAILURE_SENTINEL'), false);

    const count = state.reads;
    const unauthenticated = await request(handler, 'GET', false);
    assert.equal(unauthenticated.statusCode, 401); assert.equal(state.reads, count);
    const mutation = await request(handler, 'POST');
    assert.equal(mutation.statusCode, 405); assert.equal(state.reads, count);

    process.env.C1_OWNER_ACCESS_MODE = 'enforce';
    process.env.C1_OWNER_ACCOUNT_SHA256 = crypto.createHash('sha256').update('a-different-account-key-000000000000').digest('hex');
    const denied = await request(handler);
    assert.equal(denied.statusCode, 403); assert.equal(denied.body.code, 'OWNER_ACCOUNT_NOT_AUTHORIZED'); assert.equal(state.reads, count);
    process.env.C1_OWNER_ACCESS_MODE = 'off'; delete process.env.C1_OWNER_ACCOUNT_SHA256;

    state.unavailable = true;
    const storageFailure = await request(handler);
    assert.equal(storageFailure.statusCode, 503); assert.equal(storageFailure.body.code, 'C1_PERFORMANCE_READ_UNAVAILABLE');
    assert.equal(JSON.stringify(storageFailure.body).includes('PRIVATE_STORAGE_FAILURE_SENTINEL'), false);
    state.unavailable = false; state.bytes = null;
    const absent = await request(handler);
    assert.equal(absent.statusCode, 404);
    state.bytes = JSON.stringify({...stored, accountSHA256: '0'.repeat(64)});
    const tampered = await request(handler);
    assert.equal(tampered.statusCode, 503, 'Tampered R6 envelope fails closed');
    assert.equal(tampered.body.code, 'C1_PERFORMANCE_READ_UNAVAILABLE');

    const summary = require('../lib/c1PerformanceRead.js');
    const invalid = summary.summarizeCompletedC1Investments([
      {completeHoldingPeriodVerified: false, netRealizedPnl: 900, buyCost: 100},
      {completeHoldingPeriodVerified: true, netRealizedPnl: 5, buyCost: 0},
    ]);
    assert.equal(invalid.completed, 0, 'Unverified or invalid-basis investments cannot become returns');
    const empty = summary.summarizeCompletedC1Investments([]);
    assert.equal(empty.completed, 0); assert.equal(empty.winRatePct, null); assert.equal(empty.profitFactor, null);
    assert.equal(empty.averageReturnPct, null); assert.equal(empty.winnerToLoserRatio, null); assert.equal(empty.netExpectancyPerInvestment, null);
    const methods = createResearchModuleLoader(root).load('lib/c1PerformanceDetails.js');
    const sample = accountFixture();
    assert.equal(methods.classifyC1InvestmentEntry(sample, '2026-11-30', null).methodology, 'Legacy C1');
    assert.equal(methods.classifyC1InvestmentEntry(sample, '2026-12-01', null).methodology, 'Original R6');
    assert.equal(methods.classifyC1InvestmentEntry({}, '2026-12-16', null).methodology, 'Unknown or transitional methodology', 'GT10 activation at the close cannot classify an unsupported opening entry');
    const recoveryRecord = sample.records.find(row => row.date === '2026-12-16');
    const recoveryOrder = recoveryRecord.executionEvidence.orders[0];
    const recovery = methods.classifyC1InvestmentEntry(sample, '2026-12-16', {fill: recoveryRecord.fills[0], order: recoveryOrder});
    assert.equal(recovery.methodology, 'Original R6');
    assert.equal(recovery.entryType, 'Authorized exceptional recovery selection');
    const combinedRecord = sample.records.find(row => row.date === '2026-12-21');
    const ordinaryOrder = combinedRecord.executionEvidence.orders.find(row => row.symbol === 'CBOE');
    const ordinary = methods.classifyC1InvestmentEntry(sample, '2026-12-21', {fill: combinedRecord.fills[0], order: ordinaryOrder});
    assert.equal(ordinary.methodology, 'R6 GT10 with approved Q5');
    assert.equal(ordinary.entryType, 'Ordinary weekly selection');
    const reserveOrder = combinedRecord.executionEvidence.orders.find(row => row.symbol === 'EEE');
    const reserve = methods.classifyC1InvestmentEntry(sample, '2026-12-21', {fill: combinedRecord.fills[1], order: reserveOrder});
    assert.equal(reserve.methodology, 'R6 GT10 with approved Q5');
    assert.equal(reserve.entryType, 'Qualified Q5 reserve');
    const laterOrdinarySeal = sample.weeklyState.FSeals.find(row => row.sourceDate === '2026-12-28');
    assert(laterOrdinarySeal.review.q5.ordinarySymbols.includes('EEE'));
    assert.equal(methods.classifyC1InvestmentEntry(sample, '2026-12-21', {fill: combinedRecord.fills[1], order: reserveOrder}).entryType, 'Qualified Q5 reserve', 'Later ordinary retention does not rewrite original reserve-entry type');
    const tamperedSealAccount = clone(sample);
    tamperedSealAccount.weeklyState.FSeals.find(row => row.sourceDate === '2026-12-18').review.q5.reserve.symbol = 'OTHER';
    assert.equal(methods.classifyC1InvestmentEntry(tamperedSealAccount, '2026-12-21', {fill: combinedRecord.fills[1], order: reserveOrder}).methodology, 'Unknown or transitional methodology', 'Unverified altered seal evidence cannot establish methodology');
    const conflictingAccount = clone(sample);
    const conflictingSeal = conflictingAccount.weeklyState.FSeals.find(row => row.sourceDate === '2026-12-18');
    conflictingSeal.review.q5.ordinarySymbols.push('EEE'); resignSeal(conflictingSeal);
    assert.equal(methods.classifyC1InvestmentEntry(conflictingAccount, '2026-12-21', {fill: combinedRecord.fills[1], order: reserveOrder}).entryType, 'Unknown', 'Conflicting reserve and ordinary claims fail closed');
    assert.equal(methods.classifyC1InvestmentEntry({}, '2026-12-21', {fill: {symbol: 'MISS'}, order: {selection: 'ordinary'}}).methodology, 'Unknown or transitional methodology', 'Incomplete evidence remains unknown');
    const knownMath = summary.summarizeCompletedC1Investments([
      {completeHoldingPeriodVerified: true, netRealizedPnl: 10, buyCost: 100},
      {completeHoldingPeriodVerified: true, netRealizedPnl: -20, buyCost: 200},
      {completeHoldingPeriodVerified: true, netRealizedPnl: 0, buyCost: 50},
    ]);
    assert.equal(knownMath.completed, 3); assert.equal(knownMath.wins, 1); assert.equal(knownMath.losses, 1); assert.equal(knownMath.breakeven, 1);
    assert.equal(knownMath.averageReturnPct, 0); assert.equal(knownMath.medianReturnPct, 0);
    assert.equal(knownMath.winnerToLoserRatio, 1); assert.equal(knownMath.profitFactor, 0.5);
    assert.ok(Math.abs(knownMath.netExpectancyPerInvestment - (-10 / 3)) < 1e-12);
    const marked = methods.attachPerformanceQuotes([{symbol: 'CBOE', shares: 2, acquisitionCost: 100.2}], [{symbol: 'CBOE', price: 60, timestamp: Math.floor(now.getTime() / 1000) - 30, _fmpQuoteFetchedAt: new Date(now.getTime() - 10000).toISOString(), _fmpQuoteCache: 'live'}], now);
    assert.equal(marked[0].marketValue, 120);
    assert.equal(marked[0].unrealizedDollarPnl, 19.8);
    const staleMark = methods.attachPerformanceQuotes([{symbol: 'CBOE', shares: 2, acquisitionCost: 100.2}], [{symbol: 'CBOE', price: 60, timestamp: Math.floor(now.getTime() / 1000) - 30, _fmpQuoteFetchedAt: new Date(now.getTime() - 10000).toISOString(), _fmpQuoteCache: 'stale-fallback'}], now);
    assert.equal(staleMark[0].unrealizedDollarPnl, null, 'Stale provider data cannot appear as verified unrealized performance');

    const routeSource = fs.readFileSync(path.join(root, 'pages/api/c1-performance.js'), 'utf8');
    assert.equal(routeSource.includes('put('), false); assert.equal(routeSource.includes('updatePerformanceLedger'), false);
    const component = fs.readFileSync(path.join(root, 'components/C1PerformanceTab.js'), 'utf8');
    assert.ok(component.includes("method: 'GET'")); assert.ok(component.includes("'/api/c1-performance'"));
    assert.equal(component.includes("method: 'POST'"), false);
    assert.ok(component.includes('comparisonMobile'), 'Phone comparison uses stacked rows so the left measure column stays visible');
    assert.ok(component.includes('R6 GT10 with approved Q5'), 'Current approved methodology is the default comparison');
    assert.ok(component.includes('methodologyScorecards'), 'The authenticated response populates all method scorecards');
    assert.ok(component.includes('Saved estimate variance'), 'The UI exposes recorded estimate-to-fill variance without treating it as causal proof');
    assert.ok(component.includes('Operational incident evidence'), 'Unrecorded operational causation remains explicit');
    const page = fs.readFileSync(path.join(root, 'pages/index.js'), 'utf8');
    assert.ok(page.includes('dynamic(()=>import(\'../components/C1PerformanceTab\')'), 'Performance module loads as a separate on-demand chunk');
    assert.ok(page.includes('tab!=="performance"&&<button disabled={busy} onClick={handleReload}'), 'Trading reload control is not routed through the Performance tab');
    console.log('PASS: actual default production GET path reads the scoped existing account once, aggregates real reconciled investment periods, rejects mutations and owner mismatch, withholds unverified/open periods, returns sanitized outages, and writes no financial data.');
  } finally {
    if (priorEnvironment === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = priorEnvironment;
    if (priorCommit === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA; else process.env.VERCEL_GIT_COMMIT_SHA = priorCommit;
    if (priorOwnerMode === undefined) delete process.env.C1_OWNER_ACCESS_MODE; else process.env.C1_OWNER_ACCESS_MODE = priorOwnerMode;
    if (priorOwnerHash === undefined) delete process.env.C1_OWNER_ACCOUNT_SHA256; else process.env.C1_OWNER_ACCOUNT_SHA256 = priorOwnerHash;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
