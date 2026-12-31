# R6 missed weekly purchase: implementation checkpoint, December 31, 2026

Owner approved a fresh, manually checked Buy of the original missed ordinary stock after explicit no-fill/no-pending-order confirmation and fresh checks. No automatic trades. This draft remains an implementation checkpoint, not a complete release. No runtime account, purchase, fill, provider, UI, or QQQ behavior has changed. Do not merge as a completed feature.

## Verified foundation

- Existing normal authenticated prepare-execution already persists issuedC1Entries after final manual order checks, cash limits, and Core freshness. It is recorded-transaction evidence only, not current authority. Use that instead of interpreting a Watch rank, an F/D seal alone, or a missing trade as issuance.
- New server-side read-only discovery reconciles the original retained offer against the exact sealed F/D identities, native opening binding, exchange schedule and current decoded account ownership/revision. No recorded transaction since issuance (including a partial fill with another order ID) is permitted. A held stock, Add, Q5 reserve, Core/personal restricted name, conditional order, repeated issuance, stale/invalid original evidence or expired cycle cannot become a new ticket. A qualifying result says **needs owner confirmation**, never Buy. Retained offers are not proof of nonexecution at the broker.
- The separate pure-input shadow evaluator captures the experimental protection/risk/cash/price-cap contract. It does not authenticate inputs or create trade authority. The 68 synthetic evaluator checks and a source-loaded actual-handler issuance regression are included. The latter uses only the existing synthetic 500-peer fixture and a synthetic later completed-decision input; it does not verify live account parity or a real later source session.

## Remaining implementation gates before release

1. Add server-validated, explicit owner confirmation tied to the exact retained offer/current revision/date, confirming no full or partial fill and no outstanding broker order. Make it replay-safe with authoritative current account and retained issuance; don't treat a missing record as confirmation. Do not change private ledger economics or connect to a broker. If the confirmation expires, account changes, or a later fill appears, require a new review or close the candidate.
2. Obtain original native-price, full intervening daily price/rank/SPY and current quote/event/index evidence from normal production sources for that original symbol, not caller flags. Keep original weekly ranking, cadence, existing F/D and historical replay identities unchanged. No new full-market scan or operational job. Apply every original risk gate plus the approved same-cycle ceiling. No new target, no reserve/Add, no automatic rotation. Expire before next scheduled opening. If history is incomplete or stock fell out of top six/violated protection, no checked buy; never silently resurrect.
3. Compute a genuinely fresh execution and allocated quantity using existing account, event, cash/exposure and native opening authority. Original approved shares and price are ceilings, not authority. Preserve all allocation limits, QQQ buffer and priority; no new cash from hypothetical sales. A current quote above original cap is not an eligible execution.
4. Integrate a separate checked second-chance intent/recording identity for the **actual later date**. Existing weekly fullWeeklyPurchase FIntent/D references enforce original opening day throughout projection, issuance, fill attribution and replay. Do not substitute an earlier opening date, fabricate a new weekly F/D, or bypass the current off-cycle restriction globally. Verify actual fill/time, partial/duplicate/lost-response behavior and deterministic replay with original proof preserved. Only publish a checked manual recommendation once that later-date fill can be recorded through the real authorized account path.
5. Expose plain-English state and owner confirmation in Opportunities (mobile and desktop); no checked BUY before 1–4. No automatic orders. Keep normal weekly and protective sale behavior identical. Run all exact-head production-path, static, freeze, audit, full regressions, build and four hosted browser rehearsals, including distinct later-date fill and receipt recovery cases. Independently verify exact preview and main CI, production alias and loaded client/version. Record separate actual merge SHA. Do not use private probes, credentials, broker, cron/research/top5 routes or real financial writes for test/verification.

No claim is made that a particular real missed REGN recommendation would qualify. The historical portfolio comparison was suggestive, not proof of an improved future return.


## Checkpoint 2 — server-bound intent contract

The current draft now includes `lib/r6MissedBuySecondChance.js`, a server-side contract for the later-date manual-only intent. It requires a current authenticated revision, the retained-offer identity, fresh native opening evidence, complete intervening daily rank/return/protection evidence, current event and index checks, existing cash/allocation/QQQ/Core safeguards, the original price ceiling, and an explicit owner confirmation bound to the exact candidate and revision. It emits no BUY authority and never submits an order.

The synthetic regression covers owner confirmation, wrong candidate/revision, partial or pending fills, stale quote, price ceiling, rank/protection failure, and cash shortage. The module is not yet wired into the owner-facing Opportunities review or the actual later-date recording path; those remain release gates.


## Checkpoint 3 — owner-bound manual path

The draft now wires the retained discovery into the authenticated server opening review and Opportunities card. A single retained candidate is still shown as a waiting state until the server has complete intervening daily evidence, top-six membership/rank, both sell-rule checks, current quote/event/index validation, cash/allocation/QQQ/Core safeguards and the original price ceiling. No caller-supplied booleans authorize it.

The owner confirmation is server-checked against the exact retained candidate identity, current account revision and current review window. It confirms no full or partial fill and no outstanding broker order, and expires after the bounded confirmation interval. A successful check creates a distinct later-date manual-only intent; it never submits an order or displays a checked weekly Buy.

The separate recorded-fill operation rebuilds the current server review, requires the exact intent and original price ceiling, binds the actual fill to a new later-date recording identity, and reuses the existing immutable intraday accounting path. Lost responses are resolved by one read of the same saved account and never by replaying the financial POST. Duplicate, mismatched, stale, partial, above-ceiling and account-revision changes fail closed. Synthetic regression coverage now includes the recording plan and actual intent-bound fill validators. Hosted browser coverage for the owner confirmation, later-date recorded fill, duplicate/lost-response, expiration, account mismatch and no-Core/QQQ-impact cases remains a release gate.


## Checkpoint 4 — hosted owner-path rehearsal

The four hosted browser matrix journeys now each run the actual application card against synthetic HTTP only. The rehearsal verifies the retained-offer waiting state, explicit no-fill/no-pending confirmation, later-date manual-only state, one record POST with a deliberately lost response and read-only receipt recovery, and the duplicate/pending/partial-fill, expired, account-mismatch and fresh-review boundaries. It asserts that the rehearsal leaves the account record, holdings/Core and separate QQQ lot unchanged. This is synthetic evidence only; no broker, credentials, private probe, automatic order or real financial write is used.
