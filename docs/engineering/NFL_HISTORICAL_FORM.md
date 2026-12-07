<!-- coderabbit-ai-generated:v1 -->

# Historical NFL team-form experiment

`max-core/research/nfl_calibration/historical_form.py` evaluates a measurable feature: the home team's fraction of wins across its previous three available regular-season games (ties count one half). It uses nflverse's publicly available `games.csv`; it does not claim to measure flow, confidence, pressure or any other psychological state.

For each game, an Elo baseline uses only earlier scores assumed to be available at least 36 hours after their kickoff. The feature and baseline are reconstructed as of one minute before kickoff from the current archived data. The timestamp and availability rules are assumptions, not verified historical snapshots; changes to source scores, schedules or team identifiers can affect results. NFL franchise relocations are not modeled. Target ties are excluded from binary evaluation. Earlier-season records train an L2-regularized logistic adjustment; each later season is tested out of sample. The report compares against the Elo baseline, the historical home-win rate and 50%, including Brier score, log loss, per-season results and calibration bins. The feature's predictive weight remains zero.

Run a reproducible local analysis with an already downloaded schedule:

```sh
python3 max-core/research/nfl_calibration/historical_form.py --csv /path/to/games.csv --output /path/to/report.json
```

Use `--download` in place of `--csv` to fetch the public source. The JSON report records the source URL, SHA-256, generation time and assumptions. Out-of-sample improvement is an exploratory comparison, not proof of causation or profitable betting. Verify historical availability and data provenance independently before making operational claims.
