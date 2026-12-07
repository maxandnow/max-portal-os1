import { describe, expect, it } from "vitest";
import { runInfrastructureScenario } from "../simulation/infrastructure.js";

describe("MAX-VIRTUAL infrastructure scenario", () => {
  it("accounts for the reserve before meeting demand and replays deterministically", () => {
    const inputs = { capacity: 100, demand: 90, reservePercent: 20 };
    const result = runInfrastructureScenario(inputs);
    expect(result.outcome).toEqual({ available: 80, supplied: 80, unmet: 10, unused: 0 });
    expect(result.replayVerified).toBe(true);
    expect(runInfrastructureScenario(inputs)).toEqual(result);
  });

  it("handles surplus, empty systems, and a complete reserve", () => {
    expect(runInfrastructureScenario({ capacity: 50, demand: 20, reservePercent: 0 }).outcome)
      .toEqual({ available: 50, supplied: 20, unmet: 0, unused: 30 });
    expect(runInfrastructureScenario({ capacity: 0, demand: 0, reservePercent: 100 }).outcome)
      .toEqual({ available: 0, supplied: 0, unmet: 0, unused: 0 });
    expect(runInfrastructureScenario({ capacity: 50, demand: 20, reservePercent: 100 }).outcome.unmet).toBe(20);
  });

  it("rejects invalid, non-finite, fractional and out-of-range inputs", () => {
    for (const inputs of [
      { capacity: -1, demand: 0, reservePercent: 0 }, { capacity: Infinity, demand: 0, reservePercent: 0 },
      { capacity: 1, demand: NaN, reservePercent: 0 }, { capacity: 1, demand: 0.5, reservePercent: 0 },
      { capacity: 1_000_000_001, demand: 0, reservePercent: 0 }, { capacity: 1, demand: 0, reservePercent: 101 },
    ]) expect(() => runInfrastructureScenario(inputs)).toThrow(RangeError);
  });
});
