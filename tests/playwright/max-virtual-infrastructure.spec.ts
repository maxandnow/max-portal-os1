import { expect, test } from "./fixtures";

test("compares capacity and demand locally and clears stale results", async ({ page, baseURL }) => {
  await page.goto(new URL("/portal/max-sim", baseURL).toString());
  const lab = page.getByRole("region", { name: "Capacity and demand" });
  await lab.getByLabel("Capacity", { exact: true }).fill("100");
  await lab.getByLabel("Demand", { exact: true }).fill("90");
  await lab.getByLabel("Reserve (%)").fill("20");
  const mutations: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") mutations.push(request.url()); });
  await lab.getByRole("button", { name: "Run infrastructure scenario" }).click();
  await expect(lab.locator("p").filter({ hasText: /^Available capacity:/ })).toContainText("80");
  await expect(lab.getByText("Unmet demand:")).toContainText("10");
  await expect(lab.getByText(/Replay verified/)).toBeVisible();
  await lab.getByLabel("Demand", { exact: true }).fill("20");
  await expect(lab.getByRole("heading", { name: "Infrastructure scenario results" })).toHaveCount(0);
  await lab.getByRole("button", { name: "Run infrastructure scenario" }).click();
  await expect(lab.getByText("Unmet demand:")).toContainText("0");
  await expect(lab.getByText("Unused available capacity:")).toContainText("60");
  expect(mutations).toEqual([]);
});
