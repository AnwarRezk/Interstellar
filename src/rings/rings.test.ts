import { describe, expect, it } from "vitest";
import { pieces, type PieceName } from "../audio/pieces";
import { idleInput, type InputFrame } from "../input/frame";
import { RingsGuide } from "./guide";
import { musicFor } from "./music";
import { away, chunksAround, gapRadius, hole, lamps, relay, start } from "./path";
import { canAnswer, canCall, createRings, goal, holeOffset, offset, speed, stepRings, toneOffset, waypoint, type Checkpoint, type Phase, type RingsState } from "./rings";
import { parseSave } from "./save";

const dt = 1 / 60;
const limit = (value: number) => Math.max(-1, Math.min(1, value));

/** Plays through the input frame only, by what is on the screen and what can be heard. */
class Player {
  guide = new RingsGuide();
  heard: string[] = [];
  hints: string[] = [];
  phases: Phase[] = [];
  times: number[] = [];
  hint: string | null = null;
  constructor(
    public state: RingsState,
    private assist = true
  ) {}

  step(input: Partial<InputFrame> = {}) {
    const frame = { ...idleInput, ...input };
    stepRings(this.state, frame, { assist: this.assist }, dt);
    this.hint = this.guide.step(this.state, frame, true, dt)?.verb ?? null;
    const note = (list: string[], text: string | null | undefined) => text && list[list.length - 1] !== text && list.push(text);
    note(this.hints, this.hint);
    note(this.heard, this.state.radio[0]?.line.text);
    if (note(this.phases, this.state.phase)) this.times.push(Math.round(this.state.elapsed));
  }

  wait(seconds: number, input: Partial<InputFrame> = {}) {
    for (let time = 0; time < seconds; time += dt) this.step(input);
  }

  private aim(off: { yaw: number; pitch: number }, rest: Partial<InputFrame> = {}) {
    this.step({ turnX: limit(-off.yaw * 3), turnY: limit(off.pitch * 3), ...rest });
  }

  /** One frame of doing what the screen asks for. */
  follow(answer = false) {
    const { state } = this;
    if (state.phase === "arrive" || state.phase === "climb") {
      const off = offset(state, state.phase === "arrive" ? { x: 0, y: 0, z: 0 } : hole);
      return this.aim(off, { boost: Math.abs(off.yaw) < 0.4 });
    }
    if (state.phase === "drift") {
      const off = toneOffset(state);
      if (!state.silent) return this.step();
      // Turns by the tone, pushes only after hearing it clearly, and only for a moment.
      return this.aim(off, { boost: state.fix > 0 && speed(state) < 85 });
    }
    if (state.phase === "near") return this.aim(toneOffset(state), { moveY: this.hint === "Slow down" ? -1 : 0 });
    if (state.phase === "berth") return this.step({ interactHeld: this.hint === "Hold to lend your power" });
    if (state.phase === "choice") return this.step({ interact: answer && this.hint === "Answer them" });
    if (state.phase === "cross" || state.phase === "beyond") return this.aim(holeOffset(state), { interact: this.hint === "Call home" });
    return this.step();
  }

  until(done: (state: RingsState) => boolean, seconds: number, answer = false) {
    for (let time = 0; time < seconds; time += dt) {
      if (done(this.state)) return;
      this.follow(answer);
    }
    const { phase, ship } = this.state;
    throw new Error(`stuck in ${phase} at ${ship.x.toFixed(0)}, ${ship.y.toFixed(0)}, ${ship.z.toFixed(0)} after ${this.phases.join(", ")}`);
  }
}

const from = (checkpoint: Checkpoint, answered = false) => createRings({ checkpoint, elapsed: 10, answered });
const over = (state: RingsState) => state.phase === "complete";

describe("the rings", () => {
  it("are the same every time, and clear around the relay and the way in", () => {
    const ice = chunksAround(relay.x, relay.z, 3000);
    expect(ice.length).toBeGreaterThan(2000);
    expect(chunksAround(relay.x, relay.z, 3000)).toEqual(ice);
    ice.forEach((chunk) => expect(Math.hypot(chunk.x - relay.x, chunk.z - relay.z)).toBeGreaterThan(gapRadius));
  });

  it("lead from the relay to the wormhole by lamps that get closer all the way", () => {
    lamps.slice(1).forEach((lamp, index) => expect(away(lamp, hole)).toBeLessThan(away(lamps[index], hole)));
  });
});

