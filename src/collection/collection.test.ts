import { describe, expect, it } from "vitest";
import { idleInput, type InputFrame } from "../input/frame";
import { createCollection, isOnFoot, stepCollection, usable, waypoint, type Checkpoint, type CollectionState, type Phase } from "./collection";
import { CollectionGuide } from "./guide";
import { parseSave } from "./save";
import { gap, gates } from "./quay";
import { swingingAway } from "./tumble";

const dt = 1 / 60;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const limit = (value: number) => Math.max(-1, Math.min(1, value));

/** Plays through the input frame only, going where the marker points. */
class Player {
  guide = new CollectionGuide();
  heard: string[] = [];
  hints: string[] = [];
  phases: Phase[] = [];
  constructor(
    public state: CollectionState,
    private assist = true
  ) {}

  step(input: Partial<InputFrame> = {}) {
    const frame = { ...idleInput, ...input };
    stepCollection(this.state, frame, { assist: this.assist }, dt);
    const hint = this.guide.step(this.state, frame, true, dt);
    const { radio, phase } = this.state;
    if (hint && this.hints[this.hints.length - 1] !== hint.verb) this.hints.push(hint.verb);
    if (radio[0] && this.heard[this.heard.length - 1] !== radio[0].line.text) this.heard.push(radio[0].line.text);
    if (this.phases[this.phases.length - 1] !== phase) this.phases.push(phase);
  }

  wait(seconds: number, input: Partial<InputFrame> = {}) {
    for (let time = 0; time < seconds; time += dt) this.step(input);
  }

  towards(place: { x: number; y: number; z: number }) {
    const { ship } = this.state;
    const yaw = Math.atan2(ship.x - place.x, ship.z - place.z);
    const pitch = Math.atan2(place.y - ship.y, Math.hypot(place.x - ship.x, place.z - ship.z));
    return { turnX: limit(-turn(ship.yaw, yaw) * 2), turnY: limit((pitch - ship.pitch) * 2) };
  }

  /** One frame of doing what the screen asks for. */
  follow() {
    const { state } = this;
    const next = waypoint(state);
    if (isOnFoot(state.phase) && next) {
      const { character } = state;
      const aimX = -turn(character.yaw, Math.atan2(character.x - next.x, character.z - next.z));
      const atGap = character.z > gap.z1 - 0.2 && character.z < gap.z1 + 0.3;
      this.step(usable(state) ? { aimX, interact: true } : { aimX, moveY: 1, jump: atGap });
    } else if (state.phase === "climb") this.step({ boost: !state.readyToCoast });
    else if (state.phase === "throw") this.step({ interact: usable(state) !== null });
    else if (state.phase === "pull") this.step({ interactHeld: swingingAway(state.tumble) });
    else if (next) this.step({ ...this.towards(next), moveY: 1, boost: this.guide.step(state, idleInput, false, 0)?.verb === "Hold to leave Earth" });
    else this.step();
  }

  until(done: (state: CollectionState) => boolean, seconds: number) {
    for (let time = 0; time < seconds; time += dt) {
      if (done(this.state)) return;
      this.follow();
    }
    throw new Error(`stuck in ${this.state.phase} (${this.state.failReason}) after ${this.phases.join(", ")}`);
  }
}

const from = (checkpoint: Checkpoint) => createCollection({ checkpoint, elapsed: 10 });

describe("First collection", () => {
  it("can be finished by doing only what the screen asks", () => {
    const player = new Player(createCollection());
    player.until((state) => state.phase === "complete", 420);
    expect(player.phases).toEqual(["bag", "walk", "liftoff", "channel", "climb", "quiet", "find", "hold", "throw", "pull", "stow", "choose", "burn", "complete"]);
    expect(player.state.falls).toBe(0);
    expect(player.state.lamps).toBe(gates.length);
    expect(player.state.sackSaved).toBe(false);
    console.info(`Straight run: ${player.state.elapsed.toFixed(0)} s`);
  });

  it("restarts from every checkpoint in a state that can be finished", () => {
    (["quay", "airborne", "orbit", "aboard"] as const).forEach((checkpoint) => {
      const player = new Player(from(checkpoint));
      player.until((state) => state.phase === "complete", 420);
      expect(player.state.failReason).toBeNull();
    });
  });

  it("lets the player go back for the loose sack, and says so at the end", () => {
    const player = new Player(from("aboard"));
    for (let step = 0; step < 60 * 60 && !player.state.sackSaved; step += 1) player.step({ ...player.towards(player.state.sack), moveY: 0.6 });
    expect(player.state.sackSaved).toBe(true);
    player.until((state) => state.phase === "complete", 120);
    expect(player.heard.join()).toContain("You went back for one sack");
  });

  it("leads from anywhere near the bench to the ship without walking into a wall or off an edge", () => {
    for (const [x, z] of [[6.9, 41], [6.9, 44.8], [7.8, 43], [12.4, 46]]) {
      const player = new Player(createCollection());
      player.state.phase = "walk";
      Object.assign(player.state.character, { x, z });
      player.until((state) => state.phase === "liftoff", 40);
      expect(player.state.falls).toBe(0);
    }
  });

  it("puts a player who falls in the mud back on the jetty", () => {
    const player = new Player(createCollection());
    player.until((state) => state.phase === "walk", 30);
    for (let step = 0; step < 60 * 30 && !player.state.falls; step += 1) {
      const { character } = player.state;
      player.step({ aimX: -turn(character.yaw, Math.atan2(character.x - 9.5, character.z)), moveY: 1 });
    }
    expect(player.state.falls).toBe(1);
    expect(player.state.character.y).toBe(0);
    player.until((state) => state.phase === "liftoff", 60);
  });

  it("goes along with a player who climbs before the last lamp", () => {
    const player = new Player(from("airborne"));
    player.wait(6, { turnY: 0.6, moveY: 1 });
    expect(player.state.phase).toBe("climb");
    expect(player.heard.join()).toContain("we could go now");
  });

  it("can't be lost with the assist on, whatever the player does", () => {
    const wild = [
      { turnY: -1, moveY: 1, boost: true },
      { turnX: 1, turnY: 1, moveY: 1 },
      { turnX: -1, turnY: -0.4, moveY: -1 }
    ];
    (["airborne", "orbit", "aboard"] as const).forEach((checkpoint) =>
      wild.forEach((input) => {
        const player = new Player(from(checkpoint));
        player.wait(90, input);
        expect(player.state.failReason).toBeNull();
      })
    );
  });

  it("can crash with the assist off", () => {
    const player = new Player(from("airborne"), false);
    player.wait(12, { turnY: -1, moveY: 1 });
    expect(player.state.failReason).toBe("crash");
  });

  it("never jumps while the ship is flown for the player", () => {
    const player = new Player(createCollection());
    let before = { ...player.state.ship };
    while (player.state.phase !== "complete") {
      player.follow();
      const { ship } = player.state;
      const moved = Math.hypot(ship.x - before.x, ship.y - before.y, ship.z - before.z);
      expect(moved / dt).toBeLessThan(960);
      if (player.state.phase === "hold") expect(moved / dt).toBeLessThan(30);
      expect(Math.abs(turn(before.yaw, ship.yaw))).toBeLessThan(0.04);
      expect(Math.abs(ship.pitch - before.pitch)).toBeLessThan(0.04);
      before = { ...ship };
    }
  });
});

