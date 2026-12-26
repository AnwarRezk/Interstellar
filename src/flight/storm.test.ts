import { describe, expect, it } from "vitest";
import { idleInput, type InputFrame } from "../input/frame";
import { makeStormShip, stepStormShip, type StormShip } from "./storm";

function fly(ship: StormShip, input: Partial<InputFrame>, assist: boolean, seconds = 1) {
  for (let time = 0; time < seconds; time += 1 / 60) {
    stepStormShip(ship, { ...idleInput, ...input }, { assist, padDistance: 1000, seaLevel: 0, time }, 1 / 60);
  }
  return ship;
}

describe("storm flight", () => {
  it("turns without climbing or diving when the assist is on", () => {
    const ship = fly(makeStormShip(0, 300, 0, 0), { turnX: -1 }, true);
    expect(ship.yaw).toBeGreaterThan(0.7);
    expect(ship.roll).toBeGreaterThan(0);
    expect(ship.pitch).toBeCloseTo(-0.08);
  });

  it("turns toward the bank when a rolled ship pulls up without the assist", () => {
    const left = makeStormShip(0, 300, 0, 0);
    left.roll = 1;
    expect(fly(left, { turnY: 1 }, false, 0.5).yaw).toBeGreaterThan(0.2);
    const right = makeStormShip(0, 300, 0, 0);
    right.roll = -1;
    expect(fly(right, { turnY: 1 }, false, 0.5).yaw).toBeLessThan(-0.2);
  });
});
