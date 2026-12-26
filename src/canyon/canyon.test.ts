import { describe, expect, it } from "vitest";
import { pieces } from "../audio/pieces";
import { idleInput, type InputFrame } from "../input/frame";
import { canyonLight } from "./shape";
import { createCanyon, goal, isOnFoot, keeperPlace, relayCells, spotInReach, startingCells, stepCanyon, waypoint, type CanyonState, type Checkpoint, type Phase } from "./canyon";
import { CanyonGuide } from "./guide";
import { musicFor } from "./music";
import { bridge, chuteAt, chuteLength, floorY, heaterIds, lift, onSlab, solids, type SpotId } from "./path";
import { parseSave } from "./save";
import { wallX } from "./shape";

const dt = 1 / 60;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

interface Style {
  heaters?: boolean;
  send?: boolean;
  jump?: boolean;
  assist?: boolean;
}

/** Plays through the input frame only, by the marker, the hints and the key that appears beside things. */
class Player {
  guide = new CanyonGuide();
  phases: Phase[] = [];
  heard: string[] = [];
  hints: string[] = [];
  hint: string | null = null;
  coldest = 1;
  constructor(
    public state: CanyonState,
    private style: Style = {}
  ) {}

  step(input: Partial<InputFrame> = {}) {
    const frame = { ...idleInput, ...input };
    stepCanyon(this.state, frame, { assist: this.style.assist ?? true }, dt);
    this.hint = this.guide.step(this.state, frame, true, dt)?.verb ?? null;
    this.coldest = Math.min(this.coldest, this.state.warmth);
    const note = (list: string[], text: string | null | undefined) => text && list[list.length - 1] !== text && list.push(text);
    note(this.phases, this.state.phase);
    note(this.hints, this.hint);
    note(this.heard, this.state.radio[0]?.line.text);
  }

  /** One frame of doing what the screen asks for. */
  follow() {
    const { state, style } = this;
    const { heaters = true, send = false, jump = true } = style;
    if (!isOnFoot(state.phase)) return this.step();
    const spot = spotInReach(state);
    if (spot && spot.startsWith("heater")) {
      if (heaters && state.cells > relayCells) return this.step({ interact: true, interactHeld: true });
    } else if (spot === "send") {
      if (send) return this.step({ interact: state.sending === 0 && !state.said.has("sending"), interactHeld: true });
    } else if (spot) return this.step({ interact: spot === "battery" || spot === "log" || spot === "lift", interactHeld: true });

    const { character } = state;
    let to = waypoint(state);
    if (!to) return this.step();
    // Goes up to a heater it can see, and to the log it means to send.
    const near = (id: SpotId, x: number, z: number, floor: number) =>
      (!id.startsWith("heater") || (heaters && !state.heaters[id as "heater1"] && state.cells > relayCells)) && Math.hypot(x - character.x, z - character.z) < 9 && Math.abs(floor - character.y) < 1;
    if (near("heater1", -1, -60.6, -22) && state.stop < 3) to = { ...to, x: -1.4, z: -60 };
    if (near("heater2", -60.9, 10.6, -46)) to = { ...to, x: -60.9, z: 10 };
    if (near("heater3", -46.8, -148, floorY)) to = { ...to, x: -46.4, z: -148 };
    if (state.phase === "leave" && state.said.has("asked") && character.z < -179 && send && !state.sent) to = { ...to, x: -44.7, z: -189 };
    const wanted = Math.atan2(character.x - to.x, character.z - to.z);
    const off = turn(character.yaw, wanted);
    this.step({
      aimX: -Math.max(-0.08, Math.min(0.08, off)),
      moveY: Math.abs(off) < 0.6 || character.climbing ? 1 : 0,
      jump: jump && this.hint === "Jump the gap" && character.x < bridge.gapFrom + 0.7
    });
  }

