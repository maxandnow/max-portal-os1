import { expect, test } from "./fixtures";

test("opens MAX-GAMES from Mission Control and BEEMAX and reaches existing tools", async ({ page, baseURL }) => {
  await page.goto(new URL("/portal/mission-control", baseURL).toString());
  await page.getByRole("navigation", { name: "Ecosystem workspaces" }).getByRole("link", { name: "MAX-GAMES" }).click();
  await expect(page).toHaveURL(/\/portal\/domains\/max-games$/);
  await expect(page.getByRole("heading", { name: /Create games/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Work with ICVs" })).toBeVisible();
  await expect(page.getByText(/Starting work requires configured services and Governor review/)).toBeVisible();
  await page.getByRole("region", { name: "Work with ICVs" }).getByRole("link", { name: /Open Mission Control/ }).click();
  await expect(page).toHaveURL(/\/portal\/mission-control$/);
  await page.goto(new URL("/portal/domains/max-games", baseURL).toString());
  await expect(page.getByRole("region", { name: "Beacon Run" })).toBeVisible();
  await expect(page.getByText(/Build and QA need a connected executor/)).toBeVisible();
  await page.getByRole("article").filter({ hasText: "Product Factory" }).getByRole("link", { name: /Open Product Factory/ }).click();
  await expect(page).toHaveURL(/\/portal\/factory$/);
  await expect(page.getByRole("heading", { name: /From idea to impact/ })).toBeVisible();
  await page.goto(new URL("/portal/domains/max-games", baseURL).toString());
  await expect(page.getByRole("link", { name: /Open division centre/ })).toHaveAttribute("href", "/portal/divisions/max-games");
  await page.getByRole("link", { name: /Open scenario lab/ }).click();
  await expect(page).toHaveURL(/\/portal\/max-sim$/);
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  await page.getByLabel("Ask BEEMAX").fill("Open MAX-GAMES");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/portal\/domains\/max-games$/);
  await page.getByRole("link", { name: /Open sports workspace/ }).click();
  await expect(page).toHaveURL(/\/portal\/domains\/max-sports$/);
});
