<!-- coderabbit-ai-generated:v1 -->

# NFL slate baseline

MAX-SPORTS can request today's Eastern-date slate from [nflverse's game and schedule release](https://github.com/nflverse/nflverse-data/releases/tag/schedules), maintained by Lee Sharpe and published by nflverse under its [CC BY 4.0 license](https://github.com/nflverse/nflverse-data/blob/master/LICENSE.md). <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:666dd3b635cf6035c77f4a787016a9cbf914e87b8daaa46e9aa19896a7304e01 -->

The source is fetched on an authenticated staff request and by the automatic ledger scheduler when enabled.

<!-- /coderabbit-ai-generated:v1 --> The source publishes game/schedule data on a frequent schedule; the returned file update time does not establish the timestamp of each market quote. Verify odds with the sportsbook. A source file over 15 minutes old hides estimates and lines. GitHub rate limits or source outages can prevent loading.

The independent `nfl-elo-baseline@0.1.0` rates teams from completed earlier-date games available in the source. Initial rating is 1500, K is 20, home advantage is 50 Elo points, and the logistic scale is 400. Neutral-site games have no home adjustment. Every game's estimate for a day is calculated before that day's outcomes update ratings. Ties update ratings as half a win and are excluded from binary accuracy and Brier scores. Ratings do not account for franchise relocations, injuries, weather, or other game conditions. The report checks the 2024 and 2025 seasons retrospectively against an earlier-results home-win-rate baseline; it requires at least 100 scored games in each. Original pregame source snapshots are unavailable, so these checks do not independently establish historical data timing or a profitable edge. No estimates are shown for games past their scheduled kickoff.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:14179e4bb38e14435f3436fd30edb9cb1b78f37f9e490df454eca3ecd43b7e6b -->

The winner model is not Sports Modal, a spread prediction, or a betting recommendation. A separate experimental ATS model and owner-scoped D1 ledger are described in [the ledger documentation](SPORTS_PREDICTION_LEDGER.md). The displayed home spread converts nflverse's positive-home-favorite convention to the signed spread for the home team. Moneylines and spread are source-reported snapshots, not guaranteed current sportsbook prices. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:730fdf604195b2897bf167755793bfecc1fe26607da2b799136333f4ac9ffd8e -->

The owner-scoped ledger requires an explicit Governor request. The separately documented automatic ledger records experimental model picks when enabled; no bet is placed.

<!-- /coderabbit-ai-generated:v1 --> Trusted kickoff and closing-line sources, independently verified settlement, independent evaluation, and operational review remain required before claiming an auditable live track record.

<!-- /coderabbit-ai-generated:v1 -->
