import { describe, expect, it } from "vitest";
import { pieces, type PieceName } from "../audio/pieces";
import { idleInput, type InputFrame } from "../input/frame";
import { canCover, createDrop, goal, leavingSpeed, nextRow, starOffset, stepDrop, waypoint, type Checkpoint, type DropState, type Phase } from "./drop";
import { DropGuide } from "./guide";
import { musicFor } from "./music";
import { fallAlong, fallHeight, fallSlope, fallStart, lowHeight, radius } from "./path";
import { parseSave } from "./save";

const dt = 1 / 60;
const limit = (value: number) => Math.max(-1, Math.min(1, value));

/** Plays through the input frame only, by the marker while it works and by eye after that. */
class Player {
  guide = new DropGuide();
  heard: string[] = [];
  hints: string[] = [];
  phases: Phase[] = [];
  notices: string[] = [];
  hint: string | null = null;
  constructor(
    public state: DropState,
    private assist = true
  ) {}

  step(input: Partial<InputFrame> = {}) {
    const frame = { ...idleInput, ...input };
    stepDrop(this.state, frame, { assist: this.assist }, dt);
    this.hint = this.guide.step(this.state, frame, true, dt)?.verb ?? null;
    const { radio, phase, notice } = this.state;
    const note = (list: string[], text: string | null | undefined) => text && list[list.length - 1] !== text && list.push(text);
    note(this.hints, this.hint);
    note(this.heard, radio[0]?.line.text);
    note(this.phases, phase);
    note(this.notices, notice && `${notice.instrument} ${notice.working ? "back" : "lost"}`);
  }

  wait(seconds: number, input: Partial<InputFrame> = {}) {
    for (let time = 0; time < seconds; time += dt) this.step(input);
  }

  /** One frame of doing what the screen asks for. */
  follow() {
    const { state } = this;
    const { ship } = state;
    const point = waypoint(state);
    let yaw = 0;
    let pitch = 0;
    if (state.phase === "out") {
      const off = starOffset(state);
      this.step({ turnX: limit(-off.yaw * 3), turnY: limit(off.pitch * 3), boost: this.hint === "Hold to burn for Saturn" });
      return;
    }
    if (point) {
      yaw = Math.atan2(-point.x, -point.z);
      pitch = Math.atan2(point.y, Math.hypot(point.x, point.z)) - (state.phase === "fall" ? fallSlope(state.turn) : 0);
    } else {
      const row = nextRow(state);
      yaw = Math.atan2(ship.x - (row?.gap ?? 0), Math.max(1500, row ? row.at - state.along : 8000));
      pitch = (1000 - ship.y) / 4000;
    }
    this.step({ turnX: limit((ship.yaw - yaw) * 4), turnY: limit((pitch - ship.pitch) * 4), boost: state.phase === "skim" });
  }

  until(done: (state: DropState) => boolean, seconds: number) {
    for (let time = 0; time < seconds; time += dt) {
      if (done(this.state)) return;
      this.follow();
    }
    throw new Error(`stuck in ${this.state.phase} (${this.state.failReason}) after ${this.phases.join(", ")}`);
  }
}

const from = (checkpoint: Checkpoint, voices = false) => createDrop({ checkpoint, elapsed: 10, voices });

describe("the fall", () => {
  it("runs smoothly from far away down to the clouds", () => {
    expect(fallHeight(0)).toBeCloseTo(lowHeight);
    expect(fallSlope(0)).toBeCloseTo(0);
    expect(fallHeight(fallStart) / radius).toBeGreaterThan(1);
    expect(fallAlong(0)).toBeCloseTo(0);
    for (let turn = fallStart; turn < -0.01; turn += 0.01) {
      expect(fallHeight(turn + 0.01)).toBeLessThan(fallHeight(turn));
      expect(fallSlope(turn + 0.01)).toBeGreaterThan(fallSlope(turn));
      expect(fallAlong(turn + 0.01)).toBeGreaterThan(fallAlong(turn));
    }
  });
});

