import { describe, expect, it } from "vitest";
import { idleInput, type InputFrame } from "../input/frame";
import { makeCharacter, stepCharacter } from "./character";
import { ladders, padCentre, solids, spots, type SpotId } from "./level";
import {
  bridgeBreaksAt,
  canLand,
  createMission,
  escapeSeconds,
  guideSpot,
  liftoffSeconds,
  shipRestHeight,
  spotInReach,
  stepMission,
  type Cue,
  type MissionState
} from "./mission";
import { waypoint } from "./route";

const dt = 1 / 60;
const options = { assist: true };
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Plays the mission the way a person would: only through the input frame. */
class Pilot {
  cues: Cue[] = [];
  constructor(public state: MissionState) {}

  step(input: Partial<InputFrame> = {}) {
    this.cues.push(...stepMission(this.state, { ...idleInput, ...input }, options, dt));
  }

  wait(seconds: number) {
    for (let time = 0; time < seconds; time += dt) this.step();
  }

  face(x: number, z: number) {
    const { character } = this.state;
    const wanted = Math.atan2(-(x - character.x), -(z - character.z));
    return -turn(character.yaw, wanted);
  }

  walk(x: number, z: number, extra: Partial<InputFrame> = {}, within = 0.35) {
    for (let step = 0; step < 60 * 40; step += 1) {
      const { character } = this.state;
      if (Math.hypot(x - character.x, z - character.z) < within) return;
      if (this.state.phase === "failed") throw new Error(`failed: ${this.state.failReason}`);
      this.step({ aimX: this.face(x, z), moveY: 1, ...extra });
    }
    const { character } = this.state;
    throw new Error(`stuck at ${character.x.toFixed(1)}, ${character.y.toFixed(1)}, ${character.z.toFixed(1)} going to ${x}, ${z}`);
  }

  use(id: SpotId) {
    const [x, , z] = spots[id].position;
    this.step({ aimX: this.face(x, z) });
    this.step({ interact: true, interactHeld: true });
  }

  hold(id: SpotId, until: () => boolean) {
    const [x, , z] = spots[id].position;
    this.step({ aimX: this.face(x, z) });
    for (let step = 0; step < 60 * 60 && !until(); step += 1) this.step({ interactHeld: true });
    expect(until()).toBe(true);
  }

  climbTo(height: number, lookX: 1 | -1) {
    for (let step = 0; step < 60 * 15 && this.state.character.y < height; step += 1) {
      this.step({ aimX: this.face(this.state.character.x + lookX, this.state.character.z), moveY: 1 });
    }
    expect(this.state.character.y).toBeGreaterThanOrEqual(height);
  }

  climbDown(height: number, lookX: 1 | -1) {
    for (let step = 0; step < 60 * 15 && this.state.character.y > height; step += 1) {
      this.step({ aimX: this.face(this.state.character.x + lookX, this.state.character.z), moveY: -1 });
    }
    expect(this.state.character.y).toBeLessThanOrEqual(height + 0.05);
  }
}

function flyIn(pilot: Pilot) {
  for (let step = 0; step < 60 * 90 && !canLand(pilot.state); step += 1) {
    const { ship } = pilot.state;
    const distance = Math.hypot(ship.x + 34.8, ship.z - 1.2);
    const yaw = Math.atan2(ship.x + 34.8, ship.z - 1.2);
    const pitch = Math.atan2(24 - ship.y, distance);
    pilot.step({
      turnX: Math.max(-1, Math.min(1, -turn(ship.yaw, yaw) * 2)),
      turnY: Math.max(-1, Math.min(1, (pitch - ship.pitch) * 2)),
      moveY: distance > 300 ? 1 : 0
    });
  }
  expect(canLand(pilot.state)).toBe(true);
  pilot.step({ interact: true });
  for (let step = 0; step < 60 * 14 && pilot.state.phase === "landing"; step += 1) pilot.step();
  expect(pilot.state.phase).toBe("secure");
}

function restorePower(pilot: Pilot) {
  pilot.walk(-9, 0);
  pilot.walk(-6.6, -1.2);
  pilot.walk(-6.6, -7.4);
  pilot.walk(-4, -7.4);
  pilot.walk(-2, 7.6);
  pilot.use("breaker");
  expect(pilot.state.phase).toBe("pumps");
}

function startPumps(pilot: Pilot) {
  pilot.walk(4.5, 0);
  pilot.walk(9, -3.9);
  pilot.use("pumpB");
  pilot.walk(8, 2.8);
  pilot.use("pumpC");
  pilot.walk(4.5, 0);
  pilot.walk(2, -4);
  pilot.use("pumpA");
  expect(pilot.state.phase).toBe("log");
}

