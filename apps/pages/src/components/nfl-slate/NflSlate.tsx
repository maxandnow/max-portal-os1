import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import { useGovernor } from "../../layouts/GovernorLayout";
import type { NflBacktest, NflSlateEntry } from "../../../../../max-core/simulation/nfl-slate-baseline";
import type { NflAtsBacktest, NflAtsPick } from "../../../../../max-core/simulation/nfl-ats-baseline";
import { AtsLedger } from "./AtsLedger";
import { AutomaticLedger } from "./AutomaticLedger";
import { OddsProvider } from "./OddsProvider";
import "./nfl-slate.css";

interface SlateResponse {
  model: string;
  slate: NflSlateEntry[];
  backtests: NflBacktest[];
  enoughHistory: boolean;
  dateEt: string;
  fetchedAt: string;
  sourceUpdatedAt: string;
  ats?: { model: string; picks: NflAtsPick[]; backtests: NflAtsBacktest[]; enoughHistory: boolean };
  stale: boolean;
  source: { name: string; url: string; licenseUrl: string };
}
const signed = (value: number | null) => value === null ? "Unavailable" : value > 0 ? `+${value}` : String(value);
const score = (value: number | null) => value === null ? "Unavailable" : value.toFixed(3);
function easternClock(now: number) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

export function NflSlate({ onAskBemax, askDisabled = false, refreshRequest = 0 }: {
  onAskBemax?: (prompt: string) => void;
  askDisabled?: boolean;
  refreshRequest?: number;
}) {
  const { role } = useGovernor();
  const [data, setData] = useState<SlateResponse>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [unitsByGame, setUnitsByGame] = useState<Record<string, string>>({});
  const [confidenceByGame, setConfidenceByGame] = useState<Record<string, string>>({});
  const [recordBusy, setRecordBusy] = useState(false);
  const [recordMessage, setRecordMessage] = useState("");
  const [ledgerRevision, setLedgerRevision] = useState(0);
  const recordKeys = useRef(new Map<string, string>());
  const recordInFlight = useRef(false);
  const slateInFlight = useRef(false);
  const slateMounted = useRef(false);
  const lastSlateAttempt = useRef(0);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const clock = easternClock(now);
  const stale = !!data && (data.stale || !Number.isFinite(Date.parse(data.sourceUpdatedAt)) || now - Date.parse(data.sourceUpdatedAt) > 15 * 60 * 1000);
  const load = useCallback(async () => {
    if (slateInFlight.current) return;
    slateInFlight.current = true; lastSlateAttempt.current = Date.now();
    setLoading(true); setError("");
    try {
      const result = await api<SlateResponse>("/api/sports/nfl/today");
      if (slateMounted.current) setData(result);
    } catch (cause) {
      if (slateMounted.current) setError(cause instanceof Error ? cause.message : "Unable to load the NFL slate.");
    } finally {
      slateInFlight.current = false;
      if (slateMounted.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    slateMounted.current = true;
    void load();
    const refresh = () => {
      if (!document.hidden && Date.now() - lastSlateAttempt.current >= 10 * 60 * 1000) void load();
    };
    const timer = window.setInterval(refresh, 60 * 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => { slateMounted.current = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load, refreshRequest]);
  async function record(pick: NflAtsPick, game: NflSlateEntry) {
    if (!data?.ats || recordInFlight.current) return;
    const units = unitsByGame[game.id] ?? "1", confidence = confidenceByGame[game.id] ?? "";
    const current = Date.now(), currentEt = easternClock(current), amount = Number(units), confidenceValue = Number(confidence);
    if (!units.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 100) { setRecordMessage("Enter target-profit units greater than 0 and no more than 100."); return; }
    if (!confidence.trim() || !Number.isFinite(confidenceValue) || confidenceValue < 0 || confidenceValue > 1) { setRecordMessage("Enter your own confidence from 0 to 1; the model does not supply one."); return; }
    if (data.stale || current - Date.parse(data.sourceUpdatedAt) > 15 * 60 * 1000 || game.started || currentEt.date > game.dateEt ||
        (currentEt.date === game.dateEt && currentEt.time >= game.timeEt)) { setNow(current); setRecordMessage("The source is stale or the game has started. Refresh the slate."); return; }
    const draft = { gameId: game.id, team: pick.team, line: pick.line, confidence: confidenceValue, units: amount, model: data.ats.model, sourceUpdatedAt: data.sourceUpdatedAt };
    const signature = JSON.stringify(draft);
    if (!recordKeys.current.has(signature)) recordKeys.current.set(signature, crypto.randomUUID());
    recordInFlight.current = true; setRecordBusy(true); setRecordMessage("");
    try {
      const saved = await api<{ replayed: boolean }>("/api/sports/nfl/ledger/predictions", { method: "POST", headers: { "Idempotency-Key": recordKeys.current.get(signature)! }, body: JSON.stringify(draft) });
      setRecordMessage(saved.replayed ? "Existing prediction recovered in your ledger." : "Prediction recorded in your ledger.");
      setLedgerRevision((value) => value + 1);
    } catch (cause) { setRecordMessage(`${cause instanceof Error ? cause.message : "Unable to record prediction."} Check your ledger before retrying.`); }
    finally { recordInFlight.current = false; setRecordBusy(false); }
  }
  return <section className="panel nfl-slate" aria-labelledby="nfl-slate-title">
    <div className="eyebrow">MAX-SPORTS · NFL</div>
    <h2 id="nfl-slate-title">Today's NFL slate</h2>
    <p>Scheduled games, source-reported market lines and experimental estimates load automatically and refresh while this page is visible.</p>
    <button type="button" className="primary" onClick={() => void load()} disabled={loading}>{loading ? "Loading…" : data ? "Refresh slate" : "Load today's slate"}</button>
    {error && <p role="alert">{error}</p>}
    {data && <div aria-live="polite">
      <p>{data.dateEt} Eastern · Source file updated {data.sourceUpdatedAt} · Retrieved {data.fetchedAt}</p>
      <p>Data: <a href={data.source.url} target="_blank" rel="noopener noreferrer">{data.source.name}</a> · <a href={data.source.licenseUrl} target="_blank" rel="noopener noreferrer">Source license</a></p>
      {stale && <p role="alert">The source file is over 15 minutes old. Lines and model estimates are hidden; refresh later.</p>}
      {!data.enoughHistory && <p>Not enough historical games for the two season checks; model estimates are unavailable.</p>}
      <div className="table-wrap"><table><thead><tr><th>Kickoff ET</th><th>Matchup</th><th>Home spread</th><th>Moneyline away / home</th><th>Baseline home win (uncalibrated)</th></tr></thead><tbody>
        {data.slate.map((game) => {
          const started = game.started || clock.date > game.dateEt || (clock.date === game.dateEt && clock.time >= game.timeEt);
          return <tr key={game.id}><td>{game.timeEt}</td><td>{game.away} at {game.home}{game.neutral ? " (neutral)" : ""}</td>
            <td>{started ? "Started" : stale ? "Unavailable" : signed(game.homeSpread)}</td><td>{started ? "Started" : stale ? "Unavailable" : `${signed(game.awayMoneyline)} / ${signed(game.homeMoneyline)}`}</td>
            <td>{started ? "Started" : stale || game.homeWinProbability === null ? "Unavailable" : `${(game.homeWinProbability * 100).toFixed(1)}%`}</td></tr>;
        })}
      </tbody></table></div>
      {!data.slate.length && <p>No games listed for this Eastern date.</p>}
      {data.slate.length > 0 && <div className="nfl-slate__cards"><h3>Game cards</h3>
        {data.slate.map((game) => {
          const started = game.started || clock.date > game.dateEt || (clock.date === game.dateEt && clock.time >= game.timeEt);
          const available = !started && !stale && game.homeWinProbability !== null;
          const atsPick = !started && !stale ? data.ats?.picks.find((pick) => pick.gameId === game.id) : undefined;
          const winner = !available ? "Unavailable" : game.homeWinProbability! > 0.5 ? game.home : game.homeWinProbability! < 0.5 ? game.away : "No lean";
          return <details key={game.id} open><summary>{game.away} at {game.home} · {game.timeEt} ET{started ? " · Started" : ""}</summary>
            <dl>
              <dt>Date / sport</dt><dd>{game.dateEt} · NFL</dd>
              <dt>Engine</dt><dd>{data.model} · straight-up winner baseline</dd>
              <dt>Market / source line</dt><dd>ATS · {started ? "Game started" : stale ? "Source stale" : `${game.home} ${signed(game.homeSpread)}`}</dd>
              <dt>ATS pick</dt><dd>{atsPick ? `${atsPick.team} ${signed(atsPick.line)} · experimental ${data.ats!.model}` : "Unavailable · no eligible pregame pick"}</dd>
              <dt>Baseline winner lean</dt><dd>{winner}</dd>
              <dt>Home-win estimate</dt><dd>{available ? `${(game.homeWinProbability! * 100).toFixed(1)}%` : "Unavailable"}</dd>
              <dt>Sports Modal confidence / units</dt><dd>Unavailable</dd>
              <dt>Benchmark pick</dt><dd>Unavailable</dd>
            </dl>
            {atsPick && data.ats && <p>Historical ATS check on unverified archived lines: {data.ats.backtests.map((test) => `${test.season}: ${test.wins} W / ${test.losses} L / ${test.pushes} P`).join(" · ")}. No verified betting edge.</p>}
            {atsPick && role === "Governor" && <div><p>Enter your own confidence; the model does not calculate it.</p><label>Your confidence (0–1) <input type="number" min="0" max="1" step="0.01" value={confidenceByGame[game.id] ?? ""} onChange={(event) => setConfidenceByGame((values) => ({ ...values, [game.id]: event.target.value }))} /></label>{" "}<label>Target-profit units <input type="number" min="0.01" max="100" step="0.01" value={unitsByGame[game.id] ?? "1"} onChange={(event) => setUnitsByGame((values) => ({ ...values, [game.id]: event.target.value }))} /></label>{" "}
              <button type="button" disabled={recordBusy} onClick={() => void record(atsPick, game)}>Record ATS pick</button></div>}
            {onAskBemax && <button type="button" disabled={askDisabled || !available} onClick={() => {
              const current = Date.now(), currentEt = easternClock(current);
              if (!available || current - Date.parse(data.sourceUpdatedAt) > 15 * 60 * 1000 || currentEt.date > game.dateEt ||
                  (currentEt.date === game.dateEt && currentEt.time >= game.timeEt)) { setNow(current); return; }
              onAskBemax(`Explain this NFL matchup using the following source-reported snapshot: ${game.away} at ${game.home}, ${game.dateEt} at ${game.timeEt} Eastern. Source: ${data.source.name}, file updated ${data.sourceUpdatedAt}, retrieved ${data.fetchedAt}. Home ATS line ${signed(game.homeSpread)}; ${data.model} gives an estimated home win chance of ${(game.homeWinProbability! * 100).toFixed(1)}%. This is a straight-up baseline, not an ATS pick. ${atsPick ? `A separate experimental ${data.ats!.model} ATS pick is ${atsPick.team} ${signed(atsPick.line)}; its historical results are not independently validated.` : "No ATS pick is available."} Explain the limitations and missing information; do not invent injuries, a benchmark pick, or a betting edge.`);
            }}>Ask BEEMAX about this game</button>}
          </details>;
        })}
      </div>}
      {recordMessage && <p role="status">{recordMessage}</p>}
      <h3>Historical check · {data.model}</h3>
      <p>Fixed Elo baseline using earlier completed games; each day's forecasts use only earlier dates. The comparison uses the prior home-win rate. Ties are excluded from these scores.</p>
      <ul>{data.backtests.map((test) => <li key={test.season}>{test.season}: {test.games} games · winner accuracy {test.games ? `${(100 * test.correct / test.games).toFixed(1)}%` : "Unavailable"} · model Brier {score(test.brier)} · baseline Brier {score(test.baselineBrier)}</li>)}</ul>
      {data.ats && <><h3>Experimental ATS check · {data.ats.model}</h3><p>Estimates use earlier-game ratings and margins. Historical line timestamps are not independently verified; these results are not a betting edge.</p>
        <ul>{data.ats.backtests.map((test) => <li key={test.season}>{test.season}: {test.wins} W / {test.losses} L / {test.pushes} P · {test.wins + test.losses ? `${(100 * test.wins / (test.wins + test.losses)).toFixed(1)}% excluding pushes` : "Unavailable"}</li>)}</ul></>}
    </div>}
    <AutomaticLedger />
    <OddsProvider />
    <AtsLedger refreshToken={ledgerRevision} />
    <p className="nfl-slate__note">These are experimental baselines, not the Sports Modal or a validated betting edge. They exclude injuries and many other factors. Historical lines and outcomes have not been independently verified. Source-file update time is not the time each sportsbook line changed; confirm current odds directly. Recording a pick does not place a bet.</p>
  </section>;
}
