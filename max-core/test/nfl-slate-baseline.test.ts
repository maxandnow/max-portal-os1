import { describe, expect, it } from "vitest";
import { nflSlateBaseline, type NflScheduleGame } from "../index.js";

function game(id: string, season: number, dateEt: string, homeScore: number | null, awayScore: number | null): NflScheduleGame {
  return { id, season, dateEt, timeEt: "13:00", type: "REG", home: "HOME", away: "AWAY", neutral: false,
    homeScore, awayScore, homeSpread: -3, homeMoneyline: -150, awayMoneyline: 130 };
}
function history(season: number) {
  return Array.from({ length: 110 }, (_, i) => game(`${season}_${i}`, season,
    `${season}-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String(i % 28 + 1).padStart(2, "0")}`, i % 3 ? 21 : 10, i % 3 ? 10 : 21));
}
describe("NFL winner baseline", () => {
  const today = game("today", 2026, "2026-12-06", null, null);
  const input = [...history(2024), ...history(2025), today];
  it("reports held-out seasons and a pregame estimate", () => {
    const result = nflSlateBaseline(input, "2026-12-06", "12:00");
    expect(result.model).toBe("nfl-elo-baseline@0.1.0");
    expect(result.backtests.map((x) => x.games)).toEqual([110, 110]);
    expect(result.enoughHistory).toBe(true);
    expect(result.slate[0]!.homeWinProbability).toBeGreaterThan(0);
    expect(result.slate[0]!.homeWinProbability).toBeLessThan(1);
  });
  it("excludes future and same-day completed results from pregame ratings", () => {
    const baseline = nflSlateBaseline(input, "2026-12-06", "12:00").slate[0]!.homeWinProbability;
    const updated = [...input, game("same-day", 2026, "2026-12-06", 0, 99), game("future", 2026, "2026-12-07", 99, 0)];
    expect(nflSlateBaseline(updated, "2026-12-06", "12:00").slate.find((x) => x.id === "today")!.homeWinProbability).toBe(baseline);
  });
  it("hides estimates at kickoff or with insufficient season coverage", () => {
    expect(nflSlateBaseline(input, "2026-12-06", "13:00").slate[0]).toMatchObject({ started: true, homeWinProbability: null });
    expect(nflSlateBaseline([today], "2026-12-06", "12:00")).toMatchObject({ enoughHistory: false, slate: [{ homeWinProbability: null }] });
  });
  it("does not update ratings between games on the same historical date", () => {
    const a = game("a", 2025, "2025-03-01", 28, 0), b = game("b", 2025, "2025-03-01", 0, 28);
    const one = nflSlateBaseline([...history(2024), a, b, today], "2026-12-06", "12:00");
    const two = nflSlateBaseline([...history(2024), { ...a, id: "z" }, { ...b, id: "y" }, today], "2026-12-06", "12:00");
    expect(one.backtests.find((x) => x.season === 2025)?.brier).toBeCloseTo(two.backtests.find((x) => x.season === 2025)!.brier!);
  });
});
