import { staffIdentity } from "./access.js";
import type { Env } from "./types.js";

const oddsUrl = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl/odds/";
const scoresUrl = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl/scores/";
const sourceUrl = "https://the-odds-api.com/liveapi/guides/v4/";
const monthlyBudget = 450; // Reserves against this Worker only, not other users of the API key.
const slotCost = 3; // One US spreads market, plus scores with daysFrom.

type SourceEvent = { id: string; homeTeam: string; awayTeam: string; commenceTime: string };
export type ProviderOdds = SourceEvent & { bookmaker: string; marketUpdatedAt: string; homeLine: number; homePrice: number; awayLine: number; awayPrice: number };
export type ProviderScore = SourceEvent & { completed: boolean; homeScore: number | null; awayScore: number | null; sourceUpdatedAt: string };
const record = (v: unknown): Record<string, unknown> | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
const name = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 120 && !/[\x00-\x1f]/.test(v);
const iso = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v)) && /^\d{4}-\d\d-\d\dT/.test(v);
const price = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && Math.abs(v) >= 100 && Math.abs(v) <= 100000;
const line = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 100;
function event(value: unknown): SourceEvent | null {
  const x = record(value);
  return x && name(x.id) && /^[a-zA-Z0-9_-]+$/.test(x.id) && name(x.home_team) && name(x.away_team) && x.home_team !== x.away_team && iso(x.commence_time)
    ? { id: x.id, homeTeam: x.home_team, awayTeam: x.away_team, commenceTime: new Date(x.commence_time).toISOString() } : null;
}
export function parseOdds(input: unknown): ProviderOdds[] {
  if (!Array.isArray(input) || input.length > 500) throw new Error("Invalid provider response");
  const output: ProviderOdds[] = [], ids = new Set<string>();
  for (const raw of input) {
    const e = event(raw), x = record(raw);
    if (!e || !x || !Array.isArray(x.bookmakers)) continue;
    if (ids.has(e.id)) throw new Error("Duplicate provider event");
    ids.add(e.id);
    const books = x.bookmakers.map(record).filter((b): b is Record<string, unknown> => !!b && name(b.key) && Array.isArray(b.markets))
      .sort((a,b) => String(a.key).localeCompare(String(b.key)));
    for (const b of books) {
      const markets = b.markets as unknown[];
      const m = markets.map(record).find((market) => market?.key === "spreads" && iso(market.last_update) && Array.isArray(market.outcomes));
      if (!m || !Array.isArray(m.outcomes)) continue;
      const outcomes = m.outcomes.map(record);
      const home = outcomes.filter((o) => o?.name === e.homeTeam), away = outcomes.filter((o) => o?.name === e.awayTeam);
      if (home.length !== 1 || away.length !== 1 || !home[0] || !away[0] || !line(home[0].point) || !line(away[0].point) ||
          Math.abs(home[0].point + away[0].point) > 1e-9 || !price(home[0].price) || !price(away[0].price) || !iso(m.last_update)) continue;
      output.push({ ...e, bookmaker: String(b.key), marketUpdatedAt: new Date(m.last_update).toISOString(),
        homeLine: home[0].point, homePrice: home[0].price, awayLine: away[0].point, awayPrice: away[0].price });
      break;
    }
  }
  return output;
}
export function parseScores(input: unknown): ProviderScore[] {
  if (!Array.isArray(input) || input.length > 500) throw new Error("Invalid provider response");
  const output: ProviderScore[] = [], ids = new Set<string>();
  for (const raw of input) {
    const e = event(raw), x = record(raw);
    if (!e || !x || typeof x.completed !== "boolean" || !iso(x.last_update) || (x.scores !== null && !Array.isArray(x.scores))) continue;
    if (ids.has(e.id)) throw new Error("Duplicate provider event");
    ids.add(e.id);
    if (x.scores === null && !x.completed) { output.push({ ...e, completed: false, homeScore: null, awayScore: null, sourceUpdatedAt: new Date(x.last_update).toISOString() }); continue; }
    if (!Array.isArray(x.scores)) continue;
    const scores = x.scores.map(record);
    const home = scores.filter((s) => s?.name === e.homeTeam), away = scores.filter((s) => s?.name === e.awayTeam);
    const toScore = (v: unknown) => typeof v === "string" && /^\d{1,3}$/.test(v) ? Number(v) : null;
    const hs = toScore(home[0]?.score), as = toScore(away[0]?.score);
    if (home.length !== 1 || away.length !== 1 || hs === null || as === null) continue;
    output.push({ ...e, completed: x.completed, homeScore: hs, awayScore: as, sourceUpdatedAt: new Date(x.last_update).toISOString() });
  }
  return output;
}
async function readJson(url: string, params: Record<string, string>, key: string): Promise<unknown> {
  const target = new URL(url);
  for (const [k,v] of Object.entries(params)) target.searchParams.set(k,v);
  target.searchParams.set("apiKey", key);
  const response = await fetch(target.toString(), { signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.body) throw new Error("Provider unavailable");
  const reader = response.body.getReader(), decoder = new TextDecoder(); let text = "", bytes = 0;
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength;
      if (bytes > 2_000_000) throw new Error("Provider response too large"); text += decoder.decode(value, { stream: true }); }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}

