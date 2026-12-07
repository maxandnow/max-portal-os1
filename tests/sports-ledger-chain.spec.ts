import { describe, expect, it } from "vitest";
import { GENESIS_HASH, makePredictionChainEntry, verifyPredictionChain, type FrozenPrediction } from "../icvs/sports/ledger-chain";

const prediction: FrozenPrediction = { predictionId: "p1", timestampUtc: "2026-12-06T17:00:00.000Z", sport: "NFL",
  eventId: "synthetic", eventName: "Synthetic game", kickoffUtc: "2026-12-06T18:00:00.000Z", market: "ATS", prediction: "A +3",
  lineAtPrediction: 3, confidence: 0.5, engine: "fixture", engineVersion: "1", units: 1 };

describe("prediction hash chain", () => {
  it("links predictions using canonical fields regardless of input property order", async () => {
    const first = await makePredictionChainEntry(prediction, GENESIS_HASH, 1);
    const reordered = Object.fromEntries(Object.entries(prediction).reverse()) as unknown as FrozenPrediction;
    expect(await makePredictionChainEntry(reordered, GENESIS_HASH, 1)).toEqual(first);
    const second = await makePredictionChainEntry({ ...prediction, predictionId: "p2" }, first.recordHash, 2);
    expect(await verifyPredictionChain([first, second], second.recordHash)).toEqual({ valid: true, head: second.recordHash });
    expect(second.previousHash).toBe(first.recordHash);
  });
  it("rejects modified, reordered, duplicate and malformed entries", async () => {
    const first = await makePredictionChainEntry(prediction, GENESIS_HASH, 1);
    const second = await makePredictionChainEntry({ ...prediction, predictionId: "p2" }, first.recordHash, 2);
    const duplicate = await makePredictionChainEntry(prediction, first.recordHash, 2);
    expect((await verifyPredictionChain([{ ...first, prediction: { ...prediction, prediction: "B -3" } }, second])).valid).toBe(false);
    expect((await verifyPredictionChain([second, first])).valid).toBe(false);
    expect((await verifyPredictionChain([first, duplicate])).valid).toBe(false);
    expect((await verifyPredictionChain([{ ...first, extra: true }])).valid).toBe(false);
  });
  it("needs an external head to detect truncation or a complete replacement", async () => {
    const first = await makePredictionChainEntry(prediction, GENESIS_HASH, 1);
    const second = await makePredictionChainEntry({ ...prediction, predictionId: "p2" }, first.recordHash, 2);
    expect((await verifyPredictionChain([first])).valid).toBe(true);
    expect((await verifyPredictionChain([first], second.recordHash)).valid).toBe(false);
    const replacement = await makePredictionChainEntry({ ...prediction, prediction: "B -3" }, GENESIS_HASH, 1);
    expect((await verifyPredictionChain([replacement])).valid).toBe(true);
    expect((await verifyPredictionChain([replacement], first.recordHash)).valid).toBe(false);
  });
});
