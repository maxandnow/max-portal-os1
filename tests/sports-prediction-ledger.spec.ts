import { describe, expect, it } from "vitest";
import { AppendOnlyLedgerStore, calculateAtsClv, calculateROI, calculateUnits, type PredictionDraft } from "../icvs/sports/prediction-ledger";

const prediction: PredictionDraft = {
  predictionId: "p1", sport: "NFL", eventId: "synthetic-game", eventName: "Synthetic game",
  kickoffUtc: "2026-12-06T18:00:00.000Z", market: "ATS", prediction: "Synthetic A +4.5",
  lineAtPrediction: 4.5, confidence: 0.72, engine: "fixture", engineVersion: "1", units: 1,
};

describe("prediction ledger prototype", () => {
  it("copies inputs and results and refuses duplicate IDs", async () => {
    const store = new AppendOnlyLedgerStore(() => Date.parse("2026-12-06T17:00:00.000Z"));
    const input = { ...prediction };
    const saved = await store.append(input);
    expect(saved.timestampUtc).toBe("2026-12-06T17:00:00.000Z");
    input.prediction = "changed"; saved.prediction = "changed";
    const list = await store.getAll(); list[0]!.lineAtPrediction = 999;
    expect(await store.getById("p1")).toMatchObject({ prediction: "Synthetic A +4.5", lineAtPrediction: 4.5 });
    await expect(store.append(prediction)).rejects.toThrow(/already exists/);
    expect(await store.getById("missing")).toBeNull();
    expect(await store.getAll()).toHaveLength(1);
  });
  it("refuses predictions at or after the supplied kickoff and malformed inputs", async () => {
    const store = new AppendOnlyLedgerStore(() => Date.parse(prediction.kickoffUtc));
    await expect(store.append(prediction)).rejects.toThrow(/before kickoff/);
    const earlier = new AppendOnlyLedgerStore(() => Date.parse("2026-12-06T17:00:00.000Z"));
    for (const changes of [{ kickoffUtc: "2026-12-06" }, { confidence: 1.1 }, { units: 0 }, { lineAtPrediction: NaN }])
      await expect(earlier.append({ ...prediction, ...changes })).rejects.toThrow();
    expect(await earlier.getAll()).toHaveLength(0);
  });
  it("appends one settlement only after the supplied game-end time, with detached copies", async () => {
    let now = Date.parse("2026-12-06T17:00:00.000Z");
    const store = new AppendOnlyLedgerStore(() => now);
    await store.append(prediction);
    const settlement = { result: "W" as const, closingLine: 3.5, gameEndedAtUtc: "2026-12-06T21:00:00.000Z" };
    await expect(store.appendSettlement("p1", settlement)).rejects.toThrow(/future/);
    await expect(store.appendSettlement("missing", settlement)).rejects.toThrow(/not found/);
    now = Date.parse("2026-12-06T21:30:00.000Z");
    const result = await store.appendSettlement("p1", settlement);
    expect(result.settlement).toEqual({ ...settlement, settledAt: "2026-12-06T21:30:00.000Z" });
    settlement.closingLine = 100; result.settlement!.result = "L";
    expect((await store.getById("p1"))?.settlement).toMatchObject({ result: "W", closingLine: 3.5 });
    await expect(store.appendSettlement("p1", settlement)).rejects.toThrow(/already settled/);
  });
});

describe("ATS closing-line movement", () => {
  it("uses signed spreads for the selected team and returns movement in points", () => {
    expect(calculateAtsClv(-3, -4.5)).toBe(1.5);
    expect(calculateAtsClv(3.5, 2.5)).toBe(1);
    expect(calculateAtsClv(-3, -2.5)).toBe(-0.5);
    expect(calculateAtsClv(3, 3)).toBe(0);
  });
  it("rejects non-finite lines or overflow", () => {
    expect(() => calculateAtsClv(NaN, 1)).toThrow(RangeError);
    expect(() => calculateAtsClv(1, Infinity)).toThrow(RangeError);
    expect(() => calculateAtsClv(Number.MAX_VALUE, -Number.MAX_VALUE)).toThrow(RangeError);
  });
});

describe("supplied fixed-price unit and ROI rules", () => {
  it("calculates wins, losses, pushes and ROI as specified", () => {
    expect(calculateUnits("W", 2)).toBe(2);
    expect(calculateUnits("L", 2)).toBeCloseTo(-2.2);
    expect(calculateUnits("P", 2)).toBe(0);
    expect(calculateROI(30.3, 49.5)).toBeCloseTo(0.612, 3);
    expect(calculateROI(0, 0)).toBe(0);
  });
  it("rejects invalid outcomes, non-finite or negative risk inputs", () => {
    expect(() => calculateUnits("bad" as never, 1)).toThrow();
    expect(() => calculateUnits("L", Infinity)).toThrow();
    expect(() => calculateUnits("W", -1)).toThrow();
    expect(() => calculateROI(NaN, 1)).toThrow();
    expect(() => calculateROI(1, -1)).toThrow();
  });
});