describe("the catch", () => {
  const atThrow = (assist = true) => {
    const player = new Player(from("orbit"));
    player.until((state) => state.phase === "throw", 120);
    return Object.assign(new Player(player.state, assist), { heard: [] });
  };

  it("costs only time to miss", () => {
    const player = atThrow();
    while (usable(player.state)) player.step();
    player.step({ interact: true });
    expect(player.state.misses).toBe(1);
    player.until((state) => state.phase === "stow", 90);
  });

  it("takes about three well-timed pulls", () => {
    const player = atThrow();
    player.until((state) => state.phase === "stow", 60);
    expect(player.state.goodPulls).toBeGreaterThanOrEqual(3);
    expect(player.state.goodPulls).toBeLessThanOrEqual(4);
  });

  it("explains itself to someone who never lets go, and still ends", () => {
    const player = atThrow();
    player.until((state) => state.phase === "pull", 30);
    for (let step = 0; step < 60 * 60 && player.state.phase === "pull"; step += 1) player.step({ interactHeld: true });
    expect(player.heard.join()).toContain("line is slack");
    expect(player.state.phase).toBe("stow");
  });

  it("spins faster when pulled at the wrong time without the assist", () => {
    const player = atThrow(false);
    player.until((state) => state.phase === "pull", 30);
    const before = player.state.tumble.rate;
    for (let step = 0; step < 60 * 12; step += 1) player.step({ interactHeld: !swingingAway(player.state.tumble) });
    expect(player.state.tumble.rate).toBeGreaterThan(before + 0.05);
  });
});

describe("teaching", () => {
  it("introduces each control once, in the order it is needed", () => {
    const player = new Player(createCollection());
    // Someone who waits to be told: does nothing until a control has been on screen for a second.
    const known = new Set<string>();
    let shown = 0;
    const act: Record<string, Partial<InputFrame>> = {
      "Look around": { turnX: -0.3 },
      Walk: { moveY: 1 },
      Steer: { turnX: 0.3 },
      "Open the throttle": { moveY: 1 }
    };
    for (let time = 0; time < 12 && player.state.phase === "bag"; time += dt) {
      const verb = player.hints[player.hints.length - 1];
      shown = verb && !known.has(verb) ? shown + dt : 0;
      if (shown > 1) {
        player.wait(0.8, act[verb]);
        known.add(verb);
      } else player.step();
    }
    expect(player.hints).toEqual(["Look around", "Walk"]);
    const flying = new Player(from("airborne"));
    flying.wait(8);
    expect(flying.hints).toEqual(["Steer"]);
    flying.wait(1, act.Steer);
    flying.wait(6);
    expect(flying.hints).toEqual(["Steer", "Open the throttle"]);
  });
});

describe("the climb", () => {
  it("shows the boost again to someone who lets go too soon", () => {
    const player = new Player(from("airborne"));
    player.until((state) => state.phase === "climb", 90);
    player.wait(3, { boost: true });
    player.hints = [];
    player.wait(1);
    expect(player.hints).toEqual(["Hold to climb"]);
    player.until((state) => state.readyToCoast, 40);
    player.wait(0.5, { boost: true });
    expect(player.hints[player.hints.length - 1]).toBe("Let go");
  });
});

describe("saving", () => {
  it("ignores anything that isn't a real checkpoint", () => {
    expect(parseSave({ current: { checkpoint: "secured", elapsed: 3 } }).current).toBeNull();
    expect(parseSave("nonsense")).toEqual({ current: null, finished: false, sackSaved: false });
    expect(parseSave({ current: { checkpoint: "orbit", elapsed: 90 }, sackSaved: true }).current).toEqual({ checkpoint: "orbit", elapsed: 90, lamps: 0 });
    expect(parseSave({ current: { checkpoint: "orbit", elapsed: 90, lamps: 5 } }).current?.lamps).toBe(5);
  });
});
