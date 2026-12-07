import { SimulationEngine, type SimulationModel } from "./engine.js";

/** Hypothetical quantities in the same units and period; these are not observations. */
export interface InfrastructureInputs { capacity: number; demand: number; reservePercent: number }
export interface InfrastructureOutcome { available: number; supplied: number; unmet: number; unused: number }
export interface InfrastructureResult {
  model: "max-virtual-infrastructure@1.0.0";
  inputs: InfrastructureInputs;
  outcome: InfrastructureOutcome;
  replayVerified: boolean;
}

/** A single-period scenario. The reserve is an assumed model rule, not an authorisation policy. */
export function runInfrastructureScenario(inputs: InfrastructureInputs): InfrastructureResult {
  const { capacity, demand, reservePercent } = inputs;
  if (![capacity, demand].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000) ||
      !Number.isInteger(reservePercent) || reservePercent < 0 || reservePercent > 100)
    throw new RangeError("Use whole-number capacity and demand from 0 to 1,000,000,000 and a reserve from 0 to 100%.");

  const model: SimulationModel<InfrastructureOutcome> = {
    id: "max-virtual-infrastructure", version: "1.0.0", dependencies: [], confidence: 0,
    initial: { available: 0, supplied: 0, unmet: 0, unused: 0 },
    step(_state, context) {
      const values = context.inputs as unknown as InfrastructureInputs;
      const available = values.capacity * (100 - values.reservePercent) / 100;
      const supplied = Math.min(available, values.demand);
      return { available, supplied, unmet: values.demand - supplied, unused: available - supplied };
    },
  };
  const engine = new SimulationEngine(model);
  const outcome = engine.advance({ capacity, demand, reservePercent });
  return { model: "max-virtual-infrastructure@1.0.0", inputs: { capacity, demand, reservePercent }, outcome, replayVerified: engine.verifyReplay().valid };
}
