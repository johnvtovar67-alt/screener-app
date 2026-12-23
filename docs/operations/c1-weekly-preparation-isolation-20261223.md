# R6 weekly-source preparation isolation

## Owner authorization

On December 23, 2026, the owner reported that production membership had a successful receipt at 10:00 a.m. Central while `/api/c1-readiness` reported `INDEX_UPDATE_FAILED`. The scheduled job logged `stage: prepare` and `reason: Unclassified Error`. The owner authorized a focused correction and production verification, with no reopening of the index architecture or investment rules.

## Production evidence

The affected deployment was `dpl_35sbbpVvXDXNo8HTx8bvPwtDgvjm`, commit `4ccd6020380f47cfdd14d1fe8f18c84d6fa03c22`.

At `2026-12-23T16:00:30.505Z`, the scheduled route entered `prepare`. At `16:00:38.104Z`, the same request emitted `C1_MARKET_MOMENTUM_INPUTS` for the current completed session, `2026-12-22`. At `16:00:38.750Z`, it failed with `stage: prepare`. The readiness observer then recorded `INDEX_UPDATE_FAILED` at `16:00:38.750Z`.

The index-readiness endpoint later verified an intact FMP membership receipt with `status: healthy` and `lastSuccessAt: 2026-12-23T16:15:30.297Z`. This confirms the membership collector remained healthy. It does not independently certify the daily index preparation.

## Root cause

`refreshC1Index` completed the current daily-book preparation before entering its same-session weekly-source branch. That branch performed supplementary source enrichment while the scheduled route's stage still read `prepare`. An exception from weekly enrichment or its follow-up read escaped to the route's outer failure handler. The handler therefore treated a weekly-source preparation problem as a failed daily index update and wrote the false `INDEX_UPDATE_FAILED` readiness state.

The raw provider or storage exception remains intentionally masked by production logging. The observed defect is the incorrect failure boundary and stage attribution. This correction does not claim to repair an underlying weekly provider or storage outage.

## Correction

The lifecycle now marks the supplementary work as `weekly-source`. If that work fails after a validated daily preparation, it returns the existing daily view and reports weekly-source status as pending with the previously validated weekly readiness diagnostic. A fixed safe warning is emitted. The existing weekly qualification and purchase gates remain in force, so pending or unknown weekly evidence cannot grant purchase authority.

Errors in the primary daily-book preparation still propagate and keep readiness fail-closed. The work does not modify membership evidence, selected symbols, sealed weekly records, account records, financial data, GT10, Q5, cooldowns, protective monitoring, actual-fill recording, or notification settings.

## Validation

- The targeted source-store and lifecycle regression passed 9 cases, including normal enrichment, weekly enrichment failure isolation, and continued failure on primary daily preparation error.
- The synthetic weekly failure included a private sentinel. It was absent from returned data and application diagnostics.
- `node tools/canonical-integrity.cjs` passed.
- Local `npx next build` passed.
- The first Vercel preview attempt was rejected by the repository release-freeze guard because the lifecycle source hash had not yet been updated. That attempt did not alter production.
- Hosted regression/browser checks and a successful production cron preparation remain required before acceptance.

## Remaining limitation

If weekly-source enrichment continues to fail, weekly source state remains pending or unknown and its existing safeguards remain effective. A successful production daily preparation and readiness receipt are required before this correction is considered resolved.
