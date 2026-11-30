import {fetchFmpResponse, readFmpJsonResponse, fmpApiKey} from "./fmpTransport";
// Request-driven screen producer. The HTTP compatibility adapter lives in pages/api/top5.js.
// Broad opportunity engine: score -> standalone expert decision -> event risk -> historical timing -> relative capital decision.

import {
  compositeScore,
  calcFundamentalScore,
  calcTechnicalScore,
  calcMomentumScore,
  calcRelativeStrengthScore,
  calcAsymmetryScore,
  calcTriggerScore,
  getRecommendation,
  buildTechnicalSnapshot,
  buildFundamentalSnapshot,
} from "./scoring";
import { applyExpertDecision } from "./expertDecision";
import { fetchEventRiskMap, applyEventRiskGate } from "./eventRisk";
import {
  fetchEntryTimingMap,
  applyEntryTimingGate,
} from "./entryTiming";
import {
  latestCompletedMarketSessionDay,
  projectedFullDayVolume,
} from "./marketSession";
import {
  finalizeBroadOpportunityDecisions,
  relativeCapitalScore,
  recentStrongBuySymbols,
} from "./opportunityDecision";
import { seedDurableStrongBuyMemory } from "./strongBuyPersistence";
import { applyPersonalCapitalPolicy } from "./personalCapitalPolicy";
import {
  fetchFmpFundamentals,
  mergeFundamentals,
} from "./fmpFundamentals";
import {
  marketCycleProxySymbols,
  marketCycleMemberSymbols,
  discoverMarketCycles,
  discoverMarketCycleCandidates,
} from "./marketCycleUniverse";
import { getFullMarketDiscovery } from "./fullMarketDiscovery";
import { updatePerformanceLedger } from "./performanceStore";
import { applyV11ProductionPolicy } from "./v11ProductionPolicy";
import { getV11ProductionSnapshot } from "./v11ProductionSnapshot";
import {c1FullUniverseSelectionApplies} from "./c1QualifiedSelection";
import {collectC1UniverseEvents} from "./c1UniverseVerification";

import { top5Phase, top5Fetch, top5Count, top5WithinBudget, assertTop5Active, isTop5Deadline, top5RemainingBudgetMs } from "./top5Diagnostics";

const MAX_AUTOMATIC_VERIFICATION_PASS = 20;
const normalizeSymbol = (s) =>
    String(s || "")
      .replace("-", ".")
      .toUpperCase()
      .trim(),
  toFmpSymbol = (s) =>
    String(s || "")
      .replace(".", "-")
      .toUpperCase()
      .trim(),
  uniqueSymbols = (a) => [
    ...new Set((a || []).map(normalizeSymbol).filter(Boolean)),
  ];
const THEMES = {
  "AI Compute & Platforms": [
    "NVDA",
    "AMD",
    "AVGO",
    "ARM",
    "MU",
    "SMCI",
    "DELL",
    "HPE",
    "PLTR",
    "ORCL",
    "MSFT",
    "GOOGL",
    "GOOG",
    "META",
    "AMZN",
    "AAPL",
  ],
  "AI Networking": [
    "ANET",
    "CSCO",
    "NTAP",
    "JNPR",
    "FFIV",
    "CIEN",
    "MRVL",
    "COHR",
    "AAOI",
  ],
  Cybersecurity: ["CRWD", "PANW", "NET", "ZS", "DDOG", "SNOW", "MDB"],
  "Power & Electrification": [
    "ETN",
    "PWR",
    "VRT",
    "FIX",
    "EME",
    "GEV",
    "CEG",
    "VST",
    "NRG",
    "TLN",
  ],
  "Digital Infrastructure": ["EQIX", "DLR", "AMT", "XYL", "WTS", "HUBB", "NVT"],
  "Nuclear / Baseload": [
    "CCJ",
    "UEC",
    "UUUU",
    "LEU",
    "BWXT",
    "SMR",
    "OKLO",
    "NNE",
    "NXE",
    "DNN",
  ],
  "BTC / Digital Assets": [
    "MSTR",
    "MARA",
    "RIOT",
    "CLSK",
    "IREN",
    "WULF",
    "HUT",
    "BTDR",
    "CIFR",
    "BITF",
    "COIN",
    "HOOD",
    "SQ",
  ],
  "Space & Satellites": ["RKLB", "ASTS", "RDW", "BKSY", "IRDM"],
  "Defense & National Security": [
    "RTX",
    "LHX",
    "NOC",
    "LMT",
    "HII",
    "GD",
    "KTOS",
  ],
  "Autonomy & Drones": ["AVAV", "ONDS"],
  "Robotics & Automation": ["ROK", "TER", "CGNX", "SYM", "ISRG"],
  "Industrial Software": ["ADSK", "PTC", "SNPS", "CDNS"],
  "Quantum Computing": ["IONQ", "RGTI", "QBTS", "QUBT", "ARQQ", "IBM", "HON"],
  "Platform Biotech": [
    "MRNA",
    "RXRX",
    "SDGR",
    "CRSP",
    "BEAM",
    "IOVA",
    "VKTX",
    "ALMS",
    "HIMS",
  ],
};
const PRIMARY_THEME_BY_SYMBOL = Object.fromEntries(
    Object.entries(THEMES).flatMap(([theme, symbols]) =>
      symbols.map((s) => [s, theme]),
    ),
  ),
  CORE_OPPORTUNITY_SYMBOLS = Object.keys(PRIMARY_THEME_BY_SYMBOL),
  EXCLUDED = new Set(["ABB", "ABBNY"]);
