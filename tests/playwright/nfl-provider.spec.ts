import { expect, test } from "./fixtures";

test("shows provider status, snapshot and matched completed result without manual entry", async ({ page, baseURL }) => {
  await page.route("**/api/sports/nfl/today", route => route.fulfill({ json: { model:"demo", dateEt:"2031-12-07", fetchedAt:"2031-12-07T17:59:00Z", sourceUpdatedAt:"2031-12-07T17:59:00Z", stale:false, enoughHistory:false,
    source:{ name:"Synthetic", url:"https://example.org", licenseUrl:"https://example.org" }, backtests:[], slate:[] } }));
  const prediction = { id:"test", gameDate:"2031-12-07", awayTeam:"HOU", homeTeam:"PIT", pickTeam:"PIT", line:2.5, model:"test-model", sourceUrl:"https://example.org/", sourceUpdatedAt:"2031-12-07T17:59:00Z", preparedAt:"2031-12-07T18:00:00Z", recordHash:"a".repeat(64) };
  await page.route("**/api/sports/nfl/auto-ledger", route => route.fulfill({ json: { entries:[{ prediction, observation:null, provisionalResult:null,
    providerQuote:{ predictionId:"test", eventId:"event-1", bookmaker:"testbook", line:2.5, price:-110, marketUpdatedAt:"2031-12-07T17:59:00Z", observedAt:"2031-12-07T18:00:00Z" },
    providerFinal:{ eventId:"event-1", homeScore:24, awayScore:21, sourceUpdatedAt:"2031-12-08T04:20:00Z", observedAt:"2031-12-08T06:00:00Z", result:"W" } }], modelSummaries:[], status:null } }));
  await page.route("**/api/sports/nfl/provider", route => route.fulfill({ json:{ configured:true, sourceUrl:"https://the-odds-api.com/liveapi/guides/v4/", last:{ attemptedAt:"2031-12-08T06:00:00Z", finishedAt:"2031-12-08T06:00:02Z", error:null }, observations:[
    { kind:"score", observedAt:"2031-12-08T06:00:00Z", event:{ id:"event-1", awayTeam:"Houston Texans", homeTeam:"Pittsburgh Steelers", completed:true, awayScore:21, homeScore:24, sourceUpdatedAt:"2031-12-08T04:20:00Z" } },
    { kind:"odds", observedAt:"2031-12-07T18:00:00Z", event:{ id:"event-1", awayTeam:"Houston Texans", homeTeam:"Pittsburgh Steelers", bookmaker:"testbook", awayLine:-2.5, awayPrice:-110, homeLine:2.5, homePrice:-110, marketUpdatedAt:"2031-12-07T17:59:00Z" } },
  ] } }));
  await page.goto(new URL("/portal/domains/max-sports",baseURL).toString());
  const provider = page.getByRole("region", { name:"NFL scores and odds provider" });
  await expect(provider.getByText(/Provider reports final: 21–24/)).toBeVisible();
  await expect(provider.getByText(/Snapshot from testbook/)).toBeVisible();
  await expect(provider.getByText(/six hours/)).toBeVisible();
  const ledger = page.getByRole("region", { name:"Automatic NFL model ledger" });
  await expect(ledger.getByText(/Recorded provider quote: testbook · \+2.5 \(-110\)/)).toBeVisible();
  await expect(ledger.getByText(/Provider reports final: PIT 24–HOU 21 · ATS W/)).toBeVisible();
  await expect(ledger.getByText(/Not independently verified or settled/)).toBeVisible();
});
