import { ultron } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { canCover, onStar, starOffset, type DropState, type Phase } from "./drop";
import { lines } from "./script";

export const lessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.6, line: null }
} satisfies Record<string, Lesson>;

/** What Ultron says when a step is taking a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful: (state: DropState) => boolean }[]>> = {
  fall: [{ after: 19.5, text: "Turn until the marker is in the middle of the picture.", useful: (state) => !state.lined }],
  skim: [{ after: 8, text: "We need the burn, or we won't have the speed for Saturn. Hold it down until I say.", useful: (state) => !state.burning && state.gain < 0.15 }],
  dark: [{ after: 34, text: "Keep the line ahead of us. Storms flash before you reach them, so go round the light.", useful: () => true }]
};

/** Ultron can't see Saturn, but knows where it ought to be. */
export function whereIsSaturn(state: DropState) {
  const { yaw, pitch } = starOffset(state);
  const across = Math.abs(yaw) > 0.1 ? (yaw > 0 ? "left" : "right") : null;
  const up = Math.abs(pitch) > 0.1 ? (pitch > 0 ? "up" : "down") : null;
  const way = [up, across].filter(Boolean).join(" and to the ");
  return `By my reckoning Saturn should be ${way.startsWith("left") || way.startsWith("right") ? `to the ${way}` : way} from here. Yellow, and it doesn't twinkle.`;
}

export class DropGuide {
  private phase: Phase | null = null;
  private helped = 0;
  private nextReckoning = 0;
  private toldToBurn = false;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: DropState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    if (state.phase !== this.phase) {
      this.phase = state.phase;
      this.helped = 0;
      this.nextReckoning = 13;
      this.toldToBurn = false;
    }
    const quiet = state.radio.length === 0;
    const next = help[state.phase]?.[this.helped];
    if (guided && next && quiet && state.phaseTime > next.after) {
      if (next.useful(state)) tell(state, ultron(next.text));
      this.helped += 1;
    }
    const wanted = state.phase === "fall" && !state.lined ? [lessons.steer] : [];
    const taught = this.coach.step(wanted, true, input, dt, (line) => tell(state, line));
    const burnKey = input.boost || input.moveY > 0.3;
    if (canCover(state)) return { control: "interact", verb: "Cover the voices instead" };
    if (state.phase === "skim" && !burnKey) return { control: "boost", verb: "Hold the burn" };
    if (state.phase === "dark" && burnKey && state.phaseTime < 7) return { control: "boost", verb: "Let go" };
    if (state.phase === "out") {
      if (onStar(state)) {
        if (!this.toldToBurn) state.radio = [{ line: lines.onStar, left: lines.onStar.seconds, guidance: true }];
        this.toldToBurn = true;
        return { control: "boost", verb: "Hold to burn for Saturn" };
      }
      if (guided && quiet && state.phaseTime > this.nextReckoning) {
        this.nextReckoning = state.phaseTime + 11;
        tell(state, ultron(whereIsSaturn(state)));
      }
    }
    return taught;
  }
}
