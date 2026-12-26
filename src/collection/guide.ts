import { ultron } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { canBurn, canHold, containerDistance, isOnFoot, type CollectionState, type Phase } from "./collection";
import { gap } from "./quay";

const moving = (input: InputFrame) => Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2;

export const lessons = {
  look: { id: "look", control: "look", verb: "Look around", doing: steering, practice: 0.5, line: null },
  walk: { id: "walk", control: "move", verb: "Walk", doing: moving, practice: 0.6, line: null },
  recall: { id: "recall", control: "goal", verb: "What was I doing?", doing: (input) => input.goal, practice: 0, line: null },
  leap: { id: "leap", control: "jump", verb: "Jump the gap", doing: (input) => input.jump, practice: 0, line: null },
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.6, line: ultron("She's yours. Steer between the lamps, and stay low. It's prettier.") },
  throttle: { id: "throttle", control: "forward", verb: "Open the throttle", doing: (input) => input.moveY > 0.2, practice: 0.6, line: ultron("Good hands. Give her some throttle.") },
  climb: { id: "climb", control: "boost", verb: "Hold to climb", doing: (input) => input.boost, practice: 1.2, line: ultron("That's the last of the lamps. Nose up, hold the boost, and don't let go until I say.") },
  coast: { id: "coast", control: "forward", verb: "Speed up", doing: (input) => input.moveY > 0.2, practice: 0.5, line: ultron("Nothing slows us down up here. Give her a push and she keeps going.") },
  brake: { id: "brake", control: "back", verb: "Slow down", doing: (input) => input.moveY < -0.2, practice: 0.5, line: ultron("Getting close. Bring the speed down, and I'll hold us beside it.") }
} satisfies Record<string, Lesson>;

/** What Ultron says when a step is taking a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful?: (state: CollectionState) => boolean }[]>> = {
  bag: [{ after: 20, text: "The bag is on the bench, on the left as you face the sea. Walk up to it." }],
  walk: [
    { after: 30, text: "Straight down the jetty. I'm the one with the engines.", useful: (state) => state.character.z > gap.z0 },
    { after: 60, text: "The door is on this side, just behind the cabin." }
  ],
  channel: [
    { after: 35, text: "Turn until the marker is in the middle of the picture. That's the next pair of lamps." },
    { after: 70, text: "Bored of the lamps? Point her at the sky and we'll go from here." }
  ],
  climb: [
    { after: 14, text: "Hold the boost. I'll bring the nose up.", useful: (state) => !state.readyToCoast && state.ship.y < 1200 },
    { after: 40, text: "We're still in the weather. Nose up, boost held, all the way.", useful: (state) => !state.readyToCoast }
  ],
  find: [
    { after: 28, text: "Container Nine is the small blinking light. Follow the marker and it'll grow." },
    { after: 60, text: "Put the marker in the middle and speed up. I'll stop us when we're there." }
  ],
  throw: [{ after: 18, text: "Watch the lamp on the end. It turns white when it faces us. That's when you throw." }],
  pull: [{ after: 28, text: "One pull each time round. Hold as the lamp end leaves us, let go as it returns." }],
  choose: [{ after: 60, text: "The big lamp is the Picket. When we reach it, we can leave." }]
};

export class CollectionGuide {
  private phase: Phase | null = null;
  private helped = 0;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: CollectionState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    if (state.phase !== this.phase) {
      this.phase = state.phase;
      this.helped = 0;
    }
    const quiet = state.radio.length === 0;
    const next = help[state.phase]?.[this.helped];
    if (guided && next && quiet && state.phaseTime > next.after) {
      if (!next.useful || next.useful(state)) tell(state, ultron(next.text));
      this.helped += 1;
    }
    const taught = this.coach.step(this.wanted(state), quiet || isOnFoot(state.phase), input, dt, (line) => tell(state, line));
    if (state.phase === "climb" && state.readyToCoast) return { control: "boost", verb: "Let go" };
    // Letting go too soon stalls the climb, so the key comes back until it is held again.
    if (state.phase === "climb" && !taught && !input.boost) return lessons.climb;
    if (canHold(state)) return { control: "interact", verb: "Hold here" };
    if (canBurn(state)) return { control: "boost", verb: "Hold to leave Earth" };
    return taught;
  }

  private wanted(state: CollectionState): Lesson[] {
    switch (state.phase) {
      case "bag":
        return [lessons.look, lessons.walk];
      case "walk": {
        const fromGap = state.character.z - gap.z1;
        if (fromGap > -0.4 && fromGap < 4) return [lessons.leap];
        return state.phaseTime > 9 && fromGap > 4 ? [lessons.recall] : [];
      }
      case "channel":
        return [lessons.steer, lessons.throttle];
      case "climb":
        return state.readyToCoast ? [] : [lessons.climb];
      case "find":
        return containerDistance(state) < 330 ? [lessons.brake] : [lessons.coast];
      default:
        return [];
    }
  }
}
