import { sha256, staffIdentity } from "./access.js";
import { readObject } from "./customer-auth.js";
import { publicWebUrl } from "./bemax/web/search.js";
import { loadNflSlate } from "./nfl-slate.js";
import { NFL_ATS_MODEL } from "../../../max-core/simulation/nfl-ats-baseline.js";
import type { Env } from "./types.js";

const zeroHash = "0".repeat(64);
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
const predictionColumns = `id,owner_id AS ownerId,request_key AS requestKey,sequence,previous_hash AS previousHash,record_hash AS recordHash,
  game_id AS gameId,game_date AS gameDate,kickoff_utc AS kickoffUtc,home_team AS homeTeam,away_team AS awayTeam,side,pick_team AS pickTeam,
  line,confidence,confidence_source AS confidenceSource,units,model,projected_home_margin AS projectedHomeMargin,source_url AS sourceUrl,source_updated_at AS sourceUpdatedAt,
  source_fetched_at AS sourceFetchedAt,source_text_sha256 AS sourceTextSha256,prepared_at AS preparedAt,recorded_at AS recordedAt`;
const settlementColumns = `id,owner_id AS ownerId,prediction_id AS predictionId,request_key AS requestKey,revision,supersedes_id AS supersedesId,correction_reason AS correctionReason,home_score AS homeScore,away_score AS awayScore,closing_line AS closingLine,closing_line_source_url AS closingLineSourceUrl,
  game_ended_at AS gameEndedAt,source_url AS sourceUrl,result,recorded_at AS recordedAt`;
