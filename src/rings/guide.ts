import { ultron } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { away, hole, relay } from "./path";
import { atBerth, canAnswer, canCall, holeOffset, offset, speed, toneOffset, toneWindow, type Phase, type RingsState } from "./rings";

export const lessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.6, line: null },
  turn: { id: "turn", control: "look", verb: "Turn towards the tone", doing: steering, practice: 1.2, line: null }
} satisfies Record<string, Lesson>;

/** What Ultron says when a step is taking a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful: (state: RingsState) => boolean }[]>> = {
  arrive: [{ after: 21, text: "Put the marker in the middle of the picture, and hold the burn.", useful: (state) => !state.burning }],
  near: [{ after: 11, text: "Straight on to the lamp. I'll take over when we're beside it.", useful: () => true }],
  berth: [
    { after: 11, text: "It needs our power. Hold the switch down until all its lamps are on.", useful: (state) => state.lent === 0 },
    { after: 24, text: "Press the switch, and keep it pressed. Count to five.", useful: (state) => state.lent < 0.5 }
  ],
  climb: [{ after: 24, text: "Nose on the wormhole, and hold the burn. It's further than it looks.", useful: (state) => speed(state) < 200 }]
};

/** Ultron can hear which side the tone comes from, a little better than most people. */
export function whereIsTone(state: RingsState) {
  const { yaw } = toneOffset(state);
  if (Math.abs(yaw) > 2.2) return "It's behind us. Keep turning.";
  return `It's on our ${yaw > 0 ? "left" : "right"}. Turn ${yaw > 0 ? "left" : "right"} until the tone is clear.`;
}

/** Which way to turn, in the fewest words. Sideways first, and up or down once that is right. */
export function wayTo({ yaw, pitch }: { yaw: number; pitch: number }, close: number) {
  if (Math.hypot(yaw, pitch) < close) return "Hold it there";
  if (Math.abs(yaw) > close * 0.8) return yaw > 0 ? "Turn left" : "Turn right";
  return pitch > 0 ? "Nose up" : "Nose down";
}

/** What Ultron says on the drift, so nobody wonders whether it is going well. */
const drifting = [
  { when: (state: RingsState) => state.coasting && !state.burning, text: "That's enough. Now we drift. Keep the marker in the middle, and steer round the ice." },
  { when: (state: RingsState) => away(state.ship, relay) < 2400, text: "Halfway there. The tone is getting louder. Straight on." },
  { when: (state: RingsState) => away(state.ship, relay) < 1150, text: "Nearly there. Look for one small lamp, blinking with the tone." }
];

export class RingsGuide {
  private phase: Phase | null = null;
  private helped = 0;
  private nextBearing = 0;
  private told = 0;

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
      this.told = 0;
      this.nextBearing = phase === "climb" ? 13 : phase === "drift" ? 11 : 17;
    }
    const quiet = state.radio.length === 0;
    const next = help[phase]?.[this.helped];
    if (guided && next && quiet && phaseTime > next.after) {
      if (next.useful(state)) tell(state, ultron(next.text));
      this.helped += 1;
    }
    const burnKey = input.boost || input.moveY > 0.3;
    const listening = phase === "drift" && state.silent;
    if (guided && listening && quiet && state.fix <= 0 && !state.burning && !state.fixes && state.held === 0 && phaseTime > this.nextBearing) {
      this.nextBearing = phaseTime + 9;
      tell(state, ultron(whereIsTone(state)));
    }
    if (guided && phase === "drift" && quiet && state.fixes) {
      const { yaw } = toneOffset(state);
      const next_ = drifting[this.told];
      if (Math.abs(yaw) > 0.7 && phaseTime > this.nextBearing) {
        this.nextBearing = phaseTime + 12;
        tell(state, ultron(`The relay is ${Math.abs(yaw) > 2.2 ? "behind us" : `on our ${yaw > 0 ? "left" : "right"}`}. Turn ${yaw > 0 ? "left" : "right"}, back to the marker.`));
      } else if (next_?.when(state)) {
        tell(state, ultron(next_.text));
        this.told += 1;
      }
    }
    if (guided && phase === "climb" && quiet && !state.lined && phaseTime > this.nextBearing) {
      this.nextBearing = phaseTime + 11;
      const { yaw } = offset(state, hole);
      const side = Math.abs(yaw) > 2.2 ? "behind us" : Math.abs(yaw) > 0.3 ? `on our ${yaw > 0 ? "left" : "right"}` : "straight ahead";
      tell(state, ultron(`The wormhole is ${side}, high above the rings. Turn until the marker is in the middle.`));
    }
    if (guided && phase === "beyond" && quiet && phaseTime > this.nextBearing && !canCall(state)) {
      this.nextBearing = phaseTime + 12;
      tell(state, ultron(`Keep turning ${holeOffset(state).yaw > 0 ? "left" : "right"}. You can't miss it. It has Saturn in it.`));
    }

    const lined = Math.hypot(toneOffset(state).yaw, toneOffset(state).pitch) < 0.5;
    const towardsTone = state.held > 0 ? "Hold it there" : wayTo(toneOffset(state), toneWindow);
    const wanted = phase === "arrive" ? [lessons.steer] : listening && !state.fixes ? [lessons.turn] : [];
    const taught = this.coach.step(wanted, true, input, dt, (line) => tell(state, line));
    if (phase === "arrive") return taught ?? (!burnKey && speed(state) < 230 && state.ship.y > 900 ? { control: "boost", verb: "Hold the burn" } : null);
    if (phase === "drift") {
      if (!state.silent) return burnKey ? { control: "boost", verb: "Let go" } : null;
      if (!state.fixes) return burnKey ? { control: "boost", verb: "Let go" } : { control: "look", verb: towardsTone };
      if (!lined) return { control: "look", verb: `${towardsTone}, to the marker` };
      // Asked for when the ship has nearly stopped, and until it has enough speed.
      if (!state.coasting) return { control: "boost", verb: "Hold to push" };
      return burnKey ? { control: "boost", verb: "Let go" } : null;
    }
    if (phase === "near") return speed(state) > 45 && away(state.ship, relay) < 480 ? { control: "back", verb: "Slow down" } : null;
    if (atBerth(state)) return { control: "interact", verb: "Hold to lend your power" };
    if (canAnswer(state)) return { control: "interact", verb: "Answer them", also: { control: "jump", verb: "Keep our lamps" } };
    if (phase === "climb" && !state.lined) return { control: "look", verb: `${wayTo(offset(state, hole), 0.35)}, to the wormhole` };
    if (phase === "climb" && !burnKey) return { control: "boost", verb: "Hold the burn" };
    if (phase === "beyond" && !canCall(state) && Math.abs(holeOffset(state).yaw) > 0.6) return { control: "look", verb: "Turn round" };
    if (canCall(state)) return { control: "interact", verb: "Call home" };
    return taught;
  }
}
