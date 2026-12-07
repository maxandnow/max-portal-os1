import { useState, type KeyboardEvent } from "react";
import { BEACONS, BEACON_MOVE_LIMIT, BEACON_START, moveBeaconRun, startBeaconRun, type BeaconDirection } from "../../../../../max-core/game/beacon-run";
import "./beacon-run.css";

export function BeaconRun() {
  const [game, setGame] = useState(startBeaconRun);
  function move(direction: BeaconDirection) { setGame((current) => moveBeaconRun(current, direction)); }
  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    const keys: Record<string, BeaconDirection> = { ArrowUp: "north", ArrowDown: "south", ArrowLeft: "west", ArrowRight: "east" };
    const direction = keys[event.key];
    if (direction) { event.preventDefault(); move(direction); }
  }
  return <section className="beacon-run" aria-labelledby="beacon-run-title">
    <div className="beacon-run__intro"><div><span className="max-games__eyebrow">PLAYABLE PROTOTYPE / 01</span><h2 id="beacon-run-title">Beacon Run</h2>
      <p>Collect three beacons and return to base within {BEACON_MOVE_LIMIT} moves. The dark center tile blocks your path.</p></div>
      <div className="beacon-run__stats"><span>{game.collected.length} / {BEACONS.length} beacons</span><strong>{BEACON_MOVE_LIMIT - game.moves} moves left</strong></div></div>
    <div className="beacon-run__layout">
      <div className="beacon-run__board" tabIndex={0} onKeyDown={handleKeys} role="application" aria-label={`Beacon Run board. Player at column ${game.position.x + 1}, row ${game.position.y + 1}. Focus and use arrow keys to move.`}>
        {Array.from({ length: 49 }, (_, index) => {
          const x = index % 7, y = Math.floor(index / 7), player = game.position.x === x && game.position.y === y;
          const beacon = BEACONS.find((item) => item.x === x && item.y === y && !game.collected.includes(item.id));
          const base = BEACON_START.x === x && BEACON_START.y === y, obstacle = x === 3 && y === 3;
          return <span key={index} aria-hidden="true" className={`beacon-run__tile${obstacle ? " is-obstacle" : ""}${base ? " is-base" : ""}${beacon ? " is-beacon" : ""}${player ? " is-player" : ""}`}>{player ? "●" : beacon ? beacon.id : base ? "⌂" : ""}</span>;
        })}
      </div>
      <div className="beacon-run__side"><p className="beacon-run__legend">● You &nbsp; A/B/C Beacons &nbsp; ⌂ Base</p>
        <p className="beacon-run__message" aria-live="polite">{game.message}</p>
        <div className="beacon-run__controls" aria-label="Beacon Run movement">
          {(["north", "west", "south", "east"] as const).map((direction) => <button key={direction} type="button" disabled={game.status !== "playing"} onClick={() => move(direction)}>Move {direction}</button>)}
        </div>
        <button type="button" className="beacon-run__reset" onClick={() => setGame(startBeaconRun())}>Start a new run</button>
        <p className="beacon-run__note">Prototype runs in this browser; progress is not saved. Use the buttons or focus the board and use arrow keys.</p>
      </div>
    </div>
  </section>;
}
