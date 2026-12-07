import { expect, test } from "./fixtures";

test("plays a complete Beacon Run with buttons and keyboard", async ({ page, baseURL }) => {
  await page.goto(new URL("/portal/domains/max-games", baseURL).toString());
  const game = page.getByRole("region", { name: "Beacon Run" });
  const board = game.getByRole("application", { name: /Beacon Run board/ });
  await expect(game.getByText("24 moves left")).toBeVisible();
  await board.focus();
  await page.keyboard.press("ArrowRight");
  for (let i=0;i<3;i++) await game.getByRole("button", { name:"Move east" }).click();
  await expect(game.getByText("1 / 3 beacons")).toBeVisible();
  for (let i=0;i<4;i++) await game.getByRole("button", { name:"Move south" }).click();
  for (let i=0;i<4;i++) await game.getByRole("button", { name:"Move west" }).click();
  await expect(game.getByText("3 / 3 beacons")).toBeVisible();
  for (let i=0;i<4;i++) await game.getByRole("button", { name:"Move north" }).click();
  await expect(game.getByText("All beacons collected. You made it back to base!")).toBeVisible();
  await expect(game.getByRole("button", { name:"Move north" })).toBeDisabled();
  await game.getByRole("button", { name:"Start a new run" }).click();
  await expect(game.getByText("24 moves left")).toBeVisible();
});
