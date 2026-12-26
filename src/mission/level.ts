/**
 * Relay Four, measured in metres. The deck, bridge and landing pad share y = 0.
 * West is -x (landing pad), east is +x (station). North is -z.
 * Every solid is an axis-aligned box, so the grey version and the final art can share these collisions.
 */
export interface Box {
  id: string;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  look: "hull" | "deck" | "rail" | "machine" | "door" | "step" | "unseen";
}

export interface Ladder {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  /** Direction from the player to the rungs along x. */
  facing: 1 | -1;
}

export type SpotId = "clamp" | "ship" | "breaker" | "pumpA" | "pumpB" | "pumpC" | "log" | "letters" | "dish";

export interface Spot {
  id: SpotId;
  position: readonly [number, number, number];
  label: string;
}

const box = (
  id: string,
  look: Box["look"],
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number
): Box => ({ id, look, min: [x0, y0, z0], max: [x1, y1, z1] });

export const padCentre = { x: -34.8, y: 0, z: 1.2 };
export const hallFloor = -6;
export const hall = { x0: -8, x1: 14, z0: -9, z1: 9 };
export const controlRoom = { x0: -4, x1: 8, z0: -6, z1: 6, roof: 4.3 };
export const platformTop = 14;

const railTop = 1.1;

const steps = Array.from({ length: 15 }, (_, index) =>
  box(`step-${index}`, "step", -7.6, -5.6, hallFloor, -0.375 * (index + 1), -1.8 - 0.3 * (index + 1), -1.8 - 0.3 * index)
);

