import {createHash} from 'node:crypto';
import {get} from '@vercel/blob';
import {rejectUnauthorizedC1Owner} from '../../lib/c1OwnerAccess';
import {c1CashAccountingForAccount} from '../../lib/c1BrokerCashJournal';
import {reconcileC1AccountInvestmentPeriods} from '../../lib/c1AccountStockCooldown';
import {latestCompletedMarketSessionDay} from '../../lib/marketSession';
import {fetchFmpQuote} from '../../lib/fmpQuotes';
import {summarizeCompletedC1Investments} from '../../lib/c1PerformanceRead';
import {attachPerformanceQuotes, buildC1PerformanceDetails} from '../../lib/c1PerformanceDetails';

const fromFmpSymbol = value => String(value || '').replace('-', '.').toUpperCase().trim();

function decodeReadOnlyAccountEnvelope(record) {
  if (record?.contract !== 'c1-private-account-r6-reader-v1') return record;
  const account = record.account, expectedReader = account?.firstR6SourceAdmission
    ? 'c1-r6-owner-approved-first-selection-source-v2'
    : 'c1-r6-feasible-weekly-retain-six-v1';
  const digest = account ? createHash('sha256').update(JSON.stringify(account)).digest('hex') : '';
  if (record.minimumReader !== expectedReader || record.financialPolicy !== 'c1-account-policy-v2' ||
      account?.contract !== 'c1-private-account-v1' ||
      account?.weeklyPolicy?.contract !== 'c1-r6-feasible-weekly-retain-six-v1' || digest !== record.accountSHA256) {
    throw new Error('Saved account envelope is incompatible or changed');
  }
  return account;
}

async function readSavedC1Account(key, environment, commit) {
  const scope = environment === 'production' ? 'production' : `preview-${commit}`;
  const path = `c1-accounts-v1/${scope}/${createHash('sha256').update(key).digest('hex')}.json`;
  const response = await get(path, {access: 'private', useCache: false, headers: {'accept-encoding': 'identity'}});
  if (!response) return null;
  if (response.statusCode !== 200 || !response.blob?.etag) throw new Error('Saved account storage unavailable');
  const record = JSON.parse(await new Response(response.stream).text());
  return decodeReadOnlyAccountEnvelope(record);
}

export function createC1PerformanceHandler({
  readAccount = readSavedC1Account,
  environment = process.env.VERCEL_ENV || 'local',
  commit = process.env.VERCEL_GIT_COMMIT_SHA || 'local',
  clock = () => new Date(),
} = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Allow', 'GET');
    if (req.method !== 'GET') return res.status(405).json({error: 'Method not allowed'});
    const authorization = String(req.headers.authorization || '');
    const key = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(key)) return res.status(401).json({error: 'Your existing portfolio sync key is required.'});
    if (rejectUnauthorizedC1Owner(res, {key, environment, surface: 'account'})) return;
    try {
      const account = await readAccount(key, environment, commit);
      if (!account) return res.status(404).json({error: 'No saved C1 account is available for this key.'});
      if (account.contract !== 'c1-private-account-v1' || !Array.isArray(account.records) || !account.adoption?.seeds) {
        return res.status(409).json({error: 'The saved C1 account history is not compatible with this read-only view.'});
      }
      const nowValue = clock(), now = nowValue instanceof Date ? nowValue : new Date(nowValue);
      const asOfSession = latestCompletedMarketSessionDay(now) || account.records.at(-1)?.date || account.adoption.sourceSessionDate;
      const cashAccounting = c1CashAccountingForAccount(account);
      const facts = reconcileC1AccountInvestmentPeriods(account, {
        date: asOfSession,
        now,
        cashAccounting,
      });
      const completed = summarizeCompletedC1Investments(facts.periods);
      const unverifiedCompletedPeriods = facts.periods.filter(period => period.completeHoldingPeriodVerified !== true).length;
      const detail = buildC1PerformanceDetails({account, periods: facts.periods, openInvestments: facts.openInvestments, cashAccounting, asOfSession,
        summarize: summarizeCompletedC1Investments});
      const requestedSymbols = [...new Set(detail.openInvestments.map(position => position.symbol))];
      const quoteResults = await Promise.all(requestedSymbols.map(async symbol => {
        try {
          const quote = await fetchFmpQuote(symbol, {timeoutMs: 6500});
          return {...quote, symbol: fromFmpSymbol(quote.symbol)};
        } catch { return null; }
      }));
      detail.openInvestments = attachPerformanceQuotes(detail.openInvestments, quoteResults.filter(Boolean), now);
      const openInvestmentDetails = detail.openInvestments;
      delete detail.openInvestments;
      return res.status(200).json({
        contract: 'c1-read-only-performance-v1',
        asOfSession,
        summary: completed,
        unverifiedCompletedPeriods,
        openInvestments: facts.openInvestments.length,
        openInvestmentDetails,
        ...detail,
        source: 'saved C1 account fills and reconciled investment periods',
        brokerageReconciled: false,
      });
    } catch {
      return res.status(503).json({error: 'Saved investment history is temporarily unavailable.', code: 'C1_PERFORMANCE_READ_UNAVAILABLE'});
    }
  };
}

export default createC1PerformanceHandler();
