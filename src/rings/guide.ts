import { pell } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { away, relay } from "./path";
import { atBerth, canAnswer, canCall, holeOffset, speed, toneOffset, type Phase, type RingsState } from "./rings";

export const lessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.6, line: null },
  turn: { id: "turn", control: "look", verb: "Turn towards the bright side", doing: steering, practice: 1.2, line: null }
} satisfies Record<string, Lesson>;

/** What Pell says when a step is taking a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful: (state: RingsState) => boolean }[]>> = {
  arrive: [{ after: 21, text: "Put the marker in the middle of the picture, and hold the burn.", useful: (state) => !state.burning }],
  near: [{ after: 14, text: "Straight on to the lamp. I'll take over when we're beside it.", useful: () => true }],
  berth: [{ after: 14, text: "It needs our power. Hold the switch down until its lamps come on.", useful: (state) => state.lent === 0 }],
  climb: [{ after: 20, text: "Nose on the wormhole, and hold the burn. It's further than it looks.", useful: (state) => speed(state) < 200 }]
};

/** Pell can hear which side the tone comes from, a little better than most people. */
export function whereIsTone(state: RingsState) {
  const { yaw } = toneOffset(state);
  if (Math.abs(yaw) > 2.2) return "It's behind us. Keep turning.";
  return `It's on our ${yaw > 0 ? "left" : "right"}. Turn ${yaw > 0 ? "left" : "right"} until the tone is clear.`;
}

export class RingsGuide {
  private phase: Phase | null = null;
  private helped = 0;
  private nextBearing = 0;
  private push = false;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: RingsState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    const { phase, phaseTime } = state;
    if (phase !== this.phase) {
      this.phase = phase;
      this.helped = 0;
      this.nextBearing = 17;
    }
    const quiet = state.radio.length === 0;
    const next = help[phase]?.[this.helped];
    if (guided && next && quiet && phaseTime > next.after) {
      if (next.useful(state)) tell(state, pell(next.text));
      this.helped += 1;
    }
    const burnKey = input.boost || input.moveY > 0.3;
    const listening = phase === "drift" && state.silent;
    if (guided && listening && quiet && state.fix <= 0 && !state.burning && phaseTime > this.nextBearing) {
      this.nextBearing = phaseTime + 13;
      tell(state, pell(whereIsTone(state)));
    }
    if (guided && phase === "beyond" && quiet && phaseTime > this.nextBearing && !canCall(state)) {
      this.nextBearing = phaseTime + 12;
      tell(state, pell(`Keep turning ${holeOffset(state).yaw > 0 ? "left" : "right"}. You can't miss it. It has Saturn in it.`));
    }

    const lined = Math.hypot(toneOffset(state).yaw, toneOffset(state).pitch) < 0.5;
    const wanted = phase === "arrive" ? [lessons.steer] : listening && !state.fixes ? [lessons.turn] : [];
    const taught = this.coach.step(wanted, true, input, dt, (line) => tell(state, line));
    if (phase === "arrive") return taught ?? (!burnKey && speed(state) < 230 && state.ship.y > 900 ? { control: "boost", verb: "Hold the burn" } : null);
    if (phase === "drift") {
      if (!state.silent) return burnKey ? { control: "boost", verb: "Let go" } : null;
      // Asked for when the ship has nearly stopped, and until it has enough speed.
      this.push = state.fixes > 0 && lined && speed(state) < (this.push ? 72 : 40);
      if (this.push) return { control: "boost", verb: "Push, then let go" };
      return state.fixes ? null : { ...lessons.turn };
    }
    if (phase === "near") return speed(state) > 45 && away(state.ship, relay) < 480 ? { control: "back", verb: "Slow down" } : null;
    if (atBerth(state)) return { control: "interact", verb: "Hold to lend your power" };
    if (canAnswer(state)) return { control: "interact", verb: "Answer them" };
    if (phase === "climb" && !burnKey) return { control: "boost", verb: "Hold the burn" };
    if (phase === "beyond" && !canCall(state) && Math.abs(holeOffset(state).yaw) > 0.6) return { control: "look", verb: "Turn round" };
    if (canCall(state)) return { control: "interact", verb: "Call home" };
    return taught;
  }
}
