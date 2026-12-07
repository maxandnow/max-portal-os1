import { applyD1Migrations, createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";
import { nflFoundations } from "../src/bemax/knowledge/nfl-foundations";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[] };
const model = "@cf/meta/llama-3.1-8b-instruct-fp8-fast";
const headers = { Authorization: "Bearer synthetic-test-token", Origin: "http://localhost:5173", "Content-Type": "application/json" };
const settings: Partial<Env> = { BEEMAX_REASONING_PROVIDER: "workers-ai", BEEMAX_REASONING_MODEL: model,
  BEEMAX_MAX_BILLED_USD: "0.00", BEEMAX_DAILY_FREE_NEURON_LIMIT: "9000",
  CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "synthetic-ai-token" };

beforeAll(async () => { await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS); });
afterEach(() => vi.restoreAllMocks());

async function call(path: string, method: string, body?: unknown) {
  const ctx = createExecutionContext();
  const result = await worker.fetch(new Request(`https://portal.test${path}`, {
    method, headers, ...(body ? { body: JSON.stringify(body) } : {}),
  }), { ...bindings, ...settings }, ctx);
  await waitOnExecutionContext(ctx);
  return result;
}

describe("NFL study material", () => {
  it("selects relevant edition-specific facts and avoids unrelated topics", () => {
    expect(nflFoundations("How does NFL scoring work?").facts).toEqual([
      expect.stringContaining("touchdown scores 6 points"),
    ]);
    expect(nflFoundations("Teach me NFL basics").facts).toHaveLength(3);
    expect(nflFoundations("Who won the NFL game today?").facts).toEqual([]);
    expect(nflFoundations("How does NBA scoring work?").facts).toEqual([]);
    expect(nflFoundations("And the downs?", [{ role: "user", content: "Teach me NFL basics" }]).facts).toEqual([
      expect.stringContaining("four charged scrimmage downs"),
    ]);
    expect(nflFoundations("What about NBA scoring?", [{ role: "user", content: "Teach me NFL basics" }]).facts).toEqual([]);
  });

  it("provides study material through authenticated chat and retains its source in history", async () => {
    const prompts: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      prompts.push(body.messages[0].content);
      return Response.json({ model, choices: [{ message: { content: "Synthetic answer" } }], usage: { prompt_tokens: 20, completion_tokens: 5 } });
    });
    const created = await call("/api/bemax/conversations", "POST", {});
    const { id } = await created.json() as { id: string };
    const response = await call("/api/bemax/chat", "POST", { conversationId: id, message: "How does NFL scoring work?" });
    expect(response.status).toBe(200);
    const answer = await response.json() as { studySources: Array<{ url: string; edition: string }> };
    expect(answer.studySources).toEqual([expect.objectContaining({ edition: "2026", url: "https://operations.nfl.com/rules-officiating/2026-nfl-rulebook/" })]);
    expect(prompts[0]).toContain("touchdown scores 6 points");
    expect(prompts[0]).toContain("not live data, historical evidence, a prediction");
    const history = await (await call(`/api/bemax/conversations/${id}/messages`, "GET")).json() as Array<{ role: string; metadata?: { studySources?: unknown } }>;
    expect(history.find((message) => message.role === "assistant")?.metadata?.studySources).toEqual(answer.studySources);
    expect((await call("/api/bemax/chat", "POST", { conversationId: id, message: "What about NBA scoring?" })).status).toBe(200);
    expect(prompts[1]).not.toContain("Curated NFL study material");
  });
});
