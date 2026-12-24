# R6 Performance dashboard release checkpoint

Date: 2026-12-24 (America/Chicago)

## Scope

Authorized read-only Performance tab comparing owner-entered completed R6 investment episodes with cached GT10 and approved Q5 historical reference results. No strategy, trade, account, credential, notification, or brokerage changes.

## Implementation and durable source

The complete implementation is present at commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`. The isolated checkpoint branch is `codex/r6-performance-release-checkpoint-20261224`.

Key implementation files include `pages/api/c1-performance.js`, `components/C1PerformanceTab.js`, `data/r6-performance-reference.json`, and focused regression/browser gates. The API is GET-only and owner-authenticated, reads existing scoped records, and has no financial write path. The UI loads on demand and isolates reporting errors from trading screens.

## Verified release gates

- GitHub Actions run `51666164657` on exact main commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`: all five jobs succeeded. Mandatory dependency, static, production-path, workflow and regression gates succeeded.
- Hosted consolidated regression completed at 336/336 passed, 0 failed.
- Browser jobs succeeded for normal account/index workflows, Performance, actual-screen provider recovery, and lifecycle/client release.
- Hosted Performance browser evidence verified on-demand loading, read-only refresh, synthetic account byte identity, isolated report failure, and return to the trading screen.
- PR #459's test-only browser race fix waits for the mocked `HTTP_403` reason to render. It fixed a flaky assertion without changing production logic.
- PR #458's first main deployment was canceled after a subsequent hosted owner-index browser assertion raced before the mocked response rendered. Production remained on the prior revision.

## Preview and candidate deployment

- PR #459 preview deployment `dpl_AJ47gLA9xei3DX2SAJzMzVwibDD8` was READY for commit `6a39345cf77caab1e2938ac2e4a3a2c68de4ec88`. Preview page and API smoke checks returned expected responses. The unauthenticated Performance endpoint correctly returned 401.
- Main production-target deployment `dpl_4x9epBTKSezj2Zk78FD3pNPpkAw6` became READY for exact commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`.
- Its direct deployment URL served the page and `/api/version` with HTTP 200 and the exact candidate SHA. `/api/c1-index-readiness` returned healthy with the Dec 24 21:15:30 UTC success receipt. `/api/top5` returned HTTP 200. `/api/c1-performance` without the owner's existing sync key correctly returned HTTP 401.

## Final production disposition

The exact candidate was temporarily assigned to the production alias after its build succeeded. The live `/api/c1-readiness` endpoint returned `DEPLOYMENT_NOT_CHECKED` because the stored operational receipt was tied to the preceding commit. Since daily readiness could not be confirmed for the new revision, the conditional release gate was not met.

A code-only Vercel rollback restored production alias `screener-app-cq5t.vercel.app` to deployment `dpl_2FwVDbeapeG2zqvXJftYKwGtgXda`, exact production commit `a5b3b45ed5f13ab6095806c0362fb04a412573ed`. Post-rollback checks confirmed the alias and `/api/version` point to that revision, daily readiness returned `WAITING_REGULAR_SESSION` with the current Dec 24 source session, index collection was healthy with a Dec 24 21:15:30 UTC receipt, and `/api/top5` returned HTTP 200. No financial records were touched.

**Disposition: production release not accepted.** The implementation and all hosted code/browser gates are ready, but deployment-specific daily readiness remains unverified until a scheduled production readiness check produces a receipt for the candidate commit. Do not reassign the candidate to production until that condition is satisfied and then independently verified.

## Boundaries and limitations

No Schwab connection, actual account sync, brokerage reconciliation, trade, or financial-record mutation was performed. The authenticated owner-specific Performance report was not exercised without the owner's existing sync key. Build-size comparison is in `docs/operations/r6-performance-tab-release-20261224.md`; it is not a live latency measurement.
