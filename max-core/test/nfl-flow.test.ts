import { describe, expect, it } from "vitest";
import { runNflFlow, type NflFlowInput } from "../index.js";

const play: NflFlowInput = {
  offenseScore: 21, opponentScore: 25, quarter: 4, secondsRemaining: 120,
  down: 4, yardsToFirst: 4, yardsToGoal: 50, yardsGained: 5, elapsedSeconds: 15,
};

describe("NFL game situation", () => {
  it("moves a hypothetical late-game fourth-down conversion to a first down", () => {
    expect(runNflFlow(play)).toMatchObject({ outcome: "first_down", secondsRemaining: 105,
      offenseScore: 21, opponentScore: 25, yardsToGoal: 45, nextDown: 1, nextYardsToFirst: 10 });
    expect(runNflFlow({ ...play, yardsGained: 4 }).outcome).toBe("first_down");
  });
  it("changes possession at the actual spot when fourth down fails", () => {
    expect(runNflFlow({ ...play, yardsGained: 3 })).toMatchObject({ outcome: "turnover_on_downs",
      yardsToGoal: 47, nextDown: 1, nextYardsToFirst: 10 });
    expect(runNflFlow({ ...play, yardsToGoal: 95, yardsToFirst: 4, yardsGained: -3 }))
      .toMatchObject({ outcome: "turnover_on_downs", yardsToGoal: 98, nextYardsToFirst: 2 });
  });
  it("accounts for a loss on other downs and for a goal-to-go first down", () => {
    expect(runNflFlow({ ...play, down: 2, yardsGained: -3 }))
      .toMatchObject({ outcome: "next_down", yardsToGoal: 53, nextDown: 3, nextYardsToFirst: 7 });
    expect(runNflFlow({ ...play, down: 2, yardsToGoal: 12, yardsToFirst: 4, yardsGained: 4 }))
      .toMatchObject({ outcome: "first_down", yardsToGoal: 8, nextYardsToFirst: 8 });
  });
  it("adds only the touchdown and records an expired clock without inventing a final result", () => {
    const outcome = runNflFlow({ ...play, down: 1, yardsToGoal: 5, yardsToFirst: 5, yardsGained: 8, elapsedSeconds: 120 });
    expect(outcome).toMatchObject({ outcome: "touchdown", offenseScore: 27, opponentScore: 25,
      secondsRemaining: 0, yardsToGoal: 0, nextDown: null, nextYardsToFirst: null });
  });
  it("rejects out-of-range, missing and unsupported state transitions", () => {
    for (const input of [
      { ...play, secondsRemaining: 0 }, { ...play, elapsedSeconds: 121 },
      { ...play, yardsToGoal: 3, yardsToFirst: 4 }, { ...play, yardsGained: 0.5 },
      { ...play, down: 5 }, { ...play, yardsToGoal: 99, yardsGained: -1 },
      { ...play, quarter: NaN }, { ...play, opponentScore: undefined },
    ]) expect(() => runNflFlow(input as NflFlowInput)).toThrow(RangeError);
  });
  it("does not mutate the original input or expose it through the result", () => {
    const original = { ...play };
    const result = runNflFlow(original);
    result.input.down = 1;
    expect(original).toEqual(play);
  });
});