const THEME_CONFIG = {
  opportunities: {
    name: "Best Opportunities",
    description:
      "Fresh-capital screen using absolute qualification followed by historical entry timing and relative capital ranking.",
    symbols: CORE_OPPORTUNITY_SYMBOLS,
  },
  broad: {
    name: "Best Opportunities",
    description:
      "Fresh-capital screen using absolute qualification followed by historical entry timing and relative capital ranking.",
    symbols: CORE_OPPORTUNITY_SYMBOLS,
  },
  ai_compute: {
    name: "AI Compute & Platforms",
    symbols: THEMES["AI Compute & Platforms"],
  },
  ai_networking: { name: "AI Networking", symbols: THEMES["AI Networking"] },
  cybersecurity: { name: "Cybersecurity", symbols: THEMES.Cybersecurity },
  power: {
    name: "Power & Electrification",
    symbols: THEMES["Power & Electrification"],
  },
  digital_infra: {
    name: "Digital Infrastructure",
    symbols: THEMES["Digital Infrastructure"],
  },
  nuclear: {
    name: "Nuclear / Baseload",
    symbols: THEMES["Nuclear / Baseload"],
  },
  btc: {
    name: "BTC / Digital Assets",
    symbols: THEMES["BTC / Digital Assets"],
  },
  defense: {
    name: "Defense & National Security",
    symbols: THEMES["Defense & National Security"],
  },
  space: { name: "Space & Satellites", symbols: THEMES["Space & Satellites"] },
  drones: { name: "Autonomy & Drones", symbols: THEMES["Autonomy & Drones"] },
  robotics: {
    name: "Robotics & Automation",
    symbols: THEMES["Robotics & Automation"],
  },
  industrial_software: {
    name: "Industrial Software",
    symbols: THEMES["Industrial Software"],
  },
  quantum: { name: "Quantum Computing", symbols: THEMES["Quantum Computing"] },
  biotech: { name: "Platform Biotech", symbols: THEMES["Platform Biotech"] },
};
const getThemeConfig = (k) =>
    THEME_CONFIG[String(k || "opportunities").toLowerCase()] ||
    THEME_CONFIG.opportunities,
  toNumber = (v, f = null) => {
    if (v == null || v === "") return f;
    const n = Number(
      typeof v === "string" ? v.replace("%", "").replace(/,/g, "").trim() : v,
    );
    return Number.isFinite(n) ? n : f;
  },
  toPositiveNumber = (v, f = null) => {
    const n = toNumber(v, f);
    return n != null && n > 0 ? n : f;
  };
function normalizeDailyPct({ price, previousClose, change, rawPct }) {
  let pct = toNumber(rawPct);
  if (price && previousClose) {
    const x = ((price - previousClose) / previousClose) * 100;
    if (pct === null || Math.abs(pct) > 25 || Math.abs(pct - x) > 5) pct = x;
  }
  if (pct === null && change != null && previousClose)
    pct = (change / previousClose) * 100;
  return pct;
}
function normalizeQuote(r = {}) {
  const symbol = normalizeSymbol(r.symbol),
    price = toPositiveNumber(r.price),
    previousClose = toPositiveNumber(r.previousClose),
    change = toNumber(r.change),
    dayChangePct = normalizeDailyPct({
      price,
      previousClose,
      change,
      rawPct: r.changesPercentage ?? r.changePercentage ?? r.changePercent,
    });
  return {
    ...r,
    symbol,
    ticker: symbol,
    name: r.name || r.companyName || symbol,
    companyName: r.companyName || r.name || symbol,
    price,
    currentPrice: price,
    lastPrice: price,
    close: price,
    previousClose,
    change,
    dayChangePct,
    changesPercentage: dayChangePct,
    changePercent: dayChangePct,
    marketCap: toPositiveNumber(r.marketCap),
    volume: toPositiveNumber(r.volume),
    avgVolume: toPositiveNumber(r.avgVolume),
    priceAvg50: toPositiveNumber(r.priceAvg50),
    fiftyDayAverage: toPositiveNumber(r.priceAvg50 ?? r.fiftyDayAverage),
    priceAvg200: toPositiveNumber(r.priceAvg200),
    twoHundredDayAverage: toPositiveNumber(
      r.priceAvg200 ?? r.twoHundredDayAverage,
    ),
    yearHigh: toPositiveNumber(r.yearHigh),
    yearLow: toPositiveNumber(r.yearLow),
    eps: toNumber(r.eps),
    pe: toNumber(r.pe),
    beta: toNumber(r.beta, null),
    exchange: r.exchange || r.exchangeShortName || "",
    timestamp: r.timestamp || null,
  };
}

// FMP quote resilience: use batch first, then a bounded stable single-quote emergency path.
// The emergency path is intentionally capped so a batch outage cannot become a request storm.
const QUOTE_CACHE_KEY = "__screenerFmpQuoteCacheV4",
  QUOTE_INFLIGHT_KEY = "__screenerFmpQuoteInflightV4",
  QUOTE_COOLDOWN_KEY = "__screenerFmpQuoteCooldownV4";
const QUOTE_BATCH_CONCURRENCY = 5;
const QUOTE_TTL_MS = 60 * 1000,
  QUOTE_STALE_MS = 24 * 60 * 60 * 1000,
  QUOTE_COOLDOWN_MS = 20 * 1000,
  QUOTE_BATCH_SIZE = 40,
  QUOTE_TIMEOUT_MS = 7000,
  SINGLE_FALLBACK_LIMIT = 8,
  SINGLE_CONCURRENCY = 2;
const quoteCache = () =>
  globalThis[QUOTE_CACHE_KEY] instanceof Map
    ? globalThis[QUOTE_CACHE_KEY]
    : (globalThis[QUOTE_CACHE_KEY] = new Map());
const quoteInflight = () =>
  globalThis[QUOTE_INFLIGHT_KEY] instanceof Map
    ? globalThis[QUOTE_INFLIGHT_KEY]
    : (globalThis[QUOTE_INFLIGHT_KEY] = new Map());
