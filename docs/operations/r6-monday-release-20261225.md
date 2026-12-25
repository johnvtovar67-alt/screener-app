# R6 Monday release checkpoint

Owner authorization was received December 25, 2026. The requested scope is two manual-only R6 Swing sell recommendations, a temporary QQQ rotation, and a simplified read-only Performance page. No broker connection, order submission, financial-record mutation, schedule change, alert change, or automatic trade execution is authorized.

## Production and overlapping work

- Current production is `7732243670167d0ae9f8eba259a7659706b96839`.
- PR #463 is merged and deployed. Its post-sale review behavior remains in the production baseline.
- PR #461 remains open and non-mergeable against an older base. Only reviewed Performance attribution changes were reused.
- No change from this branch has been merged or deployed.

## Implemented on the isolated branch

- Added the two-session-independent Swing exit overlay. One verified close below SMA20 with a weaker trailing 20-session return than SPY requests a full remaining-share exit at the next regular open. The first-week reversal checks sessions one through five from the original entry, includes the entry close, and requires at least a 5% drawdown from the highest close plus a close below SMA10.
- Exit evidence uses dated adjusted prices and fails closed when its prices or freshness cannot be verified. The exit calculations do not depend on index membership or selection evidence.
- The authorized one-close purchase veto is active from December 28. It uses the existing protective purchase-block reason so Q5 and other entry paths retain their existing fail-closed handling.
- Opportunities receives the new exit reason and signal figures through a separately versioned source overlay. Historical source fixtures remain unchanged.
- The Performance page defaults to Overall and Trades. Additional scorecards, methodology and tracking diagnostics are behind a collapsed details control. Unsupported totals remain labeled with their evidence limits.
- Added focused synthetic SN/MRNA, exit-boundary, data-freshness, source-independence and reporting tests.

## Blocking release items

The temporary QQQ position is not implemented. Current account replay has no separately identifiable temporary QQQ lot. Treating QQQ as an ordinary stock position would consume stock-selection capacity and could conflate the temporary lot with an independently owned QQQ holding. The account service also lacks the isolated actual-fill, cash, partial-sale and loss-control path needed to safely validate the requested rotation. No QQQ action is authorized on this candidate.

The full regression suite is not green. Current exact-source gates still reject the authorized `c1R6StockMomentumExit` and `c1WeeklyAccountBoundary` source changes (`c1-r6-gt10-source-oracle`, `c1-r6-q5-source-oracle`, `c1-r6-after-close`, `c1-r6-selection-display`, `c1-r6-source-oracle`, and `c1-r6-source-work`). The tests need a reviewed source-identity update before the candidate can qualify. Hosted browser suites, exact-candidate Vercel preview, hosted CI, final production build, release readiness receipt and rollback rehearsal have not passed. Local Chromium is unavailable, so the local browser harness did not start. No screenshots were produced.

## Read-only production evidence

- `/api/version` returned HTTP 200 and exact build commit `7732243670167d0ae9f8eba259a7659706b96839`.
- `/api/c1-readiness` returned `WAITING_REGULAR_SESSION`. The market was closed, native evidence was pending, and private account parity and browser acceptance were not verified. This is not evidence of Monday readiness.
- Production remains unchanged. Use the deployed revision for Monday unless a separate candidate passes every documented release gate.

## Validation recorded

Focused checks passed for the generated native namespaces, two-exit synthetic cases, R6 trend and historical trend checks, Performance read-only reporting, account-policy source inverses, Performance release parity, sale-attribution inverses, activation replay source guards, private cash-review source guards, and Opportunities component extraction parity.

Static validation and the actual production-path workflow checks were rerun on the current branch state and passed. The native generator check, targeted two-exit test, trend regression, read-only Performance test, historical source-inverse checks, Performance release-parity check and Opportunities extraction parity also passed. The consolidated regression attempt was interrupted while the implementation was still changing. It is not a passing result for the final candidate.

## Release disposition

**NO-GO.** Keep production at `7732243670167d0ae9f8eba259a7659706b96839`. No deployment, PR merge, order, account change, or schedule change was made. The isolated branch and this checkpoint preserve the work for a future gated candidate.
