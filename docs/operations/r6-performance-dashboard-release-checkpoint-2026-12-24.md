# R6 Performance dashboard release checkpoint

Date: 2026-12-24 (America/Chicago)

## Scope

Authorized read-only Performance tab comparing owner-entered completed R6 investment episodes with cached GT10 and approved Q5 historical reference results. No strategy, trade, account, credential, notification, or brokerage changes.

## Implementation and durable source

The complete implementation is present at commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`. The isolated checkpoint branch is `codex/r6-performance-release-checkpoint-20261224`.

GitHub comparison from prior production commit `a5b3b45ed5f13ab6095806c0362fb04a412573ed` to candidate `51e8d1cccff7983466a95ede4955f5a7de22e7fd` showed exactly two commits and only Performance UI/API/reference-data plus CI/test/documentation changes. No strategy, trading, account, execution, or scheduler implementation modules changed.

Key implementation files include `pages/api/c1-performance.js`, `components/C1PerformanceTab.js`, `data/r6-performance-reference.json`, and focused regression/browser gates. The API is GET-only and owner-authenticated, reads existing scoped records, and has no financial write path. The UI loads on demand and isolates reporting errors from trading screens.

## Verified release gates

- GitHub Actions run `51666164657` on exact main commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`: all five jobs succeeded. Mandatory dependency, static, production-path, workflow and regression gates succeeded.
- Hosted consolidated regression completed at 336/336 passed, 0 failed. Static mutation gates detected the two original missing-import defects, invalid export, and unresolved dependency.
- Browser jobs succeeded for normal account/index workflows, Performance, actual-screen provider recovery, and lifecycle/client release.
- Hosted Performance browser evidence verified on-demand loading, read-only refresh, synthetic account byte identity, isolated report failure, and return to the trading screen.
- `c1-performance-release-parity-regression.cjs` confirmed the 16 pinned account, formation, selection and execution modules are byte-identical to the approved production base, and that removing the six reviewed UI seams reconstructs the exact prior page.
- PR #459's test-only browser race fix waits for the mocked `HTTP_403` reason to render. It fixed a flaky assertion without changing production logic.

## Preview and candidate

- PR #459 preview deployment `dpl_AJ47gLA9xei3DX2SAJzMzVwibDD8` was READY for commit `6a39345cf77caab1e2938ac2e4a3a2c68de4ec88`. Preview page and API smoke checks returned expected responses. The unauthenticated Performance endpoint correctly returned 401.
- Main production-target deployment `dpl_4x9epBTKSezj2Zk78FD3pNPpkAw6` was READY for exact candidate commit `51e8d1cccff7983466a95ede4955f5a7de22e7fd`. The deployed page and `/api/version` returned HTTP 200 with that exact SHA. `/api/top5` returned HTTP 200. `/api/c1-performance` without the owner's existing sync key returned HTTP 401.
- The initial production alias assignment was rolled back when the readiness receipt did not yet match the new commit. That exposed the release sequencing dependency. The same already-built deployment was then promoted once and left active through the regular scheduled readiness-producing cron. There was no manual cron invocation and no repeat build/deploy.

## Readiness sequencing and production evidence

A preview readiness receipt is isolated in a preview-specific storage namespace, so it cannot satisfy the production commit binding. The existing scheduled production `/api/cron/c1-index` path is the authorized evidence producer. It uses the deployed commit, reads/collects public market evidence, and writes only index and operational-readiness records. It does not read or modify financial accounts, holdings, trades, or balances.

After the existing scheduled job ran on the candidate:

- Production `/api/version` returned `51e8d1cccff7983466a95ede4955f5a7de22e7fd`.
- `/api/c1-index-readiness` reported `healthy`, with matching commit and last success at `2026-12-24T22:00:31.013Z`.
- `/api/c1-readiness` returned `WAITING_REGULAR_SESSION` at `2026-12-24T22:00:40.077Z`, tied to source and expected session `2026-12-24`. It reported 16/16 quotes and 16/16 event checks, zero regular-session quotes after hours, and `executable:false`. This is a verified closed-market diagnostic, not trading authorization.
- The weekly source diagnostic remained `NATIVE_PENDING` with 0/370 completed for the Dec 24 snapshot. The status does not authorize an early formation or bypass the Dec 28 formation process.
- `/api/top5` returned HTTP 200 after promotion. Hosted Chromium regressions passed normal trading/account flows on the exact candidate.

The deployment sequence no longer depends on a pre-deployment receipt. The candidate is promoted once, then the regular scheduled producer generates the genuine receipt for that exact commit.

## Performance validation

Measured deployed uncompressed initial JavaScript assets from the prior production deployment and the candidate:

| Measure | Prior production | Candidate | Change |
| --- | ---: | ---: | ---: |
| Initial JavaScript response bytes | 836,946 | 842,934 | +5,988 (+0.715%) |
| Server-rendered HTML bytes | 16,611 | 16,669 | +58 |

The Performance component is dynamically imported and absent from the initial script request list. The hosted browser test verified it loads only when its tab is selected. The trading and formation code paths remained byte-identical under the parity gate.

Three paired `/api/top5` GETs returned HTTP 200 on both versions. Vercel web-fetch round-trip samples were 4,492 / 3,936 / 3,371 ms for prior production and 12,575 / 3,511 / 3,854 ms for the candidate. The medians were 3,936 ms and 3,854 ms. These include tool/network overhead and the candidate had one 12.6-second outlier, so they are not treated as server-latency measurements or a measured speed improvement. No production financial or trading action was invoked.

## Final production disposition

The candidate deployment is currently active on the production alias `screener-app-cq5t.vercel.app`, exact revision `51e8d1cccff7983466a95ede4955f5a7de22e7fd`. Exact revision, application page load, same-commit readiness, healthy index collection, and existing read-only trading data were verified after the scheduled job.

**Disposition: conditional engineering and production release requirements passed.** The market is closed and the operational readiness response remains non-executable as intended after hours. Dec 28 formation and Dec 29 opening continue to require their scheduled inputs and normal safeguards. No future execution or actual account outcome is asserted.

## Boundaries and limitations

No Schwab connection, actual account sync, brokerage reconciliation, trade, or financial-record mutation was performed. The authenticated owner-specific Performance report was not exercised without the owner's existing sync key. The synthetic account tests proved the actual default handler, authentication boundary, no-write behavior, data integrity, and failure isolation.
