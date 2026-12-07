import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";

interface Entry {
  prediction: { id: string; gameDate: string; awayTeam: string; homeTeam: string; pickTeam: string; line: number;
    model: string; sourceUrl: string; sourceUpdatedAt: string; preparedAt: string; recordHash: string };
  observation: { homeScore: number; awayScore: number; sourceUpdatedAt: string } | null;
  provisionalResult: "W" | "L" | "P" | null;
  providerQuote?: { bookmaker: string; line: number; price: number; marketUpdatedAt: string; observedAt: string } | null;
  providerFinal?: { eventId: string; homeScore: number; awayScore: number; sourceUpdatedAt: string; observedAt: string; result: "W" | "L" | "P" } | null;
}
interface ModelSummary { model: string; recorded: number; awaitingScore: number; wins: number; losses: number; pushes: number; winRate: number | null }
interface AutomaticLedgerResponse { entries: Entry[]; modelSummaries: ModelSummary[]; quotePolicy?: "provider_required" | "nflverse_only"; status: { lastAttempt: string | null; lastSuccess: string | null; error: string | null } | null }
const sign = (value: number) => value > 0 ? `+${value}` : String(value);

/** A shared model record, distinct from the Governor's own manual ledger. */
export function AutomaticLedger() {
  const [data, setData] = useState<AutomaticLedgerResponse>();
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    async function load() {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const next = await api<AutomaticLedgerResponse>("/api/sports/nfl/auto-ledger");
        if (mounted.current) { setData(next); setError(""); }
      } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Automatic ledger unavailable."); }
      finally { inFlight.current = false; }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60 * 1000);
    return () => { mounted.current = false; window.clearInterval(timer); };
  }, []);
  return <section className="nfl-slate__ledger" aria-label="Automatic NFL model ledger">
    <h3>Automatic model ledger</h3>
    <p>Shared with signed-in staff. Experimental model records, not personal bets. Confidence and closing lines are unavailable; no wager is placed.</p>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p>Loading model records…</p>}
    {data && <>
      {data.quotePolicy === "provider_required" && <p>New predictions require a fresh matched provider quote. If no quote is available, the model waits.</p>}
      {data.quotePolicy === "nflverse_only" && <p>New predictions currently use nflverse lines; the separate provider is not configured.</p>}
      {!data.status && <p>Waiting for the first scheduled update.</p>}
      {data.status && <p>Last attempt: {data.status.lastAttempt ?? "Unavailable"} · Last successful update: {data.status.lastSuccess ?? "Unavailable"}{data.status.error ? ` · ${data.status.error}` : ""}</p>}
      {!data.entries.length && <p>No automatic pregame predictions recorded yet.</p>}
      {(data.modelSummaries ?? []).map((summary) => <section key={summary.model} aria-label={`Provisional results for ${summary.model}`}>
        <h4>Provisional model results · {summary.model}</h4>
        <p>{summary.recorded} recorded · {summary.awaitingScore} awaiting score · {summary.wins} W / {summary.losses} L / {summary.pushes} P · Win rate: {summary.winRate === null ? "unavailable" : `${(summary.winRate * 100).toFixed(1)}%`}</p>
        <p>Based on the latest 100 records. Scores may be in progress or corrected; this is not a verified record or betting ROI.</p>
      </section>)}
      {data.entries.map(({ prediction: p, observation, provisionalResult, providerFinal, providerQuote }) => <article key={p.id} className="nfl-slate__ledger-entry">
        <h4>{p.awayTeam} at {p.homeTeam} · {p.pickTeam} {sign(p.line)}</h4>
        <p>{p.gameDate} · {p.model} · recorded {p.preparedAt} · confidence: unavailable · closing line: unavailable</p>
        <p><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a> file updated {p.sourceUpdatedAt} · record hash {p.recordHash}</p>
        {providerQuote && <p>Recorded provider quote: {providerQuote.bookmaker} · {sign(providerQuote.line)} ({sign(providerQuote.price)}) · market updated {providerQuote.marketUpdatedAt} · captured {providerQuote.observedAt}. Not a confirmed wager or closing line.</p>}
        {providerFinal && <p>Provider reports final: {p.homeTeam} {providerFinal.homeScore}–{p.awayTeam} {providerFinal.awayScore} · ATS {providerFinal.result} · updated {providerFinal.sourceUpdatedAt}. Not independently verified or settled.</p>}
        {observation ? <p>Source-reported score: {p.homeTeam} {observation.homeScore}–{p.awayTeam} {observation.awayScore} · provisional ATS {provisionalResult}. The score is not independently verified as final or settled.</p> : <p>Awaiting a source-reported score.</p>}
      </article>)}
      <p>Shows the 100 most recent records. A source-file timestamp is not a sportsbook quote time. Historical checks do not establish a betting edge.</p>
    </>}
  </section>;
}
