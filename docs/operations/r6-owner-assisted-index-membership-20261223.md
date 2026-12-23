# R6 owner-assisted index membership fallback

## Scope

FMP remains the primary automated provider for current and historical S&P 500 membership. The owner-assisted interface is a same-session contingency for a recorded FMP membership verification failure. It supplies evidence for index membership only. Quote freshness, price basis, earnings and event restrictions, account funding, ownership, GT10, Q5, cooldowns, protective monitoring, fill recording, selection seals, and every execution gate remain in force.

## Owner workflow

1. Open the dedicated `/index-membership-review` page after the application reports an FMP membership failure. The route is available directly from the R6 app.
2. Confirm the displayed last verified FMP membership date, failure code and provider request type.
3. Supply either a complete current S&P constituent snapshot or official effective-dated membership changes. A full snapshot has 490–520 unique securities, current market-session date, symbol, issuer name, and sector. CIKs for unchanged baseline securities can be inherited from the verified FMP receipt. A newly added security requires an SEC identity record matching its ten-digit CIK.
4. Include evidence links, publication dates, effective dates, and a short owner note. Review each linked source directly before submitting the proposal. Attest that the snapshot is complete, or that every official membership change from the last FMP verification through the target session is included.
5. Inspect the computed additions, removals, sector changes, identity checks, and replay result. Approve or reject the immutable proposal.

The service validates allowed HTTPS source domains, current-session freshness, complete roster count, symbol uniqueness, sector values, CIK identity, effective-date order, the owner's full-interval completeness attestation, replay consistency, and conflicts against the last FMP receipt. A snapshot-only submission is sufficient for a post-effective roster. Known seeded official S&P changes are replayed at their published effective dates. Unrecognized membership differences in a current snapshot are attributed to the snapshot's as-of date.

## Freshness and activation

- A failure receipt must be recorded in the current market session with an eligible provider or coverage code. Missing or old failure receipts do not enable manual review.
- The proposal baseline must be no more than ten market sessions old.
- Approval rechecks that the FMP baseline receipt has not changed and that the FMP failure remains the latest recorded collection result.
- Approval is session-scoped. A later session needs a new FMP check or a new manual confirmation.
- A later successful FMP collection resumes automatic verification. A manual approval cannot mask a successful conflicting FMP response.
- Storage failure, an incomplete snapshot, a conflicting transition, invalid identity, or invalid evidence leaves membership unconfirmed.

## Record and safeguard behavior

Proposals and decisions are immutable content-addressed records. A compare-and-swap head stores the pending proposal, active approval, and previous decision link. The approval binds to the exact prior FMP receipt and target session. Account or trade records are not read for proposal construction, and the review API has no financial mutation operation.

Manual membership affects only the set of symbols and sectors presented to existing source and opening validation. It does not create, edit, or reseal a weekly selection. Existing sealed selections, GT10/Q5 rules, cooldowns, portfolio construction, actual holdings, cash, transactions, protective levels, and notification settings are unchanged. Index collection failure handling is separate from protective monitoring and actual-fill recording.

## Provenance limitation

The interface checks source domains and validates supplied contents, but it does not scrape the owner's cited S&P, SEC, or fund pages or independently prove that a pasted file came from the cited URL. The owner must open and inspect each cited source before approving. The entered rows, evidence links, dates, notes, approval time, and content hashes are retained for later review.

Manual membership does not replace FMP prices, quotes, benchmarks, corporate-action-adjusted history, earnings evidence, or account-specific records. If those inputs are unavailable or fail their current safeguards, the relevant workflow remains blocked.

## Targeted validation

Synthetic coverage includes a same-session outage gate; full-snapshot and transition-only workflows; multiple additions and removals; sector reclassification; inherited and changed CIKs; official effective-date replay; stale snapshots; conflicting transitions and provider membership; rejected and approved decisions; immutable decision history; storage failure; opening-membership fallback; and mobile browser proposal, approval, and rejection. Hosted CI adds the interactive mobile browser rehearsal. See the PR and hosted run artifacts for final head and deployment results.
