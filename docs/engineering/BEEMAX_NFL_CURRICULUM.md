<!-- coderabbit-ai-generated:v1 -->

# BEEMAX NFL curriculum

## First slice: rules reference

BEEMAX can receive a small curated reference for NFL scoring, scrimmage downs, and regulation length when a matching NFL question is asked. The reference is based on the [2026 NFL rulebook](https://operations.nfl.com/rules-officiating/2026-nfl-rulebook/), reviewed on 2026-12-06. The edition and review date are shown with the source in chat and retained in conversation history. The model must identify when the material does not cover the question or another season. This is prompt context, not training, live research, or proof of accuracy. Review the rules reference and publish a new edition when applicable; do not silently overwrite historical editions.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4e2482ac9f62fe8b85a59c73fe430f6d87efdea0fdbcb19a1a948ba80b7dc769 -->

## Game situation exercise

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8f5f4bd1f7f3e9c450d88a9f8db4156e47abe19e2f58078a37f9c6e72b46c071 -->

The NFL game situation lab in BEEMAX and MAX-SPORTS provides six illustrative starting situations and models a drive as a sequence of hypothetical legal running plays. The user supplies each play's yards and elapsed time. The lab carries forward the score, quarter, clock, down, distance and spot; it stops at a touchdown, turnover on downs or the end of the quarter. A drive is limited to 30 plays and is not persisted by the lab. The BEEMAX version can send the labeled hypothetical sequence and optional user notes on pressure, trust, momentum, identity, communication, flow and decision options to chat for explanation. These notes are unverified assumptions, not measured or inferred mental states. The lab does not model probabilities, penalties, fumbles, kicks, timeouts, injuries, safeties, post-touchdown tries or actual game results. The assumed elapsed time is supplied by the user; no clock behavior is inferred. It does not continue into another quarter. These local examples are not model weight training or evidence that the model has played or watched football.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:eff68bb1f08cc7bcf6a660d48b50a707d73278b2054cd7e350aa9bdab0fad58a -->

## Exploratory metric evaluation

The MAX-SPORTS metric lab records no measurements by itself. A user supplies a metric definition and version, source description, binary outcome definition, and one 0–1 measurement per unique game with pre-kickoff and outcome timestamps. The evaluation fits a univariate linear probability model on earlier seasons and compares held-out outcomes against the earlier outcome-rate baseline. It reports Brier scores, Brier skill, correlation and reliability bins for held-out games, plus results by season. At least 20 training games and 10 test games are needed per test season; fewer than two evaluated seasons is insufficient data. These thresholds are a minimal demonstration gate, not statistical proof. Timestamps, outcomes and provenance are supplied by the user and are not independently verified. Selection bias, repeated experimentation, leakage within supplied data, confounding and measurement quality need separate review. Predictive weights remain zero, and nothing is automatically published to BEEMAX or the ledger. The built-in example is entirely artificial.

## Curriculum sequence

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

1. **Foundations:** Expand sourced coverage of scoring, downs, clock, possession, penalties, challenges and overtime; build held-out question-and-answer evaluations against the relevant rulebook edition.
2. **League and positions:** Add reviewed sources for league structure, scheduling, playoffs, the draft, position responsibilities and metrics, with season applicability.
3. **Schemes and game flow:** Add sourced explanations and clearly labeled illustrative state transitions; evaluate explanations against independently reviewed examples.
4. **History and replay:** Identify permitted, versioned datasets from 1976 onward, record coverage and gaps, and build reproducible ingestion before claiming any full historical simulation or game viewing.
5. **Prediction and learning:** Preserve predictions before events and evaluate on held-out seasons using the existing ledger rules. Separate measured performance from hypotheses. Retain data provenance and distinguish retrieval or memory updates from model weight training.

## Readiness

The first slice does not establish NFL mastery, real video understanding, live injury or odds feeds, predictive accuracy, historical backfill, or a trained BEEMAX model. Existing authentication, budget and research settings continue to apply. Do not enable a provider or claim a forecast is validated without the required access, data and evaluation.