interface Prediction {
  id: string; ownerId: string; requestKey: string; sequence: number; previousHash: string; recordHash: string;
  gameId: string; gameDate: string; kickoffUtc: string; homeTeam: string; awayTeam: string; side: "home" | "away"; pickTeam: string;
  line: number; confidence: number; confidenceSource: "user"; units: number; model: string; projectedHomeMargin: number; sourceUrl: string; sourceUpdatedAt: string;
  sourceFetchedAt: string; sourceTextSha256: string; preparedAt: string; recordedAt: string;
}
interface Settlement {
  id: string; ownerId: string; predictionId: string; requestKey: string; homeScore: number; awayScore: number; closingLine: number; closingLineSourceUrl: string;
  revision: number; supersedesId: string | null; correctionReason: string | null;
  gameEndedAt: string; sourceUrl: string; result: "W" | "L" | "P"; recordedAt: string;
}
function hashInput(p: Omit<Prediction, "recordHash">): string {
  return JSON.stringify(["sports-ats-prediction-v1", p.ownerId, p.sequence, p.previousHash, p.id, p.requestKey,
    p.gameId, p.gameDate, p.kickoffUtc, p.homeTeam, p.awayTeam, p.side, p.pickTeam, p.line, p.confidence, p.confidenceSource, p.units, p.model,
    p.projectedHomeMargin, p.sourceUrl, p.sourceUpdatedAt, p.sourceFetchedAt, p.sourceTextSha256, p.preparedAt, p.recordedAt]);
}
async function digest(p: Omit<Prediction, "recordHash">): Promise<string> { return sha256(hashInput(p)); }
function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const n = Date.parse(value);
  return Number.isFinite(n) && new Date(n).toISOString() === value;
}
function requestKey(request: Request): string | null {
  const key = request.headers.get("Idempotency-Key") ?? "";
  return /^[!-~]{8,255}$/.test(key) ? key : null;
}
function sourceUrl(value: unknown): string | null {
  const url = publicWebUrl(value);
  if (!url) return null;
  const parsed = new URL(url);
  return !parsed.search && !parsed.hash && url.length <= 500 ? url : null;
}
function easternParts(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
/** Convert a source-supplied Eastern wall time only when unambiguous. */
export function easternKickoffUtc(dateEt: string, timeEt: string): string {
  const target = `${dateEt}T${timeEt}`;
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(target)) throw new Error("Invalid kickoff");
  const tentative = Date.parse(`${target}:00.000Z`);
  if (!Number.isFinite(tentative)) throw new Error("Invalid kickoff");
  const rendered = easternParts(new Date(tentative));
  const shifted = tentative + (tentative - Date.parse(`${rendered}:00.000Z`));
  if (easternParts(new Date(shifted)) !== target || easternParts(new Date(shifted - 3600000)) === target || easternParts(new Date(shifted + 3600000)) === target)
    throw new Error("Ambiguous kickoff");
  return new Date(shifted).toISOString();
}
async function byKey(env: Env, owner: string, key: string) {
  return env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? AND request_key=?`).bind(owner, key).first<Prediction>();
}
function sameDraft(p: Prediction, data: Record<string, unknown>): boolean {
  return p.gameId === data.gameId && p.pickTeam === data.team && p.line === data.line && p.confidence === data.confidence && p.units === data.units &&
    p.model === data.model && p.sourceUpdatedAt === data.sourceUpdatedAt;
}
async function list(env: Env, owner: string, cursor: string | null): Promise<Response> {
  let before: Prediction | null = null;
  if (cursor) {
    if (!/^[0-9a-f-]{36}$/i.test(cursor)) return json({ error: "Invalid cursor" }, 400);
    before = await env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? AND id=?`).bind(owner, cursor).first<Prediction>();
    if (!before) return json({ error: "Invalid cursor" }, 400);
  }
  const result = before
    ? await env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? AND sequence<? ORDER BY sequence DESC LIMIT 51`).bind(owner, before.sequence).all<Prediction>()
    : await env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? ORDER BY sequence DESC LIMIT 51`).bind(owner).all<Prediction>();
  const rows = result.results.slice(0, 50);
  const ids = rows.map((row) => row.id);
  const settlements = ids.length ? (await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND prediction_id IN (${ids.map(() => "?").join(",")}) ORDER BY revision DESC`).bind(owner, ...ids).all<Settlement>()).results : [];
  const entries = rows.map((prediction) => ({ prediction, settlement: settlements.find((s) => s.predictionId === prediction.id) ?? null }));
  return json({ entries, nextCursor: result.results.length > 50 ? rows[rows.length - 1]!.id : null });
}
async function verify(env: Env, owner: string, expectedHead: string | null): Promise<Response> {
  if (expectedHead && !/^[a-f0-9]{64}$/.test(expectedHead)) return json({ error: "Invalid expected head" }, 400);
  const result = await env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? ORDER BY sequence ASC LIMIT 2001`).bind(owner).all<Prediction>();
  if (result.results.length > 2000) return json({ error: "Chain exceeds the current verification limit" }, 413);
  let head = zeroHash;
  for (let i = 0; i < result.results.length; i++) {
    const p = result.results[i]!;
    if (p.sequence !== i + 1 || p.previousHash !== head || await digest(p) !== p.recordHash)
      return json({ valid: false, anchored: false, count: result.results.length, head: null });
    head = p.recordHash;
  }
  return json({ valid: !expectedHead || expectedHead === head, anchored: !!expectedHead, count: result.results.length, head });
}
async function create(request: Request, env: Env, owner: string): Promise<Response> {
  const key = requestKey(request);
  if (!key) return json({ error: "A valid Idempotency-Key is required" }, 400);
  let body: Record<string, unknown>;
  try { body = await readObject(request, 4096); } catch { return json({ error: "Expected a bounded JSON object" }, 400); }
  const allowed = ["gameId", "team", "line", "confidence", "units", "model", "sourceUpdatedAt"];
  if (Object.keys(body).some((name) => !allowed.includes(name)) || typeof body.gameId !== "string" || !/^[A-Z0-9_]{1,80}$/.test(body.gameId) ||
      typeof body.team !== "string" || !/^[A-Z]{2,4}$/.test(body.team) || typeof body.line !== "number" || !Number.isFinite(body.line) || Math.abs(body.line) > 100 ||
      typeof body.confidence !== "number" || !Number.isFinite(body.confidence) || body.confidence < 0 || body.confidence > 1 ||
      typeof body.units !== "number" || !Number.isFinite(body.units) || body.units <= 0 || body.units > 100 || body.model !== NFL_ATS_MODEL || !validDate(body.sourceUpdatedAt))
    return json({ error: "Invalid prediction request" }, 400);
  const old = await byKey(env, owner, key);
  if (old) return sameDraft(old, body) ? json({ prediction: old, replayed: true }) : json({ error: "Idempotency key was used for different data" }, 409);
  let slate: Awaited<ReturnType<typeof loadNflSlate>>;
  try { slate = await loadNflSlate(); } catch { return json({ error: "NFL source unavailable; no pick was recorded." }, 503); }
  if (slate.stale || slate.sourceUpdatedAt !== body.sourceUpdatedAt) return json({ error: "Source changed or is stale. Refresh the slate before recording." }, 409);
  const selection = slate.ats.picks.find((pick) => pick.gameId === body.gameId);
  const game = slate.slate.find((entry) => entry.id === body.gameId);
  if (!game || game.started || !selection || selection.team !== body.team || selection.line !== body.line)
    return json({ error: "Pick changed, is unavailable, or kickoff has passed. Refresh the slate." }, 409);
  let kickoff: string;
  try { kickoff = easternKickoffUtc(game.dateEt, game.timeEt); } catch { return json({ error: "Kickoff time cannot be verified." }, 409); }
  const last = await env.DB.prepare("SELECT sequence,record_hash AS recordHash FROM sports_ats_predictions WHERE owner_id=? ORDER BY sequence DESC LIMIT 1")
    .bind(owner).first<{ sequence: number; recordHash: string }>();
  const preparedAt = new Date().toISOString();
  const p: Omit<Prediction, "recordHash"> = {
    id: crypto.randomUUID(), ownerId: owner, requestKey: key, sequence: (last?.sequence ?? 0) + 1, previousHash: last?.recordHash ?? zeroHash,
    gameId: game.id, gameDate: game.dateEt, kickoffUtc: kickoff, homeTeam: game.home, awayTeam: game.away, side: selection.side, pickTeam: selection.team,
    line: selection.line, confidence: body.confidence, confidenceSource: "user", units: body.units, model: NFL_ATS_MODEL, projectedHomeMargin: selection.projectedHomeMargin, sourceUrl: slate.source.url,
    sourceUpdatedAt: slate.sourceUpdatedAt, sourceFetchedAt: slate.fetchedAt, sourceTextSha256: slate.sourceTextSha256, preparedAt, recordedAt: preparedAt,
  };
  const recordHash = await digest(p);
  const values = [p.id,p.ownerId,p.requestKey,p.sequence,p.previousHash,recordHash,p.gameId,p.gameDate,p.kickoffUtc,p.homeTeam,p.awayTeam,p.side,p.pickTeam,p.line,p.confidence,p.confidenceSource,p.units,p.model,p.projectedHomeMargin,p.sourceUrl,p.sourceUpdatedAt,p.sourceFetchedAt,p.sourceTextSha256,p.preparedAt,p.recordedAt];
  try {
    await env.DB.prepare(`INSERT INTO sports_ats_predictions (id,owner_id,request_key,sequence,previous_hash,record_hash,game_id,game_date,kickoff_utc,home_team,away_team,side,pick_team,line,confidence,confidence_source,units,model,projected_home_margin,source_url,source_updated_at,source_fetched_at,source_text_sha256,prepared_at,recorded_at)
      SELECT ${values.map(() => "?").join(",")}
      WHERE julianday('now') < julianday(?) AND julianday('now') <= julianday(?) + (15.0/1440.0)
      ON CONFLICT DO NOTHING`).bind(...values, kickoff, slate.sourceUpdatedAt).run();
  } catch (cause) {
    if (!(cause instanceof Error) || !/ATS chain conflict|UNIQUE constraint/i.test(cause.message)) return json({ error: "Ledger storage is unavailable." }, 503);
    const recovered = await byKey(env, owner, key);
    return recovered && sameDraft(recovered, body) ? json({ prediction: recovered, replayed: true }) : json({ error: "Ledger changed. Retry using the same request key." }, 409);
  }
  const saved = await byKey(env, owner, key);
  if (!saved) return json({ error: "The game started, source expired, or a prediction is already recorded." }, 409);
  return sameDraft(saved, body) ? json({ prediction: saved, replayed: saved.id !== p.id }, saved.id === p.id ? 201 : 200)
    : json({ error: "Idempotency key was used for different data" }, 409);
}
async function settle(request: Request, env: Env, owner: string, id: string): Promise<Response> {
  const key = requestKey(request);
  if (!key) return json({ error: "A valid Idempotency-Key is required" }, 400);
  let body: Record<string, unknown>;
  try { body = await readObject(request, 4096); } catch { return json({ error: "Expected a bounded JSON object" }, 400); }
  const url = sourceUrl(body.sourceUrl), closingUrl = sourceUrl(body.closingLineSourceUrl), allowed = ["homeScore", "awayScore", "closingLine", "closingLineSourceUrl", "gameEndedAt", "sourceUrl", "supersedesId", "correctionReason"];
  const correction = body.supersedesId !== undefined || body.correctionReason !== undefined;
  if (Object.keys(body).some((name) => !allowed.includes(name)) || ![body.homeScore, body.awayScore].every((x) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 999) ||
      typeof body.closingLine !== "number" || !Number.isFinite(body.closingLine) || Math.abs(body.closingLine) > 100 || !closingUrl ||
      !validDate(body.gameEndedAt) || !url || (correction && (typeof body.supersedesId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.supersedesId) || typeof body.correctionReason !== "string" || !body.correctionReason.trim() || body.correctionReason.length > 500)))
    return json({ error: "Provide final scores, the selected team's closing spread, UTC game end and public source URLs; corrections require the prior event and a reason." }, 400);
  const prediction = await env.DB.prepare(`SELECT ${predictionColumns} FROM sports_ats_predictions WHERE owner_id=? AND id=?`).bind(owner, id).first<Prediction>();
  if (!prediction) return json({ error: "Prediction not found" }, 404);
  const existing = await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND request_key=?`).bind(owner, key).first<Settlement>();
  const same = (s: Settlement) => s.predictionId === id && s.homeScore === body.homeScore && s.awayScore === body.awayScore && s.closingLine === body.closingLine && s.closingLineSourceUrl === closingUrl && s.gameEndedAt === body.gameEndedAt && s.sourceUrl === url &&
    s.supersedesId === (correction ? body.supersedesId : null) && s.correctionReason === (correction ? (body.correctionReason as string).trim() : null);
  if (existing) return same(existing) ? json({ settlement: existing, replayed: true }) : json({ error: "Idempotency key was used for different data" }, 409);
  const prior = await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND prediction_id=? ORDER BY revision DESC LIMIT 1`).bind(owner, id).first<Settlement>();
  if ((prior && (!correction || body.supersedesId !== prior.id)) || (!prior && correction)) return json({ error: "Settlement changed. Refresh its history before correcting." }, 409);
  if (prior && prior.revision >= 100) return json({ error: "Settlement correction limit reached." }, 409);
  if (Date.parse(body.gameEndedAt) <= Date.parse(prediction.kickoffUtc) || Date.parse(body.gameEndedAt) > Date.now())
    return json({ error: "Game end must be after kickoff and not in the future." }, 400);
  const margin = prediction.side === "home" ? (body.homeScore as number) - (body.awayScore as number) : (body.awayScore as number) - (body.homeScore as number);
  const adjusted = margin + prediction.line, result = Math.abs(adjusted) < 1e-9 ? "P" : adjusted > 0 ? "W" : "L";
  const settlementId = crypto.randomUUID();
  try {
    await env.DB.prepare(`INSERT INTO sports_ats_settlements(id,owner_id,prediction_id,request_key,revision,supersedes_id,correction_reason,home_score,away_score,closing_line,closing_line_source_url,game_ended_at,source_url,result,recorded_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE julianday('now') >= julianday(?) ON CONFLICT DO NOTHING`)
      .bind(settlementId,owner,id,key,(prior?.revision ?? 0) + 1,prior?.id ?? null,correction ? (body.correctionReason as string).trim() : null,body.homeScore,body.awayScore,body.closingLine,closingUrl,body.gameEndedAt,url,result,body.gameEndedAt).run();
  } catch (cause) {
    if (!(cause instanceof Error) || !/ATS settlement conflict|UNIQUE constraint/i.test(cause.message)) return json({ error: "Ledger storage is unavailable." }, 503);
    const recovered = await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND request_key=?`).bind(owner, key).first<Settlement>();
    return recovered && same(recovered) ? json({ settlement: recovered, replayed: true }) : json({ error: "Settlement changed. Retry using the same key." }, 409);
  }
  const saved = await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND request_key=?`).bind(owner, key).first<Settlement>();
  if (!saved) return json({ error: "Prediction already settled or game end is in the future." }, 409);
  return same(saved) ? json({ settlement: saved, replayed: saved.id !== settlementId }, saved.id === settlementId ? 201 : 200)
    : json({ error: "Idempotency key was used for different data" }, 409);
}

