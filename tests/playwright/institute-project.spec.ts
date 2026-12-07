import { expect, test } from "./fixtures";

test("BEEMAX starts the confirmed Institute investigation and opens it in Mission Control", async ({ page, baseURL }) => {
  const conversation = { id: "local", title: "Local", createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" };
  await page.route("**/api/bemax/conversations**", (route) => route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/messages") ? [] : [conversation] }));
  const posts: Array<{ name: string; module: string; steps: Array<{key: string}> }> = [];
  const starts: string[] = [];
  await page.route(/\/api\/projects(?:\/|\?|$)/, async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path.endsWith("/start")) {
      expect(path).toBe("/api/projects/institute-test/start");
      expect(request.headers()["idempotency-key"]).toMatch(/^bemax-start-/);
      expect(posts).toHaveLength(1);
      starts.push(path);
      return route.fulfill({ status: 202, json: { id: "institute-test", status: "queued" } });
    }
    if (request.method() === "POST") {
      posts.push(request.postDataJSON());
      return route.fulfill({ status: 201, json: { id: "institute-test", name: posts.at(-1)!.name, module: "max-institute", status: "queued" } });
    }
    const project = { id: "institute-test", name: posts[0]?.name ?? "", module: "max-institute", status: "queued", actor: "dev-bypass", factoryHandoff: null, steps: [], dependencies: [], events: [] };
    return route.fulfill({ json: path === "/api/projects" ? { items: posts.length ? [project] : [], hasMore: false, nextCursor: null } : project });
  });
  await page.goto(new URL("/portal/bemax", baseURL).toString());
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  await expect(hud.getByText("Conversation ready")).toBeVisible();
  await hud.getByLabel("Ask BEEMAX").fill("Create MAX-INSTITUTE project: MAX-Rosetta mapping");
  await hud.getByRole("button", { name: "Send" }).click();
  const confirmation = hud.getByRole("region", { name: "Confirm project" });
  await expect(confirmation.getByText(/definitions, mapping, a test plan/)).toBeVisible();
  expect(posts).toHaveLength(0);
  expect(starts).toHaveLength(0);
  await confirmation.getByRole("button", { name: "Create and start project", exact: true }).click();
  await expect(hud.getByText(/Portal accepted the start request/).first()).toBeVisible();
  expect(starts).toHaveLength(1);
  expect(posts[0]?.module).toBe("max-institute");
  expect(posts[0]?.steps.map((step) => step.key)).toEqual(["research", "definitions", "mapping", "test-plan", "review"]);
  await hud.getByRole("link", { name: "View project in Mission Control" }).click();
  const projects = page.locator("section").filter({ has: page.getByRole("heading", { name: "Projects", exact: true }) }).last();
  await expect(projects.getByRole("heading", { name: "MAX-Rosetta mapping · queued" })).toBeVisible();
  await projects.getByLabel("Domain").selectOption("max-institute");
  await expect(projects.getByText(/Every step requires Governor review/)).toBeVisible();
  await projects.getByLabel("Project objective").fill("Second investigation");
  await projects.getByRole("button", { name: "Create project", exact: true }).click();
  expect(posts[1]?.name).toBe("Second investigation");
  expect(posts[1]?.module).toBe("max-institute");
});

test("the Spatial HUD explains and opens Umbrella without calling the chat model", async ({ page, baseURL }) => {
  let chatCalls = 0;
  await page.route("**/api/bemax/chat", (route) => { chatCalls++; return route.abort(); });
  await page.goto(new URL("/hud", baseURL).toString());
  const switcher = page.getByRole("button", { name: "BEEMAX", exact: true });
  if (await switcher.isVisible()) await switcher.click();
  const hud = page.getByRole("region", { name: "BEEMAX command surface" });
  const prompt = hud.getByLabel("Ask BEEMAX");
  const send = hud.getByRole("button", { name: "Send" });
  await prompt.fill("What is Umbrella?");
  await send.click();
  await expect(hud.getByRole("log")).toContainText("Umbrella is the governance layer across your MAX ecosystem");
  await prompt.fill("SHOW ME UMBRELLA/");
  await send.click();
  await expect(page).toHaveURL(/\/portal\/ecosystem$/);
  await expect(page.getByRole("heading", { name: /^MAX Universe/ })).toBeVisible();
  expect(chatCalls).toBe(0);
});