/** Poll once per six-hour UTC slot. Reserve credits before requests, including failures. */
export async function runOddsProvider(env: Env, now = Date.now()): Promise<void> {
  const key = env.ODDS_API_KEY?.trim();
  if (!key) return;
  const dt = new Date(now), month = dt.toISOString().slice(0,7);
  const slot = `${dt.toISOString().slice(0,10)}T${String(Math.floor(dt.getUTCHours()/6)*6).padStart(2,"0")}`;
  const claim = await env.DB.prepare(`INSERT INTO sports_odds_runs(slot,reserved_credits,attempted_at)
    SELECT ?,?,? WHERE (SELECT COALESCE(SUM(reserved_credits),0) FROM sports_odds_runs WHERE substr(slot,1,7)=?)+? <= ?
    ON CONFLICT(slot) DO NOTHING`).bind(slot,slotCost,dt.toISOString(),month,slotCost,monthlyBudget).run();
  if (!claim.meta.changes) return;
  try {
    const odds = parseOdds(await readJson(oddsUrl, { regions: "us", markets: "spreads", oddsFormat: "american" }, key));
    const scores = parseScores(await readJson(scoresUrl, { daysFrom: "3" }, key));
    const observedAt = new Date().toISOString();
    const statements = [
      ...odds.map((item) => env.DB.prepare("INSERT INTO sports_odds_observations(slot,kind,event_id,observed_at,data) VALUES(?,?,?,?,?)").bind(slot,"odds",item.id,observedAt,JSON.stringify(item))),
      ...scores.map((item) => env.DB.prepare("INSERT INTO sports_odds_observations(slot,kind,event_id,observed_at,data) VALUES(?,?,?,?,?)").bind(slot,"score",item.id,observedAt,JSON.stringify(item))),
      env.DB.prepare("UPDATE sports_odds_runs SET finished_at=?, error=NULL WHERE slot=?").bind(observedAt,slot),
    ];
    await env.DB.batch(statements);
  } catch {
    await env.DB.prepare("UPDATE sports_odds_runs SET finished_at=?,error=? WHERE slot=?").bind(new Date().toISOString(),"Provider request or data unavailable",slot).run();
    // Never expose the request URL: it contains the secret API key.
  }
}
export async function latestProviderObservations(env: Env) {
  const rows = await env.DB.prepare(`SELECT kind,observed_at AS observedAt,data FROM sports_odds_observations
    WHERE id IN (SELECT MAX(id) FROM sports_odds_observations GROUP BY kind,event_id) ORDER BY id DESC LIMIT 200`).all<{kind:string;observedAt:string;data:string}>();
  return rows.results.map((r) => ({ kind: r.kind, observedAt: r.observedAt, event: JSON.parse(r.data) as ProviderOdds | ProviderScore }));
}
export async function oddsProviderApi(request: Request, env: Env): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/sports/nfl/provider") return null;
  if (request.method !== "GET") return Response.json({ error: "Method not allowed" }, { status: 405 });
  if (!await staffIdentity(request, env)) return Response.json({ error: "Staff sign-in required" }, { status: 401 });
  const last = await env.DB.prepare("SELECT attempted_at AS attemptedAt,finished_at AS finishedAt,error FROM sports_odds_runs ORDER BY slot DESC LIMIT 1").first();
  const observations = await latestProviderObservations(env);
  return Response.json({ configured: !!env.ODDS_API_KEY?.trim(), sourceUrl, last, observations },
    { headers: { "Cache-Control": "no-store" } });
}
