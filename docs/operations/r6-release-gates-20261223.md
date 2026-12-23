# R6 permanent release requirements

Baseline production revision `4fe7bff91e821b169f06ecc3a41258fa9be25833`.

Every application build runs `npm run verify` through the npm prebuild hook. GitHub CI and Vercel builds use `npm run build`. The static gate checks production modules for undefined names and import/export resolution. Binding mutation tests verify the two previously missed imports are detected. Production-path tests load the actual modules and default handlers, substituting external storage and provider I/O. Isolated financial journeys exercise actual account logic with invented positions and prices.

## Checkpoint

- Corrected missing `verifyC1FormationMembership` and `marketSessionDistance` imports in the dated-book store. Corrected two undefined legacy research guard references found by the static gate.
- Static checks and mutation tests passed. Targeted dated-book, weekly source, membership, GT10, Q5 and account journey tests passed locally.
- Synthetic December 28 close and December 29 opening exercise actual weekly selection, checked opening recommendations, recording and reload. The next scheduled formation and conditional opening are January 5 and 6.
- Synthetic cron tests cover a provider outage and immutable daily book. Existing safeguards and financial records are unchanged.
- Next action at this checkpoint is final hosted CI, browser checks, deployment identity and read-only production verification. Production acceptance requires those receipts. Private brokerage parity remains owner verified.

Hosted candidate initially passed the new production journeys but failed the existing release freeze because the authorized CI workflow changed. The CI workflow hash is now explicitly re-pinned with scoped authorization.
