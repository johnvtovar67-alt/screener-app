# R6 Performance attribution checkpoint — December 24, 2026

## Base and boundaries

This change starts from production commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd` and the existing read-only Performance tab. Scope is limited to detailed episode reporting, method attribution, open-position display, reconciliation disclosure, and mobile comparison layout. No account record, holdings, balance, fill, rule, selection, scheduled job, notification, or brokerage connection is changed.

## Completed implementation

- The existing authenticated GET now returns every verified completed flat-to-flat investment, every excluded closed period with its evidence requirement, methodology scorecards, and sanitized reconciliation fields.
- Original entry methodology uses the first actual buy date and saved order evidence. Effective boundaries are Legacy C1 through November 30, Original R6 from December 1, GT10 from December 16, and Q5-eligible formation December 18 / first opening December 21. Q5 is assigned only with saved qualified-reserve evidence. Post-Q5 entries without ordinary-versus-reserve proof remain unknown.
- Exit-method difference is flagged only when saved sell-order reason evidence identifies a versioned GT10 or Q5 method. Missing or ambiguous reasons remain unknown.
- Open investments are separate from closed-return scorecards. Fresh identity-matched FMP quote observations may provide reporting-only unrealized values. Missing or stale marks remain unavailable.
- Completed returns use the existing account reconciler's allocation aggregation, recorded fees, partial sales and approved transaction-cash adjustments. Identical duplicate fill IDs remain counted once. Dividends present in the owner-approved statement journal are shown separately and are not silently attributed to episodes.
- The mobile methodology comparison uses stacked measure cards. Desktop comparison retains its first column while scrolling.

## Validation completed

- `node tools/c1-performance-tab-regression.cjs` passed with targeted synthetic cases for all effective method dates, Q5 reserve versus ordinary evidence, missing reserve provenance, changed exit method, partial fills, multiple allocations, duplicate fill identities, excluded basis, open CBOE basis, quote freshness, no-write behavior, and reconciliation equality.
- `node tools/c1-performance-release-parity-regression.cjs` passed. Sixteen trading, formation and execution modules remain byte-identical to the production baseline, and reversing only the six pre-existing Performance seams restores the exact prior application page.
- `npm run build` passed the release freeze and canonical-integrity gates, all 332 regression scripts (0 failed), and the Next.js production build.
- Measured build manifest first-load JavaScript is 707,783 bytes. The Performance component is a separately loaded 25,854-byte chunk. It is not added to the trading page's initial browser load.

## Private-data and release status

The available production browser session had no existing saved portfolio sync key, so no private account episodes were retrieved in this workspace. No key was requested or displayed. The deployed authenticated owner's browser will populate account rows from its existing sync key through the same GET-only route. The dashboard reports `brokerageReconciled: false` and marks any unsupported provenance unknown.

Hosted GitHub checks, four required browser journeys, preview verification, exact candidate production measurements, and conditional production promotion remain required before deployment. Production remains on `51e8d1cccff7983466a95ede4955f5a7de22e7fd` until every gate passes.
