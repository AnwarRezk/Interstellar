import type { InputFrame } from "../input/frame";
import { landingSpeed } from "../flight/storm";
import { ladders } from "../mission/level";
import { canLand, isIndoors, padDistance, tell, type MissionState, type Phase } from "../mission/mission";
import { ultron } from "./cast";
import { Coach, steering, type Hint, type Lesson } from "./Coach";

const moving = (input: InputFrame) => Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2;

export const missionLessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.5, line: ultron("You have the stick. Put her nose on that orange light.") },
  throttle: { id: "throttle", control: "forward", verb: "Open the throttle", doing: (input) => input.moveY > 0.2, practice: 0.4, line: ultron("Long way to go. Give her some throttle.") },
  brake: { id: "brake", control: "back", verb: "Slow down", doing: (input) => input.moveY < -0.2, practice: 0.4, line: ultron("That pad is small and we are not. Bring the speed down.") },
  look: { id: "look", control: "look", verb: "Look around", doing: steering, practice: 0.4, line: null },
  walk: { id: "walk", control: "move", verb: "Walk", doing: moving, practice: 0.5, line: ultron("I'll keep her warm. The tie-down is the orange pin right in front of you.") },
  recall: { id: "recall", control: "goal", verb: "What was I doing?", doing: (input) => input.goal, practice: 0, line: null },
  hurry: { id: "hurry", control: "boost", verb: "Hold to run", doing: (input) => input.boost && moving(input), practice: 0.6, line: null },
  leap: { id: "leap", control: "jump", verb: "Jump the gap", doing: (input) => input.jump, practice: 0, line: null }
} satisfies Record<string, Lesson>;

const outOnDeck = (state: MissionState) => state.character.y > -1;

/** What Ultron says when the player has been on a step for a while, a little more plainly each time. */
const help: Partial<Record<Phase, { after: number; text: string; useful?: (state: MissionState) => boolean }[]>> = {
  approach: [
    { after: 40, text: "Follow the orange light. It's the only thing out here that isn't water." },
    { after: 75, text: "Turn until the marker is in the middle, and hold it there. I'll do the landing." }
  ],
  secure: [{ after: 25, text: "Orange pin, on deck beside the ship. Don't leave me loose in this wind." }],
  breaker: [
    { after: 9, text: "Cross the bridge. The stairs down are on your left at the far end, before the orange door.", useful: outOnDeck },
    { after: 45, text: "At the bottom of the stairs, turn around. The breaker is on the opposite wall, under the orange lamp." }
  ],
  pumps: [
    { after: 16, text: "B first, then C, then A. Each pump has its letter on the wall behind it." },
    { after: 50, text: "Keep to the order: B, C, A. The water is still coming up." }
  ],
  log: [{ after: 14, text: "Back up the stairs. The control room is the orange door, and now it's open.", useful: (state) => !isIndoors(state) || state.character.y < 0 }],
  dish: [
    { after: 19, text: "Take the ladder at the back of this room to the roof. The mast has its own ladder up to the dish.", useful: (state) => state.character.y < 4 },
    { after: 70, text: "Hold the crank through the gusts. It slips a little, but you only lose what the wind takes." }
  ],
  escape: [
    { after: 12, text: "Down both ladders, through the room, over the bridge. I'm lit and waiting.", useful: (state) => state.character.y > 1 },
    { after: 80, text: "The deck is nearly under. Whatever you're holding, drop it and come back." }
  ]
};

/** On a ladder, up and down depend on which way the player is looking. */
function ladderHint(state: MissionState): Hint {
  const { character } = state;
  const rungs = ladders.find(({ min, max }) => character.x > min[0] - 0.1 && character.x < max[0] + 0.1 && character.y >= min[1] - 0.1 && character.y < max[1]);
  const facingRungs = -Math.sin(character.yaw) * (rungs?.facing ?? 1) >= 0;
  const up = { control: facingRungs ? "forward" : "back", verb: "Climb up" } as const;
  const down = { control: facingRungs ? "back" : "forward", verb: "Climb down" } as const;
  const goingDown = state.phase === "escape";
  return goingDown ? { ...down, also: up } : { ...up, also: down };
}

export class MissionGuide {
  private phase: Phase | null = null;
  private helped = 0;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
  }

  step(state: MissionState, input: InputFrame, guided: boolean, dt: number, assist = true): Hint | null {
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
    const urgent = state.phase === "escape" || state.phase === "secure";
    if (state.character.climbing && state.phase !== "approach") return ladderHint(state);
    return this.coach.step(this.wanted(state, assist), quiet || urgent, input, dt, (line) => tell(state, line));
  }

  private wanted(state: MissionState, assist: boolean): Lesson[] {
    const { character } = state;
    if (state.phase === "approach") {
      const near = padDistance(state) < 170;
      if (canLand(state)) return [];
      if (near) return !assist && state.ship.speed > landingSpeed ? [missionLessons.brake] : [];
      return [missionLessons.steer, missionLessons.throttle];
    }
    if (state.phase === "secure") return [missionLessons.look, missionLessons.walk];
    if (state.phase === "breaker") return state.phaseTime > 10 ? [missionLessons.recall] : [];
    if (state.phase === "escape") {
      const atGap = state.bridgeBroken && character.y < 1 && character.x > -15.4 && character.x < -11.5 && Math.abs(character.z) < 3;
      return atGap ? [missionLessons.leap] : [missionLessons.hurry];
    }
    return [];
  }
}
