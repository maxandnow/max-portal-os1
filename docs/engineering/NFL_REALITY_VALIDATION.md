<!-- coderabbit-ai-generated:v1 -->

# MAX-SIM NFL reality layer: validation protocol

The curriculum treats pressure, flow, trust and momentum as hypotheses. The labels describe proposed mechanisms. A play-by-play proxy may predict an outcome without measuring a player's mental state or establishing causation.

| ID | Hypothesis | Candidate predecision proxy to predeclare | Outcome to define before testing |
| --- | --- | --- | --- |
| H1 | Flow improves execution | Quality or consistency of the preceding plays, using only completed snaps and adjusting for down, distance and opponents | Next-play success; keep the current snap and its result out of the feature |
| H2 | Trust improves coordination | Prior repetitions for a known quarterback–receiver pairing, with substitutions and missing participant IDs reflected | Future completion or a separately labelled coordination outcome; no claim about personal trust |
| H3 | Pressure degrades decision quality | Observable decision constraints such as time remaining, score margin and timeout availability | A blinded review label or a frozen decision-quality rubric; do not equate a bad outcome with a bad choice |
| H4 | Momentum changes play calling | Prior-drive change in field position or expected points available before the decision | Next-play category; a future multiclass evaluation, outside the current binary prototype |

Predeclare the definition, version, direction, target, cutoff, minimum sample sizes and seasons for each experiment. A proxy with weak or unstable results stays at zero production weight.

## Snap record and timestamps

The target replay key is season → game → drive → play → snap. A source record should hold game and snap identifiers, quarter, clock, down, distance, field position, offense, defense, play type, yards, touchdown, turnover and penalty flags. Preserve original source identity, version, timestamps and corrections.

Keep observable state at the decision cutoff separate from play outcomes and inferred fields such as offense or defense confidence, pressure, flow, momentum and cohesion. Inferred values are nullable. Record the producing feature version, lookback, cutoff and missing-data reason; missing inputs are not zero. Prior snaps can supply features only when their observations were available. Split by season and keep all snaps from a game in one fold. Higher-resolution snap scoring still needs game-clustered uncertainty estimates and representative coverage by era.

## Calibration and scorecard

The binary pregame prototype uses penalized logistic regression with a supplied baseline logit as offset. It trains on earlier seasons whose results were known before the test season's first evaluated forecast, then freezes the fit for that test season. An intercept-only fit with the same offset, training data and penalty isolates improvement from the feature itself. A rule of the form weight + rate × error is an error-driven adjustment; it does not by itself specify a Bayesian model or posterior.

For a multi-baseline run, supply definitions and timestamped probabilities for market, Elo, EPA and simple team strength on every row. These are inputs, not estimators built by the prototype. All forecast probabilities must refer to the same binary target and be available by the row's feature cutoff. Use a documented de-vig method for two-sided closing moneyline probabilities. A closing quote later than the forecast cutoff must be kept for a separate retrospective analysis; a point spread is not a win probability.

The report gives Brier score, log loss, a five-bin weighted absolute calibration error, descriptive correlation, and loss reductions against each baseline. It counts seasons with improvements in both losses and reports coefficient signs for stability. The proposed calibration target is below 0.05 on sufficiently large, predeclared holdouts; a small bin error alone does not establish validity. Report uncertainty and robustness before proposing any weight change.

ROI and closing line value remain unavailable. They require audited pregame decisions, matching market and price snapshots, independent final outcomes, and fixed settlement and staking rules. Probability accuracy cannot establish them. The prototype never writes the prediction ledger.

## Curriculum progression

1. Rules: scoring, penalties, clocks and challenges using dated rule sources.
2. Situations: red zone, downs, two-minute and goal-line scenarios with stated assumptions.
3. Interactions: link permitted, identifiable participants only where the data supports the link.
4. Latent hypotheses: compare preregistered proxies to non-latent baselines; keep alternatives and null results.
5. Replay: start with one sourced season and measure coverage before expanding toward 1976–present. Do not fill missing historical detail with synthetic observations without labelling them.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d757b258abbe09e982c0d270ba53bed850b52799a4afd8b15a18160c77725e45 -->

The capstone asks whether measured proxies improve held-out forecasts and simulation fidelity. No proxy, market edge, historical replay coverage or production model is established by the synthetic example.

## Single-file online experiment

Run `python3 max-core/research/nfl_calibration/maxsim_nfl_prototype.py --seed 42 --samples 1000`. The script uses only the Python standard library. It generates a seeded sequence twice: one regime plants a weak signal in the proposed features, and a null regime holds the outcome probability constant. Both share the same inputs and random draws. This demonstrates behavior when a signal is present or absent by construction.

The online logistic model starts with zero coefficients and learns from only the first 80% of the sequence. The final 20% is held out and never updates the fit. Compare Brier score and log loss to an intercept-only learner and the synthetic 50% and 55% constants. The 55% constant is not a Vegas or sportsbook probability. Calibration error uses five bins; the mean calibration gap is reported separately. Stability is Pearson correlation between forecasts from the first-half fit and the full training fit, on the same held-out rows. Undefined correlation stays null. A stable model may still be inaccurate.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4cf55e58d23f38dfce2e3fff50eecca28c07afae0fdbba229edb78596eb72dd6 -->

Threshold flags are diagnostics for the synthetic run, not evidence about NFL play or a promotion gate. The current script has no snap or game data adapter and does not produce NFL weights, ROI or closing line value. The separate [pregame evaluator](NFL_CALIBRATION_PROTOTYPE.md) accepts timestamped real inputs for held-out season comparisons.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6cca4219e91ca8d8810ca687bc979fc2fb3b16626cf2e0cc4560ff53a19150bd -->

## Single-file Bayesian feature experiment

Run `python3 max-core/research/nfl_calibration/maxsim_nfl.py --seed 42 --samples 1000`. The candidate uses categorical Naive Bayes: the outcome prior odds come from a Beta(1, 1) prior and observed wins/losses; each of the four features has ten fixed buckets. For each class and feature, Laplace smoothing gives the likelihood (bucket count + 1) divided by (class count + 10). Add the feature log likelihood ratios to the prior log odds, then transform to a probability.

This is a posterior predictive calculation under the model's conditional-independence assumption. Correlated inputs such as confidence and flow can give overconfident probabilities. The ten buckets discretize the continuous observations; the model does not assert that a latent state is real. Empty categories have positive probability after smoothing. Win probabilities learned from pressure are not inverted.

The same held-out sequence compares the candidate with the smoothed global rate, joint buckets, a weighted pool of marginal Beta predictors, the earlier fixed-score blend, and artificial 50% and 55% constants. The 55% constant is not a Vegas line. The two constants make identical classifications at the 0.5 decision threshold, so Brier and log loss help distinguish them when accuracy cannot.

The report gives accuracy, log loss, ROC-AUC, Brier score, a ten-bin reliability table and expected calibration error. AUC gives ties half credit and is null for a single outcome class. Include forecast probability 1 in the last reliability bin. The exact Brier decomposition groups identical forecasts: reliability − resolution + uncertainty equals the Brier score, up to rounding. It does not use the reliability table's coarser bins; resolution can be optimistic when many groups are sparse.

Seeded signal and null regimes each use the first 80% of rows for learning and the last 20% only for scoring. A failed baseline or calibration diagnostic stays visible. The experiment does not use real games, infer psychological states, validate the 50-year replay, or change production weights.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->