# R6 temporary QQQ opening price-basis verification — 2026-12-31

The owner reported that the now-visible temporary QQQ card continued to show
"Waiting for verified market evidence" during the regular session, including
after refresh. The separate December 30 visibility repair is live. On December
31 the owner explicitly approved the narrowly scoped reproducible QQQ
verification repair.

## Reproduced defect

The shared opening plan accepts a repeat-verified provider revision to prior
adjusted bars when the original accounting basis and trading authority are
preserved. The existing stock path checks the receipt via
`verifiedC1OpeningPriceBasis`. Temporary QQQ instead required
`previousAdjustedClosesUnchanged === true`, even when the separately verified
QQQ opening quote itself was valid and its own prior bar had not changed.
Synthetic evidence reproduced the exact wait reason on the deployed revision.
Aggregate readiness and provider collection telemetry do not establish the
specific reason for the owner's private live result.

## Repair and boundaries

Reuse the existing shared receipt verifier for full v2/v3/v4 price-revision
proofs, require the same dated source and complete, unique, internally
consistent revision observations, and reject any revision to QQQ's own prior
price basis. Stock-plan parity does not prove QQQ's independent basis. Keep
unchanged-price verification and the same QQQ symbol, adjusted units, session,
two-pass membership, two-minute quote freshness, expiry, stock priority,
cash, sizing, buffer, cooldown, stop, allocation-loss and pre-review sale
rules. Clarify a missing, stale, or unverified opening result without exposing
provider payloads or account information. Existing manual fill recording,
stock selection, Core, account, history, schedules and release gates are
unchanged. No orders are submitted.

## Verification

`node tools/r6-qqq-price-basis-regression.cjs` exercises the actual production
review and shared receipt validators with synthetic values only. It requires
identical plans for accepted non-QQQ v2/v3/v4 proofs, rejects incomplete and
tampered proofs or a QQQ basis revision, and checks the original freshness,
membership, expiry, market, funding, stock-priority and review-calendar gates.
It also checks existing-lot stop and allocation-loss behavior, manual-only
authority and duplicate fill recovery. The existing QQQ regression and all
mandatory hosted static, production-path, full regression, build, audit and
four browser jobs remain required before release. Re-pin only the revised
application file and the new test; all historical oracles remain intact.

## Historical opening-diagnostic harness compatibility

The first hosted run (52988055607) passed the new QQQ regression and all four
browser journeys but the older opening-diagnostic regression failed at import
because its deliberately restored historical plan comparator does not export
the modern policy-comparison verifier now imported transitively by QQQ.
The owner approved a narrow test-harness correction. Load the real current
QQQ module and its unmodified production dependency graph once, outside the
historical comparison overrides, and use that same module in both historical
execution branches. Their original receipt validators, exact historical source
restorations, fixtures, and every existing assertion remain unchanged. No
production code, financial rules, release freeze pins, or workflow changes
were needed for the compatibility correction.

Local verification on the exact candidate source: the original failing
opening-diagnostic regression now passes; both the new price-basis and the
existing temporary QQQ regressions pass using Node's native module loading
with extension resolution (the local environment lacks tsx); the release freeze
and canonical integrity checks pass. Hosted CI must rerun the complete normal
suite with the repository's pinned dependencies before release.
