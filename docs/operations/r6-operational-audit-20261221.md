# R6 operational resilience audit — December 21, 2026

## Baseline and scope

Production deployment dpl_3o7BuxpJQCTUb41JKpzLDGW2Nvxf was READY on
15f96ccbe9495ca4088f59e630d7d4556097534b. GitHub run 50857421183 passed
build and all three browser jobs. The local checkout's 18983a3 tree matched
all 34 files changed from bfd9662 to production. Local 4aa15ca added bounded
source error diagnostics. The first audit release 8e1c1396 deployed as
dpl_CnW8r4wDDdaPzjM1MhRZD6qdcHwo. Its production index receipt reported
HTTP 403 from the S&P press archive. The follow-up uses the separately
published S&P DJI issuer archive on PR Newswire, subject to strict validation.

GT10/Q5, financial records, broker orders, historical selection and original
safeguards remain unchanged. All mutation tests use synthetic data.

## Findings and disposition

| Priority | Finding | Disposition |
| --- | --- | --- |
| P1 | Production logs repeatedly report PUBLIC_COLLECTION for index notices. The existing aggregate readiness receipt can still report healthy. | Add bounded source fetching and separate collection health and read-only index readiness. Source failure still blocks unverifiable changes. Production logs confirmed HTTP 403. Verify the follow-up receipt after the next scheduled run. |
| P1 | S&P press archive returns HTTP 403 in production. | Use independently published S&P DJI releases on PR Newswire when access is denied. Require canonical issuer, complete ordered archive pages, matching tables and independent membership observations. Public archive completeness remains a dependency. |
| P1 | Opening index reconciliation no longer bound ownership, sealed selections and issued orders as the earlier boundary did. | Bind the source, exact action set, portfolio and sleeve ownership and recorded/issued order identities. Removed holdings use existing liquidation and removed targets cannot be bought. Synthetic regression covers changes and incomplete evidence. |
| P2 | Index notice collection serialized independent requests and rejected canonical redirects. | Bound concurrency and accept only same-origin HTTPS redirects. Complete evidence is required before publishing authority. |
| P2 | Notification delivery and private broker parity cannot be established from a healthy aggregate receipt. | Separate operational monitoring and account readiness. Hourly read-only alert watch configured. Delivery of a real alert remains unverified until an actual change is observed. |

## Evidence and limits

The deployed aggregate readiness receipt was healthy at 19:15 UTC with 16 of
16 quote and event observations and a complete weekly source certificate.
This is aggregate evidence only. It cannot certify a private account or
recommend a purchase. Runtime logs showed repeated collection failures at
15-minute intervals. The local public collector retrieved four notices.
Public source access and format can change.

The NYSE calendar lists an early equity close at 1 pm Eastern December 24,
Christmas closure December 25 and New Year's closure January 1. December 28
is a regular session. Review cadence must follow the existing five-session
phase and actual sealed source, rather than assume a Monday review.

## Release and recovery

Use the exact-head build and all three hosted browser jobs. Verify the preview,
then compare the merged tree and the production deployment identity. If a gate
fails, retain the existing production release and investigate. Roll back only
application code to the prior READY deployment after verifying compatibility
with persisted records. Never roll back or overwrite financial records.
No live account writes, synthetic live trades or brokerage execution are
authorized. Regular-session prices, owner-confirmed cash and current account
evidence remain necessary for any actual purchase.

The 7a42fbfd follow-up was READY in production, but the 21:15 UTC scheduled
collection still returned HTTP 403. A bounded source category is added to the
next release to identify which publisher endpoint denied access. The failure
remains unresolved until an authoritative receipt is observed. Do not declare unrestricted
readiness on the basis of synthetic tests or a green market-data receipt.
