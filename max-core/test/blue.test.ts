import { describe, expect, it } from "vitest";
import { BlueRuntime, SCENARIO_MODEL_ID, SCENARIO_MODEL_VERSION, runScenario } from "../index.js";

const request = { modelId: SCENARIO_MODEL_ID, version: SCENARIO_MODEL_VERSION, target: "local", inputs: { chanceA: 55, chanceB: 45, trials: 1000, seed: 42 } };

describe("BLUE local simulation run", () => {
  it("discovers the installed model and records its inputs, output, replay and measured time", () => {
    const times = [12, 14.5];
    const runtime = new BlueRuntime(() => times.shift()!);
    const model = runtime.listModels()[0]!;
    expect(model).toMatchObject({ id: SCENARIO_MODEL_ID, version: SCENARIO_MODEL_VERSION, status: "INSTALLED" });
    model.name = "changed";
    expect(runtime.listModels()[0]?.name).not.toBe("changed");
    const record = runtime.run(request);
    const expected = runScenario(request.inputs);
    // Baseline output from the pre-move seeded model for these exact inputs.
    expect(record.output).toEqual({ successesA: 539, successesB: 441 });
    expect(record).toEqual({ schemaVersion: "1.0", model: { id: SCENARIO_MODEL_ID, version: SCENARIO_MODEL_VERSION }, target: "local", inputs: request.inputs,
      output: { successesA: expected.successesA, successesB: expected.successesB }, replayVerified: true, elapsedMs: 2.5 });
    record.inputs.seed = 9;
    expect(request.inputs.seed).toBe(42);
  });
  it("replays the same seeded work without fabricating timing", () => {
    const runtime = new BlueRuntime();
    expect(runtime.run(request)).toEqual(runtime.run(request));
    expect(runtime.run(request).elapsedMs).toBeNull();
    const times = [2, 1];
    expect(new BlueRuntime(() => times.shift()!).run(request).elapsedMs).toBeNull();
  });
  it("rejects unknown models, versions, targets and invalid work", () => {
    const runtime = new BlueRuntime();
    expect(() => runtime.run({ ...request, modelId: "unknown" })).toThrow(/Model/);
    expect(() => runtime.run({ ...request, version: "2" })).toThrow(/version/);
    expect(() => runtime.run({ ...request, target: "GPU" })).toThrow(/target/);
    expect(() => runtime.run({ ...request, inputs: { ...request.inputs, trials: 0 } })).toThrow(RangeError);
  });
});
