import { silence, type Music } from "../audio/pieces";
import type { RingsState } from "./rings";

/** Which music belongs to this moment. Borrowed from the other missions until this one has its own. */
export function musicFor(state: RingsState): Music {
  switch (state.phase) {
    case "arrive":
      return { piece: "orbit", layer: 0, leave: 6 };
    case "drift":
    case "near":
    case "berth":
      // Nothing here but the tone. That is the point.
      return { ...silence, leave: 5 };
    case "choice":
      return { piece: "night", layer: 0.6, leave: 3 };
    case "climb":
      return { piece: "air", layer: Math.min(1, state.phaseTime / 14), leave: 4 };
    case "cross":
      return { piece: "fall", layer: 0.4, leave: 6 };
    case "beyond":
      return { piece: "night", layer: 0, leave: 5 };
    case "called":
    case "complete":
      return { piece: state.answered ? "awayHome" : "awayShort", layer: 0, leave: 3 };
    case "failed":
      return silence;
  }
}
