import { applyD1Migrations, env } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { expect, it } from "vitest";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_ROLLBACKS: Record<string, string> };
it("rolls back an empty provider feed without removing automatic predictions, then reapplies it", async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  await bindings.DB.exec(bindings.TEST_ROLLBACKS["0043_sports_odds_provider"]!);
  expect(await bindings.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sports_odds_runs'").first()).toBeNull();
  expect(await bindings.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sports_auto_predictions'").first()).toBeTruthy();
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  expect(await bindings.DB.prepare("SELECT COUNT(*) AS n FROM sports_odds_runs").first()).toEqual({ n: 0 });
});
