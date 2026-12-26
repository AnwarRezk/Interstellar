import { ultron } from "../guide/cast";
import { Coach, steering, type Hint, type Lesson } from "../guide/Coach";
import type { InputFrame } from "../input/frame";
import { tell } from "../mission/mission";
import { onLadder, spotInReach, type CanyonState, type Phase } from "./canyon";
import { bridge, onSlab, sleepRoom } from "./path";

const moving = (input: InputFrame) => Math.abs(input.moveX) + Math.abs(input.moveY) > 0.2;

export const lessons = {
  look: { id: "look", control: "look", verb: "Look around", doing: steering, practice: 0.4, line: null },
  walk: { id: "walk", control: "move", verb: "Walk", doing: moving, practice: 0.5, line: null },
  hurry: { id: "hurry", control: "boost", verb: "Hold to run", doing: (input) => input.boost && moving(input), practice: 0.8, line: null },
  recall: { id: "recall", control: "goal", verb: "What was I doing?", doing: (input) => input.goal, practice: 0, line: null }
} satisfies Record<string, Lesson>;

const inSleepRoom = ({ character }: CanyonState) => character.z > sleepRoom.z0;

interface Help {
  after: number;
  text: string;
  useful?: (state: CanyonState) => boolean;
}

/** What Ultron says when a step is taking a while, a little more plainly each time. */
const help: Partial<Record<Phase, Help[]>> = {
  battery: [
    { after: 14, text: "The battery is in my left side, under the orange lamp. Walk up to it." },
    { after: 40, text: "Follow the marker to the ship. When you're close, the key to press appears." }
  ],
  floor: [{ after: 40, text: "Along the canyon floor, past the huts, to the tall mast. The hatch is right beside it." }],
  thaw: [{ after: 12, text: "The frozen panel on the far wall. Stand close, and hold until the ice is gone.", useful: (state) => state.thaw < 0.2 }],
  power: [{ after: 10, text: "Same panel. Hold until all three cells are in.", useful: (state) => state.power < 0.3 }],
  log: [
    { after: 16, text: "The log is on the desk, under the lamp." }
  ],
  wake: [
    { after: 14, text: "Turn round. The open door leads to the sleep room.", useful: (state) => state.glass === 0 && !inSleepRoom(state) },
    { after: 30, text: "The middle pod, the one with the light on. Stand close, and hold.", useful: (state) => state.unlock < 0.3 }
  ],
  leave: [{ after: 45, text: "Send the log from the desk, or leave it and climb the ladder. Both are allowed.", useful: (state) => !state.sent }],
  out: [{ after: 25, text: "The cage under the cable, past the mast. It will take us all the way up." }]
};

/** The same for the way down, where each stop has its own help. The time counts from the stop before it. */
const stopHelp: Record<number, Help> = {
  0: { after: 16, text: "The steps start at the edge of the canyon, straight across from me. Follow the marker." },
  1: { after: 40, text: "Keep going down. The first heater is where the steps end." },
  2: { after: 14, text: "There's a ladder in the gap in the rope. Walk off the edge and I promise you'll catch it." },
  3: { after: 16, text: "Keep pressing forward to climb down." },
  4: { after: 40, text: "Along the wall, down to the bridge." },
  5: { after: 20, text: "Out onto the bridge. The ropes will hold you." },
  6: { after: 18, text: "Run at the gap, and jump just before the edge. If you miss, there's a ledge." },
  7: { after: 45, text: "Follow the steps along the wall, down to where the water froze. Then sit down and let go." }
};

export class CanyonGuide {
  private phase: Phase | null = null;
  private helped = 0;
  private stop = -1;
  private stopTime = 0;

  /** Every run teaches from the start again, but skips whatever the player is already doing. */
  constructor(private coach = new Coach(new Set(), false)) {}

  /** Call after a restart, so the help for a step is offered again. */
  reset() {
    this.phase = null;
    this.stop = -1;
  }

  step(state: CanyonState, input: InputFrame, guided: boolean, dt: number): Hint | null {
    const { phase, character } = state;
    if (phase !== this.phase) {
      this.phase = phase;
      this.helped = 0;
    }
    if (state.stop !== this.stop) {
      this.stop = state.stop;
      this.stopTime = 0;
    }
    const quiet = state.radio.length === 0;
    if (phase === "descend") {
      const next = stopHelp[state.stop];
      const before = this.stopTime;
      // Time spent listening doesn't count as being lost.
      if (quiet) this.stopTime += dt;
      if (guided && next && before < next.after && this.stopTime >= next.after) tell(state, ultron(next.text));
    }
    const next = help[phase]?.[this.helped];
    if (guided && next && quiet && state.phaseTime > next.after) {
      if (!next.useful || next.useful(state)) tell(state, ultron(next.text));
      this.helped += 1;
    }

    if (phase === "arrive") return state.phaseTime > 2.5 ? { control: "interact", verb: "Skip" } : null;
    if (onLadder(state)) {
      const down = state.ladderWay === -1;
      return { control: "forward", verb: down ? "Climb down" : "Climb up", also: { control: "back", verb: down ? "Back up" : "Back down" } };
    }
    if (phase === "descend") {
      const { x, y, z } = character;
      if (y > bridge.y - 0.5 && y < bridge.y + 1.8 && z > bridge.z0 && z < bridge.z1 && x < bridge.gapFrom + 5 && x > bridge.gapFrom - 1.5) return { control: "jump", verb: "Jump the gap", also: { control: "boost", verb: "Run" } };
      if (onSlab(x, y, z)) return { control: "forward", verb: "Walk into the ladder" };
      if (state.stop === 2) return { control: "forward", verb: "Step onto the ladder" };
      if (y < -65 && z < -46) return { control: "forward", verb: "Slide" };
    }
    if (phase === "slide" || phase === "ride") return phase === "ride" && state.phaseTime < 9 ? { control: "look", verb: "Look around" } : null;
    if (spotInReach(state)) return null;
    const wanted = phase === "battery" ? [lessons.look, lessons.walk] : phase === "descend" && state.stop === 1 ? [lessons.hurry, lessons.recall] : phase === "descend" && state.stop === 4 ? [lessons.recall] : [];
    return this.coach.step(wanted, true, input, dt, (line) => tell(state, line));
  }
}