describe("Jupiter drop", () => {
  it("can be finished by doing only what the screen asks, without touching a cloud", () => {
    const player = new Player(createDrop());
    player.until((state) => state.phase === "complete", 400);
    expect(player.phases).toEqual(["fall", "skim", "dark", "out", "burn", "complete"]);
    expect(player.state.bumps).toBe(0);
    expect(player.state.gain).toBeGreaterThan(0.8);
    expect(player.state.voices).toBe(false);
    expect(player.notices).toEqual(["radio lost", "range lost", "marker lost", "cameras lost", "range back", "marker back", "cameras back", "radio back"]);
    console.info(`Straight run: ${player.state.elapsed.toFixed(0)} s`);
  });

  it("loses the marker by day, and stays flyable by eye, when the voices are covered", () => {
    const player = new Player(createDrop());
    player.until(canCover, 60);
    player.step({ interact: true });
    expect(player.state.voices).toBe(true);
    player.until((state) => state.lost.includes("marker"), 60);
    expect(player.state.phase).toBe("skim");
    player.until((state) => state.phase === "complete", 300);
    expect(player.state.bumps).toBe(0);
    expect(player.heard.join()).toContain("humming");
  });

  it("restarts from every checkpoint in a state that can be finished", () => {
    (["fall", "skim", "dark", "out"] as const).forEach((checkpoint) =>
      [true, false].forEach((voices) => {
        const player = new Player(from(checkpoint, voices));
        player.until((state) => state.phase === "complete", 400);
        expect(player.state.voices).toBe(checkpoint === "fall" ? false : voices);
      })
    );
  });

  it("always has a goal to show while the player is flying", () => {
    const player = new Player(createDrop());
    const flying = () => ["fall", "skim", "dark", "out"].includes(player.state.phase);
    while (flying()) {
      expect(goal(player.state)).not.toBeNull();
      player.follow();
    }
    expect(player.state.phase).toBe("burn");
  });

  it("can't be lost with the assist on, whatever the player does", () => {
    const wild: Partial<InputFrame>[] = [{}, { turnY: -1, boost: true }, { turnX: 1, turnY: 1, moveY: 1 }, { turnX: -1, turnY: -0.4, moveY: -1 }];
    (["fall", "skim", "dark"] as const).forEach((checkpoint) =>
      wild.forEach((input) => {
        const player = new Player(from(checkpoint));
        for (let time = 0; time < 200 && player.state.phase !== "out"; time += dt) {
          player.step(input);
          expect(player.state.ship.y).toBeGreaterThan(400);
          expect(Math.abs(player.state.ship.x)).toBeLessThan(4200);
        }
        expect(player.state.phase).toBe("out");
        player.until((state) => state.phase === "complete", 60);
      })
    );
  });

  it("can burn up or hit a cloud with the assist off", () => {
    const low = new Player(from("skim"), false);
    low.wait(12, { turnY: -1 });
    expect(low.state.failReason).toBe("burned");
    const straight = new Player(from("skim"), false);
    straight.state.ship.x = -400;
    straight.wait(20);
    expect(straight.state.failReason).toBe("cloud");
  });

  it("gives more speed to a low burn than a high one, and none to no burn", () => {
    const fly = (height: number, boost: boolean) => {
      const player = new Player(from("skim"));
      while (player.state.phase === "skim") {
        player.state.ship.y = height;
        player.step({ boost });
      }
      return player.state.gain;
    };
    expect(fly(1000, true)).toBeGreaterThan(fly(2300, true) * 1.8);
    expect(fly(1000, true)).toBeGreaterThan(fly(500, true) * 1.8);
    expect(fly(1000, false)).toBe(0);
    expect(leavingSpeed(1)).toBeGreaterThan(leavingSpeed(0) + 5);
  });

  it("never jumps, except when a cloud hits the ship", () => {
    const player = new Player(createDrop());
    let before = { ...player.state.ship, turn: player.state.turn };
    while (player.state.phase !== "complete") {
      const falling = player.state.phase === "fall";
      player.follow();
      const { ship, turn } = player.state;
      expect(Math.abs(ship.x - before.x)).toBeLessThan(15);
      if (!falling) expect(Math.abs(ship.y - before.y)).toBeLessThan(110);
      expect(Math.abs(ship.yaw - before.yaw)).toBeLessThan(0.03);
      expect(Math.abs(ship.pitch - before.pitch)).toBeLessThan(0.03);
      expect(turn - before.turn).toBeLessThan(0.0012);
      before = { ...ship, turn };
    }
  });
});

describe("guidance", () => {
  it("shows each control only while it is the thing to press", () => {
    const player = new Player(createDrop());
    player.until((state) => state.phase === "complete", 400);
    expect(player.hints[0]).toBe("Steer");
    expect(player.hints).toContain("Cover the voices instead");
    expect(player.hints[player.hints.length - 1]).toBe("Hold to burn for Saturn");
    const waiting = new Player(from("skim"));
    waiting.wait(1);
    expect(waiting.hint).toBe("Hold the burn");
    waiting.wait(1, { moveY: 1 });
    expect(waiting.hint).toBeNull();
  });

  it("speaks up when the player does nothing at all", () => {
    const player = new Player(createDrop());
    player.wait(180);
    const heard = player.heard.join();
    ["put the marker in the middle", "We need the burn", "should be"].forEach((words) => expect(heard).toContain(words));
  });

  it("tells a player who drifts off in the dark which way to come back", () => {
    const player = new Player(from("dark"));
    player.wait(20, { turnX: -0.4 });
    player.wait(15, { turnX: -0.1 });
    expect(player.heard.join()).toContain("sliding left. Come right");
  });

  it("tells someone who can't find Saturn which way to look", () => {
    const player = new Player(from("out"));
    player.wait(26);
    expect(player.heard.join()).toContain("should be up and to the right from here");
  });
});

describe("music", () => {
  it("has every next piece loading before it is needed, and ends with the voices only if they were saved", () => {
    [true, false].forEach((voices) => {
      const heard: PieceName[] = [];
      const player = new Player(from("fall"));
      while (player.state.phase !== "complete") {
        player.follow();
        if (canCover(player.state)) player.step({ interact: voices });
        const { piece, layer } = musicFor(player.state);
        expect(layer).toBeGreaterThanOrEqual(0);
        expect(layer).toBeLessThanOrEqual(1);
        if (layer > 0) expect(pieces[piece!].files).toHaveLength(2);
        const before = heard[heard.length - 1];
        if (piece === before) continue;
        if (before) expect(pieces[before].next).toContain(piece);
        heard.push(piece!);
      }
      expect(heard).toEqual(["fall", "skim", "night", voices ? "thrownVoices" : "thrownHiss"]);
    });
  });
});

describe("saving", () => {
  it("ignores anything that isn't a real checkpoint", () => {
    expect(parseSave("nonsense")).toEqual({ current: null, finished: false, voicesSaved: false });
    expect(parseSave({ current: { checkpoint: "orbit", elapsed: 3 } }).current).toBeNull();
    expect(parseSave({ current: { checkpoint: "dark", elapsed: 90, voices: true, gain: 7 } }).current).toEqual({ checkpoint: "dark", elapsed: 90, voices: true, gain: 1 });
  });
});
