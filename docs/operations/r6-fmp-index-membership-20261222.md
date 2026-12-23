# R6 FMP index membership verification

FMP Ultimate supplies current S&P 500 constituents and the historical constituent-change feed. R6 observes both on each verification. A fresh HTTP response alone is insufficient. The verifier replays effective-dated additions and removals from the previously accepted universe, requires an exact match to the live list, checks sector changes against a fresh security profile, and compares the sealed weekly source as well as the daily baseline. Known official S&P notices remain independent cross-checks for changes within the review interval.

## Operating boundaries

- Formation requires the latest completed exchange session and an adjacent prior accepted session. Opening requires the current regular session and the preceding accepted account session. The observed receipt must be no more than 120 seconds old.
- FMP dates have day precision. An unconfirmed same-day change is not accepted before the regular open. Formation can use it after the close. A reviewed official notice can establish a known pre-open effective date. The existing opening workflow still requires a regular session.
- A symbol's CIK must remain stable between observations. A changed CIK for an existing symbol is blocked for review. CIK is an issuer identifier and does not establish share-class identity. A ticker change is treated as removal and addition, without transferring holdings or rewriting fills.
- New observations and content hashes are retained in private append-only evidence storage. The head and collection health use conditional writes. Failed collection, conflicting changes, missing profiles, or storage failures cannot authorize a new membership transition.
- The source gate no longer depends on collecting a complete 60-day announcement archive. The historical archive and existing evidence remain intact. FMP current and history share a provider, so simultaneous undetected staleness or omission remains a provider risk. Reviewed official notices are independent corroboration. ETF holdings can provide a manual cross-check, with tracking differences and license terms respected. No automated ETF collection is used.
- Existing frozen selections, GT10, Q5, cooldowns, stop monitoring, trade recording and financial rules are unchanged. Removed holdings remain subject to existing ownership and entry safeguards. No brokerage connection is used.

Official December 21 evidence: https://press.spglobal.com/2026-12-04-Cheniere-Energy-and-Roivant-Sciences-Set-to-Join-S-P-500-Others-to-Join-S-P-MidCap-400-and-S-P-SmallCap-600

FMP endpoints: https://site.financialmodelingprep.com/developer/docs/stable/sp-500 and https://site.financialmodelingprep.com/developer/docs/stable/historical-sp-500

IVV holdings are a fund portfolio, not the index authority. The issuer's public holdings file was reviewed manually for the December 21 sample. It includes LNG and ROIV and excludes ARE and MOS. Its terms do not authorize an automated production feed.

https://www.ishares.com/us/products/239726/ishares-core-s-p-500-etf

## Validation

Targeted synthetic tests cover multiple changes, same-day timing, missing or conflicting events, sector reclassification, identity conflicts, sealed baselines, storage failures and private evidence retention. Existing financial and browser regressions remain enforced by hosted CI. Production receipts and the release identity must be checked after deployment.
