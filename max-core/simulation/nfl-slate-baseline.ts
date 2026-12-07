/** An independent baseline; it does not alter the MAX-SPORTS ledger or modal. */
export const NFL_ELO_MODEL = "nfl-elo-baseline@0.1.0";
export interface NflScheduleGame {
  id: string;
  season: number;
  dateEt: string;
  timeEt: string;
  type: string;
  home: string;
  away: string;
  neutral: boolean;
  homeScore: number | null;
  awayScore: number | null;
  homeSpread: number | null;
  homeMoneyline: number | null;
  awayMoneyline: number | null;
}
export interface NflBacktest {
  season: number;
  games: number;
  correct: number;
  brier: number | null;
  baselineBrier: number | null;
}
export interface NflSlateEntry extends NflScheduleGame {
  started: boolean;
  homeWinProbability: number | null;
}

/** Predict all games in a calendar day before applying that day's results. */
export function nflSlateBaseline(games: readonly NflScheduleGame[], dateEt: string, timeEt: string) {
  const ratings = new Map<string, number>();
  const backtests = new Map<number, { games: number; correct: number; error: number; baseline: number }>();
  let homeWins = 0, awayWins = 0;
  const eligible = games.filter((g) => g.dateEt < dateEt && g.homeScore !== null && g.awayScore !== null)
    .sort((a, b) => a.dateEt.localeCompare(b.dateEt) || a.id.localeCompare(b.id));
  const probability = (game: NflScheduleGame) => {
    const diff = (ratings.get(game.home) ?? 1500) - (ratings.get(game.away) ?? 1500) + (game.neutral ? 0 : 50);
    return 1 / (1 + 10 ** (-diff / 400));
  };
  for (let i = 0; i < eligible.length;) {
    let end = i + 1;
    while (end < eligible.length && eligible[end]!.dateEt === eligible[i]!.dateEt) end++;
    const day = eligible.slice(i, end);
    const predictions = day.map((game) => ({ game, probability: probability(game) }));
    const homeRate = homeWins + awayWins ? homeWins / (homeWins + awayWins) : 0.5;
    for (const { game, probability: p } of predictions) {
      const home = game.homeScore!, away = game.awayScore!, outcome = home > away ? 1 : home < away ? 0 : 0.5;
      if ((game.season === 2024 || game.season === 2025) && outcome !== 0.5) {
        const result = backtests.get(game.season) ?? { games: 0, correct: 0, error: 0, baseline: 0 };
        result.games++; result.correct += Number((p >= 0.5) === (outcome === 1));
        result.error += (p - outcome) ** 2; result.baseline += (homeRate - outcome) ** 2;
        backtests.set(game.season, result);
      }
      const delta = 20 * (outcome - p);
      ratings.set(game.home, (ratings.get(game.home) ?? 1500) + delta);
      ratings.set(game.away, (ratings.get(game.away) ?? 1500) - delta);
      homeWins += Number(outcome === 1); awayWins += Number(outcome === 0);
    }
    i = end;
  }
  const tests: NflBacktest[] = [2024, 2025].map((season) => {
    const v = backtests.get(season);
    return { season, games: v?.games ?? 0, correct: v?.correct ?? 0,
      brier: v?.games ? v.error / v.games : null, baselineBrier: v?.games ? v.baseline / v.games : null };
  });
  const enoughHistory = tests.every((test) => test.games >= 100);
  const slate: NflSlateEntry[] = games.filter((game) => game.dateEt === dateEt).map((game) => {
    const started = game.timeEt <= timeEt || game.homeScore !== null || game.awayScore !== null;
    return { ...game, started, homeWinProbability: !started && enoughHistory ? probability(game) : null };
  }).sort((a, b) => a.timeEt.localeCompare(b.timeEt) || a.id.localeCompare(b.id));
  return { model: NFL_ELO_MODEL, slate, backtests: tests, enoughHistory };
}
