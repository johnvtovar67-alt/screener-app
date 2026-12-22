// Compatibility adapter: existing GET refreshes still trigger their original production.
// The produced result is consumed read-only; this route is not a read-only canary.
import { produceC1Screen } from "../../lib/c1ScreenProducer";
import { compactRowsForClient, readC1ScreenSnapshot } from "../../lib/c1ScreenSnapshotView";
import { buildTop5UnavailableResponse } from "../../lib/top5Response";
import { profileTop5Request, top5Phase, isTop5Deadline, top5ObserveScreenResponse, top5ObserveScreenFailure, top5RequestId } from "../../lib/top5Diagnostics";

export const config = { maxDuration: 60 };

// On the first authenticated load the account request is still in flight.
// Include the same public rows an explicit screenSymbols request would select.
// This is transport coverage only. Partial scans and older clients keep their
// existing compact response. No account or order data enters this endpoint.
function screenResponse(production, query, startedAt) {
  if (startedAt === null) {
    const theme = String(query.theme || "opportunities").toLowerCase();
    const explicitFullResponse = query.compact === "0" || Boolean(query.screenSymbols);
    if (["opportunities", "broad"].includes(theme) && !explicitFullResponse) {
      // Keep the legacy bare broad-screen GET bounded at the same display size
      // as compact clients. Explicit screenSymbols and compact=0 retain the
      // prior full-response contract for callers that request it deliberately.
      const clientRows = compactRowsForClient(production.rows, 80, query.symbol);
      return readC1ScreenSnapshot({ ...production, clientRows });
    }
    return readC1ScreenSnapshot(production);
  }
  const { broadSnapshot, rows, themeKey } = production;
  const policy = broadSnapshot.productionPolicySnapshot;
  const screen = policy?.accountScreen;
  const day = broadSnapshot.requiredSessionDate;
  const scan = broadSnapshot.c1UniverseScan;
  if (query.datedScreen === "1" && query.compact === "1" && !query.screenSymbols &&
      themeKey === "opportunities" && day && !broadSnapshot.staleFeed &&
      broadSnapshot.snapshotBuiltAt >= startedAt && broadSnapshot.quoteCoverageAdequate === true &&
      policy?.sourceSessionDate === day &&
      scan?.sourceSessionDate === day && scan.complete === true && scan.evidenceComplete === true &&
      screen?.sourceSessionDate === day && screen.fullUniverseSelection === true &&
      screen.scan?.complete === true && screen.scan.sourceSessionDate === day &&
      Array.isArray(screen.candidates) && screen.candidates.length > 0 && screen.candidates.length <= 544) {
    const symbols = screen.candidates.map(row => row.symbol);
    const clientRows = compactRowsForClient(rows, 80, query.symbol, symbols.join(","));
    const covered = new Set(clientRows.map(row => row.symbol));
    if (covered.size <= 600 && new Set(symbols).size === symbols.length &&
        symbols.every(symbol => covered.has(symbol))) {
      const snapshot = readC1ScreenSnapshot({ ...production, clientRows });
      const meta = Object.freeze({ ...snapshot.meta, datedScreenSymbols: Object.freeze(symbols) });
      const response = Object.freeze({ ...snapshot, meta });
      // Leave headroom below the 4.5 MB response limit. On overflow retain
      // the original compact request and normal explicit account retry.
      if (Buffer.byteLength(JSON.stringify(response)) < 4_400_000) return response;
    }
  }
  return readC1ScreenSnapshot(production);
}

export default async function handler(req, res) {
  return profileTop5Request(async () => {
  try {
    const startedAt = req.query.datedScreen === "1" ? Date.now() : null;
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-C1-Request-Id", top5RequestId());
    return await produceC1Screen(req.query, (production) => top5Phase("serialize-response", () => res
      .status(200)
      .json(top5ObserveScreenResponse(screenResponse(production, req.query, startedAt)))),
      {continueUniverse: req.headers?.["x-c1-scan-continue"] === "1"});
  } catch (err) {
    try { top5ObserveScreenFailure(err); } catch {}
    return res
      .status(503)
      .json(buildTop5UnavailableResponse(isTop5Deadline(err)));
  }
  }, { compact: String(req.query.compact || "") === "1", verificationPass: Number(req.query.verificationPass) || 0 });
}
