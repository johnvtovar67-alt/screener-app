# R6 Performance tab release scope

## Authorization and boundaries

The owner authorized an on-demand read-only Performance tab comparing saved C1 account investment episodes with the existing completed GT10 and approved Q5 backtest summaries. It must not change investment methodology, weekly selections, execution, protective monitoring, financial records, credentials, notifications, or broker connectivity.

## Implementation

- `pages/api/c1-performance.js` is a GET-only route. It reads the existing private, environment-scoped saved account record through the existing sync-key and owner authorization boundary. It has no storage writer and does not call market-data, opening-review, selection, or trading APIs.
- It reconciles existing completed investment episodes in memory, aggregates partial fills and sleeves once, includes recorded fees and approved cash-history adjustments, and excludes open or unverified periods. It returns summary values rather than raw records.
- `components/C1PerformanceTab.js` is dynamically imported only after selecting Performance. The page uses a separate GET and local refresh control. A report failure is displayed within the tab and leaves Opportunities and the existing account controls available.
- `data/r6-performance-reference.json` reuses cached completed backtest results through 2026-12-15. It does not run simulations.
- `tools/c1-performance-tab-regression.cjs` validates the actual default API entry point against isolated private-storage fixtures. `tools/c1-performance-release-parity-regression.cjs` pins the relevant production account, weekly, execution, and R6 modules and reconstructs the exact prior Home page after reversing the six authorized UI seams.
- The required Chromium CI matrix gains a separate Performance journey. It checks on-demand loading, read-only refresh, byte-identical synthetic account state, isolated reporting outage, and return to the trading screen.

## Historical reference limitations

Backtest summaries contain modeled transaction costs and recorded dividend amounts. Actual episode summaries use owner-entered fills, recorded fees, and approved account cash-history adjustments. Dividends not assigned to an investment episode are excluded. Actual rows are not brokerage-reconciled. Dollar P&L is not compared to simulated portfolio dollars because the capital bases differ. Open investments and completed periods lacking a verified lifecycle basis are excluded.

## Local production-build size comparison

Using the same installed dependencies and Next.js 15.5.31, baseline `2450941e2e26e57a0a177677a7ca7c0c0d7f7d10` and the candidate both completed `next build`. The route summary moved from 125 kB / 214 kB first-load JavaScript to 126 kB / 216 kB. Uncompressed first-load JavaScript in the Next build manifest moved from 701,797 to 707,786 bytes. The generated Performance component is a separate 6,527-byte chunk and is fetched only after opening the tab. This is a build-size comparison, not a measured live latency result.

## Release gates

Do not merge or deploy unless exact-head release freeze, canonical integrity, complete regression, hosted CI, all browser jobs, production build/preview, and the scheduled formation/opening evidence all pass. Formation and opening decision modules must remain unchanged, and production must be checked for exact revision, page/chunk loading, readiness, membership collection, and existing trading functionality. Any unverified condition retains the prior production revision.
