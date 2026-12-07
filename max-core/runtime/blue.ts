import { ModuleRegistryImpl } from "../modules/ModuleRegistryImpl.js";
import { runScenario, SCENARIO_MODEL_ID, SCENARIO_MODEL_VERSION, type ScenarioInputs } from "../simulation/scenario-comparison.js";

export interface BlueScenarioRun {
  schemaVersion: "1.0";
  model: { id: string; version: string };
  target: "local";
  inputs: ScenarioInputs;
  output: { successesA: number; successesB: number };
  replayVerified: boolean;
  /** Elapsed time including replay, measured by the host's monotonic clock when supplied. */
  elapsedMs: number | null;
}

/** In-memory local host for one approved model. Registration is not service health. */
export class BlueRuntime {
  private readonly registry = new ModuleRegistryImpl();

  constructor(private readonly monotonicNow?: () => number) {
    this.registry.register({
      id: SCENARIO_MODEL_ID, name: "MAX-SIM what-if comparison", version: SCENARIO_MODEL_VERSION,
      category: "COMPUTATION", status: "INSTALLED", description: "Seeded hypothetical comparison",
      capabilities: [{ id: "simulation", name: "Simulation", description: "Local what-if comparison" }],
      dependencies: [], routes: [], domains: [],
    });
  }

  listModels() { return this.registry.resolveCapability("simulation"); }

  run(request: { modelId: string; version: string; target: string; inputs: ScenarioInputs }): BlueScenarioRun {
    const model = this.registry.get(request.modelId);
    if (!model || request.modelId !== SCENARIO_MODEL_ID || request.version !== model.version)
      throw new Error("Model or version is not available");
    if (request.target !== "local") throw new Error("Execution target is not available");
    const started = this.monotonicNow?.();
    const result = runScenario(request.inputs);
    const ended = this.monotonicNow?.();
    const elapsedMs = started !== undefined && ended !== undefined && Number.isFinite(started) && Number.isFinite(ended) && ended >= started
      ? ended - started : null;
    return {
      schemaVersion: "1.0", model: { id: model.id, version: model.version }, target: "local",
      inputs: { chanceA: result.chanceA, chanceB: result.chanceB, trials: result.trials, seed: result.seed },
      output: { successesA: result.successesA, successesB: result.successesB }, replayVerified: result.replayVerified, elapsedMs,
    };
  }
}
