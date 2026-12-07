import { useState } from "react";
import { calibrateNflMetric, NFL_LATENT_METRICS, type NflCalibrationDataset, type NflCalibrationReport } from "../../../../../max-core/simulation/nfl-calibration";
import "./nfl-calibration.css";

function syntheticDataset(): NflCalibrationDataset {
  const observations = [2022, 2023, 2024].flatMap((season) => Array.from({ length: 20 }, (_, index) => {
    const outcome = (((index * 11 + season) % 7) < 3 ? 1 : 0) as 0 | 1, day = String(index + 1).padStart(2, "0");
    return { gameId: `demo-${season}-${index}`, season,
      recordedAtUtc: `${season}-09-${day}T00:00:00.000Z`, gameStartUtc: `${season}-09-${day}T12:00:00.000Z`,
      outcomeObservedAtUtc: `${season}-09-${day}T16:00:00.000Z`, value: ((index * 7 + 3) % 11) / 10, outcome };
  }));
  return { metricId: "flow", metricVersion: "synthetic-v1", measurementDefinition: "Invented demonstration feature",
    outcomeDefinition: "Invented binary outcome", sourceDescription: "Artificial example; not NFL data", observations };
}
const format = (value: number | null): string => value === null ? "Unavailable" : value.toFixed(3);

export function NflCalibrationLab() {
  const [data, setData] = useState("");
  const [report, setReport] = useState<NflCalibrationReport>();
  const [error, setError] = useState("");
  function evaluate() {
    try {
      if (data.length > 3_000_000) throw new Error("Dataset is too large for this local example.");
      const parsed: unknown = JSON.parse(data);
      setReport(calibrateNflMetric(parsed as NflCalibrationDataset));
      setError("");
    } catch (cause) {
      setReport(undefined);
      setError(cause instanceof SyntaxError ? "Enter a valid JSON dataset." : cause instanceof Error ? cause.message : "Unable to evaluate this dataset.");
    }
  }
  return <section className="panel nfl-calibration" aria-labelledby="nfl-calibration-title">
    <div className="eyebrow">MAX-SIM · NFL EVALUATION</div>
    <h2 id="nfl-calibration-title">Test an NFL metric</h2>
    <p>Compare one pre-game metric with a binary outcome using earlier seasons for training and later seasons for testing. Enter observations or load an artificial example.</p>
    <p>Registered hypotheses: {NFL_LATENT_METRICS.map((metric) => metric.name).join(", ")}. Their predictive weights remain zero.</p>
    <details><summary>Dataset format and limits</summary>
      <p>Provide a JSON object with metricId, metricVersion, measurementDefinition, outcomeDefinition, sourceDescription and observations. Each game requires a unique gameId, season, recordedAtUtc, gameStartUtc, outcomeObservedAtUtc, value (0–1) and outcome (0 or 1). Dates use UTC ISO format with milliseconds. Metric timestamps must precede kickoff; outcome timestamps must follow it. Earlier-season outcomes must be available before the next test season starts. At least 20 training games and 10 test games are needed per season, with two test seasons for an exploratory report.</p>
      <p>The dates, measurement method and source are supplied by you and are not independently verified. Scores do not establish a causal link or deploy a prediction model.</p>
    </details>
    <button type="button" onClick={() => { setData(JSON.stringify(syntheticDataset(), null, 2)); setReport(undefined); setError(""); }}>Load artificial example</button>
    <label className="nfl-calibration__dataset">Dataset JSON
      <textarea rows={8} value={data} onChange={(event) => { setData(event.target.value); setReport(undefined); setError(""); }} placeholder="Paste a dataset or load the artificial example" />
    </label>
    <button type="button" className="primary" onClick={evaluate}>Evaluate metric</button>
    {error && <p role="alert">{error}</p>}
    {report && <div className="nfl-calibration__report" aria-live="polite">
      <h3>Exploratory report</h3>
      <p>{report.metricId} · {report.metricVersion} · {report.testedCount} held-out games · {report.status === "insufficient_data" ? "Insufficient data for two test seasons" : "Two or more test seasons; further validation required"}</p>
      <p>Measurement: {report.measurementDefinition} · Outcome: {report.outcomeDefinition} · Source: {report.sourceDescription}</p>
      <p>Held-out correlation: {format(report.correlation)} · Model Brier score: {format(report.metricBrier)} · Baseline Brier score: {format(report.baselineBrier)} · Brier skill: {format(report.brierSkill)}</p>
      <p>Brier score is lower when the probability estimates are better; positive skill indicates improvement over the prior-season outcome-rate baseline. Correlation does not establish causation.</p>
      <h4>Season tests</h4>
      <ul>{report.folds.map((fold) => <li key={fold.season}>{fold.season}: {fold.trainingCount} earlier training games, {fold.testCount} test games · skill {format(fold.brierSkill)}{fold.reason ? ` · ${fold.reason}` : ""}</li>)}</ul>
      <h4>Held-out calibration bins</h4>
      <ul>{report.calibrationBins.map((bin) => <li key={bin.lower}>{Math.round(bin.lower * 100)}–{Math.round(bin.upper * 100)}%: {bin.count} games · mean predicted {format(bin.meanPrediction)} · observed rate {format(bin.observedRate)}</li>)}</ul>
      <p>Predictive weight: {report.predictiveWeight}. Results are exploratory and require independent data, adequate sample sizes and further validation.</p>
    </div>}
    <p className="nfl-calibration__note">This runs in your browser. Datasets and reports are not saved or sent to BEEMAX, a data provider or the prediction ledger.</p>
  </section>;
}