const quoteCooldownUntil = () => Number(globalThis[QUOTE_COOLDOWN_KEY] || 0);
const setQuoteCooldown = (ms) => {
  assertTop5Active();
  globalThis[QUOTE_COOLDOWN_KEY] = Math.max(
    quoteCooldownUntil(),
    Date.now() + ms,
  );
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const asQuoteArray = (data) =>
  Array.isArray(data)
    ? data.filter(Boolean)
    : data && typeof data === "object"
      ? [data]
      : [];
function chunks(a, size = QUOTE_BATCH_SIZE) {
  const out = [];
  for (let i = 0; i < a.length; i += size) out.push(a.slice(i, i + size));
  return out;
}
async function fetchStableQuoteBatch(symbols, key) {
  if (!symbols.length) return [];
  const joined = symbols.map(toFmpSymbol).join(","),
    url = `https://financialmodelingprep.com/stable/batch-quote?symbols=${encodeURIComponent(joined)}&apikey=${key}`;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), QUOTE_TIMEOUT_MS);
    try {
      const r = await fetchFmpResponse(url, { signal: controller.signal }, { fetcher: top5Fetch });
      if (r.ok) return asQuoteArray(await readFmpJsonResponse(r));
      const text = await r.text().catch(() => "");
      const err = new Error(
        `FMP quote request failed: ${r.status}${text ? ` - ${text}` : ""}`,
      );
      err.status = r.status;
      lastError = err;
      if (r.status === 429) {
        setQuoteCooldown(QUOTE_COOLDOWN_MS);
        if (attempt === 0) {
          await sleep(900);
          continue;
        }
      }
      if (r.status === 402 || r.status === 403 || r.status === 404) throw err;
      if (r.status >= 500 && attempt === 0) {
        await sleep(500);
        continue;
      }
      throw err;
    } catch (e) {
      if (isTop5Deadline(e)) throw e;
      assertTop5Active();
      lastError = e;
      if (
        e?.status === 402 ||
        e?.status === 403 ||
        e?.status === 404 ||
        e?.status === 429
      )
        throw e;
      if (attempt === 0) {
        await sleep(400);
        continue;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error("FMP quote request failed.");
}
async function fetchStableSingleQuote(symbol, key) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), QUOTE_TIMEOUT_MS);
  try {
    const url = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(toFmpSymbol(symbol))}&apikey=${key}`;
    const r = await fetchFmpResponse(url, { signal: controller.signal }, { fetcher: top5Fetch });
    if (!r.ok) {
      const e = new Error(`FMP single quote failed: ${r.status}`);
      e.status = r.status;
      throw e;
    }
    const data = await readFmpJsonResponse(r),
      row = Array.isArray(data) ? data[0] : data;
    assertTop5Active();
    return row && (row.symbol || row.price) ? row : null;
  } finally {
    clearTimeout(timer);
  }
}
async function emergencySingleQuoteFallback(symbols, key) {
  const ordered = uniqueSymbols(symbols).slice(0, SINGLE_FALLBACK_LIMIT),
    rows = [];
  for (let i = 0; i < ordered.length; i += SINGLE_CONCURRENCY) {
    const group = ordered.slice(i, i + SINGLE_CONCURRENCY);
    const got = await Promise.all(
      group.map((s) =>
        fetchStableSingleQuote(s, key).catch((e) => {
          if (isTop5Deadline(e)) throw e;
          assertTop5Active();
          if (e?.status === 429) setQuoteCooldown(QUOTE_COOLDOWN_MS);
          return null;
        }),
      ),
    );
    for (const row of got) if (row) rows.push(row);
    if (rows.length >= SINGLE_FALLBACK_LIMIT) break;
    if (Date.now() < quoteCooldownUntil() && rows.length) break;
  }
  return rows;
}
async function fetchQuoteBatchResilient(symbols, key) {
  const id = symbols.join(","),
    pending = quoteInflight();
  if (pending.has(id)) return pending.get(id);
  const cache = quoteCache(),
    now = Date.now();
  const p = (async () => {
    try {
      if (Date.now() < quoteCooldownUntil())
        return symbols
          .map((s) => cache.get(s))
          .filter((x) => x && now - x.ts < QUOTE_STALE_MS)
          .map((x) => ({ ...x.data, staleFallback: true }));
      const rows = await fetchStableQuoteBatch(symbols, key),
        seen = new Set();
      assertTop5Active();
      for (const row of rows) {
        const symbol = normalizeSymbol(row?.symbol);
        if (symbol) {
          // A rejected price must not replace the last usable cache entry.
          if (toPositiveNumber(row?.price)) cache.set(symbol, { ts: Date.now(), data: row });
          seen.add(symbol);
        }
      }
      for (const symbol of symbols)
        if (!seen.has(symbol)) {
          const hit = cache.get(symbol);
          if (hit && now - hit.ts < QUOTE_STALE_MS)
            rows.push({ ...hit.data, staleFallback: true });
        }
      return rows;
    } catch (e) {
      if (isTop5Deadline(e)) throw e;
      assertTop5Active();
      console.warn("FMP quote batch degraded:", e?.message || e);
      // Batch failures are provider-wide in practice. Cool the shared path so
      // one failed batch cannot fan out across every remaining chunk.
      setQuoteCooldown(
        [402, 403, 404].includes(e?.status)
          ? 5 * 60 * 1000
          : QUOTE_COOLDOWN_MS,
      );
      return symbols
        .map((s) => cache.get(s))
        .filter((x) => x && now - x.ts < QUOTE_STALE_MS)
        .map((x) => ({ ...x.data, staleFallback: true }));
    } finally {
      pending.delete(id);
    }
  })();
  pending.set(id, p);
  return p;
}
async function fetchFmpQuotes(symbols = []) {
  const key = fmpApiKey();
  if (!key) throw new Error("Missing FMP_API_KEY in environment variables.");
  const requested = uniqueSymbols(symbols),
    cache = quoteCache(),
    now = Date.now(),
    bySymbol = new Map(),
    missing = [];
  for (const symbol of requested) {
    const hit = cache.get(symbol);
    if (hit && now - hit.ts < QUOTE_TTL_MS) bySymbol.set(symbol, hit.data);
    else missing.push(symbol);
  }
  top5Count("quoteCacheHits", requested.length - missing.length);
  top5Count("quoteSymbolsRequested", requested.length);
  const batches = chunks(missing);
  for (let offset = 0; offset < batches.length; offset += QUOTE_BATCH_CONCURRENCY) {
    assertTop5Active();
    const groups = await Promise.all(batches.slice(offset, offset + QUOTE_BATCH_CONCURRENCY)
      .map(batch => fetchQuoteBatchResilient(batch, key)));
    // Merge in original request order, regardless of provider completion order.
    for (const rows of groups) for (const row of rows) {
      const symbol = normalizeSymbol(row?.symbol);
      if (symbol && !bySymbol.has(symbol)) bySymbol.set(symbol, row);
    }
  }
  if (bySymbol.size === 0) {
    console.warn(
      "FMP batch path returned no quotes; using bounded stable single-quote fallback.",
    );
    const rows = await emergencySingleQuoteFallback(requested, key);
    assertTop5Active();
    for (const row of rows) {
      const symbol = normalizeSymbol(row?.symbol);
      if (symbol) {
        assertTop5Active();
        if (toPositiveNumber(row?.price)) cache.set(symbol, { ts: Date.now(), data: row });
        bySymbol.set(symbol, row);
      }
    }
  }
  for (const symbol of requested)
    if (!bySymbol.has(symbol)) {
      const hit = cache.get(symbol);
      if (hit && now - hit.ts < QUOTE_STALE_MS)
        bySymbol.set(symbol, { ...hit.data, staleFallback: true });
    }
  return [...bySymbol.values()];
}

function scoreQuote(n = {}) {
  const scoringInput = { ...n, volume: projectedFullDayVolume(n) },
    score = compositeScore(scoringInput),
    fundamentalScore = calcFundamentalScore(scoringInput),
    technicalScore = calcTechnicalScore(scoringInput),
    momentumScore = calcMomentumScore(scoringInput),
    relativeStrengthScore = calcRelativeStrengthScore(scoringInput),
    asymmetryScore = calcAsymmetryScore(scoringInput),
    triggerScore = calcTriggerScore(scoringInput),
    technicalSnapshot = buildTechnicalSnapshot(scoringInput),
    fundamentalSnapshot = buildFundamentalSnapshot(scoringInput),
    raw = getRecommendation({
      ...scoringInput,
      score,
      fundamentalScore,
      technicalScore,
      momentumScore,
      relativeStrengthScore,
      triggerScore,
    }),
    recommendation = applyExpertDecision(
      {
        ...n,
        score,
        fundamentalScore,
        technicalScore,
        momentumScore,
        relativeStrengthScore,
        triggerScore,
      },
      raw,
    );
  return {
    ...n,
    score,
    compositeScore: score,
    heatScore: score,
    fundamentalScore,
    technicalScore,
    momentumScore,
    relativeStrengthScore,
    asymmetryScore,
    triggerScore,
    primaryTheme:
      n.marketCycleTheme || PRIMARY_THEME_BY_SYMBOL[n.symbol] || "Other",
    theme: n.marketCycleTheme || PRIMARY_THEME_BY_SYMBOL[n.symbol] || "Other",
    recommendation,
    riskPlan: recommendation.riskPlan ?? raw.riskPlan ?? null,
    technicalSnapshot,
    fundamentalSnapshot,
    expertDecision: recommendation.expertDecision,
    expertOverride: recommendation.expertOverride,
    expertOverrideReason: recommendation.expertOverrideReason,
    thesisScore: recommendation.thesisScore,
    tradeSetupScore: recommendation.tradeSetupScore,
    capitalScore: recommendation.capitalScore,
  };
}
function fundamentalRefreshPriority(q = {}) {
  const input = { ...q, volume: projectedFullDayVolume(q) };
  return (
    calcTechnicalScore(input) * 0.4 +
    calcRelativeStrengthScore(input) * 0.3 +
    calcMomentumScore(input) * 0.2 +
    calcTriggerScore(input) * 0.1
  );
}
function buildThemeLeadership(rows = []) {
  const map = new Map();
  for (const r of rows) {
    const t = r.primaryTheme || "Other";
    if (!map.has(t))
      map.set(t, {
        theme: t,
        total: 0,
        strongBuy: 0,
        buy: 0,
        watch: 0,
        avoid: 0,
        scoreTotal: 0,
        bestSymbol: r.symbol,
        bestRank: -1,
      });
    const b = map.get(t),
      a = r.finalDecision?.action || "Avoid";
    b.total++;
    if (a === "Strong Buy") b.strongBuy++;
    else if (a === "Buy") b.buy++;
    else if (a === "Watch") b.watch++;
    else b.avoid++;
    b.scoreTotal += Number(r.tradeSetupScore || r.score || 0);
    const rank =
      (a === "Strong Buy" ? 4 : a === "Buy" ? 3 : a === "Watch" ? 1 : 0) *
        1000 +
      relativeCapitalScore(r);
    if (rank > b.bestRank) {
      b.bestRank = rank;
      b.bestSymbol = r.symbol;
    }
  }
  return [...map.values()]
    .map((b) => ({
      ...b,
      score: Math.round(b.scoreTotal / Math.max(1, b.total)),
      status: b.strongBuy || b.buy ? "Leading" : b.watch ? "Mixed" : "Weak",
    }))
    .sort((a, b) => b.score - a.score);
}
const CACHE_KEY = "__screenerBroadOpportunityCacheV9",
  CACHE_MS = 5 * 60 * 1000,
  STALE_SNAPSHOT_MS = 24 * 60 * 60 * 1000,
  MIN_QUOTE_COVERAGE_PCT = 95,
  PERFORMANCE_RECORD_KEY = "__screenerPerformanceRecordV1",
  BROAD_INFLIGHT_KEY = "__screenerBroadInflightV1";
async function awaitBroadSnapshot(promise, cached, now, ownsProducer = false) {
  try {
    return await top5WithinBudget(() => promise);
  } catch (err) {
    const last = globalThis[CACHE_KEY];
    if (ownsProducer && last?.promise === promise) globalThis[CACHE_KEY] = { ...last, promise: null };
    if (cached?.rows && now - cached.ts < STALE_SNAPSHOT_MS) {
      console.warn("Broad screen using stale verified snapshot:", err?.message || err);
      return { ...cached, staleFeed: true, promise: null };
    }
    throw err;
  }
}
async function buildBroadSnapshot(verificationPass = 0, continueUniverse = false) {
  const now = Date.now(),
    requiredSessionDate = latestCompletedMarketSessionDay(new Date(now)),
    cached = globalThis[CACHE_KEY];
  if (
    verificationPass === 0 &&
    cached?.rows &&
    cached.quoteCoverageAdequate === true &&
    !cached.promise &&
    cached.c1UniverseScan?.complete!==false &&
    cached.c1UniverseScan?.evidenceComplete!==false &&
    cached?.requiredSessionDate === requiredSessionDate &&
    now - cached.ts < CACHE_MS
  )
    { top5Count("broadCacheHits"); return cached; }
  if (
    verificationPass === 0 &&
    cached?.promise &&
    cached?.requiredSessionDate === requiredSessionDate
  )
    { top5Count("broadInflightHits"); return awaitBroadSnapshot(cached.promise, cached, now); }
  const pending = globalThis[BROAD_INFLIGHT_KEY] || (globalThis[BROAD_INFLIGHT_KEY] = new Map());
  const inflightKey = `${requiredSessionDate}:${verificationPass}${continueUniverse?':continue':''}`;
  if (pending.has(inflightKey)) { top5Count("broadInflightHits"); return awaitBroadSnapshot(pending.get(inflightKey), cached, now); }
  const promise = (async () => {
    const [fullMarketDiscovery, productionPolicySnapshot] = await Promise.all([
        top5Phase("market-discovery", () => getFullMarketDiscovery({ refreshIfStale: false })),
        top5Phase("production-snapshot", () => getV11ProductionSnapshot({ refreshIfStale: true })),
      ]),
      fullMarketCandidates = Array.isArray(fullMarketDiscovery?.candidates)
        ? fullMarketDiscovery.candidates
        : [],
      productionRankBySymbol = new Map(
        (productionPolicySnapshot?.accountScreen?.selectionPolicy==='c1-momentum-qualified-selection-v1'&&
          productionPolicySnapshot.accountScreen.sourceSessionDate===productionPolicySnapshot.sourceSessionDate
          ?productionPolicySnapshot.accountScreen.candidates:productionPolicySnapshot?.candidates || []).map((candidate) => [
          normalizeSymbol(candidate.symbol),
          Number(candidate.researchRank) || Number.POSITIVE_INFINITY,
        ]),
      ),
      productionCandidateSymbols = new Set(productionRankBySymbol.keys()),
      fullC1Universe=c1FullUniverseSelectionApplies(productionPolicySnapshot?.sourceSessionDate),
      acceptedC1Candidates=productionPolicySnapshot?.accountScreen?.candidates||[],
      fullMarketBySymbol = new Map(
        fullMarketCandidates.map((row) => [normalizeSymbol(row.symbol), row]),
      ),
      strategicSymbols = CORE_OPPORTUNITY_SYMBOLS.filter(
        (x) => !EXCLUDED.has(x),
      ),
      proxySymbols = marketCycleProxySymbols(),
      seedQuotes = await top5Phase("seed-quotes", () => fetchFmpQuotes([
        ...strategicSymbols,
        ...proxySymbols,
        "SPY",
        "QQQ",
      ])),
      seedNormalized = seedQuotes
        .map(normalizeQuote)
        .filter((q) => q.symbol && q.price);
    if (!seedNormalized.length)
      throw new Error(
        "No verified quote data available after batch and bounded single-quote fallback.",
      );
    const cycle = top5Phase("market-leadership", () => discoverMarketCycles(seedNormalized)),
      configuredMarketMemberSymbols = marketCycleMemberSymbols().filter(
        (x) => !strategicSymbols.includes(x) && !EXCLUDED.has(x),
      ),
      discoveredSymbols = fullMarketCandidates
        .map((row) => normalizeSymbol(row.symbol))
        .filter(
          (symbol) =>
            symbol &&
            !strategicSymbols.includes(symbol) &&
            !configuredMarketMemberSymbols.includes(symbol) &&
            !EXCLUDED.has(symbol),
        ),
      dynamicSymbols = uniqueSymbols([
        ...configuredMarketMemberSymbols,
        ...discoveredSymbols,
        ...productionCandidateSymbols,
      ]),
      marketMemberRaw = dynamicSymbols.length
        ? await top5Phase("universe-quotes", () => fetchFmpQuotes(dynamicSymbols), { symbols: dynamicSymbols.length })
        : [],
      marketMemberNormalized = marketMemberRaw
        .map(normalizeQuote)
        .filter((q) => q.symbol && q.price),
      candidateDiscovery = discoverMarketCycleCandidates(
        marketMemberNormalized,
        cycle,
        {
          limit: configuredMarketMemberSymbols.length,
          exclude: strategicSymbols,
        },
      ),
      // The intended dynamic universe is the configured member list, not only
      // the names the provider happened to return. Otherwise missing quotes
      // disappear from the denominator and a partial feed falsely looks whole.
      dynamicTheme = new Map(
        candidateDiscovery.map((x) => [x.symbol, x.marketCycleTheme]),
      );
    const dynamicNormalized = marketMemberNormalized
        .filter((q) => dynamicSymbols.includes(q.symbol))
        .map((q) => ({
          ...(fullMarketBySymbol.get(q.symbol) || {}),
          ...q,
          marketCycleTheme:
            dynamicTheme.get(q.symbol) ||
            fullMarketBySymbol.get(q.symbol)?.sector ||
            "Full Market",
          fullMarketDiscovered: fullMarketBySymbol.has(q.symbol),
        })),
      normalized = [...seedNormalized, ...dynamicNormalized],
      spy = normalized.find((q) => q.symbol === "SPY"),
      qqq = normalized.find((q) => q.symbol === "QQQ"),
      broadSymbols = [...new Set([...strategicSymbols, ...dynamicSymbols])],
      broadQuotes = normalized.filter((q) => broadSymbols.includes(q.symbol)),
      quoteCoveragePct =
        Math.round((new Set(broadQuotes.map(q => normalizeSymbol(q.symbol))).size / Math.max(1, broadSymbols.length)) * 1000) /
        10,
      quoteCoverageAdequate =
        quoteCoveragePct >= MIN_QUOTE_COVERAGE_PCT && Boolean(spy && qqq),
      staleQuoteCount = broadQuotes.filter((q) => q.staleFallback).length,
      fundamentalPriority = [...broadQuotes]
        .sort(
          (a, b) => {
            const aRank = productionRankBySymbol.get(a.symbol);
            const bRank = productionRankBySymbol.get(b.symbol);
            if (Number.isFinite(aRank) || Number.isFinite(bRank)) {
              if (!Number.isFinite(aRank)) return 1;
              if (!Number.isFinite(bRank)) return -1;
              if (aRank !== bRank) return aRank - bRank;
            }
            return (
              fundamentalRefreshPriority(b) - fundamentalRefreshPriority(a)
            );
          },
        )
        .map((q) => q.symbol),
      fundamentalOffset = Math.min(
        fundamentalPriority.length,
        Math.max(0, Math.floor(Number(verificationPass) || 0)) * 24,
      ),
      rotatedFundamentalPriority = [
        ...fundamentalPriority.slice(fundamentalOffset),
        ...fundamentalPriority.slice(0, fundamentalOffset),
      ],
      fundamentalMap = await top5Phase("fundamentals", () => fetchFmpFundamentals(rotatedFundamentalPriority), { symbols: rotatedFundamentalPriority.length });
    let rows = top5Phase("stock-classification", () => broadQuotes.map((q) =>
      scoreQuote(
        mergeFundamentals(
          {
            ...q,
            spyDayChangePct: spy?.dayChangePct ?? null,
            qqqDayChangePct: qqq?.dayChangePct ?? null,
          },
          fundamentalMap,
        ),
      ),
    ));
    await top5Phase("screen-continuity", () => seedDurableStrongBuyMemory());
    const recentStrongSymbols = new Set(recentStrongBuySymbols()),
      preTradeCandidates = uniqueSymbols([
        ...productionCandidateSymbols,
        ...rows
          .filter((r) =>
            ["Buy", "Strong Buy"].includes(
              String(
                r.recommendation?.displayLabel ||
                  r.recommendation?.label ||
                  r.action,
              ),
            ) || recentStrongSymbols.has(r.symbol),
          )
          .map((r) => r.symbol),
      ]),
      // Earnings/news/M&A verification is mandatory before deployment, but a
      // multi-thousand-symbol news URL is neither useful nor safe. Only rows that
      // can still become actionable receive the bounded pre-trade check.
      eventRiskMap = await top5Phase("event-verification", () => fetchEventRiskMap(fullC1Universe?preTradeCandidates.filter(symbol=>!productionCandidateSymbols.has(symbol)):preTradeCandidates), { symbols: preTradeCandidates.length });
    let c1UniverseScan=null;
    if(fullC1Universe){
      const eligible=acceptedC1Candidates.filter(candidate=>candidate.sourcePurchaseGate?.eligible===true&&candidate.recentMomentumGate?.available===true&&candidate.recentMomentumGate.entryAllowed===true).map(candidate=>candidate.symbol);
      const sourceComplete=productionPolicySnapshot.accountScreen?.scan?.complete===true;
      const universe={sourceIdentity:productionPolicySnapshot.snapshotId||JSON.stringify([productionPolicySnapshot.sourceSessionDate,productionPolicySnapshot.accountScreen]),symbols:eligible,collect:fetchEventRiskMap};
      let verification=await collectC1UniverseEvents(universe);
      // A normal continuation may take one more bounded batch. Reserve the
      // full provider allowance (30s) plus 12s for the existing response work.
      if(continueUniverse&&sourceComplete&&verification.scan.pending>0&&top5RemainingBudgetMs()>=42000){
        try{verification=await collectC1UniverseEvents(universe);}
        catch(error){assertTop5Active();if(isTop5Deadline(error))throw error;top5Count("c1ExtraEventBatchFailed");}
      }
      for(const symbol of eligible){
        const risk=verification.events.get(symbol);
        eventRiskMap.set(symbol,risk||{symbol,status:'Manual',blockNewCapital:true,checkComplete:false,manualCheckRequired:true,detail:'Full dated-universe event verification is incomplete.'});
      }
      const quoted=new Set(rows.filter(row=>!row.staleFallback&&row.expertDecision?.metrics?.quoteFreshnessPass===true).map(row=>row.symbol));
      const missingQuotes=eligible.filter(symbol=>!quoted.has(symbol));
      c1UniverseScan={...verification.scan,sourceSessionDate:productionPolicySnapshot.sourceSessionDate,
        sourceComplete,
        missingQuoteSymbols:missingQuotes,
        evidenceComplete:verification.scan.evidenceComplete&&missingQuotes.length===0,
        complete:verification.scan.complete&&sourceComplete};
      if(!c1UniverseScan.complete)c1UniverseScan.status='incomplete';
      else if(!c1UniverseScan.evidenceComplete)c1UniverseScan.status='evidence-incomplete';
    }
    rows = rows.map((r) =>
      eventRiskMap.has(r.symbol)
        ? applyEventRiskGate(r, eventRiskMap.get(r.symbol))
        : r,
    );
    const
      productionTimingCandidates = fullC1Universe?[]:[...productionCandidateSymbols].slice(0, 24),
      timingCandidates = uniqueSymbols([
        ...productionTimingCandidates,
        ...rows
          .filter((r) =>
            ["Buy", "Strong Buy"].includes(
              String(
                r.recommendation?.displayLabel ||
                  r.recommendation?.label ||
                  r.action,
              ),
            ) || recentStrongSymbols.has(r.symbol),
          )
          .map((r) => r.symbol),
      ]).slice(0, 36),
      timingMap = await top5Phase("timing-verification", () => fetchEntryTimingMap(fullC1Universe?timingCandidates.filter(symbol=>!productionCandidateSymbols.has(symbol)):timingCandidates), { symbols: timingCandidates.length });
    // The full dated C1 source already contains canonical same-session timing.
    // Reuse that accepted evidence rather than launch hundreds of duplicate
    // historical downloads. Fresh quote and event evidence remain separate.
    if(fullC1Universe)for(const candidate of acceptedC1Candidates){
      if(candidate.sourceTiming?.available===true)timingMap.set(candidate.symbol,{...candidate.sourceTiming});
    }
    const acceptedTimingBySymbol=new Map(acceptedC1Candidates.map(candidate=>[candidate.symbol,candidate.sourceTiming]));
    rows = rows.map((r) => {
      if(!timingMap.has(r.symbol))return r;
      const reviewed=applyEntryTimingGate(r,timingMap.get(r.symbol)),accepted=acceptedTimingBySymbol.get(r.symbol);
      // C1's dated contract carries the canonical liquidity result, while old
      // compaction omitted its observation count. Keep the generic review
      // unchanged and expose that independently accepted timing to the C1
      // classifier. An absent count stays unknown, never an invented zero or
      // twenty. Explicit short counts and failed/stale receipts still fail.
      const acceptedLiquidity=fullC1Universe&&productionPolicySnapshot.sourceSessionDate===requiredSessionDate&&
        productionPolicySnapshot.accountScreen?.sourceSessionDate===requiredSessionDate&&productionPolicySnapshot.accountScreen?.scan?.complete===true&&
        accepted?.asOf===requiredSessionDate&&accepted.available===true&&accepted.liquiditySessions==null&&
        (accepted.liquidityLookbackSessions==null||accepted.liquidityLookbackSessions===20)&&
        accepted.liquidityVerified===true&&accepted.liquidityPass===true&&typeof accepted.averageDollarVolume20==='number'&&
        Number.isFinite(accepted.averageDollarVolume20)&&accepted.averageDollarVolume20>=300_000_000&&
        accepted.stale!==true&&accepted.staleFallback!==true&&accepted.staleVerification!==true&&accepted.clientSnapshotFallback!==true&&
        accepted.dataFeedSnapshotStale!==true&&accepted.current!==false&&accepted.freshness?.stale!==true;
      return acceptedLiquidity?{...reviewed,entryTiming:{...accepted}}:reviewed;
    });
    rows = finalizeBroadOpportunityDecisions(rows);
    rows = applyV11ProductionPolicy(rows, productionPolicySnapshot);
    rows = rows.map(applyPersonalCapitalPolicy);
    const snapshotBuiltAt = Date.now(),result = {
      rows,
      cycle,
      strategicCount: strategicSymbols.length,
      dynamicCount: dynamicSymbols.length,
      configuredMarketCycleCount: configuredMarketMemberSymbols.length,
      fullMarketDiscoveryStatus: fullMarketDiscovery.status || "unavailable",
      fullMarketDiscoveryStale: Boolean(fullMarketDiscovery.stale),
      fullMarketDiscoveryBuiltAt: fullMarketDiscovery.builtAt || null,
      fullMarketDiscoveryIssue: fullMarketDiscovery.refreshIssue || null,
      fullMarketDiscoveryIssueAt: fullMarketDiscovery.refreshIssueAt || null,
      fullMarketDiscoveryStage: fullMarketDiscovery.stage || null,
      fullMarketSourceUniverseSize:
        Number(fullMarketDiscovery.sourceUniverseSize) || 0,
      fullMarketEligibleUniverseSize:
        Number(fullMarketDiscovery.eligibleUniverseSize) || 0,
      fullMarketLiquidityCoveragePct:
        Number(fullMarketDiscovery.liquidityCoveragePct) || 0,
      fullMarketLiquiditySource:
        fullMarketDiscovery.liquiditySource || null,
      fullMarketLiquidityProxyFloor:
        Number(fullMarketDiscovery.liquidityProxyFloor) || null,
      fullMarketLiquidityLookbackSessions:
        fullMarketDiscovery.liquidityLookbackSessions != null &&
        Number.isFinite(Number(fullMarketDiscovery.liquidityLookbackSessions))
          ? Number(fullMarketDiscovery.liquidityLookbackSessions)
          : null,
      fullMarketProviderCallCeiling:
        Number(fullMarketDiscovery.maxProviderCalls) || 0,
      fullMarketCoarseUniverseCapped: Boolean(
        fullMarketDiscovery.coarseUniverseCapped ||
          fullMarketDiscovery.sourceUniverseCapped,
      ),
      fullMarketCandidateCount: discoveredSymbols.length,
      fullMarketDiscoveryConfig: fullMarketDiscovery.config || null,
      productionPolicySnapshot,
      ...(c1UniverseScan?{c1UniverseScan}:{}),
      universeSize: broadSymbols.length,
      staleFeed: false,
      quoteCoveragePct,
      quoteCoverageAdequate,
      staleQuoteCount,
      snapshotBuiltAt,
      requiredSessionDate,
    };
    assertTop5Active();
    globalThis[CACHE_KEY] = { ts: snapshotBuiltAt, ...result, promise: null };
    return result;
  })();
  pending.set(inflightKey, promise);
  globalThis[CACHE_KEY] = {
    ts: cached?.ts || 0,
    rows: cached?.rows || null,
    cycle: cached?.cycle,
    strategicCount: cached?.strategicCount,
    dynamicCount: cached?.dynamicCount,
    configuredMarketCycleCount: cached?.configuredMarketCycleCount,
    fullMarketDiscoveryStatus: cached?.fullMarketDiscoveryStatus,
    fullMarketDiscoveryStale: cached?.fullMarketDiscoveryStale,
    fullMarketDiscoveryBuiltAt: cached?.fullMarketDiscoveryBuiltAt,
    fullMarketDiscoveryIssue: cached?.fullMarketDiscoveryIssue,
    fullMarketDiscoveryIssueAt: cached?.fullMarketDiscoveryIssueAt,
    fullMarketDiscoveryStage: cached?.fullMarketDiscoveryStage,
    fullMarketSourceUniverseSize: cached?.fullMarketSourceUniverseSize,
    fullMarketEligibleUniverseSize: cached?.fullMarketEligibleUniverseSize,
    fullMarketLiquidityCoveragePct: cached?.fullMarketLiquidityCoveragePct,
    fullMarketLiquiditySource: cached?.fullMarketLiquiditySource,
    fullMarketLiquidityProxyFloor: cached?.fullMarketLiquidityProxyFloor,
    fullMarketLiquidityLookbackSessions:
      cached?.fullMarketLiquidityLookbackSessions,
    fullMarketProviderCallCeiling: cached?.fullMarketProviderCallCeiling,
    fullMarketCoarseUniverseCapped: cached?.fullMarketCoarseUniverseCapped,
    fullMarketCandidateCount: cached?.fullMarketCandidateCount,
    fullMarketDiscoveryConfig: cached?.fullMarketDiscoveryConfig,
    productionPolicySnapshot: cached?.productionPolicySnapshot,
    c1UniverseScan:cached?.c1UniverseScan,
    // The staged rows retain their actual verification session until the
    // producer publishes a completed new snapshot.
    requiredSessionDate: cached?.requiredSessionDate || requiredSessionDate,
    universeSize: cached?.universeSize,
    promise,
  };
  try {
    return await awaitBroadSnapshot(promise, cached, now, true);
  } finally {
    // A newer generation must keep its own shared promise.
    if (pending.get(inflightKey) === promise) pending.delete(inflightKey);
  }
}

function failClosedRows(rows = [], reason = "Live market verification is stale or incomplete.") {
  return rows.map((row) => {
    const decision = row.finalDecision || {};
    const actionable = ["Strong Buy", "Buy"].includes(decision.action);
    return {
      ...row,
      dataFeedSnapshotStale: true,
      finalDecision: actionable
        ? {
            ...decision,
            action: "Watch",
            timing: "Wait for Live Verification",
            size: "None",
            priority: "Verification Paused",
            reason,
            capitalConfirmed: false,
            source: "server-integrity-pause",
          }
        : decision,
      productionPolicy: row.productionPolicy
        ? { ...row.productionPolicy, selected: false, status: "verification-paused" }
        : row.productionPolicy,
    };
  });
}
async function recordPerformance(rows, snapshotKey) {
  const key = String(snapshotKey || "unknown"),
    prior = globalThis[PERFORMANCE_RECORD_KEY];
  if (prior?.key === key && prior.promise) return prior.promise;
  if (
    prior?.key === key &&
    prior.promise == null &&
    Date.now() - Number(prior.at || 0) < (prior.ok ? 30000 : 5000)
  )
    return prior.ok;
  const promise = (async () => {
    try {
      const timestamp = new Date().toISOString();
      const result = await updatePerformanceLedger(
        rows.map((row) => ({
          symbol: row.symbol,
          price: row.price,
          currentPrice: row.currentPrice,
          dayChangePct: row.dayChangePct,
          primaryTheme: row.primaryTheme,
          theme: row.theme,
          signalSource: row.signalSource,
          tradeSource: row.tradeSource,
          fundamentalDataStatus: row.fundamentalDataStatus,
          dataFeedSnapshotStale: row.dataFeedSnapshotStale,
          capitalScore: row.capitalScore,
          tradeSetupScore: row.tradeSetupScore,
          expertDecision: row.expertDecision
            ? { metrics: row.expertDecision.metrics }
            : null,
          eventRisk: row.eventRisk
            ? {
                status: row.eventRisk.status,
                manualCheckRequired: row.eventRisk.manualCheckRequired,
                checkComplete: row.eventRisk.checkComplete,
              }
            : null,
          entryTiming: row.entryTiming
            ? {
                available: row.entryTiming.available,
                asOf: row.entryTiming.asOf,
              }
            : null,
          recommendation: row.recommendation
            ? {
                displayLabel: row.recommendation.displayLabel,
                entryQualityLabel: row.recommendation.entryQualityLabel,
              }
            : null,
          technicalSnapshot: row.technicalSnapshot
            ? { entryQualityLabel: row.technicalSnapshot.entryQualityLabel }
            : null,
          finalDecision: row.finalDecision
            ? {
                action: row.finalDecision.action,
                relativeCapitalScore:
                  row.finalDecision.relativeCapitalScore,
              }
            : null,
        })),
        timestamp,
      );
      if (!result.ok) throw new Error(result.warning || `ledger returned ${result.status}`);
      return true;
    } catch (e) {
      console.warn("performance ledger:", e.message);
      return false;
    }
  })();
  globalThis[PERFORMANCE_RECORD_KEY] = { key, at: Date.now(), promise, ok: false };
  const ok = await promise;
  // An older snapshot must not replace the newer recording generation.
  if (globalThis[PERFORMANCE_RECORD_KEY]?.promise === promise)
    globalThis[PERFORMANCE_RECORD_KEY] = { key, at: Date.now(), promise: null, ok };
  return ok;
}

import { compactRowsForClient, readC1ScreenSnapshot } from "./c1ScreenSnapshotView";

// Complete the original acquisition and conditional performance observation before any read.
export async function produceC1Screen(query, consume = readC1ScreenSnapshot, {continueUniverse = false} = {}) {
    const themeKey = String(query.theme || "opportunities").toLowerCase(),
      config = getThemeConfig(themeKey),
      verificationPass = Math.min(
        MAX_AUTOMATIC_VERIFICATION_PASS,
        Math.max(0, Math.floor(Number(query.verificationPass) || 0)),
      ),
      broadSnapshot = await top5Phase("broad-snapshot", () => buildBroadSnapshot(verificationPass, continueUniverse)),
      snapshotVerificationPaused =
        broadSnapshot.staleFeed || !broadSnapshot.quoteCoverageAdequate || broadSnapshot.c1UniverseScan?.complete===false,
      broadRows = snapshotVerificationPaused
        ? failClosedRows(broadSnapshot.rows)
        : broadSnapshot.rows,
      themeLeadership = top5Phase("theme-leadership", () => buildThemeLeadership(broadRows)),
      isBroad = themeKey === "opportunities" || themeKey === "broad",
      selectedSymbols = new Set(config.symbols.filter((s) => !EXCLUDED.has(s))),
      rows = isBroad
        ? broadRows
        : broadRows.filter((r) => selectedSymbols.has(r.symbol)),
      clientRows = isBroad && String(query.compact || "") === "1"
        ? compactRowsForClient(rows, 80, query.symbol, query.screenSymbols)
        : rows;
    // Every view is filtered from this same broad snapshot, so record the
    // authoritative broad state even when the user is looking at one theme.
    // The ledger de-duplicates within a market session.
    const performanceObservationRecorded = await top5Phase("performance-continuity", () => top5WithinBudget(() => recordPerformance(
      snapshotVerificationPaused
        ? broadRows.map((row) => ({ ...row, dataFeedSnapshotStale: true }))
        : broadRows,
      `${broadSnapshot.snapshotBuiltAt}:${snapshotVerificationPaused ? "paused" : "live"}`,
    )).catch(() => false));
    // Invoke the reader in this continuation: an extra await here would reorder
    // concurrent request microtasks before serialization.
    return consume({ broadSnapshot, broadRows, rows, clientRows, themeLeadership, themeKey, config, performanceObservationRecorded, MIN_QUOTE_COVERAGE_PCT });
}
