import { describe, expect, it } from "vitest";
import { pieces } from "../audio/pieces";
import type { Phase } from "./collection";
import { musicFor } from "./music";

const order: Phase[] = ["bag", "walk", "liftoff", "channel", "climb", "quiet", "find", "hold", "throw", "pull", "stow", "choose", "burn", "complete"];

describe("music for First collection", () => {
  it("has every next piece loading before it is needed", () => {
    [true, false].forEach((sackSaved) => {
      const heard = order.map((phase) => musicFor({ phase, sackSaved }).piece!);
      heard.slice(1).forEach((piece, index) => {
        if (piece !== heard[index]) expect(pieces[heard[index]].next).toContain(piece);
      });
    });
  });

  it("has a second file wherever a layer is asked for", () => {
    order.forEach((phase) => {
      const { piece, layer } = musicFor({ phase, sackSaved: false });
      if (layer > 0) expect(pieces[piece!].files).toHaveLength(2);
    });
  });

  it("brings the tune home only when the loose sack came along", () => {
    expect(musicFor({ phase: "burn", sackSaved: true }).piece).toBe("awayHome");
    expect(musicFor({ phase: "burn", sackSaved: false }).piece).toBe("awayShort");
  });

  it("is silent after a failure", () => {
    expect(musicFor({ phase: "failed", sackSaved: false }).piece).toBeNull();
  });
});
