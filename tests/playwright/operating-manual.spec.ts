import { expect, test } from "./fixtures";

test("BEEMAX explains the operating manual and opens the matching section", async ({ page, baseURL }) => {
  let chatCalls = 0;
  await page.route("**/api/bemax/chat", (route) => { chatCalls++; return route.abort(); });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  const question = hud.getByRole("textbox", { name: "Ask BEEMAX" });
  await question.fill("Can BEMAX explain questions on the Portal-OS1 and BEMAX OS operating manual to me?");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(hud.getByRole("log")).toContainText("The operating manual covers the Command Center");

  await question.fill("How do I activate an ICV?");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(hud.getByRole("log")).toContainText("assign its supervisor, and then select Activate");
  await expect(hud.getByRole("log")).toContainText("does not prove an executor is connected or running");
  await question.fill("What if it has no supervisor?");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(hud.getByRole("log")).toContainText("The ICV cannot be activated until a Governor assigns a supervisor");
  await expect(hud.getByRole("link", { name: "Read in the operating manual" }).last()).toHaveAttribute("href", "/portal/manual#manual-icvs");

  await question.fill("What about running a project?");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(hud.getByRole("log")).toContainText("Create MAX-GAMES project: Project Atlas");
  await question.fill("Who approves it?");
  await hud.getByRole("button", { name: "Send", exact: true }).click();
  await expect(hud.getByRole("log")).toContainText("A dependent step waits for that review");
  await expect(hud.getByRole("link", { name: "Read in the operating manual" }).last()).toHaveAttribute("href", "/portal/manual#manual-projects");

  await hud.locator('a[href="/portal/manual#manual-icvs"]').last().click();
  await expect(page).toHaveURL(/\/portal\/manual#manual-icvs$/);
  await expect(page.getByRole("heading", { name: "Operating manual", exact: true })).toBeVisible();
  const icvSection = page.locator("#manual-icvs");
  await expect(icvSection).toBeFocused();
  await icvSection.getByText("What if it has no supervisor?", { exact: true }).click();
  await expect(icvSection).toContainText("The ICV cannot be activated until a Governor assigns a supervisor");
  await expect(icvSection.getByRole("link", { name: "Open MAX Command Center" })).toHaveAttribute("href", "/portal/ecosystem");
  expect(chatCalls).toBe(0);
});
