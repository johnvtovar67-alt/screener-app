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
function accountFixture() {
  const adoptionDate = '2026-11-30';
  const account = {
    contract: 'c1-private-account-v1', revision: 7,
    adoption: {sourceSessionDate: adoptionDate, seeds: {
      base: seed('base', [{symbol: 'OLD', shares: 5, entryPrice: 100, openedAt: '2026-11-20'}]),
      cooldown15: seed('cooldown15'), sector40: seed('sector40'),
    }}, records: [
      record('2026-12-01', [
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
      record('2026-12-04', [fill('old-close', 'base-sell-old', 'OLD', 'sell', 5, 105, 0.5, '2026-12-04T15:00:00.000Z')],
        [{id: 'base-sell-old', symbol: 'OLD', side: 'sell', sleeve: 'base'}]),
      record('2026-12-09', [fill('buy-b', 'base-buy-bbb', 'BBB', 'buy', 5, 20, 0.5, '2026-12-09T15:00:00.000Z')],
        [{id: 'base-buy-bbb', symbol: 'BBB', side: 'buy', sleeve: 'base'}]),
      record('2026-12-10', [fill('sell-b', 'base-sell-bbb', 'BBB', 'sell', 5, 18, 0.5, '2026-12-10T15:00:00.000Z')],
        [{id: 'base-sell-bbb', symbol: 'BBB', side: 'sell', sleeve: 'base'}]),
      record('2026-12-11', [fill('buy-open', 'base-buy-open', 'OPEN', 'buy', 2, 50, 0.2, '2026-12-11T15:00:00.000Z')],
        [{id: 'base-buy-open', symbol: 'OPEN', side: 'buy', sleeve: 'base'}]),
    ], weeklyPolicy: {contract: 'c1-r6-feasible-weekly-retain-six-v1'},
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
    assert.equal(good.statusCode, 200);
    assert.equal(good.headers['Cache-Control'], 'no-store, max-age=0');
    assert.equal(good.headers.Allow, 'GET');
    assert.equal(state.reads, 1);
    assert.equal(state.writes, 0, 'Default production entry point has no storage writer');
    assert.deepEqual(state.paths, [`c1-accounts-v1/production/${crypto.createHash('sha256').update(key).digest('hex')}.json`]);
    assert.equal(state.bytes, before, 'Read-only request leaves the durable record byte-identical');
    assert.equal(good.body.contract, 'c1-read-only-performance-v1');
    assert.equal(good.body.summary.completed, 2, 'One investment across two sleeves counts once');
    assert.equal(good.body.summary.wins, 1); assert.equal(good.body.summary.losses, 1);
    assert.ok(Math.abs(good.body.summary.totalNetRealizedPnl - 137) < 1e-8, 'Partial sales, multi-sleeve basis, and both episodes aggregate once');
    assert.ok(good.body.summary.averageReturnPct > 0 && good.body.summary.averageReturnPct < 4, 'Winning and losing returns use verified episode cost basis and recorded fees');
    assert.equal(good.body.unverifiedCompletedPeriods, 1, 'Adopted lifecycle with incomplete basis is excluded');
    assert.equal(good.body.openInvestments, 1, 'Open investments are not classified as completed outcomes');
    assert.equal(Object.hasOwn(good.body, 'records'), false, 'Raw saved account and transaction history are not returned');
    assert.equal(Object.hasOwn(good.body.summary, 'verifiedPeriods'), false, 'Individual investment records are not returned');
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

    const routeSource = fs.readFileSync(path.join(root, 'pages/api/c1-performance.js'), 'utf8');
    assert.equal(routeSource.includes('put('), false); assert.equal(routeSource.includes('updatePerformanceLedger'), false);
    const component = fs.readFileSync(path.join(root, 'components/C1PerformanceTab.js'), 'utf8');
    assert.ok(component.includes("method: 'GET'")); assert.ok(component.includes("'/api/c1-performance'"));
    assert.equal(component.includes("method: 'POST'"), false);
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
