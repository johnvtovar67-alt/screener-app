# R6 Monday release authorization and checkpoint

Owner authorization received December 25, 2026. The requested release includes the two prospective R6 Swing exits, a temporary QQQ rotation, and a simplified read-only Performance page. All recommendations remain manual. No broker connection, order submission, financial-record mutation, schedule change, or notification change is authorized.

## Release baseline

- Canonical production and `main` before this work: `7732243670167d0ae9f8eba259a7659706b96839`.
- PR #463 post-sale review is already included in that release and must remain intact.
- PR #461 is open against an older base. Its Performance attribution fixes were selectively reused on a branch from the production baseline. No other stale PR content is included.
- The release date is Monday, December 28, 2026, with the next regular session on Tuesday, December 29. Friday, December 25 is a market holiday.

## Authorized stock exit behavior

Beginning with the December 28 completed regular-session close, the first R6 Swing exit is triggered by one verified adjusted close strictly below SMA20 and a trailing 20-session return strictly below SPY over the same dates. The first-week reversal uses sessions one through five from the actual first entry date, includes the entry close, and requires a close at least 5% below the highest close since entry and strictly below SMA10. A trigger requests all remaining Swing shares for the next regular opening. Existing stops, GT10/Q5 protections, liquidation, profit protection, and manual execution remain in force.

Exit-close evidence is computed from dated adjusted security and SPY prices without consulting current index membership, public selection rows, or QQQ. This keeps protective exit evaluation independent of index membership. Missing or stale price evidence does not create a recommendation.

## Checkpoint state

The branch contains the read-only Performance attribution work reused from PR #461, the two-exit implementation, and targeted synthetic tests for the December 7 SN/MRNA examples, thresholds, first-week expiry, stale evidence, split-adjusted close handling, source independence, shares, and same-symbol buy blocking. The current tracked edits are uncommitted in the local checkout; the branch name is `codex/r6-monday-exits-qqq-performance-20261225`. Git command-line push is unavailable in this environment, so remote checkpointing must use the connected GitHub operations path.

The initial isolated GitHub checkpoint is commit `18c4c4b5833660ddcbadab18c5816a4debe934f8`, created from production commit `7732243670167d0ae9f8eba259a7659706b96839`. Further browser-test, boundary-test, lazy-details and release-freeze updates are in progress and will be saved as a subsequent checkpoint before hosted review.

Local checks completed after the initial checkpoint: native generator and `--check`; `tools/r6-swing-exit-overlay-regression.cjs`; `tools/c1-r6-trend-regression.cjs`; `tools/c1-performance-tab-regression.cjs`; `npm run check:static`; and `npm run check:r6-production`. The local Chromium browser harness did not start because `/usr/lib/chromium/chromium` is absent, so browser validation remains pending for hosted CI and the exact Vercel preview. Full consolidated regression, hosted workflows, preview verification and production checks have not yet been completed. Production has not been changed.

The temporary QQQ proposal requires a distinct, manually recorded lot that is excluded from stock-selection position slots while remaining in verified account equity and existing allocation-loss controls. The current account replay has only the three R6 sleeve position ledgers and does not carry a separate temporary-lot identity. It must not be represented as an ordinary QQQ stock holding because that would change sleeve position capacity and selection behavior. No QQQ recommendation is eligible for release until a bounded, isolated ledger/replay path and all required controlled tests are proven.

## Do-not-release conditions

- Any static, production-path, regression, hosted browser, preview, readiness, production identity, or rollback gate is failed or unverified.
- A QQQ lot cannot be distinguished from an independently owned QQQ holding.
- Protective exit evidence depends on current index membership or unverified/stale prices.
- A recommendation or test can submit an order, replay an uncertain financial write, or modify saved account records.
- Monday's readiness, weekly source, index membership, private cash, or account parity is missing or stale. Waiting for a normal regular session is not a defect, and missing evidence must remain unknown.

## Required final checkpoint fields

Record the final branch/PR/head SHA, exact test commands and results, hosted run identifiers, preview URL and verification evidence, `/api/version` and `/api/c1-readiness` status, production SHA and client-load evidence if released, rollback verification, mobile/desktop screenshots, unresolved QQQ/account readiness limitations, and the exact Library file identifier.
