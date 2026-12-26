import { silence, type Music } from "../audio/pieces";
import type { DropState } from "./drop";

/** Borrowed from First collection until this mission has music of its own. */
export function musicFor({ phase }: Pick<DropState, "phase">): Music {
  switch (phase) {
    case "fall":
      return { piece: "orbit", layer: 0, leave: 6 };
    case "skim":
      return { piece: "orbit", layer: 1, leave: 6 };
    case "burn":
    case "complete":
      return { piece: "awayHome", layer: 0, leave: 3.5 };
    default:
      // The dark belongs to the wind and the hull.
      return { ...silence, leave: 5 };
  }
}