  until(done: (state: CanyonState) => boolean, seconds: number) {
    for (let time = 0; time < seconds; time += dt) {
      if (done(this.state)) return;
      this.follow();
    }
    const { phase, character, stop } = this.state;
    throw new Error(`stuck in ${phase}, stop ${stop}, at ${character.x.toFixed(1)}, ${character.y.toFixed(1)}, ${character.z.toFixed(1)}`);
  }
}

const over = (state: CanyonState) => state.phase === "complete";

describe("All well", () => {
  it("can be finished by doing only what the screen asks", () => {
    const player = new Player(createCanyon());
    player.until(over, 600);
    expect(player.phases).toEqual(["arrive", "battery", "descend", "slide", "floor", "thaw", "power", "log", "wake", "leave", "out", "ride", "above", "complete"]);
    expect(player.state.cells).toBe(startingCells - relayCells - heaterIds.length);
    expect(player.state.sent).toBe(false);
    console.info(`Straight run: ${player.state.elapsed.toFixed(0)} s, coldest ${player.coldest.toFixed(2)}`);
  });

  it("wakes the keeper with a saved cell, without taking the suit's heat", () => {
    const player = new Player(createCanyon(), { heaters: false, send: true });
    player.until(over, 600);
    expect(player.state.sent).toBe(true);
    expect(player.state.suitCold).toBe(false);
    expect(player.heard.join()).toContain("I read it twice");
  });

  it("makes the ride cold for someone who spent every spare cell and still wakes the keeper", () => {
    const player = new Player(createCanyon(), { send: true });
    player.until(over, 600);
    expect(player.state.suitCold).toBe(true);
    expect(player.state.warmth).toBeLessThan(0.3);
    expect(player.heard.join()).toContain("all we have left is your suit's");
  });

  it("keeps the sleep room shut until the log has been read", () => {
    const state = createCanyon({ checkpoint: "awake", elapsed: 0 });
    Object.assign(state.character, { x: -42.3, z: -180, yaw: Math.PI });
    for (let time = 0; time < 4; time += dt) stepCanyon(state, { ...idleInput, moveY: 1 }, { assist: true }, dt);
    expect(state.character.z).toBeLessThan(-178);
  });

  it("brings the keeper up in the lift, however fast the player leaves", () => {
    [true, false].forEach((send) => {
      const player = new Player(createCanyon({ checkpoint: "awake", elapsed: 0 }), { send });
      player.until((state) => state.phase === "ride", 200);
      player.step();
      const { x, y, z } = keeperPlace(player.state);
      expect(Math.hypot(x - lift.x, z - lift.z)).toBeLessThan(lift.half);
      expect(y).toBeCloseTo(player.state.character.y, 1);
    });
  });

  it("catches whoever misses the gap, and leads them back up", () => {
    const player = new Player(createCanyon(), { jump: false });
    player.until((state) => state.character.grounded && onSlab(state.character.x, state.character.y, state.character.z), 300);
    expect(waypoint(player.state)!.name).toBe("Ladder");
    player.until(over, 600);
  });

  it("burns a spare cell for someone who stands still, but never the relay's three", () => {
    const player = new Player(createCanyon());
    player.until((state) => state.phase === "descend", 60);
    for (let time = 0; time < 700; time += dt) player.step();
    expect(player.state.phase).toBe("descend");
    expect(player.state.cells).toBe(relayCells);
    expect(player.state.warmth).toBeGreaterThan(0);
    player.until(over, 600);
  });

  it("lets the cold end the run only without the assist", () => {
    const player = new Player(createCanyon(), { assist: false });
    player.until((state) => state.phase === "descend", 60);
    for (let time = 0; time < 200; time += dt) player.step();
    expect(player.state.failReason).toBe("cold");
  });

  it("keeps the last three cells out of the heaters", () => {
    const state = createCanyon({ checkpoint: "floor", elapsed: 0, cells: relayCells });
    Object.assign(state.character, { x: -46, z: -147, yaw: Math.PI / 4 });
    expect(spotInReach(state)).toBe("heater3");
    stepCanyon(state, { ...idleInput, interact: true }, { assist: true }, dt);
    expect(state.cells).toBe(relayCells);
    expect(state.heaters.heater3).toBe(false);
  });

  it("restarts from every checkpoint in a state that can be finished", () => {
    (["rim", "bridge", "floor", "awake"] satisfies Checkpoint[]).forEach((checkpoint) =>
      [true, false].forEach((send) => {
        const player = new Player(createCanyon({ checkpoint, elapsed: 10 }), { send });
        player.until(over, 600);
        expect(player.state.sent).toBe(send);
      })
    );
  });

  it("can be climbed down and up a ladder while looking any way", () => {
    [0, 1, 2, 3, 4, 5].forEach((yaw) => {
      const state = createCanyon({ checkpoint: "floor", elapsed: 0 });
      Object.assign(state.character, { x: -40.6, y: floorY - 0.4, z: -184, yaw, grounded: false });
      for (let time = 0; time < 5; time += dt) stepCanyon(state, { ...idleInput, moveY: 1 }, { assist: true }, dt);
      expect(state.phase).toBe("thaw");
    });
  });

  it("always has a goal and a place to go while the player is walking", () => {
    const player = new Player(createCanyon());
    for (let time = 0; time < 600 && !over(player.state); time += dt) {
      player.follow();
      if (!isOnFoot(player.state.phase)) continue;
      expect(goal(player.state)).not.toBeNull();
      if (player.state.radio[0]?.line.speaker !== "The keeper" && !(player.state.phase === "leave" && !player.state.said.has("asked"))) expect(waypoint(player.state)).not.toBeNull();
    }
  });
});

