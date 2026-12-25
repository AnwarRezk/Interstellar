import { describe, expect, it } from "vitest";
import { MenuPad, type PadState } from "./menuInput";

const pad = (pressed: number[], axes = [0, 0]): PadState => ({
  buttons: Array.from({ length: 16 }, (_, index) => ({ pressed: pressed.includes(index) })),
  axes
});

describe("menus on a gamepad", () => {
  it("ignores the button that opened the menu until it is let go", () => {
    const menu = new MenuPad();
    expect(menu.read([pad([0])], 0)).toEqual([]);
    expect(menu.read([pad([0])], 1000)).toEqual([]);
    menu.read([pad([])], 1010);
    expect(menu.read([pad([0])], 1020)).toEqual(["select"]);
  });

  it("repeats a held direction but never a held button", () => {
    const menu = new MenuPad();
    menu.read([pad([])], 0);
    expect(menu.read([pad([0], [0, 1])], 10).sort()).toEqual(["down", "select"]);
    expect(menu.read([pad([0], [0, 1])], 200)).toEqual([]);
    expect(menu.read([pad([0], [0, 1])], 400)).toEqual(["down"]);
    expect(menu.read([pad([0], [0, 1])], 450)).toEqual([]);
    expect(menu.read([pad([0], [0, 1])], 520)).toEqual(["down"]);
  });
});
