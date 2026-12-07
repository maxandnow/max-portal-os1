import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appendPredictionJsonl, verifyPredictionJsonl } from "../../scripts/sports-ledger-jsonl.mjs";

const prediction = { predictionId: "p1", timestampUtc: "2026-01-01T00:00:00.000Z", sport: "NFL", eventId: "synthetic",
  eventName: "Synthetic game", kickoffUtc: "2099-01-01T00:00:00.000Z", market: "ATS", prediction: "A +3", lineAtPrediction: 3,
  confidence: 0.5, engine: "fixture", engineVersion: "1", units: 1 };

test("JSONL append validates history, retains links across reopen and fails closed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "blue-ledger-"));
  const path = join(directory, "predictions.jsonl");
  try {
    const first = await appendPredictionJsonl(path, prediction);
    const second = await appendPredictionJsonl(path, { ...prediction, predictionId: "p2" }, first.recordHash);
    assert.deepEqual(await verifyPredictionJsonl(path, second.recordHash), { valid: true, head: second.recordHash, count: 2 });
    await assert.rejects(appendPredictionJsonl(path, prediction), /already exists/);
    await assert.rejects(appendPredictionJsonl(path, { ...prediction, predictionId: "late", kickoffUtc: "2026-01-02T00:00:00.000Z" }), /before.*kickoff/);
    await writeFile(`${path}.lock`, "held");
    await assert.rejects(appendPredictionJsonl(path, { ...prediction, predictionId: "p3" }), /EEXIST/);
    await rm(`${path}.lock`);
    const before = await readFile(path, "utf8");
    await writeFile(path, before.replace('"prediction":"A +3"', '"prediction":"B -3"'));
    assert.equal((await verifyPredictionJsonl(path, second.recordHash)).valid, false);
    await assert.rejects(appendPredictionJsonl(path, { ...prediction, predictionId: "p3" }), /verification failed/);
    await writeFile(path, before.slice(0, -1));
    await assert.rejects(verifyPredictionJsonl(path), /Incomplete ledger line/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
