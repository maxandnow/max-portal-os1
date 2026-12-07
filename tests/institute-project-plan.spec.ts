import { describe, expect, it } from "vitest";
import { instituteProjectPlan } from "../icvs/institute-project-plan";
import { parseProjectPlan } from "../apps/worker/src/project-plan";

describe("MAX-Institute investigation", () => {
  it("creates a valid investigation with a reviewed sequence", () => {
    const plan = instituteProjectPlan("MAX-Rosetta mapping");
    expect(parseProjectPlan(plan)).toEqual(plan);
    expect(plan.module).toBe("max-institute");
    expect(plan.steps.map((step) => step.capability)).toEqual(["research", "analysis", "analysis", "writing", "review"]);
    expect(plan.steps.map((step) => step.dependsOn)).toEqual([[], ["research"], ["definitions"], ["mapping"], ["test-plan"]]);
    expect(plan.steps[0]!.name).toBe("MAX-Rosetta mapping");
  });
  it("keeps the full research objective and respects the project length contract", () => {
    const name = "a".repeat(150);
    const plan = instituteProjectPlan(name);
    expect(plan.steps[0]!.name).toBe(name);
    expect(plan.steps.every((step) => step.name.length <= 160)).toBe(true);
    expect(parseProjectPlan(plan)).toEqual(plan);
  });
});
