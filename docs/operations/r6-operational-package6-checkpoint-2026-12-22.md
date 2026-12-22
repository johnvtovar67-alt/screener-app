# R6 operational package 6 checkpoint

**Checkpoint status:** remediation is in progress. This file is not a final acceptance declaration.

## Authorized scope

Work package 6 authorizes focused operational defect remediation while preserving R6 methodology, GT10 and Q5, financial history, holdings, balances, protective levels, execution safeguards, credentials, notifications, schedules, and deployed account records.

## Production defect confirmed

The production revision under review was `932ff64276ed52904fb3ca3c25d8a206ccffbeb9`. A read-only Vercel runtime error review identified a memory-kill on `/api/cron/full-market-discovery` at `2026-12-22T01:15:15Z`.

The exchange quote helper retained all raw NASDAQ, NYSE, and AMEX quote arrays at once, although the discovery pipeline only consumes rows for its already capped coarse universe. The failure was therefore more than missing telemetry. Retaining the complete raw exchange responses was unnecessary.

## Focused correction

Candidate source commit `6a5fd8400102bd5f5a5419c87d0a2d426094c148` filters each exchange response to the coarse-universe symbol set as it arrives and clears that raw response array before fetching the next exchange. The three exchange requests and downstream quote validation, freshness, coverage, and discovery gates remain in place. The caller derives the required symbols from the existing `coarseRows`.

The change is covered by the existing FMP memory regression, extended with a deterministic synthetic exchange fixture containing 5,000 unrelated rows per exchange. The targeted assertions require all three exchanges to be called, the exact three required rows to survive, unrelated rows to be excluded, and each provider response array to be cleared. The test also asserts that the production caller supplies the coarse-universe symbol set.

The source freeze entry was updated only for `lib/fullMarketDiscovery.js` to match the behavior-preserving fix. No freeze checker, CI test, application guard, or build hook was weakened. The initial stale-pin rejection was corrected by updating that exact manifest entry under the existing package 6 authorization.

## Current validation state

- Base production revision verified as `932ff64276ed52904fb3ca3c25d8a206ccffbeb9`.
- Production memory failure confirmed in runtime-error evidence.
- Targeted regression added.
- Final hosted regression, all required browser lanes, preview identity, release merge, and production verification remain pending for the final PR head.
- Production protective and private-account readiness remain separately limited by unavailable brokerage account context.
- Index collection remains unresolved while production reports `WIRE_ARCHIVE / HTTP_403`. A diagnostic FMP path is not a successful production collection receipt.
- No actual account or financial records were changed.

Final results and final disposition will be appended only after exact-head validation and production verification.


## Vercel preview build-memory correction

The matching preview for candidate head `7dbbebc128d35c6f395ca0429980323cf5f7896e` reached the `npm run build` prebuild regression step and failed with Vercel `out_of_memory`. Its runner listed three memory-heavy regression scripts as failed. Production remained on the baseline revision.

Candidate runner fix `37276002ca5ef86acd20e95da3611897abfe6d34` directs each isolated child test's stdout and stderr to that test's existing log file rather than buffering the entire output in the parent process. Failure logs are emitted in 64 KiB chunks. The suite retains all 327 regression scripts, the same serial order, the trade simulation, the release-freeze check, and canonical integrity validation. The first exact-head run exceeded the configured job window while still active and is not counted as a pass.

The new exact-head full suite and fresh Vercel preview build must pass before production promotion. If the focused stream-to-file correction does not resolve the constrained build memory, the release remains blocked for further targeted remediation.

## Targeted recovery after failed exact-head validation

CI run 51134560971 and preview dpl_8TRWid9rZR15EqPf2CdjingcPEtJ failed. The preview exceeded its memory limit. The GitHub jobs identified an exact-source historical test seam mismatch, an incorrect synthetic module export invocation, and a memory-heavy Top5 test. Browser lanes passed on that earlier head only.

The historical source seam now restores the exact pre-package discovery blob only when both source hashes match. The FMP test invokes its actual synthetic export. Top5 test phases run in separate bounded Node processes, preserving their assertions. The transport fixture verifies all 500 requested rows and the observer compares full responses to full responses. Added synthetic partial-exit, lost-response retry, cash and closing-replay checks during an unavailable opening provider.

Targeted provider-boundary, FMP bulk-memory and intraday regressions passed locally. The Top5 phase suite is being verified before exact-head hosted validation. Private brokerage reconciliation requires owner verification. No brokerage connection was initiated. No actual financial record or notification setting was changed.

The production source remains unverified until a successful authoritative collection receipt exists. The FMP probe is diagnostic only. Public production readiness and private account readiness remain separate.
