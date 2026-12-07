import { useState } from "react";
import { BlueRuntime, type BlueScenarioRun } from "../../../../../max-core/runtime/blue";
import { SCENARIO_MODEL_ID, SCENARIO_MODEL_VERSION } from "../../../../../max-core/simulation/scenario-comparison";

const blue = new BlueRuntime(() => performance.now());

export function ScenarioLab() {
  const [chanceA, setChanceA] = useState("55");
  const [chanceB, setChanceB] = useState("45");
  const [trials, setTrials] = useState("1000");
  const [seed, setSeed] = useState("42");
  const [result, setResult] = useState<BlueScenarioRun>();
  const [error, setError] = useState("");

  function run() {
    try {
      setResult(blue.run({ modelId: SCENARIO_MODEL_ID, version: SCENARIO_MODEL_VERSION, target: "local", inputs: { chanceA: Number(chanceA), chanceB: Number(chanceB), trials: Number(trials), seed: Number(seed) } }));
      setError("");
    } catch (cause) {
      setResult(undefined);
      setError(cause instanceof Error ? cause.message : "Unable to run the scenario.");
    }
  }

  return <section className="panel scenario-lab" aria-labelledby="scenario-lab-title">
    <div className="scenario-lab__heading"><div><div className="eyebrow">MAX-SIM · TRY IT</div><h2 id="scenario-lab-title">What-if lab</h2>
      <p>Compare two options using success chances you choose.</p></div><span className="scenario-lab__badge">EXAMPLE MODEL</span></div>
    <form onSubmit={(event) => { event.preventDefault(); run(); }}>
      <div className="scenario-lab__inputs">
        <label>Option A success chance (%)<input type="number" min="0" max="100" step="1" required value={chanceA} onChange={(event) => setChanceA(event.target.value)} /></label>
        <label>Option B success chance (%)<input type="number" min="0" max="100" step="1" required value={chanceB} onChange={(event) => setChanceB(event.target.value)} /></label>
        <label>Number of trials<input type="number" min="1" max="10000" step="1" required value={trials} onChange={(event) => setTrials(event.target.value)} /></label>
        <label>Random seed<input type="number" min="1" max="2147483647" step="1" required value={seed} onChange={(event) => setSeed(event.target.value)} /></label>
      </div>
      <button className="primary" type="submit">Run comparison</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div className="scenario-lab__results" aria-live="polite">
      <h3>Comparison results</h3>
      <p>{result.inputs.trials.toLocaleString()} trials · Seed {result.inputs.seed} · {result.replayVerified ? "Replay verified" : "Replay verification failed"}</p>
      <p>BLUE run · {result.model.id}@{result.model.version} · Local browser · {result.elapsedMs === null ? "Timing unavailable" : `${result.elapsedMs.toFixed(2)} ms including replay`}</p>
      {([ ["A", result.output.successesA, result.inputs.chanceA], ["B", result.output.successesB, result.inputs.chanceB] ] as const).map(([label, successes, chance]) => {
        const percent = successes / result.inputs.trials * 100;
        return <div className="scenario-lab__option" key={label}><div><strong>Option {label}</strong><span>{successes.toLocaleString()} successes · {percent.toFixed(1)}% <small>(assumed {chance}%)</small></span></div>
          <meter min="0" max="100" value={percent} aria-label={`Option ${label} simulated success rate`}>{percent.toFixed(1)}%</meter></div>;
      })}
    </div>}
    <p className="scenario-lab__note">A simple hypothetical model using the same pseudo-random draw for both options in each trial. Inputs are assumptions, not real-world predictions. Runs stay in this browser and are not saved.</p>
  </section>;
}
