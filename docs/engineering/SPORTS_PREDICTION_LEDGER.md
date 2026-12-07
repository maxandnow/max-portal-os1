<!-- coderabbit-ai-generated:v1 -->

# MAX-SPORTS prediction ledger prototype

## Scope

`icvs/sports/prediction-ledger.ts` is a TypeScript, in-memory prototype. It has no API, durable storage, identity enforcement, live event feed, prediction engine or verified settlement source. Data disappears when its process ends. It must not be used as evidence that a live prediction was locked or a game result verified.

## Prediction and settlement

`append` records a prediction with an observed process timestamp and a caller-supplied scheduled kickoff. It rejects an entry at or after that kickoff and duplicate prediction IDs. The caller must provide the pick, line, confidence, engine, version and target profit units; the prototype does not generate or calibrate any of them. The clock and kickoff are unverified; a live implementation needs a trusted server time and an approved, independently checked event schedule, including handling schedule changes.

`appendSettlement` records a separate W/L/P entry only once, with a caller-supplied game-end timestamp and closing line. It rejects end times at or before the supplied kickoff or in the future. The caller's declared result, game-end time and closing line are not independently verified. Corrections, cancelled or postponed events, automatic scoring, benchmark records and CLV are not implemented. Before real use, define their rules, trusted sources and an append-only correction process with Governor authority and audit.

Returned records are detached copies. These guarantees apply only inside one live process; there is no durable, distributed or tamper-proof lock, and no access boundary in this library.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:cd95f67de654a72eb7d88d869d948fa036f9dfaacb59e0c7f54dea71048310a9 -->

## Prediction hash chain and JSONL

`icvs/sports/ledger-chain.ts` hashes a fixed-order, versioned representation of each prediction and its preceding hash with SHA-256. The sequence and prediction fields are checked during verification. Settlement is separate and is not part of the prediction hash. `scripts/sports-ledger-jsonl.mjs` can append prediction entries to a local JSONL file on Node 24. It verifies the existing chain, refuses duplicate IDs, partial lines and records written at or after the caller-supplied kickoff, and uses an exclusive lock file for cooperating writers. An abandoned lock or incomplete line requires operator investigation.

An internally consistent chain alone cannot detect truncation or a complete rewrite. Retain the returned head hash in a separately trusted location and supply it when verifying or appending to detect a changed head. A local machine clock, caller-supplied kickoff and caller-supplied record do not prove when a prediction was actually created or that a game time is correct. The JSONL helper has no identity checks, source verification, distributed writer coordination or trusted external timestamp. Do not use it to claim an independently auditable pre-game record. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b32ab3b44a18f86909dd956ba2a9de0ee1030185bb62eac2ff5d446f73716127 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a22b5318b6829a96766774d2b51083730b3cee201a4e06cbdca348b2b708278d -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:51dfd4a294c27a14cd66b6aaf2156a5337b497c7956d7c478387ce843562465b -->

The original in-memory prototype retains its existing settlement contract. The separate owner-scoped D1 ATS ledger described below adds manual settlement, correction events and reported closing-line movement; benchmarks and verified closing-line data remain unavailable. No live closing-line feed is connected.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0515f32ef4d789d5616313fa04a3a4a939ca007d651c9fa8c2f3f8f24409cd21 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:2e951282d244d2f76e132c21c4be4b8ad79e9c29732cddc409faa1fe4822d0f7 -->

## Owner-scoped experimental ATS ledger

The separate `nfl-elo-margin-baseline@0.1.0` uses earlier-day Elo ratings and a regression on prior game margins. The fixed algorithm is not Sports Modal. A retrospective 2024–2025 ATS record is shown with its picks; nflverse historical line timestamps have not been independently verified and the results do not prove an edge. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4de0bfba369b95f915d21972f7898feffb2f26a2c57bb4a0b0d619a8e7827cf3 -->

The original prediction contract requires confidence. The Governor must supply a personal 0–1 confidence assessment for each record; the ledger labels it as user-supplied, and it is not a calibrated model probability. No benchmark pick is invented.

<!-- /coderabbit-ai-generated:v1 -->

A Governor can explicitly record a displayed pick after the Worker re-fetches the fixed nflverse source and matches the game, line, model and source update time. The database checks its own current time against the source-reported kickoff and source file freshness during insertion. Kickoff and individual quote timestamps are not independently verified, and a source-file timestamp is not a sportsbook quote timestamp. The server-generated record time is prepared immediately before insertion; the database cutoff check is performed during insertion. An idempotency key supports retry, and each owner can record one pick per game and model.

Predictions form an owner-scoped, versioned SHA-256 chain covering prediction fields and the source text hash. Database triggers reject updates, deletes and conflicting sequence heads. Chain verification without an independently saved head cannot detect truncation or a complete rewrite, and an administrator with database control could alter data or triggers. Settlement and correction events are append-only database records but are not part of this prediction hash chain. The schema rollback refuses to discard ledger data.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:28b00b5f333b76d17db1c5d3f14a8a910f67b14fbacbf0880d28d4f672c53a2a -->

A Governor may report final home and away scores, a game-end time, the selected team’s signed closing line and public source URLs for both score and line. W/L/P is calculated from the recorded signed spread. CLV is prediction line minus reported closing line for the same team and market. Both reports are manual and the sources are not fetched or independently verified. Corrections append a new event with the prior event ID and a reason. Cancellations, voids, verified closing lines, independently verified settlement and benchmark picks remain unsupported.

<!-- /coderabbit-ai-generated:v1 -->

The loaded-record summary uses the previously supplied illustrative fixed −110 convention: units are target win profit, wins return +units, losses return −1.1 times units, pushes return zero, and the ROI denominator includes the 1.1-unit risk on all settled records including pushes. Pending records are excluded. Actual prices are not captured, so these calculations are not real betting performance. The summary covers only records loaded in the current page.

## ATS closing-line movement

<!-- /coderabbit-ai-generated:v1 -->

For the same selected team, the local helper calculates signed prediction spread minus signed closing spread. For example, −3 minus −4.5 is +1.5 points; +3.5 minus +2.5 is +1 point. A positive result means the recorded spread was more favourable in points than the closing spread, assuming both lines describe the same team and market. The calculation does not incorporate odds or fees, prove a bet won, establish profitability, or verify the closing line. The caller is responsible for matching the event, team, market and source; the helper receives only two numbers. The sign convention is specific to ATS and must not be applied to totals or moneylines.

## Unit rules supplied by the owner

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

The fixed illustrative rule interprets `units` as target win profit: W yields `+units`, L yields `-1.1 × units`, and P yields zero. It assumes the stated fixed price rather than checking actual odds. ROI is `profit / risked`; as requested, the helper returns zero when `risked` is zero. A report must distinguish no risked units from a measured 0% ROI. Floating-point outputs are not rounded automatically.

Before actual performance reporting, establish odds provenance, risked-stake denominator, precision, pushes, cancellations, corrections and benchmark/CLV methodology. Do not present these calculations as actual betting performance without verified inputs and outcomes.
