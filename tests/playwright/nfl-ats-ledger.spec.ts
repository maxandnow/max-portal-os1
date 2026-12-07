import { expect, test } from "./fixtures";

test("records an explicitly selected ATS pick and opens the owner ledger", async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date("2026-12-06T17:30:00.000Z") });
  const sourceUpdatedAt = "2026-12-06T17:29:00.000Z";
  const prediction = { id: "00000000-0000-4000-8000-000000000001", sequence: 1, previousHash: "0".repeat(64),
    recordHash: "a".repeat(64), gameId: "2026_GAME", gameDate: "2026-12-06", kickoffUtc: "2026-12-06T18:00:00.000Z",
    homeTeam: "DDD", awayTeam: "CCC", side: "home", pickTeam: "DDD", line: 6.5, confidence: 0.6, confidenceSource: "user", units: 1,
    model: "nfl-elo-margin-baseline@0.1.0", projectedHomeMargin: 2, sourceUrl: "https://example.org/source",
    sourceUpdatedAt, sourceTextSha256: "b".repeat(64), recordedAt: "2026-12-06T17:30:00.000Z" };
  let posted: Record<string, unknown> | undefined, key = "";
  await page.route("**/api/sports/nfl/today", route => route.fulfill({ json: { model: "nfl-elo-baseline@0.1.0", dateEt: "2026-12-06", fetchedAt: "2026-12-06T17:30:00.000Z", sourceUpdatedAt, stale: false, enoughHistory: true,
    source: { name: "Synthetic source", url: "https://example.org/source", licenseUrl: "https://example.org/license" }, backtests: [],
    ats: { model: prediction.model, enoughHistory: true, picks: [{ gameId: prediction.gameId, home: "DDD", away: "CCC", side: "home", team: "DDD", line: 6.5, projectedHomeMargin: 2, homeSpread: 6.5 }, { gameId: "2026_SECOND", home: "FFF", away: "EEE", side: "home", team: "FFF", line: 3, projectedHomeMargin: 1, homeSpread: 3 }],
      backtests: [{ season: 2024, games: 285, wins: 135, losses: 146, pushes: 4 }, { season: 2025, games: 285, wins: 139, losses: 145, pushes: 1 }] },
    slate: [{ id: prediction.gameId, season: 2026, dateEt: "2026-12-06", timeEt: "13:00", type: "REG", home: "DDD", away: "CCC", neutral: false, homeScore: null, awayScore: null, homeSpread: 6.5, homeMoneyline: 250, awayMoneyline: -300, started: false, homeWinProbability: 0.4 }, { id: "2026_SECOND", season: 2026, dateEt: "2026-12-06", timeEt: "13:00", type: "REG", home: "FFF", away: "EEE", neutral: false, homeScore: null, awayScore: null, homeSpread: 3, homeMoneyline: 150, awayMoneyline: -180, started: false, homeWinProbability: 0.4 }] } }));
  await page.route("**/api/sports/nfl/ledger/predictions", async route => {
    posted = route.request().postDataJSON() as Record<string, unknown>; key = route.request().headers()["idempotency-key"] ?? "";
    await route.fulfill({ status: 201, json: { prediction, replayed: false } });
  });
  await page.route("**/api/sports/nfl/ledger", route => route.fulfill({ json: { entries: posted ? [{ prediction, settlement: null }] : [], nextCursor: null } }));
  let sourceHasScore = false;
  await page.route("**/api/sports/nfl/auto-ledger", route => route.fulfill({ json: {
    entries: [{ prediction, observation: sourceHasScore ? { homeScore: 24, awayScore: 21, sourceUpdatedAt } : null, provisionalResult: sourceHasScore ? "W" : null }],
    modelSummaries: [{ model: prediction.model, recorded: 1, awaitingScore: sourceHasScore ? 0 : 1,
      wins: sourceHasScore ? 1 : 0, losses: 0, pushes: 0, winRate: sourceHasScore ? 1 : null }],
    status: { lastAttempt: sourceUpdatedAt, lastSuccess: sourceUpdatedAt, error: null } } }));
  await page.goto(new URL("/portal/domains/max-sports", baseURL).toString());
  const panel = page.getByRole("region", { name: "Today's NFL slate" });
  await expect(panel.getByText("CCC at DDD · 13:00 ET")).toBeVisible();
  await expect(panel.getByText(/135 W \/ 146 L/).first()).toBeVisible();
  const firstGame = panel.locator("details").filter({ hasText: "CCC at DDD · 13:00 ET" });
  await firstGame.getByLabel("Your confidence (0–1)").fill("0.6");
  await firstGame.getByLabel("Target-profit units").fill("2");
  const secondGame = panel.locator("details").filter({ hasText: "EEE at FFF · 13:00 ET" });
  await expect(secondGame.getByLabel("Your confidence (0–1)")).toHaveValue("");
  await expect(secondGame.getByLabel("Target-profit units")).toHaveValue("1");
  await firstGame.getByRole("button", { name: "Record ATS pick" }).click();
  await expect(panel.getByText("Prediction recorded in your ledger.")).toBeVisible();
  expect(posted).toMatchObject({ gameId: "2026_GAME", team: "DDD", line: 6.5, confidence: 0.6, units: 2, sourceUpdatedAt });
  expect(key).toMatch(/^[a-f0-9-]{36}$/);
  const ledger = panel.getByRole("region", { name: "ATS prediction ledger" });
  const autoLedger = panel.getByRole("region", { name: "Automatic NFL model ledger" });
  await expect(autoLedger.getByRole("heading", { name: /CCC at DDD · DDD \+6.5/ })).toBeVisible();
  await expect(autoLedger.getByText(/confidence: unavailable · closing line: unavailable/)).toBeVisible();
  await expect(autoLedger.getByText(/1 awaiting score/)).toBeVisible();
  sourceHasScore = true;
  await page.clock.fastForward("01:00");
  await expect(autoLedger.getByText(/1 W \/ 0 L \/ 0 P · Win rate: 100.0%/)).toBeVisible();
  await expect(autoLedger.getByText(/Scores may be in progress or corrected/)).toBeVisible();
  await ledger.getByRole("button", { name: "Open ATS ledger" }).click();
  await expect(ledger.getByRole("heading", { name: /CCC at DDD · DDD \+6.5/ })).toBeVisible();
  await expect(ledger.getByText(/Source text SHA-256/)).toBeVisible();
  await expect(ledger.getByText(/^Owner-scoped records\./)).toContainText("not independently verified");
});

