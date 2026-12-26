import type { Action } from "../input/bindings";
import type { InputFrame } from "../input/frame";
import { readJson, writeJson } from "../settings/storage";
import type { Line } from "./cast";

export type Control = Action | "look" | "move";

/** A control shown on screen, only while it is the thing to press. */
export interface Hint {
  control: Control;
  verb: string;
  /** A second control that belongs to the same moment, such as down beside up. */
  also?: { control: Control; verb: string };
}

export interface Lesson extends Hint {
  id: string;
  line: Line | null;
  /** True on a frame where the player is doing it. */
  doing: (input: InputFrame) => boolean;
  /** Seconds of doing it before the game trusts that they know it. */
  practice: number;
}

const key = "interstellar.learned.v1";

function loadLearned() {
  const stored = readJson(key);
  return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : []);
}

/** Teaches one control at a time, when it is first needed, and never again once it has been used. */
export class Coach {
  private active: Lesson | null = null;
  private practised = new Map<string, number>();

  /** With `remember` off, everything is taught again next time. */
  constructor(
    private learned: Set<string> = loadLearned(),
    private remember = true
  ) {}

  /**
   * `wanted` is what the moment calls for, most important first.
   * A new lesson waits for `quiet`, so nobody is talked over.
   */
  step(wanted: Lesson[], quiet: boolean, input: InputFrame, dt: number, tell: (line: Line) => void): Hint | null {
    // Practice counts before a lesson is shown, so nobody is taught what they already do.
    wanted.forEach((lesson) => {
      if (!lesson.doing(input)) return;
      const total = (this.practised.get(lesson.id) ?? 0) + dt;
      this.practised.set(lesson.id, total);
      if (total > lesson.practice) this.learn(lesson);
    });
    if (this.active && (!wanted.includes(this.active) || this.learned.has(this.active.id))) this.active = null;
    if (!this.active && quiet) {
      this.active = wanted.find((lesson) => !this.learned.has(lesson.id)) ?? null;
      if (this.active?.line) tell(this.active.line);
    }
    return this.active;
  }

  private learn(lesson: Lesson) {
    if (this.learned.has(lesson.id)) return;
    this.learned.add(lesson.id);
    if (this.remember) writeJson(key, [...this.learned]);
  }
}

export const steering = (input: InputFrame) =>
  Math.abs(input.aimX) + Math.abs(input.aimY) > 0.002 || Math.abs(input.turnX) + Math.abs(input.turnY) > 0.2;
