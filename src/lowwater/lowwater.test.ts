import { describe, expect, it } from "vitest";
import { pieces } from "../audio/pieces";
import { idleInput, type InputFrame } from "../input/frame";
import { ShallowsGuide } from "./guide";
import { musicFor } from "./music";
import { bars, groundAt, spots } from "./path";
import { parseSave } from "./save";
import { createShallows, goal, isOnFoot, paceIn, snapshot, spotInReach, stepShallows, waypoint, type Phase, type ShallowsState } from "./shallows";
import { front, waterAt, waveHeight } from "./wave";

const dt = 1 / 30;

interface Style {
  assist?: boolean;
  drum?: boolean;
  hurry?: boolean;
  /** Seconds of standing still after each new step. */
  hesitate?: number;
  burn?: boolean;
}

/** Plays through the input frame only, by the marker, the hints and the key that appears beside things. */
class Player {
  guide = new ShallowsGuide();
  phases: Phase[] = [];
  heard = new Set<string>();
  closest = Infinity;
  lowest = Infinity;
  private waited = 0;
  private step_ = "";
  constructor(
    public state: ShallowsState,
    private style: Style = {}
  ) {}

  step(input: Partial<InputFrame> = {}) {
    const frame = { ...idleInput, ...input };
    stepShallows(this.state, frame, { assist: this.style.assist ?? true }, dt);
    this.guide.step(this.state, frame, true, dt);
    if (this.phases[this.phases.length - 1] !== this.state.phase) this.phases.push(this.state.phase);
    if (this.state.radio[0]) this.heard.add(this.state.radio[0].line.text);
    if (this.state.phase === "run") this.closest = Math.min(this.closest, this.state.wave);
    if (this.state.phase === "climb") this.lowest = Math.min(this.lowest, this.state.ship.y - waterAt(this.state.ship.x + this.state.wave));
  }

  follow() {
    const { state, style } = this;
    const { drum = false, hurry = true, hesitate = 0, burn = true } = style;
    const now = `${state.phase}${state.found}`;
    if (now !== this.step_) {
      this.step_ = now;
      this.waited = 0;
    }
    this.waited += dt;
    if (state.phase === "engines" || state.phase === "climb") return this.step({ moveY: burn ? 1 : 0 });
    if (!isOnFoot(state.phase) || this.waited < hesitate) return this.step();
    const spot = spotInReach(state);
    if (spot && (spot !== "drum" || drum)) return this.step({ interact: true, interactHeld: true });
    let to: { x: number; z: number } = waypoint(state)!;
    if (drum && state.phase === "run" && !state.drum) to = { x: spots.drum.position[0], z: spots.drum.position[2] };
    const { character } = state;
    const wanted = Math.atan2(character.x - to.x, character.z - to.z);
    const off = Math.atan2(Math.sin(wanted - character.yaw), Math.cos(wanted - character.yaw));
    this.step({ turnX: Math.max(-1, Math.min(1, -off * 4)), moveY: Math.abs(off) < 0.6 ? 1 : 0, boost: hurry });
  }

  playUntil(done: (state: ShallowsState) => boolean, limit = 900) {
    for (let time = 0; time < limit && !done(this.state) && this.state.phase !== "failed"; time += dt) this.follow();
    return this;
  }
}

const finished = (state: ShallowsState) => state.phase === "complete";

