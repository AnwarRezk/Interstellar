import { silence, type Music } from "../audio/pieces";
import type { CollectionState } from "./collection";

/** Which music belongs to this moment of the mission. */
export function musicFor({ phase, sackSaved }: Pick<CollectionState, "phase" | "sackSaved">): Music {
  switch (phase) {
    case "bag":
    case "walk":
      return { piece: "quay", layer: 0, leave: 1 };
    case "liftoff":
    case "channel":
      return { piece: "air", layer: 0, leave: 2.5 };
    case "climb":
      return { piece: "air", layer: 1, leave: 2.5 };
    case "quiet":
      // The engines stop and the music stops with them.
      return { piece: "quiet", layer: 0, leave: 0.35 };
    case "find":
    case "choose":
      return { piece: "orbit", layer: 0, leave: 4 };
    case "hold":
    case "throw":
    case "pull":
    case "stow":
      return { piece: "orbit", layer: 1, leave: 4 };
    case "burn":
    case "complete":
      return { piece: sackSaved ? "awayHome" : "awayShort", layer: 0, leave: 1.6 };
    case "failed":
      return silence;
  }
}
