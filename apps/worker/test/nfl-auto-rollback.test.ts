import { applyD1Migrations, env } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { expect, it } from "vitest";
import type { Env } from "../src/types";

const bindings = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[]; TEST_ROLLBACKS: Record<string, string> };
it("rolls back an empty automatic ledger without removing the manual ledger, then reapplies it", async () => {
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  await bindings.DB.exec(bindings.TEST_ROLLBACKS["0042_sports_auto_ledger"]!);
  expect(await bindings.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sports_auto_predictions'").first()).toBeNull();
  expect(await bindings.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sports_ats_predictions'").first()).toBeTruthy();
  await applyD1Migrations(bindings.DB, bindings.TEST_MIGRATIONS);
  expect(await bindings.DB.prepare("SELECT COUNT(*) AS n FROM sports_auto_predictions").first()).toEqual({ n: 0 });
});
