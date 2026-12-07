import { describe, expect, it } from "vitest";
import { BEACON_MOVE_LIMIT, moveBeaconRun, startBeaconRun, type BeaconDirection } from "../game/beacon-run.js";

describe("Beacon Run", () => {
  const run = (directions: BeaconDirection[]) => directions.reduce(moveBeaconRun, startBeaconRun());
  it("collects every beacon and wins only on return to base", () => {
    const route: BeaconDirection[] = [ ...Array<BeaconDirection>(4).fill("east"), ...Array<BeaconDirection>(4).fill("south"), ...Array<BeaconDirection>(4).fill("west") ];
    const before = run(route);
    expect(before.collected).toEqual(["A", "B", "C"]);
    expect(before.status).toBe("playing");
    const won = run([...route,...Array<BeaconDirection>(4).fill("north")]);
    expect(won.status).toBe("won");
    expect(won.moves).toBe(16);
    expect(moveBeaconRun(won,"east")).toEqual(won);
  });
  it("does not count blocked moves and ends the run at the limit", () => {
    const atTop = run(["north"]);
    const blocked = moveBeaconRun(atTop,"north");
    expect(blocked.moves).toBe(1);
    expect(blocked.position).toEqual(atTop.position);
    expect(blocked.message).toContain("Blocked");
    const lost = run(Array.from({ length: BEACON_MOVE_LIMIT }, (_,i) => i % 2 ? "west" : "east"));
    expect(lost.status).toBe("lost");
    expect(lost.moves).toBe(BEACON_MOVE_LIMIT);
  });
  it("treats the world obstacle as blocked without mutating state", () => {
    const previous = run(["east","east","south"]);
    const blocked = moveBeaconRun(previous,"south");
    expect(blocked.position).toEqual({ x:3, y:2 });
    expect(blocked.moves).toBe(3);
    expect(previous.message).not.toContain("Blocked");
  });
});