export const solids: Box[] = [
  // Landing pad
  box("pad", "deck", -42, -26, -0.5, 0, -8, 8),
  box("pad-rail-north", "rail", -42, -26, 0, railTop, -8, -7.9),
  box("pad-rail-south", "rail", -42, -26, 0, railTop, 7.9, 8),
  box("pad-rail-west", "rail", -42, -41.9, 0, railTop, -8, 8),
  box("pad-rail-east-a", "rail", -26.1, -26, 0, railTop, -8, -1.5),
  box("pad-rail-east-b", "rail", -26.1, -26, 0, railTop, 1.5, 8),
  box("ship-hull", "unseen", -37, -32.6, 0, 4, -4.6, 7.8),

  // Bridge, in three spans because the middle one breaks away
  box("bridge-west", "deck", -26, -18.3, -0.3, 0, -1.5, 1.5),
  box("bridge-west-rail-n", "rail", -26, -18.3, 0, railTop, -1.6, -1.5),
  box("bridge-west-rail-s", "rail", -26, -18.3, 0, railTop, 1.5, 1.6),
  box("bridge-middle", "deck", -18.3, -15.9, -0.3, 0, -1.5, 1.5),
  box("bridge-middle-rail-n", "rail", -18.3, -15.9, 0, railTop, -1.6, -1.5),
  box("bridge-middle-rail-s", "rail", -18.3, -15.9, 0, railTop, 1.5, 1.6),
  box("bridge-east", "deck", -15.9, -8, -0.3, 0, -1.5, 1.5),
  box("bridge-east-rail-n", "rail", -15.9, -8, 0, railTop, -1.6, -1.5),
  box("bridge-east-rail-s", "rail", -15.9, -8, 0, railTop, 1.5, 1.6),

  // Pump hall
  box("hall-floor", "hull", -8, 14, -6.4, hallFloor, -9, 9),
  box("hall-wall-west", "hull", -8.3, -8, -6.4, -0.3, -9.3, 9.3),
  box("hall-wall-east", "hull", 14, 14.3, -6.4, -0.3, -9.3, 9.3),
  box("hall-wall-north", "hull", -8, 14, -6.4, -0.3, -9.3, -9),
  box("hall-wall-south", "hull", -8, 14, -6.4, -0.3, 9, 9.3),
  ...steps,
  box("pumpA-body", "machine", 1.2, 2.8, hallFloor, -4.4, -6.8, -5.2),
  box("pumpB-body", "machine", 10.2, 11.8, hallFloor, -4.4, -4.8, -3.2),
  box("pumpC-body", "machine", 7.2, 8.8, hallFloor, -4.4, 4.2, 5.8),
  box("breaker-body", "machine", -2.6, -1.4, -5.6, -3.4, 8.7, 9),
  box("hall-crates", "unseen", 12.1, 13.7, hallFloor, -4.4, 6.9, 8.7),

  // Main deck, with the stairwell cut out of its north-west corner
  box("deck-south", "deck", -8, 14, -0.3, 0, -1.8, 9),
  box("deck-north", "deck", -5.6, 14, -0.3, 0, -9, -1.8),
  box("deck-lip-west", "deck", -8, -7.6, -0.3, 0, -9, -1.8),
  box("deck-lip-north", "deck", -7.6, -5.6, -0.3, 0, -9, -8.7),
  box("deck-rail-north", "rail", -8, 14, 0, railTop, -9, -8.9),
  box("deck-rail-south", "rail", -8, 14, 0, railTop, 8.9, 9),
  box("deck-rail-east", "rail", 13.9, 14, 0, railTop, -9, 9),
  box("deck-rail-west-a", "rail", -8, -7.9, 0, railTop, -9, -1.5),
  box("deck-rail-west-b", "rail", -8, -7.9, 0, railTop, 1.5, 9),
  box("stair-rail", "rail", -5.6, -5.5, 0, railTop, -8.7, -1.8),

  // Control room
  box("room-wall-west-a", "hull", -4.3, -4, 0, 4, -6.3, -0.9),
  box("room-wall-west-b", "hull", -4.3, -4, 0, 4, 0.9, 6.3),
  box("room-wall-west-top", "hull", -4.3, -4, 2.3, 4, -0.9, 0.9),
  box("room-door", "door", -4.25, -4.05, 0, 2.3, -0.9, 0.9),
  box("room-wall-east", "hull", 8, 8.3, 0, 4, -6.3, 6.3),
  box("room-wall-north", "hull", -4, 8, 0, 4, -6.3, -6),
  box("room-wall-south", "hull", -4, 8, 0, 4, 6, 6.3),
  box("log-console", "machine", 1, 3, 0, 1, -5.9, -5.2),
  box("letters-console", "machine", -2, 0, 0, 1, 5.2, 5.9),
  box("room-bunks", "unseen", 5.2, 7.4, 0, 1.9, -6, -5),
  box("room-lockers", "unseen", -4, -3.45, 0, 1.9, -5.9, -3.9),
  box("room-post", "unseen", 0.35, 2.35, 0, 1.9, 5.65, 6),
  box("room-racks", "unseen", 2.7, 4.2, 0, 1.95, 5.35, 6),
  box("room-table", "unseen", 5.2, 7, 0, 0.8, 5, 6),
  box("ladder-back", "hull", 7.6, 7.7, 0, 4.3, -0.8, 0.8),
  box("roof-west", "deck", -4.3, 6.4, 4, 4.3, -6.3, 6.3),
  box("roof-north", "deck", 6.4, 7.7, 4, 4.3, -6.3, -0.8),
  box("roof-south", "deck", 6.4, 7.7, 4, 4.3, 0.8, 6.3),
  box("roof-east", "deck", 7.7, 9.8, 4, 4.3, -6.3, 6.3),
  box("roof-rail-east", "rail", 9.7, 9.8, 4.3, 5.4, -6.3, 6.3),
  box("roof-rail-north", "rail", -4.3, 9.8, 4.3, 5.4, -6.3, -6.2),
  box("roof-rail-south", "rail", -4.3, 9.8, 4.3, 5.4, 6.2, 6.3),
  box("roof-rail-west", "rail", -4.3, -4.2, 4.3, 5.4, -6.3, 6.3),

  // Mast and dish platform
  box("mast", "hull", 0, 1, 4.3, 13.7, -0.5, 0.5),
  box("platform", "deck", -3.4, 1, 13.7, platformTop, -2, 2),
  box("platform-rail-west", "rail", -3.4, -3.3, 14, 15.1, -2, 2),
  box("platform-rail-north", "rail", -3.4, 1, 14, 15.1, -2, -1.9),
  box("platform-rail-south", "rail", -3.4, 1, 14, 15.1, 1.9, 2),
  box("platform-rail-east-a", "rail", 0.9, 1, 14, 15.1, -2, -0.7),
  box("platform-rail-east-b", "rail", 0.9, 1, 14, 15.1, 0.7, 2)
];

export const ladders: Ladder[] = [
  { min: [6.4, 0, -0.8], max: [7.6, 4.9, 0.8], facing: 1 },
  { min: [1, 4.3, -0.7], max: [2, 14.6, 0.7], facing: -1 }
];

export const spots: Record<SpotId, Spot> = {
  clamp: { id: "clamp", position: [-28, 0.6, 5], label: "Tie down the ship" },
  ship: { id: "ship", position: [-29, 1.2, 0], label: "Board the Godwit" },
  breaker: { id: "breaker", position: [-2, -4.6, 8.6], label: "Throw the breaker" },
  pumpA: { id: "pumpA", position: [2, -4.6, -5.1], label: "Start pump A" },
  pumpB: { id: "pumpB", position: [10.1, -4.6, -4], label: "Start pump B" },
  pumpC: { id: "pumpC", position: [8, -4.6, 4.1], label: "Start pump C" },
  log: { id: "log", position: [2, 1.2, -5.2], label: "Read the log" },
  letters: { id: "letters", position: [-1, 1.2, 5.2], label: "Hold to send the letters" },
  dish: { id: "dish", position: [-2.6, 15, 0], label: "Hold to turn the dish" }
};

/** The order painted on the wall beside the breaker. */
export const pumpOrder = ["pumpB", "pumpC", "pumpA"] as const;
