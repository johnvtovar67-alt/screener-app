# R6 operational acceptance — December 21, 2026

Production baseline: 7556e8c0d49e9a98d820ade36ead5e9278a87478, READY.
No production settings, financial records, or strategy rules changed during this audit.
The matrix distinguishes synthetic verification from production acceptance.
A passing synthetic test does not establish live brokerage or browser parity.

| Domain | Requirement | Status | Evidence / remaining work |
| --- | --- | --- | --- |
| Release | Production identity | Completed | Vercel alias resolves to READY 7556e8c. CI success supplied by owner; workflow listing did not return a run for this SHA. |
| Strategy | GT10/Q5 lifecycle, rank and selection | Completed (synthetic) | c1-r6-trend, q5-lifecycle, rank-sort, selection-formation regressions. |
| Index | Authoritative collection | Failed | 16:15 CT attempt HTTP 403 at WIRE_ARCHIVE; no successful receipt. Aggregate production logs show one matching scheduled-job record. Recovery not verified. |
| Index | Reconciliation and fail-closed health | Completed (synthetic) | index-rebalance and index-readiness regressions. |
| Protection | Stop verification and protective opening | Completed (synthetic) | protective-opening, stop-quote, stop-refresh-feedback regressions. Live monitoring unverified. |
| Purchases | Entry and funding safeguards | Completed (synthetic) | purchase-block-evidence, execution-cash-cap, account-policy-oracle. Live authorization unverified. |
| Cash | Broker failure and accounting | Completed (synthetic) | broker-cash-failure and cash-accounting regressions. Private parity untested. |
| History | Financial replay and boundaries | Completed (synthetic) | financial-history-replay-oracle and client-financial-boundary. |
| Refresh | Concurrency and generation ownership | Completed (synthetic) | r6-account-concurrency, r6-refresh-workload, refresh-generation. |
| Presentation | Watch explanations | Completed (synthetic) | watch-entry-blocker-oracle. |
| Screen | Full producer equivalence | Completed (synthetic) | screen-production passed on retry with a 150-second limit; initial 60-second limit was too short. |
| Calendar | Preopen schedule | Completed (synthetic) | preopen-schedule; NYSE calendar checked separately. |
| Security | Log and financial boundaries | Completed (synthetic) | firewall-log and client-financial-boundary. |
| Simulator | Accounting | Completed (synthetic) | simulator-accounting. |
| Browser | Live owner journey and deployment-specific acceptance | Untested | No authenticated owner journey performed. |
| Operations | Fresh aggregate readiness | Completed (waiting) | At 16:15 CT, fresh WAITING_REGULAR_SESSION, 16/16 quotes and events, zero regular quotes. After-hours is expected; executable false. |
| Operations | Protective monitoring in production | Untested | Aggregate evidence insufficient. |

## Additional acceptance evidence

The 39 focused synthetic regressions passed after the screen retry. Each test
file was matched to the production commit. This does not establish that every
transitive dependency matches production. Release-freeze and canonical integrity
checks passed locally. Additional coverage includes source certificates and
ranking, opening revisions, ticket identity, cooldowns, native transport,
funding caps, liquidity, financial application, stop attribution, simulator
phases, reload presentation and source capsule readiness.

The 16:15 CT index attempt identifies the PR Newswire issuer archive as the
denied source. The primary S&P press route had previously been denied. The
existing independent distribution fallback therefore does not restore access
from production. No authoritative collection has succeeded. The S&P DJI
Data Services API documents corporate actions/index events and notifications,
but requires a subscribed account and OAuth credentials. Confirm entitlement,
obtain the documented event schema and completeness guarantees, and validate
the authorized feed in isolation before proposing a release. No credentials
were supplied or created. Do not substitute search results for complete
authoritative coverage or bypass a publisher's denial.

Source: https://www.spglobal.com/spdji/en/landing/topic/api-data-solutions/

The current readiness receipt is after-hours and non-executable. Protective
monitoring, private account parity and the live owner browser journey remain
unverified. A blocked index collection affects confirmation of membership
changes and can block associated opening decisions and purchases. It does not
prove whether protective monitoring is running. The next acceptance gate is a
successful scheduled authoritative receipt plus independent aggregate evidence
for protection and the remaining live requirements. No deployment or financial
record changes were made.