describe("Through the rings", () => {
  it("can be finished by doing only what the screen asks", () => {
    const player = new Player(createRings());
    player.until(over, 600);
    expect(player.phases).toEqual(["arrive", "drift", "near", "berth", "choice", "climb", "cross", "beyond", "called", "complete"]);
    expect(player.state.answered).toBe(false);
    expect(player.state.bumps).toBeLessThan(4);
    expect(player.heard.join()).toContain("No lights");
    console.info(`Straight run: ${player.state.elapsed.toFixed(0)} s, ${player.state.bumps} bumps, parts at ${player.times.join(", ")}`);
  });

  it("has a light waiting for a player who answered", () => {
    const player = new Player(createRings());
    player.until(canAnswer, 400);
    player.until(over, 300, true);
    expect(player.state.answered).toBe(true);
    expect(player.heard.join()).toContain("there's a light out there");
    expect(player.heard.join()).toContain("left a light on");
  });

  it("restarts from every checkpoint in a state that can be finished", () => {
    (["arrive", "drift", "climb", "beyond"] as const).forEach((checkpoint) =>
      [true, false].forEach((answered) => {
        const player = new Player(from(checkpoint, answered));
        player.until(over, 600);
        if (checkpoint === "climb" || checkpoint === "beyond") expect(player.state.answered).toBe(answered);
      })
    );
  });

  it("always has a goal to show while the player is flying", () => {
    const player = new Player(createRings());
    while (player.state.phase !== "called") {
      if (player.state.phase !== "choice") expect(goal(player.state)).not.toBeNull();
      player.follow();
    }
  });

  it("can't be heard while the ship is loud", () => {
    const player = new Player(from("drift"));
    player.wait(12, { boost: true });
    expect(player.state.clarity).toBeLessThan(0.05);
    expect(player.state.silent).toBe(false);
    expect(player.hint).toBe("Let go");
    player.wait(5);
    expect(player.state.silent).toBe(true);
  });

  it("is clearest straight ahead, and hardly there behind", () => {
    const listen = (turned: number) => {
      const player = new Player(from("drift"));
      player.state.ship.yaw += toneOffset(player.state).yaw + turned;
      player.state.ship.pitch = 0;
      player.step();
      return player.state.clarity;
    };
    expect(listen(0)).toBeGreaterThan(0.95);
    expect(listen(0)).toBeGreaterThan(listen(0.5));
    expect(listen(0.5)).toBeGreaterThan(listen(1.2));
    expect(listen(3)).toBeLessThan(0.15);
  });

  it("marks the relay for good once the tone was found, and helps out if it isn't", () => {
    const player = new Player(from("drift"));
    player.wait(6);
    expect(waypoint(player.state)).toBeNull();
    player.until((state) => state.fixes > 0, 30);
    expect(waypoint(player.state)?.name).toBe("Relay Three");
    player.wait(20);
    expect(waypoint(player.state)).not.toBeNull();
    const lost = new Player(from("drift"));
    lost.wait(20);
    expect(lost.state.fixes).toBe(0);
    expect(waypoint(lost.state)?.name).toBe("The tone");
  });

  it("keeps drifting with the engines off", () => {
    const player = new Player(from("drift"));
    player.until((state) => speed(state) > 75, 60);
    const before = speed(player.state);
    player.wait(3);
    expect(player.state.bumps > 0 || speed(player.state) > before * 0.9).toBe(true);
  });

  it("takes the power back if the switch is let go", () => {
    const player = new Player(from("drift"));
    player.until((state) => state.lent > 0.5, 300);
    player.wait(3);
    expect(player.state.phase).toBe("berth");
    expect(player.state.lent).toBe(0);
    expect(player.heard.join()).toContain("It let go");
  });

  it("can't be lost with the assist on, whatever the player does", () => {
    const wild: Partial<InputFrame>[] = [{}, { turnY: -1, boost: true }, { turnX: 1, turnY: 1, moveY: 1 }, { turnX: -0.3, moveY: 1 }, { moveY: -1 }];
    (["arrive", "drift", "climb"] as const).forEach((checkpoint) =>
      wild.forEach((input) => {
        const player = new Player(from(checkpoint));
        player.wait(70, input);
        expect(player.state.phase).not.toBe("failed");
        expect(away(player.state.ship, relay)).toBeLessThan(15000);
        player.until(over, 600);
      })
    );
  });

  it("can hit the ice or the edge of the wormhole with the assist off", () => {
    const fast = new Player(from("drift"), false);
    fast.wait(60, { boost: true });
    expect(fast.state.failReason).toBe("ice");
    const wide = new Player(from("climb"));
    wide.until((state) => state.phase === "cross", 120);
    const loose = new Player(wide.state, false);
    loose.wait(12, { turnX: 0.5 });
    expect(loose.state.failReason).toBe("edge");
  });

  it("never jumps", () => {
    const player = new Player(createRings());
    let before = { ...player.state.ship };
    let bumps = 0;
    while (!over(player.state)) {
      player.follow();
      const { ship } = player.state;
      if (player.state.bumps === bumps) expect(away(ship, before)).toBeLessThan(8);
      expect(Math.abs(Math.sin(ship.yaw - before.yaw))).toBeLessThan(0.03);
      expect(Math.abs(ship.pitch - before.pitch)).toBeLessThan(0.03);
      bumps = player.state.bumps;
      before = { ...ship };
    }
  });
});

