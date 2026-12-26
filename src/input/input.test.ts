import { describe, expect, it } from "vitest";
import { makeStormShip, stepStormShip } from "../flight/storm";
import { makeSteering, steer } from "../flight/steering";
import { defaultSettings, parseSettings } from "../settings/settings";
import { actionList, defaultBindings, rebind } from "./bindings";
import { deadzone, idleInput } from "./frame";

const dt = 1 / 60;

describe("steering", () => {
  it("holds a straight line when nobody touches the controls", () => {
    const ship = makeStormShip(0, 300, 0, 0.4);
    ship.pitch = 0;
    for (let step = 0; step < 600; step += 1) {
      stepStormShip(ship, idleInput, { assist: true, padDistance: 9999, seaLevel: -2, time: step * dt }, dt);
    }
    expect(ship.yaw).toBeCloseTo(0.4, 5);
    expect(ship.pitch).toBeCloseTo(0, 5);
  });

  it("turns by about the amount the mouse moved, then stops", () => {
    const steering = makeSteering();
    let yaw = steer(steering, { ...idleInput, aimX: 0.3 }, 1.2, dt).yaw;
    for (let step = 0; step < 240; step += 1) yaw += steer(steering, idleInput, 1.2, dt).yaw;
    expect(yaw).toBeLessThan(-0.25);
    expect(yaw).toBeGreaterThan(-0.45);
    expect(Math.abs(steering.yawRate)).toBeLessThan(0.001);
  });

  it("recovers level flight from a dive when the assist is on", () => {
    const ship = makeStormShip(0, 60, 0, 0);
    for (let step = 0; step < 900; step += 1) {
      stepStormShip(ship, { ...idleInput, turnY: step < 120 ? -1 : 0 }, { assist: true, padDistance: 9999, seaLevel: -2, time: 0 }, dt);
      expect(ship.y).toBeGreaterThan(-2);
    }
  });
});

describe("bindings and settings", () => {
  it("moves a key to its new action without leaving a duplicate", () => {
    const next = rebind(defaultBindings, "jump", "KeyE");
    expect(next.jump).toEqual(["KeyE"]);
    expect(next.interact).toEqual([]);
    expect(rebind(defaultBindings, "jump", "Escape")).toBe(defaultBindings);
  });

  it("repairs damaged or missing saved settings", () => {
    expect(parseSettings(null)).toEqual(defaultSettings);
    const parsed = parseSettings({ sensitivity: "fast", volume: 9, quality: "ultra", invertY: true, bindings: { jump: 4 } });
    expect(parsed.sensitivity).toBe(1);
    expect(parsed.volume).toBe(1);
    expect(parsed.quality).toBe("medium");
    expect(parsed.invertY).toBe(true);
    expect(Object.keys(parsed.bindings).sort()).toEqual([...actionList].sort());
    expect(parsed.bindings.jump).toEqual(["Space"]);
  });

  it("ignores stick drift", () => {
    expect(deadzone(0.1)).toBe(0);
    expect(deadzone(-1)).toBe(-1);
  });
});
