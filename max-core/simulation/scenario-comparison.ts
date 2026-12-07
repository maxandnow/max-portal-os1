import { SimulationEngine, type SimulationModel } from "./engine.js";

export type ScenarioInputs = { chanceA: number; chanceB: number; trials: number; seed: number };
export type ScenarioResult = ScenarioInputs & { successesA: number; successesB: number; replayVerified: boolean };
export const SCENARIO_MODEL_ID = "max-sim-what-if";
export const SCENARIO_MODEL_VERSION = "1.0.0";

/** A reproducible toy model: each trial uses one shared random draw for both options. */
export function runScenario(inputs: ScenarioInputs): ScenarioResult {
  const { chanceA, chanceB, trials, seed } = inputs;
  if (![chanceA, chanceB].every((value) => Number.isInteger(value) && value >= 0 && value <= 100) ||
      !Number.isInteger(trials) || trials < 1 || trials > 10000 || !Number.isInteger(seed) || seed < 1 || seed > 2147483647)
    throw new RangeError("Enter whole-number chances from 0 to 100, 1–10,000 trials, and a seed from 1 to 2,147,483,647.");

  type State = { successesA: number; successesB: number };
  const model: SimulationModel<State> = {
    id: SCENARIO_MODEL_ID, version: SCENARIO_MODEL_VERSION, initial: { successesA: 0, successesB: 0 }, dependencies: [], confidence: 0,
    step(_state, context) {
      const values = context.inputs as ScenarioInputs;
      let random = values.seed >>> 0, successesA = 0, successesB = 0;
      for (let i = 0; i < values.trials; i++) {
        random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
        const draw = random / 4294967296 * 100;
        if (draw < values.chanceA) successesA++;
        if (draw < values.chanceB) successesB++;
      }
      return { successesA, successesB };
    },
  };
  const engine = new SimulationEngine(model);
  const result = engine.advance(inputs);
  return { ...inputs, ...result, replayVerified: engine.verifyReplay().valid };
}
