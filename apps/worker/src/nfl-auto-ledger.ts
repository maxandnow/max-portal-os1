import { sha256, staffIdentity } from "./access.js";
import { easternKickoffUtc } from "./nfl-ats-ledger.js";
import { loadNflSource } from "./nfl-slate.js";
import { latestProviderObservations, type ProviderOdds, type ProviderScore } from "./nfl-odds-provider.js";
import { nflAtsBaseline } from "../../../max-core/simulation/nfl-ats-baseline.js";
import type { Env } from "./types.js";

// Exact provider names only. Unknown, changed or ambiguous names fail closed.
const nflTeams: Record<string, string> = {
  "Arizona Cardinals":"ARI", "Atlanta Falcons":"ATL", "Baltimore Ravens":"BAL", "Buffalo Bills":"BUF",
  "Carolina Panthers":"CAR", "Chicago Bears":"CHI", "Cincinnati Bengals":"CIN", "Cleveland Browns":"CLE",
  "Dallas Cowboys":"DAL", "Denver Broncos":"DEN", "Detroit Lions":"DET", "Green Bay Packers":"GB",
  "Houston Texans":"HOU", "Indianapolis Colts":"IND", "Jacksonville Jaguars":"JAX", "Kansas City Chiefs":"KC",
  "Las Vegas Raiders":"LV", "Los Angeles Chargers":"LAC", "Los Angeles Rams":"LA", "Miami Dolphins":"MIA",
  "Minnesota Vikings":"MIN", "New England Patriots":"NE", "New Orleans Saints":"NO", "New York Giants":"NYG",
  "New York Jets":"NYJ", "Philadelphia Eagles":"PHI", "Pittsburgh Steelers":"PIT", "San Francisco 49ers":"SF",
  "Seattle Seahawks":"SEA", "Tampa Bay Buccaneers":"TB", "Tennessee Titans":"TEN", "Washington Commanders":"WAS",
};
const zeros = "0".repeat(64);
const cols = `id,sequence,previous_hash AS previousHash,record_hash AS recordHash,game_id AS gameId,game_date AS gameDate,
 kickoff_utc AS kickoffUtc,home_team AS homeTeam,away_team AS awayTeam,side,pick_team AS pickTeam,line,model,
 projected_home_margin AS projectedHomeMargin,source_url AS sourceUrl,source_updated_at AS sourceUpdatedAt,
 source_fetched_at AS sourceFetchedAt,source_text_sha256 AS sourceTextSha256,prepared_at AS preparedAt`;
interface AutomaticPrediction {
  id: string; sequence: number; previousHash: string; recordHash: string; gameId: string; gameDate: string;
  kickoffUtc: string; homeTeam: string; awayTeam: string; side: "home" | "away"; pickTeam: string;
  line: number; model: string; projectedHomeMargin: number; sourceUrl: string; sourceUpdatedAt: string;
  sourceFetchedAt: string; sourceTextSha256: string; preparedAt: string;
}
const hashInput = (p: Omit<AutomaticPrediction, "recordHash">) => JSON.stringify([
  "sports-auto-prediction-v1", p.id, p.sequence, p.previousHash, p.gameId, p.gameDate, p.kickoffUtc, p.homeTeam,
  p.awayTeam, p.side, p.pickTeam, p.line, p.model, p.projectedHomeMargin, p.sourceUrl, p.sourceUpdatedAt,
  p.sourceFetchedAt, p.sourceTextSha256, p.preparedAt,
]);