function climbToDish(pilot: Pilot) {
  pilot.walk(-6.6, 0.6);
  pilot.walk(-2, 0);
  pilot.walk(2, -3.6);
  pilot.use("log");
  pilot.walk(5, 0);
  pilot.walk(6.8, 0);
  pilot.climbTo(4.3, 1);
  pilot.walk(8.6, 0);
  pilot.walk(8.6, 2);
  pilot.walk(3.5, 2);
  pilot.walk(1.7, 0);
  pilot.climbTo(14, -1);
  pilot.walk(-1.6, 0);
}

function climbDownToRoom(pilot: Pilot) {
  pilot.walk(1.6, 0);
  pilot.climbDown(4.3, -1);
  pilot.walk(3.5, 2);
  pilot.walk(8.6, 2);
  pilot.walk(8.6, 0);
  pilot.walk(7, 0);
  pilot.climbDown(0, 1);
}

function runToShip(pilot: Pilot) {
  pilot.walk(2, 0, { boost: true });
  pilot.walk(-6.6, 0, { boost: true });
  pilot.walk(-15, 0, { boost: true });
  if (pilot.state.bridgeBroken) pilot.step({ aimX: pilot.face(-29, 0), moveY: 1, boost: true, jump: true });
  pilot.walk(-27.4, 0, { boost: true });
  pilot.use("ship");
  expect(pilot.state.phase).toBe("liftoff");
  pilot.wait(liftoffSeconds + 0.1);
  expect(pilot.state.phase).toBe("complete");
}

describe("Miller mission", () => {
  it("can be finished from the first second to the last, letters included", () => {
    const pilot = new Pilot(createMission());
    flyIn(pilot);
    pilot.walk(-28, 3.8);
    pilot.use("clamp");
    expect(pilot.state.checkpoint).toBe("secured");
    pilot.walk(-27, 0);
    restorePower(pilot);
    startPumps(pilot);
    expect(pilot.state.checkpoint).toBe("pumped");
    pilot.walk(-4, -7.4);
    pilot.walk(-6.6, -7.4);
    pilot.walk(-6.6, -1.2);
    climbToDish(pilot);
    pilot.hold("dish", () => pilot.state.phase === "escape");
    expect(pilot.state.checkpoint).toBe("aligned");
    climbDownToRoom(pilot);
    pilot.walk(-1, 3.8);
    pilot.hold("letters", () => pilot.state.lettersSent);
    runToShip(pilot);
    expect(pilot.state.lettersSent).toBe(true);
    console.info(`Perfect run: ${pilot.state.elapsed.toFixed(0)} s`);
  });

  it("lets a player skip the letters", () => {
    const pilot = new Pilot(createMission({ checkpoint: "aligned", elapsed: 200 }));
    climbDownToRoom(pilot);
    runToShip(pilot);
    expect(pilot.state.lettersSent).toBe(false);
  });

  it("can still be escaped by jumping the gap after the bridge breaks", () => {
    const pilot = new Pilot(createMission({ checkpoint: "aligned", elapsed: 200 }));
    pilot.wait(bridgeBreaksAt + 1);
    expect(pilot.state.bridgeBroken).toBe(true);
    climbDownToRoom(pilot);
    runToShip(pilot);
  });

  it("restarts from every checkpoint in a state that can be finished", () => {
    const secured = new Pilot(createMission({ checkpoint: "secured", elapsed: 60 }));
    restorePower(secured);
    startPumps(secured);
    const pumped = new Pilot(createMission({ checkpoint: "pumped", elapsed: 120 }));
    climbToDish(pumped);
    pumped.hold("dish", () => pumped.state.phase === "escape");
  });

  it("trips the breaker when the pumps are started in the wrong order", () => {
    const pilot = new Pilot(createMission({ checkpoint: "secured", elapsed: 0 }));
    restorePower(pilot);
    pilot.walk(2, -4);
    pilot.use("pumpA");
    expect(pilot.state.phase).toBe("breaker");
    expect(pilot.state.breakerOn).toBe(false);
    expect(pilot.cues).toContain("fault");
  });

  it("keeps the control room shut until the pumps run", () => {
    const pilot = new Pilot(createMission({ checkpoint: "secured", elapsed: 0 }));
    pilot.walk(-6, 0);
    expect(() => pilot.walk(-2, 0)).toThrow(/stuck/);
  });

  it("fails when the station sinks, when you fall, and when you miss the jump", () => {
    const sunk = new Pilot(createMission({ checkpoint: "aligned", elapsed: 0 }));
    sunk.wait(escapeSeconds + 1);
    expect(sunk.state.failReason).toBe("sunk");

    const fallen = new Pilot(createMission({ checkpoint: "aligned", elapsed: 0 }));
    Object.assign(fallen.state.character, { x: 2.6, y: 13.9, z: 0, grounded: false, fallFrom: 13.9 });
    fallen.wait(3);
    expect(fallen.state.failReason).toBe("fall");

    const wet = new Pilot(createMission({ checkpoint: "aligned", elapsed: 0 }));
    wet.wait(bridgeBreaksAt + 1);
    Object.assign(wet.state.character, { x: -14, y: 0, z: 0, fallFrom: 0 });
    expect(() => wet.walk(-24, 0)).toThrow(/failed: sea/);
  });

  it("sends a crash into the sea back to the start when the assist is off", () => {
    const state = createMission();
    for (let step = 0; step < 60 * 20 && state.phase === "approach"; step += 1) {
      stepMission(state, { ...idleInput, turnY: -1, moveY: 1 }, { assist: false }, dt);
    }
    expect(state.failReason).toBe("crash");
    expect(state.checkpoint).toBe("approach");
  });
});