describe("guidance", () => {
  it("speaks up when the player does nothing at all", () => {
    const player = new Player(createRings());
    player.wait(150);
    const heard = player.heard.join();
    ["hold the burn", "One small tone", "on our left"].forEach((words) => expect(heard).toContain(words));
    const beyond = new Player(from("beyond"));
    beyond.wait(40);
    expect(beyond.heard.join()).toContain("Keep turning");
    expect(canCall(beyond.state)).toBe(false);
  });

  it("says which way to turn at the relay and on the way up to the wormhole", () => {
    const player = new Player(from("drift"));
    player.wait(5);
    player.state.ship.yaw = 0;
    player.step();
    expect(player.hint).toBe("Turn left");
    player.state.ship.yaw += toneOffset(player.state).yaw;
    player.step();
    expect(player.hint).toBe("Hold it there");
    const climbing = new Player(from("climb"));
    climbing.wait(40);
    expect(climbing.hint).toBe("Turn right, to the wormhole");
    expect(climbing.heard.join()).toContain("high above the rings");
    expect(goal(climbing.state)?.title).toBe("Turn to the wormhole");
    climbing.state.ship.yaw += offset(climbing.state, hole).yaw;
    climbing.step();
    expect(climbing.hint).toBe("Nose up, to the wormhole");
  });

  it("counts the tone as found within a second of saying to hold it, even if the nose wanders", () => {
    const player = new Player(from("drift"));
    player.wait(5);
    player.state.ship.yaw += toneOffset(player.state).yaw - 0.15;
    player.state.ship.pitch = 0;
    player.step();
    expect(player.hint).toBe("Hold it there");
    player.wait(1, { turnX: 0.15 });
    expect(player.state.fixes).toBe(1);
  });

  it("lets the player keep the lamps without waiting", () => {
    const player = new Player(from("drift"));
    player.until(canAnswer, 300);
    player.step({ jump: true });
    expect(player.state.phase).toBe("climb");
    expect(player.state.answered).toBe(false);
  });

  it("starts a little off the marker, so there is something to put right", () => {
    const { ship } = createRings();
    expect(away(ship, start)).toBe(0);
    expect(Math.abs(offset(createRings(), { x: 0, y: 0, z: 0 }).yaw)).toBeGreaterThan(0.2);
  });
});

describe("music", () => {
  it("is silent while the player listens, has every next piece loading in time, and ends by the answer", () => {
    [true, false].forEach((answer) => {
      const heard: PieceName[] = [];
      const player = new Player(createRings());
      while (!over(player.state)) {
        player.follow(answer);
        const { piece, layer } = musicFor(player.state);
        if (["drift", "near", "berth"].includes(player.state.phase)) expect(piece).toBeNull();
        expect(layer).toBeGreaterThanOrEqual(0);
        expect(layer).toBeLessThanOrEqual(1);
        if (!piece) continue;
        if (layer > 0) expect(pieces[piece].files).toHaveLength(2);
        const before = heard[heard.length - 1];
        if (piece === before) continue;
        if (before) expect(pieces[before].next).toContain(piece);
        heard.push(piece);
      }
      expect(heard).toEqual(["rings", "held", "lamps", "through", "beyond", answer ? "calledLight" : "calledDark"]);
    });
  });
});

describe("saving", () => {
  it("ignores anything that isn't a real checkpoint", () => {
    expect(parseSave("nonsense")).toEqual({ current: null, finished: false, answered: false });
    expect(parseSave({ current: { checkpoint: "orbit", elapsed: 3 } }).current).toBeNull();
    expect(parseSave({ current: { checkpoint: "climb", elapsed: 90, answered: true, bumps: 2 } }).current).toEqual({ checkpoint: "climb", elapsed: 90, answered: true, bumps: 2 });
  });
});