describe("low water", () => {
  it("can be played from landing to launch by following the marker", () => {
    const player = new Player(createShallows()).playUntil(finished);
    expect(player.phases).toEqual(["arrive", "search", "reveal", "run", "engines", "climb", "over", "complete"]);
    expect(player.state.drum).toBe(false);
    expect(player.state.elapsed).toBeGreaterThan(120);
    expect(player.state.elapsed).toBeLessThan(260);
  });

  it("can be finished without help, and with the drum", () => {
    const player = new Player(createShallows(), { assist: false, drum: true }).playUntil(finished);
    expect(player.state.phase).toBe("complete");
    expect(player.state.drum).toBe(true);
    expect([...player.heard].join()).toContain("queue at my door");
  });

  it("keeps the wave close but never lets it catch a slow player who has help on", () => {
    const player = new Player(createShallows({ checkpoint: "wave", elapsed: 90 }), { hurry: false, hesitate: 40 }).playUntil(finished);
    expect(player.state.phase).toBe("complete");
    expect(player.closest).toBeGreaterThan(front);
    expect(player.closest).toBeLessThan(900);
  });

  it("catches someone who stands still without help, and starts again where the wave appeared", () => {
    const player = new Player(createShallows({ checkpoint: "wave", elapsed: 90 }), { assist: false, hesitate: 900 }).playUntil(finished);
    expect(player.state.phase).toBe("failed");
    expect(player.state.failReason).toBe("wave");
    expect(createShallows(snapshot(player.state)).phase).toBe("reveal");
  });

  it("has the wave close behind whoever reaches the ship, quick or slow", () => {
    [{}, { drum: true }, { hesitate: 12 }].forEach((style) => {
      const player = new Player(createShallows({ checkpoint: "wave", elapsed: 90 }), style).playUntil((state) => state.phase === "engines");
      expect(player.closest).toBeLessThan(1300);
    });
  });

  it("never puts the ship under the water while it climbs", () => {
    const player = new Player(createShallows({ checkpoint: "aboard", elapsed: 150 })).playUntil(finished);
    expect(player.state.phase).toBe("complete");
    expect(player.lowest).toBeGreaterThan(-3);
  });

  it("gives a wave that lets go of the engines the ship, but only without help", () => {
    const start = () => createShallows({ checkpoint: "aboard", elapsed: 150 });
    expect(new Player(start(), { burn: false, assist: false }).playUntil(finished, 120).state.phase).toBe("failed");
    expect(new Player(start(), { burn: false }).playUntil(finished, 60).state.phase).toBe("engines");
  });

  it("is quicker on sand than in water, and slower with the drum", () => {
    expect(paceIn(0, true, false)).toBeGreaterThan(paceIn(0.5, true, false) * 1.7);
    expect(paceIn(0.2, true, true)).toBeLessThan(paceIn(0.2, true, false));
  });

  it("shows the bars only when the sea draws back", () => {
    bars.forEach(({ x, z }) => {
      expect(groundAt(x, z)).toBeLessThan(0);
      expect(groundAt(x, z)).toBeGreaterThan(-0.3);
    });
  });

  it("has a wave that is highest at the crest and gone at its foot", () => {
    expect(waterAt(0)).toBeCloseTo(waveHeight);
    expect(waterAt(front)).toBe(0);
    for (let ahead = 0; ahead < front; ahead += 10) expect(waterAt(ahead)).toBeGreaterThan(waterAt(ahead + 10) - 1e-9);
  });

  it("says what to do, and points there, at every step on foot", () => {
    const player = new Player(createShallows());
    player.playUntil((state) => {
      if (isOnFoot(state.phase)) {
        expect(goal(state)).not.toBeNull();
        expect(waypoint(state)).not.toBeNull();
      }
      const { piece } = musicFor(state);
      if (piece) expect(pieces[piece]).toBeDefined();
      return state.phase === "complete";
    });
  });

  it("reads back what it saved, and ignores what it doesn't know", () => {
    expect(parseSave({ current: { checkpoint: "wave", elapsed: 80, drum: true }, finished: true, drumSaved: true })).toEqual({ current: { checkpoint: "wave", elapsed: 80, drum: true }, finished: true, drumSaved: true });
    expect(parseSave({ current: { checkpoint: "moon", elapsed: 1 } }).current).toBeNull();
    expect(parseSave("?")).toEqual({ current: null, finished: false, drumSaved: false });
  });
});
