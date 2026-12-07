<!-- coderabbit-ai-generated:v1 -->

# NFL calibration prototype

The current MAX-SIM browser lab evaluates a single caller-supplied feature with an earlier-season linear probability model and a prior-rate baseline. Its weights remain zero. It has only been exercised with synthetic data; it does not reconstruct snaps or infer player psychology.

The Python experiment at `max-core/research/nfl_calibration/calibrate.py` fits an L2-regularized logistic intercept and feature coefficient against a caller-provided pregame probability as an offset. Every test season uses only earlier seasons for fitting. Input timestamps must place both feature and baseline before kickoff and the observed outcome after kickoff, with earlier outcomes observed before the next test season. Timestamps and data provenance remain caller assertions. This is a pregame experiment, not a snap-level engine.

Run the artificial example:

```sh
python3 max-core/research/nfl_calibration/calibrate.py --demo
python3 -m unittest discover -s max-core/research/nfl_calibration -p 'test_*.py'
```

For a dataset, use `--input path/to/data.json`. Supply a JSON object with `metricId`, `metricVersion`, `measurementDefinition`, `outcomeDefinition`, `sourceDescription`, and an `observations` array. Each observation requires a unique `gameId`, integer `season`, UTC `recordedAtUtc`, `gameStartUtc`, `outcomeObservedAtUtc`, `value` in [0,1], `baselineProbability` strictly between 0 and 1, and binary `outcome`. The baseline probability must be available at the same pregame timestamp as the feature. `--demo` generates the complete format in code but not real NFL data.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:f359d4e784f902efb93a3f9111cb5c3451557128c6ca95a254ecb71d26a35bee -->

The report shows each held-out season separately. Optionally add a top-level `comparisonBaselineDefinitions` object with keys `market`, `elo`, `epa` and `teamStrength` and a short model/source definition for each. Then every observation must contain a `comparisonBaselines` object with the same four keys, each mapped to `{ "probability": 0.55, "recordedAtUtc": "<ISO UTC timestamp>" }`. Each timestamp must be at or before that row's feature timestamp; the evaluator rejects missing comparators rather than moving to different sets of games. The CLI demo uses synthetic comparator inputs.

Compare `featureLift` to the fitted intercept-only ablation so recalibration alone is not credited to the feature. `calibrationError` weights each bin's absolute gap by its share of predictions. `crossSeason` reports counts and coefficient directions; it is not a validity verdict. ROI and CLV remain null because no decisions, prices and settlements are audited by this experiment. See the [reality layer validation protocol](NFL_REALITY_VALIDATION.md) for the snap contract and hypothesis design.

<!-- /coderabbit-ai-generated:v1 --> Brier score and log loss evaluate probability accuracy (lower is better). The reference is the supplied existing model; the prior-season outcome rate and constant 50% are additional baselines. Brier skill is 1 − model Brier / reference Brier, with null when undefined. Five probability bins report mean predicted and observed rates. Pearson correlation is descriptive, not causal. Check the direction and size of feature coefficients across seasons; an aggregate average alone does not establish stability. Held-out data should be separated by season and sourced independently; compare outcomes and features recorded before the event with no retroactive edits.

Do not automatically classify a metric as valid or enable a weight from this report. Require adequate, predeclared sample sizes, independently sourced observations, multiple held-out seasons, improvement over the existing non-latent model and calibrated probabilities before a separate review. Predictive weight remains zero. Psychological states have not been measured or validated, and no betting edge is established.
