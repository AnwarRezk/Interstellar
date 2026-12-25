import type { InputFrame } from "../input/frame";
import { landingSpeed } from "../flight/storm";
import { canLand, isIndoors, padDistance, tell, type MissionState, type Phase } from "../mission/mission";
import { pell } from "./cast";
import { Coach, steering, type Hint, type Lesson } from "./Coach";

export const missionLessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.5, line: pell("You have the stick. Put her nose on that orange light.") },
  throttle: { id: "throttle", control: "forward", verb: "Open the throttle", doing: (input) => input.moveY > 0.2, practice: 0.4, line: pell("Long way to go. Give her some throttle.") },
  brake: { id: "brake", control: "back", verb: "Slow down", doing: (input) => input.moveY < -0.2, practice: 0.4, line: pell("That pad is small and we are not. Bring the speed down.") },
  walk: { id: "walk", control: "move", verb: "Walk", doing: (input) => Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2, practice: 0.5, line: pell("I'll keep her warm. The tie-down is by the left side of the ship.") },
  climb: { id: "climb", control: "forward", verb: "Climb", doing: (input) => input.moveY > 0.2, practice: 1, line: null },
  hurry: { id: "hurry", control: "boost", verb: "Run", doing: (input) => input.boost && input.moveY > 0.2, practice: 0.6, line: null },
  leap: { id: "leap", control: "jump", verb: "Jump the gap", doing: (input) => input.jump, practice: 0, line: null }
} satisfies Record<string, Lesson>;

const outOnDeck = (state: MissionState) => state.character.y > -1;

/** What Pell says when the player has been on a step for a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful?: (state: MissionState) => boolean }[]>> = {
  approach: [
    { after: 40, text: "Follow the orange light. It's the only thing out here that isn't water." },
    { after: 75, text: "Come in low over the light and slow right down. I can set us on the pad from there." }
  ],
  secure: [{ after: 25, text: "Orange pin, on deck beside the ship. Don't leave me loose in this wind." }],
  breaker: [
    { after: 9, text: "Cross the bridge. The stairs down are on your left, past the first lamp.", useful: outOnDeck },
    { after: 45, text: "Bottom of the stairs, then the far wall on your right. That's the breaker." }
  ],
  pumps: [
    { after: 16, text: "The order is painted on the wall by the breaker. Each pump has its letter behind it." },
    { after: 50, text: "B first, then C, then A. The water is still coming up." }
  ],
  log: [{ after: 14, text: "Back up the stairs. The control room is the orange door, and now it's open.", useful: (state) => !isIndoors(state) || state.character.y < 0 }],
  dish: [
    { after: 19, text: "The mast is outside. Take the ladder at the back of this room, then the tall one on the roof.", useful: (state) => state.character.y < 4 },
    { after: 70, text: "Hold the crank through the gusts. It slips a little, but you only lose what the wind takes." }
  ],
  escape: [
    { after: 12, text: "Down both ladders, through the room, over the bridge. I'm lit and waiting.", useful: (state) => state.character.y > 1 },
    { after: 80, text: "The deck is nearly under. Whatever you're holding, drop it and come back." }
  ]
};

export class MissionGuide {
  private phase: Phase | null = null;
  private helped = 0;

  constructor(private coach = new Coach()) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: MissionState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    if (state.phase !== this.phase) {
      this.phase = state.phase;
      this.helped = 0;
    }
    const quiet = state.radio.length === 0;
    const next = help[state.phase]?.[this.helped];
    if (guided && next && quiet && state.phaseTime > next.after) {
      if (!next.useful || next.useful(state)) tell(state, pell(next.text));
      this.helped += 1;
    }
    const urgent = state.phase === "escape" || state.character.climbing;
    return this.coach.step(this.wanted(state), quiet || urgent, input, dt, (line) => tell(state, line));
  }

  private wanted(state: MissionState): Lesson[] {
    const { character } = state;
    if (state.phase === "approach") {
      const near = padDistance(state) < 170;
      if (canLand(state)) return [];
      if (near) return state.ship.speed > landingSpeed + 6 ? [missionLessons.brake] : [];
      return [missionLessons.steer, missionLessons.throttle];
    }
    if (state.phase === "secure") return [missionLessons.walk];
    if (character.climbing) return [missionLessons.climb];
    if (state.phase === "escape") {
      const atGap = state.bridgeBroken && character.y < 1 && character.x > -15.4 && character.x < -11.5 && Math.abs(character.z) < 3;
      return atGap ? [missionLessons.leap] : [missionLessons.hurry];
    }
    return [];
  }
}
