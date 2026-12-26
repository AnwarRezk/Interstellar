import { silence, type Music } from "../audio/pieces";
import type { ShallowsState } from "./shallows";

/** Borrowed from the earlier missions until this one has its own. */
export function musicFor(state: ShallowsState): Music {
  switch (state.phase) {
    case "arrive":
    case "search":
      // The music leaves before anyone knows why.
      return state.found < 2 ? { piece: "night", layer: 0, leave: 9 } : { ...silence, leave: 9 };
    case "reveal":
    case "failed":
      return { ...silence, leave: 2 };
    case "run":
      return { piece: "fall", layer: Math.min(1, state.progress * 1.4), leave: 2 };
    case "engines":
    case "climb":
      return { piece: "skim", layer: state.phase === "climb" ? 1 : 0.3, leave: 2 };
    case "over":
    case "complete":
      return { piece: state.drum ? "calledLight" : "calledDark", layer: 0, leave: 3 };
  }
}
