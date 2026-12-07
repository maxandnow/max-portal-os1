import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import worker from "../src/index";
import { parseOdds, parseScores, runOddsProvider } from "../src/nfl-odds-provider";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_ROLLBACKS: Record<string,string>; TEST_OPENAPI: string };
const testEnv = () => ({ ...bindings, ODDS_API_KEY: "synthetic-provider-key" });
const event = { id: "event_1", home_team: "Pittsburgh Steelers", away_team: "Houston Texans", commence_time: "2031-12-08T01:20:00Z" };
const market = { key: "spreads", last_update: "2031-12-07T17:59:00Z", outcomes: [
  { name: event.home_team, point: 2.5, price: -110 }, { name: event.away_team, point: -2.5, price: -110 },
] };
const odds = [{ ...event, bookmakers: [{ key: "testbook", markets: [market] }] }];
const scores = [{ ...event, completed: true, last_update: "2031-12-08T04:20:00Z", scores: [{ name: event.home_team, score: "24" }, { name: event.away_team, score: "21" }] }];
const auth = { Authorization: "Bearer synthetic-test-token", Origin: "http://localhost:5173" };
async function request(useAuth = true, configured = true) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request("https://portal.test/api/sports/nfl/provider", { headers: useAuth ? auth : {} }), configured ? testEnv() : bindings, ctx);
  await waitOnExecutionContext(ctx); return response;
}
beforeAll(async () => { await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("NFL provider feed", () => {
  it("requires valid explicit market timestamps and complete named scores", () => {
    expect(parseOdds(odds)[0]).toMatchObject({ homeLine: 2.5, awayLine: -2.5, bookmaker: "testbook" });
    expect(parseOdds([{ ...event, bookmakers: [{ key: "x", markets: [{ ...market, last_update: null }] }] }])).toEqual([]);
    expect(parseOdds([{ ...event, bookmakers: [{ key: "x", markets: [{ ...market, outcomes: [market.outcomes[0], { ...market.outcomes[1], point: 1 }] }] }] }])).toEqual([]);
    expect(parseScores(scores)[0]).toMatchObject({ completed: true, homeScore: 24, awayScore: 21 });
    expect(parseScores([{ ...scores[0], scores: [{ name: event.home_team, score: "24" }] }])).toEqual([]);
    expect(parseScores([{ ...scores[0], completed: false, scores: null }])[0]).toMatchObject({ completed: false, homeScore: null, awayScore: null });
  });
  it("reserves one slot under concurrency and persists provider quotes and completed scores", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2031-12-07T18:00:00Z"));
    const fetcher = vi.spyOn(globalThis,"fetch").mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes("/odds/") ? odds : scores), { headers: { "content-type": "application/json" } }));
    await Promise.all([runOddsProvider(testEnv()), runOddsProvider(testEnv())]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((await request(false)).status).toBe(401);
    const response = await request(); expect(response.status).toBe(200);
    const data = await response.json() as any;
    const spec = JSON.parse(bindings.TEST_OPENAPI) as { paths: Record<string, any>; components: unknown };
    const schema = spec.paths["/sports/nfl/provider"].get.responses["200"].content["application/json"].schema;
    const validate = new Ajv2020({ strict:false }).compile({ ...schema, components:spec.components });
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
    expect(JSON.stringify(data)).not.toContain("synthetic-provider-key");
    expect(data.observations).toHaveLength(2);
    expect(data.observations.find((o: any) => o.kind === "score").event).toMatchObject({ completed:true, homeScore:24, awayScore:21 });
    expect(data.observations.find((o: any) => o.kind === "odds").event).toMatchObject({ marketUpdatedAt:"2031-12-07T17:59:00.000Z", homeLine:2.5, homePrice:-110 });
    await expect(bindings.DB.exec("UPDATE sports_odds_observations SET data='x' ")).rejects.toThrow();
    await expect(bindings.DB.exec(bindings.TEST_ROLLBACKS["0043_sports_odds_provider"]!)).rejects.toThrow();
  });
  it("consumes no quota without a key and records provider failures without exposing the key", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2031-12-08T00:00:00Z"));
    const fetcher = vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response("bad", { status: 429 }));
    await runOddsProvider(bindings);
    expect(fetcher).not.toHaveBeenCalled();
    await runOddsProvider(testEnv()); await runOddsProvider(testEnv());
    expect(fetcher).toHaveBeenCalledTimes(1);
    const data = await (await request()).json() as any;
    expect(data.last.error).toBe("Provider request or data unavailable");
    expect(JSON.stringify(data)).not.toContain("synthetic-provider-key");
    expect((await (await request(true,false)).json() as any).configured).toBe(false);
  });
  it("matches a completed score to a prediction and withdraws it when the provider changes status", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2031-12-08T06:00:00Z"));
    await bindings.DB.prepare(`INSERT INTO sports_auto_predictions
      (id,sequence,previous_hash,record_hash,game_id,game_date,kickoff_utc,home_team,away_team,side,pick_team,line,model,projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind("matching-prediction",1,"0".repeat(64),"f".repeat(64),"2031_PIT_HOU","2031-12-07",
        "2031-12-08T01:20:00.000Z","PIT","HOU","home","PIT",2.5,"test-model",1,"https://example.org/","2031-12-07T17:00:00Z",
        "2031-12-07T17:00:00Z","a".repeat(64),"2031-12-07T17:00:00Z").run();
    let scorePayload: unknown = scores;
    vi.spyOn(globalThis,"fetch").mockImplementation(async (url) => new Response(JSON.stringify(String(url).includes("/odds/") ? odds : scorePayload)));
    await runOddsProvider(testEnv());
    const ledger = async () => {
      const ctx = createExecutionContext();
      const response = await worker.fetch(new Request("https://portal.test/api/sports/nfl/auto-ledger", { headers:auth }), testEnv(), ctx);
      await waitOnExecutionContext(ctx);
      return response.json() as Promise<any>;
    };
    expect((await ledger()).entries[0].providerFinal).toMatchObject({ eventId:"event_1", homeScore:24, awayScore:21, result:"W" });
    vi.setSystemTime(new Date("2031-12-08T12:00:00Z"));
    scorePayload = [{ ...scores[0], completed:false, scores:null, last_update:"2031-12-08T12:00:00Z" }];
    await runOddsProvider(testEnv());
    expect((await ledger()).entries[0].providerFinal).toBeNull();
    vi.setSystemTime(new Date("2031-12-08T18:00:00Z"));
    scorePayload = [scores[0], { ...scores[0], id:"event_2" }];
    await runOddsProvider(testEnv());
    expect((await ledger()).entries[0].providerFinal).toBeNull(); // Multiple plausible events must not be guessed.
  });
  it("dispatches the provider on the six-hour scheduled interval only when enabled", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2031-12-31T23:30:00Z"));
    const fetcher = vi.spyOn(globalThis,"fetch").mockImplementation(async (url) => {
      if (String(url).includes("api.github.com")) return new Response("unavailable", { status:503 });
      return new Response(JSON.stringify(String(url).includes("/odds/") ? odds : scores));
    });
    const run = async (at: number, enabled: boolean) => {
      const ctx = createExecutionContext();
      await worker.scheduled({ scheduledTime:at, cron:"* * * * *", noRetry() {} } as ScheduledController,
        { ...testEnv(), NFL_AUTO_LEDGER_ENABLED: enabled ? "true" : "false" }, ctx);
      await waitOnExecutionContext(ctx);
    };
    await run(Date.parse("2031-12-31T23:31:00Z"), true);
    await run(Date.parse("2031-12-31T23:30:00Z"), false);
    expect(fetcher).not.toHaveBeenCalled();
    await run(Date.parse("2031-12-31T23:30:00Z"), true);
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("api.the-odds-api.com"))).toHaveLength(2);
  });
  it("stops before exceeding its monthly budget", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2031-11-30T18:00:00Z"));
    await bindings.DB.batch(Array.from({ length: 150 }, (_,i) => bindings.DB.prepare("INSERT INTO sports_odds_runs(slot,reserved_credits,attempted_at) VALUES(?,?,?)").bind(`2031-11-test-${i}`,3,"2031-11-01T00:00:00.000Z")));
    const fetcher = vi.spyOn(globalThis,"fetch");
    await runOddsProvider(testEnv());
    expect(fetcher).not.toHaveBeenCalled();
  });
});