describe("the canyon", () => {
  it("keeps its walls off the path", () => {
    solids
      .filter(({ look }) => look === "step")
      .forEach(({ id, min, max }) => {
        const z = (min[2] + max[2]) / 2;
        for (let y = max[1] + 0.3; y < max[1] + 3; y += 0.5) {
          if (id.startsWith("steps-c")) expect(wallX(-1, y, z)).toBeLessThanOrEqual(-61.9);
          else expect(wallX(1, y, z)).toBeGreaterThanOrEqual(id.startsWith("steps-a") ? -0.1 : -4.1);
        }
      });
  });

  it("has a frozen fall that always goes down, clear of both walls", () => {
    expect(chuteLength).toBeGreaterThan(90);
    for (let share = 0.02; share < 1; share += 0.02) {
      const [x, y, z] = chuteAt(share);
      expect(y).toBeLessThan(chuteAt(share - 0.02)[1] + 0.01);
      expect(x).toBeGreaterThan(wallX(-1, y + 1, z) + 1);
      expect(x).toBeLessThan(wallX(1, y + 1, z) - 1);
    }
  });

  it("lights up outwards from the relay", () => {
    expect(canyonLight(0)).toBe(0);
    expect(canyonLight(100)).toBeGreaterThan(canyonLight(50));
  });
});

describe("the save and the music", () => {
  it("accepts only what it wrote", () => {
    expect(parseSave(null)).toEqual({ current: null, finished: false, logSent: false });
    expect(parseSave({ current: { checkpoint: "nowhere", elapsed: 3 } }).current).toBeNull();
    const current = { checkpoint: "bridge", elapsed: 90, cells: 5, heaters: ["heater1", "x"] };
    expect(parseSave({ current, logSent: true })).toEqual({ current: { ...current, heaters: ["heater1"] }, finished: false, logSent: true });
    expect(createCanyon({ checkpoint: "bridge", elapsed: 1, cells: -4 }).cells).toBe(relayCells);
  });

  it("only asks for pieces that exist", () => {
    const state = createCanyon();
    (["arrive", "descend", "slide", "log", "ride", "above", "failed"] satisfies Phase[]).forEach((phase) => {
      const { piece } = musicFor({ ...state, phase });
      if (piece) expect(pieces[piece]).toBeDefined();
    });
  });
});
