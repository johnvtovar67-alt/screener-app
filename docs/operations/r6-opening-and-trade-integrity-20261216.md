# R6 opening and trade integrity

The December 15 operational repair request authorizes correcting reproducible financial and order-integrity defects while keeping the investment policy unchanged. This change completes #435 against 840211d. There is no migration or historical account write.

## Opening replay

The synthetic December 11–15 handler test records two purchases and two protective sales. With three frozen targets, only one stock can buy across the three allocations. On 840211d a one-cent opening revision for a flat, loss-cooled target blocks that stock as well. Preserve the issued opening only for a verified flat target with an active recorded loss restriction. Require the complete original and current native observations, a consistent current quote, no matching order outstanding in the reconciled ledger and no issued Buy for that day. The draft counted repeated fill IDs twice and ignored conditional residuals. Ownership and outstanding orders now come from the same reconciliation. The original seals, fills, balances and unrelated checked orders must compare identically.

## Trade recording

Two additional in-memory handler reproductions exposed financial errors. A client without receipt flags could submit an economically identical sale using a new identifier. Apply the existing R6 duplicate check independently of response format. Exact same-ID retries keep their existing behavior. A correction for one ticket could update a second ticket whose reference started with the first reference and a colon. Match only the complete allocation fill IDs, check the quantity and identity, and use the same matching rule in issuance time checks.

The browser also displayed stale cash as available on a saved receipt, even with zero executable cash, and could carry the last fee to the next trade. Show a dollar amount on the receipt only with an explicitly current brokerage cash flag. Label stale figures elsewhere as recorded amounts requiring an update. Restore the original fee default only on a matching receipt. Keep an uncertain submission intact.

## Separately approved December 16 recovery

The owner explicitly approved one additional review using the December 15, 2026 close and the December 16 regular session. Both the producer and account engine use the same schedule. The extra-close guard requires the original dated book, the latest completed session on both clocks and the original cash comparison. The December 14 close remains tied to December 15. No earlier missed review can be created later. The new source is index 992. The next ordinary source stays at index 995 on December 18, for December 21. No other date or recurring schedule changes.

A separate Wednesday replay on 5c8481f produced a prior activity warning and a current Buy on both screens at the same time. Its transient carry row had allowed an unconfirmed Tuesday to freeze a new target. The recovery close now checks the original saved account or a successful save against the same date range as the existing prior-session recorder before freezing anything. Normal adoption and genuine saved intraday activity do not require a second record. Where that form is outstanding, leave it to the owner to confirm what actually happened. Never auto-confirm an empty day. This guard affects only admission of new exceptional closes. It does not alter original seals, ordinary scheduled selection or protective trade recording.

The producer must complete and verify the December 15 native supplement on the existing observation. A live account still requires reconciliation, matching membership and current opening checks. Absence of any required evidence keeps instructions paused. Neither this release nor a completed synthetic review implies a live Buy or authorizes a trade.

## Verification and scope

Run the following from the repository root after installing locked dependencies.

```sh
node tools/c1-r6-cooldown-target-opening-regression.cjs
node tools/c1-r6-cooldown-handler-regression.cjs
node tools/c1-r6-ticket-identity-regression.cjs
node tools/c1-completed-add-form-regression.cjs
node tools/c1-r6-exited-opening-regression.cjs
node tools/c1-r6-dec15-regression.cjs
node tools/c1-r6-after-close-regression.cjs
npm run build
```

The release manifest changes only for c1WeeklyPolicy, c1WeeklyEngine, c1IntradayActivity, c1IssuedTradeLog, the account handler and four display components (recorder, cash editor, statement review and Opportunities). The test-only inverse checks the full current and previous Git blob IDs and unique text spans. It restores the pre-December 16 sources and then the draft for historical comparisons before applying the draft's inverse. Earlier fixtures, source and financial oracles, CI, build checks and normal schedules remain in force. No replacement names, manual brokerage actions, investment rule changes or research outputs are introduced. A real account still requires its own fresh verified review.

## Consistency with the existing prior-session warning

An independent ordinary Friday rehearsal on 3e4f63b returned ACCOUNT_ACTIVITY_PENDING and offered three Buy names on both verified screen projections. This contradicted the existing "Complete prior session" requirement. Before a current scheduled projection can publish a new Buy/Add or retain an offer, suppress those purchase orders while the same saved dates still require the activity form. Preserve the original schedule, target and opening evidence, sale and protective orders, and genuine prior issued trades. Only the exceptional review additionally defers initial close capture. The ordinary Friday test confirms the seals remain byte-identical and the original checked orders return on a fresh review after the owner confirms the actual prior session. No automatic activity or account migration is included.
