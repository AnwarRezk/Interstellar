import type { Goal } from "../mission/mission";

const freshSeconds = 9;
const recallSeconds = 5;
const stuckSeconds = 40;

/** Decides when the current goal is on screen: when it is new, when the player asks, and when they seem stuck. */
export class GoalCard {
  private title: string | null = null;
  private left = 0;
  private hidden = 0;

  reset() {
    this.title = null;
  }

  step(goal: Goal | null, asked: boolean, guided: boolean, dt: number): Goal | null {
    if (!goal) {
      this.title = null;
      this.left = 0;
      return null;
    }
    if (goal.title !== this.title) {
      this.title = goal.title;
      this.left = freshSeconds;
      this.hidden = 0;
    }
    this.left -= dt;
    if (asked) this.left = Math.max(this.left, recallSeconds);
    if (this.left > 0) {
      this.hidden = 0;
      return goal;
    }
    this.hidden += dt;
    if (guided && this.hidden > stuckSeconds) this.left = freshSeconds;
    return null;
  }
}