test("records a manually sourced settlement and exposes correction inputs", async ({ page, baseURL }) => {
  const prediction = { id: "00000000-0000-4000-8000-000000000002", sequence: 1, previousHash: "0".repeat(64), recordHash: "a".repeat(64), gameId: "OLD", gameDate: "2026-12-05",
    kickoffUtc: "2026-12-05T18:00:00.000Z", homeTeam: "DDD", awayTeam: "CCC", side: "home", pickTeam: "DDD", line: -3, confidence: 0.6, confidenceSource: "user", units: 1,
    model: "nfl-elo-margin-baseline@0.1.0", projectedHomeMargin: 4, sourceUrl: "https://example.org/source",
    sourceUpdatedAt: "2026-12-05T17:30:00.000Z", sourceTextSha256: "b".repeat(64), recordedAt: "2026-12-05T17:40:00.000Z" };
  let settlement: Record<string, unknown> | null = null;
  await page.route("**/api/sports/nfl/ledger", route => route.fulfill({ json: { entries: [{ prediction, settlement }], nextCursor: null } }));
  await page.route("**/api/sports/nfl/ledger/predictions/*/settle", async route => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    expect(body).toMatchObject({ homeScore: 24, awayScore: 21, closingLine: -4.5, closingLineSourceUrl: "https://example.org/line", sourceUrl: "https://example.org/final" });
    settlement = { id: "00000000-0000-4000-8000-000000000003", predictionId: prediction.id, revision: 1, supersedesId: null, correctionReason: null, result: "P", recordedAt: "2026-12-06T01:00:00.000Z", ...body };
    await route.fulfill({ status: 201, json: { settlement, replayed: false } });
  });
  await page.goto(new URL("/portal/domains/max-sports", baseURL).toString());
  const ledger = page.getByRole("region", { name: "ATS prediction ledger" });
  await ledger.getByRole("button", { name: "Open ATS ledger" }).click();
  await ledger.getByText("Record final score", { exact: true }).click();
  await ledger.getByLabel("DDD final score").fill("24");
  await ledger.getByLabel("CCC final score").fill("21");
  await ledger.getByLabel("DDD closing spread (signed)").fill("-4.5");
  await ledger.getByLabel("Closing line source URL").fill("https://example.org/line");
  await ledger.getByLabel("Game end (your timezone)").fill("2026-12-05T22:00");
  await ledger.getByLabel("Final score source URL").fill("https://example.org/final");
  await ledger.getByRole("button", { name: "Record settlement" }).click();
  await expect(ledger.getByText(/Manual result: P/)).toBeVisible();
  await expect(ledger.getByText(/CLV \+1.5 points/)).toBeVisible();
  await expect(ledger.getByText(/Illustrative fixed/)).toBeVisible();
  await expect(ledger.getByText("Correct reported settlement")).toBeVisible();
});
