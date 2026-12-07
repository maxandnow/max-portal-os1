import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import worker from "../src/index";
import { sha256 } from "../src/access";
import { easternKickoffUtc } from "../src/nfl-ats-ledger";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_ROLLBACKS: Record<string,string>; TEST_OPENAPI: string };
const governor = { Authorization: "Bearer synthetic-test-token", Origin: "http://localhost:5173" };
const operator = { Authorization: "Bearer synthetic-operator-token", Origin: "http://localhost:5173" };
let secondEnv: Env;
beforeAll(async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  secondEnv = { ...bindings, STAFF_CREDENTIALS: JSON.stringify([{ id: "second-governor", role: "Governor", tokenSha256: await sha256("synthetic-second-governor") }]) };
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
async function call(path: string, init: RequestInit = {}, config: Env = bindings) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://portal.test${path}`, init), config, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}
function post(body: unknown, key: string, headers: Record<string,string> = governor) {
  return { method: "POST", headers: { ...headers, "Content-Type": "application/json", "Idempotency-Key": key }, body: JSON.stringify(body) };
}
function csvFor(date: string, year: number) {
  const header = "game_id,season,game_type,gameday,gametime,home_team,away_team,home_score,away_score,location,spread_line,home_moneyline,away_moneyline";
  const rows = [header];
  for (const [season, count] of [[2023, 210], [2024, 110], [2025, 110]] as const)
    for (let i = 0; i < count; i++) rows.push(`${season}_${i},${season},REG,${season}-${String(Math.floor(i/28)+1).padStart(2,"0")}-${String(i%28+1).padStart(2,"0")},13:00,HOME,AWAY,${i%3 ? 28:10},${i%3 ? 10:21},Home,3,-150,130`);
  rows.push(`${year}_TODAY,${year},REG,${date},23:00,HOME,AWAY,,,Home,3,-150,130`);
  rows.push(`${year}_OTHER,${year},REG,${date},23:00,HOME,AWAY,,,Home,2,-150,130`);
  return rows.join("\n");
}
describe("durable ATS ledger", () => {
  it("converts Eastern kickoff times and rejects ambiguous times", () => {
    expect(easternKickoffUtc("2026-12-06", "13:00")).toBe("2026-12-06T18:00:00.000Z");
    expect(easternKickoffUtc("2026-09-06", "13:00")).toBe("2026-09-06T17:00:00.000Z");
    expect(() => easternKickoffUtc("2026-11-01", "01:30")).toThrow(/Ambiguous/);
  });
  it("locks a source-matched pregame pick, replays retries, isolates owners and verifies its chain", async () => {
    const year = new Date().getUTCFullYear() + 1;
    const date = `${year}-12-06`, now = `${date}T18:05:00.000Z`, source = `${date}T18:04:00.000Z`;
    vi.useFakeTimers(); vi.setSystemTime(new Date(now));
    const send = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => String(url).endsWith("/tags/schedules")
      ? Response.json({ assets: [{ name: "games.csv", id: 123, updated_at: source }] }) : new Response(csvFor(date, year)));
    const slateResponse = await call("/api/sports/nfl/today", { headers: governor });
    const slate = await slateResponse.json() as { ats: { model: string; picks: Array<{ gameId: string; team: string; line: number }> }; sourceUpdatedAt: string };
    expect(slate.ats.picks).toHaveLength(2);
    const pick = slate.ats.picks[0]!;
    const body = { gameId: pick.gameId, team: pick.team, line: pick.line, confidence: 0.6, units: 1, model: slate.ats.model, sourceUpdatedAt: slate.sourceUpdatedAt };
    const noAuth = await call("/api/sports/nfl/ledger/predictions", post(body, "unauth-key", {}));
    expect(noAuth.status).toBe(401);
    expect((await call("/api/sports/nfl/ledger/predictions", post(body, "operator-key", operator))).status).toBe(403);
    expect((await call("/api/sports/nfl/ledger/predictions", post({ ...body, confidence: undefined }, "invalid-confidence"))).status).toBe(400);
    const concurrent = await Promise.all([call("/api/sports/nfl/ledger/predictions", post(body, "stable-key-1")), call("/api/sports/nfl/ledger/predictions", post(body, "stable-key-1"))]);
    expect(concurrent.map((response) => response.status).sort()).toEqual([200, 201]);
    const first = concurrent.find((response) => response.status === 201)!;
    const { prediction } = await first.json() as { prediction: { id: string; recordHash: string; sequence: number } };
    expect(prediction.sequence).toBe(1);
    expect(prediction.recordHash).toMatch(/^[a-f0-9]{64}$/);
    const beforeRetry = send.mock.calls.length;
    expect((await call("/api/sports/nfl/ledger/predictions", post(body, "stable-key-1"))).status).toBe(200);
    expect(send.mock.calls.length).toBe(beforeRetry);
    expect((await call("/api/sports/nfl/ledger/predictions", post({ ...body, units: 2 }, "stable-key-1"))).status).toBe(409);
    expect((await call("/api/sports/nfl/ledger/predictions", post(body, "another-key-1"))).status).toBe(409);
    const otherPick = slate.ats.picks[1]!;
    const second = await call("/api/sports/nfl/ledger/predictions", post({ ...body, gameId: otherPick.gameId, team: otherPick.team, line: otherPick.line }, "second-key-1"));
    expect(second.status).toBe(201);
    const secondBody = await second.json() as { prediction: { sequence: number; previousHash: string; recordHash: string } };
    expect(secondBody.prediction).toMatchObject({ sequence: 2, previousHash: prediction.recordHash });
    const mine = await (await call("/api/sports/nfl/ledger", { headers: governor })).json() as { entries: unknown[] };
    const others = await (await call("/api/sports/nfl/ledger", { headers: operator })).json() as { entries: unknown[] };
    expect(mine.entries).toHaveLength(2); expect(others.entries).toHaveLength(0);
    const spec = JSON.parse(bindings.TEST_OPENAPI) as { paths: Record<string, any>; components: unknown };
    const schema = spec.paths["/sports/nfl/ledger"].get.responses["200"].content["application/json"].schema;
    const validator = new Ajv2020({ strict: false }).compile({ ...schema, components: spec.components });
    expect(validator(mine), JSON.stringify(validator.errors)).toBe(true);
    expect(await (await call("/api/sports/nfl/ledger/verify", { headers: governor })).json()).toMatchObject({ valid: true, anchored: false, head: secondBody.prediction.recordHash });
    expect(await (await call(`/api/sports/nfl/ledger/verify?head=${secondBody.prediction.recordHash}`, { headers: governor })).json()).toMatchObject({ valid: true, anchored: true });
    expect(await (await call(`/api/sports/nfl/ledger/verify?head=${"f".repeat(64)}`, { headers: governor })).json()).toMatchObject({ valid: false, anchored: true });
    await expect(bindings.DB.prepare("UPDATE sports_ats_predictions SET line=0 WHERE id=?").bind(prediction.id).run()).rejects.toThrow();
    await expect(bindings.DB.prepare("DELETE FROM sports_ats_predictions WHERE id=?").bind(prediction.id).run()).rejects.toThrow();
    vi.setSystemTime(new Date(`${year}-12-07T04:01:00.000Z`));
    expect((await call("/api/sports/nfl/ledger/predictions", post(body, "late-key-001"))).status).toBe(409);
    expect((await call("/api/sports/nfl/ledger/predictions", post(body, "stable-key-1"))).status).toBe(200);
    await expect(bindings.DB.exec(bindings.TEST_ROLLBACKS["0041_sports_ats_ledger"]!)).rejects.toThrow();
  });
  it("appends manually sourced settlements and corrections without rewriting prior events", async () => {
    const owner = "second-governor", id = crypto.randomUUID(), now = Date.now(), kickoff = new Date(now - 4*3600000).toISOString();
    const finished = new Date(now - 3600000).toISOString(), recorded = new Date(now - 5*3600000).toISOString();
    await bindings.DB.prepare(`INSERT INTO sports_ats_predictions(id,owner_id,request_key,sequence,previous_hash,record_hash,game_id,game_date,kickoff_utc,home_team,away_team,side,pick_team,line,confidence,confidence_source,units,model,projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id,owner,"seed-key-001",1,"0".repeat(64),"a".repeat(64),"TEST_GAME","2024-01-01",kickoff,"HOME","AWAY","home","HOME",-3,0.6,"user",1,"test",4,"https://example.org/schedule",recorded,recorded,"b".repeat(64),recorded,recorded).run();
    const headers = { Authorization: "Bearer synthetic-second-governor", Origin: "http://localhost:5173" };
    const body = { homeScore: 24, awayScore: 21, closingLine: -4.5, closingLineSourceUrl: "https://example.org/line", gameEndedAt: finished, sourceUrl: "https://example.org/result" };
    const path = `/api/sports/nfl/ledger/predictions/${id}/settle`;
    const response = await call(path, post(body, "settle-key-1", headers), secondEnv);
    expect(response.status).toBe(201);
    const { settlement } = await response.json() as { settlement: { id: string; result: string } };
    expect(settlement.result).toBe("P");
    expect((await call(path, post({ ...body, closingLineSourceUrl: "https://example.org/line?secret=x" }, "invalid-line-source", headers), secondEnv)).status).toBe(400);
    expect((await call(path, post(body, "settle-key-1", headers), secondEnv)).status).toBe(200);
    expect((await call(path, post({ ...body, homeScore: 25 }, "settle-key-2", headers), secondEnv)).status).toBe(409);
    const corrected = { ...body, homeScore: 25, supersedesId: settlement.id, correctionReason: "Corrected final score" };
    expect((await call(path, post(corrected, "correct-key-1", headers), secondEnv)).status).toBe(201);
    const history = await (await call(`/api/sports/nfl/ledger/predictions/${id}/settlements`, { headers }, secondEnv)).json() as { events: Array<{ result: string }> };
    expect(history.events.map((item) => item.result)).toEqual(["P", "W"]);
    const spec = JSON.parse(bindings.TEST_OPENAPI) as { paths: Record<string, any>; components: unknown };
    const schema = spec.paths["/sports/nfl/ledger/predictions/{predictionId}/settlements"].get.responses["200"].content["application/json"].schema;
    const validator = new Ajv2020({ strict: false }).compile({ ...schema, components: spec.components });
    expect(validator(history), JSON.stringify(validator.errors)).toBe(true);
    await expect(bindings.DB.prepare("UPDATE sports_ats_settlements SET result='W' WHERE id=?").bind(settlement.id).run()).rejects.toThrow();
    expect((await call(`/api/sports/nfl/ledger/predictions/${id}/settlements`, { headers: governor })).status).toBe(404);
  });
});
