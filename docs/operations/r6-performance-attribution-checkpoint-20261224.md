# R6 Performance methodology attribution checkpoint — December 24, 2026

## Base and isolation

- Verified production base: `584451957fc41dbf0792f911055b80708390e7b8`.
- Isolated branch: `codex/r6-performance-methodology-attribution-20261224`.
- Pull request: `#461`.
- Candidate checkpoint before this status-only documentation update: `96bc26fae227e2b43423946f6ff53673df16e892`.
- No production promotion has been performed.
- Changed application files are limited to `lib/c1PerformanceRead.js`, `lib/c1PerformanceDetails.js`, and `components/C1PerformanceTab.js`, plus the reporting-only regression test. The `/api/c1-performance` production entry point is unchanged, and trading, market-data, weekly-selection, scheduled-job, execution, protection, account-write, and brokerage files are unchanged.

## Corrections in the current candidate

- The default current-method comparison is the combined R6 GT10 with approved Q5 portfolio. It counts verified ordinary weekly and qualified reserve investment episodes once each. Ordinary/reserve views are separate subsets within that methodology. Current open positions remain separate and excluded from completed statistics.
- Method attribution is tied to original entry evidence. A December 16 opening exceptional recovery entry is Original R6. GT10 protective monitoring first applies at the December 16 close. The first combined GT10/Q5 formation is December 18 close for the December 21 opening. No standalone GT10 live purchase cohort is inferred without matching sealed purchase evidence.
- Entry type is independent from methodology. Matching sealed F-intent evidence distinguishes ordinary, reserve and exceptional recovery entries. The saved F-seal fingerprint is checked before using it. Conflicting reserve/ordinary claims or a changed seal fail closed to unknown. A later ordinary retention seal does not rewrite the reserve entry classification. Missing provenance remains unknown.
- Excluded closed periods now display their entry method, entry type, protective method and documented exit method when evidence supports them.
- Scorecards include completed/open counts, win/loss/breakeven, return distributions, average winner-to-loser return ratio, profit factor, dollar expectancy and realized P&L. Undefined metrics remain null and are explained in the UI rather than rendered as zero.
- Open-position scorecards retain verified original entry attribution, including CBOE when the matching sealed purchase is available.
- Methodology and entry-type totals reconcile to all-history counts and realized P&L. No financial economics are recalculated by attribution.

## Validation completed

- Focused production-path regression passed after the candidate corrections: `NODE_PATH=/workspace/scratch/r6-performance-baseline/node_modules node tools/c1-performance-tab-regression.cjs`.
- Its isolated account fixture exercises Dec 16 exceptional recovery, Dec 16 GT10 protection, Dec 18/Dec 21 combined methodology formation and purchases, an ordinary GT10/Q5 entry with no reserve trigger, qualified reserve exit, later ordinary retention without reclassification, altered and conflicting seal evidence, open CBOE reporting, unknown evidence, legacy position exit under later GT10 protection, partial purchases and sales, multiple allocation participants, duplicate handling, liquidation followed by repurchase, breakeven, empty-cohort metrics, and exact scorecard reconciliation.
- The GET route fixture confirms zero storage writes and byte-identical stored account data. Existing no-auth, mutation, owner-mismatch, tamper, and storage outage assertions pass.
- Exact synthetic totals in this fixture are 8 completed episodes, 1 excluded legacy period, 1 open CBOE investment, and $133.60 realized P&L. Methodology counts and entry-type counts reconcile exactly. These are test values only, not owner-account claims.
- `tools/c1-performance-release-parity-regression.cjs` passes, proving 16 trading/formation/execution modules remain byte-identical to production.
- `tools/c1-r6-scheduler-market-resilience-regression.cjs` passes its synthetic holiday-adjusted December 28 formation / December 29 conditional-opening schedule, market-price identity, cooldown, earnings restriction and stale/duplicate quote checks.
- The local release-freeze and canonical-integrity checks pass after aligning local source files to the verified production revision. No unrelated file is included in the candidate diff.

## Remaining release work

- The implementation, focused regression and targeted schedule/parity checks are saved on the isolated GitHub branch.
- The hosted run for `96bc26fae227e2b43423946f6ff53673df16e892` is in progress and must be superseded by the final checkpoint commit from this status update. Require its full static/build/regression job and all four browser suites on that final commit.
- Verify pre/post December 28 formation and December 29 opening decision parity, read-only reporting failure isolation and no material trading-path performance degradation.
- Check current readiness and scheduled receipt windows before promotion. A missing first receipt for a new commit must follow the established isolated readiness sequence, never a fabricated receipt or an uncontrolled rollback.
- Keep production at `584451957fc41dbf0792f911055b80708390e7b8` unless all conditional release requirements pass.
- Private owner account context is not available in this development workspace. No sync key, brokerage credentials or brokerage connection was requested. Owner-specific rows require verification in the authenticated browser after release.
