import { expect, test } from "./fixtures";

test("evaluates an artificial dataset locally without enabling a metric", async ({ page, baseURL }) => {
  let requests = 0;
  await page.route("**/api/bemax/chat", route => { requests++; return route.abort(); });
  await page.goto(new URL("/portal/domains/max-sports", baseURL).toString());
  const panel = page.getByRole("region", { name: "Test an NFL metric" });
  await expect(panel.getByText(/predictive weights remain zero/)).toBeVisible();
  await panel.getByRole("button", { name: "Load artificial example" }).click();
  await panel.getByRole("button", { name: "Evaluate metric" }).click();
  await expect(panel.getByRole("heading", { name: "Exploratory report" })).toBeVisible();
  await expect(panel.getByText(/^Measurement: Invented/)).toContainText("Artificial example; not NFL data");
  await expect(panel.getByText(/40 held-out games/)).toBeVisible();
  await expect(panel.getByText(/Predictive weight: 0/)).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Held-out calibration bins" })).toBeVisible();
  expect(requests).toBe(0);
  await panel.getByLabel("Dataset JSON").fill("{");
  await expect(panel.getByRole("heading", { name: "Exploratory report" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Evaluate metric" }).click();
  await expect(panel.getByRole("alert")).toContainText("valid JSON");
});
