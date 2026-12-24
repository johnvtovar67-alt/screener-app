# R6 Performance dashboard release checkpoint

Date: 2026-12-24 (America/Chicago)

## Scope

Authorized read-only Performance tab comparing owner-entered completed R6 investment episodes with cached GT10 and approved Q5 historical reference results. No strategy, trade, account, credential, notification, or brokerage changes.

## Implementation and durable source

The complete implementation is present at the branch base commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`. The isolated checkpoint branch is `codex/r6-performance-release-checkpoint-20261224`.

Key implementation files include `pages/api/c1-performance.js`, `components/C1PerformanceTab.js`, `data/r6-performance-reference.json`, and focused regression/browser gates. The API is GET-only and owner-authenticated, reads existing scoped records, and has no financial write path. The UI loads on demand and isolates reporting errors from trading screens.

## Verified release gates

- GitHub Actions run `51666164657` on exact main commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`: all five jobs succeeded. Mandatory dependency, static, production-path, workflow and regression gates succeeded.
- Browser jobs succeeded for normal account/index workflows, Performance, actual-screen provider recovery, and lifecycle/client release.
- The previous PR run for the feature and browser fixture correction completed the consolidated regression at 336/336, with all four browser jobs green.
- Hosted Performance browser evidence verified on-demand loading, read-only refresh, synthetic account byte identity, isolated report failure, and return to the trading screen.
- PR #459's test-only browser race fix waits for the mocked `HTTP_403` reason to render. This fixed a flaky assertion without changing production logic.
- PR #458's first main deployment was canceled after its subsequent hosted owner-index browser assertion raced before the mocked response rendered. Production remained on the prior revision.

## Preview evidence

PR #459 preview deployment `dpl_AJ47gLA9xei3DX2SAJzMzVwibDD8` was READY for commit `6a39345cf77caab1e2938ac2e4a3a2c68de4ec88`. Preview page and API route smoke checks returned expected responses. The unauthenticated Performance endpoint correctly returned 401.

## Pending production acceptance

The main-branch production-target deployment for exact release commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd` is `dpl_4x9epBTKSezj2Zk78FD3pNPpkAw6` and was BUILDING at checkpoint creation. Do not claim production acceptance until it is READY, its source SHA is verified, and live production checks confirm exact `/api/version`, page loading, readiness, healthy index collection, and unchanged trading functionality. If the deployment fails or required conditions are unverified, preserve the previous production deployment.

## Boundaries and limitations

No Schwab connection, actual account sync, brokerage reconciliation, trade, or financial-record mutation was performed. The authenticated owner-specific report was not exercised without the owner's existing sync key. Build-size comparison is available in `docs/operations/r6-performance-tab-release-20261224.md`; it is not a live latency measurement.
