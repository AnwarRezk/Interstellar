import type { Box } from "../mission/level";

/**
 * The mail quay, in metres: a landing stage, a jetty and a sorting shed on tidal flats.
 * The Godwit sits at the origin with its nose to the sea (-z). The deck is y = 0.
 */
const box = (id: string, look: Box["look"], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({
  id,
  look,
  min: [x0, y0, z0],
  max: [x1, y1, z1]
});

export const waterHeight = -1.6;
/** The boards that are missing from the jetty. */
export const gap = { z0: 22.2, z1: 24 };
export const jettyX = 9.5;
/** Hole in the west wall of the shed, over the bench: height, then distance along the wall. */
export const shedWindow = { y0: 1.3, y1: 2.55, z0: 41.6, z1: 44.4 };
/** Lamp heads: x, y, z. */
export const quayLamps = [
  [11.1, 3.3, 13],
  [7.9, 3.3, 21.2],
  [11.1, 3.3, 31],
  [-10.6, 3.3, -11.5],
  [11.6, 3.3, -11.5]
] as const;
export const shedLamp = [9.5, 2.75, 43.2] as const;

export const solids: Box[] = [
  box("stage", "deck", -11, 12, -0.4, 0, -12, 12),
  box("jetty-near", "deck", 8, 11, -0.3, 0, 12, gap.z0),
  box("jetty-far", "deck", 8, 11, -0.3, 0, gap.z1, 40),
  box("mud", "unseen", -400, 400, -4, waterHeight - 0.15, -400, 400),
  box("ship-hull", "unseen", -2.2, 2.2, 0, 4, -5.8, 6.6),

  box("shed-floor", "deck", 5, 14, -0.3, 0, 40, 48),
  box("shed-back", "hull", 5, 14, 0, 3.6, 47.8, 48),
  box("shed-west", "hull", 5, 5.2, 0, 3.6, 40, 48),
  box("shed-east", "hull", 13.8, 14, 0, 3.6, 40, 48),
  box("shed-front-west", "hull", 5, 6, 0, 3.6, 40, 40.2),
  box("shed-front-east", "hull", 13, 14, 0, 3.6, 40, 40.2),
  box("shed-roof", "hull", 4.6, 14.4, 3.6, 3.8, 39.4, 48.4),
  box("bench", "machine", 5.2, 6.4, 0, 0.9, 41.4, 44.6),
  box("sorting-racks", "machine", 12.9, 13.8, 0, 2.2, 41.4, 46.6),
  box("stove", "machine", 5.3, 6.3, 0, 1.1, 46.6, 47.6),

  box("crates", "machine", 10, 11.7, 0, 1.2, 4.6, 7.4),
  box("derrick", "machine", 10.4, 11.2, 0, 4, -10.8, -10)
];

export const spots = {
  bag: { position: [5.9, 1.15, 43], label: "Take the mailbag" },
  board: { position: [4.6, 1.3, -1.2], label: "Board the Godwit" }
} as const;

export type QuaySpot = keyof typeof spots;

/** Pairs of lamps on poles that mark the deep channel out to sea. */
export const gates = [
  { x: 0, z: -330 },
  { x: 45, z: -650 },
  { x: -35, z: -970 },
  { x: 60, z: -1290 },
  { x: 0, z: -1610 },
  { x: -20, z: -1900 }
] as const;
export const gateHalfWidth = 22;