/** Scheduled, shared model observations. No bets, user confidence, stake or closing line are invented. */
export async function runNflAutomation(env: Env): Promise<void> {
  const attempted = new Date().toISOString();
  await env.DB.prepare(`INSERT INTO sports_auto_status(id,last_attempt) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_attempt=excluded.last_attempt`).bind(attempted).run();
  try {
    const { slate, games, timeEt } = await loadNflSource();
    if (slate.stale) throw new Error("Source file is stale");
    const quotes = new Map<string, { event: ProviderOdds; observedAt: string }>();
    const providerEnabled = !!env.ODDS_API_KEY?.trim();
    if (providerEnabled) {
      const candidates = (await latestProviderObservations(env)).filter((item) => item.kind === "odds");
      const now = Date.now();
      for (const game of slate.slate) {
        if (game.started) continue;
        let kickoff: number;
        try { kickoff = Date.parse(easternKickoffUtc(game.dateEt, game.timeEt)); } catch { continue; }
        const matches = candidates.filter((item) => {
          const quote = item.event as ProviderOdds;
          const marketTime = Date.parse(quote.marketUpdatedAt), observed = Date.parse(item.observedAt);
          return nflTeams[quote.homeTeam] === game.home && nflTeams[quote.awayTeam] === game.away &&
            Math.abs(Date.parse(quote.commenceTime) - kickoff) <= 60 * 60 * 1000 &&
            Number.isFinite(marketTime) && Number.isFinite(observed) && marketTime <= observed + 120000 &&
            observed <= now + 120000 && marketTime <= now + 120000 && now - marketTime <= 15 * 60 * 1000 && marketTime <= kickoff && observed < kickoff;
        });
        if (matches.length === 1) quotes.set(game.id, { event: matches[0]!.event as ProviderOdds, observedAt: matches[0]!.observedAt });
      }
    }
    // Provider-enabled installations require a fresh matched quote; never fall back silently.
    const picks = providerEnabled ? nflAtsBaseline(games.map((game) => game.dateEt === slate.dateEt
      ? { ...game, homeSpread: quotes.get(game.id)?.event.homeLine ?? null } : game), slate.dateEt, timeEt).picks : slate.ats.picks;
    for (const pick of picks) {
      const game = slate.slate.find((item) => item.id === pick.gameId);
      if (!game || game.started) continue;
      let kickoff: string;
      try { kickoff = easternKickoffUtc(game.dateEt, game.timeEt); } catch { continue; }
      const id = await sha256(`${slate.ats.model}\n${game.id}`);
      for (let attempt = 0; attempt < 3; attempt++) {
        const existing = await env.DB.prepare("SELECT id FROM sports_auto_predictions WHERE id=?").bind(id).first();
        if (existing) break;
        const previous = await env.DB.prepare("SELECT sequence,record_hash AS recordHash FROM sports_auto_predictions ORDER BY sequence DESC LIMIT 1")
          .first<{ sequence: number; recordHash: string }>();
        const p: Omit<AutomaticPrediction, "recordHash"> = { id, sequence: (previous?.sequence ?? 0) + 1,
          previousHash: previous?.recordHash ?? zeros, gameId: game.id, gameDate: game.dateEt, kickoffUtc: kickoff,
          homeTeam: game.home, awayTeam: game.away, side: pick.side, pickTeam: pick.team, line: pick.line,
          model: slate.ats.model, projectedHomeMargin: pick.projectedHomeMargin, sourceUrl: slate.source.url,
          sourceUpdatedAt: slate.sourceUpdatedAt, sourceFetchedAt: slate.fetchedAt, sourceTextSha256: slate.sourceTextSha256,
          preparedAt: new Date().toISOString() };
        const hash = await sha256(hashInput(p));
        try {
          const quote = quotes.get(game.id);
          const insert = env.DB.prepare(`INSERT INTO sports_auto_predictions(id,sequence,previous_hash,record_hash,game_id,game_date,kickoff_utc,home_team,away_team,side,pick_team,line,model,projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at)
            SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE julianday('now') < julianday(?) AND julianday('now') <= julianday(?) + (15.0/1440.0)
            AND (? IS NULL OR (julianday('now') <= julianday(?) + (15.0/1440.0))) ON CONFLICT DO NOTHING`)
            .bind(p.id,p.sequence,p.previousHash,hash,p.gameId,p.gameDate,p.kickoffUtc,p.homeTeam,p.awayTeam,p.side,p.pickTeam,p.line,p.model,p.projectedHomeMargin,p.sourceUrl,p.sourceUpdatedAt,p.sourceFetchedAt,p.sourceTextSha256,p.preparedAt,p.kickoffUtc,p.sourceUpdatedAt,quote?.event.marketUpdatedAt ?? null,quote?.event.marketUpdatedAt ?? null);
          if (quote) {
            const price = p.side === "home" ? quote.event.homePrice : quote.event.awayPrice;
            const link = env.DB.prepare(`INSERT INTO sports_auto_quote_links(prediction_id,provider_event_id,bookmaker,line,price,market_updated_at,observed_at)
              SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sports_auto_predictions WHERE id=? AND record_hash=?) ON CONFLICT DO NOTHING`)
              .bind(p.id,quote.event.id,quote.event.bookmaker,p.line,price,quote.event.marketUpdatedAt,quote.observedAt,p.id,hash);
            await env.DB.batch([insert, link]);
          } else await insert.run();
          break;
        } catch (error) {
          if (!(error instanceof Error) || !/Automatic prediction chain conflict|UNIQUE constraint/i.test(error.message) || attempt === 2) throw error;
        }
      }
    }
    // A score is a provisional source observation, not a verified final result or a settlement.
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const predictions = await env.DB.prepare(`SELECT ${cols} FROM sports_auto_predictions WHERE game_date>=? ORDER BY sequence DESC LIMIT 1000`).bind(cutoff).all<AutomaticPrediction>();
    const indexed = new Map(games.map((game) => [game.id, game]));
    for (const p of predictions.results) {
      const game = indexed.get(p.gameId);
      if (!game || game.home !== p.homeTeam || game.away !== p.awayTeam || game.homeScore === null || game.awayScore === null || Date.parse(p.kickoffUtc) > Date.now()) continue;
      const prior = await env.DB.prepare(`SELECT home_score AS homeScore,away_score AS awayScore,source_updated_at AS sourceUpdatedAt
        FROM sports_auto_observations WHERE prediction_id=? ORDER BY source_updated_at DESC, rowid DESC LIMIT 1`)
        .bind(p.id).first<{ homeScore: number; awayScore: number; sourceUpdatedAt: string }>();
      if (prior && (prior.sourceUpdatedAt > slate.sourceUpdatedAt || (prior.homeScore === game.homeScore && prior.awayScore === game.awayScore))) continue;
      const id = await sha256(`${p.id}\n${slate.sourceUpdatedAt}\n${slate.sourceTextSha256}`);
      await env.DB.prepare(`INSERT INTO sports_auto_observations(id,prediction_id,home_score,away_score,source_updated_at,source_fetched_at,source_text_sha256,observed_at)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`).bind(id,p.id,game.homeScore,game.awayScore,slate.sourceUpdatedAt,slate.fetchedAt,slate.sourceTextSha256,new Date().toISOString()).run();
    }
    await env.DB.prepare("UPDATE sports_auto_status SET last_success=?, error=NULL WHERE id=1").bind(new Date().toISOString()).run();
  } catch (error) {
    await env.DB.prepare("UPDATE sports_auto_status SET error=? WHERE id=1").bind(error instanceof Error && error.message === "Source file is stale" ? "Source file is stale" : "Source or storage unavailable").run();
    throw error;
  }
}

