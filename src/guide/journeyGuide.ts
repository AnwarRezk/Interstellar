import type { InputFrame } from "../input/frame";
import { ultron, type Line } from "./cast";
import { Coach, steering, type Hint, type Lesson } from "./Coach";

export interface JourneyMoment {
  phase: "launch" | "cruise" | "landed" | "transition" | "destroyed" | "arrival";
  /** The world that is close enough to talk about, or the one we are standing on. */
  near: string | null;
  landed: boolean;
  canLand: boolean;
  canCross: boolean;
  crossed: boolean;
  tooHot: boolean;
  tooHeavy: boolean;
}

export const journeyLessons = {
  steer: { id: "steer", control: "look", verb: "Steer", doing: steering, practice: 0.5, line: ultron("Clear of the tower. She's yours. Nice and gentle on the nose.") },
  throttle: { id: "throttle", control: "forward", verb: "Open the throttle", doing: (input) => input.moveY > 0.2, practice: 0.5, line: ultron("Good hands. Now give her some throttle.") },
  boost: { id: "boost", control: "boost", verb: "Boost", doing: (input) => input.boost && input.moveY > 0.2, practice: 0.8, line: ultron("Space is mostly the part in between. Hold the boost and we'll skip some of it.") }
} satisfies Record<string, Lesson>;

const worlds: Record<string, string> = {
  "moon-flyby": "There's the Moon. Nobody has swept up since the first visit. Fly close and I can set us down.",
  "mars-flyby": "Mars, on the nose. Dust all the way to the horizon, and the best sunset you'll see today.",
  "asteroid-belt": "This is the belt. It's emptier than the stories say, but keep your eyes open anyway.",
  "jupiter-flyby": "Jupiter. That storm was old before anyone had a telescope to find it with.",
  "saturn-flyby": "Saturn. Look at the rings first. Then look past them, because something out there is bending the stars.",
  wormhole: "That's the wormhole. It looks like a ball because it's a hole you can enter from every side.",
  docking: "That's the Endurance. Good to see another set of lights out here.",
  miller: "Miller's planet. A minute down there is two months at home, so don't stop to admire the waves.",
  mann: "Mann's planet. Even the clouds are frozen. Watch your footing if we go down.",
  edmund: "Edmund's planet. Rock, thin air, and warmth. It almost feels like somebody left a light on.",
  gargantua: "Gargantua. The bright ring is gas, falling in. Stay well outside it and so will we."
};

/** Free flight's one voice: Ultron, talking when there is something worth saying. */
export class JourneyGuide {
  private queue: { line: Line; left: number }[] = [];
  private met = new Set<string>();
  private last = { landed: false, crossed: false, tooHot: false, tooHeavy: false, destroyed: false };
  private silence = 0;

  constructor(private coach = new Coach()) {}

  private tell = (line: Line) => this.queue.push({ line, left: line.seconds });

  private interrupt(line: Line) {
    this.queue = [];
    this.tell(line);
  }

  step(moment: JourneyMoment, input: InputFrame, dt: number): { line: Line | null; hint: Hint | null } {
    if (this.queue.length) {
      this.queue[0].left -= dt;
      if (this.queue[0].left <= 0) this.queue.shift();
    }
    const destroyed = moment.phase === "destroyed";
    const { last } = this;
    if (destroyed && !last.destroyed) this.interrupt(ultron("That was the edge, and we went over it. Nothing comes back from there. Shall we try again?"));
    else if (moment.crossed && !last.crossed) this.interrupt(ultron("We're through. Different sky. Home is a very long way behind us now."));
    else if (moment.tooHeavy && !last.tooHeavy) this.interrupt(ultron("Gargantua has hold of us. Turn away and burn, now."));
    else if (moment.tooHot && !last.tooHot) this.interrupt(ultron("That's as near the Sun as the paint allows. Turn us round."));
    else if (moment.landed && !last.landed) this.interrupt(ultron("Down safe. Take a minute and look around. I'll be ready when you are."));
    this.last = {
      landed: moment.landed,
      crossed: moment.crossed,
      tooHot: moment.tooHot,
      tooHeavy: moment.tooHeavy,
      destroyed
    };

    const flying = !destroyed && !moment.landed && moment.phase !== "transition";
    const lessons = flying ? [journeyLessons.steer, journeyLessons.throttle, journeyLessons.boost] : [];
    let hint = this.coach.step(lessons, this.queue.length === 0, input, dt, this.tell);

    const { near } = moment;
    if (flying && near && worlds[near] && !this.met.has(near) && !this.queue.length) {
      this.met.add(near);
      this.tell(ultron(worlds[near]));
    }

    this.silence = this.queue.length || !flying ? 0 : this.silence + dt;
    if (this.silence > 45) {
      this.silence = 0;
      this.tell(ultron(moment.crossed ? "Three worlds and one black hole. Pick a light and I'll follow it." : "Next lights are further out. Keep the Sun behind us and we'll find Saturn."));
    }

    if (destroyed) hint = { control: "takeoff", verb: "Try again" };
    else if (moment.landed) hint = { control: "takeoff", verb: "Take off" };
    else if (moment.canCross) hint = { control: "jump", verb: "Cross" };
    else if (moment.canLand) hint = { control: "interact", verb: "Land" };
    return { line: this.queue[0]?.line ?? null, hint: moment.phase === "transition" ? null : hint };
  }
}
