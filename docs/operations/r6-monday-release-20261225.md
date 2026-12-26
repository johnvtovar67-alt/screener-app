# R6 Monday release checkpoint — 2026-12-25

## Scope and safety boundary

The owner authorized a conditional release of two manual-only R6 Swing exit recommendations, a temporary QQQ rotation, and a simplified read-only Performance page. Every recommendation still requires the owner's manual execution and actual fill recording. No brokerage connection, order submission, actual account transaction, holdings change, notification change, or schedule change is authorized or performed.

The temporary QQQ lot is stored and replayed separately from stock sleeves. Its entry and exit UI records an owner-confirmed fill only. No code path submits an order. Personal Core holdings and independently owned QQQ are not represented as this temporary lot.

## Current production and candidate

- Last verified production commit: `7732243670167d0ae9f8eba259a7659706b96839`.
- PR #463 is already deployed. Its automatic post-sale review remains the production baseline.
- PR #461 remains open and stale. The reviewed Performance attribution work was reused in this candidate. PR #461 itself is not to be merged.
- Candidate branch: `codex/r6-monday-exits-qqq-performance-20261225`.
- Local implementation checkpoint before this continuation: `e7562a0f4a5b0081d19f84346057254ebaa2978c` plus uncommitted scoped QQQ integration and test changes.
- No candidate code has been deployed from this work.

## Implemented behavior

### Swing exits

The first exit requests a full remaining R6 Swing sale at the next regular opening when one verified completed close is strictly below SMA20 and the trailing 20-session return is strictly below SPY over identical dates. While true, new stock buys and additions remain blocked by the established protective reason. The first-week reversal uses sessions 1–5, includes the entry close in the high, and requires both a 5% decline from the highest closing price since entry and a close strictly below SMA10. Adds and trims do not restart the clock. The overlay emits no Core actions and never backdates a recommendation.

### Temporary QQQ

A separate immutable temporary-lot ledger records only actual owner-entered QQQ fills. It prevents top-ups while a lot is open, preserves whole-share transactions, attributes notional 25/50/25 across the existing R6 sleeves, and incorporates the temporary lot's cash, costs and value into later R6 cash and equity views. Entry review requires current verified regular-session opening and cash evidence, at least 25% available cash, one-third-equity maximum spend, estimated costs, and a 10% post-trade cash buffer. It blocks on stock actions, on the stock-review date, and on the session before the next scheduled stock review.

The current exchange-session calendar determines the manual close-before-review sale deadline, including early closes. A missed close remains visibly overdue and assumes no closing fill. Partial sales leave the exact remaining temporary shares. The 10% stop starts a 15-trading-session reentry block. The existing 12% sleeve allocation-loss control includes temporary QQQ through the tested 25/50/25 attribution. If allocation evidence is missing, an independently confirmed stop or pre-review exit remains visible. QQQ fill readback and sale recording use an index-independent path. A lost write response is resolved by exact receipt readback and never by replaying the write.

### Rollback-compatible release sequence

The current production revision predates the separate temporary QQQ ledger and cannot display or record its exit. To meet the owner's rollback requirement, the first deployment carries the complete QQQ ledger, display, protection, and owner-confirmed exit path while blocking only new QQQ entries. After that version is verified in production, a separate, fully gated follow-up enables new entries. Rolling back the follow-up then returns to the already deployed exit-capable version. No production QQQ purchase or other transaction is initiated by this sequence.

### Performance

Overall and Trades are the two default sections. Supporting scorecards and diagnostics remain behind one collapsed details control. The QQQ ledger is displayed separately as temporary QQQ and excluded from personal Core history. Reporting is read-only. Total reporting is withheld where the saved account or price evidence cannot support it.

## Local validation completed on the resumed candidate

- `npm run check:static` — PASS, including binding mutation tests for the two formerly missed imports, invalid exports and unresolved dependencies.
- `npm run check:r6-production` — PASS for actual handler bindings and synthetic account journeys. The tests deliberately log provider/readiness outages and require fail-closed behavior. They do not establish production receipts or private-account parity.
- `node tools/c1-performance-release-parity-regression.cjs` — PASS. The exact prior production source is reconstructed by bounded, full-file hash-checked inverses.
- `node tools/c1-performance-tab-regression.cjs` — PASS. The actual default read-only API path was exercised with synthetic account data and mutation rejection.
- `node tools/r6-swing-exit-overlay-regression.cjs` — PASS for SN/MRNA fixtures, strict threshold boundaries, first-week expiry, adjusted price freshness, independent evidence and duplicate-session rejection.
- `node tools/r6-temporary-qqq-regression.cjs` — PASS for cash and sizing, exact whole-share fills, one-lot behavior, idempotent duplicate receipt, 10% stop, 15-session cooldown, the 12% loss control, stock-action priority, review-day blocks, sale deadline, partial and missed exits, stale and missing evidence.
- `node tools/c1-r6-gt10-source-oracle-regression.cjs`, `c1-r6-q5-source-oracle-regression.cjs`, `c1-r6-after-close-regression.cjs`, `c1-r6-selection-display-regression.cjs`, `c1-r6-source-oracle-regression.cjs`, and `c1-r6-source-work-regression.cjs` — PASS with original published fixtures and numerical engines unchanged.
- `node tools/r6-holiday-journey.cjs` — PASS through the actual account service and synthetic storage path. It proves an owner-confirmed QQQ sale and exact receipt readback succeed while the independent saved-book read is unavailable.

