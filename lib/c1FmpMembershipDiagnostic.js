import { createHash } from 'node:crypto';
import { fetchFmpResponse, readFmpJsonResponse, fmpApiKey } from './fmpTransport';
import { latestCompletedMarketSessionDay } from './marketSession';

const sha256 = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const cleanSymbol = value => typeof value === 'string' && /^[A-Z][A-Z0-9.-]{0,14}$/.test(value.trim().toUpperCase())
  ? value.trim().toUpperCase() : null;
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) ? value : null;

// This is a read-only subscription probe. It records source shape and hashes,
// never publishes membership authority or changes account/trading decisions.
export async function collectC1FmpMembershipDiagnostic({
  fetcher = fetch, apiKey = fmpApiKey({ allowLegacy: true }), now = new Date(), timeoutMs = 12000,
} = {}) {
  const unavailable = failureCode => ({
    contract: 'c1-fmp-membership-diagnostic-v1',
    status: 'unavailable',
    source: 'FMP',
    sourceSessionDate: latestCompletedMarketSessionDay(now),
    failureCode,
    executable: false,
  });
  if (!apiKey) return unavailable('NOT_CONFIGURED');
  async function request(endpoint) {
    let response;
    try {
      const url = new URL('https://financialmodelingprep.com/stable/' + endpoint);
      url.searchParams.set('apikey', apiKey);
      response = await fetchFmpResponse(url.toString(), {
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.max(1000, Math.min(15000, timeoutMs))),
      }, { fetcher });
    } catch {
      const error = new Error('FMP membership request unavailable');
      error.code = 'NETWORK_OR_TIMEOUT';
      throw error;
    }
    if (!response?.ok) {
      const status = Number(response?.status);
      const error = new Error('FMP membership request unavailable');
      error.code = Number.isInteger(status) && status >= 400 && status <= 599
        ? 'HTTP_' + status : 'BAD_RESPONSE';
      throw error;
    }
    try {
      const body = await readFmpJsonResponse(response);
      const rows = Array.isArray(body) ? body : body?.historical;
      if (!Array.isArray(rows) || !rows.length) {
        const error = new Error('FMP membership response invalid');
        error.code = 'INVALID_PAYLOAD';
        throw error;
      }
      return rows;
    } catch {
      const error = new Error('FMP membership response invalid');
      error.code = 'INVALID_PAYLOAD';
      throw error;
    }
  }

  try {
    const [currentRows, historicalRows] = await Promise.all([
      request('sp500-constituent'),
      request('historical-sp500-constituent'),
    ]);
    const symbols = currentRows.map(row => cleanSymbol(row?.symbol)).filter(Boolean);
    const distinct = new Set(symbols);
    const historyDates = historicalRows.map(row => isoDate(row?.date)).filter(Boolean).sort();
    const publicationFields = ['publishedAt', 'publishedDate', 'announcementAt', 'announcedAt', 'availableAt'];
    const rowsWithPublicationTime = historicalRows.filter(row =>
      publicationFields.some(key => typeof row?.[key] === 'string' && Number.isFinite(Date.parse(row[key])))).length;
    const additions = historicalRows.filter(row => cleanSymbol(row?.addedTicker)).length;
    const removals = historicalRows.filter(row => cleanSymbol(row?.removedTicker)).length;
    const changedRows = historicalRows.filter(row => cleanSymbol(row?.addedTicker) || cleanSymbol(row?.removedTicker)).length;
    if (symbols.length < 450 || symbols.length > 550 || distinct.size !== symbols.length ||
        currentRows.some(row => !cleanSymbol(row?.symbol))) return unavailable('CURRENT_MEMBERSHIP_INVALID');
    return {
      contract: 'c1-fmp-membership-diagnostic-v1',
      status: 'collected',
      source: 'FMP',
      sourceSessionDate: latestCompletedMarketSessionDay(now),
      collectedAt: now.toISOString(),
      executable: false,
      current: {
        rows: currentRows.length,
        distinctSymbols: distinct.size,
        sectorCoverage: currentRows.filter(row => typeof row?.sector === 'string' && row.sector.trim()).length,
        issuerIdCoverage: currentRows.filter(row => /^\d{1,10}$/.test(String(row?.cik || ''))).length,
        sha256: sha256(currentRows),
      },
      historical: {
        rows: historicalRows.length,
        changedRows,
        additions,
        removals,
        firstEventDate: historyDates[0] || null,
        latestEventDate: historyDates.at(-1) || null,
        rowsWithPublicationTime,
        sha256: sha256(historicalRows),
      },
      interpretation: {
        updateCycle: 'daily',
        publicationTimeEvidence: rowsWithPublicationTime ? 'partial' : 'absent',
        historicalCompleteness: 'not-established',
        stableSecurityIdentity: 'issuer identifiers do not prove share-class identity',
        advanceAnnouncementCoverage: 'not-provided',
        postEffectiveMembership: 'current-list receipt captured; historical changes remain a cross-check',
      },
    };
  } catch (error) {
    const code = ['NETWORK_OR_TIMEOUT', 'INVALID_PAYLOAD', 'CURRENT_MEMBERSHIP_INVALID', 'BAD_RESPONSE'].includes(error?.code) ||
      /^HTTP_[1-5]\d\d$/.test(error?.code || '') ? error.code : 'PROVIDER_UNAVAILABLE';
    return unavailable(code);
  }
}
