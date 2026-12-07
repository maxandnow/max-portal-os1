import { expect, test } from "./fixtures";

test("runs a local comparison and keeps the recorded scenario viewer available", async ({ page, baseURL }) => {
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "MAX-SIM" }).click();
  await expect(page).toHaveURL(/\/portal\/max-sim$/);
  const lab = page.getByRole("region", { name: "What-if lab" });
  await expect(lab.getByText("EXAMPLE MODEL")).toBeVisible();
  await lab.getByLabel("Option A success chance (%)").fill("0");
  await lab.getByLabel("Option B success chance (%)").fill("100");
  await lab.getByLabel("Number of trials").fill("100");
  const mutations: string[] = [];
  page.on("request", request => { if (request.method() !== "GET") mutations.push(request.url()); });
  await lab.getByRole("button", { name: "Run comparison" }).click();
  await expect(lab.getByText("0 successes · 0.0%", { exact: false })).toBeVisible();
  await expect(lab.getByText("100 successes · 100.0%", { exact: false })).toBeVisible();
  await expect(lab.getByText(/Replay verified/)).toBeVisible();
  await expect(lab.getByText(/BLUE run · max-sim-what-if@1\.0\.0 · Local browser/)).toBeVisible();
  await expect(lab.getByText(/including replay/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recorded game scenarios" })).toBeVisible();
  expect(mutations).toEqual([]);
});
