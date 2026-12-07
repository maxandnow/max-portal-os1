import { describe, expect, it } from "vitest";
import { calibrateNflMetric, NFL_LATENT_METRICS, type NflCalibrationDataset, type NflCalibrationObservation } from "../index.js";

function season(year: number, reverse = false, count = 20): NflCalibrationObservation[] {
  return Array.from({ length: count }, (_, index) => {
    const outcome = (index % 2) as 0 | 1;
    const day = String(index + 1).padStart(2, "0");
    return { gameId: `${year}-${index}`, season: year, recordedAtUtc: `${year}-09-${day}T00:00:00.000Z`,
      gameStartUtc: `${year}-09-${day}T12:00:00.000Z`, outcomeObservedAtUtc: `${year}-09-${day}T16:00:00.000Z`,
      value: reverse ? 1 - outcome : outcome, outcome };
  });
}
const dataset = (observations: NflCalibrationObservation[]): NflCalibrationDataset => ({
  metricId: "flow", metricVersion: "test-v1", measurementDefinition: "Synthetic feature", outcomeDefinition: "Synthetic yes/no",
  sourceDescription: "Generated test data", observations,
});

describe("NFL latent metric evaluation", () => {
  it("keeps all proposed metrics disabled and rejects an unknown metric", () => {
    expect(NFL_LATENT_METRICS).toHaveLength(7);
    expect(NFL_LATENT_METRICS.every((metric) => metric.predictiveWeight === 0)).toBe(true);
    expect(() => calibrateNflMetric({ ...dataset(season(2023)), metricId: "invented" })).toThrow();
  });

  it("uses only earlier seasons to evaluate against their outcome rate", () => {
    const report = calibrateNflMetric(dataset([...season(2022), ...season(2023), ...season(2024)]));
    expect(report.status).toBe("exploratory");
    expect(report.predictiveWeight).toBe(0);
    expect(report.testedCount).toBe(40);
    expect(report.correlation).toBeCloseTo(1);
    expect(report.metricBrier).toBeCloseTo(0);
    expect(report.baselineBrier).toBeCloseTo(0.25);
    expect(report.brierSkill).toBeCloseTo(1);
    expect(report.calibrationBins[0]).toMatchObject({ count: 20, meanPrediction: 0, observedRate: 0 });
    expect(report.calibrationBins[4]).toMatchObject({ count: 20, meanPrediction: 1, observedRate: 1 });
    expect(report.folds.map((fold) => [fold.season, fold.trainingCount, fold.testCount])).toEqual([[2022, 0, 20], [2023, 20, 20], [2024, 40, 20]]);
  });

  it("reports worse-than-baseline performance after a relationship reverses", () => {
    const report = calibrateNflMetric(dataset([...season(2022), ...season(2023, true), ...season(2024, true)]));
    expect(report.folds[1]!.metricBrier).toBeCloseTo(1);
    expect(report.folds[1]!.baselineBrier).toBeCloseTo(0.25);
    expect(report.folds[1]!.brierSkill).toBeCloseTo(-3);
    expect(report.predictiveWeight).toBe(0);
  });

  it("does not claim sufficient evidence from one held-out season", () => {
    const report = calibrateNflMetric(dataset([...season(2022), ...season(2023)]));
    expect(report.status).toBe("insufficient_data");
    expect(report.testedCount).toBe(20);
  });

  it("handles constant features and undefined correlations without inventing statistics", () => {
    const records = [...season(2022), ...season(2023), ...season(2024)].map((item) => ({ ...item, value: 0.5 }));
    const report = calibrateNflMetric(dataset(records));
    expect(report.correlation).toBeNull();
    expect(report.metricBrier).toBeCloseTo(report.baselineBrier!);
    expect(report.folds[1]?.reason).toContain("no usable variation");
  });

  it("rejects duplicate games, invalid values, leaked dates, and overlapping seasons", () => {
    const records = [...season(2022), ...season(2023), ...season(2024)];
    expect(() => calibrateNflMetric(dataset([...records, records[0]!]))).toThrow(/unique ID/);
    expect(() => calibrateNflMetric(dataset([{ ...records[0]!, value: 1.01 }]))).toThrow();
    expect(() => calibrateNflMetric(dataset([{ ...records[0]!, recordedAtUtc: records[0]!.gameStartUtc }]))).toThrow(/before kickoff/);
    expect(() => calibrateNflMetric(dataset([{ ...records[0]!, outcomeObservedAtUtc: records[0]!.gameStartUtc }]))).toThrow(/after kickoff/);
    expect(() => calibrateNflMetric(dataset([{ ...records[0]!, recordedAtUtc: "bad" }]))).toThrow(/timestamp/);
    const overlap = [...records]; overlap[0] = { ...overlap[0]!, outcomeObservedAtUtc: "2023-10-01T00:00:00.000Z" };
    expect(() => calibrateNflMetric(dataset(overlap))).toThrow(/earlier-season outcomes/);
  });
});
