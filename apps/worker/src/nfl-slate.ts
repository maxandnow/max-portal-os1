import { sha256, staffIdentity } from "./access.js";
import type { Env } from "./types.js";
import { nflSlateBaseline, type NflScheduleGame } from "../../../max-core/simulation/nfl-slate-baseline.js";
import { nflAtsBaseline } from "../../../max-core/simulation/nfl-ats-baseline.js";

const releaseUrl = "https://api.github.com/repos/nflverse/nflverse-data/releases/tags/schedules";
const assetPrefix = "https://api.github.com/repos/nflverse/nflverse-data/releases/assets/";
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

async function boundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.ok || !response.body) throw new Error("Data source unavailable");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error("Data source response too large");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}

/** RFC-style CSV fields, including quoted commas and newlines. */
export function parseScheduleCsv(csv: string): NflScheduleGame[] {
  const rows: string[][] = []; let row: string[] = [], field = "", quoted = false, closed = false;
  function pushField() { row.push(field); field = ""; closed = false; }
  function pushRow() { pushField(); if (row.some((value) => value !== "")) rows.push(row); row = []; if (rows.length > 15000) throw new Error("Too many schedule rows"); }
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i]!;
    if (quoted) {
      if (char === '"' && csv[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === '"') {
      if (field || closed) throw new Error("Invalid CSV quote");
      quoted = true;
    } else if (char === ",") pushField();
    else if (char === "\n") pushRow();
    else if (char === "\r" && csv[i + 1] === "\n") { pushRow(); i++; }
    else { if (closed || char === "\r") throw new Error("Invalid CSV field"); field += char; }
  }
  if (quoted) throw new Error("Incomplete CSV field");
  if (field || row.length) pushRow();
  const header = rows.shift();
  if (!header || new Set(header).size !== header.length) throw new Error("Invalid schedule header");
  const required = ["game_id", "season", "game_type", "gameday", "gametime", "home_team", "away_team", "home_score", "away_score", "location", "spread_line", "home_moneyline", "away_moneyline"];
  if (required.some((name) => !header.includes(name))) throw new Error("Schedule fields missing");
  const index = Object.fromEntries(header.map((name, i) => [name, i]));
  const number = (value: string, max: number, integer = false): number | null => {
    if (!value) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= max && (!integer || Number.isInteger(n)) ? n : null;
  };
  const ids = new Set<string>(), games: NflScheduleGame[] = [];
  for (const data of rows) {
    if (data.length !== header.length) throw new Error("Invalid schedule row");
    const get = (key: string) => data[index[key]!] ?? "";
    const id = get("game_id"), dateEt = get("gameday"), timeEt = get("gametime"), home = get("home_team"), away = get("away_team");
    const season = number(get("season"), 9999, true), location = get("location"), type = get("game_type");
    if (!/^[A-Z0-9_]+$/.test(id) || ids.has(id) || !/^\d{4}-\d{2}-\d{2}$/.test(dateEt) ||
        !Number.isFinite(Date.parse(`${dateEt}T00:00:00Z`)) || new Date(`${dateEt}T00:00:00Z`).toISOString().slice(0, 10) !== dateEt ||
        (timeEt && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(timeEt)) || !/^[A-Z]{2,4}$/.test(home) || !/^[A-Z]{2,4}$/.test(away) || home === away ||
        season === null || season < 1900 || !["Home", "Neutral"].includes(location) || !["REG", "WC", "DIV", "CON", "SB"].includes(type))
      throw new Error("Invalid schedule data");
    const homeScore = number(get("home_score"), 999, true), awayScore = number(get("away_score"), 999, true);
    if ((get("home_score") && (homeScore === null || homeScore < 0)) || (get("away_score") && (awayScore === null || awayScore < 0)) ||
        (homeScore === null) !== (awayScore === null)) throw new Error("Invalid game scores");
    ids.add(id);
    const spread = number(get("spread_line"), 100);
    games.push({ id, season, dateEt, timeEt, home, away, type, neutral: location === "Neutral", homeScore, awayScore,
      homeSpread: spread === null ? null : -spread, homeMoneyline: number(get("home_moneyline"), 100000, true),
      awayMoneyline: number(get("away_moneyline"), 100000, true) });
  }
  return games;
}

function easternTime(date: Date): { dateEt: string; timeEt: string } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { dateEt: `${get("year")}-${get("month")}-${get("day")}`, timeEt: `${get("hour")}:${get("minute")}` };
}

export async function loadNflSource() {
    const headers = { "User-Agent": "Portal-OS1", Accept: "application/vnd.github+json" };
    const releaseResponse = await fetch(releaseUrl, { headers, signal: AbortSignal.timeout(12000) });
    const release = JSON.parse(await boundedText(releaseResponse, 262144)) as { assets?: unknown };
    if (!Array.isArray(release.assets)) throw new Error("Source metadata unavailable");
    const asset = release.assets.find((item: unknown) => !!item && typeof item === "object" && (item as { name?: unknown }).name === "games.csv") as { id?: unknown; updated_at?: unknown } | undefined;
    if (!asset || typeof asset.id !== "number" || !Number.isSafeInteger(asset.id) || asset.id <= 0 || typeof asset.updated_at !== "string") throw new Error("Source metadata unavailable");
    const updatedAt = Date.parse(asset.updated_at);
    const assetResponse = await fetch(`${assetPrefix}${asset.id}`, { headers: { "User-Agent": "Portal-OS1", Accept: "application/octet-stream" }, signal: AbortSignal.timeout(20000) });
    const csv = await boundedText(assetResponse, 4_000_000);
    const games = parseScheduleCsv(csv);
    const sourceTextSha256 = await sha256(csv);
    const now = Date.now();
    if (!Number.isFinite(updatedAt) || updatedAt > now + 120000) throw new Error("Invalid source update time");
    const { dateEt, timeEt } = easternTime(new Date(now));
    if (games.some((game) => game.dateEt === dateEt && !game.timeEt)) throw new Error("Today's kickoff times are missing");
    const evaluation = nflSlateBaseline(games, dateEt, timeEt);
    const ats = nflAtsBaseline(games, dateEt, timeEt);
    const stale = now - updatedAt > 15 * 60 * 1000;
    const slate = { ...evaluation, ats: stale ? { ...ats, picks: [] } : ats, slate: stale ? evaluation.slate.map((game) => ({ ...game, homeWinProbability: null, homeSpread: null, homeMoneyline: null, awayMoneyline: null })) : evaluation.slate,
      dateEt, fetchedAt: new Date(now).toISOString(), sourceUpdatedAt: new Date(updatedAt).toISOString(), sourceTextSha256, stale,
      source: { name: "nflverse / Lee Sharpe game and schedule data", url: "https://github.com/nflverse/nflverse-data/releases/tag/schedules",
        licenseUrl: "https://github.com/nflverse/nflverse-data/blob/master/LICENSE.md" } };
    return { slate, games, timeEt };
}

export async function loadNflSlate() { return (await loadNflSource()).slate; }

export async function nflSlateApi(request: Request, env: Env): Promise<Response | null> {
  if (new URL(request.url).pathname !== "/api/sports/nfl/today") return null;
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
  if (!await staffIdentity(request, env)) return json({ error: "Staff sign-in required" }, 401);
  try {
    return json(await loadNflSlate());
  } catch {
    return json({ error: "NFL schedule source is unavailable or invalid. Try again later." }, 503);
  }
}
