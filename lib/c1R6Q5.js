// The only inputs are the completed review, its original rank-six facts and
// reconciled ownership at that close. A nomination grants no opening authority.
import {c1StockCooldownExpiry} from './c1AccountStockCooldown';
import {isUsMarketSessionDay} from './marketSession';

const name = s => typeof s === 'string' && s.length > 0 && s === s.trim();
const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d && isUsMarketSessionDay(d);
const same = (a, b) => Array.isArray(a) && a.length === b.length && a.every((s, i) => s === b[i]);

// The account's "active" field is relative to its observation date. A clock
// expiring on F itself no longer bars the next opening, including after holidays.
function confirmedLocks(evidence, sourceDate, held) {
  if (evidence?.complete !== true || !Array.isArray(evidence.stockCooldowns) ||
      !Array.isArray(evidence.accountingRestrictions)) return null;
  const locks = new Set();
  for (const row of evidence.stockCooldowns) {
    if (!name(row?.symbol) || !day(row.expiresAfterSession)) return null;
    if (row.expiresAfterSession <= sourceDate) continue;
    if (locks.has(row.symbol) || held.has(row.symbol) || row.loss !== true ||
        row.completeHoldingPeriodVerified !== true || !Number.isFinite(row.netRealizedPnl) ||
        row.netRealizedPnl >= -1e-7 || !day(row.triggerDate) || row.triggerDate > sourceDate ||
        ![10, 15].includes(row.durationSessions)) return null;
    const clock = c1StockCooldownExpiry(row.triggerDate, row.durationSessions);
    if (row.expiresAfterSession !== clock.expiresAfterSession ||
        (row.resumesOn !== undefined && row.resumesOn !== clock.resumesOn)) return null;
    locks.add(row.symbol);
  }
  return locks;
}

// Apply the same priority and sector walk as reviewRankSixF. The held set
// used to evaluate the source and its unknown evidence is never altered.
function ordinary(ranked, held, excluded) {
  const choices = [], retainedSymbols = [], sectors = new Set();
  let skipped = 0;
  function offer(row, retained) {
    if (choices.length === 3 || choices.includes(row)) return;
    if (sectors.has(row.sector)) { skipped++; return; }
    choices.push(row);
    sectors.add(row.sector);
    if (retained) retainedSymbols.push(row.symbol);
  }
  for (const row of ranked.slice(0, 6))
    if (held.has(row.symbol) && !excluded?.has(row.symbol)) offer(row, true);
  for (const row of ranked) {
    if (choices.length === 3) break;
    offer(row, false);
  }
  return {choices, retainedSymbols, skipped};
}

function trendResult(trend, symbol, sourceDate) {
  const block = trend?.block?.(symbol, sourceDate);
  if (block === null) return null;
  return ['r6-trend-invalidation','r6-first-close-exit'].includes(block) ? block : 'r6-trend-unverified';
}

function requalify(symbol, held, names, trend, sourceDate) {
  if (!symbol) return null;
  if (!held.has(symbol)) return {symbol, status:'exited', reason:'closed'};
  if (!names.includes(symbol)) return {symbol, status:'failed', reason:'ordinary-assignment-failed'};
  const reason = trendResult(trend, symbol, sourceDate);
  if (reason === 'r6-trend-unverified') return {symbol, status:'unverified', reason};
  if (reason) return {symbol, status:'failed', reason};
  return {symbol, status:'passed', reason:'ordinary-assignment'};
}

function nominate({choices, ranked, priorReserve, trend, issuerOf, sourceDate, evidence, held, locks}) {
  if (!locks || choices.filter(row => locks.has(row.symbol)).length < 2 || typeof issuerOf !== 'function') return null;
  const uncertain = new Set();
  for (const row of evidence.accountingRestrictions) {
    if (!name(row?.symbol) || !day(row.expiresAfterSession)) return null;
    if (row.expiresAfterSession > sourceDate) uncertain.add(row.symbol);
  }
  const issuers = choices.map(row => issuerOf(row.symbol));
  if (!issuers.every(name) || choices.some(row => uncertain.has(row.symbol))) return null;
  // Iterate blocked seats in their original order. Every other seat, even a
  // blocked one, reserves its original sector and issuer. Stop at the first fit.
  for (const [index, original] of choices.entries()) {
    if (!locks.has(original.symbol)) continue;
    for (const row of ranked.slice(0, 6)) {
      const s = row.symbol;
      if (s === priorReserve || held.has(s) || choices.includes(row) || locks.has(s) ||
          s === 'SCHW' || s === 'MSTR') continue;
      if (choices.some((peer, i) => i !== index && peer.sector === row.sector)) continue;
      const issuer = issuerOf(s);
      if (!name(issuer) || uncertain.has(s)) return null;
      if (issuers.some((peer, i) => i !== index && peer === issuer)) continue;
      const failure = trendResult(trend, s, sourceDate);
      if (failure === 'r6-trend-unverified') return null;
      if (failure) continue;
      return {symbol:s, replaced:original.symbol, rank:row.eligibleRank};
    }
  }
  return null;
}

