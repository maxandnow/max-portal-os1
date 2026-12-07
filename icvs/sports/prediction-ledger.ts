/** Local prototype only: neither its clock nor caller-supplied game times are independently verified. */
export type SettlementResult = "W" | "L" | "P";

export interface PredictionDraft {
  predictionId: string;
  sport: string;
  eventId: string;
  eventName: string;
  kickoffUtc: string;
  market: string;
  prediction: string;
  lineAtPrediction: number;
  confidence: number;
  engine: string;
  engineVersion: string;
  /** Target profit in units for a win under the supplied fixed-price rule. */
  units: number;
}
export interface SettlementDraft {
  result: SettlementResult;
  closingLine: number;
  gameEndedAtUtc: string;
}
export interface SettlementRecord extends SettlementDraft { settledAt: string }
export interface PredictionRecord extends PredictionDraft {
  timestampUtc: string;
  settlement?: SettlementRecord;
}
export interface LedgerStore {
  append(prediction: PredictionDraft): Promise<PredictionRecord>;
  appendSettlement(predictionId: string, settlement: SettlementDraft): Promise<PredictionRecord>;
  getById(predictionId: string): Promise<PredictionRecord | null>;
  getAll(): Promise<PredictionRecord[]>;
}

function dateUtc(value: string): number {
  if (typeof value !== "string") throw new TypeError("A UTC timestamp is required");
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== value) throw new TypeError("Use an ISO UTC timestamp with milliseconds");
  return time;
}
function text(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200 && !/[\u0000-\u001f\u007f]/.test(value);
}
function clockTime(now: () => number): number {
  const time = now();
  if (!Number.isFinite(time) || !Number.isFinite(new Date(time).getTime())) throw new RangeError("Clock is unavailable");
  return time;
}

/** In-memory append-only records; lost on restart and unsuitable as evidence of a live lock. */
export class AppendOnlyLedgerStore implements LedgerStore {
  readonly #predictions = new Map<string, Readonly<PredictionRecord>>();
  readonly #settlements = new Map<string, Readonly<SettlementRecord>>();
  constructor(private readonly now: () => number = Date.now) {}

  async append(input: PredictionDraft): Promise<PredictionRecord> {
    if (!input || ![input.predictionId, input.sport, input.eventId, input.eventName, input.market, input.prediction, input.engine, input.engineVersion].every(text) ||
        !Number.isFinite(input.lineAtPrediction) || !Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1 ||
        !Number.isFinite(input.units) || input.units <= 0) throw new TypeError("Invalid prediction");
    const kickoff = dateUtc(input.kickoffUtc), observed = clockTime(this.now);
    if (observed >= kickoff) throw new RangeError("Predictions must be recorded before kickoff");
    if (this.#predictions.has(input.predictionId)) throw new Error("Prediction ID already exists");
    const record: PredictionRecord = { predictionId: input.predictionId, sport: input.sport, eventId: input.eventId,
      eventName: input.eventName, kickoffUtc: input.kickoffUtc, market: input.market, prediction: input.prediction,
      lineAtPrediction: input.lineAtPrediction, confidence: input.confidence, engine: input.engine,
      engineVersion: input.engineVersion, units: input.units, timestampUtc: new Date(observed).toISOString() };
    this.#predictions.set(record.predictionId, Object.freeze(record));
    return { ...record };
  }

  async appendSettlement(predictionId: string, input: SettlementDraft): Promise<PredictionRecord> {
    const prediction = this.#predictions.get(predictionId);
    if (!prediction) throw new Error("Prediction not found");
    if (this.#settlements.has(predictionId)) throw new Error("Prediction is already settled");
    if (!input || !["W", "L", "P"].includes(input.result) || !Number.isFinite(input.closingLine)) throw new TypeError("Invalid settlement");
    const ended = dateUtc(input.gameEndedAtUtc), observed = clockTime(this.now);
    if (ended <= dateUtc(prediction.kickoffUtc) || ended > observed) throw new RangeError("Game end must be after kickoff and not in the future");
    this.#settlements.set(predictionId, Object.freeze({ result: input.result, closingLine: input.closingLine,
      gameEndedAtUtc: input.gameEndedAtUtc, settledAt: new Date(observed).toISOString() }));
    return this.project(prediction);
  }

  async getById(id: string): Promise<PredictionRecord | null> {
    const prediction = this.#predictions.get(id);
    return prediction ? this.project(prediction) : null;
  }
  async getAll(): Promise<PredictionRecord[]> { return [...this.#predictions.values()].map((prediction) => this.project(prediction)); }
  private project(prediction: Readonly<PredictionRecord>): PredictionRecord {
    const settlement = this.#settlements.get(prediction.predictionId);
    return settlement ? { ...prediction, settlement: { ...settlement } } : { ...prediction };
  }
}

/** Fixed illustrative pricing convention supplied for this prototype; not actual bet settlement. */
export function calculateUnits(result: SettlementResult, units: number): number {
  if (!Number.isFinite(units) || units < 0) throw new RangeError("Units must be non-negative and finite");
  if (result === "W") return units;
  if (result === "P") return 0;
  if (result !== "L") throw new TypeError("Invalid settlement result");
  const loss = -(units * 1.1);
  if (!Number.isFinite(loss)) throw new RangeError("Units are too large");
  return loss;
}

export function calculateROI(profit: number, risked: number): number {
  if (!Number.isFinite(profit) || !Number.isFinite(risked) || risked < 0) throw new RangeError("Profit and risked units must be finite; risked units cannot be negative");
  if (risked === 0) return 0;
  const roi = profit / risked;
  if (!Number.isFinite(roi)) throw new RangeError("ROI is out of range");
  return roi;
}

/** ATS movement in points, using signed spreads for the same selected team. Prices are not included. */
export function calculateAtsClv(predictionLine: number, closingLine: number): number {
  if (!Number.isFinite(predictionLine) || !Number.isFinite(closingLine)) throw new RangeError("Spread lines must be finite numbers");
  const movement = predictionLine - closingLine;
  if (!Number.isFinite(movement)) throw new RangeError("Spread movement is out of range");
  return movement === 0 ? 0 : movement;
}
