import { expect, test } from "./fixtures";

test("shows a labeled source-backed slate and hides a game at kickoff", async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date("2026-12-06T17:59:00.000Z") });
  let calls = 0;
  await page.route("**/api/sports/nfl/today", async (route) => {
    calls++;
    await route.fulfill({ json: { model: "nfl-elo-baseline@0.1.0", dateEt: "2026-12-06", fetchedAt: "2026-12-06T17:59:00.000Z",
      sourceUpdatedAt: "2026-12-06T17:58:00.000Z", stale: false, enoughHistory: true,
      source: { name: "Synthetic source", url: "https://example.org/source", licenseUrl: "https://example.org/license" },
      backtests: [{ season: 2024, games: 100, correct: 60, brier: 0.24, baselineBrier: 0.25 }, { season: 2025, games: 100, correct: 55, brier: 0.26, baselineBrier: 0.25 }],
      slate: [{ id: "game", season: 2026, dateEt: "2026-12-06", timeEt: "13:00", type: "REG", home: "DDD", away: "CCC",
        neutral: false, homeScore: null, awayScore: null, homeSpread: 6.5, homeMoneyline: 250, awayMoneyline: -300, started: false, homeWinProbability: 0.4 }] } });
  });
  await page.goto(new URL("/portal/domains/max-sports", baseURL).toString());
  const panel = page.getByRole("region", { name: "Today's NFL slate" });
  await expect(panel.getByRole("cell", { name: "CCC at DDD", exact: true })).toBeVisible();
  await expect(panel.getByRole("cell", { name: "40.0%" })).toBeVisible();
  await expect(panel.getByText("DDD +6.5")).toBeVisible();
  await expect(panel.getByText("Unavailable · no eligible pregame pick")).toBeVisible();
  await expect(panel.getByRole("link", { name: "Synthetic source" })).toHaveAttribute("href", "https://example.org/source");
  await expect(panel.getByText(/Recording a pick does not place a bet/)).toBeVisible();
  await page.clock.fastForward(70_000);
  await expect(panel.getByText("40.0%", { exact: true })).toHaveCount(0);
  await expect(panel.getByRole("cell", { name: "Started" })).toHaveCount(3);
  expect(calls).toBe(1);
  await page.clock.fastForward(540_000);
  await expect.poll(() => calls).toBe(2);
});

test("opens today's slate by typing or speaking the command and shares a selected game separately", async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult?: (event: { results: unknown[] }) => void;
      onend?: () => void;
      start() {
        this.onresult?.({ results: [{ isFinal: true, 0: { transcript: "BEEMAX, pull up today's NFL slate" } }] });
        this.onend?.();
      }
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: FakeRecognition });
  });
  await page.clock.install({ time: new Date("2026-12-06T17:30:00.000Z") });
  const conversation = { id: "slate", title: "Slate", createdAt: "2026-12-06T10:00:00Z", updatedAt: "2026-12-06T10:00:00Z" };
  await page.route("**/api/bemax/conversations**", route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/messages") ? [] : [conversation] }));
  await page.route("**/api/bemax/memory**", route => route.fulfill({ json: [] }));
  let prompt = "";
  await page.route("**/api/bemax/chat", async route => {
    const body = route.request().postDataJSON() as { message: string; webSearch?: boolean };
    expect(body.webSearch).toBeUndefined(); prompt = body.message;
    await route.fulfill({ json: { response: "Synthetic matchup answer", confidence: 0, memoriesUsed: [] } });
  });
  let slateLoads = 0;
  await page.route("**/api/sports/nfl/today", route => {
    slateLoads++;
    return route.fulfill({ json: { model: "nfl-elo-baseline@0.1.0", dateEt: "2026-12-06", fetchedAt: "2026-12-06T17:30:00.000Z", sourceUpdatedAt: "2026-12-06T17:29:00.000Z", stale: false, enoughHistory: true,
    source: { name: "Synthetic source", url: "https://example.org/source", licenseUrl: "https://example.org/license" }, backtests: [],
    slate: [{ id: "game", season: 2026, dateEt: "2026-12-06", timeEt: "13:00", type: "REG", home: "DDD", away: "CCC", neutral: false, homeScore: null, awayScore: null, homeSpread: 6.5, homeMoneyline: 250, awayMoneyline: -300, started: false, homeWinProbability: 0.4 }] } });
  });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  await expect(hud.getByText("Conversation ready")).toBeVisible();
  const panel = hud.getByRole("region", { name: "Today's NFL slate" });
  await expect(panel.getByText("CCC at DDD · 13:00 ET")).toBeVisible();
  await hud.getByRole("button", { name: "Close NFL slate" }).click();
  await expect(panel).toHaveCount(0);
  await hud.getByLabel("Ask BEEMAX").fill("BBEAMX PUKLL UP TODAYS NFL SLATE");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(panel.getByRole("heading", { name: "Today's NFL slate" })).toBeInViewport();
  await expect(panel.getByText("CCC at DDD · 13:00 ET")).toBeVisible();
  const beforeVoice = slateLoads;
  await hud.getByRole("button", { name: "Speak", exact: true }).click();
  await expect.poll(() => slateLoads).toBe(beforeVoice + 1);
  await expect(panel.getByRole("heading", { name: "Today's NFL slate" })).toBeInViewport();
  expect(prompt).toBe("");
  await panel.getByRole("button", { name: "Ask BEEMAX about this game" }).click();
  await expect(hud.getByText("Synthetic matchup answer").first()).toBeVisible();
  expect(prompt).toContain("CCC at DDD");
  expect(prompt).toContain("not an ATS pick");
  await hud.getByRole("button", { name: "Open video player" }).click();
  await expect(hud.getByRole("region", { name: "Video link player" })).toBeVisible();
});
