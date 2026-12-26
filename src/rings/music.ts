import { silence, type Music } from "../audio/pieces";
import { lampCount } from "./path";
import type { RingsState } from "./rings";

/** Which music belongs to this moment of the mission. */
export function musicFor(state: RingsState): Music {
  switch (state.phase) {
    case "arrive":
      return { piece: "rings", layer: 0, leave: 6 };
    case "drift":
    case "near":
    case "berth":
      // Nothing here but the tone. That is the point.
      return { ...silence, leave: 5 };
    case "choice":
      return { piece: "held", layer: 0, leave: 3 };
    case "climb":
      return { piece: "lamps", layer: Math.min(1, state.lit / lampCount), leave: 5 };
    case "cross":
      return { piece: "through", layer: 0, leave: 6 };
    case "beyond":
      // The second layer is the light that was left on.
      return { piece: "beyond", layer: state.answered ? 1 : 0, leave: 4 };
    case "called":
    case "complete":
      return { piece: state.answered ? "calledLight" : "calledDark", layer: 0, leave: 3 };
    case "failed":
      return silence;
  }
}
