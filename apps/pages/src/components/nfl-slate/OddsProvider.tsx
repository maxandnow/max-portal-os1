import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";

type Event = { id: string; homeTeam: string; awayTeam: string; commenceTime: string; completed?: boolean; homeScore?: number | null; awayScore?: number | null; sourceUpdatedAt?: string; bookmaker?: string; marketUpdatedAt?: string; homeLine?: number; homePrice?: number; awayLine?: number; awayPrice?: number };
type Feed = { configured: boolean; sourceUrl: string; last: { attemptedAt: string; finishedAt: string | null; error: string | null } | null; observations: Array<{ kind: "odds" | "score"; observedAt: string; event: Event }> };
const sign = (x: number | undefined) => x === undefined ? "Unavailable" : x > 0 ? `+${x}` : String(x);
export function OddsProvider() {
  const [feed,setFeed] = useState<Feed>();
  const [error,setError] = useState("");
  const mounted = useRef(false), loading = useRef(false);
  useEffect(() => {
    mounted.current = true;
    async function load() {
      if (loading.current) return;
      loading.current = true;
      try { const data = await api<Feed>("/api/sports/nfl/provider"); if (mounted.current) { setFeed(data); setError(""); } }
      catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Provider feed unavailable"); }
      finally { loading.current = false; }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    return () => { mounted.current = false; window.clearInterval(timer); };
  }, []);
  return <section className="nfl-slate__ledger" aria-label="NFL scores and odds provider">
    <h3>NFL scores and odds · The Odds API</h3>
    {error && <p role="alert">{error}</p>}
    {!feed && !error && <p>Loading provider status…</p>}
    {feed && <>
      {!feed.configured && <p>Provider API key is not configured. nflverse remains available separately.</p>}
      {feed.configured && !feed.last && <p>Waiting for the first scheduled provider update.</p>}
      {feed.last && <p>Last attempted: {feed.last.attemptedAt} · {feed.last.error ?? (feed.last.finishedAt ? "Update received" : "Update in progress")}</p>}
      <p>Updates run at most every six hours to limit free-tier usage. Odds are snapshots and may have changed; scores marked complete are provider-reported, not independently verified. <a href={feed.sourceUrl} target="_blank" rel="noopener noreferrer">Source</a></p>
      {feed.observations.map(({ kind,observedAt,event }) => <article key={`${kind}-${event.id}`}>
        <h4>{event.awayTeam} at {event.homeTeam}</h4>
        {kind === "score" ? <p>{event.completed ? "Provider reports final" : "Not completed"}: {event.awayScore ?? "Unavailable"}–{event.homeScore ?? "Unavailable"} · Updated {event.sourceUpdatedAt}</p>
          : <p>Snapshot from {event.bookmaker}: {event.awayTeam} {sign(event.awayLine)} ({sign(event.awayPrice)}) · {event.homeTeam} {sign(event.homeLine)} ({sign(event.homePrice)}) · Market updated {event.marketUpdatedAt}</p>}
        <p>Retrieved {observedAt}</p>
      </article>)}
    </>}
  </section>;
}
