export type MenuCommand = "up" | "down" | "left" | "right" | "select" | "back" | "start";

/** Standard gamepad mapping: https://w3c.github.io/gamepad/#remapping */
const buttons: [number, MenuCommand][] = [
  [12, "up"],
  [13, "down"],
  [14, "left"],
  [15, "right"],
  [0, "select"],
  [1, "back"],
  [9, "start"]
];

const repeats = new Set<MenuCommand>(["up", "down", "left", "right"]);
const firstRepeat = 380;
const nextRepeat = 110;

export interface PadState {
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

/** Turns held buttons and sticks into single menu steps, repeating while a direction is held. */
export class MenuPad {
  /** When each held command fires next. Whatever is held as the menu opens never fires. */
  private held: Map<MenuCommand, number> | null = null;

  read(pads: readonly (PadState | null)[], now: number): MenuCommand[] {
    const down = new Set<MenuCommand>();
    pads.forEach((pad) => {
      if (!pad) return;
      buttons.forEach(([index, command]) => {
        if (pad.buttons[index]?.pressed) down.add(command);
      });
      const [x = 0, y = 0] = pad.axes;
      if (Math.abs(y) > 0.6) down.add(y < 0 ? "up" : "down");
      else if (Math.abs(x) > 0.6) down.add(x < 0 ? "left" : "right");
    });

    const fired: MenuCommand[] = [];
    const held = new Map<MenuCommand, number>();
    down.forEach((command) => {
      const due = this.held ? this.held.get(command) : Infinity;
      if (due === undefined) {
        fired.push(command);
        held.set(command, repeats.has(command) ? now + firstRepeat : Infinity);
      } else if (now >= due) {
        fired.push(command);
        held.set(command, now + nextRepeat);
      } else {
        held.set(command, due);
      }
    });
    this.held = held;
    return fired;
  }
}

const keys: Record<string, MenuCommand> = {
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  Escape: "back",
  Backspace: "back",
  KeyP: "start"
};

/** Enter and Space are left out, because the browser already turns them into clicks. */
export const keyCommand = (code: string): MenuCommand | undefined => keys[code];