describe("walking", () => {
  const still = { solids, ladders, waterLevel: -Infinity, windX: 0, windZ: 0, holding: false };

  it("never tunnels through walls on a slow computer", () => {
    const character = makeCharacter(4, 0, 0, 0);
    for (let step = 0; step < 100; step += 1) stepCharacter(character, { ...idleInput, moveY: 1, boost: true }, still, 0.1);
    expect(character.z).toBeGreaterThan(-6);
  });

  it("stays put without input, and floats instead of drowning", () => {
    const character = makeCharacter(4, -6, 0, 0);
    for (let step = 0; step < 600; step += 1) stepCharacter(character, idleInput, { ...still, waterLevel: -3 }, dt);
    expect(character.x).toBeCloseTo(4);
    expect(character.y + 1.65).toBeGreaterThan(-3);
  });
});

describe("landing", () => {
  it("puts the ship on the pad from any side, without a jump and without going through the water or the deck", () => {
    for (let turn = 0; turn < 12; turn += 1) {
      const angle = (turn / 12) * Math.PI * 2;
      for (const [far, height, heading] of [[30, 6, 0], [40, 25, 1.4], [20, 34, -2.5], [38, 14, 3.1]]) {
        const pilot = new Pilot(createMission());
        const { ship } = pilot.state;
        Object.assign(ship, { x: padCentre.x + Math.sin(angle) * far, y: height, z: padCentre.z + Math.cos(angle) * far, yaw: angle + heading, pitch: -0.1, speed: 36 });
        pilot.step({ interact: true });
        expect(pilot.state.phase).toBe("landing");
        let fastest = 0;
        let sharpest = 0;
        let before = { x: ship.x, y: ship.y, z: ship.z };
        let speedBefore: number | null = null;
        while (pilot.state.phase === "landing") {
          pilot.step();
          const speed = Math.hypot(ship.x - before.x, ship.y - before.y, ship.z - before.z) / dt;
          fastest = Math.max(fastest, speed);
          if (speedBefore !== null) sharpest = Math.max(sharpest, Math.abs(speed - speedBefore) / dt);
          speedBefore = speed;
          before = { x: ship.x, y: ship.y, z: ship.z };
          const overPad = Math.abs(ship.x - padCentre.x) < 1.5 && Math.abs(ship.z - padCentre.z) < 1.5;
          if (!overPad) expect(ship.y).toBeGreaterThan(3.6);
          expect(ship.y).toBeGreaterThan(1.9);
        }
        expect(fastest).toBeLessThan(45);
        expect(sharpest).toBeLessThan(45);
        expect(ship).toMatchObject({ ...padCentre, y: shipRestHeight, yaw: 0, pitch: 0, roll: 0 });
      }
    }
  });
});

describe("the marker", () => {
  it("leads from the ship to every step and back, one reachable place at a time", () => {
    const pilot = new Pilot(createMission());
    flyIn(pilot);
    const seen: string[] = [];
    for (let step = 0; step < 60 * 400 && pilot.state.phase !== "liftoff"; step += 1) {
      const { state } = pilot;
      if (state.phase === "failed") throw new Error(`failed: ${state.failReason} after ${seen.join(", ")}`);
      const next = waypoint(state)!;
      if (seen[seen.length - 1] !== next.name) seen.push(next.name);
      const ready = spotInReach(state) !== null && spotInReach(state) === guideSpot(state);
      const atGap = state.bridgeBroken && state.character.x < -15.9 + 0.5 && state.character.x > -16.5;
      const { character } = state;
      const aimX = pilot.face(next.x, next.z);
      if (ready) pilot.step({ aimX, interact: step % 2 === 0, interactHeld: true });
      else pilot.step({ aimX: character.climbing && Math.abs(aimX) > 2 ? 0 : aimX, moveY: 1, jump: atGap });
    }
    expect(pilot.state.phase).toBe("liftoff");
    expect(seen).toEqual(expect.arrayContaining(["Tie-down", "Bridge", "Stairs", "Breaker", "Pump A", "Pump B", "Pump C", "Control room", "Crew log", "Ladder", "Mast ladder", "Dish crank", "Godwit"]));
  });
});
