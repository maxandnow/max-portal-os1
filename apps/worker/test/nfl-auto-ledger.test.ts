import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import worker from "../src/index";
import { runNflAutomation } from "../src/nfl-auto-ledger";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_ROLLBACKS: Record<string, string>; TEST_OPENAPI: string };
const headers = { Authorization: "Bearer synthetic-test-token", Origin: "http://localhost:5173" };
const year = new Date().getUTCFullYear() + 1;
const date = `${year}-12-06`;
const csv = (scores = "", kickoff = "13:00", home = "HOME", away = "AWAY", suffix = "AUTO") => {
  const rows = ["game_id,season,game_type,gameday,gametime,home_team,away_team,home_score,away_score,location,spread_line,home_moneyline,away_moneyline"];
  for (const [season, count] of [[2023, 210], [2024, 110], [2025, 110]] as const)
    for (let i = 0; i < count; i++) rows.push(`${season}_${i},${season},REG,${season}-${String(Math.floor(i/28)+1).padStart(2,"0")}-${String(i%28+1).padStart(2,"0")},13:00,${home},${away},${i%3 ? 28:10},${i%3 ? 10:21},Home,3,-150,130`);
  rows.push(`${year}_${suffix},${year},REG,${date},${kickoff},${home},${away},${scores || ","},Home,3,-150,130`);
  return rows.join("\n");
};
let sourceTime = `${date}T17:44:00.000Z`, payload = csv();
function mockSource() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => String(url).endsWith("/tags/schedules")
    ? Response.json({ assets: [{ name: "games.csv", id: 123, updated_at: sourceTime }] }) : new Response(payload));
}
async function request(auth = true, runtime = bindings) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request("https://portal.test/api/sports/nfl/auto-ledger", { headers: auth ? headers : {} }), runtime, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}
beforeAll(async () => { await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("automatic NFL model ledger", () => {
  it("records once before kickoff, exposes missing fields, and appends only provisional score observations", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${date}T17:45:00.000Z`));
    sourceTime = `${date}T17:44:00.000Z`; payload = csv(); mockSource();
    await Promise.all([runNflAutomation(bindings), runNflAutomation(bindings)]);
    expect((await request(false)).status).toBe(401);
    const response = await request(); expect(response.status).toBe(200);
    const initial = await response.json() as any;
    const spec = JSON.parse(bindings.TEST_OPENAPI) as { paths: Record<string, any>; components: unknown };
    const schema = spec.paths["/sports/nfl/auto-ledger"].get.responses["200"].content["application/json"].schema;
    const validate = new Ajv2020({ strict: false }).compile({ ...schema, components: spec.components });
    expect(validate(initial), JSON.stringify(validate.errors)).toBe(true);
    expect(initial.quotePolicy).toBe("nflverse_only");
    expect(initial.entries).toHaveLength(1);
    expect(initial.entries[0].prediction).toMatchObject({ confidence: null, closingLine: null, gameId: `${year}_AUTO`, sequence: 1 });
    expect(initial.entries[0].observation).toBeNull();
    expect(initial.modelSummaries).toEqual([{ model: initial.entries[0].prediction.model, recorded: 1,
      awaitingScore: 1, wins: 0, losses: 0, pushes: 0, winRate: null }]);
    expect(initial.status.lastSuccess).toBeTruthy();
    const id = initial.entries[0].prediction.id;
    await expect(bindings.DB.prepare("UPDATE sports_auto_predictions SET line=0 WHERE id=?").bind(id).run()).rejects.toThrow();
    vi.setSystemTime(new Date(`${date}T19:00:00.000Z`));
    sourceTime = `${date}T18:59:00.000Z`; payload = csv("14,7");
    await runNflAutomation(bindings);
    const during = await (await request()).json() as any;
    expect(during.entries).toHaveLength(1);
    expect(during.entries[0].observation).toMatchObject({ homeScore: 14, awayScore: 7 });
    expect(["W", "L", "P"]).toContain(during.entries[0].provisionalResult);
    expect(during.modelSummaries[0]).toMatchObject({ recorded: 1, awaitingScore: 0,
      wins: Number(during.entries[0].provisionalResult === "W"), losses: Number(during.entries[0].provisionalResult === "L"),
      pushes: Number(during.entries[0].provisionalResult === "P") });
    expect(during.entries[0].prediction.recordHash).toBe(initial.entries[0].prediction.recordHash);
    sourceTime = `${date}T19:01:00.000Z`; vi.setSystemTime(new Date(`${date}T19:02:00.000Z`)); payload = csv("10,7");
    await runNflAutomation(bindings);
    sourceTime = `${date}T19:03:00.000Z`; vi.setSystemTime(new Date(`${date}T19:04:00.000Z`)); payload = csv("14,7");
    await runNflAutomation(bindings);
    const corrected = await (await request()).json() as any;
    expect(corrected.entries[0].observation).toMatchObject({ homeScore: 14, awayScore: 7 });
    expect((await bindings.DB.prepare("SELECT count(*) AS n FROM sports_auto_observations WHERE prediction_id=?").bind(id).first<{ n: number }>())?.n).toBe(3);
    expect(corrected.modelSummaries[0]).toEqual(during.modelSummaries[0]); // Corrections replace, rather than double-count, observations.
    sourceTime = `${date}T19:05:00.000Z`; vi.setSystemTime(new Date(`${date}T19:06:00.000Z`)); payload = csv("3,0");
    await runNflAutomation(bindings);
    const push = await (await request()).json() as any;
    expect(push.entries[0].provisionalResult).toBe("P");
    expect(push.modelSummaries[0]).toMatchObject({ wins: 0, losses: 0, pushes: 1, winRate: null });
    // Separate model versions must not share performance totals.
    await bindings.DB.prepare(`INSERT INTO sports_auto_predictions
      (id,sequence,previous_hash,record_hash,game_id,game_date,kickoff_utc,home_team,away_team,side,pick_team,line,model,projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at)
      SELECT 'second-model',sequence+1,record_hash,?,game_id || '_second',game_date,kickoff_utc,home_team,away_team,side,pick_team,line,
        'other-model@2',projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at
      FROM sports_auto_predictions WHERE id=?`).bind("f".repeat(64), id).run();
    const grouped = await (await request()).json() as any;
    expect(grouped.modelSummaries).toHaveLength(2);
    expect(grouped.modelSummaries.find((s: any) => s.model === "other-model@2")).toMatchObject({ recorded: 1, awaitingScore: 1, winRate: null });
    expect(grouped.modelSummaries.find((s: any) => s.model === initial.entries[0].prediction.model)).toMatchObject({ recorded: 1, pushes: 1 });
    await expect(bindings.DB.exec(bindings.TEST_ROLLBACKS["0042_sports_auto_ledger"]!)).rejects.toThrow();
  });
  it("fails closed when the source is stale", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${date}T17:45:00.000Z`));
    sourceTime = `${date}T16:00:00.000Z`; payload = csv(); mockSource();
    await expect(runNflAutomation(bindings)).rejects.toThrow("stale");
    const status = await bindings.DB.prepare("SELECT error FROM sports_auto_status WHERE id=1").first<{ error: string }>();
    expect(status?.error).toBe("Source file is stale");
  });
  it("uses only a fresh unambiguous provider quote when configured and stores the matching price atomically", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${date}T17:45:00.000Z`));
    sourceTime = `${date}T17:44:00.000Z`; payload = csv("", "13:00", "PIT", "HOU", "VENDOR"); mockSource();
    const quote = { id:"event_vendor", homeTeam:"Pittsburgh Steelers", awayTeam:"Houston Texans", commenceTime:`${date}T18:00:00.000Z`,
      bookmaker:"testbook", marketUpdatedAt:`${date}T17:44:00.000Z`, homeLine:2.5, homePrice:-110, awayLine:-2.5, awayPrice:100 };
    await bindings.DB.prepare("INSERT INTO sports_odds_runs(slot,reserved_credits,attempted_at) VALUES(?,?,?)").bind(`${date}T12`,3,`${date}T17:44:00.000Z`).run();
    await bindings.DB.prepare("INSERT INTO sports_odds_observations(slot,kind,event_id,observed_at,data) VALUES(?,?,?,?,?)")
      .bind(`${date}T12`,"odds",quote.id,`${date}T17:44:00.000Z`,JSON.stringify(quote)).run();
    const providerEnv = { ...bindings, ODDS_API_KEY:"synthetic-key" };
    await Promise.all([runNflAutomation(providerEnv), runNflAutomation(providerEnv)]);
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request("https://portal.test/api/sports/nfl/auto-ledger", { headers }), providerEnv, ctx);
    await waitOnExecutionContext(ctx);
    const data = await response.json() as any;
    expect(data.quotePolicy).toBe("provider_required");
    const recorded = data.entries.filter((item: any) => item.prediction.gameId === `${year}_VENDOR`);
    expect(recorded).toHaveLength(1);
    const entry = recorded[0];
    expect(entry.providerQuote).toMatchObject({ eventId:quote.id, bookmaker:"testbook", line:entry.prediction.line,
      price:entry.prediction.side === "home" ? -110 : 100, marketUpdatedAt:quote.marketUpdatedAt });
    await expect(bindings.DB.prepare("UPDATE sports_auto_quote_links SET price=0 WHERE prediction_id=?").bind(entry.prediction.id).run()).rejects.toThrow();
    await expect(bindings.DB.exec(bindings.TEST_ROLLBACKS["0044_sports_auto_quotes"]!)).rejects.toThrow();
    payload = csv("", "13:00", "PIT", "HOU", "STALE");
    quote.marketUpdatedAt = `${date}T17:00:00.000Z`;
    await bindings.DB.prepare("INSERT INTO sports_odds_runs(slot,reserved_credits,attempted_at) VALUES(?,?,?)").bind(`${date}T13`,3,`${date}T17:45:00.000Z`).run();
    await bindings.DB.prepare("INSERT INTO sports_odds_observations(slot,kind,event_id,observed_at,data) VALUES(?,?,?,?,?)")
      .bind(`${date}T13`,"odds",quote.id,`${date}T17:45:00.000Z`,JSON.stringify(quote)).run();
    await runNflAutomation(providerEnv);
    const after = await (await request()).json() as any;
    expect(after.entries.some((item: any) => item.prediction.gameId === `${year}_STALE`)).toBe(false);
  });
  it("runs automatically on the ten-minute scheduled interval only when enabled", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(`${date}T17:50:00.000Z`));
    sourceTime = `${date}T17:49:00.000Z`; payload = csv(); const fetcher = mockSource();
    const run = async (at: number, enabled: boolean) => {
      const ctx = createExecutionContext();
      await worker.scheduled({ scheduledTime: at, cron: "* * * * *", noRetry() {} } as ScheduledController,
        { ...bindings, NFL_AUTO_LEDGER_ENABLED: enabled ? "true" : "false" }, ctx);
      await waitOnExecutionContext(ctx);
    };
    await run(Date.parse(`${date}T17:51:00.000Z`), true);
    await run(Date.parse(`${date}T17:50:00.000Z`), false);
    expect(fetcher).not.toHaveBeenCalled();
    await run(Date.parse(`${date}T17:50:00.000Z`), true);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("uses the newly stored quote on the shared scheduled tick even after a slow provider response", async () => {
    const at = `${date}T11:30:00.000Z`;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(at));
    const home = "Buffalo Bills", away = "Miami Dolphins";
    const marketUpdatedAt = `${date}T11:29:00.000Z`;
    const event = { id: "event_scheduled", home_team: home, away_team: away, commence_time: `${date}T18:00:00.000Z` };
    let releaseOdds!: () => void;
    const heldOdds = new Promise<void>((resolve) => { releaseOdds = resolve; });
    let requestStarted!: () => void;
    const oddsStarted = new Promise<void>((resolve) => { requestStarted = resolve; });
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const address = String(url);
      if (address.includes("/odds/")) {
        requestStarted();
        await heldOdds;
        return Response.json([{ ...event, bookmakers: [{ key: "syntheticbook", markets: [{
          key: "spreads", last_update: marketUpdatedAt,
          outcomes: [{ name: home, point: -2.5, price: -105 }, { name: away, point: 2.5, price: -115 }],
        }] }] }]);
      }
      if (address.includes("/scores/")) return Response.json([]);
      if (address.endsWith("/tags/schedules")) return Response.json({ assets: [{ name: "games.csv", id: 123, updated_at: marketUpdatedAt }] });
      return new Response(csv("", "13:00", "BUF", "MIA", "SCHEDULED"));
    });
    const runtime = { ...bindings, NFL_AUTO_LEDGER_ENABLED: "true", ODDS_API_KEY: "synthetic-key" };
    const ctx = createExecutionContext();
    await worker.scheduled({ scheduledTime: Date.parse(at), cron: "* * * * *", noRetry() {} } as ScheduledController, runtime, ctx);
    await oddsStarted;
    try {
      expect(fetcher.mock.calls.map(([url]) => String(url))).not.toContainEqual(expect.stringContaining("api.github.com"));
    } finally { releaseOdds(); }
    await waitOnExecutionContext(ctx);
    const data = await (await request(true, runtime)).json() as any;
    const entries = data.entries.filter((item: any) => item.prediction.gameId === `${year}_SCHEDULED`);
    expect(entries).toHaveLength(1);
    expect(entries[0].providerQuote).toMatchObject({ eventId: event.id, bookmaker: "syntheticbook", marketUpdatedAt });
  });
});
