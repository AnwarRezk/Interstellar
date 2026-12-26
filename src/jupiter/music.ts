import { silence, type Music } from "../audio/pieces";
import { onStar, type DropState } from "./drop";
import { radius } from "./path";

/** Which music belongs to this moment of the mission. */
export function musicFor(state: DropState): Music {
  const { phase, ship, burning, voices } = state;
  switch (phase) {
    case "fall":
      // Jupiter's own part grows with Jupiter.
      return { piece: "fall", layer: Math.min(1, Math.max(0, 1.05 - ship.y / radius)), leave: 1 };
    case "skim":
      return { piece: "skim", layer: burning ? 1 : 0, leave: 4 };
    case "dark":
      return { piece: "night", layer: 0, leave: 7 };
    case "out":
      return { piece: "night", layer: onStar(state) ? 1 : 0.6, leave: 5 };
    case "burn":
    case "complete":
      return { piece: voices ? "thrownVoices" : "thrownHiss", layer: 0, leave: 3 };
    case "failed":
      return silence;
  }
}