export async function nflAutoLedgerApi(request: Request, env: Env): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/sports/nfl/auto-ledger") return null;
  if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405 });
  if (!await staffIdentity(request, env)) return Response.json({ error: "Staff sign-in required" }, { status: 401 });
  const predictions = await env.DB.prepare(`SELECT ${cols} FROM sports_auto_predictions ORDER BY sequence DESC LIMIT 100`).all<AutomaticPrediction>();
  const ids = predictions.results.map((p) => p.id);
  const observations = ids.length ? (await env.DB.prepare(`SELECT prediction_id AS predictionId, home_score AS homeScore, away_score AS awayScore,
    source_updated_at AS sourceUpdatedAt, source_fetched_at AS sourceFetchedAt, source_text_sha256 AS sourceTextSha256, observed_at AS observedAt
    FROM sports_auto_observations WHERE prediction_id IN (${ids.map(() => "?").join(",")}) ORDER BY source_updated_at DESC, rowid DESC`)
    .bind(...ids).all<{ predictionId: string; homeScore: number; awayScore: number }>()).results : [];
  const byPrediction = new Map<string, typeof observations[number]>();
  for (const observation of observations) if (!byPrediction.has(observation.predictionId)) byPrediction.set(observation.predictionId, observation);
  const providerScores = (await latestProviderObservations(env)).filter((item) => item.kind === "score");
  const quoteLinks = ids.length ? (await env.DB.prepare(`SELECT prediction_id AS predictionId,provider_event_id AS eventId,bookmaker,line,price,
    market_updated_at AS marketUpdatedAt,observed_at AS observedAt FROM sports_auto_quote_links WHERE prediction_id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids).all<{ predictionId:string; eventId:string; bookmaker:string; line:number; price:number; marketUpdatedAt:string; observedAt:string }>()).results : [];
  const quotesByPrediction = new Map(quoteLinks.map((quote) => [quote.predictionId, quote]));
  const entries = [];
  for (const prediction of predictions.results) {
    const observation = byPrediction.get(prediction.id) ?? null;
    const margin = observation ? (prediction.side === "home" ? observation.homeScore - observation.awayScore : observation.awayScore - observation.homeScore) + prediction.line : null;
    const matches = providerScores.filter((item) => {
      const score = item.event as ProviderScore;
      return nflTeams[score.homeTeam] === prediction.homeTeam && nflTeams[score.awayTeam] === prediction.awayTeam &&
        Math.abs(Date.parse(score.commenceTime) - Date.parse(prediction.kickoffUtc)) <= 60 * 60 * 1000;
    });
    const match = matches.length === 1 ? matches[0] : undefined;
    const score = match?.event as ProviderScore | undefined;
    const hasFinal = !!score && score.completed && score.homeScore !== null && score.awayScore !== null &&
      Date.parse(score.sourceUpdatedAt) >= Date.parse(score.commenceTime) && Date.parse(score.sourceUpdatedAt) <= Date.parse(match!.observedAt) + 120000;
    const finalMargin = hasFinal ? (prediction.side === "home" ? score!.homeScore! - score!.awayScore! : score!.awayScore! - score!.homeScore!) + prediction.line : null;
    const providerFinal = hasFinal ? { eventId: score!.id, homeScore: score!.homeScore, awayScore: score!.awayScore,
      sourceUpdatedAt: score!.sourceUpdatedAt, observedAt: match!.observedAt,
      result: Math.abs(finalMargin!) < 1e-9 ? "P" : finalMargin! > 0 ? "W" : "L" } : null;
    entries.push({ prediction: { ...prediction, confidence: null, closingLine: null }, observation, providerFinal, providerQuote: quotesByPrediction.get(prediction.id) ?? null,
      provisionalResult: margin === null ? null : Math.abs(margin) < 1e-9 ? "P" : margin > 0 ? "W" : "L" });
  }
  // Summaries use only the same 100 records returned above and keep model versions separate.
  // Scores, including in-progress scores, remain provisional and may change.
  const summaries = new Map<string, { model: string; recorded: number; awaitingScore: number; wins: number; losses: number; pushes: number }>();
  for (const entry of entries) {
    const model = entry.prediction.model;
    const summary = summaries.get(model) ?? { model, recorded: 0, awaitingScore: 0, wins: 0, losses: 0, pushes: 0 };
    summary.recorded++;
    if (entry.provisionalResult === null) summary.awaitingScore++;
    else if (entry.provisionalResult === "W") summary.wins++;
    else if (entry.provisionalResult === "L") summary.losses++;
    else summary.pushes++;
    summaries.set(model, summary);
  }
  const modelSummaries = [...summaries.values()].map((summary) => ({ ...summary,
    winRate: summary.wins + summary.losses ? summary.wins / (summary.wins + summary.losses) : null }));
  const status = await env.DB.prepare("SELECT last_attempt AS lastAttempt,last_success AS lastSuccess,error FROM sports_auto_status WHERE id=1").first();
  const quotePolicy = env.ODDS_API_KEY?.trim() ? "provider_required" : "nflverse_only";
  return Response.json({ entries, modelSummaries, status, quotePolicy, limit: 100 }, { headers: { "Cache-Control": "no-store" } });
}