export function applyR6Q5({review, ranked, sourceDate, heldSymbols, priorReserve = null, priorExited = false, liquidations = [], evidence, trend, issuerOf}) {
  const unavailable = () => !priorReserve ? review : {...review, q5:{
    ordinarySymbols:review.targetSymbols || [], reserve:null,
    requalification:{symbol:priorReserve, status:'unverified', reason:'source-unverified'},
  }};
  if (!review?.reviewComplete || review.sourceDate !== sourceDate || !day(sourceDate) ||
      !Array.isArray(heldSymbols) || !heldSymbols.every(name) || !Array.isArray(review.targetSymbols) ||
      !Array.isArray(review.unknownEvidence) || review.unknownEvidence.length) return unavailable();
  const held = new Set(heldSymbols);
  if (held.size !== heldSymbols.length || (review.heldSymbols && !same(review.heldSymbols, [...held].sort())))
    return unavailable();
  const locks = confirmedLocks(evidence, sourceDate, held);
  if (!liquidations.length && !priorReserve && (!locks || review.targetSymbols.filter(s => locks.has(s)).length < 2)) return review;

  const facts = review.feasibleConstruction;
  if (!Array.isArray(ranked) || facts?.knownEligiblePeers !== ranked.length ||
      new Set(ranked.map(row => row?.symbol)).size !== ranked.length ||
      ranked.some((row, i) => !name(row?.symbol) || !name(row.sector) || row.eligibleRank !== i + 1 ||
        !Number.isFinite(row.MOM) || !row.eligible || row.native?.status !== 'KNOWN_TRUE' ||
        !row.native.allowed || !(row.native.close >= 5) || !Number.isFinite(row.native.close) ||
        row.hard?.status !== 'KNOWN_TRUE' || !row.hard.allowed ||
        (i && (row.MOM > ranked[i-1].MOM || row.MOM === ranked[i-1].MOM && row.symbol < ranked[i-1].symbol))))
    return unavailable();
  const baseline = ordinary(ranked, held, null);
  if (!same(review.targetSymbols, baseline.choices.map(r => r.symbol))) return unavailable();
  // A still-open failed investment has no ordinary holding preference.
  // The rank walk itself is unchanged. A ranked exit can never turn into a buy.
  const excluded = new Set(liquidations.map(p => p.symbol));
  if (priorReserve && !priorExited && held.has(priorReserve)) excluded.add(priorReserve);
  const slate = excluded.size ? ordinary(ranked, held, excluded) : baseline;
  const ordinarySymbols = slate.choices.map(r => r.symbol);
  const requalification = requalify(priorReserve, priorExited ? new Set() : held, ordinarySymbols, trend, sourceDate);
  const reserve = facts.unknownPeersWithheld === 0 && requalification?.status !== 'unverified'
    ? nominate({choices:slate.choices, ranked, priorReserve, trend, issuerOf, sourceDate, evidence, held, locks})
    : null;
  if (!reserve && !requalification && !liquidations.length) return review;
  const selected = slate.choices.map(row => row.symbol === reserve?.replaced ? ranked[reserve.rank-1] : row);
  const targetRows = selected.map(({symbol, MOM, sector, native, hard}) =>
    ({symbol, MOM, sector, FNativeEvidence:native, FHardEvidence:hard}));
  const selectedTargetRanks = selected.map(row => ({
    symbol:row.symbol, rank:row.eligibleRank,
    selection:row.symbol === reserve?.symbol ? 'qualified-reserve' :
      slate.retainedSymbols.includes(row.symbol) ? 'F-held-within-rank-six' : 'original-full-eligible-traversal',
  }));
  return {...review, targetSymbols:selected.map(r => r.symbol), targetRows,
    rankRetentionConstruction:{...review.rankRetentionConstruction, retainedSymbols:slate.retainedSymbols, selectedTargetRanks},
    feasibleConstruction:{...facts, sectorSkippedEligiblePeers:slate.skipped, selectedSectors:selected.map(r => r.sector)},
    q5:{ordinarySymbols, reserve, requalification}};
}
