import type { NflScheduleGame } from "./nfl-slate-baseline.js";

/** Independent experimental model; it does not change the Sports Modal. */
export const NFL_ATS_MODEL = "nfl-elo-margin-baseline@0.1.0";
export interface NflAtsPick {
  gameId: string;
  home: string;
  away: string;
  side: "home" | "away";
  team: string;
  line: number;
  projectedHomeMargin: number;
  homeSpread: number;
}
export interface NflAtsBacktest { season: number; wins: number; losses: number; pushes: number; games: number }

/** Each day's projections use ratings and regression coefficients from earlier dates only. */
export function nflAtsBaseline(games: readonly NflScheduleGame[], dateEt: string, timeEt: string) {
  const ratings = new Map<string, number>();
  const stats = new Map<number, NflAtsBacktest>();
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  function ratingDiff(game: NflScheduleGame): number {
    return (ratings.get(game.home) ?? 1500) - (ratings.get(game.away) ?? 1500) + (game.neutral ? 0 : 50);
  }
  function predicted(x: number): number | null {
    const denominator = n * sxx - sx * sx;
    if (n < 200 || denominator <= 1e-9) return null;
    const slope = (n * sxy - sx * sy) / denominator;
    const result = (sy - slope * sx) / n + slope * x;
    return Number.isFinite(result) ? result : null;
  }
  function pick(game: NflScheduleGame, projection: number | null): NflAtsPick | null {
    if (projection === null || game.homeSpread === null) return null;
    const adjusted = projection + game.homeSpread;
    if (Math.abs(adjusted) < 1e-9) return null;
    const side = adjusted > 0 ? "home" : "away";
    return { gameId: game.id, home: game.home, away: game.away, side, team: side === "home" ? game.home : game.away,
      line: side === "home" ? game.homeSpread : -game.homeSpread, homeSpread: game.homeSpread, projectedHomeMargin: projection };
  }
  const eligible = games.filter((game) => game.dateEt < dateEt && game.homeScore !== null && game.awayScore !== null)
    .sort((a, b) => a.dateEt.localeCompare(b.dateEt) || a.id.localeCompare(b.id));
  for (let i = 0; i < eligible.length;) {
    let end = i + 1;
    while (end < eligible.length && eligible[end]!.dateEt === eligible[i]!.dateEt) end++;
    const day = eligible.slice(i, end).map((game) => ({ game, diff: ratingDiff(game), projection: predicted(ratingDiff(game)) }));
    for (const { game, diff, projection } of day) {
      const margin = game.homeScore! - game.awayScore!, selection = pick(game, projection);
      if ((game.season === 2024 || game.season === 2025) && selection) {
        const result = stats.get(game.season) ?? { season: game.season, wins: 0, losses: 0, pushes: 0, games: 0 };
        const atsMargin = selection.side === "home" ? margin + selection.line : -margin + selection.line;
        result.games++;
        if (Math.abs(atsMargin) < 1e-9) result.pushes++;
        else if (atsMargin > 0) result.wins++;
        else result.losses++;
        stats.set(game.season, result);
      }
      n++; sx += diff; sy += margin; sxx += diff * diff; sxy += diff * margin;
      const expected = 1 / (1 + 10 ** (-diff / 400));
      const actual = margin > 0 ? 1 : margin < 0 ? 0 : 0.5;
      const change = 20 * (actual - expected);
      ratings.set(game.home, (ratings.get(game.home) ?? 1500) + change);
      ratings.set(game.away, (ratings.get(game.away) ?? 1500) - change);
    }
    i = end;
  }
  const backtests = [2024, 2025].map((season) => stats.get(season) ?? { season, wins: 0, losses: 0, pushes: 0, games: 0 });
  const enoughHistory = backtests.every((test) => test.games >= 100);
  const picks = enoughHistory ? games.filter((game) => game.dateEt === dateEt && game.timeEt > timeEt && game.homeScore === null && game.awayScore === null)
    .map((game) => pick(game, predicted(ratingDiff(game)))).filter((p): p is NflAtsPick => p !== null) : [];
  return { model: NFL_ATS_MODEL, picks, backtests, enoughHistory };
}
