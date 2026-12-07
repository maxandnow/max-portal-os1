import { useState } from "react";
import { runInfrastructureScenario, type InfrastructureResult } from "../../../../../max-core/simulation/infrastructure";

export function InfrastructureLab() {
  const [capacity, setCapacity] = useState("100");
  const [demand, setDemand] = useState("90");
  const [reserve, setReserve] = useState("20");
  const [result, setResult] = useState<InfrastructureResult>();
  const [error, setError] = useState("");
  const format = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

  function change(setter: (value: string) => void, value: string) {
    setter(value); setResult(undefined); setError("");
  }
  function run() {
    try {
      if ([capacity, demand, reserve].some((value) => value.trim() === "")) throw new RangeError("Enter all three inputs.");
      setResult(runInfrastructureScenario({ capacity: Number(capacity), demand: Number(demand), reservePercent: Number(reserve) }));
      setError("");
    } catch (cause) {
      setResult(undefined); setError(cause instanceof Error ? cause.message : "Unable to run the scenario.");
    }
  }
  return <section className="panel scenario-lab" aria-labelledby="infrastructure-lab-title">
    <div className="scenario-lab__heading"><div><div className="eyebrow">MAX-VIRTUAL · INFRASTRUCTURE</div>
      <h2 id="infrastructure-lab-title">Capacity and demand</h2>
      <p>Explore how an assumed reserve changes the capacity available to meet demand.</p></div><span className="scenario-lab__badge">EXAMPLE MODEL</span></div>
    <form onSubmit={(event) => { event.preventDefault(); run(); }}>
      <div className="scenario-lab__inputs">
        <label>Capacity<input type="number" min="0" max="1000000000" step="1" required value={capacity} onChange={(e) => change(setCapacity, e.target.value)} /></label>
        <label>Demand<input type="number" min="0" max="1000000000" step="1" required value={demand} onChange={(e) => change(setDemand, e.target.value)} /></label>
        <label>Reserve (%)<input type="number" min="0" max="100" step="1" required value={reserve} onChange={(e) => change(setReserve, e.target.value)} /></label>
      </div><button type="submit" className="primary">Run infrastructure scenario</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div className="scenario-lab__results" aria-live="polite">
      <h3>Infrastructure scenario results</h3>
      <p>Model {result.model} · {result.replayVerified ? "Replay verified" : "Replay verification failed"}</p>
      <p>Available capacity: <strong>{format(result.outcome.available)}</strong> · Supplied: <strong>{format(result.outcome.supplied)}</strong></p>
      <p>Unmet demand: <strong>{format(result.outcome.unmet)}</strong> · Unused available capacity: <strong>{format(result.outcome.unused)}</strong></p>
    </div>}
    <p className="scenario-lab__note">Use the same units and time period for capacity and demand. This is a single-period hypothetical model: inputs are assumptions, not live research or a forecast. The reserve is a model assumption; it does not enforce governance. Runs stay in this browser and are not saved.</p>
  </section>;
}
