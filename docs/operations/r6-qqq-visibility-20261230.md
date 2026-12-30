# R6 Opportunities and the temporary QQQ review

The owner reported that Opportunities ended after Watch and requested a visible
QQQ result. A saved closing review can omit the opening result. A partial market
review can also display without an account review. Neither case establishes
whether QQQ qualifies.

## Display behavior

- `components/C1AccountOpportunities.js` places the existing QQQ card before
  the stock list and Watch. Its existing reason and manual recorder stay together.
- `pages/index.js` shows a separate status when the account result is missing
  on R6 Opportunities or only a partial review is available. It distinguishes a
  pending check, incomplete opening check, missing account review and absent
  QQQ result. This notice contains no fill controls and initiates no requests.
- The trading rules, account checks, order handling and Portfolio view are
  unchanged. There is no second-day stock entry or automatic execution.

## Verification

Run `node tools/r6-qqq-visibility-regression.cjs` from the repository root with
the project dependencies installed. The test checks ordering, missing and
partial results, loading, eligibility messages, account mismatches, manual
forms and the boundaries between tabs. The standard regression runner discovers
it automatically.

`tools/c1-r6-temporary-qqq-inverse.cjs` recognizes just the two approved
presentation files by their new hashes. It verifies the prior hashes before
applying the existing fixture. Unknown edits remain visible to historical checks.
`docs/c1-release-freeze.json` pins the two presentation files, this test helper
and the new regression. No historical fixtures, build hooks or release gates
changed.
