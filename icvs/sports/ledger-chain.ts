import type { PredictionRecord } from "./prediction-ledger.js";

export type FrozenPrediction = Omit<PredictionRecord, "settlement">;
export interface PredictionChainEntry {
  schemaVersion: 1;
  sequence: number;
  previousHash: string;
  prediction: FrozenPrediction;
  recordHash: string;
}
export interface ChainVerification { valid: boolean; head: string; error?: string }
export const GENESIS_HASH = "0".repeat(64);
const hashPattern = /^[a-f0-9]{64}$/;
const predictionKeys = ["predictionId", "timestampUtc", "sport", "eventId", "eventName", "kickoffUtc", "market", "prediction", "lineAtPrediction", "confidence", "engine", "engineVersion", "units"];
const entryKeys = ["schemaVersion", "sequence", "previousHash", "prediction", "recordHash"];
const exactKeys = (value: object, keys: string[]) => Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 200 && !/[\u0000-\u001f\u007f]/.test(value);
function utc(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

/** Build a fixed-order JSON representation; settlement is a separate event, never a prediction edit. */
function canonicalPrediction(raw: unknown): FrozenPrediction {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !exactKeys(raw, predictionKeys)) throw new TypeError("Invalid prediction fields");
  const p = raw as FrozenPrediction;
  if (![p.predictionId, p.sport, p.eventId, p.eventName, p.market, p.prediction, p.engine, p.engineVersion].every(text) ||
      !utc(p.timestampUtc) || !utc(p.kickoffUtc) || Date.parse(p.timestampUtc) >= Date.parse(p.kickoffUtc) ||
      !Number.isFinite(p.lineAtPrediction) || !Number.isFinite(p.confidence) || p.confidence < 0 || p.confidence > 1 ||
      !Number.isFinite(p.units) || p.units <= 0) throw new TypeError("Invalid prediction values");
  return { predictionId: p.predictionId, timestampUtc: p.timestampUtc, sport: p.sport, eventId: p.eventId,
    eventName: p.eventName, kickoffUtc: p.kickoffUtc, market: p.market, prediction: p.prediction,
    lineAtPrediction: p.lineAtPrediction, confidence: p.confidence, engine: p.engine, engineVersion: p.engineVersion, units: p.units };
}

async function hash(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function makePredictionChainEntry(prediction: FrozenPrediction, previousHash: string, sequence: number): Promise<PredictionChainEntry> {
  if (!hashPattern.test(previousHash) || !Number.isSafeInteger(sequence) || sequence < 1) throw new TypeError("Invalid chain position");
  const body = { schemaVersion: 1 as const, sequence, previousHash, prediction: canonicalPrediction(prediction) };
  return { ...body, recordHash: await hash(`max-sports-prediction-chain-v1\n${JSON.stringify(body)}`) };
}

/** A trusted external head is required to detect truncation or a completely rewritten chain. */
export async function verifyPredictionChain(entries: readonly unknown[], expectedHead?: string): Promise<ChainVerification> {
  if (expectedHead !== undefined && !hashPattern.test(expectedHead)) return { valid: false, head: GENESIS_HASH, error: "Invalid expected head" };
  let head = GENESIS_HASH;
  const ids = new Set<string>();
  for (const [index, raw] of entries.entries()) {
    try {
      if (!raw || typeof raw !== "object" || Array.isArray(raw) || !exactKeys(raw, entryKeys)) throw new Error("Invalid entry fields");
      const entry = raw as PredictionChainEntry;
      if (entry.schemaVersion !== 1 || entry.sequence !== index + 1 || entry.previousHash !== head || !hashPattern.test(entry.recordHash)) throw new Error("Invalid chain position");
      const rebuilt = await makePredictionChainEntry(entry.prediction, head, index + 1);
      if (rebuilt.recordHash !== entry.recordHash) throw new Error("Hash mismatch");
      if (ids.has(rebuilt.prediction.predictionId)) throw new Error("Duplicate prediction ID");
      ids.add(rebuilt.prediction.predictionId); head = entry.recordHash;
    } catch (error) { return { valid: false, head, error: error instanceof Error ? error.message : "Invalid entry" }; }
  }
  if (expectedHead !== undefined && head !== expectedHead) return { valid: false, head, error: "Head does not match trusted checkpoint" };
  return { valid: true, head };
}
