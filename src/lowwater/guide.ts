import { ultron } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { spotInReach, type Phase, type ShallowsState } from "./shallows";

const moving = (input: InputFrame) => Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2;

const lessons = {
  look: { id: "look", control: "look", verb: "Look around", doing: steering, practice: 0.4, line: null },
  walk: { id: "walk", control: "move", verb: "Walk", doing: moving, practice: 0.5, line: null },
  hurry: { id: "hurry", control: "boost", verb: "Hold to hurry", doing: (input) => input.boost && moving(input), practice: 0.8, line: null },
  recall: { id: "recall", control: "goal", verb: "What was I doing?", doing: (input) => input.goal, practice: 0, line: null },
  run: { id: "run", control: "boost", verb: "Hold to run", doing: (input) => input.boost && moving(input), practice: 2, line: null }
} satisfies Record<string, Lesson>;

/** What Ultron says when a step is taking a while. The time starts again with every piece that is found. */
const help: Record<number, { after: number; text: string }[]> = {
  0: [
    { after: 18, text: "Walk away from my cabin, towards the leaning mast. The marker shows the way." },
    { after: 45, text: "The antenna is at the foot of the mast. When you're close, the key to press appears." }
  ],
  1: [{ after: 34, text: "Keep going the same way, a little to your left. It has a lamp that blinks." }],
  2: [
    { after: 42, text: "Further out still, a little to your right. You're close." },
    { after: 70, text: "Stand right over it and hold. The sand doesn't let go easily." }
  ]
};

export class ShallowsGuide {
  private phase: Phase | null = null;
  private found = -1;
  private helped = 0;
  private waited = 0;
  private since = 0;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: ShallowsState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    if (state.phase !== this.phase || state.found !== this.found) {
      this.phase = state.phase;
      this.found = state.found;
      this.helped = 0;
      this.waited = 0;
      this.since = 0;
    }
    this.since += dt;
    if (state.radio.length === 0) this.waited += dt;
    if (state.phase === "arrive") return state.phaseTime > 2.5 ? { control: "interact", verb: "Skip" } : null;
    if (state.phase === "engines") return { control: "forward", verb: "Hold to clear the engines" };
    if (state.phase === "climb") return state.phaseTime < 4 || state.ship.burn < 0.8 ? { control: "forward", verb: "Hold to climb" } : null;
    if (state.phase === "run") {
      if (spotInReach(state)) return null;
      return this.coach.step([lessons.run], true, input, dt, (line) => tell(state, line));
    }
    if (state.phase !== "search") return null;
    const next = help[state.found]?.[this.helped];
    if (guided && next && this.waited > next.after) {
      tell(state, ultron(next.text));
      this.helped += 1;
    }
    if (spotInReach(state)) return null;
    return this.coach.step(state.found === 0 ? [lessons.look, lessons.walk, lessons.hurry] : state.found === 1 && this.since < 11 ? [lessons.recall] : [], true, input, dt, (line) => tell(state, line));
  }
}
