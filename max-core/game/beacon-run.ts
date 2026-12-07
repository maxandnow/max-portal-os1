import { gridPhysics, type Point } from "../world/proof.js";

export type BeaconDirection = "north" | "south" | "east" | "west";
export interface BeaconRunState {
  position: Point;
  collected: readonly string[];
  moves: number;
  status: "playing" | "won" | "lost";
  message: string;
}
export const BEACON_START: Readonly<Point> = Object.freeze({ x: 1, y: 1 });
export const BEACONS = Object.freeze([
  Object.freeze({ id: "A", x: 5, y: 1 }),
  Object.freeze({ id: "B", x: 5, y: 5 }),
  Object.freeze({ id: "C", x: 1, y: 5 }),
]);
export const BEACON_MOVE_LIMIT = 24;
const directions: Record<BeaconDirection, Point> = {
  north: { x: 0, y: -1 }, south: { x: 0, y: 1 }, east: { x: 1, y: 0 }, west: { x: -1, y: 0 },
};
export function startBeaconRun(): BeaconRunState {
  return { position: { ...BEACON_START }, collected: [], moves: 0, status: "playing", message: "Collect all three beacons and return to base." };
}
/** Pure local game logic; blocked moves do not consume a move. */
export function moveBeaconRun(state: BeaconRunState, direction: BeaconDirection): BeaconRunState {
  if (state.status !== "playing") return state;
  const velocity = directions[direction];
  if (!velocity) throw new RangeError("Invalid direction");
  const next = gridPhysics.tick(state.position, velocity, 1);
  if (next.event === "Movement blocked") return { ...state, message: "Blocked. Try another direction." };
  const beacon = BEACONS.find((item) => item.x === next.position.x && item.y === next.position.y && !state.collected.includes(item.id));
  const collected = beacon ? [...state.collected, beacon.id] : state.collected;
  const moves = state.moves + 1;
  const atBase = next.position.x === BEACON_START.x && next.position.y === BEACON_START.y;
  const won = collected.length === BEACONS.length && atBase;
  const status = won ? "won" : moves >= BEACON_MOVE_LIMIT ? "lost" : "playing";
  const message = won ? "All beacons collected. You made it back to base!" : status === "lost" ? "Out of moves. Try the route again."
    : beacon ? `Beacon ${beacon.id} collected.` : collected.length === BEACONS.length ? "All beacons found. Return to base." : "Keep exploring.";
  return { position: next.position, collected, moves, status, message };
}