## Continuation and independent review

The independent review identified two further P1 paths. A newer failed notice
collection could be ignored while a previously successful head was still fresh.
A daily snapshot could absorb a membership change before opening reconciliation,
hiding a removal relative to the sealed weekly source. The local correction
rejects known later failures, including when no head exists, and reconciles both
daily and sealed weekly membership. It preserves historical records and the
existing financial and strategy rules. The focused continuity regression covers
failure, recovery, delayed provider membership, and the opening boundary.

Further independent review identified overlapping addition and sector changes,
partial health-storage failures, removals followed by re-additions, and the risk
of inferring historical ownership from current holdings. The correction keeps
addition and reclassification categories disjoint, blocks unreadable health or
head storage and requires a matching successful health receipt for a saved head, and requires review for intervening removals and re-additions.
It does not infer a sale from a removal predating both available snapshots.
Reconstruction of outstanding historical removals needs verified ownership
at the effective date and remains unverified. The existing bootstrap for a
reviewed effective-session notice when the head is absent remains in place.
Synthetic tests cover the actual opening boundary and storage failures.
A lost later failure telemetry write remains undetectable until the prior head expires.
An unsupported ticker change still fails closed.

The patch is subject to an isolated reverse-application rehearsal. Original
tracked blobs and added files are checked in the accompanying evidence. No
financial records were involved. Production rollback requires a separate
deployment compatibility check and code-only rollback to the prior READY release.

### Remaining defect register

| Priority | Issue | Disposition |
| --- | --- | --- |
| P1 | Authoritative notice collection denied | Production WIRE_ARCHIVE HTTP 403, no successful receipt. Obtain entitled source access and verify complete coverage. |
| P1 | Known collection failure and daily/weekly membership continuity | Local correction and synthetic opening regression. Hosted and preview verification recorded in the evidence package for the final head. |
| P1 | Ticker-only identity change | No verified ticker-identity transition contract. Fail closed on unsupported changes. A supported identity mapping and independent evidence are needed before automatic handling. |
| P1 | Protective monitoring availability | Aggregate receipts do not establish live protective coverage. Existing sale recording fallback does not prove live monitoring. |
| P2 | Runtime latency | Recent production samples on 7556e8c show refresh-analysis 28.3–28.5 s and prepare-execution 28.4–31.3 s. Opening-history used 17.2–18.4 s in those preparation samples. Small sample, no full latency distribution. |
| P2 | Dependency advisories | npm audit reports 4 high, 2 moderate, 0 critical. High entries share the Blob/OIDC/CLI-config/Zod chain. Review runtime reachability and test a compatible patched dependency before release. Next 15.5.31 and semver 7.8.6 are patch candidates reported by npm. |
| P2 | Alert delivery | Existing hourly watch has a completed unread failure result. Delivery status is unknown and synthetic end-to-end notification delivery remains unverified. |

### Schedule and opening checklist

The NYSE calendar confirms December 24 closes at 1 p.m. Eastern, December 25
and January 1 are closed, and December 28 is a regular session. The unchanged
five-session phase computes the next scheduled F close on December 28
(index 1000), followed by the December 29 opening. The next F is January 5,
with January 6 the following opening. December 28 opening checks still require
current regular-session evidence and any previously issued or protective activity.

1. Verify the exact deployed commit and fresh scheduled receipts.
2. Confirm authoritative notice coverage, membership and sector agreement.
3. Verify the sealed F, native evidence, current D and GT10/Q5 safeguards.
4. Check current quotes, events, protective coverage and confirmed broker cash.
5. Check actionable orders and synthetic recording reconciliation separately.
6. Stop purchase authorization on missing evidence. Retain supported protective
   and actual-fill recording paths. No live financial write is authorized.

Source: https://www.nyse.com/trade/hours-calendars

### Acceptance limits

No unrestricted production readiness is claimed. The source-access blocker,
private account parity, live protective coverage, live owner journey and
synthetic alert delivery remain open. Browser rehearsals and hosted gates are
separate from these live requirements. No strategy or financial changes are
authorized by this correction.