export async function nflAtsLedgerApi(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url), base = "/api/sports/nfl/ledger";
  if (url.pathname !== base && url.pathname !== `${base}/verify` && url.pathname !== `${base}/predictions` &&
      !new RegExp(`^${base}/predictions/[0-9a-f-]{36}/(?:settle|settlements)$`, "i").test(url.pathname)) return null;
  const identity = await staffIdentity(request, env);
  if (!identity) return json({ error: "Staff sign-in required" }, 401);
  if (url.pathname === base && request.method === "GET") return list(env, identity.id, url.searchParams.get("cursor"));
  if (url.pathname === `${base}/verify` && request.method === "GET") return verify(env, identity.id, url.searchParams.get("head"));
  const history = url.pathname.match(/^\/api\/sports\/nfl\/ledger\/predictions\/([0-9a-f-]{36})\/settlements$/i);
  if (history && request.method === "GET") {
    const prediction = await env.DB.prepare("SELECT id FROM sports_ats_predictions WHERE owner_id=? AND id=?").bind(identity.id, history[1]!).first();
    if (!prediction) return json({ error: "Prediction not found" }, 404);
    const events = await env.DB.prepare(`SELECT ${settlementColumns} FROM sports_ats_settlements WHERE owner_id=? AND prediction_id=? ORDER BY revision`).bind(identity.id, history[1]!).all<Settlement>();
    return json({ events: events.results });
  }
  if (identity.role !== "Governor") return json({ error: "Governor permission required" }, 403);
  if (url.pathname === `${base}/predictions` && request.method === "POST") return create(request, env, identity.id);
  const match = url.pathname.match(/^\/api\/sports\/nfl\/ledger\/predictions\/([0-9a-f-]{36})\/settle$/i);
  if (match && request.method === "POST") return settle(request, env, identity.id, match[1]!);
  return json({ error: "Method not allowed" }, 405);
}
