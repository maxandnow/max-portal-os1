import { describe, expect, it } from "vitest";
import { nflAtsBaseline, type NflScheduleGame } from "../index.js";

function game(id: string, season: number, dateEt: string, homeScore: number | null, awayScore: number | null): NflScheduleGame {
  return { id, season, dateEt, timeEt: "16:25", type: "REG", home: "HOME", away: "AWAY", neutral: false,
    homeScore, awayScore, homeSpread: -3, homeMoneyline: -150, awayMoneyline: 130 };
}
function season(year: number, count: number) {
  return Array.from({ length: count }, (_, i) => game(`${year}_${i}`, year,
    `${year}-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String(i % 28 + 1).padStart(2, "0")}`, i % 3 ? 28 : 10, i % 3 ? 10 : 21));
}
describe("experimental ATS model", () => {
  const today = game("today", 2026, "2026-12-06", null, null);
  const history = [...season(2023, 210), ...season(2024, 110), ...season(2025, 110)];
  it("uses past results and lines to create a separate ATS model and historical checks", () => {
    const report = nflAtsBaseline([...history, today], "2026-12-06", "12:00");
    expect(report.model).toBe("nfl-elo-margin-baseline@0.1.0");
    expect(report.enoughHistory).toBe(true);
    expect(report.backtests.map((item) => item.games)).toEqual([110, 110]);
    expect(report.picks).toHaveLength(1);
    const pick = report.picks[0]!;
    expect(pick.line).toBe(pick.side === "home" ? -3 : 3);
    expect(pick.team).toBe(pick.side === "home" ? "HOME" : "AWAY");
  });
  it("does not use same-day results, future results, or a game after kickoff", () => {
    const pick = nflAtsBaseline([...history, today], "2026-12-06", "12:00").picks[0];
    const extra = [game("later", 2026, "2026-12-06", 0, 100), game("future", 2026, "2026-12-07", 0, 100)];
    expect(nflAtsBaseline([...history, today, ...extra], "2026-12-06", "12:00").picks[0]).toEqual(pick);
    expect(nflAtsBaseline([...history, today], "2026-12-06", "16:25").picks).toEqual([]);
  });
  it("withholds picks for insufficient evidence or missing lines", () => {
    expect(nflAtsBaseline([today], "2026-12-06", "12:00").picks).toEqual([]);
    expect(nflAtsBaseline([...history, { ...today, homeSpread: null }], "2026-12-06", "12:00").picks).toEqual([]);
  });
});
