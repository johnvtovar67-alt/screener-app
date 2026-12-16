# R6 opening and trade integrity

The December 15 operational repair request authorizes correcting reproducible financial and order-integrity defects while keeping the investment policy unchanged. This change completes #435 against 840211d. There is no migration or historical account write.

## Opening replay

The synthetic December 11–15 handler test records two purchases and two protective sales. With three frozen targets, only one stock can buy across the three allocations. On 840211d a one-cent opening revision for a flat, loss-cooled target blocks that stock as well. Preserve the issued opening only for a verified flat target with an active recorded loss restriction. Require the complete original and current native observations, a consistent current quote, no matching order outstanding in the reconciled ledger and no issued Buy for that day. The draft counted repeated fill IDs twice and ignored conditional residuals. Ownership and outstanding orders now come from the same reconciliation. The original seals, fills, balances and unrelated checked orders must compare identically.

## Trade recording

Two additional in-memory handler reproductions exposed financial errors. A client without receipt flags could submit an economically identical sale using a new identifier. Apply the existing R6 duplicate check independently of response format. Exact same-ID retries keep their existing behavior. A correction for one ticket could update a second ticket whose reference started with the first reference and a colon. Match only the complete allocation fill IDs, check the quantity and identity, and use the same matching rule in issuance time checks.

The browser also displayed stale cash as available on a saved receipt, even with zero executable cash, and could carry the last fee to the next trade. Show a dollar amount on the receipt only with an explicitly current brokerage cash flag. Label stale figures elsewhere as recorded amounts requiring an update. Restore the original fee default only on a matching receipt. Keep an uncertain submission intact.

## Verification and scope

Run the following from the repository root after installing locked dependencies.

```sh
node tools/c1-r6-cooldown-target-opening-regression.cjs
node tools/c1-r6-cooldown-handler-regression.cjs
node tools/c1-r6-ticket-identity-regression.cjs
node tools/c1-completed-add-form-regression.cjs
node tools/c1-r6-exited-opening-regression.cjs
npm run build
```

The release manifest changes only for c1WeeklyEngine, c1IntradayActivity, c1IssuedTradeLog the account handler and four display components (recorder, cash editor, statement review and Opportunities). The test-only inverse checks the full current and previous Git blob IDs and unique text spans. It restores the draft for historical comparisons before applying the draft's inverse. Earlier fixtures, source and financial oracles, CI, build checks and schedules remain in force. No replacement names, manual brokerage actions, new review dates, rule changes or research outputs are introduced. A real account still requires its own fresh verified review.
