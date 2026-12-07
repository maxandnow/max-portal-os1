import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import { useGovernor } from "../../layouts/GovernorLayout";
import { calculateAtsClv, calculateROI, calculateUnits } from "../../../../../icvs/sports/prediction-ledger";
import type { AtsLedgerEntry, AtsLedgerPage, AtsSettlement } from "../../api/nfl-ats";

const base = "/api/sports/nfl/ledger";
const sign = (value: number) => value > 0 ? `+${value}` : String(value);

function SettlementForm({ entry, onSaved }: { entry: AtsLedgerEntry; onSaved: () => void }) {
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");
  const [closingLine, setClosingLine] = useState("");
  const [closingSource, setClosingSource] = useState("");
  const [ended, setEnded] = useState("");
  const [source, setSource] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<AtsSettlement[]>();
  const key = useRef<string | null>(null);
  const inflight = useRef(false);
  const correction = !!entry.settlement;
  function changed() { key.current = null; setMessage(""); }
  async function submit() {
    if (inflight.current) return;
    const date = new Date(ended);
    if (!ended || !Number.isFinite(date.getTime())) { setMessage("Enter the game end time."); return; }
    inflight.current = true; setBusy(true); setMessage("");
    key.current ??= crypto.randomUUID();
    try {
      const result = await api<{ replayed: boolean }>(`${base}/predictions/${encodeURIComponent(entry.prediction.id)}/settle`, {
        method: "POST", headers: { "Idempotency-Key": key.current },
        body: JSON.stringify({ homeScore: Number(homeScore), awayScore: Number(awayScore), closingLine: Number(closingLine), closingLineSourceUrl: closingSource, gameEndedAt: date.toISOString(), sourceUrl: source,
          ...(correction ? { supersedesId: entry.settlement!.id, correctionReason: reason } : {}) }),
      });
      setMessage(result.replayed ? "Existing settlement recovered." : "Settlement recorded.");
      key.current = null; setHistory(undefined); onSaved();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Unable to record settlement. Refresh the ledger before retrying.");
    } finally { inflight.current = false; setBusy(false); }
  }
  async function loadHistory() {
    try {
      const result = await api<{ events: AtsSettlement[] }>(`${base}/predictions/${encodeURIComponent(entry.prediction.id)}/settlements`);
      setHistory(result.events); setMessage("");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to load settlement history."); }
  }
  return <div className="nfl-slate__settlement">
    {entry.settlement && <p>Manual result: {entry.settlement.result} · {entry.settlement.homeScore}–{entry.settlement.awayScore} · closing line {sign(entry.settlement.closingLine)} · CLV {sign(calculateAtsClv(entry.prediction.line, entry.settlement.closingLine))} points · revision {entry.settlement.revision}. <button type="button" onClick={() => void loadHistory()}>Show settlement history</button></p>}
    {history && <ol>{history.map((item) => <li key={item.id}>Revision {item.revision}: {item.result}, {item.homeScore}–{item.awayScore}, closing line {sign(item.closingLine)} · <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Score source</a> · <a href={item.closingLineSourceUrl} target="_blank" rel="noopener noreferrer">Line source</a>{item.correctionReason ? ` · ${item.correctionReason}` : ""}</li>)}</ol>}
    <details><summary>{correction ? "Correct reported settlement" : "Record final score"}</summary>
      <p>Scores and game-end time are your report; the linked source is not independently verified. Game end is entered in your device's timezone.</p>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <div className="nfl-slate__settlement-fields">
          <label>{entry.prediction.homeTeam} final score<input type="number" required min="0" max="999" step="1" value={homeScore} onChange={(event) => { changed(); setHomeScore(event.target.value); }} /></label>
          <label>{entry.prediction.awayTeam} final score<input type="number" required min="0" max="999" step="1" value={awayScore} onChange={(event) => { changed(); setAwayScore(event.target.value); }} /></label>
          <label>{entry.prediction.pickTeam} closing spread (signed)<input type="number" required min="-100" max="100" step="any" value={closingLine} onChange={(event) => { changed(); setClosingLine(event.target.value); }} /></label>
          <label>Closing line source URL<input type="url" required maxLength={500} value={closingSource} onChange={(event) => { changed(); setClosingSource(event.target.value); }} /></label>
          <label>Game end (your timezone)<input type="datetime-local" required value={ended} onChange={(event) => { changed(); setEnded(event.target.value); }} /></label>
          <label>Final score source URL<input type="url" required maxLength={500} value={source} onChange={(event) => { changed(); setSource(event.target.value); }} /></label>
          {correction && <label>Correction reason<input required maxLength={500} value={reason} onChange={(event) => { changed(); setReason(event.target.value); }} /></label>}
        </div>
        <button type="submit" disabled={busy}>{busy ? "Saving…" : correction ? "Append correction" : "Record settlement"}</button>
      </form>
    </details>
    {message && <p role="status">{message}</p>}
  </div>;
}

export function AtsLedger({ refreshToken }: { refreshToken: number }) {
  const { role } = useGovernor();
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<AtsLedgerEntry[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [headInput, setHeadInput] = useState("");
  const [verification, setVerification] = useState<{ valid: boolean; anchored: boolean; count: number; head: string | null }>();
  const lastToken = useRef(refreshToken);
  const inFlight = useRef(false);
  const reloadQueued = useRef(false);
  const currentToken = useRef(refreshToken);
  currentToken.current = refreshToken;
  async function load(cursorValue?: string) {
    if (inFlight.current) { if (!cursorValue) reloadQueued.current = true; return; }
    inFlight.current = true;
    const loadedToken = currentToken.current;
    setBusy(true); setMessage("");
    try {
      const page = await api<AtsLedgerPage>(`${base}${cursorValue ? `?cursor=${encodeURIComponent(cursorValue)}` : ""}`);
      setEntries((previous) => cursorValue ? [...previous, ...page.entries] : page.entries);
      setCursor(page.nextCursor); lastToken.current = loadedToken;
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to load ledger."); }
    finally {
      inFlight.current = false; setBusy(false);
      if (reloadQueued.current) { reloadQueued.current = false; void load(); }
    }
  }
  useEffect(() => {
    if (!open) return;
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [open, refreshToken]);
  async function check() {
    try {
      const result = await api<{ valid: boolean; anchored: boolean; count: number; head: string | null }>(`${base}/verify${headInput.trim() ? `?head=${encodeURIComponent(headInput.trim())}` : ""}`);
      setVerification(result); setMessage("");
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : "Unable to verify ledger."); }
  }
  const settled = entries.filter((entry): entry is AtsLedgerEntry & { settlement: AtsSettlement } => entry.settlement !== null);
  const wins = settled.filter((entry) => entry.settlement.result === "W").length;
  const losses = settled.filter((entry) => entry.settlement.result === "L").length;
  const pushes = settled.filter((entry) => entry.settlement.result === "P").length;
  const profit = settled.reduce((sum, entry) => sum + calculateUnits(entry.settlement.result, entry.prediction.units), 0);
  const risked = settled.reduce((sum, entry) => sum + entry.prediction.units * 1.1, 0);
  const clv = settled.reduce((sum, entry) => sum + calculateAtsClv(entry.prediction.line, entry.settlement.closingLine), 0);
  return <section className="nfl-slate__ledger" aria-label="ATS prediction ledger">
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}>{open ? "Close ATS ledger" : "Open ATS ledger"}</button>
    {open && <div>
      <h3>Your ATS ledger</h3>
      <p>Owner-scoped records. Predictions are hash-linked; manual settlements and corrections are separate events. Source quotes, kickoff and final scores are not independently verified.</p>
      <button type="button" disabled={busy} onClick={() => void load()}>Refresh ledger</button>
      {lastToken.current !== refreshToken && <p>New recording available; refresh the ledger.</p>}
      {message && <p role="alert">{message}</p>}
      {!busy && !entries.length && <p>No recorded predictions.</p>}
      {settled.length > 0 && <p>Loaded records: {wins} W / {losses} L / {pushes} P. Illustrative fixed −110 convention: {profit.toFixed(2)} profit units and {(calculateROI(profit, risked) * 100).toFixed(1)}% ROI over {risked.toFixed(2)} risked units. Includes pushes in risk; excludes pending records. This is not actual betting performance.</p>}
      {settled.length > 0 && <p>Average reported ATS CLV: {(clv / settled.length).toFixed(2)} points across {settled.length} loaded settlements. Closing lines are user reported and not independently verified.</p>}
      {entries.map((entry) => <article className="nfl-slate__ledger-entry" key={entry.prediction.id}>
        <h4>{entry.prediction.awayTeam} at {entry.prediction.homeTeam} · {entry.prediction.pickTeam} {sign(entry.prediction.line)}</h4>
        <p>{entry.prediction.gameDate} · {entry.prediction.model} · your confidence {(entry.prediction.confidence * 100).toFixed(0)}% · {entry.prediction.units} target-profit units · recorded {entry.prediction.recordedAt}</p>
        <p>Source updated {entry.prediction.sourceUpdatedAt} · <a href={entry.prediction.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a> · Source text SHA-256 {entry.prediction.sourceTextSha256}</p>
        <p>Sequence {entry.prediction.sequence} · Previous hash {entry.prediction.previousHash} · Record hash {entry.prediction.recordHash}</p>
        {role === "Governor" ? <SettlementForm key={entry.prediction.id} entry={entry} onSaved={() => void load()} /> : entry.settlement ? <p>Manual result: {entry.settlement.result} · {entry.settlement.homeScore}–{entry.settlement.awayScore}</p> : <p>Pending settlement.</p>}
      </article>)}
      {cursor && <button type="button" disabled={busy} onClick={() => void load(cursor)}>Load older records</button>}
      <div className="nfl-slate__verify"><h4>Verify prediction chain</h4>
        <label>Previously saved head hash (optional)<input value={headInput} maxLength={64} onChange={(event) => setHeadInput(event.target.value)} /></label>{" "}
        <button type="button" onClick={() => void check()}>Verify</button>
        <p>Save the head hash separately to detect a later truncation or full rewrite. Settlement events are not in the prediction hash chain.</p>
        {verification && <p>Chain {verification.valid ? "consistent" : "mismatch"} · {verification.count} predictions · {verification.anchored ? "compared with supplied head" : "no external head supplied"} · head {verification.head ?? "unavailable"}</p>}
      </div>
    </div>}
  </section>;
}
