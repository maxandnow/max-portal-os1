/** A registry of hypotheses. None is enabled for prediction. */
export interface LatentMetric {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly min: 0;
  readonly max: 1;
  readonly predictiveWeight: 0;
}

export const NFL_LATENT_METRICS: readonly LatentMetric[] = Object.freeze([
  ["pressure", "Pressure", "A proposed measure of pressure"],
  ["trust", "Trust", "A proposed measure of team trust"],
  ["momentum", "Momentum", "A proposed measure of momentum"],
  ["identity", "Team identity", "A proposed measure of team identity"],
  ["communication", "Communication", "A proposed measure of communication"],
  ["flow", "Flow", "A proposed measure of execution rhythm"],
  ["decision-quality", "Decision quality", "A proposed measure of decision quality"],
].map(([id, name, description]) => Object.freeze({ id: id!, name: name!, description: description!, min: 0 as const, max: 1 as const, predictiveWeight: 0 as const })));

export interface NflCalibrationObservation {
  gameId: string;
  season: number;
  recordedAtUtc: string;
  gameStartUtc: string;
  outcomeObservedAtUtc: string;
  value: number;
  outcome: 0 | 1;
}

export interface NflCalibrationDataset {
  metricId: string;
  metricVersion: string;
  measurementDefinition: string;
  outcomeDefinition: string;
  sourceDescription: string;
  observations: NflCalibrationObservation[];
}

export interface NflCalibrationFold {
  season: number;
  trainingCount: number;
  testCount: number;
  metricBrier: number | null;
  baselineBrier: number | null;
  brierSkill: number | null;
  reason?: string;
}

export interface NflCalibrationReport {
  metricId: string;
  metricVersion: string;
  measurementDefinition: string;
  outcomeDefinition: string;
  sourceDescription: string;
  folds: NflCalibrationFold[];
  testedCount: number;
  correlation: number | null;
  metricBrier: number | null;
  baselineBrier: number | null;
  brierSkill: number | null;
  calibrationBins: Array<{ lower: number; upper: number; count: number; meanPrediction: number | null; observedRate: number | null }>;
  status: "insufficient_data" | "exploratory";
  predictiveWeight: 0;
}

const minimumTraining = 20;
const minimumTest = 10;
function timestamp(value: unknown): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) throw new TypeError("Use UTC timestamps in ISO format with milliseconds.");
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== value) throw new TypeError("Use valid UTC timestamps in ISO format with milliseconds.");
  return ms;
}
function label(value: unknown): value is string { return typeof value === "string" && value.trim().length > 0 && value.length <= 200; }
function correlation(xs: number[], ys: number[]): number | null {
  const mx = xs.reduce((sum, x) => sum + x, 0) / xs.length, my = ys.reduce((sum, y) => sum + y, 0) / ys.length;
  let covariance = 0, vx = 0, vy = 0;
  for (let i = 0; i < xs.length; i++) { const dx = xs[i]! - mx, dy = ys[i]! - my; covariance += dx * dy; vx += dx * dx; vy += dy * dy; }
  return vx > 1e-12 && vy > 1e-12 ? Math.max(-1, Math.min(1, covariance / Math.sqrt(vx * vy))) : null;
}
function skill(model: number, baseline: number): number | null { return baseline > 1e-12 ? 1 - model / baseline : null; }

/**
 * Expanding-season evaluation of a univariate linear probability model vs the
 * prior-season outcome rate. Timestamps and source descriptions are unverified.
 * This is exploratory, not a model-training or activation mechanism.
 */
