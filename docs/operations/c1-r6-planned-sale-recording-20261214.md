# R6 completed trade recording

On a weekly review day the first planned sale could enter the full opening
workflow again. With several intervening sessions that included preparing
historical forms that nobody had opened. The previous receipt path required
an existing same-day recorded activity.

## Recording boundary

- A negotiated, checked weekly opening retains one private copy of the
  server-issued plan for recording. It goes through the existing conditional
  offer save. It does not append a daily record, acknowledge a carry, change
  cash or increment the financial revision. A repeated identical offer does
  not write again. No browser-supplied plan is used.
- The first planned sale checks the original completed account digest, date,
  admitted weekly evidence, order identity, attribution and remaining size.
  The original plan moves to actual activity on the successful financial
  write. Later sales use that activity. A missing or changed basis cannot use
  the saved offer. The normal checked path remains available.
- The separate completed-close form can record confirmed owner exits and
  exact recording-only exit groups from the reconstructed server books.
  Issued purchases and owner additions keep their respective authorization,
  time and allocation checks. No provider order is placed.
- Synchronous callers pass the completed books directly into form preparation
  and the validated purchase analysis into the response. No financial replay
  crosses requests. Current source/ownership validation, new weekly construction
  and intermediate scheduled captures remain mandatory. A missing price in
  the conservative coverage check still takes the ordinary verification path.
- Negotiated weekly reviews can request the detailed history form by date.
  Deferred weekly activity still counts as pending. A form read validates
  account revision, session and accepted source before building its plan.
- A saved ticket must match the submitted details. An interrupted submission
  permits a read of the same account only. A matching new-ID duplicate is
  rejected. The portfolio sync follows the receipt. Reload requests a fresh
  R6 review when the user has finished recording.

## Verification

Use the invented 500-member account in
`tools/c1-first-planned-sale-regression.cjs` with four intervening sessions.
The first and subsequent sales must persist with the original split during
a provider outage. Check independent readback, share counts, cash once,
stale and repeated tickets, and the weekly activity warning. Also exercise
`C1_NORMAL_BROWSER_SAVED_WEEKLY_SALE=1` and `C1_NORMAL_BROWSER_R6=1` with
`tools/c1-normal-refresh-browser.cjs`. Keep the historical source pins through
the exact test-only inverse. Run the normal build and existing release checks.
