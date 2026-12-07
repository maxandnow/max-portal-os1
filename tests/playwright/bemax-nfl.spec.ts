import { expect, test } from "./fixtures";

test("shows and restores NFL study attribution", async ({ page, baseURL }) => {
  const conversation = { id: "nfl-study", title: "NFL study", createdAt: "2026-12-06T10:00:00Z", updatedAt: "2026-12-06T10:00:00Z" };
  const sources = [{ id: "nfl-rulebook-2026", title: "NFL 2026 Rulebook", url: "https://operations.nfl.com/rules-officiating/2026-nfl-rulebook/", edition: "2026", reviewedAt: "2026-12-06" }];
  const history: unknown[] = [];
  await page.route("**/api/bemax/conversations**", route => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/messages") ? history : [conversation] }));
  await page.route("**/api/bemax/memory**", route => route.fulfill({ json: [] }));
  await page.route("**/api/bemax/chat", async route => {
    const body = route.request().postDataJSON() as { message: string; webSearch?: boolean };
    expect(body.webSearch).toBeUndefined();
    history.push({ id: "user", role: "user", content: body.message }, { id: "answer", role: "assistant", content: "Synthetic rules answer", metadata: { studySources: sources } });
    await route.fulfill({ json: { response: "Synthetic rules answer", confidence: 0, memoriesUsed: [], studySources: sources } });
  });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  await expect(hud.getByText("Conversation ready")).toBeVisible();
  await hud.getByLabel("Ask BEEMAX").fill("Teach me NFL basics");
  await hud.getByRole("button", { name: "Send" }).click();
  const response = hud.getByRole("region", { name: "BEEMAX response" });
  await expect(response.getByRole("link", { name: "NFL 2026 Rulebook" })).toHaveAttribute("href", sources[0]!.url);
  await expect(response.getByText("Curated reference, not a live search or model training.")).toBeVisible();
  await page.reload();
  await hud.getByText("Study material provided", { exact: true }).click();
  await expect(hud.getByRole("link", { name: "NFL 2026 Rulebook" })).toBeVisible();
});
