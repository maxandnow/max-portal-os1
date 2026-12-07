import { open, readFile, unlink } from "node:fs/promises";
import { GENESIS_HASH, makePredictionChainEntry, verifyPredictionChain } from "../icvs/sports/ledger-chain.ts";

const MAX_BYTES = 8 * 1024 * 1024;

async function readEntries(path) {
  let content;
  try { content = await readFile(path, "utf8"); }
  catch (error) { if (error?.code === "ENOENT") return { entries: [], bytes: 0 }; throw error; }
  const bytes = Buffer.byteLength(content, "utf8");
  if (bytes > MAX_BYTES) throw new Error("Ledger exceeds local size limit");
  if (!content) return { entries: [], bytes: 0 };
  if (!content.endsWith("\n")) throw new Error("Incomplete ledger line; operator recovery required");
  try { return { entries: content.slice(0, -1).split("\n").map((line) => JSON.parse(line)), bytes }; }
  catch { throw new Error("Invalid ledger JSON; operator recovery required"); }
}

/** Verifies internal consistency; an externally retained head is needed to detect truncation. */
export async function verifyPredictionJsonl(path, expectedHead) {
  const { entries } = await readEntries(path);
  const verification = await verifyPredictionChain(entries, expectedHead);
  return { ...verification, count: entries.length };
}

/** Single-writer local prototype; an abandoned lock requires manual investigation. */
export async function appendPredictionJsonl(path, prediction, expectedHead) {
  const lockPath = `${path}.lock`;
  const lock = await open(lockPath, "wx", 0o600);
  try {
    const { entries, bytes } = await readEntries(path);
    const verification = await verifyPredictionChain(entries, expectedHead);
    if (!verification.valid) throw new Error(`Ledger verification failed: ${verification.error}`);
    if (entries.some((entry) => entry.prediction.predictionId === prediction.predictionId)) throw new Error("Prediction ID already exists");
    const entry = await makePredictionChainEntry(prediction, verification.head || GENESIS_HASH, entries.length + 1);
    const now = Date.now();
    if (Date.parse(entry.prediction.timestampUtc) > now || now >= Date.parse(entry.prediction.kickoffUtc))
      throw new Error("Prediction must be appended before the supplied kickoff using a non-future timestamp");
    const line = `${JSON.stringify(entry)}\n`;
    if (bytes + Buffer.byteLength(line, "utf8") > MAX_BYTES) throw new Error("Ledger exceeds local size limit");
    const file = await open(path, "a", 0o600);
    try { await file.writeFile(line, "utf8"); await file.sync(); }
    finally { await file.close(); }
    return entry;
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}