export function calibrateNflMetric(dataset: NflCalibrationDataset): NflCalibrationReport {
  if (!dataset || !NFL_LATENT_METRICS.some((metric) => metric.id === dataset.metricId) ||
      !label(dataset.metricVersion) || !label(dataset.measurementDefinition) || !label(dataset.outcomeDefinition) || !label(dataset.sourceDescription) ||
      !Array.isArray(dataset.observations) || dataset.observations.length < 1 || dataset.observations.length > 10000)
    throw new TypeError("Choose a registered metric and provide its version, measurement, outcome, source, and 1–10,000 observations.");
  const ids = new Set<string>();
  const records = dataset.observations.map((item) => {
    if (!item || !label(item.gameId) || item.gameId !== item.gameId.trim() || ids.has(item.gameId) || !Number.isSafeInteger(item.season) || item.season < 1900 || item.season > 9999 ||
        typeof item.value !== "number" || !Number.isFinite(item.value) || item.value < 0 || item.value > 1 ||
        (item.outcome !== 0 && item.outcome !== 1))
      throw new TypeError("Each game needs a unique ID, season, metric value from 0 to 1, and binary outcome.");
    ids.add(item.gameId);
    const recorded = timestamp(item.recordedAtUtc), kickoff = timestamp(item.gameStartUtc), observed = timestamp(item.outcomeObservedAtUtc);
    if (recorded >= kickoff || observed <= kickoff) throw new RangeError("Record the metric before kickoff and the outcome after kickoff.");
    return { ...item, kickoff, observed };
  });
  const seasons = [...new Set(records.map((item) => item.season))].sort((a, b) => a - b);
  for (let i = 1; i < seasons.length; i++) {
    const earlier = records.filter((item) => item.season < seasons[i]!);
    const current = records.filter((item) => item.season === seasons[i]);
    if (Math.max(...earlier.map((item) => item.observed)) >= Math.min(...current.map((item) => item.kickoff)))
      throw new RangeError("All earlier-season outcomes must be observed before the next test season starts.");
  }

  const folds: NflCalibrationFold[] = [];
  const testedValues: number[] = [], testedOutcomes: number[] = [], testedPredictions: number[] = [];
  let modelError = 0, baselineError = 0;
  for (const season of seasons) {
    const train = records.filter((item) => item.season < season);
    const test = records.filter((item) => item.season === season);
    if (train.length < minimumTraining || test.length < minimumTest) {
      folds.push({ season, trainingCount: train.length, testCount: test.length, metricBrier: null, baselineBrier: null,
        brierSkill: null, reason: "Requires at least 20 earlier-season training games and 10 test games." });
      continue;
    }
    const mx = train.reduce((sum, item) => sum + item.value, 0) / train.length;
    const my = train.reduce((sum, item) => sum + item.outcome, 0) / train.length;
    let covariance = 0, variance = 0;
    for (const item of train) { covariance += (item.value - mx) * (item.outcome - my); variance += (item.value - mx) ** 2; }
    const slope = variance > 1e-12 ? covariance / variance : 0;
    let foldModel = 0, foldBaseline = 0;
    for (const item of test) {
      const prediction = Math.min(1, Math.max(0, my + slope * (item.value - mx)));
      foldModel += (prediction - item.outcome) ** 2;
      foldBaseline += (my - item.outcome) ** 2;
      testedValues.push(item.value); testedOutcomes.push(item.outcome); testedPredictions.push(prediction);
    }
    modelError += foldModel; baselineError += foldBaseline;
    const metricBrier = foldModel / test.length, baselineBrier = foldBaseline / test.length;
    folds.push({ season, trainingCount: train.length, testCount: test.length, metricBrier, baselineBrier,
      brierSkill: skill(metricBrier, baselineBrier), ...(variance <= 1e-12 ? { reason: "Training metric has no usable variation; using the baseline." } : {}) });
  }
  const n = testedOutcomes.length;
  const metricBrier = n ? modelError / n : null, baselineBrier = n ? baselineError / n : null;
  const calibrationBins = Array.from({ length: 5 }, (_, index) => {
    const selected = testedPredictions.map((prediction, i) => ({ prediction, outcome: testedOutcomes[i]! }))
      .filter(({ prediction }) => Math.min(4, Math.floor(prediction * 5)) === index);
    const count = selected.length;
    return { lower: index / 5, upper: (index + 1) / 5, count,
      meanPrediction: count ? selected.reduce((sum, item) => sum + item.prediction, 0) / count : null,
      observedRate: count ? selected.reduce((sum, item) => sum + item.outcome, 0) / count : null };
  });
  return { metricId: dataset.metricId, metricVersion: dataset.metricVersion, measurementDefinition: dataset.measurementDefinition,
    outcomeDefinition: dataset.outcomeDefinition, sourceDescription: dataset.sourceDescription, folds, testedCount: n,
    correlation: n ? correlation(testedValues, testedOutcomes) : null, metricBrier, baselineBrier,
    brierSkill: metricBrier !== null && baselineBrier !== null ? skill(metricBrier, baselineBrier) : null, calibrationBins,
    status: folds.filter((fold) => fold.metricBrier !== null).length >= 2 ? "exploratory" : "insufficient_data", predictiveWeight: 0 };
}
