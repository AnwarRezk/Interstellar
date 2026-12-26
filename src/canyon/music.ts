import { silence, type Music } from "../audio/pieces";
import type { CanyonState } from "./canyon";

/** Borrowed from the earlier missions until this one has its own. */
export function musicFor(state: CanyonState): Music {
  switch (state.phase) {
    case "arrive":
    case "battery":
    case "descend":
      return { piece: "beyond", layer: 0, leave: 6 };
    case "slide":
    case "floor":
    case "thaw":
    case "power":
      // Only the ice down here, until the relay wakes.
      return { ...silence, leave: 5 };
    case "log":
    case "wake":
    case "leave":
      return { piece: "held", layer: 0, leave: 3 };
    case "out":
    case "ride":
      return { piece: "lamps", layer: Math.min(1, state.wake / 700), leave: 4 };
    case "above":
    case "complete":
      return { piece: state.sent ? "calledLight" : "calledDark", layer: 0, leave: 3 };
    case "failed":
      return silence;
  }
}
