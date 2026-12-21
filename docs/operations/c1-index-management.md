# Index membership reconciliation

The cron collects S&P Global public press releases and stores immutable,
content-addressed notice receipts separately from the model and account.
The opening reader compares the prior sealed universe to two current FMP
membership observations. Announced changes effective in the intervening
session must match membership and sector evidence. Unknown, conflicting or
delayed data blocks review. Removed names generate the existing universe
removal action and cannot receive new purchases. Historical reviews remain
unchanged. New constituents do not enter an already sealed weekly selection.

Public source parsing accepts only recognizable S&P tables and fails closed on
unknown layouts. Source access and completeness depend on the public archive
being reachable and retaining the documented markup. The seed contains
independently verified public announcements for bootstrap. It is not a
replacement for ongoing collection. An outage does not overwrite prior evidence.
A stale or missing notice cannot authorize a newly observed change.
Previously collected notices are retained across archive lookback windows.
A successful collection is required within four days, with a narrowly scoped
bootstrap for the independently verified effective session.

Public requests follow at most three redirects within the HTTPS S&P press
origin. Independent notices are fetched in batches of four. Every candidate
must parse before a complete collection can be published. Network and source
failures leave the prior authoritative head unchanged.

When the S&P press server returns HTTP 403, collection may use the separate
S&P DJI issuer archive on PR Newswire. This does not retry or circumvent the
denied endpoint. The archive must have canonical, complete 25-card pages,
nonduplicate release URLs and descending publication dates through the
lookback boundary. Each relevant release must identify S&P Dow Jones Indices
as issuer and match its canonical URL, structured publication date and GICS
table. Live constituent observations must still independently agree. A
truncated archive, missing table or unexpected layout prevents publication.
Public distribution is not a guaranteed licensed feed. The title filter and
archive completeness depend on the issuer's publication conventions.

The S&P DJI RSS directory lists Index Announcements, but the linked endpoint
returned an HTML error in the audit environment. Its completeness and machine
readability could not be established. The media-center listing did not include
the December 4 constituent announcement in the examined page.

An independent, best-effort operational receipt records the last collection
attempt and a bounded failure code. The read-only `readIndexNoticeHealth`
function verifies the content-addressed head before reporting the last success.
Failure receipts also identify the bounded source category, including S&P press,
wire archive or wire release. It exposes no account information or source bodies. Missing or stale receipts
remain unknown or stale. Monitoring does not grant execution authority.

FMP documents current constituents and historical changes, including dates and
reasons. Its documentation does not promise prospective announcements.
S&P offers subscriber APIs for constituents, index events and notifications.
The public archive is not a licensed delivery guarantee. Confirm source
availability and parsing in production before relying on unattended operation.
No brokerage records or strategy settings are changed.
