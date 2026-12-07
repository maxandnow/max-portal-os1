import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { parseScheduleCsv } from "../src/nfl-slate";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[] };
const headers = { Authorization: "Bearer synthetic-test-token", Origin: "http://localhost:5173" };
const header = "game_id,season,game_type,gameday,gametime,home_team,away_team,home_score,away_score,location,spread_line,home_moneyline,away_moneyline,stadium";
const csv = [header, '2025_01_AAA_BBB,2025,REG,2025-09-01,13:00,BBB,AAA,20,17,Home,3,-150,130,"Example, Stadium"',
  "2026_13_CCC_DDD,2026,REG,2026-12-06,13:00,DDD,CCC,,,Home,-6.5,250,-300,Example"].join("\r\n");
async function call(auth = true) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request("https://portal.test/api/sports/nfl/today", { headers: auth ? headers : {} }), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}
beforeAll(async () => { await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("NFL slate source boundary", () => {
  it("parses quoted CSV and preserves the signed home spread convention", () => {
    expect(parseScheduleCsv(csv)).toHaveLength(2);
    expect(parseScheduleCsv(csv)[1]).toMatchObject({ home: "DDD", away: "CCC", homeSpread: 6.5, homeMoneyline: 250 });
    expect(() => parseScheduleCsv(csv + "\n2026_13_CCC_DDD,2026,REG,2026-12-06,13:00,DDD,CCC,,,Home,-6.5,250,-300,Example")).toThrow(/Invalid schedule/);
    expect(() => parseScheduleCsv(header + '\n"unterminated')).toThrow(/Incomplete/);
  });
  it("requires staff before contacting the source and returns an attributed slate", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-06T17:45:00.000Z"));
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => String(url).endsWith("/tags/schedules")
      ? Response.json({ assets: [{ name: "games.csv", id: 123, updated_at: "2026-12-06T17:44:00Z" }] })
      : new Response(csv));
    expect((await call(false)).status).toBe(401); expect(fetcher).not.toHaveBeenCalled();
    const response = await call(); expect(response.status).toBe(200);
    const body = await response.json() as { slate: Array<{ homeSpread: number | null; homeWinProbability: number | null }>; stale: boolean; source: { name: string } };
    expect(body.stale).toBe(false);
    expect(body.source.name).toContain("nflverse");
    expect(body.slate[0]).toMatchObject({ homeSpread: 6.5, homeWinProbability: null });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[1]![0])).toBe("https://api.github.com/repos/nflverse/nflverse-data/releases/assets/123");
  });
  it("withholds stale market data and fails closed on invalid sources", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-06T17:45:00.000Z"));
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => String(url).endsWith("/tags/schedules")
      ? Response.json({ assets: [{ name: "games.csv", id: 123, updated_at: "2026-12-06T17:00:00Z" }] })
      : new Response(csv));
    const body = await (await call()).json() as { stale: boolean; slate: Array<{ homeSpread: number | null; homeMoneyline: number | null }> };
    expect(body.stale).toBe(true); expect(body.slate[0]).toMatchObject({ homeSpread: null, homeMoneyline: null });
    fetcher.mockResolvedValue(Response.json({ assets: [{ name: "games.csv", id: "http://evil", updated_at: "2026-12-06T17:44:00Z" }] }));
    expect((await call()).status).toBe(503);
  });
});