The freeze file is valid JSON. The previous hosted preview reported scoped release-freeze hash mismatches for changed files. This checkpoint updates only the explicitly authorized application and test-inverse pins. The freeze checker must pass locally and on the exact hosted candidate. No checks or build hooks were removed or weakened.

## Remaining release requirements

The consolidated full regression suite and optimized build have not yet been run against the final frozen candidate. Hosted GitHub CI, the four hosted browser suites, exact Vercel preview browser acceptance, measured before/after performance, rollback rehearsal, merged-main gates and final production identity/health checks remain pending.

Private account parity and live-market readiness remain owner/account-context questions. Synthetic verification cannot substitute for either. The last reported production readiness had expired/closed-market evidence and did not authorize a Monday buy or QQQ action. Use fresh read-only production readiness after release without using a side-effecting canary or fabricating a receipt.

## Release decision

**NO-GO until every mandatory hosted gate and exact-candidate preview is green.** Keep production at `7732243670167d0ae9f8eba259a7659706b96839` unless those gates pass and production deployment identity and application health are then independently verified.


## Hosted validation correction checkpoint

The exact candidate ba220e16675e4d86202c9fdc6da6123a9d11e115 passed all four hosted browser journeys, including the QQQ lost-response and receipt-preservation rehearsal. Its full regression run completed at 335/340. Five test-only failures exposed three compatibility defects. Two cash-review checks expected the old response-reader import text, two immutable inverse checks did not compose the newly added QQQ parser with their earlier source transformations, and one response regression redeclared a VM fixture variable. The follow-up corrects those test contracts and adds an exact byte-identity QQQ inverse. It does not change production account, trading or financial behavior. The candidate remains unmerged until the new exact-candidate gates and preview pass.


## Final response-regression cleanup checkpoint

The next exact-candidate run passed 339 of 340 regression checks and all four hosted browser journeys. The remaining c1-refresh-response regression contained a copied duplicate of older timeout, error-boundary and logging checks after the new QQQ receipt assertions, causing duplicate declarations. The duplicate copy was removed while preserving the original checks and every QQQ receipt-shape, ledger-match and mismatch test. Only test and checkpoint files changed in this correction.


## Stage 1 production verification and QQQ entry follow-up

PR #464 merged as `f497a328cac0e1b34c2b7563d24bc24ed1dec78b` after hosted run `51894147920` passed the mandatory static, production-path, workflow and consolidated regression gates plus all four browser journeys. The exact preview was deployment `dpl_8n8XR89XtVYdBv9MMi3aTu425kvH` on candidate `779490a86a49e969de8c0024a2bf5e9203efdc2c`. Its home and read-only API routes returned 200. Readiness correctly reported closed-market / not observed and private-account parity unverified. The index readiness endpoint returned the persisted HTTP 403 status. None of these responses authorize a live action.

Stage 1 production deployment `dpl_BCN3dfUfXpwnbAvcpNs9htYKuSuB` is tied to the exact merge commit above. QQQ entry authority stays disabled until Stage 1 is confirmed READY and its production identity and routes are checked. This follow-up branch changes only the QQQ entry binding, adds a test asserting that production binding, and retains successful synthetic browser screenshots and traces as CI artifacts. It may merge only after Stage 1 production verification and its own mandatory checks plus exact preview acceptance. Stage 1 retains temporary-lot sale recording, receipt recovery and exit protection if Stage 2 is rolled back.

No owner account, brokerage, transaction, balance, holding, schedule or notification was accessed or changed.


## Stage 2 regression diagnosis

The first Stage 2 build completed its static and production-path gates and all four hosted browser suites. The consolidated suite reported 332/340. Eight failures were caused by immutable source-oracle chains that had exact inverses through Stage 1 but did not yet include the single new QQQ entry-binding change. One related privacy fixture also expected the prior exact source segment. The production QQQ policy tests themselves passed. Added a hash-checked one-change inverse that restores only the exact Stage 2 binding to Stage 1 for historical source checks, rejects any altered or unknown source, and is composed before existing inverses. The Performance parity gate also reverses only this exact binding when it verifies unchanged trading modules. The live application remains at the exit-capable Stage 1 revision during this correction. This is a test-oracle correction and does not change the enabled Stage 2 runtime behavior.
