import { expect, test } from "./fixtures";

test("BEEMAX opens the directory when asked to show all pages and dashboard panels", async ({ page, baseURL }) => {
  let modelCalls = 0;
  await page.route("**/api/bemax/chat", (route) => { modelCalls++; return route.abort(); });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  await page.getByRole("textbox", { name: "Ask BEEMAX" }).fill("BEEMAX, show me all pages and dashboard panels");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/ecosystem#max-operations$/);
  const directory = page.getByRole("navigation", { name: "MAX operations" });
  await expect(directory).toBeFocused();
  for (const name of ["Dashboard", "Mission Control", "Governor console", "Runtime", "Operating manual"]) {
    await expect(directory.getByRole("link", { name, exact: true })).toBeVisible();
  }
  expect(modelCalls).toBe(0);
});

test("BEEMAX explains a workspace and links to the same first steps in the directory", async ({ page, baseURL }) => {
  let modelCalls = 0;
  await page.route("**/api/bemax/chat", (route) => { modelCalls++; return route.abort(); });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  const question = hud.getByRole("textbox", { name: "Ask BEEMAX" });
  const send = hud.getByRole("button", { name: "Send", exact: true });
  await question.fill("What does Mission Control do?");
  await send.click();
  await expect(hud.getByRole("log")).toContainText("Supervise projects and workflows");
  await expect(hud.getByRole("link", { name: "Open Mission Control" })).toHaveAttribute("href", "/portal/mission-control");
  await question.fill("How do I work inside it?");
  await send.click();
  await expect(hud.getByRole("log")).toContainText("Mission Control — start here: Open a project");
  await question.fill("How do I use the Dashboard?");
  await send.click();
  await expect(hud.getByRole("log")).toContainText("Node Health labels are illustrative, not live monitoring");
  const guideLink = hud.getByRole("link", { name: "Read workspace guide" }).last();
  await expect(guideLink).toHaveAttribute("href", "/portal/ecosystem#workspace-dashboard");
  await guideLink.click();
  const dashboard = page.locator("#workspace-dashboard");
  await expect(dashboard).toBeFocused();
  await expect(dashboard).toContainText("Start here: Read the recorded dashboard cards");
  await expect(dashboard.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("href", "/portal/dashboard");
  expect(modelCalls).toBe(0);
});

test("the Command Center links workspaces and operates the ICV registry", async ({ page, baseURL }) => {
  await page.goto(new URL("/portal/ecosystem", baseURL).toString());
  await expect(page.getByRole("heading", { name: "MAX Command Center" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "MAX operations" });
  await expect(nav.getByRole("link", { name: "Mission Control" })).toHaveAttribute("href", "/portal/mission-control");
  await expect(nav.getByRole("link", { name: "MAX Architecture" })).toHaveAttribute("href", "/beemax/architect");
  await nav.getByRole("link", { name: "Spatial HUD and video" }).click();
  await expect(page.getByRole("main", { name: "Portal spatial HUD" })).toBeVisible();
  await page.getByRole("link", { name: "MAX Command Center" }).click();
  await expect(page).toHaveURL(/\/portal\/ecosystem$/);

  await page.getByText("Ask BEEMAX", { exact: true }).click();
  const assistant = page.getByRole("region", { name: "BEEMAX command surface" });
  await assistant.getByRole("textbox", { name: "Ask BEEMAX" }).fill("What is Umbrella?");
  await assistant.getByRole("button", { name: "Send" }).click();
  await expect(assistant.getByRole("log")).toContainText("governance layer across your MAX ecosystem");

  await page.getByText("Manage ICVs", { exact: true }).click();
  const registry = page.getByRole("region", { name: "ICV registry controls" });
  await registry.getByRole("button", { name: "Register ICV" }).click();
  const form = registry.getByRole("form", { name: "Register ICV" });
  const id = `000-command-check-${Date.now()}`;
  await form.getByLabel("ICV ID").fill(id);
  await form.getByLabel("Name").fill(id);
  await form.getByLabel("Role").fill("test");
  await form.getByLabel("Domain").fill("synthetic");
  await form.getByRole("button", { name: "Save registration" }).click();

  const row = registry.getByRole("listitem").filter({ hasText: id });
  const activate = row.getByRole("button", { name: "Activate", exact: true });
  await expect(row).toContainText("inactive");
  await expect(activate).toBeDisabled();
  await row.getByRole("button", { name: "Edit registration" }).click();
  const edit = registry.getByRole("form", { name: "Edit ICV registration" });
  await edit.getByLabel("Supervisor").fill("synthetic-governor");
  await edit.getByRole("button", { name: "Save registration" }).click();
  await activate.click();
  await expect(row).toContainText(" · active");
  await row.getByRole("button", { name: "Suspend" }).click();
  await expect(row).toContainText(" · suspended");
  await row.getByRole("button", { name: "Archive", exact: true }).click();
  await row.getByRole("button", { name: "Confirm archive" }).click();
  await expect(row).toContainText(" · archived");
  await expect(row.getByRole("button")).toHaveCount(0);
});
