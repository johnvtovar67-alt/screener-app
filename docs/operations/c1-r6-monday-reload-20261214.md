# December 14 R6 reload timeout repair

The normal morning reload reported two server-side account timeouts at the
existing 90-second limit. The broad scan later completed all 81 dated checks,
but two account analyses were still not completed openings. Aggregate workload
telemetry identified approximately 74–78 seconds in account analysis on the
requests that finished analysis. No private account data is in the patch.

The actual-handler 500-peer replay fixture and CPU profile show repeated
six-close momentum evidence evaluation inside the same account request. A
request-local index can now share that pure market evidence when all six
ordered session objects are the exact source from the accepted book. Before
sharing, it verifies and freezes the plain data fields read by the existing
gate. Supplemental, alternative, revised, or unsupported windows keep the
existing separate check. Results returned to replays are detached; the memo
has a fixed entry limit. It contains no account state and does not persist.
The prior market and financial gates still run, including schedule, F/D,
brokerage cash, orders, fills, stops, and accepted input checks. No deadline,
market source, app setting, or workflow gate changes.

The old source-oracle bytes remain unchanged and use only an exact versioned
test inverse. The focused test covers shared-path parity, earlier and revised
windows, unsafe evidence, independent inputs, and result mutation isolation.
Benchmarks are local invented-handler measurements, not a promise about
production device time or separately certified portfolio decisions.
